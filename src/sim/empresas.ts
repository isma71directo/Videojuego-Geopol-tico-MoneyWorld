/**
 * Las grandes empresas de cada país (Fase 54): las mayores de cada sector, inventadas, con lo que ganan, sus empleados
 * y lo que tiene de cada una el Estado. Ganan o pierden según lo que tiene el país, cómo le va a su sector, lo que cuesta
 * producir, quién manda y la suerte. Si pierden mucho tiempo, se quedan sin dinero y entran en crisis. Lo que se decide
 * está en src/sim/decidir-empresas.ts; los parámetros, en config/empresas.json. Motor puro, sin interfaz.
 */
import { servicioDe } from './acontecimientos';
import type { Azar } from './azar';
import config from './config/empresas.json';
import { cambiarEmpleo } from './economia';
import { sumarMeses } from './efectos';
import { zonasDe } from './infraestructuras';
import { dondeEsta } from './industria';
import { notaDelMinistro } from './ministros';
import type { EstadoPais, Partida } from './partida';
import { apellidosDe, numeroDe } from './personas';
import { habitantesDe } from './presupuesto';
import {
  conRamas,
  encajeDe,
  FICHAS,
  mirarHoy,
  porFirmas,
  RAMAS,
  sitioDeRama,
  trabajoDeRamas,
  valoresDeRamas,
  type ConRamas,
  type Rama,
} from './ramas';
import type { TamanoPlan } from './regiones';

export const RAMAS_CON_EMPRESA = Object.keys(config.sectores) as Rama[];
export const ORDENES_EMPRESA = ['ganar', 'empleo', 'precios', 'invertir'] as const;
export type OrdenEmpresa = (typeof ORDENES_EMPRESA)[number];
/** Las partes que puede tener el Estado. */
export const PARTES: readonly number[] = config.partes;

export interface Empresa {
  id: string;
  rama: Rama;
  /** Dónde está; vacía en los países sin regiones. */
  region: string;
  /** El apellido de quien la fundó y cuál de los nombres de su sector lleva (−1: la empresa nacional del sector; −2: la de su región). */
  nombre: string;
  forma: number;
  /** Lo que producía frente a su sector (tanto por uno) y lo que ha crecido desde entonces (1: igual). */
  parte: number;
  tam: number;
  /** Lo que gana de lo que vende (tanto por uno), la suerte de este trimestre y lo sana que está (0 a 100). */
  margen: number;
  racha: number;
  solidez: number;
  /** Lo que gana de más o de menos por cómo se ha reorganizado; se apaga con los años. */
  ajuste?: number;
  /** La parte que tiene el Estado, y desde cuándo si ha cambiado. */
  estado?: number;
  cambio?: string;
  orden?: OrdenEmpresa;
  ordenada?: string;
  /** Lo que se han movido ya los empleados y los precios por una orden o una venta (tanto por uno). */
  plantilla?: number;
  meta?: number;
  rebaja?: number;
  /** Lo que suben sus precios por tener menos rivales, tras una fusión (tanto por uno; Fase 55). */
  suben?: number;
  /** Se quitó a sus dueños sin pagar: hasta cuándo dura el conflicto. */
  conflicto?: string;
  /** La creó el Estado o la abrió una empresa de fuera: cuándo abrió. */
  nueva?: string;
  /** El país de sus dueños, si son de fuera (Fase 55), y hasta cuándo tiene un trato especial y lo que cuesta al año. */
  de?: string;
  trato?: { hasta: string; anual: number };
  /** Prometió no irse ni recortar plantilla hasta entonces. */
  promete?: string;
  /** Lo que devuelve al año de un préstamo del Estado (dólares de 2010) y los meses que faltan. */
  debe?: { cuota: number; quedan: number };
  /** Lo que ha ganado al año en cada trimestre (millones de dólares; solo en el país del jugador). */
  serie?: number[];
}
/** Una empresa pública que se está creando. */
export interface Creando {
  id: string;
  rama: Rama;
  region: string;
  tamano?: TamanoPlan;
  desde: string;
  hasta: string;
  /** Lo que cuesta al año (dólares de 2010) y lo bien que debería ir (0 a 1). */
  anual: number;
  nota: number;
  /** Si la abre una empresa de fuera (Fase 55): de qué país es, cómo se llama y lo que producirá (dólares de 2010). */
  deFuera?: Pick<Empresa, 'nombre' | 'forma' | 'trato'> & { de: string; produce: number };
}
export interface CrisisEmpresa {
  id: string;
  desde: string;
  hasta: string;
  /** Ya se ha buscado comprador, sin éxito. */
  buscado?: true;
}
export interface Empresas {
  lista: Empresa[];
  /** Lo que cobraba el Estado de sus empresas al empezar (dólares de 2010) y lo que producía el país. */
  base: number;
  pib: number;
  /** Lo que producía cada sector hace un año, más o menos (millones de dólares de 2010). */
  visto: Partial<Record<Rama, number>>;
  /** Lo que falta en cada sector por las que han cerrado (tanto por uno). */
  huecos?: Partial<Record<Rama, number>>;
  /** Lo que se paga a plazos por las que se han comprado (dólares de 2010, en total). */
  pagos?: { id: string; coste: number; meses: number; quedan: number }[];
  obras?: Creando[];
  crisis?: CrisisEmpresa;
  /** Cuándo fue la última crisis, y cuándo se han rescatado empresas privadas. */
  ultima?: string;
  rescates?: string[];
  /** El último número usado para dar nombre a una empresa. */
  numero?: number;
  /** Lo que suma a los gastos del Estado al año, o a los ingresos si es negativo (dólares de 2010). */
  gasto?: number;
}
export type ConEmpresas = ConRamas & { empresas: Empresas };
export const conEmpresas = (estado: EstadoPais | undefined): estado is ConEmpresas =>
  conRamas(estado) && !!estado.empresas;

const { gana: G, solidez: S, vale: V, cuantas: C } = config;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const cuatro = (n: number): number => Math.round(n * 1e4) / 1e4;
const suma = (lista: readonly number[]): number => lista.reduce((n, x) => n + x, 0);
export const deSector = (rama: Rama): { grande: number; margen: number; estado: number } =>
  config.sectores[rama as keyof typeof config.sectores];
export const tieneEmpresas = (rama: Rama): boolean => rama in config.sectores;

/** Lo que vende una empresa por cada dólar que produce: lo demás es lo que gasta en otras cosas. */
const VENDE = RAMAS.map((r) => 1 / (1 - Math.min(0.65, 0.12 + suma(Object.values(FICHAS[r].usa)))));

// ── Las cuentas de una empresa ──

/** Lo que hace falta de un país para hacer las cuentas de sus empresas. */
export interface CuentasPais {
  valores: readonly number[];
  empleos: readonly number[];
}
export function cuentasDe(estado: ConRamas, pais: string): CuentasPais {
  const valores = valoresDeRamas(pais, estado);
  return { valores, empleos: trabajoDeRamas(estado, valores).empleos };
}
export interface CuentasEmpresa {
  /** Lo que produce, lo que vende y lo que gana (o pierde) al año, en dólares de 2010. */
  produce: number;
  ventas: number;
  gana: number;
  empleos: number;
  /** Lo que valen todas sus acciones, y lo que cobra de ella el Estado al año (dólares de 2010). */
  vale: number;
  cobra: number;
}
export const mandaEnElla = (e: Pick<Empresa, 'estado'>): boolean =>
  (e.estado ?? 0) >= config.decide;
/** Lo que cobra quien tiene una parte: de lo que gana, lo que se reparte; si manda, también paga lo que pierde. */
export const loQueCobra = (gana: number, parte: number): number =>
  gana > 0 ? parte * V.reparte * gana : parte >= config.decide ? parte * gana : 0;
export function cuentasDeEmpresa(
  estado: ConRamas,
  e: Empresa,
  { valores, empleos }: CuentasPais,
): CuentasEmpresa {
  const i = sitioDeRama(e.rama);
  const deLasDemas = porFirmas(estado.ramas.mejoras?.[e.rama]);
  const produce = (valores[i]! / deLasDemas) * e.parte * e.tam;
  const ventas = produce * VENDE[i]!;
  const gana = ventas * e.margen;
  // (Lo que vale mira a lo que gana normalmente más que a un mal año.)
  const normal =
    0.5 * e.margen + 0.5 * deSector(e.rama).margen * entre(e.solidez / S.base, 0.2, 1.2);
  return {
    produce,
    ventas,
    gana,
    empleos: Math.round(
      (empleos[i]! / deLasDemas) *
        e.parte *
        e.tam *
        C.trabajan *
        entre(Math.sqrt(rentaDelPais(estado) / C.renta), C.minimo / C.trabajan, 1) *
        (1 + (e.plantilla ?? 0)),
    ),
    vale: ventas * Math.max(V.minimo * entre(e.solidez / S.base, 0.25, 1), V.anios * normal),
    cobra: loQueCobra(gana, e.estado ?? 0),
  };
}

// ── Por qué gana o pierde ──

export const FACTORES_EMPRESA = [
  'normal',
  'encaje',
  'sector',
  'costes',
  'orden',
  'gestion',
  'nueva',
  'conflicto',
  'rescates',
  'ajuste',
  'racha',
] as const;
export type FactorEmpresa = (typeof FACTORES_EMPRESA)[number];
/** Lo que se mira de un país para todas sus empresas. */
export interface MiraPais {
  /** Lo que crece cada sector y lo que le ha subido lo que gasta (tanto por uno). */
  crece: (rama: Rama) => number;
  coste: (rama: Rama) => number;
  /** De 0 (mal) a 1 (bien): cómo se llevan las empresas del Estado. */
  gestion: number;
  /** Los rescates de empresas privadas de los últimos cinco años. */
  rescates: number;
}
/** Lo bien que lleva el Estado sus empresas, de 0 a 1: por cómo funciona el ministerio y quién lo dirige. */
export const gestionDelEstado = (estado: ConRamas, fecha: string): number =>
  entre(
    0.5 +
      0.9 * (servicioDe(estado, 'industria') / 100 - 0.5) +
      2.2 * notaDelMinistro(estado, 'industria', fecha),
    0,
    1,
  );
export function mirarEmpresas(
  partida: Partida,
  pais: string,
  estado: ConEmpresas,
  fecha = partida.fecha,
  { valores, costes } = mirarHoy(partida, pais, estado),
): MiraPais {
  const { visto, rescates = [] } = estado.empresas;
  const hace = sumarMeses(fecha, -60);
  return {
    crece: (rama) => {
      const antes = 1e6 * (visto[rama] ?? 0);
      return antes > 0 ? valores[sitioDeRama(rama)]! / antes - 1 : 0;
    },
    coste: (rama) => {
      const i = sitioDeRama(rama);
      return costes[i]! - (partida.ramas?.coste[i] ?? 0);
    },
    gestion: gestionDelEstado(estado, fecha),
    rescates: rescates.filter((x) => x > hace).length,
  };
}
const aniosEntre = (desde: string, hasta: string): number =>
  (Date.parse(hasta) - Date.parse(desde)) / (365.25 * 864e5);
/** Hacia dónde va lo que gana una empresa de cada cosa (tanto por uno de lo que vende). */
export function porQueGana(
  pais: string,
  estado: ConEmpresas,
  e: Empresa,
  mira: MiraPais,
  fecha: string,
): [factor: FactorEmpresa, puntos: number][] {
  const manda = mandaEnElla(e);
  // (Las que abre una empresa de fuera ya saben hacerlo.)
  const nueva = e.nueva && !e.de ? entre(1 - aniosEntre(e.nueva, fecha) / G.aniosNueva, 0, 1) : 0;
  const puntos: Record<FactorEmpresa, number> = {
    normal: deSector(e.rama).margen,
    encaje: G.encaje * (encajeDe(pais, estado, e.rama).nota - 0.55),
    sector: entre(G.crece * mira.crece(e.rama), -G.creceMaximo, G.creceMaximo),
    costes: entre(-G.coste * mira.coste(e.rama), -G.costeMaximo, G.costeMaximo),
    orden: e.orden && manda ? config.ordenes[e.orden].margen : 0,
    gestion: manda ? -G.gestion * (1 - mira.gestion) * (e.estado ?? 0) : 0,
    nueva: -G.nueva * nueva,
    conflicto: e.conflicto && e.conflicto > fecha ? -G.conflicto : 0,
    rescates: manda ? 0 : -G.rescates * mira.rescates,
    ajuste: e.ajuste ?? 0,
    racha: e.racha,
  };
  return FACTORES_EMPRESA.map((f): [FactorEmpresa, number] => [f, puntos[f]]);
}
/** Lo sana que acabaría estando una empresa que gana eso. */
export const solidezCon = (margen: number): number =>
  entre(S.base + S.porMargen * (margen - S.cubre), 0, 100);
export type Salud = 'fuerte' | 'estable' | 'debil' | 'crisis';
export const saludDe = ({ solidez: n }: Pick<Empresa, 'solidez'>): Salud =>
  n >= S.fuerte ? 'fuerte' : n >= S.debil ? 'estable' : n >= S.crisis ? 'debil' : 'crisis';

// ── Las de 2010 ──

/** Un número de 0 a 1 que siempre es el mismo para el mismo texto. */
function fijo(texto: string): number {
  let n = numeroDe(texto);
  n ^= n >>> 15;
  n = Math.imul(n, 2246822519);
  n ^= n >>> 13;
  return (n >>> 0) / 4294967296;
}
const SIN_USAR = new Set(config.sinUsar.split(' '));
const PESO = config.estado as {
  renta: Record<string, number>;
  paises: Record<string, number>;
  fijas: Record<string, Partial<Record<Rama, number>>>;
};
/** Los nombres que hay para las empresas de cada sector (es.json: juego.empresas.nombres). */
export const FORMAS = 3;

/** El nombre de una empresa: un apellido del país que no lleve otra, y una de las formas de su sector. */
export function bautizar(
  pais: string,
  clave: string,
  lista: readonly Pick<Empresa, 'nombre'>[],
): Pick<Empresa, 'nombre' | 'forma'> {
  const libres = apellidosDe(pais).filter(
    (a) => !SIN_USAR.has(a) && !lista.some((e) => e.nombre === a),
  );
  const todos = libres.length ? libres : apellidosDe(pais);
  return {
    nombre: todos[Math.floor(fijo(`${pais}-${clave}-n`) * todos.length)]!,
    forma: Math.floor(fijo(`${pais}-${clave}-f`) * FORMAS),
  };
}
/** Lo que pesa el Estado en las grandes empresas de un país en 2010 (0 a 1). */
export function pesoDelEstado(pais: string, estado: ConRamas): number {
  const renta = rentaDelPais(estado);
  const nivel =
    renta > 12000 ? 'alto' : renta > 4000 ? 'medio-alto' : renta > 1000 ? 'medio-bajo' : 'bajo';
  return PESO.paises[pais] ?? PESO.renta[nivel]!;
}
/** Lo que produce el país por habitante (dólares de 2010). */
export const rentaDelPais = (estado: ConRamas): number =>
  estado.economia.pib / Math.max(1, habitantesDe(estado));
function delEstadoEn2010(pais: string, estado: ConRamas, rama: Rama, n: number): number {
  const fija = n === 0 ? PESO.fijas[pais]?.[rama] : undefined;
  if (fija !== undefined) return fija;
  const s = deSector(rama).estado;
  const pesa = pesoDelEstado(pais, estado);
  if (fijo(`${pais}-${rama}-${n}-e`) >= pesa * (0.4 + 1.5 * s) + 0.45 * s * s) return 0;
  const cual = fijo(`${pais}-${rama}-${n}-p`);
  return pesa > 0.5 || cual < 0.5 ? 1 : cual < 0.8 ? 0.51 : 0.25;
}
/** Las grandes empresas que hay en un país al empezar. */
/** Las que caben en un país, según el tamaño de su economía. */
export const cuantasCaben = ({ economia }: ConRamas): number =>
  entre(
    Math.round(C.base + C.porTamano * Math.log10(Math.max(1, economia.pib / 1e9))),
    1,
    C.maximo,
  );
function empresasEn2010(pais: string, estado: ConRamas): Empresa[] {
  const { valores } = cuentasDe(estado, pais);
  const posibles = RAMAS_CON_EMPRESA.flatMap((rama) => {
    const { grande } = deSector(rama);
    const valor = valores[sitioDeRama(rama)]!;
    return [0, 1].flatMap((n) => {
      if (n && grande < C.desde) return [];
      const parte = grande * (n ? C.segunda : 1) * (0.75 + 0.5 * fijo(`${pais}-${rama}-${n}-t`));
      return [{ rama, n, parte, pesa: valor * parte * (n ? 0.7 : 1) }];
    });
  }).sort((a, b) => b.pesa - a.pesa);
  const lista: Empresa[] = [];
  const zonas = zonasDe(estado);
  for (const { rama, n, parte } of posibles.slice(0, cuantasCaben(estado))) {
    const suya = delEstadoEn2010(pais, estado, rama, n);
    const donde = dondeEsta(estado, rama);
    lista.push({
      id: `e${lista.length + 1}`,
      rama,
      region: donde[n % Math.max(1, donde.length)]?.[0] ?? zonas[0] ?? '',
      ...bautizar(pais, `${rama}-${n}`, lista),
      ...(suya === 1 && !lista.some((e) => e.rama === rama && e.forma < 0) ? { forma: -1 } : {}),
      parte: cuatro(parte),
      tam: 1,
      margen: 0,
      racha: cuatro((fijo(`${pais}-${rama}-${n}-r`) - 0.5) * 6 * G.racha),
      solidez: 0,
      ...(suya ? { estado: suya } : {}),
    });
  }
  return lista;
}
/** Pone sus grandes empresas a los países que no las tienen. */
export function ponerEmpresas(partida: Partida): void {
  const { paises, jugador, fecha } = partida;
  for (const [id, estado] of Object.entries(paises)) {
    if (estado.empresas || !conRamas(estado)) continue;
    const lista = empresasEn2010(id, estado);
    const valores = valoresDeRamas(id, estado);
    estado.empresas = {
      lista,
      base: 0,
      pib: Math.round(estado.economia.pib),
      visto: Object.fromEntries(
        [...new Set(lista.map((e) => e.rama))].map((r) => [
          r,
          enMillones(valores[sitioDeRama(r)]!),
        ]),
      ),
    };
    const suyo = estado as ConEmpresas;
    const mira = mirarEmpresas(partida, id, suyo, fecha);
    for (const e of lista) {
      e.margen = cuatro(suma(porQueGana(id, suyo, e, mira, fecha).map((x) => x[1])));
      const azar = 14 * (fijo(`${id}-${e.id}-s`) - 0.5);
      e.solidez = Math.round(entre(solidezCon(e.margen) + azar, S.debil - 4, 96));
    }
    const cuentas = cuentasDe(suyo, id);
    suyo.empresas.base = Math.round(
      suma(lista.map((e) => cuentasDeEmpresa(suyo, e, cuentas).cobra)),
    );
    if (id === jugador.paisId) apuntarCuentas(suyo, cuentas);
  }
}
const enMillones = (n: number): number => Math.round(n / 1e4) / 100;

// ── El trimestre y el mes ──

/** Apunta lo que gana cada empresa del país del jugador. */
function apuntarCuentas(estado: ConEmpresas, cuentas: CuentasPais): void {
  for (const e of estado.empresas.lista) {
    const { gana } = cuentasDeEmpresa(estado, e, cuentas);
    e.serie = [...(e.serie ?? []), Math.round(gana / 1e5) / 10].slice(-60);
  }
}
/** Un trimestre de las empresas de un país. Devuelve las que se han quedado sin dinero, de peor a mejor. */
export function trimestreDeEmpresas(
  partida: Partida,
  pais: string,
  estado: ConEmpresas,
  fecha: string,
  azar: Azar,
): Empresa[] {
  const { empresas: x, economia, presupuesto } = estado;
  const hoy = mirarHoy(partida, pais, estado);
  const mira = mirarEmpresas(partida, pais, estado, fecha, hoy);
  const activos = Math.max(1, presupuesto.activos);
  const cuentas = cuentasDe(estado, pais);
  for (const e of x.lista) {
    const dado = azar.siguiente();
    const salto = dado < G.golpe.cada ? G.golpe : dado > 1 - G.exito.cada ? G.exito : null;
    const [peor = 0, mejor = 0] = salto?.puntos ?? [];
    e.racha = cuatro(
      entre(
        G.sigue * e.racha + azar.normal(0, G.racha) + peor + (mejor - peor) * azar.siguiente(),
        -0.2,
        0.12,
      ),
    );
    if (e.ajuste) {
      e.ajuste = cuatro(e.ajuste * 0.96);
      if (Math.abs(e.ajuste) < 0.002) delete e.ajuste;
    }
    if (e.conflicto && e.conflicto <= fecha) delete e.conflicto;
    const meta = suma(porQueGana(pais, estado, e, mira, fecha).map((f) => f[1]));
    const [min, max] = G.limites as [number, number];
    e.margen = cuatro(entre(e.margen + G.tarda * (meta - e.margen), min, max));
    const tarda = S.tarda * (e.margen < 0 ? S.pierde : 1);
    // (Si es toda del Estado, paga él lo que pierde: no quiebra, pero cuesta dinero todos los años.)
    const suelo = (e.estado ?? 0) >= 1 ? S.publica : 0;
    e.solidez = Math.max(
      suelo,
      Math.round(100 * (e.solidez + tarda * (solidezCon(e.margen) - e.solidez))) / 100,
    );
    // Crecen las que el Estado manda invertir y, algo, las que ganan más de lo normal; las que van mal, menguan.
    const orden = e.orden && mandaEnElla(e) ? config.ordenes[e.orden] : null;
    const sola = 0.12 * entre(e.margen - deSector(e.rama).margen, -0.08, 0.05);
    const techo = config.ordenar.techo;
    const invierte =
      orden && e.tam < techo ? (orden.crece / 4) * (1 - (e.tam - 1) / (techo - 1)) : 0;
    e.tam = cuatro(entre(e.tam * (1 + sola + invierte), 0.35, 1.8));
    // Los empleados y los precios siguen poco a poco a lo que se les manda.
    const { ventas, empleos } = cuentasDeEmpresa(estado, e, cuentas);
    const quiere = (orden?.plantilla ?? 0) + (e.meta ?? 0);
    const era = e.plantilla ?? 0;
    if (era !== quiere) {
      const ahora =
        Math.abs(quiere - era) < 0.004 ? quiere : era + (quiere - era) * config.ordenar.tarda;
      cambiarEmpleo(economia, ((ahora - era) * (empleos / (1 + era))) / activos);
      if (ahora) e.plantilla = cuatro(ahora);
      else delete e.plantilla;
    }
    const baja = (orden?.precios ?? 0) - (e.suben ?? 0);
    const bajaba = e.rebaja ?? 0;
    if (baja !== bajaba) {
      const ahora =
        Math.abs(baja - bajaba) < 0.004 ? baja : bajaba + (baja - bajaba) * config.ordenar.tarda;
      economia.preciosPendientes =
        (economia.preciosPendientes ?? 0) - ((ahora - bajaba) * ventas) / Math.max(1, economia.pib);
      if (ahora) e.rebaja = cuatro(ahora);
      else delete e.rebaja;
    }
  }
  // Lo que dejaron las que cerraron lo van haciendo las demás; antes, donde el sector encaja con el país.
  for (const [clave, hueco] of Object.entries(x.huecos ?? {})) {
    const [poco, mucho] = config.crisis.recupera as [number, number];
    const { nota } = encajeDe(pais, estado, clave as Rama);
    const queda = cuatro(hueco * (1 - poco - (mucho - poco) * entre((nota - 0.3) / 0.45, 0, 1)));
    if (queda < 0.002) delete x.huecos![clave as Rama];
    else x.huecos![clave as Rama] = queda;
  }
  if (x.huecos && !Object.keys(x.huecos).length) delete x.huecos;
  for (const rama of Object.keys(x.visto) as Rama[]) {
    const antes = x.visto[rama]!;
    x.visto[rama] =
      Math.round(100 * (antes + (hoy.valores[sitioDeRama(rama)]! / 1e6 - antes) / 4)) / 100;
  }
  if (x.rescates) {
    const hace = sumarMeses(fecha, -60);
    x.rescates = x.rescates.filter((d) => d > hace);
    if (!x.rescates.length) delete x.rescates;
  }
  if (pais === partida.jugador.paisId) apuntarCuentas(estado, cuentasDe(estado, pais));
  return x.lista.filter((e) => e.solidez < S.crisis).sort((a, b) => a.solidez - b.solidez);
}

/** Lo que añaden o quitan sus grandes empresas a cada sector (tanto por uno). */
function loQueAnaden({ lista, huecos }: Empresas): Partial<Record<Rama, number>> {
  const total: Partial<Record<Rama, number>> = {};
  const pon = (rama: Rama, n: number): void => {
    if (n) total[rama] = (total[rama] ?? 0) + n;
  };
  // (Una parte de lo que crece una empresa se la quita a las demás de su sector.)
  for (const e of lista) pon(e.rama, e.nueva ? e.parte * e.tam : 0.6 * e.parte * (e.tam - 1));
  for (const [rama, hueco] of Object.entries(huecos ?? {})) pon(rama as Rama, -hueco);
  return total;
}
/** Un mes: lo que producen de más o de menos en su sector, los plazos y lo que cobra o paga el Estado. */
export function mesDeEmpresas(pais: string, estado: ConEmpresas): void {
  const { empresas: x, ramas: r } = estado;
  const meta = loQueAnaden(x);
  for (const rama of RAMAS_CON_EMPRESA) {
    const era = r.mejoras?.[rama]?.firmas ?? 0;
    const va = entre(meta[rama] ?? 0, -0.6, 20);
    if (era === va || (!era && Math.abs(va) < 5e-4)) continue;
    const suyo = ((r.mejoras ??= {})[rama] ??= {});
    const ahora = Math.abs(va - era) < 5e-4 ? va : era + 0.3 * (va - era);
    if (Math.abs(ahora) < 5e-4) delete suyo.firmas;
    else suyo.firmas = Math.round(1e5 * ahora) / 1e5;
    if (!Object.keys(suyo).length) delete r.mejoras[rama];
  }
  if (r.mejoras && !Object.keys(r.mejoras).length) delete r.mejoras;
  for (const p of x.pagos ?? []) p.quedan -= 1;
  x.pagos = x.pagos?.filter((p) => p.quedan > 0);
  if (!x.pagos?.length) delete x.pagos;
  for (const e of x.lista) {
    if (e.debe && (e.debe.quedan -= 1) <= 0) delete e.debe;
  }
  apuntarGastoEmpresas(pais, estado);
}
/** Lo que cobra el Estado de todas sus empresas al año (dólares de 2010); negativo, si pone dinero. */
export function cobraElEstado(estado: ConEmpresas, cuentas: CuentasPais): number {
  return suma(
    estado.empresas.lista
      .filter((e) => e.estado)
      .map((e) => cuentasDeEmpresa(estado, e, cuentas).cobra),
  );
}
/** Lleva al presupuesto lo que cuestan y lo que dan de más (o de menos) que al empezar. */
export function apuntarGastoEmpresas(
  pais: string,
  estado: ConEmpresas,
  cuentas = cuentasDe(estado, pais),
): void {
  const { empresas: x, economia, presupuesto } = estado;
  // (Lo que ya cobraba en 2010 está en los demás ingresos, que crecen con el país.)
  const yaEstaba = x.base * (economia.pib / Math.max(1, x.pib));
  const gasto = Math.round(
    suma((x.pagos ?? []).map((p) => (12 * p.coste) / p.meses)) +
      suma((x.obras ?? []).map((o) => o.anual)) -
      suma(x.lista.map((e) => (e.debe?.cuota ?? 0) - (e.trato?.anual ?? 0))) -
      (cobraElEstado(estado, cuentas) - yaEstaba),
  );
  // (Una diferencia pequeña, sin haber decidido nada, no cuenta.)
  const quieto =
    !x.pagos && !x.obras?.some((o) => o.anual) && Math.abs(gasto) < 2e-5 * economia.pib;
  if (gasto && !quieto) {
    x.gasto = gasto;
    presupuesto.transversales.empresas = gasto * economia.nivelPrecios;
  } else {
    delete x.gasto;
    delete presupuesto.transversales.empresas;
  }
}
/** Una empresa cierra: lo que hacía falta en su sector hasta que lo hacen otras. */
export function cerrar(estado: ConEmpresas, e: Empresa): void {
  const { empresas: x } = estado;
  x.lista = x.lista.filter((y) => y !== e);
  if (e.nueva) return;
  const huecos = (x.huecos ??= {});
  huecos[e.rama] =
    Math.round(1e4 * ((huecos[e.rama] ?? 0) + config.crisis.cae * e.parte * e.tam)) / 1e4;
}
