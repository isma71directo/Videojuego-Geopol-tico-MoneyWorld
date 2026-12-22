/**
 * Medidor de los tipos de interés (tarea f26-t4): un arco de 0 al máximo de la escala con una aguja
 * que va del tipo de antes al de ahora. Lleva una marca con el tipo que pide la situación y, al
 * probar otro con los mandos, la aguja se adelanta y queda la sombra del que está en vigor.
 * Conserva su aguja al ponerse al día: por eso se crea una vez y se usa `poner`.
 */
import { textoTipo } from '../../compartido/formato';
import { t } from '../../i18n';
import { animar } from './animacion';
import { svg } from './graficos';

export interface EstadoMedidor {
  /** El tipo en vigor (%). */
  tipo: number;
  /** El que se está probando, si es otro. */
  prueba?: number | null;
  /** El que pide la situación del país. */
  recomendado?: number | null;
}

export interface MedidorTipos {
  elemento: SVGSVGElement;
  poner(estado: EstadoMedidor): void;
}

const [ANCHO, ALTO] = [180, 104];
const [CX, CY, RADIO] = [90, 90, 70];
const GRUESO = 11;
const DURACION = 900;

/** El final de la escala: el primero que deja algo de sitio por encima. */
export function maximoDelMedidor(valores: readonly number[]): number {
  const mayor = Math.max(...valores, 0);
  return [5, 10, 20, 40, 60].find((m) => mayor <= m * 0.9) ?? 100;
}

/** Los grados de la aguja: −90 (a la izquierda) en 0 y 90 (a la derecha) en el máximo. */
export const anguloDe = (tipo: number, maximo: number): number =>
  -90 + 180 * Math.min(1, Math.max(0, tipo / maximo));

/** El punto del arco que cae en un ángulo, a una distancia del centro. */
function punto(angulo: number, radio: number): [number, number] {
  const rad = ((angulo - 90) * Math.PI) / 180;
  return [CX + radio * Math.cos(rad), CY + radio * Math.sin(rad)];
}

const n = (valor: number): string => valor.toFixed(2);

export function crearMedidorTipos(inicial: EstadoMedidor): MedidorTipos {
  const arco = `M${CX - RADIO},${CY}A${RADIO},${RADIO} 0 0 1 ${CX + RADIO},${CY}`;
  const relleno = svg('path', {
    class: 'medidor-tipos__relleno',
    d: arco,
    pathLength: 1,
    'stroke-width': GRUESO,
  });
  const escala = svg('g', { class: 'medidor-tipos__escala' });
  const recomendado = svg('path', { class: 'medidor-tipos__recomendado', d: 'M0,0l5,-8h-10z' });
  const sombra = svg('line', {
    class: 'medidor-tipos__sombra',
    x1: CX,
    y1: CY,
    x2: CX,
    y2: CY - RADIO + 9,
  });
  const aguja = svg(
    'g',
    { class: 'medidor-tipos__aguja' },
    svg('path', { d: `M${CX - 3.4},${CY}L${CX},${CY - RADIO + 8}L${CX + 3.4},${CY}z` }),
    svg('circle', { cx: CX, cy: CY, r: 6 }),
  );
  const elemento = svg(
    'svg',
    { class: 'medidor-tipos', viewBox: `0 0 ${ANCHO} ${ALTO}`, role: 'img' },
    svg('path', { class: 'medidor-tipos__fondo', d: arco, 'stroke-width': GRUESO }),
    relleno,
    escala,
    recomendado,
    sombra,
    aguja,
  );

  let maximo = 0;
  /** La parte del arco (0 a 1) que marcaba la última vez. */
  let antes = 0;
  const girar = (parte: number): string => `rotate(${n(-90 + 180 * parte)}deg)`;

  const poner = ({ tipo, prueba = null, recomendado: pide = null }: EstadoMedidor): void => {
    const visto = prueba ?? tipo;
    const nuevo = maximoDelMedidor([tipo, visto, pide ?? 0]);
    if (nuevo !== maximo) {
      // (Al cambiar de escala, la aguja sale de donde estaría en la nueva.)
      antes = Math.min(1, (antes * maximo) / nuevo);
      maximo = nuevo;
      escala.replaceChildren(
        ...[0, 0.25, 0.5, 0.75, 1].map((parte) => {
          const angulo = -90 + 180 * parte;
          const [x1, y1] = punto(angulo, RADIO - GRUESO / 2 - 2);
          const [x2, y2] = punto(angulo, RADIO - GRUESO / 2 - 6);
          return svg('line', { x1: n(x1), y1: n(y1), x2: n(x2), y2: n(y2) });
        }),
        svg('text', { x: CX - RADIO, y: ALTO - 1, 'text-anchor': 'middle' }, '0'),
        svg('text', { x: CX + RADIO, y: ALTO - 1, 'text-anchor': 'middle' }, String(maximo)),
      );
    }
    const parte = Math.min(1, Math.max(0, visto / maximo));
    aguja.style.transform = girar(parte);
    relleno.style.strokeDashoffset = n(1 - parte);
    if (Math.abs(parte - antes) > 1e-4 && prueba === null) {
      // Con un poco de rebote, como una aguja de verdad.
      void animar(
        aguja,
        [{ transform: girar(antes) }, { transform: girar(parte) }],
        DURACION,
        'cubic-bezier(0.3, 1.5, 0.5, 1)',
      );
      void animar(
        relleno,
        [{ strokeDashoffset: n(1 - antes) }, { strokeDashoffset: n(1 - parte) }],
        DURACION,
      );
    }
    antes = parte;
    sombra.style.transform = girar(Math.min(1, tipo / maximo));
    sombra.setAttribute('visibility', prueba === null ? 'hidden' : 'visible');
    if (pide === null) recomendado.setAttribute('visibility', 'hidden');
    else {
      const angulo = anguloDe(pide, maximo);
      const [x, y] = punto(angulo, RADIO + GRUESO / 2 + 1);
      recomendado.setAttribute('visibility', 'visible');
      recomendado.setAttribute('transform', `translate(${n(x)},${n(y)}) rotate(${n(angulo)})`);
    }
    elemento.setAttribute(
      'aria-label',
      t(pide === null ? 'juego.banco.medidor' : 'juego.banco.medidorRecomendado', {
        tipo: textoTipo(visto),
        recomendado: textoTipo(pide ?? 0),
      }),
    );
  };
  poner(inicial);
  return { elemento, poner };
}
