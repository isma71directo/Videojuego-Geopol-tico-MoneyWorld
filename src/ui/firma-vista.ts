/**
 * La firma de un acuerdo comercial o migratorio (tareas f34-a3 y f35-t4): el documento con las dos firmas y lo que cambia desde
 * ese día; o, si la otra parte no ha firmado, por qué. También los tratados de libre comercio (f57-t4).
 */
import { escenaFirma } from '../av/escena-firma';
import { formatearFechaLarga } from '../compartido/fechas';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import { cabezaDe } from '../sim/decidir-aranceles';
import { aduanaDe } from '../sim/tratados';
import { CAPITULOS, tratadoEntre } from '../sim/libre-comercio';
import type { Partida } from '../sim/partida';
import { numeroDe } from '../sim/personas';
import { abrirVentana } from './componentes/ventana';
import { propio } from './consejo-vista';
import { el } from './dom';
import { cambioPorCiento, nota } from './gobierno-piezas';
import { nombrePais, titularDe } from './hechos-vista';
import { nombreApertura, nombreCapitulo } from './nombres-tratados';
import { claseDelId, textoPromesa } from './nombres-reunion';
import { lineas, lineasMientras, type Linea } from './reunion-piezas';

import './estilos/reuniones.css';

const f = 'juego.reuniones.firma';

/** ¿Es una firma, o que la otra parte no ha firmado? */
export const esDeFirma = ({ tipo }: Pick<Acontecimiento, 'tipo'>): boolean =>
  tipo === 'firmaComercial' ||
  tipo === 'firmaMigratoria' ||
  tipo === 'firmaRechazada' ||
  tipo === 'tratadoFirmado';

function abrirFirma(contenido: HTMLElement): void {
  const ventana = abrirVentana({
    id: 'firma',
    titulo: t(`${f}.ventana`),
    icono: 'contrato',
    ancho: 420,
    contenido: [contenido],
  });
  // (Si ya había otra firma abierta, pasa a esta.)
  ventana.cuerpo.replaceChildren(contenido);
}
/** La bandera de una unión sin bandera dibujada: la de quien más pesa en ella. */
const queBandera = (partida: Partida, id: string): string =>
  id === 'UE' ? id : cabezaDe(partida, id);
/** Un tratado de libre comercio que entra en vigor (Fase 57): los capítulos que abre y, si se votó, los votos. */
function firmaDeTratado(partida: Partida, hecho: Acontecimiento): HTMLElement | null {
  const { con, union } = hecho.comercio ?? {};
  if (!con) return null;
  const mia = union ?? aduanaDe(partida, hecho.pais);
  const abre = tratadoEntre(partida, mia, con)?.abre;
  const { votacion: v } = hecho;
  return el(
    'div',
    { class: 'firma' },
    escenaFirma({
      propio: queBandera(partida, mia),
      suyo: queBandera(partida, con),
      semillas: { propia: numeroDe(mia), suya: numeroDe(con) },
      firmado: true,
    }),
    el('h3', { class: 'firma__titular' }, titularDe(hecho)),
    nota(t(`${f}.tratado`, { fecha: formatearFechaLarga(hecho.fecha) })),
    lineas([
      ...(abre
        ? CAPITULOS.map((c): Linea => [nombreCapitulo(c), nombreApertura(abre[c]), undefined])
        : []),
      ...(v && !v.decreto
        ? [
            [
              t(`${f}.votos`),
              t(`${f}.votosDe`, { n: String(v.aFavor), total: String(v.escanos) }),
              undefined,
            ] satisfies Linea,
          ]
        : []),
    ]),
  );
}

export function mostrarFirma(partida: Partida, hecho: Acontecimiento): void {
  if (hecho.tipo === 'tratadoFirmado') {
    const contenido = firmaDeTratado(partida, hecho);
    if (contenido) abrirFirma(contenido);
    return;
  }
  const { reunion } = hecho;
  if (!reunion) return;
  const firmado = hecho.tipo !== 'firmaRechazada';
  const pais = claseDelId(reunion.con).de ?? hecho.pais;
  const estado = propio(partida);
  const acuerdo = estado?.reuniones?.acuerdos?.find(({ id }) => id === hecho.id);
  const { produccion } = acuerdo ?? {};
  const contenido = el(
    'div',
    { class: 'firma' },
    escenaFirma({
      propio: hecho.pais,
      suyo: pais,
      semillas: { propia: numeroDe(partida.jugador.paisId), suya: reunion.semilla },
      firmado,
    }),
    el('h3', { class: 'firma__titular' }, titularDe(hecho)),
    nota(
      t(`${f}.${firmado ? 'firmado' : 'noFirma'}`, {
        fecha: formatearFechaLarga(hecho.fecha),
      }),
    ),
    ...(acuerdo
      ? [
          lineas([
            ...(produccion
              ? ([
                  [
                    t('juego.reuniones.efectos.produccion'),
                    cambioPorCiento(produccion.propia),
                    'bien',
                  ],
                  [
                    t('juego.reuniones.efectos.produccionOtro', { pais: nombrePais(pais) }),
                    cambioPorCiento(produccion.otra),
                    undefined,
                  ],
                ] satisfies Linea[])
              : []),
            ...lineasMientras(acuerdo.efectos),
          ]),
          nota(t(`${f}.dura`, { fecha: formatearFechaLarga(acuerdo.hasta) })),
        ]
      : []),
    reunion.promesa ? nota(t(`${f}.cambio`, { promesa: textoPromesa(reunion.promesa) })) : null,
  );
  abrirFirma(contenido);
}
