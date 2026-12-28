/**
 * Quién está con quién (Fases 58 y 62): las alianzas y los grupos de 2010 (config/relaciones-2010.json). Los que también son una
 * organización del juego (la OTAN, la Unión Europea, la OTSC…) siguen a sus miembros: al salir de ella se deja de ser aliado.
 */
import pactos from './config/pactos-paises.json';
import datos from './config/relaciones-2010.json';
import { esMiembro, type ConOrgs, type Org } from './organizaciones';

export type Grupo = keyof typeof datos.grupos;
const DE_ORG: Partial<Record<Grupo, Org>> = {
  OTAN: 'otan',
  UE: 'ue',
  OTSC: 'otsc',
  ASEAN: 'asean',
  OCS: 'ocs',
  ligaArabe: 'ligaArabe',
  unionAfricana: 'unionAfricana',
};
const GRUPOS = (Object.entries(datos.grupos) as [Grupo, [number, string]][])
  .map(([id, [puntos, ids]]) => ({ id, puntos, quienes: new Set(ids.split(' ')) }))
  .sort((a, b) => b.puntos - a.puntos);
type ConMiembros = Pick<ConOrgs, 'organizaciones'>;

/** Los países que han entrado en alguna de esas organizaciones, o han salido, desde 2010. */
const cambios = new WeakMap<object, ReadonlySet<string>>();
export function hanCambiado({ organizaciones }: ConMiembros): ReadonlySet<string> {
  if (!organizaciones) return NADIE;
  let quienes = cambios.get(organizaciones);
  if (!quienes) {
    quienes = new Set(
      Object.values(DE_ORG).flatMap((org) => {
        const { entran = {}, salen = {} } = organizaciones[org] ?? {};
        return [...Object.keys(entran), ...Object.keys(salen)];
      }),
    );
    cambios.set(organizaciones, quienes);
  }
  return quienes;
}
const NADIE: ReadonlySet<string> = new Set();

const esta = (
  partida: ConMiembros | null,
  { id, quienes }: (typeof GRUPOS)[number],
  pais: string,
) => {
  const org = DE_ORG[id];
  return org && partida && hanCambiado(partida).has(pais)
    ? esMiembro(partida, org, pais)
    : quienes.has(pais);
};
/** Las alianzas y los grupos en los que están los dos, de más fuerte a menos (sin partida, los de 2010). */
export const gruposJuntos = (partida: ConMiembros | null, a: string, b: string) =>
  GRUPOS.filter((g) => esta(partida, g, a) && esta(partida, g, b));
/** Las alianzas y los grupos en los que está un país, de más fuerte a menos. */
export const gruposDe = (partida: ConMiembros, pais: string): Grupo[] =>
  GRUPOS.filter((g) => esta(partida, g, pais)).map(({ id }) => id);

const DEFENSA: ReadonlySet<Grupo> = new Set(pactos.defensa.grupos as Grupo[]);
/** ¿Se defienden el uno al otro por una alianza (sin contar los pactos)? */
export const yaAliados = (partida: ConMiembros, a: string, b: string): boolean =>
  gruposJuntos(partida, a, b).some(({ id }) => DEFENSA.has(id));
