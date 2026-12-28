/**
 * Hablar a la población (Fase 64, tarea f64-t2): el líder da un discurso sobre algo que preocupa, para destacarlo,
 * defender lo que se ha hecho o quitarle importancia.
 *
 * Va en la agenda, ocupa un día y puede salir mal: es más difícil cuanto peor va el tema y menos popular es el
 * líder. Cambia lo que se habla del tema unos meses, y con ello lo que pesa en cada grupo social: destacar lo que
 * va bien ayuda, y destacar lo que va mal, no. Los demás países también lo hacen.
 *
 * Motor puro, sin interfaz; parámetros en «hablar» de src/sim/config/opinion.json.
 */
import { cambiarPopularidad } from './acontecimientos';
import type { Azar } from './azar';
import config from './config/opinion.json';
import { anotarDecision } from './decisiones-ia';
import { durezaDe } from './economia';
import { sumarMeses } from './efectos';
import { GRUPOS_SOCIALES, haciaDonde, pesosDe, puntosDeGestos } from './grupos';
import type { Sistema } from './motor';
import {
  conOpinion,
  loQuePesan,
  quienLoNombra,
  type ConOpinion,
  type DiscursoPendiente,
  type Foco,
  type ModoHablar,
} from './opinion';
import type { Partida } from './partida';
import {
  LUGAR_DE,
  notaDePreocupacion,
  PREOCUPACION,
  PREOCUPACIONES,
  type Preocupacion,
} from './preocupaciones';
import type { QuienGana } from './prever-grupos';
import { notasDeLosTemas } from './temas-sociales';
import { impedimentoViaje, type ImpedimentoViaje } from './viajes';

const H = config.hablar;
export const MODOS_HABLAR = Object.keys(H.modos) as ModoHablar[];

export type AccionOpinion =
  | { discurso: { sobre: Preocupacion; como: ModoHablar; desde: string } }
  /** Quita de la agenda el discurso pendiente. */
  | { anular: string };

/** Lo que se cuenta en las noticias. */
export interface HechoDiscurso {
  sobre: Preocupacion;
  como: ModoHablar;
  bien: boolean;
  lider: number;
}
interface Efecto {
  lider: number;
  popularidad: number;
  foco: number;
}
export interface DiscursoPrevisto {
  probabilidad: number;
  /** La nota del tema hoy (de −50 a 50) y lo que ha cambiado hace poco. */
  nota: number;
  cambia: number;
  bien: Efecto;
  mal: Efecto;
  /** Quién gana y quién pierde al hablarse más o menos de ello, si sale bien y si sale mal. */
  gana: { bien: QuienGana; mal: QuienGana };
  impide: 'enAgenda' | 'descanso' | null;
  /** Desde cuándo se puede dar otro. */
  desde: string | null;
}
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const redondo = (n: number): number => Math.round(n * 10) / 10 + 0;

/** Los focos que quedan si se habla de algo hoy: solo cuenta lo último que se ha dicho de cada tema. */
const conFoco = (
  focos: readonly Foco[] | undefined,
  sobre: Preocupacion,
  como: ModoHablar,
  puntos: number,
  fecha: string,
): Foco[] => [
  ...(focos ?? []).filter((x) => x.sobre !== sobre && x.hasta > fecha),
  { sobre, como, puntos, fecha, hasta: sumarMeses(fecha, H.dura) },
];

/** Lo que cambia cada grupo si se habla más o menos de un tema. */
function quienGana(
  partida: Partida,
  pais: string,
  sobre: Preocupacion,
  como: ModoHablar,
  puntos: number,
): QuienGana {
  const estado = partida.paises[pais] as ConOpinion;
  const { grupos, opinion } = estado;
  const { fecha } = partida;
  const dureza = durezaDe(partida.opciones.dificultad);
  const notas = notasDeLosTemas(estado, grupos.base, pais, fecha);
  const [antes, despues] = [
    opinion,
    { ...opinion, focos: conFoco(opinion.focos, sobre, como, puntos, fecha) },
  ].map((x) => {
    const { todos } = quienLoNombra({ ...estado, opinion: x }, pais, fecha);
    const pesan = loQuePesan(todos, opinion.base);
    return GRUPOS_SOCIALES.map((g) =>
      haciaDonde(g, notas, grupos.normal, dureza, puntosDeGestos(grupos, g, fecha), pesan),
    );
  });
  const pesos = pesosDe(estado, pais);
  const lista = GRUPOS_SOCIALES.map((grupo, i) => ({ grupo, puntos: despues![i]! - antes![i]! }));
  return {
    grupos: lista
      .map(({ grupo, puntos: n }) => ({ grupo, puntos: redondo(n) }))
      .filter(({ puntos: n }) => Math.abs(n) >= 0.1)
      .sort((a, b) => b.puntos - a.puntos),
    media: redondo(lista.reduce((t, { grupo, puntos: n }) => t + n * pesos[grupo], 0)),
  };
}

const probabilidadDe = (
  { opinion }: ConOpinion,
  como: ModoHablar,
  nota: number,
  cambia: number,
): number => {
  const m = H.modos[como];
  const n = m.base + m.porNota * nota + m.porCambio * cambia + H.porLider * (opinion.lider - 40);
  return Math.round(100 * entre(n, H.limites[0]!, H.limites[1]!)) / 100;
};
/** La nota de un tema hoy, y lo que ha cambiado frente a lo que ya se daba por normal. */
export function comoVa(
  partida: Partida,
  pais: string,
): Record<Preocupacion, [nota: number, cambia: number]> {
  const estado = partida.paises[pais] as ConOpinion;
  const { grupos } = estado;
  const notas = notasDeLosTemas(estado, grupos.base, pais, partida.fecha);
  return Object.fromEntries(
    PREOCUPACIONES.map((p) => {
      const nota = notaDePreocupacion(notas, p);
      return [p, [redondo(nota), redondo(nota - notaDePreocupacion(grupos.normal, p))]];
    }),
  ) as Record<Preocupacion, [number, number]>;
}

export function preverDiscurso(
  partida: Partida,
  pais: string,
  { sobre, como }: { sobre: Preocupacion; como: ModoHablar },
): DiscursoPrevisto | null {
  const estado = partida.paises[pais];
  const m = H.modos[como];
  if (!conOpinion(estado) || !m || !PREOCUPACION[sobre]) return null;
  const { opinion } = estado;
  const [nota, cambia] = comoVa(partida, pais)[sobre];
  const puede = opinion.ultimo ? sumarMeses(opinion.ultimo, H.descanso) : null;
  const desde = puede && puede > partida.fecha ? puede : null;
  return {
    probabilidad: probabilidadDe(estado, como, nota, cambia),
    ...{ nota, cambia, bien: m.bien, mal: m.mal, desde },
    gana: {
      bien: quienGana(partida, pais, sobre, como, m.bien.foco),
      mal: quienGana(partida, pais, sobre, como, m.mal.foco),
    },
    impide: opinion.discurso ? 'enAgenda' : desde ? 'descanso' : null,
  };
}
/** Por qué no puede ser un día, o null si puede. */
export const impideElDiscurso = (partida: Partida, desde: string): ImpedimentoViaje | null =>
  impedimentoViaje(partida, 'discurso', desde, 1);

/** Aplica lo que decide el jugador; dice si se ha podido. */
export function decidirOpinion(partida: Partida, pais: string, accion: AccionOpinion): boolean {
  const estado = partida.paises[pais];
  if (!conOpinion(estado)) return false;
  const { opinion } = estado;
  if ('anular' in accion) {
    if (opinion.discurso?.id !== accion.anular) return false;
    delete opinion.discurso;
    return true;
  }
  const { sobre, como, desde } = accion.discurso;
  const previsto = preverDiscurso(partida, pais, { sobre, como });
  if (!previsto || previsto.impide || impideElDiscurso(partida, desde)) return false;
  opinion.discurso = { id: `discurso-${desde}`, sobre, como, desde };
  return true;
}

/** Se da el discurso: sale bien o mal. */
function hablar(
  partida: Partida,
  pais: string,
  { sobre, como }: Pick<DiscursoPendiente, 'sobre' | 'como'>,
  fecha: string,
  azar: Azar,
): void {
  const estado = partida.paises[pais] as ConOpinion;
  const { opinion } = estado;
  const [nota, cambia] = comoVa(partida, pais)[sobre];
  const bien = azar.probabilidad(probabilidadDe(estado, como, nota, cambia));
  const m = H.modos[como][bien ? 'bien' : 'mal'];
  opinion.focos = conFoco(opinion.focos, sobre, como, m.foco, fecha);
  opinion.lider = entre(opinion.lider + m.lider, 0, 100);
  opinion.ultimo = fecha;
  if (pais !== partida.jugador.paisId) {
    cambiarPopularidad(estado, 'discurso', m.popularidad);
    return;
  }
  anotarDecision(partida, pais, 'discursoTema', {
    ...{ fecha, popularidad: m.popularidad },
    discurso: { sobre, como, bien, lider: m.lider },
  });
}
/** Los demás líderes hablan de lo que les va bien o quitan importancia a lo que va mal. */
function hablaLaIa(partida: Partida, pais: string, fecha: string, azar: Azar): void {
  if (!azar.probabilidad(H.ia)) return;
  const { opinion } = partida.paises[pais] as ConOpinion;
  if (opinion.ultimo && sumarMeses(opinion.ultimo, H.descanso) > fecha) return;
  const va = comoVa(partida, pais);
  const lista = PREOCUPACIONES.filter((p) => opinion.nombran[LUGAR_DE[p]]! > 0.05).sort(
    (a, b) => va[b][0] - va[a][0],
  );
  if (lista.length === 0) return;
  const mejor = lista[0]!;
  const peor = lista.at(-1)!;
  const destaca = va[mejor][0] > 5 || azar.probabilidad(0.5);
  hablar(
    partida,
    pais,
    destaca ? { sobre: mejor, como: 'destacar' } : { sobre: peor, como: 'restar' },
    fecha,
    azar,
  );
}

/** Sistema de los discursos: el del jugador, el día que toca; los demás países, cada mes. */
export const sistemaDiscursos: Sistema = (pasos, partida, azar) => {
  const { paisId } = partida.jugador;
  for (const { ritmo, fecha } of pasos) {
    if (ritmo === 'diario') {
      const estado = partida.paises[paisId];
      const pendiente = conOpinion(estado) ? estado.opinion.discurso : undefined;
      if (!pendiente || pendiente.desde > fecha) continue;
      delete (estado as ConOpinion).opinion.discurso;
      hablar(partida, paisId, pendiente, fecha, azar);
    }
    if (ritmo !== 'mensual') continue;
    for (const [pais, estado] of Object.entries(partida.paises)) {
      if (pais !== paisId && conOpinion(estado)) hablaLaIa(partida, pais, fecha, azar);
    }
  }
};
