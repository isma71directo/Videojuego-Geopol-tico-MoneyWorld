/** Cómo se dice lo que cambia una ley de familias (tarea f35-t3). */
import { dolares, enteros } from '../compartido/formato';
import { t } from '../i18n';
import type { CambioFamilias, PoliticaFamilias } from '../sim/familias';
import { porCiento } from './gobierno-piezas';

const f = 'juego.familias';
export type MedidaFamilias = keyof PoliticaFamilias;
export const MEDIDAS_FAMILIAS = [
  'ayuda',
  'permiso',
  'guarderias',
  'planificacion',
  'retorno',
] as const satisfies readonly MedidaFamilias[];

/** El valor de una medida: dólares, semanas o tanto por ciento. */
export function valorDeMedida(medida: MedidaFamilias, valor: number): string {
  if (medida === 'ayuda') return t(`${f}.alMes`, { dinero: dolares(valor) });
  if (medida === 'permiso') return t(`${f}.semanas`, { n: enteros(Math.round(valor)) });
  if (medida === 'retorno') return dolares(valor);
  return porCiento(valor);
}

/** Cada cambio en una línea: «Ayuda por hijo: de 30 $ al mes a 100 $ al mes». */
export const describirFamilias = ({
  cambio,
  antes,
}: {
  cambio: CambioFamilias;
  antes: PoliticaFamilias;
}): string[] =>
  MEDIDAS_FAMILIAS.filter((x) => cambio[x] !== undefined).map((x) =>
    t('juego.leyPoblacion.cambia', {
      que: t(`${f}.medidas.${x}.nombre`),
      antes: valorDeMedida(x, antes[x]),
      ahora: valorDeMedida(x, cambio[x]!),
    }),
  );
