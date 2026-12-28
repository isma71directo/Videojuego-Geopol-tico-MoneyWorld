/**
 * Quién no paga aranceles a quién (Fase 57): las uniones aduaneras (config/aranceles.json) y los tratados de libre comercio que
 * ya había en 2010 (config/tratados-2010.json, de scripts/datos/51-tratados.ts). Motor puro, sin interfaz.
 */
import config from './config/aranceles.json';
import datos from './config/tratados-2010.json';
import type { Org } from './organizaciones';
import type { Partida } from './partida';

/** Las uniones aduaneras: sus países comparten los aranceles. */
export type UnionAduanera = keyof typeof config.uniones;
export const UNIONES_ADUANERAS = Object.keys(config.uniones) as UnionAduanera[];
export const esUnionAduanera = (aduana: string): aduana is UnionAduanera =>
  aduana in config.uniones;
/** Quién está en cada una. */
interface Reparto {
  miembros: Readonly<Record<UnionAduanera, readonly string[]>>;
  de: ReadonlyMap<string, UnionAduanera>;
}
const repartir = (miembros: Reparto['miembros']): Reparto => ({
  miembros,
  de: new Map(
    UNIONES_ADUANERAS.flatMap((union) => miembros[union].map((id) => [id, union] as const)),
  ),
});
const EN_2010 = repartir(
  Object.fromEntries(
    Object.entries(config.uniones).map(([union, ids]) => [union, ids.split(' ')]),
  ) as unknown as Reparto['miembros'],
);
/** Las que son también una organización: se está en la unión mientras se es miembro (Fase 62). */
export const UNIONES_DE_ORG = { ue: 'UE', mercosur: 'MERCOSUR' } as const satisfies Partial<
  Record<Org, UnionAduanera>
>;
export type ConUniones = Pick<Partida, 'organizaciones'>;
const vistos = new WeakMap<object, Reparto>();
/** El reparto de hoy. (Los cambios de miembros se guardan siempre en un objeto nuevo.) */
function deHoy({ organizaciones: orgs }: ConUniones): Reparto {
  if (!orgs) return EN_2010;
  const visto = vistos.get(orgs);
  if (visto) return visto;
  const miembros: Record<UnionAduanera, readonly string[]> = { ...EN_2010.miembros };
  let igual = true;
  for (const [org, union] of Object.entries(UNIONES_DE_ORG)) {
    const { entran = {}, salen = {} } = orgs[org as keyof typeof UNIONES_DE_ORG] ?? {};
    const [nuevos, idos] = [Object.keys(entran), Object.keys(salen)];
    if (!nuevos.length && !idos.length) continue;
    igual = false;
    // (Quien entra deja la unión en la que estuviera.)
    for (const otra of UNIONES_ADUANERAS)
      miembros[otra] = miembros[otra].filter((id) => !nuevos.includes(id));
    miembros[union] = [...miembros[union].filter((id) => !idos.includes(id)), ...nuevos].sort();
  }
  const reparto = igual ? EN_2010 : repartir(miembros);
  vistos.set(orgs, reparto);
  return reparto;
}
/** Quién decide los aranceles de un país: su unión o él mismo («ESP» → «UE»; «USA» → «USA»). */
export const aduanaDe = (partida: ConUniones, pais: string): string =>
  deHoy(partida).de.get(pais) ?? pais;
export const unionAduaneraDe = (partida: ConUniones, pais: string): UnionAduanera | null =>
  deHoy(partida).de.get(pais) ?? null;
/** El arancel medio que tenía su unión en 2010 (%), si estaba en una: el mismo en todos sus países. */
export function arancelComun2010(pais: string): number | undefined {
  const union = EN_2010.de.get(pais);
  return union ? config.comun2010[union] : undefined;
}
/** Los países que han entrado en una unión o han salido de ella, sus uniones y quien tiene tratados con la Unión Europea. */
export function losQueCambianDeUnion(partida: ConUniones): string[] {
  const { de } = deHoy(partida);
  if (de === EN_2010.de) return [];
  const van = new Set<string>();
  for (const id of new Set([...de.keys(), ...EN_2010.de.keys()])) {
    const [antes, hoy] = [EN_2010.de.get(id), de.get(id)];
    if (antes === hoy) continue;
    for (const x of [id, antes, hoy]) if (x) van.add(x);
  }
  if (van.has('UE')) for (const id of CON.get('UE') ?? []) van.add(id);
  return [...van];
}
/** Los países de una aduana: los de la unión, o el país. */
export const paisesDeLaAduana = (partida: ConUniones, aduana: string): readonly string[] =>
  esUnionAduanera(aduana) ? deHoy(partida).miembros[aduana] : [aduana];

const enLaOmc = new Set(datos.fueraDeLaOmc.split(' '));
/** ¿Está en la Organización Mundial del Comercio? (Allí se denuncian las barreras.) */
export const estaEnLaOmc = (pais: string): boolean => !enLaOmc.has(pais);

const CON = new Map<string, Set<string>>();
const unir = (a: string, b: string): void => {
  for (const [x, y] of [
    [a, b],
    [b, a],
  ] as const) {
    let suyos = CON.get(x);
    if (!suyos) CON.set(x, (suyos = new Set()));
    suyos.add(y);
  }
};
for (const [de, lista] of Object.entries(datos.con)) for (const a of lista.split(' ')) unir(de, a);
/** Los territorios que dependen de otro país, y de cuál. */
const DEPENDE = datos.dependen as Readonly<Record<string, string>>;
export const deQuienDepende = (pais: string): string => DEPENDE[pais] ?? pais;
/** ¿Decide su política comercial? (Los territorios que dependen de otro país, no: ni la cambian ni responden.) */
export const decidePorSuCuenta = (aduana: string): boolean => !(aduana in DEPENDE);
const mismoPais = (a: string, b: string): boolean => DEPENDE[a] === b || DEPENDE[b] === a;
/** ¿Hay un tratado de los de 2010 entre dos países, o entre sus uniones? (Los de la Unión Europea valen para quien está en ella.) */
const deLosDe2010 = (x: string, y: string, a: string, b: string): boolean =>
  CON.get(x === 'UE' ? x : a)?.has(y === 'UE' ? y : b) ?? false;
export const teniaTratado = (a: string, b: string): boolean =>
  deLosDe2010(EN_2010.de.get(a) ?? a, EN_2010.de.get(b) ?? b, a, b);
/** ¿Se vendían sin aranceles el uno al otro en 2010? */
export const sinArancelesEn2010 = (a: string, b: string): boolean =>
  (EN_2010.de.get(a) ?? a) === (EN_2010.de.get(b) ?? b) || teniaTratado(a, b) || mismoPais(a, b);
/** ¿Y hoy, por estar en la misma unión o por un tratado de los de entonces? */
export function sinAranceles(partida: ConUniones, a: string, b: string): boolean {
  const [x, y] = [aduanaDe(partida, a), aduanaDe(partida, b)];
  if (x === y || mismoPais(a, b)) return true;
  // (Quien sale de una unión no se queda con lo que tenía por estar en ella.)
  const antes = EN_2010.de.get(a);
  return !(antes && antes === EN_2010.de.get(b)) && deLosDe2010(x, y, a, b);
}
