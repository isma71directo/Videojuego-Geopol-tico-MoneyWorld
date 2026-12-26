/** Los nombres y las cifras de lo que se decide sobre la vivienda (Fase 49), para las noticias y los avisos. */
import { enteros } from '../compartido/formato';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import type { HechoVivienda } from '../sim/decidir-vivienda';

const v = 'juego.vivienda';

/** «limita más el precio del alquiler», «abre albergues para las personas sin hogar»… */
function loQueDecide(h: HechoVivienda): string {
  const n = `${v}.noticia`;
  if (h.techo) return t(`${n}.techo.${h.techo[1]}`);
  for (const k of ['limite', 'ayuda', 'turismo', 'suelo'] as const) {
    const cambia = h[k];
    if (!cambia) continue;
    const [antes, ahora] = cambia;
    return t(`${n}.${k}.${ahora === 0 ? 'quita' : ahora > antes ? 'sube' : 'baja'}`);
  }
  return '';
}
/** Lo que hace falta para el titular. */
export function datosDeVivienda(
  { vivienda: h }: Pick<Acontecimiento, 'vivienda'>,
  pais: string,
): Record<string, string> {
  if (!h) return {};
  return {
    decisionVivienda: loQueDecide(h),
    // (En un país sin regiones, en el país entero.)
    ...(h.vende && !h.region ? { region: pais } : {}),
  };
}
/** Las cifras de un hecho sobre la vivienda. */
export function cifrasDeVivienda(
  h: HechoVivienda | undefined,
): [id: string, valor: string, tono: 'bien' | 'mal' | 'neutro'][] {
  return h?.vende ? [['viviendasVendidas', enteros(h.vende), 'neutro']] : [];
}
