/**
 * El petróleo y el gas (Fase 47, GDD 6.6): lo que gasta cada país, lo que saca de sus yacimientos, lo que compra a
 * otros y lo que guarda para emergencias. Cada mes:
 *
 * - **El consumo** sigue a la producción del país y a sus centrales, y baja si se encarece.
 * - **Lo que se saca** crece si está caro y baja si se agotan los yacimientos.
 * - **El precio del mundo** sube si los que compran piden más de lo que pueden vender los demás.
 * - **Cada país compra** a los suyos lo que pueden venderle y el resto en el mercado, más caro. El gas necesita un
 *   gasoducto o una planta que descargue los barcos: si un vendedor corta y no cabe por otro sitio, falta.
 *
 * Un combustible caro o que falta encarece la electricidad, sube los precios y baja la producción; a quien lo vende,
 * le da dinero. Lo que se decide está en decidir-combustibles.ts. Motor puro, sin interfaz; los parámetros, en
 * config/combustibles.json.
 */
import type { Azar } from './azar';
import {
  COMBUSTIBLES,
  combustiblesDe2010,
  enBarcos,
  type TipoCombustible,
} from './combustibles-2010';
import config from './config/combustibles.json';
import contratos from './config/contratos.json';
import { golpear } from './economia';
import type { Energia, EstadoConEnergia } from './energia';
import type { Partida } from './partida';

const T = config.tipos;
const Q = config.sacar;
const M = config.mundo;
const R = config.reserva;
const E = config.efectos;
const V = config.aviso;

export type RitmoSacar = -1 | 0 | 1;
/** Para qué se usa la reserva: solo si falta, nunca, o se vende para abaratarlo. */
export const USOS_RESERVA = ['siFalta', 'guardar', 'vender'] as const;
export type UsoReserva = (typeof USOS_RESERVA)[number];

export interface Combustible {
  /** Lo que se gasta y lo que se saca al año, lo que se vende fuera y lo que falta (TWh). */
  gasta: number;
  saca: number;
  vende: number;
  falta: number;
  /** Lo que se compra en el mercado, sin contrato. */
  suelto: number;
  /** Del gas, lo que se podría traer de más por donde queda sitio (TWh al año). */
  sitio?: number;
  /** La parte de sus centrales que está parada porque no llega (tanto por uno). */
  paradas?: number;
  /** Lo que queda en los yacimientos y lo que hay guardado (TWh). */
  reservas: number;
  guarda: number;
  /** Lo que se paga en el país, frente a 2010. */
  precio: number;
  /** Lo que se gastaba sin las centrales, lo que se vendía, lo que se pagaba y la producción del país, en 2010. */
  base: {
    otros: number;
    /** Lo que sus centrales sacaban de otros combustibles parecidos (no se cuenta). */
    aparte?: number;
    vende: number;
    paga: number;
    pib: number;
  };
  /** La parte de lo que se compra a cada país (sin decirlo, la de 2010). */
  compra?: Record<string, number>;
  /** Los días de consumo que se quieren guardar (sin decirlo, los de 2010) y para qué. */
  dias?: number;
  uso?: UsoReserva;
  ritmo?: RitmoSacar;
  /** Lo que se saca de lo que se podría por lo pactado en la OPEP (tanto por uno): src/sim/decidir-propuestas.ts. */
  cuota?: number;
  /** Lo que se podría sacar sin que el Gobierno diga nada (TWh al año); sin decirlo, lo que se saca. */
  puede?: number;
  /** Lo que cambia al año lo que sacan las empresas por ser de quien son y por lo que cobra el Estado (Fase 51). */
  anima?: number;
  /** Se buscan yacimientos nuevos, hasta esa fecha. */
  busca?: string;
  /** Un paro: la parte que no se saca y hasta cuándo. */
  paro?: { parte: number; hasta: string };
  /** Los países que han cortado, y hasta cuándo. */
  cortan?: Record<string, string>;
  /** Los países a los que se les ha cortado, y desde cuándo. */
  corta?: Record<string, string>;
  /** Lo que cabe por gasoductos nuevos con otros países (TWh al año). */
  tubos?: Record<string, number>;
  /** El último aviso: cuándo y con qué precio. */
  aviso?: string;
  visto?: number;
  avisoFalta?: string;
}
export type Combustibles = Record<TipoCombustible, Combustible>;
/** El precio del mundo frente a 2010, y lo que baila. */
export interface MercadoDelMundo {
  precio: Record<TipoCombustible, number>;
  baila: Record<TipoCombustible, number>;
  /** El precio con el que cuentan los que buscan y sacan: tarda en seguir al de hoy. */
  lento: Record<TipoCombustible, number>;
  /** Lo que se pedía en 2010 frente a lo que sobraba. */
  base: Record<TipoCombustible, number>;
  /** Los precios al empezar cada mes, para el gráfico. */
  serie: [petroleo: number, gas: number][];
}

export type EstadoConCombustibles = EstadoConEnergia & {
  energia: Energia & { combustibles: Combustibles };
};
export const conCombustibles = (
  estado: { energia?: Energia } | undefined,
): estado is EstadoConCombustibles => !!estado?.energia?.combustibles;

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
/** (Con cuatro cifras basta, y ocupa menos en la partida guardada.) */
const corto = (n: number): number =>
  n === 0 || !Number.isFinite(n) ? 0 : Number(n.toPrecision(5));
const suma = (l: readonly number[]): number => l.reduce((t, n) => t + n, 0);
const porCombustible = <V>(de: (que: TipoCombustible) => V): Record<TipoCombustible, V> => ({
  petroleo: de('petroleo'),
  gas: de('gas'),
});

// ── De una medida a otra ──

/** Miles de barriles al día, o miles de millones de metros cúbicos de gas al año. */
export const enSuMedida = (que: TipoCombustible, twh: number): number =>
  que === 'petroleo' ? (twh * 1000) / (T.petroleo.unidad * 365) : twh / T.gas.unidad;
/** Dólares de 2010 por barril, o por mil metros cúbicos. */
export const enDolares = (que: TipoCombustible, precio: number): number =>
  precio * T[que].precio * T[que].unidad;
/** Lo que vale una cantidad ($ de 2010). */
export const loQueVale = (que: TipoCombustible, twh: number, precio: number): number =>
  1e6 * twh * T[que].precio * precio;

// ── Lo que tiene cada país ──

const queLaQuema = { petroleo: 'petroleo', gas: 'gas' } as const;
/** Lo que gastan las centrales (TWh al año). */
const enCentrales = (energia: Energia, que: TipoCombustible, aparte = 0): number =>
  Math.max(0, energia.genera[queLaQuema[que]] / T[que].central - aparte);
/** Lo que le falta para lo que gasta: lo que tiene que comprar. */
export const loQueCompra = ({ gasta, saca }: Pick<Combustible, 'gasta' | 'saca'>): number =>
  Math.max(0, gasta - saca);
/** De quién lo compra hoy, en partes. */
export const contratosDe = (
  c: Pick<Combustible, 'compra'>,
  pais: string,
  que: TipoCombustible,
): Readonly<Record<string, number>> => c.compra ?? combustiblesDe2010(pais)?.[que].compra ?? {};
/** Lo que se guarda, en días de lo que se gasta. */
export const diasGuardados = ({ guarda, gasta }: Pick<Combustible, 'guarda' | 'gasta'>): number =>
  (365 * guarda) / Math.max(1e-6, gasta);
export const diasQueSeQuieren = (
  c: Pick<Combustible, 'dias'>,
  pais: string,
  que: TipoCombustible,
): number => c.dias ?? combustiblesDe2010(pais)?.[que].dias ?? 0;

// ── Comprar ──

/** Lo que cabe para que entre gas: por cada gasoducto, y en barcos (TWh al año). */
export interface LoQueCabe {
  tubos: Record<string, number>;
  barcos: number;
}
export function loQueCabe(estado: EstadoConCombustibles, pais: string): LoQueCabe {
  const de2010 = combustiblesDe2010(pais)!.gas;
  const compraba = Math.max(0, de2010.gasta - de2010.saca);
  const { gas } = estado.energia.combustibles;
  const tubos: Record<string, number> = {};
  for (const [otro, parte] of Object.entries(de2010.tubo)) {
    tubos[otro] = compraba * parte * config.caben.tubo;
  }
  for (const [otro, twh] of Object.entries(gas.tubos ?? {})) {
    tubos[otro] = (tubos[otro] ?? 0) + twh;
  }
  const plantas = suma(estado.infraestructuras.redes.regasificadoras.cap);
  // (De donde no se sabe por dónde entra, cabe algo más de lo que se compraba.)
  const sabido = suma(Object.values(de2010.compra)) > 0.3 || plantas > 0;
  // (Un poco se puede llevar siempre en camiones y en barcos pequeños.)
  const poco = config.caben.poco * estado.energia.demanda;
  return {
    tubos,
    barcos: poco + plantas + (sabido ? 0 : compraba * config.caben.sinDatos),
  };
}

export interface Compras {
  /** Lo que llega de cada país con el que hay contrato, y por dónde. */
  llega: { pais: string; pide: number; tubo: number; barco: number; cortado: boolean }[];
  /** Lo que se compra en el mercado y lo que falta (TWh al año). */
  mercado: number;
  falta: number;
  /** Lo que se podría traer de más por donde queda sitio. */
  sitio: number;
}
/**
 * De dónde sale lo que se compra este mes. `puede`: la parte de lo que se le pide que puede vender cada país.
 * `antes`: lo que se compraba ya en el mercado (tarda en encontrarse más).
 */
export function comprar(
  estado: EstadoConCombustibles,
  pais: string,
  que: TipoCombustible,
  puede: (vendedor: string) => number,
  fecha: string,
): Compras {
  const c = estado.energia.combustibles[que];
  const pide = loQueCompra(c);
  const cabe = que === 'gas' ? loQueCabe(estado, pais) : null;
  let barcos = cabe?.barcos ?? Infinity;
  let sitio = 0;
  const llega = Object.entries(contratosDe(c, pais, que)).map(([vendedor, parte]) => {
    const quiere = parte * pide;
    const cortado = (c.cortan?.[vendedor] ?? '') > fecha;
    const da = cortado ? 0 : quiere * puede(vendedor);
    const cabeEnTubo = cabe ? (cabe.tubos[vendedor] ?? 0) : 0;
    const tubo = Math.min(da, cabeEnTubo);
    if (cabe && !cortado) sitio += 0.5 * Math.max(0, cabeEnTubo - tubo);
    const barco = cabe
      ? Math.min(da - tubo, barcos, Math.max(0, enBarcos(vendedor) * config.caben.barcos))
      : da;
    if (cabe) barcos -= barco;
    return { pais: vendedor, pide: quiere, tubo, barco, cortado };
  });
  const tiene = suma(llega.map((l) => l.tubo + l.barco));
  const queda = Math.max(0, pide - tiene);
  sitio += Math.max(0, barcos);
  // (Lo que se encuentra en el mercado sube poco a poco.)
  const encuentra = c.suelto + T[que].sube * pide;
  const mercado = Math.min(queda, encuentra, sitio);
  return { llega, mercado, falta: Math.max(0, queda - mercado), sitio };
}

/** Lo que se paga en el país frente al precio del mundo de 2010. */
function loQuePaga(
  que: TipoCombustible,
  { gasta, saca }: Pick<Combustible, 'gasta' | 'saca'>,
  suelto: number,
  mundo: number,
): number {
  const fuera = entre(loQueCompra({ gasta, saca }) / Math.max(1e-6, gasta), 0, 1);
  const enMercado = entre(suelto / Math.max(1e-6, gasta), 0, fuera);
  // (Quien lo vende lo da más barato en casa.)
  const sigue = saca > 1.3 * gasta ? 0.4 * T[que].propio : T[que].propio;
  const propio = 1 + sigue * (mundo - 1);
  return (1 - fuera) * propio + (fuera - enMercado) * mundo + enMercado * mundo * T[que].mercado;
}

/** Lo que se pagará, frente a 2010, si se compra tanto en el mercado. */
export const loQuePagaria = (
  que: TipoCombustible,
  c: Combustible,
  suelto: number,
  falta: number,
  mundo: number,
): number =>
  (loQuePaga(que, c, suelto, mundo) / c.base.paga) * (1 + 1.5 * (falta / Math.max(1e-6, c.gasta)));

// ── Empezar ──

/** Pone los de 2010 a los países que no los tienen, y el mercado del mundo. */
export function ponerCombustibles(partida: Pick<Partida, 'paises' | 'combustibles'>): void {
  const { paises } = partida;
  for (const [pais, { energia, economia }] of Object.entries(paises)) {
    if (!energia || energia.combustibles || !economia) continue;
    const de2010 = combustiblesDe2010(pais);
    if (!de2010) continue;
    energia.combustibles = porCombustible((que): Combustible => {
      const { gasta, saca, reservas, dias, compra } = de2010[que];
      const vende = Math.max(0, saca - gasta);
      const queman = enCentrales(energia, que);
      const suelto = Math.max(0, gasta - saca) * Math.max(0, 1 - suma(Object.values(compra)));
      return {
        gasta,
        saca,
        vende,
        falta: 0,
        suelto: corto(suelto),
        reservas,
        guarda: corto((gasta * dias) / 365),
        precio: 1,
        base: {
          otros: corto(Math.max(0.05 * gasta, gasta - queman)),
          ...(queman > 0.95 * gasta ? { aparte: corto(queman - 0.95 * gasta) } : {}),
          vende: corto(vende),
          paga: corto(loQuePaga(que, { gasta, saca }, suelto, 1)),
          pib: Math.round(Math.max(1, economia.pib)),
        },
      };
    });
  }
  partida.combustibles ??= {
    precio: { petroleo: 1, gas: 1 },
    baila: { petroleo: 0, gas: 0 },
    lento: { petroleo: 1, gas: 1 },
    base: porCombustible((que) => {
      let pide = 0;
      let sobra = 0;
      for (const pais of Object.keys(paises)) {
        const de2010 = combustiblesDe2010(pais)?.[que];
        if (!de2010 || !paises[pais]!.energia) continue;
        pide += Math.max(0, de2010.gasta - de2010.saca);
        sobra += Math.max(0, de2010.saca - de2010.gasta);
      }
      return corto(pide / Math.max(1e-6, sobra)) || 1;
    }),
    serie: [[1, 1]],
  };
}

// ── Cada mes ──

/** Lo que se saca de verdad de lo que se podría: con lo que manda el Gobierno y sin lo que está parado. */
const ritmoDe = ({ ritmo = 0, cuota = 1 }: Pick<Combustible, 'ritmo' | 'cuota'>): number =>
  cuota * Q.ritmo[ritmo + 1]!;

/** El consumo y lo que se saca, en un mes. */
function mesDeUno(
  c: Combustible,
  que: TipoCombustible,
  estado: EstadoConCombustibles,
  mundo: number,
  fecha: string,
): void {
  const { energia, economia } = estado;
  const D = T[que];
  const anios = Number(fecha.slice(0, 4)) - 2010 + (Number(fecha.slice(5, 7)) - 1) / 12;
  const activo = (Math.max(1, economia.pib) / c.base.pib) ** D.crece;
  const otros =
    c.base.otros * activo * (1 - D.ahorro) ** anios * entre(c.precio, 0.3, 5) ** -D.baja;
  const meta = otros + enCentrales(energia, que, c.base.aparte);
  c.gasta = corto(c.gasta + (meta - c.gasta) / D.meses);
  if (!(c.saca > 0) && !(c.reservas > 0)) return;
  // Lo que se saca.
  const parado = c.paro && c.paro.hasta > fecha ? 1 - c.paro.parte : 1;
  if (c.paro && c.paro.hasta <= fecha) delete c.paro;
  const quedan = c.reservas / Math.max(1e-6, c.saca);
  const [min, max] = Q.limites as [number, number];
  const crece = entre(
    Q.crece +
      Q.precio * Math.log2(mundo) +
      (c.anima ?? 0) -
      Q.agota * entre(1 - quedan / Q.anios, 0, 1),
    min,
    max,
  );
  c.puede = corto((c.puede ?? c.saca) * (1 + crece / 12));
  const va = c.puede * ritmoDe(c) * parado;
  // (Un paro se nota enseguida; lo que manda el Gobierno, poco a poco.)
  c.saca = corto(parado < 1 || va < 0.8 * c.saca ? va : c.saca + (va - c.saca) / Q.tarda);
  c.reservas = corto(
    Math.max(0, c.reservas - (c.saca / 12) * (1 - Q.descubre * entre(mundo, 0.4, 1.3))),
  );
}

/** Mueve el mercado del mundo un mes: lo que se pide frente a lo que hay. */
function moverPrecios(
  mundo: MercadoDelMundo,
  paises: readonly (readonly [string, EstadoConCombustibles])[],
  /** Lo que no puede salir de cada país por un estrecho cortado. */
  atrapados: Readonly<Record<string, number>>,
  azar: Azar,
): void {
  const pide = porCombustible(() => 0);
  const sobra = porCombustible(() => 0);
  for (const [pais, { energia }] of paises) {
    for (const que of COMBUSTIBLES) {
      const { gasta, saca } = energia.combustibles[que];
      if (gasta > saca) pide[que] += gasta - saca;
      else sobra[que] += (saca - gasta) * (1 - (atrapados[pais] ?? 0));
    }
  }
  const [min, max] = M.limites as [number, number];
  const metas = porCombustible((que) => {
    // (Sin quien venda o sin quien compre no hay mercado.)
    if (!(sobra[que] > 0) || !(pide[que] > 0)) return 1;
    const q = pide[que] / Math.max(1e-6, sobra[que]) / mundo.base[que];
    return entre(q ** M.sensible[que], min, max);
  });
  metas.gas = metas.gas ** (1 - M.ligado) * mundo.precio.petroleo ** M.ligado;
  for (const que of COMBUSTIBLES) {
    mundo.baila[que] = corto(
      M.vuelve * mundo.baila[que] + M.baila * (2 * azar.siguiente() - 1) * 1.7,
    );
    const va = entre(metas[que] * Math.exp(mundo.baila[que]), min, max);
    mundo.precio[que] = corto(mundo.precio[que] * (va / mundo.precio[que]) ** (1 / M.tarda));
    mundo.lento[que] = corto(mundo.lento[que] + (mundo.precio[que] - mundo.lento[que]) / Q.mira);
  }
  mundo.serie.push([
    Math.round(1000 * mundo.precio.petroleo) / 1000,
    Math.round(1000 * mundo.precio.gas) / 1000,
  ]);
}

/** Lo que puede vender cada país de lo que se le pide (0 a 1), según lo que le sobra. */
export function loQuePueden(
  paises: Partida['paises'],
  que: TipoCombustible,
  atrapados: Readonly<Record<string, number>> = {},
): (vendedor: string) => number {
  const piden = new Map<string, [hoy: number, era: number]>();
  const apuntar = (vendedor: string, k: 0 | 1, twh: number): void => {
    const suyo = piden.get(vendedor) ?? [0, 0];
    suyo[k] += twh;
    piden.set(vendedor, suyo);
  };
  for (const [pais, estado] of Object.entries(paises)) {
    if (!conCombustibles(estado)) continue;
    const de2010 = combustiblesDe2010(pais)![que];
    const c = estado.energia.combustibles[que];
    const [hoy, era] = [loQueCompra(c), Math.max(0, de2010.gasta - de2010.saca)];
    for (const [v, parte] of Object.entries(de2010.compra)) apuntar(v, 1, parte * era);
    for (const [v, parte] of Object.entries(contratosDe(c, pais, que))) apuntar(v, 0, parte * hoy);
  }
  return (vendedor) => {
    const suyo = piden.get(vendedor);
    const c = paises[vendedor]?.energia?.combustibles?.[que];
    if (!suyo || !(suyo[0] > 0) || !c) return 1;
    const sobraba = c.base.vende;
    if (!(sobraba > 0)) return 1;
    // (Lo que se le pedía en 2010 le llegaba: se compara con aquello.)
    const llegaba = Math.max(suyo[1], sobraba);
    const sobra = (Math.max(0, c.saca - c.gasta) / sobraba) * llegaba;
    return entre(sobra / suyo[0], 0, 1) * (1 - (atrapados[vendedor] ?? 0));
  };
}

/** Cada mes, antes que los países: los precios, y lo que gasta, saca y compra cada uno. */
export function mesDelMundo(partida: Partida, fecha: string, azar: Azar): void {
  const { paises, combustibles: mundo } = partida;
  if (!mundo) return;
  const suyos = Object.entries(paises).filter(
    (par): par is [string, (typeof par)[1] & EstadoConCombustibles] => conCombustibles(par[1]),
  );
  for (const [, estado] of suyos) {
    for (const que of COMBUSTIBLES) {
      mesDeUno(estado.energia.combustibles[que], que, estado, mundo.lento[que], fecha);
    }
  }
  moverPrecios(mundo, suyos, partida.rutas?.crudo ?? {}, azar);
  for (const que of COMBUSTIBLES) {
    const puede = loQuePueden(paises, que, partida.rutas?.crudo);
    const vendido = new Map<string, number>();
    let enMercado = 0;
    for (const [pais, estado] of suyos) {
      const c = estado.energia.combustibles[que];
      const { llega, mercado, falta, sitio } = comprar(estado, pais, que, puede, fecha);
      for (const l of llega) {
        vendido.set(l.pais, (vendido.get(l.pais) ?? 0) + l.tubo + l.barco);
      }
      enMercado += mercado;
      // (Lo contratado con otro país llega aunque falte: Fase 57.)
      const suyo = contratos.efectos.cubre * (estado.comercio?.cubre?.[que] ?? 0) * c.gasta;
      const tapa = Math.min(falta, suyo);
      c.suelto = corto(Math.max(0, mercado - (suyo - tapa)));
      c.falta = corto(falta - tapa);
      if (que === 'gas') c.sitio = corto(Math.max(0, sitio - mercado));
    }
    // Lo del mercado lo venden los que tienen de más.
    const libres = suyos.map(([pais, estado]) => {
      const c = estado.energia.combustibles[que];
      const sobra = Math.max(0, c.saca - c.gasta);
      const mio = Math.min(sobra, vendido.get(pais) ?? 0);
      return { c, mio, libre: sobra - mio };
    });
    const total = suma(libres.map((l) => l.libre));
    const parte = total > 0 ? Math.min(1, enMercado / total) : 0;
    for (const { c, mio, libre } of libres) c.vende = corto(mio + parte * libre);
  }
}

/** Lo que cambia la reserva en un mes (TWh; negativo, se saca) y lo que tapa de lo que falta (TWh al año). */
export function moverReserva(
  c: Combustible,
  pais: string,
  que: TipoCombustible,
): { cambia: number; tapa: number; vende: number } {
  const alDia = c.gasta / 365;
  const uso = c.uso ?? 'siFalta';
  const maximo = Math.min(c.guarda, R.vacia * alDia);
  if (uso === 'vender') {
    const sale = Math.min(maximo, R.vende * alDia);
    const tapa = Math.min(12 * sale, c.falta);
    return { cambia: -sale, tapa, vende: 12 * sale - tapa };
  }
  if (c.falta > 0) {
    const sale = uso === 'siFalta' ? Math.min(maximo, c.falta / 12) : 0;
    return { cambia: -sale, tapa: 12 * sale, vende: 0 };
  }
  // (Se llena o se vacía hasta los días que se quieren.)
  const quiere = diasQueSeQuieren(c, pais, que) * alDia;
  const cambia = entre(quiere - c.guarda, -R.vende * alDia, R.llena * alDia);
  return { cambia: Math.abs(cambia) < 0.02 * alDia ? 0 : cambia, tapa: 0, vende: 0 };
}

/**
 * Pasa un mes en un país, con lo que se ha comprado: la reserva, lo que se paga y lo que nota la economía. Devuelve
 * lo que le cuesta al Estado al año (dólares de hoy; negativo, lo que ingresa).
 */
export function mesDeCombustibles(
  estado: EstadoConCombustibles,
  pais: string,
  mundo: Pick<MercadoDelMundo, 'precio'>,
): number {
  const { energia, economia } = estado;
  let gasto = 0;
  let meta = 0;
  let empuje = 0;
  for (const que of COMBUSTIBLES) {
    const c = energia.combustibles[que];
    const P = mundo.precio[que];
    // La reserva.
    const { cambia, tapa, vende } = moverReserva(c, pais, que);
    c.guarda = corto(Math.max(0, c.guarda + cambia));
    c.falta = corto(Math.max(0, c.falta - tapa));
    gasto +=
      loQueVale(que, 12 * cambia, P) +
      R.tener * (loQueVale(que, c.guarda, P) - loQueVale(que, reservaDe2010(pais, que), 1));
    pararCentrales(c);
    // Lo que se paga.
    const falta = c.falta / Math.max(1e-6, c.gasta);
    const paga =
      loQuePagaria(que, c, c.suelto, c.falta, P) *
      (1 - R.abarata * entre(vende / Math.max(1e-6, c.gasta), 0, 0.3));
    const antes = c.precio;
    c.precio = corto(antes + (paga - antes) / 2);
    // Lo que nota la economía: quien lo compra, si se encarece; quien lo vende, al revés.
    const pesa = loQueVale(que, c.base.otros, 1) / c.base.pib;
    empuje += E.precios * Math.min(pesa, 0.12) * Math.log(c.precio / antes);
    const [siempre, segun] = E.falta as [number, number];
    meta -=
      E.compra * Math.min(pesa, 0.15) * Math.log2(c.precio) +
      falta * (siempre * Math.min(1, pesa / V.pesa) + segun * Math.min(pesa, 0.05));
    const vendia = loQueVale(que, c.base.vende, 1) / c.base.pib;
    if (vendia > 1e-4 || c.vende > 0) {
      const gana = loQueVale(que, c.vende, P) / c.base.pib;
      meta +=
        E.vende * Math.min(0.6, vendia) * Math.log2(entre(gana / Math.max(vendia, 0.002), 0.1, 6));
      // (Con lo que crece el país ya crecen los demás ingresos.)
      const crecido = Math.max(1, economia.pib / c.base.pib) ** E.crecido;
      gasto -= E.estado * (loQueVale(que, c.vende, P) - crecido * loQueVale(que, c.base.vende, 1));
    }
  }
  const [min, max] = E.limites as [number, number];
  const antes = energia.puestoCombustibles ?? 0;
  const ahora = Math.round(1e7 * (antes + (entre(meta, min, max) - antes) / E.meses)) / 1e7;
  if (Math.abs(ahora - antes) > 2e-6) {
    golpear(economia, { capital: 0, productividad: (1 + ahora) / (1 + antes) - 1, trabajo: 0 });
    energia.puestoCombustibles = ahora;
  }
  if (Math.abs(empuje) > 1e-6) {
    economia.preciosPendientes = (economia.preciosPendientes ?? 0) + empuje;
  }
  return Math.round(gasto * economia.nivelPrecios);
}
const reservaDe2010 = (pais: string, que: TipoCombustible): number => {
  const d = combustiblesDe2010(pais)?.[que];
  return d ? (d.gasta * d.dias) / 365 : 0;
};

// ── Lo que cambia la electricidad ──

/** Si falta, lo primero que se para son sus centrales; vuelven poco a poco. */
function pararCentrales(c: Combustible): void {
  const falta = c.falta / Math.max(1e-6, c.gasta);
  const antes = c.paradas ?? 0;
  // (Lo que queda para encenderlas: lo que cabe de más por los gasoductos y lo que saca el país de más.)
  const sobra = (c.sitio ?? Infinity) + Math.max(0, c.saca - c.gasta);
  const ahora =
    falta > 0.004
      ? Math.min(0.95, antes + Math.min(0.4, E.luz * falta))
      : antes > 0 && sobra > 0.02 * c.gasta
        ? antes - E.vuelven
        : antes;
  if (ahora > 0) c.paradas = Math.round(1000 * ahora) / 1000;
  else delete c.paradas;
}
/** Si llega (o cabe) para que las empresas hagan más centrales de este tipo. */
export function hayPara({ combustibles }: Pick<Energia, 'combustibles'>, tipo: string): boolean {
  if (!combustibles || (tipo !== 'gas' && tipo !== 'petroleo')) return true;
  const { paradas, sitio = Infinity, gasta, saca } = combustibles[tipo];
  return !paradas && (saca >= gasta || sitio > 0.05 * gasta);
}

/** Lo que cuesta quemar en una central, frente a 2010. */
export const encareceLaCentral = (
  { combustibles, minerales }: Pick<Energia, 'combustibles' | 'minerales'>,
  tipo: string,
): number =>
  combustibles && (tipo === 'gas' || tipo === 'petroleo')
    ? 0.1 + 0.9 * combustibles[tipo].precio
    : ((tipo === 'carbon' ? minerales?.[0] : tipo === 'nuclear' ? minerales?.[1] : 1) ?? 1);
/** La parte de las centrales de gas o de petróleo que tiene con qué trabajar. */
export const combustibleQueLlega = (
  { combustibles }: Pick<Energia, 'combustibles'>,
  tipo: 'gas' | 'petroleo',
): number => 1 - (combustibles?.[tipo].paradas ?? 0);
