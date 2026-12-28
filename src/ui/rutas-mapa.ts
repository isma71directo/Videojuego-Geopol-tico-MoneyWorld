/**
 * Las rutas por mar en el mapa (tarea f57-a8): por dónde va lo que se venden dos países, con el rodeo si lo hay, y los canales
 * y estrechos. Los que están cortados se ven siempre; los demás, con la capa del comercio.
 */
import { icono } from '../av/iconos';
import { t } from '../i18n';
import type { Partida } from '../sim/partida';
import {
  caminoEntre,
  corteDe,
  estadoDe,
  PASOS,
  porMar,
  puntoDe,
  rumboDe,
  type Paso,
} from '../sim/rutas';
import type { PuntoPantalla } from './contagio-mapa';
import { el } from './dom';
import { nombrePaso } from './nombres-rutas';
import './estilos/rutas-mapa.css';

type Sitio = readonly [lon: number, lat: number];
export interface RutaDibujada {
  sitios: Sitio[];
  /** Hasta dónde llegan los barcos si esperan delante de un paso cortado (cuántos sitios). */
  espera?: number;
}
/** Desde qué parte por mar se dibuja la ruta (con los vecinos, casi todo va por tierra). */
const MAR = 0.3;
/** Por dónde van los barcos entre el país que se mira y otro, o null si comercian por tierra. */
export function rutaDibujada(
  partida: Partida,
  mirado: string,
  de: string,
  a: string,
): RutaDibujada | null {
  if (porMar(de, a) < MAR) return null;
  const normal = caminoEntre(de, a);
  if (!normal || normal.puntos.length < 2) return null;
  const mal = PASOS.filter((x) => normal.puntos.includes(x) && estadoDe(partida, x) !== 'abierto');
  const rodea = mal.find((x) => rumboDe(partida, mirado, x) === 'rodeo');
  const camino = (rodea && caminoEntre(de, a, rodea)) || normal;
  const cortado = mal.find(
    (x) => corteDe(partida, x) && corteDe(partida, x)!.cuanto > 0.9 && camino.puntos.includes(x),
  );
  return {
    sitios: camino.puntos.map(puntoDe),
    ...(cortado ? { espera: camino.puntos.indexOf(cortado) + 1 } : {}),
  };
}
/** Una línea por varios puntos, con las esquinas redondeadas. */
export function lineaSuave(puntos: readonly PuntoPantalla[], radio = 16): string {
  const n = (x: number): string => x.toFixed(1);
  const hacia = (de: PuntoPantalla, a: PuntoPantalla): string => {
    const largo = Math.hypot(a[0] - de[0], a[1] - de[1]) || 1;
    const k = Math.min(0.5, radio / largo);
    return `${n(de[0] + (a[0] - de[0]) * k)} ${n(de[1] + (a[1] - de[1]) * k)}`;
  };
  const [primero, ...demas] = puntos;
  if (!primero || !demas.length) return '';
  let d = `M${n(primero[0])} ${n(primero[1])}`;
  demas.forEach((p, i) => {
    const sigue = demas[i + 1];
    d += sigue
      ? `L${hacia(p, i ? demas[i - 1]! : primero)}Q${n(p[0])} ${n(p[1])} ${hacia(p, sigue)}`
      : `L${n(p[0])} ${n(p[1])}`;
  });
  return d;
}
export const largoDe = (puntos: readonly PuntoPantalla[]): number =>
  puntos.reduce(
    (n, p, i) => (i ? n + Math.hypot(p[0] - puntos[i - 1]![0], p[1] - puntos[i - 1]![1]) : 0),
    0,
  );

export interface MapaConPuntos {
  puntosEnPantalla(lat: number, lon: number): PuntoPantalla[];
}
export interface PasosMapa {
  readonly elemento: HTMLElement;
  refrescar(): void;
  colocar(): void;
}
/** `todos`: si se ven también los que están abiertos (con la capa del comercio). */
export function crearPasosMapa(
  mapa: MapaConPuntos,
  partida: Partida,
  todos: () => boolean,
  abrir: (paso: Paso) => void,
): PasosMapa {
  const elemento = el('div', { class: 'marcas pasos-mapa' });
  let marcas: { paso: Paso; marca: HTMLElement }[] = [];
  let vistos = '';
  const colocar = (): void => {
    for (const { paso, marca } of marcas) {
      const [lon, lat] = puntoDe(paso);
      const punto = mapa.puntosEnPantalla(lat, lon)[0];
      marca.hidden = !punto;
      if (punto)
        marca.style.transform = `translate(${Math.round(punto[0])}px, ${Math.round(punto[1])}px)`;
    }
  };
  return {
    elemento,
    colocar,
    refrescar() {
      const van = PASOS.map((paso) => ({ paso, estado: estadoDe(partida, paso) })).filter(
        ({ estado }) => estado === 'cortado' || todos(),
      );
      const clave = van.map(({ paso, estado }) => paso + estado).join();
      if (clave === vistos) return;
      vistos = clave;
      marcas = van.map(({ paso, estado }) => {
        const titulo = `${nombrePaso(paso)}: ${t(`juego.rutas.estado.${estado}`)}`;
        const marca = el(
          'button',
          {
            class: 'pasos-mapa__marca',
            type: 'button',
            title: titulo,
            'aria-label': titulo,
            'data-paso': paso,
            'data-estado': estado,
          },
          icono('canal'),
        );
        marca.addEventListener('click', () => abrir(paso));
        return { paso, marca };
      });
      elemento.replaceChildren(...marcas.map(({ marca }) => marca));
      colocar();
    },
  };
}
