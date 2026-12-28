/**
 * Lo que se guarda de la diplomacia del país del jugador (Fase 59) y los días que ocupa en la agenda: las visitas oficiales y las
 * cumbres no pueden coincidir entre sí ni con una reunión. Motor puro, sin interfaz.
 */
import type { TipoHecho } from './acontecimientos';
import config from './config/diplomacia.json';
import configGrupos from './config/grupos.json';
import configOpinion from './config/opinion.json';
import { sumarDias } from './efectos';
import type { TipoPacto, TratoPacto } from './pactos-paises';
import type { Partida } from './partida';

export const MOTIVOS_VISITA = ['comercio', 'seguridad', 'cultura', 'acercar'] as const;
export type MotivoVisita = (typeof MOTIVOS_VISITA)[number];
/** Lo que se dice en público: palabras cordiales, elogios o una petición de más libertades. */
export const DISCURSOS = ['cordial', 'elogiar', 'libertades'] as const;
export type Discurso = (typeof DISCURSOS)[number];
export type SentidoVisita = 'va' | 'viene';
export const TEMAS_CUMBRE = ['economia', 'seguridad', 'clima', 'paz'] as const;
export type TemaCumbre = (typeof TEMAS_CUMBRE)[number];

export interface Visita {
  id: string;
  con: string;
  sentido: SentidoVisita;
  motivo: MotivoVisita;
  dice: Discurso;
  desde: string;
  dias: number;
  coste: number;
  /** La pidió el otro país. */
  pedida?: true;
}
export interface Cumbre {
  id: string;
  /** Dónde es: el país del jugador, si la organiza él. */
  sede: string;
  tema: TemaCumbre;
  quienes: string[];
  desde: string;
  dias: number;
  coste: number;
}
/** Otro país pide una visita o invita a una cumbre: hasta cuándo se puede contestar. */
export type Invitacion = { id: string; de: string; desde: string; hasta: string } & (
  | { clase: 'visita'; motivo: MotivoVisita }
  | { clase: 'cumbre'; tema: TemaCumbre; quienes: string[] }
  /** Propone un pacto, pide ayuda como aliado (y qué le ha pasado) o reclama a alguien. */
  | { clase: 'pacto'; pacto: TipoPacto }
  | { clase: 'apoyo'; hecho: TipoHecho }
  | { clase: 'extradita' }
);
/** El país del jugador media entre otros dos, hasta un día. */
export interface Mediacion {
  id: string;
  entre: [string, string];
  modo: ModoMediar;
  hasta: string;
  coste: number;
}
export const MODOS_MEDIAR = ['hablar', 'dinero'] as const;
export type ModoMediar = (typeof MODOS_MEDIAR)[number];
export interface DiplomaciaPais {
  /** Todos sus diplomáticos, y las plazas que llegan más adelante. */
  diplomaticos: number;
  plazas?: { cuantas: number; llegan: string };
  visitas?: Visita[];
  cumbres?: Cumbre[];
  /** La última visita con cada país y la última cumbre propia. */
  ultimas?: Record<string, string>;
  ultimaCumbre?: string;
  /** Los días en los que se ha viajado en el último año. */
  fuera?: string[];
  /** Lo que cuenta para firmar un pacto con un país, y hasta cuándo. */
  facilita?: Record<string, { puntos: number; hasta: string }>;
  invitacion?: Invitacion;
  /** Los pactos que se están negociando, y hasta cuándo no se puede volver a proponer uno («FRA energia»). */
  tratos?: TratoPacto[];
  sinPacto?: Record<string, string>;
  /** Las mediaciones en marcha, y hasta cuándo no se puede repetir algo («ayuda MAR»). */
  mediaciones?: Mediacion[];
  descansos?: Record<string, string>;
  /** Cuándo pidió algo otro país por última vez. */
  pidieron?: string;
}

const suya = (partida: Pick<Partida, 'paises' | 'jugador'>): DiplomaciaPais | undefined =>
  partida.paises[partida.jugador.paisId]?.diplomacia;
export interface Tramo {
  id: string;
  desde: string;
  dias: number;
}
/** Las visitas, las cumbres, las reuniones con los grupos sociales y el discurso que hay en la agenda. */
export const viajesDe = (partida: Pick<Partida, 'paises' | 'jugador'>): Tramo[] => {
  const { grupos, opinion } = partida.paises[partida.jugador.paisId] ?? {};
  const deUnDia = [...(grupos?.reuniones ?? []), ...(opinion?.discurso ? [opinion.discurso] : [])];
  return [
    ...(suya(partida)?.visitas ?? []),
    ...(suya(partida)?.cumbres ?? []),
    ...deUnDia.map(({ id, desde }) => ({ id, desde, dias: 1 })),
  ];
};
export const coinciden = (a: Omit<Tramo, 'id'>, b: Omit<Tramo, 'id'>): boolean =>
  a.desde < sumarDias(b.desde, b.dias) && b.desde < sumarDias(a.desde, a.dias);

type ClaseViaje = 'visita' | 'cumbre' | 'grupo' | 'discurso';
/** Con cuántos días de antelación, como mínimo y como máximo. */
const PLAZOS: Readonly<Record<ClaseViaje, readonly [number, number]>> = {
  visita: [config.visitas.antelacion, config.visitas.maximo],
  cumbre: [config.cumbres.antelacion, config.cumbres.maximoDias],
  grupo: [configGrupos.gestos.reunion.antelacion, configGrupos.gestos.reunion.maximo],
  discurso: [configOpinion.hablar.antelacion, configOpinion.hablar.maximo],
};
export type ImpedimentoViaje = 'pasado' | 'antelacion' | 'lejos' | 'ocupado';
/** Por qué no puede empezar un día una visita o una cumbre, o null si puede. */
export function impedimentoViaje(
  partida: Partida,
  clase: ClaseViaje,
  desde: string,
  dias: number,
): ImpedimentoViaje | null {
  const { fecha: hoy } = partida;
  const [antelacion, maximo] = PLAZOS[clase];
  if (desde < hoy) return 'pasado';
  if (desde < sumarDias(hoy, antelacion)) return 'antelacion';
  if (desde > sumarDias(hoy, maximo)) return 'lejos';
  const citas = partida.paises[partida.jugador.paisId]?.reuniones?.citas ?? [];
  return [...viajesDe(partida), ...citas].some((x) => coinciden(x, { desde, dias }))
    ? 'ocupado'
    : null;
}
/** El primer día libre desde uno. */
export function primerDiaLibre(
  partida: Partida,
  clase: ClaseViaje,
  dias: number,
  desde?: string,
): string | null {
  const [antelacion] = PLAZOS[clase];
  const primero = sumarDias(partida.fecha, antelacion);
  for (let dia = desde && desde > primero ? desde : primero; ; dia = sumarDias(dia, 1)) {
    const impide = impedimentoViaje(partida, clase, dia, dias);
    if (!impide) return dia;
    if (impide === 'lejos') return null;
  }
}
