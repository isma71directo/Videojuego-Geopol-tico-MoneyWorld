/**
 * La red eléctrica (Fase 46, GDD 6.6 ter): lo que pasa por las líneas entre las regiones de un país, lo que no
 * cabe por ellas y lo que se compran y se venden los países vecinos.
 *
 * - **Entre regiones,** la electricidad va de donde sobra a donde falta por todos los caminos a la vez, y más por
 *   los cortos. Si por una línea no cabe más, la región que recibe tiene que producir con sus centrales, aunque
 *   cueste más; si no tiene, le falta. Una región sin líneas (una isla) solo cuenta con lo suyo.
 * - **Entre países,** se vende a quien se le ha encarecido más o le escasea, hasta donde cabe por la línea.
 *
 * Los kilómetros de líneas y su estado se guardan con las demás infraestructuras; las líneas nuevas, en la energía
 * de cada país. Aquí se trabaja en megavatios de media en el año. Motor puro, sin interfaz; los parámetros, en
 * config/red-electrica.json.
 */
import { crearAzar } from './azar';
import config from './config/red-electrica.json';
import { CENTRALES, centralesDe2010, energiaDe2010, recursoDe } from './energia-2010';
import { estadosDe2010, paisDe, semilla, zonasDe, type InfraCompleta } from './infraestructuras';
import { vecindadesDe } from './red';
import { fronterasDe, lineasDe2010, lineasPorMar } from './red-electrica-2010';
import { regionesIniciales } from './regiones';

const L = config.lineas;
const F = config.fuera;

/** Un megavatio que trabaja todo el año da 0,00876 TWh. */
export const TWH = 8.76 / 1000;

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const cifras = (n: number): number => Math.round(n * 1e4) / 1e4 || 0;
function suma(l: readonly number[]): number {
  let total = 0;
  for (const n of l) total += n;
  return total;
}

/** Lo que cambia de la red en la partida, y cómo va. */
export interface RedElectrica {
  /** Lo que se compra a cada vecino (TWh al año; negativo, se le vende), en el orden de fronterasDe. */
  flujos: number[];
  /** Lo que se podría comprar y vender de más este mes. */
  puede: [compra: number, vende: number];
  /** Los megavatios añadidos: con cada vecino, y en cada línea entre regiones. */
  fuera?: number[];
  lineas?: Record<string, number>;
  /** Lo que se produce en otro sitio, más caro, porque no cabe por las líneas (TWh al año). */
  atasco: number;
  /** Lo que se podría producir y no cabe. */
  pierde: number;
  /** Lo que no llega a cada región, si a alguna le falta. */
  falta?: number[];
}

// ── Las líneas ──

/** Una línea entre dos regiones (su lugar entre las del país) y los megavatios de 2010. */
export interface LineaElectrica {
  a: number;
  b: number;
  km: number;
  mw: number;
  mar?: true;
}
interface RedFija {
  lineas: LineaElectrica[];
  /** Lo que gasta cada región, frente a las demás. */
  pesos: number[];
  /** Lo que daban en 2010 las centrales pequeñas de las regiones sueltas (MW de media). */
  fijo: number[];
}
/** Los caminos de la red: a qué grupo está unida cada región, y lo que cambia cada una con lo que entra en otra. */
interface Malla {
  grupo: number[];
  /** Lo fácil que va por cada línea (0, no está hecha). */
  facil: number[];
  /** La inversa de la red (n × n). */
  m: Float64Array;
  n: number;
}

/** Las regiones que quedan unidas entre sí. */
function grupos(
  n: number,
  lineas: readonly LineaElectrica[],
  hechas: readonly boolean[],
): number[] {
  const de = Array.from({ length: n }, (_, k) => k);
  const raiz = (k: number): number => (de[k] === k ? k : (de[k] = raiz(de[k]!)));
  lineas.forEach(({ a, b }, i) => {
    if (hechas[i]) de[raiz(a)] = raiz(b);
  });
  return de.map((_, k) => raiz(k));
}
function mallaDe(
  { lineas, pesos }: Pick<RedFija, 'lineas' | 'pesos'>,
  hechas: readonly boolean[],
): Malla {
  const n = pesos.length;
  const grupo = grupos(n, lineas, hechas);
  // (Va mejor por las cortas y por las que unen regiones grandes.)
  const facil = lineas.map(({ a, b, km }, i) =>
    hechas[i] ? (100 * (pesos[a]! * pesos[b]! + 1e-9) ** 0.25) / Math.max(20, km) : 0,
  );
  const m = new Float64Array(n * n);
  for (const jefe of new Set(grupo)) {
    const suyas = grupo.flatMap((g, k) => (g === jefe ? [k] : []));
    if (suyas.length > 1) invertir(m, n, suyas, lineas, facil);
  }
  return { grupo, facil, m, n };
}
/** La inversa de un grupo de regiones unidas (sumando y quitando una constante, porque lo que entra sale). */
function invertir(
  m: Float64Array,
  n: number,
  suyas: readonly number[],
  lineas: readonly LineaElectrica[],
  facil: readonly number[],
): void {
  const t = suyas.length;
  const lugar = new Map(suyas.map((k, i) => [k, i]));
  const f = suyas.map((_, i) => {
    const fila = new Float64Array(2 * t).fill(1 / t, 0, t);
    fila[t + i] = 1;
    return fila;
  });
  lineas.forEach(({ a, b }, i) => {
    const [x, y] = [lugar.get(a), lugar.get(b)];
    const c = facil[i]!;
    if (!c || x === undefined || y === undefined) return;
    f[x]![x]! += c;
    f[y]![y]! += c;
    f[x]![y]! -= c;
    f[y]![x]! -= c;
  });
  for (let c = 0; c < t; c++) {
    const p = f[c]!;
    const d = p[c]!;
    for (let j = c; j < 2 * t; j++) p[j]! /= d;
    for (let k = 0; k < t; k++) {
      const q = f[k]![c]!;
      if (k === c || q === 0) continue;
      const fila = f[k]!;
      for (let j = c; j < 2 * t; j++) fila[j]! -= q * p[j]!;
    }
  }
  suyas.forEach((k, i) => suyas.forEach((l, j) => (m[k * n + l] = f[i]![t + j]! - 1 / t)));
}

const FIJAS = new Map<string, RedFija>();
/** Las líneas de un país en 2010: por las vecinas, lo que cabe se calcula para lo que pasaba entonces. */
function redFija(pais: string, zonas: readonly string[]): RedFija {
  const hecha = FIJAS.get(pais);
  if (hecha && hecha.pesos.length === zonas.length) return hecha;
  const de2010 = energiaDe2010(pais);
  const donde = new Map(zonas.map((id, k) => [id, k]));
  const suyas = regionesIniciales(pais);
  const pesos = enTotal1(zonas.map((id) => pesoDe(suyas[id]?.hab ?? 1, suyas[id]?.renta ?? 1)));
  const lineas: LineaElectrica[] = [
    ...vecindadesDe(pais, zonas).map(({ a, b, km }) => ({
      a: donde.get(a)!,
      b: donde.get(b)!,
      km,
      mw: 0,
    })),
    ...lineasPorMar(pais).map(([a, b, km, mw]) => ({ a, b, km, mw, mar: true as const })),
  ];
  const fija: RedFija = { lineas, pesos, fijo: zonas.map(() => 0) };
  FIJAS.set(pais, fija);
  if (!de2010 || zonas.length < 2) return fija;
  // Lo que sobraba y faltaba en cada una (MW de media).
  const da = zonas.map(() => 0);
  for (const tipo of CENTRALES) {
    const hay = centralesDe2010(pais, tipo);
    if (!hay || !(de2010.genera[tipo] > 0)) continue;
    const recurso = recursoDe(pais, tipo);
    const util = hay.map((n, k) => n * (recurso?.[k] ?? 1));
    const total = suma(util) || 1;
    util.forEach((n, k) => (da[k]! += (de2010.genera[tipo] * n) / total / TWH));
  }
  for (const { region, twh } of fronterasDe(pais)) da[region]! += twh / TWH;
  const total = suma(da);
  const neto = da.map((n, k) => n - pesos[k]! * total);
  const malla = mallaDe(
    fija,
    lineas.map((l) => !l.mar || l.mw > 0),
  );
  const sobra = new Map<number, number>();
  const gasta = new Map<number, number>();
  malla.grupo.forEach((g, k) => {
    sobra.set(g, (sobra.get(g) ?? 0) + neto[k]!);
    gasta.set(g, (gasta.get(g) ?? 0) + pesos[k]!);
  });
  fija.fijo = malla.grupo.map((g, k) => (-sobra.get(g)! * pesos[k]!) / gasta.get(g)! || 0);
  const pasa = loQuePasa(
    malla,
    lineas,
    neto.map((n, k) => n + fija.fijo[k]!),
  );
  const azar = crearAzar(semilla(`${pais}lineas`));
  const [poco, mucho] = L.uso as [number, number];
  lineas.forEach((l, i) => {
    const uso = poco + (mucho - poco) * azar.siguiente();
    if (l.mar && l.mw === 0) return;
    const cabe = Math.max(
      (L.punta * Math.abs(pasa[i]!)) / uso,
      l.mw,
      L.minimo * total * Math.sqrt(pesos[l.a]! * pesos[l.b]!),
    );
    l.mw = Number(cabe.toPrecision(2));
  });
  return fija;
}
const pesoDe = (hab: number, renta: number): number =>
  Math.max(1, hab) * Math.max(0.05, renta) ** L.renta;
function enTotal1(l: readonly number[]): number[] {
  const total = suma(l) || 1;
  return l.map((n) => n / total);
}

const MALLAS = new Map<string, Malla>();
/** La red de hoy, con las líneas submarinas que se hayan hecho. */
function mallaDeHoy(pais: string, fija: RedFija, red: RedElectrica | undefined): Malla {
  const hechas = fija.lineas.map((l, i) => !l.mar || l.mw > 0 || (red?.lineas?.[i] ?? 0) > 0);
  const clave = `${pais}${hechas.map((x, i) => (fija.lineas[i]!.mar ? Number(x) : '')).join('')}`;
  let malla = MALLAS.get(clave);
  if (!malla || malla.n !== fija.pesos.length) {
    MALLAS.set(clave, (malla = mallaDe(fija, hechas)));
  }
  return malla;
}

/** Lo que pasa por cada línea (MW de media, de «a» a «b») con lo que sobra o falta en cada región. */
function loQuePasa(
  { m, n, facil }: Malla,
  lineas: readonly LineaElectrica[],
  neto: readonly number[],
): number[] {
  const alto = alturas(m, n, neto);
  return lineas.map(({ a, b }, i) => facil[i]! * (alto[a]! - alto[b]!));
}
function alturas(m: Float64Array, n: number, neto: readonly number[]): Float64Array {
  const alto = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    let t = 0;
    for (let j = 0; j < n; j++) t += m[k * n + j]! * neto[j]!;
    alto[k] = t;
  }
  return alto;
}

/** Una línea de hoy, con lo que cabe y lo que pasa. */
export interface LineaDeHoy {
  /** Su lugar en la lista (el que se usa al ampliarla). */
  id: number;
  a: string;
  b: string;
  km: number;
  mar?: true;
  /** Lo que cabe (MW). */
  mw: number;
  /** Lo que pasa en la hora de más consumo (MW, de «a» a «b») y lo llena que va (1, no cabe más). */
  pasa: number;
  llena: number;
}

/** Lo que cabe por cada línea hoy: crecen con lo que se invierte en ellas y pierden si están mal. */
function loQueCabe(estado: ConRed, pais: string, fija: RedFija): number[] {
  const { cap, estado: como, propias } = estado.infraestructuras.redes.lineas;
  const km = lineasDe2010(pais) ?? [];
  const era = estadosDe2010(estado, 'lineas');
  const [min, max] = L.limites as [number, number];
  const vale = cap.map((n, k) => {
    const suyos = n - (propias?.[k] ?? 0);
    return (
      Math.max(0.2, suyos / Math.max(0.01, km[k] ?? suyos)) *
      entre(1 + L.estado * (como[k]! - era[k]!), min, max)
    );
  });
  const red = estado.energia?.red;
  return fija.lineas.map(
    ({ a, b, mw }, i) => (mw + (red?.lineas?.[i] ?? 0)) * Math.sqrt(vale[a]! * vale[b]!),
  );
}

type ConRed = Pick<InfraCompleta, 'infraestructuras' | 'territorio'> & {
  energia?: { red?: RedElectrica };
};

/** Lo que gasta cada región, frente a todo el país. */
export function pesosDeRegiones({ territorio }: Pick<InfraCompleta, 'territorio'>): number[] {
  if (!territorio) return [1];
  return enTotal1(Object.values(territorio.regiones).map((r) => pesoDe(r.hab, r.renta)));
}

export interface RepartoRed {
  /** Lo que pasa de media por cada línea (MW). */
  pasa: number[];
  cabe: number[];
  /** Lo que tiene que producir de más cada región con lo suyo (negativo, de menos): MW de media. */
  sube: number[];
}
/**
 * Lleva la electricidad de unas regiones a otras. `da`: lo que produce y compra fuera cada una (MW de media). Null
 * si el país no tiene regiones.
 */
export function llevar(estado: ConRed, da: readonly number[]): RepartoRed | null {
  const zonas = zonasDe(estado);
  if (zonas.length < 2) return null;
  const pais = paisDe(estado, zonas);
  const fija = redFija(pais, zonas);
  const { m, n, grupo, facil } = mallaDeHoy(pais, fija, estado.energia?.red);
  const { lineas, fijo } = fija;
  const total = suma(da);
  const gasta = pesosDeRegiones(estado).map((parte) => parte * total);
  const neto = da.map((x, k) => x + fijo[k]! - gasta[k]!);
  // Lo que falta o sobra en cada grupo de regiones unidas lo tienen que arreglar ellas.
  const sobra = new Float64Array(n);
  const pide = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    sobra[grupo[k]!]! += neto[k]!;
    pide[grupo[k]!]! += gasta[k]!;
  }
  const sube = neto.map((_, k) => {
    const g = grupo[k]!;
    return Math.abs(sobra[g]!) < 1e-6 ? 0 : (-sobra[g]! * gasta[k]!) / Math.max(1e-9, pide[g]!);
  });
  const alto = alturas(
    m,
    n,
    neto.map((x, k) => x + sube[k]!),
  );
  const cabe = loQueCabe(estado, pais, fija);
  for (let vuelta = 0; vuelta < config.atasco.vueltas; vuelta++) {
    let bien = true;
    for (let i = 0; i < lineas.length; i++) {
      const c = facil[i]!;
      if (c === 0) continue;
      const { a, b } = lineas[i]!;
      const va = c * (alto[a]! - alto[b]!);
      const mas = Math.abs(va) - cabe[i]! / L.punta;
      if (mas <= 1e-3 * Math.max(1, cabe[i]!)) continue;
      bien = false;
      const alivia = c * (m[a * n + a]! + m[b * n + b]! - 2 * m[a * n + b]!);
      const mueve = (Math.sign(va) * mas) / Math.max(0.05, alivia);
      sube[a]! -= mueve;
      sube[b]! += mueve;
      for (let k = 0; k < n; k++) alto[k]! += mueve * (m[k * n + b]! - m[k * n + a]!);
    }
    if (bien) break;
  }
  return {
    pasa: lineas.map(({ a, b }, i) => {
      const max = cabe[i]! / L.punta;
      return entre(facil[i]! * (alto[a]! - alto[b]!), -max, max);
    }),
    cabe,
    sube,
  };
}

/** Cada mes: con lo que invierte el ministerio, las líneas por las que ya no cabe más crecen poco a poco. */
export function reforzar(estado: ConRed, { pasa, cabe }: RepartoRed, invierte: number): void {
  const red = estado.energia?.red;
  if (!red || !(invierte > 0.2)) return;
  const crece = (config.refuerzo.alAnio * Math.min(config.refuerzo.maximo, invierte)) / 12;
  cabe.forEach((mw, i) => {
    if (!(mw > 0) || (Math.abs(pasa[i]!) * L.punta) / mw < config.refuerzo.desde) return;
    (red.lineas ??= {})[i] = Math.round(100 * ((red.lineas[i] ?? 0) + mw * crece)) / 100;
  });
}

/** Las líneas de un país con lo que pasa por ellas; las submarinas que no están hechas, con 0 MW. */
export function lineasDeHoy(estado: ConRed, reparto: RepartoRed | null): LineaDeHoy[] {
  if (!reparto) return [];
  const zonas = zonasDe(estado);
  return redFija(paisDe(estado, zonas), zonas).lineas.map(({ a, b, km, mar }, id) => {
    const mw = reparto.cabe[id]!;
    const pasa = reparto.pasa[id]! * L.punta;
    return {
      id,
      a: zonas[a]!,
      b: zonas[b]!,
      km,
      ...(mar ? { mar } : {}),
      mw,
      pasa,
      llena: mw > 0 ? Math.abs(pasa) / mw : 0,
    };
  });
}

/**
 * Las regiones a las que llega un fallo de la red que empieza en `desde`: va por las líneas, primero a las que
 * están peor (`como`, de menos a más). Hasta `cuantas`; si no quedan unidas, a las peores de las demás.
 */
export function seExtiende(
  estado: ConRed,
  desde: number,
  cuantas: number,
  como: readonly number[],
): number[] {
  const zonas = zonasDe(estado);
  const pais = paisDe(estado, zonas);
  const fija = zonas.length > 1 ? redFija(pais, zonas) : null;
  const { facil } = fija ? mallaDeHoy(pais, fija, estado.energia?.red) : { facil: [] };
  const lineas = (fija?.lineas ?? []).filter((_, i) => (facil[i] ?? 0) > 0);
  const van = new Set([desde]);
  while (van.size < Math.min(cuantas, zonas.length)) {
    const cerca = lineas.flatMap(({ a, b }) =>
      van.has(a) === van.has(b) ? [] : [van.has(a) ? b : a],
    );
    const posibles = cerca.length > 0 ? cerca : zonas.map((_, k) => k).filter((k) => !van.has(k));
    van.add(posibles.reduce((x, y) => (como[y]! < como[x]! ? y : x)));
  }
  return [...van];
}

// ── Entre países ──

/** Una frontera de hoy: lo que cabe (MW) y lo que se compra (TWh al año; negativo, se vende). */
export interface FronteraDeHoy {
  /** Su lugar entre las del país. */
  id: number;
  otro: string;
  region: string;
  km: number;
  mw: number;
  twh: number;
  llena: number;
}
const mwDe = (red: RedElectrica, pais: string, id: number): number =>
  (fronterasDe(pais)[id]?.mw ?? 0) + (red.fuera?.[id] ?? 0);
/** Lo más que pasa al año por una línea entre países (TWh). */
export const maximoAlAnio = (mw: number): number => mw * TWH * F.llena;

export function fronterasDeHoy(estado: ConRed): FronteraDeHoy[] {
  const zonas = zonasDe(estado);
  const pais = paisDe(estado, zonas);
  const red = estado.energia?.red;
  if (!red) return [];
  return fronterasDe(pais).map(({ otro, region, km }, id) => {
    const mw = mwDe(red, pais, id);
    const twh = red.flujos[id] ?? 0;
    return {
      id,
      otro,
      region: zonas[region] ?? zonas[0]!,
      km,
      mw,
      twh,
      llena: mw > 0 ? Math.abs(twh) / maximoAlAnio(mw) : 0,
    };
  });
}

/** Lo que entra por cada región desde otros países (MW de media), si se compra «compra» en total (TWh). */
export function porLasFronteras(estado: ConRed, compra: number): number[] {
  const zonas = zonasDe(estado);
  const entra = zonas.map(() => 0);
  const red = estado.energia?.red;
  if (!red) return entra;
  const pais = paisDe(estado, zonas);
  const suyas = fronterasDe(pais);
  const mas = repartirDeMas(red, pais, compra - suma(red.flujos));
  let falta = compra;
  suyas.forEach(({ region }, i) => {
    const twh = red.flujos[i]! + mas[i]!;
    entra[region]! += twh / TWH;
    falta -= twh;
  });
  // (Lo que no viene de ningún vecino conocido, entre todas.)
  if (Math.abs(falta) > 1e-6) {
    const pesos = pesosDeRegiones(estado);
    pesos.forEach((parte, k) => (entra[k]! += (parte * falta) / TWH));
  }
  return entra;
}
/** Lo que se compra (o se vende) de más, repartido por donde cabe. */
function repartirDeMas(red: RedElectrica, pais: string, mas: number): number[] {
  const cabe = red.flujos.map((twh, i) => {
    const max = maximoAlAnio(mwDe(red, pais, i));
    return Math.max(0, mas > 0 ? max - twh : max + twh);
  });
  const total = suma(cabe);
  if (!(total > 0) || Math.abs(mas) < 1e-6) return cabe.map(() => 0);
  const parte = Math.sign(mas) * Math.min(1, Math.abs(mas) / total);
  return cabe.map((n) => n * parte);
}

/** Lo que mira quien compra y vende: lo que se ha encarecido la electricidad y si escasea. */
export interface SenalDeLuz {
  demanda: number;
  coste: number;
  margen: number;
  base: { coste: number; margen: number };
  /** Lo que no se ha cubierto con lo que estaba previsto comprar (TWh). */
  compra: number;
  red: RedElectrica;
}
const escasea = (margen: number): number => entre((F.margen - margen) / 0.15, 0, 1.5);
const senal = ({ coste, margen, base }: SenalDeLuz): number =>
  F.precio * Math.log(Math.max(0.1, coste / Math.max(1, base.coste))) +
  F.escasez * (escasea(margen) - escasea(base.margen));

/** Lo que se compraba en 2010 y no se sabe a quién. */
const RESTOS = new Map<string, number>();
export function restoDe(pais: string): number {
  let resto = RESTOS.get(pais);
  if (resto === undefined) {
    resto = (energiaDe2010(pais)?.compra ?? 0) - suma(fronterasDe(pais).map((f) => f.twh));
    RESTOS.set(pais, resto);
  }
  return resto;
}

/** Cada mes, antes de producir: lo que cambia lo que se compran unos países a otros. */
export function mesDeIntercambios(luces: Readonly<Record<string, SenalDeLuz | undefined>>): void {
  for (const [pais, una] of Object.entries(luces)) {
    if (!una) continue;
    // Lo que se compró o se vendió de más el mes pasado, a quien podía.
    const de = fronterasDe(pais);
    const mas = una.compra - restoDe(pais) - suma(una.red.flujos);
    if (Math.abs(mas) < 1e-3 * Math.max(1, Math.abs(una.compra))) continue;
    repartirDeMas(una.red, pais, mas).forEach((n, i) => {
      if (n) mover(luces, pais, i, una.red.flujos[i]! + n, de[i]!.otro, de[i]!.espejo);
    });
  }
  for (const [pais, una] of Object.entries(luces)) {
    if (!una) continue;
    fronterasDe(pais).forEach(({ otro, espejo, twh }, i) => {
      const otra = luces[otro];
      if (otro < pais || !otra) return;
      const max = maximoAlAnio(mwDe(una.red, pais, i));
      if (!(max > 0)) return;
      // (A la medida del país que menos gasta.)
      const mueve = Math.min(max, F.medida * Math.min(una.demanda, otra.demanda));
      const quiere = entre(twh + mueve * (senal(una) - senal(otra)), -max, max);
      const hoy = una.red.flujos[i]!;
      mover(luces, pais, i, hoy + (quiere - hoy) / F.meses, otro, espejo);
    });
  }
  for (const [pais, una] of Object.entries(luces)) if (una) mirarLoQuePuede(luces, pais, una);
}
function mover(
  luces: Readonly<Record<string, SenalDeLuz | undefined>>,
  pais: string,
  i: number,
  twh: number,
  otro: string,
  espejo: number,
): void {
  const n = cifras(twh);
  luces[pais]!.red.flujos[i] = n;
  const otra = luces[otro];
  if (otra && espejo >= 0) otra.red.flujos[espejo] = -n || 0;
}
/** Lo que podría comprar y vender de más: hasta lo que cabe, y si el vecino puede. */
export function mirarLoQuePuede(
  luces: Readonly<Record<string, SenalDeLuz | undefined>>,
  pais: string,
  { red }: Pick<SenalDeLuz, 'red'>,
): void {
  const [desde, en] = F.presta as [number, number];
  let compra = 0;
  let vende = 0;
  fronterasDe(pais).forEach(({ otro }, i) => {
    const otra = luces[otro];
    if (!otra) return;
    const max = maximoAlAnio(mwDe(red, pais, i));
    compra += Math.max(0, max - red.flujos[i]!) * entre((otra.margen - desde) / en, 0, 1);
    vende += Math.max(0, max + red.flujos[i]!) * F.vende;
  });
  red.puede = [cifras(compra), cifras(vende)];
}

/** La red con la que empieza un país. */
export const redDe2010 = (pais: string): RedElectrica => ({
  flujos: fronterasDe(pais).map((f) => f.twh),
  puede: [0, 0],
  atasco: 0,
  pierde: 0,
});
