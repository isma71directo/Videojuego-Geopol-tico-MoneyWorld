/**
 * Cómo se negocia un tratado de libre comercio (Fase 57, tarea f57-t3): se abre con otro país, se habla por capítulos en rondas
 * cada dos meses, y al cerrar el último se firma y lo votan los Parlamentos. Cada parte quiere abrir lo que vende bien y cerrar lo
 * que protege. Lo que se decide está en decidir-tratados.ts. Parámetros en config/tratados.json. Motor puro, sin interfaz.
 */
import { conDatos } from './acontecimientos';
import {
  arancelMedio,
  loQueRecaudan,
  loQueVendePorGrupos,
  medir,
  politicaDe,
  type Grupo,
  type Medicion,
} from './aranceles';
import { conComercio, parteDe, vendiaEn2010, type ConComercio } from './comercio';
import aranceles from './config/aranceles.json';
import config from './config/tratados.json';
import { cabezaDe, opinionDeLa, sectoresEntre } from './decidir-aranceles';
import { pibNominal } from './economia';
import { sumarMeses } from './efectos';
import {
  algoAbierto,
  CAPITULOS,
  hayTratado,
  mapaDe,
  sancionesEntre,
  type Apertura,
  type Capitulo,
  type Capitulos,
  type ConTratados,
  type Tratado,
} from './libre-comercio';
import { preverLey, type PrevisionVoto as PrevisionParlamento } from './parlamento';
import type { EstadoPais, Partida } from './partida';
import { habitantesDe } from './presupuesto';
import { sitioDeRama, valoresDeRamas, conRamas, type Rama } from './ramas';
import { loQueAyuda } from './secretos';
import { aduanaDe, decidePorSuCuenta, esUnionAduanera, paisesDeLaAduana } from './tratados';

const { abrir: A, cede: C, quiere: Q, gusto: G, ley: W } = config;
const E = aranceles.efectos;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const suma = (lista: readonly number[]): number => lista.reduce((n, x) => n + x, 0);
/** Lo que se vendía en 2010 está en millones de dólares. */
const MILLONES = 1e6;

/** Un tratado que se negocia. */
export interface Negociacion {
  id: string;
  /** Quién lo pidió y con quién (países o uniones); si es del jugador, él va siempre delante. */
  entre: [string, string];
  /** Lo que pide cada uno en cada capítulo. */
  pide: Capitulos;
  quiere: Capitulos;
  cerrados: Capitulo[];
  /** Las rondas que van y cuándo es la siguiente. */
  ronda: number;
  proxima: string;
  /** Las ganas de seguir del otro (0 a 100). */
  animo: number;
  /** Lo que gana el otro, de lo que vende fuera (tanto por uno). */
  gana: number;
  /** Lo ha pedido el otro: hasta cuándo espera la respuesta. */
  espera?: string;
  /** Todo cerrado: hasta cuándo se puede firmar. */
  hasta?: string;
}
/** Lo que se pide al Parlamento. */
export interface PideTratado {
  con: string;
  abre: Capitulos;
  /** Lo que gusta (puntos de popularidad), al presentarlo. */
  gusto: number;
}

export const claveDe = (a: string, b: string): string => [a, b].sort().join('|');

// ── Lo que quiere cada uno ──

const rentaDe = (estado: EstadoPais | undefined): number => {
  if (!estado || !conDatos(estado)) return 0;
  const { presupuesto, economia, demografia } = estado;
  return pibNominal(economia) / Math.max(1, habitantesDe({ presupuesto, economia, demografia }));
};
/** Lo que vende una aduana a otra de unos grupos (millones de dólares de 2010). */
function venta(
  partida: Partida,
  vende: (pais: string) => Record<Grupo, number>,
  de: string,
  a: string,
  grupos: readonly Grupo[],
): number {
  const clientes = paisesDeLaAduana(partida, a);
  return suma(
    paisesDeLaAduana(partida, de).map(
      (x) =>
        (vendiaEn2010(x) *
          suma(grupos.map((g) => vende(x)[g])) *
          suma(clientes.map((y) => parteDe(x, y)))) /
        100,
    ),
  );
}
const INDUSTRIA: readonly Grupo[] = ['textil', 'materias', 'quimica', 'vehiculos', 'maquinas'];
const segun = (mio: number, suyo: number): Apertura =>
  mio > Q.mucho * suyo ? 2 : mio < Q.poco * suyo ? 0 : 1;
/** Lo que pide una aduana al negociar con otra: abrir lo que vende bien y cerrar lo que protege. */
export function loQueQuiere(partida: Partida, quien: string, con: string): Capitulos {
  const vende = loQueVendePorGrupos(partida);
  const [mia, suya] = [
    rentaDe(partida.paises[cabezaDe(partida, quien)]),
    rentaDe(partida.paises[cabezaDe(partida, con)]),
  ];
  const rica = mia / Math.max(1, suya);
  const porRenta = (r: number): Apertura => (r >= Q.rico ? 2 : r <= 1 / Q.rico ? 0 : 1);
  // (Quien vende menos industria no la cierra del todo: también la necesita.)
  const industria = segun(
    venta(partida, vende, quien, con, INDUSTRIA),
    venta(partida, vende, con, quien, INDUSTRIA),
  );
  return {
    alimentos: segun(
      venta(partida, vende, quien, con, ['alimentos']),
      venta(partida, vende, con, quien, ['alimentos']),
    ),
    industria: industria || 1,
    servicios: porRenta(rica),
    inversion: porRenta(rica) || 1,
    normas: rica >= 1 ? 2 : porRenta(rica * 1.3),
  };
}
/** Lo que saldría de repartir: en cada capítulo, lo que hay en medio (hacia donde más gana el conjunto). */
export const aMedias = (a: Capitulos, b: Capitulos): Capitulos =>
  Object.fromEntries(CAPITULOS.map((c) => [c, Math.ceil((a[c] + b[c]) / 2)])) as Capitulos;

// ── Lo que se espera ──

/** Los tratados con uno más (o sin él). */
const conOtro = (partida: Partida, a: string, b: string, abre: Capitulos | null): ConTratados => {
  const par = claveDe(a, b);
  const otros = (partida.tratados ?? []).filter((x) => claveDe(...x.entre) !== par);
  const rotos = (partida.rotos ?? []).filter((x) => claveDe(...x.entre) !== par);
  const nuevo: Tratado[] = abre ? [{ entre: [a, b], desde: partida.fecha, abre }] : [];
  const { sanciones, castigos, convenios, organizaciones } = partida;
  return {
    ...{ sanciones, castigos, convenios, organizaciones },
    tratados: [...otros, ...nuevo],
    rotos: abre ? rotos : [...rotos, { entre: [a, b], desde: partida.fecha }],
  };
};
export interface PrevisionTratado {
  /** Lo que se venderá de más al otro y lo que venderá él, al año (dólares corrientes). */
  ventas: number;
  compras: number;
  /** Lo que recaudarán de más o de menos los aranceles al año (dólares corrientes). */
  recauda: number;
  /** Lo que cambian los precios y lo que se produce, con los años (tanto por uno). */
  precios: number;
  produccion: number;
  /** Lo que gana o pierde cada sector (tanto por uno). */
  sectores: { rama: Rama; cambio: number }[];
  /** Los puntos de popularidad. */
  gusto: number;
  /** Lo que gana el otro, de lo que vende fuera (tanto por uno). */
  suyo: number;
}
const cuanto = (
  partida: Partida,
  frenos: (pais: string) => Readonly<Record<string, number>>,
  de: string,
  a: string,
): number =>
  suma(
    paisesDeLaAduana(partida, a).map((x) => {
      const n = frenos(x)[de] ?? 0;
      return n ? (vendiaEn2010(de) * parteDe(de, x) * (Math.exp(n) - 1)) / 100 : 0;
    }),
  );
/** Lo que cambiaría para un país pasar a otros tratados o sanciones con `con`. */
export function preverConLosDemas(
  partida: Partida,
  pais: string,
  con: string,
  otros: ConTratados,
): PrevisionTratado {
  const nada: PrevisionTratado = {
    ventas: 0,
    compras: 0,
    recauda: 0,
    precios: 0,
    produccion: 0,
    sectores: [],
    gusto: 0,
    suyo: 0,
  };
  const estado = partida.paises[pais];
  if (!conComercio(estado) || !estado.presupuesto?.impuestos) return nada;
  const vende = loQueVendePorGrupos(partida);
  const visto = new Map<string, Medicion | null>();
  const mide = (id: string, ahora: boolean): Medicion | null => {
    const k = `${id}-${ahora}`;
    if (!visto.has(k)) {
      const suyo = partida.paises[id];
      visto.set(
        k,
        conComercio(suyo)
          ? medir(
              id,
              suyo,
              {
                ...politicaDe(partida, id, suyo),
                ...(ahora ? { tratos: mapaDe(otros) } : {}),
              },
              vende,
            )
          : null,
      );
    }
    return visto.get(k)!;
  };
  const frenos = (ahora: boolean) => (id: string) => mide(id, ahora)?.frenos ?? {};
  const cambia = (de: string, a: string): number =>
    cuanto(partida, frenos(true), de, a) - cuanto(partida, frenos(false), de, a);
  const suyos = paisesDeLaAduana(partida, con);
  const mios = paisesDeLaAduana(partida, aduanaDe(partida, pais));
  const { economia, comercio: x } = estado;
  const hoy = pibNominal(economia) / Math.max(1, economia.pib);
  const [antes, ahora] = [mide(pais, false)!, mide(pais, true)!];
  const { importaciones } = economia.demandaBase;
  const vendoMas = suma([cambia(pais, con)]);
  // (En una unión, el otro vende en todos sus países.)
  const elOtroVende = suma(suyos.map((de) => suma(mios.map((a) => cambia(de, a)))));
  const aqui = suma(suyos.map((de) => cambia(de, pais)));
  const precios = (E.precios * (ahora.extra - antes.extra) * importaciones) / (1 + importaciones);
  // Los golpes que le dan a lo suyo en el otro país.
  const golpes = { ...x.golpes };
  for (const y of suyos) {
    const parte = parteDe(pais, y) / 100;
    if (!parte) continue;
    const [a, b] = [mide(y, false)?.danos[pais] ?? {}, mide(y, true)?.danos[pais] ?? {}];
    for (const g of new Set([...Object.keys(a), ...Object.keys(b)]) as Set<Grupo>) {
      golpes[g] = (golpes[g] ?? 0) + parte * ((b[g] ?? 0) - (a[g] ?? 0));
    }
  }
  const sectores = sectoresEntre(
    { ...x, barreras: antes.barreras },
    { ...x, barreras: ahora.barreras, golpes },
  );
  const deFuera =
    (0.25 * MILLONES * vendoMas) / Math.max(1, economia.pib) +
    -E.lastre * (ahora.total - antes.total) * Math.min(0.8, importaciones) +
    config.efectos.inversion * (ahora.invierte - antes.invierte) * Math.min(0.8, importaciones);
  const pesan = conRamas(estado) ? valoresDeRamas(pais, estado) : [];
  const pierden = suma(
    sectores.map(({ rama, cambio }) =>
      cambio < 0 ? (cambio * (pesan[sitioDeRama(rama)] ?? 0)) / Math.max(1, economia.pib) : 0,
    ),
  );
  const compra = pibNominal(economia) * economia.demanda.importaciones;
  const cabeza = suma(suyos.map(vendiaEn2010));
  return {
    ventas: MILLONES * vendoMas * hoy,
    compras: MILLONES * aqui * hoy,
    recauda: (ahora.recauda - antes.recauda) * compra,
    precios,
    produccion: deFuera,
    sectores,
    gusto:
      Math.round(
        10 *
          entre(
            G.produce * 100 * deFuera - G.precios * 100 * precios + G.pierden * 100 * pierden,
            -G.limite,
            G.limite,
          ),
      ) / 10,
    suyo: elOtroVende / Math.max(1, cabeza),
  };
}
/** Lo que se espera de un tratado con otro (null: de romper el que hay). */
export function preverTratado(
  partida: Partida,
  pais: string,
  con: string,
  abre: Capitulos | null,
): PrevisionTratado {
  const p = preverConLosDemas(
    partida,
    pais,
    con,
    conOtro(partida, aduanaDe(partida, pais), con, abre),
  );
  if (!abre) return { ...p, gusto: p.gusto + config.romper.popularidad };
  // (Aceptar las normas del otro molesta a una parte.)
  const gusto = algoAbierto(abre) ? G.base + p.gusto - G.normas * abre.normas : 0;
  return { ...p, gusto: Math.round(10 * entre(gusto, -G.limite, G.limite)) / 10 };
}
/** Lo que se prevé que vote el Parlamento. Null si no hay. */
export const preverVotoTratado = (
  estado: EstadoPais,
  { gusto }: PideTratado,
  { campana = 0 }: { campana?: number } = {},
): PrevisionParlamento | null =>
  conDatos(estado)
    ? preverLey(
        estado,
        [
          { factor: 'medida', valor: W.base + W.porPopularidad * gusto },
          ...(campana ? [{ factor: 'campana' as const, valor: campana }] : []),
        ],
        gusto,
      )
    : null;

// ── Abrir una negociación ──

export type NoAbrir = 'mismo' | 'depende' | 'tratado' | 'ya' | 'muchas' | 'pronto' | 'sancion';
/** Lo que impide negociar con alguien; null si se puede. */
export function impideAbrir(partida: Partida, pais: string, con: string): NoAbrir | null {
  const mia = aduanaDe(partida, pais);
  if (
    con === mia ||
    aduanaDe(partida, con) !== con ||
    !conComercio(partida.paises[cabezaDe(partida, con)])
  )
    return 'mismo';
  if (!decidePorSuCuenta(con) || !decidePorSuCuenta(mia)) return 'depende';
  if (hayTratado(partida, mia, con)) return 'tratado';
  const suyas = (partida.negociaciones ?? []).filter((n) => n.entre.includes(mia));
  if (suyas.some((n) => n.entre.includes(con))) return 'ya';
  if (suyas.length >= A.alaVez) return 'muchas';
  const cuando = partida.sinTrato?.[claveDe(mia, con)];
  if (cuando && cuando > partida.fecha) return 'pronto';
  if (
    paisesDeLaAduana(partida, mia).some((a) =>
      paisesDeLaAduana(partida, con).some((b) => sancionesEntre(partida, a, b).length > 0),
    )
  ) {
    return 'sancion';
  }
  return null;
}
/** La probabilidad de que otro acepte sentarse a negociar. */
export const probabilidadDeAbrir = (
  partida: Partida,
  pais: string,
  con: string,
  suyo: number,
): number =>
  entre(
    A.base + A.gana * suyo + A.opinion * (opinionDeLa(partida, con, aduanaDe(partida, pais)) - 50),
    A.minimo,
    A.maximo,
  );
/** Con quién conviene más negociar: por lo que se comercia y lo que pagan ahora los productos. */
export function conQuienTratar(partida: Partida, pais: string, cuantos = 6): string[] {
  const mia = aduanaDe(partida, pais);
  const vende = loQueVendePorGrupos(partida);
  const TODOS: readonly Grupo[] = ['alimentos', ...INDUSTRIA];
  const vistas = new Set<string>();
  const notas: { con: string; nota: number }[] = [];
  for (const id of Object.keys(partida.paises)) {
    const con = aduanaDe(partida, id);
    if (vistas.has(con)) continue;
    vistas.add(con);
    const no = impideAbrir(partida, pais, con);
    if (no && no !== 'muchas') continue;
    const cabeza = partida.paises[cabezaDe(partida, con)]!;
    const paga = 0.02 + arancelMedio(cabeza) / 100;
    const opina = opinionDeLa(partida, con, mia);
    if (opina < A.opinionMinima) continue;
    notas.push({
      con,
      nota:
        (0.4 + (1.2 * opina) / 100) *
        (venta(partida, vende, mia, con, TODOS) * paga +
          0.6 *
            venta(partida, vende, con, mia, TODOS) *
            (0.02 + arancelMedio(partida.paises[pais]!) / 100)),
    });
  }
  return notas
    .sort((a, b) => b.nota - a.nota)
    .slice(0, cuantos)
    .map(({ con }) => con);
}
/** Abre la mesa: cada uno dice lo que quiere. */
export function abrirMesa(
  partida: Partida,
  id: string,
  mia: string,
  con: string,
  animo = config.rondas.animo,
): Negociacion {
  const pide = loQueQuiere(partida, mia, con);
  const quiere = loQueQuiere(partida, con, mia);
  const pais = cabezaDe(partida, mia);
  const { suyo } = preverTratado(partida, pais, con, aMedias(pide, quiere));
  const n: Negociacion = {
    id,
    entre: [mia, con],
    pide,
    quiere,
    cerrados: [],
    ronda: 0,
    proxima: sumarMeses(partida.fecha, config.rondas.meses),
    animo,
    gana: Math.round(1e4 * suyo) / 1e4,
  };
  partida.negociaciones = [...(partida.negociaciones ?? []), n];
  return n;
}
/** Lo que le importa a cada uno un capítulo: lo que quiere cerrar o abrir del todo, más. */
const importa = (quiere: Apertura): number => (quiere === 1 ? 0 : quiere === 0 ? 1 : 0.5);
/** La probabilidad de que `quien` se acerque en un capítulo en la ronda siguiente. */
export function probabilidadDeCeder(
  partida: Partida,
  n: Negociacion,
  capitulo: Capitulo,
  quien: 0 | 1 = 1,
): number {
  const [suyo, otro] = quien === 1 ? [n.quiere, n.pide] : [n.pide, n.quiere];
  const lejos = Math.abs(suyo[capitulo] - otro[capitulo]);
  if (!lejos) return 1;
  return entre(
    C.base +
      C.gana * n.gana +
      C.opinion * (opinionDeLa(partida, n.entre[quien], n.entre[1 - quien]!) - 50) +
      loQueAyuda(partida, n.entre[1 - quien]!, n.entre[quien], 'tratado') -
      C.importa * importa(suyo[capitulo]) -
      C.lejos * (lejos - 1),
    C.minimo,
    C.maximo,
  );
}
export const estaCerrado = (n: Negociacion): boolean => n.cerrados.length === CAPITULOS.length;
/** ¿Es una unión la que negocia por el país? */
export const negociaLaUnion = (partida: Partida, pais: string): boolean =>
  esUnionAduanera(aduanaDe(partida, pais));
/** Lo que recaudan hoy los aranceles de un país (dólares corrientes): para comparar. */
export const recaudaHoy = (estado: ConComercio): number => loQueRecaudan(estado);
