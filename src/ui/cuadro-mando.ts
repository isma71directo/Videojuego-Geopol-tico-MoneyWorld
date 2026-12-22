/**
 * El cuadro de mando del país (tareas f22-t1 y f22-t2): sus cifras clave, con cómo van, para la
 * barra superior y para el lateral del despacho; y, en el lateral, lo que está pendiente y los
 * accesos a lo que más se usa.
 */
import { icono, type NombreIcono } from '../av/iconos';
import { formatearFecha } from '../compartido/fechas';
import { dineroConSigno, dolares, enteros, porcentaje } from '../compartido/formato';
import { t } from '../i18n';
import type { EconomiaPais } from '../sim/economia';
import { saldo, type CambioProgramado, type PresupuestoPais } from '../sim/presupuesto';
import { describirCambio } from './cambios-presupuesto';
import { minigrafico } from './componentes/graficos';
import { el } from './dom';
import { crecimientoVisible } from './economia-en-vivo';
import { pibNominalPorMes } from './presupuesto-en-vivo';
import { nombreElemento, tituloPestana } from './secciones';

export const INDICADORES = [
  'crecimiento',
  'paro',
  'precios',
  'saldo',
  'deuda',
  'tesoreria',
  'popularidad',
] as const;
export type IdIndicador = (typeof INDICADORES)[number];

export type Tendencia = 'sube' | 'baja' | 'igual';

export interface Indicador {
  id: IdIndicador;
  icono: NombreIcono;
  /** El valor, ya escrito. */
  valor: string;
  /** Cómo va en los últimos meses. */
  tendencia: Tendencia;
  /** Si eso es bueno, malo o ni una cosa ni la otra. */
  tono: 'bien' | 'mal' | 'neutro';
  /** Sus valores de los últimos meses, para el minigráfico. */
  serie: readonly number[];
}

export interface DatosCuadro {
  economia: EconomiaPais | null;
  presupuesto: PresupuestoPais | null;
  tesoreria: number;
  popularidad: number;
}

const ICONO: Record<IdIndicador, NombreIcono> = {
  crecimiento: 'crecimiento',
  paro: 'paro',
  precios: 'inflacion',
  saldo: 'presupuesto',
  deuda: 'deuda',
  tesoreria: 'hacienda',
  popularidad: 'popularidad',
};
/** Los que mejoran al bajar. */
const MEJOR_BAJO: ReadonlySet<IdIndicador> = new Set(['paro', 'precios', 'deuda']);
/** Con cuántos meses atrás se compara. */
const MESES_ATRAS = 3;
/** Los meses del minigráfico. */
const MESES_GRAFICO = 24;

/** Cómo ha cambiado una serie en los últimos meses; por debajo de `minimo`, igual. */
export function tendenciaDe(serie: readonly number[], minimo: number): Tendencia {
  const ahora = serie.at(-1);
  const antes = serie.at(-1 - Math.min(MESES_ATRAS, serie.length - 1));
  if (ahora === undefined || antes === undefined || Math.abs(ahora - antes) < minimo) {
    return 'igual';
  }
  return ahora > antes ? 'sube' : 'baja';
}

/** Las cifras clave del país; las que no se saben (sin economía), no salen. */
export function indicadoresDe(datos: DatosCuadro): Indicador[] {
  const { economia, presupuesto } = datos;
  const lista: Indicador[] = [];
  const poner = (
    id: IdIndicador,
    valor: string,
    serie: readonly number[],
    minimo: number,
  ): void => {
    const tendencia = tendenciaDe(serie, minimo);
    const mejora = tendencia === (MEJOR_BAJO.has(id) ? 'baja' : 'sube');
    lista.push({
      id,
      icono: ICONO[id],
      valor,
      tendencia,
      tono: tendencia === 'igual' ? 'neutro' : mejora ? 'bien' : 'mal',
      serie: serie.slice(-MESES_GRAFICO),
    });
  };
  if (economia) {
    const interanual = economia.serie.flatMap((pib, i) =>
      i >= 12 ? [(pib / economia.serie[i - 12]! - 1) * 100] : [],
    );
    // (El primer mes de la partida aún no hay con qué comparar.)
    const valor = crecimientoVisible(economia)?.valor ?? null;
    poner(
      'crecimiento',
      valor === null ? '—' : `${valor > 0 ? '+' : ''}${porcentaje(valor * 100)}`,
      interanual.length > 1 ? interanual : economia.serie,
      interanual.length > 1 ? 0.1 : economia.pib * 0.001,
    );
    poner('paro', porcentaje(economia.paro * 100), economia.serieParo, 0.001);
    poner('precios', porcentaje(economia.inflacion * 100), economia.serieInflacion, 0.001);
  }
  if (economia && presupuesto) {
    const nominal = pibNominalPorMes(economia, presupuesto.serie.deuda.length);
    const enDinero = (parte: readonly number[]): number[] =>
      parte.map((p, i) => (p / 100) * (nominal[i] ?? nominal.at(-1)!));
    const { ingresos, gastos, deuda } = presupuesto.serie;
    const saldos = enDinero(ingresos.map((ingreso, i) => ingreso - gastos[i]!));
    const aviso = Math.abs(nominal.at(-1) ?? 0) * 0.001;
    poner('saldo', dineroConSigno(saldo(presupuesto)), saldos, aviso);
    poner('deuda', dolares(presupuesto.deuda), enDinero(deuda), aviso);
  }
  poner('tesoreria', dolares(datos.tesoreria), [datos.tesoreria], 1);
  poner('popularidad', `${enteros(Math.round(datos.popularidad))} %`, [datos.popularidad], 1);
  return lista;
}

/** La flecha de cómo va un indicador, con su texto para quien no la ve. */
export function flecha(indicador: Pick<Indicador, 'tendencia' | 'tono'>): HTMLElement {
  const { tendencia, tono } = indicador;
  return el(
    'span',
    { class: 'flecha', 'data-tono': tono, title: t(`juego.despacho.tendencias.${tendencia}`) },
    el(
      'span',
      { 'aria-hidden': 'true' },
      tendencia === 'igual' ? '■' : tendencia === 'sube' ? '▲' : '▼',
    ),
    el('span', { class: 'oculto-visual' }, t(`juego.despacho.tendencias.${tendencia}`)),
  );
}

/** El panel de cifras del lateral. */
export function panelIndicadores(datos: DatosCuadro): HTMLElement {
  return el(
    'section',
    { class: 'mando' },
    el('h3', { class: 'mando__titulo' }, t('juego.despacho.pais')),
    el(
      'dl',
      { class: 'mando__lista' },
      ...indicadoresDe(datos).map((indicador) =>
        el(
          'div',
          { class: 'mando__fila', 'data-indicador': indicador.id },
          el('dt', {}, icono(indicador.icono), t(`juego.despacho.indicadores.${indicador.id}`)),
          el(
            'dd',
            {},
            indicador.serie.length > 2
              ? minigrafico(indicador.serie, {
                  etiqueta: t(`juego.despacho.indicadores.${indicador.id}`),
                  ancho: 44,
                  alto: 16,
                })
              : null,
            el('strong', {}, indicador.valor),
            flecha(indicador),
          ),
        ),
      ),
    ),
  );
}

/** Cuántos cambios pendientes caben en el lateral. */
const PENDIENTES_A_LA_VISTA = 6;

/** Algo decidido que no es del presupuesto (p. ej., el tipo de interés, tarea f26-t2). */
export interface DecisionPendiente {
  desde: string;
  texto: string;
}

/** Lo que está decidido y aún no vale, con su día. */
export function panelPendientes(
  pendientes: readonly CambioProgramado[],
  otras: readonly DecisionPendiente[] = [],
): HTMLElement {
  const orden = [
    ...pendientes.map(({ cambio, desde }) => ({ desde, texto: describirCambio(cambio) })),
    ...otras,
  ].sort((a, b) => a.desde.localeCompare(b.desde));
  const resto = orden.length - PENDIENTES_A_LA_VISTA;
  return el(
    'section',
    { class: 'mando' },
    el(
      'h3',
      { class: 'mando__titulo' },
      t('juego.despacho.pendientes'),
      orden.length > 0 ? el('span', { class: 'mando__cuenta' }, orden.length) : null,
    ),
    orden.length === 0
      ? el('p', { class: 'mando__vacio' }, t('juego.despacho.sinPendientes'))
      : el(
          'ul',
          { class: 'mando__pendientes' },
          ...orden
            .slice(0, PENDIENTES_A_LA_VISTA)
            .map(({ texto, desde }) =>
              el(
                'li',
                {},
                el('time', { datetime: desde }, formatearFecha(desde)),
                el('span', {}, texto),
              ),
            ),
        ),
    resto > 0
      ? el('p', { class: 'mando__vacio' }, t('juego.despacho.masPendientes', { n: resto }))
      : null,
  );
}

/** Los accesos directos: «elemento» o «elemento/pestaña». */
const ACCESOS = ['presupuesto', 'impuestos', 'ministerio-economia/deuda', 'economia', 'efectos'];

export function panelAccesos(actual: string): HTMLElement {
  return el(
    'section',
    { class: 'mando' },
    el('h3', { class: 'mando__titulo' }, t('juego.despacho.accesos')),
    el(
      'div',
      { class: 'mando__accesos' },
      ...ACCESOS.filter((acceso) => acceso !== actual).map((acceso) => {
        const [elemento, pestana] = acceso.split('/') as [string, string?];
        return el(
          'button',
          { type: 'button', 'data-ir': acceso },
          pestana ? tituloPestana(elemento, pestana) : nombreElemento(elemento),
        );
      }),
    ),
  );
}
