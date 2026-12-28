/**
 * Los desplegables de la lista del despacho (petición del jugador, 27/12/2026): cuando una sección
 * trata de varias cosas iguales (organizaciones, países, regiones, sectores…), se escogen en la
 * lista de la izquierda y las pestañas de la derecha son las de lo escogido.
 *
 * - Cada sección da sus líneas en grupos, y dice cuál está escogida.
 * - Lo que no es de una sola va en la primera línea, «General», con sus propias pestañas.
 */

/** Una línea del desplegable: una organización, un país, una región… */
export interface Linea {
  id: string;
  nombre: string;
  /** El nombre entero, para la cabecera (si en la lista va abreviado). */
  titulo?: string;
  /** Su icono o su bandera. */
  dibujo?: () => Element;
  /** Una cifra a la derecha, y si es buena o mala. */
  detalle?: string;
  tono?: 'bien' | 'mal' | undefined;
  /** Espera algo del jugador: qué. */
  avisa?: string | undefined;
}
export interface GrupoLineas {
  id: string;
  titulo?: string;
  lineas: readonly Linea[];
  /** Empieza recogido. */
  cerrado?: boolean;
}
export interface Desplegable {
  grupos: () => readonly GrupoLineas[];
  /** La línea escogida (`GENERAL`, si es la de todo). */
  elegida: () => string;
  elegir: (id: string) => void;
  /** Las pestañas de una línea; si no lo dice, todas. */
  pestanas?: (id: string) => readonly string[];
  /** Escoge la línea en la que se ve una pestaña, si no se ve en la que está. */
  aPestana?: (pestana: string) => void;
  /** Las que no salen en la lista, para escogerlas de otra. */
  otras?: { texto: string; opciones: () => (readonly [string, string])[] };
}
/** La línea de lo que no es de una sola. */
export const GENERAL = '';

const puestos = new Map<string, Desplegable>();
/** Pone (o quita, con `null`) el desplegable de una sección. */
export function ponerDesplegable(elemento: string, desplegable: Desplegable | null): void {
  if (desplegable) puestos.set(elemento, desplegable);
  else puestos.delete(elemento);
}
export const quitarDesplegables = (): void => puestos.clear();
export const desplegableDe = (elemento: string): Desplegable | undefined => puestos.get(elemento);

/** Las líneas de un desplegable, sin sus grupos. */
export const lineasDe = (desplegable: Desplegable): Linea[] =>
  desplegable.grupos().flatMap((grupo) => grupo.lineas);

/** ¿Se ve esta pestaña con la línea que está escogida? */
export function seVe(elemento: string, pestana: string): boolean {
  const d = puestos.get(elemento);
  return d?.pestanas?.(d.elegida()).includes(pestana) ?? true;
}

const oyentes = new Set<() => void>();
/** Avisa cuando algo de la derecha ha cambiado la línea escogida. */
export function alCambiarLineas(f: () => void): () => void {
  oyentes.add(f);
  return () => void oyentes.delete(f);
}
export const avisarLineas = (): void => oyentes.forEach((f) => f());

/** Un desplegable con «General»: recuerda si se está en ella. */
export function conGeneral({
  general,
  delGeneral,
  deLaLinea,
  mirada,
  mirar,
  grupos,
  otras,
}: {
  /** La primera línea y sus pestañas. */
  general: Omit<Linea, 'id'>;
  delGeneral: readonly string[];
  /** Las pestañas de las demás (o de cada una). */
  deLaLinea: readonly string[] | ((id: string) => readonly string[]);
  /** Lo último que se ha mirado. */
  mirada: () => string;
  mirar: (id: string) => void;
  grupos: () => readonly GrupoLineas[];
  otras?: Desplegable['otras'];
}): Desplegable {
  let enGeneral = true;
  const de = (id: string): readonly string[] =>
    id === GENERAL ? delGeneral : typeof deLaLinea === 'function' ? deLaLinea(id) : deLaLinea;
  return {
    grupos: () => [{ id: 'general', lineas: [{ ...general, id: GENERAL }] }, ...grupos()],
    elegida: () => (enGeneral ? GENERAL : mirada()),
    elegir: (id) => {
      enGeneral = id === GENERAL;
      if (!enGeneral) mirar(id);
    },
    pestanas: de,
    aPestana: (pestana) => {
      const vale = (general: boolean): boolean =>
        de(general ? GENERAL : mirada()).includes(pestana);
      if (!vale(enGeneral) && vale(!enGeneral)) enGeneral = !enGeneral;
    },
    ...(otras ? { otras } : {}),
  };
}
