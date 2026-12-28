/**
 * El comercio entre países (Fase 56, tareas f56-t1 y f56-t2): a quién vende y a quién compra cada uno. Se parte de lo de 2010
 * (config/comercio-2010.json, de scripts/datos/50-comercio.ts) y después cambia con lo que compran los clientes y con los
 * lazos que se hacen o se pierden: lo que un país gana en otro, lo pierden los demás que venden allí. Si un buen cliente
 * entra en crisis, se vende menos fuera, y eso se nota en la producción y en el empleo. Lo que se decide está en
 * decidir-comercio.ts. Parámetros en config/comercio.json. Motor puro, sin interfaz.
 */
import type { Aduanas } from './aduanas';
import type { Almacen } from './almacen';
import type { ArancelesPais } from './aranceles';
import datos from './config/comercio-2010.json';
import config from './config/comercio.json';
import type { BienDeSector } from './bienes';
import type { TratosPais } from './contratos';
import type { Limite } from './limites';
import type { Marcas, Prestigio } from './marcas';
import { pibNominal, type EconomiaPais } from './economia';
import type { EstadoPais, Partida } from './partida';
import { conRamas, RAMAS, sitioDeRama, valoresDeRamas, type Rama } from './ramas';
import type { RutasPais } from './rutas';
import { vendePorImagen } from './imagen';

const { demanda: D, lazos: Z, seguro: S } = config;
type PorPais = Readonly<Record<string, number>>;
const VENDE = datos.vende as Readonly<Record<string, PorPais>>;
const OTROS = datos.otros as PorPais;
const VENDIA = datos.vendia as PorPais;
const SITIO = datos.sitio as unknown as Readonly<Record<string, readonly [number, number]>>;
const suma = (lista: readonly number[]): number => lista.reduce((n, x) => n + x, 0);
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const cinco = (n: number): number => Math.round(1e5 * n) / 1e5;

export type NivelSeguro = 0 | 1 | 2;
export const NIVELES_SEGURO: readonly NivelSeguro[] = [0, 1, 2];
/** Una misión comercial: a qué país, para qué sector y hasta cuándo. */
export interface Mision {
  id: string;
  con: string;
  rama: Rama;
  desde: string;
  hasta: string;
  /** Lo que ha costado (dólares corrientes). */
  coste: number;
}
/** El comercio de un país con los demás. */
export interface ComercioPais extends TratosPais, ArancelesPais {
  /** Lo que compraba fuera al empezar (dólares de 2010). */
  compraba: number;
  /** Lo que compran sus clientes frente a 2010, y lo que ya es normal (logaritmos). */
  piden: number;
  normal: number;
  /** Lo que vende de más o de menos por sus lazos y por los de los demás (logaritmo). */
  gana: number;
  /** Lo que ha hecho en cada país: cuánto más se le vende (logaritmo). */
  lazos?: Record<string, number>;
  /** Lo que vende de más (o de menos) en cada país por la embajada que tiene allí (logaritmo): src/sim/embajadas.ts. */
  cerca?: Record<string, number>;
  misiones?: Mision[];
  /** Cuándo acabó la última misión a cada país. */
  pasadas?: Record<string, string>;
  seguro?: NivelSeguro;
  /** Desde cuándo está así el seguro. */
  seguroDesde?: string;
  /** Lo que cuesta al año (dólares de 2010). */
  gasto?: number;
  /** Lo que compraba cada cliente hace un año, y cuándo se avisó de él por última vez (solo el jugador). */
  hace?: Record<string, number>;
  avisos?: Record<string, string>;
  /** Lo que gana o pierde por los precios del mundo, y lo que le encarecen la cesta (parte de la producción). */
  mundo?: number;
  cesta?: number;
  /** Los productos que no deja vender fuera del todo, y lo que nota por ello (src/sim/limites.ts). */
  limites?: Partial<Record<BienDeSector, Limite>>;
  quedan?: { cesta: number; vende: number; sectores: Partial<Record<Rama, number>> };
  /** Las reservas de productos del Estado (src/sim/almacen.ts). */
  almacen?: Almacen;
  /** La fama de sus productos, si ha cambiado desde 2010, y lo que nota por ella (src/sim/marcas.ts). */
  marcas?: Marcas;
  prestigio?: Prestigio;
  /** El rumbo de sus barcos y lo que nota por los canales y estrechos con problemas (src/sim/rutas.ts). */
  rutas?: RutasPais;
  /** Lo que se controla en la frontera (src/sim/aduanas.ts); solo el país del jugador. */
  aduanas?: Aduanas;
  /** Lo que se vende y se compra fuera cada trimestre (millones de dólares; solo el jugador). */
  serie?: [vende: number, compra: number][];
  serieDesde?: string;
}
export type ConComercio = EstadoPais & { economia: EconomiaPais; comercio: ComercioPais };
export const conComercio = (estado: EstadoPais | undefined): estado is ConComercio =>
  Boolean(estado?.economia && estado.comercio);

const loQueCompra = (e: Pick<EconomiaPais, 'pib' | 'demanda'>): number =>
  Math.max(1, e.pib * e.demanda.importaciones);

/** Los países con los que ha cambiado algo: sus lazos, sus contratos y lo que hacen pagar por entrar. */
const conCambios = (x: ComercioPais): string[] => [
  ...new Set([
    ...Object.keys(x.lazos ?? {}),
    ...Object.keys(x.cerca ?? {}),
    ...Object.keys(x.tratos ?? {}),
    ...Object.keys(x.frenos ?? {}),
  ]),
];
/** Lo que vende de más (o de menos) a un país por todo eso (logaritmo). */
const masQueVende = (x: ComercioPais, a: string): number =>
  (x.lazos?.[a] ?? 0) + (x.cerca?.[a] ?? 0) + (x.tratos?.[a] ?? 0) + (x.frenos?.[a] ?? 0);

/** Pone el comercio a los países que no lo tienen (partidas nuevas y de versiones anteriores). */
export function ponerComercio(partida: Pick<Partida, 'paises'>): void {
  for (const estado of Object.values(partida.paises)) {
    if (!estado.economia || estado.comercio) continue;
    const compraba = Math.round(loQueCompra(estado.economia));
    estado.comercio = { compraba, piden: 0, normal: 0, gana: 0 };
  }
}

// ── Lo que ha cambiado desde 2010 ──

/** Lo que pasa en el mundo este mes: lo que compra cada país y lo que se han quitado unos a otros. */
export interface MundoComercio {
  /** Lo que compra fuera cada país frente a 2010 (logaritmo). */
  compra: PorPais;
  /** Lo mismo, de media en el mundo. */
  media: number;
  /** En cada país, cuánto más venden entre todos los que han hecho lazos (logaritmo): lo pierden los demás. */
  llenan: PorPais;
}
const comprabaDe2010: Record<string, number> = {};
for (const [de, suyos] of Object.entries(VENDE)) {
  for (const [a, parte] of Object.entries(suyos)) {
    comprabaDe2010[a] = (comprabaDe2010[a] ?? 0) + (VENDIA[de]! * parte) / 100;
  }
}
for (const [a, parte] of Object.entries(OTROS)) {
  comprabaDe2010[a] = (comprabaDe2010[a] ?? 0) / Math.max(0.05, 1 - parte / 100);
}
export function mirarElMundo(partida: Pick<Partida, 'paises'>): MundoComercio {
  const compra: Record<string, number> = {};
  const gana: Record<string, number> = {};
  let antes = 0;
  let ahora = 0;
  for (const [id, estado] of Object.entries(partida.paises)) {
    if (!conComercio(estado)) continue;
    const hoy = loQueCompra(estado.economia);
    compra[id] = Math.log(hoy / Math.max(1, estado.comercio.compraba));
    antes += estado.comercio.compraba;
    ahora += hoy;
    for (const a of conCambios(estado.comercio)) {
      const mas = Math.exp(masQueVende(estado.comercio, a)) - 1;
      gana[a] = (gana[a] ?? 0) + ((VENDIA[id] ?? 0) * parteDe(id, a) * mas) / 100;
    }
  }
  return {
    compra,
    media: antes > 0 ? Math.log(ahora / antes) : 0,
    llenan: Object.fromEntries(
      Object.entries(gana).map(([a, n]) => [
        a,
        Math.log(Math.max(0.3, 1 + n / Math.max(1, comprabaDe2010[a] ?? 0))),
      ]),
    ),
  };
}
/** Lo que queda fuera de la tabla de cada país, y lo que compran entre todos los que no salen en ella. */
const fuera: Record<string, { parte: number; compran: number }> = {};
/** La parte (%) de lo que vendía un país en 2010 que iba a otro. Los que no salen en la tabla se reparten el resto. */
export function parteDe(de: string, a: string): number {
  const suyos = VENDE[de];
  if (!suyos || de === a) return 0;
  const suya = suyos[a];
  if (suya !== undefined) return suya;
  const x = (fuera[de] ??= {
    parte: Math.max(0, 100 - suma(Object.values(suyos))),
    compran: suma(
      Object.entries(comprabaDe2010).map(([id, n]) => (id === de || suyos[id] ? 0 : n)),
    ),
  });
  return entre((x.parte * (comprabaDe2010[a] ?? 0)) / Math.max(1, x.compran), 0.001, 0.25);
}
/** Los países que vendían a uno en 2010, y lo que vendía fuera cada uno (dólares). */
const proveen: Record<string, string[]> = {};
for (const [de, suyos] of Object.entries(VENDE)) {
  for (const a of Object.keys(suyos)) (proveen[a] ??= []).push(de);
}
export const provee = (pais: string): readonly string[] => proveen[pais] ?? [];
export const vendiaEn2010 = (pais: string): number => VENDIA[pais] ?? 0;
/** Lo que ha cambiado la venta de un país a otro (logaritmos): lo que compra el otro, sus lazos, su embajada, sus contratos, los aranceles y los rivales. */
export interface PorQueCambia {
  compra: number;
  lazos: number;
  embajada: number;
  contratos: number;
  aranceles: number;
  rivales: number;
}
/** Todo lo que no es lo que compra el otro. */
export const aparteDeLoQueCompra = (p: PorQueCambia): number =>
  p.lazos + p.embajada + p.contratos + p.aranceles + p.rivales;
export function porQueCambia(
  { comercio }: Pick<ConComercio, 'comercio'>,
  a: string,
  mundo: MundoComercio,
): PorQueCambia {
  return {
    compra: mundo.compra[a] ?? mundo.media,
    lazos: comercio.lazos?.[a] ?? 0,
    embajada: comercio.cerca?.[a] ?? 0,
    contratos: comercio.tratos?.[a] ?? 0,
    aranceles: comercio.frenos?.[a] ?? 0,
    rivales: -(mundo.llenan[a] ?? 0),
  };
}
/** Lo que se vende fuera frente a 2010: por lo que compran los clientes, y por los lazos de cada uno. */
export function mirarClientes(
  pais: string,
  estado: Pick<ConComercio, 'comercio'>,
  mundo: MundoComercio,
): { piden: number; gana: number } {
  const suyos = VENDE[pais] ?? {};
  let todo = 0;
  let sinLazos = 0;
  let conLazos = 0;
  for (const [a, parte] of Object.entries(suyos)) {
    const por = porQueCambia(estado, a, mundo);
    const pide = parte * Math.exp(por.compra);
    todo += parte;
    sinLazos += pide;
    conLazos += pide * Math.exp(aparteDeLoQueCompra(por));
  }
  const resto = Math.max(0, 100 - todo);
  sinLazos += resto * Math.exp(mundo.media);
  conLazos += resto * Math.exp(mundo.media);
  // (Los que no salen en la tabla y a los que se ha empezado a vender.)
  for (const a of conCambios(estado.comercio)) {
    if (suyos[a] === undefined) {
      conLazos += parteDe(pais, a) * (Math.exp(masQueVende(estado.comercio, a)) - 1);
    }
  }
  return {
    piden: Math.log(sinLazos / Math.max(1e-6, todo + resto)),
    gana: Math.log(conLazos / Math.max(1e-6, sinLazos)),
  };
}
/** Lo que se nota de que los clientes compren más o menos de lo normal (logaritmo): con seguro, menos si cae. */
export function loQueLlega({ piden, normal, seguro = 0 }: ComercioPais): number {
  const cambio = D.pasa * (piden - normal);
  return cambio < 0 ? cambio * (1 - S.cubre[seguro]!) : cambio;
}
/** Un mes: lo que compran los clientes y lo que se nota en lo que se vende fuera. */
export function mesDeComercio(pais: string, estado: ConComercio, mundo: MundoComercio): void {
  const { comercio: x, economia } = estado;
  const { piden, gana } = mirarClientes(pais, estado, mundo);
  x.piden = cinco(piden);
  x.gana = cinco(gana);
  x.normal = cinco(x.normal + D.crece + (piden - x.normal) / D.tarda);
  // (Lo que se deja de cuidar se pierde poco a poco.)
  for (const [a, lazo] of Object.entries(x.lazos ?? {})) {
    const queda = cinco(lazo * (1 - Z.pierde));
    if (Math.abs(queda) < Z.minimo) delete x.lazos![a];
    else x.lazos![a] = queda;
  }
  if (x.lazos && !Object.keys(x.lazos).length) delete x.lazos;
  const nota = entre(
    loQueLlega(x) +
      gana +
      (x.quedan?.vende ?? 0) +
      (x.prestigio?.vende ?? 0) +
      (x.rutas?.vende ?? 0) +
      (x.aduanas?.vende ?? 0) +
      vendePorImagen(pais, estado),
    -D.limite,
    D.limite,
  );
  if (Math.abs(nota) > 1e-4) economia.clientes = cinco(nota);
  else delete economia.clientes;
}

// ── Los socios ──

export interface Socio {
  pais: string;
  /** Lo que se le vende y lo que se le compra al año (dólares corrientes). */
  vende: number;
  compra: number;
}
export interface Socios {
  lista: Socio[];
  /** Todo lo que se vende y se compra fuera, y la parte de los que no salen. */
  vende: number;
  compra: number;
  otrosVende: number;
  otrosCompra: number;
}
/** Con quién comercia un país: lo que le vende y le compra a cada uno. */
export function sociosDe(
  partida: Pick<Partida, 'paises'>,
  pais: string,
  mundo = mirarElMundo(partida),
): Socios | null {
  const estado = partida.paises[pais];
  if (!conComercio(estado)) return null;
  const total = pibNominal(estado.economia);
  const vende = total * estado.economia.demanda.exportaciones;
  const compra = total * estado.economia.demanda.importaciones;
  // Lo que se le vende a cada uno.
  const ventas: Record<string, number> = {};
  let pesan = 0;
  let suyo = 0;
  for (const a of new Set([...Object.keys(VENDE[pais] ?? {}), ...conCambios(estado.comercio)])) {
    const por = porQueCambia(estado, a, mundo);
    ventas[a] = parteDe(pais, a) * Math.exp(por.compra + aparteDeLoQueCompra(por));
    pesan += ventas[a];
    suyo += parteDe(pais, a);
  }
  const otros = Math.max(0, 100 - suyo) * Math.exp(mundo.media);
  // Lo que se le compra: de lo que venden los demás, lo que viene aquí.
  const compras: Record<string, number> = {};
  let vienen = 0;
  for (const [de, otro] of Object.entries(partida.paises)) {
    if (de === pais || !conComercio(otro)) continue;
    const parte = VENDE[de]?.[pais];
    const mas = masQueVende(otro.comercio, pais);
    if (parte === undefined && !mas) continue;
    const suyas = otro.economia.pib * otro.economia.demanda.exportaciones;
    compras[de] = suyas * parteDe(de, pais) * Math.exp(mas - (mundo.llenan[pais] ?? 0));
    vienen += compras[de];
  }
  const ajeno = (OTROS[pais] ?? 0) / 100;
  const cadaVenta = vende / Math.max(1e-9, pesan + otros);
  const cadaCompra = vienen > 0 ? ((1 - ajeno) * compra) / vienen : 0;
  const lista = [...new Set([...Object.keys(ventas), ...Object.keys(compras)])]
    .filter((id) => partida.paises[id])
    .map((id) => ({
      pais: id,
      vende: (ventas[id] ?? 0) * cadaVenta,
      compra: (compras[id] ?? 0) * cadaCompra,
    }))
    .sort((a, b) => b.vende + b.compra - a.vende - a.compra);
  return {
    lista,
    vende,
    compra,
    otrosVende: vende - suma(lista.map((x) => x.vende)),
    otrosCompra: compra - suma(lista.map((x) => x.compra)),
  };
}

// ── Qué se vende ──

type Tres = [exponente: number, minimo: number, maximo: number];
type ConMundo = Pick<Partida, 'ramas'>;
const SALE = config.sale as Readonly<Record<Rama, number>>;
/** Lo que vende fuera cada país de lo que da la tierra y el mar, frente a los demás. */
const DEL_CAMPO = new Set<Rama>(['agricultura', 'ganaderia', 'pesca', 'silvicultura']);
const CAMPO = new Map(
  [...config.campo.matchAll(/([A-Z]{3})([\d.]+)/g)].map(([, id, n]) => [id!, Number(n)]),
);
/** Del petróleo y el gas que saca un país, la parte que vende fuera: lo que le sobra, y algo ya refinado. */
function petroleoQueSale({ energia }: EstadoPais): number {
  const [siempre, sobra] = config.petroleo as [number, number];
  const suyos = Object.values(energia?.combustibles ?? {});
  const saca = suma(suyos.map((c) => c.saca));
  const queda = suma(suyos.map((c) => Math.max(0, c.saca - c.gasta)));
  return siempre + (saca > 0 ? (sobra * queda) / saca : 0);
}
/** Lo que vende fuera un país de cada sector (parte del total, de 0 a 1): más, de lo que hace más que los demás. */
export function loQueExporta(partida: ConMundo, pais: string, estado: EstadoPais): number[] {
  if (!conRamas(estado)) return RAMAS.map(() => 0);
  const base = partida.ramas?.base;
  const suyos = valoresDeRamas(pais, estado).map((v, i) => {
    const rama = RAMAS[i]!;
    if (rama === 'petroleoGas') return v * SALE[rama] * petroleoQueSale(estado);
    const [exponente, min, max] = (rama === 'mineria' ? config.materias : config.propio) as Tres;
    const normal = (base?.[i] ?? 0) * Math.max(1, estado.economia.pib);
    const delCampo = rama === 'agricultura' || rama === 'ganaderia';
    const propio = normal > 0 && !delCampo ? entre((v / normal) ** exponente, min, max) : 1;
    return v * SALE[rama] * propio * (DEL_CAMPO.has(rama) ? (CAMPO.get(pais) ?? 1) : 1);
  });
  const total = Math.max(1, suma(suyos));
  return suyos.map((n) => n / total);
}
/** Lo que le falta a un país de cada sector: 1, lo normal para su economía; más, lo tiene que traer de fuera. */
export function loQueLeFalta(partida: ConMundo, pais: string, estado: EstadoPais) {
  if (!conRamas(estado)) return RAMAS.map(() => 1);
  const suyos = valoresDeRamas(pais, estado);
  const base = partida.ramas?.base;
  return RAMAS.map((_, i) => {
    const normal = base?.[i] ?? 0;
    const tiene = suyos[i]! / Math.max(1, estado.economia.pib);
    return normal > 0 ? entre(Math.sqrt(normal / Math.max(1e-6, tiene)), 0.5, 2) : 1;
  });
}
/** De qué sectores es lo que un país vende a otro, de más a menos (parte de 0 a 1). */
export function queSeVende(
  partida: Pick<Partida, 'paises' | 'ramas'>,
  de: string,
  a: string,
): { rama: Rama; parte: number }[] {
  const [uno, otro] = [partida.paises[de], partida.paises[a]];
  if (!uno) return [];
  const sale = loQueExporta(partida, de, uno);
  const falta = otro ? loQueLeFalta(partida, a, otro) : RAMAS.map(() => 1);
  const pesan = sale.map((n, i) => n * falta[i]!);
  const total = Math.max(1e-9, suma(pesan));
  return RAMAS.map((rama, i) => ({ rama, parte: pesan[i]! / total }))
    .filter(({ parte }) => parte > 0.002)
    .sort((x, y) => y.parte - x.parte);
}
/** Lo que pesa un sector en lo que se vende fuera (0 a 1). */
export const pesaFuera = (
  partida: ConMundo,
  pais: string,
  estado: EstadoPais,
  rama: Rama,
): number => loQueExporta(partida, pais, estado)[sitioDeRama(rama)]!;

/** La distancia entre dos países (km). */
export function kilometros(a: string, b: string): number {
  const [p, q] = [SITIO[a], SITIO[b]];
  if (!p || !q) return 6000;
  const rad = Math.PI / 180;
  const h =
    Math.sin(((q[1] - p[1]) * rad) / 2) ** 2 +
    Math.cos(p[1] * rad) * Math.cos(q[1] * rad) * Math.sin(((q[0] - p[0]) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
