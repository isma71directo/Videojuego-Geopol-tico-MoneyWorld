/** La población de cada país: edades, nacimientos, muertes y migración (tarea f35-t1). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ArchivoDemografia } from '../scripts/datos/lib/tipos';
import type { ConjuntoPaises } from '../src/datos/paises';
import configEconomia from '../src/sim/config/economia.json';
import {
  crecimientos,
  demografiaInicial,
  edadMediana,
  enEdadDeTrabajar,
  esperanzaDeVida,
  habitantes,
  mayores,
  menores,
  pasarMeses,
  perderHabitantes,
  proyectar,
  usuarios,
  type Demografia,
  type Entorno,
} from '../src/sim/demografia';
import { crearAzar } from '../src/sim/azar';
import { avanzarMes, sistemaEconomia } from '../src/sim/economia';
import { crearPartida, type Partida } from '../src/sim/partida';
import {
  avanzarPoblacion,
  faltaPoblacion,
  ponerPoblacion,
  sistemaPoblacion,
} from '../src/sim/poblacion';
import { avanzarPresupuesto, habitantesDe, sistemaPresupuesto } from '../src/sim/presupuesto';
import { esfuerzoDe } from '../src/sim/servicios';

const leer = <T>(ruta: string): T => JSON.parse(readFileSync(ruta, 'utf8')) as T;
const { paises } = leer<ConjuntoPaises>('public/data/paises-2010.json');
const reales = leer<ArchivoDemografia>('fuentes/datos/onu-demografia.json').paises;

const de2010 = (id: string): Demografia =>
  demografiaInicial(paises[id]!.demografia, paises[id]!.datos.poblacion!, {
    paro: 0.08,
    activos: 1e6,
  });
/** Pasan unos años con la migración de 2010. */
function pasan(id: string, anios: number, entorno: Entorno = {}): Demografia {
  const d = de2010(id);
  for (let i = 0; i < anios * 12; i++) {
    const neta = ((d.base.neta / 1000) * habitantes(d)) / 12;
    pasarMeses(d, entorno, { llegan: Math.max(0, neta), seVan: Math.max(0, -neta) });
  }
  return d;
}
const parteMayores = (d: Demografia): number => (100 * mayores(d)) / habitantes(d);
const nueva = (): Partida =>
  crearPartida(
    {
      paisId: 'ESP',
      dificultad: 'normal',
      eventosHistoricos: true,
      semilla: 7,
      finPorQuiebra: true,
    },
    paises,
  );

describe('población de 2010', () => {
  it('empieza con los habitantes, los nacimientos y las muertes de cada país', () => {
    for (const [id, pais] of Object.entries(paises)) {
      const d = de2010(id);
      const poblacion = pais.datos.poblacion!;
      expect(Math.abs(habitantes(d) / poblacion - 1), id).toBeLessThan(0.02);
      if (poblacion < 1e6) continue;
      expect(d.alAnio.nacimientos / poblacion, id).toBeCloseTo(
        pais.demografia.nacimientos / 1000,
        4,
      );
      expect(esperanzaDeVida(d), id).toBeCloseTo(pais.demografia.esperanza, 5);
      // El primer mes nacen y mueren los que dicen los datos.
      const antes = { ...d.alAnio };
      pasarMeses(d);
      expect(Math.abs(d.alAnio.nacimientos / antes.nacimientos - 1), id).toBeLessThan(0.02);
      expect(Math.abs(d.alAnio.muertes / antes.muertes - 1), id).toBeLessThan(0.03);
    }
  });

  it('Japón es un país de mayores y Nigeria, de niños', () => {
    expect(parteMayores(de2010('JPN'))).toBeGreaterThan(20);
    expect(edadMediana(de2010('JPN'))).toBeGreaterThan(43);
    expect(parteMayores(de2010('NGA'))).toBeLessThan(4);
    expect(edadMediana(de2010('NGA'))).toBeLessThan(20);
    expect(menores(de2010('NGA')) / habitantes(de2010('NGA'))).toBeGreaterThan(0.4);
  });
});

describe('el paso de los años', () => {
  it('en 2020, los países grandes tienen los habitantes que tuvieron (±5 %) y sus mayores', () => {
    // (Con la migración de siempre. Fuera: Turquía, por los refugiados de Siria; y Pakistán y
    // Tanzania, donde la ONU ha cambiado sus cuentas.)
    const distintos = ['TUR', 'PAK', 'TZA'];
    const grandes = Object.keys(paises).filter(
      (id) => paises[id]!.datos.poblacion! > 4e7 && !distintos.includes(id),
    );
    expect(grandes.length).toBeGreaterThan(25);
    for (const id of grandes) {
      const d = pasan(id, 10);
      const real = reales[id]!.en2020;
      expect(Math.abs(habitantes(d) / real.poblacion - 1), id).toBeLessThan(0.05);
      expect(Math.abs(parteMayores(d) - real.mayores), id).toBeLessThan(2.6);
    }
  });

  it('las cuentas cuadran: lo que cambia es lo que nace, muere, llega y se va', () => {
    const d = de2010('FRA');
    const antes = habitantes(d);
    pasarMeses(d, {}, { llegan: 9000, seVan: 4000 });
    const { nacimientos, muertes, llegadas, salidas } = d.alAnio;
    expect([llegadas, salidas]).toEqual([108000, 48000]);
    expect(habitantes(d) - antes).toBeCloseTo((nacimientos - muertes) / 12 + 5000, -2);
  });

  it('la proyección es lo mismo que dejar pasar los años', () => {
    const d = pasan('ESP', 1);
    const proyectada = proyectar(d, 10);
    const { llegadas, salidas } = d.alAnio;
    for (let i = 0; i < 120; i++) {
      pasarMeses(d, {}, { llegan: llegadas / 12, seVan: salidas / 12 });
    }
    expect(Math.abs(habitantes(proyectada) / habitantes(d) - 1)).toBeLessThan(0.003);
    expect(Math.abs(mayores(proyectada) / mayores(d) - 1)).toBeLessThan(0.01);
  });
});

describe('nada mejora solo', () => {
  it('con más paro nacen menos, y con peor sanidad se vive menos', () => {
    const normal = pasan('ESP', 8, { paro: 0.08, sanidad: 60 });
    const conParo = pasan('ESP', 8, { paro: 0.25, sanidad: 60 });
    expect(conParo.alAnio.nacimientos).toBeLessThan(normal.alAnio.nacimientos * 0.92);
    // (La sanidad de la que se parte es la del primer mes.)
    const peor = de2010('ESP');
    pasarMeses(peor, { sanidad: 60 });
    for (let i = 0; i < 95; i++) pasarMeses(peor, { sanidad: 35 });
    expect(esperanzaDeVida(peor)).toBeLessThan(esperanzaDeVida(normal) - 1);
    expect(esperanzaDeVida(peor)).toBeLessThan(paises.ESP!.demografia.esperanza);
  });

  it('un país que envejece tiene menos trabajadores, más pensionistas y una sanidad más cara', () => {
    const d = de2010('JPN');
    const luego = pasan('JPN', 10);
    expect(enEdadDeTrabajar(luego)).toBeLessThan(enEdadDeTrabajar(d) * 0.95);
    expect(mayores(luego)).toBeGreaterThan(mayores(d) * 1.15);
    expect(usuarios(d, 'sanidad')).toBeCloseTo(1e6, 5);
    expect(usuarios(luego, 'sanidad') / usuarios(luego, 'todos')).toBeGreaterThan(1.08);
    // Y en uno joven, lo que crece son los colegios.
    expect(usuarios(pasan('NGA', 10), 'educacion')).toBeGreaterThan(1.25e6);
  });

  it('una catástrofe quita habitantes de todas las edades', () => {
    const d = de2010('HTI');
    const antes = habitantes(d);
    const parte = parteMayores(d);
    perderHabitantes(d, 200_000);
    expect(antes - habitantes(d)).toBeCloseTo(200_000, -2);
    expect(parteMayores(d)).toBeCloseTo(parte, 2);
  });
});

describe('la población en la partida', () => {
  it('cada país la tiene, y de ella salen sus habitantes', () => {
    const partida = nueva();
    expect(faltaPoblacion(partida)).toBe(false);
    const { ESP, JPN, NGA } = partida.paises;
    expect(habitantesDe(ESP as never)).toBeCloseTo(paises.ESP!.datos.poblacion!, -3);
    // Los trabajadores crecen según las edades, no según lo rico que es el país.
    expect(JPN!.economia!.crecimientoTrabajo!).toBeLessThan(-0.005);
    expect(NGA!.economia!.crecimientoTrabajo!).toBeGreaterThan(0.02);
    // La economía empieza creciendo lo mismo que en los datos.
    expect(ESP!.presupuesto!.usuarios!.sanidad).toBeCloseTo(ESP!.presupuesto!.activos, -1);
  });

  it('en Japón hay cada vez menos trabajadores y las pensiones cuestan más', () => {
    const partida = nueva();
    const { JPN, NGA } = partida.paises;
    const activos = { JPN: JPN!.presupuesto!.activos, NGA: NGA!.presupuesto!.activos };
    const pensiones = JPN!.presupuesto!.transversales.pensiones;
    const mes = [{ ritmo: 'mensual', fecha: partida.fecha }] as never;
    for (let i = 0; i < 60; i++) {
      sistemaPoblacion(mes, partida, crearAzar(1));
      sistemaEconomia(mes, partida, null as never);
      sistemaPresupuesto(mes, partida, null as never);
    }
    expect(JPN!.presupuesto!.activos).toBeLessThan(activos.JPN * 0.97);
    expect(NGA!.presupuesto!.activos).toBeGreaterThan(activos.NGA * 1.12);
    expect(JPN!.presupuesto!.transversales.pensiones).toBeGreaterThan(pensiones * 1.12);
  });

  it('con más mayores, el mismo dinero da peor sanidad', () => {
    const { presupuesto, economia } = nueva().paises.ITA!;
    const antes = esfuerzoDe(presupuesto!, economia!, 'sanidad', 30_000);
    const defensa = esfuerzoDe(presupuesto!, economia!, 'defensa', 30_000);
    presupuesto!.usuarios!.sanidad *= 1.1;
    expect(esfuerzoDe(presupuesto!, economia!, 'sanidad', 30_000)).toBeCloseTo(antes / 1.1, 5);
    expect(esfuerzoDe(presupuesto!, economia!, 'defensa', 30_000)).toBe(defensa);
  });

  it('una partida anterior la recibe al cargar, con los habitantes que tiene en ese momento', () => {
    const partida = nueva();
    const { ESP } = partida.paises;
    delete ESP!.demografia;
    delete ESP!.presupuesto!.usuarios;
    delete ESP!.economia!.crecimientoTrabajo;
    ESP!.presupuesto!.activos *= 1.04;
    const habia = habitantesDe(ESP as never);
    expect(faltaPoblacion(partida)).toBe(true);
    // (Sin población por edades, los trabajadores crecen como en su grupo de países.)
    const { economia, presupuesto } = structuredClone(ESP!);
    avanzarMes(economia!);
    avanzarPresupuesto(presupuesto!, economia!, { tesoreria: 0 });
    expect(presupuesto!.activos / ESP!.presupuesto!.activos).toBeCloseTo(
      (1 + configEconomia.crecimientoPoblacion.alto) ** (1 / 12),
      8,
    );
    ponerPoblacion(partida, paises);
    expect(faltaPoblacion(partida)).toBe(false);
    expect(habitantesDe(ESP as never)).toBeCloseTo(habia, -3);
    avanzarPoblacion(ESP!);
    expect(crecimientos(ESP!.demografia!, ESP!.demografia!)).toEqual([0, 0]);
  });
});
