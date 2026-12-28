/**
 * De dónde viene y a dónde va el petróleo y el gas (tarea f47-t3): con su capa, líneas desde los países que venden al
 * que se mira, y desde él a los que compran, con puntos que andan hacia donde llegan. Los cortes, en rojo y parados.
 */
import { conCombustibles, contratosDe, loQueCompra } from '../sim/combustibles';
import { COMBUSTIBLES, type TipoCombustible } from '../sim/combustibles-2010';
import { clientesDe, comprasDe } from '../sim/decidir-combustibles';
import type { Partida } from '../sim/partida';
import { svg } from './componentes/graficos';
import { curva, type PuntoPantalla } from './contagio-mapa';
import type { RedesMapa } from './redes-mapa';
import './estilos/combustibles-mapa.css';

/** Una línea entre dos países: lo que pasa por ella al año (TWh). */
export interface TrazoDeCombustible {
  de: string;
  a: string;
  que: TipoCombustible;
  twh: number;
  cortado?: true;
}
/** Cuántas líneas se ven de cada combustible, y desde cuánto (parte de la mayor). */
const LINEAS = 8;
const MINIMA = 0.02;

/** Lo que se compra y lo que se vende, de más a menos. */
export function trazosDeCombustible(partida: Partida, pais: string): TrazoDeCombustible[] {
  const estado = partida.paises[pais];
  if (!conCombustibles(estado)) return [];
  const todos = COMBUSTIBLES.flatMap((que) => {
    const c = estado.energia.combustibles[que];
    const llega = new Map(
      comprasDe(partida, pais, que)?.llega.map((l) => [l.pais, l.tubo + l.barco]),
    );
    const compras = Object.entries(contratosDe(c, pais, que)).map(([de, parte]) => {
      const twh = llega.get(de) ?? 0;
      const pedido = parte * loQueCompra(c);
      return twh < 0.05 * pedido
        ? { de, a: pais, que, twh: pedido, cortado: true as const }
        : { de, a: pais, que, twh };
    });
    const ventas = clientesDe(partida.paises, pais, que).map(({ pais: a, twh, cortado }) => ({
      de: pais,
      a,
      que,
      twh,
      ...(cortado ? { cortado: true as const } : {}),
    }));
    return [compras, ventas].flatMap((suyos) =>
      suyos.sort((a, b) => b.twh - a.twh).slice(0, LINEAS),
    );
  });
  const mayor = Math.max(1, ...todos.map((l) => l.twh));
  return todos.filter((l) => l.twh > MINIMA * mayor);
}

/** Lo que hace falta del mapa: dónde se ven en la pantalla las líneas entre dos países. */
export interface MapaConPaises {
  enlacesDePaises(de: string, a: string): readonly (readonly [PuntoPantalla, PuntoPantalla])[];
}

/** `pais`: el país del que se ven, o null si no toca verlas. */
export function crearFlujosDeCombustible(
  mapa: MapaConPaises,
  partida: Partida,
  pais: () => string | null,
): RedesMapa {
  const elemento = svg('svg', { class: 'redes flujos', 'aria-hidden': 'true' });
  let lineas: { trazo: TrazoDeCombustible; grupo: SVGElement; caminos: SVGElement[] }[] = [];
  let vistos = '';
  const colocar = (): void => {
    for (const { trazo, grupo, caminos } of lineas) {
      const enlace = mapa.enlacesDePaises(trazo.de, trazo.a)[0];
      grupo.toggleAttribute('hidden', !enlace);
      if (!enlace) continue;
      // (Las dos líneas entre los mismos países, una junto a la otra.)
      const aparte = trazo.que === 'gas' ? 5 : 0;
      const [[x1, y1], [x2, y2]] = enlace;
      const d = curva([x1, y1 + aparte], [x2, y2 + aparte]);
      for (const camino of caminos) camino.setAttribute('d', d);
    }
  };
  const refrescar = (): void => {
    const id = pais();
    const estado = id ? partida.paises[id] : undefined;
    const clave =
      id && conCombustibles(estado)
        ? `${id}|${partida.fecha.slice(0, 7)}|${COMBUSTIBLES.map((que) => {
            const c = estado.energia.combustibles[que];
            return JSON.stringify([c.corta, c.cortan, c.compra]);
          }).join()}`
        : '';
    if (clave === vistos) return;
    vistos = clave;
    const trazos = clave ? trazosDeCombustible(partida, id!) : [];
    const mayor = Math.max(1, ...trazos.map((l) => l.twh));
    lineas = trazos.map((trazo) => {
      const grueso = 1.2 + 4.3 * Math.sqrt(trazo.twh / mayor);
      const caminos = ['linea', ...(trazo.cortado ? [] : ['pasa'])].map((clase) =>
        svg('path', { class: `flujos__${clase}`, 'stroke-width': grueso.toFixed(1) }),
      );
      const grupo = svg(
        'g',
        {
          'data-combustible': trazo.que,
          'data-sentido': trazo.a === id ? 'llega' : 'sale',
          ...(trazo.cortado ? { 'data-cortado': '' } : {}),
        },
        ...caminos,
      );
      return { trazo, grupo, caminos };
    });
    elemento.replaceChildren(...lineas.map(({ grupo }) => grupo));
    colocar();
  };
  return { elemento, colocar, refrescar };
}
