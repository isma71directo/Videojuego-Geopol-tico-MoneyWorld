/**
 * Economía › Sectores y empresas › Relaciones (Fase 53): los veintiocho sectores en un círculo y las líneas que unen a quien hace
 * algo con quien lo usa. Por ellas van puntos, más o menos deprisa según lo que pesan; donde algo no llega, se paran.
 */
import { icono } from '../av/iconos';
import { t } from '../i18n';
import type { Partida } from '../sim/partida';
import { conRamas, type Rama } from '../sim/ramas';
import { lazosDeRamas, type Lazo } from '../sim/resumen-ramas';
import { reducirMovimiento } from './componentes/animacion';
import { svg } from './componentes/graficos';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import { boton, nota, porCiento, titulo } from './gobierno-piezas';
import { nombrePais } from './hechos-vista';
import { ICONO_RAMA, loQueHace, nombreRama } from './nombres-ramas';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/sectores.css';
import './estilos/red-sectores.css';

const v = 'juego.redSectores';

/** El círculo, en el sentido del reloj desde abajo a la izquierda. */
export const GRUPOS = {
  tierra: [
    'agricultura',
    'ganaderia',
    'pesca',
    'silvicultura',
    'agua',
    'mineria',
    'petroleoGas',
    'electricidad',
  ],
  servicios: [
    'telecomunicaciones',
    'informatica',
    'finanzas',
    'inmobiliario',
    'publicos',
    'ocio',
    'turismo',
    'comercio',
    'transporte',
  ],
  fabricas: [
    'construccion',
    'maquinaria',
    'electronica',
    'defensa',
    'aeroespacial',
    'automocion',
    'metalurgia',
    'farmaceutica',
    'quimica',
    'textil',
    'alimentacion',
  ],
} as const satisfies Record<string, readonly Rama[]>;
type Grupo = keyof typeof GRUPOS;
const RADIO = 84;
const FUERA = 101;
/** Sin elegir ningún sector, solo las líneas que pesan esto o más. */
const DESDE = 0.04;
/** Lo que encarece producir para que se note (tanto por uno). */
const CARO = 0.02;

const en = (grados: number, radio: number): [number, number] => {
  const a = (grados * Math.PI) / 180;
  return [Math.round(100 * radio * Math.cos(a)) / 100, Math.round(100 * radio * Math.sin(a)) / 100];
};
/** El ángulo de cada sector y el de los dos extremos de cada grupo. */
const { sitios, arcos } = ((): {
  sitios: Record<Rama, number>;
  arcos: Record<Grupo, [desde: number, hasta: number]>;
} => {
  const grupos = Object.entries(GRUPOS) as [Grupo, readonly Rama[]][];
  const huecos = grupos.reduce((n, [, lista]) => n + lista.length + 1, 0);
  const paso = 360 / huecos;
  let sitio = 90 + paso * (GRUPOS.fabricas.length / 2 + 1);
  const todos = {} as Record<Rama, number>;
  const extremos = {} as Record<Grupo, [number, number]>;
  for (const [grupo, lista] of grupos) {
    const desde = sitio;
    for (const rama of lista) {
      todos[rama] = sitio;
      sitio += paso;
    }
    extremos[grupo] = [desde, sitio - paso];
    sitio += paso;
  }
  return { sitios: todos, arcos: extremos };
})();

let mirada: { partida: string; rama?: Rama } = { partida: '' };

export interface OpcionesRed {
  partida: Partida;
  verSector: (rama: Rama) => void;
  hacerPlan: (rama: Rama) => void;
}

export function vistaRed({ partida, verSector, hacerPlan }: OpcionesRed): VistaRefrescable {
  if (mirada.partida !== partida.id) mirada = { partida: partida.id };
  const vista = crearVista('banco poblacion infra recursos sectores red-sectores', (elemento) => {
    const pais = partida.jugador.paisId;
    if (!conRamas(partida.paises[pais])) {
      elemento.replaceChildren(nota(t('juego.industria.sinSectores')));
      return;
    }
    const lazos = lazosDeRamas(partida, pais);
    const { rama } = mirada;
    const elegir = (nueva: Rama | undefined): void => {
      sonar(nueva ? 'boton' : 'pestana');
      mirada = { partida: partida.id, ...(nueva ? { rama: nueva } : {}) };
      vista.actualizar();
    };
    elemento.replaceChildren(
      el(
        'section',
        { class: 'banco__panel' },
        titulo(t(`${v}.titulo`, { pais: nombrePais(pais) })),
        nota(t(`${v}.nota`)),
        elDiagrama(lazos, rama, elegir),
        leyenda(lazos, rama),
        ...(rama
          ? [
              el(
                'div',
                { class: 'gob__acciones' },
                boton(t(`${v}.ver`), () => verSector(rama), { 'data-foco': 'red-ver' }),
                boton(t(`${v}.plan`), () => hacerPlan(rama), { 'data-foco': 'red-plan' }),
                boton(t(`${v}.todos`), () => elegir(undefined), { 'data-foco': 'red-todos' }),
              ),
            ]
          : []),
      ),
      ...(rama ? [susLazos(lazos, rama, elegir)] : []),
      losProblemas(lazos, elegir),
    );
  });
  return vista;
}

// ── El dibujo ──

const comoEsta = (l: Lazo): 'falta' | 'caro' | 'bien' =>
  l.falta ? 'falta' : l.sube >= CARO ? 'caro' : 'bien';

/** Se dibuja dentro de un cuadrado; los sectores son botones puestos encima. */
function elDiagrama(
  lazos: readonly Lazo[],
  rama: Rama | undefined,
  elegir: (rama: Rama | undefined) => void,
): HTMLElement {
  const seVen = rama
    ? lazos.filter((l) => l.de === rama || l.a === rama)
    : lazos.filter((l) => l.parte >= DESDE);
  const quieto = reducirMovimiento();
  const ahora = performance.now() / 1000;
  const dibujo = svg('svg', { viewBox: '-110 -110 220 220', 'aria-hidden': 'true' });
  dibujo.append(...losGrupos());
  // (Las que más pesan, encima.)
  for (const [i, l] of seVen.toReversed().entries()) {
    const [x1, y1] = en(sitios[l.de], RADIO - 8);
    const [x2, y2] = en(sitios[l.a], RADIO - 8);
    // Cuanto más cerca están los dos, menos se acerca la línea al centro.
    const dobla = 0.15 + 0.5 * Math.max(0, 1 - Math.hypot(x2 - x1, y2 - y1) / 110);
    const [cx, cy] = [((x1 + x2) / 2) * dobla, ((y1 + y2) / 2) * dobla];
    const camino = `M${x1} ${y1}Q${cx.toFixed(2)} ${cy.toFixed(2)} ${x2} ${y2}`;
    const como = comoEsta(l);
    const datos = {
      'data-lazo': rama ? (l.a === rama ? 'usa' : 'usan') : 'todos',
      'data-como': como,
    };
    const linea = svg('path', { d: camino, class: 'red__linea', ...datos });
    linea.style.strokeWidth = String(Math.min(5, 0.5 + 11 * l.parte));
    dibujo.append(linea);
    if (quieto || como === 'falta' || (!rama && l.parte < 0.1)) continue;
    const dura = Math.max(1.8, 5.5 - 14 * l.parte);
    const cuantos = l.parte >= 0.15 ? 2 : 1;
    for (let n = 0; n < cuantos; n++) {
      // (Al volver a pintar, siguen por donde iban.)
      const empieza = (ahora + (n * dura) / cuantos + i * 0.7) % dura;
      dibujo.append(
        svg(
          'circle',
          { r: 1.7, class: 'red__punto', ...datos },
          svg('animateMotion', {
            path: camino,
            dur: `${dura.toFixed(2)}s`,
            begin: `-${empieza.toFixed(2)}s`,
            repeatCount: 'indefinite',
          }),
        ),
      );
    }
  }
  const suyos = new Set(rama ? seVen.flatMap((l) => [l.de, l.a]) : []);
  return el(
    'div',
    { class: 'red__dibujo' },
    dibujo as unknown as HTMLElement,
    ...(Object.keys(sitios) as Rama[]).map((r) => {
      const usa = lazos.filter((l) => l.a === r);
      const texto = t(`${v}.nodo`, {
        sector: nombreRama(r),
        usa: String(usa.length),
        usan: String(lazos.filter((l) => l.de === r).length),
      });
      const [x, y] = en(sitios[r], RADIO);
      const peor = usa.some((l) => l.falta)
        ? 'falta'
        : usa.reduce((n, l) => n + l.sube, 0) >= 0.05
          ? 'caro'
          : 'bien';
      const nodo = boton('', () => elegir(r === rama ? undefined : r), {
        class: 'red__nodo',
        title: nombreRama(r),
        'aria-label': texto,
        'aria-pressed': String(r === rama),
        'data-rama': r,
        'data-como': peor,
        'data-foco': `nodo-${r}`,
        ...(rama && !suyos.has(r) ? { 'data-lejos': '' } : {}),
      });
      nodo.append(icono(ICONO_RAMA[r]));
      nodo.style.setProperty('--x', `${((x + 110) / 2.2).toFixed(2)}%`);
      nodo.style.setProperty('--y', `${((y + 110) / 2.2).toFixed(2)}%`);
      return nodo;
    }),
    rama ? el('strong', { class: 'red__centro' }, nombreRama(rama)) : null,
  );
}
/** El nombre de cada grupo, por fuera del círculo (abajo, del revés para que se lea). */
function losGrupos(): SVGElement[] {
  return (Object.entries(arcos) as [Grupo, [number, number]][]).flatMap(([grupo, [a, b]]) => {
    const abajo = grupo === 'fabricas';
    const radio = abajo ? FUERA + 4 : FUERA;
    const [x1, y1] = en(abajo ? b : a, radio);
    const [x2, y2] = en(abajo ? a : b, radio);
    const id = `red-grupo-${grupo}`;
    return [
      svg('path', {
        id,
        class: 'red__arco',
        d: `M${x1} ${y1}A${radio} ${radio} 0 0 ${abajo ? 0 : 1} ${x2} ${y2}`,
      }),
      svg(
        'text',
        { class: 'red__grupo' },
        svg('textPath', { href: `#${id}`, startOffset: '50%' }, t(`${v}.grupos.${grupo}`)),
      ),
    ];
  });
}
function leyenda(lazos: readonly Lazo[], rama: Rama | undefined): HTMLElement {
  const suyos = rama ? lazos.filter((l) => l.de === rama || l.a === rama) : lazos;
  const como = new Set(suyos.map(comoEsta));
  const claves = [
    ...(rama ? (['usa', 'usan'] as const) : []),
    ...(como.has('caro') ? [rama ? ('caroPunto' as const) : ('caro' as const)] : []),
    ...(como.has('falta') ? (['falta'] as const) : []),
  ];
  return el(
    'ul',
    { class: 'red__leyenda' },
    ...claves.map((x) =>
      el('li', { 'data-clave': x }, el('i', {}), t(`${v}.leyenda.${x.replace('Punto', '')}`)),
    ),
  );
}

// ── Lo mismo, escrito ──

function susLazos(
  lazos: readonly Lazo[],
  rama: Rama,
  elegir: (rama: Rama | undefined) => void,
): HTMLElement {
  const lista = (que: 'usa' | 'usan'): HTMLElement => {
    const suyos = lazos.filter((l) => (que === 'usa' ? l.a : l.de) === rama).slice(0, 8);
    return el(
      'div',
      { class: 'sectores__bloque', 'data-bloque': que },
      el('h5', {}, t(`${v}.${que}`)),
      suyos.length
        ? el(
            'ul',
            { class: 'sectores__gasta' },
            ...suyos.map((l) => {
              const otro = que === 'usa' ? l.de : l.a;
              return el(
                'li',
                { 'data-rama': otro, 'data-como': comoEsta(l) },
                icono(ICONO_RAMA[otro]),
                boton(nombreRama(otro), () => elegir(otro), {
                  class: 'regiones__nombre',
                  'data-foco': `${que}-${otro}`,
                }),
                el('strong', {}, porCiento(l.parte)),
              );
            }),
          )
        : nota(t(`${v}.${que === 'usa' ? 'usaNada' : 'usanNadie'}`)),
    );
  };
  return el(
    'section',
    { class: 'banco__panel' },
    el('div', { class: 'recursos__titulo' }, icono(ICONO_RAMA[rama]), titulo(nombreRama(rama))),
    el('div', { class: 'recursos__dos' }, lista('usa'), lista('usan')),
  );
}

/** Los sectores a los que les falta algo o les cuesta mucho más producir. */
function losProblemas(
  lazos: readonly Lazo[],
  elegir: (rama: Rama | undefined) => void,
): HTMLElement {
  const malos = lazos
    .filter((l) => comoEsta(l) !== 'bien')
    .sort((a, b) => Number(b.falta) - Number(a.falta) || b.sube - a.sube)
    .filter((l, i, todos) => todos.findIndex((x) => x.a === l.a) === i)
    .slice(0, 6);
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'problemas' },
    titulo(t(`${v}.problemas`), malos.length || undefined),
    malos.length
      ? el(
          'ul',
          { class: 'red__problemas' },
          ...malos.map((l) =>
            el(
              'li',
              { 'data-como': comoEsta(l) },
              icono(ICONO_RAMA[l.a]),
              boton(
                t(`${v}.${l.falta ? 'falta' : 'caro'}`, {
                  a: nombreRama(l.a),
                  de: loQueHace(l.de),
                  n: `${(100 * l.sube).toFixed(1).replace('.', ',')} %`,
                }),
                () => elegir(l.a),
                { class: 'regiones__nombre', 'data-foco': `problema-${l.a}` },
              ),
            ),
          ),
        )
      : nota(t(`${v}.sinProblemas`)),
  );
}
