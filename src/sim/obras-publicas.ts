/**
 * Las obras (Fase 43; decisiones del jugador, 25/12/2026): construir o ampliar infraestructuras en una región,
 * cerrar las que sobran, ordenar la cola de cada ministerio y lo que sale mal (retrasos, sobrecostes y casos de
 * corrupción). El avance de cada mes y la cola están en src/sim/infraestructuras.ts; los parámetros, en
 * config/obras-publicas.json. Motor puro, sin interfaz.
 */
import { avisar, type Acontecimiento } from './acontecimientos';
import { crearAzar, type Azar } from './azar';
import config from './config/obras-publicas.json';
import type { EstadoInfra, HechoInfra } from './decidir-infraestructuras';
import { anotarDecision, type TipoDecision } from './decisiones-ia';
import { sumarMeses } from './efectos';
import {
  conInfraestructuras,
  costeDeConstruir,
  impedimentoObra,
  INFRA,
  mesesQueFaltan,
  notarLasInfraestructuras,
  mantenerUna,
  obrasEnMarcha,
  parteHecha,
  ponerLoNuevo,
  paisDe,
  porRegiones,
  puntosDeEdificios,
  resumenDe,
  zonasDe,
  type Concesion,
  type ImpedimentoObra,
  type InfraCompleta,
  type InfraRegional,
  type ObraInfra,
  type ProblemaObra,
  type RitmoObra,
  type TipoInfra,
  type TipoProblema,
} from './infraestructuras';
import centrales from './config/energia.json';
import { apuntarCentral } from './decidir-energia';
import {
  conEnergia,
  loQueGanaria,
  mediaDe,
  mirarEnergia,
  producirCon,
  riosLibres,
  type EstadoConEnergia,
  type Produccion,
} from './energia';
import { energiaDe2010, esCentral, recursoDe, type TipoCentral } from './energia-2010';
import { habitantes } from './demografia';
import { competenciaDe } from './ministros';
import transporte from './config/transporte.json';
import {
  condicionesDeCerrarEnlace,
  conexiones,
  costeDeRescatar,
  enlaceEntre,
  esEnlace,
  gustoDelEnlace,
  impedimentoEnlace,
  loHariaUnaEmpresa,
  mesesDeEnlace,
  mirarConexion,
  parteDe,
  pasarAlEstado,
  quitarEnlace,
  traficoPrevisto,
  usoDe,
  type PedidoEnlace,
} from './transporte';
import {
  apuntarLinea,
  condicionesDeLinea,
  esLinea,
  impedimentoLinea,
  obraDeLinea,
  type CondicionesLinea,
} from './obras-red';
import { conCombustibles } from './combustibles';
import {
  ALMACENES_DE_UNA_VEZ,
  conResiduos,
  esAlmacen,
  gustoDelAlmacen,
  toneladasDeUno,
} from './residuos';
import {
  apuntarGasoducto,
  cabeEnUno,
  compraGas,
  condicionesDeGasoducto,
  esDeCombustible,
  esGasoducto,
  gustoDeLaPlanta,
  impedimentoGasoducto,
  obraDeGasoducto,
  sitiosDeGasoducto,
} from './obras-gas';
import type { EstadoPais, Partida } from './partida';
import { conAgua, esDeAgua, gustoDelAgua, hm3DeUna, maximoDeAgua } from './agua';
import { conVivienda, gustoDeViviendas, maximoDeViviendas, viviendasDeUna } from './vivienda';

const P = config.problemas;
const K = config.corrupcion;
const G = config.gusta;

export type ClaseNueva = keyof typeof config.clases;
export const CLASES_NUEVAS = Object.keys(config.clases) as ClaseNueva[];

/** Una obra nueva: qué se hace, dónde y a qué ritmo. */
export interface PedidoObra {
  que: TipoInfra;
  region: string;
  /** Cuántos edificios se construyen, o cuánto se amplían los que hay (en edificios normales). */
  edificios: number;
  ritmo: 'normal' | 'rapida';
  /** En un enlace, la región vecina a la que llega. */
  hasta?: string;
  /** La hace una empresa a cambio de cobrar peajes. */
  paga?: 'empresa';
}
/** Lo que se ordena sobre una obra: su sitio en la cola, su ritmo, o qué hacer con un caso de corrupción. */
export const ORDENES_OBRA = [
  'primera',
  'normal',
  'rapida',
  'parada',
  'cancelar',
  'seguir',
  'cambiar',
] as const;
export type OrdenObra = (typeof ORDENES_OBRA)[number];

export type AccionObra =
  | ({ tipo: ClaseNueva } & PedidoObra)
  | { tipo: 'cerrar'; que: TipoInfra; region: string; edificios: number; hasta?: string }
  | { tipo: 'peajes'; id: string; orden: 'rescatar' | 'dejar' }
  | { tipo: 'obra'; id: string; orden: OrdenObra };

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const decimas = (n: number): number => Math.round(10 * n) / 10 || 0;

const deRegion = (
  estado: InfraCompleta,
  tipo: TipoInfra,
  region: string,
): InfraRegional | undefined => porRegiones(estado, tipo).find((r) => r.region === region);

// ── Lo que se puede y lo que cuesta ──

/** Las plazas de un edificio normal (en un país muy pequeño, uno a su medida). */
export function plazasDeUno(estado: InfraCompleta, tipo: TipoInfra): number {
  const { infraestructuras: i } = estado;
  const { tamano, red } = INFRA[tipo];
  if (esCentral(tipo)) {
    if (!conEnergia(estado)) return tamano;
    const suya = Math.min(tamano, (0.25 * mediaDe(estado)) / estado.energia.base.carga[tipo]);
    return suya >= 10 ? 10 * Math.round(suya / 10) : Math.max(0.1, decimas(suya));
  }
  if (esDeCombustible(tipo)) return cabeEnUno(estado);
  if (esAlmacen(tipo)) return toneladasDeUno(estado);
  if (tipo === 'viviendas') return conVivienda(estado) ? viviendasDeUna(estado) : tamano;
  if (esDeAgua(tipo)) return conAgua(estado) ? hm3DeUna(estado, tipo) : tamano;
  const total = i.redes[tipo].cap.reduce((t, n) => t + n, 0);
  if (red) return total > 0 ? Math.max(0.1, decimas(Math.min(tamano, 0.6 * total))) : tamano;
  return Math.max(1, Math.round(Math.min(tamano, 0.6 * total)));
}
/** Las obras que unen una región con otra o con otro país. */
export const conOtroSitio = (tipo: TipoInfra): boolean =>
  esEnlace(tipo) || esLinea(tipo) || esGasoducto(tipo);
/** Lo más que se puede construir o ampliar de una vez en una región (en edificios). */
export function maximoDeObra(
  estado: InfraCompleta,
  clase: ClaseNueva,
  tipo: TipoInfra,
  region: string,
): number {
  const suya = deRegion(estado, tipo, region);
  // (Un enlace se hace con otra región: src/sim/transporte.ts.)
  if (!suya || conOtroSitio(tipo) || (clase === 'ampliar' && !(suya.cap > 0))) return 0;
  if (esCentral(tipo)) return maximoDeCentral(estado, clase, tipo, suya);
  if (esAlmacen(tipo)) return ALMACENES_DE_UNA_VEZ;
  if (tipo === 'viviendas') return conVivienda(estado) ? maximoDeViviendas(estado, region) : 0;
  if (esDeAgua(tipo)) return conAgua(estado) ? maximoDeAgua(estado, tipo, region) : 0;
  if (!(suya.cap > 0)) return tipo === 'metro' ? 3 : 1;
  const caben = (config.clases[clase].maximo * suya.cap) / plazasDeUno(estado, tipo);
  return Math.max(1, Math.round(caben));
}
/** Las centrales que se pueden pedir de una vez: hasta una parte de lo que gasta el país, y los ríos que haya. */
function maximoDeCentral(
  estado: InfraCompleta,
  clase: ClaseNueva,
  tipo: TipoCentral,
  suya: InfraRegional,
): number {
  if (!conEnergia(estado)) return 0;
  const uno = plazasDeUno(estado, tipo);
  const pide = (config.central.maximo * mediaDe(estado)) / estado.energia.base.carga[tipo] / uno;
  const caben = clase === 'ampliar' ? (config.clases.ampliar.maximo * suya.cap) / uno : Infinity;
  const rios =
    tipo === 'hidraulica'
      ? (riosLibres(estado)[zonasDe(estado).indexOf(suya.region)] ?? 0) / uno
      : Infinity;
  if (rios < 0.2) return 0;
  return Math.max(1, Math.min(config.central.cuantas, Math.round(Math.min(pide, caben, rios))));
}
/** Cuántos edificios se pueden cerrar en una región. */
export function maximoDeCierre(estado: InfraCompleta, tipo: TipoInfra, region: string): number {
  const suya = deRegion(estado, tipo, region);
  return suya && !suya.obra && !conOtroSitio(tipo) && !esAlmacen(tipo) && !INFRA[tipo].cuenta
    ? Math.floor(config.cerrar.maximo * suya.edificios)
    : 0;
}

export interface CondicionesObra {
  plazas: number;
  edificios: number;
  coste: number;
  /** Los meses de obra, al ritmo normal. */
  meses: number;
  /** Lo que cuesta al año el servicio, cuando esté. */
  mantener: number;
  /** Los puntos de popularidad al empezar y al inaugurarla. */
  popularidad: [number, number];
}
/** Lo que costará una obra, lo que tardará y lo que gustará. */
export function condicionesDeObra(
  estado: InfraCompleta,
  clase: ClaseNueva,
  { que, region, edificios: pide, ritmo }: PedidoObra,
): CondicionesObra {
  const edificios = entre(Math.round(pide), 1, maximoDeObra(estado, clase, que, region));
  let plazas = edificios * plazasDeUno(estado, que);
  if (que === 'hidraulica') {
    const libres = riosLibres(estado)[zonasDe(estado).indexOf(region)] ?? 0;
    plazas = Math.min(plazas, Math.round(libres));
  }
  const C = config.clases[clase];
  const nuevo = costeDeConstruir(estado, que, plazas);
  return {
    plazas,
    edificios,
    coste: Math.round(nuevo * C.coste * config.ritmos[ritmo].coste),
    meses: Math.max(
      3,
      Math.round(INFRA[que].meses * C.meses * (1 + config.varios * Math.log2(edificios))),
    ),
    // (Una central vende lo que produce: puede dar dinero.)
    mantener: Math.round(
      esCentral(que) && conEnergia(estado)
        ? -loQueGanaria(estado, que, plazas * recursoEn(estado, que, region)) || 0
        : nuevo * mantenerUna(que),
    ),
    popularidad: gustoDeLaObra(estado, que, region, plazas),
  };
}
/** Lo que da el viento o el sol de una región, frente a la media del país. */
export function recursoEn(estado: InfraCompleta, tipo: TipoCentral, region: string): number {
  const zonas = zonasDe(estado);
  return recursoDe(paisDe(estado, zonas), tipo)?.[zonas.indexOf(region)] ?? 1;
}
/** Los puntos de popularidad de una obra: más, cuanta más gente la nota y más falta hacía. */
export function gustoDeLaObra(
  estado: InfraCompleta,
  tipo: TipoInfra,
  region: string,
  plazas: number,
): [number, number] {
  const suya = deRegion(estado, tipo, region);
  if (!suya) return [0, 0];
  if (esCentral(tipo)) return conEnergia(estado) ? gustoDeLaCentral(estado, tipo, plazas) : [0, 0];
  if (esDeCombustible(tipo)) return gustoDeLaPlanta();
  if (esAlmacen(tipo)) return gustoDelAlmacen(tipo, suya.gente, plazasDeUno(estado, tipo), plazas);
  if (tipo === 'viviendas')
    return conVivienda(estado) ? gustoDeViviendas(estado, region, plazas) : [0, 0];
  if (esDeAgua(tipo)) return conAgua(estado) ? gustoDelAgua(estado, tipo, region, plazas) : [0, 0];
  const [min, max] = G.limites as [number, number];
  const [poca, mucha] = G.falta as [number, number];
  const tamano = entre(plazas / Math.max(0.01, suya.cap) / G.plazas, min, max);
  const llenas = suya.cap > 0 ? suya.llenas : 1;
  const cuenta =
    (0.2 + 0.8 * suya.gente ** 0.5) * tamano * entre(1 + 2.5 * (llenas - 0.95), poca, mucha);
  return [decimas(G.puntos[0]! * cuenta), decimas(G.puntos[1]! * cuenta)];
}

/** Una central gusta o disgusta según su tipo y su tamaño; y más, si hace falta. */
function gustoDeLaCentral(
  estado: EstadoConEnergia,
  tipo: TipoCentral,
  mw: number,
): [number, number] {
  const { base, margen } = estado.energia;
  const parte = (mw * base.carga[tipo]) / Math.max(0.01, mediaDe(estado));
  const cuenta = entre(parte / 0.04, 0.3, 1.6);
  const falta = entre((1.15 - margen) / 0.15, 0, 1.5);
  const { opinion } = centrales.tipos[tipo];
  return [decimas(0.6 * opinion * cuenta), decimas((0.7 * opinion + falta) * cuenta)];
}
/** Por qué no se puede empezar una obra; null si se puede. */
export const impedimentoNueva = (
  estado: InfraCompleta,
  tipo: TipoInfra,
  region: string,
): ImpedimentoObra | null =>
  zonasDe(estado).includes(region)
    ? ((esCentral(tipo)
        ? impedimentoCentral(estado, tipo, region)
        : tipo === 'regasificadoras' && !compraGas(estado)
          ? 'sinCompras'
          : esAlmacen(tipo) && !(conEnergia(estado) && conResiduos(estado))
            ? 'sinNucleares'
            : // (Los ríos dan para unos embalses, y no se depura más agua de la que se ensucia.)
              (tipo === 'embalses' || tipo === 'depuradoras') &&
                conAgua(estado) &&
                maximoDeAgua(estado, tipo, region) === 0
              ? tipo === 'embalses'
                ? 'sinRio'
                : 'limpia'
              : null) ?? impedimentoObra(estado, tipo, region))
    : 'bien';
/** Y una central: la ley no deja, no hay ríos o el país no sabe hacerla. */
function impedimentoCentral(
  estado: InfraCompleta,
  tipo: TipoCentral,
  region: string,
): ImpedimentoObra | null {
  if (!conEnergia(estado)) return 'bien';
  const zonas = zonasDe(estado);
  const p = estado.energia.politica[tipo];
  if (p?.sinPermiso || p?.cierre) return 'prohibida';
  if (tipo === 'hidraulica') {
    const libres = riosLibres(estado)[zonas.indexOf(region)] ?? 0;
    return libres < 0.2 * plazasDeUno(estado, tipo) ? 'sinRio' : null;
  }
  if (tipo !== 'nuclear' || p?.ayuda) return null;
  const habia = (energiaDe2010(paisDe(estado, zonas))?.genera.nuclear ?? 0) > 0;
  const { economia, demografia } = estado;
  const renta = economia.pib / Math.max(1, habitantes(demografia));
  return habia || renta > config.central.nuclear ? null : 'sinTecnica';
}

/** Cómo quedarían las de una región y las del país con una obra terminada, o con un cierre (plazas negativas). */
export interface TrasLaObra {
  region: InfraRegional;
  llenas: number;
  /** Lo que cambia la calidad del ministerio (puntos). */
  servicio: number;
  /** En el transporte, lo conectada que está la región: antes y después (0 a 100). */
  conexion?: [number, number];
  /** En una central, lo que se produce y lo que cuesta: antes y después. */
  energia?: [Produccion, Produccion];
}
export function trasLaObra(
  estado: InfraCompleta,
  clase: ClaseNueva | 'cerrar',
  tipo: TipoInfra,
  region: string,
  plazas: number,
  ritmo: RitmoObra = 'normal',
): TrasLaObra {
  const copia = { ...estado, infraestructuras: structuredClone(estado.infraestructuras) };
  if (clase === 'cerrar') quitarPlazas(copia, tipo, region, plazas);
  else ponerLoNuevo(copia, { tipo, region, clase, plazas, ritmo } as ObraInfra);
  const { ministerio } = INFRA[tipo];
  const luz: { energia?: [Produccion, Produccion] } =
    INFRA[tipo].central && conEnergia(estado) && conEnergia(copia)
      ? { energia: [producirCon(estado), producirCon(copia)] }
      : {};
  return {
    ...luz,
    region: deRegion(copia, tipo, region)!,
    llenas: resumenDe(copia, tipo).llenas,
    servicio: decimas(puntosDeEdificios(copia, ministerio) - puntosDeEdificios(estado, ministerio)),
    ...(INFRA[tipo].red && ministerio === 'transportes'
      ? { conexion: dosConexiones(estado, copia, region) }
      : {}),
  };
}
const dosConexiones = (
  antes: InfraCompleta,
  tras: InfraCompleta,
  region: string,
): [number, number] => {
  const k = zonasDe(antes).indexOf(region);
  return [conexiones(antes)[k] ?? 0, conexiones(tras)[k] ?? 0];
};
function quitarPlazas(
  { infraestructuras: i, territorio }: Pick<InfraCompleta, 'infraestructuras' | 'territorio'>,
  tipo: TipoInfra,
  region: string,
  plazas: number,
): void {
  const zonas = zonasDe({ territorio });
  const k = zonas.indexOf(region);
  const red = i.redes[tipo];
  const quita = Math.min(plazas, red.cap[k]!);
  red.cap[k] = Math.round(100 * (red.cap[k]! - quita)) / 100;
  red.propias ??= zonas.map(() => 0);
  red.propias[k] = Math.round(100 * (red.propias[k]! - quita)) / 100;
}
/** Lo que se ahorra al año y lo que disgusta cerrar unos edificios. */
export function condicionesDeCierre(
  estado: InfraCompleta,
  tipo: TipoInfra,
  region: string,
  pide: number,
): { edificios: number; plazas: number; ahorra: number; popularidad: number; indemniza?: number } {
  const suya = deRegion(estado, tipo, region)!;
  const edificios = entre(Math.round(pide), 0, maximoDeCierre(estado, tipo, region));
  const plazas = (suya.cap * edificios) / Math.max(1, suya.edificios);
  const parte = plazas / Math.max(0.01, suya.cap);
  if (esCentral(tipo) && conEnergia(estado)) {
    return { edificios, plazas, ...cierreDeCentral(estado, tipo, plazas) };
  }
  // (Disgusta más si los demás se quedan llenos.)
  const quedan = suya.llenas / Math.max(0.2, 1 - parte);
  return {
    edificios,
    plazas,
    ahorra: Math.round(
      costeDeConstruir(estado, tipo, plazas) *
        (INFRA[tipo].mantiene * estado.infraestructuras.conserva[tipo] + config.mantener),
    ),
    popularidad: -decimas(
      config.cerrar.popularidad *
        (parte / 0.1) ** 0.7 *
        (0.2 + 0.8 * suya.gente ** 0.5) *
        entre(1 + 2 * (quedan - 0.9), 0.6, 2.5),
    ),
  };
}

/** Cerrar centrales: se paga a sus dueños lo que les quedaba, y gusta o no según el tipo y si hacen falta. */
function cierreDeCentral(
  estado: EstadoConEnergia,
  tipo: TipoCentral,
  mw: number,
): { ahorra: number; popularidad: number; indemniza: number } {
  const total = estado.infraestructuras.redes[tipo].cap.reduce((t, n) => t + n, 0);
  const publica = energiaDe2010(paisDe(estado, zonasDe(estado)))?.publica ?? 0;
  const suyas = Math.min(1, (estado.energia.estatales[tipo] ?? 0) / Math.max(0.01, total));
  const tras = producirCon(estado, { mas: { [tipo]: -mw } });
  const falta = tras.falta / Math.max(1e-6, estado.energia.demanda);
  const [gusta] = gustoDeLaCentral(estado, tipo, mw);
  return {
    ahorra: 0,
    popularidad: decimas(-gusta - 40 * falta),
    indemniza: Math.round(
      costeDeConstruir(estado, tipo, mw) * (1 - suyas) * (1 - publica) * centrales.cierre.indemniza,
    ),
  };
}

// ── Decidir ──

const datosDe = (obra: ObraInfra): HechoInfra => ({
  que: obra.tipo,
  ...(obra.region ? { region: obra.region } : {}),
  ...(obra.hasta ? { hasta: obra.hasta } : {}),
  ...(obra.paga ? { paga: obra.paga } : {}),
  clase: obra.clase,
  obra: obra.id,
  ...(obra.edificios ? { edificios: obra.edificios } : {}),
  ...(obra.mw ? { mw: obra.mw } : {}),
});

/** Decide sobre las obras de un país; null si no se puede. */
export function decidirObra(
  partida: Partida,
  pais: string,
  accion: AccionObra,
  fecha = partida.fecha,
): Acontecimiento | true | null {
  const estado = partida.paises[pais];
  if (!conInfraestructuras<EstadoPais>(estado)) return null;
  if (accion.tipo === 'obra') return ordenar(partida, pais, estado, accion, fecha);
  if (accion.tipo === 'peajes') return decidirPeajes(partida, pais, estado, accion, fecha);
  const { que, region, edificios } = accion;
  if (!(que in INFRA) || !Number.isFinite(edificios) || !zonasDe(estado).includes(region)) {
    return null;
  }
  const { infraestructuras: i } = estado;
  if (esEnlace(que)) return decidirEnlace(partida, pais, estado, accion, fecha);
  if (esLinea(que)) return decidirLinea(partida, pais, estado, accion, fecha);
  if (esGasoducto(que)) return decidirGasoducto(partida, pais, estado, accion, fecha);
  if (accion.tipo === 'cerrar') {
    const c = condicionesDeCierre(estado, que, region, edificios);
    if (c.edificios < 1) return null;
    if (esCentral(que) && conEnergia(estado)) {
      const { estatales } = estado.energia;
      const total = i.redes[que].cap.reduce((t, n) => t + n, 0);
      if (estatales[que]) estatales[que] *= 1 - Math.min(1, c.plazas / Math.max(0.01, total));
    }
    quitarPlazas(estado, que, region, c.plazas);
    if (conEnergia(estado)) mirarEnergia(estado);
    estado.tesoreria -= c.indemniza ?? 0;
    notarLasInfraestructuras(estado);
    return anotarDecision(partida, pais, 'cierreDecidido', {
      fecha,
      coste: c.indemniza ?? -c.ahorra,
      popularidad: c.popularidad,
      infraestructuras: {
        que,
        ...(region ? { region } : {}),
        edificios: c.edificios,
        plazas: Math.round(c.plazas),
      },
    });
  }
  const { tipo: clase, ritmo, paga } = accion;
  if (ritmo !== 'normal' && ritmo !== 'rapida') return null;
  if (maximoDeObra(estado, clase, que, region) < 1) return null;
  if (impedimentoNueva(estado, que, region)) return null;
  const c = condicionesDeObra(estado, clase, accion);
  const tras = trasLaObra(estado, clase, que, region, c.plazas, ritmo).region.llenas;
  if (paga !== undefined && (paga !== 'empresa' || !loHariaUnaEmpresa(estado, que, tras)))
    return null;
  i.contador = (i.contador ?? 0) + 1;
  const obra: ObraInfra = {
    id: `o${i.contador}`,
    tipo: que,
    region,
    clase,
    desde: fecha,
    meses: c.meses,
    quedan: c.meses,
    coste: c.coste,
    gastado: 0,
    antes: Math.round(deRegion(estado, que, region)!.estado),
    plazas: c.plazas,
    edificios: c.edificios,
    ritmo,
    ...(paga ? { paga, previstos: Math.round(100 * tras) / 100 } : {}),
  };
  empezar(estado, obra, fecha);
  return anotarDecision(partida, pais, 'obraNueva', {
    fecha,
    coste: c.coste,
    popularidad: c.popularidad[0],
    infraestructuras: {
      ...datosDe(obra),
      plazas: c.plazas,
      meses: Math.ceil(c.meses / config.ritmos[ritmo].avanza),
    },
  });
}

/** Hacer una línea eléctrica entre dos regiones, o con un país vecino. */
function decidirLinea(
  partida: Partida,
  pais: string,
  estado: EstadoInfra,
  accion: Exclude<AccionObra, { tipo: 'obra' | 'peajes' }>,
  fecha: string,
): Acontecimiento | null {
  const { region, hasta, edificios } = accion;
  if (accion.tipo !== 'construir' || !hasta || accion.paga || !conEnergia(estado)) return null;
  const { ritmo } = accion;
  if (ritmo !== 'normal' && ritmo !== 'rapida') return null;
  const pedido = { region, hasta, circuitos: edificios };
  if (impedimentoLinea(estado, pedido, partida.paises[hasta])) return null;
  const c = condicionesDeLinea(estado, pedido, ritmo);
  if (!c) return null;
  const { infraestructuras: i } = estado;
  i.contador = (i.contador ?? 0) + 1;
  const obra: ObraInfra = {
    id: `o${i.contador}`,
    ...obraDeLinea(pedido, c, estado),
    desde: fecha,
    meses: c.meses,
    quedan: c.meses,
    coste: c.coste,
    gastado: 0,
    ritmo,
  };
  empezar(estado, obra, fecha);
  return anotarDecision(partida, pais, 'obraNueva', {
    fecha,
    coste: c.coste,
    popularidad: c.popularidad[0],
    infraestructuras: {
      ...datosDe(obra),
      plazas: c.km,
      meses: Math.ceil(c.meses / config.ritmos[ritmo].avanza),
    },
  });
}
/** Hacer un gasoducto desde un país que vende gas (Fase 47). */
function decidirGasoducto(
  partida: Partida,
  pais: string,
  estado: EstadoInfra,
  accion: Exclude<AccionObra, { tipo: 'obra' | 'peajes' }>,
  fecha: string,
): Acontecimiento | null {
  const { hasta, edificios: tubos } = accion;
  if (accion.tipo !== 'construir' || !hasta || accion.paga) return null;
  const { ritmo } = accion;
  if (ritmo !== 'normal' && ritmo !== 'rapida') return null;
  if (impedimentoGasoducto(estado, hasta, partida.paises[hasta])) return null;
  const c = condicionesDeGasoducto(estado, { hasta, tubos }, ritmo);
  const sitio = sitiosDeGasoducto(estado).find((s) => s.otro === hasta);
  if (!c || !sitio) return null;
  const { infraestructuras: i } = estado;
  i.contador = (i.contador ?? 0) + 1;
  const obra: ObraInfra = {
    id: `o${i.contador}`,
    ...obraDeGasoducto({ region: sitio.region, hasta, tubos }, c, estado),
    desde: fecha,
    meses: c.meses,
    quedan: c.meses,
    coste: c.coste,
    gastado: 0,
    ritmo,
  };
  empezar(estado, obra, fecha);
  return anotarDecision(partida, pais, 'obraNueva', {
    fecha,
    coste: c.coste,
    popularidad: c.popularidad[0],
    infraestructuras: {
      ...datosDe(obra),
      plazas: c.twh,
      meses: Math.ceil(c.meses / config.ritmos[ritmo].avanza),
    },
  });
}
/** Lo que gustará una línea al inaugurarla. */
const gustoDeLaLinea = (
  estado: EstadoInfra,
  { region, hasta = '', edificios = 1 }: ObraInfra,
): number =>
  (conEnergia(estado)
    ? condicionesDeLinea(estado, { region, hasta, circuitos: edificios }, 'normal')
    : (null as CondicionesLinea | null)
  )?.popularidad[1] ?? 0;

/** Pone una obra en la cola y calcula cuándo acabará. */
function empezar(estado: EstadoInfra, obra: ObraInfra, fecha: string): void {
  estado.infraestructuras.obras.push(obra);
  obra.prevista = sumarMeses(
    fecha,
    mesesQueFaltan(estado, obra) ??
      Math.ceil(obra.meses / config.ritmos[obra.ritmo ?? 'normal'].avanza),
  );
  notarLasInfraestructuras(estado);
}

// ── Los enlaces entre regiones y los peajes (Fase 44) ──

/** Lo que costará un enlace, lo que tardará, quién lo usará y lo que gustará. */
export interface CondicionesEnlace {
  km: number;
  coste: number;
  meses: number;
  /** Lo que cuesta al año conservarlo y que funcione (con peaje, lo paga la empresa). */
  mantener: number;
  /** Los que lo usarán (1, lleno): con peaje, menos. */
  usan: number;
  popularidad: [number, number];
}
export function condicionesDeEnlace(
  estado: InfraCompleta,
  pedido: PedidoEnlace,
  ritmo: PedidoObra['ritmo'],
  paga?: 'empresa',
): CondicionesEnlace {
  const { tipo, a, b } = pedido;
  const km = enlaceEntre(estado, a, b)?.km ?? 0;
  const nuevo = costeDeConstruir(estado, tipo, km);
  const usan = traficoPrevisto(estado, pedido) * (paga ? transporte.trafico.peaje : 1);
  return {
    km,
    coste: Math.round(nuevo * config.ritmos[ritmo].coste),
    meses: mesesDeEnlace(tipo, km),
    mantener: paga ? 0 : Math.round(nuevo * (INFRA[tipo].mantiene + config.mantener)),
    usan,
    popularidad: gustoDelEnlace(estado, a, b, usan, paga),
  };
}

/** Hacer un enlace entre dos regiones, o cerrarlo. */
function decidirEnlace(
  partida: Partida,
  pais: string,
  estado: EstadoInfra,
  accion: Exclude<AccionObra, { tipo: 'obra' | 'peajes' }>,
  fecha: string,
): Acontecimiento | null {
  const { que, region: a, hasta: b } = accion;
  if (!esEnlace(que) || !b) return null;
  const { infraestructuras: i } = estado;
  const pedido = { tipo: que, a, b };
  if (accion.tipo === 'cerrar') {
    const c = condicionesDeCerrarEnlace(estado, pedido);
    if (!c) return null;
    quitarEnlace(estado, pedido, c.km);
    mirarConexion(estado);
    notarLasInfraestructuras(estado);
    return anotarDecision(partida, pais, 'cierreDecidido', {
      fecha,
      coste: -c.ahorra,
      popularidad: c.popularidad,
      infraestructuras: { que, region: a, hasta: b, edificios: 1, plazas: c.km },
    });
  }
  const { tipo: clase, ritmo, paga } = accion;
  if (clase !== 'construir' || (ritmo !== 'normal' && ritmo !== 'rapida')) return null;
  if (paga !== undefined && paga !== 'empresa') return null;
  if (impedimentoEnlace(estado, pedido, paga)) return null;
  const c = condicionesDeEnlace(estado, pedido, ritmo, paga);
  const [min, max] = transporte.trafico.real as [number, number];
  i.contador = (i.contador ?? 0) + 1;
  const obra: ObraInfra = {
    id: `o${i.contador}`,
    tipo: que,
    region: a,
    hasta: b,
    clase,
    desde: fecha,
    meses: c.meses,
    quedan: c.meses,
    coste: c.coste,
    gastado: 0,
    antes: Math.round(estado.infraestructuras.base[que].estado),
    plazas: c.km,
    edificios: 1,
    ritmo,
    ...(paga ? { paga } : {}),
    // (Los que lo usarán de verdad no se saben hasta que se inaugura.)
    previstos: Math.round(1000 * c.usan) / 1000,
    usan:
      Math.round(1000 * c.usan * (min + (max - min) * suerteDe(`${pais}${fecha}${a}${b}`))) / 1000,
  };
  empezar(estado, obra, fecha);
  return anotarDecision(partida, pais, 'obraNueva', {
    fecha,
    coste: paga ? 0 : c.coste,
    popularidad: c.popularidad[0],
    infraestructuras: {
      ...datosDe(obra),
      plazas: c.km,
      meses: Math.ceil(c.meses / config.ritmos[ritmo].avanza),
    },
  });
}
const suerteDe = (texto: string): number =>
  crearAzar([...texto].reduce((n, x) => (n * 31 + x.charCodeAt(0)) % 2147483647, 11)).siguiente();

/** Los puntos de popularidad de quedarse con lo que explota una empresa, o de dejar que cierre. */
export function gustoDePeajes(
  estado: InfraCompleta,
  { region, hasta }: Pick<Concesion, 'region' | 'hasta'>,
  orden: 'rescatar' | 'dejar',
): number {
  const [bien, mal] = transporte.peajes.popularidad as [number, number];
  const parte = parteDe(estado, region, ...(hasta ? [hasta] : []));
  return decimas((orden === 'rescatar' ? bien : mal) * (0.2 + 0.8 * parte ** 0.5));
}
const datosDePeajes = ({ tipo, region, hasta, plazas }: Concesion): HechoInfra => ({
  que: tipo,
  ...(region ? { region } : {}),
  ...(hasta ? { hasta } : {}),
  edificios: 1,
  plazas: Math.round(plazas),
});

/** El Estado se queda con lo que explota una empresa, o deja que cierre si no le salen las cuentas. */
function decidirPeajes(
  partida: Partida,
  pais: string,
  estado: EstadoInfra,
  { id, orden }: { id: string; orden: 'rescatar' | 'dejar' },
  fecha: string,
): Acontecimiento | null {
  const c = estado.infraestructuras.concesiones?.find((x) => x.id === id);
  if (!c || (orden !== 'rescatar' && orden !== 'dejar') || (orden === 'dejar' && !c.crisis)) {
    return null;
  }
  const coste = orden === 'rescatar' ? costeDeRescatar(c, fecha) : 0;
  const popularidad = gustoDePeajes(estado, c, orden);
  estado.tesoreria -= coste;
  pasarAlEstado(estado, c);
  if (orden === 'dejar') {
    if (c.hasta && esEnlace(c.tipo)) {
      quitarEnlace(estado, { tipo: c.tipo, a: c.region, b: c.hasta }, c.plazas);
    } else quitarPlazas(estado, c.tipo, c.region, c.plazas);
  }
  mirarConexion(estado);
  notarLasInfraestructuras(estado);
  return anotarDecision(partida, pais, 'peajesDecididos', {
    fecha,
    coste,
    popularidad,
    infraestructuras: { ...datosDePeajes(c), decision: orden },
  });
}

/** Cada mes: las empresas que terminan su plazo y, cada enero, las que no pueden seguir. */
export function mesDePeajes(
  partida: Partida,
  pais: string,
  estado: EstadoInfra,
  fecha: string,
  azar: Azar,
): void {
  const J = transporte.peajes;
  const esDelJugador = pais === partida.jugador.paisId;
  for (const c of [...(estado.infraestructuras.concesiones ?? [])]) {
    if (fecha >= c.acaba) {
      pasarAlEstado(estado, c);
      const hecho = anotarDecision(partida, pais, 'peajesFin', {
        fecha,
        popularidad: decimas(0.7 * gustoDePeajes(estado, c, 'rescatar')),
        infraestructuras: datosDePeajes(c),
      });
      if (esDelJugador) avisar(partida, hecho, false);
    } else if (c.crisis) {
      if (fecha >= sumarMeses(c.crisis, J.espera)) {
        decidirPeajes(partida, pais, estado, { id: c.id, orden: 'dejar' }, fecha);
      }
    } else if (
      fecha.slice(5, 7) === '01' &&
      fecha >= sumarMeses(c.desde, J.gracia) &&
      usoDe(estado, c) < J.quiebra &&
      azar.probabilidad(J.alAnio)
    ) {
      c.crisis = fecha;
      const hecho = anotarDecision(partida, pais, 'empresaQuiebra', {
        fecha,
        coste: costeDeRescatar(c, fecha),
        infraestructuras: datosDePeajes(c),
      });
      if (esDelJugador) avisar(partida, hecho, false);
    }
  }
}

/** Lo que se pierde de popularidad al dejar una obra a medias. */
export const disgustoDeCancelar = (estado: InfraCompleta, obra: ObraInfra): number =>
  -decimas(config.cancelar * parteHecha(obra) ** 0.5 * (0.2 + 0.8 * genteDe(estado, obra) ** 0.5));

/** Una orden sobre una obra en marcha o en cola. */
function ordenar(
  partida: Partida,
  pais: string,
  estado: EstadoInfra,
  { id, orden }: { id: string; orden: OrdenObra },
  fecha: string,
): Acontecimiento | true | null {
  const { infraestructuras: i } = estado;
  const obra = i.obras.find((o) => o.id === id);
  if (!obra) return null;
  if (orden === 'cancelar') {
    i.obras = i.obras.filter((o) => o !== obra);
    const hecho = anotarDecision(partida, pais, 'obraCancelada', {
      fecha,
      coste: obra.gastado,
      popularidad: disgustoDeCancelar(estado, obra),
      infraestructuras: datosDe(obra),
    });
    notarLasInfraestructuras(estado);
    return hecho;
  }
  if (orden === 'seguir' || orden === 'cambiar') {
    if (!obra.caso) return null;
    return resolverCaso(partida, pais, estado, obra, orden, fecha);
  }
  if (orden === 'primera') {
    if (i.obras.find((o) => INFRA[o.tipo].ministerio === INFRA[obra.tipo].ministerio) === obra) {
      return null;
    }
    i.obras = [obra, ...i.obras.filter((o) => o !== obra)];
  } else {
    const antes = obra.ritmo ?? 'normal';
    if (antes === orden) return null;
    // (Lo que falta cuesta más, o menos, a otro ritmo.)
    const factor = config.ritmos[orden].coste / config.ritmos[antes].coste;
    obra.coste = Math.round(obra.gastado + (obra.coste - obra.gastado) * factor);
    obra.ritmo = orden;
  }
  notarLasInfraestructuras(estado);
  return true;
}

function resolverCaso(
  partida: Partida,
  pais: string,
  estado: EstadoInfra,
  obra: ObraInfra,
  orden: 'seguir' | 'cambiar',
  fecha: string,
): Acontecimiento {
  delete obra.caso;
  const [, seguir, cambiar] = K.popularidad as [number, number, number];
  const caso = obra.problemas?.findLast((x) => x.tipo === 'corrupcion');
  let devuelven = 0;
  if (orden === 'cambiar') {
    devuelven = Math.round(K.recupera * (caso?.coste ?? 0));
    obra.coste = Math.max(obra.gastado, obra.coste - devuelven);
    obra.tramite = K.tramite;
    if (caso) caso.meses = (caso.meses ?? 0) + K.tramite;
  }
  notarLasInfraestructuras(estado);
  const hecho = anotarDecision(partida, pais, 'obraCaso', {
    fecha,
    ...(devuelven ? { coste: -devuelven } : {}),
    popularidad: (orden === 'seguir' ? seguir : cambiar) * peso(estado, obra),
    infraestructuras: { ...datosDe(obra), decision: orden },
  });
  return hecho;
}
/** Lo que importa una obra en todo el país: según la gente de su región. */
const peso = (estado: InfraCompleta, obra: ObraInfra): number =>
  decimas(0.3 + 0.7 * genteDe(estado, obra) ** 0.5);
/** La parte de la gente del país que nota una obra: la de su región o la de las dos que une. */
const genteDe = (estado: InfraCompleta, { region, hasta }: ObraInfra): number =>
  parteDe(estado, region, ...(hasta ? [hasta] : []));

// ── Cada mes ──

/** Lo que falla un ministerio con las obras (1, lo normal). */
export function fallosDe(estado: EstadoPais, tipo: TipoInfra, fecha: string): number {
  const ministro = estado.gabinete?.ministros[INFRA[tipo].ministerio];
  const competencia = ministro ? competenciaDe(ministro, fecha) : P.neutra;
  return entre(1 - P.porCompetencia * (competencia - P.neutra), 0.3, 2.2);
}
/** Cuánta corrupción hay en las obras de un país (1, con una justicia normal). */
export const corrupcionDe = ({ presupuesto }: Pick<EstadoPais, 'presupuesto'>): number =>
  entre((P.justicia - (presupuesto?.servicios?.calidad.justicia ?? 50)) / 20, 0.15, 3);

/** La probabilidad al mes de cada problema en una obra. */
export function riesgosDe(
  estado: EstadoPais,
  { tipo, ritmo = 'normal' }: Pick<ObraInfra, 'tipo' | 'ritmo'>,
  fecha: string,
): Record<TipoProblema, number> {
  const total = Object.values(P.peso).reduce((a, b) => a + b, 0);
  const base = P.alMes * config.ritmos[ritmo].riesgo;
  const falla = fallosDe(estado, tipo, fecha);
  return {
    retraso: (base * falla * P.peso.retraso) / total,
    sobrecoste: (base * falla * P.peso.sobrecoste) / total,
    corrupcion: (base * P.peso.corrupcion * corrupcionDe(estado)) / total,
  };
}

/** Lo que sale mal este mes en las obras del país. */
export function problemasDelMes(
  partida: Partida,
  pais: string,
  estado: EstadoInfra,
  fecha: string,
  azar: Azar,
): void {
  const { infraestructuras: i } = estado;
  const esDelJugador = pais === partida.jugador.paisId;
  for (const obra of i.obras) {
    // Un caso que nadie resuelve: la obra sigue sola.
    if (obra.caso && fecha >= sumarMeses(obra.caso, K.espera)) {
      if (esDelJugador) resolverCaso(partida, pais, estado, obra, 'seguir', fecha);
      else delete obra.caso;
    }
  }
  for (const obra of obrasEnMarcha(i)) {
    if (obra.clase === 'reparar' || (obra.tramite ?? 0) > 0) continue;
    if ((obra.problemas?.length ?? 0) >= P.maximo) continue;
    const riesgos = riesgosDe(estado, obra, fecha);
    let suerte = azar.siguiente();
    const tipo = (Object.keys(riesgos) as TipoProblema[]).find((x) => (suerte -= riesgos[x]) < 0);
    // (Lo que se encarece una obra de una empresa lo paga ella.)
    if (!tipo || (obra.paga && tipo === 'sobrecoste')) continue;
    const [min, max] = P.mas[tipo] as [number, number];
    const mas = min + (max - min) * azar.siguiente();
    const problema: ProblemaObra = { tipo, fecha };
    if (tipo === 'retraso') {
      problema.meses = Math.max(1, Math.round(mas * obra.meses));
      obra.meses += problema.meses;
      obra.quedan += problema.meses;
    } else {
      problema.coste = Math.round(mas * obra.coste);
      obra.coste += problema.coste;
    }
    (obra.problemas ??= []).push(problema);
    // (De los demás países no se cuenta.)
    if (!esDelJugador) continue;
    if (tipo === 'corrupcion') obra.caso = fecha;
    const TIPO = {
      retraso: 'obraRetrasada',
      sobrecoste: 'obraEncarecida',
      corrupcion: 'obraCorrupta',
    } as const satisfies Record<TipoProblema, TipoDecision>;
    const hecho = anotarDecision(partida, pais, TIPO[tipo], {
      fecha,
      ...(problema.coste ? { coste: problema.coste } : {}),
      popularidad: tipo === 'corrupcion' ? decimas(K.popularidad[0]! * peso(estado, obra)) : 0,
      intensidad: tipo === 'corrupcion' ? 3 : 1,
      infraestructuras: {
        ...datosDe(obra),
        ...(problema.meses ? { meses: problema.meses } : {}),
      },
    });
    // (Un retraso o un sobrecoste se ven en la obra: solo se avisa de un caso de corrupción.)
    if (tipo === 'corrupcion') avisar(partida, hecho, false);
  }
}

/** Se inaugura una obra nueva. */
export function inaugurar(partida: Partida, pais: string, obra: ObraInfra, fecha: string): void {
  const estado = partida.paises[pais] as EstadoInfra;
  const { plazas = 0, tipo, region, hasta, prevista, paga } = obra;
  const { infraestructuras: i } = estado;
  const [, alAcabar] = esLinea(tipo)
    ? [0, gustoDeLaLinea(estado, obra)]
    : hasta && !esGasoducto(tipo)
      ? gustoDelEnlace(estado, region, hasta, obra.usan ?? 0.6, paga)
      : gustoDeLaObra(estado, tipo, region, plazas);
  if (paga) {
    (i.concesiones ??= []).push({
      id: obra.id,
      tipo,
      region,
      ...(hasta ? { hasta } : {}),
      plazas,
      coste: obra.gastado,
      desde: fecha,
      acaba: sumarMeses(fecha, 12 * transporte.peajes.anios),
      usan: obra.usan ?? decimas(10 * (deRegion(estado, tipo, region)?.llenas ?? 0.6)) / 10,
      van: i.usan[tipo],
    });
  }
  if (INFRA[tipo].central) apuntarCentral(estado, tipo, plazas);
  else if (esLinea(tipo)) {
    if (conEnergia(estado)) apuntarLinea(partida, estado, obra);
  } else if (esDeCombustible(tipo)) {
    if (conCombustibles(estado)) apuntarGasoducto(estado, obra);
  } else if (INFRA[tipo].ministerio === 'transportes') mirarConexion(estado);
  // (Con mucho retraso se celebra menos.)
  const tarde = prevista ? mesesDeRetraso(prevista, fecha) : 0;
  const hecho = anotarDecision(partida, pais, 'inauguracion', {
    fecha,
    coste: paga ? 0 : obra.gastado,
    popularidad: decimas(alAcabar * entre(1 - tarde / 40, 0.4, 1)),
    infraestructuras: {
      ...datosDe(obra),
      plazas,
      ...(tarde > 0 ? { meses: tarde } : {}),
    },
  });
  if (pais === partida.jugador.paisId) avisar(partida, hecho, false);
}
/** Los meses que se ha pasado de la fecha prevista. */
export const mesesDeRetraso = (prevista: string, fecha: string): number =>
  Math.max(
    0,
    12 * (Number(fecha.slice(0, 4)) - Number(prevista.slice(0, 4))) +
      Number(fecha.slice(5, 7)) -
      Number(prevista.slice(5, 7)),
  );

/** Lo que construiría un Gobierno de la IA con dinero: donde más falta hacen plazas. */
export function loQueConstruiria(
  estado: InfraCompleta,
  tipos: readonly TipoInfra[],
): AccionObra | null {
  const peor = tipos
    .filter(
      (que) => !conOtroSitio(que) && !esDeCombustible(que) && !esAlmacen(que) && !INFRA[que].cuenta,
    )
    .flatMap((que) => porRegiones(estado, que).map((r) => ({ ...r, que })))
    .filter((r) => r.llenas > config.ia.llenas && !impedimentoNueva(estado, r.que, r.region))
    .sort((a, b) => b.gente * (b.llenas - 1) - a.gente * (a.llenas - 1))[0];
  if (!peor) return null;
  const { que, region, llenas, cap } = peor;
  return {
    tipo: 'construir',
    que,
    region,
    edificios: Math.max(1, Math.round(((llenas - 1) * cap) / plazasDeUno(estado, que))),
    ritmo: 'normal',
  };
}
