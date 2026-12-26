/**
 * Los personajes con los que se reúne el Gobierno del jugador (tarea f34-t1; decisiones del jugador,
 * 23/12/2026): quien dirige los sindicatos, la patronal, la oposición, el principal periódico y los
 * gobiernos regionales; los ministros, y los líderes de los demás países.
 *
 * - Cada uno tiene un carácter y unos intereses, que salen siempre de su semilla.
 * - Lo que piensa del Gobierno (de 0 a 100) se suma por partes: cómo va lo que le importa y lo que
 *   recuerda. No se guarda: se calcula, y así cada punto tiene su motivo.
 * - Lo que piensa cuenta aunque no haya reunión: unos sindicatos descontentos convocan más huelgas.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/personajes.json.
 */
import { conDatos, type PaisConDatos, type TipoAcontecimiento } from './acontecimientos';
import { crearAzar } from './azar';
import { opinionLaboral } from './laboral';
import { opinionEducacion } from './ley-educacion';
import { opinionSanidad } from './ley-sanidad';
import { opinionPensiones } from './pensiones';
import config from './config/personajes.json';
import territorio from './config/regiones.json';
import { crecimientoInteranual, pibNominal } from './economia';
import { sumarMeses } from './efectos';
import {
  DEFINICIONES,
  rendimientoDe,
  tipoMedio,
  type Impuesto,
  type ImpuestosPais,
} from './impuestos';
import { vacante } from './ministros';
import type { EstadoPais, Partida } from './partida';
import { numeroDe, personaDe } from './personas';
import { dependeDe } from './presidencia';
import { gastoMinisterio, MINISTERIOS, saldo, totalIngresos, type Ministerio } from './presupuesto';
import { loQueTiene } from './tenedores';
import { bancoDelPais } from './uniones';

export type Caracter = keyof typeof config.caracteres;
export const CARACTERES = Object.keys(config.caracteres) as Caracter[];
export type ClasePersonaje = keyof typeof config.clases;
export const CLASES = Object.keys(config.clases) as ClasePersonaje[];
/** Los que solo son uno en cada país. */
export const DEL_PAIS = ['sindicatos', 'empresarios', 'oposicion', 'prensa', 'regiones'] as const;
export type DelPais = (typeof DEL_PAIS)[number];

/** Quién es: «sindicatos», «ministro-sanidad», «lider-FRA»… */
export type IdPersonaje = DelPais | `ministro-${Ministerio}` | `lider-${string}`;

export type Tono = keyof (typeof config.caracteres)['dialogante']['tonos'];
export const TONOS = Object.keys(config.caracteres.dialogante.tonos) as Tono[];

export interface DefinicionCaracter {
  base: number;
  dinero: number;
  promesa: number;
  amenaza: number;
  tonos: Record<Tono, number>;
}
export const CARACTER: Readonly<Record<Caracter, DefinicionCaracter>> = config.caracteres;

export interface Personaje {
  id: IdPersonaje;
  clase: ClasePersonaje;
  /** De ella salen su nombre, su edad y su cara (personas.ts). */
  semilla: number;
  /** El país del que es (y de donde son los nombres). */
  pais: string;
  /** El ministerio que lleva, si es un ministro. */
  ministerio?: Ministerio;
  caracter: Caracter;
  /** De −2 (izquierda) a 2 (derecha). */
  ideologia: number;
  /** Los ministerios que más le importan. */
  intereses: Ministerio[];
}

/** Lo que alguien recuerda del Gobierno: los puntos se van olvidando hasta `hasta`. */
export interface Recuerdo {
  tipo: string;
  fecha: string;
  puntos: number;
  hasta: string;
}

/** Cómo estaba el país al empezar, para comparar. */
export interface Referencia2010 {
  paro: number;
  /** Lo que pagan las personas y las empresas en impuestos (tanto por uno del PIB). */
  impuestos: { personas: number; empresas: number };
  /** Lo que reciben las regiones (tanto por uno del gasto de los ministerios). */
  regiones: number;
  /** Lo que pensaba cada uno de los del país. */
  opiniones?: Partial<Record<DelPais, number>>;
}

export type MotivoOpinion =
  | 'base'
  | 'paro'
  | 'precios'
  | 'impuestos'
  | 'crecimiento'
  | 'servicios'
  | 'popularidad'
  | 'deficit'
  | 'escandalo'
  | 'dinero'
  | 'cohesion'
  | 'laboral'
  | 'pensiones'
  | 'sanidad'
  | 'educacion'
  | 'cercania'
  | 'ayuda'
  | 'presion'
  | 'acreedor'
  | 'lealtad'
  | 'recuerdos';

const { opinion: o, clases, influye } = config;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const redondo = (n: number): number => Math.round(n * 10) / 10 || 0;

// ── Quiénes son ──

const claseDelId = (id: IdPersonaje): ClasePersonaje =>
  id.startsWith('ministro-') ? 'ministro' : id.startsWith('lider-') ? 'lider' : (id as DelPais);

export const idDelMinistro = (m: Ministerio): IdPersonaje => `ministro-${m}`;
export const idDelLider = (pais: string): IdPersonaje => `lider-${pais}`;

/** Lo que más le importa a la oposición, según sus ideas. */
const DE_IZQUIERDA: Ministerio[] = ['sanidad', 'educacion', 'vivienda'];
const DE_DERECHA: Ministerio[] = ['interior', 'defensa', 'industria'];

function caracterDe(clase: ClasePersonaje, semilla: number): Caracter {
  const pesos = Object.entries(clases[clase].caracteres) as [Caracter, number][];
  let resto = crearAzar(semilla).siguiente() * pesos.reduce((t, [, p]) => t + p, 0);
  for (const [caracter, peso] of pesos) {
    resto -= peso;
    if (resto < 0) return caracter;
  }
  return pesos[0]![0];
}

/** Alguien con quien reunirse; null si no existe o no hay nadie en ese puesto. */
export function personajeDe(
  partida: Pick<Partida, 'paises' | 'jugador'>,
  id: IdPersonaje,
): Personaje | null {
  const clase = claseDelId(id);
  if (!(clase in clases)) return null;
  const propio = partida.jugador.paisId;
  const estado = partida.paises[propio];
  if (!conDatos(estado)) return null;
  if (clase === 'ministro') {
    const ministerio = id.slice('ministro-'.length) as Ministerio;
    const { gabinete } = estado;
    if (!gabinete || !MINISTERIOS.includes(ministerio)) return null;
    // (Quien preside el Gobierno es el jugador.)
    if (ministerio === 'presidencia' || dependeDe(gabinete, ministerio)) return null;
    const ministro = gabinete.ministros[ministerio];
    if (vacante(ministro)) return null;
    return {
      id,
      clase,
      semilla: ministro.semilla,
      pais: propio,
      ministerio,
      caracter: caracterDe(clase, ministro.semilla),
      ideologia: personaDe(propio, ministro.semilla).ideologia,
      intereses: [ministerio],
    };
  }
  const pais = clase === 'lider' ? id.slice('lider-'.length) : propio;
  if (clase === 'lider' && (pais === propio || !conDatos(partida.paises[pais]))) return null;
  const semilla = numeroDe(`reunion-${pais}-${clase}`);
  const suya = personaDe(pais, semilla).ideologia;
  // (La oposición piensa distinto que el Gobierno; los sindicatos y la patronal, como los suyos.)
  const { ideas } = clases[clase];
  const ideologia = entre(ideas === 0 ? suya : Math.round((suya + 2 * ideas) / 2), -2, 2) || 0;
  return {
    id,
    clase,
    semilla,
    pais,
    caracter: caracterDe(clase, semilla),
    ideologia,
    intereses:
      clase === 'oposicion'
        ? ideologia > 0
          ? DE_DERECHA
          : DE_IZQUIERDA
        : (clases[clase].intereses as Ministerio[]),
  };
}

/** Los ministros con los que se puede hablar. */
export const ministrosConQuienHablar = (
  partida: Pick<Partida, 'paises' | 'jugador'>,
): Personaje[] =>
  MINISTERIOS.map((m) => personajeDe(partida, idDelMinistro(m))).filter((p) => p !== null);

/** Los líderes que se ofrecen primero: los de las mayores economías y los más cercanos. */
export function lideresCercanos(partida: Partida): string[] {
  const propio = partida.jugador.paisId;
  const suya = partida.paises[propio]?.mercado?.region;
  const banco = bancoDelPais(propio, partida);
  const paises = Object.entries(partida.paises)
    .filter((par): par is [string, PaisConDatos] => par[0] !== propio && conDatos(par[1]))
    .map(([id, e]) => ({
      id,
      pib: pibNominal(e.economia),
      cerca: e.mercado?.region === suya || bancoDelPais(id, partida) === banco,
    }))
    .sort((a, b) => b.pib - a.pib);
  const { cuantos, cercania } = config.lideres;
  const grandes = paises.slice(0, cuantos);
  const vecinos = paises.filter((p) => p.cerca && !grandes.includes(p)).slice(0, cercania);
  return [...grandes, ...vecinos].map(({ id }) => id);
}

// ── Lo que piensan ──

const EMPRESAS: readonly Impuesto[] = ['sociedades'];
/** Lo que se paga en impuestos con los tipos de hoy (tanto por uno del PIB), sin contar la evasión. */
export function cargaDeImpuestos(i: ImpuestosPais): Referencia2010['impuestos'] {
  const total = { personas: 0, empresas: 0 };
  for (const k of Object.keys(i.activos) as Impuesto[]) {
    if (!i.activos[k]) continue;
    const paga = tipoMedio(k, i, i.desigualdad) * rendimientoDe(i, k);
    const peso = paga * i.pesos[DEFINICIONES[k].categoria];
    if (k === 'cotizaciones') {
      const { empresa, trabajador } = i.cotizaciones;
      const parte = empresa / Math.max(1e-9, empresa + trabajador);
      total.empresas += peso * parte;
      total.personas += peso * (1 - parte);
    } else if (EMPRESAS.includes(k)) total.empresas += peso;
    else total.personas += peso;
  }
  return total;
}

const parteDeLasRegiones = ({ presupuesto }: PaisConDatos): number =>
  gastoMinisterio(presupuesto, 'territorial') /
  Math.max(
    1,
    MINISTERIOS.reduce((t, m) => t + gastoMinisterio(presupuesto, m), 0),
  );

export const referenciaDe = (estado: PaisConDatos): Referencia2010 => ({
  paro: estado.economia.paro,
  impuestos: cargaDeImpuestos(estado.presupuesto.impuestos),
  regiones: parteDeLasRegiones(estado),
});

/** Lo que queda de un recuerdo: se va borrando poco a poco. */
export function puntosDelRecuerdo({ fecha, hasta, puntos }: Recuerdo, hoy: string): number {
  const total = Date.parse(hasta) - Date.parse(fecha);
  const queda = Date.parse(hasta) - Date.parse(hoy);
  return total > 0 ? puntos * entre(queda / total, 0, 1) : 0;
}

/** Por qué piensa lo que piensa: los puntos de cada cosa (suman su opinión). */
export function motivosDeOpinion(
  partida: Pick<Partida, 'paises' | 'jugador' | 'fecha' | 'monedasPropias'>,
  personaje: Personaje,
): { motivo: MotivoOpinion; puntos: number }[] {
  const propio = partida.jugador.paisId;
  const estado = partida.paises[propio];
  if (!conDatos(estado)) return [];
  const { clase, id, semilla, intereses } = personaje;
  const { economia, presupuesto, popularidad, reuniones, laboral, pensiones, sanidad, educacion } =
    estado;
  const motivos: { motivo: MotivoOpinion; puntos: number }[] = [];
  const sumar = (motivo: MotivoOpinion, puntos: number, maximo: number = o.maximo): void => {
    const n = redondo(entre(puntos, -maximo, maximo));
    if (n !== 0) motivos.push({ motivo, puntos: n });
  };
  const recuerdos = (reuniones?.recuerdos[id] ?? []).reduce(
    (t, r) => t + puntosDelRecuerdo(r, partida.fecha),
    0,
  );
  if (clase === 'ministro') {
    sumar('lealtad', estado.gabinete!.ministros[personaje.ministerio!].lealtad, 100);
    return motivos;
  }
  const { base, varia } = clases[clase];
  sumar('base', base + varia * (2 * crearAzar(semilla + 1).siguiente() - 1), 100);
  const de2010 = reuniones?.en2010 ?? referenciaDe(estado);
  const servicios = presupuesto.servicios;
  if (servicios && intereses.length > 0) {
    const cambio = intereses.reduce((t, m) => t + servicios.calidad[m] - servicios.base[m], 0);
    sumar('servicios', (o.servicios * cambio) / intereses.length);
  }
  const impuestos = cargaDeImpuestos(presupuesto.impuestos);
  switch (clase) {
    case 'sindicatos':
      sumar('paro', o.paro * 100 * (economia.paro - de2010.paro));
      sumar('precios', o.precios * 100 * Math.max(0, economia.inflacion - o.preciosDesde));
      sumar('impuestos', o.impuestos * 100 * (impuestos.personas - de2010.impuestos.personas));
      if (laboral)
        sumar('laboral', opinionLaboral('sindicatos', laboral.politica, laboral.base), 40);

      if (pensiones)
        sumar('pensiones', opinionPensiones('sindicatos', pensiones.politica, pensiones.base), 40);
      if (sanidad) sumar('sanidad', opinionSanidad('sindicatos', sanidad.modelo, sanidad.base), 40);
      if (educacion)
        sumar('educacion', opinionEducacion('sindicatos', educacion.modelo, educacion.base), 40);
      break;
    case 'empresarios': {
      const crece = crecimientoInteranual(economia);
      if (crece !== null) sumar('crecimiento', o.crecimiento * 100 * (crece - o.crecimientoNormal));
      sumar('impuestos', o.impuestos * 100 * (impuestos.empresas - de2010.impuestos.empresas));
      if (laboral)
        sumar('laboral', opinionLaboral('empresarios', laboral.politica, laboral.base), 40);

      if (pensiones)
        sumar('pensiones', opinionPensiones('empresarios', pensiones.politica, pensiones.base), 40);
      if (sanidad)
        sumar('sanidad', opinionSanidad('empresarios', sanidad.modelo, sanidad.base), 40);
      if (educacion)
        sumar('educacion', opinionEducacion('empresarios', educacion.modelo, educacion.base), 40);
      break;
    }
    case 'oposicion': {
      sumar('popularidad', o.popularidad * (popularidad - o.popularidadNormal));
      const deficit = -saldo(presupuesto) / pibNominal(economia);
      sumar('deficit', o.deficit * 100 * Math.max(0, deficit - o.deficitDesde));
      break;
    }
    case 'prensa': {
      sumar('popularidad', o.popularidadPrensa * (popularidad - o.popularidadNormal));
      const desde = sumarMeses(partida.fecha, -12);
      const escandalos = (estado.historial ?? []).filter(
        (h) => (h.tipo === 'corrupcion' || h.tipo === 'escandaloMinistro') && h.fecha >= desde,
      );
      sumar('escandalo', o.escandalo * escandalos.length);
      break;
    }
    case 'regiones':
      sumar('dinero', o.dinero * 100 * (parteDeLasRegiones(estado) / de2010.regiones - 1));
      if (estado.territorio) {
        sumar('cohesion', territorio.cohesion.opinion * (estado.territorio.cohesion - 50));
      }
      break;
    case 'lider': {
      const otro = partida.paises[personaje.pais] as PaisConDatos;
      const cerca =
        (otro.mercado?.region === estado.mercado?.region ? o.region : 0) +
        (bancoDelPais(personaje.pais, partida) === bancoDelPais(propio, partida) ? o.moneda : 0);
      sumar('cercania', cerca);
      sumar('ayuda', o.ayuda * (otro.ayudadoPor?.[propio] ?? 0), o.ayudaMaxima);
      // (A nadie le gusta que le pidan algo a cambio de no vender su deuda.)
      if ((estado.pedido?.[personaje.pais]?.hasta ?? '') > partida.fecha)
        sumar('presion', o.presion);
      if (loQueTiene(otro.presupuesto.tenedores, propio) > 0.01 * totalIngresos(otro.presupuesto)) {
        sumar('acreedor', o.acreedor);
      }
      break;
    }
  }
  sumar('recuerdos', recuerdos, 60);
  return motivos;
}

/** Lo que piensa del Gobierno, de 0 a 100. */
export const opinionDe = (
  partida: Parameters<typeof motivosDeOpinion>[0],
  personaje: Personaje,
): number =>
  redondo(
    entre(
      motivosDeOpinion(partida, personaje).reduce((t, { puntos }) => t + puntos, 0),
      0,
      100,
    ),
  );

// ── Lo que hacen por su cuenta ──

export interface Influencia {
  sucesos?: Partial<Record<TipoAcontecimiento, number>>;
  /** Tanto por uno de los diputados. */
  votos?: number;
  /** Puntos de popularidad cada mes. */
  alMes?: number;
}

/** Lo que cambia por lo que piensa uno de los del país, frente a lo que pensaba en 2010. */
export function influenciaDe(
  clase: DelPais,
  opinion: number,
  en2010: number,
  /** La fuerza que tiene, frente a la de 2010 (los sindicatos, según la ley laboral). */
  fuerza = 1,
): Influencia {
  const d = influye[clase] as {
    sucesos?: Partial<Record<TipoAcontecimiento, number>>;
    votos?: number;
    alMes?: number;
  };
  const disgusto = entre((en2010 - opinion) / 50, -1, 1) * fuerza;
  return {
    ...(d.sucesos
      ? {
          sucesos: Object.fromEntries(
            Object.entries(d.sucesos).map(([tipo, factor]) => [tipo, factor ** disgusto]),
          ),
        }
      : {}),
    ...(d.votos ? { votos: -d.votos * disgusto || 0 } : {}),
    ...(d.alMes ? { alMes: -d.alMes * disgusto || 0 } : {}),
  };
}

/** Apunta algo que alguien recordará: si es un ministro, cambia su lealtad. */
export function recordarle(
  estado: EstadoPais,
  id: IdPersonaje,
  recuerdo: { tipo: string; puntos: number; meses: number },
  fecha: string,
): void {
  const { reuniones, gabinete } = estado;
  if (!reuniones || !recuerdo.puntos) return;
  if (id.startsWith('ministro-')) {
    const ministro = gabinete?.ministros[id.slice('ministro-'.length) as Ministerio];
    if (ministro) ministro.lealtad = redondo(entre(ministro.lealtad + recuerdo.puntos, 1, 99));
    return;
  }
  const { tipo, puntos, meses } = recuerdo;
  reuniones.recuerdos[id] = [
    ...(reuniones.recuerdos[id] ?? []).filter((r) => r.hasta > fecha),
    { tipo, puntos, fecha, hasta: sumarMeses(fecha, meses) },
  ].slice(-12);
}
