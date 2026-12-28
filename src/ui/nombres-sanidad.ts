/** Cómo se dice lo que cambia una ley sanitaria o una medida para el personal (Fase 39). */
import { t } from '../i18n';
import {
  MEDIDAS_PERSONAL,
  MEDIDAS_SANIDAD,
  type CambioPersonal,
  type CambioSanidad,
  type MedidaPersonal,
  type ModeloSanitario,
} from '../sim/sanidad';
import { porCiento } from './gobierno-piezas';

const s = 'juego.sanidad';

/** El valor de una medida para el personal: «+15 %», «Nada»… */
export function valorPersonal(medida: MedidaPersonal, valor: number): string {
  if (medida === 'plazas') return porCiento(valor);
  if (valor <= 0) return t(`${s}.personal.nada`);
  return medida === 'incentivo' ? `+${porCiento(valor)}` : porCiento(valor);
}

/** Cada cambio en una línea: «Habitantes con sanidad pública: de 31 % a 60 %». */
export const describirSanidad = ({
  cambio,
  antes,
}: {
  cambio: CambioSanidad;
  antes: ModeloSanitario;
}): string[] =>
  MEDIDAS_SANIDAD.filter((x) => cambio[x] !== undefined).map((x) =>
    t('juego.leyPoblacion.cambia', {
      que: t(`${s}.medidas.${x}.nombre`),
      antes: porCiento(antes[x]),
      ahora: porCiento(cambio[x]!),
    }),
  );
/** «Plazas para estudiar: 150 %». */
export const describirPersonal = (cambio: CambioPersonal): string[] =>
  MEDIDAS_PERSONAL.filter((x) => cambio[x] !== undefined).map(
    (x) => `${t(`${s}.personal.medidas.${x}.nombre`)}: ${valorPersonal(x, cambio[x]!)}`,
  );
