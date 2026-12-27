/** Los datos de una noticia sobre los servicios secretos (Fase 60). */
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import { nombrePais } from './hechos-vista';

const n = 'juego.secretos.noticia';

export function datosDeSecretos({
  secretos: h,
}: Pick<Acontecimiento, 'secretos'>): Record<string, string> {
  if (!h) return {};
  return {
    paisCon: h.con ? nombrePais(h.con) : '',
    ...(h.agentes
      ? { agentes: t(`${n}.${h.agentes === 1 ? 'uno' : 'varios'}`, { n: String(h.agentes) }) }
      : {}),
  };
}
