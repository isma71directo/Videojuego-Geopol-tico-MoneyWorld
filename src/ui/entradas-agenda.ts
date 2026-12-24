/** Lo que se ve en el calendario de la agenda (tarea f34-a1): cada cita y cada fecha, con su icono. */
import type { NombreIcono } from '../av/iconos';
import { diasEntre } from '../compartido/fechas';
import { t } from '../i18n';
import { finDe, type Cita } from '../sim/citas';
import { sumarDias } from '../sim/efectos';
import { fechasSenaladas, type FechaSenalada } from '../sim/fechas-senaladas';
import type { Partida } from '../sim/partida';
import type { IdPersonaje } from '../sim/personajes';
import type { Ministerio } from '../sim/presupuesto';
import type { MarcaDia } from './componentes/calendario';
import { propio } from './consejo-vista';
import { nombrePais } from './hechos-vista';
import { nombreMinisterio } from './nombres-gobierno';
import { claseDelId, conQuien } from './nombres-reunion';
import { nombreDelTramite } from './tramites-vista';

const a = 'juego.reuniones.agenda';

export interface Entrada {
  id: string;
  desde: string;
  dias: number;
  icono: NombreIcono;
  /** «Reunión con los sindicatos» y, para el calendario, «Sindicatos». */
  texto: string;
  corto: string;
  tono: NonNullable<MarcaDia['tono']>;
  cita?: Cita;
  /** Dónde se ve (o se decide) todo lo de esa fecha: «parlamento/hemiciclo». */
  ir?: string;
}

/** «Sindicatos», «Francia», «Sanidad». */
export function nombreCorto(id: IdPersonaje): string {
  const { clase, de } = claseDelId(id);
  if (clase === 'ministro') return nombreMinisterio(de as Ministerio);
  return clase === 'lider' ? nombrePais(de!) : t(`${a}.quien.${clase}`);
}

const deLaCita = (cita: Cita): Entrada => ({
  id: cita.id,
  desde: cita.desde,
  dias: cita.dias,
  icono: 'mesa-redonda',
  texto: t(`${a}.reunionCon`, { con: conQuien(cita.con, nombrePais) }),
  corto: nombreCorto(cita.con),
  tono: cita.hecha ? 'pasada' : 'cita',
  cita,
});

/** Una fecha señalada (tarea f34-a2). */
function deLaFecha({ id, dia, clase, tramite }: FechaSenalada): Entrada {
  const ley = nombreDelTramite(tramite);
  return {
    id: `fecha-${id}`,
    desde: dia,
    dias: 1,
    icono: clase === 'votacion' ? 'urna' : 'ley',
    texto: t(`${a}.fechas.${clase}`, { ley }),
    corto: t(`${a}.cortas.${clase}`),
    tono: 'fecha',
    ir: clase === 'votacion' ? 'parlamento/hemiciclo' : 'consejo/orden',
  };
}

/** Todo lo que hay en la agenda, por orden. */
export const entradasDe = (partida: Partida): Entrada[] =>
  [
    ...(propio(partida)?.reuniones?.citas ?? []).map(deLaCita),
    ...fechasSenaladas(partida).map(deLaFecha),
  ].sort((x, y) => x.desde.localeCompare(y.desde));

export const enElDia = (entradas: readonly Entrada[], fecha: string): Entrada[] =>
  entradas.filter((x) => x.desde <= fecha && fecha < finDe(x));

/** Las marcas de un día para el calendario. */
export const marcasDe = (entradas: readonly Entrada[], fecha: string): MarcaDia[] =>
  enElDia(entradas, fecha).map(({ icono, texto, corto, tono, desde, dias }) => ({
    icono,
    texto,
    corto,
    tono,
    ...(dias > 1
      ? {
          tramo:
            fecha === desde ? 'inicio' : fecha === sumarDias(desde, dias - 1) ? 'fin' : 'medio',
          quedan: diasEntre(fecha, sumarDias(desde, dias)),
        }
      : {}),
  }));
