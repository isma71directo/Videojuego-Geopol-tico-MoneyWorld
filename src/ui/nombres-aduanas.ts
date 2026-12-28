/** Los nombres de lo que se decide y de lo que pasa en las aduanas (0.60.3), y cómo se cuenta en las noticias. */
import { formatearFechaLarga } from '../compartido/fechas';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import type { Foco, NivelControl, PlanAduanas, SucesoAduana } from '../sim/aduanas';

const v = 'juego.aduanas';

export const nombreControl = (nivel: NivelControl): string => t(`${v}.niveles.${nivel}`);
export const nombreFoco = (foco: Foco | undefined): string => t(`${v}.focos.${foco ?? 'nada'}`);
export const horas = (n: number): string =>
  t(`${v}.horas`, { n: (n < 10 ? n.toFixed(1) : String(Math.round(n))).replace('.', ',') });
/** «Un alijo de drogas», «Un caso de sobornos en las aduanas». */
export const nombreSuceso = ({ que, de }: SucesoAduana): string =>
  t(que === 'alijo' ? `${v}.suceso.alijos.${de ?? 'drogas'}` : `${v}.suceso.soborno`);
const describirPlan = ({ nivel, foco, rapida }: PlanAduanas): string =>
  [
    t(`${v}.noticia.nivel.${nivel}`),
    ...(foco ? [t(`${v}.noticia.foco.${foco}`)] : []),
    ...(rapida ? [t(`${v}.noticia.rapida`)] : []),
  ].join(' ');

export function datosDeAduanas({
  comercio: h,
}: Pick<Acontecimiento, 'comercio'>): Record<string, string> {
  const a = h?.aduanas;
  if (!a) return {};
  const { plan, suceso, salida, sale } = a;
  const como = sale === undefined ? salida : `${salida}.${sale ? 'bien' : 'mal'}`;
  return {
    aduanaPlan: plan ? describirPlan(plan) : '',
    aduanaSuceso: suceso ? nombreSuceso(suceso) : '',
    aduanaFecha: suceso ? formatearFechaLarga(suceso.hasta) : '',
    aduanaSalida: salida ? t(`${v}.noticia.salida.${como}`) : '',
    aduanaHoras: a.horas === undefined ? '' : horas(a.horas),
  };
}
