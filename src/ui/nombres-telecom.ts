/** Los nombres y las cifras de lo que se decide o pasa con internet (Fase 48), para las noticias y los avisos. */
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import type { HechoTelecom } from '../sim/decidir-telecom';
import { nombreRegion } from '../sim/regiones';

const v = 'juego.internet';
export const nombreObjetivo = (objetivo: NonNullable<HechoTelecom['objetivo']>): string =>
  t(`${v}.ataque.nombres.${objetivo}`);

/** «abre la red de internet a varias empresas», «lleva la fibra a Extremadura»… */
function loQueDecide(h: HechoTelecom, pais: string): string {
  const n = `${v}.noticia`;
  if (h.responde) return t(`${n}.${h.falla ? 'falla' : h.responde}`);
  if (h.que) {
    const region = h.region ? nombreRegion(h.region) : pais;
    return t(`${n}.${h.deja ? 'cancela' : 'despliega'}.${h.que}`, { region });
  }
  if (h.control) return t(`${n}.control.${h.control[1]}`);
  if (h.dueno) return t(`${n}.dueno.${h.dueno[1]}`);
  for (const [k, clave] of [
    ['ayuda', 'ayuda'],
    ['obliga', 'obliga'],
    ['ciber', 'ciber'],
    ['ayudaCentros', 'centros'],
  ] as const) {
    const cambia = h[k];
    if (cambia) return t(`${n}.${clave}${cambia[1] > cambia[0] ? 'Sube' : 'Baja'}`);
  }
  return '';
}
/** Lo que hace falta para el titular. */
export function datosDeInternet(
  { telecom: h, tipo }: Pick<Acontecimiento, 'telecom' | 'tipo'>,
  pais: string,
): Record<string, string> {
  if (!h) return {};
  return {
    decisionInternet: loQueDecide(h, pais),
    redMovil: h.red ? `${h.red}G` : '',
    redInternet: tipo === 'internetRegion' && h.que ? t(`${v}.noticia.llega.${h.que}`) : '',
    // (En un país sin regiones, llega al país entero.)
    ...(h.que && !h.region ? { region: pais } : {}),
  };
}
/** Las cifras de un hecho sobre internet. */
export function cifrasDeInternet(
  h: HechoTelecom | undefined,
): [id: string, valor: string, tono: 'bien' | 'mal' | 'neutro'][] {
  if (!h) return [];
  const meses = (n: number): string => t('juego.infraestructuras.meses', { n: String(n) });
  const salida: [string, string, 'bien' | 'mal' | 'neutro'][] = [];
  if (h.objetivo) salida.push(['ataqueObjetivo', nombreObjetivo(h.objetivo), 'mal']);
  if (h.rescate) salida.push(['ataqueRescate', dolares(h.rescate), 'mal']);
  if (h.objetivo && h.meses) salida.push(['ataqueMeses', meses(h.meses), 'mal']);
  if (h.meta) salida.push(['internetCobertura', `${Math.round(100 * h.meta)} %`, 'bien']);
  if (h.que && h.meses) salida.push(['internetMeses', meses(h.meses), 'neutro']);
  if (h.ingreso) salida.push(['internetIngreso', dolares(h.ingreso), 'bien']);
  return salida;
}
