/** Los nombres y las cifras de lo que se decide sobre el agua (Fase 49), para las noticias y los avisos. */
import { enteros } from '../compartido/formato';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import type { HechoAgua } from '../sim/decidir-agua';
import { nombreRegion } from '../sim/regiones';

const g = 'juego.agua';

/** «ayuda a modernizar el regadío», «limita el agua que se saca de los pozos»… */
function loQueDecide(h: HechoAgua): string {
  const n = `${g}.noticia`;
  if (h.corta) return t(`${n}.corta.${h.corta[1]}`);
  if (h.tierra) return t(`${n}.tierra.${h.tierra[1]}`);
  for (const k of ['riego', 'pozos'] as const) {
    const cambia = h[k];
    if (!cambia) continue;
    const [antes, ahora] = cambia;
    return t(`${n}.${k}.${ahora === 0 ? 'quita' : ahora > antes ? 'sube' : 'baja'}`);
  }
  return '';
}
/** Lo que hace falta para el titular. */
export function datosDeAgua(
  { agua: h }: Pick<Acontecimiento, 'agua'>,
  pais: string,
): Record<string, string> {
  if (!h) return {};
  return {
    decisionAgua: loQueDecide(h),
    aguaDe: h.de ? nombreRegion(h.de) : '',
    aguaA: h.a ? nombreRegion(h.a) : '',
    // (En un país sin regiones, en el país entero.)
    ...(h.region === '' ? { region: pais } : {}),
  };
}
const porCiento = (n: number): string => `${Math.round(100 * n)} %`;
/** Las cifras de un hecho sobre el agua. */
export function cifrasDeAgua(
  h: HechoAgua | undefined,
): [id: string, valor: string, tono: 'bien' | 'mal' | 'neutro'][] {
  if (!h) return [];
  const cifras: ReturnType<typeof cifrasDeAgua> = [];
  if (h.hm3) cifras.push(['aguaTrasvase', `${enteros(h.hm3)} hm³`, 'neutro']);
  if (h.meses)
    cifras.push(['aguaMeses', t('juego.infraestructuras.meses', { n: h.meses }), 'neutro']);
  for (const u of ['hogares', 'campo', 'industria'] as const) {
    const n = h.falta?.[u] ?? 0;
    if (n >= 0.005) {
      const id = { hogares: 'aguaHogares', campo: 'aguaCampo', industria: 'aguaIndustria' }[u];
      cifras.push([id, porCiento(n), 'mal']);
    }
  }
  return cifras;
}
