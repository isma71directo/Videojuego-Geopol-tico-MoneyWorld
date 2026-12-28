/**
 * Lo que se decide sobre el servicio secreto (Fase 60): sus medios, sus agentes y dónde están; y lo que pasa cada mes. Las cuentas
 * están en secretos.ts. Parámetros en config/secretos.json. Motor puro, sin interfaz.
 */
import { avisar, conDatos, type Acontecimiento } from './acontecimientos';
import type { Azar } from './azar';
import config from './config/secretos.json';
import { apresar, type QuePresos, type SalidaRed } from './contraespionaje';
import { anotarDecision, type TipoDecision } from './decisiones-ia';
import { sumarMeses } from './efectos';
import { escalaDe } from './embajadas';
import type { Sistema } from './motor';
import type { RespuestaCaso, TipoOperacion } from './operaciones-secretas';
import type { Partida } from './partida';
import {
  agentesLibres,
  haciaDonde,
  hastaDonde,
  loQueCuestaElServicio,
  MEDIOS,
  riesgoDeDetencion,
  unMesMas,
  type Medios,
  type RedSecreta,
  type Secretos,
} from './secretos';
import { apuntarEntre } from './relaciones';
import type { NivelTension } from './tension';
import { deQuienDepende } from './tratados';
import { enLaImagen } from './visitas';

const { medios: M, plaza: P, red: R, detienen: D } = config;
const decima = (n: number): number => Math.round(10 * n) / 10 || 0;

export type AccionSecretos =
  | { medios: Medios }
  /** Formar agentes nuevos, o despedir a los que no tienen tarea (en negativo). */
  | { agentes: number }
  /** Cuántos hay en un país (0, ninguno) y cuántos protegen el propio. */
  | { red: { en: string; agentes: number } }
  | { casa: number };

/** Lo que se cuenta de los servicios secretos. */
export interface HechoSecretos {
  con?: string;
  /** Los agentes detenidos. */
  agentes?: number;
  /** Una operación: cuál, si salió bien, hasta cuándo se puede contestar, lo que se contestó y si se creyó. */
  operacion?: TipoOperacion;
  salio?: boolean;
  hasta?: string;
  respuesta?: RespuestaCaso | 'callar';
  creen?: boolean;
  /** Lo que se hizo con los agentes de otro país, o con los presos. */
  salida?: SalidaRed;
  que?: QuePresos;
  /** El paso de presión del otro país. */
  paso?: NivelTension;
}

// ── Prever ──

export type NoAgentes = 'yaHay' | 'dinero' | 'ocupados' | 'muchos' | null;
export interface PrevisionAgentes {
  no: NoAgentes;
  coste: number;
  /** Lo que cambia el gasto de cada mes, los meses que tardan y los puntos que se pierden. */
  mes: number;
  meses: number;
  puntos: number;
}
/** Cuántos agentes se pueden formar de una vez. */
export const cuantosALaVez = ({ agentes }: Pick<Secretos, 'agentes'>): number =>
  Math.max(P.minimo, Math.round(agentes * P.parte));
export function preverAgentes(partida: Partida, pais: string, cuantos: number): PrevisionAgentes {
  const estado = partida.paises[pais]!;
  const s = estado.secretos!;
  const escala = escalaDe(estado);
  const coste = cuantos > 0 ? cuantos * P.convocar * escala : 0;
  return {
    no:
      cuantos > 0
        ? s.nuevos
          ? 'yaHay'
          : cuantos > cuantosALaVez(s)
            ? 'muchos'
            : estado.tesoreria < coste
              ? 'dinero'
              : null
        : -cuantos > agentesLibres(s)
          ? 'ocupados'
          : null,
    coste,
    mes: cuantos * P.mes * escala,
    meses: cuantos > 0 ? P.meses : 0,
    puntos: cuantos < 0 ? decima((10 * P.quita * cuantos) / Math.max(1, s.agentes)) : 0,
  };
}

export type NoRed = 'suya' | 'territorio' | 'faltan' | 'caben' | null;
export interface PrevisionRed {
  no: NoRed;
  /** Los contactos que hay y hasta dónde llegarían. */
  hay: number;
  hasta: number;
  /** La probabilidad de que en un año detengan a alguno. */
  riesgo: number;
  mes: number;
}
export function preverRed(
  partida: Partida,
  pais: string,
  en: string,
  agentes: number,
): PrevisionRed {
  const estado = partida.paises[pais]!;
  const s = estado.secretos!;
  const ya = s.redes[en]?.agentes ?? 0;
  const hay = s.redes[en]?.contactos ?? 0;
  const hasta = hastaDonde(partida, pais, en, agentes);
  const alMes = riesgoDeDetencion(partida, pais, en, {
    agentes,
    contactos: Math.max(hay, 0.7 * hasta),
  });
  return {
    no:
      deQuienDepende(en) === deQuienDepende(pais)
        ? 'suya'
        : deQuienDepende(en) !== en || !conDatos(partida.paises[en])
          ? 'territorio'
          : agentes > R.maximo
            ? 'caben'
            : agentes - ya > agentesLibres(s)
              ? 'faltan'
              : null,
    hay,
    hasta: Math.round(hasta),
    riesgo: 1 - (1 - alMes) ** 12,
    mes: (agentes - ya) * P.fuera * escalaDe(estado),
  };
}

// ── Decidir ──

const sinEl = <X>(lista: Record<string, X>, id: string): Record<string, X> =>
  Object.fromEntries(Object.entries(lista).filter(([x]) => x !== id));

export function anotarSecreto(
  partida: Partida,
  pais: string,
  tipo: TipoDecision,
  secretos: HechoSecretos,
  { coste = 0, intensidad = 2, popularidad = 0 } = {},
): Acontecimiento {
  const { fecha } = partida;
  return anotarDecision(partida, pais, tipo, {
    ...{ fecha, coste, intensidad, popularidad, secretos },
  });
}
export function decidirSecretos(partida: Partida, pais: string, accion: AccionSecretos): boolean {
  const estado = partida.paises[pais];
  const s = estado?.secretos;
  if (!conDatos(estado) || !s) return false;
  if ('medios' in accion) {
    if (!MEDIOS.includes(accion.medios) || accion.medios === s.medios) return false;
    s.medios = accion.medios;
    return true;
  }
  if ('agentes' in accion) {
    const { agentes: cuantos } = accion;
    if (!Number.isInteger(cuantos) || !cuantos) return false;
    const p = preverAgentes(partida, pais, cuantos);
    if (p.no) return false;
    if (cuantos > 0) {
      estado.tesoreria -= p.coste;
      s.nuevos = { cuantos, llegan: sumarMeses(partida.fecha, p.meses) };
    } else {
      s.agentes += cuantos;
      s.nivel = Math.max(5, decima(s.nivel + p.puntos));
    }
    return true;
  }
  if ('casa' in accion) {
    const { casa } = accion;
    if (!Number.isInteger(casa) || casa < 0 || casa === s.casa) return false;
    if (casa - s.casa > agentesLibres(s)) return false;
    s.casa = casa;
    return true;
  }
  const { en, agentes } = accion.red;
  const ya = s.redes[en];
  if (!Number.isInteger(agentes) || agentes < 0 || agentes === (ya?.agentes ?? 0)) return false;
  if (agentes && preverRed(partida, pais, en, agentes).no) return false;
  if (!agentes) {
    s.redes = sinEl(s.redes, en);
  } else {
    const nueva: RedSecreta = ya
      ? { ...ya, agentes }
      : { agentes, contactos: 0, desde: partida.fecha };
    s.redes = { ...s.redes, [en]: nueva };
  }
  return true;
}

// ── Cada mes ──

/** Detienen a unos cuantos agentes: se quedan sin ellos y sin parte de los contactos. */
function detener(partida: Partida, pais: string, en: string, azar: Azar): Acontecimiento {
  const s = partida.paises[pais]!.secretos!;
  const red = s.redes[en]!;
  const [min, max] = D.parte as [number, number];
  const parte = min + (max - min) * azar.siguiente();
  const agentes = Math.max(1, Math.round(red.agentes * parte));
  const quedan = red.agentes - agentes;
  s.agentes -= agentes;
  apresar(s, 'detenidos', en, agentes, partida.fecha);
  if (quedan > 0)
    s.redes = {
      ...s.redes,
      [en]: { ...red, agentes: quedan, contactos: decima(red.contactos * (1 - parte)) },
    };
  else {
    s.redes = sinEl(s.redes, en);
  }
  const { relacion, meses, imagen, popularidad } = config.dano.detenidos;
  apuntarEntre(partida, pais, en, { tipo: 'espionaje', puntos: relacion / 2, meses });
  enLaImagen(partida, pais, imagen, meses);
  const secretos = { con: en, agentes };
  return anotarSecreto(partida, pais, 'agentesDetenidos', secretos, { intensidad: 3, popularidad });
}
function cadaMes(partida: Partida, azar: Azar): void {
  const pais = partida.jugador.paisId;
  const estado = partida.paises[pais];
  const s = estado?.secretos;
  if (!s || !conDatos(estado)) return;
  if (s.nuevos && s.nuevos.llegan <= partida.fecha) {
    s.agentes += s.nuevos.cuantos;
    delete s.nuevos;
  }
  s.nivel = Math.round(100 * (s.nivel + (haciaDonde(s) - s.nivel) / M.tarda)) / 100;
  estado.tesoreria -= loQueCuestaElServicio(partida, pais);
  for (const [en, red] of Object.entries(s.redes)) {
    const riesgo = riesgoDeDetencion(partida, pais, en, red);
    s.redes = {
      ...s.redes,
      [en]: { ...red, contactos: unMesMas(partida, pais, en, red) },
    };
    if (azar.probabilidad(riesgo)) avisar(partida, detener(partida, pais, en, azar), true);
  }
}
export const sistemaSecretos: Sistema = (pasos, partida, azar) => {
  for (const { ritmo } of pasos) if (ritmo === 'mensual') cadaMes(partida, azar);
};
