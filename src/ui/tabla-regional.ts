/** Piezas de las pantallas por regiones (vivienda y agua, Fase 49): el mapa con lo que se elige ver, la tabla con el
 *  detalle de la región elegida, y los botones para aplicar o deshacer lo que se está probando. */
import { t } from '../i18n';
import type { Partida } from '../sim/partida';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import { boton } from './gobierno-piezas';
import type { crearLugares } from './lugares-accion';
import { mapaDeRegiones, type OpcionesMapaRegiones } from './mapa-regiones';
import { nombreZona } from './obras-piezas';

/** El mapa de las regiones; nada mientras se cargan sus formas o si el país no las tiene. */
export function elMapa(
  { lugares, pedir }: ReturnType<typeof crearLugares>,
  repintar: () => void,
  opciones: Omit<OpcionesMapaRegiones, 'lugares'>,
): HTMLElement[] {
  if (!lugares) {
    void pedir().then(repintar, () => undefined);
    return [];
  }
  if (Object.keys(opciones.valores).length < 2) return [];
  const mapa = mapaDeRegiones({ ...opciones, lugares });
  return mapa ? [mapa.elemento] : [];
}

export interface OpcionesTablaRegional<Z extends { region: string }> {
  partida: Partida;
  /** De dónde salen los textos: «region», «elegir» y «cerrar». */
  v: string;
  columnas: readonly string[];
  /** Las columnas que se quitan si el panel es estrecho (están también en el detalle). */
  sobra: readonly number[];
  filas: readonly Z[];
  celdas: (z: Z) => (string | HTMLElement)[];
  elegida: string | undefined;
  alElegir: (region: string) => void;
  detalle: (z: Z) => HTMLElement[];
}
export function tablaRegional<Z extends { region: string }>({
  partida,
  v,
  columnas,
  sobra,
  filas,
  celdas,
  elegida,
  alElegir,
  detalle,
}: OpcionesTablaRegional<Z>): HTMLElement {
  return el(
    'div',
    { class: 'regiones__tabla', 'data-sobra': sobra.join(' ') },
    el(
      'table',
      { class: 'banco__tabla infra__tabla' },
      el(
        'thead',
        {},
        el(
          'tr',
          {},
          ...[t(`${v}.region`), ...columnas, ''].map((texto) => el('th', { scope: 'col' }, texto)),
        ),
      ),
      el(
        'tbody',
        {},
        ...filas.flatMap((z) => {
          const es = elegida === z.region;
          const abrir = (): void => {
            sonar('boton');
            alElegir(z.region);
          };
          return [
            el(
              'tr',
              { 'data-region': z.region, ...(es ? { 'data-elegida': '' } : {}) },
              el(
                'th',
                { scope: 'row' },
                boton(nombreZona(z.region, partida), abrir, {
                  class: 'regiones__nombre',
                  'aria-expanded': String(es),
                  'data-foco': `zona-${z.region}`,
                }),
              ),
              ...celdas(z).map((c) => (typeof c === 'string' ? el('td', {}, c) : c)),
              el(
                'td',
                {},
                boton(t(`${v}.${es ? 'cerrar' : 'elegir'}`), abrir, {
                  class: 'boton infra__reparar',
                  'data-foco': `abre-${z.region}`,
                }),
              ),
            ),
            ...(es
              ? [
                  el(
                    'tr',
                    { class: 'infra__detalle' },
                    el('td', { colspan: String(columnas.length + 2) }, ...detalle(z)),
                  ),
                ]
              : []),
          ];
        }),
      ),
    ),
  );
}
/** Una celda con su color. */
export const celda = (texto: string, tono?: 'bien' | 'mal'): HTMLElement =>
  el('td', tono ? { 'data-tono': tono } : {}, texto);

/** «Aplicar» y «Deshacer». */
export const aplicarODeshacer = (
  foco: string,
  aplicar: () => void,
  deshacer: () => void,
): HTMLElement =>
  el(
    'div',
    { class: 'gob__acciones' },
    boton(t('juego.internet.aplicar'), aplicar, {
      class: 'boton boton--principal',
      'data-foco': `${foco}-aplicar`,
    }),
    boton(
      t('juego.leyPoblacion.deshacer'),
      () => {
        sonar('pestana');
        deshacer();
      },
      { 'data-foco': `${foco}-deshacer` },
    ),
  );
