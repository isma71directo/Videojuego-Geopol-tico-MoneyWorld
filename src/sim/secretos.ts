/**
 * Los servicios secretos (Fase 60; GDD 6.21): cada país tiene el suyo, más o menos bueno. El del jugador tiene medios y agentes,
 * que se reparten entre otros países y la protección del propio.
 *
 * - **Contactos:** los agentes en un país van consiguiendo contactos poco a poco. Cuantos más hay, más se sabe de él.
 * - **Informes:** el dinero que tiene de verdad, cómo está su Gobierno, lo que aceptaría en una negociación y lo que prepara.
 * - **Riesgo:** pueden detenerlos, y eso empeora la relación.
 *
 * Lo que se decide está en decidir-secretos.ts. Parámetros en config/secretos.json. Motor puro, sin interfaz.
 */
import contra from './config/contraespionaje.json';
import operaciones from './config/operaciones-secretas.json';
import config from './config/secretos.json';
import vecinos from './config/vecinos.json';
import type { Presos, RedAjena } from './contraespionaje';
import { pibNominal } from './economia';
import { embajadaDe, escalaDe } from './embajadas';
import { pesoEnElMundo } from './imagen';
import type {
  CasoSecreto,
  EfectoSecreto,
  OperacionSecreta,
  TipoOperacion,
} from './operaciones-secretas';
import type { Partida } from './partida';
import { habitantesDe } from './presupuesto';
import { libertadesDe, relacionEntre } from './relaciones';
import { deQuienDepende } from './tratados';

const { nivel: N, agentes: A, medios: M, plaza: P, red: R, detienen: D } = config;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const decima = (n: number): number => Math.round(10 * n) / 10 || 0;

export type Medios = 0 | 1 | 2 | 3 | 4;
export const MEDIOS: readonly Medios[] = [0, 1, 2, 3, 4];
/** Los agentes que hay en un país y los contactos que han conseguido (de 0 a 100). */
export interface RedSecreta {
  agentes: number;
  contactos: number;
  desde: string;
}
export interface Secretos {
  /** Lo bueno que es hoy (0 a 100) y lo que era en 2010. */
  nivel: number;
  base: number;
  medios: Medios;
  /** Todos sus agentes, los de 2010 y los que se están formando. */
  agentes: number;
  de2010: number;
  nuevos?: { cuantos: number; llegan: string };
  /** Los que estaban fuera al empezar (su gasto ya está en el presupuesto). */
  fuera2010: number;
  /** Los que están en otros países y los que protegen el propio. */
  redes: Record<string, RedSecreta>;
  casa: number;
  /** Las operaciones que se preparan, lo que hace efecto y las que se han descubierto (operaciones-secretas.ts). */
  operaciones?: OperacionSecreta[];
  efectos?: EfectoSecreto[];
  casos?: CasoSecreto[];
  /** Hasta cuándo no se puede repetir cada una en cada país, y hasta cuándo están todas paradas. */
  descansos?: Record<string, string>;
  parada?: string;
  /** Los agentes de otros países que hay en el propio (contraespionaje.ts): el jugador solo sabe de los descubiertos. */
  ajenas?: RedAjena[];
  /** Los de otros países presos en el propio, y los propios presos fuera. */
  presos?: Record<string, Presos>;
  detenidos?: Record<string, Presos>;
  /** Hasta cuándo hay motivo para presionar a un país por espiar, y hasta cuándo prometió no volver a hacerlo. */
  ofensas?: Record<string, string>;
  prometen?: Record<string, string>;
  /** Los Gobiernos que han caído por el servicio secreto (cuántas veces en cada país). */
  caidos?: Record<string, number>;
}
type ConPaises = Pick<Partida, 'paises' | 'jugador' | 'fecha'>;
type ConRedes = Parameters<typeof relacionEntre>[0];

// ── Cómo son ──

const DE_2010 = new Map(
  N.de2010.split(' ').map((x) => [x.slice(0, 3), Number(x.slice(3))] as const),
);
const PISTAS = vecinos as unknown as Readonly<Record<string, string>>;
export const sonVecinos = (a: string, b: string): boolean => !!PISTAS[a]?.includes(b);

/** Lo bueno que era un servicio en 2010. */
export function nivelDe2010(partida: ConPaises, pais: string): number {
  const suyo = DE_2010.get(pais);
  if (suyo !== undefined) return suyo;
  const { economia, presupuesto } = partida.paises[pais] ?? {};
  if (!economia || !presupuesto) return N.minimo;
  const renta =
    pibNominal(economia) / Math.max(1, habitantesDe({ economia, presupuesto })) / N.rentaDesde;
  return Math.round(
    entre(
      N.fija +
        N.renta * Math.max(0, Math.log(Math.max(1e-6, renta))) +
        N.peso * Math.sqrt(pesoEnElMundo(partida, pais)) +
        (N.pocas * (100 - libertadesDe(pais))) / 100,
      N.minimo,
      N.maximo,
    ),
  );
}
/** Lo bueno que es hoy el servicio de un país (0 a 100). */
export const nivelDelServicio = (partida: ConPaises, pais: string): number =>
  partida.paises[pais]?.secretos?.nivel ?? nivelDe2010(partida, pais);
export function agentesDe2010(partida: ConPaises, pais: string): number {
  const { economia } = partida.paises[pais] ?? {};
  if (!economia) return A.fijos;
  const bueno = (nivelDe2010(partida, pais) / A.normal) ** A.porNivel;
  const cuantos = A.fijos + A.por * (economia.pib / 1e12) ** A.exponente * bueno;
  return Math.min(A.maximo, Math.round(cuantos));
}
/** Los que están en otros países. */
export const agentesFuera = ({ redes }: Pick<Secretos, 'redes'>): number =>
  Object.values(redes).reduce((n, x) => n + x.agentes, 0);
/** Los que no tienen tarea. */
export const agentesLibres = (
  s: Pick<Secretos, 'redes' | 'agentes' | 'casa' | 'operaciones' | 'ajenas'>,
): number => s.agentes - s.casa - agentesFuera(s) - agentesOcupados(s);
/** Los que están preparando una operación o vigilando a agentes de otro país. */
export const agentesOcupados = ({
  operaciones: lista = [],
  ajenas = [],
}: Pick<Secretos, 'operaciones' | 'ajenas'>): number =>
  lista.reduce((n, x) => n + x.agentes, 0) +
  contra.hallazgo.vigilar.agentes * ajenas.filter((x) => x.vigilada).length;

/** Dónde interesa tener agentes: los que pesan, los vecinos y con los que se lleva mal. */
export function dondeInteresa(partida: ConRedes, pais: string, cuantos: number): string[] {
  return Object.keys(partida.paises)
    .filter(
      (x) =>
        partida.paises[x]?.economia &&
        deQuienDepende(x) === x &&
        deQuienDepende(x) !== deQuienDepende(pais),
    )
    .map((x) => {
      const r = relacionEntre(partida, pais, x);
      const mal = Math.max(0, 15 - r) / 100;
      const cerca = sonVecinos(pais, x) ? 0.4 * entre(1 - r / 80, 0.15, 1.2) : 0;
      return [
        x,
        cerca + Math.sqrt(pesoEnElMundo(partida, x)) * (0.15 + 3 * mal) + 0.3 * mal,
      ] as const;
    })
    .sort((a, b) => b[1] - a[1])
    .slice(0, cuantos)
    .map(([x]) => x);
}
/** El servicio con el que empieza un país: unos cuantos agentes donde más interesa. */
export function secretosDe2010(partida: Partida, pais: string): Secretos {
  const agentes = agentesDe2010(partida, pais);
  const nivel = nivelDe2010(partida, pais);
  const casa = Math.round(agentes * A.casa);
  const s: Secretos = {
    ...{ nivel, base: nivel, medios: 2, agentes, de2010: agentes, fuera2010: 0, redes: {}, casa },
  };
  const [cuantos, parte] = A.empieza as [number, number];
  const cada = Math.max(1, Math.round(agentes * parte));
  for (const en of dondeInteresa(partida, pais, cuantos)) {
    if (agentesLibres(s) < cada) break;
    const contactos = decima(0.8 * hastaDonde(partida, pais, en, cada, nivel));
    s.redes[en] = { agentes: cada, contactos, desde: partida.fecha };
    s.fuera2010 += cada;
  }
  return s;
}
/** Pone el servicio secreto del país del jugador (partidas nuevas y guardadas antes de la 0.61). */
export function ponerSecretos(partida: Partida): void {
  const { paisId } = partida.jugador;
  const estado = partida.paises[paisId];
  if (estado?.economia && !estado.secretos) estado.secretos = secretosDe2010(partida, paisId);
}
export const secretosDe = ({ paises }: Pick<Partida, 'paises'>, pais: string) =>
  paises[pais]?.secretos;

// ── Los agentes en otro país ──

/** Lo difícil que es conseguir contactos en un país. */
export function loDificil(partida: ConRedes, en: string): number {
  const { base, peso, contra } = R.dificil;
  const suyo = nivelDelServicio(partida, en) / 100;
  const cerrado = libertadesDe(en) < 30 ? R.cerrado : 1;
  return (base + peso * Math.sqrt(pesoEnElMundo(partida, en)) + contra * suyo ** 3) * cerrado;
}
/** Hasta qué contactos se puede llegar con esos agentes. */
export function hastaDonde(
  partida: ConRedes,
  pais: string,
  en: string,
  agentes: number,
  nivel = nivelDelServicio(partida, pais),
): number {
  if (agentes <= 0) return 0;
  const ayuda = 1 + R.embajada * embajadaDe(partida, pais, en);
  return 100 * (1 - Math.exp((-agentes * (nivel / 60) * ayuda) / loDificil(partida, en)));
}
/** La probabilidad al mes de que detengan a alguno. */
export function riesgoDeDetencion(
  partida: ConRedes,
  pais: string,
  en: string,
  { agentes, contactos }: Pick<RedSecreta, 'agentes' | 'contactos'>,
): number {
  if (agentes <= 0) return 0;
  const veces = nivelDelServicio(partida, en) / Math.max(5, nivelDelServicio(partida, pais));
  return Math.min(
    D.maximo,
    D.mes * Math.sqrt(agentes) * veces ** D.exponente * (0.6 + (0.8 * contactos) / 100),
  );
}
/** Un mes más: los contactos se acercan a lo que se puede conseguir. */
export function unMesMas(partida: ConRedes, pais: string, en: string, red: RedSecreta): number {
  const hasta = hastaDonde(partida, pais, en, red.agentes);
  const ritmo = hasta > red.contactos ? R.sube : R.baja;
  return decima(red.contactos + (hasta - red.contactos) * ritmo);
}

// ── Lo que se sabe ──

export const QUE_SE_SABE = Object.keys(config.informes) as QueSeSabe[];
export type QueSeSabe = keyof typeof config.informes;
export const contactosPara = (que: QueSeSabe): number => config.informes[que];
export function contactosEn(partida: Pick<Partida, 'paises'>, pais: string, en: string): number {
  const s = secretosDe(partida, pais);
  // (Vigilar a sus agentes sin que lo sepan también da contactos.)
  const dobles = s?.ajenas?.some((x) => x.vigilada && x.de === en)
    ? contra.hallazgo.vigilar.contactos
    : 0;
  return Math.max(dobles, s?.redes[en]?.contactos ?? 0);
}
export const seSabe = (
  partida: Pick<Partida, 'paises'>,
  pais: string,
  en: string,
  que: QueSeSabe,
): boolean => contactosEn(partida, pais, en) >= config.informes[que];
/** Si una operación que salió bien sigue haciendo efecto en un país. */
export const efectoEn = (
  partida: Pick<Partida, 'paises'>,
  pais: string,
  tipo: TipoOperacion,
  a: string,
): boolean => !!secretosDe(partida, pais)?.efectos?.some((x) => x.tipo === tipo && x.a === a);
/** Lo que ayuda a negociar saber lo que quiere el otro (tanto por uno). */
export function ventajaSecreta(
  partida: Pick<Partida, 'paises'>,
  pais: string,
  con: string,
): number {
  const desde = config.informes.negocia;
  const hay = contactosEn(partida, pais, con);
  const sabe = hay >= desde ? entre((hay - desde + 12) / (100 - desde), 0, 1) : 0;
  // (Y si se ha sobornado a alguien que decide, todavía más.)
  return sabe + (efectoEn(partida, pais, 'sobornar', con) ? operaciones.gana.sobornar.ventaja : 0);
}
/** Lo mismo, en lo que suma en cada cosa. */
export const loQueAyuda = (
  partida: Pick<Partida, 'paises'>,
  pais: string,
  con: string,
  en: keyof typeof config.ventaja,
): number => config.ventaja[en] * ventajaSecreta(partida, pais, con);

// ── El dinero ──

/** Lo que cuesta al mes de más (o de menos) que en 2010 (dólares de hoy). */
export function loQueCuestaElServicio(
  { paises }: Pick<Partida, 'paises'>,
  pais: string,
  s = paises[pais]?.secretos,
): number {
  const estado = paises[pais];
  if (!estado || !s) return 0;
  return (
    (M.mes[s.medios]! +
      (s.agentes - s.de2010) * P.mes +
      (agentesFuera(s) - s.fuera2010) * P.fuera) *
    escalaDe(estado)
  );
}
/** Hacia dónde va lo bueno que es, con los medios que tiene. */
export const haciaDonde = ({ base, medios }: Pick<Secretos, 'base' | 'medios'>): number =>
  entre(base + M.puntos[medios]!, 5, 98);
