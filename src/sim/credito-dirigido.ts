/**
 * Los acuerdos de crédito (ajuste f28-a1; decisión del jugador, 22/12/2026, GDD 6.1): el Gobierno acuerda
 * con los bancos préstamos baratos para un sector durante dos años. Los bancos prestan más cuanto más
 * avala el Estado; el sector compra maquinaria y contrata. A cambio, el Estado paga una parte de los
 * intereses y la parte avalada de lo que no se devuelve, que crece con el aval y en las crisis. Con un mal
 * Ministerio de Economía, más dinero acaba en proyectos que no funcionan.
 *
 * Los importes van en dólares de 2010, como los de los bancos. Motor puro, sin interfaz; parámetros en
 * src/sim/config/credito-dirigido.json.
 */
import { conDatos, servicioDe } from './acontecimientos';
import type { Azar } from './azar';
import type { Banca, Banco } from './banca';
import config from './config/credito-dirigido.json';
import { anotarDecision } from './decisiones-ia';
import {
  crecimientoInteranual,
  invertirEnSector,
  paroCiclico,
  pibNominal,
  SECTORES,
  type EconomiaPais,
} from './economia';
import type { Partida } from './partida';

/** Los sectores a los que se puede dirigir el crédito. */
export type SectorCredito = keyof typeof config.riesgo;
export const SECTORES_CREDITO = SECTORES.filter((s): s is SectorCredito => s in config.riesgo);

export interface AcuerdoCredito {
  sector: SectorCredito;
  /** Lo que se ha pedido que presten al año. */
  alAnio: number;
  /** La parte que paga el Estado de lo que no se devuelva (tanto por uno). */
  aval: number;
  /** La parte de lo prestado que se dedica a algo nuevo y que funciona (tanto por uno). */
  acierto: number;
  /** Los meses que quedan de préstamos nuevos. */
  meses: number;
  /** Lo que se ha prestado y lo que queda por devolver. */
  prestado: number;
  vivo: number;
  /** Lo que ha costado al Estado (intereses y avales) y, de ello, lo que ha pagado por los avales. */
  coste: number;
  avales: number;
  /** Los empleos que ha creado. */
  empleos: number;
}

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const prestadoPor = (b: Pick<Banco, 'creditos' | 'hipotecas'>): number => b.creditos + b.hipotecas;

/** Lo que queda por devolver de todos los acuerdos. */
export const creditoAcordado = (banca: Pick<Banca, 'acuerdos'>): number =>
  (banca.acuerdos ?? []).reduce((t, a) => t + a.vivo, 0);

/** La parte del crédito que dan los bancos con capital suficiente: los demás no participan. */
function dispuestos({ bancos, exigido }: Pick<Banca, 'bancos' | 'exigido'>): number {
  const total = bancos.reduce((t, b) => t + prestadoPor(b), 0);
  if (!(total > 0)) return 0;
  const sanos = bancos.filter((b) => {
    const todo = prestadoPor(b) + b.exterior;
    return !b.crisis && todo > 0 && (100 * b.capital) / todo >= 0.85 * exigido;
  });
  return sanos.reduce((t, b) => t + prestadoPor(b), 0) / total;
}

/** Qué parte de lo que se les pide prestan los bancos ahora, con ese aval (tanto por uno). */
export const parteQuePrestan = (banca: Pick<Banca, 'bancos' | 'exigido'>, aval: number): number =>
  Math.min(1, config.sinAval + config.porAval * aval) * dispuestos(banca);

/** Qué parte de lo que gana un sector se les quita a los demás: menos, con paro o si falta crédito. */
export function parteDesviada(economia: Pick<EconomiaPais, 'paro' | 'credito'>): number {
  const [desde, hasta] = config.paroLibre as [number, number];
  const paro = (economia.paro - desde) / (hasta - desde);
  const falta = -(economia.credito?.oferta ?? 0) / config.faltaTotal;
  return config.desvia * (1 - entre(Math.max(paro, falta), 0, 1));
}

/** Los demás sectores pierden maquinaria y trabajadores, que se van al que recibe el dinero. */
function quitarALosDemas(economia: EconomiaPais, sector: SectorCredito, dinero: number): number {
  const otros = SECTORES.filter((s) => s !== sector);
  const capital = otros.reduce((t, s) => t + economia.sectores[s].capital, 0);
  if (!(capital > 0) || !(dinero > 0)) return 0;
  return otros.reduce((t, s) => {
    const suyo = (dinero * economia.sectores[s].capital) / capital;
    return t + invertirEnSector(economia, s, -suyo, config.empleo[sector]);
  }, 0);
}

/** Un mes de los acuerdos: lo que recibe (o paga) el Estado y el crédito de más que nota la economía. */
export function mesDeLosAcuerdos(
  banca: Banca,
  economia: EconomiaPais,
  total: number,
  impagos: number,
): { estado: number; oferta: number } {
  if (!banca.acuerdos) return { estado: 0, oferta: 0 };
  let estado = 0;
  let nuevo = 0;
  for (const a of banca.acuerdos) {
    const presta = a.meses > 0 ? (parteQuePrestan(banca, a.aval) * a.alAnio) / 12 : 0;
    if (a.meses > 0) a.meses -= 1;
    // Lo que no se devuelve: más cuanto más arriesgado es el sector y más avala el Estado.
    const veces = config.riesgo[a.sector] * (1 + config.riesgoPorAval * a.aval) * impagos;
    const falla = Math.min(0.5, banca.de2010.impagos * veces) * (a.vivo / 12);
    const pierden = config.perdida * falla;
    const avales = a.aval * pierden;
    const intereses = (config.intereses * a.vivo) / 12;
    // Los bancos ganan su margen y ponen la parte que no está avalada.
    const suyo = (config.ganancia * a.vivo) / 12 - (pierden - avales);
    const de = banca.bancos.reduce((t, b) => t + prestadoPor(b), 0);
    if (de > 0) for (const b of banca.bancos) b.capital += (suyo * prestadoPor(b)) / de;
    a.vivo = Math.max(0, a.vivo + presta - falla - a.vivo / (12 * config.anios));
    a.prestado += presta;
    a.coste += avales + intereses;
    a.avales += avales;
    estado -= avales + intereses;
    // El sector gana maquinaria y empleo con lo que funciona, y los pierde con lo que quiebra.
    const { capital } = economia.sectores[a.sector];
    const llega = capital > 0 ? (12 * presta) / capital : 0;
    const util = (a.acierto * presta) / (1 + config.saturacion * llega);
    a.empleos += invertirEnSector(
      economia,
      a.sector,
      util - a.acierto * pierden,
      config.empleo[a.sector],
    );
    const desvia = parteDesviada(economia) * util;
    a.empleos += quitarALosDemas(economia, a.sector, desvia);
    nuevo += util - desvia;
  }
  banca.acuerdos = banca.acuerdos.filter((a) => a.meses > 0 || a.vivo > 1e-5 * economia.pib);
  if (banca.acuerdos.length === 0) delete banca.acuerdos;
  return { estado, oferta: total > 0 ? (12 * nuevo) / total : 0 };
}

/** Lo que se quiere acordar: el sector, lo que se pide al año (dólares) y el aval (tanto por uno). */
export interface PropuestaAcuerdo {
  sector: SectorCredito;
  dinero: number;
  aval: number;
}

/** Lo más que se puede pedir al año para un sector (dólares). */
export const maximoAcuerdo = (economia: EconomiaPais): number =>
  config.maximo * pibNominal(economia);

/** Por qué no se puede acordar algo con los bancos, o null si se puede. */
export function impedimentoAcuerdo(
  partida: Partida,
  pais: string,
  sector: SectorCredito,
): 'sinBancos' | 'yaHay' | 'muchos' | 'bancosDebiles' | null {
  const estado = partida.paises[pais];
  if (!conDatos(estado) || !estado.banca) return 'sinBancos';
  const activos = (estado.banca.acuerdos ?? []).filter((a) => a.meses > 0);
  if (activos.some((a) => a.sector === sector)) return 'yaHay';
  if (activos.length >= config.aLaVez) return 'muchos';
  return dispuestos(estado.banca) > 0 ? null : 'bancosDebiles';
}

/** Pone el acuerdo, sin comprobar ni anotar nada (también en las previsiones). */
export function ponerAcuerdo(
  banca: Banca,
  economia: EconomiaPais,
  { sector, dinero, aval }: PropuestaAcuerdo,
  servicio: number,
): AcuerdoCredito {
  const [malo, bueno] = config.acierto as [number, number];
  const acuerdo: AcuerdoCredito = {
    sector,
    alAnio: Math.min(dinero, maximoAcuerdo(economia)) / economia.nivelPrecios,
    aval: entre(Math.round(aval / config.pasoAval) * config.pasoAval, 0, config.avalMaximo),
    acierto: malo + ((bueno - malo) * entre(servicio, 0, 100)) / 100,
    meses: config.meses,
    prestado: 0,
    vivo: 0,
    coste: 0,
    avales: 0,
    empleos: 0,
  };
  banca.acuerdos = [...(banca.acuerdos ?? []), acuerdo];
  return acuerdo;
}

/** El Gobierno acuerda con los bancos préstamos para un sector. Devuelve si ha hecho algo. */
export function acordar(partida: Partida, pais: string, propuesta: PropuestaAcuerdo): boolean {
  const estado = partida.paises[pais];
  const { sector, dinero, aval } = propuesta;
  if (!conDatos(estado) || !estado.banca || !SECTORES_CREDITO.includes(sector)) return false;
  if (!Number.isFinite(dinero) || dinero < config.minimo || !Number.isFinite(aval)) return false;
  if (impedimentoAcuerdo(partida, pais, sector)) return false;
  const { banca, economia } = estado;
  const acuerdo = ponerAcuerdo(banca, economia, propuesta, servicioDe(estado, 'economia'));
  const nota = anotarDecision(partida, pais, 'acuerdoCredito', {
    fecha: partida.fecha,
    dinero: acuerdo.alAnio * economia.nivelPrecios * parteQuePrestan(banca, acuerdo.aval),
  });
  nota.sector = sector;
  return true;
}

/** Deja de pedir préstamos nuevos para un sector: los que ya se han dado siguen hasta devolverse. */
export function terminarAcuerdo(partida: Partida, pais: string, sector: SectorCredito): boolean {
  const acuerdo = partida.paises[pais]?.banca?.acuerdos?.find(
    (a) => a.sector === sector && a.meses > 0,
  );
  if (!acuerdo) return false;
  acuerdo.meses = 0;
  anotarFinal(partida, pais, partida.fecha, acuerdo);
  return true;
}

/** Al acabar un acuerdo se cuenta lo que ha hecho. */
export function anotarFinal(
  partida: Partida,
  pais: string,
  fecha: string,
  acuerdo: AcuerdoCredito,
): void {
  const { economia } = partida.paises[pais]!;
  const nota = anotarDecision(partida, pais, 'acuerdoTerminado', {
    fecha,
    coste: acuerdo.coste * economia!.nivelPrecios,
  });
  nota.sector = acuerdo.sector;
  nota.empleos = Math.round(acuerdo.empleos);
}

/** Lo que hace la IA cada mes: lo usa si hay paro o se crece poco, y si gestiona mal avala de más. */
export function acordarComoIa(partida: Partida, pais: string, azar: Azar): void {
  const estado = partida.paises[pais];
  const { ia } = config;
  if (!conDatos(estado) || !estado.banca || estado.banca.acuerdos || estado.mercado?.cerrado)
    return;
  const { economia } = estado;
  const crece = crecimientoInteranual(economia);
  const hace = paroCiclico(economia) > ia.paro || (crece !== null && crece < ia.crecimiento);
  if (!hace || !azar.probabilidad(ia.alMes)) return;
  const servicio = servicioDe(estado, 'economia') / 100;
  const [poco, mucho] = ia.parte as [number, number];
  const [bajo, alto] = ia.aval as [number, number];
  acordar(partida, pais, {
    sector: azar.elegir(SECTORES_CREDITO),
    dinero: (poco + (mucho - poco) * azar.siguiente()) * maximoAcuerdo(economia),
    aval: alto - (alto - bajo) * servicio,
  });
}
