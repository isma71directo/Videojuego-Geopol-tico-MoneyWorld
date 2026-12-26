/**
 * Las redes de transporte dibujadas (tarea f44-t3): las autopistas, las vías y la alta velocidad que unen las
 * regiones de un país, con puntos que se mueven según lo que corre cada una. En el mapa del mundo se ven con su
 * capa y el país cerca; en Política › Infraestructuras › Transporte, siempre, en el mapa pequeño.
 */
import {
  conInfraestructuras,
  enlacesDe,
  mismoEnlace,
  type InfraCompleta,
} from '../sim/infraestructuras';
import type { Partida } from '../sim/partida';
import { TIPOS_ENLACE, type TipoEnlace } from '../sim/red';
import { svg } from './componentes/graficos';
import type { PuntoPantalla } from './contagio-mapa';
import './estilos/redes-mapa.css';

/** Un trazo de la red: qué es, entre qué regiones y si ya está hecho. */
export interface Trazo {
  a: string;
  b: string;
  tipo: TipoEnlace;
  como: 'hecho' | 'peaje' | 'obras';
}
/** Todos los trazos de un país. */
export function trazosDe(estado: InfraCompleta): Trazo[] {
  const { obras } = estado.infraestructuras;
  return enlacesDe(estado).flatMap(({ a, b, hay, peajes }) =>
    TIPOS_ENLACE.flatMap((tipo): Trazo[] => {
      if (hay.includes(tipo)) {
        return [{ a, b, tipo, como: peajes.includes(tipo) ? 'peaje' : 'hecho' }];
      }
      const enObras = obras.some(
        (o) => o.hasta && mismoEnlace({ a: o.region, b: o.hasta, tipo: o.tipo }, a, b, tipo),
      );
      return enObras ? [{ a, b, tipo, como: 'obras' }] : [];
    }),
  );
}

/** Dónde está la ciudad principal de cada región: [longitud, latitud]. */
export type Nudos = Readonly<Record<string, readonly [number, number]>>;
let nudos: Promise<Nudos> | null = null;
export function cargarNudos(): Promise<Nudos> {
  nudos ??= fetch('data/nudos-2010.json').then((r) => {
    if (!r.ok) throw new Error(String(r.status));
    return r.json() as Promise<Nudos>;
  });
  nudos.catch(() => (nudos = null));
  return nudos;
}

/** Los tipos van uno al lado del otro: lo que se aparta cada uno (en anchos de línea). */
const APARTE: Readonly<Record<TipoEnlace, number>> = {
  autopistas: -1,
  trenes: 0,
  altaVelocidad: 1,
};

function dibujar(
  { tipo, como }: Trazo,
  grueso: number,
): { grupo: SVGElement; trazos: SVGElement[] } {
  const trazos = (como === 'obras' ? ['linea'] : ['linea', 'pasa']).map((clase) =>
    svg('path', { class: `redes__${clase}`, pathLength: 1, 'stroke-width': grueso }),
  );
  return { grupo: svg('g', { 'data-tipo': tipo, 'data-como': como }, ...trazos), trazos };
}
/** Una línea entre dos puntos, un poco apartada de las de los otros tipos. */
function linea(p: PuntoPantalla, q: PuntoPantalla, aparte: number): string {
  const largo = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
  const [nx, ny] = [(-(q[1] - p[1]) / largo) * aparte, ((q[0] - p[0]) / largo) * aparte];
  const n = (x: number): string => x.toFixed(2);
  return `M${n(p[0] + nx)} ${n(p[1] + ny)}L${n(q[0] + nx)} ${n(q[1] + ny)}`;
}

/** Añade la red al mapa pequeño. `punto`: dónde está cada región en él. */
export function ponerRedes(
  dibujo: SVGElement,
  trazos: readonly Trazo[],
  punto: (region: string) => PuntoPantalla | undefined,
  unidad: number,
): void {
  const capa = svg('g', { class: 'redes', 'data-pequeno': 'true' });
  const usados = new Map<string, PuntoPantalla>();
  for (const trazo of trazos) {
    const [p, q] = [punto(trazo.a), punto(trazo.b)];
    if (!p || !q) continue;
    usados.set(trazo.a, p).set(trazo.b, q);
    const { grupo, trazos: lineas } = dibujar(trazo, unidad * 0.6);
    for (const l of lineas) l.setAttribute('d', linea(p, q, unidad * 0.7 * APARTE[trazo.tipo]));
    capa.append(grupo);
  }
  for (const [x, y] of usados.values()) {
    capa.append(svg('circle', { class: 'redes__nudo', cx: x, cy: y, r: unidad * 0.65 }));
  }
  dibujo.append(capa);
}

// ── En el mapa del mundo ──

export interface MapaConNudos {
  /** Dónde se ve en la pantalla la línea entre dos sitios de un país; nada si se ve de lejos. */
  enlacesDeNudos(
    pais: string,
    a: readonly [number, number],
    b: readonly [number, number],
  ): readonly (readonly [PuntoPantalla, PuntoPantalla])[];
}
export interface RedesMapa {
  readonly elemento: SVGSVGElement;
  refrescar(): void;
  colocar(): void;
}

/** `pais`: el país del que se ven, o null si no toca verlas. */
export function crearRedes(
  mapa: MapaConNudos,
  partida: Partida,
  pais: () => string | null,
): RedesMapa {
  const elemento = svg('svg', { class: 'redes', 'aria-hidden': 'true' });
  let lineas: (Trazo & ReturnType<typeof dibujar>)[] = [];
  let puntos: Nudos | null = null;
  let vistos = '';
  let deQuien = '';
  const colocar = (): void => {
    if (!puntos) return;
    for (const { a, b, tipo, grupo, trazos } of lineas) {
      const [p, q] = [puntos[a], puntos[b]];
      const enlace = p && q ? mapa.enlacesDeNudos(deQuien, p, q)[0] : undefined;
      grupo.toggleAttribute('hidden', !enlace);
      if (!enlace) continue;
      const d = linea(enlace[0], enlace[1], 4 * APARTE[tipo]);
      for (const trazo of trazos) trazo.setAttribute('d', d);
    }
  };
  const refrescar = (): void => {
    const id = pais();
    const estado = id ? partida.paises[id] : undefined;
    const suyos = conInfraestructuras(estado) ? trazosDe(estado) : [];
    if (suyos.length > 0 && !puntos) {
      void cargarNudos().then(
        (n) => {
          puntos = n;
          refrescar();
        },
        () => undefined,
      );
      return;
    }
    const clave = `${id} ${suyos.map((x) => `${x.a}${x.b}${x.tipo}${x.como}`).join()}`;
    if (clave === vistos) return;
    vistos = clave;
    deQuien = id ?? '';
    lineas = suyos.map((trazo) => ({ ...trazo, ...dibujar(trazo, 2.6) }));
    elemento.replaceChildren(...lineas.map(({ grupo }) => grupo));
    colocar();
  };
  return { elemento, colocar, refrescar };
}
