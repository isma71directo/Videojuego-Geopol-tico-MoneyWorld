/**
 * El comercio en el mapa (tarea f56-t3): con su capa, cada país lleva el color de lo que pesa en el comercio del que se
 * mira, y unas líneas unen a este con sus principales socios: por tierra, directas; por mar, por donde van los barcos. En azul, lo que vende; en ámbar, lo que compra; los puntos
 * andan hacia donde llega. Más gruesas, cuanto más dinero.
 */
import { t } from '../i18n';
import { sociosDe } from '../sim/comercio';
import type { Partida } from '../sim/partida';
import { estadoDe, PASOS, rumboDe } from '../sim/rutas';
import type { MapaConPaises } from './combustibles-mapa';
import { svg } from './componentes/graficos';
import { curva, type PuntoPantalla } from './contagio-mapa';
import { el } from './dom';
import type { RedesMapa } from './redes-mapa';
import { largoDe, lineaSuave, rutaDibujada, type RutaDibujada } from './rutas-mapa';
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

export interface MapaConRutas extends MapaConPaises {
  caminoEnPantalla(sitios: readonly (readonly [number, number])[]): PuntoPantalla[] | null;
}
/** Un barco visto desde arriba, mirando a la derecha. */
const BARCO = [
  'M-15 -5H6C11 -4.6 14 -2.200 16 0C14 2.200 11 4.600 6 5H-15Z',
  'M-12.500 -3H-10V3H-12.500ZM-7 -5V5M-2.500 -5V5M2 -5V5',
];
/** Las líneas con barco (las que más dinero llevan) y los puntos por segundo que avanza. */
const CON_BARCO = 6;
const NAVEGA = 26;

interface Linea {
  trazo: TrazoDeComercio;
  grupo: SVGElement;
  caminos: SVGElement[];
  ruta: RutaDibujada | null;
  barco: SVGElement | null;
  /** Los puertos de salida y de llegada. */
  puertos: SVGElement[];
}
/** `pais`: el país del que se ven, o null si no toca verlas. */
export function crearFlujosDeComercio(
  mapa: MapaConRutas,
  partida: Partida,
  pais: () => string | null,
): RedesMapa {
  const elemento = svg('svg', { class: 'redes flujos comercio-mapa', 'aria-hidden': 'true' });
  let lineas: Linea[] = [];
  let vistos = '';
  const colocar = (): void => {
    for (const { trazo, grupo, caminos, ruta, barco, puertos } of lineas) {
      // (La ida y la vuelta, una junto a la otra.)
      const aparte = trazo.que === 'compra' ? 6 : 0;
      const junto = ([x, y]: PuntoPantalla): PuntoPantalla => [x + aparte / 2, y + aparte];
      let d: string | null;
      if (ruta) {
        const puntos = mapa.caminoEnPantalla(ruta.sitios)?.map(junto);
        d = puntos ? lineaSuave(puntos) : null;
        if (puntos)
          [puntos[0]!, puntos.at(-1)!].forEach(([x, y], i) => {
            puertos[i]?.setAttribute('cx', x.toFixed(1));
            puertos[i]?.setAttribute('cy', y.toFixed(1));
          });
        if (barco && puntos) {
          const suyos = puntos.slice(0, Math.max(2, ruta.espera ?? puntos.length));
          barco.style.setProperty('--camino', `path('${lineaSuave(suyos)}')`);
          const dura = Math.min(60, Math.max(6, largoDe(suyos) / NAVEGA));
          barco.style.setProperty('--dura', `${Math.round(dura)}s`);
        }
      } else {
        const enlace = mapa.enlacesDePaises(trazo.de, trazo.a)[0];
        d = enlace ? curva(junto(enlace[0]), junto(enlace[1])) : null;
      }
      grupo.toggleAttribute('hidden', !d);
      if (d) for (const camino of caminos) camino.setAttribute('d', d);
    }
  };
  const refrescar = (): void => {
    const id = pais();
    const pasos = id ? PASOS.map((x) => estadoDe(partida, x)[0] + rumboDe(partida, id, x)[0]!) : [];
    const clave = id ? `${id}|${partida.fecha.slice(0, 7)}|${pasos.join('')}` : '';
    if (clave === vistos) return;
    vistos = clave;
    const trazos = id ? trazosDeComercio(partida, id) : [];
    const mayor = Math.max(1, ...trazos.map((x) => x.dinero));
    const barcos = { vende: 0, compra: 0 };
    lineas = trazos.map((trazo): Linea => {
      const grueso = (1 + 5 * Math.sqrt(trazo.dinero / mayor)).toFixed(1);
      const caminos = ['linea', 'pasa'].map((clase) =>
        svg('path', { class: `flujos__${clase}`, 'stroke-width': grueso }),
      );
      const ruta = rutaDibujada(partida, id!, trazo.de, trazo.a);
      const n = ruta ? barcos[trazo.que]++ : CON_BARCO;
      const barco =
        n < CON_BARCO
          ? svg(
              'g',
              { class: 'comercio-mapa__barco', style: `--turno: -${n * 5 + 2}s` },
              ...BARCO.map((d) => svg('path', { d })),
            )
          : null;
      const puertos = ruta
        ? [0, 1].map(() => svg('circle', { class: 'comercio-mapa__puerto', r: 4 }))
        : [];
      const grupo = svg(
        'g',
        {
          'data-comercio': trazo.que,
          ...(ruta ? { 'data-mar': '' } : {}),
          ...(ruta?.espera ? { 'data-espera': '' } : {}),
        },
        ...caminos,
        ...puertos,
        ...(barco ? [barco] : []),
      );
      return { trazo, grupo, caminos, ruta, barco, puertos };
    });
    // (Primero las finas, para que no las tapen las gruesas.)
    elemento.replaceChildren(...[...lineas].reverse().map(({ grupo }) => grupo));
    colocar();
  };
  return { elemento, colocar, refrescar };
}
