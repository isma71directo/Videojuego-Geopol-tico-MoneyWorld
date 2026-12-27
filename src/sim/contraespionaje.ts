/**
 * El contraespionaje (Fase 60; GDD 6.21): los agentes de otros países que hay en el del jugador, la probabilidad de descubrirlos
 * y de que lo que intenten salga bien, y lo que supone cada cosa que se puede hacer con ellos. Lo que se decide y lo que pasa está
 * en decidir-contraespionaje.ts. Parámetros en config/contraespionaje.json. Motor puro, sin interfaz.
 */
import { conDatos } from './acontecimientos';
import config from './config/contraespionaje.json';
import operaciones from './config/operaciones-secretas.json';
import { sumarMeses } from './efectos';
import { escalaDe } from './embajadas';
import { pesoEnElMundo } from './imagen';
import type { TipoOperacion } from './operaciones-secretas';
import type { Partida } from './partida';
import { relacionEntre } from './relaciones';
import { agentesLibres, nivelDelServicio, sonVecinos, type Secretos } from './secretos';
import { sinRelaciones } from './tension';
import { deQuienDepende } from './tratados';

const { ajenas: J, busca: B, ataca: Q, hallazgo: H, presos: P } = config;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

export type Ataque = keyof typeof Q.tipos;
export const ATAQUES = Object.keys(Q.tipos) as Ataque[];
/** Los agentes de otro país. El jugador no sabe que están hasta que se descubren. */
export interface RedAjena {
  id: string;
  de: string;
  agentes: number;
  desde: string;
  /** Si se ha descubierto: hasta cuándo se puede decidir qué hacer. */
  hasta?: string;
  /** Si se la vigila sin que lo sepa. */
  vigilada?: boolean;
}
/** Agentes presos: cuántos y hasta cuándo. */
export interface Presos {
  cuantos: number;
  hasta: string;
}
export type SalidaRed = 'expulsar' | 'detener' | 'vigilar';
export const SALIDAS_RED: readonly SalidaRed[] = ['expulsar', 'detener', 'vigilar'];

// ── Los que vienen ──

/** Cuántas redes puede haber: más en un país grande. */
export function cuantasRedes(partida: Pick<Partida, 'paises' | 'fecha'>, pais: string): number {
  const [fija, por, maximo] = J.cuantas as [number, number, number];
  return Math.min(maximo, Math.round(fija + por * Math.sqrt(pesoEnElMundo(partida, pais))));
}
/** Los países que querrían espiar a otro, con lo que les interesa. */
export function quienesEspiarian(partida: Partida, pais: string): { de: string; peso: number }[] {
  const { fijo, desde, mal, vecino, peso } = J.interes;
  const { ajenas = [], prometen = {} } = partida.paises[pais]?.secretos ?? {};
  return Object.keys(partida.paises)
    .filter(
      (x) =>
        conDatos(partida.paises[x]) &&
        deQuienDepende(x) === x &&
        x !== deQuienDepende(pais) &&
        nivelDelServicio(partida, x) >= J.nivel &&
        !((prometen[x] ?? '') > partida.fecha) &&
        !ajenas.some((r) => r.de === x),
    )
    .map((de) => {
      const r = relacionEntre(partida, pais, de);
      const nivel = (nivelDelServicio(partida, de) / 100) ** 2;
      return {
        de,
        peso:
          nivel *
          (fijo +
            (mal * Math.max(0, desde - r)) / 100 +
            (sonVecinos(pais, de) ? vecino * entre(1 - r / 90, 0.1, 1.5) : 0) +
            peso * Math.sqrt(pesoEnElMundo(partida, de)) * entre(1 - r / 120, 0.2, 1.4)),
      };
    });
}

// ── Descubrirlos ──

/** De 0 a 1, lo que protegen los agentes que se quedan en el país. */
export const loQueProtegen = (partida: Pick<Partida, 'paises'>, pais: string): number => {
  const casa = partida.paises[pais]?.secretos?.casa ?? 0;
  return casa / (casa + B.por);
};
/** La probabilidad al mes de descubrir la red de un país. */
export function probabilidadDeDescubrir(partida: Partida, pais: string, de: string): number {
  const veces = nivelDelServicio(partida, pais) / Math.max(15, nivelDelServicio(partida, de));
  return Math.min(B.maximo, (B.fija + B.tope * loQueProtegen(partida, pais)) * veces);
}
/** La probabilidad de que un ataque salga bien y de que se sepa quién ha sido. */
export function probabilidadDelAtaque(
  partida: Partida,
  pais: string,
  de: string,
  tipo: Ataque,
): { sale: number; autor: number; siFalla: number } {
  const { nivel, minimo, maximo } = operaciones.suerte;
  const [fija, por, veces] = Q.autor as [number, number, number];
  const protegen = loQueProtegen(partida, pais);
  const cambia = nivelDelServicio(partida, de) - nivelDelServicio(partida, pais);
  const autor = Math.min(0.85, fija + por * protegen);
  return {
    sale: entre(
      operaciones.tipos[tipo].sale + (nivel * cambia) / 100 - Q.frena * protegen,
      minimo,
      maximo,
    ),
    autor,
    siFalla: Math.min(0.92, autor * veces),
  };
}
/** Lo que intentaría un país según cómo se llevan: cuánto pesa cada cosa. */
export function loQueIntentaria(partida: Partida, pais: string, de: string): [Ataque, number][] {
  const r = relacionEntre(partida, pais, de);
  const [mal, regular, bien] = [
    entre((-r + 5) / 30, 0, 1),
    entre(1 - Math.abs(r - 5) / 30, 0, 1),
    entre((r - 5) / 30, 0, 1),
  ];
  return ATAQUES.map((tipo) => {
    const [a, b, c] = Q.tipos[tipo] as [number, number, number];
    return [tipo, a * mal + b * regular + c * bien];
  });
}
export function probabilidadDeAtacar(partida: Partida, pais: string, de: string): number {
  return Q.mes * (relacionEntre(partida, pais, de) < Q.mal ? Q.veces : 1);
}
/** Lo que se ve en pantalla: con los agentes de ahora, frente a un servicio como el propio. */
export function comoSeProtege(
  partida: Partida,
  pais: string,
): { descubrir: number; autor: number; frena: number } {
  const protegen = loQueProtegen(partida, pais);
  const mes = B.fija + B.tope * protegen;
  const [fija, por] = Q.autor as [number, number, number];
  return {
    descubrir: 1 - (1 - mes) ** 12,
    autor: fija + por * protegen,
    frena: Q.frena * protegen,
  };
}

// ── Qué hacer con ellos ──

export interface PrevisionSalidaRed {
  no: 'agentes' | null;
  relacion: number;
  popularidad: number;
  imagen: number;
  /** La probabilidad de que el otro país suba la presión. */
  responde: number;
  presos?: number;
  /** La parte de los contactos que se pierden allí. */
  pierde?: number;
  contactos?: number;
  /** La probabilidad de que en un año se den cuenta. */
  fuga?: number;
  ocupa?: number;
}
export function preverSalidaRed(
  partida: Partida,
  pais: string,
  red: Pick<RedAjena, 'de' | 'agentes'>,
  salida: SalidaRed,
): PrevisionSalidaRed {
  const s = partida.paises[pais]!.secretos!;
  const nada = { no: null, relacion: 0, popularidad: 0, imagen: 0, responde: 0 };
  if (salida === 'expulsar') {
    const { relacion, popularidad, contactos } = H.expulsar;
    return {
      ...{ ...nada, relacion, popularidad },
      ...(s.redes[red.de] ? { pierde: contactos } : {}),
    };
  }
  if (salida === 'detener') {
    const { relacion, popularidad, imagen, responde } = H.detener;
    const sube = sinRelaciones(partida, pais, red.de) ? 0 : responde;
    return {
      ...{ ...nada, relacion, popularidad, imagen: imagen[0]! },
      ...{ responde: sube, presos: red.agentes },
    };
  }
  const { agentes, contactos, fuga } = H.vigilar;
  return {
    ...{ ...nada, contactos, ocupa: agentes, fuga: 1 - (1 - fuga) ** 12 },
    no: agentesLibres(s) < agentes ? 'agentes' : null,
  };
}

// ── Los presos ──

export type QuePresos = 'canje' | 'soltar' | 'traer';
export interface PrevisionPresos {
  no: 'nadie' | 'dinero' | 'relacion' | null;
  relacion: number;
  popularidad: number;
  coste: number;
}
export function preverPresos(
  partida: Partida,
  pais: string,
  con: string,
  que: QuePresos,
): PrevisionPresos {
  const estado = partida.paises[pais]!;
  const s: Partial<Secretos> = estado.secretos ?? {};
  const suyos = s.presos?.[con]?.cuantos ?? 0;
  const propios = s.detenidos?.[con]?.cuantos ?? 0;
  if (que === 'canje')
    return {
      no: suyos && propios ? null : 'nadie',
      ...{ relacion: P.canje[0]!, popularidad: P.traer.popularidad, coste: 0 },
    };
  if (que === 'soltar')
    return {
      no: suyos ? null : 'nadie',
      ...{ relacion: P.soltar[0]!, popularidad: P.soltar[2]!, coste: 0 },
    };
  const coste = P.traer.cuesta * propios * escalaDe(estado);
  return {
    no: !propios
      ? 'nadie'
      : relacionEntre(partida, pais, con) < P.traer.desde
        ? 'relacion'
        : estado.tesoreria < coste
          ? 'dinero'
          : null,
    ...{ relacion: 0, popularidad: P.traer.popularidad, coste },
  };
}
/** Los países con agentes presos, de uno o de otro lado. */
export const conPresos = (s: Pick<Secretos, 'presos' | 'detenidos'>): string[] => [
  ...new Set([...Object.keys(s.presos ?? {}), ...Object.keys(s.detenidos ?? {})]),
];
/** Si hay motivo para presionar a un país por espiar (hasta cuándo). */
export const ofensaDe = (
  { paises, fecha }: Pick<Partida, 'paises' | 'fecha'>,
  pais: string,
  de: string,
): string | undefined => {
  const hasta = paises[pais]?.secretos?.ofensas?.[de];
  return hasta && hasta > fecha ? hasta : undefined;
};
export const esAtaque = (tipo: TipoOperacion): tipo is Ataque => tipo in Q.tipos;
/** Quedan presos unos agentes (se suman a los que ya había). */
export function apresar(
  s: Pick<Secretos, 'presos' | 'detenidos'>,
  donde: 'presos' | 'detenidos',
  de: string,
  cuantos: number,
  fecha: string,
): void {
  if (cuantos <= 0) return;
  const ya = s[donde]?.[de]?.cuantos ?? 0;
  s[donde] = { ...s[donde], [de]: { cuantos: ya + cuantos, hasta: sumarMeses(fecha, P.meses) } };
}
/** Sueltan a los de un país: cuántos eran. */
export function soltarA(
  s: Pick<Secretos, 'presos' | 'detenidos'>,
  donde: 'presos' | 'detenidos',
  de: string,
): number {
  const { [de]: suyos, ...resto } = s[donde] ?? {};
  if (Object.keys(resto).length) s[donde] = resto;
  else delete s[donde];
  return suyos?.cuantos ?? 0;
}
/** El otro país cede a la presión: se lleva a sus agentes y promete no volver a espiar durante un tiempo. */
export function prometerNoEspiar(
  { paises, fecha }: Pick<Partida, 'paises' | 'fecha'>,
  pais: string,
  de: string,
): void {
  const s = paises[pais]?.secretos;
  if (!s) return;
  if (s.ajenas) s.ajenas = s.ajenas.filter((r) => r.de !== de);
  s.prometen = { ...s.prometen, [de]: sumarMeses(fecha, config.ofensa.promete) };
}
