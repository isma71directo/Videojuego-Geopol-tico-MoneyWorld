/**
 * Capas del mapa (tareas f6-t1 y f6-t2): cada capa da a cada país un color según un dato de
 * 2010, por tramos redondos. Los países sin dato van en gris neutro. Las capas de riqueza y población colorean también las regiones al
 * acercarse. Lógica pura, con tests; los tramos y las rampas están en config/capas.json.
 */
import { geoArea } from 'd3-geo';
import type { Feature } from 'geojson';
import type { PaisDatos } from '../datos/paises';
import configuracion from './config/capas.json';
import { hexDeOklch, rampaDivergente, rampaSecuencial, type Brazo, type Oklch } from './rampas';

export type FormatoCapa =
  | 'dolaresPorPersona'
  | 'personas'
  | 'porcentaje'
  | 'cambio'
  | 'reservas'
  | 'densidad'
  | 'cadaCienMil'
  | 'nota'
  | 'puntos'
  /** Cada número es una cosa distinta, con su nombre (las alianzas: f62-t3). */
  | 'clase';

type RampaConfig =
  | { tipo: 'secuencial'; desde: Oklch; hasta: Oklch }
  | { tipo: 'divergente'; centro: Oklch; bajo: Brazo; alto: Brazo }
  | { tipo: 'clases'; colores: Oklch[] };

interface CapaConfig {
  id: string;
  grupo?: string;
  campo: string;
  formato: FormatoCapa;
  tramos: number[];
  /** Valor que separa los dos brazos de una rampa divergente (debe ser uno de los tramos). */
  centro?: number;
  /** Si el valor 0 tiene clase propia («sin reservas»). */
  cero?: boolean;
  /** La leyenda muestra los tramos divididos entre esto (p. ej. millones de habitantes). */
  escalaLeyenda?: number;
  /** Si al acercarse colorea también las regiones (riqueza y población). */
  porRegion?: boolean;
  /** Si solo existe en una partida (los tipos de interés: tarea f26-t3). */
  soloPartida?: boolean;
  /** Si no hace falta en una partida (el petróleo, el gas y el carbón: allí están con los demás recursos). */
  soloFuera?: boolean;
  rampa: RampaConfig;
}

export interface CapaDatos {
  id: string;
  /** Capas que se eligen juntas (p. ej. «recursos»: petróleo, gas y carbón). */
  grupo: string;
  campo: string;
  formato: FormatoCapa;
  tramos: readonly number[];
  cero: boolean;
  escalaLeyenda: number;
  porRegion: boolean;
  soloPartida: boolean;
  soloFuera: boolean;
  /** Un color por clase, de la más baja a la más alta (sin la clase del cero). */
  colores: readonly string[];
}

/** La capa política (la de siempre: un color por país) o una capa de datos. */
export type IdCapa = 'politica' | string;

export const COLOR_SIN_DATOS = hexDeOklch(configuracion.sinDatos as unknown as Oklch);
export const COLOR_SIN_RESERVAS = hexDeOklch(configuracion.sinReservas as unknown as Oklch);

function crearCapa(config: CapaConfig): CapaDatos {
  const clases = config.tramos.length + 1;
  const { rampa } = config;
  let colores: string[];
  if (rampa.tipo === 'secuencial') {
    colores = rampaSecuencial(clases, rampa.desde, rampa.hasta);
  } else if (rampa.tipo === 'clases') {
    colores = rampa.colores.map(hexDeOklch);
  } else {
    const indice = config.tramos.indexOf(config.centro ?? Number.NaN);
    if (indice < 0) throw new Error(`Capa ${config.id}: el centro debe ser uno de los tramos`);
    colores = rampaDivergente(
      indice + 1,
      clases - indice - 1,
      rampa.centro,
      rampa.bajo,
      rampa.alto,
    );
  }
  return {
    id: config.id,
    grupo: config.grupo ?? config.id,
    campo: config.campo,
    formato: config.formato,
    tramos: config.tramos,
    cero: config.cero ?? false,
    escalaLeyenda: config.escalaLeyenda ?? 1,
    porRegion: config.porRegion ?? false,
    soloPartida: config.soloPartida ?? false,
    soloFuera: config.soloFuera ?? false,
    colores,
  };
}

/** Capas de datos, en el orden en que se ofrecen. */
export const CAPAS: readonly CapaDatos[] = (configuracion.capas as unknown as CapaConfig[]).map(
  crearCapa,
);

export function capaPorId(id: string): CapaDatos | null {
  return CAPAS.find((capa) => capa.id === id) ?? null;
}

/**
 * Clase de un valor: 0 para lo que queda por debajo del primer tramo y tramos.length para lo
 * que llega al último. Un valor igual a un tramo va a la clase de arriba.
 */
export function claseDe(valor: number, tramos: readonly number[]): number {
  let clase = 0;
  while (clase < tramos.length && valor >= tramos[clase]!) clase++;
  return clase;
}

/** Color de un valor en una capa; las capas con «cero» dan su color propio al 0. */
export function colorDe(capa: CapaDatos, valor: number | null | undefined): string {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) return COLOR_SIN_DATOS;
  if (capa.cero && valor <= 0) return COLOR_SIN_RESERVAS;
  return capa.colores[claseDe(valor, capa.tramos)]!;
}

/** Radio medio de la Tierra, en km (para pasar de estereorradianes a km²). */
export const RADIO_TIERRA_KM = 6371.0088;
/**
 * Por debajo de esta superficie, la medida en el mapa no sirve para calcular la densidad de una
 * región (las más pequeñas, como Ceuta, miden unos 19 km²).
 */
export const SUPERFICIE_MINIMA_KM2 = 5;

/** Superficie de una forma del mapa (longitud y latitud), en km². */
export function superficieKm2(forma: Feature): number {
  return geoArea(forma) * RADIO_TIERRA_KM ** 2;
}

/**
 * Lo que vale un dato en la partida (tarea f26-t3); undefined si la partida no lo lleva y vale el de
 * 2010.
 */
export type DatosVivos = (campo: string, pais: PaisDatos) => number | null | undefined;

/** Valor de un país en la capa (null si no lo tiene): el de la partida o, si no, el de 2010. */
export function valorPais(capa: CapaDatos, pais: PaisDatos, vivos?: DatosVivos): number | null {
  const vivo = vivos?.(capa.campo, pais);
  return vivo !== undefined ? vivo : (pais.datos[capa.campo] ?? null);
}

/** Datos de una región (public/data/regiones-2010-datos.json). */
export interface DatosRegionCapa {
  poblacion: number | null;
  pib: number | null;
  /** Lo que ha cambiado su población en la partida (%). */
  cambio?: number;
  /** La parte del mundo que tiene del recurso que se mira (%). */
  recurso?: number;
}

/**
 * Valor de una región en la capa; null si la capa no se ve por regiones o falta el dato. La
 * densidad de una región usa la superficie medida en el mapa (no hay dato oficial por región).
 */
export function valorRegion(
  capa: CapaDatos,
  datos: DatosRegionCapa | null | undefined,
  superficie?: number,
): number | null {
  if (!capa.porRegion || !datos || !datos.poblacion) return null;
  switch (capa.campo) {
    case 'pibPerCapita':
      return datos.pib ? datos.pib / datos.poblacion : null;
    case 'poblacion':
      return datos.poblacion;
    case 'cambioPoblacion':
      return datos.cambio ?? null;
    case 'parteDelRecurso':
      return datos.recurso ?? null;
    case 'densidad':
      return superficie !== undefined && superficie >= SUPERFICIE_MINIMA_KM2
        ? datos.poblacion / superficie
        : null;
    default:
      return null;
  }
}

/** Lo que el mapa necesita para pintar una capa de datos. */
export interface Coloreado {
  /** Color de cada país con dato. */
  colores: Map<string, string>;
  /** Color de los países que no tienen dato. */
  sinDatos: string;
  /**
   * Color de una región cuando su país se ve con regiones (solo en las capas por región); null
   * si no tiene dato, y entonces se ve el color de su país.
   */
  region?: (id: string, forma: Feature) => string | null;
}

export function colorearCapa(
  capa: CapaDatos,
  paises: Record<string, PaisDatos>,
  vivos?: DatosVivos,
): Coloreado {
  const colores = new Map<string, string>();
  for (const pais of Object.values(paises)) {
    const valor = valorPais(capa, pais, vivos);
    if (valor !== null) colores.set(pais.id, colorDe(capa, valor));
  }
  return { colores, sinDatos: COLOR_SIN_DATOS };
}

/** Función que da el color de cada región en una capa por regiones (o undefined si no lo es). */
export function colorearRegiones(
  capa: CapaDatos,
  datos: Readonly<Record<string, DatosRegionCapa>>,
): Coloreado['region'] {
  if (!capa.porRegion) return undefined;
  return (id, forma) => {
    const valor = valorRegion(
      capa,
      datos[id],
      capa.campo === 'densidad' ? superficieKm2(forma) : undefined,
    );
    return valor === null ? null : colorDe(capa, valor);
  };
}

/** Una línea de la leyenda: su color y sus límites (null en el extremo abierto). */
export interface EntradaLeyenda {
  color: string;
  /** «cero»: la clase del valor 0 («sin reservas»). */
  tipo: 'tramo' | 'cero';
  desde: number | null;
  hasta: number | null;
}

/** Entradas de la leyenda, de la clase más alta a la más baja (como se leen de arriba abajo). */
export function entradasLeyenda(capa: CapaDatos): EntradaLeyenda[] {
  const escala = capa.escalaLeyenda;
  const entradas: EntradaLeyenda[] = capa.colores.map((color, clase) => ({
    color,
    tipo: 'tramo',
    desde: clase === 0 ? null : capa.tramos[clase - 1]! / escala,
    hasta: clase === capa.tramos.length ? null : capa.tramos[clase]! / escala,
  }));
  if (capa.cero) entradas.unshift({ color: COLOR_SIN_RESERVAS, tipo: 'cero', desde: 0, hasta: 0 });
  return entradas.reverse();
}
