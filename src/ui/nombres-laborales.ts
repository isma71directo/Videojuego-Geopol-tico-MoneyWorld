/** Cómo se dice lo que cambia una ley laboral (Fase 37). */
import { enteros } from '../compartido/formato';
import { t } from '../i18n';
import {
  MEDIDAS_LABORALES,
  type CambioLaboral,
  type MedidaLaboral,
  type PoliticaLaboral,
} from '../sim/laboral';
import { porCiento } from './gobierno-piezas';

const l = 'juego.laboral';

/** El valor de una medida: horas, días, meses o tanto por ciento. */
export function valorLaboral(medida: MedidaLaboral, valor: number): string {
  if (medida === 'jornada' || medida === 'despido' || medida === 'duracion') {
    return t(`${l}.unidades.${medida}`, { n: enteros(Math.round(valor)) });
  }
  if (medida === 'minimo' && valor === 0) return t(`${l}.sinMinimo`);
  return porCiento(valor);
}

/** Cada cambio en una línea: «Jornada máxima: de 40 horas a 37 horas». */
export const describirLaboral = ({
  cambio,
  antes,
}: {
  cambio: CambioLaboral;
  antes: PoliticaLaboral;
}): string[] =>
  MEDIDAS_LABORALES.filter((x) => cambio[x] !== undefined).map((x) =>
    t('juego.leyPoblacion.cambia', {
      que: t(`${l}.medidas.${x}.nombre`),
      antes: valorLaboral(x, antes[x]),
      ahora: valorLaboral(x, cambio[x]!),
    }),
  );
