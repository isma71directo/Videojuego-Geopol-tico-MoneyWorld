/** Los nombres de las leyes sobre las tiendas (0.60.3) y cómo se cuentan en las noticias. */
import { enteros, dolares } from '../compartido/formato';
import { formatearFechaLarga } from '../compartido/fechas';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import { LEYES_TIENDAS, type CambioTiendas, type LeyTiendas } from '../sim/tiendas';
import { nombrePais } from './hechos-vista';

const v = 'juego.tiendas';

export const nombreLeyTiendas = (ley: LeyTiendas): string => t(`${v}.leyes.${ley}.nombre`);
export const nivelLeyTiendas = (ley: LeyTiendas, nivel: number): string =>
  t(`${v}.leyes.${ley}.niveles.${nivel}`);
/** «Horarios: libertad de horarios», una línea por cada ley que cambia. */
export const describirTiendas = (cambio: CambioTiendas): string[] =>
  LEYES_TIENDAS.flatMap((ley) => {
    const nivel = cambio[ley];
    return nivel === undefined
      ? []
      : [`${nombreLeyTiendas(ley)}: ${nivelLeyTiendas(ley, nivel).toLocaleLowerCase('es')}`];
  });

export function datosDeTiendas({
  tiendas: h,
}: Pick<Acontecimiento, 'tiendas'>): Record<string, string> {
  if (!h) return {};
  const n = `${v}.noticia`;
  const { cadena, salida, acepta } = h;
  const como = salida === 'condiciones' ? `condiciones.${acepta ? 'bien' : 'mal'}` : salida;
  return {
    leyTiendas: h.cambio ? `${describirTiendas(h.cambio).join('. ')}.` : '',
    ayudaTiendas: t(`${n}.ayuda.${h.ayuda ?? 0}`),
    cadenaPais: cadena ? nombrePais(cadena.de) : '',
    cadenaTiendas: cadena ? enteros(cadena.tiendas) : '',
    cadenaEmpleos: cadena ? enteros(cadena.empleos) : '',
    cadenaFecha: cadena ? formatearFechaLarga(cadena.hasta) : '',
    cadenaSalida: como ? t(`${n}.cadena.${como}`) : '',
  };
}
export const dineroAlAnio = (n: number): string => t(`${v}.alAnio`, { n: dolares(n) });
