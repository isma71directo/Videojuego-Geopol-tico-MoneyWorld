/** Cómo se cuentan las relaciones con otros países y la imagen del país (Fase 58): sus nombres, sus noticias y sus cifras. */
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import type { NivelEmbajada } from '../sim/embajadas';
import type { MotivoImagen } from '../sim/imagen';
import type { TipoPacto } from '../sim/pactos-paises';
import { libertadesDe } from '../sim/relaciones';
import type { TemaCumbre } from '../sim/viajes';
import config from '../sim/config/pactos-paises.json';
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
/** «un pacto de energía». */
export const nombrePacto = (tipo: TipoPacto): string => t(`${v}.pactos.un.${tipo}`);
/** ¿Es un país con pocas libertades? (Entregarle a alguien empeora la imagen.) */
export const conPocasLibertades = (pais: string): boolean =>
  libertadesDe(pais) < config.extradicion.pocas;
/** «economía y empleo». */
export const temaDeCumbre = (tema: TemaCumbre): string => t(`${v}.temasCumbre.${tema}`);

/** Los datos de una noticia sobre embajadas, visitas y cumbres (Fase 59). */
export function datosDeDiplomacia({
  pais,
  tipo,
  diplomacia: h,
}: Pick<Acontecimiento, 'pais' | 'tipo' | 'diplomacia'>): Record<string, string> {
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
  if (h.pacto) datos.unPacto = nombrePacto(h.pacto);
  if (h.pide) {
    datos.pideTitular = t(`${n}.pide.${h.pide}.titular`, { ...de, unPacto: datos.unPacto ?? '' });
    datos.pideTexto = t(`${n}.pide.${h.pide}.texto`, {
      hecho: h.hecho ? t(`juego.hechos.tipos.${h.hecho}.nombre`) : '',
    });
  }
  if (h.pacto && h.como) {
    // (Lo que contesta el otro, o si se cumple lo que pide.)
    const que =
      tipo === 'pactoRespuesta' ? 'respuesta' : h.pacto === 'defensa' ? 'apoyo' : 'extradita';
    datos.pactoTitular = t(`${n}.${que}.${h.como}.titular`, { ...de, unPacto: datos.unPacto! });
    datos.pactoTexto = t(`${n}.${que}.${h.como}.texto`, {
      fecha: h.hasta ? formatearFechaLarga(h.hasta) : '',
    });
  }
  Object.assign(datos, datosDeTension(tipo, h, de));
  if (h.hasta) datos.hastaCuando = formatearFechaLarga(h.hasta);
  return datos;
}
/** Lo que se cuenta de la ayuda, la presión, los Estados reconocidos y las mediaciones. */
function datosDeTension(
  tipo: Acontecimiento['tipo'],
  h: NonNullable<Acontecimiento['diplomacia']>,
  de: { pais: string; paisCon: string },
): Record<string, string> {
  const n = `${v}.noticia`;
  const como = h.como ?? 'bien';
  const conY = { ...de, paisY: h.y ? nombrePais(h.y) : '' };
  const dinero = h.dinero ? dolares(h.dinero) : '';
  switch (tipo) {
    case 'ayudaPais':
      return {
        ayudaTitular: t(`${n}.ayudaPais.${h.ayuda ?? 'dinero'}`, de),
        ayudaTexto: t(`${n}.ayudaPais.${como}`),
      };
    case 'ayudaPedida':
      return {
        ayudaTitular: t(`${n}.ayudaPedida.${como}.titular`, de),
        ayudaTexto: t(`${n}.ayudaPedida.${como}.texto`, { dinero }),
      };
    case 'deudaPerdonada':
      return { dineroDado: dinero };
    case 'tension': {
      const [paso, antes] = [h.paso ?? 0, h.pasoAntes ?? 0];
      const que = paso > antes ? String(paso) : paso ? 'menos' : 'baja';
      return {
        tensionTitular: t(`${n}.tension.${que}.titular`, de),
        tensionTexto: [
          t(`${n}.tension.${que}.texto`),
          h.responde ? t(`${n}.tension.responde`, de) : '',
        ]
          .filter(Boolean)
          .join(' '),
      };
    }
    case 'tensionCede':
      return { cedeTexto: t(`${n}.cede.${h.porque ?? 'represion'}`) };
    case 'relacionesVuelven':
      return {
        vuelvenTitular: t(`${n}.vuelven.${como}.titular`, de),
        vuelvenTexto: t(`${n}.vuelven.${como}.texto`),
      };
    case 'reconoceEstado': {
      const que = h.si ? 'si' : h.ajena ? 'ajenaNo' : 'no';
      return {
        reconoceTitular: t(`${n}.reconoce.${que}.titular`, de),
        reconoceTexto: [
          t(`${n}.reconoce.${que}.texto`, conY),
          h.paso ? t(`${n}.reconoce.responde.${h.paso}`, conY) : '',
        ]
          .filter(Boolean)
          .join(' '),
      };
    }
    case 'mediaConflicto':
      return {
        mediaTitular: t(`${n}.media.${como}.titular`, conY),
        mediaTexto: t(`${n}.media.${como}.texto`),
      };
    default:
      return {};
  }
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
