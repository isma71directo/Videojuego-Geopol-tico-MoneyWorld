/** Las piezas que comparten las pantallas de obras y de transporte (Fases 43 y 44). */
import { t } from '../i18n';
import type { AccionGobierno } from '../sim/gobierno';
import type { Partida } from '../sim/partida';
import { nombreRegion } from '../sim/regiones';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import { boton } from './gobierno-piezas';
import { nombrePais } from './hechos-vista';

const v = 'juego.obras';

export interface OpcionesObras {
  partida: Partida;
  decidir: (accion: AccionGobierno) => void;
}

/** El nombre de una región; sin regiones, el del país. */
export const nombreZona = (region: string, partida: Partida): string =>
  region ? nombreRegion(region) : nombrePais(partida.jugador.paisId);

export const meses = (n: number): string =>
  n === 1 ? t(`${v}.unMes`) : t('juego.infraestructuras.meses', { n: String(n) });

/** Dos o tres opciones en una fila. */
export function eleccion<P extends string>(
  nombre: string,
  opciones: readonly P[],
  actual: P,
  de: (p: P) => string,
  alElegir: (p: P) => void,
): HTMLElement {
  return el(
    'div',
    { class: 'obras__eleccion', role: 'group', 'aria-label': nombre },
    el('span', {}, nombre),
    ...opciones.map((p) =>
      boton(
        de(p),
        () => {
          sonar('pestana');
          alElegir(p);
        },
        { 'aria-pressed': String(p === actual), 'data-foco': `obra-${p}` },
      ),
    ),
  );
}

export const redondo = (n: number): number => Math.round(10 * n) / 10;
/** «73 → 78»; si no cambia, «73». */
export const deAa = (a: string, b: string): string => (a === b ? a : `${a} → ${b}`);
