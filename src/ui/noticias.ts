/**
 * Lo que pasa en el mundo, contado (tarea f23-t4): la franja de noticias de abajo, la pestaña
 * Informes › Noticias y «Historial» en la ficha de cada país, que explica por qué le va bien o
 * mal. Todo sale del historial de cada país; aquí no se decide nada.
 */
import { urlBandera } from '../av/banderas';
import { icono } from '../av/iconos';
import { formatearFecha } from '../compartido/fechas';
import { enteros } from '../compartido/formato';
import { t } from '../i18n';
import { bancoDelPais } from '../sim/banco-central';
import { claseDe, CLASES, type Acontecimiento, type ClaseHecho } from '../sim/acontecimientos';
import { pibNominal } from '../sim/economia';
import type { Partida } from '../sim/partida';
import { animar } from './componentes/animacion';
import { el } from './dom';
import { cifrasDe, conSigno, iconoDelHecho, titularDe } from './hechos-vista';
import './estilos/noticias.css';

export type Ambito = 'importantes' | 'propio' | 'region' | 'mundo';
export const AMBITOS: readonly Ambito[] = ['importantes', 'propio', 'region', 'mundo'];

/** Desde qué importancia sale algo en la franja y en «Lo importante». */
export const IMPORTANTE = 5;
/** Cuántas noticias caben en la lista y en la franja. */
const EN_LA_LISTA = 80;
const EN_LA_FRANJA = 12;
const DIA = 86_400_000;

const regionDe = (partida: Partida, pais: string): string | undefined =>
  partida.paises[pais]?.mercado?.region;

/** Las economías más grandes: lo que les pasa importa más. */
let grandes: { partida: Partida; anio: string; ids: ReadonlySet<string> } | null = null;
function esGrande(partida: Partida, pais: string): boolean {
  const anio = partida.fecha.slice(0, 4);
  if (grandes?.partida !== partida || grandes.anio !== anio) {
    const ids = Object.entries(partida.paises)
      .flatMap(([id, { economia }]) => (economia ? [{ id, pib: pibNominal(economia) }] : []))
      .sort((a, b) => b.pib - a.pib)
      .slice(0, 15)
      .map(({ id }) => id);
    grandes = { partida, anio, ids: new Set(ids) };
  }
  return grandes!.ids.has(pais);
}

/** Lo que importa algo al jugador (5 o más, sale en la franja). */
export function importanciaDe(hecho: Acontecimiento, partida: Partida): number {
  const propio = partida.jugador.paisId;
  if (hecho.pais === propio || hecho.para?.pais === propio) return 9;
  // Lo que decide el banco central que fija los tipos del jugador, también.
  if (hecho.banco && hecho.banco.id === bancoDelPais(propio, partida)) return 9;
  const clase = claseDe(hecho.tipo);
  const base = ['impago', 'rescate', 'monedaHundida', 'salidaAprobada', 'salidaUnion'].includes(
    hecho.tipo,
  )
    ? 5
    : clase === 'decision'
      ? hecho.tipo === 'ayudaExterior'
        ? 1
        : hecho.banco?.id === 'EUR' || hecho.banco?.id === 'USA' || hecho.tipo === 'corralito'
          ? 4
          : hecho.tipo === 'impuestosRechazados' || hecho.votacion?.ley
            ? 3
            : 2
      : clase === 'oportunidad'
        ? hecho.intensidad - 1
        : hecho.intensidad;
  return (
    base +
    (regionDe(partida, hecho.pais) === regionDe(partida, propio) ? 1 : 0) +
    (esGrande(partida, hecho.pais) ? 1 : 0)
  );
}

/** Las noticias más recientes de un ámbito y una clase. */
export function noticiasDe(
  partida: Partida,
  filtro: { ambito: Ambito; clase?: ClaseHecho | null; maximo?: number },
): Acontecimiento[] {
  const propio = partida.jugador.paisId;
  const { ambito, clase, maximo = EN_LA_LISTA } = filtro;
  const vale = (hecho: Acontecimiento): boolean =>
    (!clase || claseDe(hecho.tipo) === clase) &&
    (ambito !== 'importantes' || importanciaDe(hecho, partida) >= IMPORTANTE);
  return Object.entries(partida.paises)
    .filter(
      ([id]) =>
        (ambito !== 'propio' || id === propio) &&
        (ambito !== 'region' || regionDe(partida, id) === regionDe(partida, propio)),
    )
    .flatMap(([, estado]) => (estado.historial ?? []).filter(vale))
    .sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0))
    .slice(0, maximo);
}

type Abrir = (hecho: Acontecimiento) => void;

const bandera = (pais: string): HTMLImageElement =>
  el('img', { class: 'noticia__bandera', src: urlBandera(pais), alt: '', width: 18, height: 13 });

/** Una noticia en una lista: fecha, icono, titular y las cifras que más cuentan. */
function filaNoticia(hecho: Acontecimiento, abrir: Abrir, conBandera: boolean): HTMLElement {
  const boton = el(
    'button',
    { class: 'noticia', type: 'button', 'data-clase': tonoDe(hecho), 'data-hecho': hecho.id },
    el('time', { datetime: hecho.fecha }, formatearFecha(hecho.fecha)),
    icono(iconoDelHecho(hecho)),
    el(
      'span',
      { class: 'noticia__titular' },
      conBandera ? bandera(hecho.pais) : null,
      el('span', {}, titularDe(hecho)),
    ),
    el(
      'span',
      { class: 'noticia__cifras' },
      ...cifrasDe(hecho)
        .filter((c) => ['fallecidos', 'pib', 'popularidad'].includes(c.id))
        .map((c) =>
          el('span', { 'data-tono': c.tono }, `${c.nombre} ${c.valor.replace(/ puntos?$/, '')}`),
        ),
    ),
  );
  boton.addEventListener('click', () => abrir(hecho));
  return el('li', {}, boton);
}

/** El color de una noticia: el de su clase, o el de cómo ha salido una ley. */
export const tonoDe = (hecho: Acontecimiento): string =>
  hecho.resultado ? `ley-${hecho.resultado}` : claseDe(hecho.tipo);

/** Las vistas que se ponen al día cuando llegan noticias. */
interface Vista {
  elemento: HTMLElement;
  pintar: () => void;
}
const vistas = new Set<Vista>();
let pendiente = false;
/** Pone al día las listas a la vista (como mucho, una vez por fotograma). */
export function refrescarNoticias(): void {
  if (pendiente || vistas.size === 0) return;
  pendiente = true;
  const pintar = (): void => {
    pendiente = false;
    for (const vista of vistas) {
      if (vista.elemento.isConnected) vista.pintar();
      else vistas.delete(vista);
    }
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(pintar);
  else pintar();
}
function crearVista(elemento: HTMLElement, pintar: () => void): HTMLElement {
  pintar();
  vistas.add({ elemento, pintar });
  return elemento;
}

/** Lo último que se eligió en los filtros (se recuerda al cambiar de ventana). */
let filtroAmbito: Ambito = 'importantes';
let filtroClase: ClaseHecho | null = null;

/** Informes › Noticias: la lista, con filtros por ámbito y por clase. */
export function vistaNoticias(partida: Partida, abrir: Abrir): HTMLElement {
  const lista = el('ul', { class: 'noticias__lista' });
  const pie = el('p', { class: 'noticias__pie' });
  const elemento = el('section', { class: 'noticias' });
  const pintar = (): void => {
    const visibles = noticiasDe(partida, { ambito: filtroAmbito, clase: filtroClase });
    lista.replaceChildren(
      ...(visibles.length > 0
        ? visibles.map((hecho) => filaNoticia(hecho, abrir, true))
        : [el('li', { class: 'noticias__vacia' }, t('juego.noticias.ninguna'))]),
    );
    pie.textContent =
      visibles.length === EN_LA_LISTA ? t('juego.noticias.mas', { n: EN_LA_LISTA }) : '';
  };
  const filtro = <T>(
    etiqueta: string,
    opciones: readonly (readonly [T, string])[],
    actual: () => T,
    elegir: (valor: T) => void,
  ): HTMLElement => {
    const botones = opciones.map(([valor, texto]) => {
      const boton = el(
        'button',
        { type: 'button', 'aria-pressed': String(actual() === valor) },
        texto,
      );
      boton.addEventListener('click', () => {
        elegir(valor);
        for (const otro of botones) otro.setAttribute('aria-pressed', String(otro === boton));
        pintar();
      });
      return boton;
    });
    return el(
      'div',
      { class: 'noticias__filtro', role: 'group', 'aria-label': etiqueta },
      el('span', {}, etiqueta),
      ...botones,
    );
  };
  elemento.append(
    filtro(
      t('juego.noticias.ambito'),
      AMBITOS.map((a) => [a, t(`juego.noticias.ambitos.${a}`)] as const),
      () => filtroAmbito,
      (valor) => (filtroAmbito = valor),
    ),
    filtro<ClaseHecho | null>(
      t('juego.noticias.clase'),
      [
        [null, t('juego.noticias.todasClases')],
        ...([...CLASES, 'decision'] as const).map(
          (c) => [c, t(`juego.hechos.clases.${c}`)] as const,
        ),
      ],
      () => filtroClase,
      (valor) => (filtroClase = valor),
    ),
    lista,
    pie,
  );
  return crearVista(elemento, pintar);
}

/** Lo que ha cambiado un país en el último año por lo que le ha pasado y lo que ha decidido. */
export function balanceDelAnio(
  historial: readonly Acontecimiento[],
  fecha: string,
): { sucesos: number; decisiones: number; popularidad: number; fallecidos: number } {
  const desde = Date.parse(fecha) - 365 * DIA;
  const balance = { sucesos: 0, decisiones: 0, popularidad: 0, fallecidos: 0 };
  for (const hecho of historial) {
    if (Date.parse(hecho.fecha) < desde) continue;
    balance[claseDe(hecho.tipo) === 'decision' ? 'decisiones' : 'sucesos'] += hecho.pib;
    balance.popularidad += hecho.popularidad;
    balance.fallecidos += hecho.fallecidos;
  }
  return balance;
}

/** «Historial», en la ficha de un país: el balance del último año y su historial. */
export function historialPais(partida: Partida, pais: string, abrir: Abrir): HTMLElement {
  const elemento = el('section', { class: 'noticias noticias--pais' });
  const signo = (n: number): string => (n > 0.0005 ? 'bien' : n < -0.0005 ? 'mal' : 'neutro');
  const pintar = (): void => {
    const historial = partida.paises[pais]?.historial ?? [];
    if (historial.length === 0) {
      elemento.replaceChildren(
        el('p', { class: 'noticias__vacia' }, t('juego.noticias.historial.vacio')),
      );
      return;
    }
    const anio = balanceDelAnio(historial, partida.fecha);
    const dato = (id: string, valor: string, tono: string): HTMLElement =>
      el(
        'div',
        { class: 'fichas__dato', 'data-tono': tono },
        el('dt', {}, t(`juego.noticias.historial.${id}`)),
        el('dd', {}, el('strong', {}, valor)),
      );
    const delPib = (n: number): string =>
      t('juego.noticias.historial.delPib', { valor: conSigno(n * 100) });
    elemento.replaceChildren(
      el('h3', {}, t('juego.noticias.historial.titulo')),
      el(
        'dl',
        { class: 'fichas' },
        dato('sucesos', delPib(anio.sucesos), signo(anio.sucesos)),
        dato('decisiones', delPib(anio.decisiones), signo(anio.decisiones)),
        dato('popularidad', conSigno(anio.popularidad), signo(anio.popularidad / 100)),
        dato('fallecidos', enteros(anio.fallecidos), anio.fallecidos > 0 ? 'mal' : 'neutro'),
      ),
      el(
        'ul',
        { class: 'noticias__lista' },
        ...[...historial].reverse().map((hecho) => filaNoticia(hecho, abrir, false)),
      ),
    );
  };
  return crearVista(elemento, pintar);
}

export interface FranjaNoticias {
  readonly elemento: HTMLElement;
  /** Llegan noticias (nuevas o cambiadas): entran las importantes. */
  llegan(hechos: readonly Acontecimiento[]): void;
}

/** La franja de abajo: las últimas noticias importantes, la más nueva a la izquierda. */
export function crearFranja(
  partida: Partida,
  acciones: { abrir: Abrir; abrirTodas: () => void },
): FranjaNoticias {
  const lista = el('ul', { class: 'franja__lista' });
  const vacia = el('li', { class: 'franja__vacia' }, t('juego.noticias.vacia'));
  const todas = el(
    'button',
    { class: 'franja__todas', type: 'button', title: t('juego.noticias.abrirTodas') },
    icono('noticias'),
    t('juego.noticias.todas'),
  );
  todas.addEventListener('click', acciones.abrirTodas);
  const elemento = el(
    'section',
    { class: 'franja', 'aria-label': t('juego.noticias.franja') },
    todas,
    lista,
  );
  let visibles = noticiasDe(partida, { ambito: 'importantes', maximo: EN_LA_FRANJA });
  const teletipo = (hecho: Acontecimiento): HTMLElement => {
    const boton = el(
      'button',
      {
        type: 'button',
        'data-clase': tonoDe(hecho),
        'data-propia': String(hecho.pais === partida.jugador.paisId),
      },
      icono(iconoDelHecho(hecho)),
      bandera(hecho.pais),
      el('span', {}, titularDe(hecho)),
      el('time', { datetime: hecho.fecha }, formatearFecha(hecho.fecha)),
    );
    boton.addEventListener('click', () => acciones.abrir(hecho));
    return el('li', { 'data-hecho': hecho.id }, boton);
  };
  const pintar = (): void => {
    lista.replaceChildren(...(visibles.length > 0 ? visibles.map(teletipo) : [vacia]));
  };
  pintar();
  return {
    elemento,
    llegan(hechos) {
      const nuevas = hechos.filter((h) => importanciaDe(h, partida) >= IMPORTANTE);
      if (nuevas.length === 0) return;
      // (Una ley que sale bien o mal vuelve a ser noticia; una respuesta solo cambia lo que hay.)
      const entran = nuevas.filter((h) => {
        const antes = visibles.find((v) => v.id === h.id);
        return !antes || antes.resultado !== h.resultado;
      });
      const cambian = new Map(nuevas.map((h) => [h.id, h]));
      const ids = new Set(entran.map((h) => h.id));
      visibles = [
        ...entran.reverse(),
        ...visibles.filter((v) => !ids.has(v.id)).map((v) => cambian.get(v.id) ?? v),
      ].slice(0, EN_LA_FRANJA);
      pintar();
      for (const { id } of entran) {
        const li = lista.querySelector<HTMLElement>(`[data-hecho="${id}"]`);
        if (li) {
          void animar(
            li,
            [
              { opacity: 0, translate: '-18px 0' },
              { opacity: 1, translate: '0 0' },
            ],
            280,
          );
        }
      }
    },
  };
}
