/**
 * Lo que decide el jugador para jugar con la deuda (Fase 32; decisión del jugador, 23/12/2026): se
 * aplica al momento. Motor puro.
 */
import type { Azar } from './azar';
import { comprarDeuda, presionarA, venderDeudaAjena, type Pedido } from './deuda-ajena';
import type { Fin } from './obras';
import type { Partida } from './partida';
import { pedirPrestamo } from './proyectos';
import { lanzarBonos, preferir, venderAPais } from './quien-presta';
import type { InteresBonos, Preferencia } from './tenedores';

export type AccionDeuda =
  /** Pedir un préstamo para algo (tarea f32-t1). */
  | { tipo: 'prestamo'; fin: Fin; importe: number }
  /** Ofrecer la deuda nueva a unos o a otros (tarea f32-t2). */
  | { tipo: 'preferencia'; preferencia: Preferencia }
  /** Lanzar bonos para la población (tarea f32-t2). */
  | { tipo: 'bonos'; interes: InteresBonos; importe: number }
  /** Vender deuda a un país (tarea f32-t2). */
  | { tipo: 'venderAPais'; pais: string; importe: number }
  /** Comprar deuda de otro país, venderla (de 0 a 1) o presionar con ella (tarea f32-t3). */
  | { tipo: 'comprarDeuda'; pais: string; importe: number }
  | { tipo: 'venderDeuda'; pais: string; parte: number }
  | { tipo: 'pedir'; pais: string; pide: Pedido };

/** Aplica una decisión; devuelve si se ha podido. */
export function jugarConLaDeuda(
  partida: Partida,
  pais: string,
  accion: AccionDeuda,
  azar?: Azar,
): boolean {
  switch (accion.tipo) {
    case 'prestamo':
      return pedirPrestamo(partida, pais, accion.fin, accion.importe) !== null;
    case 'preferencia':
      return preferir(partida, pais, accion.preferencia);
    case 'bonos':
      return lanzarBonos(partida, pais, accion.interes, accion.importe);
    case 'venderAPais':
      return venderAPais(partida, pais, accion.pais, accion.importe);
    case 'comprarDeuda':
      return comprarDeuda(partida, pais, accion.pais, accion.importe);
    case 'venderDeuda':
      return venderDeudaAjena(partida, pais, accion.pais, accion.parte);
    case 'pedir':
      return azar ? presionarA(partida, pais, accion.pais, accion.pide, azar) !== null : false;
  }
}
