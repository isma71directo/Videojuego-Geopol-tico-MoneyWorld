/**
 * Las reuniones del Gobierno del jugador con los personajes que tienen poder (Fase 34; decisiones del
 * jugador, 23/12/2026):
 *
 * - Una conversación corta por turnos cambia la actitud del personaje (conversacion.ts).
 * - Después, en la mesa, se pide algo a cambio de dinero, una promesa o una amenaza (negociacion.ts).
 *   Puede aceptar, decir que no o hacer una contraoferta; a la tercera, se levanta.
 * - Lo que se firma, se promete o se amenaza cuenta después y se recuerda (acuerdos.ts).
 *
 * Aquí está lo que se guarda, las órdenes del jugador y lo que pasa cada mes. Motor puro, sin interfaz;
 * parámetros en src/sim/config/reuniones.json.
 */
import { cambiarPopularidad, conDatos, type TipoAcontecimiento } from './acontecimientos';
import {
  cambiarPalabra,
  cumplirAmenaza,
  dejarRecuerdo,
  firmar,
  mesDeAcuerdos,
  type Acuerdo,
} from './acuerdos';
import { mesDeAgenda, rechazarSolicitud, type Solicitud } from './agenda-reuniones';
import type { Azar } from './azar';
import {
  cancelarCita,
  citar,
  citasPendientes,
  impedimentoFecha,
  impedimentoReunion,
  moverCita,
  olvidarCitas,
  type Cita,
} from './citas';
import config from './config/reuniones.json';
import { elegirTemas, preverTono, TURNOS, type Dicho, type Tema } from './conversacion';
import { anularFirma, celebrarFirma, programarFirma, seFirmaDespues, type Firma } from './firmas';
import type { Sistema } from './motor';
import {
  contraoferta,
  preverPropuesta,
  propuestaValida,
  type EfectosDuraderos,
  type Propuesta,
} from './negociacion';
import type { Partida } from './partida';
import {
  DEL_PAIS,
  influenciaDe,
  opinionDe,
  personajeDe,
  recordarle,
  referenciaDe,
  TONOS,
  type DelPais,
  type IdPersonaje,
  type Influencia,
  type Personaje,
  type Recuerdo,
  type Referencia2010,
  type Tono,
} from './personajes';
import type { Ministerio } from './presupuesto';
import type { Promesa } from './promesas';

const { mesa: M, conversacion: C, palabra: P } = config;

/** Cómo ha acabado una reunión. */
export type FinReunion = 'acuerdo' | 'gesto' | 'sinAcuerdo' | 'levantada';

/** Una reunión en marcha. */
export interface Reunion {
  con: IdPersonaje;
  semilla: number;
  fecha: string;
  temas: Tema[];
  dichos: Dicho[];
  /** Lo que se ha ganado o perdido con él en la conversación y en la mesa. */
  actitud: number;
  /** Las veces que aún se le puede proponer algo. */
  rondas: number;
  /** Se ha pasado a la mesa (o se ha acabado de hablar). */
  enLaMesa: boolean;
  /** Lo último que se propuso, y lo que pide él para aceptar. */
  ultima?: Propuesta;
  contra?: Propuesta;
  /** Se le ha amenazado: si no hay acuerdo, hay que cumplirlo o retirarlo. */
  amenazado?: true;
  fin?: FinReunion;
  /** La pidió él, con lo que propone (está en «contra» hasta que se propone otra cosa). */
  pedida?: true;
  /** Lo firmado (el identificador del hecho), o el día en que se firmará. */
  acuerdo?: string;
  firma?: string;
}

/** Lo que se sabe de las reuniones del Gobierno del jugador. */
export interface Reuniones {
  /** Cómo estaba el país al empezar. */
  en2010: Referencia2010;
  /** Lo que vale la palabra del Gobierno, de 0 a 100. */
  palabra: number;
  /** Lo que recuerda cada personaje del Gobierno. */
  recuerdos: Record<string, Recuerdo[]>;
  promesas?: Promesa[];
  acuerdos?: Acuerdo[];
  /** La última vez que se habló con cada uno. */
  ultimas?: Record<string, string>;
  mesa?: Reunion;
  /** Las citas de la agenda, pasadas y por celebrar (tarea f34-a1). */
  citas?: Cita[];
  /** Los acuerdos comerciales que esperan su firma (tarea f34-a3). */
  firmas?: Firma[];
  /** Quien pide hablar y cuándo pidió hablar cada uno (tarea f34-t3). */
  solicitud?: Solicitud;
  pedidas?: Record<string, string>;
  // Lo que cambia hoy por todo ello (se calcula cada mes y con cada decisión):
  /** Cuántas veces más o menos frecuentes son algunos sucesos. */
  sucesos?: Partial<Record<TipoAcontecimiento, number>>;
  /** Los votos que suman o quitan (tanto por uno de los diputados). */
  votos?: { oposicion: number; acuerdos: number };
  /** Cuánto molestan los recortes (veces lo normal). */
  recortes?: number;
  /** Los que entran sin permiso, de menos (tanto por uno), y los trabajadores que envían otros países al año. */
  irregulares?: number;
  trabajadores?: number;
}

/** Prepara las reuniones del jugador (en una partida nueva o en una guardada sin ellas). */
export function ponerReuniones(partida: Partida): void {
  const estado = partida.paises[partida.jugador.paisId];
  if (!conDatos(estado)) return;
  // (El cupo de días al mes, que hubo hasta la v0.35.0.)
  delete (estado.reuniones as { agenda?: unknown } | undefined)?.agenda;
  if (estado.reuniones) return;
  estado.reuniones = { en2010: referenciaDe(estado), palabra: P.inicial, recuerdos: {} };
  estado.reuniones.en2010.opiniones = Object.fromEntries(
    DEL_PAIS.map((quien) => [quien, opinionDe(partida, personajeDe(partida, quien)!)]),
  );
  ponerAlDia(partida);
}

/** Lo que hace hoy por su cuenta uno de los del país. */
export function loQueInfluye(partida: Partida, quien: DelPais): Influencia {
  const personaje = personajeDe(partida, quien);
  if (!personaje) return {};
  const opinion = opinionDe(partida, personaje);
  const { reuniones, laboral } = partida.paises[partida.jugador.paisId]!;
  const { opiniones } = reuniones!.en2010;
  const fuerza =
    quien === 'sindicatos' && laboral ? laboral.sindical / Math.max(1, laboral.base.sindical) : 1;
  return influenciaDe(quien, opinion, opiniones?.[quien] ?? opinion, Math.min(2, fuerza));
}

/** Los acuerdos, las represalias y las amenazas que siguen contando. */
export const enVigor = (reuniones: Reuniones | undefined, fecha: string): Acuerdo[] =>
  (reuniones?.acuerdos ?? []).filter((a) => a.hasta > fecha);

/** Vuelve a calcular lo que cambian los personajes, por su cuenta y por lo acordado. */
export function ponerAlDia(partida: Partida): void {
  const estado = partida.paises[partida.jugador.paisId];
  const reuniones = estado?.reuniones;
  if (!reuniones || !conDatos(estado)) return;
  const sucesos: NonNullable<Reuniones['sucesos']> = {};
  const votos = { oposicion: 0, acuerdos: 0 };
  const servicios: Partial<Record<Ministerio, number>> = {};
  let recortes = 1;
  let entran = 1;
  let trabajadores = 0;
  const frecuencia = (cambios: EfectosDuraderos['sucesos']): void => {
    for (const [tipo, factor] of Object.entries(cambios ?? {}) as [TipoAcontecimiento, number][]) {
      sucesos[tipo] = Math.min(4, Math.max(0.1, (sucesos[tipo] ?? 1) * factor));
    }
  };
  for (const quien of DEL_PAIS) {
    const influye = loQueInfluye(partida, quien);
    frecuencia(influye.sucesos);
    votos.oposicion += influye.votos ?? 0;
  }
  for (const { efectos: e } of enVigor(reuniones, partida.fecha)) {
    frecuencia(e.sucesos);
    votos.acuerdos += e.votos ?? 0;
    recortes *= e.recortes ?? 1;
    entran *= 1 - (e.irregulares ?? 0);
    trabajadores += e.trabajadores ?? 0;
    for (const [m, puntos] of Object.entries(e.servicios ?? {}) as [Ministerio, number][]) {
      servicios[m] = (servicios[m] ?? 0) + puntos;
    }
  }
  reuniones.sucesos = sucesos;
  reuniones.votos = votos;
  if (recortes !== 1) reuniones.recortes = recortes;
  else delete reuniones.recortes;
  if (entran < 1) reuniones.irregulares = 1 - entran;
  else delete reuniones.irregulares;
  if (trabajadores > 0) reuniones.trabajadores = trabajadores;
  else delete reuniones.trabajadores;
  const suyos = estado.presupuesto.servicios;
  if (!suyos) return;
  if (Object.keys(servicios).length > 0) suyos.acuerdos = servicios;
  else delete suyos.acuerdos;
}

// ── La reunión ──

export type AccionReunion =
  /** Convocar a alguien: ahora mismo o, con `fecha`, otro día. */
  | { tipo: 'convocar'; con: IdPersonaje; fecha?: string }
  /** Cambiar de día o cancelar una cita de la agenda. */
  | { tipo: 'mover'; cita: string; fecha: string }
  /** Echarse atrás en un acuerdo que aún no se ha firmado. */
  | { tipo: 'anularFirma'; firma: string }
  | { tipo: 'cancelar'; cita: string }
  /** Decir que no a quien ha pedido una. */
  | { tipo: 'rechazar' }
  /** Contestar al tema que ha sacado. */
  | { tipo: 'hablar'; tono: Tono }
  /** Dejar de hablar y pasar a la mesa. */
  | { tipo: 'sentarse' }
  | { tipo: 'proponer'; propuesta: Propuesta }
  /** Aceptar lo que pide él. */
  | { tipo: 'aceptar' }
  /** Sin acuerdo y con una amenaza hecha: cumplirla o retirarla. */
  | { tipo: 'amenaza'; cumplir: boolean }
  | { tipo: 'terminar' };

const reunionesDe = (partida: Partida): Reuniones | undefined =>
  partida.paises[partida.jugador.paisId]?.reuniones;

/** Con quién se está reunido. */
export function reunidoCon(partida: Partida): Personaje | null {
  const mesa = reunionesDe(partida)?.mesa;
  const personaje = mesa ? personajeDe(partida, mesa.con) : null;
  return personaje?.semilla === mesa?.semilla ? personaje : null;
}

/** ¿Queda por decidir qué se hace con la amenaza? */
export const amenazaPendiente = (mesa: Reunion | undefined): boolean =>
  Boolean(mesa?.amenazado && mesa.fin && mesa.fin !== 'acuerdo');

function empezar(partida: Partida, personaje: Personaje, cita: Cita, azar: Azar): void {
  const reuniones = reunionesDe(partida)!;
  cita.hecha = true;
  // (Quien ocupa ahora el cargo no tiene por qué proponer lo mismo.)
  const suya = cita.semilla === personaje.semilla ? cita.pedida : undefined;
  const temas = elegirTemas(partida, personaje, azar);
  reuniones.mesa = {
    con: personaje.id,
    semilla: personaje.semilla,
    fecha: partida.fecha,
    // (Quien la ha pedido empieza por lo que le preocupa.)
    temas: suya
      ? [suya.tema, ...temas.filter(({ asunto }) => asunto !== suya.tema.asunto)].slice(0, TURNOS)
      : temas,
    dichos: [],
    actitud: suya ? config.agenda.actitud : 0,
    rondas: M.rondas,
    enLaMesa: false,
    ...(suya ? { pedida: true, contra: suya.propuesta } : {}),
  };
}

/**
 * Llega el día de una cita: empieza la reunión con quien ocupe ahora el cargo. Null si ya no se puede
 * (nadie lo ocupa): la cita se quita.
 */
export function celebrarCita(partida: Partida, id: string, azar: Azar): Personaje | null {
  const reuniones = reunionesDe(partida);
  const cita = citasPendientes(partida).find((x) => x.id === id);
  if (!reuniones || !cita) return null;
  const personaje = personajeDe(partida, cita.con);
  if (!personaje) {
    reuniones.citas = reuniones.citas!.filter((x) => x !== cita);
    return null;
  }
  if (reuniones.mesa) terminar(partida, reuniones.mesa);
  empezar(partida, personaje, cita, azar);
  return personaje;
}

/** Llega el día de una firma: lo acordado empieza a contar, si se firma. */
export function elDiaDeLaFirma(partida: Partida, id: string, azar: Azar): void {
  if (celebrarFirma(partida, id, azar)) ponerAlDia(partida);
}

/** Lo que cambia su actitud. */
function mover(mesa: Reunion, puntos: number): void {
  mesa.actitud = Math.min(C.actitudMaxima, Math.max(-C.actitudMaxima, mesa.actitud + puntos));
}

function hablar(partida: Partida, mesa: Reunion, personaje: Personaje, tono: Tono, azar: Azar) {
  const tema = mesa.temas[mesa.dichos.length];
  if (!tema || mesa.enLaMesa || !TONOS.includes(tono)) return false;
  const p = preverTono(partida, personaje, tema, tono, mesa.dichos);
  const bien = azar.probabilidad(p.probabilidad);
  const puntos = bien ? p.gana : p.pierde;
  mover(mesa, puntos);
  mesa.dichos.push({ tema, tono, bien, puntos, frase: azar.entero(0, 5) });
  if (mesa.dichos.length >= Math.min(TURNOS, mesa.temas.length)) mesa.enLaMesa = true;
  return true;
}

/** Acaba la reunión sin acuerdo. */
function sinAcuerdo(partida: Partida, mesa: Reunion, fin: FinReunion): void {
  mesa.fin = fin;
  delete mesa.contra;
  if (mesa.ultima) dejarRecuerdo(partida, mesa.con, 'sinAcuerdo');
}

function cerrarTrato(
  partida: Partida,
  mesa: Reunion,
  personaje: Personaje,
  propuesta: Propuesta,
  azar: Azar,
): void {
  mesa.ultima = propuesta;
  delete mesa.contra;
  // (Un acuerdo comercial se firma unas semanas después; lo demás, en el momento.)
  if (seFirmaDespues(propuesta.pide))
    mesa.firma = programarFirma(partida, personaje, propuesta).dia;
  else mesa.acuerdo = firmar(partida, personaje, propuesta, azar).id;
  mesa.fin = propuesta.pide ? 'acuerdo' : 'gesto';
  ponerAlDia(partida);
}

function proponer(
  partida: Partida,
  mesa: Reunion,
  personaje: Personaje,
  pedida: Propuesta,
  azar: Azar,
): boolean {
  if (mesa.rondas <= 0) return false;
  const propuesta = propuestaValida(partida, personaje, pedida);
  if (!propuesta) return false;
  mesa.enLaMesa = true;
  const { probabilidad } = preverPropuesta(partida, personaje, propuesta, mesa.actitud);
  const suerte = azar.siguiente();
  if (propuesta.amenaza) mesa.amenazado = true;
  if (suerte < probabilidad) {
    cerrarTrato(partida, mesa, personaje, propuesta, azar);
    return true;
  }
  mesa.ultima = propuesta;
  mesa.rondas -= 1;
  // (Si le ha faltado poco, dice lo que quiere; si no, se cierra más.)
  const contra =
    suerte < probabilidad + M.contra
      ? contraoferta(partida, personaje, propuesta, mesa.actitud)
      : null;
  if (contra) mesa.contra = contra;
  else {
    delete mesa.contra;
    mover(mesa, M.rechazo);
    if (mesa.rondas <= 0) sinAcuerdo(partida, mesa, 'levantada');
  }
  return true;
}

/** Se levantan: queda un recuerdo de cómo ha ido la conversación. */
function terminar(partida: Partida, mesa: Reunion): void {
  const reuniones = reunionesDe(partida)!;
  if (!mesa.fin) sinAcuerdo(partida, mesa, 'sinAcuerdo');
  // (Una amenaza que ni se cumple ni se retira es un farol.)
  if (amenazaPendiente(mesa)) retirarAmenaza(partida, mesa);
  const puntos = Math.round(mesa.actitud * C.recuerda * 10) / 10;
  recordarle(
    partida.paises[partida.jugador.paisId]!,
    mesa.con,
    { tipo: 'conversacion', puntos, meses: C.mesesRecuerdo },
    partida.fecha,
  );
  reuniones.ultimas = { ...reuniones.ultimas, [mesa.con]: partida.fecha };
  delete reuniones.mesa;
  ponerAlDia(partida);
}

function retirarAmenaza(partida: Partida, mesa: Reunion): void {
  delete mesa.amenazado;
  dejarRecuerdo(partida, mesa.con, 'amenaza', 0.5);
  cambiarPalabra(partida, P.farol);
}

/** Lo que decide el jugador en una reunión. Dice si se ha podido. */
export function decidirReunion(partida: Partida, accion: AccionReunion, azar: Azar): boolean {
  ponerReuniones(partida);
  const reuniones = reunionesDe(partida);
  if (!reuniones) return false;
  if (accion.tipo === 'convocar') {
    const personaje = personajeDe(partida, accion.con);
    const dia = accion.fecha ?? partida.fecha;
    if (!personaje || impedimentoReunion(partida, personaje)) return false;
    if (impedimentoFecha(partida, personaje, dia)) return false;
    const cita = citar(partida, personaje, dia);
    // (La de hoy empieza ahora mismo.)
    if (dia === partida.fecha) empezar(partida, personaje, cita, azar);
    return true;
  }
  if (accion.tipo === 'rechazar') return rechazarSolicitud(partida);
  if (accion.tipo === 'cancelar') return cancelarCita(partida, accion.cita);
  if (accion.tipo === 'anularFirma') return anularFirma(partida, accion.firma);
  if (accion.tipo === 'mover') return moverCita(partida, accion.cita, accion.fecha);
  const { mesa } = reuniones;
  if (!mesa) return false;
  const personaje = reunidoCon(partida);
  if (accion.tipo === 'terminar' || !personaje) {
    terminar(partida, mesa);
    return true;
  }
  if (accion.tipo === 'amenaza') {
    if (!amenazaPendiente(mesa)) return false;
    if (accion.cumplir) {
      delete mesa.amenazado;
      cumplirAmenaza(partida, personaje);
      ponerAlDia(partida);
    } else retirarAmenaza(partida, mesa);
    return true;
  }
  if (mesa.fin) return false;
  switch (accion.tipo) {
    case 'hablar':
      return hablar(partida, mesa, personaje, accion.tono, azar);
    case 'sentarse':
      if (mesa.enLaMesa) return false;
      mesa.enLaMesa = true;
      return true;
    case 'proponer':
      return proponer(partida, mesa, personaje, accion.propuesta, azar);
    case 'aceptar': {
      const contra = mesa.contra && propuestaValida(partida, personaje, mesa.contra);
      if (!contra) return false;
      cerrarTrato(partida, mesa, personaje, contra, azar);
      return true;
    }
  }
}

// ── Mes a mes ──

/** Cada mes: se mira lo prometido y lo acordado, y cada uno hace lo suyo. */
export const sistemaReuniones: Sistema = (pasos, partida, azar) => {
  const estado = partida.paises[partida.jugador.paisId];
  for (const { ritmo, fecha } of pasos) {
    if (!conDatos(estado)) continue;
    // (Una reunión no dura más que el día en que se empieza.)
    const mesa = estado.reuniones?.mesa;
    if (mesa && mesa.fecha < fecha) terminar(partida, mesa);
    if (ritmo !== 'mensual') continue;
    ponerReuniones(partida);
    mesDeAcuerdos(partida, fecha);
    olvidarCitas(partida, fecha);
    mesDeAgenda(partida, fecha, azar);
    ponerAlDia(partida);
    for (const quien of DEL_PAIS) {
      const { alMes } = loQueInfluye(partida, quien);
      if (alMes) cambiarPopularidad(estado, quien, alMes);
    }
  }
};
