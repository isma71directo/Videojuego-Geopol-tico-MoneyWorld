/** Cómo se dice lo que cambia una ley de educación o una medida para los profesores (Fase 41). */
import { t } from '../i18n';
import {
  MEDIDAS_EDUCACION,
  MEDIDAS_EDUCATIVAS,
  type CambioEducacion,
  type CambioPoliticaEducativa,
  type MedidaEducacion,
  type MedidaEducativa,
  type SistemaEducativo,
} from '../sim/educacion';
import { cambioPorCiento, porCiento } from './gobierno-piezas';

const s = 'juego.educacion';

/** «Hasta los 16 años», «32 %». */
export const valorEducacion = (medida: MedidaEducacion, valor: number): string =>
  medida === 'obligatoria'
    ? t(`${s}.hastaLos`, { n: String(Math.round(valor)) })
    : porCiento(valor);
/** «Como en 2010», «+15 %», «150 %». */
export function valorEducativo(medida: MedidaEducativa, valor: number): string {
  if (medida === 'fp' || medida === 'plazas') return porCiento(valor);
  return Math.abs(valor) < 0.005 ? t(`${s}.profesores.igual`) : cambioPorCiento(valor);
}

/** Cada cambio en una línea: «Edad obligatoria: de hasta los 16 años a hasta los 18 años». */
export const describirEducacion = ({
  cambio,
  antes,
}: {
  cambio: CambioEducacion;
  antes: SistemaEducativo;
}): string[] =>
  MEDIDAS_EDUCACION.filter((x) => cambio[x] !== undefined).map((x) =>
    x === 'obligatoria'
      ? t(`${s}.cambiaEdad`, {
          antes: String(Math.round(antes.obligatoria)),
          ahora: String(Math.round(cambio.obligatoria!)),
        })
      : t('juego.leyPoblacion.cambia', {
          que: t(`${s}.medidas.${x}.nombre`),
          antes: porCiento(antes[x]),
          ahora: porCiento(cambio[x]!),
        }),
  );
/** «Profesores de más o de menos: +15 %». */
export const describirPoliticaEducativa = (cambio: CambioPoliticaEducativa): string[] =>
  MEDIDAS_EDUCATIVAS.filter((x) => cambio[x] !== undefined).map(
    (x) => `${t(`${s}.profesores.medidas.${x}.nombre`)}: ${valorEducativo(x, cambio[x]!)}`,
  );
