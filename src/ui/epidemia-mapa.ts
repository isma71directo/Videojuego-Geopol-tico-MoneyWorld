/**
 * La propagación de las epidemias en el mapa (tarea f40-t3), con la capa «Contagios»: una línea desde el país
 * del que llega hasta el que la recibe, durante unas semanas, y ondas en los países con más enfermos.
 */
import { conocidas } from '../sim/alerta-sanitaria';
import type { Partida } from '../sim/partida';
import { svg } from './componentes/graficos';
import { curva, type MapaConEnlaces } from './contagio-mapa';
import { lugarDe } from './hechos-vista';
import './estilos/epidemias.css';

/** Los días que se ve cómo ha llegado, y cuántas líneas y focos se dibujan. */
const DIAS = 70;
const CAMINOS = 40;
const FOCOS = 14;
const TURNO = 70;

export interface Propagacion {
  caminos: { id: string; de: string; a: string }[];
  focos: { pais: string; peso: number }[];
}

/** Lo que se dibuja: las llegadas recientes y los países con una parte mayor de su gente enferma. */
export function propagacionDe(partida: Partida): Propagacion {
  const hoy = Date.parse(partida.fecha);
  const brotes = conocidas(partida).flatMap((epidemia) =>
    Object.entries(epidemia.paises).map(([pais, b]) => ({ id: epidemia.id, pais, ...b })),
  );
  const caminos = brotes
    .filter((b) => b.de && hoy - Date.parse(b.desde) <= DIAS * 86_400_000)
    .sort((a, b) => (a.desde < b.desde ? 1 : a.desde > b.desde ? -1 : 0))
    .slice(0, CAMINOS)
    .map((b) => ({ id: `${b.id}-${b.pais}`, de: b.de!, a: b.pais }));
  const focos = brotes
    .filter((b) => b.contagiados > 0.00002)
    .sort((a, b) => b.contagiados - a.contagiados)
    .slice(0, FOCOS)
    .map((b) => ({ pais: b.pais, peso: Math.min(1, Math.sqrt(b.contagiados / 0.02)) }));
  return { caminos, focos };
}

export interface PropagacionMapa {
  readonly elemento: SVGSVGElement;
  /** Ha pasado una semana, o se ha puesto o quitado la capa. */
  refrescar(): void;
  colocar(): void;
}

export function crearPropagacion(
  mapa: MapaConEnlaces,
  partida: Partida,
  seVe: () => boolean,
  lugar: typeof lugarDe = lugarDe,
): PropagacionMapa {
  const elemento = svg('svg', { class: 'propagacion', 'aria-hidden': 'true' });
  /** Cada dibujo sigue mientras siga en la lista: así no vuelve a empezar cada semana. */
  const caminos = new Map<string, { de: string; a: string; trazos: SVGElement[] }>();
  const focos = new Map<string, { grupos: SVGElement[]; peso: number }>();

  const colocar = (): void => {
    for (const camino of caminos.values()) {
      const desde = lugar({ pais: camino.de, lugar: 0 });
      const enlaces = desde ? mapa.enlacesEnPantalla(desde, camino.a) : [];
      while (camino.trazos.length < enlaces.length) {
        const turno = (elemento.childElementCount % 12) * TURNO;
        const trazo = svg('path', {
          class: 'propagacion__camino',
          pathLength: 1,
          style: `--turno: ${turno}ms`,
        });
        camino.trazos.push(trazo);
        elemento.append(trazo);
      }
      camino.trazos.forEach((trazo, i) => {
        const enlace = enlaces[i];
        trazo.toggleAttribute('hidden', !enlace);
        if (enlace) trazo.setAttribute('d', curva(...enlace));
      });
    }
    for (const [pais, foco] of focos) {
      const suyo = lugar({ pais, lugar: 0 });
      const puntos = suyo ? mapa.enlacesEnPantalla(suyo, pais).map(([, b]) => b) : [];
      while (foco.grupos.length < puntos.length) {
        const grupo = svg(
          'g',
          { style: `--turno: ${(elemento.childElementCount % 9) * 280}ms` },
          svg('circle', { class: 'propagacion__onda', r: 1 }),
          svg('circle', { class: 'propagacion__foco', r: 1 }),
        );
        foco.grupos.push(grupo);
        elemento.append(grupo);
      }
      foco.grupos.forEach((grupo, i) => {
        const punto = puntos[i];
        grupo.toggleAttribute('hidden', !punto);
        if (!punto) return;
        grupo.setAttribute(
          'transform',
          `translate(${Math.round(punto[0])} ${Math.round(punto[1])})`,
        );
        grupo.children[0]!.setAttribute('r', String(Math.round(5 + 11 * foco.peso)));
        grupo.children[1]!.setAttribute('r', String(Math.round(2 + 3 * foco.peso)));
      });
    }
  };

  const vaciar = (): void => {
    caminos.clear();
    focos.clear();
    elemento.replaceChildren();
  };

  return {
    elemento,
    colocar,
    refrescar() {
      if (!seVe()) {
        if (elemento.childElementCount > 0) vaciar();
        return;
      }
      const ahora = propagacionDe(partida);
      const siguen = new Set(ahora.caminos.map(({ id }) => id));
      for (const [id, { trazos }] of caminos) {
        if (siguen.has(id)) continue;
        for (const trazo of trazos) trazo.remove();
        caminos.delete(id);
      }
      for (const { id, de, a } of ahora.caminos) {
        if (!caminos.has(id)) caminos.set(id, { de, a, trazos: [] });
      }
      const conFoco = new Map(ahora.focos.map(({ pais, peso }) => [pais, peso]));
      for (const [pais, { grupos }] of focos) {
        if (conFoco.has(pais)) continue;
        for (const grupo of grupos) grupo.remove();
        focos.delete(pais);
      }
      for (const [pais, peso] of conFoco) {
        const suyo = focos.get(pais);
        if (suyo) suyo.peso = peso;
        else focos.set(pais, { grupos: [], peso });
      }
      colocar();
    },
  };
}
