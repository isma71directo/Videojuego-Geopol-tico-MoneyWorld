/**
 * Las fechas señaladas del país del jugador (tareas f34-a2 y f34-a3): lo que ya se sabe que va a pasar un
 * día concreto. Se calculan con lo que hay en la partida, sin guardar nada: la agenda solo las enseña.
 *
 * Motor puro, sin interfaz.
 */
import type { Tramite } from './medidas';
import type { Partida } from './partida';

/** Una fecha: qué pasa y cuándo. */
export type FechaSenalada = { id: string; dia: string } & {
  /** Se vota una ley, o los tribunales deciden sobre una orden. */
  clase: 'votacion' | 'tribunales';
  tramite: Tramite;
};

/** Todas, por orden. */
export function fechasSenaladas(partida: Partida): FechaSenalada[] {
  const estado = partida.paises[partida.jugador.paisId];
  const fechas = (estado?.gabinete?.mesa?.tramites ?? []).map((tramite): FechaSenalada => ({
    id: tramite.id,
    dia: tramite.vota,
    clase: tramite.via === 'orden' ? 'tribunales' : 'votacion',
    tramite,
  }));
  return fechas.sort((a, b) => a.dia.localeCompare(b.dia));
}
