/**
 * El precio de la electricidad (Fase 46): el de mercado, por lo que cuesta producirla y lo que escasea, y lo que pagan
 * los hogares y las empresas, según lo fije el mercado, una tarifa del Gobierno (si no cubre lo que cuesta, paga el
 * Estado) o un precio máximo (si no lo cubre, pierden las empresas, que construyen menos). Y lo que cuesta un apagón.
 * Lo que se decide está en src/sim/decidir-precio.ts. Motor puro, sin interfaz.
 */
import config from './config/precio-luz.json';
import type { Energia, EstadoConEnergia } from './energia';
import { zonasDe, type InfraCompleta } from './infraestructuras';
import { seExtiende } from './red-electrica';

const Q = config.escasez;
const G = config.apagon;

export const REGIMENES = ['mercado', 'regulada', 'maximo'] as const;
export type RegimenLuz = (typeof REGIMENES)[number];
/** A quién se corta antes si falta electricidad. */
export const CORTES = ['turnos', 'industria', 'hogares'] as const;
export type CorteLuz = (typeof CORTES)[number];

/** Todo en dólares de 2010: los precios, por MWh. */
export interface PrecioLuz {
  regimen: RegimenLuz;
  /** El de mercado; con un precio máximo, puede ser más de lo que cobran las centrales. */
  mayor: number;
  /** Lo que pagan los hogares y las empresas. */
  hogares: number;
  industria: number;
  /** Con una tarifa: lo que se cobra a los hogares y a las empresas. */
  tarifas?: [hogares: number, industria: number];
  /** Con un precio máximo: lo más que cobran las centrales. */
  tope?: number;
  /** A quién se corta antes; si no se dice, por turnos. */
  cortes?: Exclude<CorteLuz, 'turnos'>;
  /** Lo que pone el Estado al año (negativo, lo que gana). */
  estado: number;
  /** Lo que pagaban los hogares la última vez que fue noticia, y cuándo. */
  visto: number;
  aviso?: string;
  /** Lo de 2010: lo que se pagaba, lo que cuesta llevarla (con impuestos) y lo que ya ponía el Estado. */
  base: {
    hogares: number;
    industria: number;
    red: [hogares: number, industria: number];
    estado: number;
  };
}
type ConPrecio = Energia & { precio: PrecioLuz };
export const conPrecio = (energia: Energia): energia is ConPrecio => !!energia.precio;

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const centimos = (n: number): number => Math.round(100 * n) / 100 || 0;

/** Lo que sube el precio porque escasea. */
function escasez(margen: number, falta: number): number {
  const justo = entre((Q.desde - margen) / Q.entre, 0, 1);
  return 1 + Q.sube * justo ** 2 + Q.falta * falta;
}
/** El precio de mercado hoy. */
export function precioDeMercado({ coste, margen, falta, demanda, base }: Energia): number {
  const veces = escasez(margen, falta / Math.max(1e-6, demanda)) / escasez(base.margen, 0);
  return centimos(coste * entre(veces, Q.limites[0]!, Q.limites[1]!));
}
/** Lo que cobran las centrales: el de mercado, o el máximo si no llega. */
export const loQueCobran = ({ precio, coste }: Energia): number =>
  !precio
    ? coste
    : precio.regimen === 'maximo'
      ? Math.min(precio.mayor, precio.tope ?? Infinity)
      : precio.mayor;
/** Lo que gastan los hogares y lo que gastan los demás (TWh al año). */
const gastan = ({ usos, demanda, falta }: Energia): [number, number] => {
  const llega = 1 - falta / Math.max(1e-6, demanda);
  return [usos.hogares * llega, Math.max(0, demanda - usos.hogares) * llega];
};

/** Lo que costaría de verdad a los hogares y a las empresas, sin tarifas. */
export function loQueCuestaDarla(energia: ConPrecio): [hogares: number, industria: number] {
  const { red } = energia.precio.base;
  const cobran = loQueCobran(energia);
  return [centimos(cobran + red[0]), centimos(cobran + red[1])];
}
/** Pone los precios de hoy: con lo que cuesta producirla y con lo que se ha decidido. */
export function mirarPrecio(energia: Energia): void {
  if (!conPrecio(energia)) return;
  const { precio } = energia;
  precio.mayor = precioDeMercado(energia);
  const cuesta = loQueCuestaDarla(energia);
  const pagan = precio.regimen === 'regulada' && precio.tarifas ? precio.tarifas : cuesta;
  const [casas, resto] = gastan(energia);
  [precio.hogares, precio.industria] = pagan;
  precio.estado =
    pagan === cuesta
      ? 0
      : Math.round(1e6 * (casas * (cuesta[0] - pagan[0]) + resto * (cuesta[1] - pagan[1])));
}
/** Lo que paga el Estado al año de más que en 2010 (dólares de 2010; negativo, lo que gana). */
export const pagaDeMas = ({ precio }: Energia): number =>
  precio ? precio.estado - precio.base.estado : 0;
/** Lo que se han encarecido desde 2010 para los hogares y para las empresas (1, igual). */
export const encarecida = ({ precio }: Energia): [hogares: number, industria: number] =>
  precio
    ? [precio.hogares / precio.base.hogares, precio.industria / precio.base.industria]
    : [1, 1];

/** Pone los precios de 2010 a un país que no los tiene. */
export function ponerPrecio(energia: Energia, pais: string): void {
  if (energia.precio) return;
  const { base } = energia;
  const R = config.red;
  const costaria: [number, number] = [
    base.coste * R.parte[0]! + R.hogares * base.local,
    base.coste * R.parte[1]! + R.industria * base.local,
  ];
  const pagaban = (config.pagan as unknown as Record<string, [number, number] | undefined>)[pais];
  const [hogares, industria] = (pagaban ?? costaria).map(centimos) as [number, number];
  const regimen: RegimenLuz = config.mercado.includes(pais) ? 'mercado' : 'regulada';
  // (Donde lo fija el mercado, se paga lo que cuesta.)
  const deVerdad = (paga: number, k: 0 | 1): number =>
    centimos((regimen === 'mercado' ? paga : Math.max(costaria[k], paga)) - base.coste);
  const red: [number, number] = [deVerdad(hogares, 0), deVerdad(industria, 1)];
  energia.precio = {
    regimen,
    mayor: base.coste,
    hogares,
    industria,
    ...(regimen === 'regulada' ? { tarifas: [hogares, industria] } : {}),
    estado: 0,
    visto: hogares,
    base: { hogares, industria, red, estado: 0 },
  };
  // (Lo que el Estado ya ponía en 2010, con lo que se gastaba y costaba entonces.)
  const de2010 = { ...energia, coste: base.coste, margen: base.margen, falta: 0 };
  de2010.precio = { ...energia.precio };
  mirarPrecio(de2010);
  energia.precio.base.estado = de2010.precio.estado;
  mirarPrecio(energia);
}

// ── Si falta, y si se va ──

/** Lo que notan la producción y la gente cuando falta, según a quién se corta antes. */
export const corteDe = ({ precio }: Energia): (typeof config.cortes)[CorteLuz] =>
  config.cortes[precio?.cortes ?? 'turnos'];

const suma = (l: readonly number[]): number => l.reduce((t, n) => t + n, 0);
/** Lo que pesa el riesgo de un apagón: por cómo están las líneas, lo llenas que van y lo justo que se va. */
export function riesgoDeApagon(estado: EstadoConEnergia, riesgo: number): number {
  const { energia, infraestructuras: i } = estado;
  const { cap, estado: como } = i.redes.lineas;
  const media = suma(cap.map((n, k) => n * como[k]!)) / Math.max(1e-6, suma(cap));
  const [min, max] = G.limites as [number, number];
  const viejas = entre(Math.exp((i.base.lineas.estado - media) / G.estado), min, max);
  const demanda = Math.max(1e-6, energia.demanda);
  const llenas = 1 + Math.min(G.atascoMax, (G.atasco * energia.red.atasco) / demanda);
  const [desde, tramo, sube] = G.margen as [number, number, number];
  const justo = 1 + sube * entre((desde - energia.margen) / tramo, 0, 1);
  const falta = 1 + Math.min(G.faltaMax, (G.falta * energia.falta) / demanda);
  return riesgo * viejas * llenas * justo * falta;
}

/** Un apagón: las regiones a oscuras y hasta cuándo. */
export interface Apagon {
  regiones: string[];
  dias: number;
}
/** Dónde se va la luz: empieza por las regiones con las líneas peor (o donde falta) y se extiende. */
export function dondeSeVa(
  estado: InfraCompleta & { energia?: Energia },
  intensidad: number,
  lugar: number,
): Apagon {
  const zonas = zonasDe(estado);
  const { estado: como } = estado.infraestructuras.redes.lineas;
  const falta = estado.energia?.red.falta;
  const n = Math.max(1, Math.round(G.parte[intensidad - 1]! * zonas.length));
  const va = zonas.map((_, k) => como[k]! - 200 * (falta?.[k] ? 1 : 0));
  // (Empieza en una de las que están peor, al azar.)
  const peores = zonas.map((_, k) => k).sort((a, b) => va[a]! - va[b]!);
  const desde = peores[Math.floor(lugar * Math.min(peores.length, 4))]!;
  return {
    regiones: seExtiende(estado, desde, n, va).map((k) => zonas[k]!),
    dias: G.dias[intensidad - 1]!,
  };
}
