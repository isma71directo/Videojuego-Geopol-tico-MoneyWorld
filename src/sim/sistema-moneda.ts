/**
 * Sistema de las monedas (Fase 27): cada mes, después de los tipos de interés y antes de la economía.
 * Decide la IA, se mueven las monedas, empiezan las crisis de divisas y sigue la fuga de dinero de
 * quien prepara la salida de su unión. Cada día, las leyes y las salidas que llegan a su fecha.
 */
import { empezarCrisis, hayCrisis } from './crisis-divisas';
import type { Sistema } from './motor';
import { avanzarMonedas } from './moneda';
import { decidirMonedaComoIa } from './politica-cambiaria';
import { avanzarSalidas, mesDeLasSalidas } from './salida-union';
import { esUnion } from './uniones';

export const sistemaMoneda: Sistema = (pasos, partida, azar) => {
  const { monedas } = partida;
  if (!monedas) return;
  for (const paso of pasos) {
    if (paso.ritmo === 'diario') avanzarSalidas(partida, paso.fecha, azar);
    if (paso.ritmo !== 'mensual') continue;
    mesDeLasSalidas(partida, azar);
    for (const [banco, moneda] of Object.entries(monedas)) {
      moneda.intervenido = 0;
      if (esUnion(banco) || banco === partida.jugador.paisId) continue;
      decidirMonedaComoIa(partida, banco, azar);
    }
    avanzarMonedas(partida, paso.fecha);
    for (const banco of Object.keys(monedas)) {
      if (hayCrisis(partida, banco, paso.fecha)) empezarCrisis(partida, banco, paso.fecha, azar);
    }
  }
};
