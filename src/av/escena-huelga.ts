/**
 * La calle el día de una huelga (tarea f38-t3): al fondo, lo que para (la ciudad, una estación, un hospital, un
 * colegio, una fábrica, un tendido eléctrico o el campo) y, delante, los trabajadores que la siguen, con pancartas y
 * banderas. Cuantos más la siguen, más gente hay. Mientras está convocada, los primeros llegan y levantan las suyas.
 * Dibujada con código.
 */
import { crearAzar, type Azar } from '../sim/azar';
import type { AlcanceHuelga } from '../sim/huelgas';
import { numeroDe } from '../sim/personas';
import { svg } from '../ui/componentes/graficos';
import '../ui/estilos/escena-huelga.css';

export const ANCHO_HUELGA = 640;
export const ALTO_HUELGA = 150;
const SUELO = 128;
/** Los que caben en la calle si la siguen todos. */
const CABEN = 46;

export interface DatosEscenaHuelga {
  pais: string;
  alcance: AlcanceHuelga;
  /** Los que la siguen (tanto por uno). */
  apoyo: number;
  /** Aún no ha empezado: solo hay unos pocos. */
  convocada?: boolean;
  prohibida?: boolean;
}

let cuenta = 0;
const n1 = (n: number): string => n.toFixed(1);

/** Unos edificios al fondo, siempre los mismos en cada país. */
function ciudad(azar: Azar): SVGElement[] {
  let perfil = `M0 ${SUELO}`;
  let ventanas = '';
  for (let x = 0; x < ANCHO_HUELGA;) {
    const ancho = 26 + azar.siguiente() * 34;
    const alto = 30 + azar.siguiente() * 56;
    const arriba = SUELO - alto;
    perfil += `V${n1(arriba)}H${n1(x + ancho)}`;
    for (let y = arriba + 8; y < SUELO - 20; y += 11) {
      for (let v = x + 6; v < x + ancho - 6; v += 9) {
        if (azar.siguiente() < 0.22) ventanas += `M${n1(v)} ${n1(y)}h3.4v4.6h-3.4z`;
      }
    }
    x += ancho;
  }
  return [
    svg('path', { class: 'escena-huelga__ciudad', d: `${perfil}V${SUELO}z` }),
    svg('path', { class: 'escena-huelga__ventanas', d: ventanas }),
  ];
}

/** Lo que para en cada huelga: un dibujo grande, a la derecha. */
const LUGARES: Record<AlcanceHuelga, string> = {
  // La persiana de un comercio, echada.
  general:
    'M430 128v-58h92v58zM424 70h104l-7 -13h-90z' +
    [80, 88, 96, 104, 112, 120].map((y) => `M436 ${y}h80v2.4h-80z`).join(''),
  // Un tren parado en su estación.
  transportes:
    'M372 122v-38q0 -12 14 -12h196q26 0 38 26l6 24z' +
    [388, 420, 452, 484, 516, 548].map((x) => `M${x} 82h22v15h-22z`).join('') +
    'M360 60h240v-6h-240zM392 60v12h5v-12zM556 60v12h5v-12z',
  sanidad:
    'M420 128v-76h112v76zM466 60v12h-12v10h12v12h10v-12h12v-10h-12v-12z' +
    [430, 510].flatMap((x) => [62, 82, 102].map((y) => `M${x} ${y}h12v11h-12z`)).join('') +
    'M464 128v-22h24v22z',
  educacion:
    'M406 128v-46h140v46zM446 82l30 -26l30 26zM474 56v-20h22l-6 6l6 6h-19v8z' +
    [418, 440, 506, 528].map((x) => `M${x} 92h12v16h-12z`).join('') +
    'M466 128v-24h20v24z',
  industria:
    'M404 128v-44l28 -16v16l28 -16v16l28 -16v16h64v44zM506 84v-52h13v52zM530 84v-40h13v40z' +
    [418, 446, 474, 502, 530].map((x) => `M${x} 98h14v11h-14z`).join(''),
  energia:
    'M468 128l12 -84h8l12 84h-5l-4 -26h-14l-4 26zM478 94h12l-2.6 -18h-6.8zM446 60h76v4h-76zM454 74h60v4h-60z' +
    'M560 128l9 -62h6l9 62h-4l-3 -20h-10l-3 20zM544 78h56v3h-56z',
  agricultura:
    // Unos tractores que cortan la carretera.
    [400, 490, 580]
      .map(
        (x) =>
          `M${x} 108h16v-22h24l6 22h18v14h-64zM${x + 20} 90v14h16l-4 -14z` +
          `M${x + 14} 128a13 13 0 1 1 .1 0zM${x + 54} 128a8 8 0 1 1 .1 0z`,
      )
      .join(''),
};

/** Alguien de pie, con un brazo levantado. */
function persona(x: number, y: number, alto: number): string {
  const n = (v: number): string => n1((v * alto) / 44);
  return (
    `M${n1(x)} ${y}m${n(-6)} 0l${n(1)} ${n(-22)}q${n(-1)} ${n(-10)} ${n(5)} ${n(-11)}q${n(6)} ${n(1)} ${n(5)} ${n(11)}l${n(1)} ${n(22)}h${n(-4)}l${n(-2)} ${n(-14)}l${n(-2)} ${n(14)}z` +
    `M${n1(x)} ${n1(y - alto)}a${n(4.6)} ${n(4.9)} 0 1 0 .1 0z` +
    `M${n1(x)} ${y}m${n(3)} ${n(-30)}l${n(5)} ${n(-13)}l${n(3)} ${n(1)}l${n(-5)} ${n(15)}z`
  );
}

/** Lo que lleva en alto: una pancarta con unas líneas o una bandera. */
function enAlto(x: number, y: number, alto: number, azar: Azar): SVGElement[] {
  const mano = x + (alto * 9) / 44;
  const arriba = y - alto - 6 - azar.siguiente() * 7;
  const palo = `M${n1(mano - 0.8)} ${n1(y - alto + 2)}V${n1(arriba)}h1.6V${n1(y - alto + 2)}z`;
  if (azar.siguiente() < 0.45) {
    return [
      svg('path', { class: 'escena-huelga__palo', d: palo }),
      svg('path', {
        class: 'escena-huelga__bandera',
        d: `M${n1(mano + 0.8)} ${n1(arriba)}q5 -3 9 0t9 0v11q-4 3 -9 0t-9 0z`,
      }),
    ];
  }
  const ancho = 17 + azar.siguiente() * 9;
  const izq = mano - ancho / 2;
  return [
    svg('path', { class: 'escena-huelga__palo', d: palo }),
    svg('path', {
      class: 'escena-huelga__pancarta',
      d: `M${n1(izq)} ${n1(arriba - 9)}h${n1(ancho)}v12h${n1(-ancho)}z`,
    }),
    svg('path', {
      class: 'escena-huelga__letras',
      d: `M${n1(izq + 3)} ${n1(arriba - 6)}h${n1(ancho - 6)}v1.8h${n1(6 - ancho)}zM${n1(izq + 3)} ${n1(arriba - 2)}h${n1(ancho - 10)}v1.8h${n1(10 - ancho)}z`,
    }),
  ];
}

/** Cuántas personas hay en la calle. */
export const cuantosHay = ({ apoyo, convocada }: DatosEscenaHuelga): number =>
  Math.max(3, Math.round(CABEN * apoyo * (convocada ? 0.4 : 1)));

function marcha(datos: DatosEscenaHuelga, azar: Azar): SVGElement[] {
  const cuantos = cuantosHay(datos);
  // (Repartidos por la calle, de atrás adelante.)
  return Array.from({ length: cuantos }, (_, i) => {
    const cerca = i / Math.max(1, cuantos - 1);
    const y = Math.round(SUELO + 2 + cerca * 16);
    const alto = 34 + cerca * 12 + azar.siguiente() * 5;
    const x = 18 + ((i * 0.618 + azar.siguiente() * 0.06) % 1) * (ANCHO_HUELGA - 40);
    return svg(
      'g',
      {
        class: 'escena-huelga__persona',
        style: `animation-delay: ${n1(-azar.siguiente() * 2)}s; --tono: ${n1(cerca)}`,
      },
      ...(azar.siguiente() < 0.42 ? enAlto(x, y, alto, azar) : []),
      svg('path', { class: 'escena-huelga__cuerpo', d: persona(x, y, alto) }),
    );
  });
}

/** La calle el día de la huelga. Es un adorno: lo que cuenta está escrito. */
export function escenaHuelga(datos: DatosEscenaHuelga): SVGSVGElement {
  const id = `escena-huelga-${++cuenta}`;
  const azar = crearAzar(numeroDe(`${datos.pais}-${datos.alcance}`));
  const cielo = datos.prohibida
    ? ['#1c1a28', '#7c3b34']
    : datos.convocada
      ? ['#22344f', '#6d7f94']
      : ['#2a3c5a', '#cf8f58'];
  return svg(
    'svg',
    {
      class: 'escena-huelga',
      viewBox: `0 0 ${ANCHO_HUELGA} ${ALTO_HUELGA}`,
      preserveAspectRatio: 'xMidYMax slice',
      'aria-hidden': 'true',
      'data-alcance': datos.alcance,
      'data-momento': datos.convocada ? 'convocada' : 'huelga',
    },
    svg(
      'defs',
      {},
      svg(
        'linearGradient',
        { id, x1: 0, y1: 0, x2: 0, y2: 1 },
        ...cielo.map((color, i) => svg('stop', { offset: i, 'stop-color': color })),
      ),
    ),
    svg('rect', { width: ANCHO_HUELGA, height: ALTO_HUELGA, fill: `url(#${id})` }),
    ...(datos.alcance === 'agricultura' ? [] : ciudad(azar)),
    svg('path', {
      class: 'escena-huelga__lugar',
      'fill-rule': 'evenodd',
      d: LUGARES[datos.alcance],
    }),
    svg('path', {
      class: 'escena-huelga__calle',
      d: `M0 ${SUELO}H${ANCHO_HUELGA}V${ALTO_HUELGA}H0z`,
    }),
    ...marcha(datos, azar),
  );
}
