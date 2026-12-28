/**
 * El emblema de una organización internacional (tarea f61-t4): propio, dibujado con código. Ninguno es el oficial. Los dibujos
 * están en config/emblemas-organizaciones.json.
 */
import type { Org } from '../../sim/organizaciones';
import config from '../config/emblemas-organizaciones.json';
import { svg } from './graficos';
import '../estilos/emblema-banco.css';

interface Emblema {
  forma: keyof typeof config.formas;
  color: string;
  lleno?: string;
  linea?: string;
  oro?: string;
  hueco?: string;
  aro?: [cuantos: number, radio: number, tamano: number];
}
const EMBLEMAS = config.emblemas as unknown as Record<Org, Emblema>;

/** Un círculo de puntos, el primero arriba. */
const aroDe = ([cuantos, radio, r]: [number, number, number]): string =>
  Array.from({ length: cuantos }, (_, i) => {
    const angulo = (2 * Math.PI * i) / cuantos - Math.PI / 2;
    const [x, y] = [24 + radio * Math.cos(angulo), 24 + radio * Math.sin(angulo)];
    return `M${(x - r).toFixed(2)} ${y.toFixed(2)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
  }).join('');
/** Las piezas del dibujo, para meterlas en otro. */
export function piezasDelEmblema(org: Org): SVGElement[] {
  const { forma, color, lleno, linea, oro, hueco, aro } = EMBLEMAS[org];
  return [
    svg('path', { class: 'emblema-banco__fondo', d: config.formas[forma], fill: color }),
    ...(oro ? [svg('path', { class: 'emblema-org__oro', d: oro })] : []),
    ...(aro ? [svg('path', { class: 'emblema-org__oro', d: aroDe(aro) })] : []),
    ...(lleno ? [svg('path', { class: 'emblema-banco__lleno', d: lleno })] : []),
    ...(linea ? [svg('path', { class: 'emblema-banco__linea', d: linea })] : []),
    ...(hueco ? [svg('path', { class: 'emblema-banco__hueco', d: hueco, stroke: color })] : []),
  ];
}
export const emblemaOrg = (org: Org, tamano = 28): SVGSVGElement =>
  svg(
    'svg',
    {
      class: 'emblema-banco emblema-org',
      viewBox: '0 0 48 48',
      width: tamano,
      height: tamano,
      'aria-hidden': 'true',
      'data-org': org,
    },
    ...piezasDelEmblema(org),
  );
