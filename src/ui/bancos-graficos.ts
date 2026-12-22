/** Economía › Bancos, los gráficos: el precio de la vivienda y el crédito mes a mes (tarea f28-t1). */
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import type { Banca } from '../sim/banca';
import { apartadoEvolucion } from './evolucion';

export function graficosBancos(
  { vivienda, serieCredito }: Banca,
  ahora: number,
  motivo: 'mes' | 'eleccion' | null,
  alElegir: () => void,
): HTMLElement {
  const e = 'juego.bancos.evolucion';
  return apartadoEvolucion(t(`${e}.titulo`), ahora, motivo, alElegir, [
    {
      icono: 'venta-casa',
      titulo: t(`${e}.vivienda`),
      unidad: t(`${e}.indice`),
      serie: vivienda.serie,
      opciones: { aireMinimo: 4 },
    },
    {
      icono: 'banco',
      titulo: t(`${e}.credito`),
      unidad: t(`${e}.creditoUnidad`),
      serie: serieCredito,
      opciones: { formatoY: dolares, aireMinimo: 0.05 * (serieCredito[0] ?? 0) },
    },
  ]);
}
