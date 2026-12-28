/**
 * «Quién gana y quién pierde» (tarea f63-t3): los grupos sociales que mejoran y los que empeoran con lo que se
 * está pensando, antes de decidirlo. Sale en los impuestos, en el presupuesto y en las leyes con palancas.
 */
import { icono } from '../av/iconos';
import { t } from '../i18n';
import type { CambioDeGrupo, QuienGana } from '../sim/prever-grupos';
import { el } from './dom';
import { conSigno } from './hechos-vista';
import { ICONO_GRUPO, nombreGrupo } from './nombres-grupos';
import './estilos/grupos.css';

const p = 'juego.grupos.prever';
/** Los que se ven de cada lado; los demás, en «y 3 más». */
const A_LA_VISTA = 6;

function lado(cual: 'ganan' | 'pierden', lista: readonly CambioDeGrupo[]): HTMLElement {
  const resto = lista.slice(A_LA_VISTA);
  return el(
    'div',
    { class: 'quien-gana__lado', 'data-lado': cual },
    el('strong', {}, t(`${p}.${cual}`)),
    lista.length === 0
      ? el('span', { class: 'quien-gana__nadie' }, t(`${p}.nadie`))
      : el(
          'ul',
          {},
          ...lista
            .slice(0, A_LA_VISTA)
            .map(({ grupo, puntos }) =>
              el(
                'li',
                { 'data-grupo': grupo },
                icono(ICONO_GRUPO[grupo]),
                el('span', {}, nombreGrupo(grupo)),
                el('b', {}, conSigno(puntos)),
              ),
            ),
          ...(resto.length > 0
            ? [
                el(
                  'li',
                  {
                    class: 'quien-gana__mas',
                    title: resto
                      .map(({ grupo, puntos }) => `${nombreGrupo(grupo)} ${conSigno(puntos)}`)
                      .join(' · '),
                  },
                  t(`${p}.mas`, { n: String(resto.length) }),
                ),
              ]
            : []),
        ),
  );
}

/** Lo que se añade a una previsión: nada, si el país no tiene grupos sociales. */
export function quienGana(prevision: QuienGana | null): HTMLElement[] {
  if (!prevision) return [];
  const { grupos, media } = prevision;
  if (grupos.length === 0)
    return [el('p', { class: 'quien-gana quien-gana__nadie' }, t(`${p}.igual`))];
  return [
    el(
      'section',
      { class: 'quien-gana', 'aria-label': t(`${p}.titulo`), title: t(`${p}.ayuda`) },
      el('h4', {}, t(`${p}.titulo`)),
      el(
        'div',
        { class: 'quien-gana__lados' },
        lado(
          'ganan',
          grupos.filter(({ puntos }) => puntos > 0),
        ),
        // (Primero, a quien más perjudica.)
        lado('pierden', grupos.filter(({ puntos }) => puntos < 0).reverse()),
      ),
      el(
        'p',
        {
          class: 'quien-gana__media',
          'data-tono': media < 0 ? 'mal' : media > 0 ? 'bien' : 'igual',
        },
        t(`${p}.media`, { puntos: conSigno(media) }),
      ),
    ),
  ];
}

/** En una línea, los dos que más ganan y los dos que más pierden (donde no cabe todo). */
export function quienGanaEnBreve(prevision: QuienGana | null): HTMLElement[] {
  if (!prevision || prevision.grupos.length === 0) return [];
  const { grupos } = prevision;
  const dicho = (lista: readonly CambioDeGrupo[]): string =>
    lista
      .slice(0, 2)
      .map(
        ({ grupo, puntos }) =>
          `${nombreGrupo(grupo).toLocaleLowerCase('es')} (${conSigno(puntos)})`,
      )
      .join(', ') || t(`${p}.ninguno`);
  return [
    el(
      'p',
      { class: 'quien-gana__media', title: t(`${p}.ayuda`) },
      t(`${p}.breve`, {
        ganan: dicho(grupos.filter(({ puntos }) => puntos > 0)),
        pierden: dicho(grupos.filter(({ puntos }) => puntos < 0).reverse()),
      }),
    ),
  ];
}
