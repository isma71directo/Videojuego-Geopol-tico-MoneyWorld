/**
 * Los movimientos entre las regiones de un país (tarea f36-t3): una línea por cada camino con más gente,
 * con puntos que van de la región que la pierde a la que la gana. En el mapa del mundo se ven con la capa
 * de cambio de población y el país cerca; en Política › Regiones, siempre, en el mapa pequeño.
 */
import type { Partida } from '../sim/partida';
import { conTerritorio, flujosEntreRegiones, movimientos } from '../sim/regiones';
import { svg } from './componentes/graficos';
import { curva, type PuntoPantalla } from './contagio-mapa';
import type { LugaresPais } from './lugares-accion';
import { corto } from './poblacion-vista';
import './estilos/movimientos.css';

/** Cuántos caminos se dibujan. */
export const CAMINOS = 12;
/** Lo que tardan los puntos en dar un paso (milisegundos): como en el estilo. */
const PASO = 1800;
/** Las cifras que se tapan unas a otras no se ponen (píxeles). */
const HUECO = { x: 70, y: 18 };

type Camino = ReturnType<typeof flujosEntreRegiones>[number];

/** La línea y sus puntos. (Al volver a pintar, los puntos siguen donde iban.) */
function dibujarCamino(grueso: number): { grupo: SVGElement; trazos: SVGElement[] } {
  const trazos = ['linea', 'gente'].map((clase) =>
    svg('path', { class: `movimientos__${clase}`, pathLength: 1, 'stroke-width': grueso }),
  );
  const grupo = svg(
    'g',
    { style: `--fase: -${Math.round(performance.now() % PASO)}ms` },
    ...trazos,
  );
  return { grupo, trazos };
}
/** De 0 a 1: lo ancho de un camino frente al de más gente. */
const pesoDe = ({ personas }: Camino, caminos: readonly Camino[]): number =>
  Math.sqrt(personas / Math.max(1, caminos[0]?.personas ?? 1));

// ── En el mapa pequeño ──

/** Añade los caminos al mapa pequeño de Política › Regiones. */
export function ponerMovimientos(
  dibujo: SVGElement,
  { regiones, vista }: LugaresPais,
  caminos: readonly Camino[],
): void {
  if (!vista) return;
  const unidad = Math.max(vista[2], vista[3]) / 100;
  const punto = new Map(regiones.map((r) => [r.id, r.punto]));
  const dentro = ([x, y]: PuntoPantalla): boolean =>
    x >= vista[0] && x <= vista[0] + vista[2] && y >= vista[1] && y <= vista[1] + vista[3];
  const capa = svg('g', { class: 'movimientos', 'data-pequeno': 'true' });
  for (const camino of caminos) {
    const [a, b] = [punto.get(camino.de), punto.get(camino.a)];
    // (Las islas lejanas no se ven en este mapa.)
    if (!a || !b || !dentro(a) || !dentro(b)) continue;
    const { grupo, trazos } = dibujarCamino(unidad * (0.35 + 0.75 * pesoDe(camino, caminos)));
    for (const trazo of trazos) trazo.setAttribute('d', curva(a, b, 3));
    capa.append(grupo);
  }
  dibujo.append(capa);
}

// ── En el mapa del mundo ──

/** Lo que hace falta del mapa: dónde empieza y acaba en la pantalla la línea entre dos regiones. */
export interface MapaConRegiones {
  enlacesDeRegiones(de: string, a: string): readonly (readonly [PuntoPantalla, PuntoPantalla])[];
}
export interface MovimientosMapa {
  readonly elemento: SVGSVGElement;
  /** Ha cambiado el mes, la capa o el país elegido. */
  refrescar(): void;
  /** El mapa se ha movido. */
  colocar(): void;
}

/** `pais`: el país del que se ven, o null si no toca verlos. */
export function crearMovimientos(
  mapa: MapaConRegiones,
  partida: Partida,
  pais: () => string | null,
): MovimientosMapa {
  const elemento = svg('svg', { class: 'movimientos', 'aria-hidden': 'true' });
  let lineas: (Camino & ReturnType<typeof dibujarCamino>)[] = [];
  let llegadas: { region: string; grupo: SVGElement }[] = [];
  let vistos = '';
  const colocar = (): void => {
    if (lineas.length === 0) return;
    const donde = new Map<string, PuntoPantalla>();
    for (const { de, a, grupo, trazos } of lineas) {
      const enlace = mapa.enlacesDeRegiones(de, a)[0];
      grupo.toggleAttribute('hidden', !enlace);
      if (!enlace) continue;
      const d = curva(enlace[0], enlace[1]);
      for (const trazo of trazos) trazo.setAttribute('d', d);
      donde.set(a, enlace[1]);
    }
    const puestas: PuntoPantalla[] = [];
    for (const { region, grupo } of llegadas) {
      const b = donde.get(region);
      const tapa =
        !b ||
        puestas.some(([x, y]) => Math.abs(x - b[0]) < HUECO.x && Math.abs(y - b[1]) < HUECO.y);
      grupo.toggleAttribute('hidden', tapa);
      if (tapa) continue;
      grupo.setAttribute('transform', `translate(${Math.round(b[0])} ${Math.round(b[1])})`);
      puestas.push(b);
    }
  };
  return {
    elemento,
    colocar,
    refrescar() {
      const id = pais();
      const estado = id ? partida.paises[id] : undefined;
      const clave = conTerritorio(estado) ? `${id} ${partida.fecha.slice(0, 7)}` : '';
      if (clave === vistos) return;
      vistos = clave;
      elemento.replaceChildren();
      lineas = [];
      llegadas = [];
      if (!conTerritorio(estado)) return;
      const caminos = flujosEntreRegiones(estado, CAMINOS);
      lineas = caminos.map((camino) => ({
        ...camino,
        ...dibujarCamino(1.5 + 3.5 * pesoDe(camino, caminos)),
      }));
      // Cuánta gente gana al año cada región a la que llegan.
      const ganan = movimientos(estado);
      llegadas = [...new Set(caminos.map(({ a }) => a))]
        .sort((a, b) => ganan[b]! - ganan[a]!)
        .map((region) => ({
          region,
          grupo: svg(
            'g',
            {},
            svg('circle', { class: 'movimientos__punto', r: 4 }),
            svg(
              'text',
              { class: 'movimientos__cifra', y: 22, 'text-anchor': 'middle' },
              `+${corto(ganan[region]!)}`,
            ),
          ),
        }));
      elemento.append(...lineas.map(({ grupo }) => grupo), ...llegadas.map(({ grupo }) => grupo));
      colocar();
    },
  };
}
