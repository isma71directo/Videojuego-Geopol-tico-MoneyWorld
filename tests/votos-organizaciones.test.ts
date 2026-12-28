// @vitest-environment happy-dom
/** Lo que se propone y se vota en las organizaciones internacionales (Fase 61, tarea f61-t2). */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { malestar, type Acontecimiento, type PaisConDatos } from '../src/sim/acontecimientos';
import { crearAzar, type Azar } from '../src/sim/azar';
import config from '../src/sim/config/votos-organizaciones.json';
import { sistemaOrganizaciones } from '../src/sim/decidir-organizaciones';
import {
  decidirOrganizaciones,
  loQueCuestaLaMision,
  loQueDaElConvenio,
  presentar,
  preverConvencer,
  preverPropuestaOrg,
  propuestasCadaDia,
  propuestasCadaMes,
  puedeVotar,
  votar,
  type AccionOrg,
  type HechoOrg,
} from '../src/sim/decidir-propuestas';
import { sumarMeses } from '../src/sim/efectos';
import { fechasSenaladas } from '../src/sim/fechas-senaladas';
import { archivoDe, aTexto, deTexto } from '../src/sim/guardado';
import { mapaDe } from '../src/sim/libre-comercio';
import {
  consejoDe,
  FICHAS_ORG,
  FIJOS,
  ORGS,
  TIPOS_PROPUESTA,
  type Org,
} from '../src/sim/organizaciones';
import { crearMotor } from '../src/sim/motor';
import { crearPartida, type Partida } from '../src/sim/partida';
import { apuntarEntre, relacionEntre } from '../src/sim/relaciones';
import {
  importeDeLaAyuda,
  loQueHaHecho,
  loQuePone,
  probabilidadDeAprobar,
  razonesDelVoto,
  seAprueba,
  votosPrevistos,
  type PropuestaOrg,
  type QueSePide,
  type Voto,
} from '../src/sim/votos-organizaciones';
import { cerrarVentanas } from '../src/ui/componentes/ventana';
import type { OpcionesDiplomacia } from '../src/ui/diplomacia-vista';
import { vistaEnVigor } from '../src/ui/en-vigor-vista';
import { entradasDe } from '../src/ui/entradas-agenda';
import { detalleDe, titularDe } from '../src/ui/hechos-vista';
import { mirarOrg } from '../src/ui/nombres-organizaciones';
import { mirarPropuesta, prepararPropuesta, vistaVotaciones } from '../src/ui/votaciones-vista';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
const crear = (paisId = 'ESP', eventosHistoricos = false): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos, semilla: 61 },
    conjunto.paises,
    gobiernos,
  );
const hechas = new Map<string, Partida>();
const nueva = (paisId = 'ESP'): Partida => {
  if (!hechas.has(paisId)) hechas.set(paisId, crear(paisId));
  return structuredClone(hechas.get(paisId)!);
};
/** Un azar que siempre dice lo mismo. */
const fijo = (n: number): Azar => Object.assign(crearAzar(1), { siguiente: () => n });
const pais = (partida: Partida, id = partida.jugador.paisId): PaisConDatos =>
  partida.paises[id] as PaisConDatos;
const imagen = (partida: Partida): number =>
  (pais(partida).imagen!.hechos ?? []).reduce((t, x) => t + x.puntos, 0);
const hacer = (partida: Partida, accion: AccionOrg, azar = fijo(0.5)): Acontecimiento | boolean =>
  decidirOrganizaciones(partida, partida.jugador.paisId, accion, azar);
const laDe = (partida: Partida, de: string): PropuestaOrg =>
  partida.propuestasOrg!.find((p) => p.de === de)!;
/** Se propone y se vota hoy mismo; con «todos», lo que vota cada uno. */
function aprobar(partida: Partida, de: string, q: QueSePide, todos = 99): Acontecimiento {
  presentar(partida, de, q);
  const p = laDe(partida, de);
  const otros = Object.fromEntries(Object.keys(partida.paises).map((id) => [id, todos]));
  partida.fecha = p.fecha;
  return votar(partida, { ...p, otros }, fijo(0.5));
}
/** La misión que se ha aprobado en la partida (sin contar la de 2010, Fase 62). */
const nuevaMision = (partida: Partida) => partida.misionesPaz!.find((m) => m.tenia === undefined)!;
const SUELTO = /juego\.|\{\w+\}|undefined|NaN|\bPIB\b/;
afterEach(() => cerrarVentanas());

describe('qué vota cada país', () => {
  const partida = nueva();
  const puntos = (q: QueSePide & { de: string }, id: string): number =>
    votosPrevistos(partida, { id: 'x', fecha: partida.fecha, ...q }).find((x) => x.pais === id)!
      .puntos;
  it('depende de lo que ha hecho el otro y de cómo se lleva con él', () => {
    const contraCorea = { org: 'onu', tipo: 'condena', a: 'PRK', de: 'FRA' } as const;
    expect(loQueHaHecho(partida, 'PRK').map((x) => x.motivo)).toEqual(['libertades', 'nuclear']);
    expect(puntos(contraCorea, 'KOR')).toBeGreaterThan(puntos(contraCorea, 'IND'));
    expect(puntos(contraCorea, 'CHN')).toBeLessThan(-config.umbral);
    // (Sin motivo, casi nadie la apoya.)
    const contraUruguay = preverPropuestaOrg(partida, 'ESP', {
      ...{ org: 'onu', tipo: 'condena', a: 'URY' },
    });
    expect(contraUruguay.probabilidad).toBeLessThan(0.01);
  });
  it('los motivos suman lo que vota', () => {
    const p: PropuestaOrg = {
      ...{ id: 'x', org: 'onu', tipo: 'sancion', nivel: 2, a: 'IRN', de: 'USA' },
      fecha: partida.fecha,
    };
    for (const { pais: id, puntos: n } of votosPrevistos(partida, p)) {
      if (id === 'USA') continue;
      const suma = razonesDelVoto(partida, p, id).reduce((t, x) => t + x.puntos, 0);
      expect(n, id).toBeCloseTo(suma, 5);
    }
    // (Quien vende mucho al castigado lo piensa más.)
    expect(razonesDelVoto(partida, p, 'TUR').some((x) => x.motivo === 'vende')).toBe(true);
  });
  it('quien no para de proponer cansa', () => {
    const cansada = nueva();
    const p = { id: 'x', org: 'onu', tipo: 'condena', a: 'PRK', de: 'ESP', fecha: '' } as const;
    const antes = razonesDelVoto(cansada, p, 'FRA').reduce((t, x) => t + x.puntos, 0);
    cansada.votadas = Array.from({ length: 4 }, (_, i) => ({
      ...{ id: `v${i}`, org: 'onu' as const, tipo: 'condena' as const, de: 'ESP', a: 'PRK' },
      ...{ fecha: cansada.fecha, sale: true, si: [], no: [], abs: [] },
    }));
    const razones = razonesDelVoto(cansada, p, 'FRA');
    expect(razones.reduce((t, x) => t + x.puntos, 0)).toBeCloseTo(antes - 18, 5);
  });
});

describe('las reglas', () => {
  const partida = nueva();
  const recuento = (si: string[], no: string[], abs: string[] = []) => ({ si, no, abs });
  it('en el Consejo de Seguridad hacen falta nueve, y basta un veto para que no salga', () => {
    const q = { org: 'onu', tipo: 'sancion', a: 'IRN', nivel: 1 } as const;
    const todos = consejoDe(partida);
    expect(seAprueba(partida, q, recuento(todos, []))).toBe(true);
    const sinRusia = todos.filter((id) => id !== 'RUS');
    expect(seAprueba(partida, q, recuento(sinRusia, ['RUS']))).toBe(false);
    expect(seAprueba(partida, q, recuento(sinRusia, [], ['RUS']))).toBe(true);
    const [uno, ...resto] = todos.filter((id) => !FIJOS.includes(id));
    expect(seAprueba(partida, q, recuento([...FIJOS, ...resto], [uno!]))).toBe(true);
    expect(seAprueba(partida, q, recuento(todos.slice(0, 8), [], todos.slice(8)))).toBe(false);
  });
  it('en la OTAN nadie puede oponerse, y en el FMI cada voto pesa según la economía', () => {
    const otan = { org: 'otan', tipo: 'condena', a: 'IRN' } as const;
    expect(seAprueba(partida, otan, recuento(['USA', 'FRA', 'DEU'], ['ISL']))).toBe(false);
    expect(seAprueba(partida, otan, recuento(['USA', 'FRA', 'DEU'], [], ['ISL']))).toBe(true);
    const fmi = { org: 'fmi', tipo: 'ayuda', a: 'HTI', nivel: 1 } as const;
    expect(seAprueba(partida, fmi, recuento(['USA'], ['TGO', 'BEN', 'MLI', 'NER']))).toBe(true);
  });
  it('la probabilidad que se enseña es la que hay de verdad', () => {
    const casos: [string, QueSePide][] = [
      ['USA', { org: 'onu', tipo: 'sancion', a: 'IRN', nivel: 1 }],
      ['FRA', { org: 'onu', tipo: 'condena', a: 'CUB' }],
      ['DEU', { org: 'ue', tipo: 'acuerdo', acuerdo: 'estimulo' }],
      ['SAU', { org: 'opep', tipo: 'petroleo', nivel: 1 }],
      ['CHN', { org: 'fmi', tipo: 'ayuda', a: 'PER', nivel: 3 }],
    ];
    const azar = crearAzar(7);
    for (const [de, q] of casos) {
      const p: PropuestaOrg = { ...q, id: 'x', de, fecha: partida.fecha };
      // (Con más dudas, para que no salga siempre lo mismo.)
      const votos = votosPrevistos(partida, p).map((x, i) =>
        i % 3 ? x : { ...x, si: 0.4, no: 0.12 },
      );
      let salen = 0;
      const VECES = 3000;
      for (let i = 0; i < VECES; i++) {
        const r: Record<Voto, string[]> = { si: [], no: [], abs: [] };
        for (const x of votos) {
          const n = azar.siguiente();
          r[n < x.si ? 'si' : n >= 1 - x.no ? 'no' : 'abs'].push(x.pais);
        }
        salen += Number(seAprueba(partida, p, r));
      }
      expect(
        Math.abs(probabilidadDeAprobar(partida, p, votos) - salen / VECES),
        `${q.org} ${q.tipo}`,
      ).toBeLessThan(0.04);
    }
  });
});

describe('proponer', () => {
  it('queda en la agenda, se vota su día y, si sale, se hace', () => {
    const partida = nueva();
    const q = { org: 'onu', tipo: 'condena', a: 'PRK' } as const;
    const previsto = preverPropuestaOrg(partida, 'ESP', q);
    expect(previsto.no).toBeNull();
    expect(previsto.probabilidad).toBeGreaterThan(0.9);
    expect(hacer(partida, { propone: q })).toBeTruthy();
    const p = laDe(partida, 'ESP');
    expect(p.fecha).toBe(previsto.fecha);
    expect(fechasSenaladas(partida).find((x) => x.clase === 'votacionOrg')!.dia).toBe(p.fecha);
    expect(
      entradasDe(partida).find((x) => x.ir === 'organizaciones/votaciones')!.texto,
    ).not.toMatch(SUELTO);
    expect(preverPropuestaOrg(partida, 'ESP', q).no).toBe('yaHay');
    const antes = partida.paises.PRK!.popularidad;
    partida.fecha = p.fecha;
    propuestasCadaDia(partida, p.fecha, fijo(0.5));
    expect(partida.propuestasOrg).toBeUndefined();
    expect(partida.votadas!.at(-1)).toMatchObject({ id: p.id, sale: true });
    expect(partida.paises.PRK!.popularidad).toBeLessThan(antes);
    // (Y Corea del Norte lo recuerda.)
    expect(relacionEntre(partida, 'ESP', 'PRK')).toBeLessThan(relacionEntre(nueva(), 'ESP', 'PRK'));
    expect(preverPropuestaOrg(partida, 'ESP', q).no).toBe('pronto');
  });
  it('si se hace mal, empeora: perder la votación cuesta popularidad e imagen', () => {
    const partida = nueva();
    const antes = pais(partida).popularidad;
    hacer(partida, { propone: { org: 'onu', tipo: 'condena', a: 'URY' } });
    const hecho = votar(partida, laDe(partida, 'ESP'), fijo(0.5));
    expect(hecho.diplomacia!.organizacion!.sale).toBe(false);
    expect(pais(partida).popularidad).toBeLessThan(antes);
    expect(imagen(partida)).toBeLessThan(0);
    expect(relacionEntre(partida, 'ESP', 'URY')).toBeLessThan(relacionEntre(nueva(), 'ESP', 'URY'));
  });
  it('no se puede proponer cualquier cosa', () => {
    const partida = nueva();
    const no = (q: QueSePide) => preverPropuestaOrg(partida, 'ESP', q).no;
    expect(no({ org: 'opep', tipo: 'petroleo', nivel: 1 })).toBe('noMiembro');
    expect(no({ org: 'otan', tipo: 'ayuda', a: 'HTI', nivel: 1 })).toBe('noSePuede');
    expect(no({ org: 'ue', tipo: 'acuerdo', acuerdo: 'comercio' })).toBe('noSePuede');
    expect(no({ org: 'onu', tipo: 'condena', a: 'ESP' })).toBe('mismo');
    expect(no({ org: 'onu', tipo: 'levanta', a: 'IRN' })).toBe('noHay');
    expect(no({ org: 'onu', tipo: 'ayuda', a: 'CHE', nivel: 1 })).toBe('rico');
    expect(no({ org: 'onu', tipo: 'mision', a: 'CHE', nivel: 1 })).toBe('tranquilo');
    for (const propone of [
      { org: 'x', tipo: 'condena', a: 'PRK' },
      { org: 'onu', tipo: 'x', a: 'PRK' },
      { org: 'onu', tipo: 'condena', a: 'XXX' },
      { org: 'onu', tipo: 'sancion', a: 'PRK', nivel: NaN },
      undefined,
    ])
      expect(hacer(partida, { propone } as unknown as AccionOrg)).toBe(false);
    expect(partida.propuestasOrg).toBeUndefined();
  });
  it('quien no está en el Consejo de Seguridad necesita que se la presente un amigo', () => {
    const partida = nueva();
    const q = { org: 'onu', tipo: 'sancion', a: 'IRN', nivel: 1 } as const;
    const { presenta } = preverPropuestaOrg(partida, 'ESP', q);
    expect(consejoDe(partida)).toContain(presenta);
    hacer(partida, { propone: q });
    expect(puedeVotar(partida, laDe(partida, 'ESP'))).toBe(false);
    // (Sin ningún amigo en el Consejo, nadie la presenta.)
    for (const id of consejoDe(partida))
      apuntarEntre(partida, 'ESP', id, { tipo: 'conflicto', puntos: -80, meses: 60 });
    delete partida.propuestasOrg;
    expect(preverPropuestaOrg(partida, 'ESP', q).no).toBe('nadie');
  });
});

describe('votar y convencer', () => {
  it('el voto propio cambia la relación; con veto, basta para que no salga', () => {
    const partida = nueva('FRA');
    presentar(partida, 'USA', { org: 'onu', tipo: 'sancion', a: 'IRN', nivel: 1 });
    const { id } = laDe(partida, 'USA');
    const antes = relacionEntre(partida, 'FRA', 'USA');
    expect(hacer(partida, { vota: { id, voto: 'no' } })).toBe(true);
    const hecho = votar(partida, laDe(partida, 'USA'), fijo(0.5));
    expect(hecho.diplomacia!.organizacion).toMatchObject({ sale: false, veta: ['FRA'], mio: 'no' });
    expect(partida.castigos).toBeUndefined();
    expect(relacionEntre(partida, 'FRA', 'USA')).toBeLessThan(antes - 5);
    expect(imagen(partida)).toBeLessThan(0);
  });
  it('sin decidir, cuenta como abstención y nadie se molesta', () => {
    const partida = nueva('FRA');
    presentar(partida, 'USA', { org: 'onu', tipo: 'sancion', a: 'IRN', nivel: 1 });
    const antes = relacionEntre(partida, 'FRA', 'USA');
    votar(partida, laDe(partida, 'USA'), fijo(0.5));
    expect(partida.votadas!.at(-1)!.abs).toContain('FRA');
    expect(relacionEntre(partida, 'FRA', 'USA')).toBeCloseTo(antes, 5);
  });
  it('se puede dar dinero, pedir un favor o presionar, y nada es gratis', () => {
    const partida = nueva('FRA');
    hacer(partida, { propone: { org: 'onu', tipo: 'sancion', a: 'PRK', nivel: 2 } });
    const de = (): PropuestaOrg => laDe(partida, 'FRA');
    const previsto = (id: string) => votosPrevistos(partida, de()).find((x) => x.pais === id)!;
    const { id } = de();
    // El dinero: se gasta ya.
    const [caja, antes] = [pais(partida).tesoreria, previsto('LBN')];
    const { coste, puntos } = preverConvencer(partida, de(), 'LBN', 'dinero');
    expect(hacer(partida, { convence: { id, pais: 'LBN', medio: 'dinero' } })).toBe(true);
    expect(pais(partida).tesoreria).toBeCloseTo(caja - coste, -3);
    expect(previsto('LBN').puntos).toBeCloseTo(antes.puntos + puntos, 5);
    // El favor: hay que devolverlo.
    expect(hacer(partida, { convence: { id, pais: 'RUS', medio: 'favor' } })).toBe(true);
    expect(partida.favores!.RUS).toBe(sumarMeses(partida.fecha, config.convencer.favor.meses));
    // La presión: baja la relación, y puede salir al revés.
    const relacion = relacionEntre(partida, 'FRA', 'CHN');
    const china = previsto('CHN').puntos;
    expect(hacer(partida, { convence: { id, pais: 'CHN', medio: 'presion' } }, fijo(0))).toBe(true);
    expect(previsto('CHN').puntos).toBeLessThan(china);
    expect(relacionEntre(partida, 'FRA', 'CHN')).toBeLessThan(relacion);
    // Una vez por país.
    expect(hacer(partida, { convence: { id, pais: 'LBN', medio: 'favor' } })).toBe(false);
  });
  it('si se sabe que se ha pagado un voto, se pierde y baja la imagen', () => {
    const partida = nueva('FRA');
    hacer(partida, { propone: { org: 'onu', tipo: 'sancion', a: 'PRK', nivel: 2 } });
    const { id } = laDe(partida, 'FRA');
    hacer(partida, { convence: { id, pais: 'LBN', medio: 'dinero' } }, fijo(0));
    expect(laDe(partida, 'FRA').convencidos!.LBN!.puntos).toBeLessThan(0);
    expect(imagen(partida)).toBeLessThan(-2);
  });
  it('quien no devuelve un favor pierde un amigo', () => {
    const pide = (voto: Voto): Partida => {
      const partida = nueva();
      partida.favores = { DEU: sumarMeses(partida.fecha, 12) };
      presentar(partida, 'DEU', { org: 'ue', tipo: 'acuerdo', acuerdo: 'paraisos' });
      expect(laDe(partida, 'DEU').favor).toBe(true);
      hacer(partida, { vota: { id: laDe(partida, 'DEU').id, voto } });
      votar(partida, laDe(partida, 'DEU'), fijo(0.5));
      expect(partida.favores).toBeUndefined();
      return partida;
    };
    const [cumple, falla] = [pide('si'), pide('no')];
    expect(
      relacionEntre(cumple, 'ESP', 'DEU') - relacionEntre(falla, 'ESP', 'DEU'),
    ).toBeGreaterThan(14);
    expect(imagen(falla)).toBeLessThan(0);
  });
});

describe('lo que se aprueba', () => {
  it('las sanciones las aplican todos, y al quitarlas se vuelve a comerciar', () => {
    const partida = nueva();
    aprobar(partida, 'USA', { org: 'onu', tipo: 'sancion', a: 'IRN', nivel: 2 });
    const [castigo] = partida.castigos!;
    expect(castigo).toMatchObject({ a: 'IRN', nivel: 2, motivo: 'nuclear' });
    expect(castigo!.quienes).toContain('ESP');
    const trato = () => mapaDe(partida).entre('ESP', 'IRN').cierra;
    expect(trato()).toBeGreaterThan(0);
    aprobar(partida, 'CHN', { org: 'onu', tipo: 'levanta', a: 'IRN' });
    expect(partida.castigos).toBeUndefined();
    expect(trato()).toBe(0);
  });
  it('no cumplir lo votado cuesta imagen y relaciones', () => {
    const partida = nueva();
    aprobar(partida, 'USA', { org: 'onu', tipo: 'sancion', a: 'IRN', nivel: 1 });
    const { id } = partida.castigos![0]!;
    const [antes, usa] = [imagen(partida), relacionEntre(partida, 'ESP', 'USA')];
    expect(hacer(partida, { cumple: { castigo: id, si: false } })).toBe(true);
    expect(partida.castigos![0]!.quienes).not.toContain('ESP');
    expect(imagen(partida)).toBeLessThan(antes);
    expect(relacionEntre(partida, 'ESP', 'USA')).toBeLessThan(usa);
    expect(hacer(partida, { cumple: { castigo: id, si: false } })).toBe(false);
  });
  it('el castigado puede ceder: pierde popularidad, y ya no hay motivo para seguir', () => {
    const partida = nueva('IRN');
    aprobar(partida, 'USA', { org: 'onu', tipo: 'sancion', a: 'IRN', nivel: 1 });
    const q = { org: 'onu', tipo: 'levanta', a: 'IRN' } as const;
    const antes = preverPropuestaOrg(partida, 'CHN', q).probabilidad;
    const popularidad = pais(partida).popularidad;
    expect(hacer(partida, { cede: 'nuclear' })).toBeTruthy();
    expect(pais(partida).popularidad).toBeLessThan(popularidad);
    expect(preverPropuestaOrg(partida, 'CHN', q).probabilidad).toBeGreaterThan(antes + 0.3);
    expect(hacer(partida, { cede: 'nuclear' })).toBe(false);
  });
  it('la ayuda la ponen quienes votan a favor, ni un dólar más ni menos', () => {
    const partida = nueva();
    const q = { org: 'onu', tipo: 'ayuda', a: 'HTI', nivel: 3 } as const;
    const cajas = Object.fromEntries(
      Object.entries(partida.paises).map(([id, x]) => [id, x.tesoreria]),
    );
    const debe = loQuePone(partida, q, 'ESP');
    hacer(partida, { propone: q });
    votar(partida, { ...laDe(partida, 'ESP'), otros: { USA: -99 } }, fijo(0.5));
    const llega = partida.paises.HTI!.tesoreria - cajas.HTI!;
    const ponen = Object.keys(cajas)
      .filter((id) => id !== 'HTI')
      .reduce((n, id) => n + cajas[id]! - partida.paises[id]!.tesoreria, 0);
    expect(debe).toBeGreaterThan(1e6);
    expect(cajas.ESP! - pais(partida).tesoreria).toBeCloseTo(debe, -2);
    expect(partida.paises.USA!.tesoreria).toBe(cajas.USA);
    expect(llega / ponen).toBeCloseTo(1, 3);
    expect(llega).toBeLessThan(importeDeLaAyuda(partida, q));
  });
  it('una misión de paz calma, cuesta a todos, y enviar soldados tiene su riesgo', () => {
    const partida = nueva();
    const antes = malestar(pais(partida, 'SDN'));
    aprobar(partida, 'FRA', { org: 'onu', tipo: 'mision', a: 'SDN', nivel: 2 });
    propuestasCadaMes(partida, fijo(0.99));
    expect(malestar(pais(partida, 'SDN'))).toBeCloseTo(antes - config.mision.calma[1]!, 5);
    const m = nuevaMision(partida);
    const sin = loQueCuestaLaMision(partida, m, 'ESP');
    expect(hacer(partida, { soldados: { mision: m.id, nivel: 3 } })).toBe(true);
    const con = nuevaMision(partida);
    expect(loQueCuestaLaMision(partida, con, 'ESP')).toBeGreaterThan(10 * sin);
    const imagenAntes = imagen(partida);
    propuestasCadaMes(partida, fijo(0.99));
    expect(imagen(partida)).toBeGreaterThan(imagenAntes);
    // (Con mala suerte, hay bajas.)
    const popularidad = pais(partida).popularidad;
    propuestasCadaMes(partida, fijo(0.001));
    expect(pais(partida).popularidad).toBeLessThan(popularidad);
    expect(pais(partida).historial!.some((h) => h.tipo === 'misionPaz')).toBe(true);
    partida.fecha = m!.hasta;
    propuestasCadaMes(partida, fijo(0.99));
    expect(partida.misionesPaz?.some((x) => x.id === m.id) ?? false).toBe(false);
  });
  it('la OPEP decide cuánto se saca; quien saca más de lo pactado vende más y pierde amigos', () => {
    const partida = nueva('SAU');
    aprobar(partida, 'IRN', { org: 'opep', tipo: 'petroleo', nivel: -1 });
    const cuota = (id: string) => partida.paises[id]!.energia!.combustibles!.petroleo.cuota;
    expect(cuota('SAU')).toBe(config.petroleo.saca[0]);
    expect(cuota('RUS')).toBeUndefined();
    const antes = relacionEntre(partida, 'SAU', 'KWT');
    expect(hacer(partida, { sacaMas: true })).toBe(true);
    expect(cuota('SAU')).toBeUndefined();
    expect(cuota('KWT')).toBe(config.petroleo.saca[0]);
    expect(relacionEntre(partida, 'SAU', 'KWT')).toBeLessThan(antes);
  });
  it('los acuerdos económicos dan y quitan', () => {
    const partida = nueva();
    aprobar(partida, 'FRA', { org: 'ue', tipo: 'acuerdo', acuerdo: 'estimulo' });
    const [x] = partida.convenios!;
    const primero = loQueDaElConvenio(partida, x!, 'ESP');
    expect(primero.dinero).toBeLessThan(0);
    expect(primero.crece).toBeGreaterThan(0);
    partida.fecha = sumarMeses(partida.fecha, 14);
    expect(loQueDaElConvenio(partida, x!, 'ESP').crece).toBeLessThan(0);
    const contra = { acuerdo: 'paraisos', desde: partida.fecha } as const;
    expect(loQueDaElConvenio(partida, contra, 'ESP').dinero).toBeGreaterThan(0);
    expect(loQueDaElConvenio(partida, contra, 'PAN').dinero).toBeLessThan(0);
    aprobar(partida, 'DEU', { org: 'ue', tipo: 'acuerdo', acuerdo: 'banca' });
    propuestasCadaMes(partida, fijo(0.99));
    expect(partida.paises.ESP!.orgs!.bancos).toBe(config.acuerdos.banca.crisis);
    expect(partida.paises.BRA!.orgs?.bancos).toBeUndefined();
  });
});

describe('los demás también proponen', () => {
  it('en junio de 2010 la ONU sanciona a Irán, con Brasil y Turquía en contra', () => {
    const partida = crear('ESP', true);
    const azar = fijo(0.5);
    for (const fecha of ['2010-05-18', '2010-06-09']) {
      partida.fecha = fecha;
      propuestasCadaDia(partida, fecha, azar);
    }
    const v = partida.votadas!.find((x) => x.a === 'IRN');
    expect(v).toMatchObject({ org: 'onu', a: 'IRN', sale: true, no: ['TUR', 'BRA'], abs: ['LBN'] });
    expect(v!.si).toHaveLength(12);
  });
  it('proponen de todo, pero sin inundar al jugador', () => {
    const partida = nueva();
    const azar = crearAzar(11);
    let suyas = 0;
    const vistas = new Set<string>();
    for (let i = 0; i < 48; i++) {
      partida.fecha = sumarMeses(partida.fecha, 1);
      const { fecha } = partida;
      sistemaOrganizaciones([{ ritmo: 'diario', fecha }], partida, azar);
      sistemaOrganizaciones([{ ritmo: 'mensual', fecha }], partida, azar);
      expect(partida.propuestasOrg?.some((p) => p.de === 'ESP') ?? false).toBe(false);
      for (const v of partida.votadas ?? []) vistas.add(`${v.org} ${v.tipo}`);
    }
    for (const h of pais(partida).historial ?? []) suyas += Number(h.tipo === 'votacionOrg');
    expect(suyas).toBeGreaterThan(2);
    expect(suyas).toBeLessThan(36);
    expect(vistas.size).toBeGreaterThan(3);
  });
  it('al votarse, la pantalla se entera ese mismo día', () => {
    const partida = nueva();
    hacer(partida, { propone: { org: 'onu', tipo: 'condena', a: 'PRK' } });
    const { id, fecha } = laDe(partida, 'ESP');
    const motor = crearMotor({ sistemas: [sistemaOrganizaciones] });
    motor.atender({ tipo: 'empezar', partida, pausaAutomatica: false });
    motor.atender({ tipo: 'velocidad', velocidad: 3 });
    const estan: boolean[] = [];
    for (let i = 0; i < 400 && motor.partida!.fecha <= fecha; i++)
      for (const m of motor.avanzar(400)) {
        if (m.tipo !== 'organizaciones') continue;
        estan.push(m.mundo.propuestasOrg?.some((p) => p.id === id) ?? false);
        if (!estan.at(-1)) expect(m.mundo.votadas!.some((x) => x.id === id)).toBe(true);
      }
    expect(estan[0]).toBe(true);
    expect(estan.at(-1)).toBe(false);
  });
  it('se guarda y se carga igual, y las partidas de antes siguen funcionando', () => {
    const partida = nueva();
    aprobar(partida, 'USA', { org: 'onu', tipo: 'sancion', a: 'IRN', nivel: 1 });
    hacer(partida, { propone: { org: 'onu', tipo: 'condena', a: 'PRK' } });
    const copia = deTexto(aTexto(archivoDe(partida, '0.61.0', new Date(0)))).partida;
    expect(copia.castigos).toEqual(partida.castigos);
    expect(copia.propuestasOrg).toEqual(partida.propuestasOrg);
    const vieja = nueva();
    for (const clave of ['propuestasOrg', 'votadas', 'castigos', 'opep', 'convenios'] as const)
      expect(vieja[clave]).toBeUndefined();
    expect(() => propuestasCadaMes(vieja, crearAzar(1))).not.toThrow();
  });
});

describe('las pantallas', () => {
  afterEach(() => document.body.replaceChildren());
  function abrir(partida: Partida, vista: typeof vistaVotaciones) {
    const decidir = vi.fn(({ accion }: { accion: AccionOrg }) => {
      hacer(partida, accion);
      return Promise.resolve(true);
    });
    const { elemento } = vista({ partida, decidir } as unknown as OpcionesDiplomacia);
    document.body.replaceChildren(elemento);
    const foco = (que: string) =>
      elemento.querySelector<HTMLButtonElement>(`[data-foco="${que}"]`)!;
    const parte = (que: string) => elemento.querySelector<HTMLElement>(`[data-parte="${que}"]`);
    return { elemento, decidir, foco, parte };
  }
  it('«Votaciones»: se vota, se ve por qué vota así un país y se le convence', () => {
    const partida = nueva('FRA');
    presentar(partida, 'USA', { org: 'onu', tipo: 'sancion', a: 'IRN', nivel: 1 });
    mirarPropuesta(partida);
    const { elemento, foco, parte } = abrir(partida, vistaVotaciones);
    expect(elemento.querySelectorAll('.organizaciones__columna li')).toHaveLength(15);
    foco('votante-CHN').click();
    expect(parte('votante')!.textContent).toMatch(/China|CHN/);
    expect(foco('convence-favor')).toBeNull();
    foco('voto-si').click();
    expect(laDe(partida, 'USA').voto).toBe('si');
    foco('convence-favor').click();
    expect(laDe(partida, 'USA').convencidos!.CHN!.medio).toBe('favor');
    expect(elemento.textContent).not.toMatch(SUELTO);
  });
  it('«Proponer algo»: se propone, y se abre la votación', () => {
    const partida = nueva();
    prepararPropuesta(partida, { org: 'onu', tipo: 'condena', a: 'PRK' });
    const { foco, parte } = abrir(partida, vistaVotaciones);
    foco('proponer-org').click();
    expect(laDe(partida, 'ESP')).toMatchObject({ tipo: 'condena', a: 'PRK', voto: 'si' });
    expect(parte('votacion')!.dataset.id).toBe(laDe(partida, 'ESP').id);
    expect(foco('proponer-org').disabled).toBe(true);
    foco(`retirar-${laDe(partida, 'ESP').id}`).click();
    expect(partida.propuestasOrg).toBeUndefined();
  });
  it('todo lo que se puede proponer tiene sus textos', () => {
    const partida = nueva('USA');
    for (const id of ['ESP', 'USA', 'SAU', 'CHN'])
      for (const org of ORGS)
        for (const tipo of TIPOS_PROPUESTA) {
          if (!FICHAS_ORG[org].propone[tipo]) continue;
          partida.jugador.paisId = id;
          prepararPropuesta(partida, { org, tipo, a: 'SOM' });
          const { elemento } = abrir(partida, vistaVotaciones);
          expect(elemento.textContent, `${id} ${org} ${tipo}`).not.toMatch(SUELTO);
        }
  });
  it('«En vigor»: se ve lo que hay en marcha y se puede no cumplir', () => {
    const partida = nueva('SAU');
    expect(abrir(partida, vistaEnVigor).parte('nada')!.textContent).not.toMatch(SUELTO);
    aprobar(partida, 'USA', { org: 'onu', tipo: 'sancion', a: 'IRN', nivel: 1 });
    aprobar(partida, 'FRA', { org: 'onu', tipo: 'mision', a: 'SDN', nivel: 2 });
    aprobar(partida, 'IRN', { org: 'opep', tipo: 'petroleo', nivel: -1 });
    for (const acuerdo of ['estimulo', 'banca', 'paraisos', 'comercio'] as const)
      aprobar(partida, 'USA', { org: 'g20', tipo: 'acuerdo', acuerdo });
    partida.favores = { USA: '2011-01-01' };
    /** Lo de cada organización, en la suya. */
    const de = (org: Org, ...partes: string[]) => {
      mirarOrg(partida, org);
      const visto = abrir(partida, vistaEnVigor);
      const hay = [...visto.elemento.querySelectorAll<HTMLElement>('[data-parte]')];
      expect(hay.map((x) => x.dataset.parte)).toEqual(partes);
      expect(visto.elemento.textContent).not.toMatch(SUELTO);
      return visto;
    };
    const onu = de('onu', 'castigos', 'misiones', 'favores');
    onu.foco(`saltar-${partida.castigos![0]!.id}`).click();
    expect(partida.castigos![0]!.quienes).not.toContain('SAU');
    onu.foco(`soldados-${nuevaMision(partida).id}-1`).click();
    expect(nuevaMision(partida).soldados).toBe(1);
    de('opep', 'petroleo').foco('opep-saltar').click();
    expect(partida.opep!.trampa).toEqual(['SAU']);
    de('g20', 'acuerdos', 'favores');
    // (La misión que ya tenía en 2010, y donde no hay nada en marcha.)
    de('otan', 'misiones');
    de('oea', 'nada');
    mirarOrg(partida, 'onu');
    partida.jugador.paisId = 'IRN';
    expect(abrir(partida, vistaEnVigor).foco(`ceder-${partida.castigos![0]!.id}`)).toBeTruthy();
  });
  it.each<[string, Partial<HechoOrg>]>([
    ['propuestaOrg', { tipo: 'condena', a: 'PRK', de: 'FRA', fecha: '2010-03-21' }],
    ['propuestaOrg', { tipo: 'sancion', nivel: 2, a: 'ESP', de: 'ESP', fecha: '2010-03-21' }],
    ['propuestaOrg', { tipo: 'petroleo', nivel: -1, de: 'FRA', favor: true, fecha: '2010-03-21' }],
    ['votacionOrg', { tipo: 'sancion', nivel: 1, a: 'IRN', sale: true, si: 12, no: 2, abs: 1 }],
    ['votacionOrg', { tipo: 'sancion', a: 'IRN', sale: false, si: 12, no: 2, veta: ['CHN'] }],
    ['votacionOrg', { tipo: 'levanta', a: 'IRN', sale: false, si: 9, veta: ['USA', 'GBR'] }],
    ['votacionOrg', { tipo: 'mision', nivel: 3, a: 'SDN', sale: false, si: 1, no: 8, mio: 'abs' }],
    ['votacionOrg', { tipo: 'ayuda', nivel: 3, a: 'HTI', sale: true, dinero: 3e8, mio: 'si' }],
    ['votacionOrg', { tipo: 'petroleo', nivel: 0, sale: true, si: 12 }],
    ['votacionOrg', { tipo: 'acuerdo', acuerdo: 'banca', sale: true, si: 12 }],
    ['misionPaz', { tipo: 'mision', a: 'SDN', bajas: 3 }],
    ['misionPaz', { tipo: 'mision', a: 'SDN' }],
    ['cedeOrg', { tipo: 'levanta', a: 'IRN', motivo: 'nuclear' }],
    ['cedeOrg', { tipo: 'levanta', a: 'IRN' }],
  ])('la noticia de %s se cuenta bien: %o', (tipo, organizacion) => {
    const hecho = {
      ...{ id: 'h1', tipo, pais: 'ESP', fecha: '2010-02-01', intensidad: 2, coste: 0 },
      diplomacia: { organizacion: { id: 'x', org: 'onu', de: 'USA', ...organizacion } },
    } as unknown as Acontecimiento;
    const texto = `${titularDe(hecho)} ${detalleDe(hecho)}`;
    expect(texto).not.toMatch(SUELTO);
    expect(texto).toMatch(/^\S.*\S \S/);
  });
});
