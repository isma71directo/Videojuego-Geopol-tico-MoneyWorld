/**
 * Política › Infraestructuras › Situación (tarea f43-t2): las de todos los ministerios juntas, con el mapa de
 * las regiones según su estado o su ocupación. Desde aquí se pide también cualquier obra.
 */
import { icono } from '../av/iconos';
import { t } from '../i18n';
import {
  conInfraestructuras,
  INFRA,
  porRegiones,
  resumenDe,
  SIN_CENTRALES,
  type TipoInfra,
} from '../sim/infraestructuras';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import { boton, botonesDePartes, nota, porCiento, titulo, tonoDe } from './gobierno-piezas';
import { conSigno } from './hechos-vista';
import { barraDeEstado } from './infraestructuras-vista';
import type { crearLugares } from './lugares-accion';
import { mapaDeRegiones } from './mapa-regiones';
import { cantidadInfra, ICONO_INFRA, nombreInfra } from './nombres-infraestructuras';
import { nombreMinisterio } from './nombres-gobierno';
import { nombreZona, type OpcionesObras } from './obras-piezas';
import { pedirObra, tarjetaDeObra } from './obras-vista';
import { elementoDeMinisterio } from './secciones';
import { crearVista, type VistaRefrescable } from './vista-refrescable';

const v = 'juego.obras.panorama';

export interface OpcionesPanorama extends OpcionesObras {
  lugares: ReturnType<typeof crearLugares>;
  /** Enseñar la capa en el mapa del mundo. */
  verEnElMapa?: () => void;
  /** Enseñar de dónde viene el petróleo y el gas, en el mapa del mundo (Fase 47). */
  verCombustibles?: () => void;
}
/** De lo que trae el gas o guarda residuos, solo lo que hay. */
const seVe = (tipo: TipoInfra, cap: number): boolean =>
  tipo === 'lineas' || INFRA[tipo].ministerio !== 'energia' || cap > 0;
const MIRAR = { edificios: 'mantenimiento', uso: 'poblacion' } as const;

let mirada: { partida: string; tipo: TipoInfra; que: keyof typeof MIRAR; region?: string } = {
  partida: '',
  tipo: 'hospitales',
  que: 'edificios',
};

export function vistaPanorama(opciones: OpcionesPanorama): VistaRefrescable {
  const { partida, lugares: suministro, verEnElMapa } = opciones;
  if (mirada.partida !== partida.id) {
    mirada = { partida: partida.id, tipo: 'hospitales', que: 'edificios' };
  }
  const vista = crearVista('banco poblacion infra', (elemento) => {
    const estado = partida.paises[partida.jugador.paisId];
    if (!conInfraestructuras(estado)) {
      elemento.replaceChildren(nota(t('juego.infraestructuras.sinDatos')));
      return;
    }
    const repintar = (): void => vista.actualizar();
    const { tipo, que } = mirada;
    const filas = porRegiones(estado, tipo);
    const { base } = estado.infraestructuras;
    const elegir = (region: string): void => {
      if (mirada.region === region) delete mirada.region;
      else mirada.region = region;
      repintar();
    };
    const { lugares } = suministro;
    if (!lugares) void suministro.pedir().then(repintar, () => undefined);
    const mapa =
      lugares &&
      mapaDeRegiones({
        lugares,
        que,
        valores: Object.fromEntries(
          filas.map((r) => [r.region, que === 'uso' ? 100 * r.llenas : r.estado]),
        ),
        texto: (n) => t(`${v}.${que}.dato`, { n: String(Math.round(n)) }),
        elegida: mirada.region,
        alElegir: elegir,
      });
    const suya = filas.find((r) => r.region === mirada.region);
    elemento.replaceChildren(
      el(
        'table',
        { class: 'banco__tabla infra__tabla infra__resumen' },
        el(
          'thead',
          {},
          el(
            'tr',
            {},
            ...['tipo', 'edificios', 'uso', 'estado', 'cambio'].map((c) =>
              el('th', { scope: 'col' }, t(`${v}.columnas.${c}`)),
            ),
          ),
        ),
        el(
          'tbody',
          {},
          ...SIN_CENTRALES.filter((id) => seVe(id, resumenDe(estado, id).cap)).map((id) => {
            const r = resumenDe(estado, id);
            const cambio = Math.round(r.estado - base[id].estado);
            return el(
              'tr',
              { 'data-tipo': id, ...(id === tipo ? { 'data-elegida': '' } : {}) },
              el(
                'th',
                { scope: 'row' },
                boton(
                  nombreInfra(id),
                  () => {
                    sonar('pestana');
                    mirada.tipo = id;
                    repintar();
                  },
                  {
                    class: 'regiones__nombre',
                    'aria-pressed': String(id === tipo),
                    'data-foco': `panorama-${id}`,
                  },
                ),
              ),
              el('td', {}, cantidadInfra(id, r)),
              el('td', { 'data-tono': r.llenas > 1.005 ? 'mal' : undefined }, porCiento(r.llenas)),
              el('td', {}, barraDeEstado(r.estado)),
              el('td', { 'data-tono': tonoDe(cambio) }, conSigno(cambio)),
            );
          }),
        ),
      ),
      el(
        'section',
        { class: 'banco__panel', 'aria-label': t(`${v}.mapa`) },
        titulo(t(`${v}.mapa`)),
        botonesDePartes(
          MIRAR,
          que,
          { etiqueta: t(`${v}.que`), de: (x) => t(`${v}.${x}.nombre`) },
          (x) => {
            sonar('pestana');
            mirada.que = x;
            repintar();
          },
        ),
        mapa?.elemento ?? (filas.length > 1 ? nota(t('juego.regiones.mapa.cargando')) : null),
        ...(filas.length > 1 ? [laLista(filas, opciones, mirada.region, elegir)] : []),
        ...(suya
          ? [
              el(
                'h4',
                { class: 'infra__elegida' },
                icono(ICONO_INFRA[tipo]),
                t(`${v}.deRegion`, {
                  tipo: nombreInfra(tipo),
                  region: nombreZona(suya.region, partida),
                }),
              ),
              ...(suya.obra
                ? [tarjetaDeObra(opciones, estado, suya.obra, repintar, { conRegion: false })]
                : pedirObra(opciones, estado, tipo, suya, repintar)),
            ]
          : [nota(t(`${v}.elige`))]),
      ),
      el(
        'div',
        { class: 'gob__acciones' },
        el(
          'button',
          {
            type: 'button',
            class: 'boton',
            'data-ir': `${elementoDeMinisterio(INFRA[tipo].ministerio)}/infraestructuras`,
          },
          t(`${v}.alMinisterio`, { ministerio: nombreMinisterio(INFRA[tipo].ministerio) }),
        ),
        ...(verEnElMapa ? [boton(t(`${v}.enElMapa`), verEnElMapa)] : []),
      ),
    );
  });
  return vista;
}
/** Las regiones en una lista: lo mismo que el mapa, también con el teclado. */
export function laLista(
  filas: readonly { region: string }[],
  { partida }: OpcionesPanorama,
  elegida: string | undefined,
  elegir: (region: string) => void,
): HTMLElement {
  const lista = el(
    'select',
    {
      class: 'lugar__lista',
      'aria-label': t('juego.regiones.mapa.lista'),
      'data-foco': 'panorama-lista',
    },
    el('option', { value: '' }, t(`${v}.ninguna`)),
    ...filas
      .map((r) => [r.region, nombreZona(r.region, partida)] as const)
      .sort((a, b) => a[1].localeCompare(b[1], 'es'))
      .map(([id, nombre]) =>
        el('option', { value: id, ...(id === elegida ? { selected: '' } : {}) }, nombre),
      ),
  ) as HTMLSelectElement;
  lista.addEventListener('change', () => elegir(lista.value || (elegida ?? '')));
  return lista;
}
