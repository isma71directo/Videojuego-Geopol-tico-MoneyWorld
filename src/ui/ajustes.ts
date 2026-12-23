/**
 * Ajustes del jugador que se recuerdan en este navegador (localStorage). Si el navegador no
 * deja guardar (modo privado, almacenamiento bloqueado), se usan los valores por defecto.
 */
import type { PreferenciasAvisos } from '../sim/avisos';

const PREFIJO = 'geopolitica-2010.ajustes.';

export interface Ajustes {
  /** Mostrar el medidor de rendimiento (fps) en el mapa. */
  medidorFps: boolean;
  /** Sonido silenciado (botón del mapa, tecla M o Ajustes). */
  sonidoSilenciado: boolean;
  /** Volumen de los efectos, de 0 a 1. */
  volumenEfectos: number;
  /** Volumen de la música, de 0 a 1 (la música llegará más adelante). */
  volumenMusica: number;
  /** Capa del mapa que se ve al abrirlo (Fase 6): «politica», «riqueza», «paro»… */
  capaMapa: string;
  /** Cuánto se ve el terreno bajo los colores de los países, de 0 a 1 (tarea f6-t3). */
  intensidadTerreno: number;
  /** Brillo suave y animado sobre el mar (tarea f6-t4); con «reducir movimiento» no se ve. */
  brilloAgua: boolean;
  /** Sombra de la noche sobre el mapa en la partida (tarea f11-t4, decisión del jugador). */
  nocheMapa: boolean;
  /** Pausa automática ante sucesos importantes (tarea f13-t3, decisión del jugador). */
  pausaSucesos: boolean;
  /** Qué se hace con cada tipo de aviso (tarea f30-t2; src/sim/avisos.ts). */
  avisos: Partial<PreferenciasAvisos>;
}

const POR_DEFECTO: Ajustes = {
  medidorFps: false,
  sonidoSilenciado: false,
  volumenEfectos: 0.7,
  volumenMusica: 0.5,
  capaMapa: 'politica',
  intensidadTerreno: 0.7,
  brilloAgua: true,
  nocheMapa: true,
  pausaSucesos: true,
  avisos: {},
};

export function leerAjuste<K extends keyof Ajustes>(clave: K): Ajustes[K] {
  try {
    const guardado = localStorage.getItem(PREFIJO + clave);
    if (guardado === null) return POR_DEFECTO[clave];
    const valor = JSON.parse(guardado) as unknown;
    // Un valor de otro tipo (guardado a mano o por una versión antigua) no se usa.
    return typeof valor === typeof POR_DEFECTO[clave] ? (valor as Ajustes[K]) : POR_DEFECTO[clave];
  } catch {
    return POR_DEFECTO[clave];
  }
}

/** Quien quiere enterarse de un ajuste que cambia (la partida, al abrir Ajustes en ella). */
export type EscuchaAjustes = <K extends keyof Ajustes>(clave: K, valor: Ajustes[K]) => void;
const escuchas = new Set<EscuchaAjustes>();

/**
 * Avisa de cada ajuste que cambia (tarea f14-t2: Ajustes se abre también en la partida y lo que
 * se cambia se nota al momento). Devuelve la función para dejar de escuchar.
 */
export function alCambiarAjuste(escucha: EscuchaAjustes): () => void {
  escuchas.add(escucha);
  return () => escuchas.delete(escucha);
}

export function guardarAjuste<K extends keyof Ajustes>(clave: K, valor: Ajustes[K]): void {
  try {
    localStorage.setItem(PREFIJO + clave, JSON.stringify(valor));
  } catch {
    // Sin almacenamiento disponible, el ajuste dura solo esta visita.
  }
  for (const escucha of escuchas) escucha(clave, valor);
}

/**
 * ¿Se muestra el medidor de fps? Sí en desarrollo, con «?fps» en la dirección o si el
 * jugador lo ha activado en Ajustes (o con la tecla F en el mapa).
 */
export function medidorFpsActivo(
  busqueda: string,
  desarrollo: boolean,
  guardado: boolean,
): boolean {
  return desarrollo || new URLSearchParams(busqueda).has('fps') || guardado;
}
