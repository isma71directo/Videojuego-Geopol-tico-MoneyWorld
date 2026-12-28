/**
 * Los pactos entre países (Fase 59; GDD 6.19): no agresión, defensa mutua, tecnología, energía y extradición. Cada uno da
 * algo mientras dura y obliga a algo; romperlo se recuerda. Aquí están las cuentas; lo que se decide y lo que pasa cada mes,
 * en decidir-pactos.ts. Parámetros en config/pactos-paises.json. Motor puro, sin interfaz.
 */
import { conDatos } from './acontecimientos';
import { contratosDe } from './combustibles';
import { COMBUSTIBLES } from './combustibles-2010';
import config from './config/pactos-paises.json';
import datos from './config/relaciones-2010.json';
import { sumarMeses } from './efectos';
import { escalaDe } from './embajadas';
import { seReconocen, sinRelaciones } from './tension';
import { sancionesEntre } from './libre-comercio';
import type { Partida } from './partida';
import { habitantesDe } from './presupuesto';
import { deQuienDepende, unionAduaneraDe } from './tratados';

const { tecnologia: T, energia: E, extradicion: X } = config;
export type TipoPacto = keyof typeof config.tipos;
export const TIPOS_PACTO = Object.keys(config.tipos) as TipoPacto[];
/** Lo que se ofrece al proponerlo: nada, ayuda o mucha ayuda. */
export type OfertaPacto = 0 | 1 | 2;

export interface Pacto {
  id: string;
  entre: readonly [string, string];
  tipo: TipoPacto;
  desde: string;
  /** En los de energía, lo que ya ahorra cada uno (tanto por uno de lo que produce): se pierde al romperlo. */
  ahorra?: Record<string, number>;
}
/** Un pacto que se está negociando: cuándo contesta el otro y, si acepta, cuándo se vota o se firma. */
export interface TratoPacto {
  id: string;
  con: string;
  tipo: TipoPacto;
  ofrece: OfertaPacto;
  coste: number;
  contesta: string;
  firma?: string;
}
type ConPactos = Pick<Partida, 'pactos'>;
type ConPaises = Pick<Partida, 'paises'>;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

export const pactosDe = ({ pactos }: ConPactos, pais: string): Pacto[] =>
  pactos?.filter((p) => p.entre.includes(pais)) ?? [];
export const elOtro = ({ entre: [a, b] }: Pick<Pacto, 'entre'>, pais: string): string =>
  a === pais ? b : a;
export const pactoEntre = (
  { pactos }: ConPactos,
  a: string,
  b: string,
  tipo: TipoPacto,
): Pacto | undefined =>
  pactos?.find((p) => p.tipo === tipo && p.entre.includes(a) && p.entre.includes(b));

const ALIANZAS = config.defensa.grupos.map(
  (g) => new Set((datos.grupos[g as keyof typeof datos.grupos][1] as string).split(' ')),
);
const NEUTRALES = new Set(config.defensa.neutrales.split(' '));
/** ¿Ya se defienden el uno al otro por una alianza de antes? */
export const yaAliados = (a: string, b: string): boolean =>
  ALIANZAS.some((x) => x.has(a) && x.has(b));
/** Se defienden: por una alianza de antes o por un pacto. */
export const seDefienden = (partida: ConPactos, a: string, b: string): boolean =>
  yaAliados(a, b) || pactoEntre(partida, a, b, 'defensa') !== undefined;

// ── Lo que da cada uno ──

/** Lo que mejora la relación mientras duran. `conflicto`: los puntos malos que vienen de un conflicto. */
export function relacionPorPactos(
  { pactos }: ConPactos,
  a: string,
  b: string,
  conflicto = 0,
): number {
  if (!pactos) return 0;
  let puntos = 0;
  for (const { entre: quienes, tipo } of pactos) {
    if (!quienes.includes(a) || !quienes.includes(b)) continue;
    puntos += puntosDelPacto(tipo, conflicto);
  }
  return puntos;
}
export const puntosDelPacto = (tipo: TipoPacto, conflicto = 0): number =>
  config.tipos[tipo].puntos +
  (tipo === 'noAgresion'
    ? Math.min(config.conflicto.maximo, config.conflicto.parte * Math.max(0, -conflicto))
    : 0);

/** Lo que crece al año un país por lo que aprende del otro. */
export function aprendeDe({ paises }: ConPaises, pais: string, otro: string): number {
  const [suyo, de] = [paises[pais], paises[otro]];
  if (!conDatos(suyo) || !conDatos(de)) return 0;
  const porPersona = (x: typeof suyo): number => x.economia.pib / Math.max(1, habitantesDe(x));
  const rico = porPersona(de) / Math.max(1, porPersona(suyo));
  const tamano = Math.sqrt(Math.min(1, de.economia.pib / T.tamano));
  return T.ano * entre(rico, T.minimo, T.ventaja) * tamano;
}
/** Lo que un país ahorra comprando al otro su petróleo y su gas, y lo que el otro vende de más. */
export function comparteEnergia({ paises }: ConPaises, compra: string, vende: string): number {
  const c = paises[compra]?.energia?.combustibles;
  if (!c) return 0;
  const partes = COMBUSTIBLES.map((que) => contratosDe(c[que], compra, que)[vende] ?? 0);
  const parte = partes.reduce((t, n) => t + n, 0) / partes.length;
  return parte >= E.desde ? parte : 0;
}
export const ahorroDe = (partida: ConPaises, compra: string, vende: string): number =>
  E.ahorra * Math.sqrt(comparteEnergia(partida, compra, vende));
/** Lo que se le vende de más a un país por un pacto de energía (logaritmo). */
export const ventasPorPacto = (partida: ConPactos & ConPaises, de: string, en: string): number =>
  pactoEntre(partida, de, en, 'energia') && comparteEnergia(partida, en, de) > 0 ? E.vende : 0;

const ESCONDEN = new Set(X.esconden.split(' '));
/** Lo que se recupera al año de quienes huyen con dinero (dólares). */
export function loQueRecupera({ paises }: ConPaises, pais: string, otro: string): number {
  const economia = paises[pais]?.economia;
  if (!economia) return 0;
  return X.ano * (ESCONDEN.has(otro) ? X.veces : 1) * economia.pib * economia.nivelPrecios;
}
/** Lo que cuesta un pacto al mes (dólares). */
export const cuestaAlMes = ({ paises }: ConPaises, pais: string, tipo: TipoPacto): number =>
  paises[pais] ? config.tipos[tipo].mes * escalaDe(paises[pais]) : 0;
/** Lo que recibe el otro al proponerle un pacto con ayuda (dólares). */
export function cuestaLaOferta({ paises }: ConPaises, con: string, ofrece: OfertaPacto): number {
  const economia = paises[con]?.economia;
  if (!economia || !ofrece) return 0;
  const [min, max] = config.cuesta.limites as [number, number];
  return entre(config.cuesta.parte[ofrece]! * economia.pib * economia.nivelPrecios, min, max);
}

// ── Lo que se puede pactar ──

export type NoPacto =
  | 'suya'
  | 'territorio'
  | 'noReconocido'
  | 'sinRelaciones'
  | 'ya'
  | 'aliados'
  | 'neutral'
  | 'union'
  | 'sinEnergia'
  | 'negociando'
  | 'sobra'
  | 'pronto'
  | 'muchos'
  | 'sancion'
  | 'dinero'
  | null;
/** Lo que impide un pacto entre dos países, sin contar lo que quieran. */
export function impidePacto(
  partida: Partida,
  a: string,
  b: string,
  tipo: TipoPacto,
): Exclude<NoPacto, 'sobra' | 'negociando' | 'pronto' | 'muchos' | 'dinero'> {
  if (a === b || deQuienDepende(a) === deQuienDepende(b)) return 'suya';
  if (deQuienDepende(b) !== b || !conDatos(partida.paises[b])) return 'territorio';
  if (!seReconocen(partida, a, b)) return 'noReconocido';
  if (sinRelaciones(partida, a, b) && tipo !== 'noAgresion') return 'sinRelaciones';
  if (pactoEntre(partida, a, b, tipo)) return 'ya';
  if ((tipo === 'defensa' || tipo === 'noAgresion') && seDefienden(partida, a, b)) return 'aliados';
  if (tipo === 'defensa' && (NEUTRALES.has(a) || NEUTRALES.has(b))) return 'neutral';
  const union = unionAduaneraDe(partida, a);
  if (tipo !== 'defensa' && union === 'UE' && union === unionAduaneraDe(partida, b)) return 'union';
  if (sancionesEntre(partida, a, b).length) return 'sancion';
  if (
    tipo === 'energia' &&
    comparteEnergia(partida, a, b) === 0 &&
    comparteEnergia(partida, b, a) === 0
  )
    return 'sinEnergia';
  return null;
}
/** La probabilidad de que acepte con esa relación y lo que se le ofrece. */
export function aceptaria(hay: number, tipo: TipoPacto): number {
  const { ancho, limites } = config.acepta;
  const de = 1 / (1 + Math.exp(-(hay - config.tipos[tipo].pide) / ancho));
  return entre(de, limites[0]!, limites[1]!);
}
/** Desde cuándo se puede volver a proponer. */
export const claveSinPacto = (con: string, tipo: TipoPacto): string => `${con} ${tipo}`;
export const hastaCuandoEspera = (fecha: string): string => sumarMeses(fecha, config.espera);
