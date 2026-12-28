/**
 * Los tratados de libre comercio y las sanciones que hay entre los países (Fase 57, tarea f57-t3): los que ya había en 2010
 * (tratados.ts), los nuevos, los rotos y las sanciones. Aquí se guarda lo que hay y se mira qué cambia al vender de un país a
 * otro; cómo se negocia está en negociar-tratados.ts, y las sanciones, en decidir-sanciones.ts. Parámetros en
 * config/tratados.json. Motor puro, sin interfaz.
 */
import config from './config/tratados.json';
import votos from './config/votos-organizaciones.json';
import type { Convenio } from './decidir-propuestas';
import type { Partida } from './partida';
import type { Castigo } from './votos-organizaciones';
import {
  aduanaDe,
  losQueCambianDeUnion,
  decidePorSuCuenta,
  paisesDeLaAduana,
  sinAranceles,
  teniaTratado,
} from './tratados';

/** Lo que se negocia en un tratado. */
export const CAPITULOS = ['alimentos', 'industria', 'servicios', 'inversion', 'normas'] as const;
export type Capitulo = (typeof CAPITULOS)[number];
/** Cuánto se abre: nada, en parte o del todo. */
export type Apertura = 0 | 1 | 2;
export const APERTURAS: readonly Apertura[] = [0, 1, 2];
export type Capitulos = Record<Capitulo, Apertura>;

/** Un tratado nuevo entre dos aduanas (países o uniones). */
export interface Tratado {
  entre: [string, string];
  desde: string;
  abre: Capitulos;
}
/** Un tratado de 2010 (o nuevo) que se ha roto. */
export interface TratadoRoto {
  entre: [string, string];
  desde: string;
}
export type NivelSancion = 1 | 2 | 3;
export const NIVELES_SANCION: readonly NivelSancion[] = [1, 2, 3];
/** Por qué se sanciona: que retire sus aranceles contra el país, que deje de reprimir, o nada concreto. */
export type MotivoSancion = 'aranceles' | 'represion';
/** Lo que un país (o una unión) ha puesto a otro: se venden menos el uno al otro. */
export interface Sancion {
  id: string;
  de: string;
  a: string;
  nivel: NivelSancion;
  desde: string;
  motivo?: MotivoSancion;
  /** Cuándo contestará el otro, si piensa hacerlo. */
  contesta?: string;
}
export interface ConTratados {
  tratados?: Tratado[];
  rotos?: TratadoRoto[];
  sanciones?: Sancion[];
  /** Los castigos y los acuerdos de las organizaciones internacionales (Fase 61). */
  castigos?: Castigo[];
  convenios?: Convenio[];
  /** Quién está en cada unión (Fase 62). */
  organizaciones?: Partida['organizaciones'];
}

const E = config.efectos;
const clave = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** Lo que cambia entre dos países por los tratados y las sanciones. */
export interface Trato {
  /** La parte del arancel general que no se paga (0 a 1): en los alimentos y en lo demás. */
  alimentos: number;
  industria: number;
  /** Lo que se abarata vender por lo demás (logaritmo): en todo, y en los servicios. */
  acerca: number;
  servicios: number;
  /** La apertura a las inversiones (0 a 1). */
  invierte: number;
  /** Lo que lo encarecen las sanciones (logaritmo); con embargo, tampoco se vende energía. */
  cierra: number;
  embargo: boolean;
}
const LIBRE: Trato = {
  alimentos: 1,
  industria: 1,
  acerca: 0,
  servicios: 0,
  invierte: 0,
  cierra: 0,
  embargo: false,
};
const NORMAL: Trato = { ...LIBRE, alimentos: 0, industria: 0 };

export interface MapaTratos {
  /** Lo que hay entre dos países. */
  entre(a: string, b: string): Trato;
  /** ¿Ha cambiado algo de un país desde 2010? */
  cambia(pais: string): boolean;
  /** Quién decide sus aranceles. */
  aduana(pais: string): string;
}
function hacerMapa(partida: ConTratados): MapaTratos {
  const { tratados = [], rotos = [], sanciones = [], castigos = [], convenios = [] } = partida;
  const nuevos = new Map(tratados.map((x) => [clave(...x.entre), x]));
  const sinEl = new Set(rotos.map((x) => clave(...x.entre)));
  const tocados = new Set([...tratados, ...rotos].flatMap((x) => x.entre));
  // (Los que han entrado en una unión o han salido de ella.)
  for (const id of losQueCambianDeUnion(partida)) tocados.add(id);
  const castigados = new Map<string, Pick<Sancion, 'nivel'>>();
  for (const s of sanciones) {
    tocados.add(s.de).add(s.a);
    for (const de of paisesDeLaAduana(partida, s.de)) {
      const k = clave(de, s.a);
      if ((castigados.get(k)?.nivel ?? 0) < s.nivel) castigados.set(k, s);
    }
  }
  for (const s of castigos) {
    tocados.add(s.a);
    for (const de of s.quienes) {
      tocados.add(de);
      const k = clave(de, s.a);
      if ((castigados.get(k)?.nivel ?? 0) < s.nivel) castigados.set(k, s);
    }
  }
  // (Los miembros de una organización que han acordado comerciar más entre ellos.)
  const cerca = convenios.filter((x) => x.acuerdo === 'comercio').map((x) => new Set(x.quienes));
  for (const quienes of cerca) for (const id of quienes) tocados.add(id);
  const acercan = (a: string, b: string): number =>
    votos.acuerdos.comercio.acerca * cerca.filter((x) => x.has(a) && x.has(b)).length;
  const base = (a: string, b: string): Trato => {
    const [x, y] = [aduanaDe(partida, a), aduanaDe(partida, b)];
    const k = clave(x, y);
    const nuevo = nuevos.get(k);
    if (nuevo) {
      const { alimentos, industria, servicios, inversion, normas } = nuevo.abre;
      return {
        ...NORMAL,
        alimentos: alimentos / 2,
        industria: industria / 2,
        acerca: (E.normas * normas) / 2,
        servicios: (E.servicios * servicios) / 2,
        invierte: inversion / 2,
      };
    }
    return sinAranceles(partida, a, b) && !(sinEl.has(k) && x !== y) ? LIBRE : NORMAL;
  };
  return {
    entre(a, b) {
      const suyo = base(a, b);
      const mas = cerca.length ? acercan(a, b) : 0;
      const trato = mas ? { ...suyo, acerca: suyo.acerca + mas } : suyo;
      const s = castigados.get(clave(a, b));
      return s
        ? { ...trato, cierra: config.sanciones.cierra[s.nivel]!, embargo: s.nivel === 3 }
        : trato;
    },
    cambia: (pais) => tocados.has(pais) || tocados.has(aduanaDe(partida, pais)),
    aduana: (pais) => aduanaDe(partida, pais),
  };
}
let visto: { de: ConTratados; mapa: MapaTratos } | null = null;
/** Lo que hay entre los países. (Se guarda el último: las listas se cambian enteras, nunca por dentro.) */
export function mapaDe({
  tratados,
  rotos,
  sanciones,
  castigos,
  convenios,
  organizaciones,
}: ConTratados): MapaTratos {
  if (
    visto &&
    visto.de.tratados === tratados &&
    visto.de.rotos === rotos &&
    visto.de.sanciones === sanciones &&
    visto.de.castigos === castigos &&
    visto.de.convenios === convenios &&
    visto.de.organizaciones === organizaciones
  ) {
    return visto.mapa;
  }
  const de = { tratados, rotos, sanciones, castigos, convenios, organizaciones };
  visto = { de, mapa: hacerMapa(de) };
  return visto.mapa;
}

/** El tratado nuevo entre dos aduanas, si lo hay. */
export const tratadoEntre = (partida: ConTratados, a: string, b: string): Tratado | null =>
  partida.tratados?.find(
    (x) => clave(...x.entre) === clave(aduanaDe(partida, a), aduanaDe(partida, b)),
  ) ?? null;
/** ¿Tienen hoy un tratado de libre comercio (o están en la misma unión)? */
export function hayTratado(partida: ConTratados, a: string, b: string): boolean {
  const [x, y] = [aduanaDe(partida, a), aduanaDe(partida, b)];
  if (x === y || tratadoEntre(partida, x, y)) return true;
  if (partida.rotos?.some((r) => clave(...r.entre) === clave(x, y))) return false;
  return paisesDeLaAduana(partida, x).some((i) =>
    paisesDeLaAduana(partida, y).some((j) => sinAranceles(partida, i, j)),
  );
}
/** Con qué países y uniones tiene libre comercio una aduana (sin contar los territorios de otro país). */
export const conQuienHayTratado = (
  partida: ConTratados,
  aduana: string,
  paises: readonly string[],
): string[] =>
  [...new Set(paises.map((id) => aduanaDe(partida, id)))].filter(
    (otra) => otra !== aduana && decidePorSuCuenta(otra) && hayTratado(partida, aduana, otra),
  );
/** ¿Era de los de 2010? */
export const eraDe2010 = (partida: ConTratados, a: string, b: string): boolean =>
  paisesDeLaAduana(partida, aduanaDe(partida, a)).some((i) =>
    paisesDeLaAduana(partida, aduanaDe(partida, b)).some((j) => teniaTratado(i, j)),
  );
/** Las sanciones que hay entre un país (o su unión) y otro. */
export const sancionesEntre = (partida: ConTratados, a: string, b: string): Sancion[] =>
  (partida.sanciones ?? []).filter(
    (s) =>
      ((s.de === a || s.de === aduanaDe(partida, a)) && s.a === b) ||
      ((s.de === b || s.de === aduanaDe(partida, b)) && s.a === a),
  );
/** Todo cerrado: lo mismo en todos los capítulos. */
export const todosA = (n: Apertura): Capitulos =>
  Object.fromEntries(CAPITULOS.map((c) => [c, n])) as Capitulos;
export const algoAbierto = (abre: Capitulos): boolean => CAPITULOS.some((c) => abre[c] > 0);
