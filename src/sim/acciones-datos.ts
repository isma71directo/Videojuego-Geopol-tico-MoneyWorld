/**
 * Las acciones de cada ministerio (tarea f33-t1): qué se puede ordenar y cómo se guarda lo ordenado.
 * Lo que hacen está en src/sim/acciones.ts; aquí, solo los datos, para que otros sistemas los lean.
 */
import type { TipoAcontecimiento } from './acontecimientos';
import config from './config/acciones.json';
import type { Ministerio, Partida as PartidaGasto } from './presupuesto';

/**
 * - `operacion`: dura días o semanas y se ve pronto cómo ha salido.
 * - `programa`: cuesta dinero cada mes; se puede ampliar, reducir y cancelar.
 * - `intervencion`: cambia unas reglas mientras dura; se nota enseguida y desgasta con el tiempo.
 * - `emergencia`: solo se puede ordenar cuando ha pasado algo.
 */
export const CLASES_ACCION = ['operacion', 'programa', 'intervencion', 'emergencia'] as const;
export type ClaseAccion = (typeof CLASES_ACCION)[number];

/** Lo que cambia algo (con el tamaño y la duración normales, en todo el país). */
export interface EfectosAccion {
  /** Puntos de popularidad, de la calidad de su servicio y de la de otros, y de confianza. */
  popularidad?: number;
  servicio?: number;
  otros?: Partial<Record<Ministerio, number>>;
  confianza?: number;
  /** Lo que ganan (o pierden) la producción, los precios y el paro (tanto por uno). */
  produccion?: number;
  precios?: number;
  paro?: number;
  /** Lo que ingresa el Estado (tanto por uno del PIB). */
  ingresos?: number;
}

export interface DefinicionAccion {
  ministerio: Ministerio;
  clase: ClaseAccion;
  /** Dónde se hace: en todo el país o en una región, o en una ciudad. */
  donde: 'pais' | 'region' | 'ciudad';
  /** Lo que cuesta (tanto por uno del PIB): de una vez o, en un programa o una intervención, al año. */
  coste: number;
  /** Lo que mejora o empeora la nota con la que sale. */
  riesgo: number;
  /** De −2 (izquierda) a 2 (derecha). */
  signo: number;
  /** Lo que da si sale bien, y lo que pasa si sale mal. */
  da: EfectosAccion;
  mal?: EfectosAccion;
  /** Cuántos días o meses dura, si no es lo normal de su clase. */
  dura?: number;
  /** Los meses que tarda un programa en ponerse en marcha. */
  tarda?: number;
  /** Lo que desgasta una intervención cada año. */
  desgasta?: EfectosAccion;
  /** Cuánto cambia la frecuencia de otros sucesos (0,5 = la mitad). */
  previene?: Partial<Record<TipoAcontecimiento, number>>;
  /** Una emergencia: ante qué, qué parte de lo perdido se recupera ya y lo que se para mientras dura. */
  cuando?: TipoAcontecimiento[];
  mitiga?: number;
  para?: number;
  /** Lo que puede provocar si sale mal. */
  deriva?: TipoAcontecimiento;
  /** De qué partida del presupuesto sale lo que cuesta cada mes. */
  partida?: PartidaGasto;
}

export type TipoAccion = keyof typeof config.acciones;
export const ACCION = config.acciones as unknown as Record<TipoAccion, DefinicionAccion>;
export const ACCIONES = Object.keys(config.acciones) as TipoAccion[];
export const accionesDe = (ministerio: Ministerio): TipoAccion[] =>
  ACCIONES.filter((tipo) => ACCION[tipo].ministerio === ministerio);

/** Dónde se hace una acción: una región o una ciudad. (Sin lugar, en todo el país.) */
export interface LugarAccion {
  id: string;
  nombre: string;
  /** La parte de la población del país que vive ahí (tanto por uno). */
  parte: number;
  /** Lo que produce cada habitante, frente a la media del país (1). */
  renta: number;
}

/** Lo que hace una acción, frente a la normal, en lo que nota la gente y en la economía. */
export interface FuerzaAccion {
  social: number;
  economia: number;
  /** Lo que gusta lo que gusta: menos cuanto más se ha anunciado hace poco. */
  gusta: number;
}

/** Una acción ordenada: sigue en marcha hasta que tiene `termina`. */
export interface Accion {
  id: string;
  tipo: TipoAccion;
  fecha: string;
  /** Su tamaño (1 = normal). */
  tamano: number;
  /** Cuándo acaba (sin fecha, hasta que se retire) y cuándo se sabe cómo ha salido. */
  hasta?: string;
  resuelve?: string;
  lugar?: LugarAccion;
  /** El suceso ante el que se toma (una emergencia). */
  hecho?: string;
  fuerza: FuerzaAccion;
  /** Lo pagado hasta hoy y lo que cuesta al año (dólares). */
  gastado: number;
  alAnio: number;
  /** Lo que para la producción mientras dura (tanto por uno). */
  para?: number;
  /** Los puntos de popularidad que ha dado. */
  gustado?: number;
  resultado?: 'bien' | 'regular' | 'mal';
  termina?: string;
  /** Se ha dejado antes de tiempo. */
  retirada?: boolean;
}

export const enMarcha = (accion: Accion): boolean => accion.termina === undefined;
