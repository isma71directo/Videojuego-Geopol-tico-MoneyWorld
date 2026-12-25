/**
 * El puesto fronterizo al que llega gente que huye (tarea f35-t4): el camino, la caseta con la bandera del
 * país, la barrera y las personas que esperan con lo que han podido llevarse. Según lo que se decida, la
 * barrera se abre y hay un campamento con luz, se queda a medias, se cierra con una valla o espera un
 * autobús que va a otro país. Dibujada con código; la bandera, la del juego.
 */
import { crearAzar } from '../sim/azar';
import { numeroDe } from '../sim/personas';
import { svg } from '../ui/componentes/graficos';
import { urlBandera } from './banderas';
import { ALTO, ANCHO } from './escena-informe';
import '../ui/estilos/escena-frontera.css';

export const MOMENTOS_FRONTERA = [
  'llegada',
  'acoger',
  'fijarCupo',
  'cerrarFrontera',
  'pagarVecino',
] as const;
export type MomentoFrontera = (typeof MOMENTOS_FRONTERA)[number];

const CIELO: Record<MomentoFrontera, [string, string]> = {
  llegada: ['#2b3a55', '#c98d62'],
  acoger: ['#3f6d98', '#f0c98a'],
  fijarCupo: ['#3a5675', '#d5a878'],
  cerrarFrontera: ['#151c2c', '#5a3f47'],
  pagarVecino: ['#2f4662', '#b99a80'],
};
/** El suelo y dónde está la barrera. */
const SUELO = 158;
const BARRERA = 398;

let cuenta = 0;

/** Unos montes al fondo, siempre los mismos en cada país. */
function montes(semilla: number, alto: number, base: number): string {
  const azar = crearAzar(semilla);
  let d = `M0 ${base}`;
  for (let x = 0; x <= ANCHO; x += 40) {
    d += `L${x} ${(base - alto * (0.35 + 0.65 * azar.siguiente())).toFixed(0)}`;
  }
  return `${d}L${ANCHO} ${base}z`;
}

/** Alguien de pie (los niños, más bajos), con lo que lleva. */
function persona(x: number, alto: number, lleva: number): string {
  const n = (v: number): string => (v * (alto / 44)).toFixed(1);
  const cuerpo =
    `M${x} ${SUELO}m${n(-6)} 0l${n(1)} ${n(-22)}q${n(-1)} ${n(-10)} ${n(5)} ${n(-11)}q${n(6)} ${n(1)} ${n(5)} ${n(11)}l${n(1)} ${n(22)}h${n(-4)}l${n(-2)} ${n(-14)}l${n(-2)} ${n(14)}z` +
    `M${x} ${(SUELO - alto).toFixed(1)}a${n(4.6)} ${n(4.9)} 0 1 0 .1 0z`;
  if (lleva < 0.35) {
    // Una mochila.
    return `${cuerpo}M${x} ${SUELO}m${n(-9)} ${n(-31)}h${n(5)}v${n(13)}h${n(-5)}z`;
  }
  // Una maleta en la mano.
  return lleva < 0.7
    ? `${cuerpo}M${x} ${SUELO}m${n(-14)} ${n(-10)}h${n(8)}v${n(10)}h${n(-8)}zM${x} ${SUELO}m${n(-11)} ${n(-13)}h${n(2)}v${n(3)}h${n(-2)}z`
    : cuerpo;
}

/** Las personas de la fila, que se mueven un poco cada una a su ritmo. */
function fila(semilla: number, desde: number, hasta: number, clase: string): SVGElement[] {
  const azar = crearAzar(semilla);
  const grupo: SVGElement[] = [];
  for (let x = desde; x > hasta; x -= 15 + azar.siguiente() * 14) {
    const alto = azar.siguiente() < 0.28 ? 27 + azar.siguiente() * 5 : 41 + azar.siguiente() * 8;
    grupo.push(
      svg('path', {
        class: `escena-frontera__persona ${clase}`,
        style: `animation-delay: ${(-azar.siguiente() * 4).toFixed(1)}s`,
        d: persona(Math.round(x), alto, azar.siguiente()),
      }),
    );
  }
  return grupo;
}

/** Las tiendas donde se les aloja. */
const tiendas = (cuantas: number): SVGElement[] =>
  Array.from({ length: cuantas }, (_, i) => {
    const x = 470 + i * 58;
    return svg(
      'g',
      {},
      svg('path', { class: 'escena-frontera__tienda', d: `M${x} ${SUELO}l24 -34l24 34z` }),
      svg('path', { class: 'escena-frontera__entrada', d: `M${x + 17} ${SUELO}l7 -19l7 19z` }),
    );
  });

/** Una valla con alambre. */
function valla(): SVGElement {
  let d = '';
  for (let x = BARRERA + 40; x <= ANCHO; x += 24) d += `M${x} ${SUELO}v-52l-6 -7`;
  for (const y of [14, 28, 42, 52]) d += `M${BARRERA + 40} ${SUELO - y}H${ANCHO}`;
  return svg('path', { class: 'escena-frontera__valla', d });
}

/** El autobús que los lleva a otro país. */
const autobus = (): SVGElement =>
  svg(
    'g',
    { class: 'escena-frontera__autobus' },
    svg('path', {
      class: 'escena-frontera__chapa',
      d: `M462 ${SUELO - 6}v-40q0 -6 6 -6h112q9 0 11 9l5 20v17z`,
    }),
    svg('path', {
      class: 'escena-frontera__cristal',
      d: [470, 492, 514, 536, 558].map((x) => `M${x} ${SUELO - 44}h17v14h-17z`).join(''),
    }),
    svg('circle', { class: 'escena-frontera__rueda', cx: 488, cy: SUELO - 5, r: 8 }),
    svg('circle', { class: 'escena-frontera__rueda', cx: 570, cy: SUELO - 5, r: 8 }),
  );

/** La caseta, con la bandera del país al que se llega. */
function puesto(pais: string, raiz: string): SVGElement[] {
  const x = BARRERA + 8;
  return [
    svg('path', { class: 'escena-cumbre__mastil', d: `M${x + 40} ${SUELO}V30` }),
    svg(
      'g',
      { class: 'escena-informe__bandera' },
      svg('image', {
        href: urlBandera(pais, raiz),
        x: x + 41,
        y: 32,
        width: 45,
        height: 30,
        preserveAspectRatio: 'xMidYMid slice',
      }),
    ),
    svg('path', { class: 'escena-frontera__caseta', d: `M${x} ${SUELO}v-46h32v46z` }),
    svg('path', { class: 'escena-frontera__techo', d: `M${x - 5} ${SUELO - 46}h42l-4 -7h-34z` }),
    svg('path', { class: 'escena-frontera__luz', d: `M${x + 7} ${SUELO - 38}h18v14h-18z` }),
  ];
}

const ANGULO: Record<MomentoFrontera, number> = {
  llegada: 0,
  acoger: 68,
  fijarCupo: 34,
  cerrarFrontera: 0,
  pagarVecino: 0,
};

/** El puesto fronterizo. Es un adorno: lo que cuenta está escrito. */
export function escenaFrontera(
  pais: string,
  de: string,
  momento: MomentoFrontera,
  raiz = './',
): SVGSVGElement {
  const id = `escena-frontera-${++cuenta}`;
  const semilla = numeroDe(de);
  const pasan = momento === 'acoger' || momento === 'fijarCupo';
  const esperan = momento === 'acoger' ? 230 : 40;
  return svg(
    'svg',
    {
      class: 'escena-frontera',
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
    ),
    svg('rect', { width: ANCHO, height: ALTO, fill: `url(#${id})` }),
    svg('path', { class: 'escena-frontera__monte', d: montes(semilla, 74, SUELO) }),
    svg('path', { class: 'escena-frontera__monte--cerca', d: montes(semilla + 7, 40, SUELO) }),
    svg('path', {
      class: 'escena-frontera__suelo',
      d: `M0 ${SUELO - 1}H${ANCHO}V${ALTO}H0z`,
    }),
    svg('path', {
      class: 'escena-frontera__camino',
      d: `M0 ${SUELO + 5}H${ANCHO}V${SUELO + 17}H0z`,
    }),
    ...(momento === 'acoger' ? tiendas(3) : momento === 'fijarCupo' ? tiendas(2) : []),
    momento === 'cerrarFrontera' ? valla() : '',
    momento === 'pagarVecino' ? autobus() : '',
    ...puesto(pais, raiz),
    ...fila(semilla + 3, BARRERA - 22, esperan, ''),
    ...(pasan
      ? fila(
          semilla + 11,
          momento === 'acoger' ? 600 : 560,
          BARRERA + 66,
          'escena-frontera__persona--dentro',
        )
      : []),
    svg('path', {
      class: 'escena-frontera__poste',
      d: `M${BARRERA - 3} ${SUELO + 10}v-36h8v36z`,
    }),
    svg(
      'g',
      {
        class: 'escena-frontera__barrera',
        style: `--abre: ${ANGULO[momento]}deg; transform-origin: ${BARRERA}px ${SUELO - 20}px`,
      },
      svg('path', { class: 'escena-frontera__palo', d: `M${BARRERA} ${SUELO - 24}h-104v7h104z` }),
      svg('path', {
        class: 'escena-frontera__franjas',
        d: [14, 42, 70, 98].map((x) => `M${BARRERA - x} ${SUELO - 24}h-12l-4 7h12z`).join(''),
      }),
    ),
  );
}
