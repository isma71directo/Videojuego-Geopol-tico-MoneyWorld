/**
 * Los acuerdos migratorios con otros países (tarea f35-t4; decisión del jugador, 24/12/2026): se negocian
 * en una reunión con su líder, a cambio de dinero o de más visados, y se firman unas semanas después.
 *
 * - **Frenar las salidas:** el otro país vigila sus fronteras y entran menos personas sin permiso. Vale
 *   más, cuantos más de los que entran vienen de allí; si hay una huida, retiene a parte.
 * - **Enviar trabajadores:** llegan cada año con visado, además de los que permite la ley.
 *
 * Motor puro, sin interfaz; parámetros en «migratorios», en src/sim/config/reuniones.json.
 */
import config from './config/reuniones.json';
import { habitantes } from './demografia';
import { mundoMigratorio, puestosDeFuera } from './migracion';
import type { EstadoPais, Partida } from './partida';

const M = config.migratorios;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

const LIBRES = new Set(M.librePaso.split(' '));
/** ¿Se puede entrar de un país a otro sin permiso ni visado? */
const hayLibrePaso = (a: string, b: string): boolean => LIBRES.has(a) && LIBRES.has(b);

const rentaDe = ({ economia, demografia }: EstadoPais): number =>
  economia && demografia ? economia.pib / Math.max(1, habitantes(demografia)) : 0;

/** La renta por habitante de otro país frente a la del jugador (1: igual). */
export function rentaFrenteALaPropia(partida: Pick<Partida, 'paises' | 'jugador'>, pais: string) {
  const propia = rentaDe(partida.paises[partida.jugador.paisId]!);
  const suya = partida.paises[pais] ? rentaDe(partida.paises[pais]!) : 0;
  return propia > 0 && suya > 0 ? suya / propia : 1;
}

/** De los que entran sin permiso, los que vienen de un país o pasan por él (tanto por uno). */
export function parteQueViene(partida: Pick<Partida, 'paises' | 'jugador'>, pais: string): number {
  const { migracion } = partida.paises[partida.jugador.paisId]!;
  const parte = migracion?.base.origenes?.find(([id]) => id === pais)?.[1] ?? 0;
  if (hayLibrePaso(partida.jugador.paisId, pais)) return 0;
  const { porOrigen, maxima, rentaIgual } = M.salidas;
  const pobre = entre((rentaIgual - rentaFrenteALaPropia(partida, pais)) / 0.4, 0, 1);
  return Math.min(maxima, porOrigen * parte * pobre);
}

/** Los trabajadores que enviaría un país al año, si hay empleos para ellos (personas). */
export function trabajadoresQueEnviaria(
  partida: Pick<Partida, 'paises' | 'jugador'>,
  pais: string,
): number {
  const estado = partida.paises[partida.jugador.paisId]!;
  const { migracion } = estado;
  const otro = partida.paises[pais];
  const { rentaMaxima, deHabitantes, deEntradas, minimo } = M.trabajadores;
  if (!migracion || !otro?.demografia || hayLibrePaso(partida.jugador.paisId, pais)) return 0;
  if (rentaFrenteALaPropia(partida, pais) > rentaMaxima) return 0;
  const n = Math.min(
    deHabitantes * habitantes(otro.demografia),
    deEntradas * (migracion.base.politica.entradas * migracion.base.politica.trabajo),
    puestosDeFuera(estado, mundoMigratorio(partida)) - migracion.alAnio.trabajo,
  );
  return n >= minimo ? Math.round(n / 100) * 100 : 0;
}

/** Un país con el que se puede acordar algo, y lo que traería al año (personas). */
export interface AcuerdoPosible {
  pais: string;
  /** Las entradas sin permiso que se evitarían. */
  frena: number;
  trabajadores: number;
}

/** Con qué países de los que viene gente se puede acordar algo, del que más serviría al que menos. */
export function acuerdosPosibles(partida: Pick<Partida, 'paises' | 'jugador'>): AcuerdoPosible[] {
  const { migracion } = partida.paises[partida.jugador.paisId]!;
  const { irregulares } = config.peticiones.frenarSalidas;
  const entran = migracion?.alAnio.irregular ?? 0;
  return (migracion?.base.origenes ?? [])
    .map(([pais]) => ({
      pais,
      frena: tieneSentido(partida, pais, 'frenarSalidas')
        ? Math.round(irregulares * parteQueViene(partida, pais) * entran)
        : 0,
      trabajadores: trabajadoresQueEnviaria(partida, pais),
    }))
    .filter(({ frena, trabajadores }) => frena > 0 || trabajadores > 0)
    .sort((a, b) => b.frena + b.trabajadores - (a.frena + a.trabajadores));
}

/** ¿Sirve de algo pedirle esto a un país? */
export const tieneSentido = (
  partida: Pick<Partida, 'paises' | 'jugador'>,
  pais: string,
  pide: 'frenarSalidas' | 'trabajadores',
): boolean =>
  pide === 'trabajadores'
    ? trabajadoresQueEnviaria(partida, pais) > 0
    : parteQueViene(partida, pais) >= M.salidas.minima;

/** La parte de los que huyen de un país que llega al del jugador, si hay un acuerdo para frenarlos. */
export function hayFrenoDeSalidas(partida: Partida, de: string): number {
  const { acuerdos = [] } = partida.paises[partida.jugador.paisId]?.reuniones ?? {};
  const hay = acuerdos.some(
    (a) => a.pide === 'frenarSalidas' && a.con === `lider-${de}` && a.hasta > partida.fecha,
  );
  return hay ? 1 - M.salidas.enUnaHuida : 1;
}
