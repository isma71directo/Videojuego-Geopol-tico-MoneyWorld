/** La población de cada región, el reparto de la inversión y los planes regionales (tarea f36-t1). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar, type Azar } from '../src/sim/azar';
import config from '../src/sim/config/regiones.json';
import {
  decidirRegiones,
  gustoDelReparto,
  preverRegiones,
  sistemaRegiones,
} from '../src/sim/decidir-regiones';
import { habitantes } from '../src/sim/demografia';
import { pibNominal, sistemaEconomia } from '../src/sim/economia';
import { sumarMeses } from '../src/sim/efectos';
import { crearPartida, type Partida } from '../src/sim/partida';
import { sistemaPoblacion } from '../src/sim/poblacion';
import {
  brechaDe,
  conTerritorio,
  creceAlAnio,
  faltanRegiones,
  flujosEntreRegiones,
  gustoDelPlan,
  impedimentoPlan,
  loQueHariaConLasRegiones,
  movimientos,
  paroPorRegion,
  parteUrbana,
  pibDeRegion,
  ponerRegiones,
  regionesEn2010,
  type EstadoConTerritorio,
} from '../src/sim/regiones';

const leer = <T>(ruta: string): T => JSON.parse(readFileSync(ruta, 'utf8')) as T;
const { paises } = leer<ConjuntoPaises>('public/data/paises-2010.json');
const gobiernos = leer<{ paises: Parameters<typeof crearPartida>[2] }>(
  'public/data/gobiernos-2010.json',
).paises;
const nueva = (paisId = 'ESP'): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: 7, finPorQuiebra: true },
    paises,
    gobiernos,
  );
const de = (partida: Partida, id = partida.jugador.paisId): EstadoConTerritorio =>
  partida.paises[id] as EstadoConTerritorio;
const siempre = (n: number): Azar =>
  ({ ...crearAzar(1), siguiente: () => n, probabilidad: (p: number) => n < p }) as Azar;
const nunca = siempre(0.9999);
const suma = ({ territorio }: EstadoConTerritorio): number =>
  Object.values(territorio.regiones).reduce((t, { hab }) => t + hab, 0);

/** Pasan unos meses, solo con la población, las regiones y la economía. */
function pasar(partida: Partida, meses: number, azar: Azar = nunca): void {
  for (let i = 0; i < meses; i++) {
    partida.fecha = sumarMeses(partida.fecha, 1);
    const paso = [{ ritmo: 'mensual' as const, fecha: partida.fecha }];
    for (const s of [sistemaPoblacion, sistemaRegiones, sistemaEconomia]) s(paso, partida, azar);
  }
}
const EXTREMADURA = 'ESP-extremadura';
const MADRID = Object.keys(regionesEn2010('ESP')).find((id) => id.includes('madrid'))!;

describe('la población de cada región', () => {
  it('la suma de las regiones es siempre la población del país', () => {
    const partida = nueva();
    const comprobar = (): void => {
      let cuantos = 0;
      for (const [id, estado] of Object.entries(partida.paises)) {
        if (!conTerritorio(estado)) continue;
        cuantos++;
        const regiones = Object.values(estado.territorio.regiones);
        // (Cada una, en números enteros: como mucho, medio habitante de diferencia por región.)
        expect(Math.abs(suma(estado) - habitantes(estado.demografia)), id).toBeLessThanOrEqual(
          1 + regiones.length / 2,
        );
        const renta = regiones.reduce((t, r) => t + r.hab * r.renta, 0) / suma(estado);
        expect(renta, id).toBeCloseTo(1, 1);
        for (const r of regiones) expect(r.urb).toBeLessThanOrEqual(1);
      }
      expect(cuantos).toBeGreaterThan(180);
    };
    comprobar();
    for (let i = 0; i < 4; i++) {
      pasar(partida, 6);
      comprobar();
    }
  });

  it('en cinco años crecen las capitales y las regiones con más renta, y pierden las demás', () => {
    const partida = nueva();
    const antes = structuredClone(de(partida).territorio);
    const china = structuredClone(de(partida, 'CHN').territorio);
    pasar(partida, 60);
    const cambio = (pais: string, id: string, a: typeof antes): number =>
      de(partida, pais).territorio.regiones[id]!.hab / a.regiones[id]!.hab - 1;
    expect(cambio('ESP', MADRID, antes)).toBeGreaterThan(0.005);
    expect(cambio('ESP', EXTREMADURA, antes)).toBeLessThan(-0.015);
    expect(cambio('CHN', 'CHN-pekin', china)).toBeGreaterThan(0.08);
    // Las ciudades crecen, y más deprisa en un país que crece mucho.
    const sube = (pais: string, a: typeof antes): number =>
      parteUrbana(de(partida, pais).territorio) - parteUrbana(a);
    expect(sube('CHN', china)).toBeGreaterThan(0.025);
    expect(sube('ESP', antes)).toBeGreaterThan(0);
    expect(sube('ESP', antes)).toBeLessThan(sube('CHN', china));
  });

  it('los que se van de unas regiones son los que llegan a otras', () => {
    const partida = nueva('NGA');
    for (const pais of ['NGA', 'ESP', 'USA', 'IND']) {
      const estado = de(partida, pais);
      const flujos = Object.values(movimientos(estado));
      expect(Math.abs(flujos.reduce((a, b) => a + b, 0)), pais).toBeLessThan(1);
      const mayores = flujosEntreRegiones(estado, 8);
      expect(mayores).toHaveLength(8);
      for (const { de: origen, a } of mayores) {
        expect(movimientos(estado)[origen]).toBeLessThan(0);
        expect(movimientos(estado)[a]).toBeGreaterThan(0);
      }
    }
  });

  it('hay más paro en las regiones con menos renta, y la media es la del país', () => {
    const estado = de(nueva());
    const paro = paroPorRegion(estado);
    expect(paro[EXTREMADURA]).toBeGreaterThan(1.3 * paro[MADRID]!);
    const media = Object.entries(estado.territorio.regiones).reduce(
      (t, [id, { hab }]) => t + hab * paro[id]!,
      0,
    );
    expect(media / suma(estado)).toBeCloseTo(estado.economia.paro, 6);
    const pib = Object.keys(estado.territorio.regiones).reduce(
      (t, id) => t + pibDeRegion(estado, id),
      0,
    );
    expect(pib / pibNominal(estado.economia)).toBeCloseTo(1, 2);
  });

  it('sin decisiones no hay gasto ni cambia la economía', () => {
    const partida = nueva();
    const [con, sin] = [partida, structuredClone(partida)];
    for (let i = 1; i <= 12; i++) {
      const paso = [{ ritmo: 'mensual' as const, fecha: sumarMeses('2010-01-01', i) }];
      sistemaPoblacion(paso, con, nunca);
      sistemaRegiones(paso, con, nunca);
      sistemaPoblacion(paso, sin, nunca);
    }
    expect(de(con).economia).toEqual(de(sin).economia);
    expect(de(con).presupuesto.transversales.regiones).toBeUndefined();
    expect(Math.abs(de(con).popularidad - de(sin).popularidad)).toBeLessThan(0.3);
  });

  it('a una partida guardada antes se le ponen las regiones con sus habitantes de ahora', () => {
    const partida = nueva();
    pasar(partida, 24);
    for (const estado of Object.values(partida.paises)) delete estado.territorio;
    expect(faltanRegiones(partida)).toBe(true);
    ponerRegiones(partida);
    expect(faltanRegiones(partida)).toBe(false);
    expect(Math.abs(suma(de(partida)) - habitantes(de(partida).demografia))).toBeLessThan(12);
    pasar(partida, 1);
  });
});

describe('el reparto de la inversión', () => {
  const con = (valor: number, meses = 96): { partida: Partida; estado: EstadoConTerritorio } => {
    const partida = nueva();
    if (valor) {
      expect(decidirRegiones(partida, 'ESP', { tipo: 'reparto', valor })).not.toBeNull();
    }
    pasar(partida, meses);
    return { partida, estado: de(partida) };
  };
  const [concentra, igual, reparte] = [con(-1), con(0), con(1)].map(({ estado }) => estado) as [
    EstadoConTerritorio,
    EstadoConTerritorio,
    EstadoConTerritorio,
  ];

  it('concentrar da más crecimiento, pero separa las regiones y vacía las que menos tienen', () => {
    expect(concentra.economia.pib).toBeGreaterThan(1.004 * igual.economia.pib);
    expect(brechaDe(concentra.territorio.regiones)).toBeGreaterThan(
      1.1 * brechaDe(igual.territorio.regiones),
    );
    expect(concentra.territorio.regiones[EXTREMADURA]!.hab).toBeLessThan(
      igual.territorio.regiones[EXTREMADURA]!.hab,
    );
    expect(concentra.territorio.cohesion).toBeLessThan(igual.territorio.cohesion - 12);
    expect(concentra.presupuesto.efectos!.territorio).toBeGreaterThan(0.5);
    expect(concentra.popularidad).toBeLessThan(igual.popularidad - 5);
    expect(concentra.banca!.vivienda.precio).toBeGreaterThan(igual.banca!.vivienda.precio);
  });

  it('repartir une las regiones y frena la despoblación, pero crece menos la economía', () => {
    expect(reparte.economia.pib).toBeLessThan(0.998 * igual.economia.pib);
    expect(brechaDe(reparte.territorio.regiones)).toBeLessThan(
      0.92 * brechaDe(igual.territorio.regiones),
    );
    expect(reparte.territorio.regiones[EXTREMADURA]!.hab).toBeGreaterThan(
      igual.territorio.regiones[EXTREMADURA]!.hab,
    );
    expect(reparte.territorio.cohesion).toBeGreaterThan(igual.territorio.cohesion + 12);
    expect(reparte.presupuesto.efectos!.territorio).toBeLessThan(-0.3);
  });

  it('cambia poco a poco, y lo critican las regiones que salen perdiendo', () => {
    const partida = nueva();
    const estado = de(partida);
    const gusto = gustoDelReparto(estado, 1);
    const hecho = decidirRegiones(partida, 'ESP', { tipo: 'reparto', valor: 1 })!;
    expect(hecho.popularidad).toBe(gusto);
    expect(hecho.territorio).toEqual({ reparto: 1, antes: 0 });
    pasar(partida, 3);
    expect(estado.territorio.reparto).toBeCloseTo(3 * config.inversion.alMes, 5);
    // Lo mismo otra vez, o algo que no es un número, no cambia nada.
    expect(decidirRegiones(partida, 'ESP', { tipo: 'reparto', valor: 1 })).toBeNull();
    expect(decidirRegiones(partida, 'ESP', { tipo: 'reparto', valor: Number.NaN })).toBeNull();
    // Concentrar, con más gente en las regiones de menos renta, gusta menos que repartir.
    expect(gustoDelReparto(de(nueva()), -1)).toBeLessThan(gustoDelReparto(de(nueva()), 1));
  });
});

describe('los planes para una región', () => {
  const plan = { tipo: 'plan', region: EXTREMADURA, tamano: 'grande' } as const;

  it('cuesta dinero cada mes, da empleo y la región gana renta y pierde menos gente', () => {
    const [partida, sin] = [nueva(), nueva()];
    const paro = de(partida).economia.paroEstructural;
    const hecho = decidirRegiones(partida, 'ESP', plan)!;
    expect(hecho.coste).toBeGreaterThan(5e8);
    expect(de(partida).economia.paroEstructural).toBeLessThan(paro);
    pasar(partida, 36);
    pasar(sin, 36);
    const [a, b] = [de(partida), de(sin)];
    expect(a.presupuesto.transversales.regiones).toBeGreaterThan(5e8);
    const [con, igual] = [a, b].map((e) => e.territorio.regiones[EXTREMADURA]!);
    expect(con!.renta).toBeGreaterThan(1.025 * igual!.renta);
    expect(con!.hab).toBeGreaterThan(igual!.hab + 3000);
    expect(a.territorio.cohesion).toBeGreaterThan(b.territorio.cohesion);
  });

  it('con una mala administración, casi todo el dinero se pierde', () => {
    const ganado = (calidad: number): number => {
      const partida = nueva();
      de(partida).presupuesto.servicios!.calidad.territorial = calidad;
      const antes = de(partida).territorio.regiones[EXTREMADURA]!.renta;
      decidirRegiones(partida, 'ESP', plan);
      pasar(partida, 36);
      return de(partida).territorio.regiones[EXTREMADURA]!.renta / antes - 1;
    };
    expect(ganado(5)).toBeLessThan(0.55 * ganado(90));
  });

  it('lo critican las demás regiones, más si la región ya tiene mucha renta', () => {
    const estado = de(nueva());
    expect(gustoDelPlan(estado, EXTREMADURA, 'grande')).toBeLessThan(-0.5);
    // Donde vive mucha gente, el apoyo de la región pesa más que las críticas.
    expect(gustoDelPlan(estado, 'ESP-andalucia', 'grande')).toBeGreaterThan(0);
    const poca = (renta: number): number => {
      const otro = structuredClone(estado);
      otro.territorio.regiones[EXTREMADURA]!.renta = renta;
      return gustoDelPlan(otro, EXTREMADURA, 'grande');
    };
    expect(poca(1.6)).toBeLessThan(poca(0.7));
  });

  it('dura cuatro años: al acabar se van los empleos, se cuenta y queda lo que ha crecido', () => {
    const partida = nueva();
    const estado = de(partida);
    decidirRegiones(partida, 'ESP', plan);
    pasar(partida, 47);
    expect(estado.territorio.planes).toHaveLength(1);
    const renta = estado.territorio.regiones[EXTREMADURA]!.renta;
    pasar(partida, 1);
    expect(estado.territorio.planes).toHaveLength(0);
    const hecho = estado.historial!.find(({ tipo }) => tipo === 'planRegionalAcaba')!;
    expect(hecho.territorio!.region).toBe(EXTREMADURA);
    expect(hecho.territorio!.renta).toBeGreaterThan(0.02);
    expect(hecho.coste).toBeGreaterThan(2e9);
    expect(partida.agenda.some((x) => x.hecho?.tipo === 'planRegionalAcaba')).toBe(true);
    pasar(partida, 12);
    expect(estado.presupuesto.transversales.regiones).toBeUndefined();
    expect(estado.territorio.regiones[EXTREMADURA]!.renta).toBeGreaterThan(0.985 * renta);
  });

  it('hay un límite de planes, y retirar uno cuesta popularidad y empleos', () => {
    const partida = nueva();
    const estado = de(partida);
    for (const region of [EXTREMADURA, 'ESP-andalucia', 'ESP-canarias']) {
      expect(decidirRegiones(partida, 'ESP', { ...plan, region }), region).not.toBeNull();
    }
    expect(impedimentoPlan(estado, EXTREMADURA)).toBe('yaHay');
    expect(impedimentoPlan(estado, 'ESP-galicia')).toBe('muchos');
    expect(impedimentoPlan(estado, 'FRA-alsacia')).toBe('sinRegion');
    expect(decidirRegiones(partida, 'ESP', { ...plan, region: 'ESP-galicia' })).toBeNull();
    const paro = estado.economia.paroEstructural;
    const hecho = decidirRegiones(partida, 'ESP', { tipo: 'retirarPlan', region: EXTREMADURA })!;
    expect(hecho.popularidad).toBeLessThan(0);
    expect(estado.economia.paroEstructural).toBeGreaterThan(paro);
    expect(estado.territorio.planes).toHaveLength(2);
    expect(
      decidirRegiones(partida, 'ESP', { tipo: 'retirarPlan', region: EXTREMADURA }),
    ).toBeNull();
  });
});

describe('lo que se prevé y lo que hacen los demás países', () => {
  it('lo previsto se parece a lo que pasa', () => {
    const partida = nueva();
    const estado = de(partida);
    const copia = structuredClone(estado);
    const cambio = { reparto: 1, plan: { region: EXTREMADURA, tamano: 'mediano' as const } };
    let anios = 0;
    const previsto = preverRegiones(estado, partida.fecha, 4, cambio, () => anios++);
    expect(anios).toBe(4);
    // (Prever no cambia la partida.)
    expect(estado).toEqual(copia);
    decidirRegiones(partida, 'ESP', { tipo: 'reparto', valor: 1 });
    decidirRegiones(partida, 'ESP', { tipo: 'plan', ...cambio.plan });
    pasar(partida, 48);
    for (const [id, r] of Object.entries(estado.territorio.regiones)) {
      expect(Math.abs(previsto.regiones[id]!.hab / r.hab - 1), id).toBeLessThan(0.03);
      expect(Math.abs(previsto.regiones[id]!.renta / r.renta - 1), id).toBeLessThan(0.02);
    }
    expect(Math.abs(previsto.cohesion - estado.territorio.cohesion)).toBeLessThan(5);
  });

  it('la IA reparte si las regiones están enfadadas y ayuda a la que más gente pierde', () => {
    const partida = nueva('FRA');
    const estado = de(partida, 'ITA');
    estado.territorio.cohesion = 30;
    expect(loQueHariaConLasRegiones(estado, siempre(0))).toEqual({ tipo: 'reparto', valor: 0.5 });
    estado.territorio.objetivo = 0.5;
    estado.presupuesto.deuda = 0;
    const plan = loQueHariaConLasRegiones(estado, siempre(0));
    if (plan?.tipo === 'plan') {
      const crecen = creceAlAnio(estado);
      const pobres = Object.keys(crecen).filter(
        (id) => estado.territorio.regiones[id]!.renta < 0.95,
      );
      expect(crecen[plan.region]).toBe(Math.min(...pobres.map((id) => crecen[id]!)));
    } else expect(plan).toBeNull();
    expect(loQueHariaConLasRegiones(estado, nunca)).toBeNull();
  });
});
