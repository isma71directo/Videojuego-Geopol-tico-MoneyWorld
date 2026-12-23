/**
 * Lo que decide el jugador para jugar con la deuda (Fase 32; decisión del jugador, 23/12/2026): se
 * aplica al momento. Motor puro.
 */
import type { Fin } from './obras';
import type { Partida } from './partida';
import { pedirPrestamo } from './proyectos';

/** Pedir un préstamo para algo (tarea f32-t1). */
export type AccionDeuda = { tipo: 'prestamo'; fin: Fin; importe: number };

/** Aplica una decisión; devuelve si se ha podido. */
export function jugarConLaDeuda(partida: Partida, pais: string, accion: AccionDeuda): boolean {
  return pedirPrestamo(partida, pais, accion.fin, accion.importe) !== null;
}
