/**
 * Los impuestos (Fase 21; GDD 6.3). Cada uno tiene sus parámetros (tramos, tipos) y recauda según su
 * tipo medio con una curva de Laffer suave: subirlo recauda más hasta un punto y luego menos.
 *
 * Los ingresos del presupuesto siguen en siete categorías (renta, sociedades, consumo…): el tipo
 * efectivo de cada una sale de los impuestos que tiene dentro, así que la economía, la deuda y las
 * crisis los notan sin saber cuáles son.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/impuestos.json.
 */
import config from './config/impuestos.json';
import type { NivelRenta } from './economia';
import type { Ingreso } from './presupuesto';
import type { Postura } from './decisiones-ia';

export const IMPUESTOS = [
  'irpf',
  'capital',
  'patrimonio',
  'sociedades',
  'cotizaciones',
  'iva',
  'carburantes',
  'electricidad',
  'tabaco',
  'alcohol',
  'azucaradas',
  'lujo',
  'carbono',
  'residuos',
  'aranceles',
  'turistica',
  'financiera',
] as const;
export type Impuesto = (typeof IMPUESTOS)[number];
/** Los que tienen parámetros propios; los demás, un solo tipo. */
export type ImpuestoSimple = Exclude<Impuesto, 'irpf' | 'sociedades' | 'cotizaciones' | 'iva'>;

export interface DefinicionImpuesto {
  categoria: Ingreso;
  grupo: string;
  /** Tipo medio con el que más recauda (%), en un país rico. */
  pico: number;
  maximo: number;
  /** Desde cuándo vale un cambio: el mes siguiente o el 1 de enero. */
  cuando: 'mes' | 'enero';
  nuevo: number;
  unidad: string;
}
export const DEFINICIONES = config.impuestos as Record<Impuesto, DefinicionImpuesto>;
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
  simples: Record<ImpuestoSimple, number>;
}

export interface ImpuestosPais extends ParametrosImpuestos {
  /** Los que existen (los demás se pueden crear). */
  activos: Record<Impuesto, boolean>;
  /** Lo que recauda cada uno por cada punto, sobre la base de su categoría. */
  rendimiento: Record<Impuesto, number>;
  /** El tipo medio con el que más recauda cada uno en este país (%). */
  picos: Record<Impuesto, number>;
  /** Lo que recauda cada categoría aparte de estos impuestos (tipo efectivo; no se decide). */
  resto: Record<Ingreso, number>;
  /** Cómo de desiguales son los sueldos (para el tipo medio del IRPF). */
  desigualdad: number;
  /** Los recién creados: los meses que faltan para que recauden todo lo suyo (tarea f21-t2). */
  estreno: Partial<Record<Impuesto, number>>;
  /** Lo que se perdía de media en 2010 (para la economía sumergida). */
  perdida2010: number;
}

/** Los parámetros de un impuesto: los tramos, sus tipos o su único tipo. */
export type ValorImpuesto =
  | ParametrosImpuestos['irpf']
  | ParametrosImpuestos['sociedades']
  | ParametrosImpuestos['iva']
  | ParametrosImpuestos['cotizaciones']
  | number;

/** Sueldos (en veces el medio) de grupos iguales de trabajadores, de menos a más. */
function sueldosPorGrupo(desigualdad: number): number[] {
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
  return sueldos.map((s) => s / media);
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
      return p.simples[impuesto];
  }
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
    i.rendimiento[impuesto] *
    rinde(tipoMedio(impuesto, parametros, i.desigualdad), i.picos[impuesto])
  );
}

/** Los impuestos de cada categoría de ingresos. */
export const deLaCategoria = (categoria: Ingreso): readonly Impuesto[] =>
  IMPUESTOS.filter((k) => DEFINICIONES[k].categoria === categoria);

/** El tipo efectivo de cada categoría de ingresos, con los impuestos de ahora. */
export function tiposDeLosImpuestos(i: ImpuestosPais): Record<Ingreso, number> {
  return Object.fromEntries(
    Object.entries(i.resto).map(([categoria, resto]) => [
      categoria,
      deLaCategoria(categoria as Ingreso).reduce((t, k) => t + tipoEfectivoDe(k, i), resto),
    ]),
  ) as Record<Ingreso, number>;
}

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
      aranceles: base.aranceles,
      turistica: tiene('turistica'),
      financiera: 0,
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
  const medios = Object.fromEntries(
    IMPUESTOS.map((k) => [k, tipoMedio(k, parametros, desigualdad)]),
  ) as Record<Impuesto, number>;
  const picos = Object.fromEntries(
    IMPUESTOS.map((k) => [
      k,
      Math.max(DEFINICIONES[k].pico * config.picoPorNivel[nivel], medios[k] / config.margenPico),
    ]),
  ) as Record<Impuesto, number>;
  const activos = {} as Record<Impuesto, boolean>;
  const rendimiento = {} as Record<Impuesto, number>;
  const resto = Object.fromEntries(Object.keys(tipos).map((c) => [c, 0])) as Record<
    Ingreso,
    number
  >;
  for (const categoria of Object.keys(tipos) as Ingreso[]) {
    const reparto = ((config.repartos as Record<string, Record<string, number>>)[categoria] ??
      {}) as Partial<Record<Impuesto, number>>;
    const suyos = deLaCategoria(categoria);
    const existentes = suyos.filter(
      (k) => (reparto[k] ?? 0) > 0 && medios[k] > 0 && tipos[categoria] > 0,
    );
    const total = existentes.reduce((t, k) => t + reparto[k]!, 0);
    // En «otros impuestos» queda una parte fija; en las demás, todo es de sus impuestos.
    const escala = categoria === 'otrosImpuestos' ? 1 : total > 0 ? 1 / total : 0;
    for (const k of suyos) {
      activos[k] = existentes.includes(k);
      rendimiento[k] = activos[k]
        ? (tipos[categoria] * reparto[k]! * escala) / rinde(medios[k], picos[k])
        : DEFINICIONES[k].nuevo / 100 / Math.max(0.05, pesoDelPib[categoria]);
    }
    resto[categoria] = Math.max(0, tipos[categoria] * (1 - total * escala));
  }
  const impuestos: ImpuestosPais = {
    ...parametros,
    activos,
    rendimiento,
    picos,
    resto,
    desigualdad,
    estreno: {},
    perdida2010: 0,
  };
  impuestos.perdida2010 = perdidaMedia(impuestos);
  return impuestos;
}

/**
 * Sube (o baja) todos los tipos por igual: lo que hace el ajuste de un rescate y la IA. Con `tope`,
 * no sube los que ya pasan de esa parte de su pico (subirlos apenas daría dinero).
 */
export function multiplicarTipos(i: ImpuestosPais, factor: number, tope = Infinity): void {
  const por = (n: number, maximo: number): number => Math.min(maximo, Math.max(0, n * factor));
  const cabe = (k: Impuesto): boolean =>
    factor <= 1 || tipoMedio(k, i, i.desigualdad) < tope * i.picos[k];
  if (cabe('irpf')) {
    for (const tramo of i.irpf) tramo.tipo = por(tramo.tipo, DEFINICIONES.irpf.maximo);
  }
  for (const grupo of ['sociedades', 'iva', 'cotizaciones'] as const) {
    if (!cabe(grupo)) continue;
    const tipos = i[grupo] as Record<string, number>;
    for (const k of Object.keys(tipos)) tipos[k] = por(tipos[k]!, DEFINICIONES[grupo].maximo);
  }
  for (const k of Object.keys(i.simples) as ImpuestoSimple[]) {
    if (cabe(k)) i.simples[k] = por(i.simples[k], DEFINICIONES[k].maximo);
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
  return i.simples[k];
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

/** Meses que tarda en ponerse en marcha un impuesto nuevo. */
export const MESES_CREAR = config.mesesCrear;

/** Lo que se pierde de media en los impuestos que más se evaden: trabajo y consumo. */
function perdidaMedia(i: ImpuestosPais): number {
  const cuentan = (['irpf', 'iva', 'cotizaciones'] as const).filter((k) => i.activos[k]);
  if (cuentan.length === 0) return 0;
  return (
    cuentan.reduce((t, k) => t + perdida(tipoMedio(k, i, i.desigualdad), i.picos[k]), 0) /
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
