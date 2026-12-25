/**
 * El petróleo y el gas de 2010 (tarea f47-t1): lo que gasta, saca y guarda cada país y a quién se lo compra. Es
 * fijo; los datos, en config/combustibles-2010.json.
 */
import datos from './config/combustibles-2010.json';

export const COMBUSTIBLES = ['petroleo', 'gas'] as const;
export type TipoCombustible = (typeof COMBUSTIBLES)[number];
export const esCombustible = (que: unknown): que is TipoCombustible =>
  (COMBUSTIBLES as readonly unknown[]).includes(que);

/** De un combustible en un país (TWh al año; las reservas, TWh). */
export interface Combustible2010 {
  gasta: number;
  saca: number;
  reservas: number;
  /** La parte de lo que compra a cada país, de más a menos; el resto, en el mercado. */
  compra: Readonly<Record<string, number>>;
  /** Del gas, la parte que llega por gasoducto de cada país. */
  tubo: Readonly<Record<string, number>>;
  /** Los días de consumo que se guardan para emergencias. */
  dias: number;
}
type Trio = [gasta: number, saca: number, reservas: number];
type Partes = Record<string, number>;
interface DatosPais {
  p: Trio;
  g: Trio;
  c?: Partes;
  t?: Partes;
  b?: Partes;
  r?: number[];
  l?: number;
  x?: Record<string, [region: number, km: number]>;
  d: [number, number];
}
const PAISES = (datos as unknown as { paises: Record<string, DatosPais | undefined> }).paises;
const LEIDOS = new Map<string, Readonly<Record<TipoCombustible, Combustible2010>> | null>();
export function combustiblesDe2010(
  pais: string,
): Readonly<Record<TipoCombustible, Combustible2010>> | null {
  let suyos = LEIDOS.get(pais);
  if (suyos !== undefined) return suyos;
  const d = PAISES[pais];
  const de = ([gasta, saca, reservas]: Trio, compra: Partes, tubo: Partes, dias: number) => ({
    gasta,
    saca,
    reservas,
    compra,
    tubo,
    dias,
  });
  const todo: Partes = { ...d?.t };
  for (const [otro, parte] of Object.entries(d?.b ?? {})) todo[otro] = (todo[otro] ?? 0) + parte;
  suyos = d
    ? { petroleo: de(d.p, d.c ?? {}, {}, d.d[0]), gas: de(d.g, todo, d.t ?? {}, d.d[1]) }
    : null;
  LEIDOS.set(pais, suyos);
  return suyos;
}
/** Lo que se puede descargar de los barcos de gas en cada región (TWh al año), en su orden; null si no hay plantas. */
export const plantasDe2010 = (pais: string): readonly number[] | null => PAISES[pais]?.r ?? null;
/** Los países que venden gas a los que puede llegar un gasoducto nuevo: por dónde entra y los km. */
export const gasoductosPosibles = (
  pais: string,
): Readonly<Record<string, readonly [region: number, km: number]>> => PAISES[pais]?.x ?? {};
/** Lo que puede vender en barcos (TWh al año). */
export const enBarcos = (pais: string): number => PAISES[pais]?.l ?? 0;
