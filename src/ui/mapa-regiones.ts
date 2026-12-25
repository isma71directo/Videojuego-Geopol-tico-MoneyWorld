/**
 * El mapa de las regiones de un país (tarea f36-t2): cada una con el color de lo que se mira (cómo ha
 * cambiado su población, su renta o su paro). Al pasar por una región se lee su dato y al pulsarla se
 * elige. Lo mismo está en la lista y en la tabla, que también valen con el teclado.
 */
import { t } from '../i18n';
import { capaPorId, colorDe, type CapaDatos } from '../map/capas';
import { nombreRegion } from '../sim/regiones';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import type { LugaresPais } from './lugares-accion';
import { tramoDeRenta } from './mapa-lugar';

export const QUE_SE_MIRA = ['cambio', 'renta', 'paro'] as const;
export type QueSeMira = (typeof QUE_SE_MIRA)[number];

const SVG = 'http://www.w3.org/2000/svg';
export const svg = (nombre: string, atributos: Record<string, string | number>): SVGElement => {
  const e = document.createElementNS(SVG, nombre);
  for (const [clave, valor] of Object.entries(atributos)) e.setAttribute(clave, String(valor));
  return e;
};

export interface OpcionesMapaRegiones {
  lugares: LugaresPais;
  que: QueSeMira;
  /** Lo que vale cada región: el cambio en %, la renta (1 = la media) o el paro en %. */
  valores: Readonly<Record<string, number>>;
  texto: (valor: number) => string;
  elegida: string | undefined;
  alElegir: (region: string) => void;
}

const capaDe = (que: QueSeMira): CapaDatos | null =>
  que === 'renta' ? null : capaPorId(que === 'cambio' ? 'cambioPoblacion' : 'paro');

export function mapaDeRegiones({
  lugares: { regiones, vista },
  que,
  valores,
  texto,
  elegida,
  alElegir,
}: OpcionesMapaRegiones): { elemento: HTMLElement; dibujo: SVGElement } | null {
  if (!vista || regiones.length === 0) return null;
  const [x, y, ancho, alto] = vista;
  const dibujo = svg('svg', {
    viewBox: `${x} ${y} ${ancho} ${alto}`,
    class: 'lugar__mapa regiones__dibujo',
    'aria-hidden': 'true',
  });
  const pie = el('p', { class: 'lugar__pie regiones__pie' });
  const contar = (id: string | undefined): void => {
    pie.replaceChildren(
      el('strong', {}, id ? nombreRegion(id) : ''),
      id && valores[id] !== undefined ? ` ${texto(valores[id])}` : '',
    );
  };
  const capa = capaDe(que);
  const caminos = regiones.map((r) => {
    const camino = svg('path', { d: r.camino ?? '', class: 'lugar__region' });
    const valor = valores[r.id];
    if (capa) camino.style.fill = colorDe(capa, valor);
    else camino.dataset.renta = String(tramoDeRenta(valor ?? 1));
    camino.dataset.lugar = r.id;
    if (r.id === elegida) camino.dataset.elegido = '';
    camino.addEventListener('pointerenter', () => contar(r.id));
    camino.addEventListener('pointerleave', () => contar(elegida));
    camino.addEventListener('click', () => {
      sonar('boton');
      alElegir(r.id);
    });
    return camino;
  });
  // (La elegida, encima, para que se vea entero su contorno.)
  caminos.sort((a, b) => Number('elegido' in a.dataset) - Number('elegido' in b.dataset));
  dibujo.append(...caminos);
  contar(elegida);
  const colores = capa
    ? capa.colores.map((color) => {
        const muestra = el('i', {});
        muestra.style.background = color;
        return muestra;
      })
    : [1, 2, 3, 4, 5].map((n) => el('i', { 'data-renta': n }));
  const elemento = el(
    'div',
    { class: 'lugar__marco regiones__marco' },
    el(
      'div',
      { class: 'lugar__leyenda', 'aria-hidden': 'true' },
      el('span', {}, t(`juego.regiones.mapa.${que}.menos`)),
      ...colores,
      el('span', {}, t(`juego.regiones.mapa.${que}.mas`)),
    ),
    pie,
  );
  elemento.prepend(dibujo);
  return { elemento, dibujo };
}
