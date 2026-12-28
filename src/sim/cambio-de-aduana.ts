/**
 * Lo que pasa con los aranceles cuando un país entra en una unión aduanera o sale de ella (Fase 62, tarea f62-t1): al entrar pasa a
 * los aranceles y los tratados de la unión y deja los suyos; al salir se queda con los aranceles que había, pero vuelve a pagar en
 * los países de la unión y pierde los tratados que tenía por estar en ella. Motor puro, sin interfaz.
 */
import { arancelesDe, arancelMedio, GRUPOS, ponerArancel } from './aranceles';
import { conComercio, parteDe } from './comercio';
import config from './config/aranceles.json';
import { hayTratado } from './libre-comercio';
import type { Org } from './organizaciones';
import type { Partida } from './partida';
import { esUnionAduanera, paisesDeLaAduana, UNIONES_DE_ORG, type UnionAduanera } from './tratados';

/** La unión aduanera que va con una organización, si la hay. */
export const unionDe = (org: Org): UnionAduanera | null =>
  org in UNIONES_DE_ORG ? UNIONES_DE_ORG[org as keyof typeof UNIONES_DE_ORG] : null;

/** Un país acaba de entrar en una unión, o de salir de ella: se llama con los miembros ya cambiados. */
export function cambiarDeUnion(partida: Partida, pais: string, entra: boolean, org: Org): void {
  const union = unionDe(org);
  if (!union) return;
  const suyo = (x: { entre: [string, string] }): boolean => x.entre.includes(pais);
  // Lo que se estaba hablando con él ya no vale: habla otro.
  partida.negociaciones = partida.negociaciones?.filter((x) => !suyo(x));
  if (!partida.negociaciones?.length) delete partida.negociaciones;
  if (!entra) return;
  partida.tratados = partida.tratados?.filter((x) => !suyo(x));
  partida.rotos = partida.rotos?.filter((x) => !suyo(x));
  for (const c of ['tratados', 'rotos'] as const) if (!partida[c]?.length) delete partida[c];
  // Sus aranceles especiales y sus cuotas desaparecen, y también lo que la unión tuviera contra él.
  if (partida.aduanas) {
    const quedan = sinEl(partida.aduanas, pais);
    const deLaUnion = quedan[union];
    if (deLaUnion?.contra?.[pais])
      quedan[union] = { ...deLaUnion, contra: sinEl(deLaUnion.contra, pais) };
    partida.aduanas = quedan;
  }
  const estado = partida.paises[pais];
  const otro = paisesDeLaAduana(partida, union)
    .filter((id) => id !== pais)
    .map((id) => partida.paises[id])
    .find(conComercio);
  if (!conComercio(estado) || !otro) return;
  const comunes = arancelesDe(otro);
  for (const g of GRUPOS) ponerArancel(estado, g, comunes[g]);
}

const sinEl = <T>(de: Readonly<Record<string, T>>, id: string): Record<string, T> =>
  Object.fromEntries(Object.entries(de).filter(([x]) => x !== id));

/** Lo que cambiaría para el comercio de un país al entrar en una unión o al salir. */
export interface PrevisionUnion {
  union: UnionAduanera;
  /** La parte de lo que vende fuera que va a la unión (tanto por uno). */
  parte: number;
  /** Lo que cambiaría lo que vende fuera, en total (tanto por uno). */
  ventas: number;
  /** El arancel medio del país, antes y después (%). */
  arancel: [antes: number, despues: number];
}
export function preverUnion(
  partida: Partida,
  pais: string,
  org: Org,
  entra: boolean,
): PrevisionUnion | null {
  const union = unionDe(org);
  const estado = partida.paises[pais];
  if (!union || !esUnionAduanera(union) || !conComercio(estado)) return null;
  const otros = paisesDeLaAduana(partida, union).filter((id) => id !== pais);
  const uno = otros.map((id) => partida.paises[id]).find(conComercio);
  const comun = uno ? arancelMedio(uno) : 0;
  let parte = 0;
  let ventas = 0;
  for (const id of otros) {
    const va = parteDe(pais, id) / 100;
    parte += va;
    // (Con un tratado ya no se paga nada: entrar no cambia lo que se vende.)
    if (entra && hayTratado(partida, pais, id)) continue;
    const freno = config.efectos.entre * Math.log(1 + comun / 100);
    ventas += va * (Math.exp(entra ? freno : -freno) - 1);
  }
  const suyo = arancelMedio(estado);
  return { union, parte, ventas, arancel: [suyo, entra ? comun : suyo] };
}
