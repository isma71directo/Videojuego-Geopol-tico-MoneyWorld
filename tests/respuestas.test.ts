/** Responder a lo que pasa y ayudar a otros países (tarea f23-t3). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import {
  avanzarEnCurso,
  ocurrir,
  type PaisConDatos,
  type Previsto,
} from '../src/sim/acontecimientos';
import { crearAzar } from '../src/sim/azar';
import { crearMotor, type NoticiasMotor } from '../src/sim/motor';
import { crearPartida, type Partida } from '../src/sim/partida';
import { MINISTERIOS } from '../src/sim/presupuesto';
import {
  abrirEmergencia,
  atender,
  ayudar,
  cerrarEmergencia,
  cerrarVencidas,
  efectivosDisponibles,
  estaAbierta,
  opcionesDe,
  parteCubierta,
  pedirAyudaExterior,
  preverRespuesta,
  responder,
} from '../src/sim/respuestas';

const paises = JSON.parse(
  readFileSync(resolve('public/data/paises-2010.json'), 'utf8'),
) as ConjuntoPaises;
/** Una partida nueva; solo con unos cuantos países, para ir más deprisa. */
const CUANTOS = [
  'ESP',
  'DEU',
  'FRA',
  'ITA',
  'PRT',
  'GBR',
  'USA',
  'JPN',
  'CHL',
  'BRA',
  'HTI',
  'TUR',
];
const pocos = Object.fromEntries(CUANTOS.map((id) => [id, paises.paises[id]!]));
const nueva = (paisId = 'ESP'): Partida =>
  crearPartida({ paisId, dificultad: 'realista', eventosHistoricos: true, semilla: 5 }, pocos);
/** Algo acaba de pasar en un país, con su emergencia abierta. */
function pasa(partida: Partida, cambios: Partial<Previsto> = {}) {
  const hecho = ocurrir(partida, {
    tipo: 'terremoto',
    pais: 'ESP',
    fecha: '2010-02-10',
    lugar: 0.4,
    intensidad: 4,
    ...cambios,
  })!;
  const estado = partida.paises[hecho.pais]! as PaisConDatos;
  abrirEmergencia(estado, hecho);
  return { hecho, estado, emergencia: hecho.emergencia! };
}
const meses = (estado: PaisConDatos, cuantos: number): void => {
  for (let i = 0; i < cuantos; i++) avanzarEnCurso(estado);
};

describe('gastar más en una catástrofe (tarea f23-t3)', () => {
  it('lo leve se atiende con el presupuesto; lo demás deja unos días para responder', () => {
    expect(pasa(nueva(), { intensidad: 1 }).hecho.emergencia).toBeUndefined();
    const { emergencia, hecho } = pasa(nueva());
    expect(emergencia.limite).toBe('2010-03-12');
    expect(emergencia.necesidad).toBeGreaterThanOrEqual(hecho.danos);
    expect(emergencia.enPeligro).toBeGreaterThan(0);
    expect(estaAbierta(hecho)).toBe(true);
  });

  it('cuesta dinero, y con él se rehace más, mueren menos y gusta más', () => {
    const con = (parte: number) => {
      const partida = nueva();
      const { hecho, estado, emergencia } = pasa(partida);
      const { tesoreria } = estado;
      const extra = parte * emergencia.necesidad;
      if (extra > 0) responder(partida, 'ESP', hecho.id, { extra }, crearAzar(1));
      expect(estado.tesoreria).toBeCloseTo(tesoreria - extra, -1);
      cerrarEmergencia(partida, hecho, crearAzar(1));
      const popularidad = estado.popularidad;
      meses(estado, 30);
      return { pib: estado.economia.pib, fallecidos: hecho.fallecidos, popularidad };
    };
    const nada = con(0);
    const todo = con(1);
    expect(todo.pib).toBeGreaterThan(nada.pib);
    expect(todo.fallecidos).toBeLessThan(nada.fallecidos);
    expect(todo.popularidad).toBeGreaterThan(nada.popularidad + 3);
    // Ni con todo el dinero queda como si no hubiera pasado.
    expect(todo.pib).toBeLessThan(nueva().paises.ESP!.economia!.pib);
  });

  it('lo previsto para el jugador es lo que pasa después', () => {
    const partida = nueva();
    const { hecho, estado, emergencia } = pasa(partida);
    const extra = emergencia.necesidad / 2;
    const previsto = preverRespuesta(estado, hecho, extra);
    responder(partida, 'ESP', hecho.id, { extra }, crearAzar(1));
    const { fallecidos } = hecho;
    cerrarEmergencia(partida, hecho, crearAzar(1));
    expect(emergencia.salvados).toBe(previsto.salva);
    expect(hecho.fallecidos).toBe(fallecidos + emergencia.enPeligro - previsto.salva);
  });

  it('no se gasta más de lo que hace falta, ni cuando ya se ha cerrado', () => {
    const partida = nueva();
    const { hecho, estado, emergencia } = pasa(partida);
    responder(partida, 'ESP', hecho.id, { extra: 1e15 }, crearAzar(1));
    expect(emergencia.extra).toBe(emergencia.necesidad);
    cerrarEmergencia(partida, hecho, crearAzar(1));
    const { tesoreria } = estado;
    expect(responder(partida, 'ESP', hecho.id, { extra: 1e9 }, crearAzar(1))).toBe(false);
    expect(estado.tesoreria).toBe(tesoreria);
  });

  it('si no se responde, al acabar el plazo se cierra sola y se pierde popularidad', () => {
    const partida = nueva();
    const azar = crearAzar(2);
    const hecho = ocurrir(partida, {
      tipo: 'terremoto',
      pais: 'ESP',
      fecha: '2010-02-10',
      lugar: 0,
      intensidad: 4,
    })!;
    atender(partida, hecho, azar);
    const { popularidad } = partida.paises.ESP!;
    cerrarVencidas(partida, '2010-03-11', azar);
    expect(estaAbierta(hecho)).toBe(true);
    cerrarVencidas(partida, '2010-03-12', azar);
    expect(estaAbierta(hecho)).toBe(false);
    expect(partida.emergencias).toHaveLength(0);
    expect(partida.paises.ESP!.popularidad).toBeLessThan(popularidad);
  });
});

describe('las protestas (tarea f23-t3)', () => {
  it('ceder cuesta dinero y gusta; reprimir enfada y puede acabar peor', () => {
    const con = (opcion: 'ceder' | 'reprimir' | 'nada') => {
      const partida = nueva();
      const { hecho, estado } = pasa(partida, { tipo: 'huelga', intensidad: 3 });
      const { tesoreria, popularidad } = estado;
      responder(partida, 'ESP', hecho.id, { opcion }, crearAzar(1));
      expect(estaAbierta(hecho)).toBe(false);
      expect(hecho.emergencia!.opcion).toBe(opcion);
      return { gasto: tesoreria - estado.tesoreria, puntos: estado.popularidad - popularidad };
    };
    expect(con('ceder').gasto).toBeGreaterThan(1e9);
    expect(con('reprimir').gasto).toBe(0);
    expect(con('ceder').puntos).toBeGreaterThan(0);
    expect(con('reprimir').puntos).toBeLessThan(con('nada').puntos);
    const derivan = Array.from({ length: 200 }, (_, i) => {
      const partida = nueva();
      const { hecho } = pasa(partida, { tipo: 'huelga', intensidad: 3 });
      responder(partida, 'ESP', hecho.id, { opcion: 'reprimir' }, crearAzar(i + 1));
      return partida.previstos?.[0]?.tipo;
    }).filter((tipo) => tipo === 'disturbios').length;
    expect(derivan).toBeGreaterThan(40);
    expect(derivan).toBeLessThan(100);
  });

  it('ante la corrupción, investigar mejora la Justicia y taparla la empeora', () => {
    const justicia = (opcion: 'investigar' | 'tapar'): number => {
      const partida = nueva();
      const { hecho, estado } = pasa(partida, { tipo: 'corrupcion', intensidad: 3 });
      expect(opcionesDe(hecho)).toContain(opcion);
      const antes = estado.presupuesto.servicios!.calidad.justicia;
      responder(partida, 'ESP', hecho.id, { opcion }, crearAzar(1));
      return estado.presupuesto.servicios!.calidad.justicia - antes;
    };
    expect(justicia('investigar')).toBeGreaterThan(0);
    expect(justicia('tapar')).toBeLessThan(0);
  });

  it('una opción que no es suya no hace nada', () => {
    const partida = nueva();
    const { hecho } = pasa(partida, { tipo: 'huelga', intensidad: 3 });
    expect(responder(partida, 'ESP', hecho.id, { opcion: 'tapar' }, crearAzar(1))).toBe(false);
    expect(estaAbierta(hecho)).toBe(true);
  });
});

describe('la ayuda entre países (tarea f23-t3)', () => {
  it('al pedirla, otros países mandan dinero y efectivos, y lo pagan ellos', () => {
    const partida = nueva();
    const { hecho, estado, emergencia } = pasa(partida, { intensidad: 5 });
    const antes = structuredClone(partida.paises);
    const { tesoreria } = estado;
    pedirAyudaExterior(partida, 'ESP', hecho, crearAzar(3));
    expect(emergencia.pedida).toBe(true);
    expect(emergencia.ayudas.length).toBeGreaterThan(3);
    expect(estado.tesoreria).toBe(tesoreria);
    expect(parteCubierta(emergencia)).toBeGreaterThan(0);
    expect(parteCubierta(emergencia)).toBeLessThanOrEqual(0.451);
    for (const { de, dinero, efectivos } of emergencia.ayudas) {
      expect(antes[de]!.tesoreria - partida.paises[de]!.tesoreria).toBeCloseTo(dinero, -1);
      expect(efectivos).toBeGreaterThanOrEqual(0);
    }
  });

  it('el jugador ayuda a otro: paga, sus bomberos faltan en casa, y allí se salvan más', () => {
    const partida = nueva();
    const { hecho, estado: haiti } = pasa(partida, { pais: 'HTI', intensidad: 5 });
    const espana = partida.paises.ESP! as PaisConDatos;
    const { maximo, coste } = efectivosDisponibles(espana);
    const { tesoreria } = espana;
    const interior = espana.presupuesto.servicios!.calidad.interior;
    const sinAyuda = preverRespuesta(haiti, hecho, 0).salva;
    const ayuda = { pais: 'HTI', hecho: hecho.id, dinero: 2e8, efectivos: 1000 };
    expect(maximo).toBeGreaterThan(1000);
    expect(ayudar(partida, 'ESP', ayuda)).toBe(true);
    expect(espana.tesoreria).toBeCloseTo(tesoreria - 2e8 - 1000 * coste, -1);
    expect(espana.presupuesto.servicios!.calidad.interior).toBeLessThan(interior);
    expect(preverRespuesta(haiti, hecho, 0).salva).toBeGreaterThan(sinAyuda);
    expect(haiti.ayudadoPor).toEqual({ ESP: 1 });
    expect(espana.historial!.at(-1)).toMatchObject({
      tipo: 'ayudaExterior',
      para: { pais: 'HTI', tipo: 'terremoto' },
    });
  });

  it('con mucho déficit, mandar dinero fuera enfada', () => {
    const popularidadCon = (gasto: number): number => {
      const partida = nueva('DEU');
      const { hecho } = pasa(partida, { pais: 'HTI', intensidad: 5 });
      const alemania = partida.paises.DEU! as PaisConDatos;
      alemania.presupuesto.ministerios.sanidad.personal *= gasto;
      const antes = alemania.popularidad;
      ayudar(partida, 'DEU', { pais: 'HTI', hecho: hecho.id, dinero: 3e8, efectivos: 0 });
      return alemania.popularidad - antes;
    };
    expect(popularidadCon(1)).toBeGreaterThan(0);
    expect(popularidadCon(4)).toBeLessThan(0);
  });

  it('por mandar la ayuda en trozos no se gana más popularidad', () => {
    const popularidadCon = (trozos: number): number => {
      const partida = nueva('DEU');
      const { hecho } = pasa(partida, { pais: 'HTI', intensidad: 5 });
      const antes = partida.paises.DEU!.popularidad;
      for (let i = 0; i < trozos; i++) {
        const ayuda = { dinero: 2e8 / trozos, efectivos: 600 / trozos };
        ayudar(partida, 'DEU', { pais: 'HTI', hecho: hecho.id, ...ayuda });
      }
      return partida.paises.DEU!.popularidad - antes;
    };
    expect(popularidadCon(1)).toBeGreaterThan(0.1);
    expect(popularidadCon(20)).toBeCloseTo(popularidadCon(1), 6);
  });

  it('quien recibió ayuda la devuelve más a menudo', () => {
    const veces = (ayudado: boolean): number =>
      Array.from({ length: 60 }, (_, i) => {
        const partida = nueva();
        const { hecho, emergencia } = pasa(partida, { intensidad: 3 });
        if (ayudado) partida.paises.CHL!.ayudadoPor = { ESP: 1 };
        pedirAyudaExterior(partida, 'ESP', hecho, crearAzar(i + 1));
        return emergencia.ayudas.some((a) => a.de === 'CHL');
      }).filter(Boolean).length;
    expect(veces(true)).toBeGreaterThan(2 * Math.max(1, veces(false)));
  });
});

describe('la IA y el motor (tarea f23-t3)', () => {
  it('la IA responde al momento: con buenos servicios gasta más y salva a más gente', () => {
    const con = (nota: number) => {
      const partida = nueva('DEU');
      const italia = partida.paises.ITA! as PaisConDatos;
      for (const m of MINISTERIOS) italia.presupuesto.servicios!.calidad[m] = nota;
      const hecho = ocurrir(partida, {
        tipo: 'terremoto',
        pais: 'ITA',
        fecha: '2010-02-10',
        lugar: 0,
        intensidad: 3,
      })!;
      atender(partida, hecho, crearAzar(1));
      expect(estaAbierta(hecho)).toBe(false);
      const { extra, necesidad, salvados, enPeligro } = hecho.emergencia!;
      return { gasta: extra / necesidad, salva: salvados! / enPeligro };
    };
    expect(con(85).gasta).toBeGreaterThan(con(20).gasta);
    expect(con(85).salva).toBeGreaterThan(con(20).salva);
  });

  it('una muy grave pide ayuda y sigue abierta para que el jugador pueda ayudar', () => {
    const partida = nueva();
    const hecho = ocurrir(partida, {
      tipo: 'terremoto',
      pais: 'HTI',
      fecha: '2010-02-10',
      lugar: 0,
      intensidad: 5,
    })!;
    atender(partida, hecho, crearAzar(1));
    expect(hecho.emergencia).toMatchObject({ pedida: true });
    expect(estaAbierta(hecho)).toBe(true);
    expect(partida.emergencias).toEqual([
      { pais: 'HTI', hecho: hecho.id, limite: hecho.emergencia!.limite },
    ]);
  });

  it('las órdenes del jugador se cumplen al momento y vuelven con sus cuentas', () => {
    const partida = nueva();
    const propio = pasa(partida).hecho;
    const ajeno = pasa(partida, { pais: 'HTI', intensidad: 5 }).hecho;
    delete partida.noticias;
    const motor = crearMotor();
    motor.atender({ tipo: 'empezar', partida });
    const uno = motor.atender({
      tipo: 'responder',
      hecho: propio.id,
      respuesta: { extra: 1e9, pedirAyuda: true },
    });
    expect(uno).toHaveLength(1);
    const noticias = uno[0] as NoticiasMotor;
    expect(noticias.hechos[0]!.emergencia).toMatchObject({ extra: 1e9, pedida: true });
    expect(noticias.propio.tesoreria).toBe(partida.paises.ESP!.tesoreria);
    const dos = motor.atender({
      tipo: 'ayudar',
      pais: 'HTI',
      hecho: ajeno.id,
      dinero: 1e8,
      efectivos: 200,
    });
    expect((dos[0] as NoticiasMotor).hechos.map((h) => h.tipo)).toEqual([
      'ayudaExterior',
      'terremoto',
    ]);
    // Lo que no existe no hace nada.
    expect(motor.atender({ tipo: 'responder', hecho: 'h999', respuesta: { extra: 1 } })).toEqual(
      [],
    );
  });
});
