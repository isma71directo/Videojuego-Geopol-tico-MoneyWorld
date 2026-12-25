/**
 * Las obras de la red eléctrica (Fase 46): líneas nuevas entre dos regiones o con un país vecino. Se piden y avanzan
 * como las demás obras (src/sim/obras-publicas.ts); aquí están lo que cuestan, lo que cambian y cuáles harían los
 * demás países. Motor puro, sin interfaz; los parámetros, en config/red-electrica.json.
 */
import config from './config/red-electrica.json';
import obras from './config/obras-publicas.json';
import { mediaDe, producirCon, type EstadoConEnergia, type Produccion } from './energia';
import {
  costeDeConstruir,
  INFRA,
  paisDe,
  zonasDe,
  type ImpedimentoObra,
  type ObraInfra,
  type TipoInfra,
} from './infraestructuras';
import type { Partida } from './partida';
import { pasosDe } from './red';
import {
  fronterasDeHoy,
  lineasDeHoy,
  type FronteraDeHoy,
  type LineaDeHoy,
  type RedElectrica,
} from './red-electrica';
import { fronterasDe } from './red-electrica-2010';

const O = config.obra;

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const decimas = (n: number): number => Math.round(10 * n) / 10 || 0;

export const esLinea = (tipo: TipoInfra): tipo is 'lineas' => tipo === 'lineas';
/** Los circuitos que se pueden hacer de una vez en una línea. */
export const CIRCUITOS = O.circuitos;

/** Una línea nueva: entre dos regiones, o de una región a un país vecino («hasta», su código). */
export interface PedidoLinea {
  region: string;
  hasta: string;
  circuitos: number;
}
/** La línea que ya hay (o que se puede hacer) en ese sitio. */
export type SitioDeLinea =
  ({ entre: 'regiones' } & LineaDeHoy) | ({ entre: 'paises'; mar: boolean } & FronteraDeHoy);
export function sitioDe(
  estado: EstadoConEnergia,
  { region, hasta }: Pick<PedidoLinea, 'region' | 'hasta'>,
  hoy: Produccion = producirCon(estado),
): SitioDeLinea | null {
  if (hasta.length === 3) {
    const suya = fronterasDeHoy(estado).find((f) => f.otro === hasta && f.region === region);
    return suya ? { entre: 'paises', mar: porMar(estado, hasta), ...suya } : null;
  }
  const suya = lineasDeHoy(estado, hoy.red?.reparto ?? null).find(
    (l) => (l.a === region && l.b === hasta) || (l.b === region && l.a === hasta),
  );
  return suya ? { entre: 'regiones', ...suya } : null;
}
/** Con un país que no toca, la línea va por el mar. */
function porMar(estado: EstadoConEnergia, otro: string): boolean {
  const zonas = zonasDe(estado);
  return !pasosDe(paisDe(estado, zonas), zonas).some((p) => p.otra.startsWith(otro));
}

/** Los megavatios de un circuito. */
export function mwDeUno(estado: EstadoConEnergia): number {
  const suyo = Math.min(O.mw, O.parte * mediaDe(estado));
  return suyo >= 10 ? 10 * Math.round(suyo / 10) : Math.max(0.1, decimas(suyo));
}

export interface CondicionesLinea {
  km: number;
  mw: number;
  circuitos: number;
  coste: number;
  meses: number;
  mantener: number;
  popularidad: [number, number];
  /** Cómo va la electricidad hoy y cómo iría con la línea hecha; y lo llena que va y que iría. */
  tras: [Produccion, Produccion];
  llena: [number, number];
}
/** Lo que costará una línea, lo que tardará y lo que cambia. */
export function condicionesDeLinea(
  estado: EstadoConEnergia,
  pedido: PedidoLinea,
  ritmo: 'normal' | 'rapida',
): CondicionesLinea | null {
  const hoy = producirCon(estado);
  const sitio = sitioDe(estado, pedido, hoy);
  if (!sitio) return null;
  const circuitos = entre(Math.round(pedido.circuitos), 1, O.circuitos);
  const uno = mwDeUno(estado);
  const mw = decimas(circuitos * uno);
  const { km } = sitio;
  const paises = sitio.entre === 'paises';
  const veces =
    (1 + O.varios * (circuitos - 1)) *
    Math.sqrt(uno / O.mw) *
    (sitio.mar ? O.mar : 1) *
    (paises ? O.mitad : 1);
  const nuevo = costeDeConstruir(estado, 'lineas', km) * veces;
  const copia: EstadoConEnergia = {
    ...estado,
    energia: { ...estado.energia, red: structuredClone(estado.energia.red) },
  };
  sumarMegavatios(copia.energia.red, paises, sitio.id, mw);
  if (paises) {
    // (Con más sitio se compra o se vende algo más, si el vecino puede.)
    const { puede } = copia.energia.red;
    const mas = mw * 0.00876 * config.fuera.llena;
    copia.energia.red.puede = [puede[0] + 0.7 * mas, puede[1] + 0.6 * mas];
  }
  const luego = producirCon(copia);
  const llega = (hoy.falta - luego.falta) / Math.max(1e-6, estado.energia.demanda);
  const [alEmpezar, alAcabar, falta] = O.popularidad as [number, number, number];
  return {
    km,
    mw,
    circuitos,
    coste: Math.round(nuevo * obras.ritmos[ritmo].coste),
    meses: Math.max(
      4,
      Math.round(INFRA.lineas.meses * (O.meses[0]! + km / O.meses[1]!) * (sitio.mar ? 1.4 : 1)),
    ),
    mantener: Math.round(nuevo * (INFRA.lineas.mantiene + obras.mantener / 2)),
    popularidad: [alEmpezar, decimas(alAcabar + entre(40 * llega, 0, falta))],
    tras: [hoy, luego],
    llena: [sitio.llena, sitioDe(copia, pedido, luego)?.llena ?? 0],
  };
}

/** Por qué no se puede hacer una línea; null si se puede. `otro`: el país vecino, si es con él. */
export function impedimentoLinea(
  estado: EstadoConEnergia,
  { region, hasta }: Pick<PedidoLinea, 'region' | 'hasta'>,
  otro?: Partida['paises'][string],
): ImpedimentoObra | null {
  const { infraestructuras: i } = estado;
  if (!sitioDe(estado, { region, hasta })) return 'sinVecina';
  const enObras = i.obras.some(
    (o) =>
      o.tipo === 'lineas' &&
      ((o.region === region && o.hasta === hasta) || (o.region === hasta && o.hasta === region)),
  );
  if (enObras) return 'enObras';
  const suyas = i.obras.filter((o) => INFRA[o.tipo].ministerio === INFRA.lineas.ministerio);
  if (suyas.length >= obras.cola.maximo) return 'demasiadas';
  // (El vecino paga su mitad: si no puede, no hay línea.)
  if (hasta.length === 3 && (!otro?.energia || otro.mercado?.quiebra)) return 'sinAcuerdo';
  return null;
}

/** Los datos de la obra de una línea. */
export function obraDeLinea(
  { region, hasta }: PedidoLinea,
  c: CondicionesLinea,
  estado: EstadoConEnergia,
): Pick<
  ObraInfra,
  'tipo' | 'region' | 'hasta' | 'clase' | 'plazas' | 'edificios' | 'mw' | 'antes'
> {
  return {
    tipo: 'lineas',
    region,
    hasta,
    clase: 'construir',
    antes: Math.round(estado.infraestructuras.base.lineas.estado),
    plazas: c.km,
    edificios: c.circuitos,
    mw: c.mw,
  };
}

function sumarMegavatios(red: RedElectrica, paises: boolean, id: number, mw: number): void {
  if (paises) {
    const suyas = (red.fuera ??= red.flujos.map(() => 0));
    suyas[id] = decimas((suyas[id] ?? 0) + mw);
  } else (red.lineas ??= {})[id] = decimas((red.lineas[id] ?? 0) + mw);
}
/** Se inaugura una línea: cabe más por ella (y también desde el otro país). */
export function apuntarLinea(
  { paises }: Pick<Partida, 'paises'>,
  estado: EstadoConEnergia,
  { region, hasta = '', mw = 0 }: Pick<ObraInfra, 'region' | 'hasta' | 'mw'>,
): void {
  const sitio = sitioDe(estado, { region, hasta });
  if (!sitio) return;
  sumarMegavatios(estado.energia.red, sitio.entre === 'paises', sitio.id, mw);
  if (sitio.entre !== 'paises') return;
  const suya = fronterasDe(paisDe(estado, zonasDe(estado)))[sitio.id];
  const otro = paises[hasta]?.energia;
  if (otro && suya && suya.espejo >= 0) sumarMegavatios(otro.red, true, suya.espejo, mw);
}

/** La línea que más falta le hace a un país: la que va llena y por la que más pasa; null si ninguna. */
export function laLineaQueFalta(estado: EstadoConEnergia): PedidoLinea | null {
  const hoy = producirCon(estado);
  if (!hoy.red) return null;
  const { atasco, pierde, falta } = hoy.red;
  if (!falta && atasco + pierde < 0.01 * estado.energia.demanda) return null;
  const [mejor] = lineasDeHoy(estado, hoy.red.reparto)
    .filter((l) => l.llena >= 0.98 * config.ia.lleno)
    .sort((a, b) => Math.abs(b.pasa) - Math.abs(a.pasa))
    .filter((l) => !impedimentoLinea(estado, { region: l.a, hasta: l.b }));
  if (!mejor) return aUnaIsla(estado, falta);
  const { a: region, b: hasta, mw } = mejor;
  const circuitos = entre(Math.round((0.6 * mw) / mwDeUno(estado)), 1, O.circuitos);
  return { region, hasta, circuitos };
}
/** Un cable a una región suelta a la que le falta electricidad. */
function aUnaIsla(estado: EstadoConEnergia, falta?: readonly number[]): PedidoLinea | null {
  if (!falta) return null;
  const zonas = zonasDe(estado);
  const suya = lineasDeHoy(estado, producirCon(estado).red?.reparto ?? null).find(
    (l) =>
      l.mar &&
      l.mw === 0 &&
      Math.max(falta[zonas.indexOf(l.a)] ?? 0, falta[zonas.indexOf(l.b)] ?? 0) > 0 &&
      !impedimentoLinea(estado, { region: l.a, hasta: l.b }),
  );
  return suya ? { region: suya.a, hasta: suya.b, circuitos: 1 } : null;
}
/** El vecino con el que más conviene unirse más; null si con ninguno. */
export function elVecinoQueFalta(
  estado: EstadoConEnergia,
  paises: Partida['paises'],
): PedidoLinea | null {
  const [mejor] = fronterasDeHoy(estado)
    .filter((f) => f.llena > 0.9 || (f.mw === 0 && f.km < 600 && estado.energia.margen < 1.08))
    .filter((f) => (paises[f.otro]?.energia?.margen ?? 0) > 1.1)
    .filter((f) => !impedimentoLinea(estado, { region: f.region, hasta: f.otro }, paises[f.otro]))
    .sort((a, b) => Math.abs(b.twh) - Math.abs(a.twh) || a.km - b.km);
  return mejor ? { region: mejor.region, hasta: mejor.otro, circuitos: 1 } : null;
}
