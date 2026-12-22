/** Lo que se hace desde Presidencia (tarea f29-t3). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { PaisConDatos } from '../src/sim/acontecimientos';
import { crearAzar, type Azar } from '../src/sim/azar';
import config from '../src/sim/config/presidencia.json';
import { decidirGobierno } from '../src/sim/gobierno';
import { archivoDe, desempaquetar } from '../src/sim/guardado';
import { aprobarMedida, preverTramite } from '../src/sim/medidas';
import {
  candidatosPara,
  nombrar,
  ponerRendimientos,
  preverCambios,
  sePuedeCambiar,
  sistemaMinistros,
  vacante,
  type Gabinete,
} from '../src/sim/ministros';
import { crearPartida, type Partida } from '../src/sim/partida';
import {
  campanaDesde,
  dependeDe,
  hacerCampana,
  loQueCuenta,
  ministeriosConMinistro,
  ponerPrioridades,
  preverCampana,
  preverFusion,
  prioridadesDesde,
  separarMinisterio,
  sePuedeUnirA,
  unirMinisterios,
} from '../src/sim/presidencia';
import { gastoMinisterio, MINISTERIOS, type Ministerio } from '../src/sim/presupuesto';
import { calidadObjetivo } from '../src/sim/servicios';

const leer = (ruta: string) => JSON.parse(readFileSync(resolve(ruta), 'utf8'));
const { paises } = leer('public/data/paises-2010.json') as ConjuntoPaises;
const gobiernos = leer('public/data/gobiernos-2010.json').paises;
const original = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 3 },
  paises,
  gobiernos,
);
const nueva = (paisId = 'ESP'): Partida => {
  const partida = structuredClone(original);
  partida.jugador.paisId = paisId;
  return partida;
};
type Pais = PaisConDatos & { gabinete: Gabinete };
const de = (partida: Partida, id = partida.jugador.paisId): Pais => partida.paises[id] as Pais;
const seguro = (pasa: boolean): Azar => ({ ...crearAzar(1), probabilidad: (p) => pasa && p > 0 });
const rinde = (partida: Partida, m: Ministerio): number =>
  de(partida).presupuesto.servicios!.rendimiento![m];
const meta = (partida: Partida, m: Ministerio): number => {
  const { presupuesto, economia } = de(partida);
  return calidadObjetivo(presupuesto.servicios!, presupuesto, economia, m);
};

describe('las prioridades', () => {
  it('un ministerio prioritario rinde más y todos los demás, menos', () => {
    const partida = nueva();
    const antes = Object.fromEntries(MINISTERIOS.map((m) => [m, meta(partida, m)]));
    expect(ponerPrioridades(partida, 'ESP', ['sanidad', 'educacion'])).toBe(true);
    for (const m of MINISTERIOS) {
      const prioritario = m === 'sanidad' || m === 'educacion';
      if (prioritario) expect(meta(partida, m), m).toBeGreaterThan(antes[m]!);
      else expect(meta(partida, m), m).toBeLessThan(antes[m]!);
    }
    const suma = MINISTERIOS.reduce((t, m) => t + rinde(partida, m) - 1, 0);
    expect(suma).toBeLessThan(0);
  });

  it('dos como mucho, y no se cambian cada mes', () => {
    const partida = nueva();
    expect(ponerPrioridades(partida, 'ESP', ['sanidad', 'educacion', 'defensa'])).toBe(false);
    ponerPrioridades(partida, 'ESP', ['sanidad']);
    expect(prioridadesDesde(de(partida).gabinete, partida.fecha)).toBe('2010-07-01');
    expect(ponerPrioridades(partida, 'ESP', ['defensa'])).toBe(false);
    partida.fecha = '2010-07-01';
    const { lealtad } = de(partida).gabinete.ministros.sanidad;
    expect(ponerPrioridades(partida, 'ESP', ['defensa'])).toBe(true);
    // Al que deja de serlo le sienta mal.
    expect(de(partida).gabinete.ministros.sanidad.lealtad).toBeLessThan(lealtad);
  });

  it('lo que sale bien o mal en ellos cuenta más', () => {
    const partida = nueva();
    ponerPrioridades(partida, 'ESP', ['sanidad']);
    expect(loQueCuenta(de(partida).gabinete, 'sanidad')).toBe(1.5);
    expect(loQueCuenta(de(partida).gabinete, 'cultura')).toBe(1);
  });
});

describe('unir ministerios', () => {
  it('ahorra dinero, pero cuesta popularidad y los dos funcionan peor', () => {
    const partida = nueva();
    const { presupuesto, popularidad, economia, gabinete } = de(partida);
    const gasto = gastoMinisterio(presupuesto, 'cultura');
    const { paro } = economia;
    const metas = [meta(partida, 'cultura'), meta(partida, 'educacion'), meta(partida, 'sanidad')];
    const prevision = preverFusion(de(partida), 'cultura', 'educacion', partida.fecha)!;
    expect(prevision.voto).toBeNull();
    expect(unirMinisterios(partida, 'ESP', 'cultura', 'educacion', crearAzar(1))).toBe(true);
    expect(gasto - gastoMinisterio(presupuesto, 'cultura')).toBeCloseTo(prevision.ahorro, -3);
    expect(prevision.ahorro).toBeGreaterThan(1e6);
    expect(economia.paro).toBeGreaterThan(paro);
    expect(de(partida).popularidad).toBeLessThan(popularidad);
    expect(meta(partida, 'cultura')).toBeLessThan(metas[0]!);
    expect(meta(partida, 'educacion')).toBeLessThan(metas[1]!);
    expect(meta(partida, 'sanidad')).toBeCloseTo(metas[2]!, 5);
    // El mismo ministro para los dos, y uno menos en el Gobierno.
    expect(gabinete.ministros.cultura).toBe(gabinete.ministros.educacion);
    expect(ministeriosConMinistro(gabinete)).toHaveLength(MINISTERIOS.length - 1);
    expect(sePuedeCambiar(gabinete, 'cultura')).toBe(false);
    expect(sePuedeCambiar(gabinete, 'educacion')).toBe(true);
    // Al año se han acostumbrado, pero no del todo.
    const alEmpezar = rinde(partida, 'cultura');
    ponerRendimientos(de(partida), '2011-02-01');
    expect(rinde(partida, 'cultura')).toBeGreaterThan(alEmpezar);
  });

  it('al nombrar a otro, lleva los dos; y al cargar la partida sigue siendo el mismo', () => {
    const partida = nueva();
    unirMinisterios(partida, 'ESP', 'cultura', 'educacion', crearAzar(1));
    const [candidato] = candidatosPara(partida, 'ESP', 'educacion');
    nombrar(
      partida,
      'ESP',
      [{ ministerio: 'educacion', candidato: candidato!.semilla }],
      crearAzar(1),
    );
    expect(de(partida).gabinete.ministros.cultura.semilla).toBe(candidato!.semilla);
    const cargada = desempaquetar(
      JSON.parse(JSON.stringify(archivoDe(partida, '0.30.0', new Date()))),
    ).partida;
    sistemaMinistros([{ ritmo: 'mensual', fecha: '2010-02-01' }], cargada, crearAzar(2));
    const { ministros } = (cargada.paises.ESP as Pais).gabinete;
    expect(ministros.cultura).toBe(ministros.educacion);
  });

  it('se puede volver atrás al año, contratando otra vez y con el puesto vacío', () => {
    const partida = nueva();
    const { presupuesto, gabinete } = de(partida);
    const empleados = presupuesto.empleados.cultura;
    unirMinisterios(partida, 'ESP', 'cultura', 'educacion', crearAzar(1));
    expect(separarMinisterio(partida, 'ESP', 'cultura')).toBe(false);
    partida.fecha = '2011-01-01';
    expect(separarMinisterio(partida, 'ESP', 'cultura')).toBe(true);
    expect(Math.abs(presupuesto.empleados.cultura / empleados - 1)).toBeLessThan(0.01);
    expect(vacante(gabinete.ministros.cultura)).toBe(true);
    expect(dependeDe(gabinete, 'cultura')).toBeNull();
  });

  it('depende del país: por decreto en España, con una ley en Estados Unidos y nunca en Suiza', () => {
    const partida = nueva('USA');
    expect(sePuedeUnirA(de(partida, 'CHE').gabinete, 'cultura', partida.fecha)).toEqual([]);
    const { voto } = preverFusion(de(partida), 'cultura', 'educacion', partida.fecha)!;
    expect(voto).not.toBeNull();
    de(partida).popularidad = 3;
    de(partida).camara!.mayoria = -0.1;
    expect(unirMinisterios(partida, 'USA', 'cultura', 'educacion', crearAzar(1))).toBe(true);
    expect(dependeDe(de(partida).gabinete, 'cultura')).toBeNull();
    expect(de(partida).historial!.at(-1)!.tipo).toBe('fusionRechazada');
    // Y hay que esperar para volver a intentarlo.
    expect(sePuedeUnirA(de(partida).gabinete, 'cultura', partida.fecha)).toEqual([]);
    expect(sePuedeUnirA(de(partida).gabinete, 'cultura', '2010-07-01')).toContain('educacion');
  });
});

describe('las campañas', () => {
  const conCalidad = (calidad: number): Partida => {
    const partida = nueva();
    de(partida).presupuesto.servicios!.calidad.sanidad = calidad;
    return partida;
  };

  it('ayudan si el ministerio funciona y se vuelven en contra si no', () => {
    for (const [calidad, bien] of [
      [80, true],
      [20, false],
    ] as const) {
      const partida = conCalidad(calidad);
      const { popularidad, tesoreria } = de(partida);
      const prevision = preverCampana(de(partida), 'sanidad')!;
      expect(hacerCampana(partida, 'ESP', { ministerio: 'sanidad' })).toBe(true);
      expect(de(partida).popularidad - popularidad).toBeCloseTo(prevision.popularidad, 5);
      expect(prevision.popularidad > 0).toBe(bien);
      expect(tesoreria - de(partida).tesoreria).toBeCloseTo(prevision.coste, -2);
      expect(de(partida).historial!.at(-1)!.tipo).toBe(bien ? 'campana' : 'campanaFallida');
    }
  });

  it('repetirlas da cada vez menos', () => {
    const partida = conCalidad(80);
    de(partida).presupuesto.servicios!.calidad.educacion = 80;
    const antes = preverCampana(de(partida), 'educacion')!.popularidad;
    hacerCampana(partida, 'ESP', { ministerio: 'sanidad' });
    expect(preverCampana(de(partida), 'educacion')!.popularidad).toBeLessThan(antes);
    // Y sobre lo mismo hay que esperar.
    expect(campanaDesde(de(partida).gabinete, 'sanidad', partida.fecha)).toBe('2010-04-01');
    expect(hacerCampana(partida, 'ESP', { ministerio: 'sanidad' })).toBe(false);
  });

  it('por una ley que se va a votar, suma apoyos (una vez)', () => {
    const partida = nueva();
    aprobarMedida(partida, 'ESP', 'renovables', 'proyecto', crearAzar(1));
    const { mesa } = de(partida).gabinete;
    const antes = preverTramite(de(partida), mesa!.tramites[0]!)!;
    const { id } = mesa!.tramites[0]!;
    expect(
      decidirGobierno(partida, { tipo: 'campana', sobre: { tramite: id } }, crearAzar(1)),
    ).toBe(true);
    const despues = preverTramite(de(partida), mesa!.tramites[0]!)!;
    expect(despues.apoyo).toBeCloseTo(antes.apoyo + config.campanas.apoyo, 5);
    expect(hacerCampana(partida, 'ESP', { tramite: id })).toBe(false);
  });
});

describe('remodelar el Gobierno', () => {
  const cambios = (partida: Partida, ministerios: readonly Ministerio[]) =>
    ministerios.map((ministerio) => ({
      ministerio,
      ministro: candidatosPara(partida, partida.jugador.paisId, ministerio)[0]!,
    }));

  it('muchos cambios a la vez dan un impulso; otra vez enseguida, parece desgobierno', () => {
    const partida = nueva();
    const cuatro = ['cultura', 'energia', 'vivienda', 'ciencia'] as const;
    const otros = ['industria', 'justicia', 'agricultura', 'igualdad'] as const;
    expect(
      preverCambios(partida, 'ESP', cambios(partida, cuatro.slice(0, 3)))!.porque.remodelacion,
    ).toBe(0);
    const primera = cambios(partida, cuatro);
    expect(preverCambios(partida, 'ESP', primera)!.porque.remodelacion).toBeGreaterThan(0);
    nombrar(
      partida,
      'ESP',
      primera.map(({ ministerio, ministro }) => ({ ministerio, candidato: ministro.semilla })),
      crearAzar(1),
    );
    partida.fecha = '2010-04-01';
    const segunda = preverCambios(partida, 'ESP', cambios(partida, otros))!;
    expect(segunda.porque.remodelacion).toBeLessThan(0);
    expect(segunda.porque.inestabilidad).toBeLessThan(0);
  });

  it('en Francia, cambiar al primer ministro alivia a un Gobierno impopular', () => {
    const prever = (paisId: string, popularidad: number): number => {
      const partida = nueva(paisId);
      de(partida).popularidad = popularidad;
      return preverCambios(partida, paisId, cambios(partida, ['presidencia']))!.porque
        .primerMinistro;
    };
    expect(prever('FRA', 25)).toBeGreaterThan(1);
    expect(prever('FRA', 60)).toBe(0);
    expect(prever('ESP', 25)).toBe(0);
  });
});

it('la IA también fija prioridades, hace campañas y une ministerios', () => {
  const partida = nueva();
  const azar: Azar = { ...crearAzar(3), probabilidad: (p) => p > 0.001 && p < 0.5 };
  de(partida, 'PRT').popularidad = 20;
  sistemaMinistros([{ ritmo: 'mensual', fecha: '2011-01-01' }], partida, azar);
  const { gabinete } = de(partida, 'PRT');
  expect(gabinete.prioridades!.ministerios.length).toBeGreaterThan(0);
  expect(gabinete.campanas!.cansancio).toBeGreaterThan(0);
  const unidos = Object.values(partida.paises).filter(
    (x) => Object.keys(x.gabinete?.dependen ?? {}).length > 0,
  );
  expect(unidos.length).toBeGreaterThan(5);
  // En el país del jugador, nada.
  expect(de(partida).gabinete.prioridades).toBeUndefined();
  expect(seguro(true).probabilidad(0)).toBe(false);
});
