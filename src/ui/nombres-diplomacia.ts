/** Cómo se cuentan las relaciones con otros países y la imagen del país (Fase 58): sus nombres, sus noticias y sus cifras. */
import { formatearFechaLarga } from '../compartido/fechas';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import type { NivelEmbajada } from '../sim/embajadas';
import type { MotivoImagen } from '../sim/imagen';
import type { TemaCumbre } from '../sim/viajes';
import { nombrePais } from './hechos-vista';

const v = 'juego.diplomacia';
export const nombreMotivoImagen = (motivo: MotivoImagen): string =>
  t(`${v}.imagen.motivos.${motivo}`);
/** «Francia, Italia y Suecia». */
export const listaDePaises = (ids: readonly string[]): string =>
  new Intl.ListFormat('es').format(ids.map((id) => nombrePais(id)));
/** Una nota, sin decimales si no hacen falta. */
export const notaDeImagen = (n: number): string => Math.round(n).toLocaleString('es-ES');

export const nombreEmbajada = (nivel: NivelEmbajada): string => t(`${v}.embajadas.${nivel}`);
/** «economía y empleo». */
export const temaDeCumbre = (tema: TemaCumbre): string => t(`${v}.temasCumbre.${tema}`);

/** Los datos de una noticia sobre embajadas, visitas y cumbres (Fase 59). */
export function datosDeDiplomacia({
  pais,
  diplomacia: h,
}: Pick<Acontecimiento, 'pais' | 'diplomacia'>): Record<string, string> {
  if (!h) return {};
  const n = `${v}.noticia`;
  const [suyo, otro] = [nombrePais(pais), h.con ? nombrePais(h.con) : ''];
  // (La embajada que abre otro país en este.)
  const de = h.ajena ? { pais: otro, paisCon: suyo } : { pais: suyo, paisCon: otro };
  const datos: Record<string, string> = { ...de };
  if (h.nivel !== undefined && h.antes !== undefined) {
    const que = !h.nivel ? 'cierra' : !h.antes ? 'abre' : h.nivel > h.antes ? 'amplia' : 'reduce';
    datos.embajadaTitular = t(`${n}.embajada.${que}.titular`, de);
    datos.embajadaTexto = t(`${n}.embajada.${que}.texto`);
  }
  if (h.sentido && h.como) {
    datos.visitaTitular = t(`${n}.visita.${h.sentido}`, de);
    datos.visitaTexto = [
      h.motivo ? t(`${n}.visita.motivos.${h.motivo}`) : '',
      t(`${n}.visita.como.${h.como}`),
      h.dice && h.dice !== 'cordial' ? t(`${n}.visita.dice.${h.dice}`, de) : '',
    ]
      .filter(Boolean)
      .join(' ');
  }
  if (h.tema) {
    const tema = temaDeCumbre(h.tema);
    datos.temaCumbre = tema;
    if (h.sede && h.como) {
      datos.cumbreTitular = t(`${n}.cumbre.como.${h.como}`, { tema });
      const lista = h.quienes?.length ? listaDePaises(h.quienes) : '';
      datos.cumbreTexto = t(`${n}.cumbre.${lista ? 'texto' : 'solo'}`, {
        ...{ lista, paisSede: nombrePais(h.sede) },
      });
    }
  }
  if (h.hasta) datos.hastaCuando = formatearFechaLarga(h.hasta);
  return datos;
}
/** Los datos de una noticia sobre la imagen del país o lo que se dice de otros. */
export function datosDeImagen({
  pais,
  imagen: h,
}: Pick<Acontecimiento, 'pais' | 'imagen'>): Record<string, string> {
  if (!h) return {};
  const n = `${v}.noticia`;
  const de = { pais: nombrePais(pais), paisCon: h.con ? nombrePais(h.con) : '' };
  const asunto = (reprime: boolean): string =>
    h.asunto ? t(`${n}.asuntos.${h.asunto}.${reprime ? 1 : 0}`) : '';
  const prioridad = h.si ? 'pone' : 'quita';
  const dice = h.favor ? 'favor' : 'contra';
  return {
    prioridadTitular: t(`${n}.${prioridad}.titular`, de),
    prioridadTexto: t(`${n}.${prioridad}.texto`),
    declaraTitular: t(`${n}.${dice}.titular`, de),
    declaraTexto: t(`${n}.${dice}.texto`, { asunto: asunto(h.reprime ?? false) }),
    campanaTexto: h.nivel ? t(`${n}.campana.${h.nivel}`) : '',
    quienesCritican: h.quienes
      ? t(`${n}.critican.${h.quienes.length > 1 ? 'varios' : 'uno'}`, {
          lista: listaDePaises(h.quienes),
        })
      : '',
    asuntoReprime: asunto(true),
    motivoImagen: h.motivo
      ? t(`${n}.motivo`, { motivo: nombreMotivoImagen(h.motivo).toLocaleLowerCase('es') })
      : '',
  };
}
export function cifrasDeImagen(
  h: Acontecimiento['imagen'],
): [id: string, valor: string, tono: 'bien' | 'mal' | 'neutro'][] {
  if (h?.antes === undefined || h.nota === undefined) return [];
  return [
    [
      'imagenNota',
      t(`${v}.noticia.cambia`, { antes: notaDeImagen(h.antes), nota: notaDeImagen(h.nota) }),
      h.nota < h.antes ? 'mal' : 'bien',
    ],
  ];
}
