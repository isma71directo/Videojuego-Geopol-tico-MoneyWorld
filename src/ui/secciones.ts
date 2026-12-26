/**
 * Las secciones del gobierno (ajustes f7-a2 y f7-a4; Fase 22): los 8 apartados (Gobierno,
 * Ministerios, Política, Economía, Mundo, Ejército, Investigación e Informes), sus secciones y
 * ministerios, las pestañas de cada uno y su contenido. Se ven en el despacho (`despacho.ts`).
 *
 * - Gobierno y Ministerios van separados: cada ministerio tiene su resumen, su presupuesto, sus
 *   leyes, sus acciones y sus infraestructuras.
 * - Lo que aún no tiene contenido dice qué tendrá y en qué fase se llena.
 */
import { icono, type NombreIcono } from '../av/iconos';
import { t } from '../i18n';
import { el, type Hijo } from './dom';
import config from './config/secciones.json';
import './estilos/secciones.css';

export interface Apartado {
  id: string;
  /** Letra del atajo (en minúscula); va subrayada en el nombre. */
  tecla: string;
  icono: NombreIcono;
  /** Elementos de su sub-barra: secciones o «ministerio-…». */
  elementos: readonly string[];
}

export interface PestanaSeccion {
  id: string;
  /** Fase de la hoja de ruta en la que se llena (null: todavía sin fase). */
  fase: number | null;
}

export interface Seccion {
  id: string;
  icono: NombreIcono;
  pestanas: readonly PestanaSeccion[];
}

export interface Ministerio {
  id: string;
  icono: NombreIcono;
  /** Fase en la que llegan sus acciones (null: todavía sin fase en la hoja de ruta). */
  faseAcciones: number | null;
  /** En qué fase llegan sus infraestructuras; null si no tiene (GDD 6.5). */
  infraestructuras: number | null;
  /** Sus pestañas propias, detrás de «Presupuesto», con su fase (Economía: «Deuda y Tesoro»). */
  pestanasExtra: Readonly<Record<string, number>>;
}

/** Prefijo de los elementos de la sub-barra que son ministerios. */
export const PREFIJO_MINISTERIO = 'ministerio-';

/** El elemento de la ventana de un ministerio («presidencia» o «ministerio-sanidad»). */
export const elementoDeMinisterio = (id: string): string =>
  id === 'presidencia' ? 'presidencia' : `${PREFIJO_MINISTERIO}${id}`;

export const APARTADOS: readonly Apartado[] = config.apartados.map((apartado) => ({
  ...apartado,
  icono: apartado.icono as NombreIcono,
}));

export const SECCIONES: ReadonlyMap<string, Seccion> = new Map(
  Object.entries(config.secciones).map(([id, seccion]) => [
    id,
    {
      id,
      icono: seccion.icono as NombreIcono,
      pestanas: Object.entries(seccion.pestanas).map(([pestana, fase]) => ({
        id: pestana,
        fase: Number(fase),
      })),
    },
  ]),
);

/** Los 20 ministerios de la sección 6.4 (Presidencia, el primero, va en Gobierno). */
export const MINISTERIOS: ReadonlyMap<string, Ministerio> = new Map(
  Object.entries(config.ministerios).map(([id, ministerio]) => [
    id,
    {
      id,
      icono: ministerio.icono as NombreIcono,
      faseAcciones: ministerio.faseAcciones,
      infraestructuras: ministerio.infraestructuras,
      pestanasExtra: (ministerio as { pestanasExtra?: Record<string, number> }).pestanasExtra ?? {},
    },
  ]),
);

/** Nombre de cada fase usada (como en roadmap.json; un test lo comprueba). */
export const NOMBRES_FASES: Readonly<Record<string, string>> = config.fases;

/** Versión de una fase: la Fase N sale en la v0.(N+1).0 (GDD, sección 9). */
export function versionDeFase(fase: number): string {
  return `0.${fase + 1}.0`;
}

/** El nombre con la letra del atajo subrayada (la primera vez que aparece). */
export function etiquetaConAtajo(texto: string, tecla: string): Hijo[] {
  const i = texto.toLowerCase().indexOf(tecla.toLowerCase());
  if (i < 0) return [texto];
  return [texto.slice(0, i), el('u', {}, texto.charAt(i)), texto.slice(i + 1)];
}

const minuscula = (texto: string): string => texto.charAt(0).toLowerCase() + texto.slice(1);

/** Ministerio de un elemento de la sub-barra («ministerio-sanidad»), si lo es. */
export function ministerioDe(elemento: string): Ministerio | null {
  if (!elemento.startsWith(PREFIJO_MINISTERIO)) return null;
  return MINISTERIOS.get(elemento.slice(PREFIJO_MINISTERIO.length)) ?? null;
}

/** Nombre corto de un elemento (en la sub-barra): «Sanidad», «Presupuesto»… */
export function nombreElemento(elemento: string): string {
  const ministerio = ministerioDe(elemento);
  return ministerio
    ? t(`juego.secciones.ministerios.${ministerio.id}.nombre`)
    : t(`juego.secciones.${elemento}.titulo`);
}

/** Título de la ventana de un elemento: «Ministerio de Sanidad», «Presupuesto»… */
export function tituloElemento(elemento: string): string {
  const ministerio = ministerioDe(elemento);
  return ministerio
    ? t('juego.secciones.ministerio.titulo', { nombre: nombreElemento(elemento) })
    : t(`juego.secciones.${elemento}.titulo`);
}

export function iconoElemento(elemento: string): NombreIcono | null {
  return ministerioDe(elemento)?.icono ?? SECCIONES.get(elemento)?.icono ?? null;
}

/** Pestañas de la ventana de un elemento (las de un ministerio se arman con su ficha). */
export function pestanasDe(elemento: string): readonly PestanaSeccion[] {
  const ministerio = ministerioDe(elemento);
  if (!ministerio) return SECCIONES.get(elemento)?.pestanas ?? [];
  return Object.entries(config.pestanasMinisterio)
    .filter(([id]) => id !== 'infraestructuras' || ministerio.infraestructuras !== null)
    .flatMap(([id, fase]): PestanaSeccion[] => [
      {
        id,
        fase:
          id === 'acciones'
            ? ministerio.faseAcciones
            : id === 'infraestructuras'
              ? ministerio.infraestructuras
              : fase,
      },
      // Las propias del ministerio, detrás de su presupuesto (tarea f20-t2).
      ...(id === 'presupuesto'
        ? Object.entries(ministerio.pestanasExtra).map(([extra, faseExtra]) => ({
            id: extra,
            fase: faseExtra,
          }))
        : []),
    ]);
}

function avisoFase(fase: number | null): HTMLElement {
  return fase === null
    ? el('p', { class: 'seccion__fase seccion__fase--sin' }, t('juego.secciones.sinFase'))
    : el(
        'p',
        { class: 'seccion__fase' },
        t('juego.secciones.llega', {
          n: fase,
          fase: NOMBRES_FASES[String(fase)] ?? '',
          version: versionDeFase(fase),
        }),
      );
}

const hueco = (): HTMLElement =>
  el('div', { class: 'seccion__hueco', 'aria-hidden': 'true' }, el('span'), el('span'), el('span'));

/** Cuadrícula de los 20 ministerios: cada tarjeta abre la ventana del ministerio. */
function cuadriculaMinisterios(): HTMLElement {
  return el(
    'div',
    {},
    el('p', { class: 'seccion__nota' }, t('juego.secciones.ministeriosNota')),
    el(
      'ul',
      { class: 'seccion__ministerios' },
      ...[...MINISTERIOS.values()].map((ministerio) => {
        const elemento =
          ministerio.id === 'presidencia' ? 'presidencia' : `${PREFIJO_MINISTERIO}${ministerio.id}`;
        const boton = el(
          'button',
          // (El despacho abre lo que diga «data-ir».)
          { type: 'button', 'data-ir': elemento },
          icono(ministerio.icono),
          el('strong', {}, t(`juego.secciones.ministerios.${ministerio.id}.nombre`)),
          el('span', {}, t(`juego.secciones.ministerios.${ministerio.id}.indicadores`)),
        );
        return el('li', {}, boton);
      }),
    ),
  );
}

/** Contenido de una pestaña vacía: en qué fase se llena, qué tendrá y dónde irá. */
export function contenidoPestana(elemento: string, pestana: PestanaSeccion): HTMLElement {
  const ministerio = ministerioDe(elemento);
  let texto: string;
  if (ministerio) {
    const base = `juego.secciones.ministerios.${ministerio.id}`;
    texto = t(`juego.secciones.ministerio.pestanas.${pestana.id}.texto`, {
      indicadores: minuscula(t(`${base}.indicadores`)),
      acciones: t(`${base}.acciones`),
      infraestructuras: t(`${base}.infraestructuras`),
    });
  } else {
    texto = t(`juego.secciones.${elemento}.pestanas.${pestana.id}.texto`);
  }
  return el(
    'div',
    { class: 'seccion', 'data-fase': pestana.fase ?? 'sin' },
    avisoFase(pestana.fase),
    el('p', { class: 'seccion__texto' }, texto),
    // Los ministerios ya enseñan dónde irá cada cosa; las demás pestañas, un hueco.
    elemento === 'consejo' && pestana.id === 'ministerios' ? cuadriculaMinisterios() : hueco(),
    el('p', { class: 'seccion__vacia' }, t('juego.secciones.vacia')),
  );
}

/** Nombre de una pestaña de un elemento. */
export function tituloPestana(elemento: string, pestana: string): string {
  return ministerioDe(elemento)
    ? t(`juego.secciones.ministerio.pestanas.${pestana}.titulo`)
    : t(`juego.secciones.${elemento}.pestanas.${pestana}.titulo`);
}

/**
 * Elementos que ya tienen contenido de verdad (tarea f13-t2: «Efectos en curso»): en lugar del
 * hueco «llega en la fase N», su ventana enseña lo que da esta función.
 */
const contenidosReales = new Map<string, () => HTMLElement>();

/** Da (o quita, con null) el contenido de verdad de un elemento. */
export function ponerContenido(elemento: string, contenido: (() => HTMLElement) | null): void {
  if (contenido) contenidosReales.set(elemento, contenido);
  else contenidosReales.delete(elemento);
}

/**
 * Pestañas con contenido de verdad dentro de una ventana con varias (ajuste f19-a3: la pestaña
 * «Presupuesto» de cada ministerio): en lugar del hueco «llega en la fase N», lo que dé la función.
 */
const pestanasReales = new Map<string, () => HTMLElement>();

/** Pone (o quita, con `null`) el contenido de verdad de una pestaña de un elemento. */
export function ponerContenidoPestana(
  elemento: string,
  pestana: string,
  contenido: (() => HTMLElement) | null,
): void {
  const clave = `${elemento}/${pestana}`;
  if (contenido) pestanasReales.set(clave, contenido);
  else pestanasReales.delete(clave);
}

/** El contenido de verdad de un elemento sin pestañas, o null. */
export function contenidoReal(elemento: string): HTMLElement | null {
  return contenidosReales.get(elemento)?.() ?? null;
}

/** ¿Tiene ya contenido de verdad esta pestaña? */
export function pestanaLlena(elemento: string, pestana: string): boolean {
  return pestanasReales.has(`${elemento}/${pestana}`);
}

/** El contenido de una pestaña: el de verdad, si lo tiene, o el hueco de su fase. */
export function contenidoDe(elemento: string, pestana: PestanaSeccion): HTMLElement {
  return pestanasReales.get(`${elemento}/${pestana.id}`)?.() ?? contenidoPestana(elemento, pestana);
}
