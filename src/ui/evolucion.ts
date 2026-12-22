/**
 * «Evolución»: un apartado con gráficos de un valor mes a mes y los botones del periodo que se enseña
 * (Fase 28). Lo usan las pestañas de los bancos y de la bolsa, y comparten el periodo elegido.
 */
import { t } from '../i18n';
import { sonar } from './componentes/sonidos';
import { tarjetaGrafico, type Puntos } from './componentes/tarjeta-grafico';
import { el } from './dom';
import type { NombreIcono } from '../av/iconos';
import { PERIODOS, type Periodo } from './indicadores-vista';

let periodo: Periodo = 'todo';

export interface GraficoEvolucion {
  icono: NombreIcono;
  titulo: string;
  unidad: string;
  /** El valor de cada mes; el último es el de ahora. */
  serie: readonly number[];
  opciones?: Partial<Parameters<typeof tarjetaGrafico>[5]>;
}

export function apartadoEvolucion(
  titulo: string,
  ahora: number,
  motivo: 'mes' | 'eleccion' | null,
  alElegir: () => void,
  graficos: readonly GraficoEvolucion[],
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
    { class: 'banco__panel moneda__evolucion', 'aria-label': titulo },
    el(
      'div',
      { class: 'indicadores__mandos' },
      el('h3', { class: 'panel-pais__apartado' }, titulo),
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
      ...graficos.map((g) =>
        tarjetaGrafico(g.icono, g.titulo, g.unidad, puntosDe(g.serie), grande ? 3 : 2, {
          ...comunes,
          ...g.opciones,
        }),
      ),
    ),
  );
}
