/**
 * La red eléctrica de 2010 (tarea f46-t1): los kilómetros de líneas de cada región, las líneas submarinas entre
 * regiones y lo que une a cada país con otros. Es fijo; los datos, en config/red-electrica-2010.json.
 */
import datos from './config/red-electrica-2010.json';

type RedElectricaPais = {
  k: number[];
  m?: [number, number, number, number][];
  x?: [string, number, number, number, number][];
};
const PAISES = (datos as unknown as { paises: Record<string, RedElectricaPais | undefined> })
  .paises;

/** Los km de líneas de alta tensión de cada región, en su orden; null si no se sabe. */
export const lineasDe2010 = (pais: string): readonly number[] | null => PAISES[pais]?.k ?? null;
/** Las líneas submarinas entre regiones: una, otra, km y megavatios (0, no hay, pero se puede hacer). */
export const lineasPorMar = (
  pais: string,
): readonly (readonly [a: number, b: number, km: number, mw: number])[] => PAISES[pais]?.m ?? [];

/** Lo que une a un país con otro en 2010. */
export interface Frontera {
  otro: string;
  /** La región por la que pasa (su lugar entre las del país). */
  region: number;
  km: number;
  mw: number;
  /** Lo que le compra al año (TWh; negativo, le vende). */
  twh: number;
  /** Su lugar entre las fronteras del otro país. */
  espejo: number;
}
const FRONTERAS = new Map<string, readonly Frontera[]>();
export function fronterasDe(pais: string): readonly Frontera[] {
  const hecho = FRONTERAS.get(pais);
  if (hecho) return hecho;
  const suyas = (PAISES[pais]?.x ?? []).map(([otro, region, km, mw, twh]): Frontera => ({
    otro,
    region,
    km,
    mw,
    twh,
    espejo: (PAISES[otro]?.x ?? []).findIndex(([x]) => x === pais),
  }));
  FRONTERAS.set(pais, suyas);
  return suyas;
}
