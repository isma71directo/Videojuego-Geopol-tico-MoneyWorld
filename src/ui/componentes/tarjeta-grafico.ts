/** Una tarjeta con su icono, su nombre y un gráfico de un valor mes a mes (Fases 27 y 28). */
import { icono, type NombreIcono } from '../../av/iconos';
import { t } from '../../i18n';
import { el } from '../dom';
import { textoMes } from '../economia-en-vivo';
import { marcasDelPeriodo } from '../indicadores-vista';
import { graficoLineas } from './graficos';
import '../estilos/indicadores.css';
import '../estilos/moneda.css';

/** [mes, valor]; el mes 0 es enero de 2010. */
export type Puntos = (readonly [number, number])[];

export function tarjetaGrafico(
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
      series: [{ nombre: titulo, puntos }],
      etiquetas: false,
      formatoX: textoMes,
      nombreX: t('juego.economia.mes'),
      marcasX: marcasDelPeriodo(puntos[0]?.[0] ?? 0, puntos.at(-1)?.[0] ?? 0, marcas),
      ...opciones,
    }),
  );
}
