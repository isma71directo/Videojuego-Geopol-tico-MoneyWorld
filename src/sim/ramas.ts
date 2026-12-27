/**
 * Los veintiocho sectores de cada país (Fase 52, GDD 6.9 bis). Los siete de la Fase 15 son sus grupos: el PIB sigue
 * siendo la suma de los siete, y cada grupo es la suma de los suyos.
 *
 * - **Lo que pesa cada uno cambia despacio,** según lo que le cuesta producir, lo que necesita del país (estudios,
 *   electricidad barata, carreteras, sueldos…), la demanda y la moneda. Todo se compara con los demás países: quien no
 *   hace nada mientras los otros mejoran pierde sitio.
 * - **Unos necesitan a otros.** Si el petróleo sube, se encarecen la química, el transporte y la pesca; si un gran
 *   productor se para, a los demás les faltan piezas.
 * - **Ayudar a un sector** cuesta dinero cada año. Crece si el país tiene lo que necesita; si no, el dinero casi se
 *   pierde. Un **impuesto especial** da dinero, y el sector mengua (más, cuanto más fácil le sea irse).
 *
 * Aquí está el estado y lo que pasa cada mes; lo que se decide, en src/sim/decidir-ramas.ts. Motor puro, sin interfaz;
 * los parámetros, en config/ramas.json.
 */
import type { Azar } from './azar';
import contratos from './config/contratos.json';
import { empujeDeBarreras } from './barreras';
import productos from './config/productos.json';
import config from './config/ramas.json';
import reparto from './config/sectores-2010.json';
import { conCombustibles } from './combustibles';
import { habitantes } from './demografia';
import { instalarEnSector, moverSectores, pibNominal, SECTORES, type Sector } from './economia';
import { conInfraestructuras } from './infraestructuras';
import type { PlanIndustrial } from './industria';
import type { EstadoPais, Partida } from './partida';
import { gastoMinisterio, type Ministerio } from './presupuesto';
import { MINERALES, valeEn2010, type Mineral } from './recursos-2010';
import { mediaDelPais } from './transporte';

const D = config.marcha;
const W = config.mundo;
const A = config.ayuda;
const N = config.notas;
const P = config.parones;
const C = contratos.efectos;

export type Rama = keyof typeof config.ramas;
export const RAMAS = Object.keys(config.ramas) as Rama[];
/** Lo que necesitan los sectores del país. */
export const NECESIDADES = [
  'estudios',
  'oficio',
  'luz',
  'red',
  'transporte',
  'sueldos',
  'materias',
  'confianza',
  'mercado',
  'agua',
  'orden',
] as const;
export type Necesidad = (typeof NECESIDADES)[number];
export type NivelAyuda = -2 | -1 | 0 | 1 | 2 | 3;
export const NIVELES_AYUDA = A.niveles as readonly NivelAyuda[];

interface FichaRama {
  grupo: Sector;
  rinde: number;
  vende: number;
  usa: Partial<Record<Entrada, number>>;
  necesita: Partial<Record<Necesidad, number>>;
  gente?: number;
  invierten?: number;
  estado?: number;
  crece?: number;
  seVa: number;
}
/** Lo que se gasta para producir: petróleo, gas, electricidad, minerales y lo que hacen otros sectores. */
export type Entrada = 'petroleo' | 'gas' | 'luz' | Mineral | Rama;
export const FICHAS = config.ramas as Record<Rama, FichaRama>;
const LISTA = RAMAS.map((r) => FICHAS[r]);
const donde = (r: Rama): number => RAMAS.indexOf(r);
/** Los sectores de cada grupo (por su sitio en la lista). */
export const DEL_GRUPO = SECTORES.map((g) =>
  RAMAS.flatMap((r, i) => (FICHAS[r].grupo === g ? [i] : [])),
);
const GRUPO = LISTA.map((f) => SECTORES.indexOf(f.grupo));
/** Los precios, en una sola lista: petróleo, gas, electricidad, los minerales y los sectores. */
const ENTRADAS: readonly Entrada[] = ['petroleo', 'gas', 'luz', ...MINERALES, ...RAMAS];
const DESDE_RAMAS = 3 + MINERALES.length;
const USA = LISTA.map((f) =>
  Object.entries(f.usa).map(([que, parte]): [sitio: number, parte: number] => [
    ENTRADAS.indexOf(que as Entrada),
    parte,
  ]),
);
/** Lo que usa cada sector de lo que hacen otros. */
const PIEZAS = USA.map((lista) =>
  lista.flatMap(([sitio, parte]): [rama: number, parte: number][] =>
    sitio >= DESDE_RAMAS ? [[sitio - DESDE_RAMAS, parte]] : [],
  ),
);
const NECESITA = LISTA.map((f) =>
  Object.entries(f.necesita).map(([que, parte]): [sitio: number, parte: number] => [
    NECESIDADES.indexOf(que as Necesidad),
    parte,
  ]),
);
const MATERIAS = config.materias as Partial<Record<Rama, Rama[]>>;
const LAS_MATERIAS = RAMAS.map((r) => MATERIAS[r]?.map(donde));
const SITIO_MATERIAS = NECESIDADES.indexOf('materias');
const PETROLEO = donde('petroleoGas');
const MINAS = donde('mineria');
/** Lo que puede faltar en otros países. (Los minerales, el petróleo y el gas ya tienen su mercado.) */
const SE_ECHA_EN_FALTA = RAMAS.map(
  (r) => FICHAS[r].vende >= W.seVende && r !== 'mineria' && r !== 'petroleoGas',
);
/** De qué ministerio depende lo que compra el Estado a cada sector. */
const COMPRA: Partial<Record<Rama, Ministerio[]>> = {
  defensa: ['defensa'],
  aeroespacial: ['defensa', 'ciencia'],
  farmaceutica: ['sanidad'],
  agua: ['medioambiente'],
  publicos: ['sanidad', 'educacion'],
};
const COMPRAS = RAMAS.map((r) => COMPRA[r]);
/** Lo que mide lo que se saca de verdad en los sectores de la tierra. */
const MIDE: Partial<Record<Rama, number>> = {
  mineria: 0,
  petroleoGas: 1,
  electricidad: 2,
  agua: 3,
  pesca: 4,
  silvicultura: 5,
};
const MEDIDA = RAMAS.map((r) => MIDE[r]);

export interface AyudaRama {
  nivel: NivelAyuda;
  /** Desde cuándo. */
  desde: string;
  /** Lo que ha crecido ya por la ayuda (parte de lo que produciría), y lo que se quedaría sin ella. */
  va: number;
  queda: number;
}
export interface Ramas {
  /** Lo que ha cambiado lo que pesa cada sector desde 2010 (logaritmo), sin las ayudas. */
  nivel: number[];
  /** Las notas de 2010 de lo que necesitan (de 0 a 1), y las materias primas de quien las usa. */
  base: {
    notas: number[];
    materias: number[];
    /** Lo que se sacaba de la tierra, lo que compraba el Estado, el valor real de los grupos y lo que costaba la luz. */
    saca: number[];
    compra: number[];
    grupos: number[];
    luz: number;
  };
  ayudas?: Partial<Record<Rama, AyudaRama>>;
  /** Lo que han cambiado ya los siete grupos: el reparto entre ellos, las ayudas y lo que falta. */
  puesto: { giro: number[]; ayuda: number[]; falta: number[] };
  /** Lo que se ha parado de cada sector este mes (solo los que tienen algo parado). */
  parado?: Partial<Record<Rama, number>>;
  /** Las piezas que el Estado compra a cualquier precio mientras falten. */
  compran?: Partial<Record<Rama, true>>;
  /** Lo que cuestan las ayudas y las piezas al año, menos lo que dan los impuestos especiales (dólares de 2010). */
  gasto?: number;
  /** Los planes industriales, en marcha y acabados, y lo que han dejado en cada sector (Fase 53). */
  planes?: PlanIndustrial[];
  mejoras?: Partial<Record<Rama, MejoraRama>>;
  /** Las fábricas que han cerrado hace poco porque se hundía su sector. */
  cierres?: { rama: Rama; region: string; personas: number; fecha: string }[];
  /** Lo que ha producido cada sector al empezar cada trimestre (millones de dólares; solo el del jugador). */
  serie?: number[][];
  serieDesde?: string;
  /** Cuándo se avisó de cada sector por última vez. */
  avisos?: Partial<Record<Rama, string>>;
}
/** Lo que han dejado en un sector los planes industriales (Fase 53, src/sim/industria.ts). */
export interface MejoraRama {
  /** Lo que ha crecido al modernizarlo o crearlo (tanto por uno). */
  sube?: number;
  /** Lo que se ha cerrado de forma ordenada (tanto por uno), y cuánto producen ahora quienes trabajaban en ello. */
  baja?: number;
  vuelve?: number;
  /** Lo que añaden o quitan sus grandes empresas: las que crecen, las creadas y las que cierran (Fase 54). */
  firmas?: number;
}
export interface Paron {
  rama: Rama;
  pais: string;
  /** La parte que ha dejado de producir. */
  parte: number;
  desde: string;
  meses: number;
  /** El desastre que lo ha causado, si lo hay, y si ya se ha pagado para que vuelva antes. */
  por?: string;
  pagado?: true;
}
/** Los sectores en todo el mundo. */
export interface MundoRamas {
  /** Desde cuándo se cuentan (2010, o el día en que se cargó una partida anterior). */
  desde: string;
  /** Lo que cuesta lo que hace cada sector, frente a 2010. */
  precio: number[];
  /** Lo que se produce frente a lo normal (1), lo normal y lo que falta (tanto por uno). */
  hay: number[];
  lento: number[];
  falta: number[];
  /** Lo que pesaba cada sector en el mundo en 2010, y lo que ha subido de media lo que les cuesta producir. */
  base: number[];
  coste: number[];
  /** Lo que ha mejorado o empeorado de media cada cosa que necesitan. */
  notas: number[];
  parones: Paron[];
}
export type ConRamas = EstadoPais & {
  economia: NonNullable<EstadoPais['economia']>;
  presupuesto: NonNullable<EstadoPais['presupuesto']>;
  ramas: Ramas;
};
export const conRamas = (estado: EstadoPais | undefined): estado is ConRamas =>
  !!(estado?.ramas && estado.economia && estado.presupuesto);

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const cuatro = (n: number): number => Math.round(n * 1e4) / 1e4;
const cinco = (n: number): number => Math.round(n * 1e5) / 1e5;
const suma = (lista: readonly number[]): number => lista.reduce((n, x) => n + x, 0);
/** De 0 a 1: la mitad, cuando vale «mitad». */
const satura = (n: number, mitad: number): number => n / (n + mitad);

const DE_2010 = reparto.paises as Record<string, number[]>;
/** Quien no está en la lista reparte cada grupo como la media de los demás. */
const MEDIO = RAMAS.map((_, i) => {
  const todos = Object.values(DE_2010);
  return suma(todos.map((p) => p[i]!)) / todos.length;
});
const repartoDe = (pais: string): readonly number[] => DE_2010[pais] ?? MEDIO;

// ── Cuánto produce cada uno ──

/** Lo que multiplican a un sector sus planes industriales. */
export const porPlanes = (x: MejoraRama | undefined): number =>
  x ? (1 + (x.sube ?? 0)) * (1 - (x.baja ?? 0)) : 1;
/** Lo que lo multiplican sus grandes empresas (src/sim/empresas.ts). */
export const porFirmas = (x: MejoraRama | undefined): number => 1 + (x?.firmas ?? 0);
/** Lo que pesa cada sector en su grupo (tanto por uno), con lo que lleva crecido por las ayudas y los planes. */
export function partesDeRamas(pais: string, { ramas: r }: Pick<ConRamas, 'ramas'>): number[] {
  const de2010 = repartoDe(pais);
  const pesos = de2010.map(
    (n, i) =>
      Math.max(1e-3, n) *
      Math.exp(r.nivel[i] ?? 0) *
      (1 + (r.ayudas?.[RAMAS[i]!]?.va ?? 0)) *
      porPlanes(r.mejoras?.[RAMAS[i]!]) *
      porFirmas(r.mejoras?.[RAMAS[i]!]) *
      (1 - (r.parado?.[RAMAS[i]!] ?? 0)),
  );
  for (const lista of DEL_GRUPO) {
    const total = suma(lista.map((i) => pesos[i]!));
    for (const i of lista) pesos[i] = pesos[i]! / total;
  }
  return pesos;
}
/** Lo que produce cada sector al año (dólares de 2010). Sumados, el PIB. */
export function valoresDeRamas(
  pais: string,
  estado: Pick<ConRamas, 'ramas' | 'economia'>,
): number[] {
  const { sectores, pib } = estado.economia;
  const total = suma(SECTORES.map((s) => sectores[s].valor));
  const ajuste = total > 0 ? pib / total : 1;
  return partesDeRamas(pais, estado).map(
    (parte, i) => parte * sectores[SECTORES[GRUPO[i]!]!].valor * ajuste,
  );
}
/** Lo que producía cada sector en 2010 (dólares de 2010). */
export const valoresDe2010 = (pais: string, { ramas: r }: Pick<ConRamas, 'ramas'>): number[] =>
  repartoDe(pais).map((n, i) => (n / 1e4) * (r.base.grupos[GRUPO[i]!] ?? 0));
/** Los que trabajan en cada sector, lo que cobran al año (dólares de 2010) y lo que se invierte. */
export function trabajoDeRamas(
  estado: Pick<ConRamas, 'ramas' | 'economia' | 'presupuesto'>,
  valores: readonly number[],
): { empleos: number[]; sueldos: number[]; inversion: number[] } {
  const { sectores, paro, demanda, pib } = estado.economia;
  const ocupados = estado.presupuesto.activos * (1 - paro);
  const trabajo = suma(SECTORES.map((s) => sectores[s].trabajo));
  const capital = suma(SECTORES.map((s) => sectores[s].capital));
  const empleos: number[] = [];
  const inversion: number[] = [];
  DEL_GRUPO.forEach((lista, g) => {
    const suyo = sectores[SECTORES[g]!];
    const pesos = lista.map((i) => valores[i]! / LISTA[i]!.rinde);
    const total = Math.max(1e-9, suma(pesos));
    const vale = Math.max(1e-9, suma(lista.map((i) => valores[i]!)));
    lista.forEach((i, n) => {
      empleos[i] = (ocupados * (suyo.trabajo / Math.max(1, trabajo)) * pesos[n]!) / total;
      inversion[i] =
        (demanda.inversion * pib * (suyo.capital / Math.max(1, capital)) * valores[i]!) / vale;
    });
  });
  const medio = (D.sueldo * suma([...valores])) / Math.max(1, ocupados);
  const rinden = valores.map((v, i) => v / Math.max(1, empleos[i]!));
  const normal = suma([...valores]) / Math.max(1, ocupados);
  const bruto = rinden.map((x) =>
    Math.pow(Math.max(1e-6, x / Math.max(1e-6, normal)), D.sueldoRinde),
  );
  const mediaBruta = suma(bruto.map((x, i) => x * empleos[i]!)) / Math.max(1, suma(empleos));
  return {
    empleos,
    sueldos: bruto.map((x) => (x / Math.max(1e-6, mediaBruta)) * medio),
    inversion,
  };
}

// ── Lo que necesitan ──

/** La nota de todo lo que necesitan los sectores, de 0 a 1, en el orden de NECESIDADES. */
export function notasDe(estado: ConRamas): number[] {
  const { economia, educacion: e, energia, telecom, mercado, infraestructuras: i } = estado;
  const gente = estado.demografia ? habitantes(estado.demografia) : estado.presupuesto.activos * 2;
  const renta = (economia.pib / Math.max(1, gente)) * Math.exp(economia.exterior?.notado ?? 0);
  const falta = energia ? energia.falta / Math.max(1e-6, energia.demanda) : 0;
  const luz = Math.max(15, energia?.precio?.industria ?? energia?.coste ?? N.luz);
  const enfermos = estado.alerta ? 0.35 : 0;
  const seca = estado.agua ? mediaDe(estado.agua.falta.campo) : 0;
  const [pobre, rico] = N.mercado as [number, number];
  const [peor, mejor] = N.interior as [number, number];
  return [
    e
      ? 0.55 * satura(e.superiores, N.superiores) +
        0.45 * satura(e.investigadores, N.investigadores)
      : 0.35,
    e ? entre(0.8 * e.medios + 0.2 * satura(e.fp, 1), 0, 1) : 0.4,
    (1 / (1 + (luz / N.luz) ** 1.6)) * (falta > N.sinLuz ? 0.4 : 1),
    telecom ? satura(telecom.nota, N.red) * 1.6 : 0.4,
    i?.conexion && conInfraestructuras(estado) ? mediaDelPais(estado, i.conexion.ahora) / 100 : 0.5,
    1 / (1 + (renta / N.renta) ** 0.8),
    0,
    0.55 * (1 / (1 + Math.max(0, mercado?.prima ?? 3) / N.prima)) +
      0.45 * entre((economia.confianzaEmpresas - 60) / 80, 0, 1),
    entre((Math.log10(Math.max(1e6, economia.pib)) - pobre) / (rico - pobre), 0, 1),
    entre(0.8 - 2.5 * seca, 0, 1),
    entre(
      0.55 *
        entre(
          ((estado.presupuesto.servicios?.calidad.interior ?? 50) - peor) / (mejor - peor),
          0,
          1,
        ) +
        0.45 * (estado.popularidad / 100) +
        0.15 -
        enfermos,
      0,
      1,
    ),
  ].map((n) => cuatro(entre(n, 0, 1)));
}
const mediaDe = (lista: readonly number[]): number => suma(lista) / Math.max(1, lista.length);
/** La nota de las materias primas de cada sector que las usa: lo que se saca en el propio país. */
const materiasDe = (valores: readonly number[], pib: number): number[] =>
  LAS_MATERIAS.map((lista) =>
    lista ? cuatro(satura(suma(lista.map((k) => valores[k]!)) / Math.max(1, pib), N.materias)) : 0,
  );
/** Lo bien que le va un país a un sector, de 0 a 1. */
const notaDeRama = (i: number, notas: readonly number[], materias: readonly number[]): number =>
  suma(
    NECESITA[i]!.map(
      ([que, parte]) => parte * (que === SITIO_MATERIAS ? materias[i]! : notas[que]!),
    ),
  );

/** Lo que se saca de la tierra, para comparar con lo de 2010. */
function loQueSaca(estado: ConRamas): number[] {
  const { recursos: r, energia } = estado;
  const petroleo = energia && conCombustibles(estado) ? estado.energia.combustibles : undefined;
  return [
    r ? suma(MINERALES.map((que) => valeEn2010(que, r.minas[que]?.saca ?? 0))) : 0,
    petroleo ? petroleo.petroleo.saca * 1.05 + petroleo.gas.saca * 0.62 : 0,
    energia ? suma(Object.values(energia.genera)) : 0,
    estado.demografia ? habitantes(estado.demografia) : 0,
    r ? r.pesca.captura + r.pesca.cria : 0,
    r ? r.bosque.madera : 0,
  ].map((n) => Number(n.toPrecision(6)));
}
const loQueCompra = (estado: ConRamas): number[] => {
  const pib = Math.max(1, pibNominal(estado.economia));
  return COMPRAS.map((lista) =>
    lista ? cinco(suma(lista.map((m) => gastoMinisterio(estado.presupuesto, m))) / pib) : 0,
  );
};

/** Pone los sectores a los países que no los tienen. */
export function ponerRamas(partida: Pick<Partida, 'paises' | 'ramas' | 'jugador' | 'fecha'>): void {
  const { paises, jugador, fecha } = partida;
  for (const [id, estado] of Object.entries(paises)) {
    if (estado.ramas || !estado.economia || !estado.presupuesto) continue;
    const { sectores, pib } = estado.economia;
    const ceros = (): number[] => SECTORES.map(() => 0);
    estado.ramas = {
      nivel: RAMAS.map(() => 0),
      base: {
        notas: [],
        materias: [],
        saca: [],
        compra: [],
        grupos: SECTORES.map((s) => Math.round(sectores[s].valor)),
        luz: estado.energia?.precio?.industria ?? estado.energia?.coste ?? N.luz,
      },
      puesto: { giro: ceros(), ayuda: ceros(), falta: ceros() },
    };
    const suyo = estado as ConRamas;
    const { base } = suyo.ramas;
    base.notas = notasDe(suyo);
    base.materias = materiasDe(valoresDeRamas(id, suyo), pib);
    base.saca = loQueSaca(suyo);
    base.compra = loQueCompra(suyo);
    if (id === jugador.paisId) apuntarRamas(id, suyo, fecha);
  }
  if (partida.ramas) return;
  const unos = (n: number): number[] => RAMAS.map(() => n);
  partida.ramas = {
    desde: fecha,
    precio: unos(1),
    hay: unos(1),
    lento: unos(1),
    falta: unos(0),
    base: pesosDelMundo(paises).map(cinco),
    coste: unos(0),
    notas: NECESIDADES.map(() => 0),
    parones: [],
  };
}
/** Lo que pesa cada sector en la economía del mundo. */
function pesosDelMundo(paises: Partida['paises']): number[] {
  const total = RAMAS.map(() => 0);
  let pib = 0;
  for (const [id, estado] of Object.entries(paises)) {
    if (!conRamas(estado)) continue;
    valoresDeRamas(id, estado).forEach((v, i) => (total[i]! += v));
    pib += estado.economia.pib;
  }
  return total.map((v) => v / Math.max(1, pib));
}

// ── Lo que cuesta y lo que falta ──

/** Lo que ha subido cada cosa que se gasta para producir en un país (logaritmo). */
function preciosDe(partida: Partida, estado: ConRamas): number[] {
  const { combustibles, minerales, ramas } = partida;
  const luz = estado.energia?.precio?.industria ?? estado.energia?.coste ?? estado.ramas.base.luz;
  return [
    combustibles?.precio.petroleo ?? 1,
    combustibles?.precio.gas ?? 1,
    Math.max(5, luz) / Math.max(5, estado.ramas.base.luz),
    ...MINERALES.map((que) => minerales?.precio[que] ?? 1),
    ...(ramas?.precio ?? RAMAS.map(() => 1)),
  ].map((n) => Math.log(Math.max(0.05, n)));
}
const costesCon = (precios: readonly number[]): number[] =>
  USA.map((lista) => suma(lista.map(([que, parte]) => parte * precios[que]!)));
/** Lo que le ha subido a cada sector lo que gasta para producir (tanto por uno). */
export function costesDeRamas(partida: Partida, estado: ConRamas): number[] {
  return costesCon(preciosDe(partida, estado)).map((n) => Math.exp(n) - 1);
}
/** Lo que encarece cada cosa a un sector (tanto por uno), de más a menos. */
export function porQueCuesta(
  partida: Partida,
  estado: ConRamas,
  rama: Rama,
): [que: Entrada, parte: number, sube: number][] {
  const precios = preciosDe(partida, estado);
  return USA[donde(rama)]!.map(([que, parte]): [Entrada, number, number] => [
    ENTRADAS[que]!,
    parte,
    Math.exp(precios[que]!) - 1,
  ]).sort((a, b) => b[1] - a[1]);
}
/** La parte de las piezas de cada sector que hay que comprar fuera (de 0 a 1). */
const dependeDe = (valor: number, pib: number, enElMundo: number): number =>
  1 - entre((W.propio * valor) / Math.max(1, pib * enElMundo), 0, 1);
/** De lo que un país gasta de un sector, la parte que tiene asegurada por contrato (0 a 1). */
const DE_CONTRATO = Object.entries(productos.bienes).map(
  ([bien, f]) => [bien, f.rama, f.parte] as const,
);
function llegaPorContrato({ comercio }: Pick<EstadoPais, 'comercio'>, rama: Rama): number {
  // (Y lo que saca el Estado de su reserva.)
  const suelta = comercio?.almacen?.suelta as Partial<Record<string, { cubre: number }>>;
  if (!comercio?.cubre && !suelta) return 0;
  const cubre = (comercio?.cubre ?? {}) as Partial<Record<string, number>>;
  return DE_CONTRATO.reduce(
    (n, [bien, de, parte]) =>
      de === rama
        ? n + C.cubre * parte * Math.min(1, (cubre[bien] ?? 0) + (suelta?.[bien]?.cubre ?? 0))
        : n,
    0,
  );
}
/** Lo que deja de producir cada sector porque le faltan piezas (tanto por uno). */
export function loQueLesFalta(
  mundo: Pick<MundoRamas, 'falta' | 'base'>,
  valores: readonly number[],
  pib: number,
  compran?: Ramas['compran'],
  /** La parte de lo que se gasta que llega por contrato (Fase 57). */
  llega?: (que: Rama) => number,
): number[] {
  if (!mundo.falta.some((n) => n > 0)) return RAMAS.map(() => 0);
  return PIEZAS.map((lista) =>
    entre(
      suma(
        lista.map(([que, parte]) => {
          const falta = mundo.falta[que]!;
          if (!(falta > 0)) return 0;
          const queda = 1 - (llega?.(RAMAS[que]!) ?? 0);
          const cubre = (compran?.[RAMAS[que]!] ? 1 - W.cubre : 1) * queda;
          const depende = dependeDe(valores[que]!, pib, mundo.base[que]!);
          return W.para * falta * cubre * (parte / 0.1) * depende;
        }),
      ),
      0,
      0.35,
    ),
  );
}

// ── Las ayudas ──

/** Lo que se aprovecha una ayuda: de poco (no hay lo que necesita) a mucho. */
const provecho = (nota: number): number => {
  const [desde, hasta] = A.encaja as [number, number];
  const [poco, mucho] = A.saca as [number, number];
  return poco + (mucho - poco) * entre((nota - desde) / (hasta - desde), 0, 1);
};
export interface Encaje {
  /** Lo bien que le va el país, de 0 a 1, y cada cosa que necesita. */
  nota: number;
  tiene: [que: Necesidad, nota: number, pesa: number][];
}
export function encajeDe(pais: string, estado: ConRamas, rama: Rama): Encaje {
  const i = donde(rama);
  const notas = notasDe(estado);
  const materias = materiasDe(valoresDeRamas(pais, estado), estado.economia.pib);
  return {
    nota: notaDeRama(i, notas, materias),
    tiene: NECESITA[i]!.map(([que, pesa]): [Necesidad, number, number] => [
      NECESIDADES[que]!,
      que === SITIO_MATERIAS ? materias[i]! : notas[que]!,
      pesa,
    ]).sort((a, b) => b[2] - a[2]),
  };
}
/** Sobre qué se cuenta una ayuda: lo que produce el sector o, si es muy pequeño, una parte del PIB. */
export const sobreQueSeAyuda = (valor: number, pib: number): number =>
  Math.max(valor, A.minimo * pib);
/** Lo que cuesta (o da) al año un nivel, en dólares de 2010. */
export const costeDeAyuda = (nivel: NivelAyuda, valor: number, pib: number): number =>
  A.coste[NIVELES_AYUDA.indexOf(nivel)]! * (nivel > 0 ? sobreQueSeAyuda(valor, pib) : valor);
/** Hasta dónde llega un sector con un nivel (parte de lo que produciría sin él). */
export function llegaCon(
  rama: Rama,
  nivel: NivelAyuda,
  { nota, valor, pib }: { nota: number; valor: number; pib: number },
): number {
  const cuanto = A.llega[NIVELES_AYUDA.indexOf(nivel)]!;
  if (nivel < 0) return cuanto * (0.5 + 1.1 * FICHAS[rama].seVa);
  const sobre = sobreQueSeAyuda(valor, pib) / Math.max(1, valor);
  return Math.min(A.tope, cuanto * provecho(nota) * sobre);
}
/** Mueve un mes lo que crece un sector por su ayuda; dice si ya no queda nada de ella. */
function moverAyuda(x: AyudaRama, llega: number, nota: number): boolean {
  if (x.nivel > 0 && nota > A.encaja[0]!) {
    const meta = A.arraiga * Math.max(0, x.va) * Math.min(1, provecho(nota));
    x.queda = cinco(x.queda + (meta - x.queda) / A.arraigaEn);
  } else if (x.nivel < 0) x.queda = cinco(x.queda * (1 - 1 / A.arraigaEn));
  const meta = x.nivel === 0 ? x.queda : Math.max(llega, x.nivel > 0 ? x.queda : -0.9);
  x.va = cinco(x.va + (meta - x.va) / A.tarda);
  return x.nivel === 0 && Math.abs(x.va - x.queda) < 5e-4 && Math.abs(x.queda) < 5e-4;
}

// ── El mes ──

/** Lo que se mira de un país cada mes: lo que produce cada sector, lo que le cuesta y lo que tiene. */
export interface DeHoy {
  valores: readonly number[];
  costes: readonly number[];
  notas: readonly number[];
}
export const mirarHoy = (partida: Partida, pais: string, estado: ConRamas): DeHoy => ({
  valores: valoresDeRamas(pais, estado),
  costes: costesCon(preciosDe(partida, estado)),
  notas: notasDe(estado),
});
/** Por qué cambia lo que pesa un sector. */
export const MOTIVOS = [
  'necesita',
  'costes',
  'moneda',
  'demanda',
  'precio',
  'aranceles',
  'mundo',
] as const;
export type Motivo = (typeof MOTIVOS)[number];
/** Lo que empuja a cada sector desde 2010 (logaritmo), por partes y en el orden de MOTIVOS. */
export function empujes(
  partida: Partida,
  estado: ConRamas,
  { valores, costes, notas }: DeHoy,
  anios: number,
): number[][] {
  const mundo = partida.ramas!;
  const { economia, ramas: r } = estado;
  const materias = materiasDe(valores, economia.pib);
  const compra = loQueCompra(estado);
  const real = economia.exterior?.notado ?? 0;
  const gente = economia.confianzaConsumidores / 100 - 1;
  const inversion = Math.log(
    Math.max(0.02, economia.demanda.inversion) /
      Math.max(0.02, economia.demandaReferencia.inversion),
  );
  const petroleo = Math.log(partida.combustibles?.precio.petroleo ?? 1);
  return LISTA.map((f, i) => {
    const mejora = suma(
      NECESITA[i]!.map(([que, parte]) =>
        que === SITIO_MATERIAS
          ? parte * (materias[i]! - (r.base.materias[i] ?? materias[i]!))
          : parte * (notas[que]! - (r.base.notas[que] ?? notas[que]!) - (mundo.notas[que] ?? 0)),
      ),
    );
    const base = r.base.compra[i] ?? 0;
    const estatal = base > 0 ? Math.log(Math.max(0.2, compra[i]! / base)) : 0;
    const medio = mundo.coste[i] ?? 0;
    const precio = i === PETROLEO ? petroleo : i === MINAS ? precioDeLoSuyo(partida, estado) : 0;
    return [
      D.necesita * mejora,
      -(D.coste + D.costeFuera * f.vende) * (costes[i]! - medio) - D.todos * medio,
      -D.moneda * f.vende * real,
      0.6 * (f.gente ?? 0) * gente +
        0.5 * (f.invierten ?? 0) * inversion +
        0.6 * (f.estado ?? 0) * entre(estatal, -1, 1) +
        // (Lo que compran los clientes de fuera: Fase 56.)
        D.clientes * f.vende * (economia.clientes ?? 0) +
        // (Y lo que le piden los contratos con otros países: Fase 57.)
        C.sector * Math.log(1 + Math.max(-0.5, estado.comercio?.pedidos?.[RAMAS[i]!] ?? 0)) +
        // (Lo que no se deja vender fuera se produce menos.)
        Math.log(1 + Math.max(-0.5, estado.comercio?.quedan?.sectores[RAMAS[i]!] ?? 0)) +
        // (Y con más fama en el mundo, más.)
        Math.log(1 + (estado.comercio?.prestigio?.sectores[RAMAS[i]!] ?? 0)) +
        // (Lo que entra de contrabando quita ventas a las fábricas del país: src/sim/aduanas.ts.)
        Math.log(1 + (estado.comercio?.aduanas?.sectores?.[RAMAS[i]!] ?? 0)) +
        // (Las tiendas grandes y las ventas por internet hacen crecer el sector del comercio: src/sim/tiendas.ts.)
        (RAMAS[i] === 'comercio' ? Math.log(1 + (estado.tiendas?.nota?.sector ?? 0) / 100) : 0),
      D.precio * precio,
      // (Las barreras al comercio, propias y ajenas: Fase 57.)
      estado.comercio ? empujeDeBarreras(RAMAS[i]!, f, estado.comercio) : 0,
      (f.crece ?? 0) * anios,
    ];
  });
}
/** El precio de los minerales que saca un país, frente a 2010 (logaritmo). */
function precioDeLoSuyo(partida: Partida, { recursos }: ConRamas): number {
  let vale = 0;
  let valia = 0;
  for (const que of MINERALES) {
    const suyo = valeEn2010(que, recursos?.minas[que]?.saca ?? 0);
    valia += suyo;
    vale += suyo * (partida.minerales?.precio[que] ?? 1);
  }
  return valia > 0 ? Math.log(Math.max(0.1, vale / valia)) : 0;
}
/** Lo que ha cambiado lo que se saca de la tierra frente a su grupo (logaritmo). */
function porLoQueSaca(estado: ConRamas): (number | undefined)[] {
  const { economia, ramas: r } = estado;
  const saca = loQueSaca(estado);
  return MEDIDA.map((que, i) => {
    if (que === undefined) return undefined;
    const base = r.base.saca[que] ?? 0;
    if (!(base > 0)) return 0;
    const g = GRUPO[i]!;
    // (El campo crece también por lo que rinde: la pesca y la madera, no.)
    const crece = economia.sectores[SECTORES[g]!].valor / Math.max(1, r.base.grupos[g] ?? 1);
    const frente = SECTORES[g] === 'agricultura' ? 0.6 * Math.log(Math.max(0.1, crece)) : 0;
    return Math.log(entre(saca[que]! / base, 0.02, 50)) - frente;
  });
}

/** Un mes de los sectores de un país: lo que pesa cada uno, las ayudas y lo que falta. */
export function mesDeRamas(partida: Partida, pais: string, estado: ConRamas, anios: number): DeHoy {
  const { economia, ramas: r } = estado;
  const mundo = partida.ramas!;
  const parados = mundo.parones.filter((p) => p.pais === pais);
  if (parados.length) r.parado = Object.fromEntries(parados.map((p) => [p.rama, p.parte]));
  else delete r.parado;
  const hoy = mirarHoy(partida, pais, estado);
  const { valores } = hoy;
  const empuja = empujes(partida, estado, hoy, anios).map(suma);
  const saca = porLoQueSaca(estado);
  const [min, max] = D.limites as [number, number];
  // Entre los de un grupo se reparte lo que pesa cada uno; entre los grupos, una parte.
  const pesos = SECTORES.map((s) => economia.sectores[s].valor / Math.max(1, economia.pib));
  const giros = DEL_GRUPO.map((lista) => {
    const total = Math.max(1, suma(lista.map((i) => valores[i]!)));
    return suma(lista.map((i) => (valores[i]! / total) * empuja[i]!));
  });
  RAMAS.forEach((_, i) => {
    const meta = entre((saca[i] ?? 0) + empuja[i]!, min, max);
    r.nivel[i] = cinco(r.nivel[i]! + (meta - r.nivel[i]!) / D.tarda);
  });
  const medio = suma(giros.map((n, g) => n * pesos[g]!)) / Math.max(1e-6, suma(pesos));
  const giro = giros.map(
    (n, g) =>
      r.puesto.giro[g]! + (entre(D.reparte * (n - medio), -0.6, 0.6) - r.puesto.giro[g]!) / D.tarda,
  );
  // (Lo que gana un grupo lo pierden los demás: el PIB no cambia por esto.)
  const cambia = giro.map((n, g) => Math.exp(n - r.puesto.giro[g]!));
  const norma = suma(cambia.map((n, g) => n * pesos[g]!)) / Math.max(1e-6, suma(pesos));

  // Lo que falta, y lo que está parado.
  for (const que of Object.keys(r.compran ?? {}) as Rama[]) {
    if (!(mundo.falta[donde(que)]! > 0)) delete r.compran![que];
  }
  if (r.compran && !Object.keys(r.compran).length) delete r.compran;
  const faltan = loQueLesFalta(mundo, valores, economia.pib, r.compran, (que) =>
    llegaPorContrato(estado, que),
  );
  const falta = DEL_GRUPO.map((lista) => {
    const parado = lista.map((i) => r.parado?.[RAMAS[i]!] ?? 0);
    // (Lo que produciría cada uno sin nada parado.)
    const enteros = lista.map((i, k) => valores[i]! / (1 - parado[k]!));
    const total = Math.max(1, suma(enteros));
    const pierde = lista.map((i, k) => parado[k]! + faltan[i]! * (1 - parado[k]!));
    return entre(suma(enteros.map((v, k) => (v / total) * pierde[k]!)), 0, 0.6);
  });
  moverSectores(economia, (s) => {
    const g = SECTORES.indexOf(s);
    return (cambia[g]! / norma) * ((1 - falta[g]!) / (1 - r.puesto.falta[g]!));
  });
  r.puesto.giro = giro.map(cinco);
  r.puesto.falta = falta.map(cinco);
  mesDeAyudas(estado, hoy, costeDePiezas(mundo, estado, valores));
  return hoy;
}
/** Lo que cuesta al año comprar las piezas que faltan (dólares de 2010); si ya no faltan, se deja. */
export function costeDePiezas(
  mundo: Pick<MundoRamas, 'falta' | 'base'>,
  { economia, ramas: r }: Pick<ConRamas, 'economia' | 'ramas'>,
  valores: readonly number[],
  compran = r.compran,
): number {
  if (!compran) return 0;
  const con = loQueLesFalta(mundo, valores, economia.pib, compran);
  const sin = loQueLesFalta(mundo, valores, economia.pib);
  return W.pagan * suma(valores.map((v, i) => v * (sin[i]! - con[i]!)));
}
/** Las ayudas y los impuestos especiales: lo que crecen los sectores y lo que cuestan. */
function mesDeAyudas(estado: ConRamas, { valores, notas }: DeHoy, piezas: number): void {
  const { economia, presupuesto, ramas: r } = estado;
  const planes = suma((r.planes ?? []).map((p) => (p.resultado ? 0 : p.anual)));
  if (
    !r.ayudas &&
    !r.mejoras &&
    !r.gasto &&
    !piezas &&
    !planes &&
    r.puesto.ayuda.every((n) => n === 0)
  )
    return;
  const { pib } = economia;
  let gasto = piezas + planes;
  const materias = materiasDe(valores, pib);
  for (const [clave, x] of Object.entries(r.ayudas ?? {})) {
    const rama = clave as Rama;
    const i = donde(rama);
    const nota = notaDeRama(i, notas, materias);
    // (Se cuenta sobre lo que produciría sin la ayuda.)
    const llega = llegaCon(rama, x.nivel, { nota, valor: valores[i]! / (1 + x.va), pib });
    if (moverAyuda(x, llega, nota)) delete r.ayudas![rama];
    else gasto += costeDeAyuda(x.nivel, valores[i]! / (1 + Math.max(0, x.va)), pib);
  }
  if (r.ayudas && !Object.keys(r.ayudas).length) delete r.ayudas;
  DEL_GRUPO.forEach((lista, g) => {
    const total = Math.max(1, suma(lista.map((i) => valores[i]!)));
    const crece = suma(
      lista.map((i) => {
        const va = r.ayudas?.[RAMAS[i]!]?.va ?? 0;
        const { sube = 0, baja = 0, vuelve = 1, firmas = 0 } = r.mejoras?.[RAMAS[i]!] ?? {};
        if (!va && !sube && !baja && !firmas) return 0;
        const conFirmas = valores[i]! / (1 + va);
        const sinAyuda = conFirmas / (1 + firmas);
        const sinPlan = sinAyuda / (1 + sube);
        // (Al cerrar fábricas de forma ordenada, sus trabajadores pasan a otros sectores.)
        const cerrado = (sinPlan / (1 - baja)) * baja;
        return (
          ((conFirmas * va + sinAyuda * firmas + sinPlan * sube) * A.nueva -
            cerrado * (1 - vuelve)) /
          total
        );
      }),
    );
    const cambio = (1 + crece) / (1 + r.puesto.ayuda[g]!) - 1;
    if (Math.abs(cambio) > 1e-7) instalarEnSector(economia, SECTORES[g]!, cambio, A.empleo);
    r.puesto.ayuda[g] = Math.round(1e7 * crece) / 1e7;
  });
  if (gasto) {
    r.gasto = Math.round(gasto);
    presupuesto.transversales.sectores = gasto * economia.nivelPrecios;
  } else {
    delete r.gasto;
    delete presupuesto.transversales.sectores;
  }
}

/** Lo que pasa cada mes en el mundo: lo que se produce, lo que falta y lo que cuesta. */
export function mesDelMundoDeRamas(
  partida: Partida,
  mirados: ReadonlyMap<string, DeHoy> = new Map(),
): void {
  const mundo = partida.ramas!;
  const total = RAMAS.map(() => 0);
  const coste = RAMAS.map(() => 0);
  const perdido = RAMAS.map(() => 0);
  const notas = NECESIDADES.map(() => 0);
  let pib = 0;
  for (const [id, estado] of Object.entries(partida.paises)) {
    if (!conRamas(estado)) continue;
    const {
      valores: suyos,
      costes,
      notas: ahora,
    } = mirados.get(id) ?? mirarHoy(partida, id, estado);
    suyos.forEach((v, i) => {
      total[i]! += v;
      coste[i]! += v * costes[i]!;
    });
    ahora.forEach(
      (n, k) => (notas[k]! += (n - (estado.ramas.base.notas[k] ?? n)) * estado.economia.pib),
    );
    pib += estado.economia.pib;
  }
  if (!(pib > 0)) return;
  for (const { rama, pais, parte } of mundo.parones) {
    const estado = partida.paises[pais];
    const i = donde(rama);
    if (conRamas(estado) && parte < 1) {
      perdido[i]! += (valoresDeRamas(pais, estado)[i]! * parte) / (1 - parte);
    }
  }
  RAMAS.forEach((_, i) => {
    const hay = total[i]! / pib / Math.max(1e-9, mundo.base[i]!);
    const normal = mundo.lento[i]!;
    const cae = 1 - hay / normal;
    mundo.hay[i] = cinco(hay / normal);
    // (Lo que se ha parado, o lo que ha caído de golpe en todo el mundo.)
    const parado = perdido[i]! / Math.max(1, total[i]! + perdido[i]!);
    const falta = Math.max(parado - W.margen, Math.min(cae, 0.3) - W.cae);
    mundo.falta[i] = SE_ECHA_EN_FALTA[i] ? cinco(entre(falta, 0, 0.6)) : 0;
    // (Lo que falta de repente no pasa a ser lo normal enseguida.)
    mundo.lento[i] = cinco(normal + (hay - normal) / W.normal);
    mundo.coste[i] = cinco(coste[i]! / Math.max(1, total[i]!));
    const [min, max] = W.limites as [number, number];
    const meta = entre(Math.exp(W.pasa * mundo.coste[i]! + W.falta * mundo.falta[i]!), min, max);
    mundo.precio[i] = cuatro(mundo.precio[i]! + (meta - mundo.precio[i]!) / W.tarda);
  });
  mundo.notas = notas.map((n) => cinco((D.crecenLosDemas * n) / pib));
}

/** Pasa un mes de lo que está parado; devuelve lo que vuelve a funcionar. */
export function pasarParones(mundo: MundoRamas): Paron[] {
  const acaban: Paron[] = [];
  mundo.parones = mundo.parones.filter((p) => {
    p.meses -= 1;
    // (Al final, vuelve poco a poco.)
    if (p.meses < 3) p.parte = cuatro(p.parte * 0.6);
    if (p.meses > 0) return true;
    acaban.push(p);
    return false;
  });
  return acaban;
}
/** Un gran productor se para: a veces pasa solo, y a veces por un desastre de este mes. */
export function nuevoParon(partida: Partida, fecha: string, azar: Azar): Paron | null {
  const mundo = partida.ramas!;
  const suerte = azar.siguiente();
  const cual = azar.siguiente();
  const cuanto = azar.siguiente();
  const [poco, mucho] = P.parte as [number, number];
  const [corto, largo] = P.meses as [number, number];
  const parar = (rama: Rama, pais: string, por?: string): Paron | null => {
    if (mundo.parones.some((p) => p.pais === pais || p.rama === rama)) return null;
    const p: Paron = {
      rama,
      pais,
      parte: cuatro(poco + (mucho - poco) * cuanto),
      desde: fecha,
      meses: Math.round(corto + (largo - corto) * cuanto),
      ...(por ? { por } : {}),
    };
    mundo.parones.push(p);
    return p;
  };
  // Quién hace una buena parte de cada cosa.
  const grandes = (solo?: string): { rama: Rama; pais: string; parte: number }[] => {
    const total = RAMAS.map(() => 0);
    const lista: [string, number[]][] = [];
    for (const [id, estado] of Object.entries(partida.paises)) {
      if (!conRamas(estado)) continue;
      const suyos = valoresDeRamas(id, estado);
      suyos.forEach((v, i) => (total[i]! += v));
      if (!solo || id === solo) lista.push([id, suyos]);
    }
    return (P.ramas as Rama[]).flatMap((rama) => {
      const i = donde(rama);
      return lista.flatMap(([pais, suyos]) => {
        const parte = suyos[i]! / Math.max(1, total[i]!);
        return parte >= P.pesa ? [{ rama, pais, parte }] : [];
      });
    });
  };
  for (const [pais, estado] of Object.entries(partida.paises)) {
    const ultimo = estado.historial?.findLast(
      (h) =>
        h.fecha.slice(0, 7) === fecha.slice(0, 7) &&
        h.intensidad >= P.desastre &&
        P.desastres.includes(h.tipo),
    );
    if (!ultimo) continue;
    const suyos = grandes(pais).sort((a, b) => b.parte - a.parte);
    if (suyos[0]) return parar(suyos[0].rama, pais, ultimo.tipo);
  }
  if (suerte >= 1 / P.cada) return null;
  const lista = grandes();
  let queda = cual * suma(lista.map((x) => x.parte));
  const toca = lista.find((x) => (queda -= x.parte) <= 0);
  return toca ? parar(toca.rama, toca.pais) : null;
}

/** Apunta lo que produce cada sector (cada trimestre, en el país del jugador). */
export function apuntarRamas(pais: string, estado: ConRamas, fecha: string): void {
  estado.ramas.serieDesde ??= fecha;
  (estado.ramas.serie ??= []).push(valoresDeRamas(pais, estado).map((v) => Math.round(v / 1e6)));
}
/** Lo que ha cambiado cada sector en un año (tanto por uno), si se sabe. */
export function cambioDeRamas(pais: string, estado: ConRamas): number[] | null {
  const { serie } = estado.ramas;
  const antes = serie && serie.length > 4 ? serie[serie.length - 5]! : serie?.[0];
  if (!antes) return null;
  return valoresDeRamas(pais, estado).map((v, i) => v / 1e6 / Math.max(0.5, antes[i]!) - 1);
}
export { donde as sitioDeRama };
