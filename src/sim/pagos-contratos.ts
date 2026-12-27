/**
 * Cómo se paga un contrato con otro país (0.60.1): al recibirlo, por adelantado, a crédito o con otro producto.
 *
 * - **Por adelantado,** quien compra paga al firmar lo de un año. Quien vende tiene el dinero antes y lo devuelve según entrega.
 * - **A crédito,** el Estado de quien vende espera: el primer año no cobra, y después cobra todo con intereses.
 * - **Con otro producto,** son dos contratos que valen lo mismo y acaban a la vez: no se mueve dinero.
 *
 * Quien espera puede quedarse sin cobrar: si el otro país va mal de dinero, es más fácil que deje de pagar. Lo que se debe se
 * apunta en dólares corrientes en el propio contrato. Motor puro, sin interfaz; los parámetros, en config/contratos.json.
 */
import { conComercio, type ConComercio } from './comercio';
import config from './config/contratos.json';
import type { ComoSePaga, Contrato, Papel } from './contratos';
import { riesgoDeImpago } from './deuda-ajena';
import { sumarMeses } from './efectos';
import type { Partida } from './partida';

const P = config.pagos;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

/** Lo que cuesta prestar a un país, por encima de lo más seguro (puntos). */
const primaDe = (partida: Partida, pais: string): number =>
  partida.paises[pais]?.mercado?.prima ?? 0;
/** Lo mal que anda de dinero (0 a 1). */
export const apuroDe = (partida: Partida, pais: string): number =>
  entre(primaDe(partida, pais) / P.apuro, 0, 1);
/** Lo que paga al año por comprar a crédito (tanto por uno). */
export function interesDe(partida: Partida, pais: string): number {
  const [base, parte, maximo] = P.interes as [number, number, number];
  return Number(Math.min(maximo, base + (parte * primaDe(partida, pais)) / 100).toFixed(4));
}
/** Los meses que se espera antes de empezar a cobrar un crédito, y los que se tarda en cobrarlo. */
export const mesesDeEspera = (anios: number): number =>
  Math.round(12 * Math.min(P.espera, anios / 2));
/** La parte de un año que se paga al firmar. */
const adelanto = (anios: number): number => Math.min(P.adelanto, anios / 2);
/** Quién espera a que le paguen o le entreguen, y quién debe. */
export const quienDebe = (
  c: Pick<Contrato, 'vende' | 'compra' | 'pago'>,
): { espera: string; debe: string } =>
  c.pago === 'credito' ? { espera: c.vende, debe: c.compra } : { espera: c.compra, debe: c.vende };

/** Lo que le gusta (o no) al otro país la forma de pago (puntos de interés). */
export function loQueGustaElPago(
  partida: Partida,
  pais: string,
  con: string,
  papel: Papel,
  pago: ComoSePaga['pago'],
): number {
  if (!pago || pago === 'trueque') return 0;
  const { gusta, apurado, espera, riesgo } = P.puntos;
  // Con crédito gana tiempo quien compra; con adelanto, quien vende.
  const ganaElOtro = (pago === 'credito') === (papel === 'vende');
  return ganaElOtro
    ? gusta[pago] + apurado * apuroDe(partida, con)
    : -(espera[pago] + riesgo * apuroDe(partida, pais));
}

/** Lo que se prevé con una forma de pago, para el país que la mira (dólares corrientes). */
export interface PrevisionPago {
  /** Lo que se cobra (o se paga) al firmar, y al mes mientras se espera y después. */
  alFirmar: number;
  espera: number;
  despues: number;
  meses: number;
  /** Lo más que se llega a deber, los intereses al año y lo que suman. */
  debe: number;
  interes: number;
  intereses: number;
  /** La probabilidad de que el otro no pague en todo el contrato, y lo que se perdería. */
  riesgo: number;
  pierde: number;
}
export function preverPago(
  partida: Partida,
  pais: string,
  {
    con,
    papel,
    pago,
    vale,
    anios,
  }: { con: string; papel: Papel; pago: ComoSePaga['pago']; vale: number; anios: number },
): PrevisionPago | undefined {
  if (!pago || pago === 'trueque') return undefined;
  const signo = papel === 'vende' ? 1 : -1;
  const credito = pago === 'credito';
  const meses = 12 * anios;
  const espera = credito ? mesesDeEspera(anios) : 0;
  const interes = credito ? interesDe(partida, papel === 'vende' ? con : pais) : 0;
  let debe = credito ? 0 : vale * adelanto(anios);
  for (let i = 0; i < espera; i++) debe = debe * (1 + interes / 12) + vale / 12;
  const mayor = debe;
  let intereses = credito ? debe - (vale * espera) / 12 : 0;
  const primera = debe / (meses - espera) + (debe * interes) / 12;
  for (let i = meses - espera; i > 0; i--) {
    intereses += (debe * interes) / 12;
    debe -= debe / i;
  }
  // Solo corre riesgo quien espera.
  const loEspera = credito === (papel === 'vende');
  const anual = loEspera ? riesgoDeImpago(primaDe(partida, con)) : 0;
  return {
    alFirmar: credito ? 0 : signo * mayor,
    espera: credito ? (-signo * vale) / 12 : 0,
    despues: (credito ? signo : -signo) * primera,
    meses: espera,
    debe: mayor,
    interes,
    intereses: signo * intereses,
    riesgo: 1 - (1 - anual) ** anios,
    pierde: loEspera ? mayor * (1 - P.recupera) : 0,
  };
}

const conNivel = (partida: Partida): number =>
  partida.paises[partida.jugador.paisId]?.economia?.nivelPrecios ?? 1;
/** Lo que vale al año un contrato, en dólares corrientes. */
export const valeAlAnio = (partida: Partida, c: Pick<Contrato, 'cantidad' | 'precio'>): number =>
  c.cantidad * c.precio * conNivel(partida);
function mover(partida: Partida, de: string, a: string, dinero: number): void {
  const [paga, cobra] = [partida.paises[de], partida.paises[a]];
  if (paga) paga.tesoreria -= dinero;
  if (cobra) cobra.tesoreria += dinero;
}
const redondo = (n: number): number => Math.round(n);

/** El día de la firma se paga lo que va por adelantado. Devuelve cuánto. */
export function pagarAlFirmar(partida: Partida, c: Contrato): number {
  if (c.pago !== 'adelantado') return 0;
  const anios = (Date.parse(c.hasta) - Date.parse(c.firma)) / (365.25 * 864e5);
  const dinero = redondo(valeAlAnio(partida, c) * adelanto(anios));
  mover(partida, c.compra, c.vende, dinero);
  c.debe = dinero;
  return dinero;
}
/** Quien debe lo paga todo: al acabar, al romperlo o al cambiarlo. Devuelve cuánto. */
export function liquidar(partida: Partida, c: Contrato): number {
  const { debe = 0 } = c;
  if (!debe) return 0;
  const { espera, debe: quien } = quienDebe(c);
  mover(partida, quien, espera, debe);
  delete c.debe;
  return debe;
}
/** Un mes de los que se pagan antes o después. */
export function mesDePago(partida: Partida, c: Contrato): void {
  const { fecha } = partida;
  if (!c.pago || c.pago === 'trueque') return;
  const { espera, debe: quien } = quienDebe(c);
  const { debe = 0, interes = 0 } = c;
  const sube = (debe * interes) / 12;
  if (c.pago === 'credito') {
    const anios = (Date.parse(c.hasta) - Date.parse(c.firma)) / (365.25 * 864e5);
    if (fecha <= sumarMeses(c.firma, mesesDeEspera(anios))) {
      // (Las empresas de quien vende cobran de su Estado; las de quien compra pagan al suyo.)
      const fiado = redondo((valeAlAnio(partida, c) * (c.llega ?? 1)) / 12);
      mover(partida, espera, quien, fiado);
      c.debe = redondo(debe + sube + fiado);
      return;
    }
  }
  if (!debe) return;
  const quedan = Math.max(
    1,
    Math.round((Date.parse(c.hasta) - Date.parse(fecha)) / (30.44 * 864e5)),
  );
  const cuota = redondo(debe / quedan);
  mover(partida, quien, espera, cuota + redondo(sube));
  c.debe = debe - cuota;
  if (c.debe <= 0) delete c.debe;
}
/** La probabilidad de que este mes quien debe deje de pagar (el país del jugador siempre paga, o rompe el contrato). */
export function riesgoDelMes(partida: Partida, c: Contrato): number {
  if (!c.debe) return 0;
  const { debe } = quienDebe(c);
  if (debe === partida.jugador.paisId) return 0;
  return 1 - (1 - riesgoDeImpago(primaDe(partida, debe))) ** (1 / 12);
}
/** Se recupera una parte y lo demás se pierde. Devuelve lo que se pierde. */
export function dejarDePagar(partida: Partida, c: Contrato): number {
  const { debe = 0 } = c;
  c.debe = redondo(debe * P.recupera);
  return debe - liquidar(partida, c);
}
/** Lo que deben al país los demás por sus contratos, y lo que debe él (dólares corrientes). */
export function loQueSeDebe(
  partida: Pick<Partida, 'contratos'>,
  pais: string,
): { cobrara: number; debe: number } {
  const n = { cobrara: 0, debe: 0 };
  for (const c of partida.contratos ?? []) {
    if (!c.debe) continue;
    const { espera, debe } = quienDebe(c);
    if (espera === pais) n.cobrara += c.debe;
    else if (debe === pais) n.debe += c.debe;
  }
  return n;
}
/** Si quien tiene que pagar al firmar tiene bastante dinero. */
export function tieneParaElAdelanto(partida: Partida, compra: string, dinero: number): boolean {
  const estado = partida.paises[compra];
  return conComercio(estado) && (estado as ConComercio).tesoreria >= dinero;
}
