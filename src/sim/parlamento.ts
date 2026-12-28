/**
 * El Parlamento vota los impuestos (tarea f24-t3; decisión del jugador, 22/12/2026: una votación
 * sencilla en la que cuentan la popularidad, cuánto sube y a quién afecta).
 *
 * - Antes de votar se sabe cuántos diputados están a favor, cuántos en contra y cuántos dudan, y por
 *   qué. Los que dudan deciden el día de la votación.
 * - Si sale que sí, el cambio vale cuando le toca y molesta (o gusta) a quien lo paga. Si sale que
 *   no, no se aplica y el Gobierno pierde popularidad.
 * - Los diputados recuerdan unos meses las subidas y las derrotas: ni subir poco a poco ni repetir la
 *   votación sale gratis.
 * - En los regímenes sin un Parlamento que decida se hace por decreto: siempre sale, pero una subida
 *   molesta más.
 * - Los gobiernos de la IA también votan sus subidas (src/sim/hacienda.ts), y a veces las pierden.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/parlamento.json. Los partidos y la
 * negociación llegan con sus fases.
 */
import { conDatos, type Acontecimiento } from './acontecimientos';
import { crearAzar, type Azar } from './azar';
import config from './config/parlamento.json';
import { anotarDecision, type TipoLey } from './decisiones-ia';
import { pibNominal, type EconomiaPais } from './economia';
import {
  conImpuesto,
  DEFINICIONES,
  GRUPOS,
  DECIDIDOS_APARTE,
  IMPUESTOS,
  picoDe,
  propuestaDe,
  recaudacionCon,
  sePuedeCrear,
  tipoMedio,
  valorDelImpuesto,
  type Impuesto,
  type ImpuestosPais,
} from './impuestos';
import { votosPorVigilar } from './efectos-secretos';
import { votosDelGobierno } from './ministros';
import type { EstadoPais, Partida } from './partida';
import {
  basesDeIngresos,
  habitantesDe,
  saldo,
  type CambioPresupuesto,
  type PresupuestoPais,
} from './presupuesto';

/** Lo que se vota: cambiar, crear o quitar un impuesto. */
export type CambioImpuesto = Extract<CambioPresupuesto, { impuesto: Impuesto }>;

/** La cámara de un país. */
export interface Camara {
  escanos: number;
  /** Lo que suma (o resta) la mayoría con la que gobierna (tanto por uno de los diputados). */
  mayoria: number;
  /** ¿Decide los impuestos? (Si no, se aprueban por decreto.) */
  vota: boolean;
  /** Lo que recuerda de las últimas subidas y derrotas (tanto por uno de apoyo que quita). */
  cansancio: number;
}

/** Una votación, con sus votos. */
export interface Votacion {
  escanos: number;
  aFavor: number;
  enContra: number;
  abstenciones: number;
  aprobada: boolean;
  /** Sin votar: por decreto. */
  decreto?: boolean;
  cambios: CambioImpuesto[];
  /** Lo que cambia la recaudación al año (en dólares). */
  dinero: number;
  /** Si se vota una ley y no unos impuestos: la del banco central (tarea f26-t2). */
  ley?: LeyVotada;
}

/** Hacer independiente el banco central, o que dependa del Gobierno. */
export type LeyBanco = 'bancoIndependiente' | 'bancoIntervenido';
/** Las leyes que no son de impuestos. */
export type LeyVotada =
  | LeyBanco
  | 'salidaUnion'
  | 'fusionMinisterios'
  | 'migracion'
  | 'familias'
  | 'laboral'
  | 'pensiones'
  | 'sanidad'
  | 'educacion'
  | 'industria'
  | 'tiendas'
  | 'empresas'
  | 'tratado'
  | 'pacto'
  | TipoLey;

export type FactorVoto =
  | 'base'
  | 'mayoria'
  | 'popularidad'
  | 'cuentas'
  | 'subidas'
  | 'bajadas'
  | 'cansancio'
  | 'reforma'
  | 'prestigio'
  | 'precios'
  | 'union'
  | 'gobierno'
  | 'oposicion'
  | 'acuerdos'
  | 'vigilada'
  | 'medida'
  | 'ministro'
  | 'urgencia'
  | 'campana'
  | 'coste'
  | 'pacto'
  | 'huelga'
  | 'crisis';

/** Lo que se sabe antes de votar. */
export interface PrevisionVoto {
  /** Por qué: lo que suma o resta cada cosa (tanto por uno de los diputados). */
  factores: { factor: FactorVoto; valor: number }[];
  /** Parte de los diputados a favor (tanto por uno). */
  apoyo: number;
  aFavor: number;
  enContra: number;
  dudan: number;
  /** Probabilidad de que salga (tanto por uno). */
  probabilidad: number;
  /** Lo que cambia la recaudación al año. */
  dinero: number;
  /** Puntos de popularidad si se aprueba y si se pierde. */
  siSale: number;
  siSePierde: number;
}

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

/** Los diputados de un país: los de 2010 o, si no se saben, la raíz cúbica de su población. */
export function escanosDe(pais: string, habitantes: number): number {
  const sabidos = (config.escanos as Record<string, number>)[pais];
  if (sabidos) return sabidos;
  return Math.max(config.escanosMinimos, Math.round(Math.cbrt(Math.max(0, habitantes) || 0)));
}

/** La mayoría de cada Gobierno en 2010; si no se sabe, una cualquiera (siempre la misma). */
function mayoriaDe(pais: string): number {
  const sabida = (config.mayorias as Record<string, number>)[pais];
  if (sabida !== undefined) return sabida;
  const suerte = crearAzar([...pais].reduce((n, letra) => n * 31 + letra.charCodeAt(0), 7));
  // («|| 0»: sin ceros negativos, que se pierden al guardar.)
  return Math.round((suerte.siguiente() * 2 - 1) * config.mayoriaAlAzar * 1000) / 1000 || 0;
}

export function camaraInicial(
  pais: string,
  habitantes: number,
  regimen: string | null | undefined,
): Camara {
  return {
    escanos: escanosDe(pais, habitantes),
    mayoria: mayoriaDe(pais),
    vota: !(regimen && config.regimenesSinVoto.includes(regimen)),
    cansancio: 0,
  };
}

/** Pone la cámara de los países que no la tienen (partidas anteriores a la v0.25.0). */
export function completarCamaras(
  partida: Partida,
  regimenes: Readonly<Record<string, { regimen: string | null } | undefined>>,
): void {
  for (const [id, estado] of Object.entries(partida.paises)) {
    if (estado.camara) continue;
    estado.camara = camaraInicial(
      id,
      conDatos(estado) ? habitantesDe(estado) : 0,
      regimenes[id]?.regimen,
    );
  }
}

export const faltanCamaras = (partida: Partida): boolean =>
  Object.values(partida.paises).some((estado) => !estado.camara);

/** Solo lo que tiene sentido: impuestos que existen, se crean si se puede y se quitan si se tienen. */
export function cambiosValidos(
  cambios: readonly CambioPresupuesto[],
  impuestos: ImpuestosPais,
): CambioImpuesto[] {
  const vistos = new Set<Impuesto>();
  return cambios.filter((cambio): cambio is CambioImpuesto => {
    if (!('impuesto' in cambio)) return false;
    const k = cambio.impuesto;
    if (!IMPUESTOS.includes(k) || DECIDIDOS_APARTE.has(k) || vistos.has(k)) return false;
    const vale =
      cambio.tipo === 'crearImpuesto'
        ? !impuestos.activos[k] && sePuedeCrear(impuestos, k)
        : Boolean(impuestos.activos[k]);
    if (vale) vistos.add(k);
    return vale;
  });
}

/** Cuánto pesan en las urnas los que pagan un impuesto (de 0 a 1). */
export const votoDe = (k: Impuesto): number =>
  Math.max(...DEFINICIONES[k].afecta.map((grupo) => GRUPOS[grupo].voto));

/** Lo que molesta una subida, y lo que gusta una bajada, a los diputados y a la gente. */
interface Reaccion {
  rechazo: number;
  agrado: number;
  /** Lo que baja la recaudación, en tanto por uno del PIB. */
  agujero: number;
}

const reaccionA = (dinero: number, relativo: number, voto: number, pib: number): Reaccion => {
  const delPib = pib > 0 ? Math.abs(dinero) / pib : 0;
  return relativo >= 0
    ? {
        rechazo: voto * (config.porDinero * delPib + config.porRuido * Math.min(1, relativo)),
        agrado: 0,
        agujero: 0,
      }
    : { rechazo: 0, agrado: voto * config.porBajada * delPib, agujero: delPib };
};

/** Lo que hacen los cambios de los impuestos: cuánto dinero y cuánto molestan o gustan. */
function reaccionALosCambios(
  presupuesto: PresupuestoPais,
  economia: EconomiaPais,
  cambios: readonly CambioImpuesto[],
): Reaccion & { dinero: number } {
  const { impuestos } = presupuesto;
  const bases = basesDeIngresos(economia);
  const pib = pibNominal(economia);
  const total = { rechazo: 0, agrado: 0, agujero: 0, dinero: 0 };
  for (const cambio of cambios) {
    const k = cambio.impuesto;
    const tiene = Boolean(impuestos.activos[k]);
    const valor = cambio.tipo === 'quitarImpuesto' ? null : cambio.valor;
    const recauda = tiene ? recaudacionCon(k, valorDelImpuesto(impuestos, k), impuestos, bases) : 0;
    const dinero = recaudacionCon(k, valor, impuestos, bases) - recauda;
    const antes = tiene ? tipoMedio(k, impuestos, impuestos.desigualdad) : 0;
    const despues =
      valor === null ? 0 : tipoMedio(k, conImpuesto(impuestos, k, valor), impuestos.desigualdad);
    const relativo = (despues - antes) / Math.max(antes, picoDe(impuestos, k) / 4);
    // (Más allá del máximo que recauda, subirlo quita dinero, pero quien lo paga lo nota igual.)
    const paga =
      relativo >= 0 ? Math.max(dinero, recauda * Math.min(1, relativo)) : Math.min(0, dinero);
    const reaccion = reaccionA(paga, relativo, votoDe(k), pib);
    total.dinero += dinero;
    total.rechazo += reaccion.rechazo;
    total.agrado += reaccion.agrado;
    total.agujero += reaccion.agujero;
  }
  return total;
}

/** Cuántos votarían a favor, y por qué. */
function apoyoA(
  estado: Pick<EstadoPais, 'popularidad' | 'gabinete' | 'reuniones' | 'secretos'>,
  camara: Camara,
  cuentas: { deficit: number; pib: number },
  reaccion: Reaccion & { dinero: number },
  propios: PrevisionVoto['factores'] = [],
): Pick<PrevisionVoto, 'factores' | 'apoyo'> {
  const pasado = Math.max(0, cuentas.deficit - config.deficit);
  // (Una subida que apenas da dinero no arregla las cuentas.)
  const ayuda = entre(reaccion.dinero / Math.max(1, cuentas.pib) / config.necesidadEntera, 0, 1);
  const factores: PrevisionVoto['factores'] = [
    { factor: 'base', valor: config.base },
    { factor: 'mayoria', valor: camara.mayoria },
    {
      factor: 'popularidad',
      valor: config.porPopularidad * (estado.popularidad - config.popularidadNeutra),
    },
    {
      factor: 'cuentas',
      valor:
        ayuda * Math.min(config.necesidadMaxima, config.necesidad * pasado) -
        config.porAgujero *
          reaccion.agujero *
          Math.min(config.agujeroMaximo, pasado / config.deficit),
    },
    { factor: 'subidas', valor: -reaccion.rechazo },
    { factor: 'bajadas', valor: Math.min(config.bajadaMaxima, reaccion.agrado) },
    // (Quiénes forman el Gobierno y lo unidos que están: tarea f29-t1.)
    { factor: 'gobierno', valor: estado.gabinete ? votosDelGobierno(estado.gabinete) : 0 },
    // (Lo que piensa la oposición: tarea f34-t1.)
    { factor: 'oposicion', valor: estado.reuniones?.votos?.oposicion ?? 0 },
    { factor: 'acuerdos', valor: estado.reuniones?.votos?.acuerdos ?? 0 },
    // (Y lo que se sabe de ella, si se la vigila: Fase 60.)
    { factor: 'vigilada', valor: votosPorVigilar(estado) },
    { factor: 'cansancio', valor: -camara.cansancio },
    ...propios,
  ];
  const [minimo, maximo] = config.limites as [number, number];
  return {
    factores: factores.filter(({ valor }) => Math.abs(valor) >= 0.0005),
    apoyo: entre(
      factores.reduce((total, { valor }) => total + valor, 0),
      minimo,
      maximo,
    ),
  };
}

function escanosPrevistos(
  apoyo: number,
  escanos: number,
): Pick<PrevisionVoto, 'aFavor' | 'enContra' | 'dudan' | 'probabilidad'> {
  const aFavor = Math.max(0, Math.round((apoyo - config.margen) * escanos));
  const enContra = Math.max(0, Math.round((1 - apoyo - config.margen) * escanos));
  const dudan = Math.max(0, escanos - aFavor - enContra);
  return {
    aFavor,
    enContra,
    dudan,
    // (Como deciden los que dudan: ver contarVotos.)
    probabilidad: entre(
      0.5 + (aFavor - enContra) / Math.max(1, 2 * (1 - config.seAbstienen) * dudan),
      0,
      1,
    ),
  };
}

const puntosDe = (reaccion: Reaccion, decreto: boolean): { siSale: number; siSePierde: number } => {
  const p = config.popularidad;
  const redondo = (n: number): number => Math.round(n * 10) / 10 || 0;
  return {
    siSale: redondo(
      Math.min(p.bajadaMaxima, p.bajada * reaccion.agrado) -
        Math.min(p.maximo, p.subida * reaccion.rechazo * (decreto ? p.decreto : 1)),
    ),
    siSePierde: decreto
      ? 0
      : redondo(-Math.min(p.derrotaMaxima, p.derrota + p.derrotaPorSubida * reaccion.rechazo)),
  };
};

type PaisQueVota = Pick<
  EstadoPais,
  'popularidad' | 'economia' | 'presupuesto' | 'camara' | 'gabinete' | 'reuniones'
>;

/** Lo que pasaría si se votaran hoy estos cambios. Null si el país no tiene con qué. */
export function preverVotacion(
  estado: PaisQueVota,
  cambios: readonly CambioPresupuesto[],
  /** Lo que suma la campaña que se ha hecho para explicarlos. */
  campana = 0,
): PrevisionVoto | null {
  const { economia, presupuesto, camara } = estado;
  if (!economia || !presupuesto || !camara) return null;
  const validos = cambiosValidos(cambios, presupuesto.impuestos);
  const reaccion = reaccionALosCambios(presupuesto, economia, validos);
  const pib = pibNominal(economia);
  const deficit = pib > 0 ? -saldo(presupuesto) / pib : 0;
  const propios = campana ? [{ factor: 'campana' as const, valor: campana }] : [];
  const { factores, apoyo } = apoyoA(estado, camara, { deficit, pib }, reaccion, propios);
  return {
    factores,
    apoyo,
    ...escanosPrevistos(apoyo, camara.escanos),
    dinero: reaccion.dinero,
    ...puntosDe(reaccion, !camara.vota),
  };
}

/**
 * Lo mismo para una ley que no es de impuestos (tarea f26-t2): `propios`, lo que suma o resta ella;
 * `siSale`, los puntos de popularidad si se aprueba.
 */
export function preverLey(
  estado: PaisQueVota,
  propios: PrevisionVoto['factores'],
  siSale: number,
): PrevisionVoto | null {
  const { camara } = estado;
  if (!camara) return null;
  const nada = { rechazo: 0, agrado: 0, agujero: 0, dinero: 0 };
  const { factores, apoyo } = apoyoA(estado, camara, { deficit: 0, pib: 0 }, nada, propios);
  return {
    factores,
    apoyo,
    ...escanosPrevistos(apoyo, camara.escanos),
    dinero: 0,
    siSale,
    siSePierde: camara.vota ? -config.popularidad.derrota : 0,
  };
}

/** Los que dudan se deciden, casi todos según el ambiente del día; algunos se abstienen. */
export function contarVotos(
  prevision: Pick<PrevisionVoto, 'aFavor' | 'enContra' | 'dudan'>,
  azar: Azar,
): Pick<Votacion, 'aFavor' | 'enContra' | 'abstenciones' | 'aprobada'> {
  let { aFavor, enContra } = prevision;
  let abstenciones = 0;
  const ambiente = azar.siguiente() * (1 - config.seAbstienen);
  for (let i = 0; i < prevision.dudan; i++) {
    const suerte = azar.siguiente();
    if (suerte < ambiente) aFavor++;
    else if (suerte < 1 - config.seAbstienen) enContra++;
    else abstenciones++;
  }
  return { aFavor, enContra, abstenciones, aprobada: aFavor > enContra };
}

/** Lo que la cámara recordará de una subida o de una derrota. */
export function recordar(camara: Camara, rechazo: number, aprobada: boolean): void {
  camara.cansancio = Math.min(
    config.cansancioMaximo,
    camara.cansancio + (aprobada ? config.cansancioSubida * rechazo : config.cansancioDerrota),
  );
}

/** Pasa un mes: la cámara va olvidando. */
export function olvidar(camara: Camara): void {
  camara.cansancio *= 1 - config.olvidoAlMes;
  if (camara.cansancio < 0.0005) camara.cansancio = 0;
}

/**
 * Se votan los cambios del jugador (o se aprueban por decreto): si sale que sí, quedan ordenados y cada
 * uno valdrá cuando le toque; si no, no se aplican. Queda anotado en su historial, con los votos. Antes
 * pasan un tiempo en trámite: `registrarImpuestos`, en medidas.ts.
 */
export function votarImpuestos(
  partida: Partida,
  cambios: readonly CambioPresupuesto[],
  azar: Azar,
  { fecha = partida.fecha, campana = 0 }: { fecha?: string; campana?: number } = {},
): Acontecimiento | null {
  const pais = partida.jugador.paisId;
  const estado = partida.paises[pais];
  if (!estado?.presupuesto || !estado.economia || !estado.camara) return null;
  const validos = cambiosValidos(cambios, estado.presupuesto.impuestos);
  if (validos.length === 0) return null;
  const { camara } = estado;
  const prevision = preverVotacion(estado, validos, campana)!;
  const decreto = !camara.vota;
  const votos = decreto
    ? { aFavor: 0, enContra: 0, abstenciones: 0, aprobada: true }
    : contarVotos(prevision, azar);
  const { rechazo } = reaccionALosCambios(estado.presupuesto, estado.economia, validos);
  recordar(camara, rechazo, votos.aprobada);
  if (votos.aprobada) {
    partida.cambiosPresupuesto = [
      ...(partida.cambiosPresupuesto ?? []),
      ...structuredClone(validos),
    ];
  }
  return anotarDecision(
    partida,
    pais,
    decreto ? 'impuestosDecreto' : votos.aprobada ? 'impuestosAprobados' : 'impuestosRechazados',
    {
      fecha,
      popularidad: votos.aprobada ? prevision.siSale : prevision.siSePierde,
      votacion: {
        escanos: camara.escanos,
        ...votos,
        ...(decreto ? { decreto } : {}),
        cambios: structuredClone(validos),
        dinero: Math.round(prevision.dinero),
      },
    },
  );
}

/** Lo que pasa con la subida de impuestos de un gobierno de la IA. */
export interface VotoIa {
  votacion: Votacion;
  popularidad: number;
}

/**
 * La subida de un gobierno de la IA, que recauda `dinero` más al año: `cambios`, si es un impuesto
 * concreto (sin ellos, una subida general). En un régimen sin votación siempre sale.
 */
export function votarSubidaIa(
  estado: PaisQueVota,
  dinero: number,
  cambios: readonly CambioImpuesto[],
  azar: Azar,
): VotoIa {
  const { camara } = estado;
  const economia = estado.economia!;
  const presupuesto = estado.presupuesto!;
  const pib = pibNominal(economia);
  const reaccion =
    cambios.length > 0
      ? reaccionALosCambios(presupuesto, economia, cambios)
      : { ...reaccionA(dinero, config.porRuido, 1, pib), dinero };
  const decreto = !camara?.vota;
  const { siSale, siSePierde } = puntosDe(reaccion, decreto);
  let votos = { aFavor: 0, enContra: 0, abstenciones: 0, aprobada: true };
  if (camara && !decreto) {
    const deficit = pib > 0 ? -saldo(presupuesto) / pib : 0;
    const { apoyo } = apoyoA(estado, camara, { deficit, pib }, reaccion);
    votos = contarVotos(escanosPrevistos(apoyo, camara.escanos), azar);
  }
  if (camara) recordar(camara, reaccion.rechazo, votos.aprobada);
  return {
    votacion: {
      escanos: camara?.escanos ?? 0,
      ...votos,
      ...(decreto ? { decreto } : {}),
      cambios: [...cambios],
      dinero: Math.round(dinero),
    },
    popularidad: votos.aprobada ? siSale : siSePierde,
  };
}

/**
 * El impuesto nuevo que propone un gobierno prudente de la IA con déficit, en lugar de subirlos
 * todos: uno que pueda crear y no pague todo el mundo. Null si este año no propone ninguno.
 */
export function impuestoNuevoDeLaIa(
  impuestos: ImpuestosPais,
  deficit: number,
  azar: Azar,
): CambioImpuesto | null {
  const { crear, deficitCrear, votoMaximo } = config.ia;
  if (deficit < deficitCrear || !azar.probabilidad(crear)) return null;
  const posibles = IMPUESTOS.filter(
    (k) =>
      !impuestos.activos[k] &&
      !DECIDIDOS_APARTE.has(k) &&
      sePuedeCrear(impuestos, k) &&
      typeof valorDelImpuesto(impuestos, k) === 'number' &&
      votoDe(k) <= votoMaximo,
  );
  if (posibles.length === 0) return null;
  const impuesto = azar.elegir(posibles);
  return { tipo: 'crearImpuesto', impuesto, valor: propuestaDe(impuesto) };
}
