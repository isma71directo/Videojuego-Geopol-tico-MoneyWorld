/**
 * Lo que notan los sectores por las barreras al comercio (Fase 57): las del propio país los protegen, pero encarecen lo que usan;
 * las de los demás les quitan ventas; y las ayudas a la exportación se las dan. Va aparte de aranceles.ts para que ramas.ts lo use
 * sin depender del comercio. Parámetros en config/aranceles.json. Motor puro, sin interfaz.
 */
import type { ArancelesPais, Grupo } from './aranceles';
import config from './config/aranceles.json';

const { efectos: E, limites: L } = config;
const GRUPO_DE: Readonly<Record<string, Grupo>> = Object.fromEntries(
  Object.entries(config.grupos).flatMap(([g, { ramas }]) => ramas.map((r) => [r, g as Grupo])),
);
/** Lo que se necesita saber de un sector: lo que vende fuera y lo que usa de los demás. */
export interface FichaConComercio {
  vende: number;
  usa?: Readonly<Partial<Record<string, number>>>;
}
/** Lo que gana (o pierde) un sector, en logaritmo. */
export function empujeDeBarreras(
  rama: string,
  { vende, usa = {} }: FichaConComercio,
  { barreras, golpes, primas }: Pick<ArancelesPais, 'barreras' | 'golpes' | 'primas'>,
): number {
  if (!barreras && !golpes && !primas) return 0;
  const g = GRUPO_DE[rama];
  let empuja = 0;
  if (g) {
    empuja += E.protege * (1 - 0.7 * Math.min(1, vende)) * (barreras?.[g] ?? 0);
    empuja -= E.fuera * vende * (golpes?.[g] ?? 0);
    empuja += E.prima * vende * (L.primas[primas?.[g] ?? 0] ?? 0);
  }
  if (barreras) {
    for (const [que, parte] of Object.entries(usa)) {
      const suyo = GRUPO_DE[que];
      if (suyo) empuja -= E.encarece * (parte ?? 0) * (barreras[suyo] ?? 0);
    }
  }
  return empuja;
}
