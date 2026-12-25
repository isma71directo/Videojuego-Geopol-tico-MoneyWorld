/**
 * Pactar una ley antes de presentarla (fases 37 y 38): la ley laboral y la reforma de las pensiones se preparan,
 * se llevan a una reunión con los sindicatos o los empresarios y, si se firman, tienen más votos y menos huelgas.
 * Si después se presenta otra que les gusta menos, el pacto se rompe y se recuerda.
 *
 * La reunión y su firma están en negociacion.ts y acuerdos.ts. Motor puro; parámetros en config/laboral.json.
 */
import config from './config/laboral.json';
import { sumarMeses } from './efectos';
import { AGENTES, gustaA, type Agente, type CambioLaboral } from './laboral';
import type { EstadoPais } from './partida';
import { gustanPensiones, type CambioPensiones } from './pensiones';

const T = config.pacto;
export type LeyPactable = 'laboral' | 'pensiones';
export type CambioPactable = CambioLaboral | CambioPensiones;
type Estado = Pick<EstadoPais, 'laboral' | 'pensiones'>;

/** Lo que la ley guarda de sus pactos. */
export interface ConPactos<C> {
  /** La ley que se está preparando para negociarla. */
  borrador?: C;
  pactos?: Partial<Record<Agente, { cambio: C; hasta: string }>>;
}

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const redondo = (n: number): number => Math.round(n * 100) / 100 || 0;

/** Lo que guarda cada ley, para tratarlas igual. */
const suya = (estado: Estado, ley: LeyPactable): ConPactos<CambioPactable> | undefined =>
  estado[ley] as ConPactos<CambioPactable> | undefined;
export const borradorDe = (estado: Estado, ley: LeyPactable): CambioPactable | undefined =>
  suya(estado, ley)?.borrador;

/** Los puntos de opinión que da o quita una ley a los sindicatos o a los empresarios. */
export function gustaLaLey(
  estado: Estado,
  ley: LeyPactable,
  quien: Agente,
  cambio: CambioPactable,
): number {
  if (ley === 'laboral') {
    return estado.laboral ? gustaA(quien, estado.laboral, cambio as CambioLaboral) : 0;
  }
  return estado.pensiones ? gustanPensiones(quien, estado.pensiones, cambio as CambioPensiones) : 0;
}

/** Lo que suma o quita la ley preparada a la probabilidad de que acepten pactarla (tanto por uno). */
export function ganasDePactar(estado: Estado, ley: LeyPactable, quien: Agente): number {
  const cambio = borradorDe(estado, ley);
  return cambio
    ? redondo(entre(T.porPunto * gustaLaLey(estado, ley, quien, cambio), T.minimo, T.maximo))
    : 0;
}

/** Se firma el pacto: vale unos meses para la ley que se ha enseñado. */
export function pactar(estado: Estado, ley: LeyPactable, quien: Agente, fecha: string): void {
  const guarda = suya(estado, ley);
  if (!guarda?.borrador) return;
  guarda.pactos = {
    ...guarda.pactos,
    [quien]: { cambio: { ...guarda.borrador }, hasta: sumarMeses(fecha, T.meses) },
  };
}

/** Los pactos que valen hoy para una ley, y los que se rompen si se presenta. */
export function pactosPara(
  estado: Estado,
  ley: LeyPactable,
  cambio: CambioPactable,
  fecha: string,
): { valen: Agente[]; rotos: Agente[] } {
  const pactos = suya(estado, ley)?.pactos ?? {};
  const suyos = AGENTES.filter((quien) => (pactos[quien]?.hasta ?? '') > fecha);
  const gusta = (quien: Agente, x: CambioPactable): number => gustaLaLey(estado, ley, quien, x);
  const vale = (quien: Agente): boolean =>
    gusta(quien, cambio) >= gusta(quien, pactos[quien]!.cambio) - T.margen;
  return { valen: suyos.filter(vale), rotos: suyos.filter((quien) => !vale(quien)) };
}

/** Lo que cuesta romper un pacto: puntos de opinión y de la palabra del Gobierno. */
export const PACTO_ROTO = { opinion: T.roto, palabra: T.palabra } as const;
