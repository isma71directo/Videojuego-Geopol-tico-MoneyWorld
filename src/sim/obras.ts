/**
 * Lo que se hace con los préstamos con un fin (tarea f32-t1): qué se guarda de cada uno y lo que pasa
 * cada mes con su dinero. Va aparte para que lo usen el presupuesto y las previsiones; quién los pide y
 * cómo salen, en src/sim/proyectos.ts. Motor puro; parámetros en src/sim/config/proyectos.json.
 */
import config from './config/proyectos.json';
import { emitirA, type Ministerio, type PresupuestoPais } from './presupuesto';

export type Fin = keyof typeof config.fines;
export const FINES = Object.keys(config.fines) as Fin[];

export interface DefinicionFin {
  /** El ministerio que lo lleva. */
  ministerio: Ministerio;
  /** Lo que duran las obras y lo que tarda después en notarse (meses). */
  meses: number;
  tarda: number;
  /** Lo que gana la economía al año por cada dólar, si sale bien. */
  rinde: number;
  riesgo: number;
  mantener: number;
  recargo: number;
  popularidad: number;
  peso: number;
  /** El dinero va a las familias y no deja nada hecho. */
  hogares?: boolean;
  alAcabar?: number;
}
export const FIN = config.fines as Record<Fin, DefinicionFin>;

/** Un préstamo pedido para algo: mientras duran las obras y, después, lo que da y lo que cuesta. */
export interface Proyecto {
  id: string;
  fin: Fin;
  /** Cuándo se pidió y cuánto (dólares). */
  fecha: string;
  importe: number;
  /** El tipo de interés (tanto por uno) y a cuántos meses se devuelve. */
  tipo: number;
  plazoMeses: number;
  /** Los meses de obra que faltan, lo gastado hasta hoy y los meses que lleva parada. */
  quedan: number;
  gastado: number;
  parada?: number;
  /** Al terminar: cuándo, cómo ha salido y si se dejó a medias. */
  termina?: string;
  resultado?: 'bien' | 'regular' | 'mal';
  abandonada?: boolean;
  /** Lo que acaba ganando la economía (tanto por uno) y lo que cuesta conservarlo (dólares al año). */
  rinde: number;
  mantener: number;
  /** Lo que ha dado al Estado hasta hoy, y lo que le ha costado en intereses y conservación. */
  ganado: number;
  pagado: number;
}

/** ¿Siguen las obras? */
export const enObras = (p: Proyecto): boolean => p.termina === undefined && p.quedan > 0;

/** Un mes de las obras: llega una parte de cada préstamo y se gasta. Sin crédito, se paran. */
export function pagarObras(presupuesto: PresupuestoPais): void {
  for (const p of presupuesto.proyectos ?? []) {
    if (!enObras(p)) continue;
    if (!presupuesto.tesoro.abierto) {
      p.parada = (p.parada ?? 0) + 1;
      continue;
    }
    delete p.parada;
    const tramo = p.importe / FIN[p.fin].meses;
    // (El dinero no pasa por la tesorería: va a quien hace las obras.)
    emitirA(presupuesto, { tesoreria: 0 }, tramo, p.tipo, p.plazoMeses);
    p.gastado += tramo;
    p.quedan -= 1;
  }
}

/** Lo que se está gastando en obras y en ayudas a las familias (dólares, al ritmo de un año). */
export function gastoEnObras(presupuesto: Pick<PresupuestoPais, 'proyectos'>): {
  obras: number;
  hogares: number;
} {
  const gasto = { obras: 0, hogares: 0 };
  for (const p of presupuesto.proyectos ?? []) {
    if (!enObras(p) || p.parada) continue;
    const d = FIN[p.fin];
    gasto[d.hogares ? 'hogares' : 'obras'] += (12 * p.importe) / d.meses;
  }
  return gasto;
}
