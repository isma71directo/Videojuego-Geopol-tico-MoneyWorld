/**
 * Las reuniones del Gobierno del jugador con los personajes que tienen poder (Fase 34; decisiones del
 * jugador, 23/12/2026). Aquí está lo que se guarda y lo que hacen mes a mes; quiénes son y lo que
 * piensan, en personajes.ts.
 *
 * Motor puro, sin interfaz.
 */
import { cambiarPopularidad, conDatos, type TipoAcontecimiento } from './acontecimientos';
import type { Sistema } from './motor';
import type { Partida } from './partida';
import {
  DEL_PAIS,
  influenciaDe,
  opinionDe,
  personajeDe,
  referenciaDe,
  type DelPais,
  type Influencia,
  type Recuerdo,
  type Referencia2010,
} from './personajes';

/** Lo que se sabe de las reuniones del Gobierno del jugador. */
export interface Reuniones {
  /** Cómo estaba el país al empezar. */
  en2010: Referencia2010;
  /** Lo que recuerda cada personaje del Gobierno. */
  recuerdos: Record<string, Recuerdo[]>;
  // Lo que cambia hoy por todo ello (se calcula cada mes y con cada decisión):
  /** Cuántas veces más o menos frecuentes son algunos sucesos. */
  sucesos?: Partial<Record<TipoAcontecimiento, number>>;
  /** Los votos que suma o quita la oposición (tanto por uno de los diputados). */
  votos?: { oposicion: number };
}

/** Prepara las reuniones del jugador (en una partida nueva o en una guardada sin ellas). */
export function ponerReuniones(partida: Partida): void {
  const estado = partida.paises[partida.jugador.paisId];
  if (!conDatos(estado) || estado.reuniones) return;
  estado.reuniones = { en2010: referenciaDe(estado), recuerdos: {} };
  estado.reuniones.en2010.opiniones = Object.fromEntries(
    DEL_PAIS.map((quien) => [quien, opinionDe(partida, personajeDe(partida, quien)!)]),
  );
  ponerAlDia(partida);
}

/** Lo que hace hoy por su cuenta uno de los del país. */
export function loQueInfluye(partida: Partida, quien: DelPais): Influencia {
  const personaje = personajeDe(partida, quien);
  if (!personaje) return {};
  const opinion = opinionDe(partida, personaje);
  const { opiniones } = partida.paises[partida.jugador.paisId]!.reuniones!.en2010;
  return influenciaDe(quien, opinion, opiniones?.[quien] ?? opinion);
}

/** Vuelve a calcular lo que cambian los personajes por su cuenta. */
export function ponerAlDia(partida: Partida): void {
  const reuniones = partida.paises[partida.jugador.paisId]?.reuniones;
  if (!reuniones) return;
  const sucesos: NonNullable<Reuniones['sucesos']> = {};
  const votos = { oposicion: 0 };
  for (const quien of DEL_PAIS) {
    const influye = loQueInfluye(partida, quien);
    for (const [tipo, factor] of Object.entries(influye.sucesos ?? {}) as [
      TipoAcontecimiento,
      number,
    ][]) {
      sucesos[tipo] = (sucesos[tipo] ?? 1) * factor;
    }
    votos.oposicion += influye.votos ?? 0;
  }
  reuniones.sucesos = sucesos;
  reuniones.votos = votos;
}

/** Cada mes: la prensa mueve la popularidad y todos miran cómo van las cosas. */
export const sistemaReuniones: Sistema = (pasos, partida) => {
  const estado = partida.paises[partida.jugador.paisId];
  for (const { ritmo } of pasos) {
    if (ritmo !== 'mensual' || !conDatos(estado)) continue;
    ponerReuniones(partida);
    ponerAlDia(partida);
    for (const quien of DEL_PAIS) {
      const { alMes } = loQueInfluye(partida, quien);
      if (alMes) cambiarPopularidad(estado, quien, alMes);
    }
  }
};
