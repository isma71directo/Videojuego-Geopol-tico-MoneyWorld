/**
 * Cámara del mapa: qué parte del mundo se ve y a qué zoom. Lógica pura (sin DOM) para poder
 * probarla. El mundo da la vuelta en horizontal (al pasar el Pacífico se vuelve a América)
 * y tiene límites en vertical.
 */
import { ALTO_MUNDO, ANCHO_MUNDO } from './proyeccion';

export interface Camara {
  /** Centro de la vista en coordenadas de mundo. */
  cx: number;
  cy: number;
  /** Zoom: píxeles (CSS) por unidad de mundo. */
  k: number;
  /** Tamaño de la vista en píxeles CSS. */
  ancho: number;
  alto: number;
}

/** Cuánto se puede acercar respecto a la vista más alejada. */
export const ZOOM_MAXIMO_RELATIVO = 64;

/** Zoom mínimo: el mapa ocupa al menos todo el alto de la pantalla (sin franjas vacías). */
export function zoomMinimo(ancho: number, alto: number): number {
  return Math.max(alto / ALTO_MUNDO, ancho / (ANCHO_MUNDO * 2));
}

export const zoomMaximo = (ancho: number, alto: number): number =>
  zoomMinimo(ancho, alto) * ZOOM_MAXIMO_RELATIVO;

/** Resto positivo: la coordenada horizontal siempre queda entre 0 y ANCHO_MUNDO. */
export function envolverX(x: number): number {
  return ((x % ANCHO_MUNDO) + ANCHO_MUNDO) % ANCHO_MUNDO;
}

/** Ajusta la cámara a sus límites: zoom permitido, vuelta horizontal y tope vertical. */
export function limitar(camara: Camara): Camara {
  const k = Math.min(
    zoomMaximo(camara.ancho, camara.alto),
    Math.max(zoomMinimo(camara.ancho, camara.alto), camara.k),
  );
  const mitadAlto = camara.alto / (2 * k);
  const cy =
    mitadAlto * 2 >= ALTO_MUNDO
      ? ALTO_MUNDO / 2
      : Math.min(ALTO_MUNDO - mitadAlto, Math.max(mitadAlto, camara.cy));
  return { ...camara, k, cx: envolverX(camara.cx), cy };
}

/** Vista inicial: todo el alto del mundo, centrada en el meridiano de Greenwich. */
export function camaraInicial(ancho: number, alto: number): Camara {
  return limitar({ cx: ANCHO_MUNDO / 2, cy: ALTO_MUNDO / 2, k: 0, ancho, alto });
}

export function pantallaAMundo(camara: Camara, px: number, py: number): [number, number] {
  return [
    camara.cx + (px - camara.ancho / 2) / camara.k,
    camara.cy + (py - camara.alto / 2) / camara.k,
  ];
}

export function mundoAPantalla(camara: Camara, x: number, y: number): [number, number] {
  return [
    (x - camara.cx) * camara.k + camara.ancho / 2,
    (y - camara.cy) * camara.k + camara.alto / 2,
  ];
}

/** Mueve la vista los píxeles indicados (lo que hace el dedo al arrastrar). */
export function desplazar(camara: Camara, dx: number, dy: number): Camara {
  return limitar({ ...camara, cx: camara.cx - dx / camara.k, cy: camara.cy - dy / camara.k });
}

/** Multiplica el zoom manteniendo fijo el punto de la pantalla (px, py). */
export function zoomEn(camara: Camara, factor: number, px: number, py: number): Camara {
  const [x, y] = pantallaAMundo(camara, px, py);
  const k = Math.min(
    zoomMaximo(camara.ancho, camara.alto),
    Math.max(zoomMinimo(camara.ancho, camara.alto), camara.k * factor),
  );
  return limitar({
    ...camara,
    k,
    cx: x - (px - camara.ancho / 2) / k,
    cy: y - (py - camara.alto / 2) / k,
  });
}

/** Rectángulo visible en coordenadas de mundo (la x puede salirse de 0..ANCHO_MUNDO). */
export function rectanguloVisible(camara: Camara): [number, number, number, number] {
  const [x0, y0] = pantallaAMundo(camara, 0, 0);
  const [x1, y1] = pantallaAMundo(camara, camara.ancho, camara.alto);
  return [x0, y0, x1, y1];
}

/**
 * Copias del mundo que se ven a la vez (desplazamientos múltiplos de ANCHO_MUNDO): con el
 * zoom más alejado puede verse el final de América junto al principio de Asia.
 */
export function copiasVisibles(camara: Camara): number[] {
  const [x0, , x1] = rectanguloVisible(camara);
  const copias: number[] = [];
  for (let i = Math.floor(x0 / ANCHO_MUNDO); i <= Math.floor(x1 / ANCHO_MUNDO); i += 1) {
    copias.push(i * ANCHO_MUNDO);
  }
  return copias;
}

/** De un punto a otro por el lado más corto del mundo: cuánto hay que moverse en horizontal. */
export function saltoHasta(desde: number, hasta: number): number {
  const dx = hasta - desde;
  return dx - Math.round(dx / ANCHO_MUNDO) * ANCHO_MUNDO;
}

/** Las líneas entre dos puntos del mundo que se ven en la pantalla: una por cada vez que se repite. */
export function enlacesVisibles(
  camara: Camara,
  a: readonly [number, number],
  b: readonly [number, number],
): [[number, number], [number, number]][] {
  const salto = saltoHasta(a[0], b[0]);
  const vistas = copiasVisibles(camara);
  const copias = [vistas[0]! - ANCHO_MUNDO, ...vistas, vistas.at(-1)! + ANCHO_MUNDO];
  return copias.flatMap((copia): [[number, number], [number, number]][] => {
    const p = mundoAPantalla(camara, a[0] + copia, a[1]);
    const q = mundoAPantalla(camara, a[0] + salto + copia, b[1]);
    const seVe =
      Math.max(p[0], q[0]) > 0 &&
      Math.min(p[0], q[0]) < camara.ancho &&
      Math.max(p[1], q[1]) > 0 &&
      Math.min(p[1], q[1]) < camara.alto;
    return seVe ? [[p, q]] : [];
  });
}

/**
 * Un camino por varios puntos del mundo, en la pantalla: de las veces que se repite el mundo, por donde más se ve (o null si
 * no se ve). Cada punto, por el lado más corto desde el anterior (de Japón a Panamá, por el Pacífico).
 */
export function caminoVisible(
  camara: Camara,
  puntos: readonly (readonly [number, number])[],
): [number, number][] | null {
  let x = puntos[0]?.[0] ?? 0;
  const seguidos = puntos.map(([px, py]): [number, number] => {
    x += saltoHasta(x, px);
    return [x, py];
  });
  const vistas = copiasVisibles(camara);
  let mejor: { se: number; puntos: [number, number][] } | null = null;
  for (const copia of [vistas[0]! - ANCHO_MUNDO, ...vistas, vistas.at(-1)! + ANCHO_MUNDO]) {
    const suyos = seguidos.map(([a, b]) => mundoAPantalla(camara, a + copia, b));
    const se = suyos.filter(
      ([a, b]) => a > 0 && b > 0 && a < camara.ancho && b < camara.alto,
    ).length;
    if (se > (mejor?.se ?? 0)) mejor = { se, puntos: suyos };
  }
  return mejor?.puntos ?? null;
}

/** Zoom relativo a la vista más alejada (1 = mundo entero). */
export function zoomRelativo(camara: Camara): number {
  return camara.k / zoomMinimo(camara.ancho, camara.alto);
}

type Punto = readonly [number, number];

/**
 * Pellizco con dos dedos: el zoom sigue la distancia entre los dedos y el mapa sigue su punto
 * medio, de modo que lo que había bajo los dedos sigue bajo los dedos.
 */
export function pellizcar(
  camara: Camara,
  antes: readonly [Punto, Punto],
  despues: readonly [Punto, Punto],
): Camara {
  const distancia = ([a, b]: readonly [Punto, Punto]): number =>
    Math.hypot(a[0] - b[0], a[1] - b[1]);
  const medio = ([a, b]: readonly [Punto, Punto]): Punto => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const factor = distancia(antes) > 0 ? distancia(despues) / distancia(antes) : 1;
  const [mx0, my0] = medio(antes);
  const [mx1, my1] = medio(despues);
  return desplazar(zoomEn(camara, factor, mx0, my0), mx1 - mx0, my1 - my0);
}

/**
 * Cámara que encuadra una caja del mundo [x0, y0, x1, y1] dejando un margen (fracción de la
 * pantalla a cada lado), centrada en `centro` si se da (tarea f9-t2: ir a un resultado).
 */
export function encuadrar(
  camara: Camara,
  caja: readonly [number, number, number, number],
  margen = 0.15,
  centro?: readonly [number, number],
): Camara {
  const [x0, y0, x1, y1] = caja;
  const util = 1 - 2 * margen;
  const k = Math.min(
    (camara.ancho * util) / Math.max(x1 - x0, 1e-6),
    (camara.alto * util) / Math.max(y1 - y0, 1e-6),
  );
  return limitar({
    ...camara,
    cx: centro?.[0] ?? (x0 + x1) / 2,
    cy: centro?.[1] ?? (y0 + y1) / 2,
    k,
  });
}

/** Desplazamiento horizontal más corto de a hasta b (el mundo da la vuelta). */
function dxCorto(a: number, b: number): number {
  let dx = b - a;
  if (dx > ANCHO_MUNDO / 2) dx -= ANCHO_MUNDO;
  if (dx < -ANCHO_MUNDO / 2) dx += ANCHO_MUNDO;
  return dx;
}

/**
 * Punto intermedio (t de 0 a 1) de un viaje de la cámara: el centro va por el camino más
 * corto y, si los dos sitios no caben a la vez en pantalla, el zoom se aleja a mitad de camino
 * (para ver por dónde se va) y vuelve a acercarse. El zoom cambia de forma geométrica.
 */
export function interpolarCamara(a: Camara, b: Camara, t: number): Camara {
  const dx = dxCorto(a.cx, b.cx);
  const dy = b.cy - a.cy;
  // Zoom con el que se verían los dos centros a la vez.
  const distancia = Math.hypot(dx, dy);
  const kAmbos = distancia > 0 ? (Math.min(a.ancho, a.alto) * 0.8) / distancia : Infinity;
  const kMedio = Math.min(a.k, b.k, kAmbos);
  const k = t < 0.5 ? a.k * (kMedio / a.k) ** (t * 2) : kMedio * (b.k / kMedio) ** ((t - 0.5) * 2);
  return limitar({ ...a, cx: a.cx + dx * t, cy: a.cy + dy * t, k });
}
