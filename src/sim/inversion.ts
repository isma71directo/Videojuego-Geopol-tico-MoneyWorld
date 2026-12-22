/**
 * El dinero del Estado en bolsa (tarea f28-t3; decisión del jugador, 22/12/2026, GDD 6.1): comprar y vender
 * acciones de cualquier país y vender en la bolsa los bancos nacionalizados. Lo invertido da dividendos,
 * pero puede perder valor porque baje la bolsa o la moneda del otro país. Comprar sube el precio y vender
 * lo baja, así que entrar y salir enseguida cuesta dinero. La IA hace lo mismo con las mismas reglas.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/inversion.json.
 */
import { conDatos, type PaisConDatos } from './acontecimientos';
import type { Azar } from './azar';
import { estadoDe, type Banca, type Banco } from './banca';
import { excesoDe, mover, valorDe, type Bolsa } from './bolsa';
import config from './config/inversion.json';
import { anotarDecision } from './decisiones-ia';
import { pibNominal } from './economia';
import { monedaDelPais } from './moneda';
import type { Partida } from './partida';
import { saldo } from './presupuesto';

/** Lo que tiene un Estado en la bolsa de un país. */
export interface Participacion {
  /** Las acciones: valen esto por el índice de la bolsa (en la moneda de su país). */
  acciones: number;
  /** Lo que se pagó por ellas (en la moneda de quien invierte). */
  pagado: number;
}
export type Cartera = Record<string, Participacion>;

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

/** Lo que vale en `a` el dinero de `de`, frente a 2010 (sube si la moneda de `de` se ha encarecido). */
export const cambioEntre = (partida: Partida, de: string, a: string): number =>
  Math.exp((monedaDelPais(partida, de)?.valor ?? 0) - (monedaDelPais(partida, a)?.valor ?? 0));

/** Lo que vale ahora lo invertido en un país (en la moneda de quien invierte). */
export function valorInvertido(partida: Partida, pais: string, en: string): number {
  const acciones = partida.paises[pais]?.cartera?.[en]?.acciones ?? 0;
  const bolsa = partida.paises[en]?.bolsa;
  return bolsa ? acciones * bolsa.indice * cambioEntre(partida, en, pais) : 0;
}

/** Todo lo que tiene en bolsa y lo que pagó por ello. */
export function totalInvertido(partida: Partida, pais: string): { valor: number; pagado: number } {
  const cartera = partida.paises[pais]?.cartera ?? {};
  return {
    valor: Object.keys(cartera).reduce((t, en) => t + valorInvertido(partida, pais, en), 0),
    pagado: Object.values(cartera).reduce((t, p) => t + p.pagado, 0),
  };
}

/** Lo más que puede comprar de una vez en la bolsa de un país (en su moneda; 0 si no se puede). */
export function compraMaxima(partida: Partida, pais: string, en: string): number {
  const estado = partida.paises[pais];
  const bolsa = partida.paises[en]?.bolsa;
  if (!conDatos(estado) || !bolsa || (bolsa.medidas?.suspender ?? '') > partida.fecha) return 0;
  const parte = pais === en ? config.propia : config.ajena;
  const cabe =
    parte * valorDe(bolsa) * cambioEntre(partida, en, pais) - valorInvertido(partida, pais, en);
  const maximo = Math.min(cabe, config.porCompra * pibNominal(estado.economia));
  return maximo >= config.minimo ? maximo : 0;
}

/** Lo que cambia el índice al comprar (o vender, en negativo) ese dinero (logaritmo). */
const impactoDe = (bolsa: Bolsa, dinero: number): number =>
  Math.sign(dinero) * Math.log1p((config.impacto * Math.abs(dinero)) / valorDe(bolsa));

export interface PrevisionInversion {
  /** Lo que se paga (compra) o se recibe (venta), con la comisión. */
  dinero: number;
  /** Lo que sube (o baja) la bolsa (tanto por uno). */
  mueve: number;
  popularidad: number;
  /** Lo que se gana (o se pierde) al vender, y lo que darán al año los dividendos de lo comprado. */
  gana: number;
  dividendo: number;
}

/** Lo que haría comprar (positivo) o vender (negativo) acciones de un país por ese dinero. */
export function preverInversion(
  partida: Partida,
  pais: string,
  en: string,
  dinero: number,
): PrevisionInversion | null {
  const estado = partida.paises[pais];
  const bolsa = partida.paises[en]?.bolsa;
  if (!conDatos(estado) || !bolsa || Number.isNaN(dinero) || dinero === 0) return null;
  const p = config.popularidad;
  const porCien = (n: number): number => (100 * n) / pibNominal(estado.economia);
  const suyo = cambioEntre(partida, en, pais);
  if (dinero > 0) {
    const compra = Math.min(dinero, compraMaxima(partida, pais, en));
    if (compra < config.minimo) return null;
    return {
      dinero: compra,
      mueve: Math.exp(impactoDe(bolsa, compra / suyo)) - 1,
      popularidad: pais === en ? 0 : Math.max(-p.maximo, p.fuera * porCien(compra)),
      gana: 0,
      dividendo: config.dividendo * compra,
    };
  }
  const tiene = valorInvertido(partida, pais, en);
  const cotiza = (bolsa.medidas?.suspender ?? '') <= partida.fecha;
  if (!(tiene > 0) || !cotiza) return null;
  const vende = Math.min(-dinero, tiene);
  const mueve = Math.exp(impactoDe(bolsa, -vende / suyo)) - 1;
  // (Se vende mientras baja: a medio camino entre el precio de antes y el de después.)
  const recibe = vende * (1 + mueve / 2) * (1 - config.comision);
  const gana = recibe - (estado.cartera![en]!.pagado * vende) / tiene;
  return {
    dinero: recibe,
    mueve,
    popularidad: juicio(porCien(gana)),
    gana,
    dividendo: 0,
  };
}

/** Lo que dice la gente de una ganancia o una pérdida del Estado (en % de la economía). */
export const juicio = (porCien: number): number => {
  const p = config.popularidad;
  return entre((porCien > 0 ? p.ganancia : p.perdida) * porCien, -p.maximo, p.maximo) || 0;
};

/** Compra acciones para el Estado, sin anotarlo (también en un desplome). */
export function comprarParaElEstado(
  partida: Partida,
  pais: string,
  en: string,
  dinero: number,
): void {
  const estado = partida.paises[pais]!;
  const otro = partida.paises[en]!;
  const bolsa = otro.bolsa!;
  const suyo = cambioEntre(partida, en, pais);
  const impacto = impactoDe(bolsa, dinero / suyo);
  // (Se compra mientras sube: a medio camino entre el precio de antes y el de después.)
  const precio = bolsa.indice * Math.exp(impacto / 2) * suyo;
  const antes = estado.cartera?.[en] ?? { acciones: 0, pagado: 0 };
  estado.cartera = {
    ...estado.cartera,
    [en]: {
      acciones: antes.acciones + (dinero * (1 - config.comision)) / precio,
      pagado: antes.pagado + dinero,
    },
  };
  estado.tesoreria -= dinero;
  mover(bolsa, otro.economia!, impacto);
}

/** Un gobierno compra (positivo) o vende (negativo) acciones de un país. Devuelve si ha hecho algo. */
export function invertir(partida: Partida, pais: string, en: string, dinero: number): boolean {
  const previsto = preverInversion(partida, pais, en, dinero);
  if (!previsto) return false;
  const estado = partida.paises[pais]!;
  if (dinero > 0) comprarParaElEstado(partida, pais, en, previsto.dinero);
  else {
    const otro = partida.paises[en]!;
    const tiene = valorInvertido(partida, pais, en);
    const queda = 1 - Math.min(1, -dinero / tiene);
    const suya = estado.cartera![en]!;
    if (queda < 0.001) {
      const resto = { ...estado.cartera };
      delete resto[en];
      estado.cartera = resto;
    } else {
      estado.cartera = {
        ...estado.cartera,
        [en]: { acciones: suya.acciones * queda, pagado: suya.pagado * queda },
      };
    }
    estado.tesoreria += previsto.dinero;
    mover(otro.bolsa!, otro.economia!, Math.log1p(previsto.mueve));
  }
  const nota = anotarDecision(
    partida,
    pais,
    dinero > 0 ? 'accionesCompradas' : 'accionesVendidas',
    {
      fecha: partida.fecha,
      dinero: previsto.dinero,
      popularidad: Math.round(10 * previsto.popularidad) / 10 || 0,
    },
  );
  // (Lo que se gana o se pierde al vender: los daños, en negativo, son lo que se gana.)
  nota.danos = -Math.round(previsto.gana) || 0;
  nota.para = { pais: en, hecho: '', tipo: nota.tipo };
  return true;
}

/** Los dividendos de un mes de lo que tiene en bolsa. */
export function cobrarDividendos(partida: Partida, pais: string): void {
  const estado = partida.paises[pais]!;
  if (!estado.cartera) return;
  estado.tesoreria += (config.dividendo / 12) * totalInvertido(partida, pais).valor;
}

// ── Los bancos nacionalizados ──

export interface PrevisionVenta {
  /** Lo que se cobra por el banco y lo que se había puesto en él (dólares). */
  precio: number;
  puesto: number;
  popularidad: number;
}

/** Lo que pagarían ahora por un banco del Estado; null si no lo es o si nadie lo compraría. */
export function preverVentaDeBanco(
  partida: Partida,
  pais: string,
  id: number,
): PrevisionVenta | null {
  const estado = partida.paises[pais];
  if (!conDatos(estado) || !estado.banca) return null;
  const b = estado.banca.bancos.find((banco) => banco.id === id);
  if (!b || b.publico === undefined || !vendible(b, estado.banca)) return null;
  const precio = vecesSuCapital(estado, b) * b.capital * estado.economia.nivelPrecios;
  const puesto = b.publico * estado.economia.nivelPrecios;
  return {
    precio: Math.round(precio),
    puesto: Math.round(puesto),
    popularidad: juicio((100 * (precio - puesto)) / pibNominal(estado.economia)),
  };
}

/** (Un banco sin capital suficiente no lo compra nadie.) */
const vendible = (b: Banco, banca: Banca): boolean =>
  !b.crisis && b.capital > 0 && !['debil', 'apuros'].includes(estadoDe(b, banca));

function vecesSuCapital({ bolsa, economia, banca }: PaisConDatos, b: Banco): number {
  const c = config.banco;
  const [minimo, maximo] = c.limites as [number, number];
  const rentabilidad = (100 * b.beneficio) / b.capital;
  const veces = entre(c.base + c.porRentabilidad * rentabilidad, minimo, maximo);
  const cara = bolsa ? Math.exp(excesoDe(bolsa, economia, banca)) : c.sinBolsa;
  return veces * entre(cara, 0.5, 1.5) * (1 - c.comision);
}

/** El Gobierno vende un banco nacionalizado. */
export function venderBanco(partida: Partida, pais: string, id: number): boolean {
  const previsto = preverVentaDeBanco(partida, pais, id);
  if (!previsto) return false;
  const estado = partida.paises[pais]!;
  const b = estado.banca!.bancos.find((banco) => banco.id === id)!;
  delete b.publico;
  delete b.orden;
  estado.tesoreria += previsto.precio;
  const nota = anotarDecision(partida, pais, 'bancoVendido', {
    fecha: partida.fecha,
    dinero: previsto.precio,
    popularidad: Math.round(10 * previsto.popularidad) / 10 || 0,
  });
  nota.entidad = id;
  nota.danos = previsto.puesto - previsto.precio;
  return true;
}

/** Lo que hace la IA cada mes: vende bancos si le pagan bien o le urge, e invierte lo que le sobra. */
export function invertirComoIa(partida: Partida, pais: string, azar: Azar): void {
  const estado = partida.paises[pais];
  if (!conDatos(estado)) return;
  const { ia } = config;
  const { banca, economia, presupuesto, mercado } = estado;
  const porUno = saldo(presupuesto) / pibNominal(economia);
  const prisa = mercado?.cerrado || porUno < -ia.deficit;
  for (const b of banca?.bancos ?? []) {
    if (b.publico === undefined) continue;
    const previsto = preverVentaDeBanco(partida, pais, b.id);
    if (!previsto) continue;
    const paga = previsto.puesto > 0 ? previsto.precio / previsto.puesto : 1;
    const urge = prisa && paga >= ia.precioConPrisa;
    if (azar.probabilidad(paga >= ia.precio ? ia.venderBanco : urge ? ia.venderConPrisa : 0)) {
      venderBanco(partida, pais, b.id);
    }
  }
  if (prisa) {
    const [en] = Object.keys(estado.cartera ?? {});
    if (en && azar.probabilidad(ia.vender)) invertir(partida, pais, en, -Infinity);
    return;
  }
  if (porUno < ia.superavit || estado.tesoreria <= 0 || !azar.probabilidad(ia.invertir)) return;
  const mercados = Object.entries(partida.paises)
    .flatMap(([id, { bolsa }]): [string, number][] =>
      bolsa && id !== pais ? [[id, valorDe(bolsa)]] : [],
    )
    .sort((a, b) => b[1] - a[1])
    .slice(0, ia.mercados);
  if (mercados.length === 0) return;
  invertir(partida, pais, azar.elegir(mercados)[0], ia.parte * pibNominal(economia));
}
