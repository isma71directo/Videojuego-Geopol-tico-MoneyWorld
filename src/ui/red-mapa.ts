/**
 * La red eléctrica en el mapa del mundo (tarea f46-t3): con su capa y el país cerca, las líneas entre sus regiones y
 * con los países vecinos, con el color de lo llenas que van y puntos que van hacia donde se gasta.
 */
import { conEnergia, producirCon } from '../sim/energia';
import { zonasDe } from '../sim/infraestructuras';
import { esLinea } from '../sim/obras-red';
import type { Partida } from '../sim/partida';
import { fronterasDeHoy, lineasDeHoy } from '../sim/red-electrica';
import { fronterasDe } from '../sim/red-electrica-2010';
import { svg } from './componentes/graficos';
import { cargaDe } from './luz-mapa';
import { cargarNudos, type MapaConNudos, type Nudos, type RedesMapa } from './redes-mapa';
import './estilos/red-electrica.css';

type Sitio = readonly [longitud: number, latitud: number];
/** Una línea: de dónde a dónde va la electricidad, lo llena que va y si es con otro país. */
export interface TrazoDeLuz {
  de: string;
  hasta: string;
  mw: number;
  llena: number;
  fuera?: true;
  obras?: true;
}
/** Las líneas de un país que se dibujan. Las regiones de los países sin ellas se llaman como el país. */
export function trazosDeLuz(partida: Partida, pais: string): TrazoDeLuz[] {
  const estado = partida.paises[pais];
  if (!conEnergia(estado)) return [];
  const { obras } = estado.infraestructuras;
  const enObras = (a: string, b: string): boolean =>
    obras.some(
      (o) =>
        esLinea(o.tipo) && ((o.region === a && o.hasta === b) || (o.region === b && o.hasta === a)),
    );
  const suyas = lineasDeHoy(estado, producirCon(estado).red?.reparto ?? null)
    .map(({ a, b, mw, pasa, llena }): TrazoDeLuz => {
      const [de, hasta] = pasa < 0 ? [b, a] : [a, b];
      return { de, hasta, mw, llena, ...(enObras(a, b) ? { obras: true } : {}) };
    })
    .filter((l) => l.mw > 0 || l.obras);
  const fuera = fronterasDeHoy(estado).flatMap(({ id, otro, region, mw, twh, llena }) => {
    const hacen = enObras(region, otro);
    if (!(mw > 0) && !hacen) return [];
    const vecino = partida.paises[otro];
    const espejo = fronterasDe(otro)[fronterasDe(pais)[id]!.espejo];
    const suya = conEnergia(vecino) && espejo ? zonasDe(vecino)[espejo.region] : undefined;
    const [aqui, alli] = [region || pais, suya || otro];
    const [de, hasta] = twh < 0 ? [aqui, alli] : [alli, aqui];
    return [{ de, hasta, mw, llena, fuera: true, ...(hacen ? { obras: true } : {}) } as TrazoDeLuz];
  });
  return [...suyas, ...fuera];
}

/** Lo grueso de una línea (píxeles), por lo que cabe por ella. */
const gruesoDe = (mw: number): number => Math.min(5, 1.4 + 0.055 * Math.sqrt(mw));

/** `pais`: el país del que se ven, o null si no toca verlas. */
export function crearRedDeLuz(
  mapa: MapaConNudos,
  partida: Partida,
  pais: () => string | null,
): RedesMapa {
  const elemento = svg('svg', { class: 'redes luz luz--mundo', 'aria-hidden': 'true' });
  let lineas: { trazo: TrazoDeLuz; grupo: SVGElement; caminos: SVGElement[] }[] = [];
  let puntos: Nudos | null = null;
  let vistos = '';
  let deQuien = '';
  const sitio = (id: string): Sitio | undefined => puntos?.[id];
  const colocar = (): void => {
    if (!puntos) return;
    for (const { trazo, grupo, caminos } of lineas) {
      const [p, q] = [sitio(trazo.de), sitio(trazo.hasta)];
      const enlace = p && q ? mapa.enlacesDeNudos(deQuien, p, q)[0] : undefined;
      grupo.toggleAttribute('hidden', !enlace);
      if (!enlace) continue;
      const [[x1, y1], [x2, y2]] = enlace;
      const d = `M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}`;
      for (const camino of caminos) camino.setAttribute('d', d);
      // (Un punto cada 26 píxeles, sea cual sea el largo.)
      caminos[1]?.style.setProperty('--cada', '26px');
    }
  };
  const refrescar = (): void => {
    const id = pais();
    const estado = id ? partida.paises[id] : undefined;
    if (!id || !conEnergia(estado)) {
      if (vistos) elemento.replaceChildren();
      vistos = '';
      lineas = [];
      return;
    }
    if (!puntos) {
      void cargarNudos().then(
        (n) => {
          puntos = n;
          refrescar();
        },
        () => undefined,
      );
      return;
    }
    const { genera, red } = estado.energia;
    const clave = `${id}|${partida.fecha.slice(0, 7)}|${estado.infraestructuras.obras.length}|${genera.gas}|${red.atasco}`;
    if (clave === vistos) return;
    vistos = clave;
    deQuien = id;
    lineas = trazosDeLuz(partida, id).map((trazo) => {
      const grueso = gruesoDe(trazo.mw);
      const corre = trazo.mw > 0 && trazo.llena > 0.02;
      const caminos = ['linea', ...(corre ? ['pasa'] : [])].map((clase) =>
        svg('path', { class: `luz__${clase}`, 'stroke-width': grueso }),
      );
      if (caminos[1]) {
        caminos[1].style.strokeDasharray = '3px 23px';
        caminos[1].style.animationDuration = `${(2.4 - 1.6 * Math.min(1, trazo.llena)).toFixed(2)}s`;
      }
      const grupo = svg(
        'g',
        {
          'data-carga': cargaDe(trazo.llena),
          ...(trazo.fuera ? { 'data-fuera': '' } : {}),
          ...(trazo.obras ? { 'data-obras': '' } : {}),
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
