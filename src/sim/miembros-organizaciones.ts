/**
 * Entrar y salir de las organizaciones internacionales (Fase 61, tarea f61-t3): lo que hace falta para entrar en cada una, lo que
 * piensa cada miembro de que entre un país y lo que pasaría al salir. Lo que se decide, en decidir-miembros.ts. Parámetros en
 * config/miembros-organizaciones.json. Motor puro, sin interfaz.
 */
import { conDatos, malestar } from './acontecimientos';
import { arancelMedio } from './aranceles';
import { conCombustibles } from './combustibles';
import config from './config/miembros-organizaciones.json';
import { pibNominal } from './economia';
import { EN_DISPUTA } from './embajadas';
import { sumarMeses } from './efectos';
import { pesoEnElMundo } from './imagen';
import {
  cuotaDe,
  esMiembro,
  FICHAS_ORG,
  miembrosDe,
  vaPorSuCuenta,
  type ConOrgs,
  type Org,
} from './organizaciones';
import type { Partida } from './partida';
import { habitantesDe, totalGastos, totalIngresos } from './presupuesto';
import { libertadesDe, relacionEntre } from './relaciones';
import { reconoce, tensionDe } from './tension';

const { pide: PIDE, puntos: P, deja: D } = config;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const una = (n: number): number => Math.round(10 * n) / 10;

// ── Lo que hace falta para entrar ──

export const REQUISITOS = [
  'independiente',
  'lugar',
  'onu',
  'libertades',
  'calma',
  'cuentas',
  'renta',
  'tamano',
  'petroleo',
  'aranceles',
  'paz',
] as const;
export type QueRequisito = (typeof REQUISITOS)[number];
export interface Requisito {
  que: QueRequisito;
  cumple: boolean;
  /** Lo que tiene el país y lo que se le pide, si es una cifra. */
  hoy?: number;
  pide?: number;
  /** Con qué miembro no tiene relaciones, si es por eso; o en qué parte del mundo hay que estar. */
  con?: string;
  lugar?: Lugar;
}
export type Lugar = keyof typeof config.lugares;
interface LoQuePide {
  lugar?: Lugar;
  libertades?: number;
  calma?: number;
  cuentas?: number;
  renta?: number;
  tamano?: number;
  petroleo?: boolean;
  onu?: boolean;
  aranceles?: number;
  paz?: boolean;
}
/** Lo que le hace falta a un país para entrar en una organización, y si lo cumple. */
export function requisitosDe(partida: Partida, org: Org, pais: string): Requisito[] {
  const x = PIDE[org] as LoQuePide;
  const estado = partida.paises[pais];
  const van: Requisito[] = [{ que: 'independiente', cumple: vaPorSuCuenta(pais) }];
  if (x.lugar)
    van.push({
      ...{ que: 'lugar', lugar: x.lugar },
      cumple: config.lugares[x.lugar].split(' ').includes(pais),
    });
  if (x.onu) van.push({ que: 'onu', cumple: esMiembro(partida, 'onu', pais) });
  const minimo = (que: QueRequisito, hoy: number, pide: number): void => {
    van.push({ que, hoy, pide, cumple: hoy >= pide });
  };
  const maximo = (que: QueRequisito, hoy: number, pide: number): void => {
    van.push({ que, hoy, pide, cumple: hoy <= pide });
  };
  if (x.libertades) minimo('libertades', libertadesDe(pais), x.libertades);
  if (conDatos(estado)) {
    if (x.calma) maximo('calma', una(malestar(estado)), x.calma);
    if (x.cuentas) {
      const { presupuesto } = estado;
      const gasta = totalGastos(presupuesto) / Math.max(1, totalIngresos(presupuesto));
      maximo('cuentas', Math.round(100 * gasta) / 100, x.cuentas);
    }
    if (x.renta) {
      const suyas = miembrosDe(partida, org).map((id) => porHabitante(partida, id));
      const media = suyas.reduce((n, y) => n + y, 0) / Math.max(1, suyas.length);
      minimo('renta', porHabitante(partida, pais) / Math.max(1, media), x.renta);
    }
    if (x.aranceles) maximo('aranceles', una(arancelMedio(estado)), x.aranceles);
  }
  if (x.tamano) minimo('tamano', pesoEnElMundo(partida, pais), x.tamano);
  if (x.petroleo) {
    const { gasta = 1, saca = 0 } = conCombustibles(estado)
      ? estado.energia.combustibles.petroleo
      : {};
    van.push({ que: 'petroleo', cumple: saca > gasta });
  }
  if (x.paz) {
    const con = miembrosDe(partida, org).find((id) => rotas(partida, id, pais));
    van.push({ que: 'paz', cumple: !con, ...(con ? { con } : {}) });
  }
  return van;
}
/** ¿Ha roto uno de los dos las relaciones con el otro desde 2010? */
const rotas = (partida: Partida, a: string, b: string): boolean =>
  tensionDe(partida, a, b)?.nivel === 3 || tensionDe(partida, b, a)?.nivel === 3;
export const cumpleParaEntrar = (partida: Partida, org: Org, pais: string): boolean =>
  requisitosDe(partida, org, pais).every((x) => x.cumple);

/** Los meses que tarda en valer la entrada, y los que hay que avisar antes de salir. */
export const mesesParaEntrar = (org: Org): number => config.tarda[org];
export const mesesParaSalir = (org: Org): number => config.avisa[org];
/** Cuándo entrará un país que ya tiene el sí, y cuándo se irá uno que ya ha avisado. */
export const cuandoEntra = ({ organizaciones }: ConOrgs, org: Org, pais: string): string | null =>
  organizaciones?.[org]?.vienen?.[pais] ?? null;
export const cuandoSale = ({ organizaciones }: ConOrgs, org: Org, pais: string): string | null =>
  organizaciones?.[org]?.van?.[pais] ?? null;

// ── Lo que piensa un miembro de que entre otro país ──

export type MotivoEntrar = 'cumple' | 'cerrada' | 'aporta' | 'pobre' | 'pocasLibertades' | 'estado';
export function puntosDeEntrar(
  partida: Partida,
  org: Org,
  miembro: string,
  a: string,
): { motivo: MotivoEntrar; puntos: number }[] {
  const [porDiez, siempre, menos, mas] = P.aporta as [number, number, number, number];
  const van: { motivo: MotivoEntrar; puntos: number }[] = [
    { motivo: 'cumple', puntos: P.cumple },
    { motivo: 'cerrada', puntos: P.cerrada[org] },
    {
      motivo: 'aporta',
      puntos: entre(
        siempre + porDiez * Math.log10(1000 * pesoEnElMundo(partida, a) + 1e-9),
        menos,
        mas,
      ),
    },
  ];
  const [parte, pobre] = P.pobre as [number, number];
  if (
    FICHAS_ORG[org].clase === 'region' &&
    porHabitante(partida, a) < parte * porHabitante(partida, miembro)
  )
    van.push({ motivo: 'pobre', puntos: pobre });
  const [desde, esperan, cada] = P.libertades as [number, number, number];
  if (libertadesDe(miembro) >= desde && libertadesDe(a) < esperan)
    van.push({ motivo: 'pocasLibertades', puntos: cada * (esperan - libertadesDe(a)) });
  if (EN_DISPUTA.includes(a))
    van.push({ motivo: 'estado', puntos: P.reconoce[reconoce(partida, miembro, a) ? 1 : 0]! });
  return van;
}
function porHabitante(partida: Partida, pais: string): number {
  const estado = partida.paises[pais];
  return conDatos(estado) ? pibNominal(estado.economia) / Math.max(1, habitantesDe(estado)) : 0;
}

// ── Salir ──

/** Los miembros que más pesan, sin contar al país: son los que lo recuerdan. */
export const losQueMasPesan = (partida: Partida, org: Org, sin: string): string[] =>
  miembrosDe(partida, org)
    .filter((id) => id !== sin && conDatos(partida.paises[id]))
    .sort((a, b) => pesoEnElMundo(partida, b) - pesoEnElMundo(partida, a))
    .slice(0, D.cuantos);
export interface PrevisionSalida {
  no: 'noMiembro' | 'yaSeVa' | null;
  /** El día en que dejaría de ser miembro. */
  fecha: string;
  meses: number;
  /** Lo que se deja de pagar al mes (dólares). */
  ahorra: number;
  popularidad: number;
  imagen: number;
  /** Lo que cambia la relación con cada uno de los miembros más grandes, y cuántos son. */
  relacion: number;
  cuantos: number;
}
/** Lo que pasaría al avisar de que se sale. */
export function preverSalida(partida: Partida, org: Org, pais: string): PrevisionSalida {
  const { peso } = FICHAS_ORG[org];
  const grandes = losQueMasPesan(partida, org, pais);
  const media =
    grandes.reduce((n, id) => n + relacionEntre(partida, pais, id), 0) /
    Math.max(1, grandes.length);
  const [siempre, porPunto] = D.avisa.popularidad as [number, number];
  const meses = mesesParaSalir(org);
  return {
    no: !esMiembro(partida, org, pais)
      ? 'noMiembro'
      : cuandoSale(partida, org, pais)
        ? 'yaSeVa'
        : null,
    ...{ fecha: sumarMeses(partida.fecha, meses), meses, cuantos: grandes.length },
    ahorra: cuotaDe(partida, org, pais),
    // (Salir de donde están los amigos no gusta; de donde están los rivales, menos mal.)
    popularidad: una(peso * (siempre + porPunto * media)),
    imagen: una(peso * D.avisa.imagen),
    relacion: una(peso * D.avisa.relacion),
  };
}
