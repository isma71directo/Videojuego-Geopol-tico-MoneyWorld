/**
 * Los gasoductos nuevos con países que venden gas (Fase 47). Se piden y avanzan como las demás obras
 * (src/sim/obras-publicas.ts); aquí están lo que cuestan y lo que cambian. Las plantas que descargan los barcos son
 * obras de una región como las demás. Motor puro, sin interfaz; los parámetros, en config/combustibles.json.
 */
import config from './config/combustibles.json';
import obras from './config/obras-publicas.json';
import {
  conCombustibles,
  loQueCabe,
  loQueCompra,
  type EstadoConCombustibles,
} from './combustibles';
import { gasoductosPosibles } from './combustibles-2010';
import {
  costeDeConstruir,
  INFRA,
  paisDe,
  zonasDe,
  type ImpedimentoObra,
  type InfraCompleta,
  type ObraInfra,
  type TipoInfra,
} from './infraestructuras';
import type { Partida } from './partida';

const O = config.obras;
const decimas = (n: number): number => Math.round(10 * n) / 10 || 0;

/** Lo que se hace para traer combustible, y no para llevar gente ni electricidad. */
export const esDeCombustible = (tipo: TipoInfra): tipo is 'gasoductos' | 'regasificadoras' =>
  tipo === 'gasoductos' || tipo === 'regasificadoras';
export const esGasoducto = (tipo: TipoInfra): tipo is 'gasoductos' => tipo === 'gasoductos';
/** Los tubos que se pueden hacer de una vez. */
export const TUBOS = O.tubos;

/** Con quién se puede hacer un gasoducto: la región por la que entra y los km. */
export interface SitioDeGasoducto {
  otro: string;
  region: string;
  km: number;
  /** Lo que cabe hoy por los que hay (TWh al año). */
  cabe: number;
}
export function sitiosDeGasoducto(estado: InfraCompleta): SitioDeGasoducto[] {
  const zonas = zonasDe(estado);
  const pais = paisDe(estado, zonas);
  const tubos = conCombustibles(estado) ? loQueCabe(estado, pais).tubos : {};
  return Object.entries(gasoductosPosibles(pais)).map(([otro, [k, km]]) => ({
    otro,
    region: zonas[k] ?? zonas[0]!,
    km,
    cabe: tubos[otro] ?? 0,
  }));
}

export interface CondicionesGasoducto {
  km: number;
  /** Lo que cabrá de más (TWh al año). */
  twh: number;
  coste: number;
  meses: number;
  mantener: number;
  popularidad: [number, number];
}
/** Lo que cabe por un tubo: lo normal o, en un país que gasta poco, una parte de lo que gasta. */
export function cabeEnUno(estado: InfraCompleta): number {
  if (!conCombustibles(estado)) return O.twh;
  const suyo = Math.min(O.twh, O.parte * estado.energia.combustibles.gas.gasta);
  return suyo >= 10 ? 10 * Math.round(suyo / 10) : Math.max(0.1, decimas(suyo));
}
export function condicionesDeGasoducto(
  estado: InfraCompleta,
  { hasta, tubos }: { hasta: string; tubos: number },
  ritmo: 'normal' | 'rapida',
): CondicionesGasoducto | null {
  const sitio = sitiosDeGasoducto(estado).find((s) => s.otro === hasta);
  if (!sitio) return null;
  const cuantos = Math.min(O.tubos, Math.max(1, Math.round(tubos)));
  const uno = cabeEnUno(estado);
  const twh = decimas(cuantos * uno);
  const { km } = sitio;
  // (Un tubo pequeño no cuesta mucho menos que uno grande.)
  const nuevo =
    costeDeConstruir(estado, 'gasoductos', twh) * (km / 1000) * Math.sqrt(O.twh / Math.max(1, uno));
  const [minimo, porMes] = O.meses as [number, number];
  return {
    km,
    twh,
    coste: Math.round(nuevo * obras.ritmos[ritmo].coste),
    meses: Math.round(minimo + km / porMes),
    mantener: Math.round(nuevo * (INFRA.gasoductos.mantiene + obras.mantener / 2)),
    popularidad: O.popularidad as [number, number],
  };
}

/** Por qué no se puede hacer un gasoducto con un país; null si se puede. */
export function impedimentoGasoducto(
  estado: InfraCompleta,
  hasta: string,
  otro?: Partida['paises'][string],
): ImpedimentoObra | null {
  const { obras: cola } = estado.infraestructuras;
  if (!sitiosDeGasoducto(estado).some((s) => s.otro === hasta)) return 'sinVecina';
  if (!compraGas(estado)) return 'sinCompras';
  if (cola.some((o) => esGasoducto(o.tipo) && o.hasta === hasta)) return 'enObras';
  const suyas = cola.filter((o) => INFRA[o.tipo].ministerio === INFRA.gasoductos.ministerio);
  if (suyas.length >= obras.cola.maximo) return 'demasiadas';
  // (Quien ha cortado el gas, o quien ya no tiene, no lo firma.)
  const suyo = otro?.energia?.combustibles?.gas;
  const cortado = conCombustibles(estado) && !!estado.energia.combustibles.gas.cortan?.[hasta];
  return cortado || !suyo || suyo.saca < 1.05 * suyo.gasta ? 'sinGas' : null;
}
/** Si el país compra gas a otros. */
export const compraGas = (estado: InfraCompleta): boolean =>
  conCombustibles(estado) && loQueCompra(estado.energia.combustibles.gas) > 0.5;

/** Los datos de la obra de un gasoducto. */
export const obraDeGasoducto = (
  { region, hasta, tubos }: { region: string; hasta: string; tubos: number },
  c: CondicionesGasoducto,
  estado: InfraCompleta,
): Pick<ObraInfra, 'tipo' | 'region' | 'hasta' | 'clase' | 'plazas' | 'edificios' | 'antes'> => ({
  tipo: 'gasoductos',
  region,
  hasta,
  clase: 'construir',
  antes: Math.round(estado.infraestructuras.base.gasoductos.estado),
  plazas: c.twh,
  edificios: Math.min(O.tubos, Math.max(1, Math.round(tubos))),
});

/** Lo que gusta una planta para descargar gas. */
export const gustoDeLaPlanta = (): [number, number] => O.popularidad as [number, number];

/** Se inaugura: cabe más gas de ese país. */
export function apuntarGasoducto(
  estado: EstadoConCombustibles,
  { hasta, plazas = 0 }: Pick<ObraInfra, 'hasta' | 'plazas'>,
): void {
  if (!hasta) return;
  const { gas } = estado.energia.combustibles;
  gas.tubos = { ...gas.tubos, [hasta]: decimas((gas.tubos?.[hasta] ?? 0) + plazas) };
}
