/**
 * La maqueta de una obra (tarea f43-t3): el edificio en perspectiva isométrica, que crece por plantas según lo
 * que está hecho, con su andamio y su grúa. Al inaugurarlo, banderas y confeti. Dibujada con código; es un
 * adorno: lo que cuenta está escrito al lado.
 */
import { crearAzar } from '../sim/azar';
import { INFRA, type TipoInfra } from '../sim/infraestructuras';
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
const EDIFICIOS: Readonly<Partial<Record<TipoInfra, readonly Cuerpo[]>>> = {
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
  puertos: [
    { x: 0.5, y: 0.5, ancho: 2, fondo: 2.2, plantas: 2, tono: 'pared' },
    { x: 3, y: 0.6, ancho: 1, fondo: 2.2, plantas: 2, tono: 'ladrillo', ciego: true },
    { x: 4.2, y: 0.6, ancho: 1, fondo: 2.2, plantas: 3, tono: 'acento', ciego: true },
    { x: 5.4, y: 0.6, ancho: 1, fondo: 2.2, plantas: 1, tono: 'claro', ciego: true },
  ],
  aeropuertos: [
    { x: 0.6, y: 0.5, ancho: 5.4, fondo: 1.6, plantas: 2, tono: 'claro' },
    { x: 6.4, y: 0.6, ancho: 0.8, fondo: 0.8, plantas: 6, tono: 'pared' },
    { x: 2, y: 2.1, ancho: 0.8, fondo: 1, plantas: 1, tono: 'acento' },
    { x: 4, y: 2.1, ancho: 0.8, fondo: 1, plantas: 1, tono: 'acento' },
  ],
};
/** Las que se alargan en vez de crecer: a qué altura van (píxeles), lo anchas que son y lo que pasa por ellas. */
const VIAS: Readonly<
  Partial<Record<TipoInfra, { alto: number; fondo: number; pasa: 'coches' | 'tren' | 'veloz' }>>
> = {
  carreteras: { alto: 0, fondo: 1.8, pasa: 'coches' },
  autopistas: { alto: 16, fondo: 3, pasa: 'coches' },
  trenes: { alto: 3, fondo: 1.7, pasa: 'tren' },
  altaVelocidad: { alto: 26, fondo: 1.8, pasa: 'veloz' },
  metro: { alto: 2, fondo: 1.8, pasa: 'tren' },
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

/** Una carretera o una vía: avanza de un lado a otro del solar, sobre pilares si va en alto. */
function trazado(
  { alto, fondo, pasa }: NonNullable<(typeof VIAS)[TipoInfra]>,
  hecho: number,
  acabada: boolean,
): SVGElement[] {
  const [w, d] = SOLAR;
  const [y0, y1] = [(d - fondo) / 2, (d + fondo) / 2];
  const largo = Math.max(0, Math.min(1, hecho)) * w;
  const canto = 3;
  const linea = (y: number, z = alto): string => {
    const [p, q] = [iso(0, y, z), iso(largo, y, z)];
    return `M${n1(p[0])} ${n1(p[1])}L${n1(q[0])} ${n1(q[1])}`;
  };
  const piezas: SVGElement[] = [
    // Lo que falta, marcado en el suelo.
    svg('path', {
      class: 'maqueta__cimiento',
      d: camino([iso(0, y0), iso(w, y0), iso(w, y1), iso(0, y1)]),
    }),
  ];
  if (largo < 0.05) return piezas;
  if (alto > canto) {
    for (let x = 1; x < largo; x += 2) {
      const medio = (y0 + y1) / 2;
      const [a, b] = [iso(x - 0.2, medio + 0.3), iso(x + 0.2, medio + 0.3)];
      const arriba = alto - canto;
      piezas.push(
        svg('path', {
          class: 'maqueta__pilar',
          d: camino([a, b, [b[0], b[1] - arriba], [a[0], a[1] - arriba]]),
        }),
      );
    }
  }
  piezas.push(
    svg(
      'g',
      { class: 'maqueta__via', 'data-pasa': pasa },
      svg('path', {
        class: 'maqueta__izquierda',
        d: camino([
          iso(0, y1, alto),
          iso(largo, y1, alto),
          iso(largo, y1, alto - canto),
          iso(0, y1, alto - canto),
        ]),
      }),
      svg('path', {
        class: 'maqueta__derecha',
        d: camino([
          iso(largo, y0, alto),
          iso(largo, y1, alto),
          iso(largo, y1, alto - canto),
          iso(largo, y0, alto - canto),
        ]),
      }),
      svg('path', {
        class: 'maqueta__techo',
        d: camino([iso(0, y0, alto), iso(largo, y0, alto), iso(largo, y1, alto), iso(0, y1, alto)]),
      }),
      ...(pasa === 'coches'
        ? [svg('path', { class: 'maqueta__raya', d: linea((y0 + y1) / 2) })]
        : [
            svg('path', { class: 'maqueta__traviesas', d: linea((y0 + y1) / 2) }),
            svg('path', { class: 'maqueta__railes', d: linea(y0 + 0.5) + linea(y1 - 0.5) }),
          ]),
    ),
  );
  if (!acabada) return piezas;
  // Lo que pasa por ella: varios coches, o un tren con sus vagones.
  const cuantos = pasa === 'coches' ? 3 : pasa === 'tren' ? 3 : 4;
  const mide = pasa === 'coches' ? 0.7 : 1.05;
  const [dx, dy] = [w * U * 0.92, w * U * 0.5];
  const vagones = Array.from({ length: cuantos }, (_, i) =>
    cuerpo(
      {
        x: pasa === 'coches' ? 0 : i * (mide + 0.06),
        y: pasa === 'coches' ? (i % 2 ? y0 + 0.3 : y1 - 0.8) : (y0 + y1) / 2 - 0.35,
        ancho: mide,
        fondo: 0.7,
        plantas: 1,
        tono: pasa === 'coches' ? (['acento', 'ladrillo', 'claro'] as const)[i % 3]! : 'claro',
        ciego: true,
      },
      pasa === 'coches' ? 4 : 7,
    ),
  );
  const mueve = (dentro: SVGElement[], i = 0): SVGElement =>
    svg(
      'g',
      { transform: `translate(0 ${-alto})` },
      svg(
        'g',
        {
          class: 'maqueta__pasa',
          'data-pasa': pasa,
          style: `--dx: ${n1(dx)}px; --dy: ${n1(dy)}px; animation-delay: ${n1(-1.7 * i)}s`,
        },
        ...dentro,
      ),
    );
  piezas.push(...(pasa === 'coches' ? vagones.map((c, i) => mueve([c], i)) : [mueve(vagones)]));
  return piezas;
}
/** El mar de un puerto, o la pista de un aeropuerto, con lo que llega. */
function delante(tipo: TipoInfra, acabada: boolean): SVGElement[] {
  const [w, d] = SOLAR;
  if (tipo === 'puertos') {
    const casco = [iso(1.4, 5.1, 6), iso(6, 5.1, 6), iso(5.6, 5.1), iso(1.8, 5.1)];
    return [
      svg('path', {
        class: 'maqueta__mar',
        d: camino([iso(0, 3.6), iso(w, 3.6), iso(w, d), iso(0, d)]),
      }),
      ...(acabada
        ? [
            svg(
              'g',
              { class: 'maqueta__barco' },
              svg('path', { class: 'maqueta__casco', d: camino(casco) }),
              cuerpo(
                {
                  x: 2.2,
                  y: 4.5,
                  ancho: 2.4,
                  fondo: 0.6,
                  plantas: 1,
                  tono: 'ladrillo',
                  ciego: true,
                },
                12,
              ),
            ),
          ]
        : []),
    ];
  }
  if (tipo !== 'aeropuertos') return [];
  const [a, b] = [iso(0.3, 5.4), iso(w - 0.3, 5.4)];
  return [
    svg('path', {
      class: 'maqueta__pista',
      d: camino([iso(0, 4.5), iso(w, 4.5), iso(w, 6.3), iso(0, 6.3)]),
    }),
    svg('path', {
      class: 'maqueta__raya',
      d: `M${n1(a[0])} ${n1(a[1])}L${n1(b[0])} ${n1(b[1])}`,
    }),
    ...(acabada
      ? [
          svg(
            'g',
            { class: 'maqueta__avion' },
            svg('path', {
              d: `M${n1(a[0])} ${n1(a[1] - 3)}l18 9.8 4 .4-2 2.3-20-9.5-4-6 2-.4zm9 6-5 7 3 .4 8-4.500zm3-1 7-3.5 2.5 1.2-5.5 4z`,
            }),
          ),
        ]
      : []),
  ];
}

export type MomentoObra = 'solar' | 'obras' | 'parada' | 'terminada';

/**
 * La maqueta de una obra. `hecho`: la parte construida (tanto por uno); `momento`: si se trabaja, está
 * parada o se inaugura.
 */
export function maquetaObra(tipo: TipoInfra, hecho: number, momento: MomentoObra): SVGSVGElement {
  const cuerpos = [...(EDIFICIOS[tipo] ?? [])].sort((a, b) => a.x + a.y - (b.x + b.y));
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
  const acabada = momento === 'terminada';
  const via = VIAS[tipo];
  if (via) piezas.push(...trazado(via, acabada ? 1 : hecho, acabada));
  piezas.unshift(...delante(tipo, acabada));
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
          ...(INFRA[tipo].red
            ? []
            : [
                [7.4, 6.2],
                [6.4, 6.4],
                [7.5, 5],
              ]
          ).map(([x, y]) => {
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
