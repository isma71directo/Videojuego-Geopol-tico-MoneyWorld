/**
 * El contagio de una crisis en el mapa (tarea f28-t4): desde el país en el que empieza salen líneas
 * hacia los que pierden dinero en ella, más gruesas cuanto más pierden, y al llegar aparece la cifra.
 * Se dibuja solo cuando la crisis acaba de contagiarse, o al pedirlo en su ventana.
 * De la misma manera se ve a dónde va la gente que huye de un país (tarea f35-t4), en otro color.
 */
import { dolares, enteros } from '../compartido/formato';
import type { Acontecimiento } from '../sim/acontecimientos';
import type { Partida } from '../sim/partida';
import { svg } from './componentes/graficos';
import { lugarDe } from './hechos-vista';
import { importanciaDe, IMPORTANTE } from './noticias';
import './estilos/contagio.css';

/** Lo que sale de un país hacia otro: el dinero que se pierde o las personas que huyen. */
export interface Flujo {
  pais: string;
  /** Cuánto ocupa la línea: 1, la de 20.000 M$ o la de 200.000 personas. */
  peso: number;
  texto: string;
  personas: boolean;
}
export const flujosDe = ({ contagia, refugiados }: Acontecimiento): Flujo[] => [
  ...(contagia ?? []).map(({ pais, dinero }) => ({
    pais,
    peso: dinero / 2e10,
    texto: `−${dolares(dinero)}`,
    personas: false,
  })),
  ...(refugiados?.llegan ?? []).map(({ pais, personas }) => ({
    pais,
    peso: personas / 2e5,
    texto: enteros(personas),
    personas: true,
  })),
];

export type PuntoPantalla = readonly [number, number];
/** Lo que hace falta del mapa: dónde empiezan y acaban en la pantalla las líneas hasta un país. */
export interface MapaConEnlaces {
  enlacesEnPantalla(
    desde: { lat: number; lon: number },
    pais: string,
  ): readonly (readonly [PuntoPantalla, PuntoPantalla])[];
}

/** Días que se ve el que aparece solo y el que se ha pedido, y cuántos aparecen solos a la vez. */
const DIAS = 20;
const DIAS_PEDIDO = 60;
const A_LA_VEZ = 2;
/** Milisegundos entre una línea y la siguiente, y lo que tarda cada una en llegar. */
const TURNO = 140;
const VIAJE = 900;
/** Las cifras que se tapan unas a otras no se ponen (píxeles). */
const HUECO = { x: 84, y: 20 };

export interface ContagioMapa {
  readonly elemento: SVGSVGElement;
  /** Han llegado noticias o ha cambiado el día. Devuelve los contagios que aparecen ahora. */
  refrescar(): Acontecimiento[];
  /** El mapa se ha movido. */
  colocar(): void;
  /** Vuelve a dibujar el de un hecho, desde el principio. */
  mostrar(hecho: Acontecimiento): void;
}

/** Los contagios que se enseñan solos: recientes, y que tocan al jugador o son importantes. */
export function contagiosALaVista(partida: Partida, pedido: string | null): Acontecimiento[] {
  const { paisId } = partida.jugador;
  const hoy = Date.parse(partida.fecha);
  const hace = (h: Acontecimiento): number => (hoy - Date.parse(h.fecha)) / 86_400_000;
  const todos = Object.values(partida.paises)
    .flatMap((estado) => estado.historial ?? [])
    .filter((h) => hace(h) <= DIAS_PEDIDO && flujosDe(h).length > 0);
  const elegido = todos.find((h) => h.id === pedido);
  if (elegido) return [elegido];
  return todos
    .filter(
      (h) =>
        hace(h) <= DIAS &&
        (h.pais === paisId ||
          flujosDe(h).some(({ pais }) => pais === paisId) ||
          importanciaDe(h, partida) >= IMPORTANTE),
    )
    .sort((a, b) => (a.fecha < b.fecha ? 1 : -1))
    .slice(0, A_LA_VEZ);
}

/** Una curva que se levanta hacia el norte. `decimales`: en un mapa con unidades pequeñas, más. */
export function curva([x1, y1]: PuntoPantalla, [x2, y2]: PuntoPantalla, decimales = 1): string {
  const alto = Math.min(160, 0.22 * Math.hypot(x2 - x1, y2 - y1));
  const n = (v: number): string => String(Number(v.toFixed(decimales)));
  return `M${n(x1)} ${n(y1)}Q${n((x1 + x2) / 2)} ${n((y1 + y2) / 2 - alto)} ${n(x2)} ${n(y2)}`;
}

interface Linea {
  hecho: string;
  desde: { lat: number; lon: number };
  flujo: Flujo;
  /** Un dibujo por cada vez que se ve el mundo. */
  dibujos: { grupo: SVGElement; trazos: SVGElement[]; llegada: SVGElement }[];
  retraso: number;
}

export function crearContagio(
  mapa: MapaConEnlaces,
  partida: Partida,
  lugar: typeof lugarDe = lugarDe,
): ContagioMapa {
  const elemento = svg('svg', { class: 'contagio', 'aria-hidden': 'true' });
  let lineas: Linea[] = [];
  let vistos = '';
  let pedido: string | null = null;
  /** Los que ya se han visto (al cargar una partida no vuelven a sonar). */
  const conocidos = new Set(contagiosALaVista(partida, null).map((h) => h.id));

  const dibujar = (linea: Linea): Linea['dibujos'][number] => {
    // De 1,5 a 6 píxeles: por la raíz, para que se distingan también las pequeñas.
    const grueso = Math.min(6, 1.5 + Math.sqrt(linea.flujo.peso) * 2.2);
    const trazo = (clase: string): SVGElement =>
      svg('path', { class: `contagio__${clase}`, pathLength: 1, 'stroke-width': grueso });
    const trazos = [trazo('linea'), trazo('flujo')];
    const llegada = svg(
      'g',
      { class: 'contagio__llegada' },
      svg('circle', { class: 'contagio__onda', r: 5 + grueso }),
      svg('circle', { class: 'contagio__punto', r: 2 + grueso / 2 }),
      svg(
        'text',
        { class: 'contagio__cifra', y: 20 + grueso / 2, 'text-anchor': 'middle' },
        linea.flujo.texto,
      ),
    );
    const grupo = svg(
      'g',
      { 'data-pais': linea.flujo.pais, style: `--turno: ${linea.retraso}ms; --viaje: ${VIAJE}ms` },
      ...trazos,
      llegada,
    );
    if (linea.flujo.pais === partida.jugador.paisId) grupo.setAttribute('data-propio', 'true');
    if (linea.flujo.personas) grupo.setAttribute('data-de', 'personas');
    elemento.append(grupo);
    return { grupo, trazos, llegada };
  };

  const colocar = (): void => {
    const puestas: PuntoPantalla[] = [];
    for (const linea of lineas) {
      const enlaces = mapa.enlacesEnPantalla(linea.desde, linea.flujo.pais);
      while (linea.dibujos.length < enlaces.length) linea.dibujos.push(dibujar(linea));
      linea.dibujos.forEach(({ grupo, trazos, llegada }, i) => {
        const enlace = enlaces[i];
        grupo.toggleAttribute('hidden', !enlace);
        if (!enlace) return;
        const [a, b] = enlace;
        const d = curva(a, b);
        for (const trazo of trazos) trazo.setAttribute('d', d);
        llegada.setAttribute('transform', `translate(${Math.round(b[0])} ${Math.round(b[1])})`);
        const tapa = puestas.some(
          ([x, y]) => Math.abs(x - b[0]) < HUECO.x && Math.abs(y - b[1]) < HUECO.y,
        );
        llegada.toggleAttribute('data-sin-cifra', tapa);
        if (!tapa) puestas.push(b);
      });
    }
  };

  const poner = (hechos: readonly Acontecimiento[]): void => {
    elemento.replaceChildren();
    lineas = hechos.flatMap((hecho) => {
      const desde = lugar(hecho);
      if (!desde) return [];
      return flujosDe(hecho).map((flujo, i) => ({
        hecho: hecho.id,
        desde,
        flujo,
        dibujos: [],
        retraso: i * TURNO,
      }));
    });
    colocar();
  };

  return {
    elemento,
    colocar,
    refrescar() {
      const hechos = contagiosALaVista(partida, pedido);
      if (pedido && !hechos.some((h) => h.id === pedido)) pedido = null;
      const ahora = hechos.map((h) => `${h.id}:${flujosDe(h).length}`).join();
      if (ahora === vistos) return [];
      vistos = ahora;
      poner(hechos);
      const nuevos = hechos.filter((h) => !conocidos.has(h.id));
      for (const { id } of nuevos) conocidos.add(id);
      return nuevos;
    },
    mostrar(hecho) {
      pedido = hecho.id;
      conocidos.add(hecho.id);
      vistos = `${hecho.id}:${flujosDe(hecho).length}`;
      poner([hecho]);
    },
  };
}
