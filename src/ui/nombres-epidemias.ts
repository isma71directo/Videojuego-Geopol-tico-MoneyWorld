/** Cómo se cuenta una epidemia (Fase 40): su nombre y lo que ha pasado con ella en un país. */
import { enteros } from '../compartido/formato';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import type { Epidemia } from '../sim/epidemias';

const e = 'juego.sanidad.epidemias';

/** «Neumonía vírica de 2013». */
export const nombreEpidemia = ({ tipo, desde }: Pick<Epidemia, 'tipo' | 'desde'>): string =>
  t(`${e}.nombre`, { tipo: t(`${e}.tipos.${tipo}.nombre`), anio: desde.slice(0, 4) });

/** Los datos de una epidemia para el titular y el texto de lo que ha pasado. */
export function datosDeLaEpidemia({
  epidemia,
}: Pick<Acontecimiento, 'epidemia'>): Record<string, string> {
  if (!epidemia) return {};
  const { tipo, muertes = 0, porMillon = 0, demas = 0 } = epidemia;
  const numero = (n: number): string => enteros(Math.round(n));
  return {
    enfermedad: t(`${e}.tipos.${tipo}.nombre`),
    contra: t(`${e}.tipos.${tipo}.contra`),
    queEs: t(`${e}.tipos.${tipo}.texto`),
    muertes: numero(muertes),
    porMillon: numero(porMillon),
    demas: numero(demas),
  };
}
