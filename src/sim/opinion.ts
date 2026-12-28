/**
 * La opinión pública (Fase 64): lo que preocupa a la población, la popularidad del líder y la nota de los
 * ministros.
 *
 * - Preocupa más lo que va mal, lo que empeora, lo que sale en las noticias y aquello de lo que habla el Gobierno.
 * - Lo que más preocupa pesa más en lo contentos que están los grupos sociales (src/sim/grupos.ts): arreglarlo da
 *   más, y descuidarlo quita más.
 * - El líder gusta más o menos que su Gobierno, y tira de él. Los ministros mal valorados quitan popularidad.
 *
 * Solo cuenta lo que cambia desde 2010. Motor puro, sin interfaz; parámetros en src/sim/config/opinion.json.
 */
import { conDatos, type PaisConDatos } from './acontecimientos';
import config from './config/opinion.json';
import { GRUPOS_SOCIALES, IMPORTA, pesosDe, type Grupo, type GruposPais } from './grupos';
import { semilla } from './infraestructuras';
import { pesoDe, vacante, type Gabinete } from './ministros';
import type { Sistema } from './motor';
import type { EstadoPais, Partida } from './partida';
import {
  DE_QUE_VA,
  LUGAR_DE,
  notaDePreocupacion,
  PREOCUPACION,
  PREOCUPACIONES,
  type Preocupacion,
} from './preocupaciones';
import { MINISTERIOS, type Ministerio } from './presupuesto';
import { notasDeLosTemas, TEMAS, type Tema } from './temas-sociales';

const { atencion: A, pesa: W, noticias: N, lider: L, ministros: M } = config;

export type ModoHablar = keyof typeof config.hablar.modos;
/** Lo que se ha dicho de un tema: se habla más o menos de él, hasta que se olvida. */
export interface Foco {
  sobre: Preocupacion;
  como: ModoHablar;
  /** 1: se habla de ello el doble; negativo, menos. */
  puntos: number;
  fecha: string;
  hasta: string;
}
export interface DiscursoPendiente {
  id: string;
  sobre: Preocupacion;
  como: ModoHablar;
  desde: string;
}
export interface OpinionPais {
  /** La parte de la población que nombra cada preocupación, en tanto por uno (orden de PREOCUPACIONES). */
  nombran: number[];
  /** La de 2010 (o la del principio). */
  base: number[];
  /** Lo que pesa cada una frente a 2010 (1: igual). */
  pesan: number[];
  /** Lo que calientan las noticias cada tema. */
  noticias?: Partial<Record<Preocupacion, number>>;
  focos?: Foco[];
  /** La popularidad del líder, su carisma y lo que se ha notado ya en la del Gobierno. */
  lider: number;
  carisma: number;
  notadaLider?: number;
  /** La nota media de los ministros al principio, y lo que se ha notado ya. */
  baseMinistros: number;
  notadaMinistros?: number;
  /** El discurso que está en la agenda y cuándo fue el último. */
  discurso?: DiscursoPendiente;
  ultimo?: string;
  /** En el país del jugador, cómo ha estado al final de cada mes. */
  serie?: { nombran: number[][]; gobierno: number[]; lider: number[] };
}
export type ConOpinion = PaisConDatos & { grupos: GruposPais; opinion: OpinionPais };
export const conOpinion = (estado: EstadoPais | undefined): estado is ConOpinion =>
  conDatos(estado) && Boolean(estado.grupos) && Boolean(estado.opinion);

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const redondo = (n: number, por = 10): number => Math.round(n * por) / por + 0;
const LUGAR = Object.fromEntries(TEMAS.map((t, i) => [t, i])) as Record<Tema, number>;

// ── Lo que preocupa ──

/** Lo que se habla de más (o de menos) de algo: las noticias y lo que ha dicho el Gobierno. */
export function seHablaDe(
  { noticias, focos = [] }: Pick<OpinionPais, 'noticias' | 'focos'>,
  sobre: Preocupacion,
  hoy: string,
): number {
  let suma = noticias?.[sobre] ?? 0;
  for (const x of focos) {
    if (x.sobre !== sobre || hoy >= x.hasta) continue;
    suma +=
      (x.puntos * (Date.parse(x.hasta) - Date.parse(hoy))) /
      (Date.parse(x.hasta) - Date.parse(x.fecha));
  }
  return Math.max(-0.85, suma);
}

/** Cuánto le preocupa a un grupo cada cosa (suma 1), en el orden de PREOCUPACIONES. */
function preocupaAlGrupo(
  grupo: Grupo,
  notas: readonly number[],
  normal: readonly number[],
  habla: readonly number[],
): number[] {
  const lista = PREOCUPACIONES.map(() => 0);
  for (const [tema, peso] of IMPORTA[grupo]) {
    const i = LUGAR[tema];
    const signo = Math.sign(peso);
    const nota = signo * notas[i]!;
    const cambia = signo * (notas[i]! - (normal[i] ?? notas[i]!));
    const urge = entre(
      Math.exp(-nota / A.porNota - cambia / A.porCambio),
      A.limites[0]!,
      A.limites[1]!,
    );
    const p = DE_QUE_VA[tema];
    const donde = LUGAR_DE[p];
    lista[donde]! += Math.abs(peso) * PREOCUPACION[p].nombra * urge * (1 + habla[donde]!);
  }
  const total = lista.reduce((a, b) => a + b, 0) || 1;
  return lista.map((n) => n / total);
}
/** De cuánto pesa a cuántos lo nombran, si cada persona nombra varias cosas. */
const loNombran = (parte: number): number => 1 - (1 - parte) ** A.respuestas;

/** Quién nombra cada preocupación hoy: la población entera y cada grupo. */
export function quienLoNombra(
  estado: PaisConDatos & { grupos: GruposPais; opinion?: OpinionPais },
  pais: string,
  fecha: string,
): { todos: number[]; grupos: Record<Grupo, number[]>; notas: number[] } {
  const { grupos } = estado;
  const notas = notasDeLosTemas(estado, grupos.base, pais, fecha);
  const habla = PREOCUPACIONES.map((p) => seHablaDe(estado.opinion ?? {}, p, fecha));
  const pesos = pesosDe(estado, pais);
  const todos = PREOCUPACIONES.map(() => 0);
  const suyos = {} as Record<Grupo, number[]>;
  const propias = GRUPOS_SOCIALES.map((g) => preocupaAlGrupo(g, notas, grupos.normal, habla));
  // (Lo que preocupa a los demás también se nombra: lo de siempre en las noticias y en las conversaciones.)
  const comun = PREOCUPACIONES.map((_, i) =>
    propias.reduce((t, lista, j) => t + lista[i]! * pesos[GRUPOS_SOCIALES[j]!], 0),
  );
  const junto = comun.map((n) => n ** A.seContagia);
  const total = junto.reduce((a, b) => a + b, 0) || 1;
  GRUPOS_SOCIALES.forEach((g, j) => {
    const lista = propias[j]!.map((n, i) =>
      loNombran((1 - A.comun) * n + (A.comun * junto[i]!) / total),
    );
    suyos[g] = lista;
    lista.forEach((n, i) => (todos[i]! += n * pesos[g]));
  });
  return { todos, grupos: suyos, notas };
}
/** Lo que pesa cada cosa frente a 2010, según cuántos la nombran. */
export const loQuePesan = (nombran: readonly number[], base: readonly number[]): number[] =>
  nombran.map((n, i) =>
    redondo(
      entre((n / Math.max(0.002, base[i]!)) ** W.exponente, W.limites[0]!, W.limites[1]!),
      1000,
    ),
  );

/** Lo que ha salido en las noticias desde una fecha, por tema. */
function calentar(estado: ConOpinion, desde: string): void {
  const { opinion } = estado;
  const noticias: Partial<Record<Preocupacion, number>> = {};
  for (const [p, n] of Object.entries(opinion.noticias ?? {}) as [Preocupacion, number][]) {
    const queda = redondo(n * (1 - N.olvido), 1000);
    if (queda >= 0.02) noticias[p] = queda;
  }
  for (const { tipo, fecha, intensidad } of estado.historial ?? []) {
    if (fecha < desde) continue;
    const p = (N.tipos as Record<string, Preocupacion>)[tipo];
    if (p)
      noticias[p] = Math.min(N.maximo, redondo((noticias[p] ?? 0) + N.porGrado * intensidad, 1000));
  }
  if (Object.keys(noticias).length > 0) opinion.noticias = noticias;
  else delete opinion.noticias;
}

// ── Los ministros ──

/** La nota de un ministro, de 0 a 10. */
export const notaDe = ({ imagen }: { imagen: number }): number => redondo(imagen / 10);
/** Lo que cuenta cada ministro en la opinión: según su ministerio y lo que preocupa lo que lleva. */
export function pesaElMinistro({ pesan }: Pick<OpinionPais, 'pesan'>, m: Ministerio): number {
  const suyas = PREOCUPACIONES.filter((p) => PREOCUPACION[p].ministerio === m);
  const atencion = suyas.length ? Math.max(...suyas.map((p) => pesan[LUGAR_DE[p]]!)) : 1;
  return pesoDe(m) * atencion;
}
/** La nota media del Gobierno: cuentan más los que llevan lo que más preocupa. */
export function notaDelGobierno(
  gabinete: Gabinete | undefined,
  opinion: Pick<OpinionPais, 'pesan'>,
): number {
  if (!gabinete) return 5;
  let [suma, total] = [0, 0];
  for (const m of MINISTERIOS) {
    const ministro = gabinete.ministros[m];
    if (!ministro || vacante(ministro)) continue;
    const peso = pesaElMinistro(opinion, m);
    suma += peso * (ministro.imagen / 10);
    total += peso;
  }
  return total ? suma / total : 5;
}

/** Cada ministro gana o pierde imagen según cómo va lo que lleva, y más si es de lo que se habla. */
function juzgarMinistros(
  { gabinete, grupos, opinion }: ConOpinion,
  notas: readonly number[],
): void {
  if (!gabinete) return;
  for (const p of PREOCUPACIONES) {
    const ministro = gabinete.ministros[PREOCUPACION[p].ministerio];
    if (!ministro || vacante(ministro)) continue;
    const cambia = notaDePreocupacion(notas, p) - notaDePreocupacion(grupos.normal, p);
    const puntos = M.porNota * cambia * opinion.pesan[LUGAR_DE[p]]! * opinion.nombran[LUGAR_DE[p]]!;
    ministro.imagen = entre(ministro.imagen + entre(puntos, -M.imagenAlMes, M.imagenAlMes), 0, 100);
  }
}

// ── Empezar y avanzar ──

/** Da a un país su opinión pública, como está en 2010 (o al empezar a contar). */
export function estrenarOpinion(estado: EstadoPais, pais: string, fecha: string): void {
  if (!conDatos(estado) || !estado.grupos || estado.opinion) return;
  const nombran = quienLoNombra(
    estado as PaisConDatos & { grupos: GruposPais },
    pais,
    fecha,
  ).todos.map((n) => redondo(n, 1000));
  const pesan = nombran.map(() => 1);
  // (Cada líder tiene su carisma: siempre el mismo en cada país.)
  const carisma = redondo((((semilla(`carisma ${pais}`) % 201) - 100) / 100) * L.carisma);
  estado.opinion = {
    ...{ nombran, base: [...nombran], pesan, carisma },
    lider: redondo(entre(estado.popularidad + carisma, 1, 99)),
    baseMinistros: redondo(notaDelGobierno(estado.gabinete, { pesan }), 100),
  };
}
export function ponerOpinion(partida: Partida): void {
  for (const [pais, estado] of Object.entries(partida.paises))
    estrenarOpinion(estado, pais, partida.fecha);
}

/** Un mes de la opinión de un país. */
export function avanzarOpinion(
  estado: ConOpinion,
  pais: string,
  fecha: string,
  desde: string,
): void {
  const { opinion } = estado;
  calentar(estado, desde);
  if (opinion.focos) {
    opinion.focos = opinion.focos.filter((x) => x.hasta > fecha);
    if (opinion.focos.length === 0) delete opinion.focos;
  }
  const { todos, notas } = quienLoNombra(estado, pais, fecha);
  opinion.nombran = opinion.nombran.map((n, i) => redondo(n + A.ritmo * (todos[i]! - n), 1000));
  opinion.pesan = loQuePesan(opinion.nombran, opinion.base);
  // El líder: vuelve poco a poco a lo que gusta su Gobierno, más su carisma; y tira de él.
  const { lider, carisma } = opinion;
  opinion.lider = redondo(
    entre(lider + L.ritmo * (entre(estado.popularidad + carisma, 0, 100) - lider), 0, 100),
    100,
  );
  const tira = entre(L.tira * (opinion.lider - estado.popularidad - carisma), -L.maxima, L.maxima);
  const delLider = L.alMes * (tira - (opinion.notadaLider ?? 0));
  opinion.notadaLider = redondo((opinion.notadaLider ?? 0) + delLider, 1000);
  juzgarMinistros(estado, notas);
  const media = notaDelGobierno(estado.gabinete, opinion);
  const suyo = entre(M.porPunto * (media - opinion.baseMinistros), -M.maxima, M.maxima);
  const deMinistros = M.alMes * (suyo - (opinion.notadaMinistros ?? 0));
  opinion.notadaMinistros = redondo((opinion.notadaMinistros ?? 0) + deMinistros, 1000);
  estado.popularidad = entre(estado.popularidad + delLider + deMinistros, 0, 100);
}

/** Guarda cómo está este mes, para los gráficos del jugador. */
function apuntarOpinion({ opinion, popularidad }: ConOpinion): void {
  const antes = opinion.serie ?? { nombran: [opinion.base], gobierno: [], lider: [] };
  const meses = config.mesesSerie;
  opinion.serie = {
    nombran: [...antes.nombran, opinion.nombran].slice(-meses),
    gobierno: [...antes.gobierno, redondo(popularidad)].slice(-meses),
    lider: [...antes.lider, redondo(opinion.lider)].slice(-meses),
  };
}

/** Sistema de la opinión pública: cada mes, antes de los grupos sociales. */
export const sistemaOpinion: Sistema = (pasos, partida) => {
  for (const paso of pasos) {
    if (paso.ritmo !== 'mensual') continue;
    const [a, m] = paso.fecha.split('-').map(Number) as [number, number];
    const desde = m === 1 ? `${a - 1}-12-01` : `${a}-${String(m - 1).padStart(2, '0')}-01`;
    for (const [pais, estado] of Object.entries(partida.paises)) {
      if (!conDatos(estado) || !estado.grupos) continue;
      if (!estado.opinion) estrenarOpinion(estado, pais, paso.fecha);
      else avanzarOpinion(estado as ConOpinion, pais, paso.fecha, desde);
      if (pais === partida.jugador.paisId) apuntarOpinion(estado as ConOpinion);
    }
  }
};
