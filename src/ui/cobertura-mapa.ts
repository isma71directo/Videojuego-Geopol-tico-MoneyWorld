/**
 * La red que llega a las regiones (tarea f48-t3). En el mapa del mundo, una antena con ondas en cada región a la que
 * el Estado está llevando la fibra o el móvil, con lo que falta; al terminar, un último destello. En el mapa pequeño
 * de la pantalla «Internet», las mismas ondas.
 */
import { icono } from '../av/iconos';
import { t } from '../i18n';
import type { Partida } from '../sim/partida';
import type { Despliegue } from '../sim/telecom';
import { svg } from './componentes/graficos';
import { el } from './dom';
import type { MapaConRegiones } from './movimientos-mapa';
import { nombreZona } from './obras-piezas';
import './estilos/internet.css';

/** Las ondas en un punto del mapa pequeño; `unidad` es la centésima parte de lo que mide. */
export function ponerOndas(
  dibujo: SVGElement,
  puntos: readonly (readonly [number, number] | undefined)[],
  unidad: number,
): void {
  const grupo = svg('g', { class: 'ondas' });
  for (const punto of puntos) {
    if (!punto) continue;
    const [cx, cy] = punto;
    grupo.append(
      ...[0, 1, 2].map((turno) =>
        svg('circle', {
          cx,
          cy,
          r: 7 * unidad,
          class: 'ondas__onda',
          style: `--turno: ${turno * 0.8}s; transform-origin: ${cx}px ${cy}px; stroke-width: ${0.5 * unidad}`,
        }),
      ),
      svg('circle', { cx, cy, r: 0.9 * unidad, class: 'ondas__antena' }),
    );
  }
  dibujo.append(grupo);
}

export interface CoberturaMapa {
  readonly elemento: HTMLElement;
  /** Devuelve las regiones a las que acaba de llegar la red. */
  refrescar(): string[];
  colocar(): void;
}
/** Lo que se ve el destello del final, en milisegundos. */
const FINAL = 4500;
const LADO = 24;

export function crearCoberturaMapa(
  mapa: MapaConRegiones,
  partida: Partida,
  abrir: (region: string) => void,
  ahora: () => number = () => performance.now(),
): CoberturaMapa {
  const elemento = el('div', { class: 'marcas cobertura-mapa' });
  let marcas = new Map<string, { d: Despliegue; boton: HTMLElement; acaba?: number }>();
  const colocar = (): void => {
    const puestas = new Set<string>();
    for (const { d, boton } of marcas.values()) {
      const punto = mapa.enlacesDeRegiones(d.region, d.region)[0]?.[0];
      // (A un lado y a otro del centro de la región, donde van las obras.)
      const lado = puestas.has(d.region) ? -LADO : LADO;
      puestas.add(d.region);
      boton.hidden = !punto;
      if (punto) {
        boton.style.transform = `translate(${Math.round(punto[0] + lado)}px, ${Math.round(punto[1])}px)`;
      }
    }
  };
  const nueva = (d: Despliegue): HTMLElement => {
    const boton = el(
      'button',
      { class: 'cobertura-mapa__marca', type: 'button', 'data-region': d.region },
      el('i', {}),
      el('i', {}),
      icono(d.que === 'fibra' ? 'fibra' : 'antena'),
    );
    boton.addEventListener('click', () => abrir(d.region));
    return boton;
  };
  return {
    elemento,
    colocar,
    refrescar() {
      const suyos = partida.paises[partida.jugador.paisId]?.telecom?.despliegues ?? [];
      const siguen = new Map(suyos.filter((d) => d.region).map((d) => [d.id, d]));
      const llegan: string[] = [];
      let cambia = false;
      for (const [id, m] of marcas) {
        if (siguen.has(id)) continue;
        // (Si se canceló, desaparece; si ha llegado, antes brilla.)
        if (m.acaba === undefined && m.d.quedan <= 1) {
          m.acaba = ahora() + FINAL;
          m.boton.dataset.lista = '';
          llegan.push(m.d.region);
        } else if (m.acaba === undefined || ahora() > m.acaba) {
          marcas.delete(id);
          cambia = true;
        }
      }
      for (const [id, d] of siguen) {
        const suya = marcas.get(id) ?? { d, boton: nueva(d) };
        if (!marcas.has(id)) {
          marcas.set(id, suya);
          cambia = true;
        }
        suya.d = { ...d };
        const titulo = t(`juego.internet.enMarcha.uno.${d.que}`, {
          region: nombreZona(d.region, partida),
          n: String(Math.round(100 * d.meta)),
        });
        suya.boton.title = titulo;
        suya.boton.setAttribute('aria-label', titulo);
        suya.boton.style.setProperty('--parte', String(1 - d.quedan / d.meses));
      }
      if (cambia) {
        marcas = new Map(marcas);
        elemento.replaceChildren(...[...marcas.values()].map(({ boton }) => boton));
        colocar();
      }
      return llegan;
    },
  };
}
