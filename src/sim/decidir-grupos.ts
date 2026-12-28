/**
 * Lo que se puede hacer por un grupo social (tarea f63-t3): reunirse con sus representantes, pactar con ellos
 * una mejora con fecha, darle una ayuda en dinero o hacer una campaña para explicarle lo que se hace.
 *
 * Nada es gratis: las reuniones ocupan un día y pueden salir mal, las ayudas y las campañas cuestan dinero, los
 * grupos de ideas contrarias se molestan y un pacto que no se cumple hace más daño que no haberlo firmado.
 * Los demás países también lo hacen, y tampoco cumplen siempre.
 *
 * Motor puro, sin interfaz; parámetros en «gestos» de src/sim/config/grupos.json.
 */
import { conDatos, type PaisConDatos } from './acontecimientos';
import type { Azar } from './azar';
import config from './config/grupos.json';
import { anotarDecision } from './decisiones-ia';
import { pibNominal } from './economia';
import { sumarMeses } from './efectos';
import {
  GRUPO,
  GRUPOS_SOCIALES,
  IMPORTA,
  motivosDelGrupo,
  pesosDe,
  tamanosDe,
  type GestoGrupo,
  type Grupo,
  type GruposPais,
  type PactoGrupo,
} from './grupos';
import type { Sistema } from './motor';
import type { Partida } from './partida';
import { salarioMedio } from './presupuesto';
import type { CambioDeGrupo, QuienGana } from './prever-grupos';
import { notasDeLosTemas, TEMAS, type Tema } from './temas-sociales';
import { impedimentoViaje, type ImpedimentoViaje } from './viajes';

const { reunion: R, pacto: P, ayuda: A, campana: C, molesta: M, ia: Q, enseguida } = config.gestos;

export type TamanoAyuda = keyof typeof A.tamanos;
export const TAMANOS_AYUDA = Object.keys(A.tamanos) as TamanoAyuda[];
export type NivelPacto = PactoGrupo['nivel'];
export const NIVELES_PACTO = Object.keys(P.niveles) as NivelPacto[];
export const PACTOS_A_LA_VEZ = P.maximo;

export type AccionGrupos =
  | { reunion: { con: Grupo; desde: string } }
  /** Anula una reunión: sienta mal. */
  | { anular: string }
  | { pacto: { con: Grupo; tema: Tema; nivel: NivelPacto } }
  | { ayuda: { con: Grupo; tamano: TamanoAyuda } }
  | { campana: { con: Grupo } };
export type ClaseGesto = 'reunion' | 'pacto' | 'ayuda' | 'campana';

/** Lo que se cuenta en las noticias. */
export interface HechoGesto {
  con: Grupo;
  que: GestoGrupo['que'];
  puntos: number;
  tema?: Tema;
  hasta?: string;
}

type ConGrupos = PaisConDatos & { grupos: GruposPais };
const conGrupos = (estado: unknown): estado is ConGrupos =>
  conDatos(estado as PaisConDatos) && Boolean((estado as PaisConDatos).grupos);
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const redondo = (n: number): number => Math.round(n * 10) / 10 + 0;

// ── Lo que se recuerda ──

/** Un gesto: parte se nota ya, y el resto en los meses siguientes, hasta que se olvida. */
function apuntarGesto(
  grupos: GruposPais,
  con: Grupo,
  que: GestoGrupo['que'],
  puntos: number,
  fecha: string,
  meses: number,
): void {
  if (Math.abs(puntos) < 0.05) return;
  grupos.gestos = [
    ...(grupos.gestos ?? []).filter((x) => x.hasta > fecha),
    { con, que, puntos: redondo(puntos), fecha, hasta: sumarMeses(fecha, meses) },
  ];
  grupos.contento = {
    ...grupos.contento,
    [con]: redondo(entre(grupos.contento[con] + enseguida * puntos, 0, 100)),
  };
}

/** A quién molesta que se haga algo por un grupo: a los de ideas contrarias, según lo que se haga. */
export function aQuienMolesta(grupo: Grupo, puntos: number): CambioDeGrupo[] {
  return GRUPOS_SOCIALES.flatMap((otro) => {
    const lejos = Math.abs(GRUPO[otro].ideologia - GRUPO[grupo].ideologia);
    if (otro === grupo || lejos < M.distancia) return [];
    return [{ grupo: otro, puntos: redondo((-M.parte * puntos * lejos) / 100) }];
  }).filter((x) => x.puntos < 0);
}
/** Quien quiere lo contrario de lo que se ha pactado. */
function enContra(grupo: Grupo, tema: Tema, puntos: number): CambioDeGrupo[] {
  const peso = (g: Grupo): number => IMPORTA[g].find(([t]) => t === tema)?.[1] ?? 0;
  const suyo = peso(grupo);
  return GRUPOS_SOCIALES.flatMap((otro) => {
    const n = peso(otro);
    if (otro === grupo || n * suyo >= 0) return [];
    return [{ grupo: otro, puntos: redondo((-puntos * Math.abs(n)) / Math.abs(suyo) / 2) }];
  }).filter((x) => x.puntos < 0);
}

// ── Lo que se puede hacer hoy ──

export type ImpedimentoGesto = 'descanso' | 'dinero' | 'maximo' | 'yaPactado' | 'enAgenda';
/** Desde cuándo se puede repetir algo con un grupo, o null si ya se puede. */
export function gestoDesde(
  { ultimos }: Pick<GruposPais, 'ultimos'>,
  clase: 'reunion' | 'ayuda' | 'campana',
  con: Grupo,
  fecha: string,
): string | null {
  const ultimo = ultimos?.[`${clase} ${con}`];
  const desde = ultimo ? sumarMeses(ultimo, config.gestos[clase].descanso) : null;
  return desde && desde > fecha ? desde : null;
}

const saldra = (
  k: { base: number; porContento: number; porPopularidad: number; limites: number[] },
  { popularidad, grupos, opinion }: ConGrupos,
  con: Grupo,
): number =>
  entre(
    k.base +
      k.porContento * (grupos.contento[con] - 50) +
      k.porPopularidad * ((opinion?.lider ?? popularidad) - 40),
    k.limites[0]!,
    k.limites[1]!,
  );

/** Un tema que un grupo quiere mejorar, y a cuánto habría que llegar en cada nivel. */
export interface TemaPactable {
  tema: Tema;
  /** Los puntos que le quita ahora. */
  quita: number;
  /** Los que ha ganado o perdido hace poco. */
  cambia: number;
  /** La nota de hoy, y si el grupo quiere que baje. */
  nota: number;
  baja: boolean;
}
/** Lo que se puede pactar con un grupo: lo que le importa y todavía puede mejorar, primero lo que más le quita. */
export function pactables(partida: Partida, pais: string, con: Grupo): TemaPactable[] {
  const estado = partida.paises[pais];
  if (!conGrupos(estado)) return [];
  const notas = notasDeLosTemas(estado, estado.grupos.base, pais, partida.fecha);
  const pesos = new Map(IMPORTA[con]);
  return motivosDelGrupo(partida, pais, con)
    .map(({ tema, va, cambia }) => {
      const nota = notas[TEMAS.indexOf(tema)]!;
      return { tema, quita: redondo(va + cambia), cambia, nota, baja: pesos.get(tema)! < 0 };
    })
    .filter(({ nota, baja }) => (baja ? -nota : nota) <= P.tope)
    .sort((a, b) => a.quita - b.quita);
}
/** Lo que tiene que mejorar un tema: los servicios cambian despacio, y las leyes, enseguida. */
export const loQuePideUnPacto = (tema: Tema, nivel: NivelPacto): number =>
  P.niveles[nivel].mejora * (P.deLey.temas.includes(tema) ? P.deLey.por : 1);

/** Lo que se ha avanzado en un pacto, de 0 a 1 (o más). */
export function avanceDelPacto(partida: Partida, pais: string, pacto: PactoGrupo): number {
  const estado = partida.paises[pais];
  if (!conGrupos(estado)) return 0;
  const nota = notasDeLosTemas(estado, estado.grupos.base, pais, partida.fecha)[
    TEMAS.indexOf(pacto.tema)
  ]!;
  return (nota - pacto.desde) / (pacto.meta - pacto.desde);
}

/** Lo que cuesta, lo que puede pasar y a quién molesta, antes de decidirlo. */
export interface GestoPrevisto {
  coste: number;
  /** La probabilidad de que salga bien (1: es seguro). */
  probabilidad: number;
  /** Lo que gana el grupo si sale bien, y lo que pierde si sale mal. */
  bien: number;
  mal: number;
  /** Quién gana y quién pierde si sale bien. */
  gana: QuienGana;
  impide: ImpedimentoGesto | null;
}
export type PideGesto =
  | { clase: 'reunion' | 'campana'; con: Grupo }
  | { clase: 'ayuda'; con: Grupo; tamano: TamanoAyuda }
  | { clase: 'pacto'; con: Grupo; tema: Tema; nivel: NivelPacto };

/** ¿Se pide algo que existe? */
const existe = (pide: PideGesto): boolean =>
  Boolean(GRUPO[pide.con]) &&
  (pide.clase !== 'ayuda' || TAMANOS_AYUDA.includes(pide.tamano)) &&
  (pide.clase !== 'pacto' ||
    (NIVELES_PACTO.includes(pide.nivel) && IMPORTA[pide.con].some(([tema]) => tema === pide.tema)));

export function preverGesto(partida: Partida, pais: string, pide: PideGesto): GestoPrevisto | null {
  const estado = partida.paises[pais];
  if (!conGrupos(estado) || !existe(pide)) return null;
  const { grupos, economia, presupuesto, tesoreria } = estado;
  const { con } = pide;
  let [coste, probabilidad] = [0, 1];
  let bien: number;
  let mal = 0;
  let otros: CambioDeGrupo[];
  let impide: ImpedimentoGesto | null = null;
  if (pide.clase === 'pacto') {
    const nivel = P.niveles[pide.nivel];
    [bien, mal] = [nivel.firma, nivel.incumple];
    otros = enContra(con, pide.tema, nivel.firma);
    const pactos = grupos.pactos ?? [];
    if (pactos.some((x) => x.con === con && x.tema === pide.tema)) impide = 'yaPactado';
    else if (pactos.length >= P.maximo) impide = 'maximo';
  } else {
    if (pide.clase === 'ayuda') {
      const { parte, puntos } = A.tamanos[pide.tamano];
      const mes = salarioMedio(presupuesto, economia) / 12;
      coste = Math.round(tamanosDe(estado, pais)[con] * parte * mes);
      const recientes = (grupos.gestos ?? []).filter(
        (x) => x.con === con && x.que === 'ayuda' && x.hasta > partida.fecha,
      ).length;
      bien = redondo(puntos * A.repetida ** recientes);
      otros = aQuienMolesta(con, bien);
    } else {
      const k = pide.clase === 'reunion' ? R : C;
      [bien, mal] = [k.bien, k.mal];
      probabilidad = Math.round(100 * saldra(k, estado, con)) / 100;
      if (pide.clase === 'campana') coste = Math.round(C.coste * pibNominal(economia));
      // (Reunirse también se ve: a los contrarios no les gusta, pero menos.)
      otros = aQuienMolesta(con, bien / 2);
    }
    if (gestoDesde(grupos, pide.clase, con, partida.fecha)) impide = 'descanso';
    else if (coste > tesoreria) impide = 'dinero';
    else if (pide.clase === 'reunion' && grupos.reuniones?.some((x) => x.con === con))
      impide = 'enAgenda';
  }
  const lista = [{ grupo: con, puntos: bien }, ...otros].sort((a, b) => b.puntos - a.puntos);
  const pesos = pesosDe(estado, pais);
  const media = redondo(lista.reduce((t, x) => t + x.puntos * pesos[x.grupo], 0));
  return { coste, probabilidad, bien, mal, gana: { grupos: lista, media }, impide };
}

/** Por qué no puede ser un día la reunión, o null si puede. */
export const impideElDia = (partida: Partida, desde: string): ImpedimentoViaje | null =>
  impedimentoViaje(partida, 'grupo', desde, 1);

// ── Lo que se hace ──

function contar(partida: Partida, pais: string, fecha: string, gesto: HechoGesto, coste = 0): void {
  // (Lo de los demás países no sale en las noticias: serían demasiadas.)
  if (pais !== partida.jugador.paisId) return;
  anotarDecision(partida, pais, 'gestoGrupo', { fecha, gesto, coste });
}
const conCelos = (grupos: GruposPais, otros: readonly CambioDeGrupo[], fecha: string): void => {
  for (const { grupo, puntos } of otros)
    apuntarGesto(grupos, grupo, 'celos', puntos, fecha, R.dura);
};
const usar = (grupos: GruposPais, clase: string, con: Grupo, fecha: string): void => {
  grupos.ultimos = { ...grupos.ultimos, [`${clase} ${con}`]: fecha };
};

/** Hace una ayuda, una campaña o un pacto. Dice si se ha podido. */
function hacerGesto(
  partida: Partida,
  pais: string,
  pide: Exclude<PideGesto, { clase: 'reunion' | 'campana' }> | { clase: 'campana'; con: Grupo },
  fecha: string,
  azar: Azar,
): boolean {
  const previsto = preverGesto(partida, pais, pide);
  if (!previsto || previsto.impide) return false;
  const estado = partida.paises[pais] as ConGrupos;
  const { grupos } = estado;
  const { con } = pide;
  const otros = previsto.gana.grupos.filter((x) => x.grupo !== con);
  estado.tesoreria -= previsto.coste;
  if (pide.clase === 'pacto') {
    const pactable = pactables(partida, pais, con).find((x) => x.tema === pide.tema);
    const nivel = P.niveles[pide.nivel];
    if (!pactable) return false;
    const hasta = sumarMeses(fecha, nivel.meses);
    const pacto: PactoGrupo = {
      id: `${con}-${pide.tema}-${fecha}`,
      ...{ con, tema: pide.tema, nivel: pide.nivel, firmado: fecha, hasta },
      desde: pactable.nota,
      meta: redondo(
        pactable.nota + (pactable.baja ? -1 : 1) * loQuePideUnPacto(pide.tema, pide.nivel),
      ),
    };
    grupos.pactos = [...(grupos.pactos ?? []), pacto];
    apuntarGesto(grupos, con, 'pacto', nivel.firma, fecha, nivel.meses);
    conCelos(grupos, otros, fecha);
    contar(partida, pais, fecha, {
      con,
      que: 'pacto',
      puntos: nivel.firma,
      tema: pide.tema,
      hasta,
    });
    return true;
  }
  usar(grupos, pide.clase, con, fecha);
  if (pide.clase === 'ayuda') {
    apuntarGesto(grupos, con, 'ayuda', previsto.bien, fecha, A.dura);
    conCelos(grupos, otros, fecha);
    contar(partida, pais, fecha, { con, que: 'ayuda', puntos: previsto.bien }, previsto.coste);
    return true;
  }
  const bien = azar.probabilidad(previsto.probabilidad);
  const [que, puntos] = bien
    ? (['campanaBien', previsto.bien] as const)
    : (['campanaMal', previsto.mal] as const);
  apuntarGesto(grupos, con, que, puntos, fecha, C.dura);
  if (bien) conCelos(grupos, otros, fecha);
  contar(partida, pais, fecha, { con, que, puntos }, previsto.coste);
  return true;
}

/** Aplica lo que decide el jugador; dice si se ha podido. */
export function decidirGrupos(
  partida: Partida,
  pais: string,
  accion: AccionGrupos,
  azar: Azar,
): boolean {
  const estado = partida.paises[pais];
  if (!conGrupos(estado)) return false;
  const { grupos } = estado;
  const { fecha } = partida;
  if ('reunion' in accion) {
    const { con, desde } = accion.reunion;
    const previsto = preverGesto(partida, pais, { clase: 'reunion', con });
    if (!previsto || previsto.impide || impideElDia(partida, desde)) return false;
    grupos.reuniones = [...(grupos.reuniones ?? []), { id: `grupo-${con}-${desde}`, con, desde }];
    return true;
  }
  if ('anular' in accion) {
    const reunion = grupos.reuniones?.find((x) => x.id === accion.anular);
    if (!reunion) return false;
    quitarReunion(grupos, reunion.id);
    apuntarGesto(grupos, reunion.con, 'reunionMal', R.mal / 2, fecha, R.dura);
    return true;
  }
  if ('pacto' in accion)
    return hacerGesto(partida, pais, { clase: 'pacto', ...accion.pacto }, fecha, azar);
  if ('ayuda' in accion) {
    return hacerGesto(partida, pais, { clase: 'ayuda', ...accion.ayuda }, fecha, azar);
  }
  return hacerGesto(partida, pais, { clase: 'campana', ...accion.campana }, fecha, azar);
}
function quitarReunion(grupos: GruposPais, id: string): void {
  grupos.reuniones = grupos.reuniones!.filter((x) => x.id !== id);
  if (grupos.reuniones.length === 0) delete grupos.reuniones;
}

// ── Lo que pasa cada día ──

/** El día de la reunión: sale bien o mal, según lo contento que está el grupo y la popularidad. */
function celebrarReuniones(partida: Partida, pais: string, fecha: string, azar: Azar): void {
  const estado = partida.paises[pais] as ConGrupos;
  const { grupos } = estado;
  for (const { id, con } of (grupos.reuniones ?? []).filter((x) => x.desde <= fecha)) {
    quitarReunion(grupos, id);
    usar(grupos, 'reunion', con, fecha);
    const bien = azar.probabilidad(saldra(R, estado, con));
    const [que, puntos] = bien
      ? (['reunionBien', R.bien] as const)
      : (['reunionMal', R.mal] as const);
    apuntarGesto(grupos, con, que, puntos, fecha, R.dura);
    if (bien) conCelos(grupos, aQuienMolesta(con, R.bien / 2), fecha);
    contar(partida, pais, fecha, { con, que, puntos });
  }
}
/** Al llegar la fecha, o antes si ya se ha conseguido, se mira si se ha cumplido lo pactado. */
function mirarPactos(partida: Partida, pais: string, fecha: string, azar: Azar): void {
  const { grupos } = partida.paises[pais] as ConGrupos;
  for (const pacto of grupos.pactos ?? []) {
    let cumple = avanceDelPacto(partida, pais, pacto) >= 1;
    if (!cumple && fecha >= pacto.hasta) cumple = pagaLaIa(partida, pais, pacto, azar);
    // (Antes de que acabe el plazo solo vale si aguanta: se mira en la segunda mitad.)
    const mitad = sumarMeses(pacto.firmado, P.niveles[pacto.nivel].meses / 2);
    if (fecha < pacto.hasta && !(cumple && fecha >= mitad)) continue;
    grupos.pactos = grupos.pactos!.filter((x) => x !== pacto);
    const nivel = P.niveles[pacto.nivel];
    const [que, puntos] = cumple
      ? (['cumplido', nivel.cumple] as const)
      : (['incumplido', nivel.incumple] as const);
    apuntarGesto(grupos, pacto.con, que, puntos, fecha, P.dura);
    contar(partida, pais, fecha, { con: pacto.con, que, puntos, tema: pacto.tema });
  }
  if (grupos.pactos?.length === 0) delete grupos.pactos;
}
/** Otro gobierno que no llega a tiempo puede poner dinero en el último momento, si lo tiene. */
function pagaLaIa(partida: Partida, pais: string, { con }: PactoGrupo, azar: Azar): boolean {
  if (pais === partida.jugador.paisId || !azar.probabilidad(Q.pagaPacto)) return false;
  const coste = preverGesto(partida, pais, { clase: 'ayuda', con, tamano: 'media' })!.coste;
  const estado = partida.paises[pais] as ConGrupos;
  if (coste * Q.tesoreria > estado.tesoreria) return false;
  estado.tesoreria -= coste;
  return true;
}
/** Los demás gobiernos también intentan contentar a quien peor está: a veces con dinero, a veces con promesas. */
function decideLaIa(partida: Partida, pais: string, fecha: string, azar: Azar): void {
  if (!azar.probabilidad(Q.probabilidad)) return;
  const { grupos, tesoreria } = partida.paises[pais] as ConGrupos;
  const malo = (g: Grupo): number => (50 - grupos.contento[g]) * (30 + GRUPO[g].moviliza);
  const con = [...GRUPOS_SOCIALES].sort((a, b) => malo(b) - malo(a))[0]!;
  if (grupos.contento[con] > Q.desde) return;
  const ayuda = { clase: 'ayuda', con, tamano: 'pequena' } as const;
  const coste = preverGesto(partida, pais, ayuda)?.coste ?? Infinity;
  if (coste * Q.tesoreria < tesoreria && azar.probabilidad(0.4)) {
    hacerGesto(partida, pais, ayuda, fecha, azar);
    return;
  }
  // (Promete lo que parece que ya va a mejor: aun así, muchas veces se queda en promesa.)
  const [tema] = pactables(partida, pais, con).sort((a, b) => b.cambia - a.cambia);
  if (tema && azar.probabilidad(0.5)) {
    const nivel = azar.probabilidad(0.6) ? 'modesto' : 'importante';
    hacerGesto(partida, pais, { clase: 'pacto', con, tema: tema.tema, nivel }, fecha, azar);
  } else hacerGesto(partida, pais, { clase: 'campana', con }, fecha, azar);
}

/** Sistema de lo que se hace por los grupos: las reuniones y los plazos, cada día; los demás países, cada mes. */
export const sistemaGestos: Sistema = (pasos, partida, azar) => {
  const { paisId } = partida.jugador;
  for (const { ritmo, fecha } of pasos) {
    if (ritmo === 'diario' && conGrupos(partida.paises[paisId])) {
      celebrarReuniones(partida, paisId, fecha, azar);
      mirarPactos(partida, paisId, fecha, azar);
    }
    if (ritmo !== 'mensual') continue;
    for (const [pais, estado] of Object.entries(partida.paises)) {
      if (pais === paisId || !conGrupos(estado)) continue;
      mirarPactos(partida, pais, fecha, azar);
      decideLaIa(partida, pais, fecha, azar);
    }
  }
};
