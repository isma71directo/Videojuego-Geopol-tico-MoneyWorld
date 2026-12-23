/**
 * Las ilustraciones de la quiebra (tarea f31-t4): la plaza de la sede del Gobierno en cada fase. Primero
 * cierran las tiendas que no cobran; después hay cola para sacar dinero; luego, disturbios; y al final el
 * Gobierno se marcha con sus cajas. La ciudad es la misma que en el informe del mes. Dibujada con código.
 */
import { crearAzar, type Azar } from '../sim/azar';
import type { Situacion } from '../sim/informe';
import { numeroDe } from '../sim/personas';
import { svg } from '../ui/componentes/graficos';
import { ALTO, ANCHO, edificios, sede, SUELO } from './escena-informe';
import '../ui/estilos/escena-quiebra.css';

export const MOMENTOS_QUIEBRA = [1, 2, 3, 'caida'] as const;
export type MomentoQuiebra = (typeof MOMENTOS_QUIEBRA)[number];

const CIELO: Record<MomentoQuiebra, { cielo: [string, string, string]; ciudad: [string, string] }> =
  {
    1: { cielo: ['#26364f', '#50637c', '#b59a80'], ciudad: ['#3f5169', '#28374c'] },
    2: { cielo: ['#1b2537', '#3a4660', '#7f6a68'], ciudad: ['#323d52', '#20293a'] },
    3: { cielo: ['#150e18', '#40192a', '#b0492a'], ciudad: ['#371f29', '#1b1118'] },
    caida: { cielo: ['#0e1424', '#25304a', '#6d5f73'], ciudad: ['#262f45', '#151c2c'] },
  };
/** Cómo se ve la sede en cada momento (como en el informe). */
const SEDE: Record<MomentoQuiebra, Situacion> = {
  1: 'estable',
  2: 'dificil',
  3: 'critica',
  caida: 'critica',
};

let cuenta = 0;

/** Una persona de pie: la cabeza y el cuerpo, en un solo trazo. */
export const persona = (x: number, y: number, h: number): string => {
  const [r, a] = [h * 0.13, h * 0.17];
  return `M${x - r} ${y - h + r}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0M${x - a} ${y}V${y - h * 0.58}q${a} ${-h * 0.18} ${2 * a} 0V${y}h${-a * 0.7}V${y - h * 0.32}h${-a * 0.6}V${y}z`;
};

/** Fase 1: tiendas con la persiana bajada, un camión parado y facturas sin pagar. */
function tiendas(azar: Azar): SVGElement[] {
  const locales = [26, 118, 210].map((x, i) =>
    svg(
      'g',
      {},
      svg('path', { class: 'escena-quiebra__muro', d: `M${x} ${SUELO}v-58h84v58z` }),
      svg('path', {
        class: `escena-quiebra__toldo escena-quiebra__toldo--${i}`,
        d: `M${x - 3} ${SUELO - 50}l6 -11h78l6 11z`,
      }),
      svg('path', { class: 'escena-quiebra__persiana', d: `M${x + 9} ${SUELO}v-42h66v42z` }),
      svg('path', {
        class: 'escena-quiebra__lamas',
        d: Array.from({ length: 7 }, (_, n) => `M${x + 9} ${SUELO - 6 * n - 5}h66`).join(''),
      }),
      svg('path', { class: 'escena-quiebra__cartel', d: `M${x + 30} ${SUELO - 30}h24v13h-24z` }),
      svg('path', { class: 'escena-quiebra__letras', d: `M${x + 34} ${SUELO - 23.5}h16` }),
    ),
  );
  const facturas = Array.from({ length: 9 }, (_, i) => {
    const [x, y] = [312 + azar.siguiente() * 70, 122 + azar.siguiente() * 46];
    return svg('path', {
      class: 'escena-quiebra__papel',
      style: `animation-delay: ${(-i * 0.8).toFixed(1)}s`,
      d: `M${x.toFixed(0)} ${y.toFixed(0)}l8 -2l2 10l-8 2z`,
    });
  });
  return [...locales, ...facturas];
}

/** Fase 2: la cola delante de un cajero que ya no da dinero. */
function cola(azar: Azar): SVGElement[] {
  const gente = Array.from({ length: 13 }, (_, i) =>
    persona(98 + i * 22 + azar.siguiente() * 7, SUELO + 6, 31 + azar.siguiente() * 8),
  ).join('');
  return [
    svg('path', { class: 'escena-quiebra__muro', d: `M22 ${SUELO}v-70h56v70z` }),
    svg('path', { class: 'escena-quiebra__rotulo', d: `M22 ${SUELO - 70}h56v11h-56z` }),
    svg('path', { class: 'escena-quiebra__cajero', d: `M34 ${SUELO - 48}h32v30h-32z` }),
    svg('path', { class: 'escena-quiebra__sinDinero', d: `M40 ${SUELO - 42}l20 18m0 -18l-20 18` }),
    svg('path', { class: 'escena-quiebra__gente', d: gente }),
  ];
}

/** Fase 3: la multitud con pancartas, el fuego y el humo. */
function disturbios(azar: Azar): SVGElement[] {
  const fila = (n: number, y: number, h: number): string =>
    Array.from({ length: n }, (_, i) =>
      persona(14 + (i * 372) / n + azar.siguiente() * 10, y, h + azar.siguiente() * 8),
    ).join('');
  const pancartas = Array.from({ length: 6 }, (_, i) => {
    const x = 34 + i * 60 + azar.siguiente() * 14;
    const y = 112 + azar.siguiente() * 14;
    return svg(
      'g',
      { class: 'escena-quiebra__pancarta', style: `animation-delay: ${(-i * 0.37).toFixed(2)}s` },
      svg('path', { class: 'escena-quiebra__palo', d: `M${x} ${SUELO}V${y}` }),
      svg('path', { class: 'escena-quiebra__tela', d: `M${x - 17} ${y - 9}h34v19h-34z` }),
      svg('path', {
        class: 'escena-quiebra__letras',
        d: `M${x - 12} ${y - 3}h24M${x - 12} ${y + 3}h${12 + azar.siguiente() * 10}`,
      }),
    );
  });
  const fuegos = [70, 252, 396].flatMap((x, i) => [
    svg('ellipse', { class: 'escena-informe__fuego', cx: x, cy: 158, rx: 34, ry: 20 }),
    svg('path', {
      class: 'escena-informe__humo',
      style: `animation-delay: ${-i * 1.7}s`,
      d: `M${x - 6} 160c-10 -26 14 -38 2 -64c-8 -20 16 -34 10 -62c18 20 13 38 8 58c-6 24 9 40 -5 68z`,
    }),
  ]);
  return [
    ...fuegos,
    svg('path', { class: 'escena-quiebra__gente', d: fila(17, SUELO, 32) }),
    ...pancartas,
    svg('path', { class: 'escena-quiebra__gente--cerca', d: fila(14, ALTO + 2, 38) }),
  ];
}

/** La caída: se van con sus cajas y vuelan los papeles. */
function marcha(azar: Azar): SVGElement[] {
  const quienes = [356, 306, 248, 182].map((x, i) =>
    svg(
      'g',
      {
        class: 'escena-quiebra__seVa',
        style: `animation-delay: ${(-i * 0.45).toFixed(2)}s`,
      },
      svg('path', { class: 'escena-quiebra__gente', d: persona(x, SUELO + 8, 40) }),
      svg('path', {
        class: 'escena-quiebra__caja',
        d: `M${x - 17} ${SUELO - 19}h17v13h-17z`,
      }),
    ),
  );
  const papeles = Array.from({ length: 12 }, (_, i) => {
    const [x, y] = [40 + azar.siguiente() * 340, 96 + azar.siguiente() * 78];
    return svg('path', {
      class: 'escena-quiebra__papel',
      style: `animation-delay: ${(-i * 0.7).toFixed(1)}s`,
      d: `M${x.toFixed(0)} ${y.toFixed(0)}l8 -3l3 9l-8 3z`,
    });
  });
  return [...papeles, ...quienes];
}

const DELANTE: Record<MomentoQuiebra, (azar: Azar) => SVGElement[]> = {
  1: tiendas,
  2: cola,
  3: disturbios,
  caida: marcha,
};

/** La plaza de un país en un momento de la quiebra. Es un adorno: lo que cuenta está escrito. */
export function escenaQuiebra(pais: string, momento: MomentoQuiebra, raiz = './'): SVGSVGElement {
  const id = `escena-quiebra-${++cuenta}`;
  const { cielo, ciudad } = CIELO[momento];
  const semilla = numeroDe(pais);
  // (Las mismas medidas que en el informe: es la misma ciudad.)
  const lejos = edificios(semilla, { ancho: [16, 34], alto: [34, 104] }, 0);
  const luces = { 1: 0.2, 2: 0.12, 3: 0.05, caida: 0.03 }[momento];
  const cerca = edificios(semilla + 1, { ancho: [24, 46], alto: [16, 58] }, luces);
  return svg(
    'svg',
    {
      class: 'escena-informe escena-quiebra',
      viewBox: `0 0 ${ANCHO} ${ALTO}`,
      preserveAspectRatio: 'xMidYMax slice',
      'aria-hidden': 'true',
      'data-situacion': SEDE[momento],
      'data-momento': String(momento),
    },
    svg(
      'defs',
      {},
      svg(
        'linearGradient',
        { id, x1: 0, y1: 0, x2: 0, y2: 1 },
        ...cielo.map((color, i) =>
          svg('stop', { offset: [0, 0.5, 0.92][i]!, 'stop-color': color }),
        ),
      ),
    ),
    svg('rect', { width: ANCHO, height: ALTO, fill: `url(#${id})` }),
    svg('path', { d: lejos.perfil, fill: ciudad[0] }),
    svg('path', { d: cerca.perfil, fill: ciudad[1] }),
    svg('path', { class: 'escena-informe__ventanas', d: cerca.ventanas }),
    svg('rect', { y: SUELO, width: ANCHO, height: ALTO - SUELO, fill: ciudad[1] }),
    sede(pais, SEDE[momento], raiz),
    ...DELANTE[momento](crearAzar(semilla + 3)),
  );
}
