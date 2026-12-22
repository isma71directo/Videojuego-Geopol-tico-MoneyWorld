/**
 * Economía › Moneda, su evolución (tarea f27-t4): lo que vale frente al dólar y las reservas del
 * banco central, mes a mes. Con una moneda fija se ve también a partir de dónde hay riesgo de crisis.
 */
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import config from '../sim/config/moneda.json';
import { importacionesAlMes, type Moneda } from '../sim/moneda';
import type { Partida } from '../sim/partida';
import { graficoLineas } from './componentes/graficos';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import { textoMes } from './economia-en-vivo';
import { icono, type NombreIcono } from '../av/iconos';
import { marcasDelPeriodo, PERIODOS, type Periodo } from './indicadores-vista';
import { cambioEscrito } from './nombres-moneda';
import './estilos/indicadores.css';

/** Lo elegido, que se conserva al cerrar y volver a abrir la ventana. */
let periodo: Periodo = 'todo';

type Puntos = (readonly [number, number])[];

/** Lo que ha valido una moneda, en % de lo que valía en enero de 2010 (el dólar, frente al euro). */
export function valorMesAMes(partida: Partida, banco: string, ahora: number): Puntos {
  const { serie, cambio2010 } = partida.monedas![banco === 'USA' ? 'EUR' : banco]!;
  const desde = ahora - (serie.length - 1);
  return serie.map((porDolar, i) => {
    const sube = cambio2010 / porDolar;
    return [desde + i, 100 * (banco === 'USA' ? 1 / sube : sube)] as const;
  });
}

function tarjeta(
  imagen: NombreIcono,
  titulo: string,
  unidad: string,
  puntos: Puntos,
  marcas: number,
  opciones: Partial<Parameters<typeof graficoLineas>[0]>,
): HTMLElement {
  return el(
    'article',
    { class: 'indicador' },
    el('h4', { class: 'indicador__nombre moneda__grafico' }, icono(imagen), el('span', {}, titulo)),
    graficoLineas({
      titulo: unidad,
      series: [{ nombre: t('juego.moneda.evolucion.dato'), puntos }],
      etiquetas: false,
      formatoX: textoMes,
      nombreX: t('juego.economia.mes'),
      marcasX: marcasDelPeriodo(puntos[0]?.[0] ?? 0, puntos.at(-1)?.[0] ?? 0, marcas),
      ...opciones,
    }),
  );
}

/** `motivo`: qué se anima, el último tramo («mes»), el gráfico entero («eleccion») o nada (null). */
export function graficosMoneda(
  partida: Partida,
  banco: string,
  motivo: 'mes' | 'eleccion' | null,
  alElegir: () => void,
): HTMLElement {
  const moneda: Moneda = partida.monedas![banco]!;
  const ahora = partida.paises[partida.jugador.paisId]!.economia!.meses;
  const cuantos = PERIODOS[periodo];
  const desde = cuantos === null ? 0 : Math.max(0, ahora - cuantos);
  const delPeriodo = (puntos: Puntos): Puntos => puntos.filter(([mes]) => mes >= desde);
  const grande = window.innerWidth >= 1600;
  const marcas = grande ? 3 : 2;
  const comunes = {
    ancho: grande ? 312 : 196,
    alto: grande ? 128 : 112,
    animado: motivo === 'eleccion',
    latido: motivo === 'mes',
  };
  const { cambio2010 } = partida.monedas![banco === 'USA' ? 'EUR' : banco]!;
  const valor = valorMesAMes(partida, banco, ahora);
  const reservas = moneda.serieReservas.map(
    (r, i) => [ahora - (moneda.serieReservas.length - 1) + i, r / 1e9] as const,
  );
  const peligro = (config.crisis.meses * importacionesAlMes(partida, banco)) / 1e9;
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
    { class: 'banco__panel moneda__evolucion', 'aria-label': t('juego.moneda.evolucion.titulo') },
    el(
      'div',
      { class: 'indicadores__mandos' },
      el('h3', { class: 'panel-pais__apartado' }, t('juego.moneda.evolucion.titulo')),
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
      tarjeta(
        'divisas',
        t(`juego.moneda.evolucion.${banco === 'USA' ? 'frenteAlEuro' : 'frenteAlDolar'}`),
        t('juego.moneda.evolucion.indice'),
        delPeriodo(valor),
        marcas,
        {
          ...comunes,
          desdeCero: false,
          aireMinimo: 2,
          // (Al pasar por encima, también el cambio de ese mes.)
          formatoY: (v) => {
            const sube = v / 100;
            const porDolar = banco === 'USA' ? cambio2010 * sube : cambio2010 / sube;
            return `${sube === 1 ? '100' : (sube * 100).toFixed(1).replace('.', ',')} · ${cambioEscrito(banco, porDolar)}`;
          },
        },
      ),
      tarjeta(
        'lingote',
        t('juego.moneda.reservas'),
        t('juego.moneda.evolucion.reservas'),
        delPeriodo(reservas),
        marcas,
        {
          ...comunes,
          formatoY: (v) => dolares(v * 1e9),
          referencias:
            moneda.regimen === 'fija'
              ? [{ valor: peligro, etiqueta: t('juego.moneda.evolucion.peligro') }]
              : [],
        },
      ),
    ),
  );
}
