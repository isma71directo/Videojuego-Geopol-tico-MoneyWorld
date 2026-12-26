/**
 * El agua en el mapa (tarea f49-t3). En el del mundo, un depósito con lo que queda en cada región a la que le falta
 * agua o a la que le quedan los embalses casi vacíos, y los trasvases, con el agua que corre de una región a otra. En
 * el pequeño de la pantalla «Agua», los trasvases y las grietas de las regiones secas.
 */
import { icono } from '../av/iconos';
import { t } from '../i18n';
import { aguaPorRegiones, conAgua, corre, type AguaDeRegion, type Trasvase } from '../sim/agua';
import { USOS_AGUA } from '../sim/agua-2010';
import type { Partida } from '../sim/partida';
import { svg } from './componentes/graficos';
import type { PuntoPantalla } from './contagio-mapa';
import { el } from './dom';
import { porCiento } from './gobierno-piezas';
import type { MapaConRegiones } from './movimientos-mapa';
import { nombreZona } from './obras-piezas';
import './estilos/agua-mapa.css';

/** Con los embalses por debajo de esto se avisa en el mapa; como mucho, tantas regiones. */
const POCO = 0.2;
const MAXIMO = 6;
const falta = (z: AguaDeRegion): number => Math.max(...USOS_AGUA.map((u) => z.falta[u]));
export const estaSeca = (z: AguaDeRegion): boolean =>
  falta(z) >= 0.005 || (z.cabe > 0 && z.lleno < POCO && z.aguanta < 12);

/** Un arco de una región a otra: de donde sale el agua a donde llega. */
function arco([x0, y0]: PuntoPantalla, [x1, y1]: PuntoPantalla): string {
  const n = (x: number): string => x.toFixed(2);
  const [cx, cy] = [(x0 + x1) / 2 - (y1 - y0) * 0.18, (y0 + y1) / 2 + (x1 - x0) * 0.18];
  return `M${n(x0)} ${n(y0)}Q${n(cx)} ${n(cy)} ${n(x1)} ${n(y1)}`;
}
const comoEsta = (x: Trasvase): string =>
  x.quedan > 0 ? 'obras' : corre(x) ? 'abierto' : 'cerrado';
function unTrasvase(x: Trasvase, grueso: number): { grupo: SVGElement; trazos: SVGElement[] } {
  const trazos = ['cauce', ...(corre(x) ? ['agua'] : [])].map((clase) =>
    svg('path', { class: `trasvases__${clase}`, pathLength: 1, 'stroke-width': grueso }),
  );
  return {
    grupo: svg('g', { 'data-trasvase': x.id, 'data-como': comoEsta(x) }, ...trazos),
    trazos,
  };
}

/** Los trasvases en el mapa pequeño; `unidad` es la centésima parte de lo que mide. */
export function ponerTrasvases(
  dibujo: SVGElement,
  lista: readonly Trasvase[],
  punto: (region: string) => PuntoPantalla | undefined,
  unidad: number,
): void {
  const capa = svg('g', { class: 'trasvases' });
  for (const x of lista) {
    const [p, q] = [punto(x.de), punto(x.a)];
    if (!p || !q) continue;
    const { grupo, trazos } = unTrasvase(x, unidad * 0.9);
    for (const l of trazos) l.setAttribute('d', arco(p, q));
    capa.append(
      grupo,
      svg('circle', { class: 'trasvases__boca', cx: q[0], cy: q[1], r: unidad * 1.1 }),
    );
  }
  dibujo.append(capa);
}

export interface AguaMapa {
  readonly elemento: HTMLElement;
  refrescar(): void;
  colocar(): void;
}
/** `abrir`: al pulsar una región seca. */
export function crearAguaMapa(
  mapa: MapaConRegiones,
  partida: Partida,
  abrir: (region: string) => void,
): AguaMapa {
  const lineas = svg('svg', { class: 'trasvases', 'aria-hidden': 'true' });
  const marcas = el('div', { class: 'marcas' });
  const elemento = el('div', { class: 'agua-mapa' }, lineas, marcas);
  let puestas = new Map<string, HTMLElement>();
  let cauces: { x: Trasvase; trazos: SVGElement[]; grupo: SVGElement }[] = [];
  let firma = '';
  const colocar = (): void => {
    for (const [region, boton] of puestas) {
      const punto = mapa.enlacesDeRegiones(region, region)[0]?.[0];
      boton.hidden = !punto;
      // (Encima del centro de la región, donde van las obras.)
      if (punto) {
        boton.style.transform = `translate(${Math.round(punto[0])}px, ${Math.round(punto[1]) - 30}px)`;
      }
    }
    for (const { x, trazos, grupo } of cauces) {
      const enlace = mapa.enlacesDeRegiones(x.de, x.a)[0];
      grupo.toggleAttribute('hidden', !enlace);
      grupo.style.display = enlace ? '' : 'none';
      if (enlace) for (const l of trazos) l.setAttribute('d', arco(enlace[0], enlace[1]));
    }
  };
  const nueva = (region: string): HTMLElement => {
    const boton = el(
      'button',
      { class: 'agua-mapa__marca', type: 'button', 'data-region': region },
      el('i', {}),
      icono('grifo'),
    );
    boton.addEventListener('click', () => abrir(region));
    return boton;
  };
  return {
    elemento,
    colocar,
    refrescar() {
      const estado = partida.paises[partida.jugador.paisId];
      const suya = conAgua(estado) ? estado : null;
      const secas = suya
        ? aguaPorRegiones(suya, partida.fecha)
            .filter(estaSeca)
            .sort((a, b) => falta(b) - falta(a) || a.lleno - b.lleno)
            .slice(0, MAXIMO)
        : [];
      const siguen = new Map<string, HTMLElement>();
      for (const z of secas) {
        const boton = puestas.get(z.region) ?? nueva(z.region);
        const cortes = falta(z) >= 0.005;
        const titulo = t(`juego.agua.enElMapa.${cortes ? 'cortes' : 'poca'}`, {
          region: nombreZona(z.region, partida),
          n: porCiento(cortes ? falta(z) : z.lleno),
        });
        boton.title = titulo;
        boton.setAttribute('aria-label', titulo);
        boton.toggleAttribute('data-cortes', cortes);
        boton.style.setProperty('--nivel', String(z.lleno));
        siguen.set(z.region, boton);
      }
      const lista = suya?.agua.trasvases ?? [];
      const ahora = [...siguen.keys(), '·', ...lista.map((x) => x.id + comoEsta(x))].join();
      puestas = siguen;
      if (ahora === firma) return;
      firma = ahora;
      marcas.replaceChildren(...siguen.values());
      cauces = lista.map((x) => ({ x, ...unTrasvase(x, 4) }));
      lineas.replaceChildren(...cauces.map(({ grupo }) => grupo));
      colocar();
    },
  };
}
