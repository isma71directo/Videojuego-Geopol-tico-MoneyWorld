/** El mercado laboral (Fase 37): lo que hace cada medida, la ley, el pacto y la IA. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar, type Azar } from '../src/sim/azar';
import { sistemaEconomia } from '../src/sim/economia';
import { sistemaEfectos } from '../src/sim/efectos-impuestos';
import { decidirGobierno } from '../src/sim/gobierno';
import {
  cambioLaboral,
  costeLaboral,
  gustaA,
  gustoLaboral,
  MEDIDAS_LABORALES,
  paroPorLaLey,
  salariosDe,
  type CambioLaboral,
} from '../src/sim/laboral';
import {
  costeDelCambioLaboral,
  loQueHariaConElTrabajo,
  preverLaboral,
  preverVotoLaboral,
  riesgoDeHuelga,
  sistemaLaboral,
  votarLaboral,
  type EstadoLaboral,
} from '../src/sim/ley-laboral';
import { laboralEnTramite } from '../src/sim/medidas';
import { impedimentoPeticion } from '../src/sim/negociacion';
import { crearPartida, type Partida } from '../src/sim/partida';
import { motivosDeOpinion, personajeDe } from '../src/sim/personajes';
import type { Paso } from '../src/sim/reloj';
import { decidirReunion } from '../src/sim/reuniones';
import { reunirYa } from './ayudas/reunir';

const leer = <T>(ruta: string): T => JSON.parse(readFileSync(ruta, 'utf8')) as T;
const { paises } = leer<ConjuntoPaises>('public/data/paises-2010.json');
const gobiernos = leer<{ paises: Parameters<typeof crearPartida>[2] }>(
  'public/data/gobiernos-2010.json',
).paises;
const nueva = (paisId = 'ESP'): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: 7 } as never,
    Object.fromEntries(
      ['ESP', 'FRA', 'DEU', 'USA', 'CHN', 'NGA', 'IND', 'MEX'].map((id) => [id, paises[id]!]),
    ),
    gobiernos,
  );
const suyo = (partida: Partida, id = partida.jugador.paisId): EstadoLaboral =>
  partida.paises[id] as EstadoLaboral;
const siempre = (n: number): Azar =>
  ({ ...crearAzar(1), siguiente: () => n, probabilidad: (p: number) => n < p }) as Azar;
/** Unos meses de economía con la ley puesta. */
function pasar(partida: Partida, meses: number, azar = siempre(0.999)): void {
  for (let m = 0; m < meses; m++) {
    const mes = 1 + (m % 12);
    const paso = {
      ritmo: 'mensual',
      fecha: `${2010 + Math.floor(m / 12)}-${String(mes).padStart(2, '0')}-01`,
    } as Paso;
    for (const sistema of [sistemaLaboral, sistemaEconomia, sistemaEfectos]) {
      sistema([paso], partida, azar);
    }
  }
}
/** Se aprueba por decreto, sin votación. */
const aprobar = (partida: Partida, cambio: CambioLaboral): void => {
  const { camara } = suyo(partida);
  if (camara) camara.vota = false;
  votarLaboral(partida, partida.jugador.paisId, cambio, siempre(0));
};
const con = (cambio: CambioLaboral, meses = 24, paisId = 'ESP'): EstadoLaboral => {
  const partida = nueva(paisId);
  aprobar(partida, cambio);
  pasar(partida, meses);
  return suyo(partida);
};

describe('Sin decisiones', () => {
  it('la ley de 2010 no cambia nada: ni el paro, ni los salarios, ni las cuentas', () => {
    const [una, otra] = [nueva(), nueva()];
    for (const estado of Object.values(otra.paises)) delete estado.laboral;
    pasar(una, 24);
    pasar(otra, 24);
    for (const id of ['ESP', 'CHN', 'NGA']) {
      expect(una.paises[id]!.economia).toEqual(otra.paises[id]!.economia);
      expect(una.paises[id]!.presupuesto!.transversales).not.toHaveProperty('laboral');
    }
  });

  it('cada país empieza con su ley, y todas las medidas están dentro de sus límites', () => {
    const partida = crearPartida(
      { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 1 } as never,
      paises,
      gobiernos,
    );
    let cuantos = 0;
    for (const estado of Object.values(partida.paises)) {
      if (!estado.laboral) continue;
      cuantos++;
      const { politica, sindical, base } = estado.laboral;
      // (Pedir lo que ya hay no es cambiar nada.)
      expect(cambioLaboral(estado, politica)).toBeNull();
      expect(MEDIDAS_LABORALES.every((k) => Number.isFinite(politica[k]))).toBe(true);
      expect(sindical).toBeGreaterThanOrEqual(0);
      expect(base.derecho).toBeGreaterThan(0);
      expect(base.derecho).toBeLessThanOrEqual(1);
    }
    expect(cuantos).toBeGreaterThan(180);
    expect(suyo(partida, 'DEU').laboral.politica.minimo).toBe(0);
    const { medio, bajo, minimo } = salariosDe(suyo(partida));
    expect(bajo).toBeLessThan(medio);
    expect(minimo).toBeLessThan(bajo);
    expect(minimo).toBeGreaterThan(700);
    expect(minimo).toBeLessThan(1200);
  });
});

describe('El salario mínimo', () => {
  it('subirlo un poco sube los salarios bajos sin perder empleo', () => {
    const [antes, ahora] = [con({}), con({ minimo: 0.4 })];
    expect(salariosDe(ahora).bajo / salariosDe(antes).bajo).toBeGreaterThan(1.05);
    expect(ahora.economia.paro - antes.economia.paro).toBeLessThan(0.003);
    expect(ahora.presupuesto.efectos!.gini).toBeLessThan(antes.presupuesto.efectos!.gini - 0.5);
  });

  it('subirlo mucho sube el paro, y cada vez más (test del GDD)', () => {
    const paro = [0.3, 0.42, 0.55, 0.7].map((minimo) => con({ minimo }).economia.paro);
    expect(paro[2]! - paro[1]!).toBeGreaterThan(0.008);
    expect(paro[3]! - paro[2]!).toBeGreaterThan(1.5 * (paro[2]! - paro[1]!));
    // Y la gente lo nota: el último tramo gusta mucho menos que el primero.
    const { laboral } = suyo(nueva());
    const gusta = (minimo: number): number => gustoLaboral(laboral, { minimo });
    expect(gusta(0.7) - gusta(0.58)).toBeLessThan(0.6 * gusta(0.42));
  });

  it('donde mucho empleo es informal, hace menos', () => {
    const efecto = (id: string): number => {
      const { laboral, economia } = suyo(nueva(id));
      laboral.politica = { ...laboral.politica, minimo: 0.6 };
      return paroPorLaLey(laboral, economia.nivelRenta);
    };
    expect(efecto('NGA')).toBeLessThan(0.5 * efecto('FRA'));
  });
});

describe('Despido, contratos y jornada', () => {
  it('abaratar el despido y permitir más temporales baja el paro, pero una crisis lo sube más', () => {
    const [antes, ahora] = [con({}), con({ despido: 15, temporales: 0.4 })];
    expect(ahora.economia.paro).toBeLessThan(antes.economia.paro - 0.005);
    expect(ahora.economia.sensibilidadParo).toBeGreaterThan(1.15 * antes.economia.sensibilidadParo);
    // A quien se va a ir se le forma menos: cada trabajador produce menos.
    expect(ahora.laboral.puesto.formacion).toBeLessThan(0);
    expect(ahora.laboral.sindical).toBeLessThan(antes.laboral.sindical);
  });

  it('proteger más el empleo tiene lo contrario: algo más de paro y crisis más suaves', () => {
    const [antes, ahora] = [con({}), con({ despido: 60, temporales: 0.1 })];
    expect(ahora.economia.paro).toBeGreaterThan(antes.economia.paro);
    expect(ahora.economia.sensibilidadParo).toBeLessThan(antes.economia.sensibilidadParo);
  });

  it('trabajar menos horas reparte empleo y produce menos', () => {
    const [antes, ahora] = [con({}), con({ jornada: 35 })];
    expect(ahora.economia.paro).toBeLessThan(antes.economia.paro);
    expect(ahora.economia.pib).toBeLessThan(0.985 * antes.economia.pib);
  });

  it('volver a la ley de antes deshace el efecto', () => {
    const partida = nueva();
    const { laboral, economia } = suyo(partida);
    const [paro, crisis] = [economia.paroEstructural, economia.sensibilidadParo];
    laboral.politica = { ...laboral.politica, despido: 0, temporales: 0.4, minimo: 0.6 };
    pasar(partida, 18);
    laboral.politica = { ...laboral.base };
    pasar(partida, 120);
    expect(suyo(partida).laboral.puesto.paro).toBe(0);
    expect(suyo(partida).economia.sensibilidadParo).toBeCloseTo(crisis, 6);
    expect(Math.abs(suyo(partida).economia.paroEstructural - paro)).toBeLessThan(0.05);
  });
});

describe('Las prestaciones', () => {
  it('alargar la prestación por desempleo cuesta dinero desde el primer día', () => {
    const partida = nueva();
    const estado = suyo(partida);
    const antes = estado.presupuesto.prestacionParado;
    const coste = costeDelCambioLaboral(estado, { duracion: 36 });
    aprobar(partida, { duracion: 36 });
    expect(estado.laboral.politica.duracion).toBe(36);
    expect(estado.presupuesto.prestacionParado).toBeGreaterThan(1.05 * antes);
    expect(coste).toBeGreaterThan(1e9);
  });

  it('donde no hay prestación se puede crear, y quitarla la deja en cero', () => {
    const partida = nueva('MEX');
    const estado = suyo(partida);
    expect(estado.laboral.politica.cuantia).toBe(0);
    // (Una cantidad sin meses no es nada.)
    expect(cambioLaboral(estado, { cuantia: 0.5 })).toBeNull();
    aprobar(partida, { cuantia: 0.5, duracion: 6 });
    const cobra = estado.presupuesto.prestacionParado;
    expect(cobra).toBeGreaterThan(200);
    aprobar(partida, { cuantia: 0 });
    expect(estado.presupuesto.prestacionParado).toBe(0);
  });

  it('la renta mínima y la dependencia bajan la desigualdad y se pagan todos los años', () => {
    const [antes, ahora] = [con({}), con({ renta: 0.15, dependencia: 0.7 })];
    expect(ahora.presupuesto.efectos!.gini).toBeLessThan(antes.presupuesto.efectos!.gini);
    expect(ahora.presupuesto.transversales.laboral! / costeLaboral(ahora)).toBeCloseTo(1, 1);
    expect(costeLaboral(ahora)).toBeGreaterThan(5e9);
    // Las plazas se abren poco a poco: a los dos años aún no están todas.
    expect(ahora.laboral.atiende).toBeLessThan(0.7);
    expect(costeLaboral(ahora, true)).toBeGreaterThan(costeLaboral(ahora));
  });
});

describe('La ley', () => {
  it('se presenta, se vota otro día y se aplica entonces', () => {
    const partida = nueva();
    expect(
      decidirGobierno(partida, { tipo: 'laboral', cambio: { minimo: 0.38 } }, siempre(0)),
    ).toBe(true);
    const { gabinete, laboral } = suyo(partida);
    const tramite = laboralEnTramite(gabinete)!;
    expect(tramite.vota > partida.fecha).toBe(true);
    expect(laboral.politica.minimo).toBe(0.3);
    // No puede haber otra a la vez.
    expect(decidirGobierno(partida, { tipo: 'laboral', cambio: { jornada: 38 } }, siempre(0))).toBe(
      false,
    );
  });

  it('lo que gusta a los sindicatos molesta a los empresarios, y al revés', () => {
    const { laboral } = suyo(nueva());
    for (const cambio of [{ minimo: 0.4 }, { jornada: 36 }, { convenios: 0.95 }]) {
      expect(gustaA('sindicatos', laboral, cambio)).toBeGreaterThan(0);
      expect(gustaA('empresarios', laboral, cambio)).toBeLessThan(0);
    }
    expect(gustaA('sindicatos', laboral, { despido: 10 })).toBeLessThan(-5);
    expect(gustaA('empresarios', laboral, { despido: 10 })).toBeGreaterThan(5);
    // Recortar quita más popularidad de la que da ampliar.
    expect(-gustoLaboral(laboral, { duracion: 12 })).toBeGreaterThan(
      gustoLaboral(laboral, { duracion: 36 }),
    );
  });

  it('una reforma dura sin pactar puede acabar en huelga; pactada con los sindicatos, no', () => {
    const { laboral } = suyo(nueva());
    const dura = { despido: 20, temporales: 0.35 };
    expect(riesgoDeHuelga(laboral, dura)).toBeGreaterThan(0.4);
    expect(riesgoDeHuelga(laboral, dura, ['sindicatos'])).toBe(0);
    expect(riesgoDeHuelga(laboral, { minimo: 0.4 })).toBe(0);
    const partida = nueva();
    aprobar(partida, dura);
    // (En el país del jugador, convocada con fecha: tarea f38-t2.)
    expect(partida.paises.ESP!.huelgas!.convocadas[0]).toMatchObject({ motivo: 'laboral' });
  });

  it('la opinión de los sindicatos y los empresarios cambia mientras dura la ley', () => {
    const partida = nueva();
    aprobar(partida, { despido: 20 });
    const puntos = (quien: 'sindicatos' | 'empresarios'): number =>
      motivosDeOpinion(partida, personajeDe(partida, quien)!).find((m) => m.motivo === 'laboral')
        ?.puntos ?? 0;
    expect(puntos('sindicatos')).toBeLessThan(-5);
    expect(puntos('empresarios')).toBeGreaterThan(5);
  });

  it('la previsión dice lo mismo que después pasa', () => {
    const prevista = preverLaboral(nueva(), 'ESP', { minimo: 0.6 })!;
    const nada = preverLaboral(nueva(), 'ESP', null)!;
    expect(prevista.bajo).toBeGreaterThan(1.1 * nada.bajo);
    expect(prevista.mes.paro).toBeGreaterThan(nada.mes.paro + 0.015);
    const real = con({ minimo: 0.6 }).economia.paro - con({}).economia.paro;
    expect(prevista.mes.paro - nada.mes.paro).toBeCloseTo(real, 2);
  });
});

describe('El pacto', () => {
  const suave = { despido: 40, minimo: 0.36 };
  const pactada = (): Partida => {
    const partida = nueva();
    decidirGobierno(partida, { tipo: 'laboral', cambio: suave, borrador: true }, siempre(0));
    reunirYa(partida, 'sindicatos', siempre(0));
    decidirReunion(partida, { tipo: 'sentarse' }, siempre(0));
    const propuesta = { pide: 'pactoSindical' as const, dinero: 0 };
    decidirReunion(partida, { tipo: 'proponer', propuesta }, siempre(0));
    return partida;
  };

  it('sin una ley preparada no hay nada que pactar', () => {
    const partida = nueva();
    const sindicatos = personajeDe(partida, 'sindicatos')!;
    expect(impedimentoPeticion(partida, sindicatos, 'pactoSindical')).toBe('borrador');
    decidirGobierno(partida, { tipo: 'laboral', cambio: suave, borrador: true }, siempre(0));
    expect(impedimentoPeticion(partida, sindicatos, 'pactoSindical')).toBeNull();
  });

  it('pactada, tiene más votos y más apoyo', () => {
    const partida = pactada();
    const estado = suyo(partida);
    expect(estado.laboral.pactos?.sindicatos?.cambio).toEqual(suave);
    const sin = preverVotoLaboral(estado, suave)!;
    const juntos = preverVotoLaboral(estado, suave, { pactos: ['sindicatos'] })!;
    expect(juntos.apoyo).toBeGreaterThan(sin.apoyo + 0.05);
    decidirGobierno(partida, { tipo: 'laboral', cambio: suave }, siempre(0));
    expect(laboralEnTramite(estado.gabinete)!.pactos).toEqual(['sindicatos']);
  });

  it('presentar después otra peor para ellos rompe el pacto y se recuerda', () => {
    const partida = pactada();
    const estado = suyo(partida);
    const palabra = estado.reuniones!.palabra;
    decidirGobierno(partida, { tipo: 'laboral', cambio: { despido: 10 } }, siempre(0));
    expect(laboralEnTramite(estado.gabinete)!.pactos).toBeUndefined();
    expect(estado.reuniones!.palabra).toBeLessThan(palabra);
    expect(estado.reuniones!.recuerdos.sindicatos!.some((r) => r.tipo === 'pactoRoto')).toBe(true);
  });
});

describe('La IA', () => {
  it('actúa según su situación, y no siempre para mejorar', () => {
    const partida = nueva();
    const estado = suyo(partida, 'FRA');
    estado.economia.paro += 0.06;
    expect(loQueHariaConElTrabajo(estado)!.despido).toBeLessThan(estado.laboral.politica.despido);
    estado.economia.paro -= 0.06;
    estado.popularidad = 20;
    const cambio = loQueHariaConElTrabajo(estado);
    expect(cambio).not.toBeNull();
  });
});
