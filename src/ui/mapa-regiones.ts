/**
 * El mapa de las regiones de un país (tarea f36-t2): cada una con el color de lo que se mira (cómo ha
 * cambiado su población, su renta o su paro). Al pasar por una región se lee su dato y al pulsarla se
 * elige. Lo mismo está en la lista y en la tabla, que también valen con el teclado.
 */
import { t } from '../i18n';
import { capaPorId, colorDe, type CapaDatos } from '../map/capas';
import { rampaSecuencial, type Oklch } from '../map/rampas';
import { nombreRegion } from '../sim/regiones';
import type { Trasvase } from '../sim/agua';
import { ponerTrasvases } from './agua-mapa';
import { ponerOndas } from './cobertura-mapa';
import { svg } from './componentes/graficos';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import type { LugaresPais } from './lugares-accion';
import { ponerLuz, type LineaDibujada } from './luz-mapa';
import { tramoDeRenta } from './mapa-lugar';
import { ponerMovimientos } from './movimientos-mapa';
import { ponerRedes, type Trazo } from './redes-mapa';

export const QUE_SE_MIRA = ['cambio', 'renta', 'paro'] as const;
export type QueSeMira = (typeof QUE_SE_MIRA)[number];
/** Y, en las infraestructuras, su estado y su ocupación (tarea f43-t2). */
export type EnElMapaRegional =
  | QueSeMira
  | 'edificios'
  | 'uso'
  | 'conexion'
  | 'central'
  | 'luz'
  | 'internet'
  | 'alquiler'
  | 'sube'
  | 'faltan'
  | 'agua'
  | 'vacios'
  | 'yacimientos'
  | 'bosques'
  | 'mar'
  | 'cultivos'
  | 'industria';

export interface OpcionesMapaRegiones {
  lugares: LugaresPais;
  que: EnElMapaRegional;
  /** Lo que vale cada región: el cambio en %, la renta (1 = la media) o el paro en %. */
  valores: Readonly<Record<string, number>>;
  texto: (valor: number) => string;
  elegida: string | undefined;
  alElegir: (region: string) => void;
  /** Los colores se reparten entre lo que vale la que menos y la que más, con al menos esta distancia. */
  reparte?: number;
  /** Los caminos por los que se mueve la gente (con el cambio de población). */
  caminos?: Parameters<typeof ponerMovimientos>[2];
  /** Las autopistas y las vías que las unen (tarea f44-t3). */
  red?: readonly Trazo[];
  /** Las líneas eléctricas (Fase 46), y las regiones a las que no llega bastante electricidad. */
  luz?: readonly LineaDibujada[];
  sinLuz?: readonly string[];
  /** Las regiones a las que se está llevando internet (tarea f48-t3). */
  antenas?: readonly string[];
  /** El agua que se lleva de unas regiones a otras (tarea f49-t3). */
  trasvases?: readonly Trasvase[];
}
/** El mapa, y cómo cambiar lo que enseña sin volver a dibujarlo. */
export interface MapaDeRegiones {
  elemento: HTMLElement;
  poner(valores: Readonly<Record<string, number>>): void;
}

/** La ocupación, en % (por encima de 100 no caben). */
const TRAMOS_USO = [70, 80, 90, 100, 110, 125];
/** Lo que produce una región frente a lo que gasta, en %. */
const TRAMOS_LUZ = [15, 40, 65, 90, 130, 200];
/** Lo que les falta a los embalses para llenarse, en %. */
const TRAMOS_VACIOS = [15, 30, 45, 60, 75, 90];
/** Lo que queda en una región frente a la que más tiene, en %. */
const TRAMOS_YACIMIENTOS = [5, 15, 35, 60, 85];
const CAPA: Readonly<Record<Exclude<EnElMapaRegional, 'renta'>, string>> = {
  cambio: 'cambioPoblacion',
  paro: 'paro',
  edificios: 'infraestructuras',
  uso: 'paro',
  conexion: 'transporte',
  central: 'transporte',
  luz: 'transporte',
  internet: 'internet',
  alquiler: 'alquiler',
  sube: 'alquiler',
  faltan: 'alquiler',
  agua: 'agua',
  vacios: 'agua',
  yacimientos: 'petroleo',
  bosques: 'infraestructuras',
  mar: 'transporte',
  cultivos: 'petroleo',
  industria: 'transporte',
};
/** Los colores de los bosques y de los cultivos, que no tienen capa en el mapa del mundo. */
const DE_VERDE: [Oklch, Oklch] = [
  [0.34, 0.06, 160],
  [0.9, 0.17, 130],
];
const DE_TRIGO: [Oklch, Oklch] = [
  [0.38, 0.06, 60],
  [0.92, 0.14, 100],
];
function capaDe(que: EnElMapaRegional): CapaDatos | null {
  const capa = que === 'renta' ? null : capaPorId(CAPA[que]);
  const tramos = {
    uso: TRAMOS_USO,
    luz: TRAMOS_LUZ,
    vacios: TRAMOS_VACIOS,
    yacimientos: TRAMOS_YACIMIENTOS,
  }[que as 'uso'];
  const colores = que === 'bosques' ? DE_VERDE : que === 'cultivos' ? DE_TRIGO : null;
  if (!capa) return null;
  return {
    ...capa,
    ...(tramos ? { tramos } : {}),
    ...(colores ? { colores: rampaSecuencial(capa.colores.length, ...colores) } : {}),
  };
}
/** Los mismos colores, repartidos entre la región que menos tiene y la que más: se ve lo que las distingue. */
export function repartida(capa: CapaDatos, valores: readonly number[], minimo: number): CapaDatos {
  const hay = valores.filter(Number.isFinite);
  if (hay.length === 0) return capa;
  const [menor, mayor] = [Math.min(...hay), Math.max(...hay)];
  const ancho = Math.max(minimo, mayor - menor);
  const desde = (menor + mayor - ancho) / 2;
  const clases = capa.colores.length;
  return { ...capa, tramos: capa.tramos.map((_, i) => desde + (ancho * (i + 1)) / clases) };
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
  luz,
  sinLuz = [],
  antenas,
  trasvases,
  reparte,
}: OpcionesMapaRegiones): MapaDeRegiones | null {
  const { regiones, vista } = lugares;
  if (!vista || regiones.length === 0) return null;
  const [x, y, ancho, alto] = vista;
  const dibujo = svg('svg', {
    viewBox: `${x} ${y} ${ancho} ${alto}`,
    class: 'lugar__mapa regiones__dibujo',
    'aria-hidden': 'true',
    ...(red || luz ? { 'data-red': '' } : {}),
  });
  const pie = el('p', { class: 'lugar__pie regiones__pie' });
  let ahora = valores;
  const contar = (id: string | undefined): void => {
    pie.replaceChildren(
      el('strong', {}, id ? nombreRegion(id) : ''),
      id && ahora[id] !== undefined ? ` ${texto(ahora[id])}` : '',
    );
  };
  const suya = capaDe(que);
  const capa = suya && reparte ? repartida(suya, Object.values(valores), reparte) : suya;
  const colorear = (camino: SVGElement, valor: number | undefined): void => {
    if (capa) camino.style.fill = colorDe(capa, valor);
    else camino.dataset.renta = String(tramoDeRenta(valor ?? 1));
  };
  const caminos = regiones.map((r) => {
    const camino = svg('path', { d: r.camino ?? '', class: 'lugar__region' });
    colorear(camino, valores[r.id]);
    camino.dataset.lugar = r.id;
    if (r.id === elegida) camino.dataset.elegido = '';
    if (sinLuz.includes(r.id)) camino.dataset.sinLuz = '';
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
  if (red || luz || antenas?.length || trasvases?.length) {
    const puntos = new Map(regiones.map((r) => [r.id, r.punto]));
    const punto = (id: string) => puntos.get(id);
    const unidad = Math.max(ancho, alto) / 100;
    if (red) ponerRedes(dibujo, red, punto, unidad);
    if (luz) ponerLuz(dibujo, luz, punto, unidad);
    if (trasvases) ponerTrasvases(dibujo, trasvases, punto, unidad);
    if (antenas) ponerOndas(dibujo, antenas.map(punto), unidad);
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
