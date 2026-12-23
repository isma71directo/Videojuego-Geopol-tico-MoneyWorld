/**
 * Lo que pesan los servicios (ajuste f33-a1): dejar que empeoren ahorra dinero, pero no sale gratis
 * (pilar 9 del GDD). Cada punto que pierden frente a 2010:
 *
 * - quita popularidad, sobre todo en Sanidad, Educación e Interior;
 * - quita crecimiento, sobre todo en Educación, Ciencia, Transportes y Energía.
 *
 * Mejorarlos hace lo contrario, a la mitad. En 2010 nadie nota nada. Motor puro; parámetros en
 * src/sim/config/servicios.json.
 */
import config from './config/servicios.json';
import { golpear, type EconomiaPais } from './economia';
import { MINISTERIOS, type Ministerio } from './presupuesto';
import type { ServiciosPais } from './servicios';

const w = config.peso;

/** Lo que cambian los servicios la popularidad (puntos) y el crecimiento de cada año (tanto por uno). */
export interface EfectoServicios {
  popularidad: number;
  crecimiento: number;
}

const IMPORTA = w.importa as unknown as Record<Ministerio, readonly [number, number]>;
const TOTAL = [0, 1].map((i) => MINISTERIOS.reduce((t, m) => t + IMPORTA[m][i as 0 | 1], 0)) as [
  number,
  number,
];

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

/** Los puntos que ha cambiado un servicio desde 2010; los que ha mejorado, a la mitad. */
function cambioDe(servicios: Pick<ServiciosPais, 'calidad' | 'base'>, m: Ministerio): number {
  const cambio = servicios.calidad[m] - servicios.base[m];
  return cambio > 0 ? cambio * w.alivio : cambio;
}

/** La parte que pone un ministerio (sin los máximos del país). */
export function efectoDelServicio(
  servicios: Pick<ServiciosPais, 'calidad' | 'base'>,
  ministerio: Ministerio,
  dureza: number,
): EfectoServicios {
  const cambio = cambioDe(servicios, ministerio) * dureza;
  const [gente, economia] = IMPORTA[ministerio];
  return {
    popularidad: ((cambio * gente) / TOTAL[0]) * w.popularidad,
    crecimiento: ((cambio * economia) / TOTAL[1]) * w.crecimiento,
  };
}

/** Lo que hacen hoy todos los servicios de un país, frente a 2010. */
export function efectoDeLosServicios(
  servicios: Pick<ServiciosPais, 'calidad' | 'base'>,
  dureza: number,
): EfectoServicios {
  let popularidad = 0;
  let crecimiento = 0;
  for (const m of MINISTERIOS) {
    const e = efectoDelServicio(servicios, m, dureza);
    popularidad += e.popularidad;
    crecimiento += e.crecimiento;
  }
  return {
    popularidad: entre(popularidad, -w.popularidadMaxima, w.popularidadAlivio),
    crecimiento: entre(crecimiento, -w.crecimientoMaximo, w.crecimientoAlivio),
  };
}

/** Un mes: cambia la economía y devuelve lo que cambia la popularidad (puntos), poco a poco. */
export function notarLosServicios(
  servicios: ServiciosPais,
  economia: EconomiaPais,
  dureza: number,
): number {
  const efecto = efectoDeLosServicios(servicios, dureza);
  if (efecto.crecimiento !== 0) {
    golpear(economia, { capital: 0, trabajo: 0, productividad: efecto.crecimiento / 12 });
    // (El PIB de este mes ya estaba anotado: se corrige.)
    if (economia.serie.length > 1) {
      economia.serie[economia.serie.length - 1] = Math.round(economia.pib);
    }
  }
  const cambio = (efecto.popularidad - (servicios.notada ?? 0)) * w.alMes;
  servicios.notada = (servicios.notada ?? 0) + cambio;
  return cambio;
}
