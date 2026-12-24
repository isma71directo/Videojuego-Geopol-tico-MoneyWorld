/**
 * Sucesos de la partida (tarea f13-t3): lo que pasa en un momento concreto (una declaración de
 * guerra, una moción de censura, un referéndum, una crisis…). Los programan los sistemas (y el
 * modo de prueba) en la agenda de la partida; al llegar su hora, el motor avisa a la pantalla y,
 * si son importantes y la pausa automática está activada (decisión del jugador), para el tiempo
 * justo en ese momento. Motor puro, sin interfaz.
 */
import type { Tema } from './conversacion';
import type { Personaje } from './personajes';
import type { Acontecimiento } from './acontecimientos';
import type { AlertaEconomica } from './alertas';
import type { AvisoAsesor } from './asesores';
import { horaAbsoluta } from './reloj';

/** De dónde viene un suceso. */
export type OrigenSuceso = 'evento' | 'guerra' | 'politica' | 'economia' | 'prueba';

export interface Suceso {
  id: string;
  /** Título y texto para el jugador (los da quien lo programa, ya traducidos). */
  titulo: string;
  texto: string;
  /** Cuándo pasa: fecha y hora locales de la capital del jugador. */
  fecha: string;
  hora: number;
  /** Los importantes paran la partida si la pausa automática está activada. */
  importante: boolean;
  origen: OrigenSuceso;
  /** Si es una alerta económica (tarea f16-t4): la pantalla pone el título y el texto. */
  alerta?: AlertaEconomica;
  /** Si es algo que ha pasado en el país (Fase 23): la pantalla pone el título y el texto. */
  hecho?: Acontecimiento;
  /** Si es un problema que ha visto un asesor (tarea f30-t1). */
  asesor?: AvisoAsesor;
  /** Si alguien pide una reunión (tarea f34-t3). */
  solicitud?: { personaje: Personaje; tema: Tema };
  /** Si es el día de una cita de la agenda (tarea f34-a1): la partida se para y empieza la reunión. */
  cita?: string;
  /** Si es el día de la firma de un acuerdo (tarea f34-a3). */
  firma?: string;
  /**
   * Si pide una decisión al jugador (tarea f18-t3): la partida se para siempre y la pantalla le
   * pregunta; lo que elija vuelve al motor con la orden «decidir» y esta `clave`.
   */
  decision?: { clave: string; opciones: string[] };
}

/** Hora absoluta de un suceso (para ordenarlos y compararlos con el reloj). */
export function horaDe(suceso: Pick<Suceso, 'fecha' | 'hora'>): number {
  return horaAbsoluta({ fecha: suceso.fecha, hora: suceso.hora });
}

/** Mete un suceso en la agenda, que queda ordenada por su momento (y por orden de llegada). */
export function programar(agenda: readonly Suceso[], suceso: Suceso): Suceso[] {
  const momento = horaDe(suceso);
  const indice = agenda.findIndex((s) => horaDe(s) > momento);
  return indice < 0
    ? [...agenda, suceso]
    : [...agenda.slice(0, indice), suceso, ...agenda.slice(indice)];
}

/** Horas que faltan hasta el siguiente suceso, o null si la agenda está vacía. */
export function horasHastaSiguiente(agenda: readonly Suceso[], ahora: number): number | null {
  const siguiente = agenda[0];
  return siguiente ? horaDe(siguiente) - ahora : null;
}
