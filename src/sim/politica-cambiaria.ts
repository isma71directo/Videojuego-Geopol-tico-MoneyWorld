/**
 * Lo que un Gobierno puede hacer con su moneda (tarea f27-t2; decisiones del jugador, 22/12/2026,
 * GDD 6.1): dejarla flotar o atarla, devaluar o revaluar, comprar o vender reservas y limitar la
 * salida de dinero. Todo tiene su precio, y la IA usa las mismas reglas, los mismos límites y los
 * mismos costes que el jugador.
 *
 * Solo decide quien tiene moneda propia: los países de una unión, o los que usan la de otro, la
 * comparten.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/moneda.json.
 */
import { conDatos, servicioDe } from './acontecimientos';
import type { Azar } from './azar';
import { bancoDelPais, cambiarCredibilidad, esUnion } from './banco-central';
import config from './config/moneda.json';
import { anotarDecision } from './decisiones-ia';
import { cambiarConfianza, durezaDe } from './economia';
import { sumarMeses } from './efectos';
import type { Sistema } from './motor';
import {
  ANCLAS,
  avanzarMonedas,
  cambioPara,
  controlesDe,
  desalineacion,
  importacionesAlMes,
  mesesDeReservas,
  NIVELES_CONTROLES,
  pibDe,
  type Ancla,
  type Moneda,
  type Monedas,
  type NivelControles,
} from './moneda';
import type { Partida } from './partida';
import { simular, type MesPrevisto } from './prevision';

export type AccionMoneda =
  /** Dejarla flotar (null) o atarla al dólar o al euro, con el cambio de ahora. */
  | { tipo: 'regimen'; ancla: Ancla | null }
  /** Devaluar (negativo) o revaluar una moneda fija (tanto por uno). */
  | { tipo: 'mover'; cambio: number }
  /** Comprar (positivo) o vender reservas (dólares). */
  | { tipo: 'reservas'; importe: number }
  | { tipo: 'controles'; nivel: NivelControles };

/** Por qué no se puede hacer algo. */
export type Impedimento =
  /** La moneda es de una unión o de otro país. */
  | 'compartida'
  /** Ya está así. */
  | 'igual'
  /** Aún no ha pasado el tiempo desde el último cambio. */
  | 'espera'
  /** El dólar y el euro son las que sirven de ancla. */
  | 'ancla'
  /** Para atarla hacen falta más reservas. */
  | 'pocasReservas'
  /** Solo se devalúa una moneda fija. */
  | 'flota'
  /** Quedaría demasiado barata: los demás países no lo aceptarían. */
  | 'barata'
  /** Con una moneda fija, el banco central ya vende lo que haga falta. */
  | 'automatica'
  /** Con una moneda más cara de lo que dice el mercado, nadie vende dólares a ese precio. */
  | 'nadieVende'
  /** Ya se ha comprado o vendido este mes todo lo posible. */
  | 'tope';

export const d = config.decisiones;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

/** Lo que cuesta una decisión: puntos de popularidad y de confianza, y credibilidad (0 a 1). */
export interface Coste {
  popularidad: number;
  confianza: number;
  credibilidad: number;
}
const NADA: Coste = { popularidad: 0, confianza: 0, credibilidad: 0 };

/** Lo más que se puede comprar y vender ahora (dólares). */
export function limitesDeReservas(
  partida: Partida,
  pais: string,
): { comprar: number; vender: number } {
  const moneda = partida.monedas?.[pais];
  if (!moneda) return { comprar: 0, vender: 0 };
  const alMes = d.reservas.maximo * pibDe(partida, pais);
  const queda =
    moneda.reservas - config.reservasMes.mesesMinimo * importacionesAlMes(partida, pais);
  return {
    comprar: Math.max(0, alMes - moneda.intervenido),
    vender: entre(alMes + moneda.intervenido, 0, Math.max(0, queda)),
  };
}

const antesDe = (fecha: string, desde: string | undefined): boolean => !!desde && fecha < desde;

/** Por qué no se puede hacer algo, o null si se puede. */
export function impedimento(
  partida: Partida,
  pais: string,
  accion: AccionMoneda,
): Impedimento | null {
  const moneda = partida.monedas?.[pais];
  if (!moneda || bancoDelPais(pais) !== pais) return 'compartida';
  const { fecha } = partida;
  const cara = desalineacion(moneda);
  switch (accion.tipo) {
    case 'regimen': {
      if (accion.ancla === moneda.ancla) return 'igual';
      if ((ANCLAS as readonly string[]).includes(pais)) return 'ancla';
      if (antesDe(fecha, moneda.desde.regimen)) return 'espera';
      if (accion.ancla === null) return null;
      return mesesDeReservas(partida, pais) < d.regimen.mesesDeReservas ? 'pocasReservas' : null;
    }
    case 'mover': {
      if (moneda.regimen !== 'fija') return 'flota';
      if (antesDe(fecha, moneda.desde.mover)) return 'espera';
      if (accion.cambio === 0) return 'igual';
      return accion.cambio < 0 && cara + Math.log(1 + accion.cambio) < -d.mover.barata
        ? 'barata'
        : null;
    }
    case 'reservas': {
      if (moneda.regimen === 'fija') {
        if (accion.importe < 0) return 'automatica';
        if (cara > config.reservasMes.margen) return 'nadieVende';
      }
      const { comprar, vender } = limitesDeReservas(partida, pais);
      return (accion.importe < 0 ? vender : comprar) <= 0 ? 'tope' : null;
    }
    case 'controles': {
      if (accion.nivel === moneda.controles) return 'igual';
      return antesDe(fecha, moneda.desde.controles) ? 'espera' : null;
    }
  }
}

/** Lo que cuesta una decisión, para enseñarlo antes de tomarla. */
export function costeDe(moneda: Moneda, accion: AccionMoneda): Coste {
  switch (accion.tipo) {
    case 'mover': {
      const m = d.mover;
      const baja = Math.max(0, -accion.cambio);
      // (Revaluar no gusta ni disgusta: lo que hace se nota en el comercio y en los precios.)
      if (baja === 0) return NADA;
      return {
        popularidad: -(m.popularidad + m.popularidadPorParte * baja),
        confianza: -(m.confianza + m.confianzaPorParte * baja),
        credibilidad: -(m.credibilidad + m.credibilidadPorParte * baja),
      };
    }
    case 'regimen': {
      const { flotar, fijar } = d.regimen;
      if (accion.ancla !== null) return { ...NADA, credibilidad: fijar.credibilidad };
      return {
        popularidad: -flotar.popularidad,
        confianza: -flotar.confianza,
        credibilidad: -flotar.credibilidad,
      };
    }
    case 'controles': {
      const antes = controlesDe(moneda.controles);
      const despues = controlesDe(accion.nivel);
      // Al quitarlos solo vuelve una parte.
      const parte = accion.nivel > moneda.controles ? 1 : config.controles.vuelve;
      return {
        popularidad: -parte * (despues.popularidad - antes.popularidad),
        confianza: -parte * (despues.confianza - antes.confianza),
        credibilidad: 0,
      };
    }
    case 'reservas':
      return NADA;
  }
}

/** Lo que se mueve una moneda flotante al comprar o vender reservas (logaritmo). */
export const movimientoPorReservas = (importe: number, pib: number): number =>
  (-d.reservas.porPib * importe) / pib;

/** Lo que suben los precios por el dinero creado para comprar reservas (tanto por uno). */
export const preciosPorReservas = (importe: number, pib: number): number =>
  (d.reservas.precios * importe) / pib;

/** Cambia una moneda, sin costes ni noticias (también para las previsiones). `pib`, en dólares. */
export function aplicarAccion(
  moneda: Moneda,
  accion: AccionMoneda,
  { pib, importaciones }: { pib: number; importaciones: number },
): void {
  switch (accion.tipo) {
    case 'regimen':
      moneda.regimen = accion.ancla ? 'fija' : 'flotante';
      moneda.ancla = accion.ancla;
      moneda.flujo = 0;
      if (!accion.ancla) moneda.valor -= d.regimen.salto * desalineacion(moneda);
      return;
    case 'mover':
      moneda.valor += Math.log(1 + accion.cambio);
      return;
    case 'reservas':
      moneda.reservas += accion.importe;
      moneda.intervenido += accion.importe;
      if (moneda.regimen === 'flotante') {
        moneda.valor += movimientoPorReservas(accion.importe, pib);
      }
      return;
    case 'controles': {
      // Al quitarlos sale de golpe el dinero que estaba retenido.
      const suelta = controlesDe(moneda.controles).retenido - controlesDe(accion.nivel).retenido;
      if (suelta > 0) {
        if (moneda.regimen === 'fija') {
          moneda.reservas = Math.max(0, moneda.reservas - suelta * importaciones);
        } else moneda.valor += movimientoPorReservas(suelta * importaciones, pib);
      }
      moneda.controles = accion.nivel;
    }
  }
}

/** Las monedas atadas a otra la siguen también cuando la mueve una decisión de su Gobierno. */
function arrastrar(monedas: Monedas, ancla: string, cambio: number): void {
  if (cambio === 0) return;
  for (const moneda of Object.values(monedas)) if (moneda.ancla === ancla) moneda.valor += cambio;
}

/** La noticia de cada decisión (comprar o vender reservas no lo es). */
function noticiaDe(accion: AccionMoneda, antes: NivelControles) {
  switch (accion.tipo) {
    case 'mover':
      return accion.cambio < 0 ? 'monedaDevaluada' : 'monedaRevaluada';
    case 'regimen':
      return accion.ancla ? 'monedaFija' : 'monedaFlota';
    case 'controles':
      if (accion.nivel === 2) return 'corralito';
      return accion.nivel > antes ? 'controlesCapital' : 'controlesFin';
    case 'reservas':
      return null;
  }
}

/** Atiende lo que decide un Gobierno, el del jugador o el de la IA. Devuelve si ha hecho algo. */
export function decidirMoneda(partida: Partida, pais: string, accion: AccionMoneda): boolean {
  const estado = partida.paises[pais];
  const moneda = partida.monedas?.[pais];
  if (!moneda || !conDatos(estado)) return false;
  if (accion.tipo === 'mover') {
    if (!Number.isFinite(accion.cambio)) return false;
    accion = { ...accion, cambio: entre(accion.cambio, d.mover.minimo, d.mover.maximo) };
  }
  if (accion.tipo === 'regimen' && accion.ancla && !ANCLAS.includes(accion.ancla)) return false;
  if (accion.tipo === 'controles' && !NIVELES_CONTROLES.includes(accion.nivel)) return false;
  if (impedimento(partida, pais, accion)) return false;
  if (accion.tipo === 'reservas') {
    if (!Number.isFinite(accion.importe) || accion.importe === 0) return false;
    const { comprar, vender } = limitesDeReservas(partida, pais);
    accion = { ...accion, importe: entre(accion.importe, -vender, comprar) };
  }
  const { fecha } = partida;
  const { economia, mercado } = estado;
  const pib = pibDe(partida, pais);
  const importaciones = importacionesAlMes(partida, pais);
  const coste = costeDe(moneda, accion);
  const antes = { valor: moneda.valor, controles: moneda.controles };
  aplicarAccion(moneda, accion, { pib, importaciones });
  arrastrar(partida.monedas!, pais, moneda.valor - antes.valor);
  cambiarConfianza(economia, coste.confianza);
  const banco = partida.bancos?.[pais];
  if (banco) cambiarCredibilidad(banco, coste.credibilidad);
  switch (accion.tipo) {
    case 'regimen':
      moneda.desde.regimen = sumarMeses(fecha, d.regimen.meses);
      break;
    case 'mover':
      moneda.desde.mover = sumarMeses(fecha, d.mover.meses);
      break;
    case 'reservas':
      economia.preciosPendientes =
        (economia.preciosPendientes ?? 0) + preciosPorReservas(accion.importe, pib);
      break;
    case 'controles':
      moneda.desde.controles = sumarMeses(fecha, config.controles.meses);
      if (mercado && accion.nivel > antes.controles) {
        mercado.recargo += controlesDe(accion.nivel).recargo;
      }
  }
  const noticia = noticiaDe(accion, antes.controles);
  if (noticia) {
    anotarDecision(partida, pais, noticia, {
      fecha,
      popularidad: Math.round(coste.popularidad * 10) / 10 || 0,
      moneda: {
        id: pais,
        ...(accion.tipo === 'controles' ? {} : { caida: 1 - Math.exp(moneda.valor - antes.valor) }),
        ...(accion.tipo === 'regimen' && accion.ancla ? { ancla: accion.ancla } : {}),
      },
    });
  }
  return true;
}

/** Los meses que se prevén de una decisión sobre la moneda. */
export const MESES_MONEDA = 12;

/** Lo que pasaría con una decisión (o sin ella), con lo que cuesta: un año, si no se dice más. */
export function preverDecision(
  partida: Partida,
  pais: string,
  accion: AccionMoneda | null,
  meses = MESES_MONEDA,
): MesPrevisto[] {
  const estado = partida.paises[pais];
  if (!conDatos(estado)) return [];
  const { presupuesto, tesoreria, popularidad } = estado;
  const economia = structuredClone(estado.economia);
  const mercado = estado.mercado ? structuredClone(estado.mercado) : null;
  const banco = structuredClone(partida.bancos?.[bancoDelPais(pais)]);
  const cambio = cambioPara(partida, pais);
  if (accion && cambio) {
    const pib = pibDe(partida, pais);
    const coste = costeDe(cambio.moneda, accion);
    if (accion.tipo === 'controles' && mercado && accion.nivel > cambio.moneda.controles) {
      mercado.recargo += controlesDe(accion.nivel).recargo;
    }
    if (accion.tipo === 'reservas') {
      economia.preciosPendientes =
        (economia.preciosPendientes ?? 0) + preciosPorReservas(accion.importe, pib);
    }
    aplicarAccion(cambio.moneda, accion, {
      pib,
      importaciones: importacionesAlMes(partida, pais),
    });
    cambiarConfianza(economia, coste.confianza);
    if (banco) cambiarCredibilidad(banco, coste.credibilidad);
  }
  return simular(
    pais,
    { economia, presupuesto, mercado, tesoreria },
    {
      fecha: partida.fecha,
      meses,
      dureza: durezaDe(partida.opciones.dificultad),
      popularidad,
      banco,
      cambio,
    },
  ).meses;
}

// ── La IA ──

const ia = config.ia;

/** Lo que hace cada mes un Gobierno de la IA con su moneda. */
export function decidirMonedaComoIa(partida: Partida, pais: string, azar: Azar): void {
  const estado = partida.paises[pais];
  const moneda = partida.monedas?.[pais];
  if (!moneda || !conDatos(estado)) return;
  const servicio = servicioDe(estado, 'economia');
  const cara = desalineacion(moneda);
  const meses = mesesDeReservas(partida, pais);
  const decidir = (accion: AccionMoneda): boolean => decidirMoneda(partida, pais, accion);
  if (moneda.regimen === 'fija') {
    const urge =
      (cara > ia.cara && meses < ia.mesesHolgados) ||
      (cara > ia.algoCara && meses < ia.mesesJustos);
    const decide = ia.devaluar + (ia.devaluarPorServicio * servicio) / 100;
    if (urge && azar.probabilidad(decide)) {
      const flota = servicio > ia.servicioFlotar && azar.probabilidad(ia.flotar);
      if (flota && decidir({ tipo: 'regimen', ancla: null })) return;
      const [min, max] = ia.parte as [number, number];
      const baja = 1 - Math.exp(-cara * (min + (max - min) * azar.siguiente()));
      if (decidir({ tipo: 'mover', cambio: -Math.max(0.02, Math.round(baja * 100) / 100) })) return;
    }
    const sobrePrecios = estado.economia.inflacion > 0.02;
    if (cara < -ia.barata && sobrePrecios && azar.probabilidad(ia.revaluar)) {
      decidir({ tipo: 'mover', cambio: ia.revaluacion });
      return;
    }
    if (cara > ia.algoCara && meses < ia.mesesControles && moneda.controles < 2) {
      const extremo = meses < ia.mesesCorralito && servicio < ia.servicioCorralito;
      if (extremo && azar.probabilidad(ia.corralito)) decidir({ tipo: 'controles', nivel: 2 });
      else if (moneda.controles === 0 && azar.probabilidad(ia.controles)) {
        decidir({ tipo: 'controles', nivel: 1 });
      }
      return;
    }
  } else if (meses < ia.mesesObjetivo && estado.economia.nivelRenta !== 'alto') {
    // Con la moneda flotante, repone reservas poco a poco. (La de un país rico se acepta en todas
    // partes: no le hacen falta.)
    decidir({ tipo: 'reservas', importe: ia.compra * pibDe(partida, pais) });
  } else if (
    estado.economia.inflacion > ia.inflacionFijar &&
    !(ANCLAS as readonly string[]).includes(pais) &&
    azar.probabilidad(ia.fijar)
  ) {
    decidir({ tipo: 'regimen', ancla: 'USA' });
    return;
  }
  const tranquila =
    moneda.regimen === 'flotante' || cara < ia.algoCara || meses > ia.mesesTranquilos;
  if (moneda.controles > 0 && tranquila && azar.probabilidad(ia.quitar)) {
    decidir({ tipo: 'controles', nivel: 0 });
  }
}

/** Sistema de las monedas: cada mes, después de los tipos de interés y antes de la economía. */
export const sistemaMoneda: Sistema = (pasos, partida, azar) => {
  if (!partida.monedas) return;
  for (const paso of pasos) {
    if (paso.ritmo !== 'mensual') continue;
    for (const [banco, moneda] of Object.entries(partida.monedas)) {
      moneda.intervenido = 0;
      if (esUnion(banco) || banco === partida.jugador.paisId) continue;
      decidirMonedaComoIa(partida, banco, azar);
    }
    avanzarMonedas(partida, paso.fecha);
  }
};
