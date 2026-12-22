/**
 * El Estado, socio de los bancos (ajuste f28-a2; decisión del jugador, 22/12/2026, GDD 6.1): comprar una
 * parte de un banco sano para cobrar sus beneficios y, si es grande, decidir si presta más o guarda más
 * capital. También se le puede pedir a un banco nacionalizado. Prestar más anima la economía, pero el
 * banco se vuelve frágil; y si se hunde, el Estado pierde lo que puso.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/socio-bancos.json.
 */
import { conDatos, servicioDe, type PaisConDatos } from './acontecimientos';
import type { Azar } from './azar';
import { beneficioDe, estadoDe, type Banca, type Banco } from './banca';
import { excesoDe } from './bolsa';
import config from './config/socio-bancos.json';
import { anotarDecision } from './decisiones-ia';
import { pibNominal } from './economia';
import { sumarMeses } from './efectos';
import { juicio } from './inversion';
import type { Partida } from './partida';
import { saldo } from './presupuesto';

/** Lo que tiene el Estado de un banco que no es suyo. */
export interface Participacion {
  /** Qué parte (tanto por uno) y lo que ha pagado por ella (dólares de 2010). */
  parte: number;
  pagado: number;
  /** Lo que ha cobrado de sus beneficios (dólares de 2010). */
  cobrado: number;
}
export type OrdenBanco = keyof typeof config.ordenes;
export const ORDENES = Object.keys(config.ordenes) as OrdenBanco[];

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const alPaso = (parte: number): number => Math.round(parte / config.paso) * config.paso;

/** ¿Decide el Estado en el banco? Si es suyo o tiene una parte grande. */
export const manda = (b: Pick<Banco, 'publico' | 'socio'>): boolean =>
  b.publico !== undefined || (b.socio?.parte ?? 0) >= config.manda - 1e-9;

const bancoDe = (partida: Partida, pais: string, id: number) => {
  const estado = partida.paises[pais];
  const b = conDatos(estado) ? estado.banca?.bancos.find((banco) => banco.id === id) : undefined;
  return b && conDatos(estado) && estado.banca ? { estado, banca: estado.banca, b } : null;
};

/** Lo que valen todas sus acciones (dólares), sin la prima de quien compra ni la comisión. */
export function valorDelBanco({ economia, bolsa, banca }: PaisConDatos, b: Banco): number {
  if (!(b.capital > 0)) return 0;
  const [minimo, maximo] = config.limites as [number, number];
  const rentabilidad = (100 * beneficioDe(b, economia)) / b.capital;
  const veces = entre(config.base + config.porRentabilidad * rentabilidad, minimo, maximo);
  const cara = bolsa ? Math.exp(excesoDe(bolsa, economia, banca)) : config.sinBolsa;
  return veces * entre(cara, 0.5, 1.5) * b.capital * economia.nivelPrecios;
}

export interface PrevisionSocio {
  /** La parte que tendría (tanto por uno). */
  parte: number;
  /** Lo que se paga (positivo) o se cobra (negativo), en dólares. */
  dinero: number;
  /** Lo que se gana o se pierde al vender, y lo que se cobraría al año con la parte nueva. */
  gana: number;
  alAnio: number;
  popularidad: number;
}

/** Lo que haría tener esa parte de un banco; null si no se puede. */
export function preverSocio(
  partida: Partida,
  pais: string,
  id: number,
  pedida: number,
): PrevisionSocio | null {
  const suyo = bancoDe(partida, pais, id);
  if (!suyo || !Number.isFinite(pedida)) return null;
  const { estado, banca, b } = suyo;
  if (b.publico !== undefined || b.crisis) return null;
  const parte = alPaso(entre(pedida, 0, config.maximo));
  const antes = b.socio?.parte ?? 0;
  const cambio = parte - antes;
  if (Math.abs(cambio) < config.paso / 2) return null;
  const valor = valorDelBanco(estado, b);
  const nominal = pibNominal(estado.economia);
  const alAnio =
    parte * Math.max(0, beneficioDe(b, estado.economia)) * estado.economia.nivelPrecios;
  if (cambio > 0) {
    // (Un banco débil no vende una parte: para eso está rescatarlo.)
    if (['debil', 'apuros'].includes(estadoDe(b, banca))) return null;
    const dinero = cambio * valor * (1 + config.prima + config.primaPorParte * parte);
    const popularidad = Math.max(
      -config.maximaPopularidad,
      (config.popularidad * 100 * dinero) / nominal,
    );
    return { parte, dinero, gana: 0, alAnio, popularidad };
  }
  const cobra = -cambio * valor * (1 - config.comision);
  const puso = (b.socio!.pagado * -cambio * estado.economia.nivelPrecios) / antes;
  const gana = cobra - puso;
  return { parte, dinero: -cobra, gana, alAnio, popularidad: juicio((100 * gana) / nominal) };
}

/** El Estado pasa a tener esa parte del banco: compra o vende lo que falte. */
export function participar(partida: Partida, pais: string, id: number, pedida: number): boolean {
  const previsto = preverSocio(partida, pais, id, pedida);
  if (!previsto) return false;
  const { estado, b } = bancoDe(partida, pais, id)!;
  const { parte, dinero, gana } = previsto;
  const compra = dinero > 0;
  const antes = b.socio ?? { parte: 0, pagado: 0, cobrado: 0 };
  estado.tesoreria -= dinero;
  if (parte < config.paso / 2) delete b.socio;
  else {
    b.socio = {
      parte,
      pagado: compra
        ? antes.pagado + dinero / estado.economia.nivelPrecios
        : (antes.pagado * parte) / antes.parte,
      cobrado: antes.cobrado,
    };
  }
  if (!manda(b)) delete b.orden;
  const nota = anotarDecision(partida, pais, compra ? 'parteComprada' : 'parteVendida', {
    fecha: partida.fecha,
    dinero: Math.abs(dinero),
    popularidad: Math.round(10 * previsto.popularidad) / 10 || 0,
  });
  nota.entidad = id;
  nota.danos = compra ? 0 : -Math.round(gana) || 0;
  return true;
}

/** Desde cuándo se le puede pedir otra cosa; null si ya se puede. */
export const esperaOrden = (b: Banco, fecha: string): string | null =>
  b.desdeOrden && b.desdeOrden > fecha ? b.desdeOrden : null;

/** El Estado decide que un banco preste más, guarde más capital o vuelva a decidir solo (null). */
export function ordenar(
  partida: Partida,
  pais: string,
  id: number,
  orden: OrdenBanco | null,
): boolean {
  const suyo = bancoDe(partida, pais, id);
  if (!suyo || (orden !== null && !ORDENES.includes(orden))) return false;
  const { b } = suyo;
  if (!manda(b) || b.crisis || (b.orden ?? null) === orden) return false;
  if (esperaOrden(b, partida.fecha)) return false;
  if (orden) b.orden = orden;
  else delete b.orden;
  b.desdeOrden = sumarMeses(partida.fecha, config.meses);
  const nota = anotarDecision(partida, pais, 'ordenBanco', { fecha: partida.fecha });
  nota.entidad = id;
  nota.orden = orden ?? 'libre';
  return true;
}

/** El banco ya no es de sus dueños: lo que tenía el Estado se pierde. Devuelve lo que pierde. */
export function perderParticipacion(b: Banco): number {
  const pierde = b.socio?.pagado ?? 0;
  delete b.socio;
  if (!manda(b)) delete b.orden;
  return pierde;
}

/** Lo que hace la IA cada mes: compra si le sobra dinero, vende si le urge y pide crédito si falta. */
export function participarComoIa(partida: Partida, pais: string, azar: Azar): void {
  const estado = partida.paises[pais];
  if (!conDatos(estado) || !estado.banca) return;
  const { ia } = config;
  const { banca, economia, presupuesto, mercado } = estado;
  const porUno = saldo(presupuesto) / pibNominal(economia);
  const prisa = mercado?.cerrado || porUno < -ia.deficit;
  const servicio = servicioDe(estado, 'economia') / 100;
  for (const b of banca.bancos) {
    // (Con un buen ministerio ve venir los problemas y vende antes de que se hunda.)
    const cae = estadoDe(b, banca) === 'debil';
    if (b.socio && !b.crisis && (prisa || (cae && azar.probabilidad(servicio)))) {
      if (azar.probabilidad(ia.vender)) participar(partida, pais, b.id, 0);
    } else if (manda(b) && !b.crisis && azar.probabilidad(ia.ordenar)) {
      const falta = (economia.credito?.oferta ?? 0) < -ia.falta;
      ordenar(partida, pais, b.id, falta ? 'prestar' : cae ? 'guardar' : null);
    }
  }
  if (prisa || porUno < ia.superavit || estado.tesoreria <= 0) return;
  if (!azar.probabilidad(ia.comprar)) return;
  const posibles = banca.bancos.filter((b) => !b.socio && b.publico === undefined && !b.crisis);
  if (posibles.length === 0) return;
  const [poco, mucho] = ia.parte as [number, number];
  participar(partida, pais, azar.elegir(posibles).id, poco + (mucho - poco) * azar.siguiente());
}

/** Lo que el Estado tiene en los bancos de un país (dólares): lo que vale y lo que pagó. */
export function totalEnBancos(estado: PaisConDatos & { banca: Banca }): {
  valor: number;
  pagado: number;
} {
  const { bancos } = estado.banca;
  return {
    valor: bancos.reduce((t, b) => t + (b.socio?.parte ?? 0) * valorDelBanco(estado, b), 0),
    pagado: bancos.reduce((t, b) => t + (b.socio?.pagado ?? 0), 0) * estado.economia.nivelPrecios,
  };
}
