/**
 * Una cumbre internacional (tarea f59-t4): la gran mesa redonda con la bandera de cada país, el símbolo del tema y las cámaras. Con
 * un acuerdo hay un documento firmado y saltan los flashes; si fracasa, quedan sillas vacías. Dibujada con código; las banderas,
 * las del juego.
 */
import type { TemaCumbre } from '../sim/viajes';
import { svg } from '../ui/componentes/graficos';
import { urlBandera } from './banderas';
import { ALTO, ANCHO } from './escena-informe';
import type { ComoVisita } from './escena-visita';
import '../ui/estilos/escena-visita.css';

/** Cuántos países caben en la mesa. */
export const CABEN = 11;
const SIMBOLO: Record<TemaCumbre, string> = {
  economia: 'M-15 13h30M-11 9v-8M-3 9v-14M5 9v-10M13 9v-19',
  seguridad: 'M0 -15l13 5v10q0 11 -13 16q-13 -5 -13 -16v-10zM-6 0l4.5 5l8 -9',
  clima: 'M-11 9q-4 -23 22 -21q1 25 -20 21M-13 14q5 -13 16 -19',
  paz: 'M-15 1q8 -1 11 -6q2 -6 8 -6l3 3l6 -1l-4 5q0 10 -11 12q-8 1 -13 -7M-4 7v7M2 6v7',
};
/** Alguien sentado: la cabeza y los hombros. */
const sentado = (x: number, y: number, t: number): string =>
  `M${x - 7.5 * t} ${y - 31 * t}a${7.5 * t} ${8.5 * t} 0 1 0 ${15 * t} 0a${7.5 * t} ${8.5 * t} 0 1 0 ${-15 * t} 0` +
  `M${x - 17 * t} ${y}v${-10 * t}q${t} ${-10 * t} ${11 * t} ${-11 * t}h${12 * t}q${10 * t} ${t} ${11 * t} ${11 * t}v${10 * t}z`;
const silla = (x: number, y: number, t: number): string =>
  `M${x - 13 * t} ${y}v${-26 * t}q0 ${-6 * t} ${6 * t} ${-6 * t}h${14 * t}q${6 * t} 0 ${6 * t} ${6 * t}v${26 * t}z`;

/** «paises»: quien la organiza y quienes han ido. Es un adorno: lo que cuenta está escrito. */
export function escenaMesa(
  paises: readonly string[],
  tema: TemaCumbre,
  como: ComoVisita,
  raiz = './',
): SVGSVGElement {
  const lista = paises.slice(0, CABEN);
  const n = Math.max(lista.length, 3);
  // (La mesa se ve de frente: todos, en el medio círculo de atrás.)
  const sitios = Array.from({ length: n }, (_, i) => {
    const angulo = Math.PI * (0.03 + (0.94 * i) / (n - 1));
    const fondo = Math.sin(angulo);
    return {
      x: Math.round(ANCHO / 2 - 252 * Math.cos(angulo)),
      y: Math.round(150 - 34 * fondo),
      t: 1.12 - 0.22 * fondo,
      pais: lista[i],
      // (Si fracasa, uno de cada tres se ha ido.)
      vacia: !lista[i] || (como === 'mal' && i % 3 === 1),
    };
  }).sort((a, b) => a.y - b.y);
  return svg(
    'svg',
    {
      class: 'escena-visita escena-mesa',
      viewBox: `0 0 ${ANCHO} ${ALTO}`,
      preserveAspectRatio: 'xMidYMid slice',
      'aria-hidden': 'true',
      'data-como': como,
    },
    svg('rect', { class: 'escena-mesa__pared', width: ANCHO, height: ALTO }),
    svg('path', {
      class: 'escena-mesa__paneles',
      d: Array.from({ length: 13 }, (_, i) => `M${8 + i * 49} 0h41v112h-41z`).join(''),
    }),
    svg('circle', { class: 'escena-mesa__emblema', cx: ANCHO / 2, cy: 44, r: 30 }),
    svg('path', {
      class: 'escena-mesa__simbolo',
      transform: `translate(${ANCHO / 2} 44)`,
      d: SIMBOLO[tema],
    }),
    ...sitios.map(({ x, y, t, vacia }) =>
      vacia
        ? svg('path', { class: 'escena-mesa__silla', d: silla(x, y, t) })
        : svg('path', { class: 'escena-mesa__persona', d: sentado(x, y, t) }),
    ),
    svg('ellipse', { class: 'escena-mesa__canto', cx: ANCHO / 2, cy: 164, rx: 284, ry: 44 }),
    svg('ellipse', { class: 'escena-mesa__tablero', cx: ANCHO / 2, cy: 157, rx: 284, ry: 44 }),
    svg('ellipse', { class: 'escena-mesa__hueco', cx: ANCHO / 2, cy: 160, rx: 190, ry: 24 }),
    ...sitios.flatMap(({ x, y, pais }) => {
      if (!pais) return [];
      const [bx, by] = [x + (ANCHO / 2 - x) * 0.1, y + 3];
      return [
        svg('path', { class: 'escena-visita__mastil', d: `M${bx} ${by + 14}V${by - 3}` }),
        svg('image', {
          href: urlBandera(pais, raiz),
          ...{ x: bx, y: by - 3, width: 17, height: 11.4 },
          preserveAspectRatio: 'xMidYMid slice',
        }),
      ];
    }),
    ...(como === 'bien'
      ? [
          svg('path', { class: 'escena-mesa__documento', d: 'M298 148h44l6 20h-56z' }),
          svg('path', {
            class: 'escena-mesa__renglones',
            d: 'M303 152h34M301 156h38M300 160h22M328 163q3 -5 5 0t6 -1',
          }),
          ...[
            [70, 40],
            [566, 58],
            [480, 26],
            [160, 24],
          ].map(([x, y], i) =>
            svg('path', {
              class: 'escena-mesa__flash',
              style: `animation-delay: ${(i * 0.7).toFixed(1)}s`,
              d: `M${x} ${y! - 13}l3 10l10 3l-10 3l-3 10l-3 -10l-10 -3l10 -3z`,
            }),
          ),
        ]
      : []),
  ) as SVGSVGElement;
}
