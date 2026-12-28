/**
 * Lo que atrae o aleja a las empresas de un país (Fase 55): lo que pagan en impuestos y en sueldos, la energía, la
 * formación, las comunicaciones, el tamaño del mercado, el orden, la confianza y el trato. De 0 a 100; 50, un país normal.
 * Lo que cambia desde 2010 acaba moviendo a todas las empresas (src/sim/efectos-impuestos.ts) y decide si vienen de fuera o
 * se van (src/sim/decidir-inversores.ts). Parámetros en config/inversores.json. Motor puro, sin interfaz.
 */
import config from './config/inversores.json';
import { pesoDeLosImpuestos } from './efectos-impuestos';
import { atraePorImagen } from './imagen';
import type { Partida } from './partida';
import { notasDe, NECESIDADES, type ConRamas, type Necesidad } from './ramas';

export const FACTORES_ATRACTIVO = [
  'impuestos',
  'sueldos',
  'energia',
  'formacion',
  'comunicaciones',
  'mercado',
  'orden',
  'confianza',
  'trato',
  'imagen',
] as const;
export type FactorAtractivo = (typeof FACTORES_ATRACTIVO)[number];

const A = config.atractivo;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const SITIO = Object.fromEntries(NECESIDADES.map((n, i) => [n, i])) as Record<Necesidad, number>;
/** Los puntos (de 0 a 100) que vale cada décima de nota. */
const POR_NOTA = 100 / A.ancho;

/** La nota de cada cosa, de 0 (aleja) a 1 (atrae). El trato va aparte, en puntos. */
export function notasDelAtractivo(estado: ConRamas): Record<keyof typeof A.peso, number> {
  const n = notasDe(estado);
  const { impuestos, efectos } = estado.presupuesto;
  const [medio, forma] = A.impuestos as [number, number];
  const pagan = Math.max(0, pesoDeLosImpuestos(impuestos).empresas);
  return {
    impuestos: 1 / (1 + (pagan / medio) ** forma),
    sueldos: entre(n[SITIO.sueldos]! - A.costeLaboral * (efectos?.costeLaboral ?? 0), 0, 1),
    energia: n[SITIO.luz]!,
    formacion: 0.5 * n[SITIO.estudios]! + 0.5 * n[SITIO.oficio]!,
    comunicaciones: 0.6 * n[SITIO.transporte]! + 0.4 * n[SITIO.red]!,
    mercado: n[SITIO.mercado]!,
    orden: n[SITIO.orden]!,
    confianza: n[SITIO.confianza]!,
  };
}
/** Los puntos que quita haber echado mano a empresas sin pagar y cerrar sectores a los de fuera. */
export function puntosDelTrato(estado: ConRamas): number {
  const conflictos = estado.empresas?.lista.filter((e) => e.conflicto).length ?? 0;
  const cerrados = Object.keys(estado.inversores?.protege ?? {}).length;
  return -A.conflicto * Math.min(4, conflictos) - A.protege * cerrados;
}
/** Lo que suma o resta cada cosa frente a un país normal, en puntos (de 0 a 100). */
export function puntosDelAtractivo(estado: ConRamas): Record<FactorAtractivo, number> {
  const notas = notasDelAtractivo(estado);
  const puntos = { trato: puntosDelTrato(estado), imagen: atraePorImagen(estado) } as Record<
    FactorAtractivo,
    number
  >;
  for (const [f, pesa] of Object.entries(A.peso) as [keyof typeof A.peso, number][]) {
    puntos[f] = pesa * (notas[f] - A.centro) * POR_NOTA;
  }
  return puntos;
}
const [MINIMO, MAXIMO] = A.limites as [number, number];
export function atractivoDe(estado: ConRamas, puntos = puntosDelAtractivo(estado)): number {
  const total = FACTORES_ATRACTIVO.reduce((n, f) => n + puntos[f], 50);
  return Math.round(10 * entre(total, MINIMO, MAXIMO)) / 10;
}
/** Lo mismo, sin contar los impuestos. */
export const sinImpuestos = (estado: ConRamas, puntos = puntosDelAtractivo(estado)): number =>
  FACTORES_ATRACTIVO.reduce((n, f) => n + (f === 'impuestos' ? 0 : puntos[f]), 50);

/** Lo que mueve a las empresas, a la larga, lo que ha cambiado desde 2010 sin contar los impuestos (tanto por uno). */
export function porElEntorno(hoy: number, base: number): number {
  const E = config.entorno;
  const cambia = hoy - base;
  const cuenta = Math.sign(cambia) * Math.max(0, Math.abs(cambia) - E.tolerancia);
  const [min, max] = E.maximo as [number, number];
  return entre(cuenta * (cuenta < 0 ? E.seVa : E.llega), min, max);
}
/** Lo que invierten al año en el país las empresas de fuera (dólares de 2010). */
export const dineroQueLlega = (estado: ConRamas, atractivo: number): number =>
  config.dinero.base *
  Math.exp((atractivo - 50) / config.dinero.por) *
  estado.economia.pib *
  entre(estado.economia.confianzaEmpresas / 100, 0.4, 1.4);

/** Los demás países, del que más atrae al que menos. */
export const ordenDelMundo = (partida: Pick<Partida, 'paises'>): [pais: string, nota: number][] =>
  Object.entries(partida.paises)
    .flatMap(([id, e]): [string, number][] => (e.inversores ? [[id, e.inversores.atractivo]] : []))
    .sort((a, b) => b[1] - a[1]);
