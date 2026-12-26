/** Los productos que se venden entre países (Fase 57): cómo se llaman, su icono, sus cantidades y su precio. */
import type { NombreIcono } from '../av/iconos';
import { enteros } from '../compartido/formato';
import { t } from '../i18n';
import { esCombustible, esMineral, unidadDe, type Bien, type BienDeSector } from '../sim/bienes';
import { enToneladas, ICONO_RECURSO, nombreRecurso } from './nombres-recursos';

const b = 'juego.contratos';

const ICONO_BIEN: Readonly<Record<BienDeSector, NombreIcono>> = {
  cereales: 'saco',
  carne: 'filete',
  pescado: 'pez',
  madera: 'madera',
  alimentos: 'alimentos',
  ropa: 'camiseta',
  quimicos: 'bidon',
  medicinas: 'pastilla',
  acero: 'bobina',
  coches: 'coche',
  aviones: 'avion',
  armas: 'tanque',
  electronica: 'televisor',
  maquinas: 'excavadora',
};
export const iconoBien = (bien: Bien): NombreIcono =>
  esCombustible(bien) || esMineral(bien) ? ICONO_RECURSO[bien] : ICONO_BIEN[bien];
export const nombreBien = (bien: Bien): string =>
  esCombustible(bien) || esMineral(bien) ? nombreRecurso(bien) : t(`${b}.bienes.${bien}`);
/** En medio de una frase. */
export const bienEnFrase = (bien: Bien): string => nombreBien(bien).toLocaleLowerCase('es');

const conComa = (n: number): string =>
  n.toLocaleString('es-ES', {
    maximumFractionDigits: n < 10 ? 2 : n < 100 ? 1 : 0,
    useGrouping: 'always',
  });
/** «300.000 coches», «1,2 millones de barriles», «450 millones de m³». */
export function cantidadDeBien(bien: Bien, cantidad: number): string {
  const unidad = unidadDe(bien);
  if (unidad === 'toneladas') return enToneladas(cantidad);
  const n = unidad === 'milesM3' ? 1000 * cantidad : cantidad;
  const que = t(`${b}.unidades.${unidad}`);
  if (n >= 1e6) return t(`${b}.millones`, { n: conComa(n / 1e6), que });
  return `${enteros(n >= 1000 ? Number(n.toPrecision(3)) : n)} ${que}`;
}
/** «16.500 $ por coche», «80,5 $ por barril». */
export const precioDeBien = (bien: Bien, precio: number): string =>
  t(`${b}.precioPor`, {
    precio: precio.toLocaleString('es-ES', {
      maximumFractionDigits: precio < 1000 ? 1 : 0,
      useGrouping: 'always',
    }),
    una: t(`${b}.porUna.${unidadDe(bien)}`),
  });
