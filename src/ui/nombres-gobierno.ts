/** Cómo se llaman los ministros y sus cargos (Fase 29): «ministra de Sanidad», «Secretario de Energía»… */
import { t } from '../i18n';
import type { CambioDeMinistro } from '../sim/ministros';
import { personaDe } from '../sim/personas';
import type { Ministerio } from '../sim/presupuesto';
import { sistemaDe } from '../sim/sistema-politico';

/** Donde los ministros se llaman secretarios. */
const SECRETARIOS: readonly string[] = ['USA', 'MEX', 'PHL', 'HND', 'PRI'];

/** «Sanidad», como se llama el ministerio. */
export const nombreMinisterio = (ministerio: Ministerio): string =>
  t(`juego.secciones.ministerios.${ministerio}.nombre`);

let regimenDe: (pais: string) => string | null | undefined = () => null;
/** La pantalla dice qué régimen tiene cada país: en los semipresidenciales hay primer ministro. */
export function ponerRegimenes(de: typeof regimenDe): void {
  regimenDe = de;
}

/** «ministra de Sanidad». */
export function cargoDe(pais: string, ministerio: Ministerio, sexo: 'h' | 'm'): string {
  if (ministerio === 'presidencia' && sistemaDe(pais, regimenDe(pais)).primerMinistro) {
    return t(`juego.gobierno.cargos.primerMinistro.${sexo}`);
  }
  const puesto = SECRETARIOS.includes(pais) ? 'secretario' : 'ministro';
  const de = ministerio === 'presidencia' ? 'dePresidencia' : 'de';
  return t(`juego.gobierno.cargos.${de}`, {
    puesto: t(`juego.gobierno.cargos.${puesto}.${sexo}`),
    ministerio: nombreMinisterio(ministerio),
  });
}

/** Quién es alguien, con su cargo: «Ana Vega, ministra de Sanidad». */
export function conCargo(pais: string, ministerio: Ministerio, semilla: number): string {
  const persona = personaDe(pais, semilla);
  return t('juego.gobierno.cargos.conNombre', {
    nombre: persona.nombre,
    cargo: cargoDe(pais, ministerio, persona.sexo),
  });
}

/** «La ministra de Sanidad», para empezar una frase. */
export function elCargo(pais: string, ministerio: Ministerio, semilla: number): string {
  const { sexo } = personaDe(pais, semilla);
  return t(`juego.gobierno.cargos.articulo.${sexo}`, { cargo: cargoDe(pais, ministerio, sexo) });
}

/** Lo que hace falta para contar un cambio en el Gobierno. */
export function datosDelGobierno(
  pais: string,
  ministros: readonly CambioDeMinistro[] | undefined,
): Record<string, string> {
  const primero = ministros?.[0];
  if (!primero) return {};
  const { ministerio, sale, entra } = primero;
  const nombres = (cual: 'sale' | 'entra'): string =>
    ministros!
      .flatMap((m) => (m[cual] === undefined ? [] : [conCargo(pais, m.ministerio, m[cual])]))
      .join('; ');
  return {
    ministerio: nombreMinisterio(ministerio),
    Cargo: elCargo(pais, ministerio, sale ?? entra ?? 1),
    sale: nombres('sale'),
    entra: nombres('entra'),
    otro: ministros![1] ? nombreMinisterio(ministros![1].ministerio) : '',
    cuantos: String(ministros!.length),
  };
}
