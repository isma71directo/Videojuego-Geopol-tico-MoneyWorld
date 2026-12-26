/**
 * Los cambios de las relaciones en el mapa (tarea f58-t4): cuando la relación del país del jugador con otro mejora o empeora de
 * golpe, una línea los une unos segundos, con los puntos que ha cambiado. En verde y con «+», si mejora; en rojo, si empeora.
 */
import type { Partida } from '../sim/partida';
import { relacionesDe } from '../sim/relaciones';
import { svg } from './componentes/graficos';
import { curva, type PuntoPantalla } from './contagio-mapa';
import { conSigno } from './hechos-vista';
import './estilos/relaciones-mapa.css';

/** Desde cuántos puntos se enseña un cambio, cuántos a la vez, y cuánto se ven (milisegundos). */
const DESDE = 3;
const CUANTOS = 6;
export const DURA = 5200;

export interface CambioDeRelacion {
  pais: string;
  puntos: number;
}
/** Lo que ha cambiado de una vez a otra, de más a menos. */
export function cambiosDeRelacion(
  antes: ReadonlyMap<string, number>,
  ahora: ReadonlyMap<string, number>,
): CambioDeRelacion[] {
  return [...ahora]
    .map(([pais, n]) => ({ pais, puntos: Math.round(n - (antes.get(pais) ?? n)) }))
    .filter((x) => Math.abs(x.puntos) >= DESDE)
    .sort((a, b) => Math.abs(b.puntos) - Math.abs(a.puntos))
    .slice(0, CUANTOS);
}

interface Linea {
  pais: string;
  grupo: SVGElement;
  trazos: SVGElement[];
  punto: SVGElement;
}
interface MapaConEnlaces {
  enlacesDePaises(de: string, a: string): [PuntoPantalla, PuntoPantalla][];
}
export interface CambiosEnElMapa {
  elemento: SVGElement;
  colocar: () => void;
  /** Mira si algo ha cambiado; dice los cambios nuevos, para que suenen. */
  refrescar: () => CambioDeRelacion[];
}
export function crearCambiosDeRelacion(mapa: MapaConEnlaces, partida: Partida): CambiosEnElMapa {
  const elemento = svg('svg', { class: 'redes relaciones-mapa', 'aria-hidden': 'true' });
  const yo = partida.jugador.paisId;
  const mirar = (): Map<string, number> =>
    new Map(relacionesDe(partida, yo).map(({ pais, puntos }) => [pais, puntos]));
  /** (Solo se mira si ha empezado otro mes o si el país ha hecho algo.) */
  const claveDe = (): string =>
    `${partida.fecha.slice(0, 7)} ${partida.paises[yo]?.historial?.at(-1)?.id ?? ''}`;
  let clave = claveDe();
  let vistas = mirar();
  let lineas: Linea[] = [];

  const colocar = (): void => {
    for (const { pais, grupo, trazos, punto } of lineas) {
      const enlace = mapa.enlacesDePaises(yo, pais)[0];
      grupo.toggleAttribute('hidden', !enlace);
      if (!enlace) continue;
      const d = curva(...enlace);
      for (const trazo of trazos) trazo.setAttribute('d', d);
      const [x, y] = enlace[1];
      punto.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
    }
  };
  const poner = (cambios: readonly CambioDeRelacion[]): void => {
    const nuevas = cambios.map(({ pais, puntos }, i): Linea => {
      const trazos = ['fondo', 'pasa'].map((clase) =>
        svg('path', { class: `relaciones-mapa__${clase}`, pathLength: 100 }),
      );
      const texto = svg('text', { y: 4 });
      texto.textContent = conSigno(puntos);
      const punto = svg(
        'g',
        {},
        svg('g', { class: 'relaciones-mapa__punto' }, svg('circle', { r: 15 }), texto),
      );
      const grupo = svg(
        'g',
        { 'data-cambio': puntos > 0 ? 'mejora' : 'empeora', style: `--turno: ${i * 0.12}s` },
        ...trazos,
        punto,
      );
      return { pais, grupo, trazos, punto };
    });
    lineas.push(...nuevas);
    elemento.append(...nuevas.map(({ grupo }) => grupo));
    colocar();
    setTimeout(() => {
      lineas = lineas.filter((x) => !nuevas.includes(x));
      for (const { grupo } of nuevas) grupo.remove();
    }, DURA);
  };
  const refrescar = (): CambioDeRelacion[] => {
    const hoy = claveDe();
    if (hoy === clave) return [];
    clave = hoy;
    const ahora = mirar();
    const cambios = cambiosDeRelacion(vistas, ahora);
    vistas = ahora;
    if (cambios.length) poner(cambios);
    return cambios;
  };
  return { elemento, colocar, refrescar };
}
