/**
 * El emblema de un banco (tarea f28-t4): un símbolo que tiene que ver con su nombre, sobre una forma y
 * un color que no repite ningún otro banco de su país. Los dibujos están en config/emblemas-bancos.json.
 */
import config from '../config/emblemas-bancos.json';
import { formaComun } from '../nombres-bancos';
import { svg } from './graficos';
import '../estilos/emblema-banco.css';

interface Simbolo {
  lleno?: string;
  linea?: string;
  hueco?: string;
}
const SIMBOLOS = config.simbolos as Record<string, Simbolo>;
const PAISES = config.paises as Record<string, readonly string[] | undefined>;

export interface RasgosEmblema {
  simbolo: string;
  color: string;
  forma: string;
}

/** Cómo es el emblema de un banco: siempre el mismo. */
export function rasgosDelEmblema(pais: string, i: number): RasgosEmblema {
  // (Un número para cada país: que no empiecen todos por el mismo color.)
  const clave = [...pais].reduce((n, letra) => (n * 31 + letra.charCodeAt(0)) % 9973, 7);
  const { colores, formas, comunes } = config;
  return {
    simbolo: PAISES[pais]?.[i] ?? comunes[formaComun(pais, i) % comunes.length]!,
    color: colores[(clave + 3 * i) % colores.length]!,
    forma: formas[(Math.floor(clave / 10) + i) % formas.length]!,
  };
}

/** `rota`: el de un banco en crisis, sin color y con una grieta. */
export function emblemaBanco(pais: string, i: number, tamano = 28, rota = false): SVGSVGElement {
  const { simbolo, color, forma } = rasgosDelEmblema(pais, i);
  const { lleno, linea, hueco } = SIMBOLOS[simbolo]!;
  return svg(
    'svg',
    {
      class: 'emblema-banco',
      viewBox: '0 0 48 48',
      width: tamano,
      height: tamano,
      'aria-hidden': 'true',
      'data-simbolo': simbolo,
      ...(rota ? { 'data-roto': 'true' } : {}),
    },
    svg('path', { class: 'emblema-banco__fondo', d: forma, fill: color }),
    ...(lleno ? [svg('path', { class: 'emblema-banco__lleno', d: lleno })] : []),
    ...(linea ? [svg('path', { class: 'emblema-banco__linea', d: linea })] : []),
    ...(hueco ? [svg('path', { class: 'emblema-banco__hueco', d: hueco, stroke: color })] : []),
    ...(rota
      ? [svg('path', { class: 'emblema-banco__grieta', d: 'M29 2l-6 12 6 6-8 9 5 6-4 11' })]
      : []),
  );
}
