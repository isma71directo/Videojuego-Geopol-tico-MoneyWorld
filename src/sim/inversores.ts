/**
 * Lo que tiene un país de la inversión de otros (Fase 55): lo que atrae, la empresa de fuera que busca dónde abrir, la campaña
 * para encontrarlas, los sectores cerrados a los de fuera y las empresas que se quieren fusionar o comprar. Lo que se decide y
 * lo que pasa cada mes está en src/sim/decidir-inversores.ts. Motor puro, sin interfaz.
 */
import { atractivoDe, porElEntorno, puntosDelAtractivo, sinImpuestos } from './atractivo';
import config from './config/inversores.json';
import type { Empresa } from './empresas';
import type { FactorAtractivo } from './atractivo';
import type { EstadoPais, Partida } from './partida';
import { conRamas, type ConRamas, type Rama } from './ramas';

export const OFERTAS = ['nada', 'suelo', 'impuestos', 'dinero'] as const;
export type Oferta = (typeof OFERTAS)[number];
export const RESPUESTAS_OPERACION = ['autorizar', 'condiciones', 'bloquear'] as const;
export type RespuestaOperacion = (typeof RESPUESTAS_OPERACION)[number];

/** Una empresa de otro país que busca dónde abrir. */
export interface Proyecto {
  /** De qué país es y cómo se llama. */
  de: string;
  nombre: string;
  forma: number;
  rama: Rama;
  region: string;
  desde: string;
  hasta: string;
  /** Lo que producirá e invertirá (dólares de 2010). */
  produce: number;
  invierte: number;
  /** Los países con los que compara, con su nota para ella, y lo que más le importa. */
  rivales: [pais: string, nota: number][];
  importa: Exclude<Oferta, 'nada'>;
  /** Llega por la campaña. */
  buscada?: true;
  oferta?: Oferta;
}
export interface Campana {
  rama: Rama;
  region: string;
  desde: string;
  hasta: string;
  /** Las empresas que ha traído a mirar. */
  llegan?: number;
}
/** Dos empresas del país que se fusionan, o una de fuera que compra una del país. */
export interface Operacion {
  clase: 'fusion' | 'deFuera';
  /** La que se vende (en una fusión, la más pequeña) y la que la compra. */
  vendida: string;
  compra?: string;
  de?: string;
  nombre?: string;
  forma?: number;
  desde: string;
  hasta: string;
}
export interface Inversores {
  /** De 0 a 100, lo que atrae el país a las empresas; y lo que atraía en 2010, con impuestos y sin ellos. */
  atractivo: number;
  base: number;
  baseSin: number;
  /** Lo que atrae hoy sin contar los impuestos, si ha cambiado. */
  sin?: number;
  /** Los sectores cerrados a los de fuera, y desde cuándo. */
  protege?: Partial<Record<Rama, string>>;
  /** Cuándo se quitó el cierre de un sector. */
  abierto?: Partial<Record<Rama, string>>;
  proyecto?: Proyecto;
  campana?: Campana;
  operacion?: Operacion;
  /** Cuándo acabaron el último proyecto, la última campaña y la última operación. */
  ultimo?: { proyecto?: string; campana?: string; operacion?: string };
  /** El atractivo de cada trimestre (solo en el país del jugador). */
  serie?: number[];
}
export type ConInversores = ConRamas & { inversores: Inversores };
export const conInversores = (estado: EstadoPais | undefined): estado is ConInversores =>
  conRamas(estado) && !!estado.inversores;

const decimas = (n: number): number => Math.round(10 * n) / 10;

/** Pone lo que atraen en 2010 los países que no lo tienen. */
export function ponerInversores(partida: Partida): void {
  for (const [id, estado] of Object.entries(partida.paises)) {
    if (estado.inversores || !conRamas(estado)) continue;
    const puntos = puntosDelAtractivo(estado);
    const base = atractivoDe(estado, puntos);
    estado.inversores = {
      atractivo: base,
      base,
      baseSin: decimas(sinImpuestos(estado, puntos)),
      ...(id === partida.jugador.paisId ? { serie: [base] } : {}),
    };
  }
}
/** Un trimestre: lo que atrae el país, y lo que eso mueve a la larga a todas sus empresas. */
export function mirarElAtractivo(estado: ConInversores, propio: boolean): void {
  const { inversores: x } = estado;
  const puntos = puntosDelAtractivo(estado);
  // (Se acerca poco a poco: una mala semana no espanta a nadie.)
  x.atractivo = decimas(x.atractivo + 0.5 * (atractivoDe(estado, puntos) - x.atractivo));
  const { efectos } = estado.presupuesto;
  if (efectos) {
    const sin = decimas(sinImpuestos(estado, puntos));
    if (sin !== x.baseSin) x.sin = sin;
    else delete x.sin;
    const entorno = Math.round(1e4 * porElEntorno(sin, x.baseSin)) / 1e4;
    if (entorno) efectos.entorno = entorno;
    else delete efectos.entorno;
  }
  if (propio) x.serie = [...(x.serie ?? []), x.atractivo].slice(-60);
}
/** Lo que más ha empeorado (o lo que peor está) para una empresa que se va a otro país. */
export function porQueSeVa(
  estado: ConRamas,
  otro: ConRamas,
): { motivo: FactorAtractivo; gana: number } {
  const suyos = puntosDelAtractivo(estado);
  const ajenos = puntosDelAtractivo(otro);
  const [motivo, gana] = (Object.keys(suyos) as FactorAtractivo[])
    .map((f): [FactorAtractivo, number] => [f, ajenos[f] - suyos[f]])
    .sort((a, b) => b[1] - a[1])[0]!;
  return { motivo, gana };
}
export const esDelicado = (rama: Rama): boolean =>
  (config.protege.delicados as string[]).includes(rama);
/** Una empresa que es de otro país. */
export const esDeFuera = (e: Pick<Empresa, 'de' | 'estado'>): boolean =>
  !!e.de && (e.estado ?? 0) < 1;
