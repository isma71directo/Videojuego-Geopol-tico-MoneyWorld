/**
 * El comercio en el mapa (tarea f56-t3): con su capa, cada país lleva el color de lo que pesa en el comercio del que se
 * mira, y unas líneas unen a este con sus principales socios. En azul, lo que vende; en ámbar, lo que compra; los puntos
 * andan hacia donde llega. Más gruesas, cuanto más dinero.
 */
import { t } from '../i18n';
import { sociosDe } from '../sim/comercio';
import type { Partida } from '../sim/partida';
import type { MapaConPaises } from './combustibles-mapa';
import { svg } from './componentes/graficos';
import { curva } from './contagio-mapa';
import { el } from './dom';
import type { RedesMapa } from './redes-mapa';
import './estilos/combustibles-mapa.css';
import './estilos/comercio-mapa.css';

/** Una línea entre dos países: el dinero de lo que va de uno a otro al año. */
export interface TrazoDeComercio {
  de: string;
  a: string;
  que: 'vende' | 'compra';
  dinero: number;
}
const LINEAS = 10;
/** El color del país que se mira, distinto de los de sus socios. */
export const COLOR_DEL_MIRADO = '#f3efe2';
/** Qué es cada línea, bajo la leyenda de la capa. */
export const leyendaDeComercio = (pais: string): HTMLElement =>
  el(
    'ul',
    { class: 'leyenda__comercio' },
    ...(['vende', 'compra'] as const).map((que) =>
      el('li', { 'data-comercio': que }, t(`juego.comercio.mapa.${que}`, { pais })),
    ),
  );

/** Los principales clientes y los principales proveedores de un país, de más a menos. */
export function trazosDeComercio(partida: Partida, pais: string): TrazoDeComercio[] {
  const socios = sociosDe(partida, pais);
  if (!socios) return [];
  return (['vende', 'compra'] as const).flatMap((que) =>
    [...socios.lista]
      .sort((a, b) => b[que] - a[que])
      .slice(0, LINEAS)
      .filter((x) => x[que] > 0)
      .map((x) => ({
        ...(que === 'vende' ? { de: pais, a: x.pais } : { de: x.pais, a: pais }),
        que,
        dinero: x[que],
      })),
  );
}
let cuenta: { clave: string; partes: Map<string, number> } = { clave: '', partes: new Map() };
/** Lo que pesa un país en el comercio de otro (% de lo que vende y compra). */
export function parteDelComercio(partida: Partida, de: string, con: string): number | null {
  if (de === con) return null;
  const clave = `${partida.id}|${partida.fecha.slice(0, 7)}|${de}`;
  if (cuenta.clave !== clave) {
    const s = sociosDe(partida, de);
    const total = s ? s.vende + s.compra : 1;
    cuenta = {
      clave,
      partes: new Map(s?.lista.map((x) => [x.pais, (100 * (x.vende + x.compra)) / total])),
    };
  }
  return cuenta.partes.get(con) ?? 0;
}

/** `pais`: el país del que se ven, o null si no toca verlas. */
export function crearFlujosDeComercio(
  mapa: MapaConPaises,
  partida: Partida,
  pais: () => string | null,
): RedesMapa {
  const elemento = svg('svg', { class: 'redes flujos comercio-mapa', 'aria-hidden': 'true' });
  let lineas: { trazo: TrazoDeComercio; grupo: SVGElement; caminos: SVGElement[] }[] = [];
  let vistos = '';
  const colocar = (): void => {
    for (const { trazo, grupo, caminos } of lineas) {
      const enlace = mapa.enlacesDePaises(trazo.de, trazo.a)[0];
      grupo.toggleAttribute('hidden', !enlace);
      if (!enlace) continue;
      // (La ida y la vuelta, una junto a la otra.)
      const aparte = trazo.que === 'compra' ? 6 : 0;
      const [[x1, y1], [x2, y2]] = enlace;
      const d = curva([x1, y1 + aparte], [x2, y2 + aparte]);
      for (const camino of caminos) camino.setAttribute('d', d);
    }
  };
  const refrescar = (): void => {
    const id = pais();
    const clave = id ? `${id}|${partida.fecha.slice(0, 7)}` : '';
    if (clave === vistos) return;
    vistos = clave;
    const trazos = id ? trazosDeComercio(partida, id) : [];
    const mayor = Math.max(1, ...trazos.map((x) => x.dinero));
    lineas = trazos.map((trazo) => {
      const grueso = (1 + 5 * Math.sqrt(trazo.dinero / mayor)).toFixed(1);
      const caminos = ['linea', 'pasa'].map((clase) =>
        svg('path', { class: `flujos__${clase}`, 'stroke-width': grueso }),
      );
      return { trazo, grupo: svg('g', { 'data-comercio': trazo.que }, ...caminos), caminos };
    });
    // (Primero las finas, para que no las tapen las gruesas.)
    elemento.replaceChildren(...[...lineas].reverse().map(({ grupo }) => grupo));
    colocar();
  };
  return { elemento, colocar, refrescar };
}
