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
import servicios from './config/servicios.json';
import { habitantes, usuarios, type Demografia } from './demografia';
import { pibNominal, type EconomiaPais } from './economia';
import type { EstadoPais, Partida } from './partida';
import type { Ministerio, PresupuestoPais } from './presupuesto';
import { regionesIniciales } from './regiones';

const E = config.estado;
const U = config.cuida;
const C = config.cabe;
const S = config.servicio;
const O = config.reparar;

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
}
export const INFRA = config.tipos as unknown as Record<TipoInfra, DefinicionInfra>;
/** Los tipos que lleva un ministerio. */
export const tiposDe = (ministerio: Ministerio): TipoInfra[] =>
  TIPOS_INFRA.filter((tipo) => INFRA[tipo].ministerio === ministerio);

/** Las de un tipo, por regiones (en el orden de las regiones del país): lo que cabe y su estado (0 a 100). */
export interface RedInfra {
  cap: number[];
  estado: number[];
}
/** Una obra en una región. */
export interface ObraInfra {
  id: string;
  tipo: TipoInfra;
  region: string;
  clase: 'reparar';
  desde: string;
  meses: number;
  /** Los meses que faltan. */
  quedan: number;
  /** Lo que cuesta en total y lo gastado hasta ahora (dólares). */
  coste: number;
  gastado: number;
  /** El estado que tenían al empezar. */
  antes: number;
}

export interface Infraestructuras {
  redes: Record<TipoInfra, RedInfra>;
  /** Lo que se conserva cada tipo (1, como en 2010). */
  conserva: Record<TipoInfra, number>;
  obras: ObraInfra[];
  /** Los que usaban cada tipo el mes pasado. */
  usan: Record<TipoInfra, number>;
  /** El último cierre de urgencia. */
  cierre?: string;
  contador?: number;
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
  sanidad?: EstadoPais['sanidad'];
  educacion?: EstadoPais['educacion'];
};
export interface InfraCompleta {
  infraestructuras: Infraestructuras;
  economia: EconomiaPais;
  presupuesto: PresupuestoPais;
  demografia: Demografia;
  territorio?: EstadoPais['territorio'];
  sanidad?: EstadoPais['sanidad'];
  educacion?: EstadoPais['educacion'];
}
export const conInfraestructuras = <T extends EstadoConInfra>(
  estado: T | undefined,
): estado is T & InfraCompleta =>
  !!(estado?.infraestructuras && estado.economia && estado.presupuesto && estado.demografia);

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const redondo = (n: number, decimales = 4): number =>
  Math.round(n * 10 ** decimales) / 10 ** decimales || 0;
const suma = (l: readonly number[]): number => l.reduce((t, n) => t + n, 0);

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
  cap: number[];
  hab: number[];
  llenas: number[];
  estado: number[];
}
const REPARTOS = new Map<string, Reparto>();
const semilla = (texto: string): number =>
  [...texto].reduce((n, letra) => (n * 31 + letra.charCodeAt(0)) % 2147483647, 7);

function repartoDe2010(zonas: readonly string[], tipo: TipoInfra): Reparto {
  const pais = zonas[0]!.slice(0, 3);
  const clave = `${pais}-${tipo}`;
  const hecho = REPARTOS.get(clave);
  if (hecho && hecho.cap.length === zonas.length) return hecho;
  const { varia, ciudad } = INFRA[tipo];
  const de2010 = regionesIniciales(pais);
  const filas = zonas.map((id) => {
    const { hab = 1, renta = 1, urb = 0.5 } = de2010[id] ?? {};
    const azar = crearAzar(semilla(`${id}${tipo}`));
    const mas = (): number => azar.siguiente() * 2 - 1;
    return {
      hab,
      // (Más plazas donde hay más ciudad, y unas regiones con más que otras.)
      cap: hab * Math.exp(ciudad * (urb - 0.5) + varia[0] * mas()),
      llenas: 1 + varia[1] * mas(),
      estado: E.region * mas() + E.renta * Math.tanh(Math.log(Math.max(0.05, renta))),
    };
  });
  const habitan = suma(filas.map((f) => f.hab)) || 1;
  const caben = suma(filas.map((f) => f.cap)) || 1;
  const cap = filas.map((f) => f.cap / caben);
  const usan = suma(filas.map((f, i) => cap[i]! * f.llenas)) || 1;
  const media = suma(filas.map((f, i) => cap[i]! * f.estado));
  const reparto: Reparto = {
    cap,
    hab: filas.map((f) => f.hab / habitan),
    llenas: filas.map((f) => f.llenas / usan),
    estado: filas.map((f) => (zonas.length > 1 ? f.estado - media : 0)),
  };
  REPARTOS.set(clave, reparto);
  return reparto;
}

// ── Quién las usa ──

/** Los que usan cada tipo: enfermos, alumnos, universitarios, presos y habitantes. */
function losQueUsan({ demografia: d, educacion: e }: InfraCompleta): Record<TipoInfra, number> {
  const edad = (grupo: number): number => (d.h[grupo] ?? 0) + (d.m[grupo] ?? 0);
  const gente = habitantes(d);
  return {
    hospitales: usuarios(d, 'sanidad'),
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

/** Pone las de 2010 a los países que no las tienen (al empezar o al cargar una partida anterior). */
export function ponerInfraestructuras(partida: Pick<Partida, 'paises'>): void {
  for (const [pais, estado] of Object.entries(partida.paises)) {
    const { economia, presupuesto, demografia } = estado;
    if (!economia || !presupuesto || !demografia || estado.infraestructuras) continue;
    const completo = estado as unknown as InfraCompleta;
    const usan = losQueUsan(completo);
    const zonas = zonasDe(estado);
    const gente = habitantes(demografia);
    const [presos, llenas, policias] = PROPIOS[pais] ?? ENTEROS[economia.nivelRenta];
    const redes = {} as Infraestructuras['redes'];
    const base = {} as Infraestructuras['base'];
    for (const tipo of TIPOS_INFRA) {
      const D = INFRA[tipo];
      const r = repartoDe2010(zonas, tipo);
      const media = entre(
        E.base + E.servicio * (presupuesto.servicios?.base[D.ministerio] ?? 50) + D.estado,
        12,
        90,
      );
      const estados = r.estado.map((mas) => redondo(entre(media + mas, 8, 94), 2));
      const uso = (tipo === 'prisiones' ? llenas : null) ?? D.llenas[economia.nivelRenta];
      // Lo que se usa de verdad (con el estado que tienen) da las plazas que hay.
      const enUso = {
        hospitales: ((estado.sanidad?.camas ?? 2.5) * gente) / 1000,
        colegios: usan.colegios / uso,
        universidades: usan.universidades / uso,
        prisiones: ((presos / 1e5) * gente) / uso,
        comisarias: ((policias / 1e5) * gente) / uso,
      }[tipo];
      const abiertas = suma(r.cap.map((parte, i) => parte * parteAbierta(estados[i]!)));
      const cap = enUso / abiertas;
      redes[tipo] = { cap: r.cap.map((parte) => redondo(cap * parte, 2)), estado: estados };
      base[tipo] = {
        cap: redondo(cap, 2),
        usan: redondo(usan[tipo], 1),
        llenas: uso,
        exceso: 0,
        estado: redondo(suma(r.cap.map((parte, i) => parte * estados[i]!)), 2),
        mantiene: redondo(porUso(completo, tipo, 'mantenimiento', usan[tipo]), 4),
        invierte: redondo(porUso(completo, tipo, 'inversion', usan[tipo]), 4),
        renta: redondo(rentaReal(completo), 2),
      };
    }
    estado.infraestructuras = {
      redes,
      conserva: Object.fromEntries(TIPOS_INFRA.map((tipo) => [tipo, 1])) as Record<
        TipoInfra,
        number
      >,
      obras: [],
      usan: Object.fromEntries(TIPOS_INFRA.map((tipo) => [tipo, redondo(usan[tipo], 1)])) as Record<
        TipoInfra,
        number
      >,
      base,
    };
    for (const tipo of TIPOS_INFRA) base[tipo].exceso = redondo(excesoDe(completo, tipo), 4);
  }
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

/** Las de un tipo en cada región del país. */
export function porRegiones(estado: InfraCompleta, tipo: TipoInfra): InfraRegional[] {
  const { infraestructuras: i } = estado;
  const zonas = zonasDe(estado);
  const r = repartoDe2010(zonas, tipo);
  const viven = partes(estado);
  const { cap, estado: estados } = i.redes[tipo];
  const base = i.base[tipo];
  /** Los que las usan, frente a las plazas de 2010. */
  const usan = (i.usan[tipo] / Math.max(0.1, base.usan)) * base.llenas * abiertasDe2010(i, tipo, r);
  return zonas.map((region, k) => {
    const obra = i.obras.find((o) => o.tipo === tipo && o.region === region);
    const plazas = cap[k] ?? 0;
    const abiertas = plazas * parteAbierta(estados[k] ?? 0) * (obra ? 1 - O.cierra : 1);
    const suyos = usan * r.cap[k]! * r.llenas[k]! * (viven[k]! / Math.max(1e-9, r.hab[k]!));
    return {
      region,
      edificios: Math.max(plazas > 0 ? 1 : 0, Math.round(plazas / INFRA[tipo].tamano)),
      cap: plazas,
      abiertas,
      estado: estados[k] ?? 0,
      llenas: suyos / Math.max(0.01, abiertas),
      gente: viven[k]!,
      ...(obra ? { obra } : {}),
    };
  });
}
/** Las plazas que se podían usar en 2010 en todo el país. */
const abiertasDe2010 = (i: Infraestructuras, tipo: TipoInfra, r: Reparto): number => {
  const { cap, estado } = i.base[tipo];
  return suma(r.cap.map((parte, k) => cap * parte * parteAbierta(estadoDe2010(estado, r, k))));
};
const estadoDe2010 = (media: number, r: Reparto, k: number): number =>
  entre(media + r.estado[k]!, 8, 94);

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
  const cap = suma(filas.map((f) => f.cap)) || 1;
  const abiertas = suma(filas.map((f) => f.abiertas));
  return {
    edificios: suma(filas.map((f) => f.edificios)),
    cap,
    abiertas,
    estado: suma(filas.map((f) => f.cap * f.estado)) / cap,
    llenas: suma(filas.map((f) => f.llenas * f.abiertas)) / Math.max(0.01, abiertas),
    exceso: suma(filas.map((f) => f.gente * entre(f.llenas - 1, 0, 1.5))),
    obras: filas.filter((f) => f.obra).length,
  };
}

/** Las camas de hospital que se pueden usar por cada 1.000 habitantes (para la sanidad). */
export function camasPorMil(estado: InfraCompleta): number {
  const { infraestructuras: i, demografia } = estado;
  const zonas = zonasDe(estado);
  const { cap, estado: estados } = i.redes.hospitales;
  const abiertas = cap.map((n, k) => {
    const enObras = i.obras.some((o) => o.tipo === 'hospitales' && o.region === zonas[k]);
    return n * parteAbierta(estados[k]!) * (enObras ? 1 - O.cierra : 1);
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
  const { conserva, base, usan } = estado.infraestructuras;
  const b = base[tipo];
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
/** El estado al que se va, cuidándolas así, desde el de 2010. */
export function estadoAlQueVa(de2010: number, cuida: number): number {
  const [min, max] = E.limites as [number, number];
  return entre(100 - (100 - de2010) / (E.vejez * cuida) ** E.exponente, min, max);
}

// ── Lo que cuestan ──

const rentaPorHabitante = ({ economia, demografia }: InfraCompleta): number =>
  pibNominal(economia) / Math.max(1, habitantes(demografia));
/** Lo que cuesta hacer nuevas unas plazas (dólares de hoy). */
export const costeDeConstruir = (estado: InfraCompleta, tipo: TipoInfra, plazas: number): number =>
  plazas * INFRA[tipo].coste * rentaPorHabitante(estado);
/** Lo que se gasta al año en conservar las de un tipo, según lo que se decida. */
export function costeDeConservar(
  estado: InfraCompleta,
  tipo: TipoInfra,
  cuanto = estado.infraestructuras.conserva[tipo],
): number {
  const plazas = suma(estado.infraestructuras.redes[tipo].cap);
  return Math.round(costeDeConstruir(estado, tipo, plazas) * INFRA[tipo].mantiene * cuanto);
}
/** Lo que cuestan al año las obras de ahora (dólares). */
export const costeDeLasObras = ({ obras }: Infraestructuras): number =>
  Math.round(suma(obras.map((o) => (12 * o.coste) / o.meses)));
/** Lo que se gasta de más (o de menos) que en 2010, con las obras (dólares al año). */
export const costeDeLasInfraestructuras = (estado: InfraCompleta): number =>
  Math.round(
    suma(
      TIPOS_INFRA.map((tipo) => costeDeConservar(estado, tipo) - costeDeConservar(estado, tipo, 1)),
    ),
  ) + costeDeLasObras(estado.infraestructuras);
/** Los empleos que da un gasto en obras y conservación (al año). */
export const empleosDe = (estado: InfraCompleta, gasto: number): number =>
  Math.round(gasto / Math.max(1, config.empleo.renta * rentaPorHabitante(estado)));

// ── Reparar ──

/** Por qué no se pueden reparar las de una región; null si se puede. */
export type ImpedimentoObra = 'enObras' | 'bien' | 'demasiadas';
export function impedimentoReparar(
  estado: InfraCompleta,
  tipo: TipoInfra,
  region: string,
): ImpedimentoObra | null {
  const { obras, redes } = estado.infraestructuras;
  const k = zonasDe(estado).indexOf(region);
  if (k < 0 || (redes[tipo].estado[k] ?? 100) >= O.desde) return 'bien';
  if (obras.some((o) => o.tipo === tipo && o.region === region)) return 'enObras';
  const { ministerio } = INFRA[tipo];
  return obras.filter((o) => INFRA[o.tipo].ministerio === ministerio).length >= O.maximo
    ? 'demasiadas'
    : null;
}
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

/** Pasa un mes. Devuelve las obras que terminan. */
export function mesDeInfraestructuras(estado: EstadoConInfra): ObraInfra[] {
  if (!conInfraestructuras(estado)) return [];
  const { infraestructuras: i } = estado;
  const zonas = zonasDe(estado);
  const viven = partes(estado);
  const ahora = losQueUsan(estado);
  const [min, max] = C.limites as [number, number];
  for (const tipo of TIPOS_INFRA) {
    const red = i.redes[tipo];
    const base = i.base[tipo];
    const r = repartoDe2010(zonas, tipo);
    const antes = i.usan[tipo];
    // (Si crecen los que las usan, con el mismo dinero por persona se hacen plazas para ellos.)
    const mas = antes > 0 ? Math.max(1, ahora[tipo] / antes) : 1;
    i.usan[tipo] = redondo(ahora[tipo], 1);
    const cuida = loQueSeCuidan(estado, tipo);
    const invierte =
      frente(porUso(estado, tipo, 'inversion', ahora[tipo]), base.invierte) /
      exigencia(estado, tipo);
    const hacen = entre(Math.max(0.001, invierte) ** C.inversion, min, max);
    const usan = ahora[tipo] / Math.max(0.1, base.usan);
    for (let k = 0; k < zonas.length; k++) {
      const meta = estadoAlQueVa(estadoDe2010(base.estado, r, k), cuida);
      const como = red.estado[k]!;
      red.estado[k] = redondo(como + ((meta - como) * E.ritmo) / 12, 3);
      const cap = red.cap[k]! * (invierte > 0.2 ? mas : 1);
      const hacenFalta =
        base.cap * r.cap[k]! * (viven[k]! / Math.max(1e-9, r.hab[k]!)) * usan * hacen;
      const ritmo = hacenFalta > cap ? C.crece : C.mengua;
      red.cap[k] = redondo(cap + ((hacenFalta - cap) * ritmo) / 12, 2);
    }
  }
  // Las obras.
  const acaban: ObraInfra[] = [];
  for (const obra of i.obras) {
    obra.quedan -= 1;
    obra.gastado = Math.round(Math.min(obra.coste, obra.gastado + obra.coste / obra.meses));
    if (obra.quedan > 0) continue;
    obra.gastado = obra.coste;
    acaban.push(obra);
    const k = zonas.indexOf(obra.region);
    const { estado: estados } = i.redes[obra.tipo];
    if (k >= 0) estados[k] = Math.max(estados[k]!, O.deja);
  }
  if (acaban.length > 0) i.obras = i.obras.filter((o) => o.quedan > 0);
  notarLasInfraestructuras(estado);
  return acaban;
}

/** Lo que cuestan, en el presupuesto, y lo que cambian la calidad de cada ministerio. */
export function notarLasInfraestructuras(estado: InfraCompleta): void {
  const { presupuesto } = estado;
  const coste = costeDeLasInfraestructuras(estado);
  if (coste) presupuesto.transversales.infraestructuras = coste;
  else delete presupuesto.transversales.infraestructuras;
  if (!presupuesto.servicios) return;
  const edificios: Partial<Record<Ministerio, number>> = {};
  for (const ministerio of new Set(TIPOS_INFRA.map((tipo) => INFRA[tipo].ministerio))) {
    const puntos = puntosDeEdificios(estado, ministerio);
    if (puntos) edificios[ministerio] = puntos;
  }
  if (Object.keys(edificios).length > 0) presupuesto.servicios.edificios = edificios;
  else delete presupuesto.servicios.edificios;
}
