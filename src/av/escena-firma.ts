/**
 * La firma de un acuerdo (tarea f34-a3): el documento sobre la mesa, con las dos banderas, y las dos
 * firmas, que se trazan una después de otra. Si la otra parte no firma, su línea se queda vacía. Dibujada
 * con código; las banderas, las del juego.
 */
import { numeroDe } from '../sim/personas';
import { svg } from '../ui/componentes/graficos';
import { urlBandera, urlBanderaUE } from './banderas';
import '../ui/estilos/escena-firma.css';

export const ANCHO_FIRMA = 240;
export const ALTO_FIRMA = 150;

/** Un garabato de unas cuantas ondas, siempre el mismo para la misma persona. */
export function trazoDeFirma(semilla: number, x: number, y: number, ancho = 62): string {
  const n = (i: number, max: number): number => numeroDe(`${semilla}-${i}`) % max;
  const ondas = 5 + n(0, 3);
  const paso = ancho / ondas;
  let trazo = `M${x} ${y}`;
  for (let i = 0; i < ondas; i++) {
    const alto = 4 + n(i + 1, 9);
    const baja = 1 + n(i + 11, 4);
    trazo += `c${(paso * 0.2).toFixed(1)} ${-alto} ${(paso * 0.7).toFixed(1)} ${-alto} ${(paso * 0.5).toFixed(1)} ${baja}`;
    trazo += `s${(paso * 0.3).toFixed(1)} ${-baja} ${(paso * 0.5).toFixed(1)} ${-baja}`;
  }
  // La rúbrica: una raya que vuelve por debajo.
  return `${trazo}q${-ancho * 0.3} ${7 + n(20, 3)} ${-ancho * 0.85} ${4 + n(21, 3)}`;
}

export interface OpcionesEscenaFirma {
  propio: string;
  suyo: string;
  /** Las semillas de quienes firman. */
  semillas: { propia: number; suya: number };
  firmado: boolean;
  raiz?: string;
}

/** El documento. Es un adorno: lo que cuenta está escrito. */
export function escenaFirma({
  propio,
  suyo,
  semillas,
  firmado,
  raiz = './',
}: OpcionesEscenaFirma): SVGSVGElement {
  const bandera = (pais: string, x: number): SVGElement =>
    svg('image', {
      href: pais === 'UE' ? urlBanderaUE(raiz) : urlBandera(pais, raiz),
      x,
      y: 20,
      width: 34,
      height: 22,
      preserveAspectRatio: 'xMidYMid slice',
    });
  const renglon = (y: number, ancho: number): SVGElement =>
    svg('rect', {
      class: 'escena-firma__renglon',
      x: 120 - ancho / 2,
      y,
      width: ancho,
      height: 2.4,
    });
  const linea = (x: number): SVGElement =>
    svg('path', { class: 'escena-firma__linea', d: `M${x} 118h68` });
  const firma = (cual: 'primera' | 'segunda', semilla: number, x: number): SVGElement =>
    svg('path', {
      class: 'escena-firma__trazo',
      'data-cual': cual,
      pathLength: 1,
      d: trazoDeFirma(semilla, x, 114),
    });
  return svg(
    'svg',
    {
      class: 'escena-firma',
      viewBox: `0 0 ${ANCHO_FIRMA} ${ALTO_FIRMA}`,
      'aria-hidden': 'true',
      'data-firmado': String(firmado),
    },
    svg('rect', { class: 'escena-firma__mesa', width: ANCHO_FIRMA, height: ALTO_FIRMA, rx: 6 }),
    svg('rect', { class: 'escena-firma__sombra', x: 31, y: 11, width: 182, height: 132, rx: 2 }),
    svg('rect', { class: 'escena-firma__papel', x: 28, y: 8, width: 184, height: 132, rx: 2 }),
    bandera(propio, 44),
    bandera(suyo, 162),
    renglon(30, 58),
    ...[132, 148, 140, 96].map((ancho, i) => renglon(54 + i * 9, ancho)),
    linea(42),
    linea(130),
    firma('primera', semillas.propia, 45),
    ...(firmado
      ? [
          firma('segunda', semillas.suya, 133),
          svg('circle', { class: 'escena-firma__sello', cx: 120, cy: 118, r: 9 }),
          svg('path', { class: 'escena-firma__cinta', d: 'M115.5 125l-3 11 4.5-3 2.5 4 1-10' }),
        ]
      : []),
  ) as SVGSVGElement;
}
