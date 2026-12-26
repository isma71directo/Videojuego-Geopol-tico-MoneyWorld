/**
 * Las empresas que cambian de país, en el mapa (Fase 55): cuando una llega, se va o elige otro sitio, su emblema viaja por una
 * línea desde un país al otro; cuando una pasa al Estado sin pagar o la compra alguien de fuera, se cierra un anillo a su
 * alrededor. Se ve durante unos días, o al pedirlo en la noticia.
 */
import type { Acontecimiento } from '../sim/acontecimientos';
import type { Empresa } from '../sim/empresas';
import type { Partida } from '../sim/partida';
import { svg } from './componentes/graficos';
import { curva, type PuntoPantalla } from './contagio-mapa';
import { el } from './dom';
import { lugarDe } from './hechos-vista';
import { emblemaDe } from './nombres-empresas';
import './estilos/mudanzas.css';

type Sitio = { lat: number; lon: number };
/** Lo que hace falta del mapa. */
export interface MapaDeMudanzas {
  enlacesEnPantalla(
    desde: Sitio,
    pais: string,
  ): readonly (readonly [PuntoPantalla, PuntoPantalla])[];
  enlacesDePaises(de: string, a: string): readonly (readonly [PuntoPantalla, PuntoPantalla])[];
  puntosEnPantalla(lat: number, lon: number): readonly PuntoPantalla[];
}
/** Qué se dibuja: una que llega, una que se va, una que elige otro país o una que cambia de dueños. */
export type ClaseMudanza = 'llega' | 'seVa' | 'pasaDeLargo' | 'alEstado' | 'deFuera';
export interface Mudanza {
  hecho: Acontecimiento;
  clase: ClaseMudanza;
  empresa: Pick<Empresa, 'rama' | 'region' | 'nombre' | 'forma' | 'estado'>;
  /** Entre qué países viaja (si no, no se mueve). */
  de?: string;
  a?: string;
}
const CLASES: Partial<Record<Acontecimiento['tipo'], ClaseMudanza>> = {
  proyectoGanado: 'llega',
  proyectoPerdido: 'pasaDeLargo',
  empresaSeVa: 'seVa',
  empresaQuitada: 'alEstado',
  compraDeFuera: 'deFuera',
};
/** Días que se ve sola y cuando se pide, y cuántas a la vez. */
const DIAS = 25;
const DIAS_PEDIDA = 90;
const A_LA_VEZ = 3;

/** Lo que se dibuja de una noticia, o null si no es de estas. */
export function mudanzaDe(hecho: Acontecimiento): Mudanza | null {
  const clase = CLASES[hecho.tipo];
  const h = hecho.empresa;
  if (!clase || !h || h.nombre === undefined || h.forma === undefined) return null;
  const empresa = {
    rama: h.rama,
    region: h.region,
    nombre: h.nombre,
    forma: h.forma,
    ...(clase === 'alEstado' ? { estado: h.partes?.[1] ?? 1 } : {}),
  };
  const viaje =
    clase === 'llega'
      ? { de: h.de, a: hecho.pais }
      : clase === 'seVa'
        ? { de: hecho.pais, a: h.a }
        : clase === 'pasaDeLargo'
          ? { de: h.de, a: h.a }
          : {};
  const { de, a } = viaje;
  if (clase !== 'alEstado' && clase !== 'deFuera' && (!de || !a || de === a)) return null;
  return { hecho, clase, empresa, ...(de && a ? { de, a } : {}) };
}
/** Las que se ven ahora: las últimas que tocan al país del jugador y, si no hay más, las grandes de otros. */
export function mudanzasALaVista(partida: Partida, pedida: string | null): Mudanza[] {
  const { paisId } = partida.jugador;
  const hoy = Date.parse(partida.fecha);
  const hace = (h: Acontecimiento): number => (hoy - Date.parse(h.fecha)) / 86_400_000;
  const todas = Object.values(partida.paises)
    .flatMap((estado) => estado.historial ?? [])
    .filter((h) => hace(h) >= 0 && hace(h) <= DIAS_PEDIDA)
    .flatMap((h) => mudanzaDe(h) ?? []);
  const elegida = todas.find(({ hecho }) => hecho.id === pedida);
  if (elegida) return [elegida];
  const suya = ({ hecho, de, a }: Mudanza): boolean => [hecho.pais, de, a].includes(paisId);
  return todas
    .filter(
      (m) => hace(m.hecho) <= DIAS && (suya(m) || m.clase === 'seVa' || m.clase === 'alEstado'),
    )
    .sort((x, y) => Number(suya(y)) - Number(suya(x)) || (x.hecho.fecha < y.hecho.fecha ? 1 : -1))
    .slice(0, A_LA_VEZ);
}

export interface MudanzasMapa {
  readonly elemento: HTMLElement;
  /** Ha cambiado el día. Devuelve las que aparecen ahora. */
  refrescar(): Mudanza[];
  /** El mapa se ha movido. */
  colocar(): void;
  /** Vuelve a dibujar la de una noticia, desde el principio. Dice si había algo que dibujar. */
  mostrar(hecho: Acontecimiento): Mudanza | null;
}
interface Dibujo {
  mudanza: Mudanza;
  trazos: SVGElement[];
  grupo: SVGElement;
  viajera: HTMLElement;
}
export function crearMudanzas(
  mapa: MapaDeMudanzas,
  partida: Partida,
  lugar: typeof lugarDe = lugarDe,
): MudanzasMapa {
  const lineas = svg('svg', { class: 'mudanzas__lineas' });
  const elemento = el('div', { class: 'mudanzas', 'aria-hidden': 'true' }, lineas);
  let dibujos: Dibujo[] = [];
  let vistas = '';
  let pedida: string | null = null;
  /** Las que ya se han visto (al cargar una partida no vuelven a sonar). */
  const conocidas = new Set(mudanzasALaVista(partida, null).map(({ hecho }) => hecho.id));

  /** De dónde a dónde en la pantalla: en el país de la noticia, desde la región de la empresa. */
  const enlaceDe = ({ hecho, clase, de, a }: Mudanza): [PuntoPantalla, PuntoPantalla] | null => {
    if (!de || !a) return null;
    const sitio = clase === 'pasaDeLargo' ? null : lugar(hecho);
    if (!sitio) return (mapa.enlacesDePaises(de, a)[0] as never) ?? null;
    const enlace = mapa.enlacesEnPantalla(sitio, clase === 'llega' ? de : a)[0];
    if (!enlace) return null;
    return clase === 'llega' ? [enlace[1], enlace[0]] : [enlace[0], enlace[1]];
  };
  const colocar = (): void => {
    for (const { mudanza, trazos, grupo, viajera } of dibujos) {
      const enlace = enlaceDe(mudanza);
      const sitio = mudanza.de ? null : lugar(mudanza.hecho);
      const punto =
        enlace?.[1] ?? (sitio ? mapa.puntosEnPantalla(sitio.lat, sitio.lon)[0] : undefined);
      grupo.toggleAttribute('hidden', !enlace);
      viajera.hidden = !punto;
      if (enlace) {
        const d = curva(...enlace);
        for (const trazo of trazos) trazo.setAttribute('d', d);
        viajera.style.setProperty('--camino', `path('${d}')`);
      } else if (punto) {
        viajera.style.setProperty('--x', `${Math.round(punto[0])}px`);
        viajera.style.setProperty('--y', `${Math.round(punto[1])}px`);
      }
    }
  };
  const poner = (mudanzas: readonly Mudanza[]): void => {
    dibujos = mudanzas.map((mudanza) => {
      const trazos = ['linea', 'pasa'].map((clase) =>
        svg('path', { class: `mudanzas__${clase}`, pathLength: 1 }),
      );
      const grupo = svg('g', { 'data-clase': mudanza.clase }, ...trazos);
      const viajera = el(
        'span',
        {
          class: 'mudanzas__empresa',
          'data-clase': mudanza.clase,
          'data-viaja': mudanza.de ? '' : undefined,
        },
        emblemaDe(mudanza.empresa, 34),
      );
      return { mudanza, trazos, grupo, viajera };
    });
    lineas.replaceChildren(...dibujos.map(({ grupo }) => grupo));
    elemento.replaceChildren(lineas, ...dibujos.map(({ viajera }) => viajera));
    colocar();
  };
  return {
    elemento,
    colocar,
    refrescar() {
      const mudanzas = mudanzasALaVista(partida, pedida);
      if (pedida && !mudanzas.some(({ hecho }) => hecho.id === pedida)) pedida = null;
      const ahora = mudanzas.map(({ hecho }) => hecho.id).join();
      if (ahora === vistas) return [];
      vistas = ahora;
      poner(mudanzas);
      const nuevas = mudanzas.filter(({ hecho }) => !conocidas.has(hecho.id));
      for (const { hecho } of nuevas) conocidas.add(hecho.id);
      return nuevas;
    },
    mostrar(hecho) {
      const mudanza = mudanzaDe(hecho);
      if (!mudanza) return null;
      pedida = hecho.id;
      conocidas.add(hecho.id);
      vistas = hecho.id;
      poner([mudanza]);
      return mudanza;
    },
  };
}
