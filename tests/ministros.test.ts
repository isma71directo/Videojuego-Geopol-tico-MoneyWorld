/** Los ministros de cada país (tarea f29-t1). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { PaisConDatos } from '../src/sim/acontecimientos';
import { crearAzar, type Azar } from '../src/sim/azar';
import { resolverLey } from '../src/sim/decisiones-ia';
import { archivoDe, desempaquetar } from '../src/sim/guardado';
import {
  candidatosPara,
  cohesionDe,
  competenciaDe,
  crearMinistro,
  elegirComoIa,
  faltanGabinetes,
  nombrar,
  ponerGabinetes,
  ponerRendimientos,
  preverCambios,
  probabilidadDeConfirmar,
  rendimientoDe,
  riesgosDelGobierno,
  sePuedeCambiar,
  sistemaMinistros,
  vacante,
  votosDelGobierno,
  type Gabinete,
} from '../src/sim/ministros';
import { crearPartida, type Partida } from '../src/sim/partida';
import { preverLey } from '../src/sim/parlamento';
import { personaDe, tieneNombres } from '../src/sim/personas';
import { MINISTERIOS } from '../src/sim/presupuesto';
import { avanzarServicios, calidadObjetivo, type ServiciosPais } from '../src/sim/servicios';
import { sistemaDe } from '../src/sim/sistema-politico';

const leer = (ruta: string) => JSON.parse(readFileSync(resolve(ruta), 'utf8'));
const { paises } = leer('public/data/paises-2010.json') as ConjuntoPaises;
const gobiernos = leer('public/data/gobiernos-2010.json').paises;
const original = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 3 },
  paises,
  gobiernos,
);
const nueva = (): Partida => structuredClone(original);
type Pais = PaisConDatos & { gabinete: Gabinete };
const de = (partida: Partida, id: string): Pais => partida.paises[id] as Pais;
const servicios = (pais: Pais): ServiciosPais => pais.presupuesto.servicios!;
const seguro = (pasa: boolean): Azar => ({ ...crearAzar(1), probabilidad: (p) => pasa && p > 0 });
/** Un mes solo de los ministros. */
const mes = (partida: Partida, fecha: string, azar: Azar): void =>
  sistemaMinistros([{ ritmo: 'mensual', fecha }], partida, azar);

describe('el Gobierno de cada país', () => {
  it('todos tienen ministro en cada ministerio, con nombres del país, y empiezan sin cambiar nada', () => {
    const jugables = Object.keys(paises).filter((id) => paises[id]!.jugable);
    expect(jugables.filter((id) => !tieneNombres(id))).toEqual([]);
    for (const [id, estado] of Object.entries(original.paises)) {
      const pais = estado as Pais;
      if (!pais.presupuesto) continue;
      for (const m of MINISTERIOS) {
        const ministro = pais.gabinete.ministros[m];
        expect(personaDe(id, ministro.semilla).nombre).toMatch(/\S+ \S+/);
        expect(Math.abs(servicios(pais).rendimiento![m] - 1), `${id} ${m}`).toBeLessThan(0.002);
      }
      expect(votosDelGobierno(pais.gabinete)).toBeCloseTo(0, 5);
    }
  });

  it('una persona es siempre la misma, y en España lleva dos apellidos y en China el apellido delante', () => {
    expect(personaDe('ESP', 77)).toEqual(personaDe('ESP', 77));
    expect(personaDe('ESP', 77).nombre.split(' ')).toHaveLength(3);
    expect(personaDe('CHN', 77).nombre.split(' ')).toHaveLength(2);
    const mujeres = (pais: string) =>
      Array.from({ length: 400 }, (_, i) => personaDe(pais, i + 1)).filter((p) => p.sexo === 'm')
        .length / 400;
    expect(mujeres('SWE')).toBeGreaterThan(0.38);
    expect(mujeres('IRN')).toBeLessThan(0.15);
  });

  it('en los regímenes cerrados salen del grupo que manda y hay menos donde elegir', () => {
    const perfiles = (id: string) => {
      const partida = nueva();
      return candidatosPara(partida, id, 'sanidad').map((x) => x.perfil);
    };
    expect(perfiles('ESP')).toHaveLength(8);
    expect(perfiles('ESP')).toEqual(
      expect.arrayContaining(['tecnico', 'confianza', 'popular', 'partido', 'aliado', 'empresa']),
    );
    expect(perfiles('CHN').filter((x) => x === 'cuadro')).toHaveLength(4);
    expect(perfiles('SAU')).toContain('familia');
    expect(perfiles('IRN')).toContain('clerigo');
    expect(perfiles('MMR')).toContain('militar');
    expect(perfiles('CHN')).not.toContain('aliado');
  });

  it('los candidatos son los mismos aunque se vuelva a mirar, y cambian cada trimestre', () => {
    const partida = nueva();
    const semillas = (fecha: string) =>
      candidatosPara({ ...partida, fecha }, 'ESP', 'interior').map((x) => x.semilla);
    expect(semillas('2010-01-01')).toEqual(semillas('2010-03-20'));
    expect(semillas('2010-04-01')).not.toEqual(semillas('2010-03-20'));
  });
});

describe('lo que influye un ministro', () => {
  const poner = (competencia: number, desde = '2005-01-01'): Partida => {
    const partida = nueva();
    const pais = de(partida, 'ESP');
    pais.gabinete.ministros.sanidad = {
      ...crearMinistro(9, 'partido', desde),
      competencia,
    };
    ponerRendimientos(pais, partida.fecha);
    return partida;
  };

  it('con un mal ministro el mismo dinero rinde menos y el servicio empeora; con uno bueno, mejora', () => {
    const calidad = (competencia: number) => {
      const pais = de(poner(competencia), 'ESP');
      for (let i = 0; i < 24; i++) {
        avanzarServicios(servicios(pais), pais.presupuesto, pais.economia);
      }
      return servicios(pais).calidad.sanidad;
    };
    const normal = servicios(de(nueva(), 'ESP')).calidad.sanidad;
    expect(calidad(20)).toBeLessThan(normal - 3);
    expect(calidad(92)).toBeGreaterThan(calidad(20) + 5);
  });

  it('un recién llegado rinde menos los primeros meses y aprende con los años', () => {
    const ministro = crearMinistro(5, 'tecnico', '2010-01-01');
    expect(rendimientoDe(ministro, '2010-01-01')).toBeLessThan(
      rendimientoDe(ministro, '2010-08-01') - 0.1,
    );
    expect(competenciaDe(ministro, '2014-01-01')).toBeGreaterThan(ministro.competencia);
  });

  it('cambiar de ministro cada pocos meses es peor que dejar al que hay', () => {
    const rinde = (cambia: boolean) => {
      const partida = nueva();
      const pais = de(partida, 'ESP');
      let total = 0;
      for (let i = 0; i < 24; i++) {
        const fecha = `201${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-01`;
        partida.fecha = fecha;
        if (cambia && i % 3 === 0) {
          const igual = candidatosPara(partida, 'ESP', 'sanidad').find(
            (x) => x.perfil === 'partido',
          )!;
          nombrar(
            partida,
            'ESP',
            [{ ministerio: 'sanidad', candidato: igual.semilla }],
            seguro(true),
          );
        }
        total += rendimientoDe(pais.gabinete.ministros.sanidad, fecha);
      }
      return { total, popularidad: pais.popularidad, cohesion: cohesionDe(pais.gabinete) };
    };
    expect(rinde(true).total).toBeLessThan(rinde(false).total - 1);
    expect(rinde(true).popularidad).toBeLessThan(rinde(false).popularidad);
    expect(rinde(true).cohesion).toBeLessThan(rinde(false).cohesion);
  });

  it('las leyes salen peor con un mal ministro', () => {
    const buenas = (competencia: number) => {
      let bien = 0;
      const { ESP } = poner(competencia).paises;
      for (let i = 1; i <= 150; i++) {
        const partida = { ...original, paises: { ESP: structuredClone(ESP!) } };
        const ley = {
          id: 'h1',
          tipo: 'reformaSanitaria' as const,
          fecha: '2010-01-01',
          resuelve: '2010-06-01',
        };
        if (resolverLey(partida, 'ESP', ley, '2010-06-01', crearAzar(i)) === 'bien') bien++;
      }
      return bien;
    };
    expect(buenas(90)).toBeGreaterThan(buenas(25) + 25);
  });
});

describe('nombrar y cesar', () => {
  it('cesar a un buen ministro cuesta popularidad y lealtad; al que se culpa de algo, la recupera', () => {
    const prever = (imagen: number, culpa?: string) => {
      const partida = nueva();
      const pais = de(partida, 'ESP');
      Object.assign(pais.gabinete.ministros.sanidad, { imagen, culpa });
      const ministro = { ...crearMinistro(4, 'partido', '2010-01-01'), imagen: 50 };
      return preverCambios(partida, 'ESP', [{ ministerio: 'sanidad', ministro }])!;
    };
    expect(prever(78).popularidad).toBeLessThan(-1);
    expect(prever(20, '2010-05-01').popularidad).toBeGreaterThan(1.5);
    expect(prever(78).lealtad).toBeGreaterThan(prever(20, '2010-05-01').lealtad);
  });

  it('lo previsto es lo que pasa, y queda en el historial', () => {
    const partida = nueva();
    const pais = de(partida, 'ESP');
    const elegido = candidatosPara(partida, 'ESP', 'interior')[0]!;
    const sale = pais.gabinete.ministros.interior.semilla;
    const prevision = preverCambios(partida, 'ESP', [
      { ministerio: 'interior', ministro: elegido },
    ])!;
    const antes = pais.popularidad;
    const hecho = nombrar(
      partida,
      'ESP',
      [{ ministerio: 'interior', candidato: elegido.semilla }],
      crearAzar(1),
    )!;
    expect(hecho.tipo).toBe('ministroCesado');
    expect(hecho.ministros).toEqual([{ ministerio: 'interior', sale, entra: elegido.semilla }]);
    expect(pais.popularidad).toBeCloseTo(antes + prevision.popularidad, 5);
    expect(pais.gabinete.ministros.interior.semilla).toBe(elegido.semilla);
    expect(pais.gabinete.cambios).toBe(1);
    // Ya no es candidato a otra cosa, y un número cualquiera no vale.
    expect(candidatosPara(partida, 'ESP', 'interior').map((x) => x.semilla)).not.toContain(
      elegido.semilla,
    );
    expect(
      nombrar(partida, 'ESP', [{ ministerio: 'defensa', candidato: 12345 }], crearAzar(1)),
    ).toBeNull();
  });

  it('un Gobierno sin gente de otros partidos pierde votos en el Parlamento; con ella, los gana', () => {
    const apoyo = (perfil: 'aliado' | 'tecnico') => {
      const partida = nueva();
      const pais = de(partida, 'ESP');
      for (const m of MINISTERIOS.slice(0, 8)) {
        pais.gabinete.ministros[m] = { ...crearMinistro(3, perfil, '2009-01-01'), lealtad: 60 };
      }
      return preverLey(pais, [], 0)!.apoyo;
    };
    const normal = preverLey(de(nueva(), 'ESP'), [], 0)!.apoyo;
    expect(apoyo('aliado')).toBeGreaterThan(normal + 0.02);
    expect(apoyo('tecnico')).toBeLessThan(normal);
  });

  it('en Estados Unidos confirma el Senado: si lo rechaza, el puesto queda en manos de un interino', () => {
    const partida = nueva();
    const pais = de(partida, 'USA');
    expect(probabilidadDeConfirmar(de(partida, 'ESP'), 'confianza')).toBe(1);
    expect(probabilidadDeConfirmar(pais, 'confianza')).toBeLessThan(
      probabilidadDeConfirmar(pais, 'tecnico'),
    );
    const elegido = candidatosPara(partida, 'USA', 'defensa')[2]!;
    const antes = pais.popularidad;
    const hecho = nombrar(
      partida,
      'USA',
      [{ ministerio: 'defensa', candidato: elegido.semilla }],
      seguro(false),
    )!;
    expect(hecho.tipo).toBe('nombramientoRechazado');
    expect(vacante(pais.gabinete.ministros.defensa)).toBe(true);
    expect(pais.popularidad).toBeLessThan(antes);
    expect(candidatosPara(partida, 'USA', 'defensa').map((x) => x.semilla)).not.toContain(
      elegido.semilla,
    );
  });

  it('en Suiza no se puede cesar a un ministro, pero sí cubrir un puesto vacío', () => {
    const partida = nueva();
    partida.jugador.paisId = 'CHE';
    const { gabinete } = de(partida, 'CHE');
    expect(sePuedeCambiar(gabinete, 'sanidad')).toBe(false);
    const [candidato] = candidatosPara(partida, 'CHE', 'sanidad');
    const cambio = [{ ministerio: 'sanidad' as const, candidato: candidato!.semilla }];
    expect(nombrar(partida, 'CHE', cambio, seguro(true))).toBeNull();
    gabinete.ministros.sanidad = crearMinistro(1, 'interino', '2010-01-01');
    expect(nombrar(partida, 'CHE', cambio, seguro(true))!.tipo).toBe('ministroNombrado');
  });
});

describe('la vida de un Gobierno', () => {
  it('un ministro poco leal acaba filtrando o dimitiendo; uno leal, no', () => {
    const riesgo = (lealtad: number) => {
      const pais = de(nueva(), 'ESP');
      for (const m of MINISTERIOS) pais.gabinete.ministros[m].lealtad = lealtad;
      return riesgosDelGobierno(pais);
    };
    expect(riesgo(75).filtracion).toBe(0);
    expect(riesgo(75).dimision).toBe(0);
    expect(riesgo(25).filtracion).toBeGreaterThan(0.9);
    expect(riesgo(25).dimision).toBeGreaterThan(0.9);
    // Solo se conspira donde el poder es cerrado.
    expect(riesgo(25).conspiracion).toBe(0);
    const china = de(nueva(), 'CHN');
    for (const m of MINISTERIOS) china.gabinete.ministros[m].lealtad = 25;
    expect(riesgosDelGobierno(china).conspiracion).toBeGreaterThan(0.3);
  });

  it('tras dimitir, el ministerio queda en manos de un interino que rinde menos', () => {
    const partida = nueva();
    const pais = de(partida, 'ESP');
    pais.gabinete.ministros.economia.lealtad = 5;
    // (Solo pasa lo que tiene bastante probabilidad.)
    mes(partida, '2010-02-01', { ...crearAzar(1), probabilidad: (p) => p > 0.06 });
    expect(vacante(pais.gabinete.ministros.economia)).toBe(true);
    expect(pais.historial!.at(-1)!.tipo).toBe('ministroDimite');
    expect(servicios(pais).rendimiento!.economia).toBeLessThan(0.95);
    expect(partida.agenda.at(-1)!.importante).toBe(true);
  });

  it('un escándalo quita popularidad cada mes mientras el ministro siga', () => {
    const cae = (sigue: boolean) => {
      const partida = nueva();
      const pais = de(partida, 'ESP');
      Object.assign(pais.gabinete.ministros.sanidad, { escandalo: 5, imagen: 25 });
      if (!sigue) {
        const [candidato] = candidatosPara(partida, 'ESP', 'sanidad');
        nombrar(
          partida,
          'ESP',
          [{ ministerio: 'sanidad', candidato: candidato!.semilla }],
          crearAzar(1),
        );
      }
      const antes = pais.popularidad;
      for (const n of [2, 3, 4]) mes(partida, `2010-0${n}-01`, seguro(false));
      return antes - pais.popularidad;
    };
    expect(cae(true)).toBeCloseTo(1.5, 1);
    expect(cae(false)).toBeCloseTo(0, 1);
  });

  it('se culpa al ministro de lo malo que pasa en su ministerio, y menos si es bueno', () => {
    const imagen = (competencia: number) => {
      const partida = nueva();
      const pais = de(partida, 'ESP');
      const { ministros } = pais.gabinete;
      Object.assign(ministros.interior, { competencia, imagen: 50 });
      pais.historial = [
        {
          id: 'h1',
          tipo: 'terremoto',
          pais: 'ESP',
          fecha: '2010-01-15',
          lugar: 0,
          intensidad: 4,
          fallecidos: 10,
          danos: 1e9,
          coste: 1e8,
          pib: -0.001,
          popularidad: -2,
        },
      ];
      mes(partida, '2010-02-01', seguro(false));
      expect(ministros.interior.culpa).toBe('2010-08-01');
      return ministros.interior.imagen;
    };
    expect(imagen(30)).toBeLessThan(44);
    expect(imagen(95)).toBeGreaterThan(imagen(30));
  });

  it('la IA cubre los puestos vacíos y elige mejor si su Presidencia funciona bien', () => {
    const partida = nueva();
    const francia = de(partida, 'FRA');
    francia.gabinete.ministros.sanidad = crearMinistro(1, 'interino', '2009-12-01');
    const propio = de(partida, 'ESP');
    propio.gabinete.ministros.sanidad = crearMinistro(1, 'interino', '2009-12-01');
    mes(partida, '2010-02-01', seguro(false));
    expect(vacante(francia.gabinete.ministros.sanidad)).toBe(false);
    // En el país del jugador decide el jugador.
    expect(vacante(propio.gabinete.ministros.sanidad)).toBe(true);
    const media = (presidencia: number) => {
      const azar = crearAzar(4);
      const candidatos = candidatosPara(partida, 'FRA', 'economia');
      let total = 0;
      for (let i = 0; i < 300; i++) {
        total += elegirComoIa(candidatos, presidencia, azar)!.competencia;
      }
      return total / 300;
    };
    expect(media(85)).toBeGreaterThan(media(15) + 6);
  });

  it('una partida anterior recibe su Gobierno al cargar, sin que cambie la calidad de nada', () => {
    const partida = nueva();
    for (const estado of Object.values(partida.paises)) {
      delete estado.gabinete;
      delete estado.presupuesto?.servicios?.rendimiento;
    }
    partida.fecha = '2013-05-10';
    const cargada = desempaquetar(archivoDe(partida, '0.29.1', new Date(0))).partida;
    expect(faltanGabinetes(cargada)).toBe(true);
    const pais = de(cargada, 'ESP');
    const antes = calidadObjetivo(servicios(pais), pais.presupuesto, pais.economia, 'sanidad');
    ponerGabinetes(cargada, gobiernos);
    expect(faltanGabinetes(cargada)).toBe(false);
    const ahora = calidadObjetivo(servicios(pais), pais.presupuesto, pais.economia, 'sanidad');
    expect(ahora).toBeCloseTo(antes, 0);
  });
});

describe('el sistema de cada país', () => {
  it('no se puede hacer lo mismo en todos', () => {
    const de2010 = (id: string) => sistemaDe(id, gobiernos[id].regimen);
    expect(de2010('ESP').vias).toEqual(['decretoLey', 'proyecto']);
    expect(de2010('ESP').plazo).toBe(30);
    expect(de2010('DEU').vias).toEqual(['urgente', 'proyecto']);
    expect(de2010('USA').vias).toEqual(['orden', 'proyecto']);
    expect(de2010('USA').confirma).toBe('senado');
    expect(de2010('USA').fusionar).toBe('ley');
    expect(de2010('FRA').reservados).toContain('defensa');
    expect(de2010('CHN')).toMatchObject({ cerrado: true, vias: ['decreto'], confirma: null });
    expect(de2010('CHE')).toMatchObject({ cesar: false, fusionar: null, confirma: 'parlamento' });
  });
});
