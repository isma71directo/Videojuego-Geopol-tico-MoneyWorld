/**
 * Los recursos naturales en el mapa del mundo (tarea f50-t3): qué recurso se mira con la capa «Recursos naturales», la
 * parte del mundo que tiene cada país y cada región, los yacimientos al acercarse y, siempre, las minas y las búsquedas
 * del jugador que están en marcha.
 */
import { icono } from '../av/iconos';
import { t } from '../i18n';
import { colorDe, type CapaDatos } from '../map/capas';
import type { Acontecimiento } from '../sim/acontecimientos';
import type { Partida } from '../sim/partida';
import { conRecursos } from '../sim/recursos';
import { esMineral, RECURSOS, type Recurso } from '../sim/recursos-2010';
import { partesPorPais, repartoPorRegion, type MirarRecurso } from '../sim/resumen-recursos';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import type { MapaMundo } from '../map/mapa';
import { lugarDe } from './hechos-vista';
import type { MapaConRegiones } from './movimientos-mapa';
import { cantidadDe, ICONO_RECURSO, nombreRecurso } from './nombres-recursos';
import { nombreZona } from './obras-piezas';
import './estilos/recursos-mapa.css';
import './estilos/precios.css';

const v = 'juego.recursos.enElMapa';
/** Los que se ven en el mapa (el agua tiene su capa). */
export const EN_EL_MAPA: readonly Recurso[] = RECURSOS.filter((que) => que !== 'agua');
const MIRAR = ['queda', 'saca'] as const;
/** De los que se recuperan no hay reservas: solo se mira lo que se saca (o la tierra que hay). */
const conReservas = (que: Recurso): boolean => !['pesca', 'cultivo'].includes(que);

let elegido: Recurso = 'petroleo';
let mirar: MirarRecurso = 'queda';
export function mirarEnElMapa(que: Recurso, como: MirarRecurso = 'queda'): void {
  if (EN_EL_MAPA.includes(que)) elegido = que;
  mirar = como;
}
const loQueSeMira = (): MirarRecurso => (conReservas(elegido) ? mirar : 'saca');

let cuenta: { clave: string; paises: Map<string, number>; regiones: Map<string, number> } | null =
  null;
/** La parte del mundo de cada país y de cada región (se cuenta una vez al mes). */
function partes(partida: Partida): NonNullable<typeof cuenta> {
  const como = loQueSeMira();
  const clave = `${partida.id}${partida.fecha.slice(0, 7)}${elegido}${como}`;
  if (cuenta?.clave === clave) return cuenta;
  const paises = partesPorPais(partida, elegido, como);
  const regiones = new Map<string, number>();
  for (const [pais, parte] of paises) {
    if (!(parte > 0)) continue;
    for (const [region, suya] of repartoPorRegion(partida.paises[pais], elegido, como)) {
      regiones.set(region, parte * suya);
    }
  }
  cuenta = { clave, paises, regiones };
  return cuenta;
}
/** La parte del mundo que tiene un país del recurso que se mira (%). */
export const parteDelRecurso = (partida: Partida, pais: string): number | null =>
  partes(partida).paises.get(pais) ?? null;
/** La de una región, si hay algo en ella. */
export const parteDeLaRegion = (partida: Partida, region: string): number =>
  partes(partida).regiones.get(region) ?? 0;
/** El color de cada región. */
export const colorDeRegion =
  (partida: Partida, capa: CapaDatos) =>
  (region: string): string =>
    colorDe(capa, parteDeLaRegion(partida, region));

/** En la leyenda: qué recurso se mira, y si es lo que queda o lo que se produce. */
export function elegirRecurso(alCambiar: () => void): HTMLElement {
  const lista = el(
    'select',
    { class: 'leyenda__recurso', 'aria-label': t(`${v}.recurso`) },
    ...EN_EL_MAPA.map((que) =>
      el(
        'option',
        { value: que, ...(que === elegido ? { selected: '' } : {}) },
        nombreRecurso(que),
      ),
    ),
  );
  lista.addEventListener('change', () => {
    elegido = lista.value as Recurso;
    sonar('capa');
    alCambiar();
  });
  return el(
    'div',
    { class: 'leyenda__elegir' },
    el('span', { class: 'leyenda__icono' }, icono(ICONO_RECURSO[elegido])),
    lista,
    ...(conReservas(elegido)
      ? [
          el(
            'div',
            { class: 'leyenda__mirar', role: 'group', 'aria-label': t(`${v}.dato`) },
            ...MIRAR.map((como) => {
              const boton = el(
                'button',
                { type: 'button', class: 'boton', 'aria-pressed': String(como === mirar) },
                t(`${v}.${como}`),
              );
              boton.addEventListener('click', () => {
                if (como === mirar) return;
                mirar = como;
                sonar('capa');
                alCambiar();
              });
              return boton;
            }),
          ),
        ]
      : []),
  );
}
export const recursoDelMapa = (): string => nombreRecurso(elegido);
export const unidadDelMapa = (): string =>
  t(`${v}.unidad.${conReservas(elegido) ? mirar : elegido}`);

export interface RecursosMapa {
  readonly elemento: HTMLElement;
  refrescar(): void;
  colocar(): void;
}
/** Lo que se ve un yacimiento recién encontrado (milisegundos). */
const DURA_EL_HALLAZGO = 6000;
/** Los yacimientos más grandes que se marcan (de todo el mundo). */
const CUANTOS = 160;
/** `seMira`: ¿está puesta la capa? `abrir`: al pulsar una mina o una búsqueda del jugador. */
export function crearRecursosMapa(
  mapa: MapaConRegiones & Pick<MapaMundo, 'puntosEnPantalla'>,
  partida: Partida,
  seMira: () => boolean,
  abrir: (region: string, que: Recurso) => void,
): RecursosMapa {
  const yacimientos = el('div', { class: 'marcas yacimientos', 'aria-hidden': 'true' });
  const marcas = el('div', { class: 'marcas' });
  const hallazgos = el('div', { class: 'marcas hallazgos', 'aria-hidden': 'true' });
  const elemento = el('div', { class: 'recursos-mapa' }, yacimientos, marcas, hallazgos);
  let hay: { region: string; marca: HTMLElement }[] = [];
  let suyas: { region: string; marca: HTMLElement }[] = [];
  let firma = '';
  let vistos = '';
  let salen: { hecho: Acontecimiento; region: string; marca: HTMLElement }[] = [];
  // (Lo que ya se había encontrado al abrir el mapa no se anima.)
  const hechos = (): Acontecimiento[] =>
    Object.values(partida.paises).flatMap((estado) => estado.historial ?? []);
  const contados = new Set(hechos().map((h) => h.id));
  const poner = (lista: typeof hay, dx: number, dy: number): void => {
    for (const { region, marca } of lista) {
      const punto = mapa.enlacesDeRegiones(region, region)[0]?.[0];
      marca.hidden = !punto;
      if (punto) {
        marca.style.transform = `translate(${Math.round(punto[0]) + dx}px, ${Math.round(punto[1]) + dy}px)`;
      }
    }
  };
  const colocar = (): void => {
    poner(hay, 0, 0);
    // (Al lado del centro de la región, donde van las obras.)
    poner(suyas, 30, 0);
    // (Se ve también desde lejos, cuando aún no se distinguen las regiones.)
    for (const { hecho, region, marca } of salen) {
      const lugar = lugarDe(hecho);
      const punto =
        mapa.enlacesDeRegiones(region, region)[0]?.[0] ??
        (lugar ? mapa.puntosEnPantalla(lugar.lat, lugar.lon)[0] : undefined);
      marca.hidden = !punto;
      if (punto) {
        marca.style.transform = `translate(${Math.round(punto[0])}px, ${Math.round(punto[1])}px)`;
      }
    }
  };
  /** Un yacimiento recién encontrado: unas ondas, el mineral que sale de la tierra y lo que hay. */
  const ponerHallazgos = (): void => {
    for (const hecho of hechos()) {
      const { id, tipo, recursos: r } = hecho;
      if (contados.has(id)) continue;
      contados.add(id);
      if (tipo !== 'yacimientoNuevo' || !r?.que || !r.region || !esMineral(r.que)) continue;
      const marca = el(
        'span',
        { class: 'hallazgos__uno', 'data-grande': String(r.grande ?? 0) },
        el('i', {}),
        el('i', {}),
        icono(ICONO_RECURSO[r.que]),
        el('b', {}, `+${cantidadDe(r.que, r.hallado ?? 0)}`),
      );
      const uno = { hecho, region: r.region, marca };
      salen.push(uno);
      hallazgos.append(marca);
      setTimeout(() => {
        marca.remove();
        salen = salen.filter((x) => x !== uno);
      }, DURA_EL_HALLAZGO);
    }
  };
  const ponerYacimientos = (): void => {
    const { clave, regiones } = seMira() ? partes(partida) : { clave: '', regiones: null };
    if (clave === vistos) return;
    vistos = clave;
    hay = [...(regiones ?? [])]
      .sort((a, b) => b[1] - a[1])
      .slice(0, CUANTOS)
      .map(([region, parte]) => ({
        region,
        marca: el(
          'span',
          { class: 'yacimientos__uno', 'data-grande': parte >= 5 ? '2' : parte >= 0.8 ? '1' : '0' },
          icono(ICONO_RECURSO[elegido]),
        ),
      }));
    yacimientos.replaceChildren(...hay.map(({ marca }) => marca));
  };
  const ponerSuyas = (): void => {
    const estado = partida.paises[partida.jugador.paisId];
    const { obras = [], buscan = [] } = conRecursos(estado) ? estado.recursos : {};
    const lista = [
      ...obras.map((o) => ({ ...o, es: 'mina' as const })),
      ...buscan.map((b) => ({ ...b, es: 'sondeo' as const })),
    ].filter((x) => x.region);
    const ahora = lista.map((x) => `${x.id}${x.quedan}`).join();
    if (ahora === firma) return;
    firma = ahora;
    // (Una marca por región: primero, las minas.)
    const porRegion = new Map<string, typeof lista>();
    for (const x of lista) porRegion.set(x.region, [...(porRegion.get(x.region) ?? []), x]);
    suyas = [...porRegion].map(([region, suyos]) => {
      const [primero] = suyos;
      const titulo = suyos
        .map((x) =>
          t(`juego.recursos.marcha.${x.es === 'mina' ? 'mina' : 'busca'}`, {
            que: nombreRecurso(x.que).toLocaleLowerCase('es'),
            region: nombreZona(region, partida),
          }),
        )
        .join(', ');
      const marca = el(
        'button',
        {
          class: 'recursos-mapa__marca',
          type: 'button',
          title: titulo,
          'aria-label': titulo,
          'data-es': primero!.es,
          'data-region': region,
        },
        icono(primero!.es),
        suyos.length > 1 ? el('b', {}, String(suyos.length)) : null,
      );
      marca.style.setProperty(
        '--parte',
        `${Math.round(100 * (1 - primero!.quedan / primero!.meses))}%`,
      );
      marca.addEventListener('click', () => abrir(region, primero!.que));
      return { region, marca };
    });
    marcas.replaceChildren(...suyas.map(({ marca }) => marca));
  };
  return {
    elemento,
    colocar,
    refrescar() {
      ponerYacimientos();
      ponerSuyas();
      ponerHallazgos();
      colocar();
    },
  };
}
