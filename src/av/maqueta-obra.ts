/**
 * La maqueta de una obra (tarea f43-t3): el edificio en perspectiva isométrica, que crece por plantas según lo
 * que está hecho, con su andamio y su grúa. Al inaugurarlo, banderas y confeti. Dibujada con código; es un
 * adorno: lo que cuenta está escrito al lado.
 */
import { crearAzar } from '../sim/azar';
import type { TipoInfra } from '../sim/infraestructuras';
import { svg } from '../ui/componentes/graficos';
import '../ui/estilos/maqueta-obra.css';

/** Un cuerpo del edificio: dónde está en la planta, lo que ocupa, sus plantas y su color. */
interface Cuerpo {
  x: number;
  y: number;
  ancho: number;
  fondo: number;
  plantas: number;
  tono: 'pared' | 'claro' | 'ladrillo' | 'acento';
  /** Sin ventanas (un muro, una torre). */
  ciego?: boolean;
}
const EDIFICIOS: Readonly<Record<TipoInfra, readonly Cuerpo[]>> = {
  hospitales: [
    { x: 0.6, y: 0.6, ancho: 3, fondo: 5, plantas: 5, tono: 'claro' },
    { x: 3.6, y: 1.6, ancho: 3.6, fondo: 3, plantas: 3, tono: 'pared' },
    { x: 3.6, y: 4.6, ancho: 2, fondo: 1.4, plantas: 1, tono: 'acento' },
  ],
  colegios: [
    { x: 0.6, y: 0.8, ancho: 6.4, fondo: 2, plantas: 2, tono: 'ladrillo' },
    { x: 0.6, y: 2.8, ancho: 2, fondo: 3.4, plantas: 2, tono: 'ladrillo' },
    { x: 5.4, y: 2.8, ancho: 1.6, fondo: 1.4, plantas: 1, tono: 'acento' },
  ],
  universidades: [
    { x: 0.6, y: 0.6, ancho: 6.6, fondo: 1.8, plantas: 3, tono: 'claro' },
    { x: 0.6, y: 2.4, ancho: 1.8, fondo: 4, plantas: 3, tono: 'claro' },
    { x: 3, y: 3, ancho: 1.5, fondo: 1.5, plantas: 6, tono: 'ladrillo', ciego: true },
  ],
  prisiones: [
    { x: 0.4, y: 0.4, ancho: 1, fondo: 1, plantas: 4, tono: 'pared', ciego: true },
    { x: 1.8, y: 1.4, ancho: 4.4, fondo: 1.5, plantas: 2, tono: 'claro' },
    { x: 1.8, y: 3.8, ancho: 4.4, fondo: 1.5, plantas: 2, tono: 'claro' },
    { x: 6.4, y: 5.8, ancho: 1, fondo: 1, plantas: 4, tono: 'pared', ciego: true },
  ],
  comisarias: [
    { x: 1, y: 1, ancho: 5.4, fondo: 3.2, plantas: 2, tono: 'pared' },
    { x: 1, y: 1, ancho: 2, fondo: 2, plantas: 3, tono: 'pared' },
    { x: 3.2, y: 4.2, ancho: 1.8, fondo: 0.9, plantas: 1, tono: 'acento' },
  ],
};
/** El solar mide 8 × 7; cada planta, 11 píxeles. */
const SOLAR = [8, 7] as const;
const U = 9.5;
const PLANTA = 11;
const ANCHO = 180;
const ALTO = 140;
const CENTRO = [ANCHO / 2 - 4, 46] as const;

type Punto = readonly [number, number];
const n1 = (n: number): string => n.toFixed(1);
/** De la planta (y la altura, en píxeles) al dibujo. */
const iso = (x: number, y: number, z = 0): Punto => [
  CENTRO[0] + (x - y) * U * 0.92,
  CENTRO[1] + (x + y) * U * 0.5 - z,
];
const camino = (puntos: readonly Punto[]): string =>
  `M${puntos.map(([x, y]) => `${n1(x)} ${n1(y)}`).join('L')}z`;

/** Las tres caras que se ven de un cuerpo hasta una altura, con sus ventanas. */
function cuerpo(c: Cuerpo, altura: number): SVGElement {
  const [a, b] = [c.x + c.ancho, c.y + c.fondo];
  const caras = [
    ['izquierda', [iso(c.x, b), iso(a, b), iso(a, b, altura), iso(c.x, b, altura)]],
    ['derecha', [iso(a, c.y), iso(a, b), iso(a, b, altura), iso(a, c.y, altura)]],
    ['techo', [iso(c.x, c.y, altura), iso(a, c.y, altura), iso(a, b, altura), iso(c.x, b, altura)]],
  ] as const;
  const ventanas: string[] = [];
  if (!c.ciego) {
    for (let z = 3.5; z + 5 <= altura; z += PLANTA) {
      const fila = (largo: number, punto: (s: number, z: number) => Punto): void => {
        const cuantas = Math.max(1, Math.floor(largo / 0.75));
        for (let i = 0; i < cuantas; i++) {
          const s = ((i + 0.28) / cuantas) * largo;
          const e = ((i + 0.72) / cuantas) * largo;
          ventanas.push(camino([punto(s, z), punto(e, z), punto(e, z + 5), punto(s, z + 5)]));
        }
      };
      fila(c.ancho, (s, h) => iso(c.x + s, b, h));
      fila(c.fondo, (s, h) => iso(a, b - s, h));
    }
  }
  return svg(
    'g',
    { 'data-tono': c.tono },
    ...caras.map(([cara, puntos]) => svg('path', { class: `maqueta__${cara}`, d: camino(puntos) })),
    svg('path', { class: 'maqueta__ventanas', d: ventanas.join('') }),
  );
}
/** El andamio de lo que se está levantando. */
function andamio(c: Cuerpo, de: number): SVGElement {
  const [a, b] = [c.x + c.ancho, c.y + c.fondo];
  const alto = Math.min(c.plantas * PLANTA, de + PLANTA) + 3;
  const lineas: string[] = [];
  const barra = (p: Punto, q: Punto): void => {
    lineas.push(`M${n1(p[0])} ${n1(p[1])}L${n1(q[0])} ${n1(q[1])}`);
  };
  for (let i = 0; i <= 4; i++) {
    const x = c.x + (c.ancho * i) / 4;
    const y = c.y + (c.fondo * i) / 4;
    barra(iso(x, b), iso(x, b, alto));
    barra(iso(a, y), iso(a, y, alto));
  }
  for (let z = PLANTA / 2; z <= alto; z += PLANTA / 2) {
    barra(iso(c.x, b, z), iso(a, b, z));
    barra(iso(a, c.y, z), iso(a, b, z));
  }
  return svg('path', { class: 'maqueta__andamio', d: lineas.join('') });
}
/** La grúa: gira mientras hay obras. */
function grua(alto: number): SVGElement {
  const [x, y] = iso(7.4, 0.3);
  const arriba = y - alto;
  return svg(
    'g',
    { class: 'maqueta__grua' },
    svg('path', {
      class: 'maqueta__torre',
      d: `M${n1(x - 2)} ${n1(y)}V${n1(arriba)}M${n1(x + 2)} ${n1(y)}V${n1(arriba)}${Array.from(
        { length: Math.floor(alto / 6) },
        (_, i) =>
          `M${n1(x - 2)} ${n1(y - i * 6)}L${n1(x + 2)} ${n1(y - i * 6 - 6)}M${n1(x + 2)} ${n1(y - i * 6)}L${n1(x - 2)} ${n1(y - i * 6 - 6)}`,
      ).join('')}`,
    }),
    svg(
      'g',
      { class: 'maqueta__pluma', style: `transform-origin: ${n1(x)}px ${n1(arriba)}px` },
      svg('path', {
        d: `M${n1(x + 14)} ${n1(arriba)}H${n1(x - 50)}M${n1(x)} ${n1(arriba - 8)}L${n1(x - 50)} ${n1(arriba)}M${n1(x)} ${n1(arriba - 8)}L${n1(x + 14)} ${n1(arriba)}M${n1(x)} ${n1(arriba - 8)}V${n1(arriba)}`,
      }),
      svg('path', { class: 'maqueta__contrapeso', d: `M${n1(x + 9)} ${n1(arriba)}h6v5h-6z` }),
      svg(
        'g',
        { class: 'maqueta__gancho' },
        svg('path', { d: `M${n1(x - 36)} ${n1(arriba)}v20` }),
        svg('path', { class: 'maqueta__carga', d: `M${n1(x - 40)} ${n1(arriba + 20)}h8v5h-8z` }),
      ),
    ),
  );
}

export type MomentoObra = 'solar' | 'obras' | 'parada' | 'terminada';

/**
 * La maqueta de una obra. `hecho`: la parte construida (tanto por uno); `momento`: si se trabaja, está
 * parada o se inaugura.
 */
export function maquetaObra(tipo: TipoInfra, hecho: number, momento: MomentoObra): SVGSVGElement {
  const cuerpos = [...EDIFICIOS[tipo]].sort((a, b) => a.x + a.y - (b.x + b.y));
  const total = cuerpos.reduce((t, c) => t + c.plantas, 0);
  // Se levantan de uno en uno, por plantas; lo primero, los cimientos.
  let queda = momento === 'terminada' ? total : Math.max(0, Math.min(1, hecho)) * total;
  const piezas: SVGElement[] = [];
  for (const c of cuerpos) {
    const plantas = Math.min(c.plantas, queda);
    queda -= plantas;
    const altura = plantas * PLANTA;
    if (altura > 0.5) piezas.push(cuerpo(c, altura));
    else {
      const [a, b] = [c.x + c.ancho, c.y + c.fondo];
      piezas.push(
        svg('path', {
          class: 'maqueta__cimiento',
          d: camino([iso(c.x, c.y), iso(a, c.y), iso(a, b), iso(c.x, b)]),
        }),
      );
    }
    const levantando = plantas > 0 && plantas < c.plantas;
    if (levantando && momento !== 'terminada') piezas.push(andamio(c, altura));
  }
  const [w, d] = SOLAR;
  const azar = crearAzar(7);
  return svg(
    'svg',
    {
      class: 'maqueta',
      viewBox: `0 -12 ${ANCHO} ${ALTO + 12}`,
      'aria-hidden': 'true',
      'data-momento': momento,
      'data-tipo': tipo,
    },
    svg('path', {
      class: 'maqueta__canto',
      d: camino([iso(0, d), iso(w, d), iso(w, 0), iso(w, 0, -5), iso(w, d, -5), iso(0, d, -5)]),
    }),
    svg('path', {
      class: 'maqueta__solar',
      d: camino([iso(0, 0), iso(w, 0), iso(w, d), iso(0, d)]),
    }),
    ...(momento === 'terminada' ? [] : [grua(Math.max(52, 14 + 6 * PLANTA))]),
    ...piezas,
    ...(momento === 'terminada'
      ? [
          // Árboles y confeti.
          ...[
            [7.4, 6.2],
            [6.4, 6.4],
            [7.5, 5],
          ].map(([x, y]) => {
            const [px, py] = iso(x!, y!);
            return svg('path', {
              class: 'maqueta__arbol',
              d: `M${n1(px)} ${n1(py)}v-5m-4.5 0a4.5 5.5 0 1 1 9 0z`,
            });
          }),
          ...Array.from({ length: 26 }, (_, i) =>
            svg('rect', {
              class: 'maqueta__confeti',
              'data-color': i % 5,
              x: n1(14 + azar.siguiente() * (ANCHO - 28)),
              y: -8,
              width: 3,
              height: 4.4,
              style: `animation-delay: ${n1(azar.siguiente() * 2.4)}s; animation-duration: ${n1(2.2 + azar.siguiente() * 1.6)}s`,
            }),
          ),
        ]
      : []),
  );
}
