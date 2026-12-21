/**
 * Rellena con valores creíbles e inventados lo que ninguna fuente da (ajuste f20-a3; decisión del
 * jugador, 22/12/2026: es un videojuego, se puede inventar lo que falte y no hace falta indicarlo):
 *
 *  - la población de las ciudades sin dato: una parte de la de su región (más si es la capital), sin
 *    pasar de la ciudad más pequeña con dato de esa región;
 *  - la superficie de las regiones sin dato: con la densidad de población de su país.
 *
 * Los valores salen siempre iguales (dependen del nombre), así que el resultado es reproducible.
 *
 * Entrada y salida: public/data/ciudades-2010.json y public/data/regiones-2010-economia.json (los
 *                   generan 13-ciudades.ts y 21-regiones-economia.ts).
 * Uso:              node scripts/datos/29-rellenar-huecos.ts
 */
import { escribirJsonCompacto, leerJson } from './lib/comun.ts';
import type { ConjuntoPaises } from '../../src/datos/paises.ts';

const ORIGEN = 'INV';
const RUTA_CIUDADES = 'public/data/ciudades-2010.json';
const RUTA_ECONOMIA = 'public/data/regiones-2010-economia.json';

interface Ciudad {
  nombre: string;
  pais: string;
  capitalRegional: boolean;
  poblacion: number | null;
  origenPoblacion: string | null;
}
type CiudadRegion = [nombre: string, poblacion: number | null, marca: string];
interface Region {
  superficie: number | null;
  origenSuperficie: string | null;
  ciudades: CiudadRegion[];
}

/** Un número de 0 a 1 que depende solo del texto (FNV-1a). */
function delTexto(texto: string): number {
  let h = 0x811c9dc5;
  for (const letra of texto) h = Math.imul(h ^ letra.codePointAt(0)!, 0x01000193);
  return ((h >>> 0) % 10_000) / 10_000;
}
/** Redondea a dos cifras significativas, como se da la población de una ciudad pequeña. */
function redondear(n: number): number {
  const paso = 10 ** Math.max(1, Math.floor(Math.log10(n)) - 1);
  return Math.round(n / paso) * paso;
}

const archivoCiudades = leerJson<{ ciudades: Ciudad[] }>(RUTA_CIUDADES);
const archivoEconomia = leerJson<{ regiones: Record<string, Region> }>(RUTA_ECONOMIA);
const datosRegiones = leerJson<{ regiones: Record<string, { poblacion: number | null }> }>(
  'public/data/regiones-2010-datos.json',
).regiones;
const paises = leerJson<ConjuntoPaises>('public/data/paises-2010.json').paises;

const clave = (pais: string, nombre: string): string => `${pais}|${nombre}`;
const inventadas = new Map<string, number>();
let superficies = 0;
for (const [id, region] of Object.entries(archivoEconomia.regiones)) {
  const pais = id.slice(0, 3);
  const habitantes = datosRegiones[id]?.poblacion ?? 100_000;
  const conocidas = region.ciudades.flatMap(([, poblacion]) => (poblacion ? [poblacion] : []));
  const tope = conocidas.length > 0 ? Math.min(...conocidas) * 0.95 : habitantes * 0.6;
  for (const ciudad of region.ciudades) {
    if (ciudad[1] !== null) continue;
    const parte = (ciudad[2] ? 0.08 : 0.03) + 0.12 * delTexto(clave(id, ciudad[0]));
    ciudad[1] = redondear(Math.max(800, Math.min(tope, 250_000, habitantes * parte)));
    inventadas.set(clave(pais, ciudad[0]), ciudad[1]);
  }
  region.ciudades.sort((a, b) => b[1]! - a[1]!);
  if (region.superficie === null) {
    const densidad = paises[pais]?.datos.densidad ?? 50;
    region.superficie = Math.max(1, Math.round(habitantes / Math.max(0.5, densidad)));
    region.origenSuperficie = ORIGEN;
    superficies += 1;
  }
}
let ciudades = 0;
for (const ciudad of archivoCiudades.ciudades) {
  if (ciudad.poblacion !== null) continue;
  const azar = delTexto(clave(ciudad.pais, ciudad.nombre));
  ciudad.poblacion =
    inventadas.get(clave(ciudad.pais, ciudad.nombre)) ??
    redondear((ciudad.capitalRegional ? 15_000 : 5_000) + 45_000 * azar);
  ciudad.origenPoblacion = ORIGEN;
  ciudades += 1;
}
escribirJsonCompacto(RUTA_CIUDADES, archivoCiudades, 2);
escribirJsonCompacto(RUTA_ECONOMIA, archivoEconomia, 3);
console.log(
  `Rellenadas ${ciudades} ciudades sin población y ${superficies} regiones sin superficie.`,
);
