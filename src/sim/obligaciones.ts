/**
 * Lo que da y lo que pide cada organización a un miembro (Fase 62, tarea f62-t2), y si cumple. Los fondos, la defensa común y los
 * préstamos tienen además sus decisiones (fondos-union.ts, defensa-comun.ts y banco-mundial.ts).
 */
import { ofertasDeAyuda } from './acreedores';
import { conDatos } from './acontecimientos';
import { porHabitante, RENTA_MAXIMA } from './banco-mundial';
import { parteDe } from './comercio';
import { unionDe } from './cambio-de-aduana';

import { aportaDe, esAlianzaMilitar, protegeA } from './defensa-comun';
import { cuotaDe, FICHAS_ORG, suspendido, type Org } from './organizaciones';
import type { Partida } from './partida';
import { esUnionAduanera, paisesDeLaAduana } from './tratados';
import { loQueHaHecho } from './votos-organizaciones';

export const VENTAJAS = [
  'protege',
  'mercado',
  'fondos',
  'creditos',
  'ayuda',
  'tribunal',
  'precio',
  'misiones',
  'acuerdos',

  'voto',
] as const;
export const COMPROMISOS = [
  'minimo',
  'limite',
  'aduana',
  'produccion',
  'barreras',
  'castigos',
  'normas',
  'recorte',
  'cuota',
] as const;
export type Ventaja = (typeof VENTAJAS)[number];
export type Compromiso = (typeof COMPROMISOS)[number];
export interface Punto<T extends string> {
  id: T;
  /** Una cifra: dólares en la cuota y en la ayuda; tanto por uno en lo demás. */
  vale?: number;
  /** ¿Se tiene, o se cumple? (Si no se sabe, no se pone.) */
  si?: boolean;
  /** Dónde se ve o se decide («elemento/pestaña»). */
  ir?: string;
}
export interface LoQuePide {
  da: Punto<Ventaja>[];
  pide: Punto<Compromiso>[];
}
/** Lo que da y lo que pide una organización a un país que es miembro (o que lo sería). */
export function obligacionesDe(partida: Partida, org: Org, pais: string): LoQuePide {
  const estado = partida.paises[pais];
  const { propone, acuerdos } = FICHAS_ORG[org];
  const da: Punto<Ventaja>[] = [];
  const pide: Punto<Compromiso>[] = [];
  const union = unionDe(org);
  if (esAlianzaMilitar(org)) {
    da.push({ id: 'protege', vale: protegeA(partida, org, pais) });
    pide.push({ id: 'minimo', si: aportaDe(partida, org, pais).cumple >= 0.98 });
  }
  if (union && esUnionAduanera(union)) {
    const parte = paisesDeLaAduana(partida, union)
      .filter((id) => id !== pais)
      .reduce((n, id) => n + parteDe(pais, id) / 100, 0);
    da.push({ id: 'mercado', vale: parte, ir: 'comercio/resumen' });
    pide.push({ id: 'aduana', ir: 'politicaComercial/politica' });
  }
  if (org === 'ue') {
    da.push({ id: 'fondos' });
    const gasto = estado?.fondos?.gasto;
    pide.push({ id: 'limite', si: !gasto?.hasta && !gasto?.encima });
  }
  if (org === 'fmi') {
    const oferta = conDatos(estado)
      ? ofertasDeAyuda(pais, partida.paises, partida.fecha).find((x) => x.fuente === 'fmi')
      : undefined;
    da.push({ id: 'ayuda', ir: 'economia/deuda', ...(oferta ? { vale: oferta.importe } : {}) });
    pide.push({ id: 'recorte' });
  }
  if (org === 'bancoMundial')
    da.push({ id: 'creditos', si: conDatos(estado) && porHabitante(estado) <= RENTA_MAXIMA });
  if (org === 'omc') {
    da.push({ id: 'tribunal', ir: 'politicaComercial/politica' });
    const contra = partida.quejas?.some((q) => q.contra === pais) ?? false;
    pide.push({ id: 'barreras', si: !contra, ir: 'politicaComercial/politica' });
  }
  if (org === 'opep') {
    da.push({ id: 'precio', ir: 'recursos/precios' });
    const cumple = !partida.opep?.trampa?.includes(pais);
    pide.push({ id: 'produccion', si: cumple, ir: 'organizaciones/vigor' });
  }
  if (propone.mision) da.push({ id: 'misiones', ir: 'organizaciones/vigor' });
  if (acuerdos.length) da.push({ id: 'acuerdos', ir: 'organizaciones/votaciones' });
  da.push({
    id: 'voto',
    si: !suspendido(partida, org, pais),
    ir: 'organizaciones/votaciones',
  });
  if (propone.sancion) {
    const suyos = (partida.castigos ?? []).filter((x) => x.org === org && x.a !== pais);
    const si = suyos.every((x) => x.quienes.includes(pais));
    pide.push({ id: 'castigos', si, ir: 'organizaciones/vigor' });
  }
  if (propone.suspende)
    pide.push({
      id: 'normas',
      si: !suspendido(partida, org, pais) && !loQueHaHecho(partida, pais, undefined, org).length,
    });
  const cuota = cuotaDe(partida, org, pais);
  if (cuota) pide.push({ id: 'cuota', vale: cuota });
  return { da, pide };
}
