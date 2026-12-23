/**
 * La sala donde un país acreedor pide algo (tarea f32-t4): las dos delegaciones a la mesa, con sus
 * banderas y la ciudad detrás. Con un acuerdo se dan la mano; si no lo hay, los acreedores dejan sus
 * sillas vacías y vuelan los papeles. Dibujada con código; las banderas, las del juego.
 */
import { crearAzar } from '../sim/azar';
import { numeroDe } from '../sim/personas';
import { svg } from '../ui/componentes/graficos';
import { urlBandera } from './banderas';
import { ALTO, ANCHO, edificios } from './escena-informe';
import { persona } from './escena-quiebra';
import '../ui/estilos/escena-cumbre.css';

export const MOMENTOS_CUMBRE = ['pide', 'acuerdo', 'ruptura'] as const;
export type MomentoCumbre = (typeof MOMENTOS_CUMBRE)[number];

const CIELO: Record<MomentoCumbre, [string, string]> = {
  pide: ['#33475f', '#a58a78'],
  acuerdo: ['#4a7aa8', '#e8c48c'],
  ruptura: ['#161d2e', '#6b3b3c'],
};
/** La ventana de la sala, por la que se ve la ciudad. */
const VENTANA = { x: 206, y: 16, ancho: 228, alto: 88 };
const MESA = 146;

let cuenta = 0;

/** Alguien sentado al otro lado de la mesa: la cabeza y los hombros. */
const sentado = (x: number, alto: number): string =>
  `M${x - 8} ${MESA - alto}a8 9 0 1 0 16 0a8 9 0 1 0 -16 0M${x - 19} ${MESA}v${-alto * 0.38}q1 -10 12 -11h14q11 1 12 11v${alto * 0.38}z`;
/** Una silla vacía. */
const silla = (x: number): string => `M${x - 14} ${MESA}v-34q0 -7 7 -7h14q7 0 7 7v34z`;

function bandera(pais: string, x: number, raiz: string, retraso: number): SVGElement {
  return svg(
    'g',
    {},
    svg('path', { class: 'escena-cumbre__mastil', d: `M${x} ${MESA}V26` }),
    svg('circle', { class: 'escena-cumbre__pomo', cx: x, cy: 25, r: 3 }),
    svg(
      'g',
      { class: 'escena-informe__bandera', style: `animation-delay: ${retraso}s` },
      svg('image', {
        href: urlBandera(pais, raiz),
        x: x + 1,
        y: 30,
        width: 51,
        height: 34,
        preserveAspectRatio: 'xMidYMid slice',
      }),
    ),
  );
}

/** Los papeles de la mesa y, en medio, el de la deuda, con lo que ha subido. */
function papeles(): SVGElement[] {
  return [
    svg('path', {
      class: 'escena-cumbre__papel',
      d: [92, 150, 204, 412, 466, 520].map((x) => `M${x} 154h26l3 9h-29z`).join(''),
    }),
    svg('path', { class: 'escena-cumbre__papel', d: 'M296 150h48l5 16h-58z' }),
    svg('path', { class: 'escena-cumbre__deuda', d: 'M301 162l11 -4l8 2l10 -6l9 -1' }),
    svg('path', {
      class: 'escena-cumbre__vasos',
      d: [134, 246, 388, 506].map((x) => `M${x} 149h6l-1 9h-4z`).join(''),
    }),
  ];
}

/** Los papeles que vuelan cuando se levantan de la mesa. */
function alAire(semilla: number): SVGElement[] {
  const azar = crearAzar(semilla);
  return Array.from({ length: 9 }, (_, i) => {
    const [x, y] = [80 + azar.siguiente() * 190, 84 + azar.siguiente() * 60];
    return svg('path', {
      class: 'escena-quiebra__papel',
      style: `animation-delay: ${(-i * 0.7).toFixed(1)}s`,
      d: `M${x.toFixed(0)} ${y.toFixed(0)}l12 -3l3 12l-12 3z`,
    });
  });
}

/** Los dos que cierran el trato, de pie delante de la mesa. */
function apreton(): SVGElement[] {
  return [
    svg('path', { class: 'escena-cumbre__acreedor', d: persona(292, ALTO + 6, 78) }),
    svg('path', { class: 'escena-cumbre__deudor', d: persona(348, ALTO + 6, 78) }),
    svg('path', { class: 'escena-cumbre__brazo', d: 'M301 164L320 170' }),
    svg('path', { class: 'escena-cumbre__brazo--otro', d: 'M339 164L320 170' }),
  ];
}

/** La sala, con el acreedor a la izquierda. Es un adorno: lo que cuenta está escrito. */
export function escenaCumbre(
  acreedor: string,
  deudor: string,
  momento: MomentoCumbre,
  raiz = './',
): SVGSVGElement {
  const id = `escena-cumbre-${++cuenta}`;
  const { x, y, ancho, alto } = VENTANA;
  const semilla = numeroDe(deudor);
  const ciudad = edificios(semilla, { ancho: [18, 40], alto: [40, 130] }, 0.12);
  const escala = ancho / ANCHO;
  const [suyos, propios] = [
    [104, 158, 212],
    [428, 482, 536],
  ];
  const altos = (de: number): number => 38 + ((semilla + de) % 5);
  return svg(
    'svg',
    {
      class: 'escena-cumbre',
      viewBox: `0 0 ${ANCHO} ${ALTO}`,
      preserveAspectRatio: 'xMidYMax slice',
      'aria-hidden': 'true',
      'data-momento': momento,
    },
    svg(
      'defs',
      {},
      svg(
        'linearGradient',
        { id, x1: 0, y1: 0, x2: 0, y2: 1 },
        ...CIELO[momento].map((color, i) => svg('stop', { offset: i, 'stop-color': color })),
      ),
      svg('clipPath', { id: `${id}-v` }, svg('rect', { x, y, width: ancho, height: alto })),
    ),
    svg('rect', { class: 'escena-cumbre__pared', width: ANCHO, height: ALTO }),
    svg('path', {
      class: 'escena-cumbre__paneles',
      d: [16, 74, 132, 450, 508, 566].map((px) => `M${px} 16h50v112h-50z`).join(''),
    }),
    svg(
      'g',
      { 'clip-path': `url(#${id}-v)` },
      svg('rect', { x, y, width: ancho, height: alto, fill: `url(#${id})` }),
      svg(
        'g',
        { transform: `translate(${x} ${y + alto - 178 * escala}) scale(${escala.toFixed(4)})` },
        svg('path', { class: 'escena-cumbre__ciudad', d: ciudad.perfil }),
        svg('path', { class: 'escena-informe__ventanas', d: ciudad.ventanas }),
      ),
    ),
    svg('path', {
      class: 'escena-cumbre__marco',
      d: `M${x} ${y}h${ancho}v${alto}h${-ancho}zM${x + ancho / 3} ${y}v${alto}M${x + (2 * ancho) / 3} ${y}v${alto}`,
    }),
    bandera(acreedor, 36, raiz, 0),
    bandera(deudor, 552, raiz, -1.3),
    svg('path', {
      class: 'escena-cumbre__sillas',
      d: [...suyos!, ...propios!].map(silla).join(''),
    }),
    ...(momento === 'ruptura'
      ? alAire(semilla)
      : [
          svg('path', {
            class: 'escena-cumbre__acreedor',
            d: suyos!.map((px, i) => sentado(px, altos(i))).join(''),
          }),
        ]),
    svg('path', {
      class: 'escena-cumbre__deudor',
      d: propios!.map((px, i) => sentado(px, altos(i + 3))).join(''),
    }),
    svg('path', { class: 'escena-cumbre__mesa', d: `M66 ${MESA}h508l26 24H40z` }),
    svg('path', { class: 'escena-cumbre__frente', d: `M40 ${MESA + 24}h560v30H40z` }),
    ...papeles(),
    ...(momento === 'acuerdo' ? apreton() : []),
  );
}
