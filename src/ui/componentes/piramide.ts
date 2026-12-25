/**
 * La pirámide de población (tarea f35-t1): una fila por cada grupo de cinco años, con los hombres a la
 * izquierda y las mujeres a la derecha. Es siempre el mismo elemento: al poner otra población, las barras
 * se mueven hasta ella; la de antes se queda marcada para compararlas.
 */
import { personas, porcentaje } from '../../compartido/formato';
import { t } from '../../i18n';
import { GRUPOS_EDAD, habitantes, type Demografia } from '../../sim/demografia';
import { el } from '../dom';
import { conInformacion } from './info';
import '../estilos/poblacion.css';

export type Edades = Pick<Demografia, 'h' | 'm'>;

export interface Piramide {
  readonly elemento: HTMLElement;
  /** `marca`: la población con la que se compara. `maximo`: lo que llena una barra entera. */
  poner(datos: Edades, opciones: { maximo: number; marca?: Edades | null }): void;
}

const C = 'juego.poblacion.piramide';
export const nombreGrupo = (g: number): string =>
  g === GRUPOS_EDAD - 1 ? t(`${C}.ultimo`) : `${g * 5}–${g * 5 + 4}`;

/** Los tramos de la vida, de arriba abajo: primer y último grupo. */
const TRAMOS = [
  { id: 'mayores', desde: 13, hasta: 16 },
  { id: 'activos', desde: 3, hasta: 12 },
  { id: 'menores', desde: 0, hasta: 2 },
] as const;
const totalDe = (d: Edades, desde: number, hasta: number): number => {
  let n = 0;
  for (let g = desde; g <= hasta; g++) n += d.h[g]! + d.m[g]!;
  return n;
};
export const maximoDe = (...poblaciones: Edades[]): number =>
  Math.max(1, ...poblaciones.flatMap((d) => [...d.h, ...d.m]));

export function crearPiramide(): Piramide {
  let datos: Edades | null = null;
  const filas = Array.from({ length: GRUPOS_EDAD }, (_, g) => {
    const barra = (sexo: 'h' | 'm'): HTMLElement =>
      el('span', { class: 'piramide__lado', 'data-sexo': sexo }, el('i', {}), el('b', {}));
    const hombres = barra('h');
    const mujeres = barra('m');
    const fila = el(
      'li',
      { class: 'piramide__fila' },
      hombres,
      el('span', { class: 'piramide__edad' }, nombreGrupo(g)),
      mujeres,
    );
    conInformacion(fila, () => {
      if (!datos) return [];
      const [h, m] = [datos.h[g]!, datos.m[g]!];
      return [
        el('strong', {}, t(`${C}.edad`, { edad: nombreGrupo(g) })),
        el('br'),
        t(`${C}.hombres`, { n: personas(h) }),
        el('br'),
        t(`${C}.mujeres`, { n: personas(m) }),
        el('br'),
        t(`${C}.parte`, { parte: porcentaje((100 * (h + m)) / habitantes(datos)) }),
      ];
    });
    return { fila, hombres, mujeres };
  });
  const tramos = TRAMOS.map(({ id, desde, hasta }) => {
    const parte = el('strong', {});
    const elemento = el(
      'li',
      { 'data-tramo': id, style: `flex: ${hasta - desde + 1}` },
      parte,
      el('span', {}, t(`${C}.tramos.${id}`)),
    );
    return { parte, desde, hasta, elemento };
  });
  const elemento = el(
    'div',
    { class: 'piramide' },
    el(
      'p',
      { class: 'piramide__leyenda' },
      el('span', { 'data-sexo': 'h' }, t(`${C}.leyenda.h`)),
      el('span', { 'data-sexo': 'm' }, t(`${C}.leyenda.m`)),
      el('span', { 'data-sexo': 'marca' }, t(`${C}.leyenda.marca`)),
    ),
    // (De los mayores, arriba, a los más jóvenes, abajo.)
    el('ul', { class: 'piramide__filas' }, ...filas.map(({ fila }) => fila).reverse()),
    el('ul', { class: 'piramide__tramos' }, ...tramos.map((x) => x.elemento)),
  );
  return {
    elemento,
    poner(nuevos, { maximo, marca = null }) {
      datos = nuevos;
      const total = habitantes(nuevos);
      elemento.toggleAttribute('data-marca', marca !== null);
      filas.forEach(({ fila, hombres, mujeres }, g) => {
        for (const [lado, sexo] of [
          [hombres, 'h'],
          [mujeres, 'm'],
        ] as const) {
          lado.style.setProperty('--parte', String(nuevos[sexo][g]! / maximo));
          lado.style.setProperty('--marca', String((marca ?? nuevos)[sexo][g]! / maximo));
        }
        fila.setAttribute(
          'aria-label',
          t(`${C}.fila`, {
            edad: nombreGrupo(g),
            hombres: personas(nuevos.h[g]!),
            mujeres: personas(nuevos.m[g]!),
          }),
        );
      });
      for (const { parte, desde, hasta } of tramos) {
        parte.textContent = porcentaje((100 * totalDe(nuevos, desde, hasta)) / total);
      }
    },
  };
}
