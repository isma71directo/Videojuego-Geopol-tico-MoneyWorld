/**
 * Los planes industriales (Fase 53): dinero durante varios años para modernizar un sector, crearlo casi desde cero o
 * cerrarlo poco a poco, en una región. Salen bien si el país tiene lo que el sector necesita, la región está bien
 * comunicada y el ministerio funciona; si no, el dinero se pierde. Lo que se decide está en src/sim/decidir-industria.ts; los
 * parámetros, en config/industria.json. Motor puro, sin interfaz.
 */
import { servicioDe } from './acontecimientos';
import { acumulada } from './azar';
import config from './config/industria.json';
import type { ResultadoLey } from './decisiones-ia';
import { sumarMeses } from './efectos';
import { zonasDe } from './infraestructuras';
import { notaDelMinistro } from './ministros';
import type { EstadoPais } from './partida';
import {
  encajeDe,
  RAMAS,
  sitioDeRama,
  trabajoDeRamas,
  valoresDeRamas,
  type ConRamas,
  type Rama,
} from './ramas';
import { TAMANOS_PLAN, type TamanoPlan } from './regiones';

export const CLASES_PLAN = ['moderniza', 'crea', 'reconvierte'] as const;
export type ClasePlan = (typeof CLASES_PLAN)[number];

/** Lo que se pide al decidir un plan. */
export interface PidePlan {
  clase: ClasePlan;
  rama: Rama;
  /** Vacía en los países sin regiones. */
  region: string;
  tamano: TamanoPlan;
}
export interface PlanIndustrial extends PidePlan {
  id: string;
  desde: string;
  hasta: string;
  /** Lo que cuesta al año (dólares de 2010) y lo gastado hasta ahora (dólares corrientes). */
  anual: number;
  gastado: number;
  /** Lo bien que debería ir (0 a 1) y lo que ha puesto la suerte, que se sabe al cabo de un año. */
  nota: number;
  suerte: number;
  refuerzo?: true;
  /** A cuánto llegaría si saliera bien y cuánto lleva (tanto por uno de lo que producía el sector). */
  meta: number;
  lleva: number;
  /** Cómo acabó y cuándo. */
  resultado?: ResultadoLey;
  acabo?: string;
  /** Ya se ha avisado de que va mal. */
  avisado?: true;
}

const { nota: N, rinde: R } = config;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const cinco = (n: number): number => Math.round(n * 1e5) / 1e5;
const suma = (lista: readonly number[]): number => lista.reduce((n, x) => n + x, 0);

/** ¿Puede tener un plan? (De los demás se ocupan otras pantallas: los recursos, la energía y el presupuesto.) */
export const puedeTenerPlan = (rama: Rama): boolean =>
  RAMAS.includes(rama) && !config.sinPlan.includes(rama);
export const RAMAS_CON_PLAN: readonly Rama[] = RAMAS.filter(puedeTenerPlan);
export const enMarcha = (estado: Pick<ConRamas, 'ramas'>): PlanIndustrial[] =>
  (estado.ramas.planes ?? []).filter((p) => !p.resultado);
export const planDe = (estado: Pick<ConRamas, 'ramas'>, rama: Rama): PlanIndustrial | null =>
  enMarcha(estado).find((p) => p.rama === rama) ?? null;

/** ¿Se está cerrando con un plan, o se acaba de cerrar? */
export const seReconvierte = (
  estado: Pick<ConRamas, 'ramas'>,
  rama: Rama,
  fecha: string,
): boolean =>
  (estado.ramas.planes ?? []).some(
    (p) =>
      p.rama === rama && p.clase === 'reconvierte' && (!p.acabo || fecha < sumarMeses(p.acabo, 12)),
  );

// ── Las regiones ──

/** Un número de 0 a 1 que siempre es el mismo para el mismo texto. */
function siempreIgual(texto: string): number {
  let n = 2166136261;
  for (let i = 0; i < texto.length; i++) n = Math.imul(n ^ texto.charCodeAt(i), 16777619);
  n = Math.imul(n ^ (n >>> 15), 2246822519);
  return ((n ^ (n >>> 13)) >>> 0) / 2 ** 32;
}
/** Cuánto busca cada sector las regiones ricas (positivo) o el campo (negativo). */
const BUSCA: Partial<Record<Rama, number>> = {
  agricultura: -1.2,
  ganaderia: -1.2,
  alimentacion: -0.3,
  textil: -0.2,
  finanzas: 1.6,
  informatica: 1.4,
  telecomunicaciones: 0.8,
  ocio: 0.8,
  farmaceutica: 0.9,
  aeroespacial: 0.6,
  comercio: 0,
  construccion: 0,
};
/** Dónde está un sector: la parte que tiene cada región, de más a menos. */
export function dondeEsta(
  estado: Pick<EstadoPais, 'territorio'>,
  rama: Rama,
): [region: string, parte: number][] {
  const { territorio } = estado;
  if (!territorio) return [];
  const pesos = Object.entries(territorio.regiones).map(([id, r]): [string, number] => {
    const junta = rama === 'comercio' || rama === 'construccion' ? 0.6 : 0.12;
    const suerte = junta + siempreIgual(`${id}·${rama}`) ** 2;
    return [id, r.hab * Math.max(0.05, r.renta) ** (BUSCA[rama] ?? 0.4) * suerte];
  });
  const total = Math.max(1e-9, suma(pesos.map(([, n]) => n)));
  return pesos.map(([id, n]): [string, number] => [id, n / total]).sort((a, b) => b[1] - a[1]);
}
/** Lo buena que es una región para una industria, frente a las demás del país (0 a 1; 0,5, lo normal). */
export function notaDeRegion(estado: EstadoPais, region: string): number {
  const { territorio } = estado;
  const suya = territorio?.regiones[region];
  if (!territorio || !suya) return 0.5;
  const zonas = zonasDe(estado);
  const ahora = estado.infraestructuras?.conexion?.ahora;
  const hab = zonas.map((id) => territorio.regiones[id]!.hab);
  const media = ahora ? suma(ahora.map((n, k) => n * hab[k]!)) / Math.max(1, suma(hab)) : 0;
  const comunica = ahora ? (ahora[zonas.indexOf(region)]! - media) / Math.max(20, media) : 0;
  const { conexion, renta } = config.region;
  return entre(0.5 + conexion * comunica + renta * Math.log(Math.max(0.2, suya.renta)), 0, 1);
}

// ── Lo que se prevé ──

export type ImpideIndustria =
  'sector' | 'region' | 'yaHay' | 'espera' | 'maximo' | 'pequeno' | 'grande';
/** ¿Por qué no se puede hacer un plan? Null si se puede. */
export function impideIndustria(
  estado: ConRamas,
  pais: string,
  { clase, rama, region, tamano }: PidePlan,
  fecha: string,
): ImpideIndustria | null {
  const c = config.clases[clase] as (typeof config.clases)[ClasePlan] | undefined;
  if (!c || !puedeTenerPlan(rama) || !TAMANOS_PLAN.includes(tamano)) return 'sector';
  if (!zonasDe(estado).includes(region)) return 'region';
  if (planDe(estado, rama)) return 'yaHay';
  const otro = (estado.ramas.planes ?? []).find((p) => p.rama === rama && p.acabo);
  if (otro && fecha < sumarMeses(otro.acabo!, config.espera)) return 'espera';
  if (enMarcha(estado).length >= config.maximo) return 'maximo';
  const parte = valoresDeRamas(pais, estado)[sitioDeRama(rama)]! / estado.economia.pib;
  return parte < c.desde ? 'pequeno' : parte > c.hasta ? 'grande' : null;
}
/** La región donde mejor saldría: la mejor comunicada para algo nuevo; donde más hay, para lo que ya existe. */
export const mejorRegion = (estado: EstadoPais, clase: ClasePlan, rama: Rama): string =>
  [...zonasDe(estado)].sort(
    (a, b) => puntosDeRegion(estado, clase, rama, b) - puntosDeRegion(estado, clase, rama, a),
  )[0] ?? '';
/** Lo que suma o resta la región elegida: sus comunicaciones, su nivel y, si el sector ya existe, cuánto hay allí. */
export function puntosDeRegion(
  estado: EstadoPais,
  clase: ClasePlan,
  rama: Rama,
  region: string,
): number {
  if (!estado.territorio?.regiones[region]) return 0;
  const puntos = N.region * (notaDeRegion(estado, region) - 0.5);
  if (clase === 'crea') return puntos;
  const donde = dondeEsta(estado, rama);
  const mayor = donde[0]?.[1] ?? 1;
  const suya = donde.find(([id]) => id === region)?.[1] ?? 0;
  return puntos + N.arraigo * (Math.sqrt(suya / mayor) - 0.5);
}
/** Los sectores en los que un plan saldría mejor (para reconvertir, los que peor están), cada uno en su mejor región. */
export function candidatos(
  estado: ConRamas,
  pais: string,
  clase: ClasePlan,
  tamano: TamanoPlan,
  fecha: string,
): { rama: Rama; region: string; nota: number }[] {
  return RAMAS_CON_PLAN.map((rama) => ({ rama, region: mejorRegion(estado, clase, rama) }))
    .filter((x) => !impideIndustria(estado, pais, { ...x, clase, tamano }, fecha))
    .map((x) => ({
      ...x,
      nota: factoresDelPlan(estado, pais, { ...x, clase, tamano }, fecha).nota,
      encaje: encajeDe(pais, estado, x.rama).nota,
    }))
    .sort((a, b) => (clase === 'reconvierte' ? a.encaje - b.encaje : b.nota - a.nota))
    .map(({ rama, region, nota }) => ({ rama, region, nota }));
}
/** Lo que cuenta en un plan, y cuánto suma o resta. */
export type FactorPlan = 'encaje' | 'region' | 'ministerio' | 'refuerzo';
export function factoresDelPlan(
  estado: ConRamas,
  pais: string,
  { clase, rama, region }: PidePlan,
  fecha: string,
): { nota: number; factores: [factor: FactorPlan, puntos: number][] } {
  const c = config.clases[clase];
  const encaje = encajeDe(pais, estado, rama).nota;
  const deRegion = puntosDeRegion(estado, clase, rama, region);
  const ministerio =
    N.servicio * (servicioDe(estado, 'industria') / 100 - 0.5) +
    N.ministro * notaDelMinistro(estado, 'industria', fecha);
  const [min, max] = N.limites as [number, number];
  return {
    nota: entre(c.base + c.encaje * encaje + deRegion + ministerio, min, max),
    factores: [
      ['encaje', c.encaje * (encaje - 0.5)],
      ['region', deRegion],
      ['ministerio', ministerio],
    ],
  };
}
/** La parte de lo previsto que se consigue con una nota. */
export const loQueRinde = (nota: number): number =>
  entre((nota - R.desde) / R.ancho, R.limites[0]!, R.limites[1]!);
export const resultadoDe = (nota: number): ResultadoLey =>
  nota >= config.resultado.bien ? 'bien' : nota >= config.resultado.regular ? 'regular' : 'mal';
/** Con qué probabilidad sale bien, a medias o mal. */
export function saleDe(nota: number): Record<ResultadoLey, number> {
  const { bien, regular } = config.resultado;
  const mal = acumulada((regular - nota) / N.azar);
  const hasta = acumulada((bien - nota) / N.azar);
  return { bien: 1 - hasta, regular: hasta - mal, mal };
}
/** Lo que cuesta al año (dólares de 2010) y a cuánto llegaría el sector si sale bien (tanto por uno de lo que produce). */
export function medidasDelPlan(
  estado: ConRamas,
  pais: string,
  { clase, rama, tamano }: Pick<PidePlan, 'clase' | 'rama' | 'tamano'>,
): { anual: number; meta: number; anios: number } {
  const { anios, ...clases } = config.tamanos[tamano];
  const [a, b] = clases[clase] as [number, number];
  const valor = Math.max(1, valoresDeRamas(pais, estado)[sitioDeRama(rama)]!);
  const { pib } = estado.economia;
  if (clase !== 'crea') return { anual: a * valor, meta: clase === 'moderniza' ? b : -b, anios };
  // Crear un sector: tanto dinero como lo que se quiere que llegue a producir, y más.
  const quiere = a * pib;
  return { anual: (b * quiere) / anios, meta: quiere / valor, anios };
}

// ── El mes ──

/** Lo que lleva hecho un plan (0 a 1). */
export const avanceDe = (
  { desde, hasta }: Pick<PlanIndustrial, 'desde' | 'hasta'>,
  fecha: string,
): number =>
  entre(
    (Date.parse(fecha) - Date.parse(desde)) / Math.max(1, Date.parse(hasta) - Date.parse(desde)),
    0,
    1,
  );
/** ¿Se sabe ya cómo va? */
export const seSabe = ({ desde }: Pick<PlanIndustrial, 'desde'>, fecha: string): boolean =>
  fecha >= sumarMeses(desde, config.seSabe);
export const comoVa = ({ nota, suerte }: Pick<PlanIndustrial, 'nota' | 'suerte'>): number =>
  entre(nota + suerte, 0, 1);

/** De lo que producían las fábricas que cierra un plan, la parte que vuelve a producirse en otros sectores: más, si va bien; menos,
 *  si el sector que se cierra tenía futuro en el país. */
export function loQueVuelve(rinde: number, encaje: number): number {
  const [menos, mas, quita] = config.vuelve as [number, number, number];
  return Math.max(0.1, menos + mas * rinde - quita * Math.max(0, encaje - 0.5));
}
/** Lleva a un sector lo que ha cambiado un plan suyo. */
export function apuntarMejora(
  estado: ConRamas,
  pais: string,
  plan: PlanIndustrial,
  lleva: number,
): void {
  const { ramas: r } = estado;
  const x = ((r.mejoras ??= {})[plan.rama] ??= {});
  if (plan.clase === 'reconvierte') {
    // (Se cuenta sobre lo que había antes de este plan.)
    const antes = (1 - (x.baja ?? 0)) / (1 + plan.lleva);
    x.baja = cinco(entre(1 - antes * (1 + lleva), 0, 0.8));
    x.vuelve = cinco(loQueVuelve(loQueRinde(comoVa(plan)), encajeDe(pais, estado, plan.rama).nota));
  } else x.sube = cinco(((1 + (x.sube ?? 0)) * (1 + lleva)) / (1 + plan.lleva) - 1);
  plan.lleva = cinco(lleva);
}
/** Los empleos que ha dado un plan (o los que cambian de trabajo, si se reconvierte el sector). */
export function empleosDelPlan(
  estado: ConRamas,
  pais: string,
  { rama, lleva }: Pick<PlanIndustrial, 'rama' | 'lleva'>,
  valores = valoresDeRamas(pais, estado),
): number {
  const { empleos } = trabajoDeRamas(estado, valores);
  return Math.round((empleos[sitioDeRama(rama)]! * lleva) / (1 + lleva));
}

/** Un mes de los planes de un país. Devuelve los que acaban y los que se ve que van mal. */
export function mesDePlanes(
  estado: ConRamas,
  pais: string,
  fecha: string,
): { acaban: PlanIndustrial[]; malos: PlanIndustrial[] } {
  const { ramas: r, economia } = estado;
  const acaban: PlanIndustrial[] = [];
  const malos: PlanIndustrial[] = [];
  if (!r.planes && !r.mejoras) return { acaban, malos };
  for (const plan of enMarcha(estado)) {
    const avance = avanceDe(plan, fecha);
    plan.gastado = Math.round(plan.gastado + (plan.anual * economia.nivelPrecios) / 12);
    // (Lo que se cierra, se cierra: si va mal, sus trabajadores no encuentran otro empleo.)
    const rinde = plan.clase === 'reconvierte' ? 1 : loQueRinde(comoVa(plan));
    apuntarMejora(estado, pais, plan, plan.meta * rinde * avance ** config.curva);
    if (avance >= 1) {
      plan.resultado = resultadoDe(comoVa(plan));
      plan.acabo = fecha;
      acaban.push(plan);
    } else if (!plan.avisado && seSabe(plan, fecha) && resultadoDe(comoVa(plan)) === 'mal') {
      plan.avisado = true;
      malos.push(plan);
    }
  }
  // Lo que se ha ganado se pierde poco a poco si al país le falta lo que el sector necesita.
  for (const [clave, x] of Object.entries(r.mejoras ?? {})) {
    const rama = clave as Rama;
    if (x.sube && !planDe(estado, rama)) {
      const { nota } = encajeDe(pais, estado, rama);
      const { mal, regular, meses } = config.pierde;
      x.sube = cinco(x.sube * (1 - 1 / meses[nota < mal ? 0 : nota < regular ? 1 : 2]!));
      if (Math.abs(x.sube) < 5e-4) delete x.sube;
    }
    if (!x.sube && !x.baja && !x.firmas) delete r.mejoras![rama];
  }
  if (r.mejoras && !Object.keys(r.mejoras).length) delete r.mejoras;
  const guarda = sumarMeses(fecha, -config.recuerda);
  r.planes = (r.planes ?? []).filter((p) => !p.acabo || p.acabo > guarda);
  if (!r.planes.length) delete r.planes;
  return { acaban, malos };
}
/** El empleo que dan los planes en cada región (tanto por uno de sus trabajadores). */
export function empleoPorRegiones(estado: ConRamas, pais: string, fecha: string): void {
  const { territorio, ramas: r, presupuesto } = estado;
  if (!territorio) return;
  const cierres = r.cierres ?? [];
  if (!r.planes && !cierres.length) {
    delete territorio.industria;
    return;
  }
  const total = Math.max(1, suma(Object.values(territorio.regiones).map((x) => x.hab)));
  const valores = valoresDeRamas(pais, estado);
  const dan: Record<string, number> = {};
  const pon = (region: string, personas: number): void => {
    const suya = territorio.regiones[region];
    if (!suya) return;
    const activos = Math.max(1, (presupuesto.activos * suya.hab) / total);
    dan[region] = entre((dan[region] ?? 0) + personas / activos, -0.08, 0.08);
  };
  for (const plan of r.planes ?? []) {
    if (plan.clase === 'reconvierte') continue;
    // (Al cabo de los años, la región ya cuenta con ellos.)
    const hace = plan.acabo ? mesesEntre(plan.acabo, fecha) / config.empleo.dura : 0;
    if (hace < 1) pon(plan.region, empleosDelPlan(estado, pais, plan, valores) * (1 - hace));
  }
  for (const { rama, personas, fecha: cuando } of cierres) {
    const hace = mesesEntre(cuando, fecha) / config.cierre.dura;
    if (hace >= 1) continue;
    // (Cierran en todas, y sobre todo donde más hay.)
    const donde = dondeEsta(estado, rama);
    const pesos = suma(donde.map(([, n]) => n ** 2));
    for (const [region, n] of donde) pon(region, (-personas * (1 - hace) * n ** 2) / pesos);
  }
  const lista = Object.entries(dan).filter(([, n]) => Math.abs(n) > 1e-5);
  if (lista.length) {
    territorio.industria = Object.fromEntries(lista.map(([id, n]) => [id, cinco(n)]));
  } else delete territorio.industria;
}
export const mesesEntre = (a: string, b: string): number =>
  12 * (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) +
  Number(b.slice(5, 7)) -
  Number(a.slice(5, 7));
