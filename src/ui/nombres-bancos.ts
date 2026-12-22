/** Cómo se llama cada banco de un país (Fase 28). Los nombres son inventados. */
import nombres from './config/nombres-bancos.json';
import { capitalDe } from './hechos-vista';

const PROPIOS = nombres.paises as Record<string, readonly string[] | undefined>;

/** Cuántos bancos tienen nombre propio en un país (o tres, si usa los comunes). */
export const bancosConNombre = (pais: string): number => PROPIOS[pais]?.length ?? 3;

/** Qué nombre común le toca a un banco (para que no empiecen todos los países por el mismo). */
export function formaComun(pais: string, i: number): number {
  const letras = [...pais].reduce((t, letra) => t + letra.charCodeAt(0), 0);
  return (letras + i) % nombres.comunes.length;
}

/** El nombre de un banco, por su orden (0 es el mayor del país). */
export function nombreDelBanco(pais: string, i: number): string {
  const propio = PROPIOS[pais]?.[i];
  if (propio) return propio;
  return nombres.comunes[formaComun(pais, i)]!.replace('{capital}', capitalDe(pais));
}
