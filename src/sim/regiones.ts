/**
 * La población de cada región (Fase 36): cuántos viven en ella, su renta frente a la media del país y la
 * parte que vive en ciudades. Cada mes:
 *
 * - **Se reparte lo que cambia el país:** los nacimientos y las muertes, según los habitantes; los que
 *   llegan de otros países van más a las regiones con más renta.
 * - **La gente se mueve de región:** hacia las que tienen más renta y más ciudad, hasta que se llenan. La
 *   suma de las regiones es siempre la población del país.
 * - **Las ciudades crecen,** más deprisa cuanto más crece la economía.
 *
 * Se decide sobre ello con el reparto de la inversión pública y con planes para una región (decisiones del
 * jugador, 25/12/2026). Lo que cambia el territorio mueve la cohesión, y con ella la popularidad. Motor
 * puro, sin interfaz; los parámetros, en config/regiones.json.
 */
import type { Azar } from './azar';
import config from './config/regiones.json';
import inicio from './config/regiones-iniciales.json';
import { habitantes } from './demografia';
import { cambiarEmpleo, crecimientoInteranual, golpear, pibNominal } from './economia';
import { sumarMeses } from './efectos';
import type { EstadoPais, Partida } from './partida';
import { saldo } from './presupuesto';

const M = config.mueve;
const V = config.inversion;
const L = config.planes;
const C = config.cohesion;

export interface Region {
  /** Habitantes. */
  hab: number;
  /** Renta por habitante frente a la media del país (1 = la media). */
  renta: number;
  /** La parte que vive en ciudades. */
  urb: number;
}

export const TAMANOS_PLAN = ['pequeno', 'mediano', 'grande'] as const;
export type TamanoPlan = (typeof TAMANOS_PLAN)[number];

export interface PlanRegional {
  region: string;
  tamano: TamanoPlan;
  desde: string;
  hasta: string;
  /** Lo que ha costado hasta ahora (dólares). */
  gastado: number;
  /** Cómo estaba la región al empezar. */
  de: { hab: number; renta: number };
}

export interface Territorio {
  /** Las regiones, por su identificador («ESP-andalucia»). */
  regiones: Record<string, Region>;
  /** El reparto de la inversión de ahora y al que se va (−1, las grandes ciudades; 1, las regiones pobres). */
  reparto: number;
  objetivo: number;
  planes: PlanRegional[];
  /** De 0 a 100; 50, lo normal. */
  cohesion: number;
  /** Los que han cambiado de región, al año. */
  semueven: number;
  /** Lo que atrae cada región por sus servicios, frente a 2010, y los empleos que dan sus obras. */
  servicios?: Record<string, number>;
  /** Lo que atrae cada región por el alquiler, frente a las demás (src/sim/vivienda.ts). */
  casas?: Record<string, number>;
  obras?: Record<string, number>;
  /** El empleo que dan (o quitan) las minas, los bosques y la pesca frente a 2010 (src/sim/recursos.ts). */
  recursos?: Record<string, number>;
  /** Y el que dan los planes industriales, o quitan las fábricas que cierran (src/sim/industria.ts). */
  industria?: Record<string, number>;
  /** Cómo estaba todo al empezar. */
  base: { brecha: number; pierden: number };
}

export type EstadoConTerritorio = EstadoPais & {
  territorio: Territorio;
  demografia: NonNullable<EstadoPais['demografia']>;
  economia: NonNullable<EstadoPais['economia']>;
  presupuesto: NonNullable<EstadoPais['presupuesto']>;
};
export const conTerritorio = (estado: EstadoPais | undefined): estado is EstadoConTerritorio =>
  Boolean(estado?.territorio && estado.demografia && estado.economia && estado.presupuesto);

const entre = (n: number, a: number, b: number): number => Math.min(b, Math.max(a, n));
const redondo = (n: number): number => Math.round(n * 1e6) / 1e6;

// ── Al empezar ──

type Inicial = [id: string, nombre: string, hab: number, renta: number, urb: number];
const INICIALES = inicio.paises as unknown as Record<string, Inicial[]>;
const NOMBRES = new Map(
  Object.entries(INICIALES).flatMap(([pais, suyas]) =>
    suyas.map(([id, nombre]): [string, string] => [`${pais}-${id}`, nombre]),
  ),
);
export const nombreRegion = (id: string): string => NOMBRES.get(id) ?? id;

/** Las regiones de un país en 2010, por su identificador (vacío: el país no tiene regiones). */
export const regionesIniciales = (pais: string): Record<string, Region> =>
  Object.fromEntries(
    (INICIALES[pais] ?? []).map(([id, , hab, renta, urb]) => [
      `${pais}-${id}`,
      { hab, renta, urb },
    ]),
  );

/** Los habitantes de cada región de un país en 2010 (vacío: el país no tiene regiones). */
export const regionesEn2010 = (pais: string): Record<string, number> =>
  Object.fromEntries((INICIALES[pais] ?? []).map(([id, , hab]) => [`${pais}-${id}`, hab]));

/** La distancia media entre la renta de las regiones y la del país (en logaritmos). */
export function brechaDe(regiones: Readonly<Record<string, Region>>): number {
  let suma = 0;
  let total = 0;
  for (const { hab, renta } of Object.values(regiones)) {
    suma += hab * Math.abs(Math.log(renta));
    total += hab;
  }
  return total > 0 ? suma / total : 0;
}

/** Pone las regiones de un país: las de 2010, con los habitantes que tenga ahora. */
export function estrenarTerritorio(pais: string, estado: EstadoPais): void {
  const suyas = INICIALES[pais];
  if (!suyas || !estado.demografia || !estado.economia || estado.territorio) return;
  const total = suyas.reduce((t, [, , hab]) => t + hab, 0);
  const ahora = habitantes(estado.demografia);
  const media = suyas.reduce((t, [, , hab, renta]) => t + hab * renta, 0) / total;
  const regiones = Object.fromEntries(
    suyas.map(([id, , hab, renta, urb]) => [
      `${pais}-${id}`,
      { hab: Math.round((hab * ahora) / total), renta: redondo(renta / media), urb },
    ]),
  );
  estado.territorio = {
    regiones,
    reparto: 0,
    objetivo: 0,
    planes: [],
    cohesion: 50,
    semueven: 0,
    base: { brecha: brechaDe(regiones), pierden: 0 },
  };
  const flujos = movimientos(estado as EstadoConTerritorio);
  estado.territorio.base.pierden = parteQuePierden(regiones, flujos);
  estado.territorio.semueven = seMueven(flujos);
}

/** Pone las regiones a los países que no las tienen (al empezar, o al cargar una partida anterior a la v0.37.0). */
export function ponerRegiones(partida: Pick<Partida, 'paises'>): void {
  for (const [id, estado] of Object.entries(partida.paises)) estrenarTerritorio(id, estado);
}

// ── Quién se mueve ──

/** La parte de la población del país que vive en ciudades. */
export function parteUrbana({ regiones }: Pick<Territorio, 'regiones'>): number {
  let urbanos = 0;
  let total = 0;
  for (const { hab, urb } of Object.values(regiones)) {
    urbanos += hab * urb;
    total += hab;
  }
  return total > 0 ? urbanos / total : 0;
}

/** Lo que atrae la renta: una región riquísima no atrae mucho más que una muy rica. */
const tira = (renta: number): number => M.saturaRenta * Math.tanh(Math.log(renta) / M.saturaRenta);

/** Los que ganan (o pierden) cada región al año con el resto del país. Suman cero. */
export function movimientos(estado: EstadoConTerritorio): Record<string, number> {
  const { territorio, demografia, economia } = estado;
  const { regiones, planes, reparto } = territorio;
  const pais = Object.keys(regiones)[0]?.slice(0, 3) ?? '';
  const de2010 = regionesEn2010(pais);
  const ids = Object.keys(regiones);
  const total = ids.reduce((t, id) => t + regiones[id]!.hab, 0);
  const total2010 = ids.reduce((t, id) => t + (de2010[id] ?? 0), 0);
  if (ids.length < 2 || total <= 0) return {};
  const urbana = parteUrbana(territorio);
  const crece = total2010 > 0 ? habitantes(demografia) / total2010 : 1;
  const atrae = ids.map((id) => {
    const { hab, renta, urb } = regiones[id]!;
    const plan = planes.find(({ region }) => region === id);
    const mas = de2010[id] ? hab / de2010[id]! / crece : 1;
    return (
      M.renta * tira(renta) * (1 - M.inversion * reparto) +
      // (En los países con mucho campo, las ciudades tiran más.)
      M.ciudades * (urb - urbana) * (1 - urbana) +
      (plan ? (M.plan * L.tamanos[plan.tamano].gasto) / L.tamanos.grande.gasto : 0) +
      // (Mejores hospitales y colegios que en 2010, frente a las demás: src/sim/infraestructuras.ts.)
      M.servicios * (territorio.servicios?.[id] ?? 0) +
      (territorio.casas?.[id] ?? 0) +
      M.recursos * ((territorio.recursos?.[id] ?? 0) + (territorio.industria?.[id] ?? 0)) -
      M.llena * Math.log(Math.max(0.2, mas))
    );
  });
  const media = ids.reduce((t, id, i) => t + regiones[id]!.hab * atrae[i]!, 0) / total;
  const ritmo = M.ritmo[economia.nivelRenta];
  const bruto = ids.map((id, i) => {
    const parte = entre(ritmo * (atrae[i]! - media), -M.maximo, M.maximo);
    return parte * regiones[id]!.hab;
  });
  // (Los límites pueden descuadrarlo: los que llegan son los que se van.)
  const ganan = bruto.reduce((t, n) => t + Math.max(0, n), 0);
  const pierden = -bruto.reduce((t, n) => t + Math.min(0, n), 0);
  const mueven = Math.min(ganan, pierden);
  return Object.fromEntries(
    ids.map((id, i) => {
      const n = bruto[i]!;
      const lado = n > 0 ? ganan : pierden;
      return [id, lado > 0 ? (n * mueven) / lado : 0];
    }),
  );
}

/** Cuánta gente cambia de región al año. */
const seMueven = (flujos: Readonly<Record<string, number>>): number =>
  Math.round(Object.values(flujos).reduce((t, n) => t + Math.max(0, n), 0));

/** Lo que pierden al año las regiones que pierden gente, frente a todo el país. */
function parteQuePierden(
  regiones: Readonly<Record<string, Region>>,
  flujos: Readonly<Record<string, number>>,
): number {
  const total = Object.values(regiones).reduce((t, { hab }) => t + hab, 0);
  return total > 0 ? seMueven(flujos) / total : 0;
}

/** De dónde a dónde va la gente (los mayores movimientos), al año. */
export function flujosEntreRegiones(
  estado: EstadoConTerritorio,
  cuantos = 12,
): { de: string; a: string; personas: number }[] {
  const flujos = Object.entries(movimientos(estado));
  const llegan = flujos.filter(([, n]) => n > 0);
  const total = llegan.reduce((t, [, n]) => t + n, 0);
  if (total <= 0) return [];
  return flujos
    .filter(([, n]) => n < 0)
    .flatMap(([de, pierde]) =>
      llegan.map(([a, gana]) => ({ de, a, personas: Math.round((-pierde * gana) / total) })),
    )
    .filter(({ personas }) => personas > 0)
    .sort((x, y) => y.personas - x.personas)
    .slice(0, cuantos);
}

// ── Lo que se ve de cada región ──

/** El paro de cada región: más cuanto menor es su renta. La media es la del país. */
export function paroPorRegion({
  territorio,
  economia,
}: Pick<EstadoConTerritorio, 'territorio' | 'economia'>): Record<string, number> {
  const { renta: e, limites } = config.paro;
  const suyas = Object.entries(territorio.regiones);
  const bruto = suyas.map(([, r]) => entre(Math.pow(r.renta, -e), limites[0]!, limites[1]!));
  const total = suyas.reduce((t, [, { hab }]) => t + hab, 0);
  const media = suyas.reduce((t, [, { hab }], i) => t + hab * bruto[i]!, 0) / Math.max(1, total);
  // (Donde hay obras o abre una mina, hay menos paro; el del país ya lo cuenta.)
  const dan = (id: string): number =>
    (territorio.obras?.[id] ?? 0) +
    (territorio.recursos?.[id] ?? 0) +
    (territorio.industria?.[id] ?? 0);
  const reparte = suyas.reduce((t, [id, { hab }]) => t + hab * dan(id), 0) / Math.max(1, total);
  return Object.fromEntries(
    suyas.map(([id], i) => [
      id,
      entre((economia.paro * bruto[i]!) / (media || 1) - dan(id) + reparte, 0.002, 0.9),
    ]),
  );
}

/** Lo que produce una región al año, en dólares del momento. */
export function pibDeRegion(estado: EstadoConTerritorio, id: string): number {
  const { regiones } = estado.territorio;
  const total = Object.values(regiones).reduce((t, { hab }) => t + hab, 0);
  const { hab, renta } = regiones[id]!;
  return total > 0 ? (pibNominal(estado.economia) * hab * renta) / total : 0;
}

/** Lo que cambia la población de una región en un año, con lo de ahora (tanto por uno). */
export function creceAlAnio(estado: EstadoConTerritorio): Record<string, number> {
  const flujos = movimientos(estado);
  const reparte = loQueCambiaElPais(estado);
  return Object.fromEntries(
    Object.entries(estado.territorio.regiones).map(([id, { hab }]) => [
      id,
      hab > 0 ? ((flujos[id] ?? 0) + (reparte[id] ?? 0)) / hab : 0,
    ]),
  );
}

/** Los nacimientos, las muertes y la migración exterior de un año, por regiones. */
function loQueCambiaElPais({
  territorio,
  demografia,
}: EstadoConTerritorio): Record<string, number> {
  const { nacimientos, muertes, llegadas, salidas } = demografia.alAnio;
  return repartir(territorio.regiones, nacimientos - muertes, llegadas - salidas);
}

/** Reparte lo que nace y muere según los habitantes, y lo que llega de fuera, más a las regiones ricas. */
function repartir(
  regiones: Readonly<Record<string, Region>>,
  natural: number,
  deFuera: number,
): Record<string, number> {
  const suyas = Object.entries(regiones);
  const total = suyas.reduce((t, [, { hab }]) => t + hab, 0) || 1;
  const pesos = suyas.map(([, { hab, renta }]) => hab * Math.pow(renta, M.extranjeros));
  const suma = pesos.reduce((a, b) => a + b, 0) || 1;
  return Object.fromEntries(
    suyas.map(([id, { hab }], i) => [id, (natural * hab) / total + (deFuera * pesos[i]!) / suma]),
  );
}

// ── Los planes ──

/** La parte del dinero de un plan que se nota: según funcione la administración territorial. */
export function loQueSeAprovecha({ presupuesto }: Pick<EstadoPais, 'presupuesto'>): number {
  const [min, max] = L.aprovecha as [number, number];
  const calidad = presupuesto?.servicios?.calidad.territorial ?? 50;
  return min + ((max - min) * calidad) / 100;
}

/** Lo que cuesta al año un plan. */
export const costeDelPlan = (
  estado: EstadoConTerritorio,
  region: string,
  tamano: TamanoPlan,
): number => L.tamanos[tamano].gasto * pibDeRegion(estado, region);

/** Lo que cuestan al año todos los planes en marcha. */
export const costeDeLosPlanes = (estado: EstadoConTerritorio): number =>
  estado.territorio.planes.reduce(
    (t, { region, tamano }) => t + costeDelPlan(estado, region, tamano),
    0,
  );

/** Los puntos de popularidad de aprobar un plan: gusta en su región y se critica en las demás. */
export function gustoDelPlan(
  { territorio }: Pick<EstadoConTerritorio, 'territorio'>,
  region: string,
  tamano: TamanoPlan,
): number {
  const total = Object.values(territorio.regiones).reduce((t, { hab }) => t + hab, 0);
  const suya = territorio.regiones[region]!;
  const parte = suya.hab / Math.max(1, total);
  // (Se critica más si la región ya es de las que más renta tienen.)
  const rica = entre(suya.renta, 0.6, 1.8);
  return Math.round(10 * (L.gusta[tamano] * parte - L.critican[tamano] * (1 - parte) * rica)) / 10;
}

export type ImpedimentoPlan = 'yaHay' | 'muchos' | 'sinRegion';
export function impedimentoPlan(
  { territorio }: Pick<EstadoPais, 'territorio'>,
  region: string,
): ImpedimentoPlan | null {
  if (!territorio?.regiones[region]) return 'sinRegion';
  if (territorio.planes.some((p) => p.region === region)) return 'yaHay';
  return territorio.planes.length >= L.maximo ? 'muchos' : null;
}

/** Empieza un plan. No mira la popularidad ni lo cuenta: eso lo hace quien lo decide. */
export function empezarPlan(
  estado: EstadoConTerritorio,
  region: string,
  tamano: TamanoPlan,
  fecha: string,
): PlanRegional | null {
  if (impedimentoPlan(estado, region)) return null;
  const { hab, renta } = estado.territorio.regiones[region]!;
  const plan: PlanRegional = {
    region,
    tamano,
    desde: fecha,
    hasta: sumarMeses(fecha, L.meses),
    gastado: 0,
    de: { hab, renta },
  };
  estado.territorio.planes.push(plan);
  return plan;
}

// ── La cohesión ──

/** La cohesión a la que lleva lo que hay ahora. */
export function cohesionObjetivo(
  { territorio }: Pick<EstadoConTerritorio, 'territorio'>,
  pierden: number,
): number {
  const { regiones, reparto, planes, base } = territorio;
  const total = Object.values(regiones).reduce((t, { hab }) => t + hab, 0) || 1;
  const conPlan = planes.reduce((t, { region }) => t + (regiones[region]?.hab ?? 0), 0) / total;
  const brecha = base.brecha > 0.01 ? 1 - brechaDe(regiones) / base.brecha : 0;
  return entre(
    50 +
      C.brecha * brecha -
      C.pierden * Math.max(-0.004, pierden - base.pierden) +
      C.reparto * reparto +
      C.planes * Math.sqrt(conPlan),
    C.limites[0]!,
    C.limites[1]!,
  );
}

/** Los puntos de popularidad que da o quita el territorio en un mes. */
export function popularidadPorTerritorio({ cohesion, regiones, reparto }: Territorio): number {
  const total = Object.values(regiones).reduce((t, { hab }) => t + hab, 0) || 1;
  // Las regiones que pagan el reparto: las ricas, si se reparte; las pobres, si se concentra.
  const pagan = Object.values(regiones).reduce(
    (t, { hab, renta }) => t + (reparto > 0 === renta > 1 ? hab : 0),
    0,
  );
  return (
    (C.popularidad * (cohesion - 50)) / 50 - (V.popularidad * Math.abs(reparto) * pagan) / total
  );
}

/** Lo que gana (o pierde) la productividad al año con el reparto de la inversión. */
export function productividadPorReparto({
  regiones,
  reparto,
  base,
}: Pick<Territorio, 'regiones' | 'reparto' | 'base'>): number {
  if (reparto === 0 || base.brecha < 0.01) return 0;
  const cambio = brechaDe(regiones) / base.brecha - 1;
  // (Lo que se gana concentrando, o se pierde repartiendo, se acaba cuando ya se ha notado del todo.)
  const queda = entre(1 - (reparto < 0 ? cambio : -cambio) / V.agota, 0, 1);
  return -reparto * queda * (reparto < 0 ? V.productividad : V.pierde);
}

// ── Cada mes ──

/** Un mes de las regiones de un país. Devuelve los planes que acaban. */
export function mesDeRegiones(estado: EstadoConTerritorio, fecha: string): PlanRegional[] {
  const { territorio, demografia, economia, presupuesto } = estado;
  const { regiones } = territorio;
  const ids = Object.keys(regiones);
  // 1. La inversión va hacia lo decidido.
  const falta = territorio.objetivo - territorio.reparto;
  territorio.reparto = redondo(territorio.reparto + entre(falta, -V.alMes, V.alMes));
  // 2. La gente se mueve, y se reparte lo que ha cambiado el país.
  const flujos = movimientos(estado);
  const antes = ids.reduce((t, id) => t + regiones[id]!.hab, 0);
  const ahora = habitantes(demografia);
  const deFuera = (demografia.alAnio.llegadas - demografia.alAnio.salidas) / 12;
  const cambia = repartir(regiones, ahora - antes - deFuera, deFuera);
  for (const id of ids) {
    const r = regiones[id]!;
    r.hab = Math.max(1, r.hab + (flujos[id] ?? 0) / 12 + (cambia[id] ?? 0));
  }
  territorio.semueven = seMueven(flujos);
  // 3. Crecen las ciudades.
  const u = config.urbaniza;
  const ritmo = entre(
    u.base + u.crece * (crecimientoInteranual(economia) ?? 0),
    u.limites[0]!,
    u.limites[1]!,
  );
  // 4. La renta de cada región: el reparto y los planes.
  const aprovecha = loQueSeAprovecha(estado);
  let empuje = productividadPorReparto(territorio);
  for (const id of ids) {
    const r = regiones[id]!;
    r.urb = redondo(entre(r.urb + (ritmo * r.urb * (u.tope - r.urb)) / 12, 0, 1));
    r.renta *= Math.exp((-V.brecha * territorio.reparto * Math.log(r.renta)) / 12);
  }
  for (const plan of territorio.planes) {
    const r = regiones[plan.region];
    if (!r) continue;
    const crece = L.tamanos[plan.tamano].crece * aprovecha;
    r.renta *= 1 + crece / 12;
    empuje += (crece * r.hab * r.renta) / Math.max(1, ahora);
    plan.gastado += costeDelPlan(estado, plan.region, plan.tamano) / 12;
  }
  // (La media del país es siempre 1, y los habitantes, los del país.)
  const suma = ids.reduce((t, id) => t + regiones[id]!.hab, 0);
  const renta = ids.reduce((t, id) => t + regiones[id]!.hab * regiones[id]!.renta, 0) / suma;
  for (const id of ids) {
    const r = regiones[id]!;
    r.hab = Math.round((r.hab * ahora) / suma);
    r.renta = redondo(entre(r.renta / renta, 0.1, 8));
  }
  // 5. Lo que se nota en el país.
  if (Math.abs(empuje) > 1e-7) {
    golpear(economia, { capital: 0, productividad: empuje / 12, trabajo: 0 });
  }
  if (territorio.reparto < 0 && estado.banca) {
    estado.banca.vivienda.precio *= 1 - (V.vivienda * territorio.reparto) / 12;
  }
  const gasto = costeDeLosPlanes(estado);
  if (gasto > 0) presupuesto.transversales.regiones = gasto;
  else delete presupuesto.transversales.regiones;
  const meta = cohesionObjetivo(estado, parteQuePierden(regiones, flujos));
  territorio.cohesion = redondo(territorio.cohesion + (meta - territorio.cohesion) / C.meses);
  const { base } = territorio;
  if (presupuesto.efectos) {
    presupuesto.efectos.territorio =
      base.brecha > 0.01 ? redondo(C.gini * (brechaDe(regiones) / base.brecha - 1)) : 0;
  }
  // 6. Los planes que acaban: se van los empleos que daba el dinero, y queda lo que ha crecido.
  const acaban = territorio.planes.filter(({ hasta }) => hasta <= fecha);
  if (acaban.length > 0) {
    territorio.planes = territorio.planes.filter((p) => !acaban.includes(p));
    for (const plan of acaban) notarElEmpleo(estado, plan, -1);
  }
  return acaban;
}

/** Los puestos de trabajo que da un plan mientras dura (1, al empezar; −1, al acabar), en tanto por uno. */
export function notarElEmpleo(
  estado: EstadoConTerritorio,
  { region, tamano }: Pick<PlanRegional, 'region' | 'tamano'>,
  signo: 1 | -1,
): number {
  const parte =
    (L.empleo * costeDelPlan(estado, region, tamano)) / Math.max(1, pibNominal(estado.economia));
  cambiarEmpleo(estado.economia, signo * parte);
  return parte;
}

/** Lo que hace la IA con el territorio, una vez al año. */
export type DecisionRegional =
  { tipo: 'reparto'; valor: number } | { tipo: 'plan'; region: string; tamano: TamanoPlan };

export function loQueHariaConLasRegiones(
  estado: EstadoConTerritorio,
  azar: Azar,
): DecisionRegional | null {
  const { territorio, economia, presupuesto } = estado;
  const crece = crecimientoInteranual(economia) ?? 0;
  if (azar.probabilidad(config.ia.reparto)) {
    // Con las regiones enfadadas, reparte; si la economía no crece, concentra.
    const valor = territorio.cohesion < 45 ? 0.5 : crece < 0.01 ? -0.5 : territorio.reparto / 2;
    if (Math.abs(valor - territorio.objetivo) > 0.1) return { tipo: 'reparto', valor };
  }
  const apurado = -saldo(presupuesto) / Math.max(1, pibNominal(economia)) > config.ia.deficit;
  if (!apurado && azar.probabilidad(config.ia.plan)) {
    const crecen = creceAlAnio(estado);
    const [peor] = Object.keys(territorio.regiones)
      .filter((id) => !impedimentoPlan(estado, id) && territorio.regiones[id]!.renta < 0.95)
      .sort((a, b) => crecen[a]! - crecen[b]!);
    if (peor) return { tipo: 'plan', region: peor, tamano: 'mediano' };
  }
  return null;
}

/** ¿Falta poner las regiones a algún país? (Partidas de antes de la v0.37.0.) */
export const faltanRegiones = (partida: Pick<Partida, 'paises'>): boolean =>
  Object.entries(partida.paises).some(
    ([id, e]) => INICIALES[id] && e.economia && e.demografia && !e.territorio,
  );
