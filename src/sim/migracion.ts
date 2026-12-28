/**
 * La migración entre países (tarea f35-t2). Empieza con lo que llegaba y se iba de cada país en 2010 y
 * cambia cada mes:
 *
 * - **Se quiere ir** más gente de donde sube el paro, baja la renta frente a la del mundo o empeora la
 *   seguridad, y **se quiere ir a** donde pasa lo contrario. Lo que llega a unos países sale de otros.
 * - **Cada Gobierno decide** cuántos entran con permiso, cuántos de ellos con visado de trabajo, qué
 *   parte del asilo acepta, cuánto gasta en integración y a cuántos expulsa. Quien no puede entrar con
 *   permiso a veces entra sin él, o prueba en otro país.
 * - **Lo que cambia en el país:** quien llega con trabajo produce desde el primer día; los demás tardan
 *   más. Con mucho paro, parte no encuentra trabajo. Si llegan muchos de golpe, sin trabajo y sin dinero
 *   para integrarlos, la convivencia empeora y con ella la popularidad.
 *
 * Motor puro, sin azar; parámetros en src/sim/config/migracion.json.
 */
import type { DemografiaPais } from '../datos/paises';
import config from './config/migracion.json';
import { enEdadDeTrabajar, habitantes, type Demografia } from './demografia';
import { cambiarEmpleo, golpear, pibNominal, type EconomiaPais } from './economia';
import { TRABAJAN_DE_MAS } from './familias';
import type { EstadoPais, Partida } from './partida';
import type { Refugiados } from './refugiados';

const {
  ganas: G,
  legales: L,
  asilo: A,
  irregulares: I,
  extranjeros: X,
  trabajo: T,
  costes: K,
  convivencia: V,
  limites: M,
} = config;

/** Lo que decide un Gobierno sobre quién entra en el país. */
export interface PoliticaMigratoria {
  /** Entradas con permiso al año, como máximo (personas; aparte, el asilo). */
  entradas: number;
  /** De ellas, la parte con visado de trabajo (tanto por uno). */
  trabajo: number;
  /** Las solicitudes de asilo que se aceptan (tanto por uno). */
  asilo: number;
  /** El dinero para integrar a cada recién llegado, frente al de 2010 (1). */
  integracion: number;
  /** Expulsiones al año de personas sin permiso de residencia. */
  expulsiones: number;
}

/** Cómo entran, al ritmo de un año (personas). */
export interface Entradas {
  trabajo: number;
  familia: number;
  solicitudes: number;
  asilo: number;
  irregular: number;
  expulsados: number;
  /** Los nacionales que vuelven con la ayuda del Estado (src/sim/familias.ts). */
  retorno?: number;
}

export interface Migracion {
  politica: PoliticaMigratoria;
  extranjeros: number;
  /** Sin permiso de residencia. */
  irregulares: number;
  /** De 0 a 100: cómo se vive la llegada de extranjeros. */
  convivencia: number;
  alAnio: Entradas;
  /** Los meses que quedan de lo que atrae la última regularización, y cuánto. */
  llamada?: { meses: number; fuerza: number };
  /** Cuándo cambió la ley por última vez. */
  desde?: string;
  /** Los refugiados que acoge, y cuándo huyó gente de aquí por última vez (src/sim/refugiados.ts). */
  refugiados?: Refugiados[];
  huyeron?: string;
  /** Cuándo se preguntó al Gobierno por una llegada de refugiados. */
  preguntado?: string;
  /** Lo de 2010, que no cambia. Las personas, por cada 1.000 habitantes al año. */
  base: {
    politica: PoliticaMigratoria;
    /** De qué países son los extranjeros, de más a menos (tanto por uno). */
    origenes?: (readonly [pais: string, parte: number])[];
    /** Entradas con permiso, solicitudes de asilo, entradas sin permiso y salidas. */
    entradas: number;
    solicitudes: number;
    irregular: number;
    salidas: number;
    cola: number;
    irregulares: number;
    renta: number;
    paro: number;
    /** El coste de entonces, en tanto por uno del PIB: ya está en los presupuestos. */
    coste: number;
  };
}

type EstadoConMigracion = Pick<
  EstadoPais,
  | 'economia'
  | 'presupuesto'
  | 'demografia'
  | 'migracion'
  | 'acciones'
  | 'familias'
  | 'reuniones'
  | 'grupos'
>;
/** De las personas de más, las que trabajan o buscan trabajo (tanto por uno). */
export const PARTICIPAN = T.participa;

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const redondo = (n: number): number => Math.round(n);

/** La parte de un cupo que se usa, según cuántos esperan por cada plaza. */
const llenar = (porPlaza: number): number =>
  porPlaza > 0 ? (1 + porPlaza ** -L.llenar) ** (-1 / L.llenar) : 0;

// ── El principio ──

const rentaDe = (economia: Pick<EconomiaPais, 'pib'>, personas: number): number =>
  personas > 0 ? economia.pib / personas : 0;

/** Los que llegaban y se iban de un país en 2010, por cada 1.000 habitantes. */
export function movimientosDe2010(
  datos: Pick<DemografiaPais, 'inmigrantes'>,
  neta: number,
): { llegadas: number; salidas: number } {
  const { fija, porExtranjero, maxima } = config.rotacion;
  const rotacion = Math.min(maxima, fija + porExtranjero * datos.inmigrantes);
  return { llegadas: rotacion + Math.max(0, neta), salidas: rotacion + Math.max(0, -neta) };
}

/** La migración de un país al empezar. `rentaMundial`: la renta por habitante del mundo. */
export function migracionInicial(
  pais: string,
  datos: DemografiaPais,
  demografia: Demografia,
  economia: EconomiaPais,
  rentaMundial: number,
): Migracion {
  const personas = habitantes(demografia);
  const miles = personas / 1000;
  const { llegadas, salidas } = movimientosDe2010(datos, demografia.base.neta);
  const renta = rentaDe(economia, personas);
  const relativa = rentaMundial > 0 ? renta / rentaMundial : 1;
  const cola = entre(1 + G.cola.porRenta * (relativa - 1), G.cola.minima, G.cola.maxima);
  const solicitudes = Math.min(
    A.porMil * Math.min(A.rentaMaxima, relativa),
    (A.parteMaxima * llegadas) / A.aceptadas,
  );
  // Los que no tienen permiso: tantos como los que se van cada año o lo consiguen.
  const extranjeros = (datos.inmigrantes / 100) * personas;
  const propia = (I.propias as Record<string, number>)[pais] ?? I.parte;
  const rechazados = solicitudes * (1 - A.aceptadas) * A.seQuedan;
  const salen = I.sale + I.expulsados;
  const porAnio = entre(
    ((propia * extranjeros) / miles) * salen,
    rechazados,
    Math.max(rechazados, I.parteMaximaDeLlegadas * llegadas),
  );
  const irregulares = redondo((porAnio * miles) / salen);
  const legales = Math.max(0, llegadas - solicitudes * A.aceptadas - porAnio);
  const politica: PoliticaMigratoria = {
    entradas: redondearCupo((legales * miles) / llenar(cola)),
    trabajo: L.trabajo,
    asilo: A.aceptadas,
    integracion: 1,
    expulsiones: redondearCupo(I.expulsados * irregulares),
  };
  const alAnio: Entradas = {
    trabajo: redondo(legales * miles * L.trabajo),
    familia: redondo(legales * miles * (1 - L.trabajo)),
    solicitudes: redondo(solicitudes * miles),
    asilo: redondo(solicitudes * A.aceptadas * miles),
    irregular: redondo(porAnio * miles),
    expulsados: politica.expulsiones,
  };
  return {
    politica,
    extranjeros: redondo(extranjeros),
    irregulares,
    convivencia: V.normal,
    alAnio,
    base: {
      politica: { ...politica },
      origenes: datos.origenes,
      entradas: legales,
      solicitudes,
      irregular: porAnio - rechazados,
      salidas,
      cola,
      irregulares: personas > 0 ? irregulares / personas : 0,
      renta,
      paro: economia.paro,
      coste: costeEnRentas(politica, alAnio) / Math.max(1, personas),
    },
  };
}

/** Un cupo, en números fáciles de leer. */
export function redondearCupo(personas: number): number {
  if (!(personas > 0)) return 0;
  const paso = 10 ** Math.max(0, Math.floor(Math.log10(personas)) - 1);
  return Math.round(personas / paso) * paso;
}

// ── El mundo ──

/** Lo que hay que saber del mundo para saber quién quiere entrar en cada país. */
export interface MundoMigratorio {
  /** La renta por habitante frente a la de 2010, de media en el mundo. */
  renta: number;
  /** La gente que se quiere ir, frente a la de 2010. */
  seQuierenIr: number;
  /** Lo que se suma a cada país por los que no pueden entrar en otros (tanto por uno). */
  desvio: number;
  /** De los que se quieren ir, los que lo consiguen. */
  seVan: number;
}

/** El mundo de 2010. */
export const MUNDO_2010: MundoMigratorio = { renta: 1, seQuierenIr: 1, desvio: 0, seVan: 1 };

interface Ganas {
  paro: number;
  renta: number;
  seguridad: number;
  limites: number[];
}
const conGanas = (
  { paro, renta, seguridad, limites }: Ganas,
  signo: 1 | -1,
  estado: EstadoConMigracion,
  mundo: Pick<MundoMigratorio, 'renta'>,
): number => {
  const { economia, demografia, migracion, presupuesto } = estado;
  if (!economia || !demografia || !migracion) return 1;
  const { base } = migracion;
  const ahora = rentaDe(economia, habitantes(demografia));
  const relativa = base.renta > 0 && mundo.renta > 0 ? ahora / base.renta / mundo.renta : 1;
  const servicios = presupuesto?.servicios;
  const segura = servicios ? servicios.calidad.interior - servicios.base.interior : 0;
  return entre(
    Math.exp(signo * (seguridad * segura - paro * 100 * (economia.paro - base.paro))) *
      relativa ** (signo * renta),
    limites[0]!,
    limites[1]!,
  );
};
/** Lo que atrae un país frente a 2010 (1: igual). */
export const loQueAtrae = (
  estado: EstadoConMigracion,
  mundo: Pick<MundoMigratorio, 'renta'>,
): number => conGanas(G.atrae, 1, estado, mundo);
/** Lo que empuja a irse de un país frente a 2010 (1: igual). */
export const loQueEmpuja = (
  estado: EstadoConMigracion,
  mundo: Pick<MundoMigratorio, 'renta'>,
): number => conGanas(G.empuja, -1, estado, mundo);

/** Los que querrían entrar con permiso, frente a los que entraban en 2010, y las plazas que hay. */
interface Cola {
  esperan: number;
  puestos: number;
  entran: { trabajo: number; familia: number };
}
function colaDe(
  estado: EstadoConMigracion,
  mundo: MundoMigratorio,
  politica: PoliticaMigratoria,
): Cola {
  const { base } = estado.migracion!;
  const miles = habitantes(estado.demografia!) / 1000;
  const atrae = loQueAtrae(estado, mundo) * mundo.seQuierenIr * (1 + mundo.desvio);
  const cupo2010 = (base.entradas * miles) / llenar(base.cola);
  const quieren = cupo2010 * base.cola * atrae;
  // Las empresas buscan más o menos gente según el paro.
  const paro = estado.economia ? 100 * (estado.economia.paro - base.paro) : 0;
  const puestos = cupo2010 * base.cola * L.trabajo * Math.exp(-L.puestos * paro) * Math.sqrt(atrae);
  const cupo = politica.entradas * (activa(estado, 'restringirVisados') ? I.conVisados : 1);
  const plazas = { trabajo: cupo * politica.trabajo, familia: cupo * (1 - politica.trabajo) };
  const usar = (hay: number, buscan: number): number => (hay > 0 ? hay * llenar(buscan / hay) : 0);
  const entran = {
    trabajo: usar(plazas.trabajo, puestos),
    familia: usar(plazas.familia, quieren * (1 - L.trabajo)),
  };
  return { esperan: Math.max(0, quieren - entran.trabajo - entran.familia), puestos, entran };
}
const activa = (estado: EstadoConMigracion, tipo: string): boolean =>
  estado.acciones?.some((x) => x.tipo === tipo) ?? false;

/** Los que esperaban en 2010 sin poder entrar, con los habitantes de ahora. */
const esperabanEn2010 = ({ migracion, demografia }: EstadoConMigracion): number => {
  const { base } = migracion!;
  return base.entradas * (habitantes(demografia!) / 1000) * (base.cola / llenar(base.cola) - 1);
};

/** Los puestos que ofrecen las empresas a personas de fuera, al año. */
export const puestosDeFuera = (estado: EstadoConMigracion, mundo: MundoMigratorio): number =>
  estado.migracion && estado.demografia
    ? colaDe(estado, mundo, estado.migracion.politica).puestos
    : 0;

/** Cómo entrarían en un país con una política (la suya, si no se dice otra), al ritmo de un año. */
export function entradasCon(
  estado: EstadoConMigracion,
  mundo: MundoMigratorio,
  politica: PoliticaMigratoria = estado.migracion!.politica,
): Entradas {
  const { base, llamada, irregulares } = estado.migracion!;
  const vuelven = estado.familias?.vuelven;
  const miles = habitantes(estado.demografia!) / 1000;
  const cola = colaDe(estado, mundo, politica);
  const solicitudes =
    base.solicitudes *
    miles *
    mundo.seQuierenIr *
    Math.sqrt(loQueAtrae(estado, mundo)) *
    Math.max(0.1, politica.asilo / base.politica.asilo) ** A.llama;
  const asilo = solicitudes * politica.asilo;
  // Con la puerta cerrada, más gente entra sin permiso; con más control, menos.
  const antes = esperabanEn2010(estado);
  const presion = antes > 0 ? (cola.esperan / antes) ** I.porCola : 1;
  const sinPermiso =
    base.irregular *
    miles *
    entre(presion, 0.2, 5) *
    (1 + (llamada?.fuerza ?? 0)) *
    (activa(estado, 'controlFronteras') ? I.conControl : 1) *
    // (Y lo que frenan otros países, si se ha acordado: src/sim/acuerdos-migratorios.ts.)
    (1 - (estado.reuniones?.irregulares ?? 0));
  return {
    // (Con los que envían otros países, hasta los empleos que ofrecen las empresas.)
    trabajo: redondo(
      Math.min(cola.puestos, cola.entran.trabajo + (estado.reuniones?.trabajadores ?? 0)),
    ),
    familia: redondo(cola.entran.familia),
    solicitudes: redondo(solicitudes),
    asilo: redondo(asilo),
    irregular: redondo(sinPermiso + (solicitudes - asilo) * A.seQuedan),
    expulsados: redondo(Math.min(politica.expulsiones, M.expulsiones[1]! * irregulares)),
    ...(vuelven ? { retorno: vuelven } : {}),
  };
}
/** Todos los que llegan, con los nacionales que vuelven. */
export const llegan = (e: Entradas): number => extranjerosDe(e) + (e.retorno ?? 0);
const extranjerosDe = (e: Entradas): number => e.trabajo + e.familia + e.asilo + e.irregular;

/** Quién se quiere ir de cada país y a cuántos dejan entrar los demás, este mes. */
export function mundoMigratorio(partida: Pick<Partida, 'paises'>): MundoMigratorio {
  const estados = Object.values(partida.paises).filter(
    (x) => x.migracion && x.demografia && x.economia,
  );
  let personas = 0;
  let rentas = 0;
  for (const { economia, demografia, migracion } of estados) {
    const n = habitantes(demografia!);
    personas += n;
    rentas += n * (rentaDe(economia!, n) / (migracion!.base.renta || 1));
  }
  const mundo: MundoMigratorio = { ...MUNDO_2010, renta: personas > 0 ? rentas / personas : 1 };
  let antes = 0;
  let ahora = 0;
  for (const estado of estados) {
    const suyos = (estado.migracion!.base.salidas * habitantes(estado.demografia!)) / 1000;
    antes += suyos;
    ahora += suyos * loQueEmpuja(estado, mundo);
  }
  if (antes > 0) mundo.seQuierenIr = ahora / antes;
  // Los que no pueden entrar donde antes sí prueban en otros países.
  let fuera = 0;
  let quieren = 0;
  for (const estado of estados) {
    const cola = colaDe(estado, mundo, estado.migracion!.politica);
    fuera += cola.esperan - esperabanEn2010(estado) * loQueAtrae(estado, mundo);
    quieren += cola.esperan + cola.entran.trabajo + cola.entran.familia;
  }
  if (quieren > 0) mundo.desvio = entre((G.desvio * fuera) / quieren, 0, 0.5);
  let entran = 0;
  for (const estado of estados) {
    const e = entradasCon(estado, mundo);
    entran += llegan(e) - (e.expulsados - expulsadosEn2010(estado));
  }
  if (ahora > 0) mundo.seVan = Math.max(0, entran / ahora);
  return mundo;
}
const expulsadosEn2010 = ({ migracion, demografia }: EstadoConMigracion): number =>
  I.expulsados * migracion!.base.irregulares * habitantes(demografia!);

/** Los que se van de un país al año. */
export function salidasDe(
  estado: EstadoConMigracion,
  mundo: MundoMigratorio,
  entradas: Pick<Entradas, 'expulsados'>,
): number {
  const propias =
    ((estado.migracion!.base.salidas * habitantes(estado.demografia!)) / 1000) *
    loQueEmpuja(estado, mundo) *
    mundo.seVan;
  return Math.max(
    0,
    propias +
      entradas.expulsados -
      expulsadosEn2010(estado) +
      // (Y los que se van porque están muy descontentos: tarea f63-t2.)
      (estado.grupos?.hacen?.seVan ?? 0),
  );
}

// ── Lo que cambia en el país ──

/** Lo que cuesta una política, en rentas por habitante. */
function costeEnRentas(politica: PoliticaMigratoria, e: Entradas): number {
  return (
    K.integracion * politica.integracion * (e.trabajo * 0.3 + e.familia + e.asilo) +
    K.acogida * e.solicitudes +
    K.expulsion * e.expulsados
  );
}
/** Lo que paga el Estado al año por la migración, además de lo que ya pagaba en 2010 (dólares). */
export function costeDe(
  estado: EstadoConMigracion,
  politica: PoliticaMigratoria,
  entradas: Entradas,
): number {
  if (!estado.economia || !estado.demografia || !estado.migracion) return 0;
  const pib = pibNominal(estado.economia);
  const renta = pib / Math.max(1, habitantes(estado.demografia));
  return Math.max(
    0,
    Math.round(costeEnRentas(politica, entradas) * renta - estado.migracion.base.coste * pib),
  );
}

type Clase = keyof typeof T.usa;
const CLASES = Object.keys(T.usa) as Clase[];
/** Lo que trabajan de más o de menos los que llegan, frente a una persona de su edad (personas). */
function trabajoDe(e: Entradas, integracion: number): number {
  return CLASES.reduce(
    (total, clase) => {
      const extra = clase in T.porIntegracion ? T.porIntegracion[clase as 'familia' | 'asilo'] : 0;
      return total + e[clase] * (T.usa[clase] + extra * (integracion - 1) - 1);
    },
    TRABAJAN_DE_MAS * (e.retorno ?? 0),
  );
}
/** Lo que crecen los trabajadores al año por cómo entran, frente a 2010 (tanto por uno). */
export function trabajoPorLaMigracion(estado: EstadoConMigracion): number {
  const { migracion, demografia } = estado;
  if (!migracion || !demografia) return 0;
  const { alAnio, politica, base } = migracion;
  const miles = habitantes(demografia) / 1000;
  const rechazados = base.solicitudes * (1 - A.aceptadas) * A.seQuedan;
  const en2010: Entradas = {
    trabajo: base.entradas * L.trabajo * miles,
    familia: base.entradas * (1 - L.trabajo) * miles,
    asilo: base.solicitudes * A.aceptadas * miles,
    irregular: (base.irregular + rechazados) * miles,
    solicitudes: 0,
    expulsados: 0,
  };
  // (Quien no tiene permiso trabajaba menos: al expulsarlo, se pierde menos trabajo.)
  const expulsados = alAnio.expulsados - expulsadosEn2010(estado);
  const deMas =
    trabajoDe(alAnio, politica.integracion) -
    trabajoDe(en2010, 1) +
    expulsados * (1 - T.usa.irregular);
  return (T.participa * deMas) / Math.max(1, enEdadDeTrabajar(demografia));
}

/** De los trabajadores de más, la parte que no encuentra trabajo. */
export const sinPuesto = (paro: number): number =>
  entre(T.porPunto * 100 * (paro - T.paroNormal), 0, T.maximo);

/** La convivencia hacia la que se va. */
export function convivenciaObjetivo(estado: EstadoConMigracion): number {
  const { migracion, demografia, economia } = estado;
  if (!migracion || !demografia) return V.normal;
  const { alAnio, politica, base, irregulares } = migracion;
  const personas = habitantes(demografia);
  const porMil = (1000 * extranjerosDe(alAnio)) / personas;
  const en2010 =
    base.entradas +
    base.irregular +
    base.solicitudes * (A.aceptadas + (1 - A.aceptadas) * A.seQuedan);
  const expulsa = (1000 * (alAnio.expulsados - expulsadosEn2010(estado))) / personas;
  return entre(
    V.normal -
      (V.porLlegada * (porMil - en2010)) / (1 + en2010 / V.acostumbra) -
      V.porParo * 100 * ((economia?.paro ?? base.paro) - base.paro) -
      V.porIrregular * 100 * (irregulares / personas - base.irregulares) -
      V.porExpulsion * Math.max(0, expulsa) +
      V.porIntegracion * (politica.integracion - 1) * Math.min(1, porMil / V.integracionDesde),
    5,
    95,
  );
}
/** Los puntos de popularidad que da o quita al mes. */
export const popularidadPorConvivencia = (convivencia: number): number => {
  const d = (convivencia - V.normal) / V.normal;
  return V.popularidad * (d > 0 ? V.alivio * d : d);
};
/** Lo que suma al malestar del país. */
export const malestarPorConvivencia = (convivencia: number): number =>
  Math.max(0, (V.normal - 10 - convivencia) / V.normal) * V.malestar;

/** Pasa un mes: quién llega, quién se va, cuántos quedan sin permiso y cómo se convive. */
export function mesDeMigracion(
  estado: EstadoConMigracion,
  mundo: MundoMigratorio,
  /** Lo que cuesta al año acoger a los refugiados (dólares). */
  refugiados = 0,
): { llegan: number; seVan: number } {
  const m = estado.migracion!;
  const e = entradasCon(estado, mundo);
  const salidas = salidasDe(estado, mundo, e);
  m.alAnio = e;
  m.irregulares = redondo(
    Math.max(0, m.irregulares + (e.irregular - e.expulsados - I.sale * m.irregulares) / 12),
  );
  m.extranjeros = redondo(
    Math.max(
      m.irregulares,
      m.extranjeros +
        (X.llegan * extranjerosDe(e) -
          e.expulsados -
          (X.seVan * loQueEmpuja(estado, mundo) + X.mueren) * m.extranjeros) /
          12,
    ),
  );
  m.convivencia += (convivenciaObjetivo(estado) - m.convivencia) * V.alMes;
  m.convivencia = Math.round(m.convivencia * 100) / 100;
  if (m.llamada && --m.llamada.meses <= 0) delete m.llamada;
  if (estado.presupuesto) {
    const gasto = costeDe(estado, m.politica, e) + refugiados;
    if (gasto > 0) estado.presupuesto.transversales.migracion = gasto;
    else delete estado.presupuesto.transversales.migracion;
  }
  return { llegan: llegan(e) / 12, seVan: salidas / 12 };
}

/**
 * Lleva a la economía el paro que dan los trabajadores de más (o el que quitan los de menos): con mucho
 * paro, parte de los que llegan no encuentra trabajo.
 */
export function notarElParo(
  estado: EstadoConMigracion,
  movimiento: { llegan: number; seVan: number },
  /** Lo que crecen los trabajadores al año por las medidas de población. */
  porMedidas = 0,
): void {
  const { economia, demografia } = estado;
  if (!economia || !demografia) return;
  const personas = habitantes(demografia);
  const neta =
    movimiento.llegan - movimiento.seVan - ((demografia.base.neta / 1000) * personas) / 12;
  const deMas =
    (T.participa * neta) / Math.max(1, enEdadDeTrabajar(demografia)) +
    (trabajoPorLaMigracion(estado) + porMedidas) / 12;
  const puntos = deMas * sinPuesto(economia.paro);
  if (Math.abs(puntos) > 1e-9) cambiarEmpleo(economia, -puntos);
}

// ── Lo que se decide ──

/** Lo que cambia una ley de migración: lo que no se dice, sigue igual. */
export type CambioMigracion = Partial<PoliticaMigratoria> & {
  /** Dar el permiso de residencia a esta parte de los que no lo tienen (tanto por uno). */
  regularizar?: number;
};

/** Lo máximo y lo mínimo que se puede decidir en un país. */
export function limitesDe({
  migracion,
}: Pick<EstadoPais, 'migracion'>): Record<keyof PoliticaMigratoria, [number, number]> {
  const m = migracion!;
  return {
    entradas: [
      M.entradas[0]!,
      Math.max(1000, redondearCupo(M.entradas[1]! * m.base.politica.entradas)),
    ],
    trabajo: M.trabajo as [number, number],
    asilo: M.asilo as [number, number],
    integracion: M.integracion as [number, number],
    expulsiones: [M.expulsiones[0]!, redondearCupo(M.expulsiones[1]! * m.irregulares)],
  };
}

/** Lo que de verdad cambia, dentro de los límites. Null si no cambia nada. */
export function cambioValido(
  estado: Pick<EstadoPais, 'migracion'>,
  cambio: CambioMigracion,
): CambioMigracion | null {
  if (!estado.migracion) return null;
  const { politica, irregulares } = estado.migracion;
  const limites = limitesDe(estado);
  const valido: CambioMigracion = {};
  for (const clave of Object.keys(politica) as (keyof PoliticaMigratoria)[]) {
    const pide = cambio[clave];
    if (typeof pide !== 'number' || !Number.isFinite(pide)) continue;
    const [min, max] = limites[clave];
    const valor = entre(pide, min, Math.max(max, politica[clave]));
    if (Math.abs(valor - politica[clave]) > 1e-6) valido[clave] = valor;
  }
  const { regularizar } = cambio;
  if (regularizar !== undefined && regularizar > 0 && irregulares > 0) {
    valido.regularizar = Math.min(1, regularizar);
  }
  return Object.keys(valido).length > 0 ? valido : null;
}

/** Los trabajadores que ganan el país y las cotizaciones al regularizar (tanto por uno). */
export function trabajoAlRegularizar(estado: EstadoConMigracion, parte: number): number {
  const { migracion, demografia } = estado;
  if (!migracion || !demografia) return 0;
  const personas = migracion.irregulares * parte;
  return (
    (T.participa * personas * (T.usa.familia - T.usa.irregular)) /
    Math.max(1, enEdadDeTrabajar(demografia))
  );
}

/** Pone en marcha una política: vale desde ahora y se nota en los meses siguientes. */
export function ponerPolitica(estado: EstadoConMigracion, cambio: CambioMigracion): void {
  const m = estado.migracion;
  if (!m) return;
  const { regularizar, ...politica } = cambio;
  m.politica = { ...m.politica, ...politica };
  if (regularizar) {
    const trabajo = trabajoAlRegularizar(estado, regularizar);
    m.irregulares = redondo(m.irregulares * (1 - regularizar));
    const { meses, llama } = config.regularizacion;
    m.llamada = { meses, fuerza: llama * regularizar };
    if (estado.economia) {
      golpear(estado.economia, { capital: 0, productividad: 0, trabajo });
    }
  }
}
