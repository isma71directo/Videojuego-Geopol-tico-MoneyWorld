/**
 * Lo que proponen los ministros del jugador y cómo se aprueba (tarea f29-t2; decisión del jugador,
 * 22/12/2026: los ministros traen propuestas, y lo que puede hacer el Consejo depende del sistema y de
 * las leyes de cada país).
 *
 * - Cada cierto tiempo un ministro propone una medida de su ministerio, según lo que piensa. Se sabe
 *   lo que cuesta, lo que daría y con qué probabilidad saldría bien, a medias o mal: depende de cómo
 *   funciona el ministerio y de quién lo lleva. Se acepta o se rechaza; rechazar muchas le quita
 *   lealtad. También se le puede pedir una.
 * - Lo que es competencia del Gobierno se aprueba por acuerdo. Lo que necesita una ley, según el país:
 *   por decreto ley (vale desde el primer día y el Parlamento lo confirma o lo anula), por la vía de
 *   urgencia, con un proyecto de ley, con una orden ejecutiva (con menos alcance, y los tribunales
 *   pueden suspenderla) o por decreto.
 * - A veces dos ministros chocan: se apoya a uno, al otro o se media.
 * - Miran las cuentas del Estado (tarea f30-a1): si gasta más de lo que ingresa, los ministros competentes
 *   proponen recortar lo suyo y dejan para otro momento lo que cuesta dinero; los que no lo son, no.
 * - Los meses después se ve cómo ha salido cada medida, como las de la IA (decisiones-ia.ts).
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/medidas.json.
 */
import {
  avisar,
  cambiarPopularidad,
  conDatos,
  servicioDe,
  type Acontecimiento,
  type PaisConDatos,
} from './acontecimientos';
import { acumulada, type Azar } from './azar';
import decisiones from './config/decisiones-ia.json';
import config from './config/medidas.json';
import {
  anotarDecision,
  aprobarLey,
  LEY,
  LEYES,
  notaDe,
  type ResultadoLey,
  type TipoLey,
} from './decisiones-ia';
import { crecimientoInteranual, pibNominal, subidaDelParo } from './economia';
import { diaHabil, sumarDias, sumarMeses } from './efectos';
import {
  cohesionDe,
  competenciaDe,
  notaDelMinistro,
  sistemaPolitico,
  vacante,
  type Gabinete,
} from './ministros';
import { cambioDeFamilias, type CambioFamilias } from './familias';
import { impideIndustria, type PidePlan } from './industria';
import {
  impideEmpresa,
  preverVotoEmpresas,
  votarEmpresas,
  type PideEmpresa,
} from './decidir-empresas';
import { pideDe, votarTratado } from './decidir-tratados';
import { preverVotoTratado, type PideTratado } from './negociar-tratados';
import { preverVotoIndustria, votarIndustria } from './decidir-industria';
import { loQueCambia, preverVotoTiendas, tiendasDesde, votarTiendas } from './decidir-tiendas';
import { conTiendas, type CambioTiendas } from './tiendas';
import { recordarle } from './personajes';
import { cambioLaboral, type Agente, type CambioLaboral } from './laboral';
import { familiasDesde, preverVotoFamilias, votarFamilias } from './ley-familias';
import { cambioDeEducacion, type CambioEducacion, type CambioPoliticaEducativa } from './educacion';
import { convocar, desconvocarPorLey } from './huelgas';
import {
  decidirPoliticaEducativa,
  educacionDesde,
  preverVotoEducacion,
  riesgoPorEducacion,
  votarEducacion,
} from './ley-educacion';
import { laboralDesde, preverVotoLaboral, riesgoDeHuelga, votarLaboral } from './ley-laboral';
import {
  pensionesDesde,
  preverVotoPensiones,
  riesgoPorPensiones,
  votarPensiones,
} from './ley-pensiones';
import { preverVotoSanidad, riesgoPorSanidad, sanidadDesde, votarSanidad } from './ley-sanidad';
import { PACTO_ROTO, pactosPara } from './pactos';
import { cambioDePensiones, type CambioPensiones } from './pensiones';
import { cambioValido, type CambioMigracion } from './migracion';
import { migracionDesde, preverVotoMigracion, votarMigracion } from './ley-migracion';
import type { Sistema } from './motor';
import {
  cambiosValidos,
  contarVotos,
  preverLey,
  preverVotacion,
  recordar,
  votarImpuestos,
  type CambioImpuesto,
  type PrevisionVoto,
  type Votacion,
} from './parlamento';
import type { EstadoPais, Partida } from './partida';
import { personaDe } from './personas';
import {
  MINISTERIOS,
  saldo,
  totalIngresos,
  type Ministerio,
  type CambioPresupuesto,
} from './presupuesto';
import { conRamas } from './ramas';
import { cambioDeSanidad, type CambioSanidad } from './sanidad';
import { calidadObjetivo } from './servicios';
import type { Impuesto } from './impuestos';
import type { Via } from './sistema-politico';

/** Una medida que propone un ministro y espera respuesta. */
export interface Propuesta {
  id: string;
  ministerio: Ministerio;
  ley: TipoLey;
  fecha: string;
  /** Hasta cuándo se puede responder. */
  caduca: string;
  /** La ha pedido el jugador. */
  pedida?: true;
}

export type TemaChoque = keyof typeof config.choques.temas;

/** Dos ministros que no se entienden. */
export interface Choque {
  id: string;
  tema: TemaChoque;
  a: Ministerio;
  b: Ministerio;
  fecha: string;
  caduca: string;
}

interface EnTramite {
  id: string;
  fecha: string;
  /** Cuándo se decide. */
  vota: string;
  /** Lo que suma en la votación la campaña que se ha hecho (src/sim/presidencia.ts). */
  campana?: number;
  /** Los votos que le ha quitado una huelga, y si ya se ha visto si la provoca (tarea f38-t2). */
  huelga?: number;
  sinHuelga?: true;
}
/** Una ley de impuestos registrada, que se votará en su fecha (tarea f34-a2). */
export interface TramiteImpuestos extends EnTramite {
  via: 'impuestos';
  cambios: CambioImpuesto[];
}
/** Una medida del Consejo que espera a que decida otro: el Parlamento o los tribunales. */
export interface TramiteLey extends EnTramite {
  ley: TipoLey;
  via: 'decretoLey' | 'proyecto' | 'orden';
  /** La ley que ya está en marcha (decreto ley u orden). */
  hecho?: string;
  /** En una orden, la probabilidad de que la suspendan los tribunales. */
  riesgo?: number;
  /** Lo que mejora o empeora por quien la ha preparado (src/sim/asesores.ts). */
  extra?: number;
}
/** Una ley de migración registrada, que se votará en su fecha (tarea f35-t2). */
export interface TramiteMigracion extends EnTramite {
  via: 'migracion';
  cambio: CambioMigracion;
}
/** Una ley de familias registrada, que se votará en su fecha (tarea f35-t3). */
export interface TramiteFamilias extends EnTramite {
  via: 'familias';
  cambio: CambioFamilias;
}
/** Una ley laboral registrada, con quienes la han pactado (Fase 37). */
export interface TramiteLaboral extends EnTramite {
  via: 'laboral';
  cambio: CambioLaboral;
  pactos?: Agente[];
}
/** Una reforma de las pensiones registrada (Fase 38). */
export interface TramitePensiones extends EnTramite {
  via: 'pensiones';
  cambio: CambioPensiones;
  pactos?: Agente[];
}
/** Una ley del modelo sanitario registrada (Fase 39). */
export interface TramiteSanidad extends EnTramite {
  via: 'sanidad';
  cambio: CambioSanidad;
}
/** Una ley de educación (Fase 41): se vota en su día. */
export interface TramiteEducacion extends EnTramite {
  via: 'educacion';
  cambio: CambioEducacion;
}
/** Un plan industrial grande (Fase 53): se vota en su día. */
export interface TramiteIndustria extends EnTramite {
  via: 'industria';
  cambio: PidePlan;
}
/** Comprar, vender, quitar o crear una gran empresa (Fase 54): se vota en su día. */
export interface TramiteEmpresas extends EnTramite {
  via: 'empresas';
  cambio: PideEmpresa;
}
/** Un tratado de libre comercio ya negociado (Fase 57): se vota en su día. */
export interface TramiteTratado extends EnTramite {
  via: 'tratado';
  cambio: PideTratado;
}
/** Las leyes con palancas: se presentan con lo que cambian. */
/** Una ley sobre las tiendas (0.60.3): horarios, grandes superficies o venta por internet. */
export interface TramiteTiendas extends EnTramite {
  via: 'tiendas';
  cambio: CambioTiendas;
  campana?: number;
}
export type TramiteDePalancas =
  | TramiteMigracion
  | TramiteFamilias
  | TramiteLaboral
  | TramitePensiones
  | TramiteSanidad
  | TramiteEducacion
  | TramiteIndustria
  | TramiteEmpresas
  | TramiteTiendas
  | TramiteTratado;
export type Tramite = TramiteLey | TramiteImpuestos | TramiteDePalancas;

/** Lo que tiene sobre la mesa el Gobierno del jugador. */
export interface Mesa {
  propuestas: Propuesta[];
  choques: Choque[];
  tramites: Tramite[];
  /** A quién se ha pedido una propuesta, y a quién un recorte. */
  pedidas: Ministerio[];
  recortesPedidos?: Ministerio[];
  /** Cuándo se aprobó cada medida por última vez. */
  aprobadas: Partial<Record<TipoLey, string>>;
  /** Decretos leyes, órdenes y vías de urgencia de los últimos meses (se van olvidando). */
  urgencias: number;
}

const { propuestas: P, cuentas: K, lealtad: L, vias: V, voto: W, choques: C } = config;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

export const mesaVacia = (): Mesa => ({
  propuestas: [],
  choques: [],
  tramites: [],
  pedidas: [],
  aprobadas: {},
  urgencias: 0,
});

type ConGobierno = PaisConDatos & { gabinete: Gabinete };
const conGobierno = (partida: Partida, pais: string): ConGobierno | null => {
  const estado = partida.paises[pais];
  return conDatos(estado) && estado.gabinete ? (estado as ConGobierno) : null;
};
/** La mesa del Gobierno (se pone la primera vez). */
const mesaDe = (gabinete: Gabinete): Mesa => (gabinete.mesa ??= mesaVacia());

export const nuevoId = (partida: Partida): string =>
  `m${(partida.contadorHechos = (partida.contadorHechos ?? 0) + 1)}`;

/** Cómo se puede aprobar una medida en un país. */
export function viasDe(gabinete: Pick<Gabinete, 'pais' | 'regimen'>, ley: TipoLey): Via[] {
  const { rango, ministerio } = LEY[ley];
  if (rango === 'acuerdo') return ['acuerdo'];
  const sistema = sistemaPolitico(gabinete);
  // (El presidente decide solo en lo suyo.)
  if (sistema.reservados.includes(ministerio)) return ['decreto'];
  return [...sistema.vias];
}

/** Las que se votan antes de aplicarse, o después. */
const SE_VOTA: readonly Via[] = ['decretoLey', 'urgente', 'proyecto'];

/** Los votos que tendría una medida. */
function votoDeLaMedida(
  estado: ConGobierno,
  ley: TipoLey,
  via: Via,
  campana = 0,
): PrevisionVoto | null {
  if (!SE_VOTA.includes(via)) return null;
  const d = LEY[ley];
  const mesa = estado.gabinete.mesa;
  const { imagen } = estado.gabinete.ministros[d.ministerio];
  return preverLey(
    estado,
    [
      {
        factor: 'medida',
        valor: W.base + W.porPopularidad * d.popularidad - W.porCoste * Math.max(0, d.coste),
      },
      { factor: 'ministro', valor: W.porImagen * (imagen - 50) },
      {
        factor: 'urgencia',
        valor:
          (V[via] as { apoyo: number }).apoyo -
          (via === 'proyecto' ? 0 : W.porUrgencia * (mesa?.urgencias ?? 0)),
      },
      ...(campana ? [{ factor: 'campana' as const, valor: campana }] : []),
    ],
    d.popularidad,
  );
}

/** La votación que le espera a algo que está en trámite (null en una orden). */
export function preverTramite(estado: EstadoPais, tramite: Tramite): PrevisionVoto | null {
  if (!conDatos(estado) || !estado.gabinete) return null;
  if (tramite.via === 'impuestos') return preverVotacion(estado, tramite.cambios, tramite.campana);
  if (tramite.via === 'migracion') {
    return preverVotoMigracion(estado, tramite.cambio, tramite.campana);
  }
  if (tramite.via === 'familias') {
    return preverVotoFamilias(estado, tramite.cambio, tramite.campana);
  }
  if (tramite.via === 'laboral') return preverVotoLaboral(estado, tramite.cambio, tramite);
  if (tramite.via === 'pensiones') return preverVotoPensiones(estado, tramite.cambio, tramite);
  if (tramite.via === 'sanidad') return preverVotoSanidad(estado, tramite.cambio, tramite);
  if (tramite.via === 'educacion') return preverVotoEducacion(estado, tramite.cambio, tramite);
  if (tramite.via === 'industria') return preverVotoIndustria(estado, tramite.cambio, tramite);
  if (tramite.via === 'tiendas') return preverVotoTiendas(estado, tramite.cambio, tramite);
  if (tramite.via === 'empresas') return preverVotoEmpresas(estado, tramite.cambio, tramite);
  if (tramite.via === 'tratado') return preverVotoTratado(estado, tramite.cambio, tramite);
  return votoDeLaMedida(estado as ConGobierno, tramite.ley, tramite.via, tramite.campana);
}

export interface PrevisionMedida {
  via: Via;
  /** Lo que cuesta (dólares; negativo, lo que ingresa) y la popularidad al aprobarla. */
  coste: number;
  popularidad: number;
  /** Un recorte: lo que ahorra cada año y lo que acaba bajando su servicio (puntos). */
  recorte: { alAnio: number; servicio: number } | null;
  /** La probabilidad de cada resultado (tanto por uno), si llega a aplicarse. */
  sale: Record<ResultadoLey, number>;
  /** Lo que da cada resultado: producción (tanto por uno, en unos años), popularidad y servicio. */
  efectos: Record<ResultadoLey, { produccion: number; popularidad: number; servicio: number }>;
  /** La votación, si la hay, y cuándo es. */
  voto: PrevisionVoto | null;
  vota: string | null;
  /** La probabilidad de que la suspendan los tribunales (solo en una orden). */
  suspende: number;
}

const suspenden = (gabinete: Gabinete): number =>
  entre(V.orden.suspende + V.orden.porOtra * (gabinete.mesa?.urgencias ?? 0), 0, 0.8);

/** Lo que se sabe de una medida antes de decidir. */
export function preverMedida(
  partida: Partida,
  pais: string,
  ley: TipoLey,
  via: Via,
  /** Lo que mejora o empeora por quien la ha preparado. */
  extra = 0,
): PrevisionMedida | null {
  const estado = conGobierno(partida, pais);
  if (!estado || !viasDe(estado.gabinete, ley).includes(via)) return null;
  const { fecha } = partida;
  const d = LEY[ley];
  const { nota, alcance } = V[via];
  const media = notaDe(ley, estado) + notaDelMinistro(estado, d.ministerio, fecha) + nota + extra;
  const { bien, mal, azar } = decisiones.nota;
  const salePeorQue = (corte: number): number => acumulada((corte - media) / azar);
  const tamano = (d.tamano ?? 1) * alcance;
  const { plazo } = sistemaPolitico(estado.gabinete);
  return {
    via,
    coste: d.coste * alcance * pibNominal(estado.economia),
    popularidad: popularidadDe(ley, via),
    recorte: preverRecorte(estado, ley, alcance),
    sale: {
      bien: 1 - salePeorQue(bien),
      regular: salePeorQue(bien) - salePeorQue(mal),
      mal: salePeorQue(mal),
    },
    efectos: Object.fromEntries(
      Object.entries(decisiones.resultados).map(([k, e]) => [
        k,
        {
          produccion: e.productividad * tamano,
          popularidad: e.popularidad * tamano,
          servicio: e.servicio * tamano,
        },
      ]),
    ) as PrevisionMedida['efectos'],
    voto: votoDeLaMedida(estado, ley, via),
    vota:
      via === 'proyecto'
        ? sumarDias(fecha, V.proyecto.dias)
        : via === 'decretoLey'
          ? sumarDias(fecha, plazo ?? 30)
          : null,
    suspende: via === 'orden' ? suspenden(estado.gabinete) : 0,
  };
}

/** Lo que ahorra un recorte al año y lo que empeora el servicio con ese dinero de menos. */
function preverRecorte(
  { presupuesto, economia }: PaisConDatos,
  ley: TipoLey,
  alcance = 1,
): PrevisionMedida['recorte'] {
  const { recorte, ministerio: m } = LEY[ley];
  if (!recorte) return null;
  const alAnio = presupuesto.ministerios[m][recorte.partida] * recorte.parte * alcance;
  const { servicios, ministerios } = presupuesto;
  if (!servicios) return { alAnio, servicio: 0 };
  const suyo = ministerios[m];
  const con = {
    ...presupuesto,
    ministerios: {
      ...ministerios,
      [m]: { ...suyo, [recorte.partida]: suyo[recorte.partida] - alAnio },
    },
  };
  const calidad = (p: typeof presupuesto): number => calidadObjetivo(servicios, p, economia, m);
  return { alAnio, servicio: calidad(con) - calidad(presupuesto) };
}

/** Lo que aprietan las cuentas: 0, si no falta dinero; 1 o más, si el Estado gasta mucho de más. */
export function aprietoDe({ presupuesto }: Pick<PaisConDatos, 'presupuesto'>): number {
  const ingresos = totalIngresos(presupuesto);
  return ingresos > 0 ? entre(-saldo(presupuesto) / ingresos / K.aprieto, 0, K.maximo) : K.maximo;
}

/** Cuánto mira las cuentas quien propone (de 0 a 1), según lo competente que es (de 0 a 100). */
export const miraLasCuentas = (competencia: number): number =>
  entre((competencia - K.competenciaDesde) / K.competenciaPor, 0, 1);

/** Cuánto se puede recortar un servicio: nada si funciona mal (0), sin reparos si va bien (1). */
export const margenDelServicio = (estado: EstadoPais, m: Ministerio): number =>
  entre((servicioDe(estado, m) - K.servicioDesde) / K.servicioPor, 0, 1);

/**
 * Cuánto más (o menos) se propone una medida por cómo están las cuentas del Estado. `mira`: cuánto las
 * tiene en cuenta quien la propone (de 0 a 1).
 */
export function pesoPorLasCuentas(estado: PaisConDatos, ley: TipoLey, mira: number): number {
  const { recorte, coste, ministerio } = LEY[ley];
  const aprieto = aprietoDe(estado) * mira;
  if (recorte) return (K.sinAprieto + K.recorte * aprieto) * margenDelServicio(estado, ministerio);
  if (coste < 0) return 1 + K.ingreso * aprieto;
  return Math.exp(-K.gasto * aprieto * Math.min(1.5, coste * 1000));
}

/** Por decreto, lo que molesta molesta más. */
function popularidadDe(ley: TipoLey, via: Via): number {
  const { popularidad } = LEY[ley];
  return via === 'decreto' && popularidad < 0 ? popularidad * V.decreto.molesta : popularidad;
}

/** Un ministro cambia de lealtad. */
function cambiarLealtad(gabinete: Gabinete, ministerio: Ministerio, puntos: number): void {
  const ministro = gabinete.ministros[ministerio];
  ministro.lealtad = entre(Math.round((ministro.lealtad + puntos) * 10) / 10, 1, 99);
}

/** Pone en marcha una medida: cuesta, gusta o molesta, y se verá cómo sale. */
function aplicar(
  partida: Partida,
  pais: string,
  ley: TipoLey,
  via: Via,
  fecha: string,
  azar: Azar,
  { votacion, extra = 0 }: { votacion?: Votacion | undefined; extra?: number | undefined } = {},
): string | null {
  const estado = conGobierno(partida, pais)!;
  if (pais === partida.jugador.paisId) mesaDe(estado.gabinete).aprobadas[ley] = fecha;
  return aprobarLey(partida, pais, ley, fecha, azar, {
    alcance: V[via].alcance,
    extra: V[via].nota + extra,
    popularidad: popularidadDe(ley, via),
    ...(votacion ? { votacion } : {}),
  });
}

/** Vota el Parlamento una medida: devuelve la votación y anota lo que recordará. */
function votar(estado: ConGobierno, ley: TipoLey, via: Via, azar: Azar, campana = 0): Votacion {
  const { camara } = estado;
  const prevision = votoDeLaMedida(estado, ley, via, campana);
  const votos =
    prevision && camara?.vota
      ? contarVotos(prevision, azar)
      : { aFavor: 0, enContra: 0, abstenciones: 0, aprobada: true };
  if (camara) recordar(camara, 0, votos.aprobada);
  return {
    escanos: camara?.escanos ?? 0,
    ...votos,
    ...(camara?.vota ? {} : { decreto: true }),
    cambios: [],
    dinero: 0,
    ley,
  };
}

const PERDER = -2;

/** Aprueba una medida por una de las vías del país. */
export function aprobarMedida(
  partida: Partida,
  pais: string,
  ley: TipoLey,
  via: Via,
  azar: Azar,
  /** Lo que mejora o empeora por quien la ha preparado (src/sim/asesores.ts). */
  extra = 0,
): boolean {
  const estado = conGobierno(partida, pais);
  if (!estado || !viasDe(estado.gabinete, ley).includes(via)) return false;
  const { fecha } = partida;
  const mesa = mesaDe(estado.gabinete);
  if (via === 'proyecto') {
    const vota = sumarDias(fecha, V.proyecto.dias);
    mesa.tramites = [
      ...mesa.tramites,
      { id: nuevoId(partida), ley, via, fecha, vota, ...(extra ? { extra } : {}) },
    ];
    mesa.aprobadas[ley] = fecha;
    return true;
  }
  if (via === 'urgente') {
    const votacion = votar(estado, ley, via, azar);
    mesa.urgencias += 1;
    if (votacion.aprobada) aplicar(partida, pais, ley, via, fecha, azar, { votacion, extra });
    else {
      mesa.aprobadas[ley] = fecha;
      anotarDecision(partida, pais, 'leyRechazada', {
        fecha,
        intensidad: 2,
        popularidad: PERDER,
        votacion,
        ley,
      });
    }
    return true;
  }
  // (Antes de contar esta: cuántas había.)
  const riesgo = suspenden(estado.gabinete);
  const hecho = aplicar(partida, pais, ley, via, fecha, azar, { extra });
  if (hecho && via === 'decretoLey') {
    const { plazo } = sistemaPolitico(estado.gabinete);
    mesa.urgencias += 1;
    mesa.tramites = [
      ...mesa.tramites,
      { id: nuevoId(partida), ley, via, fecha, vota: sumarDias(fecha, plazo ?? 30), hecho },
    ];
  }
  if (hecho && via === 'orden') {
    mesa.urgencias += 1;
    const vota = sumarDias(fecha, V.orden.dias);
    mesa.tramites = [
      ...mesa.tramites,
      { id: nuevoId(partida), ley, via, fecha, vota, hecho, riesgo },
    ];
  }
  return true;
}

/**
 * Un gobierno de la IA lleva adelante una ley: la que hace falta votar, se vota, y a veces la pierde. Un
 * presidente que no tiene los votos firma una orden, con menos alcance.
 */
export function medidaComoIa(
  partida: Partida,
  pais: string,
  ley: TipoLey,
  fecha: string,
  azar: Azar,
): void {
  const estado = conGobierno(partida, pais);
  const vias = estado ? viasDe(estado.gabinete, ley) : [];
  if (!estado || !vias.includes('proyecto') || !estado.camara?.vota) {
    aprobarLey(partida, pais, ley, fecha, azar);
    return;
  }
  const { probabilidad } = votoDeLaMedida(estado, ley, 'proyecto')!;
  if (probabilidad < config.ia.sinVotos && vias.includes('orden')) {
    aplicar(partida, pais, ley, 'orden', fecha, azar);
    return;
  }
  // (Las que no van a salir, casi nunca se presentan.)
  if (probabilidad < config.ia.sinVotos && azar.probabilidad(config.ia.desiste)) return;
  const votacion = votar(estado, ley, 'proyecto', azar);
  if (votacion.aprobada) aplicar(partida, pais, ley, 'proyecto', fecha, azar, { votacion });
  else {
    anotarDecision(partida, pais, 'leyRechazada', {
      fecha,
      intensidad: 2,
      popularidad: PERDER,
      votacion,
      ley,
    });
  }
}

/** El día en que se vota lo que se registra hoy: no se vota en fin de semana. */
export const diaDeVotacion = (fecha: string, dias: number): string =>
  diaHabil(sumarDias(fecha, dias));

/** Las leyes de impuestos que están en trámite. */
export const impuestosEnTramite = (
  gabinete: Pick<Gabinete, 'mesa'> | undefined,
): TramiteImpuestos[] =>
  (gabinete?.mesa?.tramites ?? []).filter((x): x is TramiteImpuestos => x.via === 'impuestos');

/** Los impuestos que están en trámite, con el día en que se votan. */
export const votaDeCada = (gabinete: Pick<Gabinete, 'mesa'> | undefined): Map<Impuesto, string> =>
  new Map(
    impuestosEnTramite(gabinete).flatMap(({ cambios, vota }) =>
      cambios.map(({ impuesto }) => [impuesto, vota] as const),
    ),
  );

/**
 * El jugador lleva unos cambios de impuestos al Parlamento (tarea f34-a2; decisión suya, 24/12/2026: se
 * votan unas semanas después, y hasta entonces se puede negociar o retirar la ley). Donde no se vota, se
 * aprueban por decreto en el momento. Un impuesto que ya está en trámite no se puede volver a llevar.
 */
export function registrarImpuestos(
  partida: Partida,
  cambios: readonly CambioPresupuesto[],
  azar: Azar,
): { hecho?: Acontecimiento | null; tramite?: TramiteImpuestos } | null {
  const estado = conGobierno(partida, partida.jugador.paisId);
  if (!estado?.camara?.vota) {
    const hecho = votarImpuestos(partida, cambios, azar);
    return hecho && { hecho };
  }
  const ocupados = votaDeCada(estado.gabinete);
  const validos = cambiosValidos(cambios, estado.presupuesto.impuestos).filter(
    ({ impuesto }) => !ocupados.has(impuesto),
  );
  if (validos.length === 0) return null;
  const { fecha } = partida;
  const mesa = mesaDe(estado.gabinete);
  const tramite: TramiteImpuestos = {
    id: nuevoId(partida),
    via: 'impuestos',
    cambios: structuredClone(validos),
    fecha,
    vota: diaDeVotacion(fecha, V.impuestos.dias),
  };
  mesa.tramites = [...mesa.tramites, tramite];
  return { tramite };
}

/** ¿Se puede retirar? Solo lo que aún no vale. */
export const sePuedeRetirar = ({ via }: Pick<Tramite, 'via'>): boolean =>
  via === 'proyecto' ||
  via === 'impuestos' ||
  via === 'migracion' ||
  via === 'familias' ||
  via === 'laboral' ||
  via === 'pensiones' ||
  via === 'sanidad' ||
  via === 'educacion' ||
  via === 'industria' ||
  via === 'tiendas' ||
  via === 'empresas' ||
  via === 'tratado';

/** La ley de migración o de familias que está en trámite. */
export const migracionEnTramite = (
  gabinete: Pick<Gabinete, 'mesa'> | undefined,
): TramiteMigracion | null =>
  (gabinete?.mesa?.tramites ?? []).find((x): x is TramiteMigracion => x.via === 'migracion') ??
  null;
export const familiasEnTramite = (
  gabinete: Pick<Gabinete, 'mesa'> | undefined,
): TramiteFamilias | null =>
  (gabinete?.mesa?.tramites ?? []).find((x): x is TramiteFamilias => x.via === 'familias') ?? null;
export const laboralEnTramite = (
  gabinete: Pick<Gabinete, 'mesa'> | undefined,
): TramiteLaboral | null =>
  (gabinete?.mesa?.tramites ?? []).find((x): x is TramiteLaboral => x.via === 'laboral') ?? null;
export const pensionesEnTramite = (
  gabinete: Pick<Gabinete, 'mesa'> | undefined,
): TramitePensiones | null =>
  (gabinete?.mesa?.tramites ?? []).find((x): x is TramitePensiones => x.via === 'pensiones') ??
  null;
export const sanidadEnTramite = (
  gabinete: Pick<Gabinete, 'mesa'> | undefined,
): TramiteSanidad | null =>
  (gabinete?.mesa?.tramites ?? []).find((x): x is TramiteSanidad => x.via === 'sanidad') ?? null;
export const tiendasEnTramite = (
  gabinete: Pick<Gabinete, 'mesa'> | undefined,
): TramiteTiendas | null =>
  (gabinete?.mesa?.tramites ?? []).find((x): x is TramiteTiendas => x.via === 'tiendas') ?? null;
export const industriaEnTramite = (
  gabinete: Pick<Gabinete, 'mesa'> | undefined,
): TramiteIndustria | null =>
  (gabinete?.mesa?.tramites ?? []).find((x): x is TramiteIndustria => x.via === 'industria') ??
  null;
export const empresasEnTramite = (
  gabinete: Pick<Gabinete, 'mesa'> | undefined,
): TramiteEmpresas | null =>
  (gabinete?.mesa?.tramites ?? []).find((x): x is TramiteEmpresas => x.via === 'empresas') ?? null;
export const tratadoEnTramite = (
  gabinete: Pick<Gabinete, 'mesa'> | undefined,
): TramiteTratado | null =>
  (gabinete?.mesa?.tramites ?? []).find((x): x is TramiteTratado => x.via === 'tratado') ?? null;
export const educacionEnTramite = (
  gabinete: Pick<Gabinete, 'mesa'> | undefined,
): TramiteEducacion | null =>
  (gabinete?.mesa?.tramites ?? []).find((x): x is TramiteEducacion => x.via === 'educacion') ??
  null;

/**
 * El jugador presenta una ley con palancas (migración, familias o laboral): se vota unas semanas después o, donde no
 * se vota, vale desde hoy. Solo puede haber una de cada en trámite, y entre una y otra pasan unos meses.
 */
function registrarDePalancas<T extends TramiteDePalancas>(
  partida: Partida,
  via: T['via'],
  cambio: T['cambio'] | null,
  espera: string | null,
  votar: (cambio: T['cambio']) => Acontecimiento | null,
): { hecho?: Acontecimiento; tramite?: T } | null {
  const estado = conGobierno(partida, partida.jugador.paisId);
  if (!estado || !cambio || espera) return null;
  const mesa = mesaDe(estado.gabinete);
  if (mesa.tramites.some((x) => x.via === via)) return null;
  if (!estado.camara?.vota) {
    const hecho = votar(cambio);
    return hecho && { hecho };
  }
  const { fecha } = partida;
  const vota = diaDeVotacion(fecha, V[via].dias);
  const tramite = { id: nuevoId(partida), via, cambio, fecha, vota } as T;
  mesa.tramites = [...mesa.tramites, tramite];
  return { tramite };
}
/** Un plan industrial grande: se presenta y se vota en su día (o se aprueba por decreto, donde no se vota). */
export function registrarIndustria(
  partida: Partida,
  pide: PidePlan,
  azar: Azar,
): { hecho?: Acontecimiento; tramite?: TramiteIndustria } | null {
  const pais = partida.jugador.paisId;
  const estado = partida.paises[pais];
  const vale = conRamas(estado) && !impideIndustria(estado, pais, pide, partida.fecha);
  return registrarDePalancas<TramiteIndustria>(
    partida,
    'industria',
    vale ? { ...pide } : null,
    null,
    (cambio) => votarIndustria(partida, pais, cambio, azar),
  );
}
/** Una ley sobre las tiendas: se vota unas semanas después (o vale desde hoy, donde no se vota). */
export function registrarTiendas(
  partida: Partida,
  pide: CambioTiendas,
  azar: Azar,
): { hecho?: Acontecimiento; tramite?: TramiteTiendas } | null {
  const pais = partida.jugador.paisId;
  const estado = partida.paises[pais];
  const cambio = conTiendas(estado) ? loQueCambia(estado.tiendas, pide) : {};
  return registrarDePalancas<TramiteTiendas>(
    partida,
    'tiendas',
    Object.keys(cambio).length ? cambio : null,
    estado ? tiendasDesde(estado, partida.fecha) : null,
    (x) => votarTiendas(partida, pais, x, azar),
  );
}
/** Un tratado de libre comercio con todo cerrado: se firma y se lleva al Parlamento. */
export function registrarTratado(
  partida: Partida,
  negociacion: string,
  azar: Azar,
): { hecho?: Acontecimiento; tramite?: TramiteTratado } | null {
  const pais = partida.jugador.paisId;
  return registrarDePalancas<TramiteTratado>(
    partida,
    'tratado',
    pideDe(partida, negociacion),
    null,
    (cambio) => votarTratado(partida, pais, cambio, azar),
  );
}
/** Una operación grande con una empresa: se presenta y se vota en su día (o se aprueba, donde no se vota). */
export function registrarEmpresas(
  partida: Partida,
  pide: PideEmpresa,
  azar: Azar,
): { hecho?: Acontecimiento; tramite?: TramiteEmpresas } | null {
  const pais = partida.jugador.paisId;
  return registrarDePalancas<TramiteEmpresas>(
    partida,
    'empresas',
    impideEmpresa(partida, pais, pide) ? null : { ...pide },
    null,
    (cambio) => votarEmpresas(partida, pais, cambio, azar),
  );
}
export function registrarMigracion(
  partida: Partida,
  pide: CambioMigracion,
  azar: Azar,
): { hecho?: Acontecimiento; tramite?: TramiteMigracion } | null {
  const pais = partida.jugador.paisId;
  const estado = partida.paises[pais]!;
  return registrarDePalancas<TramiteMigracion>(
    partida,
    'migracion',
    cambioValido(estado, pide),
    migracionDesde(estado, partida.fecha),
    (cambio) => votarMigracion(partida, pais, cambio, azar),
  );
}
export function registrarFamilias(
  partida: Partida,
  pide: CambioFamilias,
  azar: Azar,
): { hecho?: Acontecimiento; tramite?: TramiteFamilias } | null {
  const pais = partida.jugador.paisId;
  const estado = partida.paises[pais]!;
  return registrarDePalancas<TramiteFamilias>(
    partida,
    'familias',
    cambioDeFamilias(estado, pide),
    familiasDesde(estado, partida.fecha),
    (cambio) => votarFamilias(partida, pais, cambio, azar),
  );
}

/**
 * Una ley que se puede pactar (la laboral y la de pensiones): si se pactó, cuenta con quienes la pactaron; si
 * se presenta otra que les gusta menos, el pacto se rompe.
 */
export function registrarPactable(
  partida: Partida,
  pide: { tipo: 'laboral'; cambio: CambioLaboral } | { tipo: 'pensiones'; cambio: CambioPensiones },
  azar: Azar,
): { hecho?: Acontecimiento; tramite?: TramiteLaboral | TramitePensiones } | null {
  const pais = partida.jugador.paisId;
  const estado = partida.paises[pais]!;
  const { fecha } = partida;
  const suyo =
    pide.tipo === 'laboral'
      ? cambioLaboral(estado, pide.cambio)
      : cambioDePensiones(estado, pide.cambio);
  const { valen, rotos } = suyo
    ? pactosPara(estado, pide.tipo, suyo, fecha)
    : { valen: [], rotos: [] };
  const registrada =
    pide.tipo === 'laboral'
      ? registrarDePalancas<TramiteLaboral>(
          partida,
          'laboral',
          suyo as CambioLaboral | null,
          laboralDesde(estado, fecha),
          (cambio) => votarLaboral(partida, pais, cambio, azar, { pactos: valen }),
        )
      : registrarDePalancas<TramitePensiones>(
          partida,
          'pensiones',
          suyo as CambioPensiones | null,
          pensionesDesde(estado, fecha),
          (cambio) => votarPensiones(partida, pais, cambio, azar, { pactos: valen }),
        );
  if (!registrada) return null;
  const { tramite } = registrada;
  if (tramite) {
    if (valen.length > 0) tramite.pactos = valen;
    // (Los sindicatos no esperan a la votación: la huelga se convoca para antes.)
    const riesgo =
      tramite.via === 'laboral'
        ? riesgoDeHuelga(estado.laboral!, tramite.cambio, valen)
        : riesgoPorPensiones(estado, tramite.cambio, valen);
    if (azar.probabilidad(riesgo)) {
      convocar(partida, { motivo: tramite.via, alcance: 'general', antesDe: tramite.vota }, azar);
    }
    tramite.sinHuelga = true;
  }
  const { opinion, palabra } = PACTO_ROTO;
  for (const quien of rotos) {
    recordarle(estado, quien, { tipo: 'pactoRoto', puntos: opinion, meses: 18 }, fecha);
    if (estado.reuniones) {
      estado.reuniones.palabra = Math.max(0, estado.reuniones.palabra + palabra);
    }
  }
  delete estado[pide.tipo]?.pactos;
  delete estado[pide.tipo]?.borrador;
  return registrada;
}

/** El modelo sanitario: si hace perder la sanidad pública a alguien o la pasa a centros privados, puede haber huelga. */
export function registrarSanidad(
  partida: Partida,
  pide: CambioSanidad,
  azar: Azar,
): { hecho?: Acontecimiento; tramite?: TramiteSanidad } | null {
  const pais = partida.jugador.paisId;
  const estado = partida.paises[pais]!;
  const cambio = cambioDeSanidad(estado, pide);
  const riesgo = cambio ? riesgoPorSanidad(estado, cambio) : 0;
  const registrada = registrarDePalancas<TramiteSanidad>(
    partida,
    'sanidad',
    cambio,
    sanidadDesde(estado, partida.fecha),
    (suyo) => votarSanidad(partida, pais, suyo, azar),
  );
  if (registrada && azar.probabilidad(riesgo)) {
    const antesDe = registrada.tramite?.vota;
    convocar(
      partida,
      { motivo: 'sanidad', alcance: 'sanidad', ...(antesDe ? { antesDe } : {}) },
      azar,
    );
  }
  return registrada;
}

/** La ley de educación: si pasa alumnos a centros concertados o quita años de clase, puede haber huelga. */
export function registrarEducacion(
  partida: Partida,
  pide: CambioEducacion,
  azar: Azar,
): { hecho?: Acontecimiento; tramite?: TramiteEducacion } | null {
  const pais = partida.jugador.paisId;
  const estado = partida.paises[pais]!;
  const cambio = cambioDeEducacion(estado, pide);
  const riesgo = cambio ? riesgoPorEducacion(estado, cambio) : 0;
  const registrada = registrarDePalancas<TramiteEducacion>(
    partida,
    'educacion',
    cambio,
    educacionDesde(estado, partida.fecha),
    (suyo) => votarEducacion(partida, pais, suyo, azar),
  );
  if (registrada && azar.probabilidad(riesgo)) {
    const antesDe = registrada.tramite?.vota;
    convocar(
      partida,
      { motivo: 'educacion', alcance: 'educacion', ...(antesDe ? { antesDe } : {}) },
      azar,
    );
  }
  return registrada;
}
/** Las medidas de educación que no se votan: menos profesores o peor pagados también traen huelgas. */
export function registrarPoliticaEducativa(
  partida: Partida,
  pide: CambioPoliticaEducativa,
  azar: Azar,
): boolean {
  const pais = partida.jugador.paisId;
  const riesgo = riesgoPorEducacion(partida.paises[pais]!, pide);
  if (!decidirPoliticaEducativa(partida, pais, pide)) return false;
  if (azar.probabilidad(riesgo)) {
    convocar(partida, { motivo: 'profesores', alcance: 'educacion' }, azar);
  }
  return true;
}

/** Retira una ley antes de que se vote: cuesta algo de popularidad, menos que perder la votación. */
export function retirarTramite(partida: Partida, pais: string, id: string): boolean {
  const estado = conGobierno(partida, pais);
  const tramite = estado?.gabinete.mesa?.tramites.find((x) => x.id === id);
  if (!estado || !tramite || !sePuedeRetirar(tramite)) return false;
  const mesa = mesaDe(estado.gabinete);
  mesa.tramites = mesa.tramites.filter((x) => x !== tramite);
  if (pais === partida.jugador.paisId) desconvocarPorLey(partida, tramite.via);
  anotarDecision(partida, pais, 'leyRetirada', {
    fecha: partida.fecha,
    intensidad: 1,
    popularidad: V.retirar,
    ...('ley' in tramite ? { ley: tramite.ley } : {}),
  });
  return true;
}

/** Llega el día de un trámite. */
function resolverTramite(partida: Partida, pais: string, tramite: Tramite, azar: Azar): void {
  if (tramite.via === 'impuestos') {
    const { cambios, vota, campana = 0 } = tramite;
    votarImpuestos(partida, cambios, azar, { fecha: vota, campana });
    return;
  }
  if (tramite.via === 'migracion') {
    const { cambio, vota, campana = 0 } = tramite;
    votarMigracion(partida, pais, cambio, azar, { fecha: vota, campana });
    return;
  }
  if (tramite.via === 'familias') {
    const { cambio, vota, campana = 0 } = tramite;
    votarFamilias(partida, pais, cambio, azar, { fecha: vota, campana });
    return;
  }
  if (tramite.via === 'laboral') {
    const { cambio, vota: fecha, huelga: votosDeHuelga, ...resto } = tramite;
    votarLaboral(partida, pais, cambio, azar, { ...resto, fecha, votosDeHuelga });
    return;
  }
  if (tramite.via === 'pensiones') {
    const { cambio, vota: fecha, huelga: votosDeHuelga, ...resto } = tramite;
    votarPensiones(partida, pais, cambio, azar, { ...resto, fecha, votosDeHuelga });
    return;
  }
  if (tramite.via === 'sanidad') {
    const { cambio, vota: fecha, huelga: votosDeHuelga, campana } = tramite;
    votarSanidad(partida, pais, cambio, azar, { fecha, campana, votosDeHuelga });
    return;
  }
  if (tramite.via === 'educacion') {
    const { cambio, vota: fecha, huelga: votosDeHuelga, campana } = tramite;
    votarEducacion(partida, pais, cambio, azar, { fecha, campana, votosDeHuelga });
    return;
  }
  if (tramite.via === 'industria') {
    const { cambio, vota: fecha, campana } = tramite;
    votarIndustria(partida, pais, cambio, azar, { fecha, campana });
    return;
  }
  if (tramite.via === 'tiendas') {
    const { cambio, vota: fecha, campana } = tramite;
    votarTiendas(partida, pais, cambio, azar, { fecha, campana });
    return;
  }
  if (tramite.via === 'tratado') {
    const { cambio, vota: fecha, campana } = tramite;
    votarTratado(partida, pais, cambio, azar, { fecha, campana });
    return;
  }
  if (tramite.via === 'empresas') {
    const { cambio, vota: fecha, campana } = tramite;
    votarEmpresas(partida, pais, cambio, azar, { fecha, campana });
    return;
  }
  const estado = conGobierno(partida, pais)!;
  const { ley, via, hecho } = tramite;
  const fecha = tramite.vota;
  const quitar = (): void => {
    estado.leyes = estado.leyes?.filter((x) => x.id !== hecho);
  };
  if (via === 'orden') {
    if (!azar.probabilidad(tramite.riesgo ?? 0)) return;
    quitar();
    const anotado = anotarDecision(partida, pais, 'ordenSuspendida', {
      fecha,
      intensidad: 2,
      popularidad: PERDER / 2,
      ley,
    });
    avisar(partida, anotado, true);
    return;
  }
  const votacion = votar(estado, ley, via, azar, tramite.campana);
  if (via === 'proyecto') {
    if (votacion.aprobada)
      aplicar(partida, pais, ley, via, fecha, azar, { votacion, extra: tramite.extra });
    else {
      anotarDecision(partida, pais, 'leyRechazada', {
        fecha,
        intensidad: 2,
        popularidad: PERDER,
        votacion,
        ley,
      });
    }
    return;
  }
  // (Si ya se sabe cómo ha salido, no hay nada que quitar.)
  if (!votacion.aprobada) quitar();
  anotarDecision(partida, pais, votacion.aprobada ? 'decretoConfirmado' : 'decretoAnulado', {
    fecha,
    intensidad: 2,
    popularidad: votacion.aprobada ? 0 : PERDER,
    votacion,
    ley,
  });
}

/** Las medidas que puede proponer un ministerio ahora. */
export function medidasPosibles(
  partida: Pick<Partida, 'fecha' | 'paises'>,
  pais: string,
  ministerio: Ministerio,
): TipoLey[] {
  const estado = partida.paises[pais];
  const mesa = estado?.gabinete?.mesa;
  return LEYES.filter((ley) => {
    if (LEY[ley].ministerio !== ministerio) return false;
    const ultima = mesa?.aprobadas[ley];
    if (ultima && sumarMeses(ultima, P.repetir) > partida.fecha) return false;
    if (mesa?.propuestas.some((x) => x.ley === ley)) return false;
    return !estado?.leyes?.some((x) => x.tipo === ley);
  });
}

/** La medida que propone un ministro: según lo que piensa, lo que hace falta y cómo van las cuentas. */
function elegirMedida(partida: Partida, pais: string, m: Ministerio, azar: Azar): TipoLey | null {
  const estado = conGobierno(partida, pais)!;
  const posibles = medidasPosibles(partida, pais, m);
  if (posibles.length === 0) return null;
  const ministro = estado.gabinete.ministros[m];
  const { ideologia } = personaDe(pais, ministro.semilla);
  const mira = miraLasCuentas(competenciaDe(ministro, partida.fecha));
  const { paro, inflacion } = estado.economia;
  const pesos = posibles.map((ley) => {
    const { signo, cuando } = LEY[ley];
    const hacefalta =
      cuando === 'inflacion'
        ? entre((inflacion - 0.04) * 20, 0.05, 3)
        : cuando === 'paro'
          ? entre(paro * 10, 0.3, 3)
          : cuando === 'malServicio'
            ? entre((55 - servicioDe(estado, m)) / 20, 0.1, 2)
            : 1;
    return (
      Math.exp(-Math.abs(signo - ideologia) / 1.2) *
      hacefalta *
      pesoPorLasCuentas(estado, ley, mira)
    );
  });
  let resto = azar.siguiente() * pesos.reduce((a, b) => a + b, 0);
  for (const [i, peso] of pesos.entries()) {
    resto -= peso;
    if (resto < 0) return posibles[i]!;
  }
  return posibles.at(-1)!;
}

/** El recorte que puede preparar un ministerio ahora, si le queda alguno. */
export const recortePosible = (
  partida: Pick<Partida, 'fecha' | 'paises'>,
  pais: string,
  m: Ministerio,
): TipoLey | null => medidasPosibles(partida, pais, m).find((ley) => LEY[ley].recorte) ?? null;

/** Avisa de algo que espera una decisión del jugador (sin anotarlo en el historial). */
function avisarDeLaMesa(
  partida: Partida,
  pais: string,
  id: string,
  tipo: 'propuesta' | 'choque',
  datos: Pick<Acontecimiento, 'ley' | 'ministros' | 'tema'>,
): void {
  avisar(
    partida,
    {
      id,
      tipo,
      pais,
      fecha: partida.fecha,
      lugar: 0,
      intensidad: 1,
      fallecidos: 0,
      danos: 0,
      coste: 0,
      pib: 0,
      popularidad: 0,
      ...datos,
    },
    false,
  );
}

/** ¿Va el país muy mal? Recesión fuerte, mucho paro o precios, muy poca popularidad o un rescate. */
export function vaMuyMal(estado: PaisConDatos): boolean {
  const { caida, paro, subidaParo, inflacion, popularidad } = P.muyMal;
  const { economia } = estado;
  return (
    (crecimientoInteranual(economia) ?? 0) < -caida ||
    economia.paro > paro ||
    (subidaDelParo(economia) ?? 0) > subidaParo ||
    economia.inflacion > inflacion ||
    estado.popularidad < popularidad ||
    Boolean(estado.mercado?.programa)
  );
}

/**
 * ¿Proponen los ministros a ritmo completo? Solo en fácil o si el país va muy mal (decisión del
 * jugador, 23/12/2026); si no, unas pocas veces al año.
 */
export const proponenMucho = (partida: Partida, estado: PaisConDatos): boolean =>
  P.ritmoCompleto.includes(partida.opciones.dificultad) || vaMuyMal(estado);

/** Un mes en la mesa del Gobierno del jugador. */
function mesDeLaMesa(partida: Partida, pais: string, fecha: string, azar: Azar): void {
  const estado = conGobierno(partida, pais)!;
  const { gabinete } = estado;
  const mesa = mesaDe(gabinete);
  const actual = { ...partida, fecha };
  mesa.urgencias *= 1 - W.olvidoUrgencias;
  if (mesa.urgencias < 0.05) mesa.urgencias = 0;
  // Lo que no se ha respondido a tiempo.
  for (const x of mesa.propuestas) {
    if (x.caduca <= fecha) cambiarLealtad(gabinete, x.ministerio, L.caducar);
  }
  mesa.propuestas = mesa.propuestas.filter((x) => x.caduca > fecha);
  for (const x of mesa.choques) {
    if (x.caduca > fecha) continue;
    cambiarLealtad(gabinete, x.a, C.caducar);
    cambiarLealtad(gabinete, x.b, C.caducar);
  }
  mesa.choques = mesa.choques.filter((x) => x.caduca > fecha);
  // Lo que se propone.
  const mucho = proponenMucho(partida, estado);
  for (const m of azar.barajar(MINISTERIOS)) {
    const ministro = gabinete.ministros[m];
    const recorte = mesa.recortesPedidos?.includes(m);
    const pedida = recorte || mesa.pedidas.includes(m);
    if (vacante(ministro) || mesa.propuestas.some((x) => x.ministerio === m)) continue;
    if (!pedida) {
      const urge = mucho || servicioDe(estado, m) < P.muyMal.servicio;
      if (mesa.propuestas.length >= (urge ? P.pendientes : P.pendientesEnCalma)) continue;
      const ganas = P.alMes * (urge ? 1 : P.enCalma) * (0.4 + competenciaDe(ministro, fecha) / 100);
      if (!azar.probabilidad(ganas)) continue;
    }
    const ley = recorte ? recortePosible(actual, pais, m) : elegirMedida(actual, pais, m, azar);
    if (!ley) continue;
    const id = nuevoId(partida);
    mesa.propuestas.push({
      id,
      ministerio: m,
      ley,
      fecha,
      caduca: sumarMeses(fecha, P.meses),
      ...(pedida ? { pedida } : {}),
    });
    avisarDeLaMesa(partida, pais, id, 'propuesta', {
      ley,
      ministros: [{ ministerio: m, entra: ministro.semilla }],
    });
  }
  mesa.pedidas = [];
  delete mesa.recortesPedidos;
  // Dos ministros que no se entienden.
  const falta = Math.max(0, 60 - cohesionDe(gabinete));
  if (mesa.choques.length === 0 && azar.probabilidad(C.alMes + C.porCohesion * falta)) {
    const [tema, [a, b]] = azar.elegir(
      Object.entries(C.temas) as unknown as [TemaChoque, [Ministerio, Ministerio]][],
    );
    if (!vacante(gabinete.ministros[a]) && !vacante(gabinete.ministros[b])) {
      const id = nuevoId(partida);
      mesa.choques.push({ id, tema, a, b, fecha, caduca: sumarMeses(fecha, C.meses) });
      avisarDeLaMesa(partida, pais, id, 'choque', {
        tema,
        ministros: [a, b].map((ministerio) => ({
          ministerio,
          entra: gabinete.ministros[ministerio].semilla,
        })),
      });
    }
  }
}

export type LadoChoque = 'a' | 'b' | 'mediar';

/** La probabilidad de que mediar entre dos ministros salga bien. */
export const probabilidadDeMediar = (gabinete: Gabinete): number =>
  entre(C.mediar + C.mediarPorCohesion * cohesionDe(gabinete), 0.05, 0.9);

function resolverChoque(
  partida: Partida,
  pais: string,
  id: string,
  lado: LadoChoque,
  azar: Azar,
): boolean {
  const estado = conGobierno(partida, pais);
  const mesa = estado?.gabinete.mesa;
  const choque = mesa?.choques.find((x) => x.id === id);
  if (!estado || !mesa || !choque) return false;
  mesa.choques = mesa.choques.filter((x) => x !== choque);
  const { gabinete } = estado;
  if (lado === 'mediar') {
    const bien = azar.probabilidad(probabilidadDeMediar(gabinete));
    cambiarLealtad(gabinete, choque.a, bien ? C.bien : C.mal);
    cambiarLealtad(gabinete, choque.b, bien ? C.bien : C.mal);
    if (!bien) cambiarPopularidad(estado, id, C.popularidadMal);
    choqueResuelto(partida, pais, choque, bien ? 'acuerdo' : 'roto');
    return true;
  }
  const [gana, pierde] = lado === 'a' ? [choque.a, choque.b] : [choque.b, choque.a];
  const { servicios } = estado.presupuesto;
  for (const [m, efecto] of [
    [gana, C.gana],
    [pierde, C.pierde],
  ] as const) {
    cambiarLealtad(gabinete, m, efecto.lealtad);
    if (servicios) servicios.calidad[m] = entre(servicios.calidad[m] + efecto.servicio, 3, 98);
  }
  choqueResuelto(partida, pais, { ...choque, a: gana, b: pierde }, 'apoyo');
  return true;
}

function choqueResuelto(
  partida: Partida,
  pais: string,
  { tema, a, b }: Choque,
  como: NonNullable<Acontecimiento['como']>,
): void {
  const { ministros } = partida.paises[pais]!.gabinete!;
  anotarDecision(partida, pais, 'choqueResuelto', {
    fecha: partida.fecha,
    intensidad: 1,
    popularidad: 0,
    tema,
    como,
    ministros: [a, b].map((ministerio) => ({ ministerio, entra: ministros[ministerio].semilla })),
  });
}

/** Lo que decide el jugador en el Consejo de Ministros. */
export type AccionConsejo =
  /** Aprobar una propuesta por una vía, o rechazarla (null). */
  | { tipo: 'propuesta'; id: string; via: Via | null }
  /** Pedir una propuesta a un ministro, o un recorte: llega el mes siguiente. */
  | { tipo: 'pedir'; ministerio: Ministerio; recorte?: boolean }
  | { tipo: 'choque'; id: string; lado: LadoChoque };

/** ¿Se puede pedir una propuesta (o un recorte) a este ministro? */
export function sePuedePedir(
  partida: Partida,
  pais: string,
  ministerio: Ministerio,
  recorte = false,
): boolean {
  const gabinete = partida.paises[pais]?.gabinete;
  if (!gabinete || vacante(gabinete.ministros[ministerio])) return false;
  const mesa = gabinete.mesa ?? mesaVacia();
  const pedidas = [...mesa.pedidas, ...(mesa.recortesPedidos ?? [])];
  return (
    pedidas.length < P.pedidas &&
    !pedidas.includes(ministerio) &&
    !mesa.propuestas.some((x) => x.ministerio === ministerio) &&
    (recorte
      ? recortePosible(partida, pais, ministerio) !== null
      : medidasPosibles(partida, pais, ministerio).length > 0)
  );
}

export function decidirConsejo(partida: Partida, accion: AccionConsejo, azar: Azar): boolean {
  const pais = partida.jugador.paisId;
  const estado = conGobierno(partida, pais);
  if (!estado) return false;
  const mesa = mesaDe(estado.gabinete);
  if (accion.tipo === 'pedir') {
    if (!sePuedePedir(partida, pais, accion.ministerio, accion.recorte)) return false;
    if (accion.recorte) {
      mesa.recortesPedidos = [...(mesa.recortesPedidos ?? []), accion.ministerio];
      cambiarLealtad(estado.gabinete, accion.ministerio, L.pedirRecorte);
      return true;
    }
    mesa.pedidas = [...mesa.pedidas, accion.ministerio];
    return true;
  }
  if (accion.tipo === 'choque') return resolverChoque(partida, pais, accion.id, accion.lado, azar);
  const propuesta = mesa.propuestas.find((x) => x.id === accion.id);
  if (!propuesta) return false;
  const { ministerio, ley } = propuesta;
  if (accion.via === null) {
    cambiarLealtad(estado.gabinete, ministerio, L.rechazar * (propuesta.pedida ? 2 : 1));
    // (No vuelve a traer lo mismo enseguida.)
    mesa.aprobadas[ley] = partida.fecha;
  } else {
    if (!aprobarMedida(partida, pais, ley, accion.via, azar)) return false;
    // (A nadie le gusta que le aprueben el recorte que le han pedido.)
    if (!(propuesta.pedida && LEY[ley].recorte)) {
      cambiarLealtad(estado.gabinete, ministerio, L.aceptar);
    }
  }
  mesa.propuestas = mesa.propuestas.filter((x) => x !== propuesta);
  return true;
}

/** Sistema de las medidas del jugador: cada día, lo que se vota; cada mes, lo que se propone. */
export const sistemaMedidas: Sistema = (pasos, partida, azar) => {
  const pais = partida.jugador.paisId;
  for (const paso of pasos) {
    const estado = conGobierno(partida, pais);
    if (!estado) return;
    if (paso.ritmo === 'mensual') mesDeLaMesa(partida, pais, paso.fecha, azar);
    if (paso.ritmo !== 'diario') continue;
    const { mesa } = estado.gabinete;
    const llegan = mesa?.tramites.filter((x) => x.vota <= paso.fecha) ?? [];
    if (!mesa || llegan.length === 0) continue;
    mesa.tramites = mesa.tramites.filter((x) => !llegan.includes(x));
    for (const x of llegan) resolverTramite(partida, pais, x, azar);
  }
};
