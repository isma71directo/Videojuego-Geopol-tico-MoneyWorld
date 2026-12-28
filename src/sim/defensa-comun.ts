/**
 * La defensa común (Fase 62, tarea f62-t2): las alianzas militares protegen a sus miembros, pero piden gastar un mínimo en defensa
 * y ayudar en sus misiones. Se puede cumplir, prometer que se cumplirá o no hacer caso, y los aliados lo recuerdan.
 * Motor puro, sin interfaz; parámetros en config/defensa-comun.json.
 */
import { avisar, cambiarPopularidad, conDatos, type Acontecimiento } from './acontecimientos';
import config from './config/defensa-comun.json';
import relaciones from './config/relaciones.json';
import { pibNominal } from './economia';
import { sumarMeses } from './efectos';
import { losQueMasPesan } from './miembros-organizaciones';
import { esMiembro, suspendido } from './organizaciones';
import type { Partida } from './partida';
import { gastoMinisterio } from './presupuesto';
import { apuntarEntre } from './relaciones';
import { anotarDiplomacia, enLaImagen } from './visitas';

const { revisa: R, promete: P } = config;
export type AlianzaMilitar = keyof typeof config.alianzas;
export const ALIANZAS_MILITARES = Object.keys(config.alianzas) as AlianzaMilitar[];
export const esAlianzaMilitar = (org: string): org is AlianzaMilitar => org in config.alianzas;
export const MINIMO_DEFENSA = Object.fromEntries(
  ALIANZAS_MILITARES.map((x) => [x, config.alianzas[x].minimo]),
) as Record<AlianzaMilitar, number>;

/** Lo que el país ha prometido a una alianza, o no ha cumplido. */
export interface DefensaComun {
  promete?: { org: AlianzaMilitar; hasta: string };
  /** Hasta cuándo no se fían de él. */
  falla?: string;
}
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const VECES = relaciones.partes.recuerdos.veces;

export interface AportaDefensa {
  /** Dólares al año: lo que gasta en defensa y lo que se le pide. */
  gasta: number;
  pide: number;
  /** Lo que suman los soldados en las misiones de la alianza (tanto por uno). */
  misiones: number;
  /** Cuánto cumple: 1, todo. */
  cumple: number;
}
export function aportaDe(partida: Partida, org: AlianzaMilitar, pais: string): AportaDefensa {
  const estado = partida.paises[pais];
  if (!conDatos(estado) || !esMiembro(partida, org, pais))
    return { gasta: 0, pide: 0, misiones: 0, cumple: 0 };
  const gasta = gastoMinisterio(estado.presupuesto, 'defensa');
  const pide = config.alianzas[org].minimo * pibNominal(estado.economia);
  const niveles =
    pais === partida.jugador.paisId
      ? (partida.misionesPaz ?? [])
          .filter((m) => m.org === org && m.en !== pais)
          .reduce((n, m) => n + (m.soldados ?? 0), 0)
      : 0;
  const misiones = Math.min(config.misionMaximo, config.mision * niveles);
  return { gasta, pide, misiones, cumple: gasta / Math.max(1, pide) + misiones };
}
/** Cuánto protege una alianza a un miembro: lo que baja la probabilidad de que otros lo presionen (tanto por uno). */
export function protegeA(partida: Partida, org: AlianzaMilitar, pais: string): number {
  if (!esMiembro(partida, org, pais) || suspendido(partida, org, pais)) return 0;
  const falla = (partida.paises[pais]?.defensaComun?.falla ?? '') > partida.fecha;
  return (
    config.alianzas[org].protege *
    entre(aportaDe(partida, org, pais).cumple, config.suelo, 1) *
    (falla ? P.falla.protege : 1)
  );
}
export const proteccionDe = (partida: Partida, pais: string): number =>
  Math.max(...ALIANZAS_MILITARES.map((org) => protegeA(partida, org, pais)));

/** Lo que se acuerdan los aliados: quien encabeza la alianza y los demás grandes. */
function loRecuerdan(
  partida: Partida,
  org: AlianzaMilitar,
  pais: string,
  puntos: number,
  meses: number,
): void {
  const { guia } = config.alianzas[org];
  const recordar = (con: string, n: number): void =>
    apuntarEntre(partida, pais, con, { tipo: 'defensaComun', puntos: n / VECES, meses });
  if (pais !== guia && esMiembro(partida, org, guia)) recordar(guia, puntos);
  for (const id of losQueMasPesan(partida, org, pais))
    if (id !== guia) recordar(id, R.otros * puntos);
}
/** Los que encabezan la alianza y los demás a los que les importa. */
export const quienesMiran = (partida: Partida, org: AlianzaMilitar, pais: string): string[] => {
  const { guia } = config.alianzas[org];
  const otros = losQueMasPesan(partida, org, pais).filter((id) => id !== guia);
  return pais !== guia && esMiembro(partida, org, guia) ? [guia, ...otros] : otros;
};

/** Lo que cuenta la noticia. */
export interface HechoDefensa {
  paso: 'critica' | 'promete' | 'cumple' | 'falla';
  org: AlianzaMilitar;
  /** Lo que gasta y lo que se le pide (dólares al año). */
  gasta: number;
  pide: number;
  hasta?: string;
}
const anotar = (
  partida: Partida,
  pais: string,
  org: AlianzaMilitar,
  paso: HechoDefensa['paso'],
  hasta?: string,
): Acontecimiento => {
  const { gasta, pide } = aportaDe(partida, org, pais);
  return anotarDiplomacia(
    partida,
    pais,
    'defensaComun',
    { defensa: { paso, org, gasta, pide, ...(hasta ? { hasta } : {}) } },
    { intensidad: 2 },
  );
};

export type NoPromesa = 'noMiembro' | 'cumple' | 'ya' | 'noSeFian';
export interface PrevisionPromesa {
  no: NoPromesa | null;
  hasta: string;
  /** Lo que falta por gastar al año (dólares). */
  falta: number;
}
export function preverPromesa(
  partida: Partida,
  pais: string,
  org: AlianzaMilitar,
): PrevisionPromesa {
  const { gasta, pide, cumple } = aportaDe(partida, org, pais);
  const { promete, falla } = partida.paises[pais]?.defensaComun ?? {};
  return {
    no: !esMiembro(partida, org, pais)
      ? 'noMiembro'
      : cumple >= R.bien
        ? 'cumple'
        : promete
          ? 'ya'
          : (falla ?? '') > partida.fecha
            ? 'noSeFian'
            : null,
    hasta: sumarMeses(partida.fecha, P.meses),
    falta: Math.max(0, pide - gasta),
  };
}
export function prometer(
  partida: Partida,
  pais: string,
  org: AlianzaMilitar,
): Acontecimiento | false {
  const estado = partida.paises[pais];
  if (!estado || !esAlianzaMilitar(org)) return false;
  const { no, hasta } = preverPromesa(partida, pais, org);
  if (no) return false;
  estado.defensaComun = { ...estado.defensaComun, promete: { org, hasta } };
  loRecuerdan(partida, org, pais, P.relacion, P.meses);
  cambiarPopularidad(estado, `defensa-${partida.fecha}`, P.popularidad);
  return anotar(partida, pais, org, 'promete', hasta);
}

/** Un mes: las promesas que vencen y, una vez al año, la revisión. */
export function mesDeLaDefensa(partida: Partida): void {
  const { fecha } = partida;
  const pais = partida.jugador.paisId;
  const estado = partida.paises[pais];
  if (!conDatos(estado)) return;
  const { promete, falla } = estado.defensaComun ?? {};
  if (promete && !esMiembro(partida, promete.org, pais)) quitar(partida, pais, 'promete');
  else if (promete && promete.hasta <= fecha) {
    const bien = aportaDe(partida, promete.org, pais).cumple >= R.bien;
    const pasa = P[bien ? 'cumple' : 'falla'];
    quitar(partida, pais, 'promete');
    if (!bien)
      estado.defensaComun = { ...estado.defensaComun, falla: sumarMeses(fecha, P.falla.meses) };
    loRecuerdan(partida, promete.org, pais, pasa.relacion, 36);
    enLaImagen(partida, pais, pasa.imagen, 24, 'palabra');
    avisar(partida, anotar(partida, pais, promete.org, bien ? 'cumple' : 'falla'), !bien);
  }
  if (falla && falla <= fecha) quitar(partida, pais, 'falla');
  if (Number(fecha.slice(5, 7)) !== R.mes) return;
  for (const org of ALIANZAS_MILITARES) {
    if (!esMiembro(partida, org, pais)) continue;
    const { cumple } = aportaDe(partida, org, pais);
    const bien = cumple >= R.bien;
    // (A quien ha prometido llegar se le espera.)
    if (!bien && estado.defensaComun?.promete?.org === org) continue;
    loRecuerdan(partida, org, pais, bien ? R.cumple : R.falta * (1 - cumple), R.meses);
    if (cumple < R.critica) avisar(partida, anotar(partida, pais, org, 'critica'), false);
  }
}
function quitar(partida: Partida, pais: string, que: keyof DefensaComun): void {
  const estado = partida.paises[pais]!;
  const queda = { ...estado.defensaComun };
  delete queda[que];
  if (Object.keys(queda).length) estado.defensaComun = queda;
  else delete estado.defensaComun;
}
