/**
 * Los avisos (tarea f30-t2; decisión del jugador: para cada tipo se elige si para la partida, sale en una
 * tarjeta, solo se guarda o no se cuenta, con tres modelos preparados). Aquí se decide de qué tipo es cada
 * suceso y qué se hace con él: el motor lo usa para saber si se para y la pantalla, para contarlo. Lo que
 * se guarda queda en la partida, para leerlo después en el centro de notificaciones. Las decisiones
 * (una crisis de deuda, por ejemplo) paran siempre: no se pueden dejar para luego.
 */
import { claseDe, type Acontecimiento } from './acontecimientos';
import config from './config/avisos.json';
import type { Suceso } from './sucesos';

/** Qué se hace con un aviso, de más a menos. */
export const NIVELES_AVISO = ['para', 'tarjeta', 'guarda', 'nada'] as const;
export type NivelAviso = (typeof NIVELES_AVISO)[number];

export type TipoAviso = keyof typeof config.modelos.importante;
export const TIPOS_AVISO = Object.keys(config.modelos.importante) as TipoAviso[];

/** Lo elegido para un tipo (`graves` falta en los que no distinguen). */
export interface PreferenciaAviso {
  graves?: NivelAviso;
  leves: NivelAviso;
}
export type PreferenciasAvisos = Record<TipoAviso, PreferenciaAviso>;

export type ModeloAvisos = keyof typeof config.modelos;
export const MODELOS_AVISOS = Object.keys(config.modelos) as ModeloAvisos[];
/** Los modelos preparados: todo, lo importante (con el que se empieza) y lo mínimo. */
export const MODELO_AVISOS = config.modelos as Record<ModeloAvisos, PreferenciasAvisos>;

const vale = (nivel: unknown): nivel is NivelAviso => NIVELES_AVISO.includes(nivel as NivelAviso);

/** Unas preferencias completas: lo que falte o no se entienda, como en «lo importante». */
export function completarPreferencias(guardadas: unknown): PreferenciasAvisos {
  const suyas = (guardadas ?? {}) as Partial<Record<TipoAviso, Partial<PreferenciaAviso>>>;
  return Object.fromEntries(
    TIPOS_AVISO.map((tipo) => {
      const base = MODELO_AVISOS.importante[tipo];
      const suya = suyas[tipo];
      return [
        tipo,
        {
          ...(base.graves ? { graves: vale(suya?.graves) ? suya.graves : base.graves } : {}),
          leves: vale(suya?.leves) ? suya.leves : base.leves,
        },
      ];
    }),
  ) as PreferenciasAvisos;
}

/** ¿Son las de algún modelo? */
export const modeloDe = (preferencias: PreferenciasAvisos): ModeloAvisos | null =>
  MODELOS_AVISOS.find((modelo) =>
    TIPOS_AVISO.every(
      (tipo) =>
        MODELO_AVISOS[modelo][tipo].graves === preferencias[tipo].graves &&
        MODELO_AVISOS[modelo][tipo].leves === preferencias[tipo].leves,
    ),
  ) ?? null;

/** Las crisis que son de los bancos, la bolsa o la vivienda. */
const DE_LOS_BANCOS: ReadonlySet<string> = new Set([
  'crisisBancaria',
  'crisisVivienda',
  'desplomeBolsa',
]);

/** De qué tipo es algo que ha pasado, visto desde el país del jugador. */
export function tipoDelHecho(hecho: Acontecimiento, propio: string): TipoAviso {
  if (hecho.moneda || (hecho.banco && !hecho.votacion)) return 'moneda';
  if (hecho.pais !== propio) return 'paises';
  if (hecho.reunion) return 'reuniones';
  // (Una epidemia llega como una catástrofe: Fase 40.)
  if (hecho.epidemia) return 'catastrofes';
  switch (claseDe(hecho.tipo)) {
    case 'catastrofe':
    case 'accidente':
      return 'catastrofes';
    case 'protesta':
      return 'protestas';
    case 'oportunidad':
      return 'oportunidades';
    case 'crisis':
      if (hecho.tipo === 'crisisMoneda') return 'moneda';
      return DE_LOS_BANCOS.has(hecho.tipo) ? 'bancos' : 'economia';
    default:
      // (Las propuestas de los ministros traen la ley que proponen.)
      if (hecho.tipo === 'propuesta' || hecho.tipo === 'choque') return 'ministros';
      // (Y las acciones de cada ministerio.)
      return hecho.accion || (hecho.ministros && !hecho.votacion) ? 'ministros' : 'parlamento';
  }
}

/** De qué tipo es un suceso y si es grave. (Null: los que no son de ninguno, como los de prueba.) */
export function clasificar(
  suceso: Pick<Suceso, 'alerta' | 'hecho' | 'asesor' | 'solicitud' | 'cita' | 'importante'>,
  propio: string,
): { tipo: TipoAviso | null; grave: boolean } {
  const { alerta, hecho, asesor, solicitud, importante } = suceso;
  if (solicitud) return { tipo: 'reuniones', grave: false };
  if (suceso.cita) return { tipo: 'reuniones', grave: true };
  if (asesor) return { tipo: 'asesores', grave: asesor.grave };
  if (hecho) return { tipo: tipoDelHecho(hecho, propio), grave: importante };
  return { tipo: alerta ? 'economia' : null, grave: importante };
}

/** Qué se hace con un aviso de un tipo. */
export function nivelDe(
  preferencias: PreferenciasAvisos,
  tipo: TipoAviso | null,
  grave: boolean,
): NivelAviso {
  if (!tipo) return grave ? 'para' : 'nada';
  const { graves, leves } = preferencias[tipo];
  return grave ? (graves ?? leves) : leves;
}

/** ¿Para la partida un suceso? */
export const paraLaPartida = (
  suceso: Suceso,
  preferencias: PreferenciasAvisos,
  propio: string,
): boolean => {
  if (suceso.decision) return true;
  const { tipo, grave } = clasificar(suceso, propio);
  return nivelDe(preferencias, tipo, grave) === 'para';
};

/** Un aviso guardado, tal como se contó. */
export interface AvisoGuardado {
  id: string;
  tipo: TipoAviso | null;
  grave: boolean;
  fecha: string;
  titulo: string;
  texto: string;
  /** El icono con el que se contó. */
  icono?: string;
  /** A dónde lleva: una pestaña («consejo/asesores»), algo que pasó o el aviso de un asesor. */
  ir?: string;
  hecho?: { pais: string; id: string };
  asesor?: string;
  leido?: boolean;
}

/** Guarda un aviso (el más nuevo, al final); los más viejos se van. */
export function guardarAviso(
  avisos: readonly AvisoGuardado[] | undefined,
  aviso: AvisoGuardado,
): AvisoGuardado[] {
  const otros = (avisos ?? []).filter(({ id }) => id !== aviso.id);
  return [...otros, aviso].slice(-config.maximo);
}

export const sinLeer = (avisos: readonly AvisoGuardado[] | undefined): number =>
  (avisos ?? []).filter(({ leido }) => !leido).length;
