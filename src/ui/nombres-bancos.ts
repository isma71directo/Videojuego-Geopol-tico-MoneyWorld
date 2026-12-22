/** Cómo se llama cada banco de un país (Fase 28). Los nombres son inventados. */
import nombres from './config/nombres-bancos.json';
import { capitalDe } from './hechos-vista';

const PROPIOS = nombres.paises as Record<string, readonly string[] | undefined>;

/** El nombre de un banco, por su orden (0 es el mayor del país). */
export function nombreDelBanco(pais: string, i: number): string {
  const propio = PROPIOS[pais]?.[i];
  if (propio) return propio;
  // (Para que no empiecen todos los países por la misma forma.)
  const letras = [...pais].reduce((t, letra) => t + letra.charCodeAt(0), 0);
  const forma = nombres.comunes[(letras + i) % nombres.comunes.length]!;
  return forma.replace('{capital}', capitalDe(pais));
}
