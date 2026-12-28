/** La tabla de lo que se prevé para varios años, con lo que cambia en color (fases 39 y 41). */
import { t } from '../i18n';
import { el } from './dom';

/** Lo que se ve de cada año previsto. */
export type FilaDeAnios<P> = readonly [
  clave: string,
  valor: (p: P) => number,
  texto: (n: number) => string,
  bueno: 1 | -1,
  /** Lo que tiene que cambiar para darle color. */
  desde: number,
];

export function tablaDeAnios<P>({
  v,
  anios,
  filas,
  hoy,
  previstos,
  iguales,
}: {
  /** Dónde están los textos: «hoy», «en» y uno por fila. */
  v: string;
  anios: readonly number[];
  filas: readonly FilaDeAnios<P>[];
  hoy: P;
  previstos: readonly P[];
  /** Lo que se prevé sin cambiar nada; null si es lo que se enseña. */
  iguales: readonly P[] | null;
}): HTMLElement {
  return el(
    'table',
    { class: 'banco__tabla migracion__tabla sanidad__tabla' },
    el(
      'thead',
      {},
      el(
        'tr',
        {},
        el('th', { scope: 'col' }, ''),
        el('th', { scope: 'col' }, t(`${v}.hoy`)),
        ...anios.map((n) => el('th', { scope: 'col' }, t(`${v}.en`, { n: String(n) }))),
      ),
    ),
    el(
      'tbody',
      {},
      ...filas.map(([clave, valor, texto, bueno, desde]) =>
        el(
          'tr',
          { 'data-medida': clave },
          el('th', { scope: 'row' }, t(`${v}.${clave}`)),
          el('td', {}, texto(valor(hoy))),
          ...previstos.map((p, i) => {
            const cambia = iguales ? valor(p) - valor(iguales[i]!) : 0;
            const tono =
              Math.abs(cambia) < desde ? undefined : cambia > 0 === bueno > 0 ? 'bien' : 'mal';
            return el('td', { 'data-tono': tono }, texto(valor(p)));
          }),
        ),
      ),
    ),
  );
}
