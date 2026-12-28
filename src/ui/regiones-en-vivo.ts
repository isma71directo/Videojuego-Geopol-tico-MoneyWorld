/**
 * Los datos de las regiones en la partida (tarea f36-t2), para las capas del mapa y la ficha de cada
 * región: sus habitantes de ahora, lo que producen (en dólares de 2010, como la capa de riqueza) y lo que
 * ha cambiado su población.
 */
import type { Partida } from '../sim/partida';
import { conTerritorio, paroPorRegion } from '../sim/regiones';
import type { DatosRegion } from './ficha-region';
import { cambioDesde2010 } from './regiones-vista';

/** Los datos de 2010 con lo de ahora en los países que tienen regiones en la partida. */
export function regionesEnVivo(
  partida: Partida,
  de2010: Readonly<Record<string, DatosRegion>>,
): Record<string, DatosRegion> {
  const vivas: Record<string, DatosRegion> = { ...de2010 };
  for (const [pais, estado] of Object.entries(partida.paises)) {
    if (!conTerritorio(estado)) continue;
    const { regiones } = estado.territorio;
    const total = Object.values(regiones).reduce((t, { hab }) => t + hab, 0);
    const cambio = cambioDesde2010(pais, estado);
    const paro = paroPorRegion(estado);
    for (const [id, { hab, renta, urb }] of Object.entries(regiones)) {
      vivas[id] = {
        poblacion: hab,
        pib: total > 0 ? (estado.economia.pib * hab * renta) / total : null,
        cambio: 100 * cambio[id]!,
        paro: 100 * paro[id]!,
        ciudades: 100 * urb,
      };
    }
  }
  return vivas;
}
