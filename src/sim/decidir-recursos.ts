/**
 * Lo que se decide sobre los recursos naturales (Fase 50): cuánto se saca de cada mineral, abrir o cerrar minas en una
 * región, buscar yacimientos, y qué hacer con los bosques y con la pesca. Con lo que se prevé, lo que hacen los demás
 * países y el sistema que lo mueve cada mes. Las cuentas están en src/sim/recursos.ts. Motor puro, sin interfaz.
 */
import { avisar, type Acontecimiento } from './acontecimientos';
import type { Azar } from './azar';
import config from './config/recursos.json';
import { anotarDecision, tutelado, type TipoDecision } from './decisiones-ia';
import {
  avisarDelMercado,
  decidirExplotacion,
  esDeExplotacion,
  explotacionDeLaIa,
  mesDeExplotacion,
  type AccionExplotacion,
} from './decidir-explotacion';
import { pibNominal } from './economia';
import { sumarMeses } from './efectos';
import { semilla, zonasDe } from './infraestructuras';
import type { Explotable, Quien } from './explotacion';
import { empujeDe, mesDelMercado, notarPrecios } from './mercado-recursos';
import type { Sistema } from './motor';
import type { EstadoPais, Partida } from './partida';
import { totalGastos, totalIngresos } from './presupuesto';
import {
  ambienteDeRecursos,
  aniosQueQuedan,
  apuntarGastoRecursos,
  concienciaDe,
  conRecursos,
  costeDeNormas,
  cuestaAqui,
  de2010,
  mesDeRecursos,
  mineralesDe,
  notarRecursos,
  ponerYacimiento,
  valorDeMinas,
  type ConRecursos,
  type Empuje,
  type NivelBosque,
  type NivelCriaderos,
  type NivelPesca,
  type NivelRitmo,
  type Precios,
  type Tamano,
} from './recursos';
import { MINERALES, mundoEn2010, valeEn2010, type Mineral } from './recursos-2010';
import { paroPorRegion } from './regiones';
import { partesDe } from './telecom';

const R = config.ritmo;
const M = config.mina;
const X = config.busca;
const B = config.bosque;
const P = config.pesca;
const I = config.ia;

export interface CambioRecursos {
  ritmo?: Partial<Record<Mineral, NivelRitmo>>;
  bosque?: NivelBosque;
  pesca?: NivelPesca;
  criaderos?: NivelCriaderos;
}
export type AccionRecursos =
  | { cambio: CambioRecursos }
  | { mina: { que: Mineral; region: string; tamano: Tamano } }
  | { busca: { que: Mineral; region: string; gasto: Tamano } }
  | { cierra: { que: Mineral; region: string } }
  | { deja: string }
  | AccionExplotacion;

/** Lo que se cuenta de una decisión sobre los recursos, o de lo que pasa con ellos. */
export interface HechoRecursos {
  que?: Explotable;
  region?: string;
  ritmo?: [antes: NivelRitmo, ahora: NivelRitmo];
  bosque?: [antes: NivelBosque, ahora: NivelBosque];
  pesca?: [antes: NivelPesca, ahora: NivelPesca];
  criaderos?: [antes: NivelCriaderos, ahora: NivelCriaderos];
  /** Lo que sacará una mina al año, o lo que sacaba la que se cierra. */
  saca?: number;
  meses?: number;
  /** Lo que se ha encontrado, y si es poco, bastante o muchísimo. */
  hallado?: number;
  grande?: 0 | 1 | 2;
  /** De quién eran y de quién son las empresas (Fase 51), y si se han pagado. */
  quien?: [antes: Quien, ahora: Quien];
  paga?: boolean;
  /** Lo que cobra el Estado por venderlas (dólares). */
  venta?: number;
  /** La parte que cobra el Estado. */
  cobra?: [antes: number, ahora: number];
  /** La parte de lo que se vende en el mundo que se deja de vender, y a quién. */
  parte?: number;
  paises?: string[];
  /** Los meses de gasto que se guardan. */
  guarda?: [antes: number, ahora: number];
  /** El precio de hace un año y el de ahora, si el país vende o compra, y lo que quita a la producción si falta. */
  precio?: [antes: number, ahora: number];
  vende?: boolean;
  quita?: number;
}

type EstadoR = EstadoPais & ConRecursos;
const completo = (estado: EstadoPais | undefined): estado is EstadoR => conRecursos(estado);
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const decimas = (n: number): number => Math.round(10 * n) / 10 || 0;
const suma = (l: readonly number[]): number => l.reduce((t, n) => t + n, 0);
/** Los precios de los minerales en el mundo, frente a 2010. */
export const preciosDelMundo = ({ minerales }: Pick<Partida, 'minerales'>): Precios =>
  minerales?.precio ?? {};

// ── Lo que se manda ──

const NIVELES = {
  bosque: B.cambia.length,
  pesca: P.esfuerzo.length,
  criaderos: P.criaderos.crece.length,
} as const;
export type NormaRecursos = keyof typeof NIVELES;
export const NORMAS_RECURSOS = Object.keys(NIVELES) as NormaRecursos[];
export const nivelesDeRecursos = (norma: NormaRecursos | 'ritmo'): number[] =>
  Array.from({ length: norma === 'ritmo' ? R.veces.length : NIVELES[norma] }, (_, n) => n);
const DE_SIEMPRE: Record<NormaRecursos, number> = { bosque: 2, pesca: 2, criaderos: 0 };
export function normaHoy(
  { recursos: r }: Pick<ConRecursos, 'recursos'>,
  norma: NormaRecursos,
): number {
  if (norma === 'bosque') return r.bosque.norma ?? DE_SIEMPRE.bosque;
  return (norma === 'pesca' ? r.pesca.norma : r.pesca.criaderos) ?? DE_SIEMPRE[norma];
}
/** Si una norma sirve de algo en un país: sin bosques o sin pesca, no. */
export function hayPara(estado: ConRecursos, norma: NormaRecursos): boolean {
  const { bosque, pesca } = de2010(estado);
  return norma === 'bosque'
    ? bosque.km2 > 10
    : norma === 'pesca'
      ? pesca.captura > 0
      : pesca.cria > 0;
}

/** Lo que de verdad cambia, o null si nada. */
export function cambioDeRecursos(
  estado: ConRecursos,
  cambio: CambioRecursos,
): CambioRecursos | null {
  const { minas } = estado.recursos;
  const valido: Record<string, unknown> = {};
  for (const k of NORMAS_RECURSOS) {
    const n = cambio[k];
    if (n === undefined || !Number.isInteger(n) || n < 0 || n >= NIVELES[k]) continue;
    if (n !== normaHoy(estado, k) && hayPara(estado, k)) valido[k] = n;
  }
  const ritmos = Object.entries(cambio.ritmo ?? {}).filter(([que, n]) => {
    const m = minas[que as Mineral];
    return m && Number.isInteger(n) && n >= 0 && n < R.veces.length && n !== (m.ritmo ?? 2);
  });
  if (ritmos.length > 0) valido.ritmo = Object.fromEntries(ritmos);
  return Object.keys(valido).length > 0 ? valido : null;
}
function ponerCambio({ recursos: r }: ConRecursos, cambio: CambioRecursos): void {
  const poner = (en: object, k: string, n: number | undefined, siempre: number): void => {
    if (n === undefined) return;
    if (n === siempre) delete (en as Record<string, number>)[k];
    else (en as Record<string, number>)[k] = n;
  };
  poner(r.bosque, 'norma', cambio.bosque, DE_SIEMPRE.bosque);
  poner(r.pesca, 'norma', cambio.pesca, DE_SIEMPRE.pesca);
  poner(r.pesca, 'criaderos', cambio.criaderos, DE_SIEMPRE.criaderos);
  for (const [que, n] of Object.entries(cambio.ritmo ?? {})) {
    const m = r.minas[que as Mineral];
    if (!m) continue;
    // (Se parte de lo que se saca hoy: el cambio se nota poco a poco.)
    m.va ??= R.veces[m.ritmo ?? 2]!;
    poner(m, 'ritmo', n, 2);
  }
}

/** Lo que pesa en un país lo que se saca de un mineral (0 a 1). */
const pesaMineral = (estado: ConRecursos, que: Mineral): number => {
  const { hay } = estado.recursos.minas[que] ?? { hay: [] };
  const vale = valeEn2010(que, suma(hay.map((y) => y[1])));
  return entre(vale / Math.max(1, estado.economia.pib) / 0.03, 0, 1);
};
export interface CondicionesRecursos {
  /** Lo que cambia el gasto al año (dólares de hoy). */
  alAnio: number;
  popularidad: number;
}
export function condicionesDeRecursos(
  estado: ConRecursos,
  cambio: CambioRecursos,
): CondicionesRecursos {
  const { recursos: r, economia } = estado;
  const conciencia = concienciaDe(estado);
  const suyo = de2010(estado);
  /** Lo que da pasar de un nivel a otro. */
  const pasa = (lista: readonly number[], antes: number, ahora: number | undefined): number =>
    ahora === undefined ? 0 : lista[ahora]! - lista[antes]!;
  let puntos = 0;
  for (const [que, n] of Object.entries(cambio.ritmo ?? {}) as [Mineral, NivelRitmo][]) {
    const antes = r.minas[que]?.ritmo ?? 2;
    const pesa = pesaMineral(estado, que);
    puntos +=
      pesa * pasa(R.popularidad, antes, n) +
      Math.min(1, 4 * pesa) *
        conciencia *
        config.minerales[que].sucio *
        0.8 *
        pasa(R.ecologistas, antes, n);
  }
  const bosque = normaHoy(estado, 'bosque');
  const vivenDelCampo = entre(
    economia.sectores.agricultura.valor / Math.max(1, economia.pib) / 0.12,
    0.1,
    1,
  );
  const grandes = entre(suyo.bosque.km2 / 40000, 0.15, 1);
  puntos +=
    grandes *
    (conciencia * pasa(B.popularidad, bosque, cambio.bosque) +
      0.6 * vivenDelCampo * pasa(B.campo, bosque, cambio.bosque));
  const pesca = normaHoy(estado, 'pesca');
  const viven = entre(
    (1e3 * suyo.pesca.captura * P.precio) / Math.max(1, economia.pib) / 0.006,
    0.15,
    1,
  );
  puntos +=
    viven * pasa(P.popularidad, pesca, cambio.pesca) +
    0.7 * conciencia * pasa(P.ecologistas, pesca, cambio.pesca);
  if (cambio.criaderos !== undefined) {
    puntos += 0.5 * viven * (cambio.criaderos - normaHoy(estado, 'criaderos'));
  }
  return {
    alAnio:
      costeDeNormas(estado, { bosque: cambio.bosque, criaderos: cambio.criaderos }) -
      costeDeNormas(estado),
    popularidad: decimas(puntos),
  };
}
function cambiar(
  partida: Partida,
  pais: string,
  estado: EstadoR,
  pedido: CambioRecursos,
  fecha: string,
): Acontecimiento | null {
  const cambio = cambioDeRecursos(estado, pedido);
  if (!cambio) return null;
  const { popularidad } = condicionesDeRecursos(estado, cambio);
  const antes = NORMAS_RECURSOS.map((k) => [k, normaHoy(estado, k)] as const);
  const ritmos = Object.entries(cambio.ritmo ?? {}) as [Mineral, NivelRitmo][];
  const primero = ritmos[0];
  const eraRitmo = primero ? (estado.recursos.minas[primero[0]]!.ritmo ?? 2) : 2;
  ponerCambio(estado, cambio);
  apuntarGastoRecursos(estado, preciosDelMundo(partida));
  const hecho = {
    ...Object.fromEntries(
      antes.filter(([k]) => cambio[k] !== undefined).map(([k, n]) => [k, [n, cambio[k]]]),
    ),
    ...(primero ? { que: primero[0], ritmo: [eraRitmo, primero[1]] } : {}),
  } as HechoRecursos;
  const tipo = primero ? 'recursos' : cambio.bosque !== undefined ? 'bosques' : 'pesca';
  return anotarDecision(partida, pais, tipo, { fecha, popularidad, recursos: hecho });
}

// ── Abrir y cerrar minas ──

export type ImpedimentoMina = 'sinReservas' | 'parada' | 'yaHay' | 'demasiadas' | 'poca';
const yacimiento = (estado: ConRecursos, que: Mineral, region: string) => {
  const k = zonasDe(estado).indexOf(region);
  return estado.recursos.minas[que]?.hay.find(([z]) => z === k);
};
/** Lo que sacaría al año una mina nueva: lo que hay tiene que durar unos años. */
export function sacariaUnaMina(
  estado: ConRecursos,
  que: Mineral,
  region: string,
  tamano: Tamano,
): number {
  const y = yacimiento(estado, que, region);
  if (!y) return 0;
  const cabe = y[2] / M.dura[tamano]! - y[1];
  const { precio } = config.minerales[que];
  const mundo = mundoEn2010()[que];
  // (Quien tiene poco de lo que hay en el mundo no hace minas enormes.)
  const suyas = suma(estado.recursos.minas[que]!.hay.map((z) => z[2])) / mundo.reservas;
  const parte = M.mundo[tamano]! * Math.min(1, M.conPoco + M.porParte * suyas);
  return Math.max(
    0,
    Math.min(cabe, (M.pib[tamano]! * estado.economia.pib) / precio, parte * mundo.saca),
  );
}
/** Por qué no se puede abrir una mina; null si se puede. */
export function impedimentoMina(
  estado: ConRecursos,
  que: Mineral,
  region: string,
  tamano: Tamano,
): ImpedimentoMina | null {
  const { obras = [], minas } = estado.recursos;
  const y = yacimiento(estado, que, region);
  if (!y || !(y[2] > 0)) return 'sinReservas';
  if (minas[que]!.ritmo === 0) return 'parada';
  if (obras.some((o) => o.que === que && o.region === region)) return 'yaHay';
  if (obras.length >= M.maximo) return 'demasiadas';
  const da = sacariaUnaMina(estado, que, region, tamano);
  return valeEn2010(que, da) < Math.max(2e6, 5e-6 * estado.economia.pib) || da < 0.03 * y[1]
    ? 'poca'
    : null;
}
export interface CondicionesMina {
  saca: number;
  /** Lo que vale al año, a los precios de hoy, y los años que durará lo que hay en la región. */
  vale: number;
  dura: number;
  /** Lo que paga el Estado, y lo que ponen las empresas. */
  coste: number;
  empresas: number;
  meses: number;
  /** Los puestos de trabajo que da en la región (parte de los que trabajan). */
  empleo: number;
  popularidad: number;
}
/** Lo que produce una región al año (dólares de 2010) y la parte de los habitantes que vive en ella. */
function regionDe(
  estado: ConRecursos,
  region: string,
): { pib: number; parte: number; paro: number } {
  const { territorio, economia } = estado;
  const parte = partesDe(estado)[zonasDe(estado).indexOf(region)] ?? 1;
  const renta = territorio?.regiones[region]?.renta ?? 1;
  const paro = territorio
    ? (paroPorRegion({ territorio, economia })[region] ?? economia.paro)
    : economia.paro;
  return { pib: Math.max(1, economia.pib * parte * renta), parte, paro };
}
export function condicionesDeMina(
  estado: ConRecursos,
  que: Mineral,
  region: string,
  tamano: Tamano,
  precios: Precios = {},
): CondicionesMina {
  const y = yacimiento(estado, que, region) ?? [0, 0, 0];
  const saca = Number(sacariaUnaMina(estado, que, region, tamano).toPrecision(3)) || 0;
  const vale = valeEn2010(que, saca);
  const total = vale * M.coste * cuestaAqui(estado);
  const { pib, parte, paro } = regionDe(estado, region);
  const empleo = Math.min(0.2, (config.efectos.empleo * vale) / pib);
  const { sucio } = config.minerales[que];
  const popularidad =
    M.gusta * Math.sqrt(parte) * entre(empleo / 0.02, 0, 1) * entre(paro / 0.09, 0.4, 1.6) -
    M.enfada *
      concienciaDe(estado) *
      sucio *
      [0.5, 0.8, 1.2][tamano]! *
      (0.3 + 0.7 * Math.sqrt(parte));
  return {
    saca,
    vale: Math.round(vale * (precios[que] ?? 1) * estado.economia.nivelPrecios),
    dura: Math.round(y[2] / Math.max(1e-9, y[1] + saca)),
    coste: Math.round(total * M.estado),
    empresas: Math.round(total * (1 - M.estado)),
    meses: M.meses[tamano]!,
    empleo,
    popularidad: decimas(popularidad),
  };
}
function abrir(
  partida: Partida,
  pais: string,
  estado: EstadoR,
  { que, region, tamano }: { que: Mineral; region: string; tamano: Tamano },
  fecha: string,
): Acontecimiento | null {
  if (![0, 1, 2].includes(tamano) || impedimentoMina(estado, que, region, tamano)) return null;
  const c = condicionesDeMina(estado, que, region, tamano);
  const { recursos: r } = estado;
  r.contador = (r.contador ?? 0) + 1;
  (r.obras ??= []).push({
    id: `m${r.contador}`,
    que,
    region,
    saca: c.saca,
    desde: fecha,
    meses: c.meses,
    quedan: c.meses,
    coste: c.coste,
  });
  apuntarGastoRecursos(estado, preciosDelMundo(partida));
  return anotarDecision(partida, pais, 'mina', {
    fecha,
    popularidad: c.popularidad,
    coste: c.coste,
    recursos: { que, region, saca: c.saca, meses: c.meses },
    ...enRegion(region),
  });
}
const enRegion = (region: string): { territorio?: { region: string } } =>
  region ? { territorio: { region } } : {};

export interface CondicionesCierre {
  /** Lo que se deja de sacar, lo que cuesta limpiarlo y los empleos que pierde la región. */
  saca: number;
  coste: number;
  empleo: number;
  popularidad: number;
}
/** Cerrar las minas de una región: se pierde el empleo y hay que limpiar; lo que queda bajo tierra no se pierde. */
export function condicionesDeCierre(
  estado: ConRecursos,
  que: Mineral,
  region: string,
): CondicionesCierre {
  const saca = yacimiento(estado, que, region)?.[1] ?? 0;
  const vale = valeEn2010(que, saca);
  const { pib, parte, paro } = regionDe(estado, region);
  const empleo = Math.min(0.2, (config.efectos.empleo * vale) / pib);
  const popularidad =
    -1.3 * M.gusta * Math.sqrt(parte) * entre(empleo / 0.02, 0, 1) * entre(paro / 0.09, 0.6, 1.6) +
    0.5 *
      M.enfada *
      concienciaDe(estado) *
      config.minerales[que].sucio *
      entre(vale / estado.economia.pib / 0.002, 0, 1);
  return {
    saca,
    coste: Math.round(vale * M.limpiar * cuestaAqui(estado)),
    empleo,
    popularidad: decimas(popularidad),
  };
}
function cerrar(
  partida: Partida,
  pais: string,
  estado: EstadoR,
  { que, region }: { que: Mineral; region: string },
  fecha: string,
): Acontecimiento | null {
  const y = yacimiento(estado, que, region);
  if (!y || !(y[1] > 0)) return null;
  const c = condicionesDeCierre(estado, que, region);
  y[1] = 0;
  const m = estado.recursos.minas[que]!;
  m.saca = Number((suma(m.hay.map((z) => z[1])) * (m.va ?? R.veces[m.ritmo ?? 2]!)).toPrecision(5));
  estado.tesoreria -= c.coste;
  notarRecursos(estado);
  apuntarGastoRecursos(estado, preciosDelMundo(partida));
  return anotarDecision(partida, pais, 'minaCerrada', {
    fecha,
    popularidad: c.popularidad,
    coste: c.coste,
    recursos: { que, region, saca: c.saca },
    ...enRegion(region),
  });
}
/** Deja una mina en obras o una búsqueda: lo que ya se ha pagado se pierde. */
function dejar(
  partida: Partida,
  pais: string,
  estado: EstadoR,
  id: string,
  fecha: string,
): Acontecimiento | null {
  const { recursos: r } = estado;
  const obra = r.obras?.find((o) => o.id === id);
  const busca = r.buscan?.find((b) => b.id === id);
  const cual = obra ?? busca;
  if (!cual) return null;
  if (obra) {
    r.obras = r.obras!.filter((o) => o !== obra);
    if (r.obras.length === 0) delete r.obras;
  } else {
    r.buscan = r.buscan!.filter((b) => b !== busca);
    if (r.buscan.length === 0) delete r.buscan;
  }
  apuntarGastoRecursos(estado, preciosDelMundo(partida));
  const { que, region } = cual;
  return anotarDecision(partida, pais, obra ? 'minaCerrada' : 'busquedaNada', {
    fecha,
    popularidad: obra
      ? decimas(
          0.4 * concienciaDe(estado) * (1 + (obra.protestas ?? 0)) -
            condicionesDeCierre(estado, que, region).empleo * 10 -
            0.5,
        )
      : 0,
    recursos: { que, region, saca: 0 },
    ...enRegion(region),
  });
}

// ── Buscar yacimientos ──

export type ImpedimentoBusca = 'yaSeBusca' | 'demasiadas' | 'sinRegion';
export function impedimentoBusca(
  estado: ConRecursos,
  que: Mineral,
  region: string,
): ImpedimentoBusca | null {
  const { buscan = [] } = estado.recursos;
  if (!zonasDe(estado).includes(region)) return 'sinRegion';
  if (buscan.some((b) => b.que === que && b.region === region)) return 'yaSeBusca';
  return buscan.length >= X.maximo ? 'demasiadas' : null;
}
export interface CondicionesBusca {
  coste: number;
  meses: number;
  /** La posibilidad de encontrar algo según los geólogos (0 a 1), y lo que se suele encontrar. */
  posible: number;
  normal: number;
}
const claveDe = (que: Mineral, region: string): string => `${que}:${region}`;
export function condicionesDeBusca(
  estado: ConRecursos,
  que: Mineral,
  region: string,
  gasto: Tamano,
): CondicionesBusca {
  const { minas, buscado = {} } = estado.recursos;
  const [aqui, enElPais, nada] = X.hay as [number, number, number];
  const conoce = yacimiento(estado, que, region) ? aqui : minas[que] ? enElPais : nada;
  const veces = buscado[claveDe(que, region)] ?? 0;
  const mundo = mundoEn2010()[que];
  const { anios, mundo: parte, veces: mas } = X.tamano;
  return {
    coste: Math.round(1e6 * X.coste[gasto]! * cuestaAqui(estado)),
    meses: X.meses[gasto]!,
    posible: conoce * X.acierta[gasto]! * X.cansa ** veces,
    normal: Math.max(anios * (minas[que]?.saca ?? 0), parte * mundo.reservas) * mas[gasto]!,
  };
}
function buscar(
  partida: Partida,
  pais: string,
  estado: EstadoR,
  { que, region, gasto }: { que: Mineral; region: string; gasto: Tamano },
  fecha: string,
): Acontecimiento | null {
  if (!MINERALES.includes(que) || ![0, 1, 2].includes(gasto)) return null;
  if (impedimentoBusca(estado, que, region)) return null;
  const { recursos: r } = estado;
  const { coste, meses } = condicionesDeBusca(estado, que, region, gasto);
  r.contador = (r.contador ?? 0) + 1;
  (r.buscan ??= []).push({
    id: `b${r.contador}`,
    que,
    region,
    gasto,
    desde: fecha,
    meses,
    quedan: meses,
    coste,
  });
  apuntarGastoRecursos(estado, preciosDelMundo(partida));
  return anotarDecision(partida, pais, 'busqueda', {
    fecha,
    popularidad: 0,
    coste,
    recursos: { que, region, meses },
    ...enRegion(region),
  });
}
/** Acaba una búsqueda: se encuentra algo o nada. Cada sitio tiene su suerte, siempre la misma en una partida. */
function acabaLaBusqueda(
  partida: Partida,
  estado: EstadoR,
  { que, region, gasto }: { que: Mineral; region: string; gasto: Tamano },
  azar: Azar,
): HechoRecursos | null {
  const { recursos: r } = estado;
  const { posible, normal } = condicionesDeBusca(estado, que, region, gasto);
  const clave = claveDe(que, region);
  const suerte = 0.5 + ((semilla(`${clave}${partida.semilla}`) % 1000) / 1000) * 1;
  r.buscado = { ...r.buscado, [clave]: (r.buscado?.[clave] ?? 0) + 1 };
  if (!azar.probabilidad(entre(posible * suerte, 0, 0.95))) return null;
  // (Casi siempre es poco; de vez en cuando, muchísimo.)
  const veces = 0.35 + 0.9 * azar.siguiente() + (azar.probabilidad(0.12) ? 3.5 : 0);
  const hallado = Number((normal * veces).toPrecision(3));
  ponerYacimiento(r, que, zonasDe(estado).indexOf(region), hallado);
  return { que, region, hallado, grande: veces >= X.enorme ? 2 : veces >= 0.8 ? 1 : 0 };
}

/** Decide sobre los recursos naturales de un país; null si no cambia nada. */
export function decidirRecursos(
  partida: Partida,
  pais: string,
  accion: AccionRecursos,
  fecha = partida.fecha,
): Acontecimiento | null {
  const estado = partida.paises[pais];
  if (!completo(estado)) return null;
  if ('cambio' in accion) return cambiar(partida, pais, estado, accion.cambio, fecha);
  if ('mina' in accion) return abrir(partida, pais, estado, accion.mina, fecha);
  if ('busca' in accion) return buscar(partida, pais, estado, accion.busca, fecha);
  if ('cierra' in accion) return cerrar(partida, pais, estado, accion.cierra, fecha);
  if (esDeExplotacion(accion)) return decidirExplotacion(partida, pais, accion, fecha);
  return dejar(partida, pais, estado, accion.deja, fecha);
}

// ── Lo que se prevé ──

export interface PrevisionRecursos {
  /** Lo que valen los minerales de un año (dólares de hoy) y lo que se saca de cada uno. */
  minas: number;
  saca: Partial<Record<Mineral, number>>;
  /** Los años que quedan de cada mineral. */
  anios: Partial<Record<Mineral, number>>;
  /** Los bosques, la madera, los peces, lo que se pesca, los criaderos y la tierra frente a 2010. */
  bosque: number;
  madera: number;
  peces: number;
  captura: number;
  cria: number;
  tierra: number;
  /** El empleo que dan de más o de menos (parte de los que trabajan) y los puntos de medio ambiente. */
  empleo: number;
  ambiente: number;
  gasto: number;
}
export function fotoDeRecursos(estado: ConRecursos, precios: Precios = {}): PrevisionRecursos {
  const { recursos: r, economia } = estado;
  const suyos = mineralesDe(estado);
  return {
    minas: Math.round(valorDeMinas(estado, precios) * economia.nivelPrecios),
    saca: Object.fromEntries(suyos.map((que) => [que, r.minas[que]!.saca])),
    anios: Object.fromEntries(suyos.map((que) => [que, aniosQueQuedan(r.minas[que]!)])),
    bosque: r.bosque.hay,
    madera: r.bosque.madera,
    peces: r.pesca.peces / Math.max(0.01, de2010(estado).pesca.peces),
    captura: r.pesca.captura,
    cria: r.pesca.cria,
    tierra: r.tierra,
    empleo: r.puesto[2],
    ambiente: ambienteDeRecursos(estado),
    gasto: r.gasto ?? 0,
  };
}
/** Cómo estarán dentro de unos años si se cambia algo y lo demás sigue igual. */
export function preverRecursos(
  estado: ConRecursos,
  cambio: CambioRecursos | null,
  anios: readonly number[],
  precios: Precios = {},
  empuje: Empuje = {},
): PrevisionRecursos[] {
  const copia = structuredClone({
    economia: estado.economia,
    presupuesto: estado.presupuesto,
    demografia: estado.demografia,
    territorio: estado.territorio,
    infraestructuras: estado.infraestructuras,
    recursos: estado.recursos,
  }) as unknown as ConRecursos;
  const valido = cambio && cambioDeRecursos(copia, cambio);
  if (valido) ponerCambio(copia, valido);
  const salida: PrevisionRecursos[] = [];
  let mes = 0;
  for (const anio of anios) {
    for (; mes < 12 * anio; mes++) mesDeRecursos(copia, null, precios, empuje);
    salida.push(fotoDeRecursos(copia, precios));
  }
  return salida;
}

// ── Cada mes ──

/** Sistema del motor: cada mes, las minas, los bosques y la pesca de cada país. */
export const sistemaRecursos: Sistema = (pasos, partida, azar) => {
  for (const { ritmo, fecha } of pasos) {
    if (ritmo !== 'mensual') continue;
    mesDelMercado(partida, azar);
    for (const [id, estado] of Object.entries(partida.paises)) {
      if (!completo(estado)) continue;
      const esDelJugador = id === partida.jugador.paisId;
      const { minerales } = partida;
      mesDeExplotacion(partida, id, estado, fecha);
      const mes = mesDeRecursos(estado, azar, minerales?.precio, empujeDe(estado, id, minerales));
      if (minerales) notarPrecios(estado, id, minerales, partida.combustibles?.precio);
      const zonas = zonasDe(estado);
      const partes = partesDe(estado);
      const contar = (
        tipo: TipoDecision,
        popularidad: number,
        recursos: HechoRecursos,
        importante: boolean,
      ): void => {
        const hecho = anotarDecision(partida, id, tipo, {
          fecha,
          popularidad: decimas(popularidad),
          recursos,
          ...enRegion(recursos.region ?? ''),
        });
        if (esDelJugador) avisar(partida, hecho, importante);
      };
      for (const { que, region, saca } of mes.abren) {
        const gusta = 1.5 * Math.sqrt(partes[zonas.indexOf(region)] ?? 0);
        // (De los demás países ya se contó que se iba a abrir.)
        if (esDelJugador) contar('minaLista', gusta, { que, region, saca }, false);
        else estado.popularidad = entre(estado.popularidad + gusta, 0, 100);
      }
      for (const { que, k, valia } of mes.agotadas) {
        const region = zonas[k]!;
        const pesa = valia / regionDe(estado, region).pib;
        // (De las pequeñas no se entera casi nadie.)
        if (pesa < (esDelJugador ? 0.0015 : 0.02)) continue;
        contar(
          'minaAgotada',
          -entre(40 * pesa, 0.1, 2.5) * Math.sqrt(partes[k]!),
          { que, region },
          pesa > 0.01,
        );
      }
      for (const { que, region } of mes.protestas) {
        if (esDelJugador) {
          contar('protestaMina', -0.7, { que, region, meses: M.retrasa }, false);
        } else estado.popularidad = entre(estado.popularidad - 0.7, 0, 100);
      }
      for (const { que, k } of mes.accidentes) {
        if (esDelJugador) contar('accidenteMina', -1.2, { que, region: zonas[k]! }, true);
        else estado.popularidad = entre(estado.popularidad - 1.2, 0, 100);
      }
      for (const b of mes.acaban) {
        const hallazgo = acabaLaBusqueda(partida, estado, b, azar);
        if (hallazgo && (esDelJugador || hallazgo.grande! > 0)) {
          contar('yacimientoNuevo', 0.4 * hallazgo.grande!, hallazgo, true);
        } else if (!hallazgo && esDelJugador) {
          contar('busquedaNada', 0, { que: b.que, region: b.region }, false);
        }
      }
      if (mes.peces) avisarDeLosPeces(estado, mes.peces, contar);
      if (!esDelJugador) {
        comoIa(partida, id, estado, fecha, azar);
        if (fecha.slice(5, 7) === '01') explotacionDeLaIa(partida, id, estado, fecha, azar);
      }
    }
    avisarDelMercado(partida, fecha);
  }
};
function avisarDeLosPeces(
  estado: EstadoR,
  que: 'agotada' | 'vuelven',
  contar: (t: TipoDecision, p: number, r: HechoRecursos, i: boolean) => void,
): void {
  const { pesca } = de2010(estado);
  const pesa = (1e3 * pesca.captura * P.precio) / Math.max(1, estado.economia.pib);
  if (pesa < 5e-5) return;
  const k = pesca.partes.indexOf(Math.max(...pesca.partes));
  const region = zonasDe(estado)[k] ?? '';
  if (que === 'agotada') contar('pescaAgotada', -entre(150 * pesa, 0.3, 2.5), { region }, true);
  else contar('pescaVuelve', entre(60 * pesa, 0.1, 1), { region }, false);
}

// ── Qué hacen los demás países ──

function comoIa(partida: Partida, pais: string, estado: EstadoR, fecha: string, azar: Azar): void {
  const { recursos: r, economia, presupuesto, mercado } = estado;
  const saldo =
    (totalIngresos(presupuesto) - totalGastos(presupuesto)) / Math.max(1, pibNominal(economia));
  const pobre = saldo < -0.06 || !!mercado?.quiebra || tutelado(mercado);
  const conciencia = concienciaDe(estado);
  const alMes = (n: number): boolean => azar.probabilidad(n / 12);
  const zonas = zonasDe(estado);
  const hay = mineralesDe(estado);
  const caro = Math.max(0, ...hay.map((que) => partida.minerales?.lento[que] ?? 1));
  const abren = I.mina * (conciencia > 0.8 ? 0.4 : 1) * entre(caro / 1.5, 1, 2.5);
  if (hay.length > 0 && alMes(abren) && !mercado?.quiebra) {
    // Donde más queda por sacar. (Los países ricos casi nunca abren las que más ensucian.)
    const tamano = azar.elegir([0, 0, 1, 1, 2] as const);
    const sitios = hay.flatMap((que) =>
      conciencia > 0.7 && config.minerales[que].sucio > 1.5 && !azar.probabilidad(I.yerra)
        ? []
        : r.minas[que]!.hay.map(([k]) => {
            const region = zonas[k]!;
            const da = impedimentoMina(estado, que, region, tamano)
              ? 0
              : valeEn2010(que, sacariaUnaMina(estado, que, region, tamano));
            // (Se busca lo que está caro.)
            const precio = partida.minerales?.lento[que] ?? 1;
            return { que, region, tamano, da: da * precio ** 1.5 * (0.3 + azar.siguiente()) };
          }),
    );
    const mejor = sitios.sort((a, b) => b.da - a.da)[0];
    if (mejor && mejor.da > 0) abrir(partida, pais, estado, mejor, fecha);
  }
  if (hay.length > 0 && !pobre && alMes(I.busca)) {
    // Lo que se está acabando, o lo que más vale.
    const pesan = [...hay].sort(
      (a, b) =>
        valeEn2010(b, r.minas[b]!.saca) / Math.max(5, aniosQueQuedan(r.minas[b]!)) -
        valeEn2010(a, r.minas[a]!.saca) / Math.max(5, aniosQueQuedan(r.minas[a]!)),
    );
    const que = pesan[0]!;
    const [k] = azar.elegir(r.minas[que]!.hay);
    buscar(partida, pais, estado, { que, region: zonas[k]!, gasto: azar.elegir([0, 1, 2]) }, fecha);
  }
  if (hay.length > 0 && alMes(I.ritmo)) {
    const que = [...hay].sort(
      (a, b) => valeEn2010(b, r.minas[b]!.saca) - valeEn2010(a, r.minas[a]!.saca),
    )[0]!;
    const quedan = aniosQueQuedan(r.minas[que]!);
    // (Con prisa por ingresar, se fuerza; alguno se equivoca y lo fuerza cuando ya queda poco.)
    const forzar = pobre && (quedan > 15 || azar.probabilidad(I.yerra));
    const nivel: NivelRitmo = forzar ? 3 : quedan < 8 && conciencia > 0.5 ? 1 : 2;
    cambiar(partida, pais, estado, { ritmo: { [que]: nivel } }, fecha);
  }
  if (alMes(I.bosque) && hayPara(estado, 'bosque')) {
    const pierden = de2010(estado).bosque.cambia < -0.2 || r.bosque.hay < 0.95;
    const yerra = azar.probabilidad(I.yerra * (1.3 - Math.min(1, conciencia)));
    const bosque: NivelBosque = yerra
      ? azar.elegir([3, 4] as const)
      : pobre
        ? 2
        : pierden
          ? azar.elegir([0, 1, 2] as const)
          : 2;
    cambiar(partida, pais, estado, { bosque }, fecha);
  }
  if (alMes(I.pesca) && hayPara(estado, 'pesca')) {
    const { peces } = r.pesca;
    const yerra = azar.probabilidad(I.yerra);
    const pesca: NivelPesca = yerra ? 3 : peces < 0.2 ? 0 : peces < 0.35 ? 1 : 2;
    const criaderos = (
      !pobre && azar.probabilidad(0.3) ? 1 : normaHoy(estado, 'criaderos')
    ) as NivelCriaderos;
    cambiar(partida, pais, estado, { pesca, criaderos }, fecha);
  }
}
/** Los meses que faltan para una fecha señalada de una obra o de una búsqueda. */
export const cuandoAcaba = (desde: string, meses: number): string => sumarMeses(desde, meses);
