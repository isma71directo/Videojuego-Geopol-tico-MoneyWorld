/**
 * Las elecciones de las organizaciones internacionales (Fase 61, tarea f61-t3): cada año, cinco de los diez miembros elegidos del
 * Consejo de Seguridad, por zonas del mundo; y, cuando acaba un mandato, quien dirige cada organización. Cada miembro vota a los
 * candidatos que prefiere, y gana quien más votos tiene.
 *
 * Nada es gratis: la campaña cuesta y no se devuelve, perder se nota, y votar a uno molesta a los demás.
 * Parámetros en config/elecciones-organizaciones.json. Motor puro, sin interfaz.
 */
import { avisar, cambiarPopularidad, conDatos } from './acontecimientos';
import { crearAzar, type Azar } from './azar';
import config from './config/elecciones-organizaciones.json';
import relaciones from './config/relaciones.json';
import { cambiarOrg } from './decidir-miembros';
import { diaHabil, sumarDias, sumarMeses } from './efectos';
import { conImagen, pesoEnElMundo } from './imagen';
import {
  elegidosDe,
  esMiembro,
  FICHAS_ORG,
  FIJOS,
  ORGS,
  quienDirige,
  suspendido,
  votantesDe,
  type Org,
} from './organizaciones';
import type { Partida } from './partida';
import { totalIngresos } from './presupuesto';
import { apuntarEntre, relacionEntre } from './relaciones';
import { descansaHasta } from './decidir-tension';
import { anotarDiplomacia, enLaImagen } from './visitas';
import type { MedioConvencer } from './votos-organizaciones';
import votos from './config/votos-organizaciones.json';

const { consejo: C, dirige: D, puntos: P, campana: K, deja: G } = config;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

export const GRUPOS_ONU = ['africa', 'asia', 'latina', 'occidente', 'este'] as const;
export type GrupoOnu = (typeof GRUPOS_ONU)[number];
const GRUPO_DE = new Map(
  Object.entries(C.grupos).flatMap(([grupo, ids]) =>
    ids.split(' ').map((id) => [id, grupo as GrupoOnu] as const),
  ),
);
/** La zona del mundo por la que se presenta cada país. */
export const grupoOnuDe = (pais: string): GrupoOnu => GRUPO_DE.get(pais) ?? 'asia';

export interface EleccionOrg {
  id: string;
  org: Org;
  que: 'dirige' | 'consejo';
  /** En el Consejo de Seguridad, la zona del mundo de la que son los candidatos. */
  grupo?: GrupoOnu;
  plazas: number;
  fecha: string;
  candidatos: string[];
  /** Los que ganaron de verdad: ya tenían apoyos. */
  apoyados?: string[];
  /** Del país del jugador: el nivel de campaña y lo gastado (dólares); a quién vota y con quién ha hablado. */
  campana?: number;
  gastado?: number;
  voto?: string;
  convencidos?: Record<string, { medio: MedioConvencer; puntos: number }>;
}
export interface HechoEleccion {
  org: Org;
  que: 'dirige' | 'consejo';
  paso: 'abre' | 'acaba';
  grupo?: GrupoOnu;
  fecha?: string;
  /** Los candidatos; o los que han ganado, con sus votos. */
  quienes: string[];
  votos?: number[];
  /** El país del jugador se presentaba: los votos que ha tenido. */
  mios?: number;
}
export type AccionEleccion =
  | { candidato: { eleccion: string; si: boolean } }
  | { campana: { eleccion: string; nivel: number } }
  | { apoya: { eleccion: string; a: string } }
  | { pideVoto: { eleccion: string; pais: string; medio: MedioConvencer } };

// ── Quién se puede presentar ──

export type NoCandidato =
  | 'noMiembro'
  | 'suspendido'
  | 'permanente'
  | 'costumbre'
  | 'yaEsta'
  | 'otraZona'
  | 'seVa'
  | 'pronto';
/** Por qué un país no puede ser candidato, si no puede. */
export function porQueNoCandidato(
  partida: Partida,
  { org, que, grupo }: Pick<EleccionOrg, 'org' | 'que' | 'grupo'>,
  pais: string,
): NoCandidato | null {
  if (!esMiembro(partida, org, pais)) return 'noMiembro';
  if (suspendido(partida, org, pais)) return 'suspendido';
  if (partida.organizaciones?.[org]?.van?.[pais]) return 'seVa';
  if (que === 'consejo') {
    if (FIJOS.includes(pais)) return 'permanente';
    // (Quien acaba no puede repetir seguido.)
    if (pais in elegidosDe(partida)) return 'yaEsta';
    if (grupoOnuDe(pais) !== grupo) return 'otraZona';
  } else if ((D.nunca as Partial<Record<Org, string>>)[org]?.split(' ').includes(pais))
    return 'costumbre';
  if (pais === partida.jugador.paisId && descansaHasta(partida, claveDe({ org, que })))
    return 'pronto';
  return null;
}
const claveDe = ({ org, que }: Pick<EleccionOrg, 'org' | 'que'>): string =>
  `candidato ${org} ${que}`;

// ── Lo que piensa cada votante ──

export type MotivoApoyo =
  'suyo' | 'con' | 'peso' | 'imagen' | 'grupo' | 'repite' | 'historia' | 'campana' | 'medio';
export interface ParteApoyo {
  motivo: MotivoApoyo;
  puntos: number;
}
/** Por qué votaría un país a un candidato: los puntos de cada motivo. */
export function razonesDelApoyo(
  partida: Partida,
  e: EleccionOrg,
  votante: string,
  a: string,
): ParteApoyo[] {
  if (votante === a) return [{ motivo: 'suyo', puntos: 100 }];
  const van: ParteApoyo[] = [];
  const sumar = (motivo: MotivoApoyo, puntos: number): void => {
    const n = Math.round(10 * puntos) / 10;
    if (n) van.push({ motivo, puntos: n });
  };
  sumar('con', P.con * relacionEntre(partida, votante, a));
  const [porDiez, tope] = P.peso as [number, number];
  sumar('peso', entre(porDiez * Math.log10(1000 * pesoEnElMundo(partida, a) + 1e-9), 0, tope));
  const estado = partida.paises[a];
  if (conImagen(estado)) sumar('imagen', P.imagen * (estado.imagen.nota - 50));
  if (e.que === 'dirige') {
    if (grupoOnuDe(votante) === grupoOnuDe(a)) sumar('grupo', P.grupo);
    if (quienDirige(partida, e.org).pais === a) sumar('repite', P.repite);
  }
  if (e.apoyados?.includes(a)) sumar('historia', P.historia);
  if (a === partida.jugador.paisId) {
    sumar('campana', P.campana[e.campana ?? 0]!);
    sumar('medio', e.convencidos?.[votante]?.puntos ?? 0);
  }
  return van;
}
const puntosDelApoyo = (partida: Partida, e: EleccionOrg, votante: string, a: string): number =>
  razonesDelApoyo(partida, e, votante, a).reduce((n, x) => n + x.puntos, 0);
/** Los que votan: los miembros sin suspender. (En la ONU, todos, también para el Consejo.) */
export const votantesDeLaEleccion = (
  partida: Partida,
  { org }: Pick<EleccionOrg, 'org'>,
): string[] => votantesDe(partida, org).filter((id) => conDatos(partida.paises[id]));

interface Papeleta {
  pais: string;
  /** Lo que cuenta su voto y los puntos que da a cada candidato. */
  cuenta: number;
  puntos: number[];
}
function papeletas(partida: Partida, e: EleccionOrg): Papeleta[] {
  const porPeso = Object.values(FICHAS_ORG[e.org].propone).includes('peso');
  const yo = partida.jugador.paisId;
  return votantesDeLaEleccion(partida, e).flatMap((pais) => {
    const cuenta = porPeso ? 100 * pesoEnElMundo(partida, pais) : 1;
    // (El país del jugador vota a quien ha dicho; si no ha dicho nada, no vota.)
    if (pais === yo) {
      const suyo = e.candidatos.includes(yo) ? yo : e.voto;
      if (!suyo) return [];
      return [{ pais, cuenta, puntos: e.candidatos.map((id) => (id === suyo ? 1000 : -1000)) }];
    }
    return [
      { pais, cuenta, puntos: e.candidatos.map((id) => puntosDelApoyo(partida, e, pais, id)) },
    ];
  });
}
/** Se cuentan los votos: cada uno vota a tantos como plazas hay. */
function contar(e: EleccionOrg, urna: readonly Papeleta[], azar: Azar): number[] {
  const votosDe = e.candidatos.map(() => 0);
  // (Un candidato puede llegar mejor o peor al día de la votación.)
  const dia = e.candidatos.map(() => 2 * P.dia * (azar.siguiente() - 0.5));
  for (const { cuenta, puntos } of urna) {
    const orden = puntos
      .map((n, i) => ({ i, n: n + dia[i]! + 2 * P.azar * (azar.siguiente() - 0.5) }))
      .sort((a, b) => b.n - a.n);
    for (const { i, n } of orden.slice(0, e.plazas)) if (n > -500) votosDe[i]! += cuenta;
  }
  return votosDe;
}
const losQueGanan = (e: EleccionOrg, cuenta: readonly number[]): string[] =>
  e.candidatos
    .map((id, i) => ({ id, n: cuenta[i]! }))
    .sort((a, b) => b.n - a.n)
    .slice(0, e.plazas)
    .map((x) => x.id);

export interface PrevisionEleccion {
  /** Lo que se espera de cada candidato: los votos (o la parte de ellos, si pesan distinto) y la probabilidad de ganar. */
  candidatos: { pais: string; votos: number; gana: number }[];
  votan: number;
  porPeso: boolean;
}
const PRUEBAS = 80;
/** Lo que saldría hoy. */
export function preverEleccion(partida: Partida, e: EleccionOrg): PrevisionEleccion {
  const urna = papeletas(partida, e);
  const azar = crearAzar(61);
  const total = e.candidatos.map(() => 0);
  const gana = new Map(e.candidatos.map((id) => [id, 0]));
  for (let i = 0; i < PRUEBAS; i++) {
    const cuenta = contar(e, urna, azar);
    cuenta.forEach((n, k) => (total[k]! += n));
    for (const id of losQueGanan(e, cuenta)) gana.set(id, gana.get(id)! + 1);
  }
  return {
    candidatos: e.candidatos
      .map((pais, i) => ({ pais, votos: total[i]! / PRUEBAS, gana: gana.get(pais)! / PRUEBAS }))
      .sort((a, b) => b.votos - a.votos),
    votan: urna.length,
    porPeso: Object.values(FICHAS_ORG[e.org].propone).includes('peso'),
  };
}
/** A quién votaría un país: el candidato que prefiere, y cuánto le saca al que le sigue. */
export function preferidoDe(
  partida: Partida,
  e: EleccionOrg,
  votante: string,
): { pais: string; ventaja: number } | null {
  const [uno, otro] = e.candidatos
    .map((pais) => ({ pais, n: puntosDelApoyo(partida, e, votante, pais) }))
    .sort((a, b) => b.n - a.n);
  return uno ? { pais: uno.pais, ventaja: otro ? uno.n - otro.n : 100 } : null;
}

// ── Lo que se decide ──

/** Lo que cuesta llegar a un nivel de campaña (dólares), descontando lo ya gastado. */
export function costeDeLaCampana(partida: Partida, e: EleccionOrg, nivel: number): number {
  const parte = K.parte[nivel] ?? 0;
  const { presupuesto } = partida.paises[partida.jugador.paisId] ?? {};
  if (!parte || !presupuesto) return 0;
  const todo = entre(parte * totalIngresos(presupuesto), K.minimo * nivel, K.maximo);
  return Math.max(0, todo - (e.gastado ?? 0));
}
export const NIVELES_CAMPANA_ORG: readonly number[] = P.campana.map((_, i) => i);
/** Lo que cuesta convencer a un votante, y lo que suma. (Como en las votaciones.) */
export function preverPedirVoto(
  partida: Partida,
  e: EleccionOrg,
  pais: string,
  medio: MedioConvencer,
): { no: 'yaEsta' | 'suyo' | 'dinero' | null; coste: number; puntos: number; riesgo: number } {
  const V = votos.convencer;
  const yo = partida.jugador.paisId;
  const { presupuesto } = partida.paises[pais] ?? {};
  const veces = pesoEnElMundo(partida, yo) / Math.max(1e-7, pesoEnElMundo(partida, pais));
  const fuerza = medio === 'presion' ? entre(0.6 + 0.25 * Math.log10(veces), 0.2, 1.1) : 1;
  const coste =
    medio === 'dinero'
      ? entre(
          V.dinero.parte * (presupuesto ? totalIngresos(presupuesto) : 0),
          V.dinero.minimo,
          V.dinero.maximo,
        )
      : 0;
  return {
    no: e.convencidos?.[pais]
      ? 'yaEsta'
      : pais === yo || e.candidatos.includes(pais) || !e.candidatos.includes(yo)
        ? 'suyo'
        : coste > (partida.paises[yo]?.tesoreria ?? 0)
          ? 'dinero'
          : null,
    coste,
    puntos: Math.round(V[medio].puntos * fuerza),
    riesgo:
      medio === 'dinero'
        ? V.dinero.seSabe
        : medio === 'presion'
          ? entre(V.presion.falla + 0.2 * (1 - fuerza), 0.05, 0.8)
          : 0,
  };
}
const cambiarEleccion = (partida: Partida, id: string, cambio: Partial<EleccionOrg>): void => {
  partida.eleccionesOrg = partida.eleccionesOrg?.map((e) =>
    e.id === id ? { ...e, ...cambio } : e,
  );
};
const recordar = (partida: Partida, a: string, b: string, tipo: string, puntos: number): void =>
  apuntarEntre(partida, a, b, {
    ...{ tipo, puntos: puntos / relaciones.partes.recuerdos.veces, meses: G.meses },
  });
export function decidirEleccion(
  partida: Partida,
  pais: string,
  accion: AccionEleccion,
  azar: Azar,
): boolean {
  const estado = partida.paises[pais];
  if (!estado) return false;
  const una = (id: unknown): EleccionOrg | undefined =>
    partida.eleccionesOrg?.find((e) => e.id === id);
  if ('candidato' in accion) {
    const e = una(accion.candidato.eleccion);
    const esta = e?.candidatos.includes(pais);
    if (!e || typeof accion.candidato.si !== 'boolean' || esta === accion.candidato.si)
      return false;
    if (accion.candidato.si) {
      if (porQueNoCandidato(partida, e, pais)) return false;
      cambiarEleccion(partida, e.id, { candidatos: [...e.candidatos, pais], voto: undefined });
      return true;
    }
    if (e.gastado) {
      const [gusta, imagen] = G.retira as [number, number];
      cambiarPopularidad(estado, e.id, gusta);
      enLaImagen(partida, pais, imagen, G.meses);
    }
    cambiarEleccion(partida, e.id, { candidatos: e.candidatos.filter((id) => id !== pais) });
    return true;
  }
  if ('campana' in accion) {
    const { eleccion, nivel } = accion.campana;
    const e = una(eleccion);
    if (!e?.candidatos.includes(pais) || !NIVELES_CAMPANA_ORG.includes(nivel)) return false;
    if (nivel <= (e.campana ?? 0)) return false;
    const coste = costeDeLaCampana(partida, e, nivel);
    if (coste > estado.tesoreria) return false;
    estado.tesoreria -= coste;
    cambiarEleccion(partida, e.id, { campana: nivel, gastado: (e.gastado ?? 0) + coste });
    return true;
  }
  if ('apoya' in accion) {
    const { eleccion, a } = accion.apoya;
    const e = una(eleccion);
    if (!e || e.candidatos.includes(pais) || !e.candidatos.includes(a) || e.voto === a)
      return false;
    if (!votantesDeLaEleccion(partida, e).includes(pais)) return false;
    cambiarEleccion(partida, e.id, { voto: a });
    return true;
  }
  const { eleccion, pais: quien, medio } = accion.pideVoto;
  const e = una(eleccion);
  if (!e || !(medio in votos.convencer) || !votantesDeLaEleccion(partida, e).includes(quien))
    return false;
  const x = preverPedirVoto(partida, e, quien, medio);
  if (x.no) return false;
  let { puntos } = x;
  const V = votos.convencer;
  if (medio === 'dinero') {
    estado.tesoreria -= x.coste;
    partida.paises[quien]!.tesoreria += x.coste;
    if (azar.probabilidad(x.riesgo)) {
      puntos = -10;
      enLaImagen(partida, pais, V.dinero.imagen, 24, 'corrupcion');
    }
  } else if (medio === 'favor') {
    partida.favores = { ...partida.favores, [quien]: sumarMeses(partida.fecha, V.favor.meses) };
  } else {
    recordar(partida, pais, quien, 'votoPedido', V.presion.relacion);
    if (azar.probabilidad(x.riesgo)) puntos = V.presion.enfado;
  }
  cambiarEleccion(partida, e.id, { convencidos: { ...e.convencidos, [quien]: { medio, puntos } } });
  return true;
}

// ── Se abren y se votan ──

/** Los que se presentan, sin contar al país del jugador: los que más pesan de los que pueden, con algo de suerte. */
function sePresentan(partida: Partida, e: EleccionOrg, cuantos: number, azar: Azar): string[] {
  const yo = partida.jugador.paisId;
  const hoy = quienDirige(partida, e.org).pais;
  return votantesDeLaEleccion(partida, e)
    .filter((id) => id !== yo && !porQueNoCandidato(partida, e, id))
    .map((id) => {
      const estado = partida.paises[id];
      const nota =
        8 * Math.log10(1000 * pesoEnElMundo(partida, id) + 0.05) +
        (conImagen(estado) ? 0.3 * (estado.imagen.nota - 50) : 0) +
        (e.que === 'dirige' && id === hoy ? 14 : 0) +
        34 * azar.siguiente();
      return { id, nota };
    })
    .sort((a, b) => b.nota - a.nota)
    .slice(0, cuantos)
    .map((x) => x.id);
}
function abrir(partida: Partida, e: Omit<EleccionOrg, 'id'>): void {
  const yo = partida.jugador.paisId;
  partida.contadorHechos = (partida.contadorHechos ?? 0) + 1;
  const nueva: EleccionOrg = { id: `elige${partida.contadorHechos}`, ...e };
  partida.eleccionesOrg = [...(partida.eleccionesOrg ?? []), nueva].sort((a, b) =>
    a.fecha.localeCompare(b.fecha),
  );
  // (Se cuenta si el país se puede presentar.)
  if (porQueNoCandidato(partida, nueva, yo)) return;
  const { org, que, grupo, fecha, candidatos } = nueva;
  const eleccion: HechoEleccion = {
    ...{ org, que, paso: 'abre', fecha, quienes: candidatos },
    ...(grupo ? { grupo } : {}),
  };
  avisar(
    partida,
    anotarDiplomacia(partida, yo, 'eleccionOrg', { eleccion }, { intensidad: 1 }),
    false,
  );
}
const plazasDe = (ano: number): [GrupoOnu, number][] =>
  Object.entries(ano % 2 ? C.plazas.impar : C.plazas.par) as [GrupoOnu, number][];
/** Las elecciones al Consejo de Seguridad de un año: una por zona del mundo. */
function eleccionesDelConsejo(
  partida: Partida,
  ano: number,
  azar: Azar,
): Omit<EleccionOrg, 'id'>[] {
  const fecha = diaHabil(`${ano}-${C.vota}`);
  const pasado = partida.opciones.eventosHistoricos
    ? config.historia[String(ano) as '2010']
    : undefined;
  return plazasDe(ano).map(([grupo, plazas]) => {
    const e: Omit<EleccionOrg, 'id'> = {
      ...{ org: 'onu' as const, que: 'consejo' as const, grupo, plazas, fecha, candidatos: [] },
    };
    const deVerdad = pasado?.van
      .split(' ')
      .filter(
        (id) =>
          id !== partida.jugador.paisId &&
          conDatos(partida.paises[id]) &&
          !porQueNoCandidato(partida, e, id),
      );
    const candidatos = deVerdad?.length
      ? deVerdad
      : sePresentan(partida, { id: '', ...e }, plazas + azar.entero(0, 1), azar);
    const apoyados = candidatos.filter((id) => pasado?.ganan.split(' ').includes(id));
    return { ...e, candidatos, ...(apoyados.length ? { apoyados } : {}) };
  });
}
function votarEleccion(partida: Partida, e: EleccionOrg, azar: Azar): string[] {
  const yo = partida.jugador.paisId;
  const cuenta = contar(e, papeletas(partida, e), azar);
  const ganan = losQueGanan(e, cuenta);
  if (e.que === 'dirige') cambiarOrg(partida, e.org, { sigue: ganan[0] });
  else partida.electos = [...(partida.electos ?? []), ...ganan];
  const candidato = e.candidatos.includes(yo);
  const estado = partida.paises[yo];
  let popularidad = 0;
  if (candidato && estado) {
    const [gusta, imagen] = (ganan.includes(yo) ? G.gana : G.pierde) as [number, number];
    popularidad = gusta;
    enLaImagen(partida, yo, imagen, G.meses);
    const { diplomacia } = estado;
    if (diplomacia)
      diplomacia.descansos = {
        ...diplomacia.descansos,
        [claveDe(e)]: sumarMeses(partida.fecha, G.descanso),
      };
  } else if (e.voto) {
    const [gusta, molesta] = G.apoya as [number, number];
    for (const id of e.candidatos)
      recordar(partida, yo, id, 'apoyoOrg', id === e.voto ? gusta : molesta);
  }
  if (
    !esMiembro(partida, e.org, yo) ||
    // (Del Consejo de Seguridad, solo lo que toca al país.)
    (e.que === 'consejo' && !candidato && !e.voto && porQueNoCandidato(partida, e, yo))
  )
    return ganan;
  const { org, que, grupo } = e;
  const votosDe = (id: string): number => Math.round(cuenta[e.candidatos.indexOf(id)]!);
  const eleccion: HechoEleccion = {
    ...{ org, que, paso: 'acaba', quienes: ganan, votos: ganan.map(votosDe) },
    ...(grupo ? { grupo } : {}),
    ...(candidato ? { mios: votosDe(yo) } : {}),
  };
  const hecho = anotarDiplomacia(
    partida,
    yo,
    'eleccionOrg',
    { eleccion },
    { intensidad: candidato ? 3 : 1, popularidad },
  );
  avisar(partida, hecho, candidato);
  return ganan;
}
/** El 1 de enero entran los elegidos y se van los que acaban. */
function renovarElConsejo(partida: Partida, ano: number, azar: Azar): void {
  const quedan = Object.entries(elegidosDe(partida)).filter(([, hasta]) => hasta >= partida.fecha);
  if (quedan.length === Object.keys(elegidosDe(partida)).length) return;
  partida.consejo = Object.fromEntries(quedan);
  // (Si no hubo elección, por venir de una partida anterior, se hace ahora.)
  if (!partida.electos)
    for (const e of eleccionesDelConsejo(partida, ano - 1, azar))
      partida.electos = [
        ...(partida.electos ?? []),
        ...losQueGanan(
          { id: '', ...e },
          contar({ id: '', ...e }, papeletas(partida, { id: '', ...e }), azar),
        ),
      ];
  const hasta = `${ano + C.anos - 1}-12-31`;
  for (const id of partida.electos ?? [])
    if (esMiembro(partida, 'onu', id)) partida.consejo = { ...partida.consejo, [id]: hasta };
  delete partida.electos;
}
export function eleccionesCadaDia(partida: Partida, fecha: string, azar: Azar): void {
  for (const e of partida.eleccionesOrg?.filter((x) => x.fecha <= fecha) ?? []) {
    partida.eleccionesOrg = partida.eleccionesOrg!.filter((x) => x !== e);
    if (e.candidatos.length) votarEleccion(partida, e, azar);
  }
  if (partida.eleccionesOrg && !partida.eleccionesOrg.length) delete partida.eleccionesOrg;
  const ano = Number(fecha.slice(0, 4));
  if (fecha.endsWith('-01-01')) renovarElConsejo(partida, ano, azar);
  const vota = diaHabil(`${ano}-${C.vota}`);
  const abiertas = partida.eleccionesOrg ?? [];
  if (
    fecha >= `${ano}-${C.abre}` &&
    fecha < vota &&
    !partida.electos &&
    !abiertas.some((e) => e.que === 'consejo')
  )
    for (const e of eleccionesDelConsejo(partida, ano, azar)) abrir(partida, e);
  for (const org of ORGS) {
    if (FICHAS_ORG[org].dirige.turno.length || partida.organizaciones?.[org]?.sigue) continue;
    const { hasta } = quienDirige(partida, org);
    const dia = diaHabil(sumarDias(hasta, -D.vota));
    if (fecha < sumarDias(hasta, -D.abre) || fecha >= dia) continue;
    if (partida.eleccionesOrg?.some((e) => e.org === org && e.que === 'dirige')) continue;
    const e = { org, que: 'dirige' as const, plazas: 1, fecha: dia, candidatos: [] };
    const candidatos = sePresentan(partida, { id: '', ...e }, azar.entero(2, D.candidatos), azar);
    abrir(partida, { ...e, candidatos });
  }
}
/** Lo que da el cargo cada mes al país del jugador: buena imagen. */
export function mesDeLosCargos(partida: Partida): void {
  const yo = partida.jugador.paisId;
  const [porPeso, enElConsejo, meses] = G.cargo as [number, number, number];
  const puntos =
    ORGS.filter((org) => quienDirige(partida, org).pais === yo).reduce(
      (n, org) => n + porPeso * FICHAS_ORG[org].peso,
      0,
    ) + (yo in elegidosDe(partida) ? enElConsejo : 0);
  if (puntos) enLaImagen(partida, yo, Math.round(100 * puntos) / 100, meses);
}
