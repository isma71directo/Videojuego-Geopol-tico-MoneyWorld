/**
 * Las visitas oficiales (Fase 59; GDD 6.19): el Gobierno viaja a otro país o recibe al suyo, con un motivo y unos días en la agenda.
 *
 * - El otro país acepta según cómo se lleven y lo que pese cada uno.
 * - El día de la visita puede salir bien, regular o mal: ayuda llevarse bien, tener allí una buena embajada y la imagen del país.
 * - Según el motivo: se vende más allí, es más fácil firmar un pacto, mejora la imagen o se olvidan malos recuerdos.
 * - Lo que se dice en público gusta a unos y molesta a otros.
 *
 * Motor puro, sin interfaz; parámetros en «visitas», en src/sim/config/diplomacia.json.
 */
import { cambiarPopularidad, conDatos, type Acontecimiento } from './acontecimientos';
import type { Azar } from './azar';
import { conComercio } from './comercio';
import config from './config/diplomacia.json';
import relaciones from './config/relaciones.json';
import type { HechoDiplomacia } from './decidir-diplomacia';
import { anotarDecision, type TipoDecision } from './decisiones-ia';
import { sumarMeses } from './efectos';
import { embajadaDe, escalaDe, reconocia, sinRelaciones2010 } from './embajadas';
import { conImagen, pesoEnElMundo, recordarDe, type MotivoImagen } from './imagen';
import type { Partida } from './partida';
import {
  apuntarConEco,
  apuntarEntre,
  libertadesDe,
  recuerdosEntre,
  relacionEntre,
} from './relaciones';
import { deQuienDepende } from './tratados';
import type { Discurso, MotivoVisita, SentidoVisita, Visita } from './viajes';

const V = config.visitas;
const VECES = relaciones.partes.recuerdos.veces;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

/** Cómo sale una visita o una cumbre. */
export type ComoSale = 'bien' | 'regular' | 'mal';
export type NoVisita =
  | 'suya'
  | 'territorio'
  | 'noReconocido'
  | 'sinRelaciones'
  | 'yaHay'
  | 'pronto'
  | 'muchas'
  | 'dinero'
  | 'noQuiere'
  | null;
export type PideVisita = Pick<Visita, 'con' | 'sentido' | 'motivo' | 'dice'>;
export interface PrevisionVisita {
  no: NoVisita;
  /** Desde cuándo se puede volver, si ha sido hace poco. */
  desde?: string;
  dias: number;
  coste: number;
  /** La relación que hay y la que hace falta para que acepte. */
  hay: number;
  pide: number;
  /** La probabilidad de que salga bien y de que salga mal. */
  bien: number;
  mal: number;
  /** Si sale bien: los puntos de la relación, la popularidad, lo que se vende de más y la imagen. */
  puntos: number;
  popularidad: number;
  /** Si ya se ha viajado mucho este año: lo que quita, salga como salga (está en la popularidad). */
  cansa: number;
  vende: number;
  imagen: number;
  /** Los puntos de malos recuerdos que se olvidarían. */
  olvida: number;
  /** Lo que cuenta para firmar un pacto. */
  pacto: number;
}
/** Cuántos viajes ha hecho el Gobierno en el último año, con los que hay en la agenda. */
export function viajesDelAno(partida: Partida, pais: string): number {
  const suya = partida.paises[pais]?.diplomacia;
  const desde = sumarMeses(partida.fecha, -12);
  return (
    (suya?.fuera ?? []).filter((x) => x > desde).length +
    (suya?.visitas ?? []).filter((x) => x.sentido === 'va').length
  );
}
/** ¿Hay relaciones diplomáticas entre los dos? */
export const seReconocen = (a: string, b: string): boolean => reconocia(a, b) && reconocia(b, a);

/** La relación que hace falta para que un país acepte una visita: más, si pesa mucho más que el que la pide. */
export function loQuePide(
  partida: Partida,
  pais: string,
  { con, sentido, motivo }: Pick<PideVisita, 'con' | 'sentido' | 'motivo'>,
): number {
  const { va, viene, acercar, peso, grande } = V.quiere;
  if (motivo === 'acercar') return acercar + (sentido === 'viene' ? viene - va : 0);
  const veces = pesoEnElMundo(partida, con) / Math.max(1e-6, pesoEnElMundo(partida, pais));
  const mas = sentido === 'viene' ? peso * Math.max(0, Math.log10(Math.max(1e-6, veces))) : 0;
  return Math.min(grande, (sentido === 'va' ? va : viene) + mas);
}
/** Los malos recuerdos (puntos de la relación) que hay entre dos países. */
const malos = (partida: Partida, a: string, b: string): number =>
  VECES * recuerdosEntre(partida, a, b).reduce((n, r) => n + Math.min(0, r.puntos), 0);
const PODRIAN_GUSTAR = (con: string): boolean => libertadesDe(con) < V.dice.pocas;

export function preverVisita(
  partida: Partida,
  pais: string,
  pide: PideVisita,
  { sinMirar = false } = {},
): PrevisionVisita {
  const { con, sentido, motivo, dice } = pide;
  const estado = partida.paises[pais]!;
  const suya = estado.diplomacia;
  const hay = relacionEntre(partida, pais, con);
  const falta = loQuePide(partida, pais, pide);
  const ultima = suya?.ultimas?.[con];
  const desde = ultima && sumarMeses(ultima, V.descanso);
  const coste =
    V.coste[sentido] * (motivo === 'cultura' ? V.cultura : 1) * Math.max(0.25, escalaDe(estado));
  const no: NoVisita =
    deQuienDepende(con) === deQuienDepende(pais)
      ? 'suya'
      : deQuienDepende(con) !== con
        ? 'territorio'
        : !seReconocen(pais, con)
          ? 'noReconocido'
          : sinRelaciones2010(pais, con) && motivo !== 'acercar'
            ? 'sinRelaciones'
            : suya?.visitas?.some((x) => x.con === con)
              ? 'yaHay'
              : desde && desde > partida.fecha
                ? 'pronto'
                : (suya?.visitas?.length ?? 0) >= V.pendientes
                  ? 'muchas'
                  : hay < falta
                    ? 'noQuiere'
                    : estado.tesoreria < coste
                      ? 'dinero'
                      : null;
  const L = V.suerte;
  const imagen = conImagen(estado) ? estado.imagen.nota - estado.imagen.base : 0;
  const pocas = PODRIAN_GUSTAR(con);
  const bien = entre(
    L.base +
      L.relacion * hay +
      L.embajada * (embajadaDe(partida, pais, con) - 1) +
      L.imagen * imagen +
      (motivo === 'acercar' ? L.acercar : 0) +
      (dice === 'elogiar' ? L.elogiar : dice === 'libertades' && pocas ? L.libertades : 0),
    L.limites[0]!,
    L.limites[1]!,
  );
  const [puntos, , popularidad] = V.bien as [number, number, number];
  const d = dice === 'cordial' || !pocas ? null : V.dice[dice];
  const cansa =
    sentido === 'va' && viajesDelAno(partida, pais) >= V.fuera.libres ? V.fuera.popularidad : 0;
  return {
    no:
      sinMirar && no && ['yaHay', 'pronto', 'muchas', 'noQuiere', 'dinero'].includes(no)
        ? null
        : no,
    ...(no === 'pronto' ? { desde: desde! } : {}),
    ...{ dias: V.dias[sentido], coste, hay, pide: falta, bien, mal: (1 - bien) * L.mal },
    puntos: VECES * (puntos + (d?.puntos ?? 0)),
    popularidad: popularidad + (d?.popularidad ?? 0) + cansa,
    cansa,
    vende: motivo === 'comercio' ? Math.exp(V.vende) - 1 : 0,
    imagen: (motivo === 'cultura' ? V.darCultura[0]! : 0) + (d?.imagen[0] ?? 0),
    olvida: motivo === 'acercar' ? -V.olvida * malos(partida, pais, con) : 0,
    pacto: motivo === 'seguridad' ? V.pacto[0]! : 0,
  };
}

/** Suma lo que se vende de más a un país (logaritmo), que se pierde poco a poco si no se cuida. */
export function venderMas(partida: Partida, pais: string, con: string, sube: number): void {
  const estado = partida.paises[pais];
  if (!conComercio(estado)) return;
  const lazos = (estado.comercio.lazos ??= {});
  lazos[con] = Math.round(1e5 * Math.min(1.1, (lazos[con] ?? 0) + sube)) / 1e5;
}
/** Se olvida una parte de los malos recuerdos. */
export function olvidarLoMalo(partida: Partida, a: string, b: string, parte: number): void {
  for (const r of recuerdosEntre(partida, a, b))
    if (r.puntos < 0) r.puntos = Math.round(10 * r.puntos * (1 - parte)) / 10;
}
export function facilitar(partida: Partida, con: string, [puntos, meses]: readonly number[]): void {
  const suya = partida.paises[partida.jugador.paisId]?.diplomacia;
  if (!suya) return;
  suya.facilita = {
    ...suya.facilita,
    [con]: { puntos: puntos!, hasta: sumarMeses(partida.fecha, meses!) },
  };
}
/** Apunta en la imagen de un país algo de su diplomacia. */
export function enLaImagen(
  partida: Partida,
  pais: string,
  puntos: number,
  meses: number,
  tipo: MotivoImagen = 'diplomacia',
): void {
  const estado = partida.paises[pais];
  if (!puntos || !conImagen(estado)) return;
  const { fecha } = partida;
  recordarDe(estado, [{ tipo, puntos, fecha, hasta: sumarMeses(fecha, meses) }], fecha);
}
/** Anota un hecho de la diplomacia. */
export function anotarDiplomacia(
  partida: Partida,
  pais: string,
  tipo: TipoDecision,
  diplomacia: HechoDiplomacia,
  { coste = 0, intensidad = 2, popularidad = 0 } = {},
): Acontecimiento {
  const { fecha } = partida;
  const hecho = anotarDecision(partida, pais, tipo, {
    ...{ fecha, coste, intensidad, popularidad, diplomacia },
  });
  const estado = partida.paises[pais];
  if (popularidad && conDatos(estado)) cambiarPopularidad(estado, hecho.id, popularidad);
  return hecho;
}

/** Llega el día: la visita sale bien, regular o mal. */
export function celebrarVisita(partida: Partida, visita: Visita, azar: Azar): Acontecimiento {
  const pais = partida.jugador.paisId;
  const { con, sentido, motivo, dice, coste } = visita;
  const suya = partida.paises[pais]!.diplomacia!;
  const p = preverVisita(partida, pais, visita, { sinMirar: true });
  const dado = azar.siguiente();
  const como: ComoSale = dado < p.bien ? 'bien' : dado >= 1 - p.mal ? 'mal' : 'regular';
  const [puntos, meses, gusta] = V[como] as [number, number, number];
  const d = dice === 'cordial' || !PODRIAN_GUSTAR(con) ? null : V.dice[dice];
  if (motivo === 'acercar' && como !== 'mal')
    olvidarLoMalo(partida, pais, con, como === 'bien' ? V.olvida : V.olvida / 2);
  // (Lo que piensan los aliados y los rivales del otro, solo si se ha visto que se llevan mejor o peor.)
  apuntarConEco(partida, pais, con, { tipo: 'visita', puntos: puntos + (d?.puntos ?? 0), meses });
  const parte = como === 'bien' ? 1 : como === 'regular' ? 0.35 : 0;
  if (motivo === 'comercio' && parte) venderMas(partida, pais, con, parte * V.vende);
  if (motivo === 'seguridad' && parte)
    facilitar(partida, con, [Math.round(parte * V.pacto[0]!), V.pacto[1]!]);
  const cultura = motivo === 'cultura' ? parte * V.darCultura[0]! : 0;
  enLaImagen(partida, pais, cultura, V.darCultura[1]!);
  if (d) enLaImagen(partida, pais, d.imagen[0]!, d.imagen[1]!, 'declaraciones');
  suya.ultimas = { ...suya.ultimas, [con]: partida.fecha };
  if (sentido === 'va') {
    const desde = sumarMeses(partida.fecha, -12);
    suya.fuera = [...(suya.fuera ?? []).filter((x) => x > desde), partida.fecha];
  }
  return anotarDiplomacia(
    partida,
    pais,
    'visitaOficial',
    { con, sentido, motivo, como, ...(dice === 'cordial' ? {} : { dice }) },
    {
      coste,
      popularidad: gusta + (d?.popularidad ?? 0) + p.cansa,
      intensidad: como === 'mal' ? 3 : 2,
    },
  );
}

// ── Lo que hacen los demás ──

/** Los países que más pesan, sin el del jugador. */
export const losImportantes = (partida: Partida, cuantos: number): string[] =>
  Object.keys(partida.paises)
    .filter((x) => deQuienDepende(x) === x && x !== partida.jugador.paisId)
    .sort((a, b) => pesoEnElMundo(partida, b) - pesoEnElMundo(partida, a))
    .slice(0, cuantos);
const MOTIVO_AL_AZAR: readonly MotivoVisita[] = ['comercio', 'comercio', 'seguridad', 'cultura'];

/** Cada mes, unos cuantos países se visitan entre sí. */
export function seVisitan(partida: Partida, azar: Azar): void {
  const { mes, cuantos, puntos } = V.demas;
  const lista = losImportantes(partida, cuantos);
  for (const de of lista) {
    if (!azar.probabilidad(mes)) continue;
    const a = azar.elegir(lista.slice(0, 25).filter((x) => x !== de))!;
    if (!seReconocen(de, a) || sinRelaciones2010(de, a)) continue;
    const hay = relacionEntre(partida, de, a);
    if (hay < V.quiere.va) continue;
    const como: ComoSale = azar.probabilidad(entre(0.6 + 0.004 * hay, 0.2, 0.95))
      ? 'bien'
      : 'regular';
    const [n, meses] = puntos as [number, number];
    const motivo = azar.elegir(MOTIVO_AL_AZAR)!;
    apuntarEntre(partida, de, a, { tipo: 'visita', puntos: como === 'bien' ? n : n / 2, meses });
    if (motivo === 'comercio' && como === 'bien') venderMas(partida, de, a, V.vende / 2);
    anotarDiplomacia(partida, de, 'visitaOficial', { con: a, sentido: 'va', motivo, como });
  }
}
/** Quién pide visitar el país del jugador, si alguien lo pide este mes. */
export function quienPideVisita(
  partida: Partida,
  azar: Azar,
): { de: string; motivo: MotivoVisita } | null {
  const pais = partida.jugador.paisId;
  if (!azar.probabilidad(V.pide.mes)) return null;
  const suya = partida.paises[pais]?.diplomacia;
  const lista = losImportantes(partida, 90).filter(
    (x) =>
      seReconocen(pais, x) &&
      !suya?.visitas?.some(({ con }) => con === x) &&
      sumarMeses(suya?.ultimas?.[x] ?? '2000-01-01', 2 * V.descanso) < partida.fecha &&
      relacionEntre(partida, pais, x) >= V.pide.relacion,
  );
  // (Más a menudo, quien se lleva bien y es de la misma región.)
  const region = partida.paises[pais]?.mercado?.region;
  const suyos = lista.flatMap((x) =>
    Array<string>(1 + (partida.paises[x]?.mercado?.region === region ? 2 : 0)).fill(x),
  );
  return suyos.length ? { de: azar.elegir(suyos)!, motivo: azar.elegir(MOTIVO_AL_AZAR)! } : null;
}
export const costeDeLaVisita = (
  partida: Partida,
  sentido: SentidoVisita,
  motivo: MotivoVisita,
): number =>
  preverVisita(partida, partida.jugador.paisId, {
    ...{ con: '', sentido, motivo, dice: 'cordial' as Discurso },
  }).coste;
