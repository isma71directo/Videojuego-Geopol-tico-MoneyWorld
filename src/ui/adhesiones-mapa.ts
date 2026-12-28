/**
 * Las entradas y salidas de las organizaciones en el mapa (Fase 62, tarea f62-t4). Al entrar un país, llega una línea desde el que
 * dirige la organización y se pone su emblema; al salir, la línea se deshace y el emblema cae; suspendido, se queda sin color.
 */
import { t } from '../i18n';
import { miembrosDe, ORGS, quienDirige, suspendido, type Org } from '../sim/organizaciones';
import type { Partida } from '../sim/partida';
import { piezasDelEmblema } from './componentes/emblema-org';
import { svg } from './componentes/graficos';
import { curva, type PuntoPantalla } from './contagio-mapa';
import { enMayuscula, laOrg } from './nombres-organizaciones';
import './estilos/adhesiones-mapa.css';

/** Cuánto se ve cada una (milisegundos) y cuántas a la vez. */
export const DURA = 6400;
const CUANTAS = 6;

export type QuePasa = 'entra' | 'sale' | 'suspende' | 'readmite';
export interface Adhesion {
  org: Org;
  pais: string;
  que: QuePasa;
}
type Foto = ReadonlyMap<Org, { dentro: ReadonlySet<string>; callan: ReadonlySet<string> }>;
/** Quién está hoy en cada organización, y quién no puede votar. */
export const fotoDeMiembros = (partida: Partida): Foto =>
  new Map(
    ORGS.map((org) => {
      const dentro = miembrosDe(partida, org);
      return [
        org,
        {
          dentro: new Set(dentro),
          callan: new Set(dentro.filter((id) => suspendido(partida, org, id))),
        },
      ];
    }),
  );
/** Lo que ha cambiado de una foto a otra. */
export function adhesionesEntre(antes: Foto, ahora: Foto): Adhesion[] {
  return ORGS.flatMap((org) => {
    const [a, b] = [antes.get(org)!, ahora.get(org)!];
    const unos = (que: QuePasa, lista: Iterable<string>, si: (id: string) => boolean): Adhesion[] =>
      [...lista].filter(si).map((pais) => ({ org, pais, que }));
    return [
      ...unos('entra', b.dentro, (id) => !a.dentro.has(id)),
      ...unos('sale', a.dentro, (id) => !b.dentro.has(id)),
      ...unos('suspende', b.callan, (id) => a.dentro.has(id) && !a.callan.has(id)),
      ...unos('readmite', a.callan, (id) => b.dentro.has(id) && !b.callan.has(id)),
    ];
  });
}

interface MapaConEnlaces {
  enlacesDePaises(de: string, a: string): [PuntoPantalla, PuntoPantalla][];
}
interface Dibujo {
  de: string;
  pais: string;
  grupo: SVGElement;
  trazos: SVGElement[];
  sitio: SVGElement;
}
export interface AdhesionesEnElMapa {
  elemento: SVGElement;
  colocar: () => void;
  /** Mira si alguien ha entrado o salido; dice los cambios nuevos, para que suenen. */
  refrescar: () => Adhesion[];
}
export function crearAdhesiones(mapa: MapaConEnlaces, partida: Partida): AdhesionesEnElMapa {
  const elemento = svg('svg', { class: 'redes adhesiones-mapa', 'aria-hidden': 'true' });
  let hoy = partida.organizaciones;
  let foto = fotoDeMiembros(partida);
  let dibujos: Dibujo[] = [];

  const colocar = (): void => {
    for (const { de, pais, grupo, trazos, sitio } of dibujos) {
      const enlace = mapa.enlacesDePaises(de, pais)[0] ?? mapa.enlacesDePaises(pais, pais)[0];
      grupo.toggleAttribute('hidden', !enlace);
      if (!enlace) continue;
      const d = de === pais ? '' : curva(...enlace);
      for (const trazo of trazos) trazo.setAttribute('d', d);
      const [x, y] = enlace[1];
      sitio.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
    }
  };
  const poner = (cambios: readonly Adhesion[]): void => {
    const nuevos = cambios.map(({ org, pais, que }, i): Dibujo => {
      const trazos = ['fondo', 'pasa'].map((clase) =>
        svg('path', { class: `adhesiones-mapa__${clase}`, pathLength: 100 }),
      );
      const texto = svg('text', { y: 38 });
      texto.textContent = t(`juego.organizaciones.enElMapa.pasa.${que}`, {
        org: laOrg(org),
        Org: enMayuscula(laOrg(org)),
      });
      const sitio = svg(
        'g',
        {},
        svg('circle', { class: 'adhesiones-mapa__onda', r: 22 }),
        svg(
          'g',
          { class: 'adhesiones-mapa__emblema' },
          svg('g', { transform: 'translate(-20 -20) scale(0.8333)' }, ...piezasDelEmblema(org)),
        ),
        svg('g', { class: 'adhesiones-mapa__texto' }, texto),
      );
      const grupo = svg(
        'g',
        { 'data-pasa': que, 'data-org': org, style: `--turno: ${(i * 0.18).toFixed(2)}s` },
        ...trazos,
        sitio,
      );
      return { de: quienDirige(partida, org).pais, pais, grupo, trazos, sitio };
    });
    dibujos.push(...nuevos);
    elemento.append(...nuevos.map(({ grupo }) => grupo));
    colocar();
    setTimeout(() => {
      dibujos = dibujos.filter((x) => !nuevos.includes(x));
      for (const { grupo } of nuevos) grupo.remove();
    }, DURA);
  };
  const refrescar = (): Adhesion[] => {
    if (partida.organizaciones === hoy) return [];
    hoy = partida.organizaciones;
    const ahora = fotoDeMiembros(partida);
    const cambios = adhesionesEntre(foto, ahora);
    foto = ahora;
    // (Primero, lo del propio país.)
    const yo = partida.jugador.paisId;
    cambios.sort((a, b) => Number(b.pais === yo) - Number(a.pais === yo));
    if (cambios.length) poner(cambios.slice(0, CUANTAS));
    return cambios;
  };
  return { elemento, colocar, refrescar };
}
