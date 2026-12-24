/**
 * La sala de una reunión (tarea f34-t4), vista desde el sitio de quien gobierna: enfrente, el personaje
 * con su retrato; detrás, lo que cuenta de dónde viene (pancartas, una ciudad, portadas, un mapa, las
 * banderas…), y sobre la mesa, sus manos. Según cómo va, las abre, se cruza de brazos, da la mano o se
 * levanta. Dibujada con código; las banderas, las del juego.
 */
import { numeroDe } from '../sim/personas';
import type { ClasePersonaje } from '../sim/personajes';
import { svg } from '../ui/componentes/graficos';
import { urlBandera } from './banderas';
import { edificios } from './escena-informe';
import { colorPiel, svgRetrato, tono, type Rasgos } from './retratos';
import '../ui/estilos/escena-reunion.css';

export const GESTOS_REUNION = ['reposo', 'abierto', 'cruzado', 'acuerdo', 'levantada'] as const;
export type GestoReunion = (typeof GESTOS_REUNION)[number];

export const ANCHO_REUNION = 240;
export const ALTO_REUNION = 176;
const MESA = 138;

const PARED: Record<ClasePersonaje, string> = {
  sindicatos: '#4a2f33',
  empresarios: '#28404a',
  oposicion: '#3a3050',
  prensa: '#403c30',
  regiones: '#2d4638',
  ministro: '#263652',
  lider: '#2c4060',
};

let cuenta = 0;

const camino = (clase: string, d: string): SVGElement => svg('path', { class: clase, d });

function bandera(pais: string, x: number, raiz: string): SVGElement[] {
  return [
    camino('escena-reunion__mastil', `M${x} ${MESA}V14`),
    svg('image', {
      href: urlBandera(pais, raiz),
      x: x + 1,
      y: 17,
      width: 36,
      height: 24,
      preserveAspectRatio: 'xMidYMid slice',
    }),
  ];
}

/** Un cuadro en la pared. */
const cuadro = (x: number, y: number, ancho: number, alto: number): SVGElement =>
  svg('rect', { class: 'escena-reunion__cuadro', x, y, width: ancho, height: alto, rx: 1.5 });

/** Lo que hay en la pared, según quién viene. */
function fondo(clase: ClasePersonaje, suyo: string, propio: string, raiz: string): SVGElement[] {
  switch (clase) {
    case 'sindicatos':
      return [
        // Carteles y una pancarta.
        camino('escena-reunion__pancarta', 'M10 20l62 -6v24l-62 6z'),
        camino('escena-reunion__letras', 'M18 29l44 -4M18 36l30 -3'),
        cuadro(178, 14, 24, 34),
        camino('escena-reunion__cartel', 'M184 38v-8l12 -7v19l-12 -4M187 40v5'),
        cuadro(208, 20, 24, 34),
        camino('escena-reunion__letras', 'M213 30h14M213 36h14M213 42h9'),
      ];
    case 'empresarios': {
      const ciudad = edificios(numeroDe(suyo), { ancho: [18, 40], alto: [50, 140] }, 0.16);
      return [
        svg('rect', { class: 'escena-reunion__cielo', x: 8, y: 10, width: 224, height: 92 }),
        svg(
          'svg',
          { x: 8, y: 10, width: 224, height: 92, viewBox: '60 40 330 136' },
          camino('escena-reunion__edificios', ciudad.perfil),
          camino('escena-reunion__luces', ciudad.ventanas),
        ),
        camino('escena-reunion__marco', 'M8 10h224v92h-224zM82 10v92M158 10v92'),
      ];
    }
    case 'oposicion':
      return [
        // Las columnas de la cámara.
        camino(
          'escena-reunion__columnas',
          [8, 40, 180, 212].map((x) => `M${x} 14h20v5h-20zM${x + 3} 19h14V${MESA}h-14z`).join(''),
        ),
        ...bandera(propio, 66, raiz),
      ];
    case 'prensa':
      return [
        // Portadas enmarcadas.
        ...[10, 40, 178, 208].flatMap((x, i) => [
          cuadro(x, 14 + (i % 2) * 6, 24, 32),
          camino(
            'escena-reunion__letras',
            `M${x + 4} ${21 + (i % 2) * 6}h16M${x + 4} ${40 + (i % 2) * 6}h16`,
          ),
          svg('rect', {
            class: 'escena-reunion__foto',
            x: x + 4,
            y: 24 + (i % 2) * 6,
            width: 16,
            height: 12,
          }),
        ]),
      ];
    case 'regiones':
      return [
        // Un mapa con sus regiones.
        cuadro(8, 12, 62, 46),
        camino('escena-reunion__mapa', 'M18 22l14 -4l12 5l14 -2l4 14l-8 13l-15 3l-13 -4l-9 -9z'),
        camino('escena-reunion__fronteras', 'M32 18l3 14l-14 6M35 32l12 2l3 13M47 34l13 -4'),
        ...bandera(propio, 184, raiz),
      ];
    case 'ministro':
      return [
        // Una estantería y la bandera.
        camino('escena-reunion__columnas', 'M8 12h58v66h-58z'),
        camino(
          'escena-reunion__libros',
          [12, 34, 56]
            .flatMap((y) => [12, 18, 25, 31, 39, 46, 54].map((x, i) => [x, y, i] as const))
            .map(([x, y, i]) => `M${x} ${y + (i % 3)}h5v${17 - (i % 3)}h-5z`)
            .join(''),
        ),
        ...bandera(propio, 184, raiz),
      ];
    case 'lider':
      return [...bandera(suyo, 20, raiz), ...bandera(propio, 184, raiz)];
  }
}

/** Los brazos y las manos del personaje, con el color de su ropa y de su piel. */
function manos(gesto: GestoReunion, rasgos: Rasgos): SVGElement[] {
  // (Cruzados, algo más oscuros, para que se distingan del cuerpo.)
  const ropa = tono(rasgos.colorRopa, gesto === 'cruzado' ? 0.82 : 0.96);
  const piel = colorPiel(rasgos.piel, rasgos.matiz);
  const manga = (d: string, lado = ''): SVGElement =>
    svg('path', { class: `escena-reunion__manga ${lado}`.trim(), d, stroke: ropa });
  const mano = (cx: number, cy: number, giro = 0, lado = ''): SVGElement =>
    svg('ellipse', {
      class: `escena-reunion__mano ${lado}`.trim(),
      cx,
      cy,
      rx: 8,
      ry: 5.4,
      fill: piel,
      transform: `rotate(${giro} ${cx} ${cy})`,
    });
  switch (gesto) {
    case 'abierto':
      return [
        manga('M52 131Q42 152 55 163'),
        manga('M148 131Q158 152 145 163'),
        mano(64, 163, -28, 'escena-reunion__abre'),
        mano(136, 163, 28, 'escena-reunion__abre'),
      ];
    case 'cruzado':
      return [
        manga('M52 134Q66 146 118 134'),
        manga('M148 134Q134 148 80 137'),
        mano(121, 133, -14),
      ];
    case 'acuerdo':
      return [
        manga('M52 131Q42 157 74 161'),
        mano(82, 161),
        svg(
          'g',
          { class: 'escena-reunion__apreton' },
          manga('M148 131Q146 152 158 157'),
          mano(165, 158, -8),
          svg('path', { class: 'escena-reunion__propia', d: 'M214 178Q200 160 180 158' }),
          mano(172, 158, 10),
        ),
      ];
    case 'levantada':
      return [];
    default:
      return [
        manga('M52 131Q42 159 84 161'),
        manga('M148 131Q158 159 116 161'),
        mano(93, 161, 6),
        mano(107, 162, -6),
      ];
  }
}

export interface OpcionesEscenaReunion {
  clase: ClasePersonaje;
  /** El país del personaje y el del jugador. */
  suyo: string;
  propio: string;
  rasgos: Rasgos;
  gesto: GestoReunion;
  /** Cómo le ha sentado lo último: asiente o niega con la cabeza. */
  reaccion?: 'si' | 'no';
  raiz?: string;
}

/** La sala. Es un adorno: lo que cuenta está escrito. */
export function escenaReunion({
  clase,
  suyo,
  propio,
  rasgos,
  gesto,
  reaccion,
  raiz = './',
}: OpcionesEscenaReunion): SVGSVGElement {
  const id = `escena-reunion-${++cuenta}`;
  const pared = PARED[clase];
  const persona = svg('g', {
    class: 'escena-reunion__persona',
    ...(reaccion ? { 'data-reaccion': reaccion } : {}),
  });
  // (El retrato lo dibuja el propio juego, sin textos de fuera.)
  persona.innerHTML = svgRetrato(rasgos, pared, undefined, true).replace(
    '<svg ',
    '<svg x="34" y="14" width="132" height="132" ',
  );
  return svg(
    'svg',
    {
      class: 'escena-reunion',
      viewBox: `0 0 ${ANCHO_REUNION} ${ALTO_REUNION}`,
      preserveAspectRatio: 'xMidYMax slice',
      'aria-hidden': 'true',
      'data-gesto': gesto,
    },
    svg(
      'defs',
      {},
      svg(
        'linearGradient',
        { id, x1: 0, y1: 0, x2: 0, y2: 1 },
        svg('stop', { offset: 0, 'stop-color': tono(pared, 1.25) }),
        svg('stop', { offset: 1, 'stop-color': tono(pared, 0.7) }),
      ),
    ),
    svg('rect', { width: ANCHO_REUNION, height: ALTO_REUNION, fill: `url(#${id})` }),
    ...fondo(clase, suyo, propio, raiz),
    // La silla, que se queda vacía si se levanta.
    camino('escena-reunion__silla', `M58 ${MESA}V84q0 -14 14 -14h56q14 0 14 14V${MESA}z`),
    persona,
    // La mesa, con sus papeles y un vaso.
    camino(
      'escena-reunion__mesa',
      `M-6 ${ALTO_REUNION + 4}L22 ${MESA}H218L246 ${ALTO_REUNION + 4}z`,
    ),
    camino('escena-reunion__canto', `M22 ${MESA}H218l2 3H20z`),
    camino('escena-reunion__papel', 'M26 152h24l-4 12h-26zM184 144h20l5 9h-22z'),
    camino('escena-reunion__vaso', 'M160 141h8l-1.4 11h-5.2z'),
    ...manos(gesto, rasgos),
    // Quien gobierna, de espaldas.
    camino(
      'escena-reunion__jugador',
      `M176 ${ALTO_REUNION + 2}q3 -26 27 -31q-11 -8 -11 -23a22 24 0 0 1 44 0q0 15 -10 23q14 3 20 14v17z`,
    ),
  );
}
