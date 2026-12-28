/**
 * Lo que se decide sobre la industria (Fase 53): aprobar un plan para un sector, reforzarlo o cancelarlo. Los planes
 * grandes se votan en el Parlamento. También lo que hacen los demás países y las fábricas que cierran cuando un sector se hunde sin
 * que nadie haga nada. El modelo, en src/sim/industria.ts; los parámetros, en config/industria.json.
 */
import { avisar, conDatos, type Acontecimiento } from './acontecimientos';
import type { Azar } from './azar';
import config from './config/industria.json';
import { anotarDecision, type ResultadoLey } from './decisiones-ia';
import { cambiarEmpleo, pibNominal } from './economia';
import { sumarMeses } from './efectos';
import {
  avanceDe,
  CLASES_PLAN,
  comoVa,
  dondeEsta,
  empleoPorRegiones,
  empleosDelPlan,
  enMarcha,
  factoresDelPlan,
  impideIndustria,
  loQueRinde,
  loQueVuelve,
  medidasDelPlan,
  mesDePlanes,
  mejorRegion,
  planDe,
  RAMAS_CON_PLAN,
  resultadoDe,
  saleDe,
  seSabe,
  type ClasePlan,
  type FactorPlan,
  type ImpideIndustria,
  type PidePlan,
  type PlanIndustrial,
} from './industria';
import { contarVotos, preverLey, recordar, type PrevisionVoto } from './parlamento';
import type { EstadoPais, Partida } from './partida';
import { totalGastos, totalIngresos } from './presupuesto';
import {
  conRamas,
  encajeDe,
  sitioDeRama,
  trabajoDeRamas,
  valoresDeRamas,
  type ConRamas,
  type Rama,
} from './ramas';
import { gustoDelPlan, type TamanoPlan } from './regiones';
import { zonasDe } from './infraestructuras';

const { popularidad: G, voto: W, ia: I } = config;
const RESULTADOS: readonly ResultadoLey[] = ['bien', 'regular', 'mal'];
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const decimas = (n: number): number => Math.round(n * 10) / 10 || 0;
const suma = (lista: readonly number[]): number => lista.reduce((n, x) => n + x, 0);

export type AccionIndustria =
  | { plan: PidePlan }
  /** Poner más dinero en uno que va mal, una sola vez. */
  | { refuerza: string }
  | { cancela: string };

/** Lo que se cuenta en las noticias de un plan industrial. */
export interface HechoIndustria extends PidePlan {
  /** Lo que cuesta al año o lo que ha costado en total (dólares corrientes) y los años que dura. */
  coste?: number;
  anios?: number;
  resultado?: ResultadoLey;
  /** Los empleos que ha dado, los que cambian de trabajo o los que se pierden. */
  empleos?: number;
}

// ── Lo que se prevé ──

export interface PrevisionPlan {
  no: ImpideIndustria | null;
  /** ¿Se vota? Los planes grandes, donde hay un Parlamento que vota. */
  seVota: boolean;
  /** Lo que cuesta al año y en total (dólares corrientes de hoy). */
  anual: number;
  total: number;
  anios: number;
  nota: number;
  factores: [factor: FactorPlan, puntos: number][];
  sale: Record<ResultadoLey, number>;
  /** Lo que produce el sector y, al acabar, lo que produciría en cada caso (dólares de 2010). */
  valor: number;
  llega: Record<ResultadoLey, number>;
  /** Lo que cambia la producción de todo el país al año, y los empleos, en cada caso. */
  pib: Record<ResultadoLey, number>;
  empleos: Record<ResultadoLey, number>;
  popularidad: number;
}
/** La nota que tiene de media un plan que sale así. */
const TIPICA: Record<ResultadoLey, number> = {
  bien: config.resultado.bien + 0.08,
  regular: (config.resultado.bien + config.resultado.regular) / 2,
  mal: config.resultado.regular - 0.08,
};
export function preverPlan(
  partida: Partida,
  pais: string,
  pide: PidePlan,
  fecha = partida.fecha,
): PrevisionPlan | null {
  const estado = partida.paises[pais];
  if (!conRamas(estado) || !RAMAS_CON_PLAN.includes(pide.rama) || !CLASES_PLAN.includes(pide.clase))
    return null;
  const { economia } = estado;
  const i = sitioDeRama(pide.rama);
  const valores = valoresDeRamas(pais, estado);
  const { empleos } = trabajoDeRamas(estado, valores);
  const { anual, meta, anios } = medidasDelPlan(estado, pais, pide);
  const { nota, factores } = factoresDelPlan(estado, pais, pide, fecha);
  const deCada = (f: (r: ResultadoLey) => number): Record<ResultadoLey, number> =>
    Object.fromEntries(RESULTADOS.map((r) => [r, f(r)])) as Record<ResultadoLey, number>;
  const cierra = pide.clase === 'reconvierte';
  const crece = deCada((r) => (cierra ? meta : meta * loQueRinde(TIPICA[r])));
  // (Una parte de lo que crece un sector se la quita a los demás.)
  const vuelve = (r: ResultadoLey): number =>
    loQueVuelve(loQueRinde(TIPICA[r]), encajeDe(pais, estado, pide.rama).nota) - 1;
  return {
    no: impideIndustria(estado, pais, pide, fecha),
    seVota: pide.tamano === 'grande' && estado.camara?.vota === true,
    anual: anual * economia.nivelPrecios,
    total: anual * anios * economia.nivelPrecios,
    anios,
    nota,
    factores,
    sale: saleDe(nota),
    valor: valores[i]!,
    llega: deCada((r) => valores[i]! * (1 + crece[r])),
    pib: deCada((r) => (cierra ? -meta * valores[i]! * vuelve(r) : valores[i]! * crece[r] * 0.62)),
    empleos: deCada((r) =>
      Math.round(
        cierra ? -meta * empleos[i]! * Math.min(0, vuelve(r)) : empleos[i]! * crece[r] * 0.8,
      ),
    ),
    popularidad: gustoIndustria(estado, pais, pide),
  };
}

/** Los puntos de popularidad de aprobar un plan: gusta por los empleos y en su región; cerrar fábricas, no. */
export function gustoIndustria(estado: ConRamas, pais: string, pide: PidePlan): number {
  const { territorio } = estado;
  const enSuRegion = territorio?.regiones[pide.region]
    ? G.region * gustoDelPlan({ territorio }, pide.region, pide.tamano)
    : 0;
  const valores = valoresDeRamas(pais, estado);
  const { empleos } = trabajoDeRamas(estado, valores);
  const { meta } = medidasDelPlan(estado, pais, pide);
  const parte = (empleos[sitioDeRama(pide.rama)]! * meta) / Math.max(1, suma(empleos));
  const porEmpleo = pide.clase === 'reconvierte' ? G.reconvierte * parte : G.empleo * parte * 0.6;
  return decimas(entre(enSuRegion + porEmpleo, -G.maxima, G.maxima));
}

/** Lo que se prevé que voten los diputados un plan grande. Null si no hay Parlamento. */
export function preverVotoIndustria(
  estado: EstadoPais,
  pide: PidePlan,
  { campana = 0 }: { campana?: number } = {},
): PrevisionVoto | null {
  if (!conRamas(estado) || !conDatos(estado) || !estado.gabinete) return null;
  const { pais } = estado.gabinete;
  const gusto = gustoIndustria(estado, pais, pide);
  const { anual } = medidasDelPlan(estado, pais, pide);
  const ingresos = Math.max(1, totalIngresos(estado.presupuesto));
  const deficit = Math.max(0, totalGastos(estado.presupuesto) / ingresos - 1);
  const parte = (anual * estado.economia.nivelPrecios) / ingresos;
  return preverLey(
    estado,
    [
      { factor: 'medida', valor: W.base + W.porPopularidad * gusto },
      {
        factor: 'coste',
        valor: entre(-W.porCoste * parte * (1 + W.porDeficit * deficit), -0.3, 0),
      },
      ...(campana ? [{ factor: 'campana' as const, valor: campana }] : []),
    ],
    gusto,
  );
}

// ── Lo que se decide ──

function empezar(
  partida: Partida,
  pais: string,
  estado: ConRamas,
  { clase, rama, region, tamano }: PidePlan,
  fecha: string,
  azar: Azar,
): PlanIndustrial {
  const { anual, meta, anios } = medidasDelPlan(estado, pais, { clase, rama, tamano });
  const plan: PlanIndustrial = {
    id: `p${(partida.contadorHechos = (partida.contadorHechos ?? 0) + 1)}`,
    clase,
    rama,
    region,
    tamano,
    desde: fecha,
    hasta: sumarMeses(fecha, 12 * anios),
    anual: Math.round(anual),
    gastado: 0,
    nota:
      Math.round(1e3 * factoresDelPlan(estado, pais, { clase, rama, region, tamano }, fecha).nota) /
      1e3,
    suerte: Math.round(1e3 * entre(azar.normal(0, config.nota.azar), -0.3, 0.3)) / 1e3,
    meta: Math.round(1e5 * meta) / 1e5,
    lleva: 0,
  };
  estado.ramas.planes = [...(estado.ramas.planes ?? []), plan];
  return plan;
}
const loPedido = ({ clase, rama, region, tamano }: PidePlan): PidePlan => ({
  clase,
  rama,
  region,
  tamano,
});
/** Aprueba un plan, sin votación. */
export function aprobarPlan(
  partida: Partida,
  pais: string,
  pide: PidePlan,
  azar: Azar,
  fecha = partida.fecha,
): Acontecimiento | null {
  const estado = partida.paises[pais];
  if (!conRamas(estado) || impideIndustria(estado, pais, pide, fecha)) return null;
  const popularidad = gustoIndustria(estado, pais, pide);
  const plan = empezar(partida, pais, estado, pide, fecha, azar);
  return anotarDecision(partida, pais, 'planIndustrial', {
    fecha,
    popularidad,
    industria: {
      ...loPedido(plan),
      coste: Math.round(plan.anual * estado.economia.nivelPrecios),
      anios: config.tamanos[plan.tamano].anios,
    },
  });
}
/** Se vota un plan grande (o se aprueba por decreto, donde no se vota) y queda anotado en el historial. */
export function votarIndustria(
  partida: Partida,
  pais: string,
  pide: PidePlan,
  azar: Azar,
  { fecha = partida.fecha, campana = 0 }: { fecha?: string; campana?: number } = {},
): Acontecimiento | null {
  const estado = partida.paises[pais];
  if (!conRamas(estado) || !conDatos(estado) || impideIndustria(estado, pais, pide, fecha))
    return null;
  const { camara } = estado;
  const seVota = camara?.vota === true;
  const prevision = seVota ? preverVotoIndustria(estado, pide, { campana }) : null;
  const votos = prevision
    ? contarVotos(prevision, azar)
    : { aFavor: 0, enContra: 0, abstenciones: 0, aprobada: true };
  if (camara && seVota) recordar(camara, 0, votos.aprobada);
  const gusto = gustoIndustria(estado, pais, pide);
  const { anual, anios } = medidasDelPlan(estado, pais, pide);
  if (votos.aprobada) empezar(partida, pais, estado, pide, fecha, azar);
  return anotarDecision(
    partida,
    pais,
    votos.aprobada ? 'planIndustrial' : 'planIndustrialRechazado',
    {
      fecha,
      intensidad: 2,
      popularidad: votos.aprobada ? gusto : (prevision?.siSePierde ?? 0),
      votacion: {
        escanos: camara?.escanos ?? 0,
        ...votos,
        ...(seVota ? {} : { decreto: true }),
        cambios: [],
        dinero: 0,
        ley: 'industria',
      },
      industria: {
        ...loPedido(pide),
        coste: Math.round(anual * estado.economia.nivelPrecios),
        anios,
      },
    },
  );
}

/** Lo que costaría al año reforzar un plan (dólares corrientes); null si no se puede. */
export function costeDeReforzar(
  estado: ConRamas,
  plan: PlanIndustrial,
  fecha: string,
): number | null {
  if (plan.resultado || plan.refuerzo || !seSabe(plan, fecha) || avanceDe(plan, fecha) > 0.8)
    return null;
  return plan.anual * config.refuerzo * estado.economia.nivelPrecios;
}
function reforzar(
  partida: Partida,
  pais: string,
  estado: ConRamas,
  id: string,
): Acontecimiento | null {
  const { fecha } = partida;
  const plan = enMarcha(estado).find((p) => p.id === id);
  const coste = plan && costeDeReforzar(estado, plan, fecha);
  if (!plan || !coste) return null;
  plan.refuerzo = true;
  plan.anual = Math.round(plan.anual * (1 + config.refuerzo));
  plan.nota = Math.round(1e3 * entre(plan.nota + config.nota.refuerzo, 0, 1)) / 1e3;
  return anotarDecision(partida, pais, 'planReforzado', {
    fecha,
    popularidad: 0.2,
    industria: { ...loPedido(plan), coste: Math.round(coste) },
  });
}
function cancelar(
  partida: Partida,
  pais: string,
  estado: ConRamas,
  id: string,
  fecha: string,
): Acontecimiento | null {
  const { ramas: r } = estado;
  const plan = enMarcha(estado).find((p) => p.id === id);
  if (!plan) return null;
  // (Queda una parte de lo que ya había crecido; lo que se ha cerrado no vuelve a abrir.)
  const x = r.mejoras?.[plan.rama];
  if (x?.sube && plan.lleva > 0) {
    x.sube =
      Math.round(
        1e5 * (((1 + x.sube) * (1 + plan.lleva * config.cancela.queda)) / (1 + plan.lleva) - 1),
      ) / 1e5;
  }
  r.planes = r.planes!.filter((p) => p !== plan);
  if (!r.planes.length) delete r.planes;
  return anotarDecision(partida, pais, 'planCancelado', {
    fecha,
    popularidad: -decimas(config.cancela.popularidad * (0.5 + avanceDe(plan, fecha))),
    industria: { ...loPedido(plan), coste: plan.gastado },
  });
}
/** Decide sobre los planes industriales, sin votación. Null si no se puede. */
export function decidirIndustria(
  partida: Partida,
  pais: string,
  accion: AccionIndustria,
  azar: Azar,
): Acontecimiento | null {
  const estado = partida.paises[pais];
  if (!conRamas(estado)) return null;
  if ('plan' in accion) return aprobarPlan(partida, pais, accion.plan, azar);
  if ('refuerza' in accion) return reforzar(partida, pais, estado, accion.refuerza);
  return cancelar(partida, pais, estado, accion.cancela, partida.fecha);
}

// ── Los demás países ──

function comoIa(partida: Partida, pais: string, estado: ConRamas, fecha: string, azar: Azar): void {
  const { presupuesto, economia } = estado;
  const saldo =
    (totalIngresos(presupuesto) - totalGastos(presupuesto)) / Math.max(1, pibNominal(economia));
  const suyos = enMarcha(estado);
  for (const plan of suyos) {
    const mal = seSabe(plan, fecha) && resultadoDe(comoVa(plan)) === 'mal';
    if (azar.probabilidad(saldo < 2 * I.saldo ? 0.4 : mal ? 0.2 : I.cancela / 4)) {
      cancelar(partida, pais, estado, plan.id, fecha);
    }
  }
  if (saldo < I.saldo || estado.mercado?.quiebra || suyos.length >= I.maximo) return;
  if (!azar.probabilidad(I.plan)) return;
  const clase: ClasePlan = azar.probabilidad(0.2)
    ? 'reconvierte'
    : azar.probabilidad(0.4)
      ? 'crea'
      : 'moderniza';
  const seEquivoca = azar.probabilidad(I.yerra);
  const tamano: TamanoPlan = azar.probabilidad(0.55)
    ? 'pequeno'
    : azar.probabilidad(0.75)
      ? 'mediano'
      : 'grande';
  const zonas = zonasDe(estado);
  const pide = (rama: Rama): PidePlan => ({
    clase,
    rama,
    region: seEquivoca ? azar.elegir(zonas) : mejorRegion(estado, clase, rama),
    tamano,
  });
  const valores = valoresDeRamas(pais, estado);
  const pesos = RAMAS_CON_PLAN.map((rama) => {
    if (impideIndustria(estado, pais, { clase, rama, region: zonas[0]!, tamano }, fecha)) return 0;
    const { nota } = encajeDe(pais, estado, rama);
    if (seEquivoca) return 1;
    if (clase === 'crea') return nota ** 6;
    return (
      Math.sqrt(valores[sitioDeRama(rama)]!) *
      (clase === 'reconvierte' ? (1 - nota) ** 4 : nota ** 4)
    );
  });
  let resto = azar.siguiente() * suma(pesos);
  const rama = RAMAS_CON_PLAN.find((_, i) => (resto -= pesos[i]!) <= 0 && pesos[i]! > 0);
  if (rama) aprobarPlan(partida, pais, pide(rama), azar, fecha);
}

// ── El mes ──

/** Un mes de los planes de un país: los que acaban, los que van mal y el empleo de cada región. */
export function pasarPlanes(
  partida: Partida,
  pais: string,
  estado: ConRamas,
  fecha: string,
  azar: Azar,
): void {
  const propio = pais === partida.jugador.paisId;
  const { acaban, malos } = mesDePlanes(estado, pais, fecha);
  for (const plan of acaban) {
    const resultado = plan.resultado!;
    const hecho = anotarDecision(partida, pais, 'planIndustrialAcaba', {
      fecha,
      popularidad: plan.clase === 'reconvierte' ? G.alAcabar[resultado] / 2 : G.alAcabar[resultado],
      industria: {
        ...loPedido(plan),
        resultado,
        coste: plan.gastado,
        empleos: empleosDelPlan(estado, pais, plan),
      },
    });
    if (propio) avisar(partida, hecho, false);
  }
  if (propio) {
    for (const plan of malos) {
      const hecho = anotarDecision(partida, pais, 'planIndustrialMal', {
        fecha,
        popularidad: -0.3,
        industria: { ...loPedido(plan), coste: plan.gastado },
      });
      avisar(partida, hecho, true);
    }
  } else if (fecha.slice(5, 7) === '03') comoIa(partida, pais, estado, fecha, azar);
  if (estado.ramas.cierres) {
    const desde = sumarMeses(fecha, -config.cierre.dura);
    estado.ramas.cierres = estado.ramas.cierres.filter((x) => x.fecha > desde);
    if (!estado.ramas.cierres.length) delete estado.ramas.cierres;
  }
  if (
    estado.territorio &&
    (estado.ramas.planes || estado.ramas.cierres || estado.territorio.industria)
  ) {
    empleoPorRegiones(estado, pais, fecha);
  }
}

/** Se hunde un sector y nadie hace nada: cierran fábricas donde más hay, y sube el paro. Null si no pasa. */
export function cerrarFabricas(
  estado: ConRamas,
  pais: string,
  rama: Rama,
  cae: number,
  fecha: string,
): { region: string; personas: number } | null {
  if (!RAMAS_CON_PLAN.includes(rama) || planDe(estado, rama)) return null;
  if ((estado.ramas.ayudas?.[rama]?.nivel ?? 0) > 0) return null;
  const { empleos } = trabajoDeRamas(estado, valoresDeRamas(pais, estado));
  const total = Math.max(1, suma(empleos));
  const { paro, maximo } = config.cierre;
  const parte = Math.min(maximo, (paro * Math.abs(cae) * empleos[sitioDeRama(rama)]!) / total);
  const region = dondeEsta(estado, rama)[0]?.[0] ?? '';
  const personas = Math.round(parte * total);
  cambiarEmpleo(estado.economia, -parte);
  estado.ramas.cierres = [...(estado.ramas.cierres ?? []), { rama, region, personas, fecha }];
  return { region, personas };
}
export const POPULARIDAD_DE_CERRAR = config.cierre.popularidad;
