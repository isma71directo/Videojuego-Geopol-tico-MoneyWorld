/** Los nombres de lo que pasa con la fama de los productos (0.60.3) y cómo se cuenta en las noticias. */
import { formatearFechaLarga } from '../compartido/fechas';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import type { NivelMarca, QuePasa } from '../sim/marcas';
import { porCiento } from './gobierno-piezas';
import { bienEnFrase } from './nombres-bienes';

const v = 'juego.marcas';

export const nombreNivelMarca = (nivel: NivelMarca): string => t(`${v}.niveles.${nivel}`);
export const loQuePasa = (que: QuePasa): string => t(`${v}.que.${que}`);
/** «Muy buena», «Buena», «Normal»… según la fama. */
export const comoEsLaFama = (fama: number): string =>
  t(`${v}.como.${fama >= 80 ? 4 : fama >= 62 ? 3 : fama >= 45 ? 2 : fama >= 30 ? 1 : 0}`);

export function datosDeMarcas({
  comercio: h,
}: Pick<Acontecimiento, 'comercio'>): Record<string, string> {
  const m = h?.marca;
  if (!m) return {};
  const n = `${v}.noticia`;
  const { salida, cree } = m;
  const como = salida === 'negar' ? `negar.${cree ? 'bien' : 'mal'}` : (salida ?? 'nada');
  return {
    marcaBien: bienEnFrase(m.bien),
    marcaPasa: m.que ? loQuePasa(m.que) : '',
    marcaFecha: m.hasta ? formatearFechaLarga(m.hasta) : '',
    marcaPlan: [t(`${n}.plan.${m.nivel ?? 0}`), ...(m.sello ? [t(`${n}.sello`)] : [])].join(' '),
    marcaSalida: m.que ? t(`${n}.salida.${como}`) : '',
    marcaRival: t(`${n}.rival.${(h.parte ?? 0) > 0.006 ? 'gana' : 'nada'}`, {
      n: porCiento(h.parte ?? 0),
    }),
  };
}
export function cifrasDeMarcas({
  marca: m,
}: NonNullable<Acontecimiento['comercio']>): [
  id: string,
  valor: string,
  tono: 'bien' | 'mal' | 'neutro',
][] {
  return m?.fama === undefined ? [] : [['marcaFama', String(m.fama), 'neutro']];
}
