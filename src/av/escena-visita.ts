/**
 * El recibimiento de una visita oficial (tarea f59-t4): el avión con la bandera del que llega, la alfombra roja, la guardia de
 * honor y los dos Gobiernos. Si va bien se dan la mano; si va regular, se saludan de lejos; si va mal, llueve y cada uno mira para
 * su lado. Dibujada con código; las banderas, las del juego.
 */
import { numeroDe } from '../sim/personas';
import { svg } from '../ui/componentes/graficos';
import { urlBandera } from './banderas';
import { ALTO, ANCHO, edificios, SUELO } from './escena-informe';
import { persona } from './escena-quiebra';
import '../ui/estilos/escena-visita.css';

export const COMO_VISITA = ['bien', 'regular', 'mal'] as const;
export type ComoVisita = (typeof COMO_VISITA)[number];
const CIELO: Record<ComoVisita, [string, string]> = {
  bien: ['#3f6f9f', '#f0c890'],
  regular: ['#53657c', '#a9b2bd'],
  mal: ['#1c2433', '#4c5566'],
};
let cuenta = 0;

/** Una bandera en su mástil. */
export function enElMastil(
  pais: string,
  x: number,
  raiz: string,
  retraso: number,
  { arriba = 52, ancho = 48 } = {},
): SVGElement {
  return svg(
    'g',
    {},
    svg('path', { class: 'escena-visita__mastil', d: `M${x} ${SUELO}V${arriba - 4}` }),
    svg('circle', { class: 'escena-visita__pomo', cx: x, cy: arriba - 5, r: 2.6 }),
    svg(
      'g',
      { class: 'escena-informe__bandera', style: `animation-delay: ${retraso}s` },
      svg('image', {
        href: urlBandera(pais, raiz),
        ...{ x: x + 1, y: arriba, width: ancho, height: (ancho * 2) / 3 },
        preserveAspectRatio: 'xMidYMid slice',
      }),
    ),
  );
}
/** El avión parado, con la escalera puesta. */
function avion(pais: string, raiz: string): SVGElement[] {
  return [
    svg('path', {
      class: 'escena-visita__avion',
      d: `M-20 104H168q34 2 44 20q-6 16 -40 18H-20z M-20 106l-6 -58h22l34 58z`,
    }),
    svg('path', { class: 'escena-visita__franja', d: 'M-20 128H208q-8 5 -16 7H-20z' }),
    svg('path', {
      class: 'escena-visita__ventanas',
      d: [20, 36, 52, 68, 84, 100, 116].map((x) => `M${x} 114h7v8h-7z`).join(''),
    }),
    svg('path', { class: 'escena-visita__ventanas', d: 'M186 112q12 2 17 9h-20z' }),
    svg('path', { class: 'escena-visita__puerta', d: 'M138 110h15v25h-15z' }),
    svg('image', {
      href: urlBandera(pais, raiz),
      ...{ x: -1, y: 70, width: 21, height: 14 },
    }),
    svg('path', {
      class: 'escena-visita__escalera',
      d: `M138 135h17l42 ${SUELO - 135}h-17z M${150} 118l46 ${SUELO - 128}`,
    }),
    svg('path', { class: 'escena-visita__ruedas', d: `M30 142v${SUELO - 148}h8v-${SUELO - 148}z` }),
    svg('circle', { class: 'escena-visita__rueda', cx: 34, cy: SUELO - 5, r: 7 }),
    svg('circle', { class: 'escena-visita__luz', cx: 210, cy: 124, r: 2.4 }),
  ];
}
const lluvia = (semilla: number): string =>
  Array.from({ length: 60 }, (_, i) => {
    const x = (numeroDe(`${semilla}-x${i}`) % (ANCHO + 60)) - 20;
    const y = numeroDe(`${semilla}-y${i}`) % (ALTO - 24);
    return `M${x} ${y}l-5 14`;
  }).join('');

/** La llegada de «viaja» a «recibe». Es un adorno: lo que cuenta está escrito. */
export function escenaVisita(
  recibe: string,
  viaja: string,
  como: ComoVisita,
  raiz = './',
): SVGSVGElement {
  const id = `escena-visita-${++cuenta}`;
  const semilla = numeroDe(recibe);
  const { perfil, ventanas } = edificios(semilla, { ancho: [18, 44], alto: [22, 84] }, 0.14);
  // (Cerca y de frente, o separados.)
  const [uno, otro] = como === 'bien' ? [318, 362] : como === 'regular' ? [292, 388] : [250, 432];
  const pie = ALTO - 8;
  return svg(
    'svg',
    {
      class: 'escena-visita',
      viewBox: `0 0 ${ANCHO} ${ALTO}`,
      preserveAspectRatio: 'xMidYMax slice',
      'aria-hidden': 'true',
      'data-como': como,
    },
    svg(
      'defs',
      {},
      svg(
        'linearGradient',
        { id, x1: 0, y1: 0, x2: 0, y2: 1 },
        ...CIELO[como].map((color, i) => svg('stop', { offset: i, 'stop-color': color })),
      ),
    ),
    svg('rect', { width: ANCHO, height: ALTO, fill: `url(#${id})` }),
    svg('path', { class: 'escena-visita__ciudad', d: perfil }),
    svg('path', { class: 'escena-visita__luces', d: ventanas }),
    svg('rect', { class: 'escena-visita__pista', y: SUELO - 14, width: ANCHO, height: 60 }),
    svg('path', {
      class: 'escena-visita__alfombra',
      d: `M176 ${SUELO - 3}H470l26 ${ALTO - SUELO + 4}H190z`,
    }),
    ...avion(viaja, raiz),
    enElMastil(viaja, 478, raiz, 0),
    enElMastil(recibe, 552, raiz, -0.8),
    // La guardia de honor, detrás de la alfombra.
    ...[0, 1, 2, 3, 4, 5].map((i) =>
      svg('path', {
        class: 'escena-visita__guardia',
        d: `${persona(246 + i * 38, SUELO - 4, 46)}M${256 + i * 38} ${SUELO - 40}h1.8v32h-1.8z`,
      }),
    ),
    svg('path', { class: 'escena-visita__uno', d: persona(uno, pie, 76) }),
    svg('path', { class: 'escena-visita__otro', d: persona(otro, pie, 76) }),
    ...(como === 'bien'
      ? [
          svg('path', {
            class: 'escena-visita__brazo',
            d: `M${uno + 9} ${pie - 48}L340 ${pie - 38}`,
          }),
          svg('path', {
            class: 'escena-visita__brazo escena-visita__brazo--otro',
            d: `M${otro - 9} ${pie - 48}L340 ${pie - 38}`,
          }),
        ]
      : como === 'regular'
        ? [
            svg('path', {
              class: 'escena-visita__brazo',
              d: `M${uno + 9} ${pie - 48}l13 -13l3 -11`,
            }),
          ]
        : [svg('path', { class: 'escena-visita__lluvia', d: lluvia(semilla) })]),
  ) as SVGSVGElement;
}
