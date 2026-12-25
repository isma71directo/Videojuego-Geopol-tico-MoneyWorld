/**
 * Las redes de transporte de 2010 (tarea f44-t1): lo que hay en cada región y los enlaces entre las que son
 * vecinas, con autopista, tren o alta velocidad. Es fijo: lo que cambia en la partida (enlaces nuevos o
 * cerrados) está en las infraestructuras de cada país. Los datos, en config/red-2010.json.
 */
import datos from './config/red-2010.json';

export const TIPOS_ENLACE = ['autopistas', 'trenes', 'altaVelocidad'] as const;
export type TipoEnlace = (typeof TIPOS_ENLACE)[number];
const LETRA: Readonly<Record<TipoEnlace, string>> = {
  autopistas: 'a',
  trenes: 't',
  altaVelocidad: 'h',
};

/** Las cifras por regiones: carretera, autopista, vía, alta velocidad, metro, puertos y aeropuertos. */
export type LetraRed = 'k' | 'a' | 't' | 'h' | 'm' | 'p' | 'v';
type RedPais = Record<LetraRed, number[]> & {
  r: number;
  e: [number, number, number, string][];
  x?: [number, string, number, string][];
  o?: [number, number, number][];
};
const REDES = (datos as unknown as { paises: Record<string, RedPais | undefined> }).paises;

/** Un enlace posible entre dos regiones vecinas, y lo que tenía en 2010. */
export interface Vecindad {
  a: string;
  b: string;
  km: number;
  hay: TipoEnlace[];
}
const lasQueHay = (letras: string): TipoEnlace[] =>
  TIPOS_ENLACE.filter((tipo) => letras.includes(LETRA[tipo]));

/** Lo que hay de algo en cada región de un país, en su orden; null si no se sabe. */
export const redDe2010 = (pais: string, letra: LetraRed): readonly number[] | null =>
  REDES[pais]?.[letra] ?? null;
/** La renta por habitante de un país en 2010, en miles de dólares. */
export const rentaDe2010 = (pais: string): number => REDES[pais]?.r ?? 8;

const VECINDADES = new Map<string, Vecindad[]>();
/** Los enlaces posibles de un país: las parejas de regiones vecinas. */
export function vecindadesDe(pais: string, zonas: readonly string[]): readonly Vecindad[] {
  const hecho = VECINDADES.get(pais);
  if (hecho) return hecho;
  const suyas = (REDES[pais]?.e ?? []).map(([a, b, km, hay]) => ({
    a: zonas[a]!,
    b: zonas[b]!,
    km,
    hay: lasQueHay(hay),
  }));
  VECINDADES.set(pais, suyas);
  return suyas;
}

/** Un paso de frontera: de una región del país a una del vecino. */
export interface PasoFrontera {
  region: string;
  otra: string;
  km: number;
  hay: TipoEnlace[];
}
export const pasosDe = (pais: string, zonas: readonly string[]): PasoFrontera[] =>
  (REDES[pais]?.x ?? []).map(([k, otra, km, hay]) => ({
    region: zonas[k] ?? '',
    otra,
    km,
    hay: lasQueHay(hay),
  }));

/** Las líneas de alta velocidad que ya estaban en obras, con los meses que les faltaban. */
export const enObrasEn2010 = (
  pais: string,
  zonas: readonly string[],
): { a: string; b: string; km: number; meses: number }[] =>
  (REDES[pais]?.o ?? []).flatMap(([a, b, meses]) => {
    const suya = (REDES[pais]?.e ?? []).find(
      ([x, y]) => (x === a && y === b) || (x === b && y === a),
    );
    return suya ? [{ a: zonas[a]!, b: zonas[b]!, km: suya[2], meses }] : [];
  });
