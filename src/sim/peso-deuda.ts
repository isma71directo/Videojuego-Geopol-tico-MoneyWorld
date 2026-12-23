/**
 * Lo que pesa la deuda (tarea f31-t1; decisión del jugador, 23/12/2026: un castigo gradual y siempre
 * a la vista, también con moneda propia). Deber mucho no hunde a un país de golpe, pero cada año de
 * ingresos que se debe de más frente a 2010:
 *
 * - encarece los intereses (a quien tiene moneda propia: a los demás ya los castiga su prima);
 * - quita crecimiento: el dinero que va a pagar deuda no va a inversión ni a empresas;
 * - quita popularidad: se pagan los mismos impuestos y se recibe menos.
 *
 * Deber menos que en 2010 hace lo contrario, a la mitad. En 2010 nadie nota nada: los datos de
 * entonces ya cuentan la deuda de entonces. Motor puro; parámetros en src/sim/config/deuda.json.
 */
import config from './config/deuda.json';
import { golpear, type EconomiaPais } from './economia';
import { totalIngresos, type PresupuestoPais } from './presupuesto';

const w = config.peso;

/** Lo que recuerda un país de su deuda. */
export interface PesoDeuda {
  /** Los años de ingresos que debía en 2010. */
  anios2010: number;
  /** La popularidad que le ha quitado (o dado) la deuda hasta ahora (puntos). */
  popularidad: number;
}

/** Lo que hace la deuda de un país. */
export interface EfectoDeuda {
  /** Años de ingresos que se deben, ahora y en 2010. */
  anios: number;
  anios2010: number;
  /** De cada unidad que ingresa el Estado, la parte que se va en intereses. */
  intereses: number;
  /** Lo que cambia el crecimiento de cada año (tanto por uno; negativo, lo frena). */
  crecimiento: number;
  /** Lo que cambia la popularidad (puntos): se nota poco a poco. */
  popularidad: number;
  /** Lo que suma al riesgo del país (y con él, a los intereses). */
  riesgo: number;
}

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

/** Cuántos años de ingresos del Estado hacen falta para pagar toda su deuda. */
export function aniosDeIngresos(presupuesto: PresupuestoPais): number {
  const ingresos = totalIngresos(presupuesto);
  return ingresos > 0 ? Math.max(0, presupuesto.deuda) / ingresos : 0;
}

/** Lo de 2010: en una partida ya empezada, lo primero que se guardó. */
export function pesoInicial(presupuesto: PresupuestoPais): PesoDeuda {
  const { ingresos, deuda } = presupuesto.serie;
  const entonces = ingresos.length > 1 && ingresos[0]! > 0 ? deuda[0]! / ingresos[0]! : null;
  return { anios2010: Math.max(0, entonces ?? aniosDeIngresos(presupuesto)), popularidad: 0 };
}

/** Los años de ingresos que se deben de más (o de menos, a la mitad) frente a 2010. */
function deMas(anios: number, anios2010: number): number {
  const pesan = (n: number): number => Math.max(0, n - w.aniosLibres);
  const cambio = pesan(anios) - pesan(anios2010);
  return cambio >= 0 ? cambio : cambio * w.alivio;
}

/** Lo que hace hoy la deuda de un país, frente a 2010. */
export function efectoDeLaDeuda(
  peso: PesoDeuda | undefined,
  presupuesto: PresupuestoPais,
  dureza: number,
): EfectoDeuda {
  const anios = aniosDeIngresos(presupuesto);
  // (En una partida de antes de la v0.32.0, hasta que pase un mes: lo primero que guardó.)
  const { anios2010 } = peso ?? pesoInicial(presupuesto);
  const mas = deMas(anios, anios2010);
  const ingresos = totalIngresos(presupuesto);
  return {
    anios,
    anios2010,
    intereses: ingresos > 0 ? presupuesto.transversales.intereses / ingresos : 0,
    crecimiento: -entre(mas * w.crecimiento * dureza, -w.crecimientoAlivio, w.crecimientoMaximo),
    popularidad: -entre(mas * w.popularidad * dureza, -w.popularidadAlivio, w.popularidadMaxima),
    riesgo: Math.max(0, mas) * w.riesgo,
  };
}

/** Un mes: la deuda frena (o alivia) la economía. */
export function notarLaDeuda(economia: EconomiaPais, efecto: EfectoDeuda): void {
  if (efecto.crecimiento === 0) return;
  golpear(economia, { capital: 0, trabajo: 0, productividad: efecto.crecimiento / 12 });
  // (El PIB de este mes ya estaba anotado: se corrige.)
  if (economia.serie.length > 1)
    economia.serie[economia.serie.length - 1] = Math.round(economia.pib);
}

/** Un mes: la popularidad se acerca a la que deja la deuda. Devuelve lo que cambia (puntos). */
export function popularidadDeLaDeuda(peso: PesoDeuda, efecto: EfectoDeuda): number {
  const cambio = (efecto.popularidad - peso.popularidad) * w.alMes;
  peso.popularidad += cambio;
  return cambio;
}
