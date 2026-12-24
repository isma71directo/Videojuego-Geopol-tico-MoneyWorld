/** Lo que un Gobierno decide sobre los tipos de interés (tarea f26-t2). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { MODELO_AVISOS } from '../src/sim/avisos';
import { crearAzar } from '../src/sim/azar';
import { miembrosDe, resultadoDeLaVotacion, votarTipos } from '../src/sim/banco-central';
import config from '../src/sim/config/banco-central.json';
import { avanzarMes, pibNominal } from '../src/sim/economia';
import { crearMotor, type MensajeMotor } from '../src/sim/motor';
import { crearPartida, type Partida } from '../src/sim/partida';
import {
  decidirBanco,
  fechaDeLaReforma,
  mandoDe,
  politicaDe,
  popularidadDeLosTipos,
  posturasDe,
  preverReforma,
  probabilidadDeApoyo,
  probabilidadDePresion,
  proximaReunion,
  puedeNombrar,
  sistemaBancoCentral,
  votacionPrevista,
  votarReforma,
  type AccionBanco,
} from '../src/sim/politica-monetaria';

const leer = (ruta: string) => JSON.parse(readFileSync(resolve(ruta), 'utf8'));
const paises = leer('public/data/paises-2010.json') as ConjuntoPaises;
const gobiernos = leer('public/data/gobiernos-2010.json').paises;
const original = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 3 },
  paises.paises,
  gobiernos,
);
const con = (pais: string): Partida => {
  const partida = structuredClone(original);
  partida.jugador.paisId = pais;
  return partida;
};
const azar = (n = 5) => crearAzar(n);
const si = { ...crearAzar(1), probabilidad: () => true, siguiente: () => 0 };
const no = { ...crearAzar(1), probabilidad: () => false, siguiente: () => 0.999 };
const decidir = (partida: Partida, accion: AccionBanco, suerte = azar()) =>
  decidirBanco(partida, accion, suerte);
/** Llega el día 1 del mes siguiente: se reúnen los bancos centrales. */
function reunion(partida: Partida, suerte = azar()): void {
  const fecha = proximaReunion(partida.fecha);
  partida.fecha = fecha;
  sistemaBancoCentral(
    [
      { ritmo: 'diario', fecha },
      { ritmo: 'mensual', fecha },
    ],
    partida,
    suerte,
  );
}
const hechos = (partida: Partida) => partida.paises[partida.jugador.paisId]!.historial ?? [];

describe('quién decide los tipos', () => {
  it('depende del banco central de cada país', () => {
    const partida = con('ESP');
    expect(mandoDe(partida, 'ESP')).toBe('union');
    expect(mandoDe(partida, 'ECU')).toBe('sigue');
    expect(mandoDe(partida, 'USA')).toBe('independiente');
    expect(mandoDe(partida, 'CHN')).toBe('gobierno');
  });

  it('cada Gobierno solo puede hacer lo suyo', () => {
    const acciones: Record<string, AccionBanco> = {
      ESP: { tipo: 'pedir', sentido: -1 },
      USA: { tipo: 'presionar', sentido: -1 },
      CHN: { tipo: 'fijar', valor: 7 },
    };
    for (const pais of ['ESP', 'USA', 'CHN', 'ECU']) {
      for (const [de, accion] of Object.entries(acciones)) {
        expect(decidir(con(pais), accion), `${pais}: ${accion.tipo}`).toBe(pais === de);
      }
    }
    expect(decidir(con('USA'), { tipo: 'dinero', importe: 1e9 })).toBe(false);
    expect(decidir(con('ESP'), { tipo: 'reformar', independiente: false })).toBe(false);
  });

  it('la próxima reunión es el día 1 del mes siguiente', () => {
    expect(proximaReunion('2010-01-01')).toBe('2010-02-01');
    expect(proximaReunion('2010-12-31')).toBe('2011-01-01');
  });
});

describe('influir en el BCE', () => {
  it('la petición cuenta con el voto propio y con los apoyos conseguidos', () => {
    const partida = con('ESP');
    const antes = votacionPrevista(partida, 'EUR');
    decidir(partida, { tipo: 'pedir', sentido: -1 });
    decidir(partida, { tipo: 'apoyo', pais: 'FRA' }, si);
    decidir(partida, { tipo: 'apoyo', pais: 'DEU' }, no);
    expect(posturasDe(partida)).toEqual({ ESP: -1, FRA: -1 });
    const ahora = votacionPrevista(partida, 'EUR');
    expect(ahora.bajar).toBeGreaterThan(antes.bajar + 0.05);
    // A cada uno se le pide una vez, y otra petición empieza de nuevo.
    expect(decidir(partida, { tipo: 'apoyo', pais: 'DEU' }, si)).toBe(false);
    decidir(partida, { tipo: 'pedir', sentido: 1 });
    expect(politicaDe(partida).apoyos).toEqual({});
  });

  it('apoya mejor a quien le conviene, y cada favor cuesta más que el anterior', () => {
    const partida = con('ESP');
    // Irlanda, con los precios bajando, quiere tipos más bajos que Grecia.
    partida.bancos!.EUR!.tipo = 3;
    const p = (pais: string, sentido: 1 | -1) => probabilidadDeApoyo(partida, 'EUR', pais, sentido);
    expect(p('IRL', -1)).toBeGreaterThan(p('GRC', -1));
    expect(p('GRC', 1)).toBeGreaterThan(p('IRL', 1));
    decidir(partida, { tipo: 'pedir', sentido: 1 });
    const antes = p('IRL', 1);
    for (const pais of ['MLT', 'CYP', 'SVN']) decidir(partida, { tipo: 'apoyo', pais }, no);
    expect(p('IRL', 1)).toBeLessThanOrEqual(antes);
    expect(politicaDe(partida).favores).toBeGreaterThan(0);
  });

  it('con bastantes apoyos, los tipos cambian en la reunión, no antes', () => {
    const partida = con('ESP');
    const { tipo } = partida.bancos!.EUR!;
    decidir(partida, { tipo: 'pedir', sentido: -1 });
    for (const pais of miembrosDe('EUR', {})) decidir(partida, { tipo: 'apoyo', pais }, si);
    expect(partida.bancos!.EUR!.tipo).toBe(tipo);
    const { popularidad } = partida.paises.ESP!;
    reunion(partida);
    expect(partida.bancos!.EUR!.tipo).toBeLessThan(tipo);
    expect(partida.paises.DEU!.economia!.monetaria!.tipo).toBe(partida.bancos!.EUR!.tipo);
    expect(partida.paises.ESP!.popularidad).toBeGreaterThan(popularidad);
    expect(hechos(partida).map((h) => h.tipo)).toEqual(['peticionLograda', 'tiposBajan']);
    // Y la petición se acaba con la reunión.
    expect(politicaDe(partida).peticion).toBeNull();
  });

  it('pedir sin lograrlo cuesta popularidad y confianza (nada es gratis)', () => {
    const [pide, calla] = [con('ESP'), con('ESP')];
    decidir(pide, { tipo: 'pedir', sentido: -1 });
    reunion(pide);
    reunion(calla);
    const [a, b] = [pide.paises.ESP!, calla.paises.ESP!];
    expect(pide.bancos!.EUR!.tipo).toBe(calla.bancos!.EUR!.tipo);
    expect(a.popularidad).toBeCloseTo(b.popularidad - config.politica.peticion.popularidad, 6);
    expect(a.economia!.confianzaEmpresas).toBeLessThan(b.economia!.confianzaEmpresas);
    expect(hechos(pide)[0]!.tipo).toBe('peticionRechazada');
  });

  it('no se gana nada por pedir lo que iba a pasar igualmente', () => {
    const partida = con('ESP');
    const iba = resultadoDeLaVotacion(votarTipos(partida, 'EUR'));
    decidir(partida, { tipo: 'pedir', sentido: iba });
    const { popularidad } = partida.paises.ESP!;
    reunion(partida);
    expect(partida.paises.ESP!.popularidad).toBe(popularidad);
  });
});

describe('un banco independiente', () => {
  it('presionar puede mover los tipos un cuarto de punto, en la reunión', () => {
    const [cede, resiste] = [con('MEX'), con('MEX')];
    const { tipo } = cede.bancos!.MEX!;
    for (const [partida, suerte] of [
      [cede, si],
      [resiste, no],
    ] as const) {
      expect(decidir(partida, { tipo: 'presionar', sentido: -1 })).toBe(true);
      // Una vez al mes.
      expect(decidir(partida, { tipo: 'presionar', sentido: 1 })).toBe(false);
      reunion(partida, suerte);
    }
    expect(cede.bancos!.MEX!.tipo).toBeLessThanOrEqual(tipo - 0.25);
    expect(cede.bancos!.MEX!.tipo).toBeLessThan(resiste.bancos!.MEX!.tipo);
    expect(hechos(resiste).some((h) => h.tipo === 'peticionRechazada')).toBe(true);
    expect(resiste.paises.MEX!.popularidad).toBeLessThan(cede.paises.MEX!.popularidad);
  });

  it('presionar siempre cuesta credibilidad y confianza, y cada vez funciona peor', () => {
    const partida = con('MEX');
    const banco = partida.bancos!.MEX!;
    const { credibilidad } = banco;
    const { confianzaEmpresas } = partida.paises.MEX!.economia!;
    const antes = probabilidadDePresion(partida, 'MEX', -1);
    decidir(partida, { tipo: 'presionar', sentido: -1 });
    expect(banco.credibilidad).toBeLessThan(credibilidad);
    expect(partida.paises.MEX!.economia!.confianzaEmpresas).toBeLessThan(confianzaEmpresas);
    const { tipo } = banco;
    reunion(partida, no);
    banco.tipo = tipo;
    expect(probabilidadDePresion(partida, 'MEX', -1)).toBeLessThan(antes);
  });

  it('al acabar el mandato llega el gobernador elegido, sin más coste', () => {
    const partida = con('GBR');
    const banco = partida.bancos!.GBR!;
    banco.gobernador = { perfil: 'estricto', hasta: '2010-09-01' };
    expect(puedeNombrar(banco, '2010-01-15')).toBe(false);
    expect(decidir(partida, { tipo: 'nombrar', perfil: 'crecimiento' })).toBe(false);
    partida.fecha = '2010-07-10';
    expect(decidir(partida, { tipo: 'nombrar', perfil: 'crecimiento' })).toBe(true);
    reunion(partida);
    expect(banco.gobernador.perfil).toBe('estricto');
    reunion(partida);
    expect(banco.gobernador).toEqual({ perfil: 'crecimiento', hasta: '2015-09-01' });
    expect(hechos(partida).some((h) => h.tipo === 'gobernadorNuevo')).toBe(true);
  });

  it('sustituirlo antes de tiempo cuesta credibilidad, popularidad y confianza', () => {
    const partida = con('GBR');
    const banco = partida.bancos!.GBR!;
    const { credibilidad } = banco;
    const { popularidad } = partida.paises.GBR!;
    expect(decidir(partida, { tipo: 'sustituir', perfil: 'crecimiento' })).toBe(true);
    expect(banco.gobernador.perfil).toBe('crecimiento');
    expect(banco.credibilidad).toBeLessThan(credibilidad - 0.1);
    expect(partida.paises.GBR!.popularidad).toBeLessThan(popularidad - 1);
    // Y no se puede cambiar cada mes.
    expect(decidir(partida, { tipo: 'sustituir', perfil: 'estricto' })).toBe(false);
  });
});

describe('la ley del banco central', () => {
  it('tarda meses en votarse, y por decreto, uno', () => {
    const partida = con('USA');
    expect(fechaDeLaReforma(partida.paises.USA!, '2010-01-10')).toBe('2010-04-10');
    expect(fechaDeLaReforma(partida.paises.CHN!, '2010-01-10')).toBe('2010-02-10');
    decidir(partida, { tipo: 'reformar', independiente: false });
    expect(politicaDe(partida).reforma).toEqual({ independiente: false, vota: '2010-04-01' });
    reunion(partida);
    expect(partida.bancos!.USA!.independiente).toBe(true);
    // Mientras tanto, no se presenta otra.
    expect(decidir(partida, { tipo: 'reformar', independiente: false })).toBe(false);
  });

  it('si se aprueba, el Gobierno fija los tipos; si no, hay que esperar un año', () => {
    for (const [suerte, dependiente] of [
      [si, true],
      [no, false],
    ] as const) {
      const partida = con('USA');
      partida.paises.USA!.camara!.mayoria = dependiente ? 0.4 : -0.4;
      decidir(partida, { tipo: 'reformar', independiente: false });
      for (let m = 0; m < 3; m++) reunion(partida, suerte);
      const votada = hechos(partida).find((h) => h.votacion)!;
      expect(votada.votacion!.ley).toBe('bancoIntervenido');
      expect(votada.tipo).toBe(dependiente ? 'bancoIntervenido' : 'leyBancoRechazada');
      expect(mandoDe(partida, 'USA')).toBe(dependiente ? 'gobierno' : 'independiente');
      expect(votada.popularidad).toBeLessThan(0);
      expect(decidir(partida, { tipo: 'reformar', independiente: dependiente })).toBe(false);
    }
  });

  it('cuanto más prestigio tiene el banco, más difícil es quitarle la independencia', () => {
    const partida = con('USA');
    const estado = partida.paises.USA!;
    const banco = partida.bancos!.USA!;
    const alto = preverReforma(estado, banco, false)!;
    banco.credibilidad = 0.2;
    const bajo = preverReforma(estado, banco, false)!;
    expect(bajo.apoyo).toBeGreaterThan(alto.apoyo + 0.05);
    expect(alto.factores.map((f) => f.factor)).toContain('prestigio');
  });

  it('perder la independencia sube la prima y la inflación esperada (regla 20)', () => {
    const partida = con('CHN');
    const estado = partida.paises.USA!;
    const banco = partida.bancos!.USA!;
    const antes = {
      credibilidad: banco.credibilidad,
      esperada: estado.economia!.inflacionEsperada,
      recargo: estado.mercado!.recargo,
    };
    estado.camara!.vota = false;
    votarReforma(partida, 'USA', false, '2010-05-01', azar());
    expect(banco.independiente).toBe(false);
    expect(banco.credibilidad).toBeLessThan(antes.credibilidad - 0.2);
    expect(estado.economia!.inflacionEsperada).toBeGreaterThan(antes.esperada);
    expect(estado.mercado!.recargo).toBeGreaterThan(antes.recargo + 1);
    // Darle otra vez la independencia no lo arregla de golpe.
    votarReforma(partida, 'USA', true, '2011-05-01', azar());
    expect(banco.independiente).toBe(true);
    expect(banco.credibilidad).toBeLessThan(antes.credibilidad - 0.1);
  });
});

describe('el banco en manos del Gobierno', () => {
  it('el tipo fijado vale desde la próxima reunión, y subirlo cuesta popularidad', () => {
    const partida = con('CHN');
    const banco = partida.bancos!.CHN!;
    const { popularidad } = partida.paises.CHN!;
    decidir(partida, { tipo: 'fijar', valor: 7.25 });
    expect(banco.tipo).toBe(5.25);
    reunion(partida);
    expect(banco.tipo).toBe(7.25);
    expect(banco.ultimo).toEqual({ fecha: '2010-02-01', de: 5.25 });
    expect(partida.paises.CHN!.popularidad).toBeCloseTo(popularidad + popularidadDeLosTipos(2));
    expect(popularidadDeLosTipos(2)).toBeLessThan(-2);
    // Bajarlos gusta, pero menos de lo que cuesta subirlos: ir y volver sale caro.
    expect(popularidadDeLosTipos(-2)).toBeGreaterThan(0);
    expect(popularidadDeLosTipos(-2) + popularidadDeLosTipos(2)).toBeLessThan(-1);
    reunion(partida);
    expect(banco.tipo).toBe(7.25);
  });

  it('no admite tipos imposibles', () => {
    const partida = con('CHN');
    decidir(partida, { tipo: 'fijar', valor: -3 });
    expect(politicaDe(partida).tipo).toBe(0);
    decidir(partida, { tipo: 'fijar', valor: Number.NaN });
    expect(politicaDe(partida).tipo).toBeNull();
  });

  it('un objetivo más alto cuesta credibilidad y solo se cambia una vez al año', () => {
    const [sube, baja] = [con('CHN'), con('CHN')];
    const { credibilidad } = sube.bancos!.CHN!;
    decidir(sube, { tipo: 'objetivo', valor: 8 });
    decidir(baja, { tipo: 'objetivo', valor: 2 });
    expect(sube.bancos!.CHN!.objetivo).toBe(8);
    expect(sube.bancos!.CHN!.credibilidad).toBeLessThan(credibilidad - 0.1);
    expect(baja.bancos!.CHN!.credibilidad).toBeGreaterThan(sube.bancos!.CHN!.credibilidad);
    expect(decidir(sube, { tipo: 'objetivo', valor: 3 })).toBe(false);
    // Y con un objetivo más alto, los precios suben más.
    for (const partida of [sube, baja]) {
      for (let m = 0; m < 36; m++) avanzarMes(partida.paises.CHN!.economia!);
    }
    expect(sube.paises.CHN!.economia!.inflacion).toBeGreaterThan(
      baja.paises.CHN!.economia!.inflacion + 0.01,
    );
  });

  it('crear dinero llega ya a la tesorería y queda anotado', () => {
    const partida = con('CHN');
    const estado = partida.paises.CHN!;
    const { tesoreria } = estado;
    const importe = 0.01 * pibNominal(estado.economia!);
    expect(decidir(partida, { tipo: 'dinero', importe })).toBe(true);
    expect(estado.tesoreria).toBeCloseTo(tesoreria + importe, 0);
    expect(hechos(partida)[0]).toMatchObject({
      tipo: 'dineroNuevo',
      dinero: Math.round(importe),
      banco: { id: 'CHN' },
    });
  });

  it('puede hacerse independiente: gana credibilidad y pierde el control', () => {
    const partida = con('CHN');
    const banco = partida.bancos!.CHN!;
    const { credibilidad } = banco;
    decidir(partida, { tipo: 'reformar', independiente: true });
    reunion(partida);
    expect(mandoDe(partida, 'CHN')).toBe('independiente');
    expect(banco.credibilidad).toBeGreaterThan(credibilidad + 0.05);
    expect(decidir(partida, { tipo: 'fijar', valor: 1 })).toBe(false);
    expect(hechos(partida).find((h) => h.votacion)!.votacion!.decreto).toBe(true);
  });
});

describe('en el motor', () => {
  it('la orden responde con el banco como queda, y una votación en su fecha para el tiempo si se pide', () => {
    const motor = crearMotor({ sistemas: [sistemaBancoCentral] });
    const avisos = structuredClone(MODELO_AVISOS.importante);
    // (Si no se pide, una votación solo avisa: tarea f34-a2.)
    expect(avisos.parlamento.graves).toBe('tarjeta');
    avisos.parlamento.graves = 'para';
    motor.atender({ tipo: 'empezar', partida: con('USA'), avisos });
    const [banco] = motor.atender({
      tipo: 'bancoCentral',
      accion: { tipo: 'reformar', independiente: false },
    });
    expect(banco).toMatchObject({ tipo: 'banco', id: 'USA' });
    expect(motor.atender({ tipo: 'bancoCentral', accion: { tipo: 'fijar', valor: 2 } })).toEqual(
      [],
    );
    motor.atender({ tipo: 'velocidad', velocidad: 3 });
    const mensajes: MensajeMotor[] = [];
    for (let i = 0; i < 2000 && motor.velocidad > 0; i++) mensajes.push(...motor.avanzar(250));
    expect(motor.velocidad).toBe(0);
    expect(motor.partida!.fecha.slice(0, 7)).toBe('2010-04');
    const votada = mensajes
      .flatMap((m) => (m.tipo === 'noticias' ? m.hechos : []))
      .find((h) => h.pais === 'USA' && h.votacion);
    expect(votada).toBeDefined();
  });

  it('las reformas y el dinero nuevo de la IA pasan, pero pocas veces', () => {
    const partida = con('ESP');
    const suerte = azar(4);
    for (let m = 0; m < 60; m++) reunion(partida, suerte);
    const de = (tipo: string) =>
      Object.values(partida.paises)
        .flatMap((estado) => estado.historial ?? [])
        .filter((h) => h.tipo === tipo).length;
    const reformas = de('bancoIntervenido') + de('bancoIndependiente') + de('leyBancoRechazada');
    expect(reformas).toBeLessThan(40);
    expect(de('tiposSuben') + de('tiposBajan')).toBeGreaterThan(10);
  });
});
