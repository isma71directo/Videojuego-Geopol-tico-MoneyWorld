/**
 * Cómo gobierna la IA (ajuste f20-a4; decisión del jugador: no todos los países tienen que mejorar,
 * y algunos no deberían salvo que intervenga otro país, el jugador o un suceso).
 *
 * - Cada país de la IA tiene una **gestión** de 0 a 1: la calidad de sus instituciones más el azar
 *   de la partida. Cambia con cada gobierno (cada pocos años; provisional hasta las elecciones).
 * - Una mala gestión desgasta la productividad y descuadra el presupuesto; una buena, al revés.
 * - **Intervención:** mientras dura un rescate del FMI o una ayuda con condiciones, el país está
 *   tutelado y gestiona mejor. Al acabar, vuelve a depender de su gobierno.
 * - El país del jugador no tiene gestión: lo gobierna el jugador.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/gestion.json.
 */
import { ayudaActiva } from './acreedores';
import type { Azar } from './azar';
import config from './config/gestion.json';
import type { MercadoDeuda } from './deuda';
import type { Sistema } from './motor';
import type { EstadoPais } from './partida';

/** El gobierno de un país de la IA: cómo gestiona y hasta cuándo gobierna. */
export interface GobiernoIa {
  gestion: number;
  /** El día en que lo releva otro. */
  hasta: string;
}

export type NivelGestion = 'buena' | 'regular' | 'mala';

const entre0y1 = (n: number): number => Math.min(1, Math.max(0, n));

export function nivelGestion(gestion: number): NivelGestion {
  if (gestion >= config.buena) return 'buena';
  return gestion < config.mala ? 'mala' : 'regular';
}

/** La calidad de las instituciones de un país en 2010 (de 0 a 1): a lo que tiende su gestión. */
export function calidadDelGobierno(
  id: string,
  mercado: Pick<MercadoDeuda, 'pibPerCapita2010' | 'estabilidad'> | null,
): number {
  const c = config.calidad;
  if (!mercado) return c.base;
  const ajuste = (config.ajustes as Record<string, number>)[id] ?? 0;
  return entre0y1(
    c.base +
      c.renta * Math.log(Math.max(200, mercado.pibPerCapita2010) / c.rentaReferencia) +
      (c.estabilidad * mercado.estabilidad) / 50 +
      ajuste,
  );
}

/** `fecha` más unos meses, el día 1. */
function dentroDe(fecha: string, meses: number): string {
  const total = Number(fecha.slice(0, 4)) * 12 + Number(fecha.slice(5, 7)) - 1 + meses;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}-01`;
}

/** Un gobierno nuevo: lo que da el país, con el azar de la partida. */
export function gobiernoNuevo(calidad: number, fecha: string, azar: Azar): GobiernoIa {
  const [min, max] = config.mesesGobierno as [number, number];
  return {
    gestion: entre0y1(calidad + config.variacion * azar.normal()),
    hasta: dentroDe(fecha, azar.entero(min, max)),
  };
}

/** ¿Está tutelado desde fuera? (Un rescate del FMI o una ayuda con objetivo de déficit.) */
export function tutelado(mercado: Pick<MercadoDeuda, 'programa' | 'ayuda'> | null): boolean {
  if (!mercado) return false;
  if (mercado.programa?.tipo === 'fmi') return true;
  return ayudaActiva(mercado.ayuda) && mercado.ayuda!.objetivoDeficit !== null;
}

/** La gestión que cuenta este mes: la de su gobierno, algo mejor si está tutelado. */
export function gestionEfectiva(
  gobierno: GobiernoIa,
  mercado: Pick<MercadoDeuda, 'programa' | 'ayuda'> | null,
): number {
  const { gestion } = gobierno;
  if (!tutelado(mercado)) return gestion;
  return Math.max(gestion, Math.min(config.topeTutela, gestion + config.mejoraTutela));
}

/** Da a un país de la IA su primer gobierno, y su gestión a la economía. */
export function estrenarGobierno(id: string, estado: EstadoPais, fecha: string, azar: Azar): void {
  if (!estado.economia) return;
  estado.gobierno = gobiernoNuevo(calidadDelGobierno(id, estado.mercado), fecha, azar);
  estado.economia.gestion = gestionEfectiva(estado.gobierno, estado.mercado);
}

/**
 * Sistema de los gobiernos de la IA: cada mes, antes de la economía. Los países que aún no tienen
 * (partidas de una versión anterior) reciben el suyo.
 */
export const sistemaGobiernos: Sistema = (pasos, partida, azar) => {
  const mensual = pasos.find((paso) => paso.ritmo === 'mensual');
  if (!mensual) return;
  for (const [id, estado] of Object.entries(partida.paises)) {
    if (!estado.economia) continue;
    if (id === partida.jugador.paisId) {
      delete estado.economia.gestion;
      continue;
    }
    if (!estado.gobierno || mensual.fecha >= estado.gobierno.hasta) {
      estrenarGobierno(id, estado, mensual.fecha, azar);
    }
    estado.economia.gestion = gestionEfectiva(estado.gobierno!, estado.mercado);
  }
};
