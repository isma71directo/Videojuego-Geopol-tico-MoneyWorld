/**
 * La sala de votación de una organización internacional (tarea f61-t4): los asientos en semicírculo, cada uno del color de su voto,
 * con el emblema detrás de la mesa y las pantallas del recuento. Antes de votarse, los que dudan parpadean; con el resultado, los
 * votos se encienden uno tras otro y cae el mazo. Dibujada con código; las banderas, las del juego.
 */
import type { Org } from '../sim/organizaciones';
import type { Voto } from '../sim/votos-organizaciones';
import { piezasDelEmblema } from '../ui/componentes/emblema-org';
import { svg } from '../ui/componentes/graficos';
import { urlBandera } from './banderas';
import { ALTO, ANCHO } from './escena-informe';
import '../ui/estilos/escena-votacion.css';

export interface AsientoVotacion {
  pais: string;
  voto: Voto;
  /** Aún puede cambiar de voto. */
  duda?: boolean;
  /** Ha vetado, o puede hacerlo. */
  veta?: boolean;
}
export interface SalaVotacion {
  org: Org;
  asientos: readonly AsientoVotacion[];
  momento: 'antes' | 'resultado';
  /** En el resultado, si se ha aprobado. */
  sale?: boolean;
  /** Los nombres, para enseñarlos al pasar el ratón. */
  nombre?: (pais: string) => string;
}
/** Lo que tardan en encenderse todos los votos (segundos). */
export const DURA_RECUENTO = 2.4;
/** Con más países, solo un punto por cada uno. */
const CON_BANDERA = 40;
const ORDEN: readonly Voto[] = ['si', 'abs', 'no'];
const CENTRO = { x: ANCHO / 2, y: 196 };
/** El semicírculo es más ancho que alto. */
const ESTIRA = 1.62;

/** Los sitios de n asientos, de izquierda a derecha, en las filas que hagan falta. */
export function sitiosDeLaSala(n: number): { x: number; y: number; ancho: number }[] {
  const conBandera = n <= CON_BANDERA;
  const radios = conBandera
    ? n <= 9
      ? [116]
      : n <= 20
        ? [128]
        : [100, 142]
    : [84, 101, 118, 135, 152];
  const largo = radios.reduce((t, r) => t + r, 0);
  let quedan = n;
  const sitios = radios.flatMap((r, fila) => {
    const caben = fila === radios.length - 1 ? quedan : Math.round((n * r) / largo);
    quedan -= caben;
    return Array.from({ length: caben }, (_, i) => {
      const angulo = Math.PI * (0.03 + (0.94 * (i + 0.5)) / Math.max(1, caben));
      return {
        angulo,
        x: CENTRO.x - ESTIRA * r * Math.cos(angulo),
        y: CENTRO.y - r * Math.sin(angulo),
      };
    });
  });
  const ancho = conBandera ? (n <= 9 ? 38 : n <= 20 ? 30 : 23) : 7;
  return sitios.sort((a, b) => a.angulo - b.angulo).map(({ x, y }) => ({ x, y, ancho }));
}
/** Una pantalla del recuento: tres barras, de los votos a favor, las abstenciones y los votos en contra. */
function pantalla(x: number, cuantos: readonly number[], total: number): SVGElement[] {
  return [
    svg('rect', { class: 'escena-votacion__pantalla', x, y: 12, width: 96, height: 58, rx: 4 }),
    ...cuantos.flatMap((n, i) => [
      svg('rect', {
        class: 'escena-votacion__barra',
        'data-voto': ORDEN[i]!,
        ...{ x: x + 34, y: 21 + 15 * i, height: 9, rx: 2 },
        width: ((54 * n) / Math.max(1, total)).toFixed(1),
      }),
      svg(
        'text',
        { class: 'escena-votacion__numero', x: x + 28, y: 29.5 + 15 * i, 'text-anchor': 'end' },
        String(n),
      ),
    ]),
  ];
}
/** La sala. Es un adorno: lo que cuenta está escrito. */
export function escenaVotacion(
  { org, asientos, momento, sale, nombre }: SalaVotacion,
  raiz = './',
): SVGSVGElement {
  // (Como en un parlamento: a un lado los que están a favor y al otro los que están en contra.)
  const orden = [...asientos].sort((a, b) => ORDEN.indexOf(a.voto) - ORDEN.indexOf(b.voto));
  const sitios = sitiosDeLaSala(orden.length);
  const cuantos = ORDEN.map((voto) => orden.filter((x) => x.voto === voto).length);
  const conBandera = orden.length <= CON_BANDERA;
  // (Se encienden desde los dos lados hacia el centro.)
  const cuando = (i: number): string =>
    ((DURA_RECUENTO * Math.min(i, orden.length - 1 - i)) / Math.max(1, orden.length / 2)).toFixed(
      2,
    );
  const asiento = ({ pais, voto, duda, veta }: AsientoVotacion, i: number): SVGElement => {
    const { x, y, ancho } = sitios[i]!;
    const alto = conBandera ? ancho * 0.66 : ancho;
    const marco = conBandera ? 3 : 0;
    return svg(
      'g',
      {
        class: 'escena-votacion__asiento',
        'data-pais': pais,
        'data-voto': voto,
        ...(duda ? { 'data-duda': '' } : {}),
        ...(veta ? { 'data-veta': '' } : {}),
        style: `--cuando: ${momento === 'resultado' ? cuando(i) : ((i * 0.37) % 2).toFixed(2)}s`,
      },
      ...(nombre ? [svg('title', {}, nombre(pais))] : []),
      svg('rect', {
        class: 'escena-votacion__luz',
        x: (x - ancho / 2 - marco).toFixed(1),
        y: (y - alto / 2 - marco).toFixed(1),
        width: ancho + 2 * marco,
        height: (alto + 2 * marco).toFixed(1),
        rx: conBandera ? 3 : 2,
      }),
      ...(conBandera
        ? [
            svg('image', {
              href: urlBandera(pais, raiz),
              x: (x - ancho / 2).toFixed(1),
              y: (y - alto / 2).toFixed(1),
              width: ancho,
              height: alto.toFixed(1),
              preserveAspectRatio: 'xMidYMid slice',
            }),
          ]
        : []),
      ...(veta && voto === 'no'
        ? [
            svg('path', {
              class: 'escena-votacion__veto',
              d: `M${(x - alto / 2).toFixed(1)} ${(y - alto / 2).toFixed(1)}l${alto.toFixed(1)} ${alto.toFixed(1)}m0 ${(-alto).toFixed(1)}l${(-alto).toFixed(1)} ${alto.toFixed(1)}`,
            }),
          ]
        : []),
    );
  };
  return svg(
    'svg',
    {
      class: 'escena-votacion',
      viewBox: `0 0 ${ANCHO} ${ALTO}`,
      preserveAspectRatio: 'xMidYMid slice',
      'aria-hidden': 'true',
      'data-momento': momento,
      ...(momento === 'resultado' ? { 'data-sale': String(Boolean(sale)) } : {}),
    },
    svg('rect', { class: 'escena-votacion__pared', width: ANCHO, height: ALTO }),
    svg('path', {
      class: 'escena-votacion__paneles',
      d: Array.from({ length: 16 }, (_, i) => `M${8 + i * 40} 0v${ALTO}`).join(''),
    }),
    svg('path', {
      class: 'escena-votacion__suelo',
      d: `M0 ${ALTO}V150Q${ANCHO / 2} 96 ${ANCHO} 150V${ALTO}z`,
    }),
    ...pantalla(12, cuantos, orden.length),
    ...pantalla(ANCHO - 108, cuantos, orden.length),
    ...orden.map(asiento),
    // La mesa de quien preside, con el emblema y el mazo.
    svg('path', { class: 'escena-votacion__mesa', d: 'M262 200v-24q58 -10 116 0v24z' }),
    svg(
      'g',
      { transform: 'translate(296 118)', class: 'escena-votacion__emblema' },
      ...piezasDelEmblema(org),
    ),
    svg(
      'g',
      { class: 'escena-votacion__mazo' },
      svg('path', { class: 'escena-votacion__mango', d: 'M352 180l16 -10' }),
      svg('path', { class: 'escena-votacion__maza', d: 'M345 175l8 -5l7 11l-8 5z' }),
    ),
  );
}
