/**
 * La red eléctrica (Fase 46): por dónde va la electricidad de unas regiones a otras, qué líneas van llenas, lo que
 * se compra y se vende a cada vecino, y las líneas nuevas. Es una parte de la pestaña «Energía».
 */
import { icono } from '../av/iconos';
import { enteros } from '../compartido/formato';
import { t } from '../i18n';
import { producirCon, type EstadoConEnergia, type Produccion } from '../sim/energia';
import { porRegiones, resumenDe, zonasDe, type ObraInfra } from '../sim/infraestructuras';
import type { EstadoPais } from '../sim/partida';
import {
  fronterasDeHoy,
  lineasDeHoy,
  pesosDeRegiones,
  TWH,
  type FronteraDeHoy,
  type LineaDeHoy,
} from '../sim/red-electrica';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import { boton, cifra, nota, porCiento, titulo } from './gobierno-piezas';
import { CARGAS, cargaDe } from './luz-mapa';
import { pedirLinea } from './linea-vista';
import { mapaDeRegiones } from './mapa-regiones';
import {
  cantidadInfra,
  ICONO_INFRA,
  nombreEnlace,
  nombreSitio,
  potencia,
  teravatios,
} from './nombres-infraestructuras';
import { nombreZona, type OpcionesObras } from './obras-piezas';
import { pedirObra, tarjetaDeObra } from './obras-vista';
import { laLista, type OpcionesPanorama } from './panorama-infra';

const v = 'juego.energia.red';
type EstadoE = EstadoPais & EstadoConEnergia;

/** La región que se mira y la línea que se prepara. */
let mirada: { partida: string; region?: string; pedido?: { region: string; hasta: string } } = {
  partida: '',
};

const laObra = (estado: EstadoE, a: string, b: string): ObraInfra | undefined =>
  estado.infraestructuras.obras.find(
    (x) =>
      x.tipo === 'lineas' &&
      ((x.region === a && x.hasta === b) || (x.region === b && x.hasta === a)),
  );

export function laRed(
  opciones: OpcionesPanorama,
  estado: EstadoE,
  repintar: () => void,
): HTMLElement[] {
  const { partida } = opciones;
  if (mirada.partida !== partida.id) mirada = { partida: partida.id };
  const hoy = producirCon(estado);
  const zonas = zonasDe(estado);
  const lineas = lineasDeHoy(estado, hoy.red?.reparto ?? null);
  const fronteras = fronterasDeHoy(estado);
  const elegir = (region: string): void => {
    mirada =
      mirada.region === region || region === ''
        ? { partida: partida.id }
        : { partida: partida.id, region };
    repintar();
  };
  const region = zonas.length > 1 ? mirada.region : zonas[0];
  return [
    el(
      'section',
      { class: 'banco__panel', 'aria-label': t(`${v}.titulo`) },
      titulo(t(`${v}.titulo`)),
      cifrasDeLaRed(estado, hoy, lineas),
      ...(zonas.length > 1
        ? [
            elMapa(opciones, estado, hoy, lineas, repintar, elegir),
            el(
              'ul',
              { class: 'luz-leyenda' },
              ...CARGAS.map((c) =>
                el('li', { 'data-carga': c }, el('i', {}), t(`${v}.cargas.${c}`)),
              ),
            ),
            laLista(
              zonas.map((id) => ({ region: id })),
              opciones,
              mirada.region,
              elegir,
            ),
          ]
        : []),
      ...(region === undefined
        ? lasMasLlenas(opciones, estado, lineas, repintar)
        : deUnaRegion(opciones, estado, hoy, lineas, region, repintar)),
    ),
    ...(fronteras.length > 0 ? [losVecinos(opciones, estado, fronteras, repintar)] : []),
    nota(t(`${v}.comoFunciona`)),
    ...(opciones.verEnElMapa
      ? [
          el(
            'div',
            { class: 'gob__acciones' },
            boton(t('juego.obras.panorama.enElMapa'), opciones.verEnElMapa),
          ),
        ]
      : []),
  ];
}

function cifrasDeLaRed(
  estado: EstadoE,
  { red, falta }: Produccion,
  lineas: readonly LineaDeHoy[],
): HTMLElement {
  const hechas = lineas.filter((l) => l.mw > 0);
  const llenas = hechas.filter((l) => cargaDe(l.llena) === 'llena').length;
  const suya = resumenDe(estado, 'lineas');
  return el(
    'ul',
    { class: 'gob__cifras' },
    cifra(t(`${v}.largo`), cantidadInfra('lineas', suya)),
    cifra(
      t('juego.infraestructuras.cifras.estado'),
      t('juego.regiones.sobreCien', { n: Math.round(suya.estado) }),
    ),
    ...(hechas.length > 0
      ? [
          cifra(
            t(`${v}.llenas`),
            t(`${v}.de`, { n: enteros(llenas), total: enteros(hechas.length) }),
            llenas > 0 ? 'mal' : 'bien',
          ),
        ]
      : []),
    ...(red && red.atasco > 0.05 ? [cifra(t(`${v}.atasco`), teravatios(red.atasco), 'mal')] : []),
    ...(red && red.pierde > 0.05 ? [cifra(t(`${v}.pierde`), teravatios(red.pierde), 'mal')] : []),
    ...(red?.falta && falta > 0.01
      ? [cifra(t(`${v}.sinLlegar`), teravatios(red.falta.reduce((n, x) => n + x, 0)), 'mal')]
      : []),
  );
}

/** Lo que produce cada región frente a lo que gasta (1, lo mismo). */
function balance(estado: EstadoE, { red }: Produccion): Record<string, number> {
  const gasta = pesosDeRegiones(estado).map((parte) => (parte * estado.energia.demanda) / TWH);
  return Object.fromEntries(
    zonasDe(estado).map((id, k) => [id, (red?.da[k] ?? 0) / Math.max(1e-6, gasta[k]!)]),
  );
}
function elMapa(
  { lugares: suministro }: OpcionesPanorama,
  estado: EstadoE,
  hoy: Produccion,
  lineas: readonly LineaDeHoy[],
  repintar: () => void,
  alElegir: (region: string) => void,
): HTMLElement {
  const { lugares } = suministro;
  if (!lugares) void suministro.pedir().then(repintar, () => undefined);
  const suyo = balance(estado, hoy);
  const { apagon, demanda } = estado.energia;
  const pesos = pesosDeRegiones(estado);
  // (Las que no reciben lo que gastan y, si hay un apagón, las que están a oscuras.)
  const sinLuz = zonasDe(estado).filter(
    (region, k) =>
      (hoy.red?.falta?.[k] ?? 0) > 0.02 * pesos[k]! * demanda ||
      !!apagon?.regiones.includes(region),
  );
  const mapa =
    lugares &&
    mapaDeRegiones({
      lugares,
      que: 'luz',
      valores: Object.fromEntries(Object.entries(suyo).map(([id, n]) => [id, 100 * n])),
      texto: (n) => t(`${v}.dato`, { n: String(Math.round(n)) }),
      elegida: mirada.region,
      alElegir,
      luz: lineas.map((l) => ({ ...l, obras: !!laObra(estado, l.a, l.b) })),
      sinLuz,
    });
  return mapa?.elemento ?? nota(t('juego.regiones.mapa.cargando'));
}

/** Una barra con lo llena que va, y el tanto por ciento. */
export function laCarga(llena: number): HTMLElement {
  const barra = el('i', {});
  barra.style.setProperty('--parte', String(Math.min(1, llena)));
  return el('span', { class: 'red__carga', 'data-carga': cargaDe(llena) }, barra, porCiento(llena));
}
export const tabla = (columnas: readonly string[], filas: HTMLElement[]): HTMLElement =>
  el(
    'table',
    { class: 'banco__tabla infra__tabla red__tabla' },
    el('thead', {}, el('tr', {}, ...columnas.map((c) => el('th', { scope: 'col' }, c)))),
    el('tbody', {}, ...filas),
  );
/** El botón de una línea: ampliarla, hacerla o ver su obra. */
function suBoton(
  estado: EstadoE,
  region: string,
  hasta: string,
  hay: boolean,
  repintar: () => void,
): HTMLElement {
  const enObras = !!laObra(estado, region, hasta);
  const actual = mirada.pedido?.region === region && mirada.pedido.hasta === hasta;
  const que = enObras ? 'enObras' : hay ? 'ampliar' : 'construir';
  return boton(
    t(`${v}.${que}`),
    () => {
      sonar('pestana');
      if (actual) delete mirada.pedido;
      else mirada = { ...mirada, pedido: { region, hasta } };
      repintar();
    },
    {
      class: 'boton',
      'aria-pressed': String(actual),
      'aria-label': `${t(`${v}.${que}`)}: ${nombreEnlace('lineas', region, hasta)}`,
      'data-foco': `linea-${region}-${hasta}`,
      ...(enObras ? { 'data-obras': '' } : {}),
    },
  );
}
/** El formulario (o la obra) de la línea pulsada, si es de esta parte. */
function loPedido(
  opciones: OpcionesObras,
  estado: EstadoE,
  conPais: boolean,
  repintar: () => void,
): HTMLElement[] {
  const { pedido: cual } = mirada;
  if (!cual || (cual.hasta.length === 3) !== conPais) return [];
  const obra = laObra(estado, cual.region, cual.hasta);
  if (obra) return [tarjetaDeObra(opciones, estado, obra, repintar)];
  return [
    el(
      'h4',
      { class: 'infra__elegida' },
      icono(ICONO_INFRA.lineas),
      nombreEnlace('lineas', cual.region, cual.hasta),
    ),
    ...pedirLinea(opciones, estado, cual, repintar),
  ];
}

function lasMasLlenas(
  opciones: OpcionesPanorama,
  estado: EstadoE,
  lineas: readonly LineaDeHoy[],
  repintar: () => void,
): HTMLElement[] {
  const suyas = lineas
    .filter((l) => l.mw > 0)
    .sort((a, b) => b.llena - a.llena || Math.abs(b.pasa) - Math.abs(a.pasa))
    .slice(0, 6);
  if (suyas.length === 0) return [];
  return [
    el('h4', { class: 'infra__elegida' }, icono(ICONO_INFRA.lineas), t(`${v}.masLlenas`)),
    tabla(
      ['linea', 'cabe', 'pasa', 'carga', 'obra'].map((c) => t(`${v}.columnas.${c}`)),
      suyas.map(({ a, b, mw, pasa, llena }) => {
        const [de, hacia] = pasa < 0 ? [b, a] : [a, b];
        return el(
          'tr',
          {},
          el(
            'th',
            { scope: 'row' },
            `${nombreZona(de, opciones.partida)} → ${nombreZona(hacia, opciones.partida)}`,
          ),
          el('td', {}, potencia(mw)),
          el('td', {}, potencia(Math.abs(pasa))),
          el('td', {}, laCarga(llena)),
          el('td', {}, suBoton(estado, a, b, true, repintar)),
        );
      }),
    ),
    ...loPedido(opciones, estado, false, repintar),
    nota(t(`${v}.elige`)),
  ];
}

/** Lo de una región: lo que produce, lo que gasta y sus líneas. */
function deUnaRegion(
  opciones: OpcionesPanorama,
  estado: EstadoE,
  hoy: Produccion,
  lineas: readonly LineaDeHoy[],
  region: string,
  repintar: () => void,
): HTMLElement[] {
  const k = zonasDe(estado).indexOf(region);
  const gasta = pesosDeRegiones(estado)[k]! * estado.energia.demanda;
  // (Un país de una sola región lo produce todo en ella.)
  const produce =
    (hoy.red?.da[k] ?? 0) * TWH || Object.values(hoy.genera).reduce((n, x) => n + x, 0);
  const falta = hoy.red?.falta?.[k] ?? 0;
  const recibe = gasta - falta - produce;
  const suyas = lineas
    .filter((l) => l.a === region || l.b === region)
    .map((l) => ({
      ...l,
      con: l.a === region ? l.b : l.a,
      entra: l.a === region ? -l.pasa : l.pasa,
    }))
    .sort((x, y) => Number(y.mw > 0) - Number(x.mw > 0) || y.llena - x.llena);
  const infra = porRegiones(estado, 'lineas')[k]!;
  return [
    el(
      'h4',
      { class: 'infra__elegida' },
      icono(ICONO_INFRA.lineas),
      nombreZona(region, opciones.partida),
    ),
    el(
      'ul',
      { class: 'gob__cifras' },
      cifra(t(`${v}.produce`), teravatios(produce)),
      cifra(t(`${v}.gasta`), teravatios(gasta)),
      ...(Math.abs(recibe) > 0.05
        ? [cifra(t(`${v}.${recibe > 0 ? 'recibe' : 'envia'}`), teravatios(Math.abs(recibe)))]
        : []),
      ...(falta > 0.005 ? [cifra(t('juego.energia.falta'), teravatios(falta), 'mal')] : []),
      cifra(
        t(`${v}.estadoLineas`),
        t('juego.regiones.sobreCien', { n: Math.round(infra.estado) }),
        infra.estado < 45 ? 'mal' : undefined,
      ),
    ),
    ...(suyas.length > 0
      ? [
          tabla(
            ['con', 'cabe', 'pasa', 'carga', 'obra'].map((c) => t(`${v}.columnas.${c}`)),
            suyas.map(({ con, km, mar, mw, entra, llena }) =>
              el(
                'tr',
                { 'data-vecina': con },
                el(
                  'th',
                  { scope: 'row' },
                  nombreZona(con, opciones.partida),
                  el('small', {}, t(`${v}.${mar ? 'porMar' : 'km'}`, { n: enteros(km) })),
                ),
                el('td', {}, mw > 0 ? potencia(mw) : '–'),
                el(
                  'td',
                  {},
                  mw > 0 && Math.abs(entra) >= 0.05
                    ? t(`${v}.${entra > 0 ? 'entran' : 'salen'}`, { n: potencia(Math.abs(entra)) })
                    : '–',
                ),
                el('td', {}, mw > 0 ? laCarga(llena) : '–'),
                el('td', {}, suBoton(estado, region, con, mw > 0, repintar)),
              ),
            ),
          ),
          ...loPedido(opciones, estado, false, repintar),
        ]
      : [nota(t(`${v}.${zonasDe(estado).length > 1 ? 'aislada' : 'sinRegiones'}`))]),
    ...(infra.obra?.clase === 'reparar'
      ? [tarjetaDeObra(opciones, estado, infra.obra, repintar)]
      : infra.estado < 70
        ? pedirObra(opciones, estado, 'lineas', infra, repintar)
        : []),
  ];
}

/** Lo que se compra y se vende a cada país, y la línea que los une. */
function losVecinos(
  opciones: OpcionesPanorama,
  estado: EstadoE,
  fronteras: readonly FronteraDeHoy[],
  repintar: () => void,
): HTMLElement {
  const suma = fronteras.reduce((n, f) => n + f.twh, 0);
  return el(
    'section',
    { class: 'banco__panel', 'aria-label': t(`${v}.vecinos`) },
    titulo(t(`${v}.vecinos`)),
    el(
      'ul',
      { class: 'gob__cifras' },
      cifra(t(`${v}.saldo.${suma >= 0 ? 'compra' : 'vende'}`), teravatios(Math.abs(suma))),
      cifra(t(`${v}.capacidad`), potencia(fronteras.reduce((n, f) => n + f.mw, 0))),
    ),
    tabla(
      ['pais', 'cabe', 'intercambio', 'carga', 'obra'].map((c) => t(`${v}.columnas.${c}`)),
      [...fronteras]
        .sort((a, b) => Number(b.mw > 0) - Number(a.mw > 0) || b.mw - a.mw || a.km - b.km)
        .map(({ otro, region, km, mw, twh, llena }) =>
          el(
            'tr',
            { 'data-vecina': otro },
            el(
              'th',
              { scope: 'row' },
              nombreSitio(otro),
              el(
                'small',
                {},
                zonasDe(estado).length > 1
                  ? t(`${v}.desde`, {
                      region: nombreZona(region, opciones.partida),
                      n: enteros(km),
                    })
                  : t(`${v}.km`, { n: enteros(km) }),
              ),
            ),
            el('td', {}, mw > 0 ? potencia(mw) : '–'),
            el(
              'td',
              {},
              Math.abs(twh) < 0.05
                ? '–'
                : t(`${v}.${twh > 0 ? 'compras' : 'ventas'}`, { n: teravatios(Math.abs(twh)) }),
            ),
            el('td', {}, mw > 0 ? laCarga(llena) : '–'),
            el('td', {}, suBoton(estado, region, otro, mw > 0, repintar)),
          ),
        ),
    ),
    ...loPedido(opciones, estado, true, repintar),
    nota(t(`${v}.notaVecinos`)),
  );
}
