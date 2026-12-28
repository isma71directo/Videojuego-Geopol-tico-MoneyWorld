/** Lo que se recuerda de otro (Fase 34; entre países, Fase 58): los puntos se van olvidando. Motor puro. */
export interface Recuerdo {
  tipo: string;
  fecha: string;
  puntos: number;
  hasta: string;
}
/** Lo que queda de un recuerdo: se va borrando poco a poco. */
export function puntosDelRecuerdo({ fecha, hasta, puntos }: Recuerdo, hoy: string): number {
  const total = Date.parse(hasta) - Date.parse(fecha);
  const queda = Date.parse(hasta) - Date.parse(hoy);
  return total > 0 ? puntos * Math.min(1, Math.max(0, queda / total)) : 0;
}
