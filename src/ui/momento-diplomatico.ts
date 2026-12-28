/**
 * La ventana de los grandes momentos de la diplomacia (tarea f59-t4): el recibimiento de una visita oficial, la mesa de una cumbre
 * y la firma de un pacto, con lo que ha cambiado. Se abre al pulsar la noticia.
 */
import { escenaFirma } from '../av/escena-firma';
import { escenaMesa } from '../av/escena-mesa';
import { escenaVisita } from '../av/escena-visita';
import { DURA_RECUENTO, escenaVotacion } from '../av/escena-votacion';
import { formatearFechaLarga } from '../compartido/fechas';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import type { Partida } from '../sim/partida';
import { numeroDe } from '../sim/personas';
import { relacionEntre } from '../sim/relaciones';
import { sonar } from './componentes/sonidos';
import { abrirVentana } from './componentes/ventana';
import { el } from './dom';
import { entero } from './diplomacia-vista';
import type { AccionAviso } from './alerta-economica';
import { boton, nota, tonoDe } from './gobierno-piezas';
import { cifrasDe, lineasDe, nombrePais, titularDe } from './hechos-vista';
import { lineas, type Linea } from './reunion-piezas';
import { salaDeLaVotacion } from './votaciones-vista';
import './estilos/reuniones.css';

const m = 'juego.diplomacia.momento';

/** El dibujo de una noticia de la diplomacia, si lo tiene. */
export function escenaDe({
  pais,
  tipo,
  diplomacia: h,
}: Pick<Acontecimiento, 'pais' | 'tipo' | 'diplomacia'>): SVGSVGElement | null {
  if (!h) return null;
  const { con, como } = h;
  if (tipo === 'visitaOficial' && con && como)
    return h.sentido === 'viene' ? escenaVisita(pais, con, como) : escenaVisita(con, pais, como);
  if (tipo === 'cumbre' && h.tema && h.sede && como) {
    const van = [h.sede, ...(h.quienes ?? []), pais];
    return escenaMesa([...new Set(van)], h.tema, como);
  }
  if ((tipo === 'pactoFirmado' || tipo === 'relacionesVuelven') && con && como !== 'mal')
    return escenaFirma({
      ...{ propio: pais, suyo: con, firmado: true },
      semillas: { propia: numeroDe(pais), suya: numeroDe(con) },
    });
  if (tipo === 'mediaConflicto' && con && h.y && como === 'bien')
    return escenaFirma({
      ...{ propio: con, suyo: h.y, firmado: true },
      semillas: { propia: numeroDe(con), suya: numeroDe(h.y) },
    });
  return null;
}
/** Abre la ventana. Devuelve si la noticia tenía una. */
export function mostrarMomento(
  partida: Partida,
  hecho: Acontecimiento,
  ver?: Pick<AccionAviso, 'texto' | 'alPulsar'>,
): boolean {
  const votada = partida.votadas?.find((x) => x.id === hecho.diplomacia?.organizacion?.id);
  const escena = votada ? escenaVotacion(salaDeLaVotacion(votada)) : escenaDe(hecho);
  if (!escena) return false;
  const suena = hecho.tipo === 'cumbre' ? 'flashes' : 'firmaTratado';
  if (votada) {
    sonar('votacionEmpieza');
    // (Al caer el mazo, si la ventana sigue abierta.)
    setTimeout(() => {
      if (escena.isConnected) sonar(votada.sale ? 'votacionGanada' : 'votacionPerdida');
    }, 1000 * DURA_RECUENTO);
  } else if (hecho.tipo !== 'visitaOficial' && hecho.diplomacia?.como !== 'mal') sonar(suena);
  const con = hecho.tipo === 'mediaConflicto' ? undefined : hecho.diplomacia?.con;
  const relacion = con ? relacionEntre(partida, hecho.pais, con) : 0;
  const contenido = el(
    'div',
    { class: 'firma', 'data-momento': hecho.tipo },
    escena,
    el('h3', { class: 'firma__titular' }, titularDe(hecho)),
    nota(lineasDe(hecho).join(' ')),
    lineas([
      ...cifrasDe(hecho).map(({ nombre, valor, tono }): Linea => [
        nombre,
        valor,
        tono === 'neutro' ? undefined : tono,
      ]),
      ...(con && con !== hecho.pais
        ? [
            [
              t(`${m}.relacion`, { pais: nombrePais(con) }),
              entero(relacion),
              tonoDe(Math.round(relacion)),
            ] satisfies Linea,
          ]
        : []),
    ]),
    nota(t(`${m}.fecha`, { fecha: formatearFechaLarga(hecho.fecha) })),
  );
  const ventana = abrirVentana({
    ...{ id: 'momento', titulo: t(`${m}.titulo`), icono: 'diplomacia' },
    ...{ ancho: 520, contenido: [contenido] },
  });
  // (Si ya había otra abierta, pasa a esta.)
  if (ver)
    contenido.append(
      el(
        'p',
        { class: 'organizaciones__botones' },
        boton(
          ver.texto,
          () => {
            ventana.cerrar();
            ver.alPulsar();
          },
          { class: 'boton boton--principal' },
        ),
      ),
    );
  ventana.cuerpo.replaceChildren(contenido);
  return true;
}
