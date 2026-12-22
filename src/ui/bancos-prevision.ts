/** Lo que cambiaría en dos años con una decisión sobre los bancos, frente a no tomarla (Fase 28). */
import { dolares, porcentaje, puntosConSigno } from '../compartido/formato';
import { t } from '../i18n';
import type { SectorCredito } from '../sim/credito-dirigido';
import type { MesPrevisto } from '../sim/prevision';
import { MESES_REGULACION } from '../sim/regulacion';
import { el } from './dom';
import { conSigno } from './hechos-vista';

type Fila = [string, (m: MesPrevisto) => number, 'dinero' | 'puntos' | 'gasto', boolean | null];
export const FILAS_NORMAS: readonly Fila[] = [
  ['credito', (m) => m.credito ?? 0, 'dinero', true],
  ['pib', (m) => m.pib, 'dinero', true],
  ['paro', (m) => m.paro * 100, 'puntos', false],
  ['vivienda', (m) => m.vivienda ?? 0, 'dinero', null],
  ['estallido', (m) => (m.estallido ?? 0) * 100, 'puntos', false],
];
export const FILAS_PUBLICA: readonly Fila[] = [
  ...FILAS_NORMAS.slice(0, 3),
  ['costePublica', (m) => m.bancaPublica, 'gasto', false],
];

/** Con un acuerdo de crédito: lo que produce el sector, y lo que cuesta. */
export const filasDelAcuerdo = (sector: SectorCredito): readonly Fila[] => [
  ['sector', (m) => m.sectores[sector], 'dinero', true],
  ...FILAS_NORMAS.slice(1, 3),
  ['costeAcuerdos', (m) => m.acuerdos, 'gasto', false],
];

/** Con lo que se le pide a un banco del Estado: su capital, además del crédito y la economía. */
export const filasDeLaOrden = (banco: number): readonly Fila[] => [
  ...FILAS_NORMAS.slice(0, 3),
  ['capital', (m) => m.capital[banco] ?? 0, 'puntos', true],
];

const unDecimal = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });

/** Dentro de dos años, con lo de ahora y con lo que se prueba. */
export function comparacion(
  sin: readonly MesPrevisto[],
  con: readonly MesPrevisto[] | null,
  filas: readonly Fila[] = FILAS_NORMAS,
): HTMLElement {
  const a = sin[MESES_REGULACION]!;
  const b = con?.[MESES_REGULACION] ?? null;
  const cabeza = (['medida', 'sin', 'con', 'cambia'] as const).map((c) =>
    el('th', { scope: 'col' }, t(`juego.bancos.prevision.${c}`)),
  );
  return el(
    'table',
    { class: 'banco__tabla' },
    el('thead', {}, el('tr', {}, ...cabeza)),
    el(
      'tbody',
      {},
      ...filas.map(([id, valor, clase, masEsMejor]) => {
        const texto = (m: MesPrevisto): string =>
          clase === 'puntos'
            ? porcentaje(valor(m))
            : id === 'vivienda'
              ? unDecimal.format(valor(m))
              : dolares(valor(m));
        const antes = valor(a);
        const bruto = !b
          ? 0
          : clase === 'dinero'
            ? antes > 0
              ? (valor(b) / antes - 1) * 100
              : 0
            : valor(b) - antes;
        // (El dinero que cuesta, tal cual: desde nada no hay porcentaje.)
        const cambio =
          clase === 'gasto'
            ? Math.abs(bruto) < 1e5
              ? 0
              : bruto
            : Math.round(bruto * 10) / 10 || 0;
        const tono =
          cambio === 0 || masEsMejor === null
            ? 'igual'
            : cambio > 0 === masEsMejor
              ? 'bien'
              : 'mal';
        const diferencia =
          cambio === 0
            ? '='
            : clase === 'gasto'
              ? `${cambio > 0 ? '+' : '−'}${dolares(Math.abs(cambio))}`
              : clase === 'dinero'
                ? `${conSigno(cambio)} %`
                : puntosConSigno(cambio);
        return el(
          'tr',
          { 'data-medida': id },
          el('th', { scope: 'row' }, t(`juego.bancos.prevision.${id}`)),
          el('td', {}, texto(a)),
          el('td', {}, b ? texto(b) : '—'),
          el('td', { 'data-tono': tono }, b ? diferencia : ''),
        );
      }),
    ),
  );
}
