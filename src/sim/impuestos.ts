/**
 * Los impuestos (Fases 21 y 24; GDD 6.3), con las tasas, los copagos y las multas de cada
 * ministerio. Cada uno tiene sus parámetros (tramos, tipos) y recauda según su tipo medio con una
 * curva de Laffer suave: subirlo recauda más hasta un punto y luego menos. Lo que pagan de más los
 * hogares sale de su consumo; lo que pagan las empresas, de su inversión; y algunas tasas cambian
 * el servicio de su ministerio.
 *
 * Los ingresos del presupuesto siguen en siete categorías (renta, sociedades, consumo…): el tipo
 * efectivo de cada una sale de los impuestos que tiene dentro, así que la economía, la deuda y las
 * crisis los notan sin saber cuáles son.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/impuestos.json.
 */
import { arancelComun2010 } from './tratados';
import config from './config/impuestos.json';
import type { NivelRenta } from './economia';
import type { Ingreso, Ministerio } from './presupuesto';
import type { Postura } from './decisiones-ia';

/** Todos, en el orden en que se enseñan. Se añade uno en el JSON (y sus textos y su icono). */
export type Impuesto = keyof typeof config.impuestos;
export const IMPUESTOS = Object.keys(config.impuestos) as Impuesto[];
/** Los que tienen parámetros propios; los demás, un solo tipo. */
export type ImpuestoSimple = Exclude<Impuesto, 'irpf' | 'sociedades' | 'cotizaciones' | 'iva'>;

export type ClaseImpuesto = 'impuesto' | 'tasa' | 'recargo' | 'copago' | 'canon' | 'multa';
/** Los grupos que pagan (tarea f24-t1). */
export type GrupoPagador = keyof typeof config.grupos;

export interface DefinicionImpuesto {
  /** De qué ministerio es: en su pestaña se ve y se cambia. */
  ministerio: Ministerio;
  clase: ClaseImpuesto;
  categoria: Ingreso;
  grupo: string;
  /** Tipo medio con el que más recauda (%), en un país rico. */
  pico: number;
  maximo: number;
  /** Desde cuándo vale un cambio: el mes siguiente o el 1 de enero. */
  cuando: 'mes' | 'enero';
  /** Lo que recaudaría en % del PIB por punto (0: solo lo tiene quien ya lo tenía). */
  nuevo: number;
  unidad: string;
  /** Quién lo paga. */
  afecta: GrupoPagador[];
  /** Puntos de calidad del servicio de su ministerio, al ir de 0 a su pico. */
  servicio?: number;
  en2010?: { tipos: number[]; parte: number; paises?: string[] };
}
export const DEFINICIONES = config.impuestos as unknown as Record<Impuesto, DefinicionImpuesto>;
export const GRUPOS = config.grupos as Record<
  GrupoPagador,
  { voto: number; hogares: number; empresas: number }
>;
export const MAXIMO_TRAMOS = config.maximoTramos;

/** Un tramo del IRPF: desde cuántas veces el sueldo medio, y a qué tipo (%). */
export interface TramoIrpf {
  desde: number;
  tipo: number;
}

/** Los parámetros de los impuestos de un país (en %, como los ve el jugador). */
export interface ParametrosImpuestos {
  /** El primer tramo empieza en el mínimo exento. */
  irpf: TramoIrpf[];
  sociedades: { general: number; pymes: number };
  iva: { general: number; reducido: number; superreducido: number };
  cotizaciones: { empresa: number; trabajador: number };
  /** (Los que no están, a 0.) */
  simples: Partial<Record<ImpuestoSimple, number>>;
}

export interface ImpuestosPais extends ParametrosImpuestos {
  /** Los que existen (los demás se pueden crear). */
  activos: Partial<Record<Impuesto, boolean>>;
  /** Lo que recauda cada uno de los de 2010 por cada punto (de los demás, `rendimientoDe`). */
  rendimiento: Partial<Record<Impuesto, number>>;
  /** El tipo medio con el que más recauda, si no es el de su nivel de renta (`picoDe`). */
  picos: Partial<Record<Impuesto, number>>;
  /** El nivel de renta y lo que pesa cada base en el PIB, para los que se creen. */
  nivel: NivelRenta;
  pesos: Record<Ingreso, number>;
  /** Lo que recauda cada categoría aparte de estos impuestos (tipo efectivo; no se decide). */
  resto: Record<Ingreso, number>;
  /** Cómo de desiguales son los sueldos (para el tipo medio del IRPF). */
  desigualdad: number;
  /** Los recién creados: los meses que faltan para que recauden todo lo suyo (tarea f21-t2). */
  estreno: Partial<Record<Impuesto, number>>;
  /** Lo que se perdía de media en 2010 (para la economía sumergida). */
  perdida2010: number;
  /** Lo que sus tasas quitaban o daban al servicio de cada ministerio en 2010 (tarea f24-t1). */
  servicios2010: Partial<Record<Ministerio, number>>;
}

/** El tipo medio con el que más recauda un impuesto en un país (%). */
export const picoDe = (i: Pick<ImpuestosPais, 'picos' | 'nivel'>, k: Impuesto): number =>
  i.picos[k] ?? DEFINICIONES[k].pico * config.picoPorNivel[i.nivel];

/** Lo que recauda un impuesto por cada punto, sobre la base de su categoría. */
export const rendimientoDe = (
  i: Pick<ImpuestosPais, 'rendimiento' | 'pesos'>,
  k: Impuesto,
): number =>
  i.rendimiento[k] ??
  DEFINICIONES[k].nuevo / 100 / Math.max(0.05, i.pesos[DEFINICIONES[k].categoria]);

/** ¿Se puede crear en un país que no lo tiene? (No, si no hay de qué: petróleo.) */
export const sePuedeCrear = (
  i: Pick<ImpuestosPais, 'rendimiento' | 'pesos'>,
  k: Impuesto,
): boolean => rendimientoDe(i, k) > 0;

/** Los parámetros de un impuesto: los tramos, sus tipos o su único tipo. */
export type ValorImpuesto =
  | ParametrosImpuestos['irpf']
  | ParametrosImpuestos['sociedades']
  | ParametrosImpuestos['iva']
  | ParametrosImpuestos['cotizaciones']
  | number;

/** Sueldos (en veces el medio) de grupos iguales de trabajadores, de menos a más. */
const sueldosVistos = new Map<number, readonly number[]>();
function sueldosPorGrupo(desigualdad: number): readonly number[] {
  // (Hay una desigualdad por nivel de renta: se calcula una vez.)
  const vistos = sueldosVistos.get(desigualdad);
  if (vistos) return vistos;
  // Los centros de 20 grupos de una lognormal de media 1 (con la inversa de la normal de Acklam,
  // simplificada: basta con esta precisión).
  const grupos = 20;
  const inversa = (p: number): number => {
    const q = p < 0.5 ? p : 1 - p;
    const r = Math.sqrt(-2 * Math.log(q));
    const x =
      r -
      (2.515517 + 0.802853 * r + 0.010328 * r * r) /
        (1 + 1.432788 * r + 0.189269 * r * r + 0.001308 * r ** 3);
    return p < 0.5 ? -x : x;
  };
  const sueldos = Array.from({ length: grupos }, (_, i) =>
    Math.exp(desigualdad * inversa((i + 0.5) / grupos)),
  );
  const media = sueldos.reduce((a, b) => a + b, 0) / grupos;
  const relativos = sueldos.map((s) => s / media);
  sueldosVistos.set(desigualdad, relativos);
  return relativos;
}

/** Lo que paga de IRPF un sueldo (los dos, en veces el medio). */
export function cuotaIrpf(sueldo: number, tramos: readonly TramoIrpf[]): number {
  let cuota = 0;
  for (let i = 0; i < tramos.length; i++) {
    const { desde, tipo } = tramos[i]!;
    if (sueldo <= desde) break;
    const hasta = tramos[i + 1]?.desde ?? Infinity;
    cuota += (Math.min(sueldo, hasta) - desde) * (tipo / 100);
  }
  return cuota;
}

/** El tipo medio (%) de un impuesto con unos parámetros: lo que se paga de verdad sobre su base. */
export function tipoMedio(
  impuesto: Impuesto,
  p: ParametrosImpuestos,
  desigualdad: number = config.desigualdad.alto,
): number {
  switch (impuesto) {
    case 'irpf': {
      const sueldos = sueldosPorGrupo(desigualdad);
      return (sueldos.reduce((t, s) => t + cuotaIrpf(s, p.irpf), 0) / sueldos.length) * 100;
    }
    case 'sociedades': {
      const [general, pymes] = config.pesosSociedades as [number, number];
      return general * p.sociedades.general + pymes * p.sociedades.pymes;
    }
    case 'iva': {
      const [general, reducido, superreducido] = config.pesosIva as [number, number, number];
      return (
        general * p.iva.general + reducido * p.iva.reducido + superreducido * p.iva.superreducido
      );
    }
    case 'cotizaciones':
      return p.cotizaciones.empresa + p.cotizaciones.trabajador;
    default:
      return p.simples[impuesto] ?? 0;
  }
}

/**
 * Cómo de desiguales quedan los sueldos (Gini, de 0 a 1) después del IRPF que se paga de verdad
 * (tarea f25-t1): con tramos altos para los sueldos altos, menos; con un tipo único, igual.
 */
export function desigualdadTrasIrpf(i: ImpuestosPais): number {
  const sueldos = sueldosPorGrupo(i.desigualdad);
  // Lo que se recauda frente a lo que saldría de aplicar los tramos a todos los sueldos.
  const medio = tipoMedio('irpf', i, i.desigualdad);
  const pagado = i.activos.irpf
    ? Math.min(
        1,
        (100 * tipoEfectivoDe('irpf', i) * i.pesos.rentaPersonas) /
          Math.max(1e-9, medio * config.pesoSueldosPib),
      )
    : 0;
  const netos = sueldos.map((s) => s - pagado * cuotaIrpf(s, i.irpf));
  const total = netos.reduce((a, b) => a + b, 0);
  const n = netos.length;
  if (total <= 0) return 0;
  return (2 * netos.reduce((t, x, k) => t + (k + 1) * x, 0)) / (n * total) - (n + 1) / n;
}

/** La parte del tipo que se pierde por evasión y porque se trabaja y se compra menos (de 0 a 1). */
export const perdida = (tipo: number, pico: number): number =>
  pico > 0 ? 1 - Math.exp(-((Math.max(0, tipo) / pico) ** 3) / 3) : 1;

/** Curva de Laffer suave: lo que rinde un tipo medio (sube hasta `pico` y luego baja). */
export const rinde = (tipo: number, pico: number): number =>
  Math.max(0, tipo) * (1 - perdida(tipo, pico));

/** El tipo efectivo (sobre la base de su categoría) que saca un impuesto con unos parámetros. */
export function tipoEfectivoDe(
  impuesto: Impuesto,
  i: ImpuestosPais,
  parametros: ParametrosImpuestos = i,
): number {
  if (!i.activos[impuesto]) return 0;
  const restante = (i.estreno[impuesto] ?? 0) / config.mesesEstreno;
  return (
    (1 - (1 - config.parteEstreno) * restante) *
    rendimientoDe(i, impuesto) *
    rinde(tipoMedio(impuesto, parametros, i.desigualdad), picoDe(i, impuesto))
  );
}

/** Los impuestos de cada categoría de ingresos. */
const porCategoria = new Map<Ingreso, Impuesto[]>();
for (const k of IMPUESTOS) {
  const { categoria } = DEFINICIONES[k];
  porCategoria.set(categoria, [...(porCategoria.get(categoria) ?? []), k]);
}
export const deLaCategoria = (categoria: Ingreso): readonly Impuesto[] =>
  porCategoria.get(categoria) ?? [];

/** Los que son de un ministerio (tarea f24-t1). */
export const delMinisterio = (ministerio: Ministerio): readonly Impuesto[] =>
  IMPUESTOS.filter((k) => DEFINICIONES[k].ministerio === ministerio);

const pagan = {} as Record<Impuesto, { hogares: number; empresas: number }>;
for (const k of IMPUESTOS) {
  const { afecta } = DEFINICIONES[k];
  const media = (campo: 'hogares' | 'empresas'): number =>
    afecta.reduce((t, g) => t + GRUPOS[g][campo], 0) / afecta.length;
  pagan[k] = { hogares: media('hogares'), empresas: media('empresas') };
}
/** Qué parte de un impuesto sale de los hogares y cuál de las empresas. */
export const quienPaga = (k: Impuesto): { hogares: number; empresas: number } => pagan[k];

/** Lo que pagan los hogares y las empresas en cada categoría (tipo efectivo sobre su base). */
export type Cargas = Record<'hogares' | 'empresas', Partial<Record<Ingreso, number>>>;
export const PROPENSION_INVERSION = config.propensionInversion;

/** Lo que cargan ahora los impuestos de `categorias` a los hogares y a las empresas. */
export function cargasDe(i: ImpuestosPais, categorias: readonly Ingreso[]): Cargas {
  const cargas: Cargas = { hogares: {}, empresas: {} };
  for (const categoria of categorias) {
    let hogares = 0;
    let empresas = 0;
    for (const k of deLaCategoria(categoria)) {
      const tipo = tipoEfectivoDe(k, i);
      if (tipo === 0) continue;
      const paga = quienPaga(k);
      hogares += tipo * paga.hogares;
      empresas += tipo * paga.empresas;
    }
    cargas.hogares[categoria] = hogares;
    cargas.empresas[categoria] = empresas;
  }
  return cargas;
}

/** Los puntos que un impuesto da o quita al servicio de su ministerio, con un tipo. */
export const servicioDe = (
  k: Impuesto,
  i: ImpuestosPais,
  parametros: ParametrosImpuestos = i,
): number =>
  i.activos[k] && DEFINICIONES[k].servicio
    ? DEFINICIONES[k].servicio * Math.min(1.5, tipoMedio(k, parametros) / picoDe(i, k))
    : 0;

const conServicio = new Map<Ministerio, Impuesto[]>();
for (const k of IMPUESTOS) {
  const { ministerio, servicio } = DEFINICIONES[k];
  if (servicio) conServicio.set(ministerio, [...(conServicio.get(ministerio) ?? []), k]);
}
const sumaServicio = (i: ImpuestosPais, ministerio: Ministerio): number =>
  (conServicio.get(ministerio) ?? []).reduce((t, k) => t + servicioDe(k, i), 0);

/**
 * Lo que las tasas de un ministerio cambian su servicio frente a 2010 (tarea f24-t1): un copago más
 * caro deja a gente sin ir al médico; un impuesto al tabaco evita enfermos.
 */
export function efectoEnServicio(i: ImpuestosPais, ministerio: Ministerio): number {
  const cambio = sumaServicio(i, ministerio) - (i.servicios2010?.[ministerio] ?? 0);
  return Math.min(config.maximoServicio, Math.max(-config.maximoServicio, cambio));
}
const serviciosDeAhora = (i: ImpuestosPais): Partial<Record<Ministerio, number>> =>
  Object.fromEntries([...conServicio.keys()].map((m) => [m, sumaServicio(i, m)]));

/** Lo que paga cada enfermo de lo que cuesta su atención (%); 0 si no hay copago sanitario. */
export const tipoDelCopago = (i: ImpuestosPais): number =>
  i.activos.copagoSanitario ? (i.simples.copagoSanitario ?? 0) : 0;

/** Lo que paga cada universitario de lo que cuesta su plaza (%); 0 si no hay tasas. */
export const tasaUniversitaria = (i: ImpuestosPais): number =>
  i.activos.tasasUniversitarias ? (i.simples.tasasUniversitarias ?? 0) : 0;

/** El tipo efectivo de cada categoría de ingresos, con los impuestos de ahora. */
export function tiposDeLosImpuestos(i: ImpuestosPais): Record<Ingreso, number> {
  return Object.fromEntries(
    Object.entries(i.resto).map(([categoria, resto]) => [
      categoria,
      deLaCategoria(categoria as Ingreso).reduce((t, k) => t + tipoEfectivoDe(k, i), resto),
    ]),
  ) as Record<Ingreso, number>;
}

/** El orden de los tipos de «en2010». */
const NIVELES: readonly NivelRenta[] = ['alto', 'medio-alto', 'medio-bajo', 'bajo'];

/** Qué parte de lo que recaudaba su categoría en 2010 era de un impuesto. */
const parteDe2010 = (k: Impuesto): number =>
  (config.repartos as Record<string, Record<string, number>>)[DEFINICIONES[k].categoria]?.[k] ??
  DEFINICIONES[k].en2010?.parte ??
  0;
/** Las categorías en las que queda una parte que no es de ningún impuesto. */
const CON_RESTO: readonly Ingreso[] = ['otrosImpuestos', 'otrosIngresos'];

/** Los parámetros de 2010 de un país: los suyos o los de su nivel de renta. */
export function parametrosDe2010(id: string, nivel: NivelRenta): ParametrosImpuestos {
  const base = config.tiposPorNivel[nivel];
  const suyos = config.de2010 as {
    sociedades: Record<string, number>;
    iva: Record<string, number[]>;
    irpf: Record<string, number>;
  };
  const maximo = suyos.irpf[id] ?? base.irpf;
  const redondo = (n: number): number => Math.round(n * 2) / 2;
  const irpf: TramoIrpf[] = config.planos.includes(id)
    ? [{ desde: config.minimoExento, tipo: maximo }]
    : (config.tramos as [number, number][]).map(([desde, parte]) => ({
        desde,
        tipo: redondo(maximo * parte),
      }));
  const iva = suyos.iva[id] ?? base.iva;
  const general = suyos.sociedades[id] ?? base.sociedades;
  const [empresa, trabajador] = base.cotizaciones as [number, number];
  const tiene = (k: keyof typeof config.con): number =>
    config.con[k].includes(id) ? config.extra2010[k] : 0;
  // Las tasas de cada ministerio (tarea f24-t1). Quien no cobra ni IRPF ni IVA, solo tasas.
  const conImpuestos = maximo > 0 || iva[0]! > 0;
  const suyas: Partial<Record<ImpuestoSimple, number>> = {};
  for (const k of IMPUESTOS) {
    const { en2010, clase } = DEFINICIONES[k];
    if (!en2010 || (en2010.paises && !en2010.paises.includes(id))) continue;
    if (clase === 'impuesto' && !conImpuestos) continue;
    const tipo = en2010.tipos[NIVELES.indexOf(nivel)]!;
    if (tipo > 0) suyas[k as ImpuestoSimple] = tipo;
  }
  return {
    irpf: maximo > 0 ? irpf : [],
    sociedades: { general, pymes: redondo(general * config.descuentoPymes) },
    iva: {
      general: iva[0]!,
      reducido: iva[1] ?? iva[0]!,
      superreducido: iva[2] ?? iva[1] ?? iva[0]!,
    },
    cotizaciones: { empresa, trabajador },
    simples: {
      capital: maximo > 0 ? base.capital : 0,
      patrimonio: tiene('patrimonio'),
      carburantes: base.carburantes,
      electricidad: base.electricidad,
      tabaco: base.tabaco,
      alcohol: base.alcohol,
      azucaradas: 0,
      lujo: 0,
      carbono: tiene('carbono'),
      residuos: base.residuos,
      aranceles: arancelComun2010(id) ?? base.aranceles,
      turistica: tiene('turistica'),
      financiera: 0,
      ...suyas,
    },
  };
}

/**
 * Los impuestos de un país al empezar: con los tipos de 2010, cada categoría recauda justo lo que
 * recaudó aquel año (`tipos`, el efectivo de cada una). `pesoDelPib`: la base de cada categoría
 * entre el PIB (para lo que rendiría un impuesto que aún no existe).
 */
export function impuestosIniciales(
  id: string,
  nivel: NivelRenta,
  tipos: Record<Ingreso, number>,
  pesoDelPib: Record<Ingreso, number>,
): ImpuestosPais {
  const parametros = parametrosDe2010(id, nivel);
  const desigualdad = config.desigualdad[nivel];
  const impuestos: ImpuestosPais = {
    ...parametros,
    activos: {},
    rendimiento: {},
    picos: {},
    nivel,
    pesos: { ...pesoDelPib },
    resto: Object.fromEntries(Object.keys(tipos).map((c) => [c, 0])) as Record<Ingreso, number>,
    desigualdad,
    estreno: {},
    perdida2010: 0,
    servicios2010: {},
  };
  for (const categoria of Object.keys(tipos) as Ingreso[]) {
    const existentes = deLaCategoria(categoria).filter(
      (k) =>
        parteDe2010(k) > 0 && tipoMedio(k, parametros, desigualdad) > 0 && tipos[categoria] > 0,
    );
    const total = existentes.reduce((t, k) => t + parteDe2010(k), 0);
    // En las de «CON_RESTO» queda una parte fija; en las demás, todo es de sus impuestos.
    const escala = CON_RESTO.includes(categoria)
      ? Math.min(1, 0.98 / Math.max(total, 0.01))
      : total > 0
        ? 1 / total
        : 0;
    for (const k of existentes)
      estrenar2010(impuestos, k, tipos[categoria] * parteDe2010(k) * escala);
    impuestos.resto[categoria] = Math.max(0, tipos[categoria] * (1 - total * escala));
  }
  impuestos.servicios2010 = serviciosDeAhora(impuestos);
  impuestos.perdida2010 = perdidaMedia(impuestos);
  return impuestos;
}

/** Un impuesto que ya existía en 2010: su pico y lo que rinde, para que recaude `efectivo`. */
function estrenar2010(i: ImpuestosPais, k: Impuesto, efectivo: number): void {
  const medio = tipoMedio(k, i, i.desigualdad);
  const minimo = medio / config.margenPico;
  if (minimo > picoDe(i, k)) i.picos[k] = minimo;
  i.activos[k] = true;
  i.rendimiento[k] = efectivo / rinde(medio, picoDe(i, k));
}

/**
 * Los de una partida anterior a la v0.25 (tarea f24-t1): las tasas que ya se cobraban salen de lo
 * que no era de ningún impuesto, así que cada categoría recauda lo mismo que antes.
 */
export function ampliarImpuestos(
  i: ImpuestosPais,
  id: string,
  nivel: NivelRenta,
  pesoDelPib: Record<Ingreso, number>,
): void {
  i.nivel = nivel;
  i.pesos = { ...pesoDelPib };
  const { simples } = parametrosDe2010(id, nivel);
  const ahora = tiposDeLosImpuestos(i);
  for (const categoria of CON_RESTO) {
    const nuevos = deLaCategoria(categoria).filter(
      (k) => DEFINICIONES[k].en2010 && !(k in i.activos) && (simples[k as ImpuestoSimple] ?? 0) > 0,
    );
    const total = nuevos.reduce((t, k) => t + parteDe2010(k), 0) * ahora[categoria];
    if (total <= 0 || i.resto[categoria] <= 0) continue;
    const escala = Math.min(1, (0.98 * i.resto[categoria]) / total);
    for (const k of nuevos) {
      i.simples[k as ImpuestoSimple] = simples[k as ImpuestoSimple]!;
      estrenar2010(i, k, ahora[categoria] * parteDe2010(k) * escala);
    }
    i.resto[categoria] -= total * escala;
  }
  i.servicios2010 = serviciosDeAhora(i);
}

/**
 * Los de una partida anterior a la v0.58: los países de una unión aduanera pasan a cobrar el arancel
 * de su unión, y siguen recaudando lo mismo.
 */
export function igualarArancel(i: ImpuestosPais, id: string): void {
  const comun = arancelComun2010(id);
  const deNivel = config.tiposPorNivel[i.nivel].aranceles;
  if (comun === undefined || comun === deNivel || i.simples.aranceles !== deNivel) return;
  const recauda = tiposDeLosImpuestos(i).aranceles - i.resto.aranceles;
  i.simples.aranceles = comun;
  if (i.activos.aranceles) estrenar2010(i, 'aranceles', recauda);
}

/**
 * Sube (o baja) todos los tipos por igual: lo que hace el ajuste de un rescate y la IA. Con `tope`,
 * no sube los que ya pasan de esa parte de su pico (subirlos apenas daría dinero).
 */
export function multiplicarTipos(i: ImpuestosPais, factor: number, tope = Infinity): void {
  const por = (n: number, maximo: number): number => Math.min(maximo, Math.max(0, n * factor));
  const cabe = (k: Impuesto): boolean =>
    factor <= 1 || tipoMedio(k, i, i.desigualdad) < tope * picoDe(i, k);
  if (cabe('irpf')) {
    for (const tramo of i.irpf) tramo.tipo = por(tramo.tipo, DEFINICIONES.irpf.maximo);
  }
  for (const grupo of ['sociedades', 'iva', 'cotizaciones'] as const) {
    if (!cabe(grupo)) continue;
    const tipos = i[grupo] as Record<string, number>;
    for (const k of Object.keys(tipos)) tipos[k] = por(tipos[k]!, DEFINICIONES[grupo].maximo);
  }
  for (const k of Object.keys(i.simples) as ImpuestoSimple[]) {
    // (Los aranceles son cosa de la política comercial: Fase 57.)
    if (k !== 'aranceles' && cabe(k)) i.simples[k] = por(i.simples[k]!, DEFINICIONES[k].maximo);
  }
}

// ── Cambiar los impuestos (tarea f21-t2) ──

const entre = (n: unknown, maximo: number): number =>
  typeof n === 'number' && Number.isFinite(n) ? Math.min(maximo, Math.max(0, n)) : 0;

/** Los parámetros de un impuesto (una copia). */
export function valorDelImpuesto(i: ParametrosImpuestos, k: Impuesto): ValorImpuesto {
  if (k === 'irpf' || k === 'sociedades' || k === 'iva' || k === 'cotizaciones') {
    return structuredClone(i[k]);
  }
  return i.simples[k] ?? 0;
}

/** Los parámetros con un impuesto cambiado, dentro de sus límites (sin tocar los de antes). */
export function conImpuesto(
  i: ParametrosImpuestos,
  k: Impuesto,
  valor: ValorImpuesto,
): ParametrosImpuestos {
  const { maximo } = DEFINICIONES[k];
  const nuevo: ParametrosImpuestos = {
    irpf: i.irpf,
    sociedades: i.sociedades,
    iva: i.iva,
    cotizaciones: i.cotizaciones,
    simples: { ...i.simples },
  };
  if (k === 'irpf') {
    if (!Array.isArray(valor)) return nuevo;
    // Los tramos, en orden y sin dos que empiecen en el mismo sueldo.
    const tramos = valor
      .map((t) => ({ desde: entre(t.desde, 100), tipo: entre(t.tipo, maximo) }))
      .sort((a, b) => a.desde - b.desde)
      .filter((t, n, todos) => n === 0 || t.desde > todos[n - 1]!.desde)
      .slice(0, MAXIMO_TRAMOS);
    nuevo.irpf = tramos;
  } else if (k === 'sociedades' || k === 'iva' || k === 'cotizaciones') {
    if (typeof valor !== 'object' || Array.isArray(valor)) return nuevo;
    const dados = valor as Record<string, unknown>;
    const antes = i[k] as Record<string, number>;
    (nuevo as unknown as Record<string, unknown>)[k] = Object.fromEntries(
      Object.keys(antes).map((x) => [x, x in dados ? entre(dados[x], maximo) : antes[x]]),
    );
  } else {
    nuevo.simples[k] = entre(valor, maximo);
  }
  return nuevo;
}

/** Cambia un impuesto que ya existe. */
export function cambiarImpuesto(i: ImpuestosPais, k: Impuesto, valor: ValorImpuesto): void {
  Object.assign(i, conImpuesto(i, k, valor));
}

/** Lo que recaudaría un impuesto al año con un valor, ya en marcha y con la economía de hoy. */
export function recaudacionCon(
  impuesto: Impuesto,
  valor: ValorImpuesto | null,
  impuestos: ImpuestosPais,
  bases: Record<Ingreso, number>,
): number {
  if (valor === null) return 0;
  const enMarcha: ImpuestosPais = {
    ...impuestos,
    activos: { ...impuestos.activos, [impuesto]: true },
    estreno: {},
  };
  return (
    tipoEfectivoDe(impuesto, enMarcha, conImpuesto(impuestos, impuesto, valor)) *
    bases[DEFINICIONES[impuesto].categoria]
  );
}

/** Con qué tipo se propone uno nuevo: la cuarta parte del que más recauda, redondeado. */
export function propuestaDe(k: Impuesto): number {
  const cuarta = DEFINICIONES[k].pico / 4;
  const paso = cuarta >= 5 ? 1 : cuarta >= 1 ? 0.5 : 0.1;
  return Math.max(paso, Math.round(Math.round(cuarta / paso) * paso * 10) / 10);
}

/** Estrena un impuesto nuevo: al principio recauda solo una parte. */
export function crearImpuesto(i: ImpuestosPais, k: Impuesto, valor: ValorImpuesto): void {
  if (!i.activos[k]) i.estreno[k] = config.mesesEstreno;
  i.activos[k] = true;
  cambiarImpuesto(i, k, valor);
}

export function quitarImpuesto(i: ImpuestosPais, k: Impuesto): void {
  i.activos[k] = false;
  delete i.estreno[k];
}

/** Pasa un mes para los impuestos recién creados. */
export function avanzarEstrenos(i: ImpuestosPais): void {
  for (const k of Object.keys(i.estreno) as Impuesto[]) {
    const quedan = i.estreno[k]! - 1;
    if (quedan > 0) i.estreno[k] = quedan;
    else delete i.estreno[k];
  }
}

/** Los que se deciden en otra pantalla: los aranceles, con el comercio (Fase 57). */
export const DECIDIDOS_APARTE: ReadonlySet<Impuesto> = new Set(['aranceles']);
/** Meses que tarda en ponerse en marcha un impuesto nuevo. */
export const MESES_CREAR = config.mesesCrear;

/** Lo que se pierde de media en los impuestos que más se evaden: trabajo y consumo. */
function perdidaMedia(i: ImpuestosPais): number {
  const cuentan = (['irpf', 'iva', 'cotizaciones'] as const).filter((k) => i.activos[k]);
  if (cuentan.length === 0) return 0;
  return (
    cuentan.reduce((t, k) => t + perdida(tipoMedio(k, i, i.desigualdad), picoDe(i, k)), 0) /
    cuentan.length
  );
}

/** La economía sumergida de un país, en tanto por uno de su PIB. */
export function economiaSumergida(
  i: ImpuestosPais,
  nivel: NivelRenta,
  /** El servicio de Economía y Hacienda (de 0 a 100): con más inspección, menos. */
  servicio: number,
): number {
  const s = config.sumergida;
  const total =
    s[nivel] +
    s.porPresion * (perdidaMedia(i) - i.perdida2010) -
    s.porServicio * (servicio / 100 - 0.5);
  return Math.min(s.maximo, Math.max(s.minimo, total));
}

/** Lo que hace la IA con sus impuestos cada enero (Fase 21), según su déficit y su postura. */
export function impuestosDeLaIa(i: ImpuestosPais, deficit: number, postura: Postura): void {
  const { ia } = config;
  if (postura === 'derroche') multiplicarTipos(i, 1 - ia.populista);
  else if (postura === 'prudente' && deficit >= ia.deficitSubir) {
    multiplicarTipos(i, 1 + ia.subida, ia.topePico);
  } else if (postura === 'prudente' && deficit < 0) multiplicarTipos(i, 1 - ia.bajada);
}
