import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { diasEntre } from '../src/compartido/fechas';
import type { ConjuntoGobiernos } from '../src/datos/gobiernos';
import type { ConjuntoPaises } from '../src/datos/paises';
import { sistemaAcontecimientos } from '../src/sim/acontecimientos';
import { crearAzar, type Azar } from '../src/sim/azar';
import { sistemaDecisiones } from '../src/sim/decisiones-ia';
import { sistemaMercado } from '../src/sim/deuda';
import { sistemaEconomia } from '../src/sim/economia';
import { fechasSenaladas } from '../src/sim/fechas-senaladas';
import { decidirGobierno } from '../src/sim/gobierno';
import { sistemaHacienda } from '../src/sim/hacienda';
import { DEFINICIONES, IMPUESTOS, valorDelImpuesto, type Impuesto } from '../src/sim/impuestos';
import {
  diaDeVotacion,
  impuestosEnTramite,
  preverTramite,
  registrarImpuestos,
  sePuedeRetirar,
  sistemaMedidas,
} from '../src/sim/medidas';
import type { Gabinete } from '../src/sim/ministros';
import { crearMotor, type MensajeMotor } from '../src/sim/motor';
import {
  cambiosValidos,
  completarCamaras,
  contarVotos,
  escanosDe,
  faltanCamaras,
  olvidar,
  preverVotacion,
  votarImpuestos,
  votoDe,
  type CambioImpuesto,
} from '../src/sim/parlamento';
import { crearPartida, type Partida } from '../src/sim/partida';
import { sistemaPresupuesto, type CambioPresupuesto } from '../src/sim/presupuesto';
import { diaDeLaSemana } from '../src/sim/reloj';
import { sistemaServicios } from '../src/sim/servicios';

const leer = (ruta: string) =>
  JSON.parse(readFileSync(new URL(ruta, import.meta.url), 'utf8')) as never;
const { paises } = leer('../public/data/paises-2010.json') as ConjuntoPaises;
const gobiernos = (leer('../public/data/gobiernos-2010.json') as ConjuntoGobiernos).paises;

/** Una partida de verdad, y copias para cada prueba (crearla cuesta). */
const deEspana = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 24 },
  paises,
  gobiernos,
);
const nueva = (pais = 'ESP'): Partida => {
  const copia = structuredClone(deEspana);
  copia.jugador.paisId = pais;
  return copia;
};
const espana = (partida: Partida) => partida.paises[partida.jugador.paisId]!;

/** Subir el IVA `puntos` puntos. */
const subirIva = (partida: Partida, puntos: number): CambioImpuesto => {
  const { iva } = espana(partida).presupuesto!.impuestos;
  return { tipo: 'impuesto', impuesto: 'iva', valor: { ...iva, general: iva.general + puntos } };
};
const sube = (partida: Partida, k: Impuesto, por: number): CambioImpuesto => ({
  tipo: 'impuesto',
  impuesto: k,
  valor: (valorDelImpuesto(espana(partida).presupuesto!.impuestos, k) as number) * por,
});
/** Un azar en el que el ambiente del día es `n` y los que dudan van de uno en uno. */
const suerte = (n: number): Azar => {
  let i = -1;
  return { ...crearAzar(1), siguiente: () => (i++ < 0 ? n : (i * 0.0667) % 1) };
};

/** De las fechas señaladas, las votaciones. */
const votaciones = (partida: Partida) =>
  fechasSenaladas(partida).filter(({ clase }) => clase === 'votacion');

describe('la cámara de cada país', () => {
  it('España tiene 350 diputados; los que no se saben, según su población', () => {
    expect(espana(nueva()).camara).toEqual({
      escanos: 350,
      mayoria: -0.01,
      vota: true,
      cansancio: 0,
    });
    expect(escanosDe('XXX', 1_000_000)).toBe(100);
    expect(escanosDe('XXX', 10)).toBe(21);
  });

  it('en los regímenes cerrados no se vota: se gobierna por decreto', () => {
    const { paises: estados } = deEspana;
    for (const id of ['CHN', 'SAU', 'CUB', 'PRK'])
      expect(estados[id]!.camara!.vota, id).toBe(false);
    for (const id of ['FRA', 'USA', 'IND', 'BRA']) expect(estados[id]!.camara!.vota, id).toBe(true);
  });

  it('una partida anterior recibe sus cámaras al cargar', () => {
    const partida = nueva();
    for (const estado of Object.values(partida.paises)) delete estado.camara;
    expect(faltanCamaras(partida)).toBe(true);
    completarCamaras(partida, gobiernos);
    expect(faltanCamaras(partida)).toBe(false);
    expect(partida.paises.ESP!.camara).toEqual(deEspana.paises.ESP!.camara);
    expect(partida.paises.CHN!.camara!.vota).toBe(false);
  });
});

describe('lo que se sabe antes de votar', () => {
  it('cuentan la popularidad, cuánto sube y a quién afecta', () => {
    const partida = nueva();
    const con = (popularidad: number, ...cambios: CambioImpuesto[]) =>
      preverVotacion({ ...espana(partida), popularidad }, cambios)!;
    // Con más popularidad, más votos.
    expect(con(60, subirIva(partida, 2)).aFavor).toBeGreaterThan(
      con(20, subirIva(partida, 2)).aFavor,
    );
    // Subir más, menos votos.
    expect(con(45, subirIva(partida, 6)).aFavor).toBeLessThan(con(45, subirIva(partida, 1)).aFavor);
    // Lo que pagan los bancos molesta menos que lo que pagan todos.
    expect(votoDe('banca')).toBeLessThan(votoDe('iva'));
    // La suma de los tres grupos es la cámara.
    const p = con(45, subirIva(partida, 2));
    expect(p.aFavor + p.enContra + p.dudan).toBe(350);
    expect(p.factores.map((f) => f.factor)).toEqual(
      expect.arrayContaining(['base', 'subidas', 'cuentas']),
    );
  });

  it('una tasa pequeña sale con la popularidad de 2010; una subida enorme, no', () => {
    const partida = nueva();
    expect(
      preverVotacion(espana(partida), [sube(partida, 'museos', 1.3)])!.probabilidad,
    ).toBeGreaterThan(0.9);
    expect(preverVotacion(espana(partida), [subirIva(partida, 8)])!.probabilidad).toBe(0);
  });

  it('bajar impuestos gusta, pero con mucho déficit los diputados ponen pegas', () => {
    const partida = nueva();
    const estado = espana(partida);
    const baja = subirIva(partida, -3);
    const conDeficit = preverVotacion(estado, [baja])!;
    const saneado = structuredClone(estado);
    saneado.presupuesto!.ingresos.otrosIngresos += 2e11;
    const sinDeficit = preverVotacion(saneado, [baja])!;
    expect(sinDeficit.aFavor).toBeGreaterThan(conDeficit.aFavor);
    expect(conDeficit.siSale).toBeGreaterThan(0);
    expect(conDeficit.dinero).toBeLessThan(0);
  });

  it('subir por encima de lo que más recauda no sale gratis: quien lo paga lo nota', () => {
    const partida = nueva();
    const tabaco = sube(partida, 'tabaco', 3);
    const p = preverVotacion(espana(partida), [tabaco])!;
    expect(p.factores.find((f) => f.factor === 'subidas')!.valor).toBeLessThan(-0.003);
    expect(p.siSale).toBeLessThan(0);
  });

  it('solo valen los cambios con sentido', () => {
    const { impuestos } = espana(nueva()).presupuesto!;
    const tengo = IMPUESTOS.find((k) => impuestos.activos[k])!;
    const falta = IMPUESTOS.find((k) => !impuestos.activos[k] && DEFINICIONES[k].nuevo > 0)!;
    expect(
      cambiosValidos(
        [
          { tipo: 'crearImpuesto', impuesto: tengo, valor: 5 },
          { tipo: 'quitarImpuesto', impuesto: falta },
          { tipo: 'impuesto', impuesto: 'inventado' as Impuesto, valor: 5 },
          { tipo: 'prestacion', prestacionParado: 5 },
          { tipo: 'crearImpuesto', impuesto: falta, valor: 5 },
          { tipo: 'crearImpuesto', impuesto: falta, valor: 9 },
        ],
        impuestos,
      ),
    ).toEqual([{ tipo: 'crearImpuesto', impuesto: falta, valor: 5 }]);
  });
});

describe('la votación', () => {
  it('los que dudan deciden: con los mismos diputados puede salir que sí o que no', () => {
    const justa = { aFavor: 170, enContra: 165, dudan: 15 };
    const bien = contarVotos(justa, suerte(0.9));
    const mal = contarVotos(justa, suerte(0.1));
    expect(bien.aprobada).toBe(true);
    expect(mal.aprobada).toBe(false);
    for (const { aFavor, enContra, abstenciones } of [bien, mal]) {
      expect(aFavor + enContra + abstenciones).toBe(350);
    }
    // Y la probabilidad que se enseña es la que hay.
    const azar = crearAzar(5);
    const partida = nueva();
    const p = preverVotacion(espana(partida), [subirIva(partida, 3)])!;
    const veces = Array.from({ length: 2000 }, () => contarVotos(p, azar).aprobada);
    expect(veces.filter(Boolean).length / 2000).toBeCloseTo(p.probabilidad, 1);
  });

  it('si sale que sí, el cambio queda ordenado y molesta a quien lo paga', () => {
    const partida = nueva();
    espana(partida).popularidad = 70;
    const cambio = subirIva(partida, 2);
    const hecho = votarImpuestos(partida, [cambio], crearAzar(1))!;
    expect(hecho.tipo).toBe('impuestosAprobados');
    expect(hecho.votacion!.aFavor).toBeGreaterThan(hecho.votacion!.enContra);
    expect(partida.cambiosPresupuesto).toEqual([cambio]);
    expect(espana(partida).popularidad).toBeLessThan(70);
    expect(espana(partida).camara!.cansancio).toBeGreaterThan(0);
    expect(espana(partida).historial!.at(-1)).toBe(hecho);
  });

  it('con poca popularidad y una subida grande, se pierde: no cambia nada y baja la popularidad', () => {
    const partida = nueva();
    const estado = espana(partida);
    estado.popularidad = 20;
    const antes = structuredClone(estado.presupuesto!.impuestos);
    const hecho = votarImpuestos(partida, [subirIva(partida, 6)], crearAzar(1))!;
    expect(hecho.tipo).toBe('impuestosRechazados');
    expect(partida.cambiosPresupuesto).toBeUndefined();
    expect(estado.presupuesto!.impuestos).toEqual(antes);
    expect(estado.popularidad).toBeLessThan(18);
  });

  it('repetir una votación perdida o subir a trocitos sale cada vez peor; con el tiempo se olvida', () => {
    const partida = nueva();
    const estado = espana(partida);
    const cambio = subirIva(partida, 6);
    const antes = preverVotacion(estado, [cambio])!.apoyo;
    votarImpuestos(partida, [cambio], crearAzar(1));
    estado.popularidad = deEspana.paises.ESP!.popularidad;
    const despues = preverVotacion(estado, [cambio])!.apoyo;
    expect(despues).toBeLessThan(antes - 0.015);
    for (let mes = 0; mes < 36; mes++) olvidar(estado.camara!);
    expect(preverVotacion(estado, [cambio])!.apoyo).toBeCloseTo(antes, 2);
  });

  it('por decreto siempre sale, pero la misma subida molesta más', () => {
    const cuba = nueva('CUB');
    const estado = espana(cuba);
    const cambio = sube(cuba, 'tabaco', 1.5);
    const votada = preverVotacion({ ...estado, camara: { ...estado.camara!, vota: true } }, [
      cambio,
    ])!;
    const popularidad = estado.popularidad;
    const hecho = votarImpuestos(cuba, [cambio], crearAzar(1))!;
    expect(hecho.tipo).toBe('impuestosDecreto');
    expect(hecho.votacion).toMatchObject({ decreto: true, aprobada: true });
    expect(popularidad - estado.popularidad).toBeGreaterThan(-votada.siSale);
  });

  it('el motor responde al momento cuando se aprueba por decreto', () => {
    const partida = nueva('CUB');
    const motor = crearMotor();
    motor.atender({ tipo: 'empezar', partida });
    const orden = { tipo: 'votarImpuestos', cambios: [sube(partida, 'tabaco', 1.5)] } as const;
    const [mensaje] = motor.atender({ ...orden, cambios: [...orden.cambios] });
    expect(mensaje).toMatchObject({ tipo: 'noticias', propio: { camara: { vota: false } } });
    // Sin nada que votar, no pasa nada.
    expect(motor.atender({ tipo: 'votarImpuestos', cambios: [] })).toEqual([]);
  });
});

describe('una ley de impuestos se vota en su fecha (tarea f34-a2)', () => {
  const registrar = (partida: Partida, ...cambios: CambioPresupuesto[]) =>
    registrarImpuestos(partida, cambios, crearAzar(1))?.tramite;
  const elDia = (partida: Partida, { vota }: { vota: string }, semilla = 1): void => {
    partida.fecha = vota;
    sistemaMedidas([{ ritmo: 'diario', fecha: vota }], partida, crearAzar(semilla));
  };

  it('se registra, no cambia nada y se vota unas semanas después, nunca en fin de semana', () => {
    const partida = nueva();
    const estado = espana(partida);
    const { popularidad } = estado;
    const cambio = subirIva(partida, 1);
    const ley = registrar(partida, cambio)!;
    expect(partida.cambiosPresupuesto).toBeUndefined();
    expect(estado.popularidad).toBe(popularidad);
    expect(diasEntre(partida.fecha, ley.vota)).toBeGreaterThanOrEqual(30);
    for (let d = 0; d < 7; d++) {
      const vota = diaDeVotacion(`2010-03-0${d + 1}`, 30);
      expect(diaDeLaSemana(vota), vota).toBeLessThan(5);
    }
    // Lo que está en trámite no se puede volver a llevar; otra cosa, sí.
    expect(registrar(partida, cambio)).toBeUndefined();
    expect(registrar(partida, cambio, sube(partida, 'tabaco', 1.1))!.cambios).toHaveLength(1);
    // Y sale en la agenda.
    expect(votaciones(partida).map(({ clase, dia }) => [clase, dia])).toEqual([
      ['votacion', ley.vota],
      ['votacion', ley.vota],
    ]);
    // El día anterior todavía no; el suyo, sí.
    sistemaMedidas([{ ritmo: 'diario', fecha: '2010-01-20' }], partida, crearAzar(1));
    expect(impuestosEnTramite(estado.gabinete)).toHaveLength(2);
    estado.popularidad = 75;
    elDia(partida, ley);
    expect(impuestosEnTramite(estado.gabinete)).toHaveLength(0);
    const votadas = estado.historial!.filter((h) => h.votacion);
    expect(votadas.map(({ fecha }) => fecha)).toEqual([ley.vota, ley.vota]);
    expect(votadas[0]!.tipo).toBe('impuestosAprobados');
    expect(partida.cambiosPresupuesto).toContainEqual(cambio);
  });

  it('cuenta el apoyo del día: si mientras tanto se pierde popularidad, la misma ley se pierde', () => {
    const vota = (popularidad: number) => {
      const partida = nueva();
      espana(partida).popularidad = 70;
      const ley = registrar(partida, subirIva(partida, 2))!;
      const antes = preverTramite(espana(partida), ley)!.probabilidad;
      espana(partida).popularidad = popularidad;
      elDia(partida, ley);
      return { antes, tipo: espana(partida).historial!.at(-1)!.tipo };
    };
    expect(vota(70)).toEqual({ antes: vota(20).antes, tipo: 'impuestosAprobados' });
    expect(vota(20).antes).toBeGreaterThan(0.9);
    expect(vota(20).tipo).toBe('impuestosRechazados');
  });

  it('se puede explicar con una campaña, una vez, y suma votos ese día', () => {
    const partida = nueva();
    const estado = espana(partida);
    const ley = registrar(partida, subirIva(partida, 3))!;
    const antes = preverTramite(estado, ley)!;
    const caja = estado.tesoreria;
    const explicar = { tipo: 'campana', sobre: { tramite: ley.id } } as const;
    expect(decidirGobierno(partida, explicar, crearAzar(1))).toBe(true);
    expect(estado.tesoreria).toBeLessThan(caja);
    expect(preverTramite(estado, ley)!.aFavor).toBeGreaterThan(antes.aFavor);
    expect(decidirGobierno(partida, explicar, crearAzar(1))).toBe(false);
  });

  it('retirarla cuesta algo de popularidad, pero menos que perder la votación', () => {
    const partida = nueva();
    const estado = espana(partida);
    const ley = registrar(partida, subirIva(partida, 6))!;
    const { popularidad } = estado;
    const retirar = { tipo: 'retirar', tramite: ley.id } as const;
    expect(decidirGobierno(partida, retirar, crearAzar(1))).toBe(true);
    const cuesta = popularidad - estado.popularidad;
    expect(cuesta).toBeGreaterThan(0);
    expect(cuesta).toBeLessThan(-preverTramite(estado, ley)!.siSePierde);
    expect(estado.historial!.at(-1)!.tipo).toBe('leyRetirada');
    expect(votaciones(partida)).toEqual([]);
    expect(decidirGobierno(partida, retirar, crearAzar(1))).toBe(false);
    // Ya no se vota, y se puede volver a presentar.
    elDia(partida, ley);
    expect(estado.historial!.filter((h) => h.votacion)).toEqual([]);
    expect(registrar(partida, subirIva(partida, 6))).toBeDefined();
  });

  it('una orden que ya vale no se retira, pero un proyecto de ley, sí', () => {
    expect(sePuedeRetirar({ via: 'proyecto' })).toBe(true);
    expect(sePuedeRetirar({ via: 'decretoLey' })).toBe(false);
    expect(sePuedeRetirar({ via: 'orden' })).toBe(false);
  });

  it('en el motor: se registra, no se para la partida y llega el resultado en su día', () => {
    const partida = nueva();
    espana(partida).popularidad = 80;
    const motor = crearMotor({ sistemas: [sistemaMedidas] });
    motor.atender({ tipo: 'empezar', partida });
    const [mensaje] = motor.atender({ tipo: 'votarImpuestos', cambios: [subirIva(partida, 1)] });
    const [ley] = impuestosEnTramite(
      (mensaje as { propio: { gabinete: Gabinete } }).propio.gabinete,
    );
    motor.atender({ tipo: 'velocidad', velocidad: 3 });
    const mensajes: MensajeMotor[] = [];
    while (motor.partida!.fecha <= ley!.vota && motor.velocidad > 0) {
      mensajes.push(...motor.avanzar(250));
    }
    expect(motor.velocidad).toBe(3);
    const votada = mensajes
      .flatMap((m) => (m.tipo === 'noticias' ? m.hechos : []))
      .find((h) => h.votacion);
    expect(votada).toMatchObject({ fecha: ley!.vota, tipo: 'impuestosAprobados' });
    // Con lo que cambia en el Gobierno y lo que se esperaba, para compararlo.
    expect(mensajes.some((m) => m.tipo === 'gobierno')).toBe(true);
    expect(motor.partida!.paises.ESP!.presupuesto!.efectos!.prevista).toBeDefined();
  });
});

describe('los gobiernos de la IA', () => {
  it('llevan sus subidas a votar: unas se pierden, y algunos crean impuestos nuevos', () => {
    const motor = crearMotor({
      sistemas: [
        sistemaDecisiones,
        sistemaAcontecimientos,
        sistemaEconomia,
        sistemaPresupuesto,
        sistemaMercado,
        sistemaHacienda,
        sistemaServicios,
      ],
    });
    motor.atender({ tipo: 'empezar', partida: nueva(), pausaAutomatica: false });
    motor.atender({ tipo: 'velocidad', velocidad: 3 });
    const hechos: { tipo: string; pais: string; votacion?: { cambios: CambioImpuesto[] } }[] = [];
    const de = (tipo: string) => hechos.filter((h) => h.tipo === tipo);
    // (En dos años suelen perderse entre 3 y 11, según el azar: se da un año más por si son pocas.)
    const bastan = (): boolean =>
      motor.partida!.fecha >= '2012-01-03' &&
      de('impuestosRechazados').length > 2 &&
      de('impuestoNuevo').length > 2;
    while (motor.partida!.fecha < '2013-01-03' && !bastan()) {
      for (const m of motor.avanzar(400)) if (m.tipo === 'noticias') hechos.push(...m.hechos);
    }
    const perdidas = de('impuestosRechazados');
    const nuevos = de('impuestoNuevo');
    expect(perdidas.length).toBeGreaterThan(2);
    expect(nuevos.length).toBeGreaterThan(2);
    for (const { pais, votacion } of nuevos) {
      const { impuestos } = motor.partida!.paises[pais]!.presupuesto!;
      expect(impuestos.activos[votacion!.cambios[0]!.impuesto], pais).toBe(true);
    }
    // En el país del jugador no decide la IA.
    expect(hechos.some((h) => h.pais === 'ESP' && h.votacion)).toBe(false);
  });
});
