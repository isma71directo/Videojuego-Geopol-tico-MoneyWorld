/**
 * Una moneda dibujada con su símbolo (tarea f27-t4): canto estriado, borde y el símbolo en el
 * centro. Gira sobre sí misma cuando su valor cambia de golpe o cuando se estrena otra.
 */
import { animar } from './animacion';
import { svg } from './graficos';

const TAMANO = 72;
const CENTRO = TAMANO / 2;
/** El tamaño de la letra, según lo largo que es el símbolo. */
const LETRA = [32, 32, 25, 19, 16, 13];

export function monedaDibujada(simbolo: string): SVGSVGElement {
  const circulo = (clase: string, r: number): SVGElement =>
    svg('circle', { class: `moneda-dibujada__${clase}`, cx: CENTRO, cy: CENTRO, r });
  return svg(
    'svg',
    {
      class: 'moneda-dibujada',
      viewBox: `0 0 ${TAMANO} ${TAMANO}`,
      width: TAMANO,
      height: TAMANO,
      'aria-hidden': 'true',
      'data-simbolo': simbolo,
    },
    circulo('canto', 33.5),
    circulo('cara', 31),
    circulo('borde', 26.5),
    svg('path', { class: 'moneda-dibujada__brillo', d: 'M14.5 27a23.5 23.5 0 0 1 15-13.6' }),
    svg(
      'text',
      {
        class: 'moneda-dibujada__simbolo',
        x: CENTRO,
        y: CENTRO,
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
        'font-size': LETRA[Math.min(simbolo.length, LETRA.length - 1)]!,
      },
      simbolo,
    ),
  );
}

/** Da una vuelta (dos, si es una moneda nueva). Con «reducir movimiento», no se mueve. */
export function girarMoneda(moneda: Element, vueltas = 1): void {
  const cuartos = vueltas * 2;
  const fotogramas = Array.from({ length: cuartos * 2 + 1 }, (_, i) => ({
    scale: `${i % 2 ? 0.04 : 1} 1`,
  }));
  void animar(moneda, fotogramas, 420 * vueltas, 'ease-in-out');
}
