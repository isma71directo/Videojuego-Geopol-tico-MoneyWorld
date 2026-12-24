/**
 * La firma de un acuerdo comercial o migratorio (tareas f34-a3 y f35-t4): el documento con las dos firmas y lo que cambia desde
 * ese día; o, si la otra parte no ha firmado, por qué.
 */
import { escenaFirma } from '../av/escena-firma';
import { formatearFechaLarga } from '../compartido/fechas';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import type { Partida } from '../sim/partida';
import { numeroDe } from '../sim/personas';
import { abrirVentana } from './componentes/ventana';
import { propio } from './consejo-vista';
import { el } from './dom';
import { cambioPorCiento, nota } from './gobierno-piezas';
import { nombrePais, titularDe } from './hechos-vista';
import { claseDelId, textoPromesa } from './nombres-reunion';
import { lineas, lineasMientras, type Linea } from './reunion-piezas';

import './estilos/reuniones.css';

const f = 'juego.reuniones.firma';

/** ¿Es una firma, o que la otra parte no ha firmado? */
export const esDeFirma = ({ tipo }: Pick<Acontecimiento, 'tipo'>): boolean =>
  tipo === 'firmaComercial' || tipo === 'firmaMigratoria' || tipo === 'firmaRechazada';

export function mostrarFirma(partida: Partida, hecho: Acontecimiento): void {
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
