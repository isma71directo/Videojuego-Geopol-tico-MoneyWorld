/**
 * Lo que puede preocupar a la población (Fase 64, tarea f64-t1): cada preocupación junta uno o varios de los
 * temas que miran los grupos sociales (src/sim/temas-sociales.ts). Motor puro; parámetros en config/opinion.json.
 */
import config from './config/opinion.json';
import type { Ministerio } from './presupuesto';
import { TEMAS, type Tema } from './temas-sociales';

export type Preocupacion = keyof typeof config.preocupaciones;
export const PREOCUPACIONES = Object.keys(config.preocupaciones) as Preocupacion[];
export interface DefinicionPreocupacion {
  temas: readonly Tema[];
  ministerio: Ministerio;
  /** Cuánto se nombra de más o de menos que lo que pesa en los grupos. */
  nombra: number;
}
export const PREOCUPACION = config.preocupaciones as unknown as Readonly<
  Record<Preocupacion, DefinicionPreocupacion>
>;
/** A qué preocupación pertenece cada tema. */
export const DE_QUE_VA = Object.fromEntries(
  PREOCUPACIONES.flatMap((p) => PREOCUPACION[p].temas.map((tema) => [tema, p])),
) as Readonly<Record<Tema, Preocupacion>>;
/** El lugar de cada preocupación en las listas que se guardan, y el de la de cada tema. */
export const LUGAR_DE = Object.fromEntries(PREOCUPACIONES.map((p, i) => [p, i])) as Readonly<
  Record<Preocupacion, number>
>;
/** La nota de una preocupación, de −50 a 50: la media de las de sus temas (en el orden de TEMAS). */
export const notaDePreocupacion = (notas: readonly number[], p: Preocupacion): number => {
  const { temas } = PREOCUPACION[p];
  return temas.reduce((t, tema) => t + notas[TEMAS.indexOf(tema)]!, 0) / temas.length;
};
const DEL_TEMA = TEMAS.map((tema) => LUGAR_DE[DE_QUE_VA[tema]]);
/** Lo que pesa hoy un tema (por su lugar en TEMAS) según lo que preocupa; sin datos, lo de siempre. */
export const pesaHoy = (pesan: readonly number[] | undefined, tema: number): number =>
  pesan?.[DEL_TEMA[tema]!] ?? 1;
