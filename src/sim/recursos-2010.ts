/**
 * Los recursos naturales de cada país en 2010 (tarea f50-t1): lo que se saca, lo que queda y en qué regiones está. Se
 * lee de config/recursos-2010.json, que genera scripts/datos/47-recursos.ts.
 */
import datos from './config/recursos-2010.json';
import config from './config/recursos.json';
import { regionesIniciales } from './regiones';

export const MINERALES = [
  'carbon',
  'uranio',
  'hierro',
  'cobre',
  'bauxita',
  'niquel',
  'litio',
  'cobalto',
  'tierrasRaras',
  'oro',
  'plata',
  'fosfatos',
] as const;
export type Mineral = (typeof MINERALES)[number];
export const esMineral = (que: string): que is Mineral =>
  (MINERALES as readonly string[]).includes(que);

/** Los dieciocho recursos del juego. El petróleo y el gas tienen su motor aparte, y el agua, el suyo. */
export const RECURSOS = [
  'petroleo',
  'gas',
  ...MINERALES,
  'madera',
  'pesca',
  'cultivo',
  'agua',
] as const;
export type Recurso = (typeof RECURSOS)[number];

/** Un yacimiento: la región (su orden en el país), lo que se saca al año y lo que queda. */
export type Yacimiento = [region: number, saca: number, reservas: number];
export interface RecursosDe2010 {
  minas: Partial<Record<Mineral, Yacimiento[]>>;
  /** Las regiones con petróleo y con gas, y la parte de cada una. */
  pozos: Partial<Record<'petroleo' | 'gas', [region: number, parte: number][]>>;
  bosque: { km2: number; cambia: number; madera: number; partes: number[] };
  pesca: { captura: number; cria: number; peces: number; partes: number[] };
  cultivo: { hectareas: number; partes: number[] };
}
type Partes = [region: number, milesimas: number][];
interface Fila {
  m: Partial<Record<Mineral, [saca: number, reservas: number, Partes]>>;
  f?: Partial<Record<'petroleo' | 'gas', Partes>>;
  b: [km2: number, cambia: number, madera: number, partes: number[]];
  p: [captura: number, cria: number, peces: number, partes: number[]];
  t: [hectareas: number, partes: number[]];
}
const DATOS = datos.paises as unknown as Record<string, Fila | undefined>;
const NADA: Fila = { m: {}, b: [0, 0, 0, [1000]], p: [0, 0, 45, [1000]], t: [0, [1000]] };

/** De 0,5 (casi agotada) a 1,7 (acaba de empezar), siempre lo mismo para la misma región. */
function vieja(clave: string): number {
  let n = 7;
  for (const letra of clave) n = (n * 31 + letra.charCodeAt(0)) % 9973;
  return 0.5 + 1.2 * ((n * 7919) % 1000) * 0.001;
}
const HECHOS = new Map<string, RecursosDe2010>();
/** Los de un país, con las regiones en el orden de «zonas» ([''] si el país no tiene regiones). */
export function recursosDe2010(pais: string, zonas: readonly string[]): RecursosDe2010 {
  const clave = `${pais}${zonas.length}`;
  const hechos = HECHOS.get(clave);
  if (hechos) return hechos;
  const { m, f = {}, b, p, t } = DATOS[pais] ?? NADA;
  const ids = Object.keys(regionesIniciales(pais));
  // (Sin regiones, todo va junto.)
  const donde = (k: number): number => Math.max(0, zonas.indexOf(ids[k] ?? ''));
  const juntar = (partes: readonly (readonly [number, number])[]): [number, number][] => {
    const suyas = new Map<number, number>();
    for (const [k, n] of partes) suyas.set(donde(k), (suyas.get(donde(k)) ?? 0) + n / 1000);
    return [...suyas];
  };
  const todas = (partes: readonly number[]): number[] => {
    const suyas = zonas.map(() => 0);
    partes.forEach((n, k) => (suyas[donde(k)]! += n / 1000));
    return suyas;
  };
  const minas: RecursosDe2010['minas'] = {};
  for (const que of MINERALES) {
    const suyo = m[que];
    if (!suyo) continue;
    // (Lo que queda no se reparte igual que lo que se saca: unas minas son viejas y otras, nuevas.)
    const quedan = suyo[2].map(([k, n]) => [k, n * vieja(`${pais}${que}${ids[k] ?? ''}`)] as const);
    const total = quedan.reduce((n, [, x]) => n + x, 0) / 1000;
    const reservas = new Map(juntar(quedan));
    minas[que] = juntar(suyo[2]).map(([k, parte]) => [
      k,
      suyo[0] * parte,
      (suyo[1] * reservas.get(k)!) / total,
    ]);
  }
  const listo: RecursosDe2010 = {
    minas,
    pozos: Object.fromEntries(Object.entries(f).map(([que, l]) => [que, juntar(l)])),
    bosque: { km2: b[0], cambia: b[1], madera: b[2], partes: todas(b[3]) },
    pesca: { captura: p[0], cria: p[1], peces: p[2] / 100, partes: todas(p[3]) },
    cultivo: { hectareas: t[0], partes: todas(t[1]) },
  };
  HECHOS.set(clave, listo);
  return listo;
}

/** Lo que vale una cantidad de un mineral (dólares de 2010, al precio de 2010). */
export const valeEn2010 = (que: Mineral, cantidad: number): number =>
  cantidad * config.minerales[que].precio;

let mundo: Record<Mineral, { saca: number; reservas: number }> | null = null;
/** Lo que se sacaba y lo que quedaba en todo el mundo. */
export function mundoEn2010(): Record<Mineral, { saca: number; reservas: number }> {
  if (mundo) return mundo;
  mundo = Object.fromEntries(MINERALES.map((que) => [que, { saca: 0, reservas: 0 }])) as Record<
    Mineral,
    { saca: number; reservas: number }
  >;
  for (const fila of Object.values(DATOS)) {
    for (const que of MINERALES) {
      const suyo = fila?.m[que];
      if (!suyo) continue;
      mundo[que].saca += suyo[0];
      mundo[que].reservas += suyo[1];
    }
  }
  return mundo;
}
