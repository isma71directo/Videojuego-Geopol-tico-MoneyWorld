/**
 * Lo que se decide en la diplomacia (Fase 59): abrir y cerrar embajadas, contratar diplomáticos, organizar visitas y cumbres, y
 * contestar a quien pide una visita o invita a una cumbre. Y lo que pasa cada día y cada mes por ello.
 *
 * Nada es gratis: las embajadas y los diplomáticos cuestan dinero todos los meses, cerrar una molesta, y una visita o una cumbre
 * pueden salir mal. Motor puro, sin interfaz; parámetros en src/sim/config/diplomacia.json.
 */
import { avisar, conDatos, type Acontecimiento, type TipoHecho } from './acontecimientos';
import type { Azar } from './azar';
import { conComercio } from './comercio';
import config from './config/diplomacia.json';
import type { HechoFondos } from './fondos-union';
import type { HechoCredito } from './banco-mundial';
import type { HechoDefensa } from './defensa-comun';
import type { HechoGasto } from './limite-gasto';
import type { HechoMiembro } from './decidir-miembros';
import type { HechoOrg } from './decidir-propuestas';
import type { HechoEleccion } from './elecciones-organizaciones';
import { celebrarCumbre, preverCumbre, quienInvita, type NoViene } from './cumbres';
import { sumarDias, sumarMeses } from './efectos';
import {
  diplomaticosDe2010,
  dondeHaCambiado,
  embajadaDe,
  escalaDe,
  loQueCuestanLasEmbajadas,
  NIVELES_EMBAJADA,
  olvidarEmbajadas,
  ponerEmbajada,
  preverEmbajada,
  preverPlazas,
  ventasPorEmbajada,
  type NivelEmbajada,
} from './embajadas';
import type { Sistema } from './motor';
import {
  costeDeLoQuePiden,
  decidirPactos,
  pactosCadaDia,
  pactosCadaMes,
  quienPidePacto,
  responderPacto,
  type AccionPactos,
} from './decidir-pactos';
import { elOtro, pactosDe, ventasPorPacto, type TipoPacto } from './pactos-paises';
import {
  decidirTension,
  esDeTension,
  tensionCadaDia,
  tensionCadaMes,
  type AccionTension,
  type ClaseAyuda,
} from './decidir-tension';
import type { Partida } from './partida';
import {
  conQuienHayTension,
  ventasPorTension,
  type MotivoTension,
  type NivelTension,
} from './tension';
import { apuntarEntre, relacionEntre } from './relaciones';
import {
  DISCURSOS,
  impedimentoViaje,
  MOTIVOS_VISITA,
  primerDiaLibre,
  TEMAS_CUMBRE,
  type DiplomaciaPais,
  type Invitacion,
  type Discurso,
  type MotivoVisita,
  type SentidoVisita,
  type TemaCumbre,
} from './viajes';
import {
  anotarDiplomacia,
  celebrarVisita,
  costeDeLaVisita,
  preverVisita,
  quienPideVisita,
  seVisitan,
  type ComoSale,
  type PideVisita,
} from './visitas';

const { embajadas: E, visitas: V, cumbres: C } = config;

export type AccionDiplomacia =
  | AccionPactos
  | AccionTension
  | { embajada: { en: string; nivel: NivelEmbajada } }
  | { plazas: true }
  | { visita: PideVisita & { desde: string } }
  | { cumbre: { tema: TemaCumbre; quienes: string[]; desde: string } }
  /** Cancela una visita o una cumbre de la agenda. */
  | { cancela: string }
  /** Contesta a quien pide una visita o invita a una cumbre. */
  | { responde: { id: string; si: boolean } };

/** Lo que cuenta una noticia de la diplomacia. */
export interface HechoDiplomacia {
  /** Lo que se propone o se vota en una organización (Fase 61). */
  organizacion?: HechoOrg;
  /** Entrar o salir de una organización, y las elecciones a sus cargos. */
  miembro?: HechoMiembro;
  eleccion?: HechoEleccion;
  /** Los fondos de la Unión Europea y su límite de gasto (Fase 62). */
  fondos?: HechoFondos;
  gasto?: HechoGasto;
  /** El gasto en defensa que pide una alianza y un préstamo del Banco Mundial (Fase 62). */
  defensa?: HechoDefensa;
  credito?: HechoCredito;
  con?: string;
  nivel?: NivelEmbajada;
  antes?: NivelEmbajada;
  /** Si la embajada es la que abre el otro país en el del jugador. */
  ajena?: true;
  sentido?: SentidoVisita;
  motivo?: MotivoVisita;
  dice?: Discurso;
  como?: ComoSale;
  tema?: TemaCumbre;
  sede?: string;
  quienes?: string[];
  cuantas?: number;
  /** Un pacto; o lo que piden: uno nuevo, ayuda (y por qué) o a alguien que huyó. */
  pacto?: TipoPacto;
  pide?: 'pacto' | 'apoyo' | 'extradita';
  hecho?: TipoHecho;
  /** El otro país de un conflicto, o el que considera suyo un Estado; y si se reconoce o se deja de reconocer. */
  y?: string;
  si?: boolean;
  /** La presión: el paso de ahora y el de antes, si el otro hace lo mismo y por qué era. */
  paso?: NivelTension;
  pasoAntes?: NivelTension;
  responde?: true;
  porque?: MotivoTension;
  /** Lo que se manda, y el dinero que se da o se perdona. */
  ayuda?: ClaseAyuda;
  dinero?: number;
  /** Hasta cuándo se puede contestar, y el día que propone. */
  hasta?: string;
  desde?: string;
}
export type { NoViene };

/** Pone los diplomáticos del país del jugador (partidas nuevas y guardadas antes de la 0.60). */
export function ponerDiplomacia(partida: Partida): void {
  const { paisId } = partida.jugador;
  const estado = partida.paises[paisId];
  if (!estado || estado.diplomacia) return;
  estado.diplomacia = { diplomaticos: diplomaticosDe2010(partida, paisId) };
}

// ── Decidir ──

const loQuePasaAlCerrar = (partida: Partida, pais: string, en: string): void => {
  const [puntos, meses] = E.cierra as [number, number];
  apuntarEntre(partida, pais, en, { tipo: 'embajadaMenos', puntos, meses });
};
export function decidirDiplomacia(
  partida: Partida,
  pais: string,
  accion: AccionDiplomacia,
  azar: Azar,
): Acontecimiento | boolean {
  const estado = partida.paises[pais];
  const suya = estado?.diplomacia;
  if (!conDatos(estado) || !suya) return false;
  const { fecha } = partida;
  if ('embajada' in accion) {
    const { en, nivel } = accion.embajada;
    if (!NIVELES_EMBAJADA.includes(nivel) || !partida.paises[en]) return false;
    const p = preverEmbajada(partida, pais, en, nivel);
    if (p.no) return false;
    estado.tesoreria -= p.coste;
    ponerEmbajada(partida, pais, en, nivel);
    if (nivel < p.hoy) loQuePasaAlCerrar(partida, pais, en);
    ponerLoQueVenden(partida, pais);
    return anotarDiplomacia(
      partida,
      pais,
      'embajada',
      { con: en, nivel, antes: p.hoy },
      { coste: p.coste, intensidad: 1 },
    );
  }
  if ('plazas' in accion) {
    const p = preverPlazas(partida, pais);
    if (p.no) return false;
    estado.tesoreria -= p.coste;
    suya.plazas = { cuantas: p.cuantas, llegan: sumarMeses(fecha, p.meses) };
    return true;
  }
  if ('visita' in accion) {
    const { con, sentido, motivo, dice, desde } = accion.visita;
    if (!partida.paises[con]?.economia || !(sentido === 'va' || sentido === 'viene')) return false;
    if (!MOTIVOS_VISITA.includes(motivo) || !DISCURSOS.includes(dice)) return false;
    const p = preverVisita(partida, pais, { con, sentido, motivo, dice });
    if (p.no || impedimentoViaje(partida, 'visita', desde, p.dias)) return false;
    estado.tesoreria -= p.coste;
    const id = `visita-${con}-${desde}`;
    suya.visitas = [
      ...(suya.visitas ?? []),
      { id, con, sentido, motivo, dice, desde, dias: p.dias, coste: Math.round(p.coste) },
    ];
    return true;
  }
  if ('cumbre' in accion) {
    const { tema, desde } = accion.cumbre;
    const quienes = [...new Set(accion.cumbre.quienes)].filter(
      (x) => x !== pais && partida.paises[x]?.economia,
    );
    if (!TEMAS_CUMBRE.includes(tema)) return false;
    const p = preverCumbre(partida, pais, tema, quienes);
    if (p.no || impedimentoViaje(partida, 'cumbre', desde, p.dias)) return false;
    estado.tesoreria -= p.coste;
    suya.cumbres = [
      ...(suya.cumbres ?? []),
      {
        ...{ id: `cumbre-${desde}`, sede: pais, tema, quienes: p.vienen, desde, dias: p.dias },
        coste: Math.round(p.coste),
      },
    ];
    return true;
  }
  if ('cancela' in accion) return cancelar(partida, suya, accion.cancela);
  if ('pacto' in accion || 'dejaTrato' in accion || 'rompePacto' in accion)
    return decidirPactos(partida, accion, azar);
  if (esDeTension(accion)) return decidirTension(partida, accion, azar);
  const { id, si } = accion.responde;
  return (
    typeof si === 'boolean' && suya.invitacion?.id === id && responder(partida, suya, si, azar)
  );
}
/** Cancelar una visita o una cumbre: se pierde parte del dinero y les sienta mal. */
export const LO_QUE_VUELVE = 0.5;
function cancelar(partida: Partida, suya: DiplomaciaPais, id: string): boolean {
  const pais = partida.jugador.paisId;
  const visita = suya.visitas?.find((x) => x.id === id);
  const cumbre = suya.cumbres?.find((x) => x.id === id);
  const [puntos, meses] = V.pide.rechaza as [number, number];
  const molestar = (con: string): void =>
    apuntarEntre(partida, pais, con, { tipo: 'visitaCancelada', puntos, meses });
  if (visita) {
    suya.visitas = suya.visitas!.filter((x) => x !== visita);
    if (!suya.visitas.length) delete suya.visitas;
    molestar(visita.con);
  } else if (cumbre) {
    suya.cumbres = suya.cumbres!.filter((x) => x !== cumbre);
    if (!suya.cumbres.length) delete suya.cumbres;
    for (const x of cumbre.sede === pais ? cumbre.quienes : [cumbre.sede]) molestar(x);
  } else return false;
  partida.paises[pais]!.tesoreria += LO_QUE_VUELVE * (visita ?? cumbre)!.coste;
  return true;
}
/** El día en el que sería lo que propone la invitación: el suyo o el primero libre después. */
export function diaDeLaInvitacion(
  partida: Partida,
  { clase, desde }: Pick<Invitacion, 'clase' | 'desde'>,
): string | null {
  if (clase !== 'visita' && clase !== 'cumbre') return partida.fecha;
  const dias = clase === 'visita' ? V.dias.viene : C.dias;
  // (La fecha de una cumbre no la pone quien va.)
  if (clase === 'cumbre') {
    const impide = impedimentoViaje(partida, 'cumbre', desde, dias);
    return impide === 'ocupado' || impide === 'pasado' ? null : desde;
  }
  return primerDiaLibre(partida, 'visita', dias, desde);
}
/** Lo que cuesta decir que sí. */
export function costeDeLaInvitacion(
  partida: Partida,
  invitacion: NonNullable<DiplomaciaPais['invitacion']>,
): number {
  if (invitacion.clase !== 'visita' && invitacion.clase !== 'cumbre')
    return costeDeLoQuePiden(partida, invitacion);
  return invitacion.clase === 'visita'
    ? costeDeLaVisita(partida, 'viene', invitacion.motivo)
    : C.invitan.coste * Math.max(0.25, escalaDe(partida.paises[partida.jugador.paisId]!));
}
function responder(partida: Partida, suya: DiplomaciaPais, si: boolean, azar: Azar): boolean {
  const pais = partida.jugador.paisId;
  const estado = partida.paises[pais]!;
  const x = suya.invitacion!;
  if (x.clase !== 'visita' && x.clase !== 'cumbre')
    return responderPacto(partida, suya, x, si, azar);
  if (!si) {
    const [puntos, meses] = (x.clase === 'visita' ? V.pide.rechaza : C.invitan.noVa) as [
      number,
      number,
    ];
    apuntarEntre(partida, pais, x.de, { tipo: 'noAcepta', puntos, meses });
    delete suya.invitacion;
    return true;
  }
  const desde = diaDeLaInvitacion(partida, x);
  const coste = costeDeLaInvitacion(partida, x);
  if (!desde || estado.tesoreria < coste) return false;
  estado.tesoreria -= coste;
  delete suya.invitacion;
  if (x.clase === 'visita') {
    suya.visitas = [
      ...(suya.visitas ?? []),
      {
        ...{ id: `visita-${x.de}-${desde}`, con: x.de, sentido: 'viene', motivo: x.motivo },
        ...{ dice: 'cordial', desde, dias: V.dias.viene, coste: Math.round(coste), pedida: true },
      },
    ];
    return true;
  }
  const [puntos, meses] = C.invitan.va as [number, number];
  apuntarEntre(partida, pais, x.de, { tipo: 'aceptaInvitacion', puntos, meses });
  suya.cumbres = [
    ...(suya.cumbres ?? []),
    {
      ...{ id: `cumbre-${x.de}-${desde}`, sede: x.de, tema: x.tema, quienes: x.quienes, desde },
      ...{ dias: C.dias, coste: Math.round(coste) },
    },
  ];
  return true;
}

// ── Cada día y cada mes ──

/** Lo que venden de más (o de menos) por sus embajadas (y los pactos). */
export function ponerLoQueVenden(partida: Partida, pais: string): void {
  const estado = partida.paises[pais];
  if (!conComercio(estado)) return;
  const suma = (...x: [Partida, string, string]): number =>
    Math.round(1e5 * (ventasPorEmbajada(...x) + ventasPorPacto(...x) + ventasPorTension(...x))) /
    1e5;
  const con = pactosDe(partida, pais).map((p) => elOtro(p, pais));
  const cerca = [
    ...new Set([...dondeHaCambiado(partida, pais), ...con, ...conQuienHayTension(partida, pais)]),
  ]
    .map((en) => [en, suma(partida, pais, en)] as const)
    .filter(([, n]) => n);
  if (cerca.length) estado.comercio.cerca = Object.fromEntries(cerca);
  else delete estado.comercio.cerca;
}
/** El otro país también abre o amplía la suya, si se llevan bien. */
function responden(partida: Partida, azar: Azar): void {
  const pais = partida.jugador.paisId;
  for (const con of dondeHaCambiado(partida, pais)) {
    const [mia, suya] = [embajadaDe(partida, pais, con), embajadaDe(partida, con, pais)];
    if (mia <= suya || mia <= 1) continue;
    if (!azar.probabilidad(E.responde.mes)) continue;
    if (relacionEntre(partida, pais, con) < E.responde.relacion) continue;
    const nivel = (suya + 1) as NivelEmbajada;
    ponerEmbajada(partida, con, pais, nivel);
    anotarDiplomacia(
      partida,
      pais,
      'embajada',
      { con, nivel, antes: suya, ajena: true },
      { intensidad: 1 },
    );
  }
}
/** Alguien pide una visita o invita a una cumbre: pocas veces, y de una en una. */
function invitan(partida: Partida, azar: Azar): void {
  const pais = partida.jugador.paisId;
  const suya = partida.paises[pais]!.diplomacia!;
  const { fecha } = partida;
  if (suya.invitacion || (suya.pidieron && sumarMeses(suya.pidieron, V.pide.descanso) > fecha))
    return;
  const pide = quienPidePacto(partida, azar);
  if (pide) {
    suya.invitacion = pide;
    suya.pidieron = fecha;
    const { de, hasta } = pide;
    const hecho = anotarDiplomacia(
      partida,
      pais,
      'pactoPide',
      {
        ...{ con: de, hasta, pide: pide.clase },
        ...(pide.clase === 'pacto' ? { pacto: pide.pacto } : {}),
        ...(pide.clase === 'apoyo' ? { hecho: pide.hecho } : {}),
      },
      { intensidad: pide.clase === 'apoyo' ? 3 : 1 },
    );
    avisar(partida, hecho, pide.clase === 'apoyo');
    return;
  }
  const visita = quienPideVisita(partida, azar);
  const cumbre = visita ? null : quienInvita(partida, azar);
  const { de } = visita ?? cumbre ?? {};
  if (!de) return;
  const hasta = sumarDias(fecha, V.pide.dias);
  const desde = sumarDias(fecha, visita ? 45 : C.antelacion + azar.entero(10, 60));
  const id = `invita-${de}-${fecha}`;
  suya.invitacion = visita
    ? { id, de, desde, hasta, clase: 'visita', motivo: visita.motivo }
    : { id, de, desde, hasta, clase: 'cumbre', tema: cumbre!.tema, quienes: cumbre!.quienes };
  suya.pidieron = fecha;
  const hecho = anotarDiplomacia(
    partida,
    pais,
    visita ? 'visitaPedida' : 'cumbreInvitacion',
    {
      ...{ con: de, hasta, desde },
      ...(visita ? { motivo: visita.motivo } : { tema: cumbre!.tema, quienes: cumbre!.quienes }),
    },
    { intensidad: 1 },
  );
  avisar(partida, hecho, false);
}
function cadaDia(partida: Partida, fecha: string, azar: Azar): void {
  const suya = partida.paises[partida.jugador.paisId]?.diplomacia;
  if (!suya) return;
  for (const visita of suya.visitas?.filter((x) => x.desde <= fecha) ?? []) {
    suya.visitas = suya.visitas!.filter((x) => x !== visita);
    if (!suya.visitas.length) delete suya.visitas;
    avisar(partida, celebrarVisita(partida, visita, azar), false);
  }
  for (const cumbre of suya.cumbres?.filter((x) => x.desde <= fecha) ?? []) {
    suya.cumbres = suya.cumbres!.filter((x) => x !== cumbre);
    if (!suya.cumbres.length) delete suya.cumbres;
    avisar(partida, celebrarCumbre(partida, cumbre, azar), cumbre.sede === partida.jugador.paisId);
  }
  // (No contestar es decir que no.)
  if (suya.invitacion && suya.invitacion.hasta < fecha) responder(partida, suya, false, azar);
  pactosCadaDia(partida, fecha, azar);
  tensionCadaDia(partida, fecha, azar);
}
function cadaMes(partida: Partida, azar: Azar): void {
  const pais = partida.jugador.paisId;
  const estado = partida.paises[pais];
  const suya = estado?.diplomacia;
  if (suya && conDatos(estado)) {
    if (suya.plazas && suya.plazas.llegan <= partida.fecha) {
      suya.diplomaticos += suya.plazas.cuantas;
      delete suya.plazas;
    }
    estado.tesoreria -= loQueCuestanLasEmbajadas(partida, pais);
    for (const [con, { hasta }] of Object.entries(suya.facilita ?? {}))
      if (hasta <= partida.fecha) delete suya.facilita![con];
    if (suya.facilita && !Object.keys(suya.facilita).length) delete suya.facilita;
    responden(partida, azar);
    invitan(partida, azar);
  }
  pactosCadaMes(partida, azar);
  tensionCadaMes(partida, azar);
  seVisitan(partida, azar);
  olvidarEmbajadas(partida);
  const cambian = new Set([
    ...Object.keys(partida.embajadas ?? {}).map((x) => x.split('>')[0]!),
    ...(partida.pactos ?? []).filter((p) => p.tipo === 'energia').flatMap((p) => p.entre),
    ...Object.keys(partida.tension ?? {}).flatMap((x) => x.split('>')),
  ]);
  for (const [id, x] of Object.entries(partida.paises))
    if (cambian.has(id) || x.comercio?.cerca) ponerLoQueVenden(partida, id);
}
export const sistemaDiplomacia: Sistema = (pasos, partida, azar) => {
  for (const { ritmo, fecha } of pasos) {
    if (ritmo === 'diario') cadaDia(partida, fecha, azar);
    else if (ritmo === 'mensual') cadaMes(partida, azar);
  }
};
