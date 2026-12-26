// @vitest-environment happy-dom
/** Lo que les pasa a los países: catástrofes, accidentes, crisis y protestas (tarea f23-t1). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import {
  avanzarEnCurso,
  CLASES,
  DEFINICION,
  impactoDe,
  malestar,
  ocurrir,
  probabilidadAlMes,
  riesgoDe,
  sistemaAcontecimientos,
  sortearMes,
  TIPOS,
  type Acontecimiento,
  type Previsto,
} from '../src/sim/acontecimientos';
import { crearAzar } from '../src/sim/azar';
import riesgos from '../src/sim/config/riesgos.json';
import { sistemaEconomia } from '../src/sim/economia';
import { crearMotor } from '../src/sim/motor';
import { crearPartida, type Partida } from '../src/sim/partida';
import { habitantesDe, MINISTERIOS, PARTIDAS, sistemaPresupuesto } from '../src/sim/presupuesto';
import type { Suceso } from '../src/sim/sucesos';
import { traducirSuceso } from '../src/ui/alerta-economica';
import { cifrasDe, lugarDe, ponerContexto, titularDe } from '../src/ui/hechos-vista';

const paises = JSON.parse(
  readFileSync(resolve('public/data/paises-2010.json'), 'utf8'),
) as ConjuntoPaises;

const nueva = (paisId = 'ESP', semilla = 5): Partida =>
  crearPartida({ paisId, dificultad: 'realista', eventosHistoricos: true, semilla }, paises.paises);
const previsto = (cambios: Partial<Previsto> = {}): Previsto => ({
  tipo: 'terremoto',
  pais: 'ESP',
  fecha: '2010-02-10',
  lugar: 0.4,
  intensidad: 4,
  ...cambios,
});
/** El estado de un país con todos sus servicios a la misma nota. */
const conServicio = (partida: Partida, id: string, nota: number) => {
  const estado = partida.paises[id]! as Parameters<typeof malestar>[0];
  for (const m of MINISTERIOS) estado.presupuesto.servicios!.calidad[m] = nota;
  return estado;
};

describe('qué puede pasar y dónde (tarea f23-t1)', () => {
  it('cada tipo tiene su clase, un ministerio que responde y textos', () => {
    const textos = JSON.parse(readFileSync(resolve('src/i18n/es.json'), 'utf8')).juego.hechos.tipos;
    for (const tipo of TIPOS) {
      const d = DEFINICION[tipo];
      expect(CLASES).toContain(d.clase);
      expect(MINISTERIOS, tipo).toContain(d.ministerio);
      // (Una crisis de divisas no pasa por azar: empieza al acabarse las reservas; la de la
      // vivienda, al estallar una burbuja; la de un banco, al quedarse sin capital; y el desplome de
      // la bolsa, al caer mucho en pocos meses. Y las de una quiebra, al no poder pagar.)
      const noPorAzar = [
        'crisisMoneda',
        'crisisVivienda',
        'crisisBancaria',
        'desplomeBolsa',
        'impagoProveedores',
        'impagoSueldos',
        'estallidoSocial',
        'caidaGobierno',
        // (Lo decide un país acreedor: tarea f32-t2.)
        'presionAcreedor',
        // (Llegan de otro país del que huyen: tarea f35-t4.)
        'llegadaRefugiados',
      ];
      if (noPorAzar.includes(tipo)) expect(d.frecuencia).toBe(0);
      else expect(d.frecuencia, tipo).toBeGreaterThan(0);
      for (const campo of ['nombre', 'titular', 'texto'])
        expect(textos[tipo]?.[campo], tipo).toBeTruthy();
    }
    expect(new Set(TIPOS.map((tipo) => DEFINICION[tipo].clase)).size).toBe(CLASES.length);
    for (const tipo of Object.keys(riesgos).filter((k) => !k.startsWith('$'))) {
      expect(TIPOS, tipo).toContain(tipo);
    }
  });

  it('depende de la geografía: hay terremotos en Japón y huracanes en Cuba, no en Austria', () => {
    expect(riesgoDe('terremoto', 'JPN')).toBeGreaterThan(20 * riesgoDe('terremoto', 'FIN'));
    expect(riesgoDe('huracan', 'CUB')).toBeGreaterThan(1);
    expect(riesgoDe('huracan', 'AUT')).toBe(0);
    expect(riesgoDe('accidenteNuclear', 'FRA')).toBeGreaterThan(0);
    expect(riesgoDe('accidenteNuclear', 'ITA')).toBe(0);
  });

  it('con mal servicio pasan más accidentes; con paro, precios altos y recortes, más protestas', () => {
    const partida = nueva();
    const p = (nota: number) =>
      probabilidadAlMes('apagon', 'ESP', conServicio(partida, 'ESP', nota));
    expect(p(25)).toBeGreaterThan(2 * p(75));
    const espana = nueva().paises.ESP! as Parameters<typeof malestar>[0];
    const antes = malestar(espana);
    espana.economia.paro += 0.08;
    const conParo = malestar(espana);
    expect(conParo).toBeGreaterThan(antes);
    espana.economia.inflacion = 0.15;
    const conPrecios = malestar(espana);
    expect(conPrecios).toBeGreaterThan(conParo);
    for (const m of ['sanidad', 'educacion'] as const) {
      for (const parte of PARTIDAS) espana.presupuesto.ministerios[m][parte] *= 0.7;
      espana.presupuesto.empleados[m] *= 0.7;
    }
    expect(malestar(espana)).toBeGreaterThan(conPrecios);
  });
});

describe('el daño (tarea f23-t1)', () => {
  it('destruye capital, baja el PIB, causa víctimas y cuesta dinero y popularidad', () => {
    const partida = nueva();
    const espana = partida.paises.ESP!;
    const antes = structuredClone(espana);
    const hecho = ocurrir(partida, previsto())!;
    expect(espana.economia!.pib).toBeLessThan(antes.economia!.pib);
    expect(espana.economia!.confianzaConsumidores).toBeLessThan(
      antes.economia!.confianzaConsumidores,
    );
    expect(habitantesDe(espana as never)).toBeLessThan(habitantesDe(antes as never));
    expect(espana.tesoreria).toBeCloseTo(antes.tesoreria - hecho.coste, -2);
    expect(espana.popularidad).toBeLessThan(antes.popularidad);
    expect(hecho.fallecidos).toBeGreaterThan(0);
    expect(hecho.danos).toBeGreaterThan(1e9);
    expect(hecho.pib).toBeCloseTo(espana.economia!.pib / antes.economia!.pib - 1, 6);
    expect(espana.historial).toEqual([hecho]);
    expect(partida.noticias).toEqual([hecho]);
  });

  it('con peores servicios, el mismo terremoto hace más daño y mata mucho más', () => {
    const con = (nota: number) => impactoDe(previsto(), conServicio(nueva(), 'ESP', nota));
    expect(con(20).capital).toBeGreaterThan(2 * con(80).capital);
    expect(con(20).fallecidos).toBeGreaterThan(5 * con(80).fallecidos);
    expect(con(20).popularidad).toBeLessThan(con(80).popularidad);
  });

  it('a más intensidad, más daño; en un país grande pesa menos', () => {
    const espana = nueva().paises.ESP! as Parameters<typeof malestar>[0];
    const capital = [1, 2, 3, 4, 5].map(
      (intensidad) => impactoDe(previsto({ intensidad }), espana).capital,
    );
    for (let i = 1; i < 5; i++) expect(capital[i]).toBeGreaterThan(capital[i - 1]!);
    const partida = nueva();
    const en = (id: string) => impactoDe(previsto({ pais: id }), conServicio(partida, id, 50));
    expect(en('HTI').capital).toBeGreaterThan(3 * en('CHN').capital);
  });

  it('se rehace solo en parte: sin hacer nada, el país queda peor que antes', () => {
    const partida = nueva();
    const espana = partida.paises.ESP!;
    const pib = espana.economia!.pib;
    const popularidad = espana.popularidad;
    ocurrir(partida, previsto({ intensidad: 5 }));
    const trasElGolpe = espana.economia!.pib;
    for (let mes = 0; mes < 30; mes++) avanzarEnCurso(espana);
    expect(espana.enCurso).toHaveLength(0);
    expect(espana.economia!.pib).toBeGreaterThan(trasElGolpe);
    expect(espana.economia!.pib).toBeLessThan(pib);
    expect(espana.popularidad).toBeCloseTo(popularidad, 6);
  });

  it('varios a la vez no se pisan: cada enfado se va olvidando', () => {
    const partida = nueva();
    const espana = partida.paises.ESP!;
    const { popularidad } = espana;
    for (const tipo of ['huelga', 'corrupcion', 'apagon'] as const) {
      ocurrir(partida, previsto({ tipo, intensidad: 2 }));
    }
    expect(espana.popularidad).toBeLessThan(popularidad - 3);
    for (let mes = 0; mes < 24; mes++) avanzarEnCurso(espana);
    expect(espana.popularidad).toBeCloseTo(popularidad, 6);
  });

  it('una buena noticia ayuda: más capital y popularidad, sin coste', () => {
    const partida = nueva();
    const espana = partida.paises.ESP!;
    const { pib } = espana.economia!;
    const hecho = ocurrir(partida, previsto({ tipo: 'inversion' }))!;
    expect(espana.economia!.pib).toBeGreaterThan(pib);
    expect(hecho.danos).toBeLessThan(0);
    expect(hecho.coste).toBe(0);
    expect(hecho.popularidad).toBeGreaterThan(0);
  });
});

describe('en la partida (tarea f23-t1)', () => {
  it('cada partida tiene sus sucesos; la misma semilla, los mismos', () => {
    const mes = (semilla: number) => {
      const azar = crearAzar(semilla);
      const partida = nueva('ESP', semilla);
      return Array.from({ length: 6 }, () => sortearMes(partida, '2010-02-01', azar)).flat();
    };
    const uno = mes(5);
    expect(uno).toEqual(mes(5));
    expect(uno).not.toEqual(mes(6));
    expect(uno.length).toBeGreaterThan(100);
    for (const { fecha, intensidad } of uno) {
      expect(fecha.startsWith('2010-02-')).toBe(true);
      expect(intensidad >= 1 && intensidad <= 5).toBe(true);
    }
  });

  it(
    'el motor los cuenta a la pantalla y avisa al jugador de los suyos',
    { timeout: 20_000 },
    () => {
      const motor = crearMotor({
        sistemas: [sistemaAcontecimientos, sistemaEconomia, sistemaPresupuesto],
      });
      // (Una partida con varios sucesos en España.)
      motor.atender({ tipo: 'empezar', partida: nueva('ESP', 7), pausaAutomatica: false });
      motor.atender({ tipo: 'velocidad', velocidad: 3 });
      const noticias: Acontecimiento[] = [];
      const sucesos: Suceso[] = [];
      while (motor.partida!.fecha < '2012-01-05') {
        for (const mensaje of motor.avanzar(400)) {
          if (mensaje.tipo === 'noticias') noticias.push(...mensaje.hechos);
          if (mensaje.tipo === 'suceso') sucesos.push(mensaje.suceso);
        }
      }
      expect(noticias.length).toBeGreaterThan(500);
      // (Los que cambian, porque se responde a ellos, vuelven a llegar con el mismo identificador.)
      const ultimas = new Map(noticias.map((h) => [h.id, h]));
      const propias = [...ultimas.values()].filter((h) => h.pais === 'ESP');
      expect(propias.length).toBeGreaterThan(2);
      expect(sucesos.map((s) => s.hecho!.id)).toEqual(propias.map((h) => h.id));
      expect(ultimas.size).toBeLessThan(noticias.length);
      // Lo que se podía atender y no se ha atendido se cierra solo al acabar el plazo.
      for (const { emergencia } of ultimas.values()) {
        if (emergencia && emergencia.limite < '2012-01-01') expect(emergencia.cerrada).toBe(true);
      }
      // El historial de los demás se recorta, y no queda nada sin contar.
      for (const estado of Object.values(motor.partida!.paises)) {
        expect(estado.historial?.length ?? 0).toBeLessThanOrEqual(60);
      }
      expect(motor.partida!.noticias).toBeUndefined();
    },
  );
});

describe('cómo se cuenta (tarea f23-t1)', () => {
  beforeEach(() => {
    ponerContexto({
      nombreDe: (pais) => paises.paises[pais]!.nombre,
      ciudades: () => [
        { nombre: 'Madrid', pais: 'ESP', lat: 40.4, lon: -3.7, poblacion: 3_200_000 },
        { nombre: 'Lorca', pais: 'ESP', lat: 37.7, lon: -1.7, poblacion: 90_000 },
      ],
    });
  });

  it('el titular lleva una ciudad del país, siempre la misma, o el país si no hay', () => {
    const partida = nueva();
    const hecho = ocurrir(partida, previsto({ lugar: 0.99 }))!;
    expect(lugarDe(hecho)!.nombre).toBe('Lorca');
    expect(titularDe(hecho)).toBe('Terremoto en Lorca');
    expect(titularDe({ ...hecho, lugar: 0.1 })).toBe('Terremoto en Madrid');
    expect(titularDe({ ...hecho, pais: 'JPN' })).toBe('Terremoto en Japón');
  });

  it('el aviso dice qué ha pasado, su gravedad y sus cifras', () => {
    const partida = nueva();
    const hecho = ocurrir(partida, previsto({ lugar: 0.99 }))!;
    const suceso = traducirSuceso({
      id: hecho.id,
      titulo: '',
      texto: '',
      fecha: hecho.fecha,
      hora: 1,
      importante: true,
      origen: 'evento',
      hecho,
    });
    expect(suceso.titulo).toBe('Terremoto en Lorca');
    expect(suceso.texto).toContain('Gravedad: muy grave');
    expect(suceso.texto).toMatch(/Fallecidos: [\d.]+ · Daños: [\d.]+ M\$/);
    expect(cifrasDe(hecho).map((c) => c.id)).toEqual([
      'fallecidos',
      'danos',
      'coste',
      'pib',
      'popularidad',
    ]);
  });
});
