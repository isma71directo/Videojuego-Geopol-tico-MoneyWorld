/**
 * Economía › Indicadores (tarea f26-t3): los seis indicadores del país mes a mes (PIB, paro,
 * inflación, tipos de interés, deuda y saldo), con su cifra de ahora y lo que ha cambiado en un
 * año, solos o al lado de los de otro país. Con otro país, el PIB se ve como índice y la deuda y el
 * saldo en % de los ingresos del Estado, para que no cuente el tamaño de cada uno. Cada gráfico se
 * amplía con un clic.
 */
import { urlBandera } from '../av/banderas';
import { icono, type NombreIcono } from '../av/iconos';
import {
  dineroConSigno,
  dolares,
  porcentaje,
  puntosConSigno,
  textoTipo,
} from '../compartido/formato';
import { t } from '../i18n';
import {
  ahorroNacional,
  crecimientoPotencial,
  pibNominal,
  SECTORES,
  type EconomiaPais,
} from '../sim/economia';
import {
  cambioEnUnAnio,
  historialDe,
  INDICADORES,
  type Indicador,
  type SerieMensual,
} from '../sim/historial';
import type { Partida } from '../sim/partida';
import { barraDePartes, graficoLineas } from './componentes/graficos';
import { COLORES_SERIES } from './componentes/escalas';
import { conInformacion } from './componentes/info';
import { sonar } from './componentes/sonidos';
import { el, type Hijo } from './dom';
import { ICONO_SECTOR, textoMes } from './economia-en-vivo';
import { nombrePais } from './hechos-vista';
import './estilos/indicadores.css';

export interface OpcionesIndicadores {
  partida: Partida;
}

/** Los años que se ven; null, todos. */
export const PERIODOS = { uno: 12, cinco: 60, todo: null } as const;
export type Periodo = keyof typeof PERIODOS;

/** Lo elegido, que se conserva al cerrar y volver a abrir la ventana. */
const elegido: { otro: string | null; periodo: Periodo; ampliado: Indicador | null } = {
  otro: null,
  periodo: 'todo',
  ampliado: null,
};

interface Vista {
  elemento: HTMLElement;
  pintar: (motivo: 'mes' | 'eleccion') => void;
}
const vistas = new Set<Vista>();
function repintar(motivo: 'mes' | 'eleccion'): void {
  for (const vista of vistas) {
    if (vista.elemento.isConnected) vista.pintar(motivo);
    else vistas.delete(vista);
  }
}
/** Pone al día la pestaña si está a la vista (cada mes de la partida). */
export const refrescarIndicadores = (): void => repintar('mes');

/** Elige el país con el que se compara (también desde la ficha de un país); null, ninguno. */
export function compararCon(pais: string | null): void {
  elegido.otro = pais;
  repintar('eleccion');
}

const ICONO: Record<Indicador, NombreIcono> = {
  pib: 'pib',
  paro: 'paro',
  inflacion: 'inflacion',
  tipos: 'banco',
  deuda: 'deuda',
  saldo: 'presupuesto',
};

/** 1: mejor cuanto más alto; −1: cuanto más bajo; 0: depende. */
const MEJOR: Record<Indicador, -1 | 0 | 1> = {
  pib: 1,
  paro: -1,
  inflacion: -1,
  tipos: 0,
  deuda: -1,
  saldo: 1,
};

/** La cifra de un indicador, tal cual o para comparar. */
function texto(indicador: Indicador, valor: number, comparable: boolean): string {
  switch (indicador) {
    case 'pib':
      return comparable ? valor.toFixed(1).replace('.', ',') : dolares(valor);
    case 'deuda':
    case 'saldo':
      return comparable ? porcentaje(valor) : dineroConSigno(valor);
    case 'tipos':
      return textoTipo(valor);
    default:
      return porcentaje(valor);
  }
}

/** Lo que ha cambiado en un año, con su signo y si es bueno: «+2,1 %», «−0,4 puntos». */
function cambio(
  indicador: Indicador,
  serie: SerieMensual | null,
  comparable: boolean,
): { texto: string; tono: 'bien' | 'mal' | 'neutro' } | null {
  const par = serie && cambioEnUnAnio(serie);
  if (!par) return null;
  const enDinero = !comparable && (indicador === 'deuda' || indicador === 'saldo');
  const diferencia =
    indicador === 'pib' ? (par.ahora / par.antes - 1) * 100 : par.ahora - par.antes;
  const minimo = enDinero ? 5e5 : 0.05;
  const sentido = Math.abs(diferencia) < minimo ? 0 : Math.sign(diferencia);
  const signo = diferencia > 0 ? '+' : '';
  return {
    texto:
      sentido === 0
        ? t('juego.indicadores.igual')
        : enDinero
          ? signo + dineroConSigno(diferencia)
          : indicador === 'pib'
            ? signo + porcentaje(diferencia)
            : t('juego.indicadores.puntos', {
                n:
                  indicador === 'tipos'
                    ? signo + textoTipo(diferencia).replace(' %', '').replace('-', '−')
                    : puntosConSigno(diferencia),
              }),
    tono:
      sentido * MEJOR[indicador] === 0 ? 'neutro' : sentido === MEJOR[indicador] ? 'bien' : 'mal',
  };
}

/** Los meses con etiqueta en el eje: unos pocos, y en enero si se ven varios años. */
export function marcasDelPeriodo(desde: number, hasta: number, cuantas = 4): number[] {
  const paso = [1, 2, 3, 6, 12, 24, 36, 60, 120].find((p) => (hasta - desde) / p <= cuantas) ?? 240;
  const marcas: number[] = [];
  for (let mes = Math.ceil(desde / paso) * paso; mes <= hasta; mes += paso) marcas.push(mes);
  return marcas;
}

/** Los puntos de un gráfico en el periodo elegido (el PIB, en miles de millones). */
function puntosDe(
  { desde, valores }: SerieMensual,
  primero: number,
  escala: number,
): (readonly [number, number])[] {
  return valores
    .map((valor, i) => [desde + i, valor / escala] as const)
    .filter(([mes]) => mes >= primero);
}

/** Una línea con la cifra de un país: su color, su bandera, el dato y lo que ha cambiado. */
function cifra(
  indicador: Indicador,
  pais: string,
  serie: SerieMensual | null,
  comparable: boolean,
  color: number,
): HTMLElement {
  const muestra = el('span', { class: 'indicador__color', 'aria-hidden': 'true' });
  muestra.style.background = COLORES_SERIES[color]!;
  const variacion = cambio(indicador, serie, comparable);
  return el(
    'p',
    { class: 'indicador__cifra', 'data-pais': pais },
    comparable ? muestra : null,
    comparable
      ? el('img', { src: urlBandera(pais), alt: nombrePais(pais), width: 18, height: 13 })
      : null,
    el('strong', {}, serie ? texto(indicador, serie.valores.at(-1)!, comparable) : '—'),
    variacion
      ? el(
          'span',
          { 'data-tono': variacion.tono, title: t('juego.indicadores.enUnAnio') },
          variacion.texto,
        )
      : null,
  );
}

function tarjeta(
  partida: Partida,
  indicador: Indicador,
  otro: string | null,
  motivo: 'mes' | 'eleccion',
): HTMLElement {
  const propio = partida.jugador.paisId;
  const comparable = otro !== null;
  const ampliado = elegido.ampliado === indicador;
  const medida = comparable ? 'comparable' : 'propia';
  const series = [propio, ...(otro ? [otro] : [])].map((pais) => ({
    pais,
    serie: historialDe(partida, pais, indicador, medida),
  }));
  const nombre = t(`juego.indicadores.nombres.${indicador}`);
  const unidad = t(`juego.indicadores.unidades.${medida}.${indicador}`);

  const meses = partida.paises[propio]!.economia!.meses;
  const periodo = PERIODOS[elegido.periodo];
  const primero = periodo === null ? 0 : Math.max(0, meses - periodo);
  const enMiles = !comparable && ['pib', 'deuda', 'saldo'].includes(indicador);
  const lineas = series.flatMap(({ pais, serie }) => {
    const puntos = serie ? puntosDe(serie, primero, enMiles ? 1e9 : 1) : [];
    return puntos.length > 0 ? [{ nombre: nombrePais(pais), puntos }] : [];
  });
  const grande = window.innerWidth >= 1600;
  const grafico =
    lineas.length > 0
      ? graficoLineas({
          titulo: unidad,
          series: lineas,
          ancho: ampliado ? (grande ? 660 : 420) : grande ? 312 : 196,
          alto: ampliado ? 230 : grande ? 128 : 112,
          desdeCero: false,
          // (Sin exagerar los cambios de una décima.)
          aireMinimo: enMiles || indicador === 'pib' ? 0 : 0.4,
          etiquetas: ampliado && comparable,
          animado: motivo === 'eleccion',
          latido: motivo === 'mes',
          formatoX: textoMes,
          marcasX: marcasDelPeriodo(primero, meses, ampliado ? 5 : grande ? 3 : 2),
          formatoY: (v) => texto(indicador, enMiles ? v * 1e9 : v, comparable),
          nombreX: t('juego.economia.mes'),
        })
      : el('p', { class: 'economia__vacio' }, t('juego.economia.sinDatos'));

  const boton = el(
    'button',
    {
      type: 'button',
      class: 'indicador__nombre',
      'aria-expanded': String(ampliado),
      title: t(ampliado ? 'juego.indicadores.reducir' : 'juego.indicadores.ampliar'),
    },
    icono(ICONO[indicador]),
    el('span', {}, nombre),
    icono(ampliado ? 'reducir' : 'ampliar'),
  );
  boton.addEventListener('click', () => {
    sonar('pestana');
    elegido.ampliado = ampliado ? null : indicador;
    repintar('eleccion');
  });
  return el(
    'article',
    { class: 'indicador', 'data-indicador': indicador, 'data-ampliado': String(ampliado) },
    boton,
    el('p', { class: 'indicador__unidad' }, unidad),
    ...series.map(({ pais, serie }, i) => cifra(indicador, pais, serie, comparable, i)),
    grafico,
  );
}

/** El resto de los datos, en una tabla de una o dos columnas. */
const DETALLE: readonly [string, (e: EconomiaPais) => string, string][] = [
  ['pibNominal', (e) => dolares(pibNominal(e)), 'pibNominalAyuda'],
  ['potencial', (e) => porcentaje(crecimientoPotencial(e) * 100), 'potencialAyuda'],
  ['confianzaConsumidores', (e) => String(Math.round(e.confianzaConsumidores)), 'confianzaAyuda'],
  ['confianzaEmpresas', (e) => String(Math.round(e.confianzaEmpresas)), 'confianzaAyuda'],
  ['consumo', (e) => porcentaje(e.demanda.consumo * 100), 'consumoAyuda'],
  ['inversion', (e) => porcentaje(e.demanda.inversion * 100), 'inversionAyuda'],
  ['ahorro', (e) => porcentaje(ahorroNacional(e) * 100), 'ahorroAyuda'],
];

function detalle(paises: readonly { id: string; economia: EconomiaPais }[]): HTMLElement {
  return el(
    'table',
    { class: 'indicadores__detalle' },
    paises.length > 1
      ? el(
          'thead',
          {},
          el(
            'tr',
            {},
            el('td', {}),
            ...paises.map(({ id }) => el('th', { scope: 'col' }, nombrePais(id))),
          ),
        )
      : null,
    el(
      'tbody',
      {},
      ...DETALLE.map(([clave, valor, ayuda]) => {
        const nombre = t(`juego.economia.${clave}`);
        const titulo = el('th', { scope: 'row', tabindex: 0 }, nombre);
        conInformacion(titulo, () => [
          el('strong', {}, nombre),
          el('br'),
          t(`juego.economia.${ayuda}`),
        ]);
        return el('tr', {}, titulo, ...paises.map(({ economia }) => el('td', {}, valor(economia))));
      }),
    ),
  );
}

const sectores = (economia: EconomiaPais, titulo: string): HTMLElement =>
  barraDePartes({
    titulo,
    partes: SECTORES.map((sector, color) => ({
      etiqueta: t(`juego.economia.sectores.${sector}`),
      valor: (economia.sectores[sector].valor / economia.pib) * 100,
      color,
      icono: ICONO_SECTOR[sector],
    })),
    formato: (v) => porcentaje(v),
  });

/** La pestaña entera: los mandos (que no se rehacen) y, debajo, los gráficos y el detalle. */
export function vistaIndicadores({ partida }: OpcionesIndicadores): HTMLElement {
  const propio = partida.jugador.paisId;
  const otros = Object.keys(partida.paises)
    .filter((id) => id !== propio && partida.paises[id]!.economia)
    .map((id) => ({ id, nombre: nombrePais(id) }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  if (elegido.otro && !otros.some(({ id }) => id === elegido.otro)) elegido.otro = null;

  const selector = el(
    'select',
    { class: 'indicadores__pais', 'aria-label': t('juego.indicadores.comparar') },
    el('option', { value: '' }, t('juego.indicadores.sinComparar')),
    ...otros.map(({ id, nombre }) => el('option', { value: id }, nombre)),
  );
  selector.addEventListener('change', () => {
    sonar('pestana');
    compararCon(selector.value || null);
  });
  const periodos = (Object.keys(PERIODOS) as Periodo[]).map((id) => {
    const boton = el(
      'button',
      { type: 'button', 'data-periodo': id },
      t(`juego.indicadores.periodos.${id}`),
    );
    boton.addEventListener('click', () => {
      sonar('pestana');
      elegido.periodo = id;
      repintar('eleccion');
    });
    return boton;
  });
  const cuerpo = el('div', { class: 'indicadores__cuerpo' });
  const elemento = el(
    'section',
    { class: 'indicadores', 'aria-label': t('juego.indicadores.titulo') },
    el(
      'div',
      { class: 'indicadores__mandos' },
      selector,
      el(
        'div',
        {
          class: 'indicadores__periodos',
          role: 'group',
          'aria-label': t('juego.indicadores.periodo'),
        },
        ...periodos,
      ),
    ),
    cuerpo,
  );

  const pintar = (motivo: 'mes' | 'eleccion'): void => {
    selector.value = elegido.otro ?? '';
    for (const boton of periodos) {
      boton.setAttribute('aria-pressed', String(boton.dataset.periodo === elegido.periodo));
    }
    const economia = partida.paises[propio]?.economia;
    if (!economia) {
      cuerpo.replaceChildren(el('p', { class: 'economia__vacio' }, t('juego.economia.sinDatos')));
      return;
    }
    // (Un mes nuevo no cierra la tabla que se está leyendo ni quita el foco.)
    const enTabla = motivo === 'mes' && !!cuerpo.querySelector('[aria-pressed="true"]');
    const conFoco = cuerpo.contains(document.activeElement)
      ? document.activeElement!.closest<HTMLElement>('[data-indicador]')?.dataset.indicador
      : undefined;
    const paises = [propio, ...(elegido.otro ? [elegido.otro] : [])].map((id) => ({
      id,
      economia: partida.paises[id]!.economia!,
    }));
    const hijos: Hijo[] = [
      el(
        'div',
        { class: 'indicadores__rejilla' },
        ...INDICADORES.map((id) => tarjeta(partida, id, elegido.otro, motivo)),
      ),
      economia.meses < 2
        ? el('p', { class: 'indicadores__nota' }, t('juego.indicadores.empieza'))
        : null,
      el('h3', { class: 'panel-pais__apartado' }, t('juego.indicadores.detalle')),
      detalle(paises),
      ...paises.map((p) =>
        sectores(
          p.economia,
          paises.length > 1
            ? t('juego.indicadores.sectoresDe', { pais: nombrePais(p.id) })
            : t('juego.economia.sectoresTitulo'),
        ),
      ),
    ];
    cuerpo.replaceChildren(...(hijos.filter(Boolean) as Node[]));
    if (enTabla) {
      cuerpo.querySelector<HTMLElement>('[data-ampliado="true"] .grafico__alternar')?.click();
    }
    if (conFoco) {
      cuerpo
        .querySelector<HTMLElement>(`[data-indicador="${conFoco}"] .indicador__nombre`)
        ?.focus({ preventScroll: true });
    }
  };
  pintar('eleccion');
  vistas.add({ elemento, pintar });
  return elemento;
}
