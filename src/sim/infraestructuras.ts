/**
 * Las infraestructuras (Fase 42, GDD 6.5): los hospitales, los colegios, las universidades, las prisiones y
 * las comisarías de cada región. De cada tipo se sabe cuánto cabe (camas, plazas, agentes) y cómo está, de
 * 0 a 100. Cada mes:
 *
 * - **Envejecen:** su estado va hacia el que da lo que se cuidan, que es lo que decide el Gobierno para cada
 *   tipo y el dinero de su ministerio (mantenimiento e inversión) por cada persona que las usa.
 * - **En mal estado, cierran:** se usa solo una parte de las plazas. En el país del jugador puede haber cierres
 *   de urgencia, que quitan popularidad.
 * - **Se llenan o se vacían** con los habitantes de la región; con la inversión se hacen plazas donde faltan.
 *
 * De ello dependen las camas de los hospitales (sanidad.ts) y la calidad de cada ministerio (servicios.ts).
 * Lo que se decide está en src/sim/decidir-infraestructuras.ts. Motor puro, sin interfaz; los parámetros, en
 * config/infraestructuras.json.
 */
import { crearAzar } from './azar';
import config from './config/infraestructuras.json';
import obras from './config/obras-publicas.json';
import servicios from './config/servicios.json';
import transporte from './config/transporte.json';
import { habitantes, usuarios, type Demografia } from './demografia';
import { cambiarEmpleo, pibNominal, type EconomiaPais } from './economia';
import energia from './config/energia.json';
import type { Energia } from './energia';
import {
  CENTRALES,
  centralesDe2010,
  energiaDe2010,
  esCentral,
  type TipoCentral,
} from './energia-2010';
import type { EstadoPais, Partida } from './partida';
import type { Ministerio, PresupuestoPais } from './presupuesto';
import { plantasDe2010 } from './combustibles-2010';
import { lineasDe2010 } from './red-electrica-2010';
import { obrasDeAguaDe2010 } from './agua-2010';
import { publicasDe2010 } from './vivienda-2010';
import {
  enObrasEn2010,
  redDe2010,
  rentaDe2010,
  TIPOS_ENLACE,
  vecindadesDe,
  type LetraRed,
  type TipoEnlace,
  type Vecindad,
} from './red';
import { regionesIniciales } from './regiones';

const E = config.estado;
const U = config.cuida;
const C = config.cabe;
const S = config.servicio;
const O = config.reparar;
const G = obras.region;
const F = obras.fondos;

export type TipoInfra = keyof typeof config.tipos;
export const TIPOS_INFRA = Object.keys(config.tipos) as TipoInfra[];

export interface DefinicionInfra {
  ministerio: Ministerio;
  tamano: number;
  coste: number;
  mantiene: number;
  meses: number;
  peso: number;
  llenas: Record<EconomiaPais['nivelRenta'], number>;
  estado: number;
  varia: [number, number];
  ciudad: number;
  /** Las de transporte: su letra en red-2010.json, si solo cambian con obras y si unen dos regiones. */
  red?: LetraRed | 'e' | 'l' | 'g' | 'r' | 'n' | 'o' | 'w' | 'b' | 'd' | 'u';
  fija?: boolean;
  enlace?: boolean;
  /** Lo que se usan lo cuenta otro archivo: la vivienda pública y las obras de agua (Fase 49). */
  cuenta?: boolean;
  /** Las centrales eléctricas (Fase 45): se miden en megavatios y uno cuesta lo mismo en casi todas partes. */
  central?: boolean;
  dolares?: number;
}
export const INFRA = config.tipos as unknown as Record<TipoInfra, DefinicionInfra>;
/** Las que no son de transporte ni centrales. */
const EDIFICIOS = TIPOS_INFRA.filter((tipo) => !INFRA[tipo].red);
/** Las que lleva el Gobierno: todas menos las centrales, que tienen dueño (src/sim/energia.ts). */
export const SIN_CENTRALES = TIPOS_INFRA.filter((tipo) => !INFRA[tipo].central);
/** Los tipos que lleva un ministerio. */
export const tiposDe = (ministerio: Ministerio): TipoInfra[] =>
  TIPOS_INFRA.filter((tipo) => INFRA[tipo].ministerio === ministerio);

/** Las de un tipo, por regiones (en el orden de las regiones del país): lo que cabe y su estado (0 a 100). */
export interface RedInfra {
  cap: number[];
  estado: number[];
  /** Las plazas que ha construido (o cerrado) el Gobierno en cada región, además de las que hacen falta. */
  propias?: number[];
  /** Los que atraen en cada región las obras de transporte (en las mismas unidades que lo que cabe). */
  trae?: number[];
  /** Lo que explotan empresas en todo el país: no le cuesta nada al Estado. */
  empresa?: number;
}

export const CLASES_OBRA = ['construir', 'ampliar', 'reparar'] as const;
export type ClaseObra = (typeof CLASES_OBRA)[number];
export type RitmoObra = keyof typeof obras.ritmos;
export type TipoProblema = keyof typeof obras.problemas.peso;
/** Algo que ha salido mal en una obra: los meses que se alarga y lo que se encarece. */
export interface ProblemaObra {
  tipo: TipoProblema;
  fecha: string;
  meses?: number;
  coste?: number;
}
/** Una obra en una región. El orden en la lista es el de la cola de cada ministerio. */
export interface ObraInfra {
  id: string;
  tipo: TipoInfra;
  region: string;
  /** En un enlace, la otra región; en una línea eléctrica con otro país, su código. */
  hasta?: string;
  /** La hace una empresa a cambio de cobrar peajes (tarea f44-t2). */
  paga?: 'empresa';
  /** Ya estaba en marcha en 2010: su dinero está en el presupuesto. */
  heredada?: true;
  clase: ClaseObra;
  desde: string;
  meses: number;
  /** Los meses que faltan. */
  quedan: number;
  /** Lo que cuesta en total y lo gastado hasta ahora (dólares). */
  coste: number;
  gastado: number;
  /** El estado que tenían al empezar. */
  antes: number;
  /** Las plazas y los edificios que añade (construir y ampliar). */
  plazas?: number;
  edificios?: number;
  /** En una línea eléctrica (Fase 46), los megavatios que caben de más. */
  mw?: number;
  /** En un enlace: los que lo usarán de verdad, frente a los que caben, y los que se esperaban. */
  usan?: number;
  previstos?: number;
  /** Los meses que faltan para contratar otra empresa: hasta entonces no se avanza ni se paga. */
  tramite?: number;
  ritmo?: RitmoObra;
  /** Cuándo se dijo que acabaría. */
  prevista?: string;
  problemas?: ProblemaObra[];
  /** Hay un caso de corrupción sin resolver desde esta fecha: está parada. */
  caso?: string;
}

/** Un enlace que ha cambiado desde 2010: hecho (con peaje o sin él) o cerrado. */
export interface EnlaceCambiado {
  a: string;
  b: string;
  tipo: TipoEnlace;
  cerrado?: true;
  peaje?: true;
}
/** Algo que explota una empresa: lo que pagó, desde cuándo, hasta cuándo y los que lo usan (1, está lleno). */
export interface Concesion {
  id: string;
  tipo: TipoInfra;
  region: string;
  hasta?: string;
  plazas: number;
  coste: number;
  desde: string;
  acaba: string;
  usan: number;
  /** Los que se movían en el país cuando se inauguró. */
  van: number;
  /** No le salen las cuentas desde esta fecha: hay que decidir. */
  crisis?: string;
}
/** Lo que unen las redes a cada región (0 a 100), en 2010 y hoy. */
export interface Conexion {
  de2010: number[];
  ahora: number[];
  /** Lo que ha cambiado la producción del país. */
  puesto: number;
}

export interface Infraestructuras {
  /** En los países sin regiones, el suyo. */
  pais?: string;
  redes: Record<TipoInfra, RedInfra>;
  /** Lo que se conserva cada tipo (1, como en 2010). */
  conserva: Record<TipoInfra, number>;
  obras: ObraInfra[];
  /** Los que usaban cada tipo el mes pasado. */
  usan: Record<TipoInfra, number>;
  /** El último cierre de urgencia. */
  cierre?: string;
  /** Los puestos de trabajo que dan hoy las obras (tanto por uno). */
  empleo?: number;
  contador?: number;
  enlaces?: EnlaceCambiado[];
  concesiones?: Concesion[];
  conexion?: Conexion;
  /** Cómo estaba todo al empezar. */
  base: Record<TipoInfra, BaseInfra>;
}
interface BaseInfra {
  cap: number;
  usan: number;
  /** La parte que se usa (1: están llenas) y lo que se pasa de lo que cabe, de media. */
  llenas: number;
  exceso: number;
  estado: number;
  /** El mantenimiento y la inversión de su ministerio por cada uno que las usa (dólares de 2010). */
  mantiene: number;
  invierte: number;
  renta: number;
}

export type EstadoConInfra = Pick<EstadoPais, 'economia' | 'presupuesto' | 'demografia'> & {
  infraestructuras?: Infraestructuras;
  territorio?: EstadoPais['territorio'];
  mercado?: EstadoPais['mercado'];
  sanidad?: EstadoPais['sanidad'];
  educacion?: EstadoPais['educacion'];
  energia?: Energia;
};
export interface InfraCompleta {
  infraestructuras: Infraestructuras;
  economia: EconomiaPais;
  presupuesto: PresupuestoPais;
  demografia: Demografia;
  territorio?: EstadoPais['territorio'];
  mercado?: EstadoPais['mercado'];
  sanidad?: EstadoPais['sanidad'];
  educacion?: EstadoPais['educacion'];
  energia?: Energia;
}
export const conInfraestructuras = <T extends EstadoConInfra>(
  estado: T | undefined,
): estado is T & InfraCompleta =>
  !!(estado?.infraestructuras && estado.economia && estado.presupuesto && estado.demografia);

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const POTENCIAS = [1, 10, 1e2, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8];
const redondo = (n: number, decimales = 4): number =>
  Math.round(n * POTENCIAS[decimales]!) / POTENCIAS[decimales]! || 0;
function suma(l: readonly number[]): number {
  let total = 0;
  for (const n of l) total += n;
  return total;
}

// ── Las regiones ──

/** Las zonas en las que se reparten: las regiones del país o, si no tiene, el país entero («»). */
export const zonasDe = ({ territorio }: Pick<EstadoConInfra, 'territorio'>): string[] =>
  territorio ? Object.keys(territorio.regiones) : [''];
/** La parte de los habitantes del país que vive en cada zona. */
function partes({ territorio }: Pick<EstadoConInfra, 'territorio'>): number[] {
  if (!territorio) return [1];
  const hab = Object.values(territorio.regiones).map((r) => r.hab);
  const total = suma(hab) || 1;
  return hab.map((n) => n / total);
}

/** Cómo se repartían en 2010 las de un tipo: la parte de las plazas, de los habitantes, su uso y su estado. */
interface Reparto {
  /** Lo que hay en total, si se sabe (transporte), y lo que piden las regiones que no tienen. */
  total?: number;
  pide: number[];
  cap: number[];
  hab: number[];
  llenas: number[];
  estado: number[];
}
/** Las de transporte, que están en red-2010.json; las demás letras tienen su propio archivo. */
const esLetraRed = (red: NonNullable<DefinicionInfra['red']>): red is LetraRed =>
  !'elgrnowbdu'.includes(red);
const REPARTOS = new Map<string, Partial<Record<TipoInfra, Reparto>>>();
export const semilla = (texto: string): number =>
  [...texto].reduce((n, letra) => (n * 31 + letra.charCodeAt(0)) % 2147483647, 7);

/** El país de unas infraestructuras: el de sus regiones o, si no tiene, el que se anotó. */
export const paisDe = (
  { infraestructuras: i }: Pick<InfraCompleta, 'infraestructuras'>,
  zonas: readonly string[],
): string => i.pais ?? zonas[0]!.slice(0, 3);

function repartoDe2010(pais: string, zonas: readonly string[], tipo: TipoInfra): Reparto {
  let suyos = REPARTOS.get(pais);
  if (!suyos) REPARTOS.set(pais, (suyos = {}));
  const hecho = suyos[tipo];
  if (hecho && hecho.cap.length === zonas.length) return hecho;
  const { varia, ciudad, red } = INFRA[tipo];
  const de2010 = regionesIniciales(pais);
  const suyas = esCentral(tipo)
    ? centralesDe2010(pais, tipo)
    : red === 'l'
      ? lineasDe2010(pais)
      : red === 'r'
        ? plantasDe2010(pais)
        : red === 'w'
          ? publicasDe2010(pais, zonas)
          : red === 'b' || red === 'd' || red === 'u'
            ? obrasDeAguaDe2010(pais, zonas, red)
            : // (Gasoductos y almacenes de residuos: ninguno, o contados aparte.)
              red && esLetraRed(red)
              ? redDe2010(pais, red)
              : null;
  const filas = zonas.map((id, k) => {
    const { hab = 1, renta = 1, urb = 0.5 } = de2010[id] ?? {};
    const azar = crearAzar(semilla(`${id}${tipo}`));
    const mas = (): number => azar.siguiente() * 2 - 1;
    return {
      hab,
      // (Más plazas donde hay más ciudad, y unas regiones con más que otras.)
      cap: suyas
        ? (suyas[k] ?? 0)
        : red
          ? 0
          : hab * Math.exp(ciudad * (urb - 0.5) + varia[0] * mas()),
      pide: tipo === 'metro' ? metroQuePide((hab * urb) / 1e6, rentaDe2010(pais) * renta) : 0,
      llenas: 1 + varia[1] * mas(),
      estado: E.region * mas() + E.renta * Math.tanh(Math.log(Math.max(0.05, renta))),
    };
  });
  const habitan = suma(filas.map((f) => f.hab)) || 1;
  const total = suma(filas.map((f) => f.cap));
  const caben = total || 1;
  const cap = filas.map((f) => f.cap / caben);
  const usan = suma(filas.map((f, i) => cap[i]! * f.llenas)) || 1;
  const media = suma(filas.map((f, i) => cap[i]! * f.estado));
  const reparto: Reparto = {
    ...(red ? { total } : {}),
    pide: filas.map((f) => (f.cap > 0 ? 0 : f.pide)),
    cap,
    hab: filas.map((f) => f.hab / habitan),
    llenas: filas.map((f) => f.llenas / usan),
    estado: filas.map((f) => (zonas.length > 1 ? f.estado - media : 0)),
  };
  suyos[tipo] = reparto;
  return reparto;
}

// ── Quién las usa ──

/** Los kilómetros de metro que piden las ciudades de una región que no lo tiene. */
const metroQuePide = (urbanos: number, renta: number): number =>
  urbanos < config.demanda.desde
    ? 0
    : config.demanda.metro * urbanos * Math.min(1.3, renta / config.demanda.renta) ** 0.5;
/** Lo que se mueve: más, con más gente y con más producción (los puertos y los aviones, sobre todo esta). */
function losQueViajan(
  gente: number,
  { pib }: EconomiaPais,
): Record<'metro' | 'carreteras' | 'puertos' | 'aeropuertos' | TipoEnlace, number> {
  const van = Math.sqrt(Math.max(1, gente)) * Math.sqrt(Math.max(1, pib));
  const produce = Math.max(1, pib);
  return {
    carreteras: van,
    autopistas: van,
    trenes: van,
    altaVelocidad: van,
    metro: gente,
    puertos: produce,
    aeropuertos: produce,
  };
}

/** Lo que daban las centrales en 2010: megavatios de media en el año. */
const loQueDan = (pais: string): Record<TipoCentral, number> => {
  const genera = energiaDe2010(pais)?.genera;
  return Object.fromEntries(
    CENTRALES.map((tipo) => [tipo, (1000 * (genera?.[tipo] ?? 0)) / 8.76]),
  ) as Record<TipoCentral, number>;
};
/** Las que cuenta otro archivo: la vivienda pública (src/sim/vivienda.ts) y las obras de agua (src/sim/agua.ts). */
export type TipoAparte = 'viviendas' | 'embalses' | 'desaladoras' | 'depuradoras';
/** Lo que se usaba de ellas en 2010. */
const cuentaDe2010 = (pais: string, zonas: readonly string[]): Record<TipoAparte, number> => {
  const de = (tipo: TipoAparte, cap: number[]): number => INFRA[tipo].llenas.alto * suma(cap);
  return {
    viviendas: de('viviendas', publicasDe2010(pais, zonas)),
    embalses: de('embalses', obrasDeAguaDe2010(pais, zonas, 'b')),
    desaladoras: de('desaladoras', obrasDeAguaDe2010(pais, zonas, 'd')),
    depuradoras: de('depuradoras', obrasDeAguaDe2010(pais, zonas, 'u')),
  };
};
/** La parte del año que trabajaban. */
const cargaDe2010 = (pais: string, tipo: TipoCentral): number =>
  energiaDe2010(pais)?.carga[tipo] || energia.tipos[tipo].carga;

/** Los que usan cada tipo: enfermos, alumnos, universitarios, presos y habitantes. */
function losQueUsan(
  { demografia: d, educacion: e, economia, energia: luz }: InfraCompleta,
  pais: string,
): Record<Exclude<TipoInfra, TipoCentral | TipoAparte>, number> {
  const edad = (grupo: number): number => (d.h[grupo] ?? 0) + (d.m[grupo] ?? 0);
  const gente = habitantes(d);
  return {
    hospitales: usuarios(d, 'sanidad'),
    ...losQueViajan(gente, economia),
    // (Por las líneas eléctricas, lo que gasta el país: GWh al año.)
    lineas: 1000 * (luz?.demanda ?? energiaDe2010(pais)?.demanda ?? 1),
    // (Estas no se llenan de gente: se cuentan en src/sim/combustibles.ts.)
    gasoductos: 1,
    regasificadoras: 1,
    // (Ni estos: en src/sim/residuos.ts.)
    almacenNuclear: 1,
    almacenProfundo: 1,
    colegios:
      0.4 * edad(0) * (e?.infantil ?? 0.5) +
      edad(1) * (e?.primaria ?? 0.9) +
      edad(2) * (e?.primaria ?? 0.9) +
      0.5 * edad(3) * (e?.secundaria ?? 0.6),
    universidades: (0.35 * edad(3) + 0.8 * edad(4)) * (e?.universidad ?? 0.2),
    prisiones: gente,
    comisarias: gente,
  };
}

type Enteros = [presos: number, uso: number | null, policias: number];
const ENTEROS = config.porCienMil as unknown as Record<EconomiaPais['nivelRenta'], Enteros>;
const PROPIOS = config.propios as unknown as Record<string, Enteros | undefined>;

/** La parte de las plazas que se usa con ese estado: muy mal, se cierran plantas y aulas. */
export const parteAbierta = (estado: number): number =>
  estado >= C.desde ? 1 : C.minimo + ((1 - C.minimo) * Math.max(0, estado)) / C.desde;

const porUso = (
  { presupuesto, economia }: Pick<InfraCompleta, 'presupuesto' | 'economia'>,
  tipo: TipoInfra,
  partida: 'mantenimiento' | 'inversion',
  usan: number,
): number =>
  Math.max(0, presupuesto.ministerios[INFRA[tipo].ministerio][partida]) /
  economia.nivelPrecios /
  Math.max(1, usan);
const rentaReal = ({ economia, presupuesto }: Pick<InfraCompleta, 'economia' | 'presupuesto'>) =>
  economia.pib / Math.max(1, presupuesto.activos);

/**
 * Pone las de 2010 a los países que no las tienen (al empezar o al cargar una partida anterior; en esta, si
 * solo faltan las de algún tipo, esas).
 */
export function ponerInfraestructuras(partida: Pick<Partida, 'paises' | 'fecha'>): void {
  for (const [pais, estado] of Object.entries(partida.paises)) {
    const { economia, presupuesto, demografia } = estado;
    const antes = estado.infraestructuras;
    const faltan = TIPOS_INFRA.filter((tipo) => !antes?.redes[tipo]);
    if (!economia || !presupuesto || !demografia || faltan.length === 0) continue;
    const completo = estado as unknown as InfraCompleta;
    const usan = {
      ...losQueUsan(completo, pais),
      ...loQueDan(pais),
      ...cuentaDe2010(pais, zonasDe(estado)),
    };
    const zonas = zonasDe(estado);
    const gente = habitantes(demografia);
    const [presos, llenas, policias] = PROPIOS[pais] ?? ENTEROS[economia.nivelRenta];
    const redes = antes?.redes ?? ({} as Infraestructuras['redes']);
    const base = antes?.base ?? ({} as Infraestructuras['base']);
    for (const tipo of faltan) {
      const D = INFRA[tipo];
      const r = repartoDe2010(pais, zonas, tipo);
      const media = entre(
        E.base + E.servicio * (presupuesto.servicios?.base[D.ministerio] ?? 50) + D.estado,
        12,
        90,
      );
      // (Donde no hay ninguna, sin decimales: ocupa menos en la partida guardada.)
      const estados = r.estado.map((mas, k) =>
        redondo(entre(media + mas, 8, 94), r.cap[k]! > 0 ? 2 : 0),
      );
      const uso =
        (tipo === 'prisiones' ? llenas : esCentral(tipo) ? cargaDe2010(pais, tipo) : null) ??
        D.llenas[economia.nivelRenta];
      // Lo que se usa de verdad (con el estado que tienen) da las plazas que hay.
      const edificios = {
        hospitales: ((estado.sanidad?.camas ?? 2.5) * gente) / 1000,
        colegios: usan.colegios / uso,
        universidades: usan.universidades / uso,
        prisiones: ((presos / 1e5) * gente) / uso,
        comisarias: ((policias / 1e5) * gente) / uso,
      } as Partial<Record<TipoInfra, number>>;
      const abiertas = suma(r.cap.map((parte, i) => parte * parteAbierta(estados[i]!)));
      const cap = r.total ?? edificios[tipo]! / abiertas;
      redes[tipo] = { cap: r.cap.map((parte) => redondo(cap * parte, 2)), estado: estados };
      base[tipo] = {
        cap: redondo(cap, 2),
        usan: redondo(usan[tipo], 1),
        llenas: uso,
        exceso: 0,
        // (Si no hay ninguna, el que tendrían.)
        estado: redondo(cap > 0 ? suma(r.cap.map((parte, i) => parte * estados[i]!)) : media, 2),
        mantiene: redondo(porUso(completo, tipo, 'mantenimiento', usan[tipo]), 4),
        invierte: redondo(porUso(completo, tipo, 'inversion', usan[tipo]), 4),
        renta: redondo(rentaReal(completo), 2),
      };
    }
    const todos = <T>(de: (tipo: TipoInfra) => T): Record<TipoInfra, T> =>
      Object.fromEntries(TIPOS_INFRA.map((tipo) => [tipo, de(tipo)])) as Record<TipoInfra, T>;
    estado.infraestructuras = {
      ...antes,
      ...(estado.territorio ? {} : { pais }),
      redes,
      conserva: todos((tipo) => antes?.conserva[tipo] ?? 1),
      obras: antes?.obras ?? [],
      usan: todos((tipo) => antes?.usan[tipo] ?? redondo(usan[tipo], 1)),
      base,
    };
    for (const tipo of faltan) base[tipo].exceso = redondo(excesoDe(completo, tipo), 4);
    if (faltan.includes('altaVelocidad')) seguirConLasDe2010(completo, pais, zonas, partida.fecha);
  }
}

/** Las líneas de alta velocidad que estaban en obras: siguen (o, si se carga una partida posterior, ya están). */
function seguirConLasDe2010(
  estado: InfraCompleta,
  pais: string,
  zonas: readonly string[],
  fecha: string,
): void {
  const { infraestructuras: i } = estado;
  const tipo = 'altaVelocidad';
  const pasados = 12 * (Number(fecha.slice(0, 4)) - 2010) + Number(fecha.slice(5, 7)) - 1;
  for (const { a, b, km, meses: faltan } of enObrasEn2010(pais, zonas)) {
    const meses = Math.max(
      faltan + 6,
      Math.round(INFRA[tipo].meses * (1 + 0.3 * (faltan > 40 ? 1 : 0))),
    );
    const coste = Math.round(costeDeConstruir(estado, tipo, km));
    i.contador = (i.contador ?? 0) + 1;
    const obra: ObraInfra = {
      id: `o${i.contador}`,
      tipo,
      region: a,
      hasta: b,
      heredada: true,
      clase: 'construir',
      desde: masMeses(fecha, faltan - meses - pasados),
      meses,
      quedan: faltan - pasados,
      coste,
      gastado: Math.round(coste * (1 - faltan / meses)),
      antes: Math.round(i.base[tipo].estado),
      plazas: km,
      edificios: 1,
      ritmo: 'normal',
      usan: 0.6,
      previstos: 0.6,
    };
    if (obra.quedan <= 0) {
      ponerLoNuevo(estado, obra);
      continue;
    }
    i.obras.push(obra);
    obra.prevista = masMeses(fecha, mesesQueFaltan(estado, obra) ?? obra.quedan);
  }
}
/** Una fecha, unos meses después (o antes). */
function masMeses(fecha: string, meses: number): string {
  const n = 12 * Number(fecha.slice(0, 4)) + Number(fecha.slice(5, 7)) - 1 + meses;
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}-01`;
}

// ── Cómo están ──

/** Las de un tipo en una región. */
export interface InfraRegional {
  region: string;
  /** Cuántos edificios son, más o menos. */
  edificios: number;
  /** Lo que cabe en total y lo que se puede usar hoy. */
  cap: number;
  abiertas: number;
  /** De 0 a 100. */
  estado: number;
  /** La parte que se usa (1: están llenas). */
  llenas: number;
  /** La parte de los habitantes del país que vive en ella. */
  gente: number;
  obra?: ObraInfra;
}

const NINGUNA: ReadonlySet<ObraInfra> = new Set();
/** Las de un tipo en cada región del país. */
export function porRegiones(estado: InfraCompleta, tipo: TipoInfra): InfraRegional[] {
  const { infraestructuras: i } = estado;
  const zonas = zonasDe(estado);
  const r = repartoDe2010(paisDe(estado, zonas), zonas, tipo);
  const viven = partes(estado);
  const { cap, estado: estados } = i.redes[tipo];
  const base = i.base[tipo];
  /** Los que las usan, frente a las plazas de 2010. */
  const mas = i.usan[tipo] / Math.max(0.1, base.usan);
  const usan = base.llenas * abiertasDe2010(i, tipo, r);
  const { trae } = i.redes[tipo];
  const suyas = i.obras.filter((o) => o.tipo === tipo);
  // (Las centrales trabajan todas lo mismo, y lo que cuenta otro archivo se reparte igual.)
  const trabajan =
    INFRA[tipo].central || INFRA[tipo].cuenta
      ? i.usan[tipo] / Math.max(0.01, suma(cap.map((n, k) => n * parteAbierta(estados[k] ?? 0))))
      : null;
  const marchan = suyas.length > 0 ? obrasEnMarcha(i) : NINGUNA;
  return zonas.map((region, k) => {
    const obra = suyas.find((o) => o.region === region || o.hasta === region);
    const plazas = cap[k] ?? 0;
    const abiertas = plazas * parteAbierta(estados[k] ?? 0) * (1 - loQueCierra(obra, marchan));
    const suyos =
      (usan * r.cap[k]! * r.llenas[k]! + r.pide[k]! + (trae?.[k] ?? 0)) *
      mas *
      (viven[k]! / Math.max(1e-9, r.hab[k]!));
    return {
      region,
      edificios: Math.max(plazas > 0 ? 1 : 0, Math.round(plazas / INFRA[tipo].tamano)),
      cap: plazas,
      abiertas,
      estado: estados[k] ?? 0,
      llenas: !(plazas > 0) ? 0 : trabajan !== null ? trabajan : suyos / Math.max(0.01, abiertas),
      gente: viven[k]!,
      ...(obra ? { obra } : {}),
    };
  });
}
/** Las plazas que se podían usar en 2010 en todo el país (no cambian: se calculan una vez). */
const ABIERTAS = new WeakMap<BaseInfra, number>();
const abiertasDe2010 = (i: Infraestructuras, tipo: TipoInfra, r: Reparto): number => {
  const base = i.base[tipo];
  let abiertas = ABIERTAS.get(base);
  if (abiertas === undefined) {
    const { cap, estado } = base;
    abiertas = suma(
      r.cap.map((parte, k) => cap * parte * parteAbierta(estadoDe2010(estado, r, k))),
    );
    ABIERTAS.set(base, abiertas);
  }
  return abiertas;
};
const estadoDe2010 = (media: number, r: Reparto, k: number): number =>
  entre(media + r.estado[k]!, 8, 94);
/** El estado que tenían en 2010 las de cada región. */
export function estadosDe2010(
  estado: Pick<InfraCompleta, 'infraestructuras' | 'territorio'>,
  tipo: TipoInfra,
): number[] {
  const zonas = zonasDe(estado);
  const r = repartoDe2010(paisDe(estado, zonas), zonas, tipo);
  return zonas.map((_, k) => estadoDe2010(estado.infraestructuras.base[tipo].estado, r, k));
}

/** Lo que se pasa de lo que cabe, de media (tanto por uno). */
function excesoDe(estado: InfraCompleta, tipo: TipoInfra): number {
  return suma(porRegiones(estado, tipo).map((r) => r.gente * entre(r.llenas - 1, 0, 1.5)));
}

/** Las de un tipo en todo el país. */
export interface ResumenInfra {
  edificios: number;
  cap: number;
  abiertas: number;
  estado: number;
  llenas: number;
  exceso: number;
  obras: number;
}
export function resumenDe(estado: InfraCompleta, tipo: TipoInfra): ResumenInfra {
  const filas = porRegiones(estado, tipo);
  const cap = suma(filas.map((f) => f.cap));
  const abiertas = suma(filas.map((f) => f.abiertas));
  return {
    edificios: suma(filas.map((f) => f.edificios)),
    cap,
    abiertas,
    // (Si no hay, el que tendrían en 2010.)
    estado:
      cap > 0
        ? suma(filas.map((f) => f.cap * f.estado)) / cap
        : estado.infraestructuras.base[tipo].estado,
    llenas: suma(filas.map((f) => f.llenas * f.abiertas)) / Math.max(0.01, abiertas),
    exceso: suma(filas.map((f) => f.gente * entre(f.llenas - 1, 0, 1.5))),
    obras: filas.filter((f) => f.obra).length,
  };
}

/** El estado de todas las del país (0 a 100): la media de los tipos que tiene. */
export function estadoDeTodas(estado: InfraCompleta): number {
  const medias = TIPOS_INFRA.flatMap((tipo) => {
    const { cap, estado: estados } = estado.infraestructuras.redes[tipo];
    const total = suma(cap);
    return total > 0 ? [suma(cap.map((n, k) => n * estados[k]!)) / total] : [];
  });
  return suma(medias) / Math.max(1, medias.length);
}

/** Las camas de hospital que se pueden usar por cada 1.000 habitantes (para la sanidad). */
export function camasPorMil(estado: InfraCompleta): number {
  const { infraestructuras: i, demografia } = estado;
  const zonas = zonasDe(estado);
  const { cap, estado: estados } = i.redes.hospitales;
  const marchan = obrasEnMarcha(i);
  const abiertas = cap.map((n, k) => {
    const obra = i.obras.find((o) => o.tipo === 'hospitales' && o.region === zonas[k]);
    return n * parteAbierta(estados[k]!) * (1 - loQueCierra(obra, marchan));
  });
  return (1000 * suma(abiertas)) / Math.max(1, habitantes(demografia));
}

/** Los puntos que suman o quitan a la calidad de un ministerio, frente a 2010 (0 a 100). */
export function puntosDeEdificios(estado: InfraCompleta, ministerio: Ministerio): number {
  let puntos = 0;
  for (const tipo of tiposDe(ministerio)) {
    const { estado: como, exceso } = resumenDe(estado, tipo);
    const base = estado.infraestructuras.base[tipo];
    puntos +=
      INFRA[tipo].peso * (S.estado * (como - base.estado) + S.llenas * (exceso - base.exceso));
  }
  const [min, max] = S.limites as [number, number];
  // (Si falta electricidad, se nota mucho más.)
  const { energia: e } = estado;
  if (ministerio === 'energia' && e) puntos -= (energia.efectos.servicio * e.falta) / e.demanda;
  return redondo(entre(puntos, min, max), 2);
}

// ── Lo que se cuidan ──

/** Lo que piden los servicios de un país más rico (como en servicios.ts). */
const exigencia = (estado: InfraCompleta, tipo: TipoInfra): number =>
  Math.max(1, rentaReal(estado) / Math.max(1, estado.infraestructuras.base[tipo].renta)) **
  servicios.exigencia;

const frente = (ahora: number, antes: number): number => (antes > 0 ? ahora / antes : 1);

/** Lo que se cuidan las de un tipo (1, como en 2010). */
export function loQueSeCuidan(estado: InfraCompleta, tipo: TipoInfra): number {
  const { conserva, base, usan: hoy } = estado.infraestructuras;
  const b = base[tipo];
  const usan = INFRA[tipo].cuenta ? { [tipo]: b.usan } : hoy;
  const pide = exigencia(estado, tipo);
  const [min, max] = U.limites as [number, number];
  const mantiene = frente(porUso(estado, tipo, 'mantenimiento', usan[tipo]), b.mantiene) / pide;
  const invierte = frente(porUso(estado, tipo, 'inversion', usan[tipo]), b.invierte) / pide;
  return entre(
    conserva[tipo] *
      Math.max(0.001, mantiene) ** U.mantenimiento *
      Math.max(0.001, invierte) ** U.inversion,
    min,
    max,
  );
}
/** Lo que se invierte en las de un tipo por cada uno que las usa, frente a 2010 y a lo que piden. */
export const inversionEn = (estado: InfraCompleta, tipo: TipoInfra): number =>
  frente(
    porUso(estado, tipo, 'inversion', estado.infraestructuras.usan[tipo]),
    estado.infraestructuras.base[tipo].invierte,
  ) / exigencia(estado, tipo);
/** El estado al que se va, cuidándolas así, desde el de 2010. */
export const estadoAlQueVa = (de2010: number, cuida: number): number =>
  conEseCuidado(de2010, cuidado(cuida));
const cuidado = (cuida: number): number => (E.vejez * cuida) ** E.exponente;
const conEseCuidado = (de2010: number, cuidadas: number): number =>
  entre(100 - (100 - de2010) / cuidadas, E.limites[0]!, E.limites[1]!);

// ── Lo que cuestan ──

export const rentaPorHabitante = ({ economia, demografia }: InfraCompleta): number =>
  pibNominal(economia) / Math.max(1, habitantes(demografia));
/** Lo que cuesta hacer nuevas unas plazas (dólares de hoy). */
export function costeDeConstruir(estado: InfraCompleta, tipo: TipoInfra, plazas: number): number {
  const { coste, dolares } = INFRA[tipo];
  const renta = rentaPorHabitante(estado);
  if (!dolares) return plazas * coste * renta;
  // (Una central: los mismos dólares en todas partes, algo menos en los países pobres.)
  const { nivelPrecios } = estado.economia;
  const local = Math.min(1.3, renta / nivelPrecios / energia.cuesta.renta) ** energia.cuesta.local;
  return plazas * dolares * nivelPrecios * local * (estado.energia?.tecnica?.[tipo] ?? 1);
}
/** Lo que se gasta al año en conservar las de un tipo, según lo que se decida. */
export function costeDeConservar(
  estado: InfraCompleta,
  tipo: TipoInfra,
  cuanto = estado.infraestructuras.conserva[tipo],
): number {
  const plazas = suma(estado.infraestructuras.redes[tipo].cap);
  return Math.round(costeDeConstruir(estado, tipo, plazas) * INFRA[tipo].mantiene * cuanto);
}
/** Lo que se gasta al año en una obra mientras avanza, lo pague quien lo pague (dólares). */
export const gastoAlAnio = (estado: InfraCompleta, o: ObraInfra): number =>
  (o.tramite ?? 0) > 0 ? 0 : ((12 * o.coste) / o.meses) * avanceDe(estado, o);
/** Y lo que le cuesta de más al Estado: nada si la hace una empresa o si ya se pagaba en 2010. */
export const costeAlAnio = (estado: InfraCompleta, o: ObraInfra): number =>
  o.paga || o.heredada ? 0 : gastoAlAnio(estado, o);
/** Lo que se gasta en obras que no estaban en 2010 (lo de antes ya daba empleo). */
const loNuevo = (estado: InfraCompleta, o: ObraInfra): number =>
  o.heredada ? 0 : gastoAlAnio(estado, o);
/** Lo que cuestan al año las obras de ahora (dólares). */
export const costeDeLasObras = (estado: InfraCompleta): number =>
  Math.round(suma([...obrasEnMarcha(estado.infraestructuras)].map((o) => costeAlAnio(estado, o))));
/** Lo que cuesta al año el servicio de las plazas que ha añadido el Gobierno (o se ahorra con las cerradas). */
export const costeDeLasPropias = (estado: InfraCompleta): number =>
  suma(
    SIN_CENTRALES.map(
      (tipo) =>
        costeDeConstruir(
          estado,
          tipo,
          suma(estado.infraestructuras.redes[tipo].propias ?? []) -
            (estado.infraestructuras.redes[tipo].empresa ?? 0),
        ) * mantenerUna(tipo),
    ),
  );
/** Lo que cuesta al año el servicio de una plaza nueva, frente a construirla. */
export const mantenerUna = (tipo: TipoInfra): number =>
  INFRA[tipo].mantiene + (INFRA[tipo].cuenta ? 0 : obras.mantener);
/** Lo que se gasta de más (o de menos) que en 2010, con las obras (dólares al año). */
export const costeDeLasInfraestructuras = (estado: InfraCompleta): number =>
  Math.round(
    suma(
      SIN_CENTRALES.map(
        (tipo) => costeDeConservar(estado, tipo) - costeDeConservar(estado, tipo, 1),
      ),
    ),
  ) +
  costeDeLasObras(estado) +
  Math.round(costeDeLasPropias(estado));
/** Los empleos que da un gasto en obras y conservación (al año). */
export const empleosDe = (estado: InfraCompleta, gasto: number): number =>
  Math.round(gasto / Math.max(1, config.empleo.renta * rentaPorHabitante(estado)));

// ── La cola de obras ──

/** Las que avanzan: las primeras de la cola de cada ministerio, sin las paradas. */
export function obrasEnMarcha({ obras: cola }: Pick<Infraestructuras, 'obras'>): Set<ObraInfra> {
  const cuantas: Partial<Record<Ministerio, number>> = {};
  const marchan = new Set<ObraInfra>();
  for (const o of cola) {
    if (o.ritmo === 'parada' || o.caso) continue;
    const { ministerio } = INFRA[o.tipo];
    const van = cuantas[ministerio] ?? 0;
    if (van >= obras.cola.aLaVez) continue;
    cuantas[ministerio] = van + 1;
    marchan.add(o);
  }
  return marchan;
}
/** La parte de las plazas de la región que se cierra por una obra. */
const loQueCierra = (obra: ObraInfra | undefined, marchan: ReadonlySet<ObraInfra>): number =>
  !obra || (obra.tramite ?? 0) > 0 || !marchan.has(obra)
    ? 0
    : obra.clase === 'reparar'
      ? O.cierra
      : obras.clases[obra.clase].cierra;

/** Lo deprisa que van las obras de un ministerio, según el dinero que hay (1, lo previsto). */
export function fondosParaObras(estado: InfraCompleta, tipo: TipoInfra): number {
  const { usan, base } = estado.infraestructuras;
  const invierte =
    frente(porUso(estado, tipo, 'inversion', usan[tipo]), base[tipo].invierte) /
    exigencia(estado, tipo);
  const [min, max] = F.limites as [number, number];
  const mercado = estado.mercado;
  return (
    entre(Math.max(0.001, invierte) ** F.inversion, min, max) *
    (mercado?.quiebra ? F.quiebra : mercado?.programa ? F.rescate : 1)
  );
}
/** Los meses de obra que se hacen en un mes. */
export const avanceDe = (estado: InfraCompleta, o: ObraInfra): number =>
  obras.ritmos[o.ritmo ?? 'normal'].avanza * (o.paga ? 1 : fondosParaObras(estado, o.tipo));
/** Los meses que faltan para que acabe, al ritmo de ahora (null: está parada o espera su turno). */
export function mesesQueFaltan(estado: InfraCompleta, o: ObraInfra): number | null {
  if (!obrasEnMarcha(estado.infraestructuras).has(o)) return null;
  return Math.ceil((o.tramite ?? 0) + o.quedan / Math.max(0.05, avanceDe(estado, o)));
}
/** La parte de la obra que está hecha (tanto por uno). */
export const parteHecha = (o: Pick<ObraInfra, 'quedan' | 'meses'>): number =>
  entre(1 - o.quedan / Math.max(1, o.meses), 0, 1);

// ── Reparar ──

/** Por qué no se pueden reparar las de una región; null si se puede. */
export type ImpedimentoObra =
  | 'enObras'
  | 'bien'
  | 'demasiadas'
  | 'grande'
  | 'sinMar'
  | 'limpia'
  | 'sinVecina'
  | 'yaHay'
  | 'sinEmpresa'
  | 'sinRio'
  | 'prohibida'
  | 'sinTecnica'
  | 'sinAcuerdo'
  | 'sinCompras'
  | 'sinGas'
  | 'sinNucleares';
export function impedimentoReparar(
  estado: InfraCompleta,
  tipo: TipoInfra,
  region: string,
): ImpedimentoObra | null {
  const k = zonasDe(estado).indexOf(region);
  const red = estado.infraestructuras.redes[tipo];
  if (k < 0 || (red.estado[k] ?? 100) >= O.desde || !(red.cap[k]! > 0)) return 'bien';
  return impedimentoObra(estado, tipo, region);
}
/** Por qué no cabe otra obra: ya hay una de ese tipo en la región o la cola está llena. */
export function impedimentoObra(
  { infraestructuras: i, territorio }: Pick<InfraCompleta, 'infraestructuras' | 'territorio'>,
  tipo: TipoInfra,
  region: string,
): ImpedimentoObra | null {
  if (tipo === 'puertos' || tipo === 'regasificadoras' || tipo === 'desaladoras') {
    const zonas = zonasDe({ territorio });
    const puertos = redDe2010(paisDe({ infraestructuras: i }, zonas), 'p') ?? [];
    if (!((puertos[zonas.indexOf(region)] ?? 0) > 0)) return 'sinMar';
  }
  if (i.obras.some((o) => o.tipo === tipo && !o.hasta && o.region === region)) return 'enObras';
  return colaDe(i, INFRA[tipo].ministerio).length >= obras.cola.maximo ? 'demasiadas' : null;
}
/** Las obras de un ministerio, en su orden. */
export const colaDe = (
  { obras: cola }: Pick<Infraestructuras, 'obras'>,
  ministerio: Ministerio,
): ObraInfra[] => cola.filter((o) => INFRA[o.tipo].ministerio === ministerio);
/** Lo que cuesta y lo que se tarda en reparar las de una región. */
export function costeDeReparar(
  estado: InfraCompleta,
  tipo: TipoInfra,
  region: string,
): { coste: number; meses: number } {
  const { cap, estado: estados } = estado.infraestructuras.redes[tipo];
  const k = zonasDe(estado).indexOf(region);
  const falta = Math.max(0, O.deja - (estados[k] ?? O.deja)) / 100;
  return {
    coste: Math.round(costeDeConstruir(estado, tipo, cap[k] ?? 0) * O.coste * falta),
    meses: Math.max(3, Math.round(INFRA[tipo].meses * O.meses * (0.5 + 2 * falta))),
  };
}

// ── Cada mes ──

/** Pasa un mes. Devuelve las obras que terminan. (La calidad cambia despacio: no hace falta mirarla cada mes.) */
export function mesDeInfraestructuras(estado: EstadoConInfra, conCalidad = true): ObraInfra[] {
  if (!conInfraestructuras(estado)) return [];
  const { infraestructuras: i } = estado;
  const zonas = zonasDe(estado);
  const pais = paisDe(estado, zonas);
  const viven = partes(estado);
  // (Lo que dan las centrales lo pone src/sim/energia.ts.)
  const ahora = { ...i.usan, ...losQueUsan(estado, pais) };
  const [min, max] = C.limites as [number, number];
  for (const tipo of TIPOS_INFRA) {
    const red = i.redes[tipo];
    const base = i.base[tipo];
    const antes = i.usan[tipo];
    // (Si crecen los que las usan, con el mismo dinero por persona se hacen plazas para ellos.)
    const mas = antes > 0 ? Math.max(1, ahora[tipo] / antes) : 1;
    i.usan[tipo] = redondo(ahora[tipo], 1);
    const { fija } = INFRA[tipo];
    if (fija && !red.cap.some((n) => n > 0)) continue;
    const r = repartoDe2010(pais, zonas, tipo);
    const cuidadas = cuidado(loQueSeCuidan(estado, tipo));
    const invierte =
      frente(porUso(estado, tipo, 'inversion', ahora[tipo]), base.invierte) /
      exigencia(estado, tipo);
    const hacen = entre(Math.max(0.001, invierte) ** C.inversion, min, max);
    const usan = ahora[tipo] / Math.max(0.1, base.usan);
    for (let k = 0; k < zonas.length; k++) {
      if (!(red.cap[k]! > 0)) continue;
      const meta = conEseCuidado(estadoDe2010(base.estado, r, k), cuidadas);
      const como = red.estado[k]!;
      red.estado[k] = redondo(como + ((meta - como) * E.ritmo) / 12, 3);
      if (fija) continue;
      const cap = red.cap[k]! * (invierte > 0.2 ? mas : 1);
      const hacenFalta =
        base.cap * r.cap[k]! * (viven[k]! / Math.max(1e-9, r.hab[k]!)) * usan * hacen;
      // (Lo que construye el Gobierno se queda, y lo que cierra no vuelve a abrirse solo.)
      const propias = red.propias?.[k] ?? 0;
      const falta = Math.max(0, hacenFalta + Math.min(0, propias)) - cap;
      const sobra = cap - (hacenFalta + Math.max(0, propias));
      red.cap[k] = redondo(
        cap + (falta > 0 ? falta * C.crece : sobra > 0 ? -sobra * C.mengua : 0) / 12,
        2,
      );
    }
  }
  // Las obras.
  const acaban: ObraInfra[] = [];
  for (const obra of obrasEnMarcha(i)) {
    if ((obra.tramite ?? 0) > 0) {
      obra.tramite! -= 1;
      continue;
    }
    obra.quedan = redondo(Math.max(0, obra.quedan - avanceDe(estado, obra)), 3);
    obra.gastado = Math.round(
      Math.min(obra.coste, Math.max(obra.gastado, obra.coste * parteHecha(obra))),
    );
    if (obra.quedan > 0) continue;
    obra.gastado = obra.coste;
    acaban.push(obra);
    ponerLoNuevo(estado, obra);
  }
  if (acaban.length > 0) i.obras = i.obras.filter((o) => o.quedan > 0);
  notarLasInfraestructuras(estado, conCalidad || acaban.length > 0);
  return acaban;
}

/** Lo que deja una obra al terminar: los edificios reparados, o las plazas nuevas. */
export function ponerLoNuevo(
  estado: Pick<InfraCompleta, 'infraestructuras' | 'territorio'>,
  obra: ObraInfra,
): void {
  const { tipo, region, hasta, clase, plazas = 0, ritmo = 'normal', paga } = obra;
  const { infraestructuras: i } = estado;
  const zonas = zonasDe(estado);
  if (tipo === 'gasoductos' && hasta !== undefined) {
    // (Viene de otro país: todo en la región por la que entra.)
    ponerLoNuevo(estado, { ...obra, hasta: undefined });
    return;
  }
  if (hasta !== undefined && clase !== 'reparar') {
    // (Un enlace nuevo: la mitad de los kilómetros en cada región.)
    for (const una of [region, hasta]) {
      ponerLoNuevo(estado, { ...obra, region: una, hasta: undefined, plazas: plazas / 2 });
    }
    if (tipo === 'lineas') return;
    i.enlaces = [
      ...(i.enlaces ?? []).filter((e) => !mismoEnlace(e, region, hasta, tipo)),
      { a: region, b: hasta, tipo: tipo as TipoEnlace, ...(paga ? { peaje: true as const } : {}) },
    ];
    return;
  }
  const k = zonas.indexOf(region);
  if (k < 0) return;
  const red = i.redes[tipo];
  if (clase === 'reparar') {
    red.estado[k] = Math.max(red.estado[k]!, O.deja);
    return;
  }
  const deja = obras.clases[clase].deja + obras.ritmos[ritmo].deja;
  const total = red.cap[k]! + plazas;
  red.estado[k] = redondo(
    (red.estado[k]! * red.cap[k]! + deja * plazas) / Math.max(0.01, total),
    3,
  );
  red.cap[k] = redondo(total, 2);
  red.propias ??= zonas.map(() => 0);
  red.propias[k] = redondo(red.propias[k]! + plazas, 2);
  // (Lo que explota una empresa no le cuesta nada al Estado, pero se queda.)
  if (paga) red.empresa = redondo((red.empresa ?? 0) + plazas, 2);
  if (obra.usan) {
    red.trae ??= zonas.map(() => 0);
    red.trae[k] = redondo(red.trae[k]! + obra.usan * plazas, 2);
  }
}

// ── Los enlaces entre regiones (Fase 44) ──

export const mismoEnlace = (
  e: { a: string; b: string; tipo: TipoInfra },
  a: string,
  b: string,
  tipo: TipoInfra,
): boolean => e.tipo === tipo && ((e.a === a && e.b === b) || (e.a === b && e.b === a));
/** Un enlace posible entre dos regiones vecinas, con lo que hay hoy. */
export interface EnlaceDeHoy extends Vecindad {
  /** Los que cobran peajes. */
  peajes: TipoEnlace[];
}
/** Los enlaces entre las regiones de un país, con lo que hay hoy en cada uno. */
export function enlacesDe(
  estado: Pick<InfraCompleta, 'infraestructuras' | 'territorio'>,
): EnlaceDeHoy[] {
  const zonas = zonasDe(estado);
  const cambiados = estado.infraestructuras.enlaces ?? [];
  return vecindadesDe(paisDe(estado, zonas), zonas).map((v) => {
    const suyos = cambiados.filter(
      (e) => (e.a === v.a && e.b === v.b) || (e.a === v.b && e.b === v.a),
    );
    if (suyos.length === 0) return { ...v, peajes: [] };
    const hay = new Set(v.hay);
    for (const e of suyos) {
      if (e.cerrado) hay.delete(e.tipo);
      else hay.add(e.tipo);
    }
    return {
      ...v,
      hay: TIPOS_ENLACE.filter((tipo) => hay.has(tipo)),
      peajes: suyos.filter((e) => e.peaje && !e.cerrado).map((e) => e.tipo),
    };
  });
}

/**
 * Lo que notan las regiones: los empleos de las obras y lo que atraen unos servicios mejores (cambia despacio: en
 * los demás países se mira cada tres meses).
 */
export function notarEnLasRegiones(estado: InfraCompleta, conServicios = true): void {
  const { infraestructuras: i, economia, territorio } = estado;
  const pib = Math.max(1, pibNominal(economia));
  const marchan = [...obrasEnMarcha(i)].filter((o) => !((o.tramite ?? 0) > 0));
  const empleo = redondo((G.empleo * suma(marchan.map((o) => loNuevo(estado, o)))) / pib, 7);
  if (empleo !== (i.empleo ?? 0)) cambiarEmpleo(economia, empleo - (i.empleo ?? 0));
  if (empleo) i.empleo = empleo;
  else delete i.empleo;
  if (!territorio) return;
  const zonas = zonasDe(estado);
  const viven = partes(estado);
  const enObras: Record<string, number> = {};
  for (const o of marchan) {
    const k = zonas.indexOf(o.region);
    if (k < 0) continue;
    const suya = pib * viven[k]! * territorio.regiones[o.region]!.renta;
    enObras[o.region] = (enObras[o.region] ?? 0) + loNuevo(estado, o) / Math.max(1, suya);
  }
  for (const [region, parte] of Object.entries(enObras)) {
    territorio.regiones[region]!.renta *= 1 + (G.renta * Math.min(0.2, parte)) / 12;
  }
  if (marchan.length > 0) {
    territorio.obras = Object.fromEntries(
      Object.entries(enObras).map(([id, parte]) => [id, redondo(G.empleo * parte, 5)]),
    );
  } else delete territorio.obras;
  if (!conServicios) return;
  const atraen = loQueAtraen(estado);
  if (atraen.some((n) => Math.abs(n) > 0.003)) {
    territorio.servicios = Object.fromEntries(zonas.map((id, k) => [id, redondo(atraen[k]!, 4)]));
  } else delete territorio.servicios;
}
/** Lo que han mejorado los edificios de cada región frente a los de todo el país, desde 2010. */
function loQueAtraen(estado: InfraCompleta): number[] {
  const zonas = zonasDe(estado);
  const total = zonas.map(() => 0);
  for (const tipo of EDIFICIOS) {
    const r = repartoDe2010(paisDe(estado, zonas), zonas, tipo);
    const filas = porRegiones(estado, tipo);
    // (La media del país, como en resumenDe.)
    const cap = suma(filas.map((f) => f.cap)) || 1;
    const abiertas = suma(filas.map((f) => f.abiertas));
    const media = {
      estado: suma(filas.map((f) => f.cap * f.estado)) / cap,
      llenas: suma(filas.map((f) => f.llenas * f.abiertas)) / Math.max(0.01, abiertas),
    };
    filas.forEach((f, k) => {
      total[k]! +=
        (G.estado * (f.estado - media.estado - r.estado[k]!) -
          G.plazas * entre(f.llenas / Math.max(0.01, media.llenas) - r.llenas[k]!, -1, 1)) /
        EDIFICIOS.length;
    });
  }
  // (Las de transporte, por lo que unen a cada región.)
  const { conexion } = estado.infraestructuras;
  if (conexion) {
    const cambio = conexion.ahora.map((n, k) => n - (conexion.de2010[k] ?? n));
    const viven = partes(estado);
    const media = suma(cambio.map((n, k) => n * viven[k]!));
    cambio.forEach((n, k) => (total[k]! += (transporte.efectos.atrae * (n - media)) / 100));
  }
  return total;
}

/** Lo que cuestan, en el presupuesto, y lo que cambian la calidad de cada ministerio. */
export function notarLasInfraestructuras(estado: InfraCompleta, conCalidad = true): void {
  const { presupuesto } = estado;
  const coste = costeDeLasInfraestructuras(estado);
  if (coste) presupuesto.transversales.infraestructuras = coste;
  else delete presupuesto.transversales.infraestructuras;
  if (!presupuesto.servicios || !conCalidad) return;
  const edificios: Partial<Record<Ministerio, number>> = {};
  for (const ministerio of new Set(TIPOS_INFRA.map((tipo) => INFRA[tipo].ministerio))) {
    const puntos = puntosDeEdificios(estado, ministerio);
    if (puntos) edificios[ministerio] = puntos;
  }
  if (Object.keys(edificios).length > 0) presupuesto.servicios.edificios = edificios;
  else delete presupuesto.servicios.edificios;
}
