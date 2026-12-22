/**
 * Economía › Bancos, su evolución (tarea f28-t1): el precio de la vivienda y lo que deben las empresas
 * y las familias, mes a mes.
 */
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import type { Banca } from '../sim/banca';
import { sonar } from './componentes/sonidos';
import { tarjetaGrafico, type Puntos } from './componentes/tarjeta-grafico';
import { el } from './dom';
import { PERIODOS, type Periodo } from './indicadores-vista';

/** Lo elegido, que se conserva al cerrar y volver a abrir la ventana. */
let periodo: Periodo = 'todo';

/** `motivo`: qué se anima, el último tramo («mes»), el gráfico entero («eleccion») o nada (null). */
export function graficosBancos(
  { vivienda, serieCredito }: Banca,
  ahora: number,
  motivo: 'mes' | 'eleccion' | null,
  alElegir: () => void,
): HTMLElement {
  const cuantos = PERIODOS[periodo];
  const desde = cuantos === null ? 0 : Math.max(0, ahora - cuantos);
  const puntosDe = (serie: readonly number[]): Puntos =>
    serie
      .map((v, i) => [ahora - (serie.length - 1) + i, v] as const)
      .filter(([mes]) => mes >= desde);
  const grande = window.innerWidth >= 1600;
  const comunes = {
    ancho: grande ? 312 : 196,
    alto: grande ? 128 : 112,
    animado: motivo === 'eleccion',
    latido: motivo === 'mes',
    desdeCero: false,
  };
  const marcas = grande ? 3 : 2;
  const periodos = (Object.keys(PERIODOS) as Periodo[]).map((id) => {
    const boton = el(
      'button',
      { type: 'button', 'data-periodo': id, 'aria-pressed': String(id === periodo) },
      t(`juego.indicadores.periodos.${id}`),
    );
    boton.addEventListener('click', () => {
      sonar('pestana');
      periodo = id;
      alElegir();
    });
    return boton;
  });
  return el(
    'section',
    { class: 'banco__panel moneda__evolucion', 'aria-label': t('juego.bancos.evolucion.titulo') },
    el(
      'div',
      { class: 'indicadores__mandos' },
      el('h3', { class: 'panel-pais__apartado' }, t('juego.bancos.evolucion.titulo')),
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
    el(
      'div',
      { class: 'indicadores__rejilla' },
      tarjetaGrafico(
        'venta-casa',
        t('juego.bancos.evolucion.vivienda'),
        t('juego.bancos.evolucion.indice'),
        puntosDe(vivienda.serie),
        marcas,
        { ...comunes, aireMinimo: 4 },
      ),
      tarjetaGrafico(
        'banco',
        t('juego.bancos.evolucion.credito'),
        t('juego.bancos.evolucion.creditoUnidad'),
        puntosDe(serieCredito),
        marcas,
        { ...comunes, formatoY: dolares, aireMinimo: 0.05 * (serieCredito[0] ?? 0) },
      ),
    ),
  );
}
