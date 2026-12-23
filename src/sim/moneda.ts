/**
 * La moneda y las divisas (Fase 27; decisiones del jugador, 22/12/2026, GDD 6.1).
 *
 * - Cada banco central emite una moneda: la de su país o la de su unión. Los países que usan la de
 *   otro, o están atados a ella sin poder cambiarlo, la comparten.
 * - Una moneda flotante la mueve el mercado, hacia lo que piden los precios, los tipos de interés y
 *   la prima de riesgo frente a los demás. Una fija sigue a su ancla (el dólar o el euro): si es
 *   más cara de lo que dice el mercado, gasta reservas; si es más barata, las acumula. Al acabarse
 *   las reservas, cae.
 * - Una moneda más barata ayuda a exportar al cabo de unos meses, pero encarece enseguida lo
 *   importado y la deuda en divisas. Nada es gratis.
 *
 * Los valores son logaritmos frente al conjunto del mundo: 0 es el de enero de 2010. El *valor real*
 * de un país descuenta los precios: con la misma moneda, el país que más los sube se encarece.
 *
 * El dinero de cada país se cuenta al cambio de enero de 2010. Motor puro, sin interfaz; parámetros en
 * src/sim/config/moneda.json.
 */
import config from './config/moneda.json';
import { anotarDecision } from './decisiones-ia';
import { cambiarConfianza, pibNominal, tipoReal, type EconomiaPais } from './economia';
import type { EstadoPais, Partida } from './partida';
import { revalorar } from './tenedores';
import { bancoDelPais, esUnion, miembrosDe, papelDe, type ConMonedas } from './uniones';

export type Regimen = 'flotante' | 'fija';
/** El banco de la moneda a la que se ata una fija: el dólar o el euro. */
export type Ancla = 'USA' | 'EUR';
export const ANCLAS: readonly Ancla[] = ['USA', 'EUR'];

/** Lo que se cuenta de una moneda en una noticia. */
export interface HechoMoneda {
  /** El banco que la emite. */
  id: string;
  /** Cuánto pierde (tanto por uno; negativo, si gana). */
  caida?: number;
  /** A qué queda atada. */
  ancla?: Ancla;
  /** Al dejar de compartirla: de qué banco era la antigua. */
  de?: string;
}

/** Controles de capital: ninguno, límite a la salida de dinero o corralito. */
export type NivelControles = 0 | 1 | 2;
export const NIVELES_CONTROLES: readonly NivelControles[] = [0, 1, 2];

/** Lo que cambia en la economía cada nivel de controles. */
export interface DefinicionControles {
  salida: number;
  inversion: number;
  consumo: number;
  popularidad: number;
  confianza: number;
  recargo: number;
  retenido: number;
}
export const controlesDe = (nivel: NivelControles = 0): DefinicionControles =>
  config.controles.niveles[nivel]!;

export interface Moneda {
  regimen: Regimen;
  ancla: Ancla | null;
  /** Unidades por dólar en enero de 2010. */
  cambio2010: number;
  /** Su valor frente al conjunto del mundo (logaritmo; 0 = enero de 2010; más es más cara). */
  valor: number;
  /** El valor que pide el mercado. */
  mercado: number;
  /** Lo que el valor real de equilibrio se aparta del de 2010 (era cara o barata). */
  equilibrio: number;
  /** Reservas de divisas y oro (dólares) y lo que cambiaron el último mes. */
  reservas: number;
  flujo: number;
  controles: NivelControles;
  /** Lo que se ha comprado (o vendido) este mes (dólares). */
  intervenido: number;
  /** Desde cuándo se puede volver a cambiar cada cosa. */
  desde: { regimen?: string; mover?: string; controles?: string; crisis?: string };
  /** La crisis de divisas que está abierta (src/sim/crisis-divisas.ts). */
  crisis?: string;
  /** Unidades por dólar y reservas de cada mes desde que empezó la partida (para los gráficos). */
  serie: number[];
  serieReservas: number[];
}

/** Las monedas de la partida, por el banco que las emite («EUR», «ARG»). */
export type Monedas = Record<string, Moneda>;

/** Lo que la moneda le hace a la economía de un país. */
export interface SectorExterior {
  /** Valor real de su moneda (logaritmo; 0 = enero de 2010; más es más caro). */
  real: number;
  /** El que ya notan las exportaciones y las importaciones, con retraso. */
  notado: number;
  /** El déficit exterior de 2010 (tanto por uno del PIB). */
  deficit2010: number;
  /** Parte de la deuda pública en divisas (tanto por uno). */
  deudaDivisas: number;
  /** Los controles de capital en vigor (sin ellos, no está). */
  controles?: NivelControles;
  /** Parte de las exportaciones que se pierde por la mala relación con los antiguos socios. */
  roces?: number;
}

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const redondear = (n: number): number => Number(n.toPrecision(6));

/** Lo que hace falta de los datos de 2010 de un país. */
export interface PaisParaMoneda {
  datos: Record<string, number | null | undefined>;
}

/** La moneda de un país en 2010 (código ISO). */
export const codigoDe = (pais: string): string =>
  (config.codigos as Record<string, string>)[pais] ?? 'USD';

export const monedaDelPais = (
  partida: Pick<Partida, 'monedas' | 'monedasPropias'>,
  pais: string,
): Moneda | null => partida.monedas?.[bancoDelPais(pais, partida)] ?? null;

/** Los países que usan la moneda de un banco y cuentan para ella (los de su unión, o el suyo). */
const paisesDe = (banco: string, partida: ConMonedas): readonly string[] =>
  esUnion(banco) ? miembrosDe(banco, partida) : [banco];

/** Unidades por dólar, ahora. */
export function cambioPorDolar(monedas: Monedas, banco: string): number {
  const moneda = monedas[banco]!;
  return moneda.cambio2010 * Math.exp((monedas.USA?.valor ?? 0) - moneda.valor);
}

/** Cuántos dólares de ahora es una cantidad contada al cambio de 2010. */
export const enDolares = (monedas: Monedas, banco: string): number =>
  Math.exp((monedas[banco]?.valor ?? 0) - (monedas.USA?.valor ?? 0));

/** Lo que importa al mes una moneda (dólares). */
export function importacionesAlMes(partida: Partida, banco: string): number {
  const total = paisesDe(banco, partida).reduce((suma, id) => {
    const economia = partida.paises[id]?.economia;
    return suma + (economia ? pibNominal(economia) * economia.demanda.importaciones : 0);
  }, 0);
  return (total / 12) * enDolares(partida.monedas!, banco);
}

/** Las reservas, en meses de importaciones. */
export function mesesDeReservas(partida: Partida, banco: string): number {
  const alMes = importacionesAlMes(partida, banco);
  return alMes > 0 ? partida.monedas![banco]!.reservas / alMes : Infinity;
}

// ── El mundo ──

/** Lo que pesa cada país en el mundo y lo que se compara con él. */
export interface Mundo {
  /** Nivel de los precios (logaritmo), con las monedas. */
  precios: number;
  /** Lo que piden de media los tipos y las primas. */
  empuje: number;
}

const ec = config.mercado;

/** Lo que los tipos de interés y la prima de un país empujan su moneda (logaritmo). */
export function empujeDe(economia: EconomiaPais): number {
  const m = economia.monetaria;
  const tipos = m
    ? entre(tipoReal(economia) - m.neutral - m.base, -ec.limiteTipo, ec.limiteTipo)
    : 0;
  const prima = entre(
    economia.primaRiesgo - economia.primaReferencia,
    -ec.limitePrima,
    ec.limitePrima,
  );
  return ec.porTipo * tipos - ec.porPrima * prima;
}

export function mundoDe(partida: Partida): Mundo {
  let peso = 0;
  const mundo: Mundo = { precios: 0, empuje: 0 };
  for (const [id, { economia }] of Object.entries(partida.paises)) {
    const moneda = monedaDelPais(partida, id);
    if (!economia || !moneda) continue;
    peso += economia.pib;
    mundo.precios += economia.pib * (moneda.valor + Math.log(economia.nivelPrecios));
    mundo.empuje += economia.pib * empujeDe(economia);
  }
  if (peso > 0) {
    mundo.precios /= peso;
    mundo.empuje /= peso;
  }
  return mundo;
}

/** Los precios (logaritmo) y el empuje de los países de una moneda, pesados por su economía. */
function dentroDe(partida: Partida, banco: string): Mundo | null {
  let peso = 0;
  const dentro: Mundo = { precios: 0, empuje: 0 };
  for (const id of paisesDe(banco, partida)) {
    const economia = partida.paises[id]?.economia;
    if (!economia) continue;
    peso += economia.pib;
    dentro.precios += economia.pib * Math.log(economia.nivelPrecios);
    dentro.empuje += economia.pib * empujeDe(economia);
  }
  if (peso <= 0) return null;
  return { precios: dentro.precios / peso, empuje: dentro.empuje / peso };
}

/** El valor que pide el mercado para una moneda. */
export function valorDeMercado(moneda: Moneda, dentro: Mundo, mundo: Mundo): number {
  const empuje = dentro.empuje - mundo.empuje;
  // (Los controles de capital frenan la salida de dinero, no la entrada.)
  const frenado = empuje < 0 ? empuje * controlesDe(moneda.controles).salida : empuje;
  return moneda.equilibrio + frenado - dentro.precios + mundo.precios;
}

// ── Al empezar ──

/** Parte de la deuda pública de un país que está en divisas (tanto por uno). */
export function deudaEnDivisas(
  pais: string,
  economia: EconomiaPais,
  datos: PaisParaMoneda['datos'],
): number {
  // (En una unión, o con la moneda de otro, se debe en la propia.)
  if (papelDe(pais, {}) !== 'propio' || pais === 'USA') return 0;
  const { porRenta, maximo, parteDeLaExterior } = config.deuda;
  const { deudaExteriorPublica: exterior, deudaPib, pib } = datos;
  if (!exterior || !deudaPib || !pib) return porRenta[economia.nivelRenta];
  return Math.min(maximo, (parteDeLaExterior * exterior) / ((deudaPib / 100) * pib));
}

/** El régimen de 2010 de una moneda. */
function regimenDe2010(banco: string): Pick<Moneda, 'regimen' | 'ancla'> {
  const ancla = ANCLAS.find((a) => config.fijas[a].includes(banco)) ?? null;
  return { regimen: ancla ? 'fija' : 'flotante', ancla };
}

/**
 * Pone las monedas de una partida, nueva o guardada antes de la v0.28.0. En una guardada, cada una
 * vale lo que corresponde a los precios de entonces: a nadie le cambia la economía al cargar.
 */
export function ponerMonedas(
  partida: Partida,
  paises: Readonly<Record<string, PaisParaMoneda | undefined>>,
): void {
  const monedas: Monedas = {};
  for (const banco of Object.keys(partida.bancos ?? {})) {
    // (El cambio de una unión es el de cualquiera de sus miembros.)
    const suyos = paisesDe(banco, partida);
    const sabido = (config.cambio as Record<string, number>)[banco];
    const cambio2010 =
      sabido ?? suyos.map((id) => paises[id]?.datos.tipoCambio).find((c) => c && c > 0) ?? 1;
    monedas[banco] = {
      ...regimenDe2010(banco),
      cambio2010,
      valor: 0,
      mercado: 0,
      equilibrio: 0 - ((config.desalineacion as Record<string, number>)[banco] ?? 0),
      reservas: 0,
      flujo: 0,
      controles: 0,
      intervenido: 0,
      desde: {},
      serie: [],
      serieReservas: [],
    };
  }
  partida.monedas = monedas;
  // Con los precios de entonces: el valor real de cada una es el de 2010.
  for (const [banco, moneda] of Object.entries(monedas)) {
    moneda.valor = 0 - (dentroDe(partida, banco)?.precios ?? 0);
  }
  for (const [id, { economia, mercado }] of Object.entries(partida.paises)) {
    if (!economia) continue;
    const { importaciones, exportaciones } = economia.demandaBase;
    economia.exterior = {
      real: 0,
      notado: 0,
      deficit2010: mercado?.deficitExterior ?? importaciones - exportaciones,
      deudaDivisas: deudaEnDivisas(id, economia, paises[id]?.datos ?? {}),
    };
  }
  for (const [banco, moneda] of Object.entries(monedas)) {
    const suyas = paisesDe(banco, partida).map(
      (id) =>
        paises[id]?.datos.reservasDivisas ?? (config.reservas as Record<string, number>)[id] ?? 0,
    );
    const total = suyas.reduce((a, b) => a + b, 0);
    moneda.reservas =
      total > 0 ? total : config.mesesPorDefecto * importacionesAlMes(partida, banco);
    moneda.mercado = moneda.valor + moneda.equilibrio;
    apuntar(monedas, banco);
  }
}

export const faltanMonedas = (partida: Partida): boolean => !partida.monedas;

function apuntar(monedas: Monedas, banco: string): void {
  const moneda = monedas[banco]!;
  moneda.serie.push(redondear(cambioPorDolar(monedas, banco)));
  moneda.serieReservas.push(Math.round(moneda.reservas));
}

// ── Cada mes ──

/** Lo que se aparta una moneda del mercado (logaritmo): positivo, si es más cara. */
export const desalineacion = (moneda: Pick<Moneda, 'valor' | 'mercado'>): number =>
  moneda.valor - moneda.mercado;

/**
 * Lo que entra (o sale) de las reservas en un mes (dólares) al mantener una moneda fija.
 * `pib`: el de los países que la usan (dólares al año); `meses`: los de importaciones que quedan.
 */
export function flujoDeReservas(moneda: Moneda, pib: number, meses: number): number {
  const r = config.reservasMes;
  const cara = desalineacion(moneda);
  const cuenta = Math.sign(cara) * Math.min(r.limite, Math.max(0, Math.abs(cara) - r.margen));
  const panico = cuenta > 0 ? 1 + r.panico * entre(1 - meses / r.mesesPanico, 0, 1) : 1;
  const salida = cuenta > 0 ? controlesDe(moneda.controles).salida : 1;
  return (-r.porDesalineacion * cuenta * panico * salida * pib) / 12;
}

/** El PIB (dólares de ahora al año) de los países de una moneda. */
export function pibDe(partida: Partida, banco: string): number {
  const total = paisesDe(banco, partida).reduce((suma, id) => {
    const economia = partida.paises[id]?.economia;
    return suma + (economia ? pibNominal(economia) : 0);
  }, 0);
  return total * enDolares(partida.monedas!, banco);
}

/** El país que da la cara por una moneda en las noticias. */
const paisDeLaMoneda = (partida: Partida, banco: string): string | null =>
  esUnion(banco)
    ? (miembrosDe(banco, partida).find((id) => partida.paises[id]) ?? null)
    : partida.paises[banco]
      ? banco
      : null;

/** La moneda deja de estar atada y cae más allá del mercado. Devuelve lo que pierde. */
function soltarMoneda(moneda: Moneda): number {
  const antes = moneda.valor;
  moneda.regimen = 'flotante';
  moneda.ancla = null;
  moneda.valor = Math.min(moneda.valor, moneda.mercado) - config.caida.exceso;
  return 1 - Math.exp(moneda.valor - antes);
}

/**
 * Se acaban las reservas: la moneda deja de estar atada y cae más allá del mercado; los hogares y las
 * empresas pierden confianza y los inversores piden más por prestar.
 */
export function hundirMoneda(partida: Partida, banco: string, fecha: string): void {
  const c = config.caida;
  const caida = soltarMoneda(partida.monedas![banco]!);
  for (const id of paisesDe(banco, partida)) {
    const estado = partida.paises[id];
    if (!estado?.economia) continue;
    cambiarConfianza(estado.economia, -c.confianza);
    if (estado.mercado) estado.mercado.recargo += c.recargo;
  }
  const pais = paisDeLaMoneda(partida, banco);
  if (pais) {
    anotarDecision(partida, pais, 'monedaHundida', {
      fecha,
      popularidad: c.popularidad,
      moneda: { id: banco, caida },
    });
  }
}

/** Un mes de una moneda: la mueve el mercado, o sigue a su ancla y gasta o acumula reservas. */
function avanzarMoneda(partida: Partida, banco: string, mundo: Mundo, fecha: string): void {
  const moneda = partida.monedas![banco]!;
  const dentro = dentroDe(partida, banco);
  if (!dentro) return;
  moneda.mercado = valorDeMercado(moneda, dentro, mundo);
  moneda.flujo = 0;
  if (moneda.regimen === 'flotante') {
    moneda.valor +=
      (moneda.mercado - moneda.valor) * (1 - Math.pow(0.5, 1 / config.mercado.mesesFlotante));
    return;
  }
  const meses = mesesDeReservas(partida, banco);
  moneda.flujo = flujoDeReservas(moneda, pibDe(partida, banco), meses);
  moneda.reservas = Math.max(0, moneda.reservas + moneda.flujo);
  // (Con una crisis abierta, primero decide el Gobierno.)
  const agotadas = mesesDeReservas(partida, banco) < config.reservasMes.mesesMinimo;
  if (moneda.flujo < 0 && agotadas && !moneda.crisis) {
    hundirMoneda(partida, banco, fecha);
  }
}

/** Lo que cambia para un país con el valor de su moneda: precios, deuda y comercio. */
export function notarLaMoneda(estado: EstadoPais, moneda: Moneda, mundo: Mundo): void {
  const { economia, presupuesto, mercado } = estado;
  const exterior = economia?.exterior;
  if (!economia || !exterior) return;
  if (moneda.controles > 0) exterior.controles = moneda.controles;
  else delete exterior.controles;
  if (exterior.roces) {
    exterior.roces *= Math.pow(0.5, 1 / config.salida.mesesRoces);
    if (exterior.roces < 0.002) delete exterior.roces;
  }
  const real = moneda.valor + Math.log(economia.nivelPrecios) - mundo.precios;
  const sube = real - exterior.real;
  exterior.real = real;
  exterior.notado +=
    (real - exterior.notado) * (1 - Math.pow(0.5, 1 / config.comercio.mesesRetraso));
  // Lo importado se encarece (o se abarata), y la deuda en divisas pesa más (o menos).
  const { traslado, sinCredibilidad } = config.precios;
  const credibilidad = economia.monetaria?.credibilidad ?? 0;
  const { importaciones } = economia.demandaBase;
  economia.preciosPendientes =
    (economia.preciosPendientes ?? 0) -
    (sube * (traslado + sinCredibilidad * (1 - credibilidad)) * importaciones) /
      (1 + importaciones);
  if (presupuesto && exterior.deudaDivisas > 0) {
    const factor = 1 + exterior.deudaDivisas * (Math.exp(-sube) - 1);
    presupuesto.deuda *= factor;
    revalorar(presupuesto, factor);
    presupuesto.vencimientos = presupuesto.vencimientos.map((v) => v * factor);
  }
  if (mercado) {
    const { demanda, demandaBase: base } = economia;
    const mejora =
      demanda.exportaciones - base.exportaciones - (demanda.importaciones - base.importaciones);
    mercado.deficitExterior = exterior.deficit2010 - mejora;
  }
}

/** Lo que hace falta para prever la moneda de un país. */
export interface CambioPrevisto {
  moneda: Moneda;
  mundo: Mundo;
  /** ¿Es solo suya? (Con la de una unión o la de otro, el país no la mueve.) */
  propia: boolean;
  /** Lo que baja al año la moneda que manda en la suya: lo que suben sus precios (tanto por uno). */
  baja: number;
  /** Lo que vale el dólar, para contar las reservas. */
  dolar: number;
}

/** La moneda de un país para una previsión, o undefined si no tiene. */
export function cambioPara(partida: Partida, pais: string): CambioPrevisto | undefined {
  const banco = bancoDelPais(pais, partida);
  const moneda = partida.monedas?.[banco];
  if (!moneda) return undefined;
  const manda = moneda.ancla ?? banco;
  let peso = 0;
  let baja = 0;
  for (const id of paisesDe(manda, partida)) {
    const economia = partida.paises[id]?.economia;
    if (!economia) continue;
    peso += economia.pib;
    baja += economia.pib * economia.inflacion;
  }
  return {
    moneda: { ...moneda, serie: [], serieReservas: [] },
    mundo: mundoDe(partida),
    propia: banco === pais,
    baja: peso > 0 ? baja / peso : 0,
    dolar: partida.monedas!.USA?.valor ?? 0,
  };
}

/** Las importaciones de un mes de un país, en una previsión (dólares). */
const importacionesPrevistas = (economia: EconomiaPais, enUnDolar: number): number =>
  (pibNominal(economia) * enUnDolar * economia.demanda.importaciones) / 12;

/**
 * Un mes de la moneda en una previsión: los demás países siguen como hasta ahora. Una fija gasta o
 * acumula reservas y, si se acaban, cae.
 */
export function preverMoneda(estado: EstadoPais, cambio: CambioPrevisto): void {
  const { moneda, mundo } = cambio;
  const { economia } = estado;
  if (!economia) return;
  if (cambio.propia) {
    const dentro = { precios: Math.log(economia.nivelPrecios), empuje: empujeDe(economia) };
    moneda.mercado = valorDeMercado(moneda, dentro, mundo);
  }
  if (moneda.regimen === 'flotante' && cambio.propia) {
    moneda.valor +=
      (moneda.mercado - moneda.valor) * (1 - Math.pow(0.5, 1 / config.mercado.mesesFlotante));
  } else {
    moneda.valor -= Math.log(1 + cambio.baja) / 12;
    if (cambio.propia) {
      const enUnDolar = Math.exp(moneda.valor - cambio.dolar);
      const alMes = importacionesPrevistas(economia, enUnDolar);
      moneda.flujo = flujoDeReservas(
        moneda,
        pibNominal(economia) * enUnDolar,
        moneda.reservas / alMes,
      );
      moneda.reservas = Math.max(0, moneda.reservas + moneda.flujo);
      if (moneda.flujo < 0 && moneda.reservas < config.reservasMes.mesesMinimo * alMes) {
        soltarMoneda(moneda);
        cambiarConfianza(economia, -config.caida.confianza);
        if (estado.mercado) estado.mercado.recargo += config.caida.recargo;
      }
    }
  }
  notarLaMoneda(estado, moneda, mundo);
}

/** Un mes de todas las monedas y lo que cambian en cada país. */
export function avanzarMonedas(partida: Partida, fecha: string): void {
  const { monedas } = partida;
  if (!monedas) return;
  const mundo = mundoDe(partida);
  const bancos = Object.keys(monedas);
  // Primero, las que flotan; después, las que siguen a otra.
  const antes = new Map(bancos.map((banco) => [banco, monedas[banco]!.valor]));
  for (const banco of bancos) {
    if (monedas[banco]!.regimen === 'flotante') avanzarMoneda(partida, banco, mundo, fecha);
  }
  for (const banco of bancos) {
    const moneda = monedas[banco]!;
    if (moneda.regimen !== 'fija') continue;
    moneda.valor += monedas[moneda.ancla!]!.valor - antes.get(moneda.ancla!)!;
    avanzarMoneda(partida, banco, mundo, fecha);
  }
  const despues = mundoDe(partida);
  for (const [id, estado] of Object.entries(partida.paises)) {
    const moneda = monedaDelPais(partida, id);
    if (moneda) notarLaMoneda(estado, moneda, despues);
  }
  for (const banco of bancos) apuntar(monedas, banco);
}
