/**
 * Protegerse de una crisis de fuera o ayudar (tarea f28-t2; decisión del jugador, 22/12/2026, GDD 6.1):
 * reducir el dinero que los bancos tienen en un país, garantizar todos los ahorros o prestar dinero a un
 * país para que salve a sus bancos. Todo tiene un coste, y la IA hace lo mismo con las mismas reglas.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/crisis-bancaria.json.
 */
import { conDatos, servicioDe, type PaisConDatos } from './acontecimientos';
import type { Azar } from './azar';
import { decidirPublica } from './banca-publica';
import { cortarCredito, prestadoEnCasa, sumar } from './banca';
import config from './config/crisis-bancaria.json';
import {
  acordar,
  terminarAcuerdo,
  type PropuestaAcuerdo,
  type SectorCredito,
} from './credito-dirigido';
import { dineroEn, quitarDe } from './contagio';
import { agujeroDe, bancaEnApuros, cerrarConPrestamo } from './crisis-bancaria';
import { ofrecer } from './centro-financiero';
import { anotarDecision } from './decisiones-ia';
import { cambiarConfianza, pibNominal } from './economia';
import { sumarMeses } from './efectos';
import { invertir, venderBanco } from './inversion';
import type { Partida } from './partida';
import { emitirA, saldo } from './presupuesto';
import { regular, type AccionRegular } from './regulacion';
import { ordenar, participar, type OrdenBanco } from './socio-bancos';

/** Lo que se ha prestado a otro país para que salve a sus bancos. */
export interface PrestamoAPais {
  a: string;
  /** Lo que queda por devolver (dólares) y hasta cuándo. */
  dinero: number;
  vence: string;
}

/** Lo que un gobierno puede decidir sobre sus bancos (y sobre los de otro país). */
export type AccionBanca =
  | AccionRegular
  /** Reducir a la mitad lo que los bancos tienen en un país. */
  | { tipo: 'exposicion'; pais: string }
  /** Garantizar todos los ahorros, o dejar de hacerlo. */
  | { tipo: 'garantia'; activa: boolean }
  /** Prestar dinero (dólares) a un país para que salve a sus bancos. */
  | { tipo: 'prestar'; pais: string; dinero: number }
  /** Qué parte del crédito del país da la banca pública (tanto por uno; 0, la cierra). */
  | { tipo: 'publica'; parte: number }
  /** Acordar préstamos baratos para un sector, o dejar de pedirlos. */
  | ({ tipo: 'acordar' } & PropuestaAcuerdo)
  | { tipo: 'terminarAcuerdo'; sector: SectorCredito }
  /** Tener esa parte de un banco (tanto por uno), o decidir cuánto presta. */
  | { tipo: 'participar'; banco: number; parte: number }
  | { tipo: 'ordenar'; banco: number; orden: OrdenBanco | null }
  /** Lo que se ofrece a los bancos de otros países (0 a 2). */
  | { tipo: 'centro'; nivel: number }
  /** Vender en la bolsa un banco nacionalizado. */
  | { tipo: 'venderBanco'; banco: number }
  /** Comprar (positivo) o vender (negativo) acciones de un país, en dólares. */
  | { tipo: 'invertir'; pais: string; dinero: number };

const x = config.exposicion;
const pr = config.prestamo;
const g = config.garantia;

const paisDe = (partida: Partida, pais: string): PaisConDatos | null => {
  const estado = partida.paises[pais];
  return conDatos(estado) && estado.banca ? estado : null;
};

/** Lo que haría reducir a la mitad el dinero en un país; null si no se puede. */
export function preverExposicion(
  partida: Partida,
  pais: string,
  en: string,
): { saca: number; pierde: number; desde: string | null } | null {
  const estado = paisDe(partida, pais);
  const otro = partida.paises[en];
  if (!estado || !otro || pais === en) return null;
  const { nivelPrecios } = estado.economia;
  const saca = x.parte * dineroEn(estado.banca!, en) * nivelPrecios;
  if (!(saca > 0)) return null;
  const perdida = conDatos(otro) && bancaEnApuros(otro) ? x.perdidaEnCrisis : x.perdida;
  const desde = estado.banca!.sacado?.[en];
  return { saca, pierde: saca * perdida, desde: desde && desde > partida.fecha ? desde : null };
}

/** Lo que suma a la prima de riesgo garantizar todos los ahorros (puntos). */
export const primaDeLaGarantia = ({ banca, economia }: PaisConDatos): number =>
  Math.min(g.maximo, (g.prima * sumar(banca!.bancos, prestadoEnCasa)) / economia.pib);

/** Lo que les falta a los bancos de un país para volver a estar bien (dólares). */
export function agujeroDelPais(partida: Partida, pais: string): number {
  const estado = paisDe(partida, pais);
  if (!estado || !bancaEnApuros(estado)) return 0;
  const { banca, economia } = estado;
  return sumar(banca!.bancos, (b) => agujeroDe(banca!, b)) * economia.nivelPrecios;
}

/** Lo más que se puede prestar a un país (0: no le hace falta, o no se le puede prestar). */
export function prestamoMaximo(partida: Partida, de: string, a: string): number {
  const propio = paisDe(partida, de);
  if (!propio || de === a) return 0;
  const maximo = Math.min(agujeroDelPais(partida, a), pr.maximo * pibNominal(propio.economia));
  return maximo >= pr.minimo ? maximo : 0;
}

/** Toma una decisión sobre los bancos. Devuelve si ha hecho algo. */
export function decidirBanca(partida: Partida, pais: string, accion: AccionBanca): boolean {
  switch (accion.tipo) {
    case 'regular':
      return regular(partida, pais, accion);
    case 'exposicion':
      return reducirExposicion(partida, pais, accion.pais);
    case 'garantia':
      return garantizar(partida, pais, accion.activa === true);
    case 'prestar':
      return prestar(partida, pais, accion.pais, accion.dinero);
    case 'publica':
      return decidirPublica(partida, pais, accion.parte);
    case 'acordar':
      return acordar(partida, pais, accion);
    case 'terminarAcuerdo':
      return terminarAcuerdo(partida, pais, accion.sector);
    case 'participar':
      return participar(partida, pais, accion.banco, accion.parte);
    case 'ordenar':
      return ordenar(partida, pais, accion.banco, accion.orden);
    case 'centro':
      return ofrecer(partida, pais, accion.nivel);
    case 'venderBanco':
      return venderBanco(partida, pais, accion.banco);
    case 'invertir':
      return invertir(partida, pais, accion.pais, accion.dinero);
    default:
      return false;
  }
}

function reducirExposicion(partida: Partida, pais: string, en: string): boolean {
  const previsto = preverExposicion(partida, pais, en);
  const estado = paisDe(partida, pais);
  if (!previsto || previsto.desde || !estado) return false;
  const { banca, economia } = estado;
  const { nivelPrecios } = economia;
  quitarDe(banca!, en, previsto.saca / nivelPrecios, previsto.pierde / nivelPrecios);
  banca!.sacado = { ...banca!.sacado, [en]: sumarMeses(partida.fecha, x.meses) };
  // Allí falta ese crédito, y se acuerdan de quién se lo ha llevado.
  const otro = partida.paises[en]!;
  const total = otro.banca ? sumar(otro.banca.bancos, prestadoEnCasa) : 0;
  if (otro.economia && total > 0) {
    const falta = previsto.saca / otro.economia.nivelPrecios / total;
    cortarCredito(otro.economia, Math.min(x.ofertaMaxima, falta));
  }
  if (otro.ayudadoPor?.[pais]) otro.ayudadoPor[pais] = Math.max(0, otro.ayudadoPor[pais] - 1);
  const nota = anotarDecision(partida, pais, 'exposicionReducida', {
    fecha: partida.fecha,
    dinero: previsto.saca,
  });
  nota.danos = Math.round(previsto.pierde);
  nota.para = { pais: en, hecho: '', tipo: 'exposicionReducida' };
  return true;
}

function garantizar(partida: Partida, pais: string, activa: boolean): boolean {
  const estado = paisDe(partida, pais);
  if (!estado) return false;
  const banca = estado.banca!;
  if (Boolean(banca.garantia) === activa) return false;
  if (activa) banca.garantia = partida.fecha;
  else {
    delete banca.garantia;
    cambiarConfianza(estado.economia, -g.confianza);
  }
  anotarDecision(partida, pais, activa ? 'garantiaAhorros' : 'garantiaRetirada', {
    fecha: partida.fecha,
  });
  return true;
}

function prestar(partida: Partida, de: string, a: string, pedido: number): boolean {
  const maximo = prestamoMaximo(partida, de, a);
  const dinero = Math.round(Math.min(maximo, Number.isFinite(pedido) ? pedido : 0));
  if (dinero < pr.minimo) return false;
  const propio = paisDe(partida, de)!;
  const otro = paisDe(partida, a)!;
  const { banca, economia, presupuesto } = otro;
  // El dinero va a los bancos que lo necesitan, y el Estado lo debe.
  const falta = agujeroDelPais(partida, a);
  for (const b of banca!.bancos) {
    b.capital += (agujeroDe(banca!, b) * dinero) / falta;
  }
  cerrarConPrestamo(partida, a, de);
  emitirA(presupuesto, { tesoreria: 0 }, dinero, pr.tipo / 100, pr.meses);
  cambiarConfianza(economia, pr.confianza);
  otro.ayudadoPor = { ...otro.ayudadoPor, [de]: (otro.ayudadoPor?.[de] ?? 0) + 2 };
  propio.tesoreria -= dinero;
  propio.prestamos = [
    ...(propio.prestamos ?? []),
    { a, dinero, vence: sumarMeses(partida.fecha, pr.meses) },
  ];
  const porCien = (100 * dinero) / pibNominal(propio.economia);
  const nota = anotarDecision(partida, de, 'prestamoBancos', {
    fecha: partida.fecha,
    dinero,
    popularidad: -Math.round(10 * pr.popularidad * porCien) / 10 || 0,
  });
  nota.para = { pais: a, hecho: '', tipo: 'crisisBancaria' };
  return true;
}

/** Un mes de lo prestado: se cobran los intereses, lo que vence y se pierde lo que no se paga. */
export function cobrarPrestamos(partida: Partida, pais: string, fecha: string): void {
  const estado = partida.paises[pais];
  if (!estado?.prestamos?.length) return;
  estado.prestamos = estado.prestamos.filter((p) => {
    if (partida.paises[p.a]?.mercado?.programa?.tipo === 'impago') {
      const pierde = Math.round(p.dinero * pr.perdida);
      estado.tesoreria += p.dinero - pierde;
      const nota = anotarDecision(partida, pais, 'prestamoPerdido', { fecha, dinero: pierde });
      nota.para = { pais: p.a, hecho: '', tipo: 'impago' };
      return false;
    }
    estado.tesoreria += (p.dinero * pr.tipo) / 1200;
    if (p.vence > fecha) return true;
    estado.tesoreria += p.dinero;
    return false;
  });
}

/** Lo que decide la IA cada mes para proteger a sus bancos o ayudar a los de otro país. */
export function protegerComoIa(partida: Partida, pais: string, azar: Azar): void {
  const estado = paisDe(partida, pais);
  if (!estado) return;
  const { ia } = config;
  const servicio = servicioDe(estado, 'economia') / 100;
  const { banca, economia, presupuesto } = estado;
  const mal = bancaEnApuros(estado);
  if (!banca!.garantia && mal) {
    const panico = estado.historial?.some(
      (h) => h.emergencia?.panico && h.fecha >= sumarMeses(partida.fecha, -g.meses),
    );
    if (panico && azar.probabilidad(ia.garantia)) garantizar(partida, pais, true);
  } else if (banca!.garantia && !mal && azar.probabilidad(ia.quitarGarantia)) {
    garantizar(partida, pais, false);
  }
  for (const [en, parte] of Object.entries(banca!.exposicion)) {
    const otro = partida.paises[en];
    if (parte < ia.exposicionDesde || !conDatos(otro) || !bancaEnApuros(otro)) continue;
    // Quien puede, ayuda; quien no, saca su dinero.
    const sano = !mal && !estado.mercado?.cerrado;
    const deficit = -saldo(presupuesto) / pibNominal(economia);
    const maximo = prestamoMaximo(partida, pais, en);
    const pesa = agujeroDelPais(partida, en) >= ia.prestarDesde * pibNominal(otro.economia);
    // (Al jugador no se le presta sin que lo pida.)
    const puede = sano && en !== partida.jugador.paisId && deficit < ia.prestarDeficit;
    if (puede && pesa && maximo > 0) {
      if (azar.probabilidad(ia.prestar * servicio)) {
        prestar(partida, pais, en, maximo);
        continue;
      }
    }
    if (azar.probabilidad(ia.exposicion * servicio)) reducirExposicion(partida, pais, en);
  }
}
