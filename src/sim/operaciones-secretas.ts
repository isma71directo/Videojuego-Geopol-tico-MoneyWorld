/**
 * Las operaciones del servicio secreto (Fase 60; GDD 6.21): lo que se puede hacer a escondidas en otro país o en el propio, con
 * lo que cuesta, la probabilidad de que salga bien, la de que se descubra y lo que pasaría. Lo que se decide y lo que pasa está en
 * decidir-operaciones.ts. Parámetros en config/operaciones-secretas.json. Motor puro, sin interfaz.
 */
import { conDatos } from './acontecimientos';
import config from './config/operaciones-secretas.json';
import relaciones from './config/relaciones.json';
import { sociosDe } from './comercio';
import { pibNominal } from './economia';
import { escalaDe } from './embajadas';
import { loQueSeCopia } from './informe-secreto';
import type { Partida } from './partida';
import { libertadesDe } from './relaciones';
import { agentesLibres, contactosEn, nivelDelServicio, type Secretos } from './secretos';
import { deQuienDepende } from './tratados';

const { tipos: T, como: C, suerte: S, gana: G, casos: K, respuestas: R } = config;
const VECES = relaciones.partes.recuerdos.veces;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const decima = (n: number): number => Math.round(10 * n) / 10 || 0;

export type TipoOperacion = keyof typeof T;
export const OPERACIONES = Object.keys(T) as TipoOperacion[];
/** Las que se hacen en el propio país. */
export const DENTRO: readonly TipoOperacion[] = [
  'vigilarOposicion',
  'desacreditarOposicion',
  'callarPrensa',
];
export const FUERA: readonly TipoOperacion[] = OPERACIONES.filter((x) => !DENTRO.includes(x));
export const esDentro = (tipo: TipoOperacion): boolean => DENTRO.includes(tipo);
export type ComoOperacion = keyof typeof C;
export const COMO_OPERACION = Object.keys(C) as ComoOperacion[];

/** Una operación que se está preparando. */
export interface OperacionSecreta {
  id: string;
  tipo: TipoOperacion;
  /** El país donde se hace (el propio, si es dentro). */
  a: string;
  como: ComoOperacion;
  agentes: number;
  desde: string;
  hasta: string;
}
/** Lo que sigue haciendo efecto. */
export interface EfectoSecreto {
  tipo: TipoOperacion;
  a: string;
  hasta: string;
}
/** Una operación descubierta: hay que contestar antes de un día. */
export interface CasoSecreto {
  id: string;
  tipo: TipoOperacion;
  a: string;
  hasta: string;
  /** Los agentes detenidos. */
  agentes: number;
  salio: boolean;
}
export type RespuestaCaso = Exclude<keyof typeof R, 'callar'>;
export const RESPUESTAS_CASO: readonly RespuestaCaso[] = ['negar', 'reconocer', 'jefe'];

export const requisitos = (
  tipo: TipoOperacion,
): { contactos: number; agentes: number; dura: number } => T[tipo];
export const claveOperacion = (tipo: TipoOperacion, a: string): string => `${tipo} ${a}`;
export const haceEfecto = (
  { efectos }: Pick<Secretos, 'efectos'>,
  tipo: TipoOperacion,
  a: string,
): EfectoSecreto | undefined => efectos?.find((x) => x.tipo === tipo && x.a === a);

// ── Antes de decidir ──

export type NoOperacion =
  'suyo' | 'parada' | 'yaHay' | 'muchas' | 'descanso' | 'contactos' | 'agentes' | 'dinero' | null;
export interface DanoSecreto {
  relacion: number;
  imagen: number;
  popularidad: number;
}
export interface PrevisionOperacion {
  no: NoOperacion;
  /** Hasta cuándo hay que esperar, si es por eso. */
  hasta?: string;
  coste: number;
  meses: number;
  agentes: number;
  /** La probabilidad de que salga bien y la de que se descubra (salga o no). */
  sale: number;
  descubre: number;
  /** Lo que se gana si sale bien. */
  gana: LoQueSeGana;
  /** Lo que pasaría si se descubre y no se contesta, y la probabilidad de que el otro país suba la presión. */
  dano: DanoSecreto;
  responde: number;
}
/** Lo que se gana, en lo que se ve en pantalla. */
export interface LoQueSeGana {
  dura?: number;
  /** Lo que suma al negociar (parte de lo que se sabría con todos los contactos). */
  ventaja?: number;
  /** Los puntos que pierde el otro Gobierno (de menos a más) o que gana el propio. */
  suya?: [number, number];
  propia?: number;
  cede?: number;
  /** La probabilidad de que caiga el Gobierno, y lo que mejoraría la relación. */
  cae?: number;
  relacion?: number;
  /** Lo que vale al año (dólares). */
  alAno?: number;
  /** A quién se vende más, y cuánto (tanto por uno). */
  clientes?: string[];
  vende?: number;
  contactos?: number;
  votos?: number;
  protestas?: number;
  noticias?: number;
}
/** La probabilidad de que caiga un Gobierno si se financia a su oposición. */
export function cuantoCaeria(partida: Pick<Partida, 'paises'>, a: string): number {
  const [desde, por, minimo, maximo] = G.financiarOposicion.cae as [number, number, number, number];
  const suya = partida.paises[a]?.popularidad ?? 50;
  return entre((desde - suya) / por, minimo, maximo);
}
/** A quién vende más un país: los que comprarían a otro si se queda parado. */
export function susClientes(partida: Partida, a: string, sin: string): string[] {
  const socios = sociosDe(partida, a);
  if (!socios) return [];
  return socios.lista
    .filter((x) => x.pais !== sin && conDatos(partida.paises[x.pais]))
    .sort((x, y) => y.vende - x.vende)
    .slice(0, G.sabotear.clientes)
    .map((x) => x.pais);
}
export function loQueSeGana(
  partida: Partida,
  pais: string,
  tipo: TipoOperacion,
  a: string,
): LoQueSeGana {
  const { dura } = T[tipo];
  const base: LoQueSeGana = dura ? { dura } : {};
  switch (tipo) {
    case 'sobornar':
      return { ...base, ventaja: G.sobornar.ventaja };
    case 'desacreditar': {
      const { popularidad, cede } = G.desacreditar;
      return { ...base, suya: popularidad as [number, number], cede };
    }
    case 'financiarOposicion': {
      const x = G.financiarOposicion;
      return {
        ...{ suya: [x.popularidad, x.popularidad], cae: cuantoCaeria(partida, a) },
        relacion: x.puntos,
      };
    }
    case 'robarTecnologia': {
      const { economia } = partida.paises[pais] ?? {};
      return { alAno: economia ? loQueSeCopia(partida, pais, a) * pibNominal(economia) : 0 };
    }
    case 'sabotear':
      return { vende: G.sabotear.vende, clientes: susClientes(partida, a, pais) };
    case 'ciberatacar':
      return { contactos: G.ciberatacar.contactos };
    case 'vigilarOposicion':
      return {
        ...{ ...base, votos: G.vigilarOposicion.votos },
        protestas: G.vigilarOposicion.protestas - 1,
      };
    case 'desacreditarOposicion':
      return { propia: G.desacreditarOposicion.popularidad };
    case 'callarPrensa':
      return { ...base, noticias: G.callarPrensa.noticias - 1 };
  }
}
/** Las dos probabilidades: que salga bien y que se descubra, salga o no. */
export function probabilidades(
  partida: Partida,
  pais: string,
  tipo: TipoOperacion,
  a: string,
  como: ComoOperacion,
): { sale: number; siSale: number; siFalla: number; descubre: number } {
  const x = T[tipo];
  const mio = nivelDelServicio(partida, pais);
  const c = C[como];
  let sale = x.sale + c.sale;
  let siSale = x.descubre * c.descubre;
  if (esDentro(tipo)) {
    const [fija, por] = S.libres as [number, number];
    sale += (S.dentro * (mio - 50)) / 100;
    siSale *= (fija + por * libertadesDe(pais)) * Math.sqrt(60 / Math.max(15, mio));
  } else {
    const suyo = nivelDelServicio(partida, a);
    const hay = contactosEn(partida, pais, a);
    sale += (S.nivel * (mio - suyo) + S.contactos * (hay - x.contactos)) / 100;
    siSale *= (suyo / Math.max(15, mio)) * (1.2 - 0.4 * (hay / 100));
  }
  sale = entre(sale, S.minimo, S.maximo);
  siSale = entre(siSale, S.descubreMinimo, S.descubreMaximo);
  const siFalla = Math.min(S.descubreMaximo, siSale * S.falla);
  return { sale, siSale, siFalla, descubre: sale * siSale + (1 - sale) * siFalla };
}
/** Lo que cuesta: una parte por el tamaño del propio país y otra por el del otro. */
export function costeOperacion(
  partida: Partida,
  pais: string,
  tipo: TipoOperacion,
  a: string,
  como: ComoOperacion,
): number {
  const mia = escalaDe(partida.paises[pais]!);
  const suya = partida.paises[a] ? escalaDe(partida.paises[a]) : mia;
  return T[tipo].cuesta * C[como].cuesta * Math.sqrt(mia * Math.max(0.05, suya));
}
/** Las que se están preparando y ocupan sitio. */
export function preverOperacion(
  partida: Partida,
  pais: string,
  { tipo, a, como }: Pick<OperacionSecreta, 'tipo' | 'a' | 'como'>,
): PrevisionOperacion {
  const estado = partida.paises[pais]!;
  const s = estado.secretos!;
  const x = T[tipo];
  const { fecha } = partida;
  const coste = costeOperacion(partida, pais, tipo, a, como);
  const { sale, descubre } = probabilidades(partida, pais, tipo, a, como);
  const descanso = s.descansos?.[claveOperacion(tipo, a)];
  const espera = s.parada && s.parada > fecha ? s.parada : descanso;
  const suyo = deQuienDepende(a) === deQuienDepende(pais);
  const no: NoOperacion = (
    esDentro(tipo) ? a !== pais : suyo || deQuienDepende(a) !== a || !conDatos(partida.paises[a])
  )
    ? 'suyo'
    : s.parada && s.parada > fecha
      ? 'parada'
      : s.operaciones?.some((o) => o.tipo === tipo && o.a === a)
        ? 'yaHay'
        : descanso && descanso > fecha
          ? 'descanso'
          : (s.operaciones?.length ?? 0) >= K.aLaVez
            ? 'muchas'
            : contactosEn(partida, pais, a) < x.contactos
              ? 'contactos'
              : agentesLibres(s) < x.agentes
                ? 'agentes'
                : estado.tesoreria < coste
                  ? 'dinero'
                  : null;
  return {
    ...{ no, coste, sale, descubre, agentes: x.agentes },
    ...((no === 'parada' || no === 'descanso') && espera ? { hasta: espera } : {}),
    meses: Math.max(1, Math.round(x.meses * C[como].meses)),
    gana: loQueSeGana(partida, pais, tipo, a),
    dano: danoDe(tipo, R.callar),
    responde: x.responde,
  };
}

// ── Si se descubre ──

/** El daño de una operación descubierta, multiplicado. */
export function danoDe(tipo: TipoOperacion, veces: number): DanoSecreto {
  const { relacion, imagen, popularidad } = T[tipo].dano;
  return {
    relacion: decima(relacion * veces),
    imagen: decima(imagen * veces),
    popularidad: decima(popularidad * veces),
  };
}
export interface PrevisionRespuesta {
  /** La probabilidad de que se crea (al negarlo), y el daño si no se cree. */
  creen?: number;
  dano: DanoSecreto;
  siNo?: DanoSecreto;
  responde: number;
  /** Los agentes que vuelven, los puntos que pierde el servicio y los meses sin operaciones. */
  vuelven?: number;
  nivel?: number;
  parada?: number;
}
export function preverRespuesta(
  partida: Partida,
  pais: string,
  caso: Pick<CasoSecreto, 'tipo' | 'agentes'>,
  que: RespuestaCaso,
): PrevisionRespuesta {
  const { tipo } = caso;
  const x = T[tipo];
  if (que === 'negar') {
    const [fija, nivel, libres] = R.negar.creen as [number, number, number];
    const creen = entre(
      fija +
        (nivel * nivelDelServicio(partida, pais)) / 100 +
        (esDentro(tipo) ? (libres * libertadesDe(pais)) / 100 : 0),
      0.08,
      0.85,
    );
    return {
      ...{ creen, dano: danoDe(tipo, R.negar.bien), siNo: danoDe(tipo, R.negar.mal) },
      responde: x.responde * (creen * 0.2 + (1 - creen)),
    };
  }
  const r = R[que];
  const todo = danoDe(tipo, 1);
  const dano: DanoSecreto = {
    relacion: decima(todo.relacion * r.relacion),
    imagen: decima(todo.imagen * r.imagen),
    popularidad: decima(todo.popularidad * r.popularidad),
  };
  return que === 'reconocer'
    ? { dano, responde: x.responde * 0.7, ...(caso.agentes ? { vuelven: caso.agentes } : {}) }
    : { dano, responde: x.responde * 0.6, nivel: R.jefe.nivel, parada: R.jefe.parada };
}
export const enPuntosDeRecuerdo = (relacion: number): number => relacion / VECES;
