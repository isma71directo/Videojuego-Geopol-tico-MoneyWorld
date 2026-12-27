/** Los datos de una noticia sobre los servicios secretos (Fase 60). */
import { formatearFechaLarga } from '../compartido/fechas';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import { esAtaque } from '../sim/contraespionaje';
import type { TipoOperacion } from '../sim/operaciones-secretas';
import { nombrePais } from './hechos-vista';

const n = 'juego.secretos.noticia';
const o = 'juego.secretos.operaciones.tipos';
/** «Sobornar a cargos públicos». */
export const nombreOperacion = (tipo: TipoOperacion): string => t(`${o}.${tipo}.nombre`);

/** «1 agente», «4 agentes». */
export const cuantosAgentes = (cuantos: number): string =>
  t(`${n}.${cuantos === 1 ? 'uno' : 'varios'}`, { n: String(cuantos) });
export function datosDeSecretos({
  secretos: h,
  pais,
}: Pick<Acontecimiento, 'secretos' | 'pais'>): Record<string, string> {
  if (!h) return {};
  const { operacion: tipo, respuesta, creen } = h;
  const paisCon = h.con ? nombrePais(h.con) : '';
  const en = { pais: paisCon };
  const agentes = cuantosAgentes(h.agentes ?? 0);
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
    ...(h.agentes ? { agentes } : {}),
    ...(tipo && esAtaque(tipo)
      ? {
          ataqueTitular: t(`${n}.ataque.${tipo}.titular`, { pais: nombrePais(pais) }),
          ataqueQue: t(`${n}.ataque.${tipo}.que`),
          ataqueTexto: h.con ? t(`${n}.autor`, en) : t(`${n}.sinAutor`),
        }
      : {}),
    ...(h.salida
      ? {
          redTitular: t(`${n}.salida.${h.salida}.titular`, { agentes, paisCon }),
          redTexto: t(`${n}.salida.${h.salida}.texto`),
        }
      : {}),
    ...(h.que ? { presosTitular: t(`${n}.presos.${h.que}`, { agentes, paisCon }) } : {}),
  };
}
