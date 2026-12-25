/**
 * El mapa de las regiones de un país (tarea f36-t2): cada una con el color de lo que se mira (cómo ha
 * cambiado su población, su renta o su paro). Al pasar por una región se lee su dato y al pulsarla se
 * elige. Lo mismo está en la lista y en la tabla, que también valen con el teclado.
 */
import { t } from '../i18n';
import { capaPorId, colorDe, type CapaDatos } from '../map/capas';
import { nombreRegion } from '../sim/regiones';
import { svg } from './componentes/graficos';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import type { LugaresPais } from './lugares-accion';
import { tramoDeRenta } from './mapa-lugar';
import { ponerMovimientos } from './movimientos-mapa';
import { ponerRedes, type Trazo } from './redes-mapa';

export const QUE_SE_MIRA = ['cambio', 'renta', 'paro'] as const;
export type QueSeMira = (typeof QUE_SE_MIRA)[number];
/** Y, en las infraestructuras, su estado y su ocupación (tarea f43-t2). */
export type EnElMapaRegional = QueSeMira | 'edificios' | 'uso' | 'conexion' | 'central';

export interface OpcionesMapaRegiones {
  lugares: LugaresPais;
  que: EnElMapaRegional;
  /** Lo que vale cada región: el cambio en %, la renta (1 = la media) o el paro en %. */
  valores: Readonly<Record<string, number>>;
  texto: (valor: number) => string;
  elegida: string | undefined;
  alElegir: (region: string) => void;
  /** Los caminos por los que se mueve la gente (con el cambio de población). */
  caminos?: Parameters<typeof ponerMovimientos>[2];
  /** Las autopistas y las vías que las unen (tarea f44-t3). */
  red?: readonly Trazo[];
}
/** El mapa, y cómo cambiar lo que enseña sin volver a dibujarlo. */
export interface MapaDeRegiones {
  elemento: HTMLElement;
  poner(valores: Readonly<Record<string, number>>): void;
}

/** La ocupación, en % (por encima de 100 no caben). */
const TRAMOS_USO = [70, 80, 90, 100, 110, 125];
const CAPA: Readonly<Record<Exclude<EnElMapaRegional, 'renta'>, string>> = {
  cambio: 'cambioPoblacion',
  paro: 'paro',
  edificios: 'infraestructuras',
  uso: 'paro',
  conexion: 'transporte',
  central: 'transporte',
};
function capaDe(que: EnElMapaRegional): CapaDatos | null {
  const capa = que === 'renta' ? null : capaPorId(CAPA[que]);
  return capa && que === 'uso' ? { ...capa, tramos: TRAMOS_USO } : capa;
}

export function mapaDeRegiones({
  lugares,
  que,
  valores,
  texto,
  elegida,
  alElegir,
  caminos: movimientos,
  red,
}: OpcionesMapaRegiones): MapaDeRegiones | null {
  const { regiones, vista } = lugares;
  if (!vista || regiones.length === 0) return null;
  const [x, y, ancho, alto] = vista;
  const dibujo = svg('svg', {
    viewBox: `${x} ${y} ${ancho} ${alto}`,
    class: 'lugar__mapa regiones__dibujo',
    'aria-hidden': 'true',
    ...(red ? { 'data-red': '' } : {}),
  });
  const pie = el('p', { class: 'lugar__pie regiones__pie' });
  let ahora = valores;
  const contar = (id: string | undefined): void => {
    pie.replaceChildren(
      el('strong', {}, id ? nombreRegion(id) : ''),
      id && ahora[id] !== undefined ? ` ${texto(ahora[id])}` : '',
    );
  };
  const capa = capaDe(que);
  const colorear = (camino: SVGElement, valor: number | undefined): void => {
    if (capa) camino.style.fill = colorDe(capa, valor);
    else camino.dataset.renta = String(tramoDeRenta(valor ?? 1));
  };
  const caminos = regiones.map((r) => {
    const camino = svg('path', { d: r.camino ?? '', class: 'lugar__region' });
    colorear(camino, valores[r.id]);
    camino.dataset.lugar = r.id;
    if (r.id === elegida) camino.dataset.elegido = '';
    camino.addEventListener('pointerenter', () => contar(r.id));
    camino.addEventListener('pointerleave', () => contar(elegida));
    camino.addEventListener('click', () => {
      sonar('boton');
      alElegir(r.id);
    });
    return camino;
  });
  // (La elegida, encima, para que se vea entero su contorno.)
  caminos.sort((a, b) => Number('elegido' in a.dataset) - Number('elegido' in b.dataset));
  dibujo.append(...caminos);
  if (movimientos) ponerMovimientos(dibujo, lugares, movimientos);
  if (red) {
    const punto = new Map(regiones.map((r) => [r.id, r.punto]));
    ponerRedes(dibujo, red, (id) => punto.get(id), Math.max(ancho, alto) / 100);
  }
  contar(elegida);
  const colores = capa
    ? capa.colores.map((color) => {
        const muestra = el('i', {});
        muestra.style.background = color;
        return muestra;
      })
    : [1, 2, 3, 4, 5].map((n) => el('i', { 'data-renta': n }));
  const elemento = el(
    'div',
    { class: 'lugar__marco regiones__marco' },
    el(
      'div',
      { class: 'lugar__leyenda', 'aria-hidden': 'true' },
      el('span', {}, t(`juego.regiones.mapa.${que}.menos`)),
      ...colores,
      el('span', {}, t(`juego.regiones.mapa.${que}.mas`)),
    ),
    pie,
  );
  elemento.prepend(dibujo);
  return {
    elemento,
    poner(nuevos) {
      ahora = nuevos;
      for (const camino of caminos) colorear(camino, nuevos[camino.dataset.lugar!]);
      contar(elegida);
    },
  };
}
