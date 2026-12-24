/**
 * Las firmas de los acuerdos comerciales y migratorios (tarea f34-a3; petición del jugador, 24/12/2026: que la agenda
 * avise del día de la firma):
 *
 * - En la reunión se acuerda y, unas semanas después, se firma: hasta ese día no cuenta nada.
 * - Si para entonces la otra parte tiene bastante peor opinión del Gobierno (o ha llegado un líder que la
 *   tiene), no firma.
 * - Se puede anular antes: se recuerda, y la palabra del Gobierno vale menos.
 *
 * Motor puro, sin interfaz; parámetros en «firma», en src/sim/config/reuniones.json.
 */
import { avisar, type Acontecimiento, type PaisConDatos } from './acontecimientos';
import { cambiarPalabra, contar, firmar } from './acuerdos';
import type { Azar } from './azar';
import config from './config/reuniones.json';
import { diaHabil, sumarDias } from './efectos';
import { SE_FIRMAN, type Propuesta, type TipoPeticion } from './negociacion';
import type { Partida } from './partida';
import { opinionDe, personajeDe, recordarle, type IdPersonaje, type Personaje } from './personajes';
import type { Reuniones } from './reuniones';
import { programar } from './sucesos';

const F = config.firma;

/** Un acuerdo que espera su firma. */
export interface Firma {
  id: string;
  con: IdPersonaje;
  propuesta: Propuesta;
  /** Cuándo se acordó y cuándo se firma. */
  desde: string;
  dia: string;
  /** Lo que opinaba la otra parte al acordarlo. */
  opinion: number;
}

const reunionesDe = (partida: Partida): Reuniones | undefined =>
  partida.paises[partida.jugador.paisId]?.reuniones;

export const firmasDe = (partida: Partida): readonly Firma[] => reunionesDe(partida)?.firmas ?? [];

/** ¿Se firma otro día? */
export const seFirmaDespues = (pide: TipoPeticion | null): boolean =>
  pide !== null && SE_FIRMAN.has(pide);

const idDelSuceso = (firma: string): string => `aviso-${firma}`;

/** Apunta la firma de lo que se acaba de acordar. */
export function programarFirma(
  partida: Partida,
  personaje: Personaje,
  propuesta: Propuesta,
): Firma {
  const reuniones = reunionesDe(partida)!;
  const { fecha } = partida;
  const firma: Firma = {
    id: `firma-${personaje.id}-${fecha}`,
    con: personaje.id,
    propuesta: structuredClone(propuesta),
    desde: fecha,
    dia: diaHabil(sumarDias(fecha, F.dias)),
    opinion: opinionDe(partida, personaje),
  };
  reuniones.firmas = [...(reuniones.firmas ?? []), firma];
  partida.agenda = programar(partida.agenda, {
    id: idDelSuceso(firma.id),
    titulo: '',
    texto: '',
    fecha: firma.dia,
    hora: F.hora,
    importante: false,
    origen: 'evento',
    firma: firma.id,
  });
  return firma;
}

/** Lo que tiene que opinar para firmar. */
export const opinionParaFirmar = ({ opinion }: Pick<Firma, 'opinion'>): number =>
  Math.max(0, opinion - F.margen);

/** ¿Firmaría hoy? */
export function firmaria(partida: Partida, firma: Firma): boolean {
  const personaje = personajeDe(partida, firma.con);
  return personaje !== null && opinionDe(partida, personaje) >= opinionParaFirmar(firma);
}

function quitar(partida: Partida, id: string): Firma | null {
  const reuniones = reunionesDe(partida);
  const firma = reuniones?.firmas?.find((x) => x.id === id);
  if (!firma) return null;
  reuniones!.firmas = reuniones!.firmas!.filter((x) => x !== firma);
  return firma;
}

/** Llega el día: se firma, o la otra parte se echa atrás. */
export function celebrarFirma(partida: Partida, id: string, azar: Azar): Acontecimiento | null {
  const pendiente = firmasDe(partida).find((x) => x.id === id);
  if (!pendiente) return null;
  const firma = firmaria(partida, pendiente);
  const { con, propuesta } = quitar(partida, id)!;
  const personaje = personajeDe(partida, con);
  if (!personaje) return null;
  const hecho = firma
    ? firmar(partida, personaje, propuesta, azar)
    : contar(partida, 'firmaRechazada', personaje, {
        popularidad: F.noFirma.popularidad,
        intensidad: 2,
        ...(propuesta.pide ? { pide: propuesta.pide } : {}),
      });
  avisar(partida, hecho, true);
  return hecho;
}

/** El jugador se echa atrás antes de la firma. */
export function anularFirma(partida: Partida, id: string): boolean {
  const firma = quitar(partida, id);
  if (!firma) return false;
  partida.agenda = partida.agenda.filter((x) => x.id !== idDelSuceso(id));
  const { palabra, ...recuerdo } = F.anular;
  recordarle(
    partida.paises[partida.jugador.paisId] as PaisConDatos,
    firma.con,
    { tipo: 'firmaAnulada', ...recuerdo },
    partida.fecha,
  );
  cambiarPalabra(partida, palabra);
  return true;
}
