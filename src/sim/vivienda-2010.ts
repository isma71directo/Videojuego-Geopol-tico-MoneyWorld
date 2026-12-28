/**
 * La vivienda de cada región en 2010 (tarea f49-t1): se saca de los datos del país (config/vivienda-2010.json) y de
 * cómo son sus regiones. Donde hay más ciudad y más renta faltan más viviendas y el alquiler pesa más.
 * Aparte, para que lo use también src/sim/infraestructuras.ts.
 */
import config from './config/vivienda.json';
import datos from './config/vivienda-2010.json';
import { regionesIniciales } from './regiones';

export interface DatosVivienda {
  /** La parte de las viviendas que son del Estado, y la de los hogares que viven de alquiler. */
  publicas: number;
  alquilan: number;
  /** Personas sin hogar por habitante, y habitantes por hogar. */
  sinHogar: number;
  hogar: number;
  /** La parte de los ingresos que se va en el alquiler. */
  alquiler: number;
  vacias: number;
  turisticas: number;
}
export interface RegionVivienda {
  /** Hogares por vivienda disponible, y la parte de los ingresos que se va en el alquiler. */
  faltan: number;
  alquiler: number;
  /** Las viviendas de particulares y las públicas. */
  casas: number;
  publicas: number;
  /** Los pisos turísticos, frente a la media del país. */
  turisticas: number;
}

const DATOS = datos.paises as unknown as Record<
  string,
  Record<'p' | 'q' | 's' | 'h' | 'a' | 'f' | 'v' | 't' | 'g', number> | undefined
>;
const NADA = { p: 1, q: 20, s: 200, h: 3.6, a: 25, f: 103, v: 7, t: 0.6, g: 1e5 };
const R = config.regiones;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

export function viviendaDe2010(pais: string): DatosVivienda {
  const d = DATOS[pais] ?? NADA;
  return {
    publicas: d.p / 100,
    alquilan: d.q / 100,
    sinHogar: d.s / 1e5,
    hogar: d.h,
    alquiler: d.a / 100,
    vacias: d.v / 100,
    turisticas: d.t / 1000,
  };
}

const HECHAS = new Map<string, RegionVivienda[]>();
/** Las de cada región, en el orden de las del país; «zonas» es [''] si no tiene regiones. */
export function regionesDeVivienda(pais: string, zonas: readonly string[]): RegionVivienda[] {
  const hechas = HECHAS.get(pais);
  if (hechas?.length === zonas.length) return hechas;
  const d = viviendaDe2010(pais);
  const { f, g } = DATOS[pais] ?? NADA;
  const de2010 = regionesIniciales(pais);
  const suyas = zonas.map((id) => de2010[id] ?? { hab: g, renta: 1, urb: 0.6 });
  const gente = suyas.reduce((n, r) => n + r.hab, 0) || 1;
  const media = (de: (r: { hab: number; renta: number; urb: number }) => number): number =>
    suyas.reduce((n, r) => n + r.hab * de(r), 0) / gente;
  const urb = media((r) => r.urb);
  const lnRenta = (r: { renta: number }): number => Math.log(entre(r.renta, 0.2, 5));
  const ln = media(lnRenta);
  const pesa = media((r) => Math.exp(R.publicas * r.urb));
  const pesaTurismo = media((r) => Math.exp(R.turisticas * r.urb));
  const ajuste =
    d.alquiler /
    media(
      (r) => d.alquiler * Math.exp(R.alquiler[0]! * (r.urb - urb) + R.alquiler[1]! * lnRenta(r)),
    );
  const filas = suyas.map((r) => {
    const faltan = entre(
      (f / 100) * (1 + R.faltan[0]! * (r.urb - urb) + R.faltan[1]! * (lnRenta(r) - ln)),
      R.limites[0]!,
      R.limites[1]!,
    );
    const turisticas = Math.exp(R.turisticas * r.urb) / pesaTurismo;
    const disponibles = r.hab / d.hogar / faltan;
    // (Las vacías y las turísticas son de particulares.)
    const total = disponibles / (1 - d.vacias - d.turisticas * turisticas);
    const publicas = Math.min(0.9, (d.publicas * Math.exp(R.publicas * r.urb)) / pesa) * total;
    return {
      faltan,
      alquiler:
        ajuste *
        d.alquiler *
        Math.exp(R.alquiler[0]! * (r.urb - urb) + R.alquiler[1]! * lnRenta(r)),
      publicas: Math.round(publicas),
      casas: Math.round((disponibles - publicas) / (1 - fuera(d, turisticas))),
      turisticas,
    };
  });
  HECHAS.set(pais, filas);
  return filas;
}
/** La parte de las viviendas de particulares en la que no vive nadie: las vacías y las turísticas. */
const fuera = (d: DatosVivienda, turisticas: number): number =>
  d.vacias + d.turisticas * turisticas;
/** Las viviendas públicas de cada región. */
export const publicasDe2010 = (pais: string, zonas: readonly string[]): number[] =>
  regionesDeVivienda(pais, zonas).map((r) => r.publicas);
