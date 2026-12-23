/**
 * Lo que puede hacer el Consejo de Ministros en cada país (Fase 29; decisión del jugador, 22/12/2026:
 * depende de su sistema político y de sus leyes). Con decretos leyes en España o Italia, por la vía
 * de urgencia en Alemania o el Reino Unido, con órdenes ejecutivas en Estados Unidos, por decreto
 * donde no hay un Parlamento que decida, y con sus propias reglas en Suiza.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/sistemas-politicos.json.
 */
import config from './config/sistemas-politicos.json';
import type { Ministerio } from './presupuesto';

/** Cómo se aprueba una medida (lo que es competencia del Gobierno, por acuerdo del Consejo). */
export const VIAS = ['acuerdo', 'decreto', 'orden', 'decretoLey', 'urgente', 'proyecto'] as const;
export type Via = (typeof VIAS)[number];

export interface SistemaPolitico {
  /** ¿Es un régimen cerrado, en el que los ministros salen de un grupo? */
  cerrado: boolean;
  /** Cómo se aprueba lo que necesita una ley. */
  vias: readonly Via[];
  /** Días para confirmar un decreto ley. */
  plazo: number | null;
  /** ¿Se puede cesar a un ministro? */
  cesar: boolean;
  /** Quién confirma los nombramientos, si alguien. */
  confirma: 'senado' | 'parlamento' | null;
  /** Cómo se fusionan o se suprimen ministerios; null, no se puede. */
  fusionar: 'decreto' | 'ley' | null;
  /** Los ministerios en los que el presidente decide por decreto. */
  reservados: readonly Ministerio[];
  /** ¿Quien lleva Presidencia es el primer ministro? (Donde el presidente reparte el poder con él.) */
  primerMinistro: boolean;
}

interface Reglas {
  vias?: Via[];
  cesar?: boolean;
  confirma?: 'senado' | 'parlamento';
  fusionar?: 'decreto' | 'ley' | null;
  reservados?: Ministerio[];
}

const REGIMENES = config.regimenes as Record<string, Reglas>;
const PAISES = config.paises as Record<string, Reglas>;
const PLAZOS: Readonly<Record<string, number>> = config.plazos;
const CERRADOS: readonly string[] = ['partido-unico', 'monarquia-absoluta', 'junta', 'teocracia'];

/** El sistema de un país; sin régimen (los territorios), como uno parlamentario. */
export function sistemaDe(pais: string, regimen: string | null | undefined): SistemaPolitico {
  const general = REGIMENES[regimen ?? 'parlamentario'] ?? REGIMENES.parlamentario!;
  const propio = PAISES[pais] ?? {};
  const cerrado = CERRADOS.includes(regimen ?? '');
  const plazo = cerrado ? null : (PLAZOS[pais] ?? null);
  const vias = propio.vias ?? general.vias!;
  return {
    cerrado,
    // (Con decretos leyes no hace falta la vía de urgencia ni una orden.)
    vias: plazo ? ['decretoLey', ...vias.filter((v) => v === 'proyecto')] : vias,
    plazo,
    cesar: propio.cesar ?? true,
    confirma: propio.confirma ?? null,
    fusionar: propio.fusionar === undefined ? general.fusionar! : propio.fusionar,
    reservados: propio.reservados ?? general.reservados ?? [],
    primerMinistro: regimen === 'semipresidencial',
  };
}
