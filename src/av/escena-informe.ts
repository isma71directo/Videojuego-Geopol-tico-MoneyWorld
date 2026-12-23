/**
 * La ilustración del informe del mes (tarea f30-t4): la capital vista desde lejos, con la sede del
 * Gobierno y su bandera. El perfil de la ciudad es siempre el mismo en cada país; el cielo, las luces y el
 * humo dependen de cómo está. Dibujada con código, sin imágenes de fuera (salvo la bandera del país).
 */
import { crearAzar } from '../sim/azar';
import type { Situacion } from '../sim/informe';
import { numeroDe } from '../sim/personas';
import { svg } from '../ui/componentes/graficos';
import { urlBandera } from './banderas';
import '../ui/estilos/escena-informe.css';

export const ANCHO = 640;
export const ALTO = 200;
/** Dónde está el suelo de la plaza. */
export const SUELO = 178;

/** Los colores del cielo, de arriba abajo, y los de la ciudad, de lejos a cerca. */
const COLORES: Record<Situacion, { cielo: [string, string, string]; ciudad: [string, string] }> = {
  buena: { cielo: ['#1d4f8f', '#4f8fc4', '#f3c98b'], ciudad: ['#45719f', '#28486f'] },
  estable: { cielo: ['#1f3f6b', '#46688f', '#a9b4bd'], ciudad: ['#3d5a7c', '#243b57'] },
  dificil: { cielo: ['#1c2538', '#3b4358', '#8a6a5a'], ciudad: ['#343d50', '#1f2738'] },
  critica: { cielo: ['#160f1a', '#3a1c25', '#9c4028'], ciudad: ['#33202a', '#1a1219'] },
};
/** Cuántas ventanas tienen luz, cuántas nubes hay y cómo son. */
const DETALLES: Record<Situacion, { luces: number; nubes: number; opacidad: number }> = {
  buena: { luces: 0.55, nubes: 2, opacidad: 0.5 },
  estable: { luces: 0.42, nubes: 4, opacidad: 0.4 },
  dificil: { luces: 0.25, nubes: 7, opacidad: 0.5 },
  critica: { luces: 0.1, nubes: 8, opacidad: 0.55 },
};
const NUBE: Record<Situacion, string> = {
  buena: '#ffffff',
  estable: '#d5dde6',
  dificil: '#4a5163',
  critica: '#2a1a22',
};

let cuenta = 0;

/** Un perfil de edificios (un solo trazo) y sus ventanas encendidas. */
export function edificios(
  semilla: number,
  medidas: { ancho: [number, number]; alto: [number, number] },
  luces: number,
): { perfil: string; ventanas: string } {
  const azar = crearAzar(semilla);
  const entre = ([a, b]: [number, number]): number => a + azar.siguiente() * (b - a);
  let perfil = `M0 ${ALTO}`;
  let ventanas = '';
  for (let x = 0; x < ANCHO;) {
    const ancho = Math.round(entre(medidas.ancho));
    const alto = SUELO - Math.round(entre(medidas.alto));
    const tejado = azar.siguiente();
    perfil += `V${alto}`;
    if (tejado < 0.18) perfil += `l${ancho / 2} -9l${ancho / 2} 9`;
    else if (tejado < 0.3) perfil += `h${ancho / 2}v-13v13h${ancho / 2}`;
    else perfil += `h${ancho}`;
    for (let y = alto + 7; luces > 0 && y < SUELO - 8; y += 9) {
      for (let v = x + 5; v < x + ancho - 5; v += 7) {
        // (Siempre se tira el dado: así el perfil no cambia con las luces.)
        if (azar.siguiente() < luces) ventanas += `M${v} ${y}h3v4h-3z`;
      }
    }
    x += ancho;
  }
  return { perfil: `${perfil}V${ALTO}z`, ventanas };
}

/** La sede del Gobierno: escalinata, columnas, frontón, cúpula y mástil. */
export function sede(pais: string, situacion: Situacion, raiz: string): SVGElement {
  const X = 474;
  const columnas = Array.from({ length: 9 }, (_, i) => `M${X - 56 + i * 14} 143v25`).join('');
  return svg(
    'g',
    { class: 'escena-informe__sede' },
    svg('path', { class: 'escena-informe__mastil', d: `M${X} 104V44` }),
    svg(
      'g',
      { class: 'escena-informe__bandera' },
      svg('image', {
        href: urlBandera(pais, raiz),
        x: X + 1,
        y: situacion === 'critica' ? 66 : 45,
        width: 36,
        height: 24,
        preserveAspectRatio: 'xMidYMid slice',
      }),
    ),
    svg('path', {
      class: 'escena-informe__piedra',
      d: `M${X - 20} 124a20 21 0 0 1 40 0zM${X - 26} 124h52v7h-52zM${X - 72} 143l72 -15 72 15zM${X - 68} 143h136v25h-136zM${X - 76} 168h152v5h-152zM${X - 84} 173h168v6h-168z`,
    }),
    svg('path', { class: 'escena-informe__columnas', d: columnas }),
    svg('path', { class: 'escena-informe__puerta', d: `M${X - 5} 168v-14h10v14z` }),
  );
}

/** Lo que solo se ve en cada situación. */
function tiempo(situacion: Situacion, id: string): SVGElement[] {
  if (situacion === 'buena') {
    return [
      svg('circle', {
        class: 'escena-informe__halo',
        cx: 344,
        cy: 92,
        r: 54,
        fill: `url(#${id}-sol)`,
      }),
      svg('circle', { class: 'escena-informe__sol', cx: 344, cy: 92, r: 17 }),
      svg('path', {
        class: 'escena-informe__pajaros',
        d: 'M392 46q5 -5 9 0q4 -5 9 0M416 58q4 -4 7 0q3 -4 7 0M404 34q4 -4 7 0q3 -4 7 0',
      }),
    ];
  }
  if (situacion === 'critica') {
    // Humo en tres sitios de la ciudad, y su resplandor.
    return [330, 392, 590].flatMap((x, i) => [
      svg('ellipse', { class: 'escena-informe__fuego', cx: x, cy: 160, rx: 26, ry: 16 }),
      svg('path', {
        class: 'escena-informe__humo',
        style: `animation-delay: ${-i * 1.7}s`,
        d: `M${x - 5} 160c-9 -22 12 -34 2 -58c-7 -18 14 -30 8 -56c16 18 12 34 8 52c-5 22 8 36 -4 62z`,
      }),
    ]);
  }
  return [];
}

/** Lluvia fina, solo cuando las cosas van mal. */
function lluvia(situacion: Situacion): SVGElement[] {
  if (situacion !== 'dificil') return [];
  const azar = crearAzar(11);
  const gotas = Array.from({ length: 70 }, () => {
    const [x, y] = [azar.siguiente() * ANCHO, azar.siguiente() * ALTO];
    return `M${x.toFixed(0)} ${y.toFixed(0)}l-3 11`;
  }).join('');
  return [svg('path', { class: 'escena-informe__lluvia', d: gotas })];
}

/** La escena de un país en una situación. Es un adorno: lo que cuenta está escrito al lado. */
export function escenaInforme(pais: string, situacion: Situacion, raiz = './'): SVGSVGElement {
  const id = `escena-${++cuenta}`;
  const { cielo, ciudad } = COLORES[situacion];
  const { luces, nubes, opacidad } = DETALLES[situacion];
  const semilla = numeroDe(pais);
  const lejos = edificios(semilla, { ancho: [16, 34], alto: [34, 104] }, 0);
  const cerca = edificios(semilla + 1, { ancho: [24, 46], alto: [16, 58] }, luces);
  const azar = crearAzar(semilla + 2);
  const nube = (i: number): SVGElement => {
    const x = Math.round(((i + azar.siguiente()) * ANCHO) / nubes);
    const y = Math.round(16 + azar.siguiente() * 50);
    const r = 11 + azar.siguiente() * 9;
    return svg('path', {
      d: `M${x - r * 2.4} ${y}a${r} ${r * 0.8} 0 0 1 ${r * 1.3} -${r * 0.7}a${r * 1.2} ${r} 0 0 1 ${r * 2.2} 0a${r} ${r * 0.8} 0 0 1 ${r * 1.3} ${r * 0.7}z`,
    });
  };
  const parada = (offset: number, color: string, opaco = 1): SVGElement =>
    svg('stop', { offset, 'stop-color': color, 'stop-opacity': opaco });
  return svg(
    'svg',
    {
      class: 'escena-informe',
      viewBox: `0 0 ${ANCHO} ${ALTO}`,
      preserveAspectRatio: 'xMaxYMax slice',
      'aria-hidden': 'true',
      'data-situacion': situacion,
    },
    svg(
      'defs',
      {},
      svg(
        'linearGradient',
        { id: `${id}-cielo`, x1: 0, y1: 0, x2: 0, y2: 1 },
        parada(0, cielo[0]),
        parada(0.5, cielo[1]),
        parada(0.92, cielo[2]),
      ),
      svg(
        'radialGradient',
        { id: `${id}-sol` },
        parada(0, '#ffe9b8', 0.75),
        parada(1, '#ffe9b8', 0),
      ),
    ),
    svg('rect', { width: ANCHO, height: ALTO, fill: `url(#${id}-cielo)` }),
    ...(situacion === 'buena' ? tiempo(situacion, id) : []),
    svg(
      'g',
      { class: 'escena-informe__nubes', fill: NUBE[situacion], opacity: opacidad },
      ...Array.from({ length: nubes }, (_, i) => nube(i)),
    ),
    svg('path', { class: 'escena-informe__lejos', d: lejos.perfil, fill: ciudad[0] }),
    ...(situacion === 'critica' ? tiempo(situacion, id) : []),
    svg('path', { d: cerca.perfil, fill: ciudad[1] }),
    svg('path', { class: 'escena-informe__ventanas', d: cerca.ventanas }),
    svg('rect', { y: SUELO, width: ANCHO, height: ALTO - SUELO, fill: ciudad[1] }),
    sede(pais, situacion, raiz),
    ...lluvia(situacion),
  );
}
