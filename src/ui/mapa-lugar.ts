/**
 * Un mapa pequeño de un país para elegir una de sus regiones o de sus ciudades (tarea f33-t2). Cuanto
 * más clara, más rica es la región. Lo mismo se puede elegir en una lista, que también vale con el
 * teclado.
 */
import { t } from '../i18n';
import type { LugarAccion } from '../sim/acciones-datos';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import { porCiento } from './gobierno-piezas';
import type { LugarEnMapa, LugaresPais } from './lugares-accion';

const c = 'juego.acciones.lugar';
const SVG = 'http://www.w3.org/2000/svg';
const svg = (nombre: string, atributos: Record<string, string | number>): SVGElement => {
  const e = document.createElementNS(SVG, nombre);
  for (const [clave, valor] of Object.entries(atributos)) e.setAttribute(clave, String(valor));
  return e;
};

/** Los tonos de las regiones, de la más pobre a la más rica (frente a la media del país). */
export const tramoDeRenta = (renta: number): number =>
  renta < 0.7 ? 1 : renta < 0.9 ? 2 : renta < 1.1 ? 3 : renta < 1.35 ? 4 : 5;

export interface OpcionesMapaLugar {
  lugares: LugaresPais;
  /** Se elige entre regiones (o todo el país) o entre ciudades. */
  donde: 'region' | 'ciudad';
  elegido: LugarAccion | undefined;
  alElegir: (lugar: LugarAccion | undefined) => void;
}

const detalleDe = (l: LugarAccion, donde: 'region' | 'ciudad'): string =>
  t(`${c}.${donde === 'region' ? 'detalleRegion' : 'detalleCiudad'}`, {
    parte: l.parte < 0.01 ? '<1 %' : porCiento(l.parte),
    renta: Math.round(100 * l.renta),
  });

export function mapaDelLugar({
  lugares,
  donde,
  elegido,
  alElegir,
}: OpcionesMapaLugar): HTMLElement {
  const { regiones, ciudades, vista } = lugares;
  const opciones = donde === 'region' ? regiones : ciudades;
  const elegir = (lugar: LugarAccion | undefined): void => {
    sonar('boton');
    alElegir(lugar);
  };
  const lista = el(
    'select',
    { class: 'lugar__lista', 'aria-label': t(`${c}.${donde}`), 'data-foco': 'accion-lugar' },
    donde === 'region' ? el('option', { value: '' }, t(`${c}.todoElPais`)) : null,
    ...opciones.map((l) => el('option', { value: l.id }, `${l.nombre} · ${detalleDe(l, donde)}`)),
  ) as HTMLSelectElement;
  lista.value = elegido?.id ?? '';
  lista.addEventListener('change', () => elegir(opciones.find((l) => l.id === lista.value)));

  let mapa: HTMLElement | null = null;
  if (vista) {
    const [x, y, ancho, alto] = vista;
    const dibujo = svg('svg', {
      viewBox: `${x} ${y} ${ancho} ${alto}`,
      class: 'lugar__mapa',
      // (Lo mismo está en la lista, que es la que leen los lectores de pantalla.)
      'aria-hidden': 'true',
    });
    const pie = el('p', { class: 'lugar__pie' });
    const contar = (l: LugarAccion | undefined): void => {
      pie.replaceChildren(
        el('strong', {}, l?.nombre ?? t(`${c}.${donde === 'region' ? 'todoElPais' : 'ninguna'}`)),
        ` ${l ? detalleDe(l, donde) : t(`${c}.${donde === 'region' ? 'todos' : 'pulsar'}`)}`,
      );
    };
    const senalar = (nodo: SVGElement, l: LugarEnMapa): void => {
      nodo.dataset.lugar = l.id;
      if (l.id === elegido?.id) nodo.dataset.elegido = '';
      nodo.addEventListener('pointerenter', () => contar(l));
      nodo.addEventListener('pointerleave', () => contar(elegido));
      // (Al pulsar otra vez la misma región, todo el país.)
      nodo.addEventListener('click', () =>
        elegir(donde === 'region' && l.id === elegido?.id ? undefined : l),
      );
    };
    const fondo = donde === 'region' ? regiones : [];
    const dibujadas = (fondo.length > 0 ? fondo : lugares.regiones).map((r) => {
      const camino = svg('path', { d: r.camino ?? '', class: 'lugar__region' });
      camino.dataset.renta = String(tramoDeRenta(r.renta));
      if (donde === 'region') senalar(camino, r);
      else camino.dataset.fondo = '';
      return camino;
    });
    if (donde === 'region' && !elegido) dibujo.dataset.todo = '';
    // (La elegida, encima, para que se vea entero su contorno.)
    dibujadas.sort((a, b) => Number('elegido' in a.dataset) - Number('elegido' in b.dataset));
    dibujo.append(...dibujadas);
    if (donde === 'ciudad') {
      const unidad = Math.max(ancho, alto) / 100;
      const mayor = Math.max(...ciudades.map((l) => l.parte), 0.001);
      dibujo.append(
        ...[...ciudades].map((l) => {
          const punto = svg('circle', {
            cx: l.punto[0],
            cy: l.punto[1],
            r: unidad * (1.2 + 2.6 * Math.sqrt(l.parte / mayor)),
            class: 'lugar__ciudad',
          });
          senalar(punto, l);
          return punto;
        }),
      );
    }
    contar(elegido);
    mapa = el('div', { class: 'lugar__marco' });
    mapa.append(dibujo, pie);
    if (donde === 'region') {
      mapa.append(
        el(
          'div',
          { class: 'lugar__leyenda', 'aria-hidden': 'true' },
          el('span', {}, t(`${c}.pobre`)),
          ...[1, 2, 3, 4, 5].map((n) => el('i', { 'data-renta': n })),
          el('span', {}, t(`${c}.rica`)),
        ),
      );
    }
  }
  return el('div', { class: 'lugar', 'data-donde': donde }, mapa, lista);
}
