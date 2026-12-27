/**
 * La tensión entre dos países (Fase 59; GDD 6.19): llamar al embajador, expulsar diplomáticos y romper relaciones; y a qué
 * Estados en disputa reconoce cada uno. Aquí están las cuentas; lo que se decide, en decidir-tension.ts. Parámetros en
 * config/tension.json. Motor puro, sin interfaz.
 */
import config from './config/tension.json';
import { EN_DISPUTA, reconocia, rotasEn2010 } from './embajadas';
import type { Partida } from './partida';

const T = config.tension;
export type NivelTension = 0 | 1 | 2 | 3;
export const NIVELES_TENSION: readonly NivelTension[] = [0, 1, 2, 3];
export type MotivoTension =
  'aranceles' | 'represion' | 'reconoce' | 'responde' | 'conflicto' | 'espionaje';
/** Lo que ha hecho un país contra otro, y desde cuándo. */
export interface Tension {
  nivel: Exclude<NivelTension, 0>;
  desde: string;
  motivo?: MotivoTension;
}
export type ConTension = Pick<Partida, 'tension' | 'reconocen' | 'restablecidas'>;
export const claveTension = (de: string, a: string): string => `${de}>${a}`;
const parDe = (a: string, b: string): string => (a < b ? `${a} ${b}` : `${b} ${a}`);

export const tensionDe = ({ tension }: ConTension, de: string, a: string): Tension | undefined =>
  tension?.[claveTension(de, a)];
export const nivelDeTension = (partida: ConTension, de: string, a: string): NivelTension =>
  tensionDe(partida, de, a)?.nivel ?? 0;
/** El paso más alto que ha dado uno de los dos. */
export const tensionEntre = (partida: ConTension, a: string, b: string): NivelTension =>
  Math.max(nivelDeTension(partida, a, b), nivelDeTension(partida, b, a)) as NivelTension;
/** Lo que empeora la relación mientras dura. */
export const relacionPorTension = (partida: ConTension, a: string, b: string): number =>
  partida.tension ? T.puntos[tensionEntre(partida, a, b)]! : 0;
/** Lo que se venden de menos el uno al otro (logaritmo). */
export const ventasPorTension = (partida: ConTension, a: string, b: string): number =>
  partida.tension ? T.vende[tensionEntre(partida, a, b)]! : 0;
/** Los países con los que hay tensión. */
export const conQuienHayTension = ({ tension }: ConTension, pais: string): string[] => [
  ...new Set(
    Object.keys(tension ?? {}).flatMap((x) => {
      const [de, a] = x.split('>') as [string, string];
      return de === pais ? [a] : a === pais ? [de] : [];
    }),
  ),
];
/** ¿No hay relaciones diplomáticas? (Las de 2010, si no se han restablecido, o las que se han roto.) */
export const sinRelaciones = (partida: ConTension, a: string, b: string): boolean =>
  tensionEntre(partida, a, b) === 3 ||
  !seReconocen(partida, a, b) ||
  porTaiwan(partida, a, b) ||
  (rotasEn2010(a, b) && !partida.restablecidas?.includes(parDe(a, b)));
/** China no tiene relaciones con quien reconoce a Taiwán. */
export const porTaiwan = (partida: ConTension, a: string, b: string): boolean =>
  (a === 'CHN' && b !== 'TWN' && reconoce(partida, b, 'TWN')) ||
  (b === 'CHN' && a !== 'TWN' && reconoce(partida, a, 'TWN'));
export function apuntarRestablecidas(partida: ConTension, a: string, b: string): void {
  if (rotasEn2010(a, b))
    partida.restablecidas = [...new Set([...(partida.restablecidas ?? []), parDe(a, b)])];
}

// ── Los Estados en disputa ──

export type Estado = keyof typeof config.estados;
export const esEstado = (pais: string): pais is Estado => pais in config.estados;
/** El país que lo considera suyo. */
export const duenoDe = (estado: Estado): string => config.estados[estado].de;
const OTROS = Object.fromEntries(
  Object.entries(config.estados).map(([id, { otros }]) => [
    id,
    Object.fromEntries(
      otros.split(',').map((x): [string, number] => {
        const [pais, puntos] = x.split(' ');
        return [pais!, Number(puntos)];
      }),
    ),
  ]),
) as Record<Estado, Readonly<Record<string, number>>>;
/** Lo que cambia con los demás países al reconocerlo. */
export const otrosQueOpinan = (estado: Estado): Readonly<Record<string, number>> => OTROS[estado];

/** ¿Reconoce hoy un país a otro? */
export const reconoce = ({ reconocen }: ConTension, quien: string, a: string): boolean =>
  reconocen?.[claveTension(quien, a)] ?? reconocia(quien, a);
export const seReconocen = (partida: ConTension, a: string, b: string): boolean =>
  reconoce(partida, a, b) && reconoce(partida, b, a);
/** Lo que cambia la relación por los Estados que uno de los dos ha empezado (o dejado) de reconocer desde 2010. */
export function relacionPorEstados(partida: ConTension, a: string, b: string): number {
  if (!partida.reconocen) return 0;
  let puntos = 0;
  for (const [clave, si] of Object.entries(partida.reconocen)) {
    const [quien, estado] = clave.split('>') as [string, string];
    const con = quien === a ? b : quien === b ? a : null;
    if (con === null || !esEstado(estado)) continue;
    const cambia =
      con === estado
        ? config.suyo
        : con === duenoDe(estado)
          ? config.estados[estado].puntos
          : (OTROS[estado][con] ?? 0);
    puntos += si ? cambia : -cambia / 2;
  }
  return puntos;
}
/** Qué parte de los países del mundo reconoce a un Estado (tanto por uno). */
export function cuantosReconocen(
  partida: ConTension & Pick<Partida, 'paises'>,
  estado: string,
): { cuantos: number; parte: number } {
  const todos = Object.entries(partida.paises).filter(
    ([id, x]) => x.economia && !EN_DISPUTA.includes(id) && x.camara,
  );
  const cuantos = todos.filter(([id]) => reconoce(partida, id, estado)).length;
  return { cuantos, parte: cuantos / Math.max(1, todos.length) };
}
