/**
 * De quién es la moneda de cada país: la suya, la de una unión monetaria (con voto) o la de otro
 * (sin él). Parte de cómo era en 2010 y cambia durante la partida: un país puede salir de su unión y
 * recuperar una moneda propia (tarea f27-t3, src/sim/salida-union.ts).
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/banco-central.json.
 */
import config from './config/banco-central.json';

/** Las uniones monetarias, por su moneda. */
export type Union = keyof typeof config.uniones;
export const UNIONES = Object.keys(config.uniones) as Union[];

/** Qué papel tiene un país en su política monetaria. */
export type Papel = 'propio' | 'union' | 'sigue';

/** Los países que ya no comparten la moneda: de qué banco salieron y cuándo. */
export type MonedasPropias = Record<string, { de: string; fecha: string }>;
/** Lo que hace falta de una partida. */
export interface ConMonedas {
  monedasPropias?: MonedasPropias;
}

const unionDe = new Map<string, Union>(
  UNIONES.flatMap((union) => config.uniones[union].miembros.map((id) => [id, union] as const)),
);
const sigueA = new Map<string, string>(
  Object.entries(config.siguen).flatMap(([banco, ids]) => ids.map((id) => [id, banco] as const)),
);

const haSalido = (pais: string, { monedasPropias }: ConMonedas): boolean =>
  monedasPropias?.[pais] !== undefined;

export const esUnion = (banco: string): banco is Union => banco in config.uniones;

/** La unión monetaria a la que pertenece un país (con voto), o null. */
export const unionDelPais = (pais: string, partida: ConMonedas): Union | null =>
  haSalido(pais, partida) ? null : (unionDe.get(pais) ?? null);

export function miembrosDe(union: Union, partida: ConMonedas): readonly string[] {
  const { miembros } = config.uniones[union];
  return partida.monedasPropias ? miembros.filter((id) => !haSalido(id, partida)) : miembros;
}

/** El banco central que fija los tipos de un país («ESP» → «EUR»). */
export const bancoDelPais = (pais: string, partida: ConMonedas): string =>
  haSalido(pais, partida) ? pais : (unionDe.get(pais) ?? sigueA.get(pais) ?? pais);

export function papelDe(pais: string, partida: ConMonedas): Papel {
  if (haSalido(pais, partida)) return 'propio';
  return unionDe.has(pais) ? 'union' : sigueA.has(pais) ? 'sigue' : 'propio';
}
