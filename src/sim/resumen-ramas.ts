/** Lo que enseña la pantalla de los sectores (Fase 52). Motor puro, sin interfaz. */
import type { Partida } from './partida';
import {
  cambioDeRamas,
  conRamas,
  costesDeRamas,
  DEL_GRUPO,
  FICHAS,
  porQueCuesta,
  RAMAS,
  sitioDeRama,
  trabajoDeRamas,
  valoresDe2010,
  valoresDeRamas,
  type Entrada,
  type NivelAyuda,
  type Rama,
} from './ramas';

export interface FilaRama {
  rama: Rama;
  /** Lo que produce al año (dólares de 2010) y qué parte es de todo lo que produce el país. */
  valor: number;
  parte: number;
  empleos: number;
  /** Lo que cobra cada trabajador, lo que produce y lo que se invierte en el sector (dólares de 2010 al año). */
  sueldo: number;
  rinde: number;
  inversion: number;
  /** Lo que ha cambiado en un año (solo en el país del jugador) y desde 2010, y lo que cuesta de más producir. */
  cambio: number | null;
  desde2010: number;
  coste: number;
  nivel: NivelAyuda;
  parado: number;
}
/** Los veintiocho sectores de un país, de más a menos. */
export function filasDeRamas(partida: Partida, pais: string): FilaRama[] {
  const estado = partida.paises[pais];
  if (!conRamas(estado)) return [];
  const valores = valoresDeRamas(pais, estado);
  const { empleos, sueldos, inversion } = trabajoDeRamas(estado, valores);
  const cambios = cambioDeRamas(pais, estado);
  const antes = valoresDe2010(pais, estado);
  const costes = costesDeRamas(partida, estado);
  return RAMAS.map((rama, i) => ({
    rama,
    valor: valores[i]!,
    parte: valores[i]! / Math.max(1, estado.economia.pib),
    empleos: Math.round(empleos[i]!),
    sueldo: sueldos[i]!,
    rinde: valores[i]! / Math.max(1, empleos[i]!),
    inversion: inversion[i]!,
    cambio: cambios?.[i] ?? null,
    desde2010: valores[i]! / Math.max(1, antes[i]!) - 1,
    coste: costes[i]!,
    nivel: estado.ramas.ayudas?.[rama]?.nivel ?? 0,
    parado: estado.ramas.parado?.[rama] ?? 0,
  })).sort((a, b) => b.valor - a.valor);
}

/** Los países que más hacen de algo, con su parte del mundo, y el puesto de uno. */
export function quienProduce(
  partida: Partida,
  rama: Rama,
  pais: string,
  cuantos = 5,
): { paises: { pais: string; parte: number }[]; puesto: number; parte: number } {
  const i = sitioDeRama(rama);
  const todos = Object.entries(partida.paises)
    .flatMap(([id, estado]) =>
      conRamas(estado) ? [{ pais: id, vale: valoresDeRamas(id, estado)[i]! }] : [],
    )
    .sort((a, b) => b.vale - a.vale);
  const total = Math.max(
    1,
    todos.reduce((n, x) => n + x.vale, 0),
  );
  const lista = todos.map((x) => ({ pais: x.pais, parte: x.vale / total }));
  const suyo = lista.findIndex((x) => x.pais === pais);
  return {
    paises: lista.slice(0, cuantos),
    puesto: suyo + 1,
    parte: lista[suyo]?.parte ?? 0,
  };
}
/** Qué sectores usan lo que hace uno, y qué parte de sus costes es. */
export const quienLoUsa = (rama: Rama): [rama: Rama, parte: number][] =>
  RAMAS.flatMap((r): [Rama, number][] => {
    const parte = FICHAS[r].usa[rama];
    return parte ? [[r, parte]] : [];
  }).sort((a, b) => b[1] - a[1]);
/** Los sectores del mismo grupo que uno. */
export const delMismoGrupo = (rama: Rama): Rama[] =>
  (DEL_GRUPO.find((lista) => lista.includes(sitioDeRama(rama))) ?? []).map((i) => RAMAS[i]!);

/** Un lazo entre dos sectores: cuánto pesa lo que hace uno en los costes del otro, y si hoy le cuesta más o le falta. */
export interface Lazo {
  de: Rama;
  a: Rama;
  parte: number;
  /** Lo que le encarece producir (tanto por uno). */
  sube: number;
  /** No llega: falta en el mundo o está parado en el país. */
  falta: boolean;
}
/** Quién hace lo que no es un sector (la luz, el petróleo, los minerales). */
const quienHace = (que: Entrada): Rama =>
  que in FICHAS
    ? (que as Rama)
    : que === 'luz'
      ? 'electricidad'
      : que === 'petroleo' || que === 'gas'
        ? 'petroleoGas'
        : 'mineria';
/** Todos los lazos entre los sectores de un país, de más a menos. */
export function lazosDeRamas(partida: Partida, pais: string): Lazo[] {
  const estado = partida.paises[pais];
  if (!conRamas(estado)) return [];
  const { parado, compran } = estado.ramas;
  const noLlega = (rama: Rama): boolean =>
    (parado?.[rama] ?? 0) > 0 ||
    (!compran?.[rama] && (partida.ramas?.falta[sitioDeRama(rama)] ?? 0) > 0);
  return RAMAS.flatMap((a) => {
    const suyos = new Map<Rama, Lazo>();
    for (const [que, parte, sube] of porQueCuesta(partida, estado, a)) {
      const de = quienHace(que);
      if (de === a) continue;
      const lazo = suyos.get(de) ?? { de, a, parte: 0, sube: 0, falta: noLlega(de) };
      lazo.parte += parte;
      lazo.sube += parte * sube;
      suyos.set(de, lazo);
    }
    return [...suyos.values()];
  }).sort((x, y) => y.parte - x.parte);
}
