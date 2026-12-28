/**
 * El comercio interior (0.60.3): dónde se compra en el país del jugador. Las tiendas de barrio dan más empleo y están cerca de
 * todos; las grandes superficies e internet son más baratas y quitan sitio a las de barrio. Con los horarios, los permisos, las
 * normas de la venta por internet y las ayudas se escoge entre precios, empleo y barrios con tiendas.
 *
 * Todo se cuenta frente a lo que habría pasado con las leyes de 2010 («normal»): internet crece igual aunque no se haga nada, y eso
 * ya está en los datos del país. Motor puro, sin interfaz; los parámetros, en config/tiendas.json. Lo que se decide está en
 * decidir-tiendas.ts.
 */
import { cambiarPopularidad, conDatos, type PaisConDatos } from './acontecimientos';
import config from './config/tiendas.json';
import { cambiarEmpleo, type NivelRenta } from './economia';
import type { EstadoPais, Partida } from './partida';

const { leyes: L, ayuda: A, efectos: E, lejos: J } = config;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const tres = (n: number): number => Math.round(1000 * n) / 1000;

/** Horarios: 0, cerrado los domingos; 1, algunos domingos; 2, domingos en zonas turísticas; 3, libertad. */
export type NivelHorario = 0 | 1 | 2 | 3;
/** Permisos de las grandes superficies: 0, casi ninguno; 1, con límites; 2, libres. */
export type NivelGrandes = 0 | 1 | 2;
/** Venta por internet: 0, sin normas propias; 1, las mismas que una tienda; 2, además, una tasa a los repartos. */
export type NivelInternet = 0 | 1 | 2;
export type NivelAyuda = 0 | 1 | 2 | 3;
export interface LeyesTiendas {
  horario: NivelHorario;
  grandes: NivelGrandes;
  internet: NivelInternet;
}
export type CambioTiendas = Partial<LeyesTiendas>;
export const LEYES_TIENDAS = ['horario', 'grandes', 'internet'] as const;
export type LeyTiendas = (typeof LEYES_TIENDAS)[number];
export const NIVELES_LEY: Readonly<Record<LeyTiendas, readonly number[]>> = {
  horario: [0, 1, 2, 3],
  grandes: [0, 1, 2],
  internet: [0, 1, 2],
};
/** De cada 100 $ que se compran, cuántos en cada sitio. */
export interface DondeSeCompra {
  barrio: number;
  grandes: number;
  internet: number;
}
export const SITIOS = ['barrio', 'grandes', 'internet'] as const;
/** Una cadena de otro país que quiere abrir tiendas grandes. */
export interface Cadena {
  de: string;
  /** Cuántas tiendas, los puntos que ganarían las grandes superficies y los puestos de trabajo. */
  tiendas: number;
  puntos: number;
  empleos: number;
  hasta: string;
}
export interface Tiendas {
  leyes: LeyesTiendas;
  /** Las de 2010, si ha cambiado alguna. */
  antes?: LeyesTiendas;
  desde?: string;
  hay: DondeSeCompra;
  normal: DondeSeCompra;
  ayuda?: 1 | 2 | 3;
  /** Lo que ganan las grandes superficies por las cadenas que han abierto (puntos), y lo que ha llegado ya. */
  abren?: number;
  /** De ellos, los que no quitan sitio a las de barrio (por las condiciones que se pusieron). */
  salva?: number;
  cadena?: Cadena;
  ultima?: string;
  /** Lo que ya se ha notado: los precios y el empleo (%), el sector (tanto por uno) y la popularidad. */
  nota?: EfectoTiendas;
  /** Lo que paga (y cobra) el Estado al año (dólares de 2010). */
  paga?: number;
}
export interface EfectoTiendas {
  precios: number;
  empleo: number;
  sector: number;
  /** Las personas de más (%) que no tienen una tienda cerca. */
  lejos: number;
}
export type ConTiendas = PaisConDatos & { tiendas: Tiendas };
export const conTiendas = (estado: EstadoPais | undefined | null): estado is ConTiendas =>
  !!estado && conDatos(estado) && !!estado.tiendas;

const rentaDe = (estado: EstadoPais | undefined): NivelRenta =>
  estado?.economia?.nivelRenta ?? 'medio-alto';
type Tres = readonly [number, number, number];
/** Las leyes que tenía un país en 2010. */
export function leyesDe2010(pais: string, estado: EstadoPais | undefined): LeyesTiendas {
  const [horario, grandes, internet] = ((config.leyes2010 as Record<string, number[]>)[pais] ??
    config.leyesPorRenta[rentaDe(estado)]) as unknown as Tres;
  return { horario, grandes, internet } as LeyesTiendas;
}
/** Dónde se compraba en 2010. */
export function tiendasDe2010(pais: string, estado: EstadoPais | undefined): DondeSeCompra {
  const [barrio, grandes, internet] = ((config.de2010 as Record<string, number[]>)[pais] ??
    config.porRenta[rentaDe(estado)]) as unknown as Tres;
  return { barrio, grandes, internet };
}
export function ponerTiendas(partida: Pick<Partida, 'paises' | 'jugador'>): void {
  const { paisId } = partida.jugador;
  const estado = partida.paises[paisId];
  if (!conDatos(estado) || estado.tiendas) return;
  const hay = tiendasDe2010(paisId, estado);
  estado.tiendas = { leyes: leyesDe2010(paisId, estado), hay, normal: { ...hay } };
}

// ── Dónde se comprará ──

const aniosDesde2010 = (fecha: string): number =>
  Math.max(0, (Date.parse(fecha) - Date.UTC(2010, 0, 1)) / (365.25 * 864e5));
/** Lo que crecen solas las compras por internet hasta una fecha (puntos). */
function creceInternet(estado: EstadoPais | undefined, fecha: string): number {
  const { llega, anios } = config.internet;
  return llega[rentaDe(estado)] * (1 - Math.exp((-2.3 * aniosDesde2010(fecha)) / anios));
}
/** Hacia dónde va lo que se compra en cada sitio con unas leyes. */
function haciaDonde(
  pais: string,
  estado: EstadoPais | undefined,
  x: Pick<Tiendas, 'leyes' | 'ayuda' | 'abren' | 'salva'>,
  fecha: string,
): DondeSeCompra {
  const de2010 = tiendasDe2010(pais, estado);
  const antes = leyesDe2010(pais, estado);
  const { leyes } = x;
  const frenan = L.internet.crece[leyes.internet]! / L.internet.crece[antes.internet]!;
  const internet =
    de2010.internet * Math.min(1, 0.4 + 0.6 * frenan) + creceInternet(estado, fecha) * frenan;
  const cambian = LEYES_TIENDAS.reduce(
    (n, ley) => n + L[ley].grandes[leyes[ley]]! - L[ley].grandes[antes[ley]]!,
    0,
  );
  const suben = (x.abren ?? 0) - (x.salva ?? 0);
  // (Internet quita más a las grandes que a las de barrio, que ya habían perdido casi todo.)
  const quita = (internet - de2010.internet) * (de2010.grandes / (de2010.grandes + de2010.barrio));
  const quedan = de2010.grandes - quita + (cambian * de2010.barrio) / 48 + suben;
  const grandes = entre(quedan, 0.3 * de2010.grandes, 90 - internet);
  const min = Math.min(de2010.barrio, 6);
  const barrio = entre(100 - internet - grandes + A.barrio[x.ayuda ?? 0]!, min, 98);
  const parte = (100 - barrio) / Math.max(1e-6, internet + grandes);
  return { barrio, grandes: grandes * parte, internet: internet * parte };
}
/** Dónde se compra hoy en otro país, sin contar lo que cambie en él (para comparar). */
export const dondeSeCompraEn = (partida: Partida, pais: string): DondeSeCompra =>
  partida.paises[pais]?.tiendas?.hay ??
  haciaDonde(
    pais,
    partida.paises[pais],
    { leyes: leyesDe2010(pais, partida.paises[pais]) },
    partida.fecha,
  );

// ── Lo que se nota ──

/** Las personas (%) que no tienen una tienda cerca. */
export const sinTiendaCerca = ({ barrio }: DondeSeCompra): number =>
  entre(J.nadie - J.porPunto * barrio, 0, J.maximo);
/** Lo que cambia todo eso frente a lo que habría pasado con las leyes de 2010. */
export function efectoDe(
  pais: string,
  estado: EstadoPais | undefined,
  { leyes, hay, normal }: Pick<Tiendas, 'leyes' | 'hay' | 'normal'>,
): EfectoTiendas {
  const antes = leyesDe2010(pais, estado);
  const de = (que: 'precios' | 'empleo' | 'sector'): number =>
    LEYES_TIENDAS.reduce((n, ley) => n + L[ley][que][leyes[ley]]! - L[ley][que][antes[ley]]!, 0) +
    ((hay.grandes - normal.grandes) * E.grandes[que] +
      (hay.internet - normal.internet) * E.internet[que]) /
      10;
  return {
    precios: tres(de('precios')),
    empleo: tres(de('empleo')),
    sector: tres(de('sector')),
    lejos: tres(sinTiendaCerca(hay) - sinTiendaCerca(normal)),
  };
}
/** Lo que se compra en tiendas al año (dólares de 2010). */
export const loQueSeCompra = ({ economia }: Pick<PaisConDatos, 'economia'>): number =>
  config.compras * economia.demanda.consumo * economia.pib;
/** Lo que cuesta al año ayudar a las de barrio, y lo que da la tasa a los repartos (dólares de 2010). */
export const loQueCuestaLaAyuda = (estado: ConTiendas, ayuda: NivelAyuda): number =>
  (A.cuesta[ayuda]! * loQueSeCompra(estado) * estado.tiendas.hay.barrio) / 100;
export const loQueDaLaTasa = (
  estado: ConTiendas,
  { internet }: Pick<LeyesTiendas, 'internet'> = estado.tiendas.leyes,
): number =>
  internet === 2 ? (config.tasa * loQueSeCompra(estado) * estado.tiendas.hay.internet) / 100 : 0;
/** Apunta en el presupuesto lo que paga y lo que cobra el Estado. */
export function apuntarTiendas(estado: ConTiendas): void {
  const { tiendas: x, presupuesto, economia } = estado;
  const paga = Math.round(loQueCuestaLaAyuda(estado, x.ayuda ?? 0) - loQueDaLaTasa(estado));
  if (paga) {
    x.paga = paga;
    presupuesto.transversales.tiendas = paga * economia.nivelPrecios;
  } else {
    delete x.paga;
    delete presupuesto.transversales.tiendas;
  }
}
/** Lo nota la economía: solo lo que ha cambiado desde el mes anterior. */
function notar(pais: string, estado: ConTiendas): void {
  const { tiendas: x, economia } = estado;
  const ahora = efectoDe(pais, estado, x);
  const antes = x.nota ?? { precios: 0, empleo: 0, sector: 0, lejos: 0 };
  // (Las leyes se notan poco a poco, como lo demás.)
  const paso = 1 / 6;
  const va = (que: keyof EfectoTiendas): number => {
    const n = antes[que] + paso * (ahora[que] - antes[que]);
    return Math.abs(n - ahora[que]) < 0.0005 ? ahora[que] : Math.round(1e5 * n) / 1e5;
  };
  const nota: EfectoTiendas = {
    precios: va('precios'),
    empleo: va('empleo'),
    sector: va('sector'),
    // (Lo que opina la población cambia a saltos, no cada mes.)
    lejos: Math.abs(ahora.lejos - antes.lejos) >= 0.5 || !ahora.lejos ? ahora.lejos : antes.lejos,
  };
  if (nota.precios !== antes.precios)
    economia.preciosPendientes =
      (economia.preciosPendientes ?? 0) + (nota.precios - antes.precios) / 100;
  if (nota.empleo !== antes.empleo) cambiarEmpleo(economia, (nota.empleo - antes.empleo) / 100);
  const quita = J.popularidad * (nota.lejos - antes.lejos);
  if (Math.abs(quita) > 1e-4) cambiarPopularidad(estado, 'tiendas', -quita);
  if (nota.precios || nota.empleo || nota.sector || nota.lejos) x.nota = nota;
  else delete x.nota;
}
/** Un mes: se compra un poco más o un poco menos en cada sitio. */
export function mesDeTiendas(pais: string, estado: ConTiendas, fecha: string): void {
  const { tiendas: x } = estado;
  const parte = 1 - Math.exp(-2.3 / config.tarda);
  const andar = (de: DondeSeCompra, a: DondeSeCompra): DondeSeCompra => {
    const uno = (s: (typeof SITIOS)[number]): number => tres(de[s] + parte * (a[s] - de[s]));
    const [grandes, internet] = [uno('grandes'), uno('internet')];
    return { barrio: tres(100 - grandes - internet), grandes, internet };
  };
  const normales = leyesDe2010(pais, estado);
  const igual = !x.ayuda && !x.abren && LEYES_TIENDAS.every((l) => x.leyes[l] === normales[l]);
  x.normal = andar(x.normal, haciaDonde(pais, estado, { leyes: normales }, fecha));
  const va = haciaDonde(pais, estado, x, fecha);
  x.hay = andar(x.hay, va);
  if (igual && SITIOS.every((s) => Math.abs(x.hay[s] - x.normal[s]) < 0.02))
    x.hay = { ...x.normal };
  notar(pais, estado);
  apuntarTiendas(estado);
}
/** Dónde se comprará dentro de unos años con esas leyes y esa ayuda, y con las de 2010. */
export function dentroDe(
  pais: string,
  estado: ConTiendas,
  x: Pick<Tiendas, 'leyes' | 'ayuda' | 'abren' | 'salva'>,
  fecha: string,
  anios: number,
): { hay: DondeSeCompra; normal: DondeSeCompra } {
  const luego = `${Number(fecha.slice(0, 4)) + anios}${fecha.slice(4)}`;
  const queda = Math.exp((-2.3 * 12 * anios) / config.tarda);
  const llegar = (de: DondeSeCompra, a: DondeSeCompra): DondeSeCompra => ({
    barrio: a.barrio + queda * (de.barrio - a.barrio),
    grandes: a.grandes + queda * (de.grandes - a.grandes),
    internet: a.internet + queda * (de.internet - a.internet),
  });
  return {
    hay: llegar(estado.tiendas.hay, haciaDonde(pais, estado, x, luego)),
    normal: llegar(
      estado.tiendas.normal,
      haciaDonde(pais, estado, { leyes: leyesDe2010(pais, estado) }, luego),
    ),
  };
}
