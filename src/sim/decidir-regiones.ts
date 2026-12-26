/**
 * Lo que se decide sobre las regiones (tarea f36-t1; decisiones del jugador, 25/12/2026): a dónde va la
 * inversión pública y los planes para una región. Con lo que se prevé, lo que hace la IA y el sistema que
 * las hace avanzar cada mes. Las cuentas están en src/sim/regiones.ts. Motor puro, sin interfaz.
 */
import { avisar, type Acontecimiento } from './acontecimientos';
import type { Azar } from './azar';
import config from './config/regiones.json';
import { anotarDecision } from './decisiones-ia';
import { habitantes } from './demografia';
import { sumarMeses } from './efectos';
import type { Sistema } from './motor';
import type { Partida } from './partida';
import {
  brechaDe,
  conTerritorio,
  costeDelPlan,
  empezarPlan,
  gustoDelPlan,
  impedimentoPlan,
  loQueHariaConLasRegiones,
  mesDeRegiones,
  notarElEmpleo,
  popularidadPorTerritorio,
  TAMANOS_PLAN,
  type DecisionRegional,
  type EstadoConTerritorio,
  type PlanRegional,
  type Region,
  type TamanoPlan,
} from './regiones';

/** Lo que puede hacer el Gobierno con las regiones. */
export type AccionRegional = DecisionRegional | { tipo: 'retirarPlan'; region: string };

/** Lo que se cuenta de una decisión sobre las regiones. */
export interface HechoRegional {
  region?: string;
  tamano?: TamanoPlan;
  /** El reparto de la inversión decidido, y el de antes. */
  reparto?: number;
  antes?: number;
  /** Al acabar un plan: los habitantes y la renta (tanto por uno) que ha ganado la región. */
  personas?: number;
  renta?: number;
}

const entre = (n: number, a: number, b: number): number => Math.min(b, Math.max(a, n));

/** Los puntos de popularidad de cambiar el reparto: lo critican las regiones que salen perdiendo. */
export function gustoDelReparto({ territorio }: EstadoConTerritorio, valor: number): number {
  const cambio = valor - territorio.objetivo;
  const suyas = Object.values(territorio.regiones);
  const total = suyas.reduce((t, { hab }) => t + hab, 0) || 1;
  const parte = (gana: (renta: number) => boolean): number =>
    suyas.reduce((t, { hab, renta }) => t + (gana(renta) ? hab : 0), 0) / total;
  const ganan = parte((renta) => renta > 1 !== cambio > 0);
  return Math.round(10 * Math.abs(cambio) * (1.2 * ganan - 1.8 * (1 - ganan))) / 10;
}

/** Decide sobre las regiones de un país; null si no se puede. */
export function decidirRegiones(
  partida: Partida,
  pais: string,
  accion: AccionRegional,
  fecha = partida.fecha,
): Acontecimiento | null {
  const estado = partida.paises[pais];
  if (!conTerritorio(estado)) return null;
  const { territorio } = estado;
  if (accion.tipo === 'reparto') {
    if (!Number.isFinite(accion.valor)) return null;
    const valor = Math.round(100 * entre(accion.valor, -1, 1)) / 100;
    if (Math.abs(valor - territorio.objetivo) < 0.05) return null;
    const popularidad = gustoDelReparto(estado, valor);
    const antes = territorio.objetivo;
    territorio.objetivo = valor;
    return anotarDecision(partida, pais, 'repartoInversion', {
      fecha,
      popularidad,
      territorio: { reparto: valor, antes },
    });
  }
  const { region } = accion;
  if (accion.tipo === 'plan') {
    if (!TAMANOS_PLAN.includes(accion.tamano) || impedimentoPlan(estado, region)) return null;
    const popularidad = gustoDelPlan(estado, region, accion.tamano);
    const plan = empezarPlan(estado, region, accion.tamano, fecha)!;
    notarElEmpleo(estado, plan, 1);
    return anotarDecision(partida, pais, 'planRegional', {
      fecha,
      popularidad,
      coste: costeDelPlan(estado, region, accion.tamano),
      territorio: { region, tamano: accion.tamano },
    });
  }
  const plan = territorio.planes.find((p) => p.region === region);
  if (!plan) return null;
  territorio.planes = territorio.planes.filter((p) => p !== plan);
  notarElEmpleo(estado, plan, -1);
  return anotarDecision(partida, pais, 'planRetirado', {
    fecha,
    popularidad: -config.planes.cancelar,
    territorio: loQueHaGanado(estado, plan),
  });
}

/** Lo que ha cambiado una región desde que empezó su plan. */
function loQueHaGanado({ territorio }: EstadoConTerritorio, plan: PlanRegional): HechoRegional {
  const { hab, renta } = territorio.regiones[plan.region]!;
  return {
    region: plan.region,
    tamano: plan.tamano,
    personas: Math.round(hab - plan.de.hab),
    renta: Math.round(1000 * (renta / plan.de.renta - 1)) / 1000,
  };
}

/** Sistema del motor: cada mes, las regiones de cada país. Va después de la población. */
export const sistemaRegiones: Sistema = (pasos, partida, azar) => {
  for (const { ritmo, fecha } of pasos) {
    if (ritmo !== 'mensual') continue;
    for (const [id, estado] of Object.entries(partida.paises)) {
      if (!conTerritorio(estado)) continue;
      const acaban = mesDeRegiones(estado, fecha);
      estado.popularidad = entre(
        estado.popularidad + popularidadPorTerritorio(estado.territorio),
        0,
        100,
      );
      const propio = id === partida.jugador.paisId;
      if (propio) {
        for (const plan of acaban) {
          const hecho = anotarDecision(partida, id, 'planRegionalAcaba', {
            fecha,
            coste: plan.gastado,
            territorio: loQueHaGanado(estado, plan),
          });
          avisar(partida, hecho, false);
        }
      } else if (fecha.slice(5, 7) === '01') comoIa(partida, id, estado, fecha, azar);
    }
  }
};

function comoIa(
  partida: Partida,
  pais: string,
  estado: EstadoConTerritorio,
  fecha: string,
  azar: Azar,
): void {
  const decision = loQueHariaConLasRegiones(estado, azar);
  if (decision) decidirRegiones(partida, pais, decision, fecha);
}

// ── Lo que se prevé ──

export interface PrevisionRegional {
  regiones: Record<string, Region>;
  habitantes: number;
  cohesion: number;
  /** Lo que se diferencian las rentas, frente a 2010 (1 = igual). */
  brecha: number;
  /** Los que cambian de región al año. */
  semueven: number;
  /** Lo que se mueve la producción del país (tanto por uno) y lo que se gasta en planes (dólares). */
  produccion: number;
  gasto: number;
  /** Los puntos de popularidad que da o quita en total. */
  popularidad: number;
}

/**
 * Las regiones dentro de unos años, con lo que hay ahora o con un cambio. Usa las mismas cuentas que la
 * partida; el país sigue como hasta ahora.
 */
export function preverRegiones(
  estado: EstadoConTerritorio,
  fecha: string,
  anios: number,
  cambio: { reparto?: number; plan?: { region: string; tamano: TamanoPlan } } = {},
  /** Lo que se quiere mirar cada año (para verlo pasar en el mapa). */
  alAnio?: (anio: number, regiones: Readonly<Record<string, Region>>) => void,
): PrevisionRegional {
  const { economia, presupuesto, banca } = estado;
  const copia = structuredClone({
    territorio: estado.territorio,
    demografia: estado.demografia,
    economia,
    presupuesto,
    banca,
  }) as unknown as EstadoConTerritorio;
  let popularidad = 0;
  if (cambio.reparto !== undefined) {
    popularidad += gustoDelReparto(copia, cambio.reparto);
    copia.territorio.objetivo = cambio.reparto;
  }
  if (cambio.plan && !impedimentoPlan(copia, cambio.plan.region)) {
    popularidad += gustoDelPlan(copia, cambio.plan.region, cambio.plan.tamano);
    empezarPlan(copia, cambio.plan.region, cambio.plan.tamano, fecha);
  }
  const { demografia, territorio } = copia;
  const { nacimientos, muertes, llegadas, salidas } = demografia.alAnio;
  const alMes = 1 + (nacimientos - muertes + llegadas - salidas) / 12 / habitantes(demografia);
  const pib = copia.economia.pib;
  let gasto = 0;
  for (let mes = 1; mes <= 12 * anios; mes++) {
    demografia.h = demografia.h.map((n) => n * alMes);
    demografia.m = demografia.m.map((n) => n * alMes);
    mesDeRegiones(copia, sumarMeses(fecha, mes));
    popularidad += popularidadPorTerritorio(territorio);
    gasto += (copia.presupuesto.transversales.regiones ?? 0) / 12;
    if (mes % 12 === 0) alAnio?.(mes / 12, territorio.regiones);
  }
  return {
    regiones: territorio.regiones,
    habitantes: habitantes(demografia),
    cohesion: territorio.cohesion,
    brecha:
      territorio.base.brecha > 0.01 ? brechaDe(territorio.regiones) / territorio.base.brecha : 1,
    semueven: territorio.semueven,
    produccion: copia.economia.pib / pib - 1,
    gasto,
    popularidad: Math.round(10 * popularidad) / 10,
  };
}
