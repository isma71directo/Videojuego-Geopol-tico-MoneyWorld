/**
 * Economía › Recursos naturales › Precios (Fase 51): el precio mundial del petróleo, el gas y los minerales en
 * movimiento, lo que vende y lo que compra el país, y lo que se puede hacer con cada mineral: no dejarlo vender fuera o
 * guardar una reserva.
 */
import { icono } from '../av/iconos';
import type { Efecto } from '../av/sonido';
import { dolares, enteros } from '../compartido/formato';
import { t } from '../i18n';
import recursosConfig from '../sim/config/recursos.json';
import config from '../sim/config/explotacion.json';
import { enDolares } from '../sim/combustibles';
import {
  condicionesDeReserva,
  condicionesDeVeto,
  impedimentoVeto,
  type AccionExplotacion,
} from '../sim/decidir-explotacion';
import type { Explotable } from '../sim/explotacion';
import { loQueGasta, quienVende } from '../sim/mercado-recursos';
import type { EstadoPais, Partida } from '../sim/partida';
import { conRecursos, type ConRecursos } from '../sim/recursos';
import { esMineral, type Mineral } from '../sim/recursos-2010';
import { preciosDeHoy, serieDe, type FilaPrecio } from '../sim/resumen-mercado';
import { graficoLineas } from './componentes/graficos';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import {
  boton,
  cambioPorCiento,
  cifra,
  cifras,
  nota,
  porCiento,
  titulo,
  tonoDe,
} from './gobierno-piezas';
import { conSigno, nombrePais } from './hechos-vista';
import { cantidadDeRecurso } from './minas-vista';
import { porUnidad } from './nombres-infraestructuras';
import {
  cantidadDe,
  enFrase,
  ICONO_RECURSO,
  mirarRecurso,
  nombreRecurso,
  recursoMirado,
} from './nombres-recursos';
import { eleccion } from './obras-piezas';
import type { OpcionesPanorama } from './panorama-infra';
import { aplicarODeshacer, celda } from './tabla-regional';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/recursos.css';
import './estilos/precios.css';

const v = 'juego.recursos.precios';
/** Segundos que tarda la cinta en dar la vuelta (los mismos que en su estilo). */
const DURA_LA_CINTA = 70;
const MESES = config.reserva.meses.map(String);
const TONELADAS: Record<string, number> = { t: 1, kt: 1e3, Mt: 1e6 };

interface Mirada {
  partida: string;
  veto?: boolean;
  meses?: number;
  /** Los meses que tenía la serie la última vez que se dibujó, para mover solo lo nuevo. */
  dibujado?: string;
}
let mirada: Mirada = { partida: '' };
export function mirarPrecios(partida: Partida, que?: Explotable): void {
  mirada = { partida: partida.id };
  if (que) mirarRecurso(partida, que);
}

export interface OpcionesPrecios extends Pick<OpcionesPanorama, 'partida' | 'decidir'> {
  irACombustibles: () => void;
  /** Abrir la pestaña del recurso que se acaba de escoger; sin ella, va en la misma. */
  verPrecio?: () => void;
}
interface Contexto {
  opciones: OpcionesPrecios;
  partida: Partida;
  estado: EstadoPais & ConRecursos;
  repintar: () => void;
  mandar: (accion: AccionExplotacion, sonido?: Efecto) => void;
}

/** Lo que cuesta una tonelada (o un kilo, un barril o mil metros cúbicos), en dólares. */
export function precioDe(que: Explotable, precio: number): string {
  if (!esMineral(que)) return porUnidad(que, enDolares(que, precio));
  const { precio: vale, unidad } = recursosConfig.minerales[que];
  const tonelada = (vale * precio) / TONELADAS[unidad]!;
  return tonelada > 3e5
    ? t(`${v}.porKilo`, { n: enteros(Number((tonelada / 1000).toPrecision(4))) })
    : t(`${v}.porTonelada`, { n: enteros(Number(tonelada.toPrecision(4))) });
}
const valorDe = (que: Explotable, precio: number): number => {
  if (!esMineral(que)) return enDolares(que, precio);
  const { precio: vale, unidad } = recursosConfig.minerales[que];
  const tonelada = (vale * precio) / TONELADAS[unidad]!;
  return tonelada > 3e5 ? tonelada / 1000 : tonelada;
};

/** Los precios de todos los recursos. */
export const vistaPrecios = (opciones: OpcionesPrecios): VistaRefrescable =>
  crear(opciones, opciones.verPrecio ? 'todos' : 'junto');
/** El de uno: cómo ha cambiado, quién lo vende y lo que se guarda. */
export const vistaPrecio = (opciones: OpcionesPrecios): VistaRefrescable => crear(opciones, 'uno');

function crear(opciones: OpcionesPrecios, parte: 'todos' | 'uno' | 'junto'): VistaRefrescable {
  const { partida } = opciones;
  if (mirada.partida !== partida.id) mirarPrecios(partida);
  const vista = crearVista('banco poblacion infra energia internet casas recursos', (elemento) => {
    const estado = partida.paises[partida.jugador.paisId];
    if (!conRecursos(estado) || !partida.minerales) {
      elemento.replaceChildren(nota(t('juego.recursos.sinDatos')));
      return;
    }
    const repintar = (): void => vista.actualizar();
    const contexto: Contexto = {
      opciones,
      partida,
      estado,
      repintar,
      mandar: (accion, sonido = 'presupuestoAprobado') => {
        sonar(sonido);
        opciones.decidir({ tipo: 'recursos', accion });
        delete mirada.veto;
        delete mirada.meses;
        repintar();
      },
    };
    const filas = preciosDeHoy(partida, partida.jugador.paisId);
    const orden = [...filas].sort((a, b) => Math.abs(b.vale) - Math.abs(a.vale));
    const elegida = filas.find((f) => f.que === recursoMirado(partida)) ?? orden[0]!;
    elemento.replaceChildren(
      ...(parte === 'uno'
        ? []
        : [
            laCinta(filas),
            lasCifras(contexto, filas),
            laLista(contexto, orden, parte === 'junto' ? elegida.que : undefined),
          ]),
      ...(parte === 'todos' ? [] : [elRecurso(contexto, elegida)]),
    );
  });
  return vista;
}

// ── Los precios pasando ──

const flecha = (cambia: number): HTMLElement =>
  el(
    'b',
    {
      class: 'precios__cambia',
      'data-va': cambia > 0.005 ? 'sube' : cambia < -0.005 ? 'baja' : 'igual',
    },
    cambioPorCiento(cambia),
  );
function laCinta(filas: readonly FilaPrecio[]): HTMLElement {
  const una = (copia: boolean): HTMLElement =>
    el(
      'ul',
      copia ? { 'aria-hidden': 'true' } : { 'aria-label': t(`${v}.cinta`) },
      ...filas.map((f) =>
        el(
          'li',
          {},
          icono(ICONO_RECURSO[f.que]),
          el('span', {}, nombreRecurso(f.que)),
          el('strong', {}, precioDe(f.que, f.precio)),
          flecha(f.cambia),
        ),
      ),
    );
  // (Dos veces lo mismo: al acabar la primera, empieza la segunda sin que se note.)
  const pasa = el('div', {}, una(false), una(true));
  // (Cada mes se vuelve a pintar: sigue por donde iba.)
  pasa.style.animationDelay = `${-((performance.now() / 1000) % DURA_LA_CINTA)}s`;
  return el('div', { class: 'precios__cinta' }, pasa);
}

function lasCifras({ estado, partida }: Contexto, filas: readonly FilaPrecio[]): HTMLElement {
  const suma = (de: (f: FilaPrecio) => number): number => filas.reduce((n, f) => n + de(f), 0);
  const vende = suma((f) => Math.max(0, f.vale));
  const compra = suma((f) => Math.max(0, -f.vale));
  const gana = suma((f) => f.gana);
  const renta = Math.round(1000 * (estado.recursos.renta ?? 0)) / 10;
  const enfado = estado.recursos.explotacion?.enfado;
  return el(
    'ul',
    { class: 'gob__cifras poblacion__cifras', 'data-pais': partida.jugador.paisId },
    cifra(t(`${v}.vende`), dolares(vende), vende > compra ? 'bien' : undefined),
    cifra(t(`${v}.compra`), dolares(compra), compra > vende ? 'mal' : undefined),
    cifra(
      t(`${v}.${gana >= 0 ? 'gana' : 'pierde'}`),
      dolares(Math.abs(gana)),
      Math.abs(gana) < 1e6 ? undefined : gana > 0 ? 'bien' : 'mal',
    ),
    ...(renta ? [cifra(t(`${v}.renta`), `${conSigno(renta)} %`, tonoDe(renta))] : []),
    ...(enfado
      ? [cifra(t(`${v}.enfado`), t(`${v}.enfadoHasta`, { anio: enfado.hasta.slice(0, 4) }), 'mal')]
      : []),
  );
}

// ── La lista ──

/** «82 $» y, debajo, «por barril». */
function elPrecioEnDos(texto: string): HTMLElement {
  const [cuanto = '', unidad = ''] = texto.split('$');
  return el('td', {}, `${cuanto}$`, el('small', {}, unidad.trim()));
}

function laLista(
  { opciones, repintar, estado }: Contexto,
  filas: readonly FilaPrecio[],
  elegido: Explotable | undefined,
): HTMLElement {
  return el(
    'section',
    { class: 'banco__panel', 'aria-label': t(`${v}.titulo`) },
    titulo(t(`${v}.titulo`), filas.length),
    el(
      'table',
      { class: 'banco__tabla infra__tabla recursos__lista precios__lista' },
      el(
        'thead',
        {},
        el(
          'tr',
          {},
          ...['recurso', 'precio', 'anio', 'pais'].map((x) =>
            el('th', { scope: 'col' }, t(`${v}.columnas.${x}`)),
          ),
        ),
      ),
      el(
        'tbody',
        {},
        ...filas.map((f) => {
          const es = f.que === elegido;
          const veto = esMineral(f.que) && estado.recursos.veto?.[f.que];
          return el(
            'tr',
            { 'data-recurso': f.que, ...(es ? { 'data-elegida': '' } : {}) },
            el(
              'th',
              { scope: 'row' },
              el(
                'span',
                { class: 'recursos__nombre' },
                icono(ICONO_RECURSO[f.que]),
                boton(
                  nombreRecurso(f.que),
                  () => {
                    sonar('boton');
                    mirarPrecios(opciones.partida, f.que);
                    if (opciones.verPrecio) opciones.verPrecio();
                    else repintar();
                  },
                  {
                    class: 'regiones__nombre',
                    'aria-pressed': String(es),
                    'data-foco': `precio-${f.que}`,
                  },
                ),
              ),
            ),
            elPrecioEnDos(precioDe(f.que, f.precio)),
            el('td', {}, flecha(f.cambia)),
            veto
              ? celda(t(`${v}.vetado`), 'mal')
              : celda(
                  Math.abs(f.vale) < 1e5
                    ? '—'
                    : t(`${v}.${f.vale > 0 ? 'loVende' : 'loCompra'}`, {
                        n: dolares(Math.abs(f.vale)),
                      }),
                  f.vale > 1e5 ? 'bien' : undefined,
                ),
          );
        }),
      ),
    ),
    nota(t(`${v}.nota`)),
  );
}

// ── Un recurso ──

function elRecurso(contexto: Contexto, fila: FilaPrecio): HTMLElement {
  const { que } = fila;
  const { opciones } = contexto;
  const nombre = nombreRecurso(que);
  return el(
    'section',
    { class: 'banco__panel recursos__mineral', 'aria-label': nombre, 'data-que': que },
    el('div', { class: 'recursos__titulo' }, icono(ICONO_RECURSO[que]), titulo(nombre)),
    elPrecio(contexto, fila),
    ...(esMineral(que)
      ? [
          el(
            'div',
            { class: 'recursos__dos' },
            quienComercia(contexto, que),
            el(
              'div',
              { class: 'precios__hacer' },
              venderFuera(contexto, que),
              guardar(contexto, que),
            ),
          ),
        ]
      : [
          nota(t(`${v}.combustibles`)),
          el(
            'div',
            { class: 'gob__acciones' },
            boton(
              t(`${v}.irACombustibles`),
              () => {
                sonar('boton');
                opciones.irACombustibles();
              },
              { class: 'boton boton--principal', 'data-foco': 'ir-combustibles' },
            ),
          ),
        ]),
  );
}
function elPrecio({ partida, estado }: Contexto, f: FilaPrecio): HTMLElement {
  const serie = serieDe(partida, f.que);
  const [anio, mes] = partida.fecha.split('-').map(Number) as [number, number];
  const puntos = serie.map((n, i): [number, number] => [
    Math.round(1000 * (anio + (mes - 1 - (serie.length - 1 - i)) / 12)) / 1000,
    Number(valorDe(f.que, n).toPrecision(5)),
  ]);
  const cada = Math.ceil((puntos.at(-1)![0] - puntos[0]![0] + 0.01) / 8);
  const dibujado = `${f.que}${serie.length}`;
  const seguia = mirada.dibujado?.startsWith(f.que) && mirada.dibujado !== dibujado;
  const estrena = !mirada.dibujado?.startsWith(f.que);
  mirada.dibujado = dibujado;
  const mundo = partida.minerales!;
  const falta = esMineral(f.que) ? (mundo.falta?.[f.que] ?? 0) : 0;
  const gasta = esMineral(f.que) ? loQueGasta(estado, partida.jugador.paisId, f.que, mundo) : 0;
  return el(
    'div',
    { class: 'precios__grafico' },
    cifras(
      cifra(t(`${v}.hoy`), precioDe(f.que, f.precio)),
      cifra(t(`${v}.desde2010`), cambioPorCiento(f.precio - 1)),
      ...(gasta > 0 ? [cifra(t(`${v}.gasta`), cantidadDeRecurso(f.que, gasta))] : []),
      ...(Math.abs(f.vende) > 0 && Math.abs(f.vale) >= 1e5
        ? [
            cifra(
              t(`${v}.${f.vende > 0 ? 'vendeUno' : 'compraUno'}`),
              cantidadDeRecurso(f.que, Math.abs(f.vende)),
              f.vende > 0 ? 'bien' : undefined,
            ),
          ]
        : []),
      ...(Math.abs(f.gana) >= 1e6 && Math.abs(f.precio - 1) >= 0.005
        ? [
            cifra(
              t(`${v}.${f.gana > 0 ? 'ganaUno' : 'pierdeUno'}`),
              dolares(Math.abs(f.gana)),
              f.gana > 0 ? 'bien' : 'mal',
            ),
          ]
        : []),
      ...(falta > 0 ? [cifra(t(`${v}.falta`), porCiento(falta), 'mal')] : []),
    ),
    ...(serie.length > 2
      ? [
          graficoLineas({
            titulo: t(`${v}.grafico`, { que: enFrase(f.que) }),
            alto: 190,
            series: [{ nombre: t(`${v}.mundo`), puntos }],
            referencias: [{ valor: valorDe(f.que, 1), etiqueta: t(`${v}.de2010`) }],
            // (Una marca por año, y no más de ocho.)
            marcasX: puntos.map(([x]) => x).filter((x) => x % cada === 0),
            formatoX: (x) => String(Math.floor(x + 0.001)),
            formatoY: (y) => `${enteros(y)} $`,
            desdeCero: false,
            etiquetas: false,
            animado: estrena,
            latido: seguia,
          }),
        ]
      : [nota(t(`${v}.sinGrafico`))]),
  );
}
/** Quién vende y quién compra, con su parte. */
function quienComercia({ partida }: Contexto, que: Mineral): HTMLElement {
  const propio = partida.jugador.paisId;
  const lista = (mirar: 'vende' | 'compra'): HTMLElement =>
    el(
      'div',
      {},
      el('h5', {}, t(`${v}.quien.${mirar}`)),
      el(
        'ol',
        { class: 'recursos__quien' },
        ...quienVende(partida, que, mirar).map(({ pais, parte }) => {
          const linea = el('span', { class: 'recursos__parte' }, el('i', {}));
          linea.style.setProperty('--parte', String(parte));
          return el(
            'li',
            pais === propio ? { 'data-propio': '' } : {},
            el('span', {}, nombrePais(pais)),
            linea,
            el('strong', {}, porCiento(parte)),
          );
        }),
      ),
    );
  return el('div', { class: 'recursos__mas' }, lista('vende'), lista('compra'));
}

// ── Lo que se puede hacer ──

function venderFuera(contexto: Contexto, que: Mineral): HTMLElement {
  const { partida, estado, repintar, mandar } = contexto;
  const pais = partida.jugador.paisId;
  const hoy = !!estado.recursos.veto?.[que];
  const impide = impedimentoVeto(partida, pais, que);
  const caja = (...hijos: HTMLElement[]): HTMLElement =>
    el('div', { class: 'casas__norma', 'data-norma': 'veto' }, ...hijos);
  if (impide === 'nadaQueVender') {
    return caja(el('h5', {}, t(`${v}.veto.titulo`)), nota(t(`${v}.veto.nada`)));
  }
  const quiere = mirada.veto ?? hoy;
  const fabrica = estado.recursos.explotacion?.fabrica?.[que];
  const c = !hoy && quiere ? condicionesDeVeto(partida, pais, que) : null;
  return caja(
    eleccion(
      t(`${v}.veto.titulo`),
      ['si', 'no'],
      quiere ? 'no' : 'si',
      (x) => t(`${v}.veto.${x}`),
      (x) => {
        mirada.veto = x === 'no';
        repintar();
      },
    ),
    nota(t(`${v}.veto.${quiere ? 'noTexto' : 'siTexto'}`)),
    ...(fabrica ? [cifras(cifra(t(`${v}.veto.fabrica`), cantidadDe(que, fabrica), 'bien'))] : []),
    ...(impide === 'pronto' && quiere !== hoy ? [nota(t(`${v}.veto.pronto`))] : []),
    ...(c
      ? [
          el(
            'ul',
            { class: 'gob__cifras', 'aria-live': 'polite' },
            cifra(t(`${v}.veto.vende`), dolares(c.vende), 'mal'),
            cifra(t(`${v}.veto.parte`), porCiento(c.parte)),
            cifra(t('juego.internet.popularidad'), conSigno(c.popularidad), tonoDe(c.popularidad)),
            ...(c.prima ? [cifra(t(`${v}.veto.prima`), conSigno(c.prima), 'mal')] : []),
          ),
          nota(
            t(`${v}.veto.enfada`, {
              paises: enumerar.format(c.compran.filter((x) => x !== pais).map(nombrePais)),
            }),
          ),
        ]
      : []),
    ...(quiere !== hoy && impide !== 'pronto'
      ? [
          aplicarODeshacer(
            'veto',
            () => mandar({ veto: { que, si: quiere } }, quiere ? 'corteDeVentas' : undefined),
            () => {
              delete mirada.veto;
              repintar();
            },
          ),
        ]
      : []),
  );
}
const enumerar = new Intl.ListFormat('es', { type: 'conjunction' });

function guardar({ partida, estado, repintar, mandar }: Contexto, que: Mineral): HTMLElement {
  const pais = partida.jugador.paisId;
  const mundo = partida.minerales!;
  const tiene = estado.recursos.explotacion?.guarda?.[que];
  const hoy = tiene?.meses ?? 0;
  const quiere = mirada.meses ?? hoy;
  const alMes = loQueGasta(estado, pais, que, mundo) / 12;
  const caja = (...hijos: HTMLElement[]): HTMLElement =>
    el('div', { class: 'casas__norma', 'data-norma': 'reserva' }, ...hijos);
  if (!(alMes > 0)) {
    return caja(el('h5', {}, t(`${v}.reserva.titulo`)), nota(t(`${v}.reserva.nada`)));
  }
  const c = condicionesDeReserva(estado, pais, que, quiere, mundo);
  const hay = tiene ? tiene.hay / alMes : 0;
  return caja(
    eleccion(
      t(`${v}.reserva.titulo`),
      MESES,
      String(quiere),
      (x) => t(`${v}.reserva.${x === '0' ? 'nadaGuardado' : 'meses'}`, { n: x }),
      (x) => {
        mirada.meses = Number(x);
        repintar();
      },
    ),
    nota(t(`${v}.reserva.texto`)),
    ...(tiene || quiere !== hoy
      ? [
          el(
            'ul',
            { class: 'gob__cifras', 'aria-live': 'polite' },
            ...(tiene
              ? [
                  cifra(
                    t(`${v}.reserva.hay`),
                    t(`${v}.reserva.cuantos`, { n: hay.toFixed(1).replace('.', ',') }),
                  ),
                ]
              : []),
            ...(quiere !== hoy
              ? [
                  cifra(
                    t(`${v}.reserva.${c.coste >= 0 ? 'coste' : 'ingreso'}`),
                    dolares(Math.abs(c.coste)),
                    c.coste > 0 ? 'mal' : c.coste < 0 ? 'bien' : undefined,
                  ),
                ]
              : []),
            ...(quiere > 0
              ? [
                  cifra(
                    t(`${v}.reserva.tener`),
                    t('juego.internet.alAnio', { n: dolares(c.tener) }),
                  ),
                ]
              : []),
          ),
        ]
      : []),
    ...(quiere !== hoy
      ? [
          aplicarODeshacer(
            'reserva',
            () => mandar({ guarda: { que, meses: quiere } }, 'reservaLlena'),
            () => {
              delete mirada.meses;
              repintar();
            },
          ),
        ]
      : []),
  );
}
