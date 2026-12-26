/**
 * El mercado mundial de los productos (mejora del comercio, 0.58.1): el precio de cada uno cambia con lo que cuesta hacerlo
 * (sectores), con las cosechas de los países que más venden y con lo que dejan de vender. Lo nota cada país: gana más si sube
 * lo que vende, y paga más si sube lo que compra. Motor puro, sin interfaz; los parámetros, en config/mercado-mundial.json.
 */
import type { Azar } from './azar';
import {
  BIENES,
  BIENES_DE_SECTOR,
  cambioDelPrecio,
  esCombustible,
  esMineral,
  grupoDe,
  loQueBaila,
  loQueHay,
  loQueHayDe,
  precioDe2010,
  precioDeHoy,
  ramaDe,
  repartoDe,
  type Bien,
  type BienDeSector,
} from './bienes';
import { conComercio, queSeVende, type ConComercio } from './comercio';
import config from './config/mercado-mundial.json';
import { golpear } from './economia';
import { sumarMeses } from './efectos';
import type { Sistema } from './motor';
import { faltaPorLimites } from './limites';
import type { Partida } from './partida';
import type { Rama } from './ramas';
import { serieDe } from './resumen-mercado';

const P = config.precio;
const K = config.cosechas;
const N = config.nota;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const redondo = (n: number, c = 4): number => Number(n.toFixed(c));

/** Lo que cambia lo que hace un país de un producto durante un tiempo. */
export interface Golpe {
  bien: BienDeSector;
  pais: string;
  /** Qué ha pasado: el tipo del suceso. */
  por: string;
  /** Lo que hace de más o de menos (tanto por uno). */
  parte: number;
  /** Lo que vendía de todo lo que se vende en el mundo (tanto por uno). */
  pesa: number;
  desde: string;
  hasta: string;
}
type PorBien = Record<BienDeSector, number>;
export interface MercadoMundial {
  /** Cuánto ha cambiado el precio de cada producto por lo suyo (1, nada): aparte, lo que cuesta hacerlo. */
  precio: PorBien;
  /** El precio de los últimos meses, para saber si sube. */
  lento: PorBien;
  baila: PorBien;
  golpes: Golpe[];
  /** El precio frente a 2010, en milésimas, al empezar cada mes. */
  serie: number[][];
}
const aTodos = (n: number): PorBien =>
  Object.fromEntries(BIENES_DE_SECTOR.map((bien) => [bien, n])) as PorBien;

/** Empieza el mercado en las partidas que no lo tienen, y añade los productos que falten. */
export function ponerMercado(partida: Pick<Partida, 'mercado' | 'paises'>): void {
  const x = partida.mercado;
  if (!x) {
    if (!Object.values(partida.paises).some(conComercio)) return;
    partida.mercado = {
      precio: aTodos(1),
      lento: aTodos(1),
      baila: aTodos(0),
      golpes: [],
      serie: [],
    };
    return;
  }
  x.precio = { ...aTodos(1), ...x.precio };
  x.lento = { ...aTodos(1), ...x.lento };
  x.baila = { ...aTodos(0), ...x.baila };
}

// ── Quién lo vende y quién lo compra ──

export interface EnElMercado {
  pais: string;
  /** Lo que vende o compra fuera al año, en su unidad. */
  cantidad: number;
  /** De todo lo que se vende o se compra en el mundo (tanto por uno). */
  parte: number;
}
export interface MercadoDeUnBien {
  venden: EnElMercado[];
  compran: EnElMercado[];
  /** Todo lo que se vende en el mundo entre países, en su unidad. */
  total: number;
}
/** Los países que venden y los que compran un producto, de más a menos. */
export function mercadoDe(partida: Partida, bien: Bien): MercadoDeUnBien {
  const venden: EnElMercado[] = [];
  const compran: EnElMercado[] = [];
  for (const pais of Object.keys(partida.paises)) {
    const { sobra, compra } = loQueHay(partida, pais, bien);
    // (De casi todo se vende y se compra a la vez: cuenta en los dos lados.)
    if (sobra > 0) venden.push({ pais, cantidad: sobra, parte: 0 });
    if (compra > 0) compran.push({ pais, cantidad: compra, parte: 0 });
  }
  let total = 0;
  for (const lista of [compran, venden]) {
    total = lista.reduce((n, x) => n + x.cantidad, 0);
    for (const x of lista) x.parte = x.cantidad / Math.max(1e-9, total);
    lista.sort((a, b) => b.cantidad - a.cantidad);
  }
  return { venden, compran, total };
}
/** El precio de un producto frente a 2010, al empezar cada mes. */
export function serieDelPrecio(partida: Partida, bien: Bien): number[] {
  if (esCombustible(bien) || esMineral(bien)) return serieDe(partida, bien);
  const k = BIENES_DE_SECTOR.indexOf(bien);
  return [1, ...(partida.mercado?.serie ?? []).map((f) => (f[k] ?? 1000) / 1000)];
}
/** Lo que ha cambiado un precio en los últimos meses (tanto por uno). */
export function cambiaEn(partida: Partida, bien: Bien, meses = 12): number {
  const serie = serieDelPrecio(partida, bien);
  const antes = serie.at(-1 - meses) ?? serie[0] ?? 1;
  return cambioDelPrecio(partida, bien) / Math.max(1e-6, antes) - 1;
}

/** Lo que tiene, vende y compra un país de cada producto, con lo que vale (dólares de 2010, al precio de hoy). */
export interface LineaDelPais {
  bien: Bien;
  vende: number;
  compra: number;
}
export function lineasDelPais(partida: Partida, pais: string): LineaDelPais[] {
  return [...loQueHayDe(partida, pais, BIENES)].map(([bien, { sobra, compra }]) => {
    const precio = precioDeHoy(partida, bien);
    return { bien, vende: sobra * precio, compra: compra * precio };
  });
}

/** Lo que un país vende a otro, por productos (y por sectores, lo que no se cuenta en productos), de más a menos (0 a 1). */
export function loQueSeVendeA(
  partida: Partida,
  de: string,
  a: string,
): { que: Bien | Rama; parte: number }[] {
  const [suyo, otro] = [repartoDe(de), repartoDe(a)];
  const lineas = loQueHayDe(partida, de);
  const partes = queSeVende(partida, de, a).flatMap(({ rama, parte }) => {
    const suyos = BIENES.filter((b) => ramaDe(b) === rama).map((que): [Bien, number] => [
      que,
      esCombustible(que) || esMineral(que)
        ? (lineas.get(que)?.sobra ?? 0) * precioDeHoy(partida, que)
        : suyo[que].hace * otro[que].compra,
    ]);
    const total = suyos.reduce((n, [, x]) => n + x, 0);
    if (!(total > 0)) return [{ que: rama as Bien | Rama, parte }];
    return suyos.map(([que, x]) => ({ que: que as Bien | Rama, parte: (parte * x) / total }));
  });
  return partes.filter(({ parte }) => parte > 0.002).sort((x, y) => y.parte - x.parte);
}

// ── Cada mes ──

const esDelCampo = (bien: string): bien is BienDeSector => K.productos.includes(bien);
/** La cosecha de un país cambia: se anota cuánto pesa en el mundo. */
export function golpearLaCosecha(
  partida: Partida,
  {
    bien,
    pais,
    por,
    parte,
    meses,
  }: Pick<Golpe, 'bien' | 'pais' | 'por' | 'parte'> & { meses: number },
): Golpe | null {
  const { mercado } = partida;
  if (!mercado || !partida.paises[pais]) return null;
  const pesa = mercadoDe(partida, bien).venden.find((x) => x.pais === pais)?.parte ?? 0;
  const golpe: Golpe = {
    bien,
    pais,
    por,
    parte: redondo(parte),
    pesa: redondo(pesa),
    desde: partida.fecha,
    hasta: sumarMeses(partida.fecha, meses),
  };
  mercado.golpes.push(golpe);
  return golpe;
}
/** Lo que pasó el mes pasado en cada país que se nota en sus cosechas. */
function mirarLasCosechas(partida: Partida, fecha: string, azar: Azar): void {
  const antes = sumarMeses(fecha, -1);
  const mes = fecha.slice(0, 7);
  if (partida.opciones.eventosHistoricos) {
    for (const h of config.historicas) {
      if (h.fecha !== mes || !esDelCampo(h.bien)) continue;
      golpearLaCosecha(partida, { ...h, bien: h.bien, por: 'sequia' });
    }
  }
  const pierde = K.sucesos as Readonly<Record<string, number>>;
  for (const [pais, { historial = [] }] of Object.entries(partida.paises)) {
    for (let i = historial.length - 1; i >= 0 && historial[i]!.fecha >= antes; i--) {
      const { tipo, intensidad, fecha: cuando } = historial[i]!;
      const cada = pierde[tipo];
      if (cada === undefined || cuando >= fecha) continue;
      const suyos = loQueHayDe(partida, pais, K.productos as BienDeSector[]);
      for (const bien of K.productos as BienDeSector[]) {
        if (!((suyos.get(bien)?.hace ?? 0) > 0) || !azar.probabilidad(K.parte)) continue;
        const parte = cada * intensidad * (0.6 + 0.8 * azar.siguiente());
        golpearLaCosecha(partida, { bien, pais, por: tipo, parte, meses: K.meses });
      }
    }
  }
}
/** Un mes: las cosechas, los precios y lo que nota cada país. */
export function mesDeMercado(partida: Partida, fecha: string, azar: Azar): void {
  const { mercado } = partida;
  if (!mercado) return;
  mercado.golpes = mercado.golpes.filter((g) => g.hasta > fecha);
  mirarLasCosechas(partida, fecha, azar);
  // Lo que falta (o sobra) en el mundo de cada producto.
  const falta: Partial<PorBien> = {};
  for (const { bien, parte, pesa } of mercado.golpes)
    falta[bien] = (falta[bien] ?? 0) - parte * pesa;
  // (Y lo que otros países no dejan salir.)
  for (const [bien, n] of Object.entries(faltaPorLimites(partida)) as [BienDeSector, number][])
    falta[bien] = (falta[bien] ?? 0) + n;
  // (Y lo que no puede salir por un canal o un estrecho cortado.)
  const atrapados = partida.rutas?.atrapados;
  if (atrapados) {
    for (const bien of BIENES_DE_SECTOR) {
      if (grupoDe(bien) === 'servicios') continue;
      for (const { pais, parte } of mercadoDe(partida, bien).venden)
        if (atrapados[pais]) falta[bien] = (falta[bien] ?? 0) + parte * atrapados[pais];
    }
  }
  const [min, max] = P.limites as [number, number];
  for (const bien of BIENES_DE_SECTOR) {
    const baila = P.vuelve * mercado.baila[bien] + azar.normal(0, loQueBaila(bien));
    mercado.baila[bien] = redondo(baila, 5);
    const meta = entre(Math.exp(P.sensible * (falta[bien] ?? 0) + baila), min, max);
    const hoy = mercado.precio[bien];
    mercado.precio[bien] = redondo(entre(hoy * (meta / hoy) ** (1 / P.tarda), min, max));
    const entero = cambioDelPrecio(partida, bien);
    mercado.lento[bien] = redondo(
      mercado.lento[bien] * (entero / mercado.lento[bien]) ** (1 / P.mira),
    );
  }
  mercado.serie.push(
    BIENES_DE_SECTOR.map((bien) => Math.round(1000 * cambioDelPrecio(partida, bien))),
  );
  if (mercado.serie.length > config.guarda) mercado.serie.shift();
  for (const [pais, estado] of Object.entries(partida.paises)) {
    if (conComercio(estado)) notarElMercado(partida, pais, estado);
  }
}
/** Lo que gana o pierde un país al año porque los precios no son los de siempre (dólares de 2010), y lo que le encarece la cesta. */
export function loQueNota(partida: Partida, pais: string): { gana: number; cesta: number } {
  const { mercado } = partida;
  if (!mercado) return { gana: 0, cesta: 0 };
  let gana = 0;
  let cesta = 0;
  for (const [bien, { sobra, compra }] of loQueHayDe(partida, pais, BIENES_DE_SECTOR)) {
    const suyo = mercado.precio[bien as BienDeSector] - 1;
    if (!suyo) continue;
    const vale = precioDe2010(bien) * (cambioDelPrecio(partida, bien) / (1 + suyo)) * suyo;
    gana += (sobra - compra) * vale;
    if (N.come.includes(bien)) cesta += compra * vale;
  }
  return { gana, cesta };
}
function notarElMercado(partida: Partida, pais: string, estado: ConComercio): void {
  const { economia, comercio: x } = estado;
  const { gana, cesta } = loQueNota(partida, pais);
  const pib = Math.max(1, economia.pib);
  const [min, max] = N.limites as [number, number];
  const antes = x.mundo ?? 0;
  const ahora = redondo(antes + (entre((N.renta * gana) / pib, min, max) - antes) / N.meses, 7);
  if (Math.abs(ahora - antes) > 5e-8) {
    golpear(economia, { capital: 0, productividad: (1 + ahora) / (1 + antes) - 1, trabajo: 0 });
    x.mundo = ahora;
  }
  const caro = x.cesta ?? 0;
  const sube = (entre((N.cesta * cesta) / pib, -N.maximo, N.maximo) - caro) / N.meses;
  if (Math.abs(sube) > 1e-6) {
    economia.preciosPendientes = (economia.preciosPendientes ?? 0) + sube;
    x.cesta = redondo(caro + sube, 6);
  }
}

/** El mercado mundial de los productos: una vez al mes. */
export const sistemaMercadoMundial: Sistema = (pasos, partida, azar) => {
  for (const { ritmo, fecha } of pasos) {
    if (ritmo === 'mensual') mesDeMercado(partida, fecha, azar);
  }
};
