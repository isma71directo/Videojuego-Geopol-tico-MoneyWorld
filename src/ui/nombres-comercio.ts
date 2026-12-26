/** Cómo se cuentan las noticias del comercio con otros países (Fase 56): sus nombres y sus cifras. */
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import { porCiento } from './gobierno-piezas';
import { nombrePais } from './hechos-vista';
import { nombreRama } from './nombres-ramas';

const v = 'juego.comercio.noticia';

export function datosDeComercio({
  comercio: h,
}: Pick<Acontecimiento, 'comercio'>): Record<string, string> {
  if (!h) return {};
  return {
    paisCon: h.con ? nombrePais(h.con) : '',
    sectorComercio: h.rama ? nombreRama(h.rama).toLocaleLowerCase('es') : '',
    parteComercio: porCiento(h.parte ?? 0),
    cambioComercio: porCiento(Math.abs(h.cambio ?? 0)),
    comoSale: h.medias ? t(`${v}.medias`) : t(`${v}.bien`),
    seguroTitular: t(`${v}.seguro.${h.seguro ?? 0}.titular`),
    seguroTexto: t(`${v}.seguro.${h.seguro ?? 0}.texto`),
  };
}
export function cifrasDeComercio(
  h: Acontecimiento['comercio'],
): [id: string, valor: string, tono: 'bien' | 'mal' | 'neutro'][] {
  if (!h) return [];
  const cifras: ReturnType<typeof cifrasDeComercio> = [];
  if (h.ventas)
    cifras.push([
      h.ventas > 0 ? 'comercioNuevas' : 'comercioPerdidas',
      dolares(Math.abs(h.ventas)),
      h.ventas > 0 ? 'bien' : 'mal',
    ]);
  if (h.parte) cifras.push(['comercioParte', porCiento(h.parte), 'neutro']);
  return cifras;
}
