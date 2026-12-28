/**
 * De quién se depende (Fase 57, tarea f57-t3): el país al que más se compra de cada cosa y qué parte es, y a quién se vende más.
 * Motor puro, sin interfaz.
 */
import { GRUPOS, loQueVendePorGrupos, type Grupo } from './aranceles';
import { contratosDe } from './combustibles';
import { COMBUSTIBLES, type TipoCombustible } from './combustibles-2010';
import { sociosDe } from './comercio';
import type { Partida } from './partida';

export interface Dependencia {
  que: Grupo | TipoCombustible;
  /** El que más vende; null si no se compra fuera. */
  de: string | null;
  /** La parte de lo que se compra fuera que viene de ahí (tanto por uno). */
  parte: number;
}
const elMayor = (partes: Iterable<[string, number]>): [string | null, number] => {
  let [quien, mas, total]: [string | null, number, number] = [null, 0, 0];
  for (const [id, n] of partes) {
    total += n;
    if (n > mas) [quien, mas] = [id, n];
  }
  return [quien, total > 0 ? mas / total : 0];
};
export function dependenciasDe(partida: Partida, pais: string): Dependencia[] {
  const { lista = [] } = sociosDe(partida, pais) ?? {};
  const vende = loQueVendePorGrupos(partida);
  const bienes = GRUPOS.map((que): Dependencia => {
    const [de, parte] = elMayor(lista.map((s) => [s.pais, s.compra * vende(s.pais)[que]]));
    return { que, de, parte };
  });
  const combustibles = partida.paises[pais]?.energia?.combustibles;
  const energia = combustibles
    ? COMBUSTIBLES.map((que): Dependencia => {
        const c = combustibles[que];
        const [de] = elMayor(Object.entries(contratosDe(c, pais, que)));
        // (La parte, de todo lo que se compra fuera: también a quien vende poco.)
        return { que, de, parte: de ? (contratosDe(c, pais, que)[de] ?? 0) : 0 };
      })
    : [];
  return [...bienes, ...energia];
}
/** Desde qué parte es mucho depender de uno solo. */
export const riesgoDeDepender = (parte: number): 'alto' | 'medio' | 'bajo' =>
  parte >= 0.5 ? 'alto' : parte >= 0.3 ? 'medio' : 'bajo';
