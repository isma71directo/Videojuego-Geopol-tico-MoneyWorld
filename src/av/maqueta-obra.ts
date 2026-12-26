/**
 * La maqueta de una obra (tarea f43-t3): el edificio en perspectiva isométrica, que crece por plantas según lo
 * que está hecho, con su andamio y su grúa. Al inaugurarlo, banderas y confeti. Dibujada con código; es un
 * adorno: lo que cuenta está escrito al lado.
 */
import { crearAzar } from '../sim/azar';
import type { TipoCentral } from '../sim/energia-2010';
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
  viviendas: [
    { x: 0.6, y: 0.5, ancho: 2.4, fondo: 2, plantas: 5, tono: 'ladrillo' },
    { x: 4.2, y: 0.5, ancho: 2.4, fondo: 2, plantas: 4, tono: 'claro' },
    { x: 0.6, y: 4, ancho: 2.4, fondo: 2, plantas: 4, tono: 'claro' },
    { x: 4.2, y: 4, ancho: 2.4, fondo: 2, plantas: 3, tono: 'ladrillo' },
  ],
  desaladoras: [
    { x: 0.5, y: 0.5, ancho: 4.6, fondo: 1.8, plantas: 2, tono: 'claro' },
    { x: 5.4, y: 0.5, ancho: 1.7, fondo: 1.2, plantas: 1, tono: 'acento' },
  ],
  depuradoras: [{ x: 0.5, y: 0.4, ancho: 2.8, fondo: 1.3, plantas: 2, tono: 'claro' }],
  puertos: [
    { x: 0.5, y: 0.5, ancho: 2, fondo: 2.2, plantas: 2, tono: 'pared' },
    { x: 3, y: 0.6, ancho: 1, fondo: 2.2, plantas: 2, tono: 'ladrillo', ciego: true },
    { x: 4.2, y: 0.6, ancho: 1, fondo: 2.2, plantas: 3, tono: 'acento', ciego: true },
    { x: 5.4, y: 0.6, ancho: 1, fondo: 2.2, plantas: 1, tono: 'claro', ciego: true },
  ],
  almacenNuclear: [
    { x: 0.6, y: 0.6, ancho: 6.6, fondo: 1.7, plantas: 2, tono: 'claro', ciego: true },
  ],
  almacenProfundo: [{ x: 0.7, y: 0.6, ancho: 3.8, fondo: 1.6, plantas: 2, tono: 'pared' }],
  aeropuertos: [
    { x: 0.6, y: 0.5, ancho: 5.4, fondo: 1.6, plantas: 2, tono: 'claro' },
    { x: 6.4, y: 0.6, ancho: 0.8, fondo: 0.8, plantas: 6, tono: 'pared' },
    { x: 2, y: 2.1, ancho: 0.8, fondo: 1, plantas: 1, tono: 'acento' },
    { x: 4, y: 2.1, ancho: 0.8, fondo: 1, plantas: 1, tono: 'acento' },
  ],
};
/** Las centrales eléctricas (tarea f45-t3): sus naves y, aparte, lo que las distingue. */
const NAVES: Readonly<Partial<Record<TipoCentral, readonly Cuerpo[]>>> = {
  carbon: [
    { x: 0.7, y: 0.8, ancho: 2.4, fondo: 2.4, plantas: 5, tono: 'pared', ciego: true },
    { x: 3.1, y: 0.8, ancho: 2.6, fondo: 2.4, plantas: 2, tono: 'claro' },
  ],
  gas: [
    { x: 0.7, y: 1, ancho: 4.6, fondo: 2.2, plantas: 2, tono: 'claro' },
    { x: 0.7, y: 3.8, ancho: 2.2, fondo: 1.4, plantas: 1, tono: 'acento' },
  ],
  petroleo: [{ x: 0.7, y: 0.8, ancho: 3.4, fondo: 2.2, plantas: 3, tono: 'pared' }],
  nuclear: [{ x: 3.4, y: 4.4, ancho: 3.8, fondo: 1.6, plantas: 2, tono: 'claro' }],
  biomasa: [
    { x: 0.7, y: 1, ancho: 3.2, fondo: 2.4, plantas: 3, tono: 'ladrillo' },
    { x: 3.9, y: 1.4, ancho: 1.6, fondo: 1.6, plantas: 1, tono: 'claro' },
  ],
};
/** Lo que no es un cuerpo: chimeneas, torres de refrigeración, tanques, molinos, paneles y la presa. */
interface Pieza {
  que: 'chimenea' | 'torre' | 'tanque' | 'cupula' | 'monton' | 'molino' | 'paneles' | 'presa';
  x: number;
  y: number;
  radio: number;
  alto: number;
}
const PIEZAS: Readonly<Record<TipoCentral, readonly Pieza[]>> = {
  carbon: [
    { que: 'chimenea', x: 6.4, y: 1.4, radio: 0.42, alto: 74 },
    { que: 'monton', x: 2, y: 5.2, radio: 1.2, alto: 15 },
    { que: 'monton', x: 4.6, y: 5.4, radio: 1, alto: 12 },
  ],
  gas: [
    { que: 'chimenea', x: 6.2, y: 1.6, radio: 0.4, alto: 46 },
    { que: 'chimenea', x: 6.2, y: 3.2, radio: 0.4, alto: 46 },
    { que: 'tanque', x: 5, y: 5.2, radio: 0.9, alto: 14 },
  ],
  petroleo: [
    { que: 'chimenea', x: 5.4, y: 1.4, radio: 0.42, alto: 66 },
    { que: 'tanque', x: 2, y: 4.9, radio: 1.15, alto: 20 },
    { que: 'tanque', x: 5, y: 4.9, radio: 1.15, alto: 20 },
  ],
  nuclear: [
    { que: 'torre', x: 2, y: 1.8, radio: 1.35, alto: 50 },
    { que: 'torre', x: 5.6, y: 1.6, radio: 1.35, alto: 50 },
    { que: 'cupula', x: 1.7, y: 5, radio: 1.05, alto: 28 },
  ],
  hidraulica: [{ que: 'presa', x: 4, y: 3.4, radio: 1, alto: 44 }],
  eolica: [
    { que: 'molino', x: 1.6, y: 1.6, radio: 20, alto: 50 },
    { que: 'molino', x: 5.8, y: 2.2, radio: 21, alto: 54 },
    { que: 'molino', x: 3.4, y: 5.2, radio: 21, alto: 54 },
  ],
  solar: [{ que: 'paneles', x: 0, y: 0, radio: 1, alto: 9 }],
  biomasa: [
    { que: 'chimenea', x: 6.3, y: 1.4, radio: 0.36, alto: 52 },
    { que: 'tanque', x: 4.6, y: 4.8, radio: 0.85, alto: 30 },
    { que: 'monton', x: 2, y: 5.2, radio: 1.1, alto: 10 },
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
  if (tipo === 'desaladoras') {
    // (El mar y los tubos por los que entra su agua.)
    const tubos = [2, 2.7, 3.4].map((x) => {
      const [a, b, c] = [iso(x, 2.3, 5), iso(x, 3.9, 5), iso(x, 5.6)];
      return `M${n1(a[0])} ${n1(a[1])}L${n1(b[0])} ${n1(b[1])}L${n1(c[0])} ${n1(c[1])}`;
    });
    return [
      svg('path', {
        class: 'maqueta__mar',
        d: camino([iso(0, 4.2), iso(w, 4.2), iso(w, d), iso(0, d)]),
      }),
      svg('path', { class: 'maqueta__toma', d: tubos.join('') }),
      ...(acabada
        ? [svg('path', { class: 'maqueta__flujo maqueta__flujo--agua', d: tubos.join('') })]
        : []),
    ];
  }
  if (tipo === 'puertos' || tipo === 'regasificadoras') {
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
                  tono: tipo === 'puertos' ? 'ladrillo' : 'claro',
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

/** Una elipse en el suelo, o a una altura: lo que se ve de un círculo. */
const elipse = (x: number, y: number, radio: number, z = 0): [Punto, number, number] => [
  iso(x, y, z),
  radio * U * 1.3,
  radio * U * 0.7,
];
/** Un cuerpo redondo, con otro radio abajo, en medio y arriba. */
function redondo(
  { x, y, radio, alto }: Pieza,
  tono: string,
  [abajo, medio, arriba]: readonly [number, number, number] = [1, 1, 1],
): SVGElement {
  const [[cx, base], a, b] = elipse(x, y, radio);
  const tapa = base - alto;
  const lado = (s: 1 | -1): string => {
    const [r0, r1, r2] = [abajo * a * s, medio * a * s, arriba * a * s];
    return s < 0
      ? `M${n1(cx + r0)} ${n1(base)}Q${n1(cx + 2 * r1 - (r0 + r2) / 2)} ${n1(base - alto * 0.55)} ${n1(cx + r2)} ${n1(tapa)}`
      : `L${n1(cx + r2)} ${n1(tapa)}Q${n1(cx + 2 * r1 - (r0 + r2) / 2)} ${n1(base - alto * 0.55)} ${n1(cx + r0)} ${n1(base)}`;
  };
  const suelo = `A${n1(abajo * a)} ${n1(abajo * b)} 0 0 1 ${n1(cx - abajo * a)} ${n1(base)}z`;
  return svg(
    'g',
    { 'data-tono': tono },
    svg('path', { class: 'maqueta__izquierda', d: `${lado(-1)}${lado(1)}${suelo}` }),
    // (La sombra, en la mitad derecha.)
    svg('path', {
      class: 'maqueta__sombra',
      d: `M${n1(cx + arriba * a * 0.25)} ${n1(tapa)}${lado(1)}A${n1(abajo * a)} ${n1(abajo * b)} 0 0 1 ${n1(cx + abajo * a * 0.25)} ${n1(base + abajo * b * 0.97)}z`,
    }),
    svg('ellipse', {
      class: 'maqueta__techo',
      cx: n1(cx),
      cy: n1(tapa),
      rx: n1(arriba * a),
      ry: n1(arriba * b),
    }),
  );
}
/** El humo o el vapor que sale de una pieza. */
function humo({ x, y, alto }: Pieza, que: 'humo' | 'vapor'): SVGElement {
  const [cx, base] = iso(x, y, alto);
  return svg(
    'g',
    { class: 'maqueta__humo', 'data-que': que },
    ...[0, 1, 2].map((i) =>
      svg('circle', {
        cx: n1(cx),
        cy: n1(base - 2),
        r: que === 'vapor' ? 8 : 4.5,
        style: `animation-delay: ${-1.4 * i}s`,
      }),
    ),
  );
}
function pieza(p: Pieza, tipo: TipoCentral, acabada: boolean): SVGElement[] {
  const [cx, base] = iso(p.x, p.y);
  if (p.que === 'chimenea') {
    return [
      redondo(p, tipo === 'gas' ? 'claro' : 'ladrillo', [1.15, 0.95, 0.8]),
      ...(acabada ? [humo(p, 'humo')] : []),
    ];
  }
  if (p.que === 'torre') {
    return [redondo(p, 'claro', [1, 0.66, 0.74]), ...(acabada ? [humo(p, 'vapor')] : [])];
  }
  if (p.que === 'tanque') return [redondo(p, tipo === 'petroleo' ? 'pared' : 'claro')];
  if (p.que === 'cupula') {
    const [, a] = elipse(p.x, p.y, p.radio);
    const cuerpoAlto = p.alto * 0.55;
    const y = base - cuerpoAlto;
    return [
      redondo({ ...p, alto: cuerpoAlto }, 'claro'),
      svg('path', {
        class: 'maqueta__cupula',
        d: `M${n1(cx - a)} ${n1(y)}A${n1(a)} ${n1(p.alto * 0.62)} 0 0 1 ${n1(cx + a)} ${n1(y)}A${n1(a)} ${n1(p.radio * U * 0.7)} 0 0 1 ${n1(cx - a)} ${n1(y)}z`,
      }),
    ];
  }
  if (p.que === 'monton') {
    const [, a, b] = elipse(p.x, p.y, p.radio);
    return [
      svg('path', {
        class: 'maqueta__monton',
        'data-de': tipo,
        d: `M${n1(cx - a)} ${n1(base)}Q${n1(cx - a * 0.3)} ${n1(base - p.alto * 1.5)} ${n1(cx + a * 0.2)} ${n1(base - p.alto)}T${n1(cx + a)} ${n1(base)}A${n1(a)} ${n1(b)} 0 0 1 ${n1(cx - a)} ${n1(base)}z`,
      }),
    ];
  }
  if (p.que === 'molino') {
    const eje = base - p.alto;
    const pala = `M${n1(cx - 1.1)} ${n1(eje)}L${n1(cx)} ${n1(eje - p.radio)}L${n1(cx + 1.6)} ${n1(eje - 5)}z`;
    return [
      svg('path', {
        class: 'maqueta__mastil',
        d: `M${n1(cx - 1.7)} ${n1(base)}L${n1(cx - 0.9)} ${n1(eje)}h1.8L${n1(cx + 1.7)} ${n1(base)}z`,
      }),
      ...(p.alto > 40
        ? [
            svg(
              'g',
              {
                class: 'maqueta__palas',
                style: `transform-origin: ${n1(cx)}px ${n1(eje)}px; animation-delay: ${n1(-p.x)}s`,
              },
              ...[0, 120, 240].map((g) =>
                svg('path', { d: pala, transform: `rotate(${g} ${n1(cx)} ${n1(eje)})` }),
              ),
              svg('circle', { cx: n1(cx), cy: n1(eje), r: 1.9 }),
            ),
          ]
        : []),
    ];
  }
  return [];
}
/** Los paneles, en filas: se ponen de una en una. */
function paneles(hecho: number, alto: number): SVGElement[] {
  const filas: [number, number][] = [];
  for (let y = 0.6; y < 6.2; y += 1.45) for (const x of [0.5, 4.2]) filas.push([x, y]);
  return filas.slice(0, Math.ceil(hecho * filas.length)).map(([x, y]) => {
    const placa = [
      iso(x, y, alto),
      iso(x + 3.3, y, alto),
      iso(x + 3.3, y + 0.95, 1.5),
      iso(x, y + 0.95, 1.5),
    ];
    const rayas = [1, 2, 3, 4].map((i) => {
      const [a, b] = [iso(x + 0.66 * i, y, alto), iso(x + 0.66 * i, y + 0.95, 1.5)];
      return `M${n1(a[0])} ${n1(a[1])}L${n1(b[0])} ${n1(b[1])}`;
    });
    return svg(
      'g',
      { class: 'maqueta__panel' },
      svg('path', { d: camino(placa) }),
      svg('path', { class: 'maqueta__rejilla', d: rayas.join('') }),
    );
  });
}
/** La presa: el agua que sujeta, el muro, que sube, y lo que cae por él. */
function presa(hecho: number, alto: number, acabada: boolean): SVGElement[] {
  const [w, d] = SOLAR;
  const z = Math.max(1, hecho * alto);
  const lleno = acabada ? alto * 0.8 : 0;
  const [y0, y1] = [3, 4];
  return [
    // El agua de arriba, por detrás del muro.
    ...(lleno > 0
      ? [
          svg('path', {
            class: 'maqueta__mar',
            d: camino([iso(0, 0, lleno), iso(w, 0, lleno), iso(w, y0, lleno), iso(0, y0, lleno)]),
          }),
          svg('path', {
            class: 'maqueta__orilla',
            d: camino([iso(w, 0), iso(w, y0), iso(w, y0, lleno), iso(w, 0, lleno)]),
          }),
        ]
      : []),
    // El río, por delante.
    svg('path', {
      class: 'maqueta__mar',
      d: camino([iso(2.6, y1), iso(5.4, y1), iso(5.4, d), iso(2.6, d)]),
    }),
    cuerpo({ x: 0, y: y0, ancho: w, fondo: y1 - y0, plantas: 4, tono: 'claro', ciego: true }, z),
    ...(acabada
      ? [
          svg('path', {
            class: 'maqueta__salto',
            d: [3.1, 3.7, 4.3, 4.9]
              .map((x) => {
                const [a, b] = [iso(x, y1, alto * 0.78), iso(x, y1 + 0.2)];
                return `M${n1(a[0])} ${n1(a[1])}L${n1(b[0])} ${n1(b[1])}`;
              })
              .join(''),
          }),
        ]
      : []),
  ];
}
/** Lo propio de cada central, según lo que está hecho. */
function deLaCentral(tipo: TipoCentral, hecho: number, acabada: boolean): SVGElement[] {
  const parte = Math.max(0, Math.min(1, acabada ? 1 : hecho));
  if (tipo === 'hidraulica') return presa(parte, PIEZAS.hidraulica[0]!.alto, acabada);
  if (tipo === 'solar') return paneles(parte, PIEZAS.solar[0]!.alto);
  if (parte < 0.04) return [];
  return [...PIEZAS[tipo]]
    .sort((a, b) => a.x + a.y - (b.x + b.y))
    .flatMap((p) => pieza({ ...p, alto: p.alto * parte }, tipo, acabada));
}

/** Los depósitos de una planta de gas licuado: crecen con la obra. */
const DEPOSITOS: readonly Pieza[] = [
  { que: 'cupula', x: 1.9, y: 1.7, radio: 1.25, alto: 34 },
  { que: 'cupula', x: 4.9, y: 1.7, radio: 1.25, alto: 34 },
];
/** Un almacén de residuos: contenedores de hormigón en fila, que llegan de uno en uno. */
const CONTENEDORES: readonly Pieza[] = [1.1, 2.7, 4.3, 5.9].flatMap((x) =>
  [3.4, 5].map((y) => ({ que: 'tanque', x: x + 0.3, y, radio: 0.62, alto: 25 }) as const),
);
/** Los depósitos de una desaladora. */
const DEPOSITOS_DE_AGUA: readonly Pieza[] = [
  { que: 'tanque', x: 5.7, y: 2.7, radio: 0.62, alto: 20 },
  { que: 'tanque', x: 7, y: 2.7, radio: 0.62, alto: 20 },
];
/** Una depuradora: balsas redondas, que se hacen de una en una; al acabar, con agua y un brazo que gira. */
function balsas(hecho: number, acabada: boolean): SVGElement[] {
  const parte = Math.max(0, Math.min(1, acabada ? 1 : hecho));
  const sitios = [
    [5.7, 1.7, 1.45],
    [2.2, 4.4, 1.6],
    [5.9, 5.1, 1.45],
  ] as const;
  return sitios.flatMap(([x, y, radio], i) => {
    const alto = 9 * Math.max(0, Math.min(1, parte * 3 - i));
    if (alto < 0.5) return [];
    const p: Pieza = { que: 'tanque', x, y, radio, alto };
    if (!acabada) return [redondo(p, 'pared')];
    const [, a, b] = elipse(x, y, radio);
    const [cx, cy] = iso(x, y, alto);
    return [
      redondo(p, 'pared'),
      svg('ellipse', {
        class: 'maqueta__balsa',
        'data-paso': i,
        cx: n1(cx),
        cy: n1(cy),
        rx: n1(a * 0.86),
        ry: n1(b * 0.86),
      }),
      // (El brazo gira en un círculo aplastado, como la balsa.)
      svg(
        'g',
        { transform: `translate(${n1(cx)} ${n1(cy)}) scale(1 ${(b / a).toFixed(2)})` },
        svg('path', {
          class: 'maqueta__brazo',
          style: `animation-delay: ${-3 * i}s`,
          d: `M0 0L${n1(a * 0.84)} 0`,
        }),
      ),
    ];
  });
}
/** Un almacén profundo: el pozo, que baja por escalones, y los contenedores en el fondo. */
function galeria(hecho: number, acabada: boolean): SVGElement[] {
  const escalones = 4;
  const hechos = acabada ? escalones : Math.max(0, Math.min(1, hecho)) * escalones;
  const piezas: SVGElement[] = [];
  for (let i = 0; i < Math.ceil(hechos); i++) {
    const m = 0.45 * i;
    const [x0, y0, x1, y1] = [0.6 + m, 2.9 + m * 0.5, 7.2 - m, 6.5 - m * 0.55];
    const z = -4.5 * i;
    piezas.push(
      svg('path', {
        class: 'maqueta__pozo',
        style: `--hondo: ${i}`,
        d: camino([iso(x0, y0, z), iso(x1, y0, z), iso(x1, y1, z), iso(x0, y1, z)]),
      }),
    );
  }
  if (acabada) {
    for (const x of [3, 3.9, 4.8]) {
      piezas.push(
        ...pieza({ que: 'tanque', x, y: 4.9, radio: 0.34, alto: 9 }, 'petroleo', true).map((e) => {
          e.setAttribute('transform', 'translate(0 13)');
          return e;
        }),
      );
    }
  }
  // La torre del pozo, con su cabina que sube y baja.
  const [bx, by] = iso(6.2, 2);
  const alto = 40 * Math.min(1, acabada ? 1 : 0.3 + hecho);
  piezas.push(
    svg('path', {
      class: 'maqueta__torre',
      d: `M${n1(bx - 9)} ${n1(by)}L${n1(bx - 2)} ${n1(by - alto)}h4L${n1(bx + 9)} ${n1(by)}M${n1(bx - 6)} ${n1(by - alto * 0.42)}h12M${n1(bx - 4)} ${n1(by - alto * 0.72)}h8`,
    }),
    ...(acabada
      ? [
          svg('rect', {
            class: 'maqueta__cabina',
            x: n1(bx - 2.5),
            y: n1(by - 30),
            width: 5,
            height: 7,
            rx: 1,
          }),
        ]
      : []),
  );
  return piezas;
}
/** Un gasoducto: se abre la zanja y se tiende el tubo de un lado a otro, con su estación de bombeo. */
function tubo(hecho: number, acabada: boolean): SVGElement[] {
  const [w] = SOLAR;
  const y = 3.6;
  const parte = Math.max(0, Math.min(1, acabada ? 1 : hecho));
  const hasta = Math.max(0.3, parte * w);
  const linea = (x0: number, x1: number, dy: number, z: number): string => {
    const [a, b] = [iso(x0, y + dy, z), iso(x1, y + dy, z)];
    return `M${n1(a[0])} ${n1(a[1])}L${n1(b[0])} ${n1(b[1])}`;
  };
  const apoyos = Array.from({ length: Math.floor(hasta / 1.3) }, (_, i) => 0.7 + 1.3 * i);
  return [
    svg('path', {
      class: 'maqueta__zanja',
      d: camino([iso(0, y - 0.75), iso(w, y - 0.75), iso(w, y + 0.75), iso(0, y + 0.75)]),
    }),
    svg('path', {
      class: 'maqueta__apoyo',
      d: apoyos
        .map((x) => {
          const [a, b] = [iso(x, y, 0), iso(x, y, 11)];
          return `M${n1(a[0] - 5)} ${n1(a[1])}h10M${n1(a[0])} ${n1(a[1])}L${n1(b[0])} ${n1(b[1])}`;
        })
        .join(''),
    }),
    svg('path', { class: 'maqueta__tubo', d: linea(0, hasta, 0, 14) }),
    svg('path', { class: 'maqueta__brillo', d: linea(0, hasta, -0.12, 16.5) }),
    ...(acabada ? [svg('path', { class: 'maqueta__flujo', d: linea(0, w, 0, 14) })] : []),
    ...(parte > 0.55
      ? [cuerpo({ x: 5.2, y: 4.7, ancho: 1.9, fondo: 1.3, plantas: 1, tono: 'acento' }, 13)]
      : []),
  ];
}
/** Una línea de alta tensión: tres torres, que se levantan una a una, y los cables, al acabar. */
function tendido(hecho: number, acabada: boolean): SVGElement[] {
  const sitios = [0.9, 3.9, 6.9];
  const alto = 74;
  const linea = (p: Punto, q: Punto): string => `M${n1(p[0])} ${n1(p[1])}L${n1(q[0])} ${n1(q[1])}`;
  const brazo = (x: number, lado: number, z: number): Punto => iso(x, 3.6 + lado * 1.5, z);
  const torres = sitios.flatMap((x, i) => {
    const h = alto * Math.max(0, Math.min(1, acabada ? 1 : hecho * 3.4 - i));
    if (h < 3) return [];
    const pata = (lado: number, z: number): Punto =>
      iso(x, 3.6 + lado * 0.85 * (1 - (0.82 * z) / alto), z);
    const trazos = [linea(pata(-1, 0), pata(-1, h)), linea(pata(1, 0), pata(1, h))];
    for (let z = 0; z + 9 <= h; z += 9) {
      trazos.push(linea(pata(-1, z), pata(1, z + 9)), linea(pata(1, z), pata(-1, z + 9)));
    }
    for (const z of [50, 64]) if (h > z) trazos.push(linea(brazo(x, -1, z), brazo(x, 1, z)));
    return [svg('path', { class: 'maqueta__torre', d: trazos.join('') })];
  });
  if (!acabada && hecho < 0.94) return torres;
  // (Los cables cuelgan un poco entre una torre y la siguiente.)
  const cables = [50, 64].flatMap((z) =>
    [-1, 1].map((lado) => {
      const [p, q, r] = sitios.map((x) => brazo(x, lado, z - 3)) as [Punto, Punto, Punto];
      const curva = (a: Punto, b: Punto): string =>
        `Q${n1((a[0] + b[0]) / 2)} ${n1((a[1] + b[1]) / 2 + 9)} ${n1(b[0])} ${n1(b[1])}`;
      return `M${n1(p[0])} ${n1(p[1])}${curva(p, q)}${curva(q, r)}`;
    }),
  );
  return [
    ...torres,
    svg('path', { class: 'maqueta__cable', d: cables.join('') }),
    ...(acabada
      ? [svg('path', { class: 'maqueta__chispa', d: cables.join(''), pathLength: 1 })]
      : []),
  ];
}

export type MomentoObra = 'solar' | 'obras' | 'parada' | 'terminada';

/**
 * La maqueta de una obra. `hecho`: la parte construida (tanto por uno); `momento`: si se trabaja, está
 * parada o se inaugura.
 */
export function maquetaObra(tipo: TipoInfra, hecho: number, momento: MomentoObra): SVGSVGElement {
  const cuerpos = [...(EDIFICIOS[tipo] ?? NAVES[tipo as TipoCentral] ?? [])].sort(
    (a, b) => a.x + a.y - (b.x + b.y),
  );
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
  if (tipo === 'gasoductos') piezas.push(...tubo(hecho, acabada));
  if (tipo === 'regasificadoras') {
    const parte = Math.max(0.04, Math.min(1, acabada ? 1 : hecho));
    piezas.push(...DEPOSITOS.flatMap((p) => pieza({ ...p, alto: p.alto * parte }, 'gas', acabada)));
  }
  if (tipo === 'almacenNuclear') {
    const cuantos = Math.round(CONTENEDORES.length * Math.max(0, Math.min(1, acabada ? 1 : hecho)));
    piezas.push(...CONTENEDORES.slice(0, cuantos).flatMap((p) => pieza(p, 'gas', acabada)));
  }
  if (tipo === 'almacenProfundo') piezas.push(...galeria(hecho, acabada));
  if (tipo === 'embalses') {
    piezas.push(...presa(acabada ? 1 : Math.max(0, Math.min(1, hecho)), 36, acabada));
  }
  if (tipo === 'depuradoras') piezas.push(...balsas(hecho, acabada));
  if (tipo === 'desaladoras') {
    const parte = Math.max(0.04, Math.min(1, acabada ? 1 : hecho));
    piezas.push(
      ...DEPOSITOS_DE_AGUA.flatMap((p) => pieza({ ...p, alto: p.alto * parte }, 'gas', acabada)),
    );
  }
  if (tipo === 'lineas') piezas.push(...tendido(Math.max(0, Math.min(1, hecho)), acabada));
  piezas.unshift(...delante(tipo, acabada));
  if (INFRA[tipo].central) {
    const suyas = deLaCentral(tipo as TipoCentral, hecho, acabada);
    // (Las torres de una nuclear van detrás de sus naves; lo demás, delante.)
    if (tipo === 'nuclear') piezas.unshift(...suyas);
    else piezas.push(...suyas);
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
