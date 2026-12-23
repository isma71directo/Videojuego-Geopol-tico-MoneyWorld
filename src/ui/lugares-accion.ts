/**
 * Dónde se puede hacer una acción (tarea f33-t2): las regiones y las ciudades de un país, con la parte
 * de la población que vive en cada una y lo que produce frente a la media. El motor recibe el lugar ya
 * con estos datos (src/sim/acciones.ts).
 */
import type { Ciudad } from '../map/ciudades';
import { crearProyeccion } from '../map/proyeccion';
import type { CapaRegionesPreparada, RegionMapa } from '../map/regiones';
import type { LugarAccion } from '../sim/acciones-datos';

/** Un lugar con su sitio en el mapa (en coordenadas de mundo). */
export interface LugarEnMapa extends LugarAccion {
  punto: readonly [number, number];
  /** El contorno de una región (trazado SVG). */
  camino?: string;
}
export interface LugaresPais {
  regiones: readonly LugarEnMapa[];
  ciudades: readonly LugarEnMapa[];
  /** Lo que se ve en el mapa pequeño: [x, y, ancho, alto]. (Las islas lejanas, solo en la lista.) */
  vista: readonly [number, number, number, number] | null;
}

export interface DatosDeRegion {
  poblacion: number | null;
  pib: number | null;
}

/** Cuántas ciudades se ofrecen. */
const CIUDADES = 14;
/** Lo que puede separarse una región del resto para verse en el mapa pequeño (unidades de mundo). */
const LEJOS = 26;
/** La parte de la población por debajo de la cual una región no agranda mucho lo que se ve. */
const DESPOBLADA = 0.01;
/** Dos regiones que casi se tocan. */
const PEGADAS = 2;

type Caja = readonly [number, number, number, number];
const unir = (a: Caja, b: Caja): Caja => [
  Math.min(a[0], b[0]),
  Math.min(a[1], b[1]),
  Math.max(a[2], b[2]),
  Math.max(a[3], b[3]),
];
const area = (a: Caja): number => (a[2] - a[0]) * (a[3] - a[1]);
const separacion = (a: Caja, b: Caja): number =>
  Math.max(a[0] - b[2], b[0] - a[2], a[1] - b[3], b[1] - a[3], 0);

/**
 * La caja de una región: la de su trozo mayor y la de los que están cerca de él. (Sin las islas
 * lejanas, y en las que cruzan el borde del mapa, como Alaska, solo de un lado.)
 */
export function cajaVisible({ caja, camino }: Pick<RegionMapa, 'caja' | 'camino'>): Caja {
  const trozos = camino
    .split('M')
    .slice(1)
    .map((trozo): Caja => {
      const n = trozo.match(/-?\d+(\.\d+)?/g)?.map(Number) ?? [];
      const xs = n.filter((_, i) => i % 2 === 0);
      const ys = n.filter((_, i) => i % 2 === 1);
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    })
    .sort((a, b) => area(b) - area(a));
  const [mayor, ...demas] = trozos;
  if (!mayor) return caja;
  const cerca = Math.max(3, 0.5 * Math.max(mayor[2] - mayor[0], mayor[3] - mayor[1]));
  return demas.filter((t) => separacion(mayor, t) <= cerca).reduce(unir, mayor);
}

/**
 * Lo que se ve: el grupo de regiones cercanas con más población. (Las casi despobladas y separadas que
 * lo dejarían todo pequeño, como Alaska, y las islas lejanas, solo en la lista.)
 */
function vistaDe(regiones: readonly RegionMapa[], poblacion: (id: string) => number) {
  const cajas = new Map(regiones.map((r) => [r.id, cajaVisible(r)]));
  const total = regiones.reduce((t, r) => t + poblacion(r.id), 0);
  let caja: Caja | null = null;
  let mejor = -1;
  const quedan = new Set(regiones.map(({ id }) => id));
  for (const primera of [...quedan].sort((a, b) => poblacion(b) - poblacion(a))) {
    if (!quedan.delete(primera)) continue;
    let suya = cajas.get(primera)!;
    // (A igualdad de datos, el grupo con más regiones.)
    let gente = poblacion(primera) + 1;
    for (let cambia = true; cambia;) {
      cambia = false;
      for (const id of quedan) {
        const otra = cajas.get(id)!;
        const lado = Math.max(suya[2] - suya[0], suya[3] - suya[1], 4);
        const hueco = separacion(suya, otra);
        if (hueco > Math.min(LEJOS, 0.35 * lado)) continue;
        const nueva = unir(suya, otra);
        const casiNadie = hueco > PEGADAS && poblacion(id) < DESPOBLADA * total;
        if (casiNadie && area(nueva) > 1.4 * area(suya)) continue;
        suya = nueva;
        gente += poblacion(id) + 1;
        quedan.delete(id);
        cambia = true;
      }
    }
    if (gente > mejor) {
      mejor = gente;
      caja = suya;
    }
  }
  if (!caja) return null;
  const margen = 0.03 * Math.max(caja[2] - caja[0], caja[3] - caja[1]);
  return [
    caja[0] - margen,
    caja[1] - margen,
    caja[2] - caja[0] + 2 * margen,
    caja[3] - caja[1] + 2 * margen,
  ] as const;
}

/** Los lugares de un país, de más a menos poblados. */
export function lugaresDe(
  regiones: readonly RegionMapa[],
  datos: Readonly<Record<string, DatosDeRegion>>,
  ciudades: readonly Ciudad[],
): LugaresPais {
  const poblacion = (id: string): number => datos[id]?.poblacion ?? 0;
  const total = regiones.reduce((t, r) => t + poblacion(r.id), 0);
  const pib = regiones.reduce((t, r) => t + (datos[r.id]?.pib ?? 0), 0);
  const media = total > 0 ? pib / total : 0;
  const proyeccion = crearProyeccion();
  const deRegion = (r: RegionMapa): LugarEnMapa => {
    const suya = poblacion(r.id);
    const produce = datos[r.id]?.pib ?? 0;
    return {
      id: r.id,
      nombre: r.nombre,
      parte: total > 0 ? suya / total : 1 / regiones.length,
      renta: media > 0 && suya > 0 && produce > 0 ? produce / suya / media : 1,
      punto: r.etiqueta,
      camino: r.camino,
    };
  };
  const deCiudad = (c: Ciudad): LugarEnMapa => ({
    id: `${c.pais}|${c.nombre}`,
    nombre: c.nombre,
    // (Una aglomeración puede contar gente de fuera de su región.)
    parte: total > 0 ? Math.min(0.9, (c.poblacion ?? 0) / total) : 0.07,
    renta: 1,
    punto: proyeccion([c.lon, c.lat]) ?? [0, 0],
  });
  const porParte = (a: LugarAccion, b: LugarAccion): number => b.parte - a.parte;
  return {
    // (En un país de una sola región, todo el país.)
    regiones: regiones.length > 1 ? regiones.map(deRegion).sort(porParte) : [],
    ciudades: ciudades.map(deCiudad).sort(porParte).slice(0, CIUDADES),
    vista: vistaDe(regiones, poblacion),
  };
}

/** Lo que hace falta para saber los lugares de un país (se pide una vez). */
export interface FuenteLugares {
  regiones: () => Promise<CapaRegionesPreparada>;
  datos: () => Promise<Record<string, DatosDeRegion>>;
  ciudades: () => readonly Ciudad[];
}

/** Pide los lugares de un país y los recuerda; si algo falla, se vuelve a intentar la próxima vez. */
export function crearLugares(
  pais: string,
  fuente: FuenteLugares,
): { readonly lugares: LugaresPais | null; pedir: () => Promise<LugaresPais> } {
  let lugares: LugaresPais | null = null;
  let pidiendo: Promise<LugaresPais> | null = null;
  return {
    get lugares() {
      return lugares;
    },
    pedir() {
      pidiendo ??= Promise.all([fuente.regiones(), fuente.datos()])
        .then(([capa, datos]) => {
          const suyas = fuente.ciudades().filter((c) => c.pais === pais);
          lugares = lugaresDe(capa.porPais.get(pais) ?? [], datos, suyas);
          return lugares;
        })
        .catch((error: unknown) => {
          pidiendo = null;
          throw error;
        });
      return pidiendo;
    },
  };
}

/** Un lugar tal como lo espera el motor. */
export const paraElMotor = ({ id, nombre, parte, renta }: LugarAccion): LugarAccion => ({
  id,
  nombre,
  parte,
  renta,
});
