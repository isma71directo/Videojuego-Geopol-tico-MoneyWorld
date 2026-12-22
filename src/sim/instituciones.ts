/**
 * Las instituciones de cada país en 2010, de 0 a 1: de ellas salen los servicios con los que
 * empieza cada ministerio (servicios.ts). Después, todo depende de lo que gaste y decida cada
 * gobierno y de lo que le pase. Motor puro, sin interfaz; parámetros en config/instituciones.json.
 */
import config from './config/instituciones.json';
import type { MercadoDeuda } from './deuda';

export function institucionesDe2010(
  id: string,
  mercado: Pick<MercadoDeuda, 'pibPerCapita2010' | 'estabilidad'> | null,
): number {
  if (!mercado) return config.base;
  const ajuste = (config.ajustes as Record<string, number>)[id] ?? 0;
  const calidad =
    config.base +
    config.renta * Math.log(Math.max(200, mercado.pibPerCapita2010) / config.rentaReferencia) +
    (config.estabilidad * mercado.estabilidad) / 50 +
    ajuste;
  return Math.min(1, Math.max(0, calidad));
}
