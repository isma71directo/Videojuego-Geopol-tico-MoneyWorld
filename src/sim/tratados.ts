/**
 * Quién no paga aranceles a quién (Fase 57): las uniones aduaneras (config/aranceles.json) y los tratados de libre comercio que
 * ya había en 2010 (config/tratados-2010.json, de scripts/datos/51-tratados.ts). Motor puro, sin interfaz.
 */
import config from './config/aranceles.json';
import datos from './config/tratados-2010.json';

/** Las uniones aduaneras: sus países comparten los aranceles. */
export type UnionAduanera = keyof typeof config.uniones;
export const UNIONES_ADUANERAS = Object.keys(config.uniones) as UnionAduanera[];
const MIEMBROS = Object.fromEntries(
  Object.entries(config.uniones).map(([union, ids]) => [union, ids.split(' ')]),
) as unknown as Readonly<Record<UnionAduanera, readonly string[]>>;
const UNION_DE = new Map(
  UNIONES_ADUANERAS.flatMap((union) => MIEMBROS[union].map((id) => [id, union] as const)),
);
/** Quién decide los aranceles de un país: su unión o él mismo («ESP» → «UE»; «USA» → «USA»). */
export const aduanaDe = (pais: string): string => UNION_DE.get(pais) ?? pais;
export const unionAduaneraDe = (pais: string): UnionAduanera | null => UNION_DE.get(pais) ?? null;
export const esUnionAduanera = (aduana: string): aduana is UnionAduanera =>
  aduana in config.uniones;
/** El arancel medio que tenía su unión en 2010 (%), si está en una: el mismo en todos sus países. */
export function arancelComun2010(pais: string): number | undefined {
  const union = unionAduaneraDe(pais);
  return union ? config.comun2010[union] : undefined;
}
/** Los países de una aduana: los de la unión, o el país. */
export const paisesDeLaAduana = (aduana: string): readonly string[] =>
  esUnionAduanera(aduana) ? MIEMBROS[aduana] : [aduana];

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
for (const [de, lista] of Object.entries(datos.con)) {
  for (const a of lista.split(' ')) {
    for (const uno of de === 'UE' ? MIEMBROS.UE : [de]) unir(uno, a);
  }
}
/** Los territorios que dependen de otro país, y de cuál. */
const DEPENDE = datos.dependen as Readonly<Record<string, string>>;
export const deQuienDepende = (pais: string): string => DEPENDE[pais] ?? pais;
/** ¿Decide su política comercial? (Los territorios que dependen de otro país, no: ni la cambian ni responden.) */
export const decidePorSuCuenta = (aduana: string): boolean => !(aduana in DEPENDE);
const mismoPais = (a: string, b: string): boolean => DEPENDE[a] === b || DEPENDE[b] === a;
/** ¿Había en 2010 un tratado de libre comercio entre dos países? */
export const teniaTratado = (a: string, b: string): boolean => CON.get(a)?.has(b) ?? false;
/** ¿Venden sin aranceles el uno al otro? */
export const sinAranceles = (a: string, b: string): boolean =>
  aduanaDe(a) === aduanaDe(b) || teniaTratado(a, b) || mismoPais(a, b);
