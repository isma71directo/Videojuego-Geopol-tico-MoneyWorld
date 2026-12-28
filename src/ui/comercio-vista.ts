/**
 * Economía › Comercio (Fase 56). «Socios»: con quién se comercia, qué se vende y se compra a cada país y por qué cambia.
 * «Abrir mercados»: las misiones comerciales para vender más en un país y el seguro de las empresas que exportan.
 */
import { aduanaDe } from '../sim/tratados';
import { mirarAranceles } from './aranceles-vista';
import { mirarTratados } from './tratados-vista';
import { COMBUSTIBLES, type TipoCombustible } from '../sim/combustibles-2010';
import { dependenciasDe, riesgoDeDepender, type Dependencia } from '../sim/dependencias';
import { ICONO_GRUPO, nombreGrupo } from './nombres-aranceles';
import { urlBandera } from '../av/banderas';
import { icono, type NombreIcono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import {
  conComercio,
  loQueLlega,
  mirarElMundo,
  porQueCambia,
  sociosDe,
  type ConComercio,
  type MundoComercio,
  type NivelSeguro,
  type Socio,
  type Socios,
} from '../sim/comercio';
import config from '../sim/config/comercio.json';
import {
  esperaDelSeguro,
  mejoresDestinos,
  mejoresSectores,
  preverMision,
  preverSeguro,
  RAMAS_QUE_SALEN,
  SUERTES,
  type AccionComercio,
  type PrevisionMision,
  type PrevisionSeguro,
} from '../sim/decidir-comercio';
import { loQueSeVendeA } from '../sim/mercado-mundial';
import type { Partida } from '../sim/partida';
import type { Rama } from '../sim/ramas';
import { graficoLineas } from './componentes/graficos';
import { sonar } from './componentes/sonidos';
import type { OpcionesGobierno } from './consejo-vista';
import { mirarContrato } from './contratos-vista';
import { el } from './dom';
import {
  barraDeResultados,
  boton,
  cifra,
  cifras,
  desplegable,
  nota,
  porCiento,
  titulo,
  tonoDe,
} from './gobierno-piezas';
import { conSigno, nombrePais } from './hechos-vista';
import { ICONO_RAMA, nombreRama } from './nombres-ramas';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/sectores.css';
import { iconoDeLoVendido, nombreDeLoVendido } from './nombres-bienes';
import './estilos/industria.css';
import './estilos/empresas.css';
import './estilos/inversores.css';
import './estilos/comercio.css';

const v = 'juego.comercio';
const ORDENES = ['vende', 'compra', 'saldo'] as const;
type Orden = (typeof ORDENES)[number];

export interface OpcionesComercio extends OpcionesGobierno {
  /** Enseñar en el mapa el comercio, y a ese país. */
  verEnElMapa?: (socio?: string) => void;
  /** Abrir la pestaña del socio que se acaba de escoger; sin ella, va en la misma. */
  verSocio?: () => void;
  /** Abrir la pestaña de las misiones. */
  irAMercados?: () => void;
  /** Abrir la de los contratos (Fase 57). */
  irAContratos?: () => void;
  /** Y la de los aranceles. */
  irAPolitica?: () => void;
  /** Y la de los tratados y las sanciones. */
  irATratados?: () => void;
}
interface Mirada {
  partida: string;
  orden: Orden;
  /** De qué país se ve el detalle, y si se ven todos. */
  socio?: string;
  todos?: boolean;
  /** La misión que se piensa. */
  con?: string;
  rama?: Rama;
}
let mirada: Mirada = { partida: '', orden: 'vende' };
const alDia = (partida: Partida): Mirada => {
  if (mirada.partida !== partida.id) mirada = { partida: partida.id, orden: 'vende' };
  return mirada;
};
/** Deja elegido el país de una misión o el socio del que se habla (desde una noticia, el mapa o la ficha de un país). */
export function mirarComercio(partida: Partida, { con, socio }: { con?: string; socio?: string }) {
  const m = alDia(partida);
  if (con) m.con = con;
  if (socio) m.socio = socio;
}

/** El socio que se mira: al empezar, al que más se le vende. */
export function socioMirado(partida: Partida): string {
  const m = alDia(partida);
  if (m.socio) return m.socio;
  const { lista = [] } = sociosDe(partida, partida.jugador.paisId, mirarElMundo(partida)) ?? {};
  return [...lista].sort((a, b) => b.vende - a.vende)[0]?.pais ?? '';
}

interface Contexto {
  opciones: OpcionesComercio;
  partida: Partida;
  pais: string;
  estado: ConComercio;
  mundo: MundoComercio;
  repintar: () => void;
  mandar: (accion: AccionComercio) => void;
}
function crear(
  opciones: OpcionesComercio,
  partes: (contexto: Contexto) => HTMLElement[],
): VistaRefrescable {
  const { partida } = opciones;
  alDia(partida);
  const vista = crearVista(
    'banco poblacion infra recursos sectores industria empresas inversores comercio',
    (sitio) => {
      const pais = partida.jugador.paisId;
      const estado = partida.paises[pais];
      if (!conComercio(estado)) {
        sitio.replaceChildren(nota(t(`${v}.sinDatos`)));
        return;
      }
      const repintar = (): void => vista.actualizar();
      sitio.replaceChildren(
        ...partes({
          opciones,
          partida,
          pais,
          estado,
          mundo: mirarElMundo(partida),
          repintar,
          mandar: (accion) => {
            opciones.decidir({ tipo: 'comercio', accion });
            repintar();
          },
        }),
      );
    },
  );
  return vista;
}
export const vistaSocios = (opciones: OpcionesComercio): VistaRefrescable =>
  crear(opciones, (contexto) => {
    const socios = sociosDe(contexto.partida, contexto.pais, contexto.mundo)!;
    return [
      lasCifras(contexto, socios),
      losSocios(contexto, socios),
      deQuienSeDepende(contexto, socios),
      ...(opciones.verSocio ? [] : elDetalle(contexto, socios, mirada.socio)),
    ];
  });
/** Un socio: lo que se le vende y se le compra, y por qué ha cambiado. */
export const vistaSocio = (opciones: OpcionesComercio): VistaRefrescable =>
  crear(opciones, (contexto) => {
    const socios = sociosDe(contexto.partida, contexto.pais, contexto.mundo)!;
    const suyo = elDetalle(contexto, socios, socioMirado(contexto.partida));
    return suyo.length ? suyo : [nota(t(`${v}.detalle.nada`))];
  });
export const vistaMercados = (opciones: OpcionesComercio): VistaRefrescable =>
  crear(opciones, (contexto) => [lasMisiones(contexto), laMision(contexto), elSeguro(contexto)]);

const bandera = (pais: string): HTMLElement =>
  el('img', { class: 'inversores__bandera', src: urlBandera(pais), alt: '', loading: 'lazy' });
/** «+3 %», «−2,5 %». */
const cambio = (n: number): string => `${conSigno(Math.round(1000 * n) / 10)} %`;
const cambioDe = (logaritmo: number): number => Math.exp(logaritmo) - 1;
/** Un tono solo si se nota (a partir de medio punto). */
const tonoDelCambio = (n: number): 'bien' | 'mal' | undefined =>
  Math.abs(n) < 0.005 ? undefined : tonoDe(n);

// ── En conjunto ──

function lasCifras({ estado }: Contexto, { vende, compra }: Socios): HTMLElement {
  const { comercio } = estado;
  const clientes = cambioDe(loQueLlega(comercio));
  const gana = cambioDe(comercio.gana);
  return el(
    'ul',
    { class: 'gob__cifras poblacion__cifras' },
    cifra(t(`${v}.cifras.vende`), dolares(vende)),
    cifra(t(`${v}.cifras.compra`), dolares(compra)),
    cifra(t(`${v}.cifras.saldo`), conSignoDinero(vende - compra), tonoDe(vende - compra)),
    cifra(t(`${v}.cifras.clientes`), cambio(clientes), tonoDelCambio(clientes)),
    cifra(t(`${v}.cifras.gana`), cambio(gana), tonoDelCambio(gana)),
  );
}
const conSignoDinero = (n: number): string =>
  `${n > 0 ? '+' : n < 0 ? '−' : ''}${dolares(Math.abs(n))}`;

// ── Con quién ──

// ── De quién se depende ──

const esEnergia = (que: Dependencia['que']): que is TipoCombustible =>
  (COMBUSTIBLES as readonly string[]).includes(que);
function deQuienSeDepende({ partida, pais, repintar }: Contexto, socios: Socios): HTMLElement {
  const c = `${v}.depende`;
  const cliente = [...socios.lista].sort((a, b) => b.vende - a.vende)[0];
  const una = ({ que, de, parte }: Dependencia): HTMLElement => {
    const riesgo = riesgoDeDepender(parte);
    const barra = el(
      'span',
      { class: 'comercio__barra', 'data-que': 'compra', 'aria-hidden': 'true' },
      el('i', {}),
    );
    barra.style.setProperty('--n', String(parte));
    const mirar = boton(
      '',
      () => {
        sonar('pestana');
        mirada.socio = de!;
        repintar();
      },
      {
        class: 'comercio__cosa',
        'data-foco': `depende-${que}`,
        'data-riesgo': de ? riesgo : 'nada',
        disabled: de ? undefined : '',
      },
    );
    mirar.append(
      icono(esEnergia(que) ? ICONO_ENERGIA[que] : ICONO_GRUPO[que]),
      el('strong', {}, esEnergia(que) ? t(`${c}.${que}`) : nombreGrupo(que)),
      ...(de
        ? [
            el('span', { class: 'comercio__quien' }, bandera(de), nombrePais(de)),
            el('em', {}, porCiento(parte)),
            barra,
            el('small', {}, t(`${c}.riesgo.${riesgo}`)),
          ]
        : [el('small', {}, t(`${c}.nada`))]),
    );
    return el('li', { 'data-que': que }, mirar);
  };
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'depende' },
    titulo(t(`${c}.titulo`)),
    nota(t(`${c}.nota`)),
    el('ul', { class: 'comercio__cosas' }, ...dependenciasDe(partida, pais).map(una)),
    cliente && socios.vende > 0
      ? nota(
          t(`${c}.clienteTexto`, {
            pais: nombrePais(cliente.pais),
            n: porCiento(cliente.vende / socios.vende),
          }),
        )
      : null,
  );
}
const ICONO_ENERGIA: Readonly<Record<TipoCombustible, NombreIcono>> = {
  petroleo: 'petroleo',
  gas: 'gas',
};

const CUANTOS = [10, 30] as const;
const valorDe = (s: Socio, orden: Orden): number =>
  orden === 'saldo' ? s.vende - s.compra : s[orden];
/** Lo que ha cambiado desde 2010 lo que se vende a un país (tanto por uno). */
function cambioDelSocio({ estado, mundo }: Contexto, socio: string): number {
  const por = porQueCambia(estado, socio, mundo);
  return cambioDe(Object.values(por).reduce((n, x) => n + x, 0));
}
function losSocios(contexto: Contexto, socios: Socios): HTMLElement {
  const { repintar } = contexto;
  const s = `${v}.socios`;
  const { orden, todos } = mirada;
  const socio = contexto.opciones.verSocio ? undefined : mirada.socio;
  const porVentas = [...socios.lista].sort((a, b) => b.vende - a.vende);
  const ordenados = [...socios.lista].sort((a, b) =>
    orden === 'saldo'
      ? Math.abs(valorDe(b, orden)) - Math.abs(valorDe(a, orden))
      : valorDe(b, orden) - valorDe(a, orden),
  );
  const lista = ordenados.slice(0, CUANTOS[todos ? 1 : 0]);
  const mayor = Math.max(1, ...lista.flatMap((x) => [x.vende, x.compra]));
  const primero = porVentas[0];
  const parte = primero ? primero.vende / socios.vende : 0;
  const barra = (n: number, total: number, clase: 'vende' | 'compra'): HTMLElement => {
    const b = el('span', { class: 'comercio__barra', 'data-que': clase }, el('i', {}));
    b.style.setProperty('--n', String(n / mayor));
    return el(
      'td',
      {},
      el(
        'span',
        { class: 'comercio__valor' },
        el('strong', {}, dolares(n)),
        ' ',
        el('small', {}, porCiento(n / Math.max(1, total))),
      ),
      b,
    );
  };
  const fila = (x: Socio): HTMLElement => {
    const cambia = cambioDelSocio(contexto, x.pais);
    const ver = el(
      'button',
      {
        type: 'button',
        class: 'comercio__socio',
        'aria-pressed': String(x.pais === socio),
        'data-foco': `socio-${x.pais}`,
      },
      bandera(x.pais),
      nombrePais(x.pais),
    );
    ver.addEventListener('click', () => {
      sonar('pestana');
      const { verSocio } = contexto.opciones;
      if (mirada.socio === x.pais && !verSocio) delete mirada.socio;
      else mirada.socio = x.pais;
      if (verSocio) verSocio();
      else repintar();
    });
    return el(
      'tr',
      { 'data-pais': x.pais, 'data-elegido': x.pais === socio ? '' : undefined },
      el('th', { scope: 'row' }, ver),
      barra(x.vende, socios.vende, 'vende'),
      barra(x.compra, socios.compra, 'compra'),
      orden === 'saldo'
        ? el('td', { 'data-tono': tonoDe(x.vende - x.compra) }, conSignoDinero(x.vende - x.compra))
        : el('td', { 'data-tono': tonoDelCambio(cambia) }, cambio(cambia)),
    );
  };
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'socios' },
    titulo(t(`${s}.titulo`)),
    ...(primero
      ? [
          el(
            'p',
            {
              class: 'gob__nota comercio__depende',
              'data-tono': parte >= config.depende ? 'mal' : undefined,
            },
            ...(parte >= config.depende ? [icono('advertencia')] : []),
            t(`${s}.${parte >= config.depende ? 'depende' : 'reparte'}`, {
              n: porCiento(parte),
              pais: nombrePais(primero.pais),
            }),
          ),
        ]
      : []),
    nota(t(`${s}.nota`)),
    el(
      'div',
      { class: 'comercio__orden', role: 'group', 'aria-label': t(`${s}.ver`) },
      el('span', {}, t(`${s}.ver`)),
      ...ORDENES.map((o) =>
        boton(
          t(`${s}.orden.${o}`),
          () => {
            sonar('pestana');
            mirada.orden = o;
            repintar();
          },
          {
            class: 'industria__candidato',
            'aria-pressed': String(o === orden),
            'data-foco': `orden-${o}`,
          },
        ),
      ),
    ),
    el(
      'table',
      { class: 'inversores__tabla comercio__tabla' },
      el(
        'thead',
        {},
        el(
          'tr',
          {},
          ...(['pais', 'vende', 'compra', orden === 'saldo' ? 'saldo' : 'cambio'] as const).map(
            (c) => el('th', { scope: 'col' }, t(`${s}.${c}`)),
          ),
        ),
      ),
      el('tbody', {}, ...lista.map(fila)),
    ),
    el(
      'div',
      { class: 'gob__acciones' },
      boton(
        t(`${s}.${todos ? 'menos' : 'mas'}`),
        () => {
          sonar('pestana');
          mirada.todos = !todos;
          repintar();
        },
        { 'data-foco': 'socios-mas' },
      ),
      ...verMapa(contexto),
    ),
  );
}
const verMapa = ({ opciones }: Contexto, socio?: string): HTMLElement[] =>
  opciones.verEnElMapa
    ? [
        boton(t(`${v}.detalle.mapa`), () => opciones.verEnElMapa!(socio), {
          'data-foco': `mapa-${socio ?? 'todos'}`,
        }),
      ]
    : [];

// ── Un país ──

function elDetalle(contexto: Contexto, socios: Socios, cual: string | undefined): HTMLElement[] {
  const { opciones, partida, pais, estado, mundo } = contexto;
  const suyo = socios.lista.find((x) => x.pais === cual);
  if (!suyo) return [];
  const d = `${v}.detalle`;
  const con = suyo.pais;
  const porque = porQueCambia(estado, con, mundo);
  const motivos = (['compra', 'lazos', 'embajada', 'contratos', 'aranceles', 'rivales'] as const)
    .map((m) => [m, cambioDe(porque[m])] as const)
    .filter(([, n]) => Math.abs(n) >= 0.0005);
  const sectores = (de: string, a: string, dinero: number, que: 'vende' | 'compra') => {
    const lista = loQueSeVendeA(partida, de, a).slice(0, 7);
    const mayor = lista[0]?.parte ?? 1;
    return el(
      'ul',
      { class: 'comercio__sectores', 'data-que': que },
      ...lista.map(({ que: cosa, parte }) => {
        const b = el('span', { class: 'comercio__barra', 'data-que': que }, el('i', {}));
        b.style.setProperty('--n', String(parte / mayor));
        return el(
          'li',
          { 'data-que': cosa },
          icono(iconoDeLoVendido(cosa)),
          el('span', {}, nombreDeLoVendido(cosa)),
          el('strong', {}, dolares(parte * dinero)),
          b,
        );
      }),
    );
  };
  return [
    el(
      'section',
      { class: 'banco__panel comercio__detalle', 'data-parte': 'detalle', 'data-pais': con },
      el(
        'div',
        { class: 'comercio__cabeza' },
        bandera(con),
        titulo(t(`${d}.titulo`, { pais: nombrePais(con) })),
      ),
      nota(
        t(`${d}.suParte`, {
          vende: conDecimal(suyo.vende / socios.vende),
          compra: conDecimal(suyo.compra / socios.compra),
        }),
      ),
      el(
        'div',
        { class: 'comercio__dos' },
        el('div', {}, el('h5', {}, t(`${d}.seVende`)), sectores(pais, con, suyo.vende, 'vende')),
        el('div', {}, el('h5', {}, t(`${d}.seCompra`)), sectores(con, pais, suyo.compra, 'compra')),
      ),
      el('h5', {}, t(`${d}.porque`)),
      ...(motivos.length
        ? [
            el(
              'ul',
              { class: 'comercio__motivos' },
              ...motivos.map(([m, n]) =>
                el(
                  'li',
                  { 'data-motivo': m, title: t(`${d}.motivosAyuda.${m}`) },
                  el('span', {}, t(`${d}.motivos.${m}`)),
                  el('strong', { 'data-tono': tonoDelCambio(n) }, cambio(n)),
                  el('small', {}, t(`${d}.motivosAyuda.${m}`)),
                ),
              ),
            ),
          ]
        : [nota(t(`${d}.igual`))]),
      el(
        'div',
        { class: 'gob__acciones' },
        ...(opciones.irAMercados
          ? [
              boton(
                t(`${d}.mision`),
                () => {
                  mirada.con = con;
                  opciones.irAMercados!();
                },
                { 'data-foco': 'detalle-mision' },
              ),
            ]
          : []),
        ...(opciones.irAContratos
          ? [
              boton(
                t(`${d}.contrato`),
                () => {
                  mirarContrato(contexto.partida, { con, bien: undefined, precio: 0 });
                  opciones.irAContratos!();
                },
                { 'data-foco': 'detalle-contrato' },
              ),
            ]
          : []),
        ...(opciones.irAPolitica && aduanaDe(partida, con) !== aduanaDe(partida, pais)
          ? [
              boton(
                t(`${d}.aranceles`),
                () => {
                  mirarAranceles(contexto.partida, { con, medio: 'contra' });
                  opciones.irAPolitica!();
                },
                { 'data-foco': 'detalle-aranceles' },
              ),
            ]
          : []),
        ...(opciones.irATratados && aduanaDe(partida, con) !== aduanaDe(partida, pais)
          ? [
              boton(
                t(`${d}.tratados`),
                () => {
                  mirarTratados(contexto.partida, { con: aduanaDe(partida, con), sancion: con });
                  opciones.irATratados!();
                },
                { 'data-foco': 'detalle-tratados' },
              ),
            ]
          : []),
        ...verMapa(contexto, con),
      ),
    ),
  ];
}
/** Un tanto por ciento con un decimal si es pequeño: «0,4 %», «12 %». */
const conDecimal = (n: number): string =>
  n < 0.095 ? `${(Math.round(1000 * n) / 10).toLocaleString('es')} %` : porCiento(n);

// ── Lo que se vende y se compra con los años ──

export function laEvolucion({
  estado,
  partida,
}: Pick<Contexto, 'estado' | 'partida'>): HTMLElement[] {
  const { serie = [] } = estado.comercio;
  if (serie.length < 3) return [];
  const e = `${v}.evolucion`;
  const [anio, mes] = partida.fecha.split('-').map(Number) as [number, number];
  const fin = anio + Math.floor((mes - 1) / 3) / 4;
  const puntos = (i: 0 | 1): [number, number][] =>
    serie.map((x, j) => [fin - (serie.length - 1 - j) / 4, 1e6 * x[i]]);
  const vende = puntos(0);
  const cada = serie.length > 32 ? 2 : 1;
  return [
    el(
      'section',
      { class: 'banco__panel', 'data-parte': 'evolucion' },
      titulo(t(`${e}.titulo`)),
      graficoLineas({
        titulo: t(`${e}.titulo`),
        alto: 170,
        series: [
          { nombre: t(`${e}.ventas`), puntos: vende },
          { nombre: t(`${e}.compras`), puntos: puntos(1) },
        ],
        marcasX: vende.map(([x]) => x).filter((x) => x % cada === 0),
        formatoX: (x) => String(Math.floor(x + 0.001)),
        formatoY: dolares,
        desdeCero: false,
      }),
    ),
  ];
}

// ── Las misiones ──

function lasMisiones({ partida, estado }: Contexto): HTMLElement {
  const m = `${v}.mision`;
  const { misiones = [] } = estado.comercio;
  const hoy = Date.parse(partida.fecha);
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'enMarcha' },
    titulo(t(`${m}.enMarcha`), misiones.length || undefined),
    ...(misiones.length ? [] : [nota(t(`${m}.ninguna`))]),
    el(
      'ul',
      { class: 'inversores__lista' },
      ...misiones.map((x) => {
        const [de, a] = [Date.parse(x.desde), Date.parse(x.hasta)];
        const barra = el('div', { class: 'industria__progreso' }, el('i', {}));
        barra.style.setProperty(
          '--avance',
          String(Math.min(1, Math.max(0, (hoy - de) / (a - de)))),
        );
        return el(
          'li',
          { class: 'comercio__marcha', 'data-pais': x.con },
          el(
            'p',
            { class: 'inversores__quien' },
            bandera(x.con),
            ' ',
            el('strong', {}, nombrePais(x.con)),
            ' · ',
            nombreRama(x.rama),
            ' · ',
            t(`${m}.hasta`, { fecha: formatearFechaLarga(x.hasta) }),
          ),
          barra,
        );
      }),
    ),
  );
}
function laMision(contexto: Contexto): HTMLElement {
  const { partida, pais, estado, mundo, repintar, mandar } = contexto;
  const m = `${v}.mision`;
  const buenos = mejoresSectores(partida, pais, estado);
  const rama = mirada.rama ?? buenos[0]!;
  const destinos = mejoresDestinos(partida, pais, rama, 6, mundo);
  const con = mirada.con ?? destinos[0]?.con ?? '';
  const p = preverMision(partida, pais, { con, rama }, mundo);
  const falta = estado.tesoreria < p.coste;
  const candidato = (
    que: string,
    dibujo: HTMLElement | SVGElement,
    texto: string,
    es: boolean,
    alPulsar: () => void,
    aparte?: string,
  ): HTMLElement => {
    const b = boton(
      '',
      () => {
        sonar('pestana');
        alPulsar();
        repintar();
      },
      { class: 'industria__candidato', 'aria-pressed': String(es), 'data-foco': que },
    );
    b.append(dibujo, el('span', {}, texto), ...(aparte ? [el('small', {}, aparte)] : []));
    return b;
  };
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'mision' },
    titulo(t(`${m}.titulo`)),
    nota(t(`${m}.nota`, { n: config.mision.meses, max: config.mision.aLaVez })),
    el(
      'div',
      { class: 'industria__candidatos', role: 'group', 'aria-label': t(`${m}.sector`) },
      el('span', {}, t(`${m}.sector`)),
      ...buenos.map((r) =>
        candidato(`sector-${r}`, icono(ICONO_RAMA[r]), nombreRama(r), r === rama, () => {
          mirada.rama = r;
        }),
      ),
    ),
    desplegable(
      t(`${m}.otroSector`),
      'mision-sector',
      porNombre(RAMAS_QUE_SALEN.map((r): [string, string] => [r, nombreRama(r)])),
      rama,
      (r) => {
        mirada.rama = r as Rama;
        repintar();
      },
    ),
    el(
      'div',
      { class: 'industria__candidatos', role: 'group', 'aria-label': t(`${m}.mejores`) },
      el('span', {}, t(`${m}.mejores`)),
      ...destinos.map((d) =>
        candidato(
          `destino-${d.con}`,
          bandera(d.con),
          nombrePais(d.con),
          d.con === con,
          () => {
            mirada.con = d.con;
          },
          `+${dolares(d.p.vende)} · ${porCiento(d.p.bien)}`,
        ),
      ),
    ),
    desplegable(
      t(`${m}.otros`),
      'mision-pais',
      porNombre(
        Object.keys(partida.paises)
          .filter((id) => id !== pais && conComercio(partida.paises[id]))
          .map((id): [string, string] => [id, nombrePais(id)]),
      ),
      con,
      (id) => {
        mirada.con = id;
        repintar();
      },
    ),
    el(
      'div',
      { class: 'industria__previsto', 'aria-live': 'polite' },
      el(
        'p',
        { class: 'inversores__quien' },
        bandera(con),
        ' ',
        el('strong', {}, nombrePais(con)),
        ' · ',
        nombreRama(rama),
      ),
      cifras(
        cifra(t(`${m}.coste`), dolares(p.coste), 'mal'),
        cifra(t(`${m}.vende`), `+${dolares(p.vende)}`, 'bien'),
      ),
      barraDeResultados({ bien: p.bien, regular: p.medias, mal: 1 - p.bien - p.medias }),
      el('h5', {}, t(`${m}.por`)),
      razones(p),
      p.no || falta
        ? nota(
            t(`${m}.no.${p.no ?? 'dinero'}`, {
              max: config.mision.aLaVez,
              fecha: p.desde ? formatearFechaLarga(p.desde) : '',
            }),
          )
        : boton(
            t(`${m}.enviar`),
            () => {
              sonar('presupuestoAprobado');
              mandar({ mision: { con, rama } });
            },
            { 'data-foco': 'mision-enviar' },
          ),
    ),
  );
}
const porNombre = (lista: [string, string][]): [string, string][] =>
  lista.sort((a, b) => a[1].localeCompare(b[1], 'es'));
/** Lo que sube y lo que baja la probabilidad de que salga bien. */
function razones({ por }: PrevisionMision): HTMLElement {
  return el(
    'ul',
    { class: 'empresas__factores comercio__razones' },
    ...SUERTES.filter((s) => s !== 'base' && Math.abs(por[s]) >= 0.005).map((s) => {
      const barra = el(
        'span',
        { class: 'empresas__barra', 'data-tono': por[s] < 0 ? 'mal' : 'bien' },
        el('i', {}),
      );
      barra.style.setProperty('--n', String(Math.min(1, Math.abs(por[s]) / 0.3)));
      return el(
        'li',
        { 'data-razon': s, 'data-tono': por[s] < 0 ? 'mal' : 'bien' },
        el('span', {}, t(`${v}.mision.razones.${s}`)),
        barra,
        el('strong', {}, conSigno(Math.round(100 * por[s]))),
      );
    }),
  );
}

// ── El seguro ──

function elSeguro(contexto: Contexto): HTMLElement {
  const { partida, estado } = contexto;
  const s = `${v}.seguro`;
  // (Los contratos, las ayudas y los aranceles se cuentan en sus pestañas.)
  const { seguro = 0, cuesta = 0, ayuda = 0, recauda = 0 } = estado.comercio;
  const gasto = (estado.comercio.gasto ?? 0) - cuesta - ayuda + recauda;
  const espera = esperaDelSeguro(estado, partida.fecha);
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'seguro' },
    titulo(t(`${s}.titulo`)),
    nota(t(`${s}.nota`)),
    ...(gasto > 1e5
      ? [nota(t(`${s}.ahora`, { n: dolares(gasto * estado.economia.nivelPrecios) }))]
      : []),
    el(
      'ul',
      { class: 'empresas__salidas comercio__seguros' },
      ...preverSeguro(estado).map((p) => unSeguro(contexto, p, seguro, espera !== null)),
    ),
    ...(espera ? [nota(t(`${s}.espera`, { fecha: formatearFechaLarga(espera) }))] : []),
  );
}
function unSeguro(
  { mandar }: Contexto,
  p: PrevisionSeguro,
  actual: NivelSeguro,
  espera: boolean,
): HTMLElement {
  const s = `${v}.seguro`;
  const es = p.nivel === actual;
  return el(
    'li',
    { 'data-nivel': p.nivel, 'data-elegida': es ? '' : undefined },
    el(
      'div',
      { class: 'recursos__titulo' },
      icono(p.nivel ? 'paraguas' : 'barco'),
      el('strong', {}, t(`${s}.niveles.${p.nivel}`)),
    ),
    cifras(
      cifra(t(`${s}.prima`), dolares(p.prima), p.prima ? 'mal' : undefined),
      cifra(t(`${s}.cubre`), porCiento(p.cubre), p.cubre ? 'bien' : undefined),
    ),
    nota(t(`${s}.si`)),
    cifras(
      cifra(t(`${s}.pierde`), dolares(p.pierde), 'mal'),
      cifra(t(`${s}.paga`), dolares(p.paga), p.paga ? 'mal' : undefined),
    ),
    es
      ? el('span', { class: 'inversores__elegida' }, icono('hecho'), t(`${s}.actual`))
      : boton(
          t(`${s}.${p.nivel ? 'poner' : 'quitar'}`),
          () => {
            sonar('firmaAcuerdo');
            mandar({ seguro: p.nivel });
          },
          { 'data-foco': `seguro-${p.nivel}`, ...(espera ? { disabled: '' } : {}) },
        ),
  );
}

// ── En la ficha de un país ──

/** En la pestaña Economía de su ficha: lo que se comercia con el país propio o, en la del propio, sus mayores clientes. */
export function comercioDeLaFicha(
  partida: Partida,
  pais: string,
  abrir: (socio?: string) => void,
): HTMLElement[] {
  const { paisId } = partida.jugador;
  const socios = sociosDe(partida, paisId);
  const suyo = socios?.lista.find((x) => x.pais === pais);
  const f = `${v}.ficha`;
  if (!socios || (pais !== paisId && !suyo)) return [];
  const fila = (nombre: string, valor: string): HTMLElement =>
    el('div', { class: 'panel-pais__fila' }, el('dt', {}, nombre), el('dd', {}, valor));
  const mayores = [...socios.lista].sort((a, b) => b.vende - a.vende).slice(0, 3);
  return [
    el(
      'h3',
      { class: 'panel-pais__apartado' },
      suyo ? t(`${f}.con`, { pais: nombrePais(paisId) }) : t(`${f}.propio`),
    ),
    el(
      'dl',
      { class: 'panel-pais__datos', 'data-parte': 'comercio' },
      ...(suyo
        ? [
            fila(t(`${f}.leCompra`), dolares(suyo.vende)),
            fila(t(`${f}.leVende`), dolares(suyo.compra)),
          ]
        : mayores.map((x) =>
            fila(nombrePais(x.pais), `${dolares(x.vende)} · ${porCiento(x.vende / socios.vende)}`),
          )),
    ),
    boton(t(`${f}.ver`), () => abrir(suyo?.pais), {
      class: 'boton boton--pequeno panel-pais__comparar',
    }),
  ];
}
