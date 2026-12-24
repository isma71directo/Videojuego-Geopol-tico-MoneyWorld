/** Cómo se dice lo que cambia una ley de migración (tarea f35-t2). */
import { enteros } from '../compartido/formato';
import { t } from '../i18n';
import { porCiento } from './gobierno-piezas';
import type { CambioMigracion, PoliticaMigratoria } from '../sim/migracion';

const m = 'juego.migracion';
export const PALANCAS = ['entradas', 'trabajo', 'asilo', 'integracion', 'expulsiones'] as const;
export type Palanca = (typeof PALANCAS)[number];

/** El valor de una palanca: personas, tanto por ciento o veces lo de 2010. */
export function valorDePalanca(palanca: Palanca, valor: number): string {
  if (palanca === 'trabajo' || palanca === 'asilo') return porCiento(valor);
  if (palanca === 'integracion') return t(`${m}.veces`, { n: porCiento(valor) });
  return enteros(valor);
}

/** Cada cambio en una línea: «Entradas al año: de 270.000 a 200.000». */
export function describirMigracion({
  cambio,
  antes,
  personas = 0,
}: {
  cambio: CambioMigracion;
  antes: PoliticaMigratoria;
  /** A cuántos se regulariza. */
  personas?: number;
}): string[] {
  const lineas = PALANCAS.filter((p) => cambio[p] !== undefined).map((p) =>
    t('juego.leyPoblacion.cambia', {
      que: t(`${m}.palancas.${p}.nombre`),
      antes: valorDePalanca(p, antes[p]),
      ahora: valorDePalanca(p, cambio[p]!),
    }),
  );
  if (cambio.regularizar) {
    lineas.push(t(`${m}.regulariza`, { personas: enteros(personas) }));
  }
  return lineas;
}
