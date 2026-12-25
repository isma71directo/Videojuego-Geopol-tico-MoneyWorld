/**
 * La población de cada país (Fase 35): cuántas personas hay de cada edad, cuántas nacen, cuántas mueren y
 * cuántas llegan o se van. Cada mes:
 *
 * - **Nacen** según las mujeres en edad de tener hijos y los hijos por mujer, que bajan poco a poco, más
 *   deprisa donde son muchos, y con el paro.
 * - **Mueren** según su edad. La mortalidad baja con una sanidad como la de 2010 o mejor, y sube si empeora.
 * - **Cumplen años:** una parte de cada grupo pasa al siguiente.
 * - **Llegan y se van,** sobre todo jóvenes (src/sim/migracion.ts).
 *
 * De ahí salen los trabajadores que hay, los pensionistas y cuánta gente usa los hospitales y los
 * colegios. Motor puro, sin azar; parámetros en src/sim/config/demografia.json.
 */
import type { DemografiaPais } from '../datos/paises';
import config from './config/demografia.json';

export const GRUPOS_EDAD = 17;
const EDADES = Array.from({ length: GRUPOS_EDAD }, (_, g) => g);
/** La edad media de cada grupo; el último, 80 o más. */
const EDAD = EDADES.map((g) => (g === GRUPOS_EDAD - 1 ? 86 : g * 5 + 2.5));
/** El primer grupo de 65 años o más. */
const MAYORES = 13;
const { nacimientos: N, muertes: D, migracion: G } = config;

/** Lo que pasa en un año, al ritmo de este mes (personas). */
export interface AlAnio {
  nacimientos: number;
  muertes: number;
  llegadas: number;
  salidas: number;
}

export interface SerieDemografia {
  desde: number;
  habitantes: number[];
  nacimientos: number[];
  muertes: number[];
  /** Los que llegan menos los que se van. */
  neta: number[];
}

export interface Demografia {
  /** Hombres y mujeres de cada edad: 0–4, 5–9… 80 o más. */
  h: number[];
  m: number[];
  /** Hijos por mujer ahora, y los que tendría sin crisis ni medidas. */
  hijos: number;
  tendencia: number;
  /** Lo que se muere frente a 2010 (1: igual). */
  mortalidad: number;
  alAnio: AlAnio;
  /** Cómo ha ido cambiando cada mes (solo el país del jugador), desde el mes `desde`. */
  serie?: SerieDemografia;
  /** Lo propio de cada país, que no cambia: sale de sus datos de 2010. */
  base: {
    edadMadre: number;
    /** Lo que ajusta los nacimientos y las muertes a los de 2010. */
    nacen: number;
    adulta: number;
    pendiente: number;
    fondo: number;
    infantil: number;
    esperanza: number;
    hijos: number;
    /** Los que llegaban menos los que se iban, al año, por cada 1.000 habitantes. */
    neta: number;
    paro: number;
    /** Cuántos usuarios había de cada servicio, por cada activo de entonces. */
    usuarios: Record<ConUsuarios, number>;
    activos: number;
    sanidad?: number;
  };
}
/** Los servicios con usuarios propios; los demás los usan todos. */
export type ConUsuarios = 'sanidad' | 'educacion' | 'todos';
const CON_USUARIOS: readonly ConUsuarios[] = ['sanidad', 'educacion', 'todos'];

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const suma = (l: readonly number[]): number => l.reduce((t, x) => t + x, 0);
/** (Los grupos grandes se guardan sin decimales: basta, y la partida guardada ocupa menos.) */
const redondear = (n: number): number => (n >= 1000 ? Math.round(n) : Math.round(n * 100) / 100);
/** Suma de una cantidad por persona de cada edad. */
const pesar = (d: Pick<Demografia, 'h' | 'm'>, pesos: readonly number[]): number =>
  EDADES.reduce((t, g) => t + (d.h[g]! + d.m[g]!) * pesos[g]!, 0);

// ── Lo que se sabe de una población ──

export const habitantes = (d: Pick<Demografia, 'h' | 'm'>): number => suma(d.h) + suma(d.m);
/** Los que trabajan o buscan trabajo, según las edades (cuenta cómo cambia, no cuántos son). */
export const enEdadDeTrabajar = (d: Pick<Demografia, 'h' | 'm'>): number =>
  pesar(d, config.participacion);
/** Los de 65 años o más. */
export const mayores = (d: Pick<Demografia, 'h' | 'm'>): number =>
  suma(d.h.slice(MAYORES)) + suma(d.m.slice(MAYORES));
export const menores = (d: Pick<Demografia, 'h' | 'm'>): number =>
  suma(d.h.slice(0, 3)) + suma(d.m.slice(0, 3));
/** La edad que parte a la población en dos mitades. */
export function edadMediana(d: Pick<Demografia, 'h' | 'm'>): number {
  const mitad = habitantes(d) / 2;
  let hasta = 0;
  for (const g of EDADES) {
    const suyos = d.h[g]! + d.m[g]!;
    if (hasta + suyos >= mitad && suyos > 0) return g * 5 + (5 * (mitad - hasta)) / suyos;
    hasta += suyos;
  }
  return 85;
}
const usuariosDe = (d: Pick<Demografia, 'h' | 'm'>, servicio: ConUsuarios): number =>
  servicio === 'todos' ? habitantes(d) : pesar(d, config.usuarios[servicio]);
/**
 * Cuántos usuarios tiene un servicio, en trabajadores de 2010 (entonces, los mismos que activos había):
 * así, lo que se gasta por usuario empieza en lo que se gastaba por trabajador.
 */
export const usuarios = (d: Demografia, servicio: ConUsuarios): number =>
  (d.base.activos * usuariosDe(d, servicio)) / d.base.usuarios[servicio];

// ── Nacer y morir ──

/** De los hijos que tiene una mujer, qué parte nace en cada año de cada edad (de 15 a 49). */
function reparto(edadMadre: number): number[] {
  const peso = EDAD.map((x, g) =>
    g >= 3 && g <= 9 ? Math.exp(-((x - edadMadre) ** 2) / (2 * N.anchura ** 2)) : 0,
  );
  const total = 5 * suma(peso);
  return peso.map((p) => p / total);
}
const nacidosAlAnio = (
  m: readonly number[],
  hijos: number,
  { edadMadre, nacen }: Pick<Demografia['base'], 'edadMadre' | 'nacen'>,
): number => {
  const partes = reparto(edadMadre);
  return hijos * nacen * EDADES.reduce((t, g) => t + m[g]! * partes[g]!, 0);
};

type Mortalidad = Pick<Demografia['base'], 'adulta' | 'pendiente' | 'fondo' | 'infantil'>;
/** De cada persona de una edad, lo que se muere al año. */
function riesgo(g: number, sexo: 'h' | 'm', b: Mortalidad, factor = 1): number {
  if (g === 0) return b.infantil * factor;
  const delSexo = sexo === 'h' ? D.hombres : D.mujeres;
  return factor * delSexo * (b.fondo + b.adulta * Math.exp(b.pendiente * EDAD[g]!));
}
/** Los años que viviría de media quien nace, si todo siguiera como ahora. */
function esperanzaCon(b: Mortalidad, factor = 1): number {
  const de = (sexo: 'h' | 'm'): number => {
    let quedan = 1;
    let anios = 0;
    for (const g of EDADES) {
      const r = riesgo(g, sexo, b, factor);
      const siguen = g === GRUPOS_EDAD - 1 ? 0 : quedan * Math.exp(-5 * r);
      anios += r > 0 ? (quedan - siguen) / r : 5 * quedan;
      quedan = siguen;
    }
    return anios;
  };
  return N.ninos * de('h') + (1 - N.ninos) * de('m');
}
/** La esperanza de vida de ahora: la de los datos de 2010 y lo que ha cambiado desde entonces. */
export const esperanzaDeVida = (d: Demografia): number =>
  d.base.esperanza + esperanzaCon(d.base, d.mortalidad) - esperanzaCon(d.base);

/** La mortalidad por edades que da las muertes de 2010 de un país. */
function mortalidadDe(d: Pick<Demografia, 'h' | 'm'>, datos: DemografiaPais): Mortalidad {
  const infantil = -Math.log(1 - datos.infantil / 1000) / 5;
  const [min, max] = D.pendientes as [number, number];
  // Donde se vive menos, también mueren más personas jóvenes: la edad cuenta menos.
  const pendiente = entre(max - D.porEsperanza * (D.larga - datos.esperanza), min, max);
  const b = { adulta: 0, pendiente, fondo: D.fondo * infantil, infantil };
  const cuenta = (x: Mortalidad): number =>
    EDADES.reduce((t, g) => t + d.h[g]! * riesgo(g, 'h', x) + d.m[g]! * riesgo(g, 'm', x), 0);
  const sinAdulta = cuenta(b);
  const faltan = (datos.muertes / 1000) * habitantes(d) - sinAdulta;
  return { ...b, adulta: Math.max(1e-6, faltan / (cuenta({ ...b, adulta: 1 }) - sinAdulta)) };
}

// ── El principio ──

/** La población de un país al empezar. `activos`: los trabajadores que cuenta su presupuesto. */
export function demografiaInicial(
  datos: DemografiaPais,
  poblacion: number,
  { paro = 0, activos = 0 } = {},
): Demografia {
  const total = suma(datos.h) + suma(datos.m);
  const personas = (l: readonly number[]): number[] =>
    l.map((n) => redondear((poblacion * n) / total));
  const d = { h: personas(datos.h), m: personas(datos.m) };
  const { edadMadre, hijos } = datos;
  const calculados = nacidosAlAnio(d.m, hijos, { edadMadre, nacen: 1 });
  const nacen = calculados > 0 ? ((datos.nacimientos / 1000) * poblacion) / calculados : 1;
  const neta = entre(datos.migracion, -G.maxima, G.maxima);
  return {
    ...d,
    hijos,
    tendencia: hijos,
    mortalidad: 1,
    alAnio: {
      nacimientos: Math.round((datos.nacimientos / 1000) * poblacion),
      muertes: Math.round((datos.muertes / 1000) * poblacion),
      llegadas: Math.round((Math.max(0, neta) / 1000) * poblacion),
      salidas: Math.round((Math.max(0, -neta) / 1000) * poblacion),
    },
    base: {
      edadMadre,
      nacen,
      ...mortalidadDe(d, datos),
      esperanza: datos.esperanza,
      hijos,
      neta,
      paro,
      activos,
      usuarios: Object.fromEntries(CON_USUARIOS.map((s) => [s, usuariosDe(d, s)])) as Record<
        ConUsuarios,
        number
      >,
    },
  };
}

// ── El paso del tiempo ──

/** Lo que cambia los nacimientos y las muertes, además de las edades. */
export interface Entorno {
  /** El paro de ahora (tanto por uno). */
  paro?: number;
  /** La calidad de la sanidad (0 a 100). */
  sanidad?: number;
  /** Lo que multiplican los hijos por mujer las medidas del Gobierno. */
  medidas?: number;
}

/** Los hijos por mujer hacia los que se va. */
export function hijosQueTendria(d: Demografia, { paro, medidas = 1 }: Entorno = {}): number {
  const [min, max] = N.limitesParo as [number, number];
  const porParo = paro === undefined ? 1 : 1 - N.paro * 100 * (paro - d.base.paro);
  return d.tendencia * entre(porParo, min, max) * medidas;
}

/** Suma (o quita) personas de las edades de quienes emigran. */
export function mover(d: Pick<Demografia, 'h' | 'm'>, personas: number): void {
  for (const g of EDADES) {
    const parte = personas * G.edades[g]!;
    d.h[g] = Math.max(0, d.h[g]! + parte * G.hombres);
    d.m[g] = Math.max(0, d.m[g]! + parte * (1 - G.hombres));
  }
}

/** Quita a los que mueren en una catástrofe, de todas las edades por igual. */
export function perderHabitantes(d: Pick<Demografia, 'h' | 'm'>, personas: number): void {
  const parte = entre(personas / Math.max(1, habitantes(d)), 0, 1);
  for (const g of EDADES) {
    d.h[g] = redondear(d.h[g]! * (1 - parte));
    d.m[g] = redondear(d.m[g]! * (1 - parte));
  }
}

/** Pasan unos meses (uno, si no se dice). `migracion`: los que llegan y se van en ese tiempo. */
export function pasarMeses(
  d: Demografia,
  entorno: Entorno = {},
  migracion: { llegan: number; seVan: number } = { llegan: 0, seVan: 0 },
  meses = 1,
): void {
  const anio = meses / 12;
  // Los hijos por mujer: la tendencia, y lo que la aparta.
  d.tendencia *= 1 - N.caida * Math.max(0, 1 - N.suelo / d.tendencia) * anio;
  d.hijos += (hijosQueTendria(d, entorno) - d.hijos) * (1 - 0.5 ** (meses / N.mesesMitad));
  // La mortalidad, según la sanidad.
  const { sanidad } = entorno;
  if (sanidad !== undefined && d.base.sanidad === undefined) d.base.sanidad = sanidad;
  const [peor, mejor] = D.limites as [number, number];
  const mejora = entre(
    D.mejora + (sanidad === undefined ? 0 : D.porPunto * (sanidad - d.base.sanidad!)),
    peor,
    mejor,
  );
  d.mortalidad = Math.max(D.minima, d.mortalidad * (1 - mejora * anio));

  const nacen = nacidosAlAnio(d.m, d.hijos, d.base) * anio;
  let mueren = 0;
  for (const sexo of ['h', 'm'] as const) {
    const personas = d[sexo];
    let pasan = nacen * (sexo === 'h' ? N.ninos : 1 - N.ninos);
    for (const g of EDADES) {
      const vivos = personas[g]! * Math.exp(-riesgo(g, sexo, d.base, d.mortalidad) * anio);
      mueren += personas[g]! - vivos;
      const cumplen = g === GRUPOS_EDAD - 1 ? 0 : (vivos * anio) / 5;
      personas[g] = vivos - cumplen + pasan;
      pasan = cumplen;
    }
  }
  mover(d, migracion.llegan - migracion.seVan);
  for (const g of EDADES) {
    d.h[g] = redondear(d.h[g]!);
    d.m[g] = redondear(d.m[g]!);
  }
  d.alAnio = {
    nacimientos: Math.round(nacen / anio),
    muertes: Math.round(mueren / anio),
    llegadas: Math.round(migracion.llegan / anio),
    salidas: Math.round(migracion.seVan / anio),
  };
}

/** Lo que crecen al año los trabajadores y los mayores si todo sigue como este mes. */
export function crecimientos(antes: Demografia, ahora: Demografia, meses = 1): [number, number] {
  const alAnio = (a: number, b: number): number => (a > 0 ? (b / a) ** (12 / meses) - 1 : 0);
  const [min, max] = config.trabajoLimites as [number, number];
  return [
    entre(alAnio(enEdadDeTrabajar(antes), enEdadDeTrabajar(ahora)), min, max),
    entre(alAnio(mayores(antes), mayores(ahora)), -0.05, 0.08),
  ];
}

/** Apunta cómo está la población este mes, para los gráficos. */
export function apuntar(d: Demografia, mes: number): void {
  d.serie ??= { desde: mes, habitantes: [], nacimientos: [], muertes: [], neta: [] };
  const { nacimientos, muertes, llegadas, salidas } = d.alAnio;
  d.serie.habitantes.push(Math.round(habitantes(d)));
  d.serie.nacimientos.push(nacimientos);
  d.serie.muertes.push(muertes);
  d.serie.neta.push(llegadas - salidas);
}

/** Los que llegan y se van en un mes, como en 2010. */
export function migracionDelMes(d: Demografia): { llegan: number; seVan: number } {
  const neta = ((d.base.neta / 1000) * habitantes(d)) / 12;
  return { llegan: Math.max(0, neta), seVan: Math.max(0, -neta) };
}

/** Lo que crecen al año los trabajadores de un país al empezar 2010 (tanto por uno). */
export function ritmoDelTrabajo(datos: DemografiaPais, poblacion: number): number {
  const antes = demografiaInicial(datos, poblacion);
  const despues = structuredClone(antes);
  pasarMeses(despues, {}, migracionDelMes(despues));
  return crecimientos(antes, despues)[0];
}

/**
 * Cómo será la población dentro de unos años si todo sigue como ahora: los hijos por mujer con las
 * medidas que haya y las mismas llegadas y salidas.
 */
export function proyectar(d: Demografia, anios: number, entorno: Entorno = {}): Demografia {
  const copia = { ...d, h: [...d.h], m: [...d.m], base: { ...d.base } };
  const meses = 3;
  const { llegadas, salidas } = d.alAnio;
  const migracion = { llegan: (llegadas * meses) / 12, seVan: (salidas * meses) / 12 };
  for (let i = 0; i < (anios * 12) / meses; i++) pasarMeses(copia, entorno, migracion, meses);
  return copia;
}
