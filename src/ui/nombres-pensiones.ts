/** Cómo se dice lo que cambia una reforma de las pensiones (Fase 38). */
import { t } from '../i18n';
import {
  MEDIDAS_PENSIONES,
  type CambioPensiones,
  type MedidaPensiones,
  type PoliticaPensiones,
} from '../sim/pensiones';
import { porCiento } from './gobierno-piezas';

const p = 'juego.pensiones';
const decimas = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });

/** Una edad: «65 años» o «65,4 años». */
export const edadEnAnios = (edad: number): string => t(`${p}.anios`, { n: decimas.format(edad) });

/** El valor de una medida: años o tanto por ciento; del fondo, lo que se mete o se saca. */
export function valorPensiones(medida: MedidaPensiones, valor: number): string {
  if (medida === 'edad') return edadEnAnios(valor);
  if (medida !== 'ahorro') return porCiento(valor);
  if (Math.abs(valor) < 1e-6) return t(`${p}.fondo.nada`);
  return t(`${p}.fondo.${valor > 0 ? 'mete' : 'saca'}`, {
    parte: `${decimas.format(100 * Math.abs(valor))} %`,
  });
}

/** Cada cambio en una línea: «Edad de jubilación: de 65 años a 67 años». */
export const describirPensiones = ({
  cambio,
  antes,
}: {
  cambio: CambioPensiones;
  antes: PoliticaPensiones;
}): string[] =>
  MEDIDAS_PENSIONES.filter((x) => cambio[x] !== undefined).map((x) =>
    x === 'ahorro'
      ? t(`${p}.fondo.cambia`, { que: valorPensiones(x, cambio[x]!).toLocaleLowerCase('es') })
      : t('juego.leyPoblacion.cambia', {
          que: t(`${p}.medidas.${x}.nombre`),
          antes: valorPensiones(x, antes[x]),
          ahora: valorPensiones(x, cambio[x]!),
        }),
  );
