/** Los datos de una noticia sobre los servicios secretos (Fase 60). */
import { formatearFechaLarga } from '../compartido/fechas';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import type { TipoOperacion } from '../sim/operaciones-secretas';
import { nombrePais } from './hechos-vista';

const n = 'juego.secretos.noticia';
const o = 'juego.secretos.operaciones.tipos';
/** «Sobornar a cargos públicos». */
export const nombreOperacion = (tipo: TipoOperacion): string => t(`${o}.${tipo}.nombre`);

export function datosDeSecretos({
  secretos: h,
}: Pick<Acontecimiento, 'secretos'>): Record<string, string> {
  if (!h) return {};
  const { operacion: tipo, respuesta, creen } = h;
  const paisCon = h.con ? nombrePais(h.con) : '';
  const en = { pais: paisCon };
  return {
    paisCon,
    ...(tipo
      ? {
          operacion: nombreOperacion(tipo),
          operacionTitular: t(`${o}.${tipo}.${h.salio ? 'bien' : 'mal'}`, en),
          operacionTexto: t(`${o}.${tipo}.${h.salio ? 'logra' : 'falla'}`, en),
          operacionSale: t(`${o}.${tipo}.sale`, en),
        }
      : {}),
    ...(h.hasta ? { hasta: formatearFechaLarga(h.hasta) } : {}),
    ...(respuesta
      ? {
          respuesta: t(
            `${n}.respuesta.${respuesta}${creen === undefined ? '' : creen ? '.bien' : '.mal'}`,
          ),
        }
      : {}),
    ...(h.paso ? { pasoPresion: t(`${n}.paso.${h.paso}`, en) } : {}),
    ...(h.agentes
      ? { agentes: t(`${n}.${h.agentes === 1 ? 'uno' : 'varios'}`, { n: String(h.agentes) }) }
      : {}),
  };
}
