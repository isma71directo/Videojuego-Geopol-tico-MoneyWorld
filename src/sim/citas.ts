/**
 * Las citas de la agenda (tarea f34-a1; decisión del jugador, 24/12/2026: se puede programar una reunión
 * en cualquier día, como en Power & Revolution):
 *
 * - Cada reunión ocupa sus días en el calendario, y no puede haber dos a la vez. La de un líder extranjero
 *   ocupa más y necesita unos días de antelación.
 * - El día de la cita la partida se para y la reunión empieza.
 * - Se puede cambiar de día o cancelar; con poca antelación, a la otra parte le sienta mal.
 *
 * Motor puro, sin interfaz; parámetros en «agenda», en src/sim/config/reuniones.json.
 */
import type { PaisConDatos } from './acontecimientos';
import { solicitudDe, type Solicitud } from './agenda-reuniones';
import config from './config/reuniones.json';
import { sumarDias, sumarMeses } from './efectos';
import type { Partida } from './partida';
import {
  personajeDe,
  recordarle,
  type ClasePersonaje,
  type IdPersonaje,
  type Personaje,
} from './personajes';
import type { Reuniones } from './reuniones';
import { programar } from './sucesos';
import { viajesDe } from './viajes';

const A = config.agenda;

/** Una reunión con día: por celebrar o, si está `hecha`, ya empezada. */
export interface Cita {
  id: string;
  con: IdPersonaje;
  semilla: number;
  /** El primer día y cuántos ocupa. */
  desde: string;
  dias: number;
  /** Si la pidió la otra parte, con lo que propone. */
  pedida?: Pick<Solicitud, 'tema' | 'propuesta'>;
  hecha?: true;
}

const reunionesDe = (partida: Partida): Reuniones | undefined =>
  partida.paises[partida.jugador.paisId]?.reuniones;
const citasDe = (partida: Partida): readonly Cita[] => reunionesDe(partida)?.citas ?? [];
const porClase = (de: Partial<Record<ClasePersonaje, number>> & { otros: number }, p: Personaje) =>
  de[p.clase] ?? de.otros;

/** El primer día después de una cita. */
export const finDe = ({ desde, dias }: Pick<Cita, 'desde' | 'dias'>): string =>
  sumarDias(desde, dias);
const diasHasta = (desde: string, hasta: string): number =>
  Math.round((Date.parse(hasta) - Date.parse(desde)) / 86_400_000);

/** Las citas que quedan por celebrar, por orden. */
export const citasPendientes = (partida: Partida): Cita[] =>
  citasDe(partida)
    .filter((cita) => !cita.hecha)
    .sort((a, b) => a.desde.localeCompare(b.desde));

/** La cita que hay con alguien, si queda por celebrar. */
export const citaCon = (partida: Partida, id: IdPersonaje): Cita | null =>
  citasPendientes(partida).find(({ con }) => con === id) ?? null;

/** La cita que ocupa un día. */
export const citaEn = (partida: Partida, fecha: string): Cita | null =>
  citasDe(partida).find((cita) => cita.desde <= fecha && fecha < finDe(cita)) ?? null;

/** Los días que ocupa una reunión: uno menos si la ha pedido la otra parte (viene a la capital). */
export function diasDe(partida: Partida, personaje: Personaje): number {
  const suya = solicitudDe(partida)?.con === personaje.id || citaCon(partida, personaje.id)?.pedida;
  return Math.max(1, porClase(A.ocupa, personaje) - (suya ? 1 : 0));
}

/** Los días de antelación que necesita. */
export const antelacionDe = (personaje: Personaje): number => porClase(A.antelacion, personaje);

export type ImpedimentoFecha = 'pasado' | 'antelacion' | 'lejos' | 'yaVisto' | 'ocupado';

/** Por qué no se puede empezar una reunión un día, o null si se puede (`mueve`: la cita que se cambia). */
export function impedimentoFecha(
  partida: Partida,
  personaje: Personaje,
  fecha: string,
  mueve?: string,
): ImpedimentoFecha | null {
  const { fecha: hoy } = partida;
  if (fecha < hoy) return 'pasado';
  if (fecha < sumarDias(hoy, antelacionDe(personaje))) return 'antelacion';
  if (fecha > sumarDias(hoy, A.maximo)) return 'lejos';
  const mes = fecha.slice(0, 7);
  const otras = citasDe(partida).filter(({ id }) => id !== mueve);
  if (
    reunionesDe(partida)?.ultimas?.[personaje.id]?.startsWith(mes) ||
    otras.some(({ con, desde }) => con === personaje.id && desde.startsWith(mes))
  ) {
    return 'yaVisto';
  }
  const fin = sumarDias(fecha, diasDe(partida, personaje));
  // (Las visitas oficiales y las cumbres también ocupan sus días.)
  return [...otras, ...viajesDe(partida)].some((x) => x.desde < fin && fecha < finDe(x))
    ? 'ocupado'
    : null;
}

/** El primer día en el que se puede. */
export function primerDia(partida: Partida, personaje: Personaje, mueve?: string): string | null {
  for (let i = antelacionDe(personaje); i <= A.maximo; i++) {
    const fecha = sumarDias(partida.fecha, i);
    if (!impedimentoFecha(partida, personaje, fecha, mueve)) return fecha;
  }
  return null;
}

export type ImpedimentoReunion = 'enMarcha' | 'citado' | 'dias';

/** Por qué no se puede convocar a alguien, o null si hay algún día en el que se pueda. */
export function impedimentoReunion(
  partida: Partida,
  personaje: Personaje,
): ImpedimentoReunion | null {
  if (reunionesDe(partida)?.mesa) return 'enMarcha';
  if (citaCon(partida, personaje.id)) return 'citado';
  return primerDia(partida, personaje) ? null : 'dias';
}

const idDelSuceso = (cita: string): string => `aviso-${cita}`;
function quitarAviso(partida: Partida, cita: string): void {
  partida.agenda = partida.agenda.filter(({ id }) => id !== idDelSuceso(cita));
}
/** Lo que para la partida el día de la cita, a la hora de las reuniones. */
function ponerAviso(partida: Partida, { id, desde }: Cita): void {
  partida.agenda = programar(partida.agenda, {
    id: idDelSuceso(id),
    titulo: '',
    texto: '',
    fecha: desde,
    hora: A.hora,
    importante: true,
    origen: 'evento',
    cita: id,
  });
}

/** Apunta una reunión en un día (que se ha comprobado antes). Quien la pidió, queda atendido. */
export function citar(partida: Partida, personaje: Personaje, desde: string): Cita {
  const reuniones = reunionesDe(partida)!;
  const solicitud = solicitudDe(partida);
  const suya = solicitud?.con === personaje.id ? solicitud : null;
  const cita: Cita = {
    id: `cita-${personaje.id}-${desde}`,
    con: personaje.id,
    semilla: personaje.semilla,
    desde,
    dias: diasDe(partida, personaje),
    ...(suya ? { pedida: { tema: suya.tema, propuesta: suya.propuesta } } : {}),
  };
  if (suya) delete reuniones.solicitud;
  reuniones.citas = [...(reuniones.citas ?? []), cita];
  // (Una de hoy empieza ahora mismo: no hace falta avisar.)
  if (desde > partida.fecha) ponerAviso(partida, cita);
  return cita;
}

/** ¿Es tarde para cambiarla o cancelarla sin que siente mal? */
export const esTarde = (partida: Partida, { desde }: Pick<Cita, 'desde'>): boolean =>
  diasHasta(partida.fecha, desde) < A.cancelar.dias;

/** Lo que piensa la otra parte de que se cancele o se cambie una cita. */
export const molestiaPor = (
  partida: Partida,
  cita: Cita,
  que: 'cancelar' | 'mover',
): { puntos: number; meses: number } => A[que][esTarde(partida, cita) ? 'tarde' : 'pronto'];

function molestar(partida: Partida, cita: Cita, que: 'cancelar' | 'mover'): void {
  const molestia = molestiaPor(partida, cita, que);
  if (molestia.puntos === 0) return;
  if (personajeDe(partida, cita.con)?.semilla !== cita.semilla) return;
  const estado = partida.paises[partida.jugador.paisId] as PaisConDatos;
  const tipo = que === 'cancelar' ? 'cancelada' : 'aplazada';
  recordarle(estado, cita.con, { tipo, ...molestia }, partida.fecha);
}

export function cancelarCita(partida: Partida, id: string): boolean {
  const cita = citasPendientes(partida).find((x) => x.id === id);
  if (!cita) return false;
  const reuniones = reunionesDe(partida)!;
  reuniones.citas = reuniones.citas!.filter((x) => x !== cita);
  quitarAviso(partida, id);
  molestar(partida, cita, 'cancelar');
  return true;
}

export function moverCita(partida: Partida, id: string, fecha: string): boolean {
  const cita = citasPendientes(partida).find((x) => x.id === id);
  const personaje = cita && personajeDe(partida, cita.con);
  if (!cita || !personaje || fecha === cita.desde || fecha <= partida.fecha) return false;
  if (impedimentoFecha(partida, personaje, fecha, id)) return false;
  molestar(partida, cita, 'mover');
  quitarAviso(partida, id);
  cita.desde = fecha;
  ponerAviso(partida, cita);
  return true;
}

/** Olvida las citas de hace tiempo (para que el calendario enseñe los últimos meses y nada más). */
export function olvidarCitas(partida: Partida, fecha: string): void {
  const reuniones = reunionesDe(partida);
  if (!reuniones?.citas) return;
  const desde = sumarMeses(fecha, -A.recuerda);
  reuniones.citas = reuniones.citas.filter((cita) => finDe(cita) >= desde);
}
