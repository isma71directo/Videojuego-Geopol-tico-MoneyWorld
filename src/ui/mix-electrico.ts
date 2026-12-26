/**
 * El mix eléctrico (tarea f45-t3): con qué se produce la electricidad, hoy y año a año, con lo que se prevé. Cada
 * tipo de central tiene siempre el mismo color (separados también para los daltónicos) y su icono.
 */
import { t } from '../i18n';
import { CENTRALES, type TipoCentral } from '../sim/energia-2010';
import { barraDePartes, type Parte } from './componentes/graficos';
import { el } from './dom';
import './estilos/energia.css';
import { conPocos, ICONO_INFRA, nombreInfra, teravatios } from './nombres-infraestructuras';

const v = 'juego.energia';

/** De abajo arriba: lo que se quema, la nuclear y lo renovable. */
export const ORDEN_MIX: readonly TipoCentral[] = [
  'carbon',
  'petroleo',
  'gas',
  'nuclear',
  'hidraulica',
  'eolica',
  'solar',
  'biomasa',
];
export const COLOR_CENTRAL: Readonly<Record<TipoCentral, string>> = {
  carbon: '#747a8c',
  petroleo: '#d14b45',
  gas: '#f2a552',
  nuclear: '#7d6fe0',
  hidraulica: '#5ab4f5',
  eolica: '#1c9c86',
  solar: '#f5d63f',
  biomasa: '#7f9a2e',
};
export type Mix = Readonly<Record<TipoCentral, number>>;

/** La barra con lo que produce cada tipo, y lo que se compra fuera. */
export function barraDelMix(genera: Mix, compra: number, antes?: Mix): HTMLElement {
  const partes: Parte[] = ORDEN_MIX.map((tipo) => ({
    etiqueta: nombreInfra(tipo),
    valor: genera[tipo],
    tinta: COLOR_CENTRAL[tipo],
    icono: ICONO_INFRA[tipo],
    ...(antes ? { antes: antes[tipo] } : {}),
  }));
  if (compra > 0.005) {
    partes.push({
      etiqueta: t(`${v}.comprada`),
      valor: compra,
      tinta: '#c9d4e4',
      icono: 'importar',
    });
  }
  return barraDePartes({ titulo: t(`${v}.mix`), partes, formato: teravatios });
}

export interface AnioDelMix {
  nombre: string;
  genera: Mix;
  /** Lo que se prevé: se dibuja más tenue. */
  previsto?: boolean;
}
/** Una columna por año, con lo que produce cada tipo; las de los próximos años, tenues. */
export function columnasDelMix(anios: readonly AnioDelMix[]): HTMLElement {
  const total = (g: Mix): number => CENTRALES.reduce((n, tipo) => n + g[tipo], 0);
  const mas = Math.max(0.001, ...anios.map((a) => total(a.genera)));
  return el(
    'figure',
    { class: 'mix-anios', 'aria-label': t(`${v}.porAnios`) },
    el('figcaption', {}, t(`${v}.porAnios`)),
    el(
      'ol',
      {},
      ...anios.map(({ nombre, genera, previsto }) => {
        const suyo = total(genera);
        const columna = el(
          'div',
          { class: 'mix-anios__columna' },
          ...ORDEN_MIX.filter((tipo) => genera[tipo] / mas > 0.002).map((tipo) => {
            const trozo = el('i', {
              'data-central': tipo,
              title: `${nombreInfra(tipo)}: ${teravatios(genera[tipo])} (${Math.round((100 * genera[tipo]) / Math.max(0.001, suyo))} %)`,
            });
            trozo.style.background = COLOR_CENTRAL[tipo];
            trozo.style.flexGrow = String(genera[tipo]);
            return trozo;
          }),
        );
        columna.style.blockSize = `${(100 * suyo) / mas}%`;
        return el(
          'li',
          previsto ? { 'data-previsto': '' } : {},
          el('div', { class: 'mix-anios__hueco' }, el('b', {}, conPocos(suyo)), columna),
          el('span', {}, nombre),
        );
      }),
    ),
    el('p', { class: 'gob__nota' }, t(`${v}.notaAnios`)),
  );
}
