/**
 * Las organizaciones internacionales (Fase 61; GDD 6.19): quién está en cada una, quién la dirige, cuándo se reúne y quién ocupa el
 * Consejo de Seguridad. Se parte de 2010 y en la partida solo se guarda lo que cambia. Parámetros en config/organizaciones.json.
 * Motor puro, sin interfaz.
 */
import dentroYFuera from './config/miembros-organizaciones.json';
import config from './config/organizaciones.json';
import pistas from './config/organizaciones-paises.json';
import { pibNominal } from './economia';
import type { Partida } from './partida';
import { deQuienDepende, estaEnLaOmc } from './tratados';
import { sumarDias, sumarMeses } from './efectos';

export type Org = keyof typeof config.organizaciones;
export const ORGS = Object.keys(config.organizaciones) as Org[];
export const esOrg = (id: string): id is Org => id in config.organizaciones;
export const CLASES_ORG = ['mundo', 'defensa', 'region', 'economia'] as const;
export type ClaseOrg = (typeof CLASES_ORG)[number];
/** Lo que se puede proponer y cómo se vota. */
export const TIPOS_PROPUESTA = [
  'condena',
  'sancion',
  'levanta',
  'mision',
  'ayuda',
  'petroleo',
  'acuerdo',
  'entra',
  'suspende',
  'readmite',
  'expulsa',
] as const;
export type TipoPropuesta = (typeof TIPOS_PROPUESTA)[number];
/** Lo que cambia quién está en una organización (Fase 61, tarea f61-t3). */
export const DE_MIEMBROS = ['entra', 'suspende', 'readmite', 'expulsa'] as const;
export type TipoMiembro = (typeof DE_MIEMBROS)[number];
export const esDeMiembros = (tipo: string): tipo is TipoMiembro =>
  (DE_MIEMBROS as readonly string[]).includes(tipo);
export type Regla = 'consejo' | 'mayoria' | 'tercios' | 'unanimidad' | 'peso';

export interface FichaOrg {
  miembros: readonly string[];
  /** Los miembros de 2010 que no votaban. */
  suspendidos: readonly string[];
  sede: string | null;
  fundada: number;
  clase: ClaseOrg;
  cuota: number;
  peso: number;
  dirige: { pais: string; hasta: string; anos: number; turno: readonly string[] };
  reuniones: { meses: readonly number[]; dia: number; fijas: readonly string[] };
  propone: Partial<Record<TipoPropuesta, Regla>>;
  /** Los acuerdos económicos que se pueden proponer. */
  acuerdos: readonly string[];
}
const lista = (texto = ''): string[] => texto.split(' ').filter(Boolean);
const PAISES = lista(pistas.paises);
/** Los países independientes que estaban en la ONU. */
const ONU = PAISES.filter((id) => !lista(config.fueraDeLaOnu).includes(id));
const CONJUNTOS: Record<string, () => string[]> = {
  onu: () => ONU,
  fmi: () => [
    ...ONU.filter((id) => !lista(config.fmi.fuera).includes(id)),
    ...lista(config.fmi.ademas),
  ],
  omc: () => lista(pistas.todos).filter(estaEnLaOmc),
};
interface Cruda {
  miembros: string;
  suspendidos?: string;
  sede: string | null;
  fundada: number;
  clase: string;
  cuota: number;
  peso: number;
  dirige: { pais: string; hasta: string; anos: number; turno?: string };
  reuniones: { meses: number[]; dia: number; fijas?: string[] };
  propone: Partial<Record<TipoPropuesta, string>>;
  acuerdos?: string;
}
export const FICHAS_ORG = Object.fromEntries(
  Object.entries(config.organizaciones as unknown as Record<Org, Cruda>).map(([id, x]) => [
    id,
    {
      ...x,
      propone: { ...x.propone, ...dentroYFuera.vota[id as Org] },
      miembros: (CONJUNTOS[x.miembros]?.() ?? lista(x.miembros)).sort(),
      suspendidos: lista(x.suspendidos),
      acuerdos: lista(x.acuerdos),
      dirige: { ...x.dirige, turno: lista(x.dirige.turno) },
      reuniones: { ...x.reuniones, fijas: x.reuniones.fijas ?? [] },
    },
  ]),
) as unknown as Readonly<Record<Org, FichaOrg>>;

/** Lo que ha cambiado en una organización desde 2010. */
export interface EstadoOrg {
  /** Los que han entrado y los que ya no están, con el día. */
  entran?: Record<string, string>;
  salen?: Record<string, string>;
  /** Los que no votan, con el día en que se los suspendió; vacío, los de 2010 que ya vuelven a votar. */
  suspendidos?: Record<string, string>;
  /** Los que ya tienen aprobada la entrada y los que han avisado de que se van, con el día en que vale. */
  vienen?: Record<string, string>;
  van?: Record<string, string>;
  dirige?: { pais: string; hasta: string };
  /** Quién la dirigirá después: ya se ha votado. */
  sigue?: string;
}
export type ConOrgs = Pick<Partida, 'organizaciones' | 'consejo'>;

// ── Los miembros ──

export function esMiembro({ organizaciones }: ConOrgs, org: Org, pais: string): boolean {
  const hoy = organizaciones?.[org];
  if (hoy?.entran?.[pais]) return true;
  return FICHAS_ORG[org].miembros.includes(pais) && !hoy?.salen?.[pais];
}
export function miembrosDe({ organizaciones }: ConOrgs, org: Org): readonly string[] {
  const { entran, salen } = organizaciones?.[org] ?? {};
  const { miembros } = FICHAS_ORG[org];
  if (!entran && !salen) return miembros;
  return [
    ...miembros.filter((id) => !salen?.[id]),
    ...Object.keys(entran ?? {}).filter((id) => !miembros.includes(id) || salen?.[id]),
  ].sort();
}
/** ¿Es miembro, pero no puede votar? */
export function suspendido({ organizaciones }: ConOrgs, org: Org, pais: string): boolean {
  const desde = organizaciones?.[org]?.suspendidos?.[pais];
  return desde === undefined ? FICHAS_ORG[org].suspendidos.includes(pais) : desde !== '';
}
/** Los que votan: los miembros sin suspender. */
export const votantesDe = (partida: ConOrgs, org: Org): string[] =>
  miembrosDe(partida, org).filter((id) => !suspendido(partida, org, id));
export const orgsDe = (partida: ConOrgs, pais: string): Org[] =>
  ORGS.filter((org) => esMiembro(partida, org, pais));
/** ¿Puede estar en alguna organización por su cuenta? (Un territorio de otro país, casi nunca.) */
export const vaPorSuCuenta = (pais: string): boolean => deQuienDepende(pais) === pais;

// ── Quién dirige ──

export interface Direccion {
  pais: string;
  hasta: string;
}
export const quienDirige = ({ organizaciones }: ConOrgs, org: Org): Direccion =>
  organizaciones?.[org]?.dirige ?? FICHAS_ORG[org].dirige;
/** A quién le toca después, donde se van turnando. */
export function siguienteTurno(partida: ConOrgs, org: Org): string | null {
  const { turno } = FICHAS_ORG[org].dirige;
  const van = turno.filter((id) => esMiembro(partida, org, id));
  if (!van.length) return null;
  return van[(van.indexOf(quienDirige(partida, org).pais) + 1) % van.length]!;
}
export const cuandoAcaba = (org: Org, desde: string): string =>
  sumarMeses(desde, Math.round(12 * FICHAS_ORG[org].dirige.anos));

// ── El Consejo de Seguridad ──

/** Los cinco que siempre están y tienen veto. */
export const FIJOS: readonly string[] = lista(config.consejo.fijos);
const ELEGIDOS_2010: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(config.consejo.hasta).flatMap(([hasta, ids]) =>
    lista(ids).map((id) => [id, hasta]),
  ),
);
/** Los diez elegidos y hasta cuándo están. */
export const elegidosDe = ({ consejo }: ConOrgs): Readonly<Record<string, string>> =>
  consejo ?? ELEGIDOS_2010;
export const consejoDe = (partida: ConOrgs): string[] => [
  ...FIJOS.filter((id) => esMiembro(partida, 'onu', id)),
  ...Object.keys(elegidosDe(partida)),
];
export const enElConsejo = (partida: ConOrgs, pais: string): boolean =>
  FIJOS.includes(pais) || pais in elegidosDe(partida);

// ── Las reuniones ──

/** Las reuniones de una organización en un año. */
export function reunionesDe(org: Org, ano: number): string[] {
  const { meses, dia, fijas } = FICHAS_ORG[org].reuniones;
  const suyas = fijas.filter((x) => x.startsWith(`${ano}-`));
  // (Donde ya hay una con fecha propia cerca, no hay otra.)
  const libres = meses
    .map((mes) => `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`)
    .filter((x) => !suyas.some((y) => Math.abs(Date.parse(x) - Date.parse(y)) < 75 * 86_400_000));
  return [...suyas, ...libres].sort();
}
/** La primera reunión a partir de un día (con «dias» para prepararla). */
export function proximaReunionDe(org: Org, desde: string, dias = 0): string {
  const minimo = sumarDias(desde, dias);
  const ano = Number(minimo.slice(0, 4));
  return [...reunionesDe(org, ano), ...reunionesDe(org, ano + 1)].find((x) => x >= minimo)!;
}

// ── Lo que se paga ──

/** Lo que paga un miembro al mes (dólares). */
export function cuotaDe(partida: Partida, org: Org, pais: string): number {
  const { economia } = partida.paises[pais] ?? {};
  if (!economia || !esMiembro(partida, org, pais)) return 0;
  return (FICHAS_ORG[org].cuota * pibNominal(economia)) / 12;
}
