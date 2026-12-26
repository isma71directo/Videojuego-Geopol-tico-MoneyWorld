/**
 * Las medidas de población (tarea f35-t3; decisión del jugador, 24/12/2026): lo que puede hacer un Gobierno
 * para que nazcan más o menos niños y para que vuelvan los que se fueron.
 *
 * - **Ayuda por hijo:** un pago al mes por cada menor de 15 años. Suben los nacimientos, despacio, y cada año
 *   cuesta más. Con la inflación vale menos si no se sube.
 * - **Permiso de nacimiento y guarderías:** más nacimientos y más padres y madres que pueden trabajar. Las
 *   plazas se abren poco a poco, y a las empresas les cuesta el permiso.
 * - **Planificación familiar:** donde se tienen muchos hijos, bajan los nacimientos y, con ellos, los alumnos y
 *   los que buscan trabajo. Una parte de la población se opone.
 * - **Retorno de emigrados:** un pago a quien vuelve. Vuelven formados, pero solo si hay empleo.
 *
 * Sin decisiones no cambia nada: lo de 2010 ya está en los presupuestos y en los nacimientos de cada país, y
 * solo cuenta lo que se pone o se quita. La ley y lo que se prevé están en ley-familias.ts. Motor puro;
 * parámetros en src/sim/config/familias.json.
 */
import type { NivelRenta } from '../datos/paises';
import config from './config/familias.json';
import { enEdadDeTrabajar, habitantes, menores, type Demografia } from './demografia';
import { pibNominal } from './economia';
import type { EstadoPais } from './partida';

const { inicio, limites: M, ritmo: R, nacimientos: N, trabajo: T, retorno: V, costes: K } = config;

/** Lo que decide un Gobierno. */
export interface PoliticaFamilias {
  /** Dólares al mes por cada menor de 15 años. */
  ayuda: number;
  /** Semanas de permiso retribuido por cada nacimiento, entre los dos progenitores. */
  permiso: number;
  /** Niños menores de 3 años con plaza pública de guardería (tanto por uno). */
  guarderias: number;
  /** Mujeres con acceso a la planificación familiar (tanto por uno). */
  planificacion: number;
  /** Dólares por cada emigrado que vuelve. */
  retorno: number;
}
/** Lo que se abre poco a poco. */
type Gradual = 'guarderias' | 'planificacion';

export interface Familias {
  politica: PoliticaFamilias;
  /** Las plazas y los centros que ya funcionan. */
  hoy: Record<Gradual, number>;
  /** Los nacionales que viven en otros países. */
  fuera: number;
  /** Los que vuelven con la ayuda, al año. */
  vuelven: number;
  /** Los trabajadores que ya han ganado el permiso y las guarderías, frente a 2010 (tanto por uno). */
  trabajo: number;
  /** Cuándo cambió la ley por última vez. */
  desde?: string;
  /** Lo de 2010, que no cambia. */
  base: PoliticaFamilias;
}

type EstadoConFamilias = Pick<
  EstadoPais,
  'economia' | 'presupuesto' | 'demografia' | 'familias' | 'migracion' | 'vivienda'
>;

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

// ── El principio ──

type DeInicio = { ayuda: number; permiso: number; guarderias: number };

/** Las medidas que tenía un país en 2010. `fuera`: sus nacionales que viven en otros países. */
export function familiasIniciales(
  pais: string,
  nivel: NivelRenta,
  { base }: Demografia,
  fuera: number,
): Familias {
  const { maxima, hijos, porHijo, minima } = inicio.planificacion;
  const suyo =
    (inicio.propios as Record<string, DeInicio>)[pais] ??
    (inicio as unknown as Record<string, DeInicio>)[nivel] ??
    inicio['medio-bajo'];
  const politica: PoliticaFamilias = {
    ...suyo,
    planificacion:
      Math.round(100 * entre(maxima - porHijo * (base.hijos - hijos), minima, maxima)) / 100,
    retorno: 0,
  };
  return {
    politica,
    hoy: { guarderias: politica.guarderias, planificacion: politica.planificacion },
    fuera: Math.round(fuera),
    vuelven: 0,
    trabajo: 0,
    base: { ...politica },
  };
}

/** La renta por habitante de ahora, en dólares del momento. */
export const rentaPorHabitante = ({ economia, demografia }: EstadoConFamilias): number =>
  economia && demografia ? pibNominal(economia) / Math.max(1, habitantes(demografia)) : 0;

/** Los niños de menos de 3 años. */
export const menoresDeTres = (d: Pick<Demografia, 'h' | 'm'>): number =>
  (3 / 5) * (d.h[0]! + d.m[0]!);
/** Las mujeres de 15 a 49 años. */
const enEdadDeTenerHijos = (d: Pick<Demografia, 'm'>): number =>
  d.m.slice(3, 10).reduce((a, b) => a + b, 0);

// ── Los nacimientos ──

/** Lo que suben los hijos por mujer las ayudas, el permiso y las guarderías (1: nada). */
function animan(
  p: Pick<PoliticaFamilias, 'ayuda' | 'permiso' | 'guarderias'>,
  renta: number,
): number {
  const parte = renta > 0 ? (12 * p.ayuda) / renta : 0;
  return (
    1 +
    N.ayuda.maxima * (1 - Math.exp(-parte / N.ayuda.mitad)) +
    N.permiso.porSemana * Math.min(p.permiso, N.permiso.semanas) +
    N.guarderias * p.guarderias
  );
}

/**
 * Lo que multiplican los hijos por mujer las medidas de un país, frente a las de 2010. Con `alFinal`, como
 * si ya estuvieran abiertas todas las plazas y los centros previstos.
 */
export function medidasDe(estado: EstadoConFamilias, alFinal = false): number {
  const { familias, demografia } = estado;
  if (!familias || !demografia) return 1;
  const { politica, base } = familias;
  const hoy = alFinal ? politica : familias.hoy;
  const renta = rentaPorHabitante(estado);
  const { maxima, desde, plena } = N.planificacion;
  const cuenta = entre((demografia.tendencia - desde) / (plena - desde), 0, 1);
  return (
    (animan({ ...politica, guarderias: hoy.guarderias }, renta) / animan(base, renta)) *
    // (Con el alquiler más caro se tienen menos hijos: src/sim/vivienda.ts.)
    (estado.vivienda?.hijos ?? 1) *
    Math.max(0.3, 1 - maxima * cuenta * (hoy.planificacion - base.planificacion))
  );
}

// ── El dinero ──

/** Lo que cuesta cada medida al año con esta población (dólares). */
export function costesCon(
  p: PoliticaFamilias,
  { guarderias, planificacion }: Record<Gradual, number>,
  d: Demografia,
  renta: number,
  vuelven: number,
): Record<keyof PoliticaFamilias, number> {
  return {
    ayuda: 12 * p.ayuda * menores(d),
    permiso: K.semana * renta * p.permiso * d.alAnio.nacimientos,
    guarderias: K.guarderia * renta * guarderias * menoresDeTres(d),
    planificacion: (K.planificacion * renta + K.fijo) * planificacion * enEdadDeTenerHijos(d),
    retorno: p.retorno * vuelven,
  };
}
/**
 * Lo que paga el Estado al año por las medidas, además de lo que ya pagaba en 2010 (en dólares; negativo, si
 * se ha recortado y paga menos). Con `alFinal`, con todas las plazas abiertas.
 */
export function costeDeFamilias(
  estado: EstadoConFamilias,
  alFinal = false,
  d = estado.demografia,
): number {
  const { familias } = estado;
  if (!familias || !d) return 0;
  const { politica, base, vuelven } = familias;
  const renta = rentaPorHabitante(estado);
  const suma = (c: Record<string, number>): number => Object.values(c).reduce((a, b) => a + b, 0);
  return Math.round(
    suma(costesCon(politica, alFinal ? politica : familias.hoy, d, renta, vuelven)) -
      suma(costesCon(base, base, d, renta, 0)),
  );
}

// ── El trabajo ──

/** Los trabajadores que ganan (o pierden) el permiso y las guarderías, frente a 2010 (tanto por uno). */
export function trabajoDeFamilias(
  { politica, hoy, base }: Pick<Familias, 'politica' | 'hoy' | 'base'>,
  d: Demografia,
): number {
  const { sigue, semanas, conEmpleo } = T.permiso;
  const porPermiso = (n: number): number => sigue * Math.min(n, semanas) - (conEmpleo * n) / 52;
  return (
    (T.porPlaza * menoresDeTres(d) * (hoy.guarderias - base.guarderias) +
      d.alAnio.nacimientos * (porPermiso(politica.permiso) - porPermiso(base.permiso))) /
    Math.max(1, enEdadDeTrabajar(d))
  );
}

// ── Los que vuelven ──

/** De los que viven fuera, los que vuelven al año con esta ayuda. */
export function losQueVuelven(estado: EstadoConFamilias, ayuda: number): number {
  const { familias, economia } = estado;
  const renta = rentaPorHabitante(estado);
  if (!familias || !economia || !(ayuda > 0) || !(renta > 0)) return 0;
  const empleo = Math.exp(-V.porParo * Math.max(0, 100 * (economia.paro - V.paroNormal)));
  return Math.round(familias.fuera * V.maximo * empleo * (1 - Math.exp(-ayuda / renta)));
}
/** Lo que trabaja de más cada uno que vuelve, frente a una persona de su edad. */
export const TRABAJAN_DE_MAS = V.trabaja - 1;

// ── El mes ──

/**
 * Pasa un mes: se abren plazas y centros, se paga y se cuenta a los que vuelven. Devuelve lo que crecen los
 * trabajadores al año por las medidas (tanto por uno).
 */
export function mesDeFamilias(estado: EstadoConFamilias): number {
  const { familias: f, demografia: d } = estado;
  if (!f || !d) return 0;
  for (const cual of ['guarderias', 'planificacion'] as const) {
    const falta = f.politica[cual] - f.hoy[cual];
    f.hoy[cual] = Math.round((f.hoy[cual] + entre(falta, -R[cual], R[cual])) * 1e5) / 1e5;
  }
  f.vuelven = losQueVuelven(estado, f.politica.retorno);
  // (Si se va más gente que en 2010, hay más nacionales fuera.)
  const deMas = d.alAnio.salidas - ((estado.migracion?.base.salidas ?? 0) * habitantes(d)) / 1000;
  const salen = estado.migracion ? V.nacionales * Math.max(0, deMas) : 0;
  f.fuera = Math.max(0, Math.round(f.fuera + (salen - f.vuelven) / 12));
  if (estado.presupuesto) {
    const gasto = costeDeFamilias(estado);
    if (gasto) estado.presupuesto.transversales.familias = gasto;
    else delete estado.presupuesto.transversales.familias;
  }
  const nuevos = (trabajoDeFamilias(f, d) - f.trabajo) * R.trabajo;
  f.trabajo += nuevos;
  return 12 * nuevos;
}

// ── Lo que se decide ──

/** Lo que cambia una ley de familias: lo que no se dice, sigue igual. */
export type CambioFamilias = Partial<PoliticaFamilias>;

/** Lo que se puede decidir en un país: lo mínimo y lo máximo de cada medida. */
export function limitesDeFamilias(
  estado: EstadoConFamilias,
): Record<keyof PoliticaFamilias, [number, number]> {
  const renta = rentaPorHabitante(estado);
  /** Un máximo redondo: 639 → 640. */
  const redondo = (n: number): number => {
    const paso = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, n))) - 1);
    return Math.ceil(n / paso) * paso;
  };
  return {
    ayuda: [0, redondo(Math.max((M.ayuda * renta) / 12, estado.familias?.base.ayuda ?? 0))],
    permiso: M.permiso as [number, number],
    guarderias: M.guarderias as [number, number],
    planificacion: M.planificacion as [number, number],
    retorno: [0, redondo(M.retorno * renta)],
  };
}

/** ¿Se ofrece la planificación familiar? Donde nacen muchos niños, o si ya se ha cambiado. */
export const ofrecePlanificacion = ({
  familias,
  demografia,
}: Pick<EstadoPais, 'familias' | 'demografia'>): boolean =>
  !!familias &&
  !!demografia &&
  (demografia.base.hijos > M.planificacionDesde ||
    familias.politica.planificacion !== familias.base.planificacion);

/** Lo que de verdad cambia, dentro de los límites. Null si no cambia nada. */
export function cambioDeFamilias(
  estado: EstadoConFamilias,
  cambio: CambioFamilias,
): CambioFamilias | null {
  const { familias } = estado;
  if (!familias) return null;
  const { politica } = familias;
  const limites = limitesDeFamilias(estado);
  const valido: CambioFamilias = {};
  for (const clave of Object.keys(politica) as (keyof PoliticaFamilias)[]) {
    const pide = cambio[clave];
    if (typeof pide !== 'number' || !Number.isFinite(pide)) continue;
    if (clave === 'planificacion' && !ofrecePlanificacion(estado)) continue;
    const [min, max] = limites[clave];
    const valor = entre(pide, min, Math.max(max, politica[clave]));
    if (Math.abs(valor - politica[clave]) > 1e-6) valido[clave] = valor;
  }
  return Object.keys(valido).length > 0 ? valido : null;
}
