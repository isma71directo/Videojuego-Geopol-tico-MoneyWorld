/**
 * El agua de cada región en 2010 (tarea f49-t2): se saca de los datos del país (config/agua-2010.json). Aparte, para
 * que lo use también src/sim/infraestructuras.ts, que guarda los embalses, las desaladoras y las depuradoras.
 */
import config from './config/agua.json';
import datos from './config/agua-2010.json';
import { redDe2010 } from './red';
import { regionesIniciales } from './regiones';

export const USOS_AGUA = ['campo', 'industria', 'hogares'] as const;
export type UsoAgua = (typeof USOS_AGUA)[number];

/** El agua de una región en un año normal (hm³). */
export interface AguaRegion {
  /** La que llevan los ríos y la que gasta cada uno. */
  rios: number;
  usa: Record<UsoAgua, number>;
  /** Lo que cabe en los embalses, lo que dan las desaladoras y lo que limpian las depuradoras. */
  embalses: number;
  desaladoras: number;
  depuradoras: number;
  /** La que sacan de los pozos de más de lo que se recupera, para que haya para todos. */
  pozos: number;
  /** Milímetros de lluvia al año. */
  lluvia: number;
}
export interface DatosAgua {
  /** La parte del agua usada que se depura y la que se reutiliza, y la de la agricultura que es de regadío. */
  depuran: number;
  reutilizan: number;
  regadio: number;
}
interface Fila {
  h: number;
  u: [number, number, number];
  e: number;
  s: number;
  d: number;
  r: number;
  g: number;
  z: [rios: number, campo: number, industria: number, lluvia: number][];
}
const DATOS = datos.paises as unknown as Record<string, Fila | undefined>;
const NADA: Fila = {
  h: 100,
  u: [10, 5, 5],
  e: 5,
  s: 0,
  d: 50,
  r: 2,
  g: 10,
  z: [[1000, 1000, 1000, 800]],
};
/** Lo que vuelve de lo que gastan los hogares y la industria: es lo que se puede depurar. */
export const VUELVE = { hogares: 0.8, industria: 0.25 } as const;

export function aguaDe2010(pais: string): DatosAgua {
  const { d, r, g } = DATOS[pais] ?? NADA;
  return { depuran: d / 100, reutilizan: r / 100, regadio: g / 100 };
}

const HECHAS = new Map<string, AguaRegion[]>();
/** La de cada región, en el orden de las del país; «zonas» es [''] si no tiene regiones. */
export function regionesDeAgua(pais: string, zonas: readonly string[]): AguaRegion[] {
  const hechas = HECHAS.get(pais);
  if (hechas?.length === zonas.length) return hechas;
  const { h, u, e, s, d, r, z } = DATOS[pais] ?? NADA;
  const de2010 = regionesIniciales(pais);
  const ids = Object.keys(de2010);
  const total = ids.reduce((n, id) => n + de2010[id]!.hab, 0);
  const filas = zonas.map((id) => {
    const k = ids.indexOf(id);
    // (Sin regiones, o en una que no estaba: lo del país entero.)
    const [rios, campo, industria, lluvia] = z[Math.max(0, k)] ?? z[0]!;
    const gente = k < 0 || !(total > 0) ? 1 / zonas.length : de2010[id]!.hab / total;
    const usa = {
      campo: (u[0] * campo) / 1000,
      industria: (u[1] * industria) / 1000,
      hogares: u[2] * gente,
    };
    return { rios: (h * rios) / 1000, usa, lluvia, gasta: usa.campo + usa.industria + usa.hogares };
  });
  const gastan = filas.reduce((n, f) => n + f.gasta, 0);
  const llevan = filas.reduce((n, f) => n + f.rios, 0);
  // (Desala quien tiene mar y va justo de agua.)
  const puertos = redDe2010(pais, 'p') ?? [];
  const conMar = puertos.some((n) => n > 0);
  const justos = filas.map((f, k) =>
    conMar && !((puertos[k] ?? 0) > 0)
      ? 0
      : Math.max(0.02, 1.4 - f.rios / Math.max(0.1, f.gasta)) * f.gasta,
  );
  const justas = justos.reduce((n, x) => n + x, 0);
  const { parte } = config.guarda;
  const suyas = filas.map(({ gasta, ...f }, k): AguaRegion => {
    const desaladoras = (s * justos[k]!) / Math.max(1e-9, justas);
    const vuelve = VUELVE.hogares * f.usa.hogares + VUELVE.industria * f.usa.industria;
    const depuradoras = (vuelve * d) / 100;
    const sin = gasta - f.rios - desaladoras - (depuradoras * r) / 100;
    return {
      ...f,
      embalses: e * ((parte * f.rios) / llevan + ((1 - parte) * gasta) / gastan),
      desaladoras,
      depuradoras,
      pozos: Math.max(0, sin),
    };
  });
  HECHAS.set(pais, suyas);
  return suyas;
}

/** Lo que había de cada obra de agua en 2010: embalses (b), desaladoras (d) y depuradoras (u). */
export const obrasDeAguaDe2010 = (
  pais: string,
  zonas: readonly string[],
  red: 'b' | 'd' | 'u',
): number[] =>
  regionesDeAgua(pais, zonas).map(
    (r) =>
      Math.round(100 * r[red === 'b' ? 'embalses' : red === 'd' ? 'desaladoras' : 'depuradoras']) /
      100,
  );
