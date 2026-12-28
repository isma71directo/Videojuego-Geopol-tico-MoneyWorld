/**
 * Lo que se propone y se vota en las organizaciones internacionales (Fase 61, tarea f61-t2): condenas, castigos, misiones de paz,
 * ayuda, el petróleo de la OPEP y los acuerdos económicos. Cómo vota cada país está en votos-organizaciones.ts.
 *
 * Nada es gratis: perder una votación desgasta a quien la pide; votar contra alguien molesta; el dinero para ganar un voto se gasta
 * aunque se pierda, y puede saberse; un favor hay que devolverlo; y no cumplir lo votado cuesta imagen y relaciones.
 * Parámetros en config/votos-organizaciones.json. Motor puro, sin interfaz.
 */
import { avisar, cambiarPopularidad, conDatos, type Acontecimiento } from './acontecimientos';
import type { Azar } from './azar';
import { decidirFondos, type AccionFondos } from './fondos-union';
import { pedirCredito, type PideCredito } from './banco-mundial';
import defensa from './config/defensa-comun.json';
import { prometer, quienesMiran, type AlianzaMilitar } from './defensa-comun';
import { pedirMasTiempo } from './limite-gasto';
import { bajasEnUnMes, nivelDeAntes, soldadosDeLaMision } from './mision-2010';
import config from './config/votos-organizaciones.json';
import relaciones from './config/relaciones.json';
import { golpear, pibNominal } from './economia';
import { diaHabil, sumarDias, sumarMeses } from './efectos';
import { pesoEnElMundo } from './imagen';
import {
  consejoDe,
  enElConsejo,
  esDeMiembros,
  esMiembro,
  esOrg,
  FICHAS_ORG,
  FIJOS,
  miembrosDe,
  ORGS,
  proximaReunionDe,
  suspendido,
  TIPOS_PROPUESTA,
  vaPorSuCuenta,
  type Org,
  type TipoPropuesta,
} from './organizaciones';
import type { Partida } from './partida';
import { habitantesDe, totalIngresos } from './presupuesto';
import { apuntarEntre, CONFLICTOS, libertadesDe, relacionEntre } from './relaciones';
import { parteDe } from './comercio';
import {
  aplicarMiembro,
  avisarDeLaSalida,
  candidatasDeMiembros,
  quedarse,
} from './decidir-miembros';
import { descansaHasta } from './decidir-tension';
import { decidirEleccion, type AccionEleccion } from './elecciones-organizaciones';
import { cuandoEntra, cumpleParaEntrar } from './miembros-organizaciones';
import { anotarDiplomacia, enLaImagen } from './visitas';
import {
  ACUERDOS_ORG,
  esContra,
  esParaiso,
  esRico,
  importeDeLaAyuda,
  loQueHaHecho,
  loQuePone,
  malestarDe,
  MEDIOS_CONVENCER,
  necesidadDe,
  pagaConFondos,
  probabilidadDeAprobar,
  reglaDe,
  seAprueba,
  VOTOS,
  votosPrevistos,
  type AcuerdoOrg,
  type Castigo,
  type MedioConvencer,
  type MotivoGrave,
  type NivelCastigo,
  type PropuestaOrg,
  type QueSePide,
  type Voto,
  type VotoPrevisto,
} from './votos-organizaciones';

const {
  ayuda: A,
  mision: Q,
  petroleo: O,
  acuerdos: E,
  convencer: C,
  propone: N,
  deja: D,
  ia: I,
} = config;
const M10 = defensa.mision2010;
/** Lo mismo, sin una de sus claves. */
const sin = <T>(todo: Record<string, T>, clave: string): Record<string, T> =>
  Object.fromEntries(Object.entries(todo).filter(([k]) => k !== clave));
const VECES = relaciones.partes.recuerdos.veces;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const dias = (a: string, b: string): number => (Date.parse(b) - Date.parse(a)) / 86_400_000;

/** Una misión de paz: dónde está y los soldados que pone el país del jugador (0 a 3). */
export interface MisionPaz {
  id: string;
  org: Org;
  en: string;
  nivel: number;
  desde: string;
  hasta: string;
  /** El nivel de los soldados propios, y los que ya tenía el país en 2010 si la misión es de antes (Fase 62). */
  soldados?: number;
  tenia?: number;
}
export interface Convenio {
  id: string;
  org: Org;
  acuerdo: AcuerdoOrg;
  desde: string;
  hasta: string;
  quienes: string[];
}
/** Una votación que ya se ha hecho. */
export interface Votada {
  id: string;
  org: Org;
  tipo: TipoPropuesta;
  de: string;
  a?: string;
  nivel?: number;
  acuerdo?: AcuerdoOrg;
  fecha: string;
  sale: boolean;
  si: string[];
  no: string[];
  abs: string[];
}
/** Lo que cuenta la noticia. */
export interface HechoOrg extends QueSePide {
  id: string;
  de: string;
  fecha?: string;
  sale?: boolean;
  si?: number;
  no?: number;
  abs?: number;
  veta?: string[];
  mio?: Voto;
  favor?: true;
  /** En una misión: los soldados heridos o muertos, o que ha acabado. */
  bajas?: number;
  motivo?: MotivoGrave;
  dinero?: number;
}

export type AccionOrg =
  | { propone: QueSePide }
  | { retira: string }
  | { vota: { id: string; voto: Voto } }
  | { convence: { id: string; pais: string; medio: MedioConvencer } }
  /** Aplicar o no un castigo que ha aprobado una organización. */
  | { cumple: { castigo: string; si: boolean } }
  | { soldados: { mision: string; nivel: number } }
  /** Sacar más petróleo del pactado en la OPEP. */
  | { sacaMas: boolean }
  /** Aceptar lo que piden los demás para que quiten el castigo. */
  | { cede: MotivoGrave }
  /** Avisar de que se sale de una organización, o dar marcha atrás (f61-t3). */
  | { sale: Org }
  | { seQueda: Org }
  /** Las elecciones: ser candidato, hacer campaña, pedir votos y escoger a quién se vota. */
  | AccionEleccion
  /** Los fondos de la Unión Europea, y pedir más tiempo para no pasarse del límite de gasto (Fase 62). */
  | AccionFondos
  /** Comprometerse con una alianza a llegar al gasto mínimo en defensa, y pedir un préstamo al Banco Mundial. */
  | { promete: AlianzaMilitar }
  | { credito: PideCredito }
  | { masTiempo: true };

const recordar = (
  partida: Partida,
  a: string,
  b: string,
  tipo: string,
  puntos: number,
  meses: number,
): void => apuntarEntre(partida, a, b, { tipo, puntos: puntos / VECES, meses });

// ── Proponer ──

export type NoPropuesta =
  | 'noMiembro'
  | 'suspendido'
  | 'noSePuede'
  | 'faltaPais'
  | 'mismo'
  | 'yaHay'
  | 'igual'
  | 'noHay'
  | 'pronto'
  | 'muchas'
  | 'nadie'
  | 'rico'
  | 'tranquilo'
  | 'yaDentro'
  | 'noEstaDentro'
  | 'requisitos'
  | 'yaSuspendido'
  | 'noSuspendido';
export interface PrevisionPropuesta {
  no: NoPropuesta | null;
  desde?: string;
  fecha: string;
  extraordinaria: boolean;
  /** El país del Consejo que la presentaría, si el que la pide no está en él. */
  presenta?: string;
  votos: VotoPrevisto[];
  probabilidad: number;
  /** Lo que se da (dólares) y lo que pondría el país. */
  importe: number;
  pone: number;
}
const claveDeLaPropuesta = ({ org, tipo, a, acuerdo }: QueSePide): string =>
  `org ${org} ${tipo} ${a ?? acuerdo ?? ''}`.trim();
/** El día en que se votaría. */
export function cuandoSeVota(partida: Partida, q: QueSePide): { fecha: string; extra: boolean } {
  if (reglaDe(q) === 'consejo')
    return { fecha: diaHabil(sumarDias(partida.fecha, N.consejo)), extra: false };
  const fecha = proximaReunionDe(q.org, partida.fecha, N.prepara);
  const urge = !['acuerdo', 'petroleo', 'entra', 'expulsa'].includes(q.tipo);
  return urge && dias(partida.fecha, fecha) > N.lejos
    ? { fecha: diaHabil(sumarDias(partida.fecha, N.extraordinaria)), extra: true }
    : { fecha, extra: false };
}
/** Quién la presentaría en el Consejo de Seguridad por un país que no está en él. */
export function quienLaPresenta(partida: Partida, pais: string, a?: string): string | null {
  const [mejor] = consejoDe(partida)
    .filter((id) => id !== a)
    .map((id) => ({ id, n: relacionEntre(partida, pais, id) }))
    .sort((x, y) => y.n - x.n);
  return mejor && mejor.n >= N.presenta ? mejor.id : null;
}
const conPais = (tipo: TipoPropuesta): boolean => tipo !== 'petroleo' && tipo !== 'acuerdo';
export function porQueNo(partida: Partida, pais: string, q: QueSePide): NoPropuesta | null {
  const { org, tipo, a, nivel, acuerdo } = q;
  // (Quien pide entrar no es miembro, y quien pide volver está suspendido.)
  if (!esMiembro(partida, org, pais) && !(tipo === 'entra' && a === pais)) return 'noMiembro';
  if (suspendido(partida, org, pais) && !(tipo === 'readmite' && a === pais)) return 'suspendido';
  if (!reglaDe(q)) return 'noSePuede';
  if (tipo === 'acuerdo' && !FICHAS_ORG[org].acuerdos.includes(acuerdo!)) return 'noSePuede';
  if (tipo === 'petroleo') {
    if (![-1, 0, 1].includes(nivel!)) return 'noSePuede';
    if ((partida.opep?.ritmo ?? 0) === nivel) return 'igual';
  }
  if (conPais(tipo)) {
    if (!a || !conDatos(partida.paises[a])) return 'faltaPais';
    if (a === pais && (esContra(tipo) || tipo === 'levanta')) return 'mismo';
    if (esDeMiembros(tipo)) {
      const no = porQueNoMiembro(partida, q);
      if (no) return no;
    }
    const hay = partida.castigos?.find((c) => c.org === org && c.a === a);
    if (tipo === 'sancion' && hay?.nivel === nivel) return 'igual';
    if (tipo === 'levanta' && !hay) return 'noHay';
    if (tipo === 'mision') {
      if (partida.misionesPaz?.some((m) => m.en === a)) return 'igual';
      if (!vaPorSuCuenta(a) || malestarDe(partida, a) < Q.malestar) return 'tranquilo';
    }
    if (tipo === 'ayuda' && (necesidadDe(partida, a) < 4 || esRico(partida, q))) return 'rico';
  } else if (
    tipo === 'acuerdo' &&
    partida.convenios?.some((x) => x.org === org && x.acuerdo === acuerdo)
  )
    return 'igual';
  const abiertas = partida.propuestasOrg ?? [];
  const suya = claveDeLaPropuesta(q);
  if (abiertas.some((x) => claveDeLaPropuesta(x) === suya)) return 'yaHay';
  if (pais === partida.jugador.paisId) {
    if (descansaHasta(partida, suya)) return 'pronto';
    if (abiertas.filter((x) => x.de === pais).length >= N.tope) return 'muchas';
  }
  if (reglaDe(q) === 'consejo' && !enElConsejo(partida, pais) && !quienLaPresenta(partida, pais, a))
    return 'nadie';
  return null;
}
function porQueNoMiembro(partida: Partida, { org, tipo, a }: QueSePide): NoPropuesta | null {
  const dentro = esMiembro(partida, org, a!);
  if (tipo === 'entra') {
    if (dentro) return 'yaDentro';
    if (cuandoEntra(partida, org, a!)) return 'igual';
    return cumpleParaEntrar(partida, org, a!) ? null : 'requisitos';
  }
  if (!dentro) return 'noEstaDentro';
  const no = suspendido(partida, org, a!);
  if (tipo === 'suspende' && no) return 'yaSuspendido';
  return tipo === 'readmite' && !no ? 'noSuspendido' : null;
}
const montar = (partida: Partida, de: string, q: QueSePide, fecha: string): PropuestaOrg => {
  const { org, tipo, a, nivel, acuerdo } = q;
  const presenta =
    reglaDe(q) === 'consejo' && !enElConsejo(partida, de) ? quienLaPresenta(partida, de, a) : null;
  return {
    id: '',
    ...{ org, tipo, de, fecha },
    ...(conPais(tipo) ? { a } : {}),
    ...(nivel !== undefined && tipo !== 'condena' && tipo !== 'levanta' ? { nivel } : {}),
    ...(tipo === 'acuerdo' ? { acuerdo } : {}),
    ...(presenta ? { presenta } : {}),
  };
};
/** Lo que se espera de proponer algo. */
export function preverPropuestaOrg(
  partida: Partida,
  pais: string,
  q: QueSePide,
): PrevisionPropuesta {
  const no = porQueNo(partida, pais, q);
  const { fecha, extra } = reglaDe(q)
    ? cuandoSeVota(partida, q)
    : { fecha: partida.fecha, extra: false };
  const p = montar(partida, pais, q, fecha);
  const sePuede =
    Boolean(reglaDe(q)) && (!conPais(q.tipo) || (q.a && conDatos(partida.paises[q.a])));
  const votos = sePuede ? votosPrevistos(partida, p) : [];
  const desde = descansaHasta(partida, claveDeLaPropuesta(q));
  const deAyuda = q.tipo === 'ayuda' && sePuede;
  return {
    ...{ no, fecha, extraordinaria: extra, votos },
    ...(desde ? { desde } : {}),
    ...(p.presenta ? { presenta: p.presenta } : {}),
    probabilidad: votos.length ? probabilidadDeAprobar(partida, p, votos) : 0,
    importe: deAyuda ? importeDeLaAyuda(partida, q) : 0,
    pone: deAyuda ? loQuePone(partida, q, pais) : 0,
  };
}
const datosDe = (p: PropuestaOrg): HechoOrg => ({
  ...{ id: p.id, org: p.org, tipo: p.tipo, de: p.de, fecha: p.fecha },
  ...(p.a ? { a: p.a } : {}),
  ...(p.nivel !== undefined ? { nivel: p.nivel } : {}),
  ...(p.acuerdo ? { acuerdo: p.acuerdo } : {}),
  ...(p.favor ? { favor: true } : {}),
});
const anotarOrg = (
  partida: Partida,
  pais: string,
  tipo: 'propuestaOrg' | 'votacionOrg' | 'misionPaz' | 'cedeOrg',
  organizacion: HechoOrg,
  datos: { intensidad?: number; popularidad?: number; coste?: number } = {},
): Acontecimiento => anotarDiplomacia(partida, pais, tipo, { organizacion }, datos);

/** ¿Le toca al país del jugador? (Vota en ella, o se habla de él.) */
export const leToca = (partida: Partida, p: PropuestaOrg): boolean =>
  p.a === partida.jugador.paisId || puedeVotar(partida, p);
/** ¿Vota el país del jugador en esta propuesta? */
export function puedeVotar(partida: Partida, p: PropuestaOrg): boolean {
  const yo = partida.jugador.paisId;
  if (reglaDe(p) === 'consejo') return enElConsejo(partida, yo);
  return (
    esMiembro(partida, p.org, yo) &&
    !suspendido(partida, p.org, yo) &&
    !(reglaDe(p) === 'unanimidad' && p.a === yo)
  );
}
/** Se propone, y queda para su día. */
export function presentar(
  partida: Partida,
  de: string,
  q: QueSePide,
  fecha = cuandoSeVota(partida, q).fecha,
): Acontecimiento | null {
  const yo = partida.jugador.paisId;
  partida.contadorHechos = (partida.contadorHechos ?? 0) + 1;
  const p: PropuestaOrg = { ...montar(partida, de, q, fecha), id: `org${partida.contadorHechos}` };
  if (de === yo) p.voto = 'si';
  partida.propuestasOrg = [...(partida.propuestasOrg ?? []), p].sort((a, b) =>
    a.fecha.localeCompare(b.fecha),
  );
  if (de !== yo && puedeVotar(partida, p) && (partida.favores?.[de] ?? '') > partida.fecha)
    p.favor = true;
  if (!leToca(partida, p) && de !== yo) return null;
  return anotarOrg(partida, yo, 'propuestaOrg', datosDe(p), { intensidad: p.a === yo ? 3 : 1 });
}

// ── Convencer ──

export interface PrevisionConvencer {
  no: 'yaEsta' | 'suyo' | 'dinero' | null;
  coste: number;
  puntos: number;
  /** La probabilidad de que se sepa (dinero) o de que se enfade (presión). */
  riesgo: number;
}
export function preverConvencer(
  partida: Partida,
  p: PropuestaOrg,
  pais: string,
  medio: MedioConvencer,
): PrevisionConvencer {
  const yo = partida.jugador.paisId;
  const { presupuesto } = partida.paises[pais] ?? {};
  const fijo = reglaDe(p) === 'consejo' && FIJOS.includes(pais) ? C.permanente : 1;
  const x = C.dinero;
  const coste =
    medio === 'dinero'
      ? entre(x.parte * (presupuesto ? totalIngresos(presupuesto) : 0), x.minimo, x.maximo)
      : 0;
  const veces = pesoEnElMundo(partida, yo) / Math.max(1e-7, pesoEnElMundo(partida, pais));
  const fuerza = medio === 'presion' ? entre(0.6 + 0.25 * Math.log10(veces), 0.2, 1.1) : 1;
  return {
    no: p.convencidos?.[pais]
      ? 'yaEsta'
      : pais === yo || pais === p.de || pais === p.a
        ? 'suyo'
        : coste > (partida.paises[yo]?.tesoreria ?? 0)
          ? 'dinero'
          : null,
    coste,
    puntos: Math.round(C[medio].puntos * fijo * fuerza),
    riesgo:
      medio === 'dinero'
        ? x.seSabe
        : medio === 'presion'
          ? entre(C.presion.falla + 0.2 * (1 - fuerza) + (fijo < 1 ? 0.15 : 0), 0.05, 0.8)
          : 0,
  };
}
/** La dirección en la que se convence: lo que vota el país del jugador. */
export const haciaDonde = (partida: Partida, p: PropuestaOrg): number =>
  p.de === partida.jugador.paisId || p.voto === 'si'
    ? 1
    : p.voto === 'no' || p.a === partida.jugador.paisId
      ? p.a === partida.jugador.paisId && !esContra(p.tipo)
        ? 1
        : -1
      : 0;
function convencer(
  partida: Partida,
  p: PropuestaOrg,
  pais: string,
  medio: MedioConvencer,
  azar: Azar,
): boolean {
  const yo = partida.jugador.paisId;
  const x = preverConvencer(partida, p, pais, medio);
  const lado = haciaDonde(partida, p);
  if (x.no || !lado || !votosPrevistos(partida, p).some((v) => v.pais === pais)) return false;
  let puntos = lado * x.puntos;
  if (medio === 'dinero') {
    partida.paises[yo]!.tesoreria -= x.coste;
    partida.paises[pais]!.tesoreria += x.coste;
    if (azar.probabilidad(x.riesgo)) {
      // (Se sabe: el voto se pierde, y se ve mal.)
      puntos = -lado * 10;
      enLaImagen(partida, yo, C.dinero.imagen, 24, 'corrupcion');
    }
  } else if (medio === 'favor') {
    partida.favores = { ...partida.favores, [pais]: sumarMeses(partida.fecha, C.favor.meses) };
  } else {
    recordar(partida, yo, pais, 'votoPedido', C.presion.relacion, 24);
    if (azar.probabilidad(x.riesgo)) puntos = lado * C.presion.enfado;
  }
  cambiarPropuesta(partida, p.id, { convencidos: { ...p.convencidos, [pais]: { medio, puntos } } });
  return true;
}
function cambiarPropuesta(partida: Partida, id: string, cambio: Partial<PropuestaOrg>): void {
  partida.propuestasOrg = partida.propuestasOrg?.map((p) =>
    p.id === id ? { ...p, ...cambio } : p,
  );
}
const quitarPropuesta = (partida: Partida, id: string): void => {
  const quedan = (partida.propuestasOrg ?? []).filter((p) => p.id !== id);
  if (quedan.length) partida.propuestasOrg = quedan;
  else delete partida.propuestasOrg;
};
function descansar(partida: Partida, que: string, meses: number): void {
  const suya = partida.paises[partida.jugador.paisId]?.diplomacia;
  if (suya) suya.descansos = { ...suya.descansos, [que]: sumarMeses(partida.fecha, meses) };
}

// ── Lo que se aprueba ──

/** Los miembros que aplican un castigo: todos, menos los muy amigos del castigado o los que viven de venderle. */
const quienesCastigan = (partida: Partida, org: Org, a: string): string[] =>
  miembrosDe(partida, org).filter(
    (id) =>
      id !== a &&
      (id === partida.jugador.paisId ||
        (relacionEntre(partida, id, a) < 58 && parteDe(id, a) < 25)),
  );
const nuevo = (partida: Partida): string =>
  `o${(partida.contadorHechos = (partida.contadorHechos ?? 0) + 1)}`;
function aplicar(partida: Partida, p: PropuestaOrg, votos: Votada): number {
  const { org, tipo, de, a, nivel = 1, fecha } = p;
  const estado = a ? partida.paises[a] : undefined;
  if (esDeMiembros(tipo)) aplicarMiembro(partida, p);
  switch (tipo) {
    case 'condena':
      enLaImagen(partida, a!, (D.condena.imagen * FICHAS_ORG[org].peso) / 10, D.condena.meses);
      if (estado) cambiarPopularidad(estado, p.id, D.condena.popularidad);
      break;
    case 'sancion': {
      const [primero] = loQueHaHecho(partida, a!, de).sort((x, y) => y.puntos - x.puntos);
      const motivo = primero?.motivo;
      const castigo: Castigo = {
        ...{ id: nuevo(partida), org, a: a!, nivel: nivel as NivelCastigo, desde: fecha },
        ...(motivo ? { motivo } : {}),
        quienes: quienesCastigan(partida, org, a!),
      };
      partida.castigos = [
        ...(partida.castigos ?? []).filter((c) => c.org !== org || c.a !== a),
        castigo,
      ];
      if (estado) cambiarPopularidad(estado, p.id, D.sancion.popularidad);
      break;
    }
    case 'levanta': {
      const quedan = (partida.castigos ?? []).filter((c) => c.org !== org || c.a !== a);
      if (quedan.length) partida.castigos = quedan;
      else delete partida.castigos;
      if (estado) cambiarPopularidad(estado, p.id, D.levanta.popularidad);
      break;
    }
    case 'mision':
      partida.misionesPaz = [
        ...(partida.misionesPaz ?? []),
        {
          ...{ id: nuevo(partida), org, en: a!, nivel: entre(nivel, 1, 3) },
          ...{ desde: fecha, hasta: sumarMeses(fecha, Q.meses) },
        },
      ];
      break;
    case 'ayuda': {
      // (La pagan los que han votado a favor; o la organización, con su dinero.)
      const todo = importeDeLaAyuda(partida, p);
      let dinero = todo;
      if (!pagaConFondos(org)) {
        dinero = 0;
        for (const id of votos.si) {
          const pone = loQuePone(partida, p, id);
          const suyo = partida.paises[id];
          if (!suyo || !pone) continue;
          suyo.tesoreria -= pone;
          dinero += pone;
        }
      }
      if (estado) {
        estado.tesoreria += dinero;
        cambiarPopularidad(estado, p.id, A.popularidad[nivel - 1]!);
      }
      const [tope, meses] = A.relacion as [number, number];
      if (de !== a) recordar(partida, de, a!, 'ayudaOrg', tope, meses);
      return dinero;
    }
    case 'petroleo':
      partida.opep = { ritmo: nivel as -1 | 0 | 1, desde: fecha };
      ponerCuota(partida);
      break;
    case 'acuerdo': {
      const { acuerdo } = p as { acuerdo: AcuerdoOrg };
      const quienes = acuerdo === 'estimulo' ? votos.si : [...miembrosDe(partida, org)];
      partida.convenios = [
        ...(partida.convenios ?? []),
        {
          ...{ id: nuevo(partida), org, acuerdo, desde: fecha, quienes },
          hasta: sumarMeses(fecha, E[acuerdo].meses),
        },
      ];
      if (acuerdo === 'paraisos')
        for (const x of Object.keys(partida.paises))
          if (esParaiso(x) && x !== de)
            recordar(partida, de, x, 'paraisos', E.paraisos.relacion, 48);
    }
  }
  return 0;
}
/** Lo que deja en la memoria lo que se ha votado, salga o no. */
function dejaHuella(partida: Partida, p: PropuestaOrg, votos: Votada, veta: string[]): void {
  const yo = partida.jugador.paisId;
  const { tipo, de, a } = p;
  const mio: Voto | null = votos.si.includes(yo) ? 'si' : votos.no.includes(yo) ? 'no' : null;
  const suya = D[tipo as 'condena'] as Partial<typeof D.condena> | undefined;
  if (a && suya?.autor && de !== a)
    recordar(partida, de, a, 'votoOrg', suya.autor * (votos.sale ? 1 : 0.6), suya.meses!);
  for (const id of veta) if (id !== de) recordar(partida, id, de, 'vetoOrg', D.veto[0]!, D.meses);
  if (veta.includes(yo) && a && loQueHaHecho(partida, a, de).length)
    enLaImagen(partida, yo, D.veto[1]!, D.meses);
  if (!mio || de === yo) return;
  const i = mio === 'si' ? 0 : 1;
  recordar(partida, yo, de, 'votoOrg', D.autor[i]!, D.meses);
  if (a && a !== yo && suya?.vota) recordar(partida, yo, a, 'votoOrg', suya.vota[i]!, suya.meses!);
}
/** El favor que se debía a quien lo propone. */
function devolverFavor(partida: Partida, p: PropuestaOrg): void {
  if (!p.favor) return;
  const yo = partida.jugador.paisId;
  const resto = sin(partida.favores ?? {}, p.de);
  if (Object.keys(resto).length) partida.favores = resto;
  else delete partida.favores;
  if (p.voto === 'si') recordar(partida, yo, p.de, 'favorHecho', C.favor.cumple, 24);
  else {
    recordar(partida, yo, p.de, 'favorNegado', C.favor.niega[0]!, 30);
    enLaImagen(partida, yo, C.favor.niega[1]!, 18, 'palabra');
  }
}
/** Llega el día: cada uno vota, y si sale, se hace. */
export function votar(partida: Partida, p: PropuestaOrg, azar: Azar): Acontecimiento {
  const yo = partida.jugador.paisId;
  const recuento: Record<Voto, string[]> = { si: [], no: [], abs: [] };
  for (const v of votosPrevistos(partida, p)) {
    const dado = azar.siguiente();
    recuento[dado < v.si ? 'si' : dado >= 1 - v.no ? 'no' : 'abs'].push(v.pais);
  }
  const sale = seAprueba(partida, p, recuento);
  const veta =
    reglaDe(p) === 'consejo'
      ? recuento.no.filter((id) => FIJOS.includes(id))
      : reglaDe(p) === 'unanimidad'
        ? recuento.no
        : [];
  const { org, tipo, de, a, nivel, acuerdo, fecha } = p;
  const votada: Votada = {
    ...{ id: p.id, org, tipo, de, fecha, sale },
    ...(a ? { a } : {}),
    ...(nivel !== undefined ? { nivel } : {}),
    ...(acuerdo ? { acuerdo } : {}),
    ...recuento,
  };
  quitarPropuesta(partida, p.id);
  const toca = leToca(partida, p) || de === yo;
  if (toca || org === 'onu' || org === 'opep')
    partida.votadas = [...(partida.votadas ?? []), votada].slice(-config.guarda);
  dejaHuella(partida, p, votada, veta);
  devolverFavor(partida, p);
  const dinero = sale ? aplicar(partida, p, votada) : 0;
  let popularidad = 0;
  if (de === yo) {
    const [gusta, imagen] = (sale ? N.gana : N.pierde) as [number, number];
    popularidad = gusta;
    enLaImagen(partida, yo, imagen, 24);
    descansar(partida, claveDeLaPropuesta(p), sale && tipo === 'ayuda' ? A.descanso : N.descanso);
  }
  const mio = VOTOS.find((v) => recuento[v].includes(yo));
  const contraMi = a === yo && sale && (esContra(tipo) || tipo === 'mision');
  const hecho = anotarOrg(
    partida,
    toca ? yo : de,
    'votacionOrg',
    {
      ...datosDe(p),
      ...{ sale, si: recuento.si.length, no: recuento.no.length, abs: recuento.abs.length },
      ...(veta.length ? { veta: veta.slice(0, 5) } : {}),
      ...(mio ? { mio } : {}),
      ...(dinero ? { dinero: Math.round(dinero) } : {}),
    },
    { intensidad: contraMi ? 4 : de === yo ? 3 : 1, popularidad },
  );
  if (toca) avisar(partida, hecho, de === yo || a === yo);
  return hecho;
}

// ── Decidir ──

const TIENE = (partida: Partida, x: unknown): x is string =>
  typeof x === 'string' && conDatos(partida.paises[x]);
export function decidirOrganizaciones(
  partida: Partida,
  pais: string,
  accion: AccionOrg,
  azar: Azar,
): Acontecimiento | boolean {
  if (pais !== partida.jugador.paisId || !conDatos(partida.paises[pais])) return false;
  const abierta = (id: unknown): PropuestaOrg | undefined =>
    partida.propuestasOrg?.find((p) => p.id === id);
  if ('propone' in accion) {
    const q = accion.propone;
    if (!q || !esOrg(q.org) || !TIPOS_PROPUESTA.includes(q.tipo)) return false;
    if (conPais(q.tipo) && !TIENE(partida, q.a)) return false;
    const niveles = { sancion: [1, 2], ayuda: [1, 2, 3], mision: [1, 2, 3], petroleo: [-1, 0, 1] };
    const suyos = niveles[q.tipo as keyof typeof niveles];
    if (suyos && !suyos.includes(q.nivel!)) return false;
    if (porQueNo(partida, pais, q)) return false;
    return presentar(partida, pais, q) ?? true;
  }
  if ('retira' in accion) {
    const p = abierta(accion.retira);
    if (!p || p.de !== pais) return false;
    quitarPropuesta(partida, p.id);
    descansar(partida, claveDeLaPropuesta(p), 3);
    return true;
  }
  if ('vota' in accion) {
    const { id, voto } = accion.vota;
    const p = abierta(id);
    if (!p || p.de === pais || !VOTOS.includes(voto) || !puedeVotar(partida, p)) return false;
    cambiarPropuesta(partida, id, { voto });
    return true;
  }
  if ('convence' in accion) {
    const { id, pais: quien, medio } = accion.convence;
    const p = abierta(id);
    if (!p || !TIENE(partida, quien) || !MEDIOS_CONVENCER.includes(medio)) return false;
    return convencer(partida, p, quien, medio, azar);
  }
  if ('cumple' in accion) return cumplir(partida, accion.cumple.castigo, accion.cumple.si);
  if ('soldados' in accion) {
    const { mision, nivel } = accion.soldados;
    const m = partida.misionesPaz?.find((x) => x.id === mision);
    if (!m || m.en === pais || !(nivel in soldadosDeLaMision(m)) || (m.soldados ?? 0) === nivel)
      return false;
    if (!esMiembro(partida, m.org, pais)) return false;
    // (Marcharse antes de tiempo se ve mal; llegar gusta fuera, y dentro no a todos.)
    const mas = nivel - (m.soldados ?? 0);
    const vieja = m.tenia !== undefined;
    const gusta = mas > 0 ? Q.popularidad[0]! * mas : vieja ? -M10.retiraPopularidad * mas : 0.2;
    cambiarPopularidad(partida.paises[pais]!, m.id, gusta);
    if (mas < 0) enLaImagen(partida, pais, 0.8 * mas, 18);
    // (En la que ya había en 2010, los aliados cuentan con esos soldados.)
    if (vieja)
      for (const id of quienesMiran(partida, 'otan', pais))
        recordar(partida, pais, id, 'defensaComun', -M10.retira * mas, 24);
    partida.misionesPaz = partida.misionesPaz!.map((x) =>
      x === m ? { ...x, soldados: nivel } : x,
    );
    return true;
  }
  if ('sale' in accion) return avisarDeLaSalida(partida, pais, accion.sale);
  if ('seQueda' in accion) return quedarse(partida, pais, accion.seQueda);
  if ('candidato' in accion || 'campana' in accion || 'apoya' in accion || 'pideVoto' in accion)
    return decidirEleccion(partida, pais, accion, azar);
  if ('fondos' in accion || 'malUso' in accion || 'trato' in accion)
    return decidirFondos(partida, pais, accion, azar);
  if ('promete' in accion) return prometer(partida, pais, accion.promete);
  if ('credito' in accion) return pedirCredito(partida, pais, accion.credito, azar);
  if ('masTiempo' in accion) return pedirMasTiempo(partida, pais, azar);
  if ('sacaMas' in accion) {
    const { opep } = partida;
    if (!opep || typeof accion.sacaMas !== 'boolean' || !esMiembro(partida, 'opep', pais))
      return false;
    const antes = opep.trampa?.includes(pais) ?? false;
    if (antes === accion.sacaMas) return false;
    if (accion.sacaMas) {
      enLaImagen(partida, pais, O.imagen, 18, 'palabra');
      for (const id of miembrosDe(partida, 'opep'))
        if (id !== pais) recordar(partida, pais, id, 'incumpleOrg', O.relacion, 18);
    }
    const otros = (opep.trampa ?? []).filter((x) => x !== pais);
    partida.opep = { ...opep, trampa: accion.sacaMas ? [...otros, pais] : otros };
    ponerCuota(partida);
    return true;
  }
  const motivo = accion.cede;
  if (!partida.castigos?.some((c) => c.a === pais && c.motivo === motivo)) return false;
  return cederAnte(partida, pais, motivo);
}
function cumplir(partida: Partida, id: string, si: boolean): boolean {
  const yo = partida.jugador.paisId;
  const c = partida.castigos?.find((x) => x.id === id);
  if (!c || typeof si !== 'boolean' || c.a === yo || !esMiembro(partida, c.org, yo)) return false;
  if (c.quienes.includes(yo) === si) return false;
  const quienes = si ? [...c.quienes, yo] : c.quienes.filter((x) => x !== yo);
  partida.castigos = partida.castigos!.map((x) => (x === c ? { ...x, quienes } : x));
  const { relacion, imagen, cuantos } = D.incumple;
  if (!si) {
    enLaImagen(partida, yo, imagen, 24, 'palabra');
    const [mas] = [
      c.quienes
        .filter((x) => x !== yo)
        .sort((a, b) => pesoEnElMundo(partida, b) - pesoEnElMundo(partida, a))
        .slice(0, cuantos),
    ];
    for (const x of mas) recordar(partida, yo, x, 'incumpleOrg', relacion, 24);
  }
  recordar(partida, yo, c.a, 'votoOrg', si ? D.sancion.vota[0]! : D.sancion.vota[1]!, 24);
  return true;
}
/** El castigado hace lo que se le pide: ya no hay motivo para seguir. */
function cederAnte(partida: Partida, pais: string, motivo: MotivoGrave): Acontecimiento {
  const yo = partida.jugador.paisId;
  partida.ceden = { ...partida.ceden, [`${pais} ${motivo}`]: partida.fecha };
  const [c] = partida.castigos!.filter((x) => x.a === pais && x.motivo === motivo);
  partida.castigos = partida.castigos!.map((x) => {
    if (x.a !== pais || x.motivo !== motivo) return x;
    const { id, org, a, nivel, desde, quienes } = x;
    return { id, org, a, nivel, desde, quienes };
  });
  const popularidad = config.cede.popularidad;
  const datos: HechoOrg = {
    ...{ id: c!.id, org: c!.org, tipo: 'levanta' as const, de: pais, a: pais, motivo },
  };
  if (pais !== yo) return anotarOrg(partida, pais, 'cedeOrg', datos, { popularidad });
  enLaImagen(partida, pais, config.cede.imagen, 24);
  return anotarOrg(partida, pais, 'cedeOrg', datos, { popularidad, intensidad: 3 });
}

// ── Cada mes ──

/** Lo que saca cada país de la OPEP: lo pactado, si cumple. */
export function ponerCuota(partida: Partida): void {
  const { ritmo, trampa = [] } = partida.opep ?? {};
  for (const [id, { energia }] of Object.entries(partida.paises)) {
    const c = energia?.combustibles?.petroleo;
    if (!c) continue;
    if (ritmo && esMiembro(partida, 'opep', id) && !trampa.includes(id))
      c.cuota = O.saca[ritmo + 1]!;
    else delete c.cuota;
  }
}
function mesDeLaOpep(partida: Partida, azar: Azar): void {
  const { opep } = partida;
  if (!opep) return;
  const yo = partida.jugador.paisId;
  const trampa = new Set(opep.trampa ?? []);
  for (const id of miembrosDe(partida, 'opep')) {
    if (id === yo) continue;
    if (
      trampa.has(id) ? azar.probabilidad(O.vuelve) : opep.ritmo < 0 && azar.probabilidad(O.trampa)
    )
      if (!trampa.delete(id)) trampa.add(id);
  }
  partida.opep = { ...opep, ...(trampa.size ? { trampa: [...trampa] } : {}) };
  if (!trampa.size) delete partida.opep.trampa;
  ponerCuota(partida);
}
/** Lo que cuesta al mes una misión de paz a un país, con sus soldados. */
export function loQueCuestaLaMision(partida: Partida, m: MisionPaz, pais: string): number {
  if (!esMiembro(partida, m.org, pais) || pais === m.en) return 0;
  const total = miembrosDe(partida, m.org).reduce((n, id) => n + pesoEnElMundo(partida, id), 0);
  const parte = pesoEnElMundo(partida, pais) / Math.max(1e-9, total);
  // (Lo común de una misión de antes ya se paga en el presupuesto de defensa.)
  const comun = m.tenia === undefined ? Q.cuesta * m.nivel * parte : 0;
  return comun + Q.porSoldado * soldadosDeLaMision(m)[m.soldados ?? 0]!;
}
/** Lo que cambia las cuentas al mes: de una misión de antes de 2010, solo lo que se añade o se quita. */
const loQueSePaga = (partida: Partida, m: MisionPaz, pais: string): number =>
  loQueCuestaLaMision(partida, m, pais) -
  (m.tenia === undefined
    ? 0
    : loQueCuestaLaMision(partida, { ...m, soldados: nivelDeAntes(m) }, pais));
function mesDeLasMisiones(partida: Partida, azar: Azar): void {
  const { misionesPaz } = partida;
  if (!misionesPaz) return;
  const yo = partida.jugador.paisId;
  for (const m of misionesPaz) {
    for (const id of miembrosDe(partida, m.org)) {
      const estado = partida.paises[id];
      if (estado)
        estado.tesoreria -=
          id === yo
            ? loQueSePaga(partida, m, id)
            : m.tenia === undefined
              ? loQueCuestaLaMision(partida, m.soldados ? { ...m, soldados: 0 } : m, id)
              : 0;
    }
    const datos: HechoOrg = {
      ...{ id: m.id, org: m.org, tipo: 'mision' as const, de: yo, a: m.en, nivel: m.nivel },
    };
    const cuantos = m.soldados ? soldadosDeLaMision(m)[m.soldados]! : 0;
    // (Lo de antes ya se tenía en cuenta: solo se nota lo que se añade.)
    const deMas = Math.max(0, (m.soldados ?? 0) - nivelDeAntes(m));
    if (deMas) {
      enLaImagen(partida, yo, Q.imagen[0]! * deMas, 24, 'ayuda');
      recordar(partida, yo, m.en, 'misionOrg', Q.relacion * deMas, 24);
    }
    if (cuantos) {
      if (azar.probabilidad(bajasEnUnMes(m))) {
        const bajas = azar.entero(1, 2 + Math.round(cuantos / 300));
        const popularidad = Q.popularidad[bajas > 3 ? 2 : 1]!;
        const hecho = anotarOrg(
          partida,
          yo,
          'misionPaz',
          { ...datos, bajas },
          { intensidad: 3, popularidad },
        );
        avisar(partida, hecho, true);
      }
    }
    if (m.hasta <= partida.fecha && (cuantos || m.en === yo)) {
      if (cuantos) enLaImagen(partida, yo, 2, 24, 'ayuda');
      avisar(partida, anotarOrg(partida, yo, 'misionPaz', datos, { intensidad: 2 }), false);
    }
  }
  const siguen = misionesPaz.filter((m) => m.hasta > partida.fecha);
  if (siguen.length) partida.misionesPaz = siguen;
  else delete partida.misionesPaz;
}
/** Lo que nota un país cada mes con un acuerdo económico: el dinero (dólares) y lo que crece de más. */
export function loQueDaElConvenio(
  partida: Partida,
  { acuerdo, desde }: Pick<Convenio, 'acuerdo' | 'desde'>,
  pais: string,
): { dinero: number; crece: number } {
  const estado = partida.paises[pais];
  if (!conDatos(estado) || acuerdo === 'comercio') return { dinero: 0, crece: 0 };
  if (acuerdo === 'banca') return { dinero: 0, crece: E.banca.crece };
  if (acuerdo === 'estimulo') {
    // (El primer año se gasta y se crece; después se nota el hueco.)
    return dias(desde, partida.fecha) <= 366
      ? {
          dinero: -(E.estimulo.gasta * pibNominal(estado.economia)) / 12,
          crece: E.estimulo.crece,
        }
      : { dinero: 0, crece: E.estimulo.vuelve };
  }
  const parte = esParaiso(pais) ? -E.paraisos.pierde : E.paraisos.recauda;
  return { dinero: (parte * totalIngresos(estado.presupuesto)) / 12, crece: 0 };
}
/** Un mes de los acuerdos económicos en vigor. */
function mesDeLosConvenios(partida: Partida): void {
  for (const x of partida.convenios ?? []) {
    // (A los países donde se esconde el dinero les toca aunque no estén en el acuerdo.)
    const lesToca = new Set(x.quienes);
    if (x.acuerdo === 'paraisos')
      for (const id of Object.keys(partida.paises)) if (esParaiso(id)) lesToca.add(id);
    for (const id of lesToca) {
      const estado = partida.paises[id];
      if (!conDatos(estado)) continue;
      const { dinero, crece } = loQueDaElConvenio(partida, x, id);
      estado.tesoreria += dinero;
      if (crece) golpear(estado.economia, { capital: 0, productividad: crece, trabajo: 0 });
    }
  }
  const siguen = partida.convenios?.filter((x) => x.hasta > partida.fecha);
  if (siguen?.length) partida.convenios = siguen;
  else delete partida.convenios;
}
/** Lo que notan los países de lo que hay en marcha: más calma, o menos crisis de los bancos. */
function ponerLoQueNotan(partida: Partida): void {
  const calma: Record<string, number> = {};
  const bancos = new Set<string>();
  for (const m of (partida.misionesPaz ?? []).filter((x) => x.tenia === undefined))
    calma[m.en] = Math.max(calma[m.en] ?? 0, Q.calma[m.nivel - 1]!);
  for (const x of partida.convenios ?? [])
    if (x.acuerdo === 'banca') for (const id of x.quienes) bancos.add(id);
  for (const [id, estado] of Object.entries(partida.paises)) {
    if (!calma[id] && !bancos.has(id)) {
      delete estado.orgs;
      continue;
    }
    estado.orgs = {
      ...(calma[id] ? { calma: calma[id] } : {}),
      ...(bancos.has(id) ? { bancos: E.banca.crisis } : {}),
    };
  }
}
function ceden(partida: Partida, azar: Azar): void {
  const yo = partida.jugador.paisId;
  for (const c of partida.castigos ?? []) {
    if (c.a === yo || !(c.motivo && c.motivo in config.cede)) continue;
    const pesan = c.quienes.reduce((n, id) => n + pesoEnElMundo(partida, id), 0);
    const cada = config.cede[c.motivo as 'represion' | 'nuclear'];
    if (!azar.probabilidad(cada * c.nivel * Math.min(1, 1.5 * pesan))) continue;
    const hecho = cederAnte(partida, c.a, c.motivo);
    if (c.quienes.includes(yo)) avisar(partida, hecho, false);
  }
}

// ── Lo que proponen los demás ──

/** Quién lo propondría, de los que pueden: el que peor (o mejor) se lleva con el país del que se habla y más pesa. */
function autorDe(partida: Partida, q: QueSePide, amigo: boolean, azar: Azar): string | null {
  const yo = partida.jugador.paisId;
  const pueden = (
    reglaDe(q) === 'consejo' ? consejoDe(partida) : miembrosDe(partida, q.org)
  ).filter(
    (id) =>
      id !== yo && id !== q.a && !suspendido(partida, q.org, id) && conDatos(partida.paises[id]),
  );
  const nota = (id: string): number =>
    (q.a ? (amigo ? 1 : -1) * relacionEntre(partida, id, q.a) : 0) +
    12 * Math.log10(1000 * pesoEnElMundo(partida, id) + 1) +
    (amigo ? 0 : 0.2 * libertadesDe(id)) +
    25 * azar.siguiente();
  const [primero] = pueden
    .sort((a, b) => pesoEnElMundo(partida, b) - pesoEnElMundo(partida, a))
    .slice(0, 25)
    .map((id) => ({ id, n: nota(id) }))
    .sort((a, b) => b.n - a.n);
  return primero?.id ?? null;
}
/** ¿Ha habido disturbios serios en el último medio año? */
function hayRevueltas(partida: Partida, pais: string): boolean {
  const desde = sumarMeses(partida.fecha, -6);
  return (partida.paises[pais]?.historial ?? []).some(
    (h) =>
      h.fecha >= desde &&
      (h.tipo === 'estallidoSocial' || (h.tipo === 'disturbios' && h.intensidad >= 3)),
  );
}
type Candidata = QueSePide & { amigo: boolean; de?: string };
/** Lo que se podría proponer hoy en una organización, si hay motivo. */
function candidatas(partida: Partida, org: Org, azar: Azar): Candidata[] {
  const { propone } = FICHAS_ORG[org];
  const van: Candidata[] = candidatasDeMiembros(partida, org, azar);
  const miembros = miembrosDe(partida, org);
  // (Las de una región, y las alianzas que no son la OTAN, hablan sobre todo de los suyos.)
  const { clase } = FICHAS_ORG[org];
  const lugares =
    clase === 'region' || (clase === 'defensa' && org !== 'otan')
      ? miembros
      : Object.keys(partida.paises).filter(vaPorSuCuenta);
  const alguno = <T>(lista: readonly T[]): T | null => (lista.length ? azar.elegir(lista) : null);
  if (propone.levanta && azar.probabilidad(I.levanta)) {
    const c = alguno((partida.castigos ?? []).filter((x) => x.org === org && !x.motivo));
    if (c) van.push({ org, tipo: 'levanta', a: c.a, amigo: true });
  }
  for (const tipo of ['sancion', 'condena'] as const) {
    if (!propone[tipo] || !azar.probabilidad(I[tipo])) continue;
    const a = alguno(
      lugares.filter(
        (id) =>
          conDatos(partida.paises[id]) &&
          !partida.castigos?.some((c) => c.org === org && c.a === id) &&
          loQueHaHecho(partida, id).some((h) => h.motivo !== 'libertades'),
      ),
    );
    if (a) van.push({ org, tipo, a, nivel: azar.probabilidad(0.3) ? 2 : 1, amigo: false });
  }
  // (Dos países enfrentados también se llevan ante los demás, aunque no haya más motivo.)
  if (propone.condena && azar.probabilidad(I.enfrentados)) {
    const par = alguno(
      CONFLICTOS.filter(
        ({ entre: [a, b] }) =>
          miembros.includes(a) && miembros.includes(b) && relacionEntre(partida, a, b) < I.enemigos,
      ),
    );
    if (par) {
      const [a, b] = azar.probabilidad(0.5) ? par.entre : [par.entre[1], par.entre[0]];
      van.push({ org, tipo: 'condena', a: b, de: a, amigo: false });
    }
  }
  if (propone.mision && azar.probabilidad(I.mision)) {
    const a = alguno(
      lugares.filter((id) => {
        const estado = partida.paises[id];
        return (
          conDatos(estado) &&
          malestarDe(partida, id) > Q.malestar + I.malestar &&
          hayRevueltas(partida, id) &&
          pesoEnElMundo(partida, id) < 0.01 &&
          entre(habitantesDe(estado), ...(I.habitantes as [number, number])) ===
            habitantesDe(estado) &&
          !loQueHaHecho(partida, id).some((h) => h.motivo === 'nuclear') &&
          !partida.misionesPaz?.some((m) => m.en === id)
        );
      }),
    );
    if (a) van.push({ org, tipo: 'mision', a, nivel: azar.entero(1, 2), amigo: true });
  }
  if (propone.ayuda && azar.probabilidad(I.ayuda)) {
    const a = alguno(
      lugares.filter(
        (id) =>
          necesidadDe(partida, id) >= I.necesita && !esRico(partida, { org, tipo: 'ayuda', a: id }),
      ),
    );
    if (a) van.push({ org, tipo: 'ayuda', a, nivel: azar.entero(1, 3), amigo: true });
  }
  if (propone.petroleo) {
    const precio = partida.combustibles?.lento.petroleo ?? 1;
    const [bajo, alto] = I.petroleo as [number, number];
    const nivel = precio < bajo ? -1 : precio > alto ? 1 : 0;
    if (nivel !== (partida.opep?.ritmo ?? 0))
      van.push({ org, tipo: 'petroleo', nivel, amigo: true });
  }
  if (propone.acuerdo && azar.probabilidad(I.acuerdo)) {
    // (Con más paro del normal, gastar a la vez; si no, otras cosas.)
    const mal = miembros.flatMap((id) => {
      const { economia } = partida.paises[id] ?? {};
      return economia ? [economia.paro - economia.paroEstructural] : [];
    });
    const media = mal.reduce((n, x) => n + x, 0) / Math.max(1, mal.length);
    const suyos = ACUERDOS_ORG.filter((x) => FICHAS_ORG[org].acuerdos.includes(x));
    const acuerdo =
      media > I.paro && suyos.includes('estimulo')
        ? 'estimulo'
        : alguno(suyos.filter((x) => x !== 'estimulo'));
    if (acuerdo) van.push({ org, tipo: 'acuerdo', acuerdo, amigo: true });
  }
  return van;
}
function proponenLosDemas(partida: Partida, azar: Azar): void {
  const [desde, hasta] = I.antes as [number, number];
  const ya = Object.entries(partida.pedidas ?? {}).filter(([, x]) => x > partida.fecha);
  if (ya.length) partida.pedidas = Object.fromEntries(ya);
  else delete partida.pedidas;
  for (const org of ORGS) {
    if (partida.propuestasOrg?.some((p) => p.org === org && p.de !== partida.jugador.paisId))
      continue;
    const dia = proximaReunionDe(org, partida.fecha, desde);
    const cerca = dias(partida.fecha, dia) <= hasta;
    for (const { amigo, de: suya, ...q } of candidatas(partida, org, azar)) {
      const enConsejo = reglaDe(q) === 'consejo';
      const clave = claveDeLaPropuesta(q);
      if ((!cerca && !enConsejo) || partida.pedidas?.[clave]) continue;
      const de = suya ?? autorDe(partida, q, amigo, azar);
      if (!de || de === partida.jugador.paisId || porQueNo(partida, de, q)) continue;
      const fecha = enConsejo ? cuandoSeVota(partida, q).fecha : dia;
      const p = montar(partida, de, q, fecha);
      // (A un amigo no se le castiga.)
      if (!amigo && relacionEntre(partida, de, q.a!) > I.amigos) continue;
      // (Casi nunca se propone lo que se va a perder.)
      const sale = probabilidadDeAprobar(partida, p, votosPrevistos(partida, p));
      if (sale < 0.35 && !suya && !azar.probabilidad(I.intenta)) continue;
      partida.pedidas = { ...partida.pedidas, [clave]: sumarMeses(partida.fecha, I.descanso) };
      const hecho = presentar(partida, de, q, fecha);
      if (hecho) avisar(partida, hecho, q.a === partida.jugador.paisId);
      break;
    }
  }
}
function loDeLaHistoria(partida: Partida, fecha: string): void {
  if (!partida.opciones.eventosHistoricos) return;
  for (const x of config.historia) {
    if (x.desde !== fecha || x.de === partida.jugador.paisId || !esOrg(x.org)) continue;
    const { nivel } = x as { nivel?: number };
    const q: QueSePide = {
      ...{ org: x.org, tipo: x.tipo as TipoPropuesta, a: x.a },
      ...(nivel ? { nivel } : {}),
    };
    // (Lo que de verdad pasó no espera a que se cumplan los requisitos: se miran el día que entra.)
    const no = porQueNo(partida, x.de, q);
    if (no && no !== 'requisitos') continue;
    const hecho = presentar(partida, x.de, q, x.fecha);
    const suya = partida.propuestasOrg!.find(
      (p) => p.org === x.org && p.tipo === x.tipo && p.de === x.de && p.a === x.a,
    )!;
    cambiarPropuesta(partida, suya.id, { otros: x.otros as unknown as Record<string, number> });
    if (hecho) avisar(partida, hecho, x.a === partida.jugador.paisId);
  }
}
export function propuestasCadaDia(partida: Partida, fecha: string, azar: Azar): void {
  loDeLaHistoria(partida, fecha);
  for (const p of partida.propuestasOrg?.filter((x) => x.fecha <= fecha) ?? [])
    votar(partida, p, azar);
}
export function propuestasCadaMes(partida: Partida, azar: Azar): void {
  for (const [id, hasta] of Object.entries(partida.favores ?? {}))
    if (hasta <= partida.fecha) {
      partida.favores = sin(partida.favores!, id);
    }
  if (partida.favores && !Object.keys(partida.favores).length) delete partida.favores;
  ceden(partida, azar);
  mesDeLaOpep(partida, azar);
  mesDeLasMisiones(partida, azar);
  mesDeLosConvenios(partida);
  ponerLoQueNotan(partida);
  proponenLosDemas(partida, azar);
}
