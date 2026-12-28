/**
 * Los grupos sociales (Fase 63): diecisiete grupos en los que se reparte la población (una persona puede
 * estar en varios). Cada uno tiene su tamaño, su ideología, su capacidad de movilización y lo que le
 * importa; con eso y con lo que pasa en todo el juego está más o menos contento, de 0 a 100.
 *
 * - **Cuántos son** sale de la edad, el paro, los estudios, la inmigración, el campo… y cambia con ellos.
 * - **Lo contentos que están**: 50, más lo que suma o quita cada tema que les importa (src/sim/temas-sociales.ts):
 *   lo bien que va y lo que ha cambiado frente a lo que ya se daba por normal. Mejorar siempre cansa menos
 *   que empeorar, y a todo se acostumbra uno.
 * - **Para qué sirven**: mueven la popularidad, cada uno según cuántos son y cuánto se hacen oír.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/grupos.json.
 */
import { diasEntre } from '../compartido/fechas';
import { conDatos, type PaisConDatos } from './acontecimientos';
import config from './config/grupos.json';
import { habitantes, type Demografia } from './demografia';
import { durezaDe } from './economia';
import { hacerNotar, type LoQueHacen } from './efectos-grupos';
import type { Sistema } from './motor';
import type { EstadoPais, Partida } from './partida';
import { MINISTERIOS } from './presupuesto';
import { pesaHoy } from './preocupaciones';
import { baseDeLosTemas, notasDeLosTemas, TEMAS, type Base2010, type Tema } from './temas-sociales';

export type Grupo = keyof typeof config.grupos;
export const GRUPOS_SOCIALES = Object.keys(config.grupos) as Grupo[];

export interface DefinicionGrupo {
  /** De −100 (izquierda) a 100 (derecha). */
  ideologia: number;
  /** Su capacidad de movilización, de 0 a 100. */
  moviliza: number;
  /** Lo que le importa y cuánto (con signo menos, le gusta que baje). */
  temas: Partial<Record<Tema, number>>;
}
export const GRUPO = config.grupos as Readonly<Record<Grupo, DefinicionGrupo>>;

const { contento: K, popularidad: P, tamanos: Z, creencias, minorias, regionalistas } = config;

/** Lo que le importa a cada grupo, repartido para que sume 1, de más a menos. */
export const IMPORTA = Object.fromEntries(
  GRUPOS_SOCIALES.map((g) => {
    const lista = Object.entries(GRUPO[g].temas) as [Tema, number][];
    const total = lista.reduce((t, [, n]) => t + Math.abs(n), 0);
    return [
      g,
      lista
        .map(([tema, n]): readonly [Tema, number] => [tema, n / total])
        .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])),
    ];
  }),
) as unknown as Readonly<Record<Grupo, readonly (readonly [Tema, number])[]>>;
const LUGAR = Object.fromEntries(TEMAS.map((t, i) => [t, i])) as Record<Tema, number>;

/** Algo que un grupo recuerda: suma o quita puntos, cada vez menos, hasta que se olvida. */
export interface GestoGrupo {
  con: Grupo;
  que: QueGesto;
  puntos: number;
  fecha: string;
  hasta: string;
}
export type QueGesto =
  | 'reunionBien'
  | 'reunionMal'
  | 'pacto'
  | 'cumplido'
  | 'incumplido'
  | 'ayuda'
  | 'campanaBien'
  | 'campanaMal'
  | 'celos';
export interface ReunionGrupo {
  id: string;
  con: Grupo;
  desde: string;
}
/** Una mejora pactada: la nota de un tema tiene que llegar a «meta» antes de una fecha. */
export interface PactoGrupo {
  id: string;
  con: Grupo;
  tema: Tema;
  nivel: 'modesto' | 'importante' | 'grande';
  firmado: string;
  hasta: string;
  /** La nota del tema al firmarlo y la que se ha prometido. */
  desde: number;
  meta: number;
}

export interface GruposPais {
  /** Lo contento que está cada grupo, de 0 a 100. */
  contento: Record<Grupo, number>;
  /** Lo que ya se da por normal en cada tema (en el orden de TEMAS). */
  normal: number[];
  /** Lo que había al empezar a contar. */
  base: Base2010 & {
    gini: number;
    paro: number;
    media: number;
    entorno: number;
    cohesion: number;
    contento: Record<Grupo, number>;
  };
  /** La popularidad que han quitado o dado hasta ahora, en puntos. */
  notada?: number;
  /** En el país del jugador, cómo han estado al final de cada mes. */
  serie?: Record<Grupo, number[]>;
  /** Lo que ya hacen de más o de menos que en 2010 (src/sim/efectos-grupos.ts). */
  hacen?: LoQueHacen;
  /** Lo que se ha hecho por ellos, o contra ellos, y aún se recuerda (src/sim/decidir-grupos.ts). */
  gestos?: GestoGrupo[];
  /** Las reuniones con sus representantes, y lo pactado con ellos. */
  reuniones?: ReunionGrupo[];
  pactos?: PactoGrupo[];
  /** Cuándo se hizo algo por última vez con un grupo («ayuda jubilados»). */
  ultimos?: Record<string, string>;
}

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const redondo = (n: number): number => Math.round(n * 10) / 10;

// ── Cuántos son ──

/** Los habitantes de `desde` a `hasta` años (sin incluir `hasta`), por grupos de cinco años. */
function deEdad(d: Pick<Demografia, 'h' | 'm'>, desde: number, hasta: number): number {
  let total = 0;
  d.h.forEach((n, i) => {
    const [a, b] = [i * 5, i === d.h.length - 1 ? 100 : (i + 1) * 5];
    const parte = (Math.min(b, hasta) - Math.max(a, desde)) / (b - a);
    if (parte > 0) total += (n + d.m[i]!) * parte;
  });
  return total;
}
type Nivel = keyof typeof Z.porCuenta;
const NIVEL: Readonly<Record<string, Nivel>> = {
  alto: 'alto',
  'medio-alto': 'medioAlto',
  'medio-bajo': 'medioBajo',
  bajo: 'bajo',
};
const dePais = (lista: { normal: number; paises: object }, pais: string): number =>
  ((lista.paises as Record<string, number>)[pais] ?? lista.normal) / 100;

/** Cuántas personas hay en cada grupo. */
export function tamanosDe(estado: PaisConDatos, pais: string): Record<Grupo, number> {
  const { presupuesto, economia, demografia, educacion, migracion, pensiones, grupos } = estado;
  const total = demografia ? habitantes(demografia) : presupuesto.activos * 2;
  const nivel = NIVEL[economia.nivelRenta] ?? 'medioBajo';
  const { empleados, activos } = presupuesto;
  const publicos = MINISTERIOS.reduce((t, m) => t + empleados[m], 0);
  const campo = economia.sectores.agricultura.trabajo;
  const ocupados = Math.max(0, activos * (1 - economia.paro) - campo);
  const porCuenta = ocupados * Z.porCuenta[nivel];
  const region = estado.mercado?.region as keyof typeof creencias.regiones | undefined;
  const [religiosos, laicos] =
    (creencias.paises as unknown as Record<string, number[]>)[pais] ??
    creencias.regiones[region ?? 'ECS'] ??
    creencias.regiones.ECS;
  const base = grupos?.base;
  const gini = presupuesto.efectos?.gini ?? base?.gini ?? 0;
  const peor = base ? base.entorno - (presupuesto.servicios?.calidad.medioambiente ?? 50) : 0;
  const menosUnidos = base ? base.cohesion - (estado.territorio?.cohesion ?? 50) : 0;
  const medios =
    1 -
    (base ? (Z.desigualdad * (gini - base.gini)) / 100 + Z.paro * (economia.paro - base.paro) : 0);
  const edad = pensiones?.politica.edad ?? 65;
  const joven = (desde: number, hasta: number): number =>
    demografia ? deEdad(demografia, desde, hasta) : (total * (hasta - desde)) / 70;
  const lista: Record<Grupo, number> = {
    trabajadores: ocupados - porCuenta,
    claseMedia: total * Z.claseMedia[nivel] * entre(medios, 0.3, 1.5),
    empresarios: porCuenta,
    funcionarios: publicos,
    jubilados: demografia ? deEdad(demografia, edad, 100) : total * 0.1,
    jovenes: joven(16, 30),
    estudiantes:
      joven(15, 18) * (educacion?.secundaria ?? 0.5) +
      joven(18, 24) * (educacion?.universidad ?? 0.2),
    parados: activos * economia.paro,
    agricultores: campo,
    religiosos: (total * religiosos!) / 100,
    laicos: (total * laicos!) / 100,
    ecologistas: total * Z.ecologistas[nivel] * entre(1 + Z.entorno * peor, 0.4, 3),
    militares: empleados.defensa + Z.policia * empleados.interior,
    inmigrantes: migracion?.extranjeros ?? 0,
    minorias: total * dePais(minorias, pais),
    regionalistas:
      total * dePais(regionalistas, pais) * entre(1 + Z.porCohesion * menosUnidos, 0.4, 3),
    claseAlta: total * Z.claseAlta[nivel],
  };
  for (const g of GRUPOS_SOCIALES) lista[g] = Math.max(0, Math.round(lista[g]));
  return lista;
}

/** Lo que pesa cada grupo en la opinión del país (suman 1): cuántos son y cuánto se hacen oír. */
export function pesosDe(estado: PaisConDatos, pais: string): Record<Grupo, number> {
  const cuantos = tamanosDe(estado, pais);
  const { base } = config.peso;
  const suyo = (g: Grupo): number => cuantos[g] * (base + ((1 - base) * GRUPO[g].moviliza) / 100);
  const total = Math.max(
    1,
    GRUPOS_SOCIALES.reduce((t, g) => t + suyo(g), 0),
  );
  return Object.fromEntries(GRUPOS_SOCIALES.map((g) => [g, suyo(g) / total])) as Record<
    Grupo,
    number
  >;
}

// ── Lo contentos que están ──

/** Lo que le importa hoy a un grupo: lo que más preocupa a la población (Fase 64) pesa más. Suma 1. */
export function loQueLeImporta(
  grupo: Grupo,
  pesan?: readonly number[],
): readonly (readonly [Tema, number])[] {
  if (!pesan) return IMPORTA[grupo];
  const lista = IMPORTA[grupo].map(([tema, peso]): readonly [Tema, number] => [
    tema,
    peso * pesaHoy(pesan, LUGAR[tema]),
  ]);
  const total = lista.reduce((t, [, n]) => t + Math.abs(n), 0);
  return lista.map(([tema, n]) => [tema, n / total]);
}

/** Lo que suma o quita un tema a un grupo, en puntos: lo bien que va y lo que ha cambiado. */
export interface PuntosDeTema {
  tema: Tema;
  va: number;
  cambia: number;
}
const loQueSuma = (
  peso: number,
  nota: number,
  normal: number,
  dureza: number,
): [number, number] => {
  const cambia = K.cambia * peso * (nota - normal);
  return [K.va * peso * nota, cambia < 0 ? cambia * dureza : cambia];
};

/** Por qué está así un grupo: los puntos de cada tema que le importa, sobre 50. */
export function motivosDelGrupo(
  partida: Pick<Partida, 'paises' | 'fecha' | 'opciones'>,
  pais: string,
  grupo: Grupo,
): PuntosDeTema[] {
  const estado = partida.paises[pais];
  if (!conDatos(estado) || !estado.grupos) return [];
  const { grupos } = estado;
  const notas = notasDeLosTemas(estado, grupos.base, pais, partida.fecha);
  const dureza = durezaDe(partida.opciones.dificultad);
  return loQueLeImporta(grupo, estado.opinion?.pesan).map(([tema, peso]) => {
    const i = LUGAR[tema];
    const [va, cambia] = loQueSuma(peso, notas[i]!, grupos.normal[i] ?? notas[i]!, dureza);
    return { tema, va: redondo(va), cambia: redondo(cambia) };
  });
}

/** Lo que queda de un gesto un día. */
export const loQueQueda = ({ puntos, fecha, hasta }: GestoGrupo, hoy: string): number =>
  hoy >= hasta ? 0 : (puntos * diasEntre(hoy, hasta)) / Math.max(1, diasEntre(fecha, hasta));
/** Los puntos que le dan o le quitan a un grupo los gestos que aún recuerda. */
export const puntosDeGestos = (
  { gestos = [] }: Pick<GruposPais, 'gestos'>,
  grupo: Grupo,
  hoy: string,
): number => gestos.reduce((t, x) => (x.con === grupo ? t + loQueQueda(x, hoy) : t), 0);

/** Lo contento que estaría un grupo con unas notas, si nada cambiara más. */
export function haciaDonde(
  grupo: Grupo,
  notas: number[],
  normal: number[],
  dureza: number,
  gestos = 0,
  pesan?: readonly number[],
): number {
  let suma = 50 + gestos;
  for (const [tema, peso] of loQueLeImporta(grupo, pesan)) {
    const i = LUGAR[tema];
    const [va, cambia] = loQueSuma(peso, notas[i]!, normal[i] ?? notas[i]!, dureza);
    suma += va + cambia;
  }
  return entre(suma, 0, 100);
}

/** Lo que piensan de media, contando cada grupo según su peso. */
export const mediaDe = (
  contento: Record<Grupo, number>,
  pesos: Readonly<Record<Grupo, number>>,
): number => GRUPOS_SOCIALES.reduce((t, g) => t + contento[g] * pesos[g], 0);

/** Da a un país sus grupos, como están en 2010 (o al empezar a contar). */
export function estrenarGrupos(estado: EstadoPais, pais: string, fecha: string): void {
  if (!conDatos(estado) || estado.grupos) return;
  const { presupuesto, economia, territorio } = estado;
  const base = baseDeLosTemas(estado);
  const normal = notasDeLosTemas(estado, base, pais, fecha);
  const contento = Object.fromEntries(
    GRUPOS_SOCIALES.map((g) => [g, redondo(haciaDonde(g, normal, normal, 1))]),
  ) as Record<Grupo, number>;
  estado.grupos = {
    contento,
    normal,
    base: {
      ...base,
      gini: presupuesto.efectos?.gini ?? 0,
      paro: economia.paro,
      entorno: presupuesto.servicios?.calidad.medioambiente ?? 50,
      cohesion: territorio?.cohesion ?? 50,
      media: 50,
      contento: { ...contento },
    },
  };
  estado.grupos.base.media = redondo(mediaDe(contento, pesosDe(estado, pais)));
}

export function ponerGrupos(partida: Partida): void {
  for (const [pais, estado] of Object.entries(partida.paises))
    estrenarGrupos(estado, pais, partida.fecha);
}

/** Un mes: cada grupo se acerca a lo que piensa de lo que pasa, y lo de hoy se va dando por normal. */
export function avanzarGrupos(
  estado: PaisConDatos & { grupos: GruposPais },
  pais: string,
  fecha: string,
  dureza: number,
): void {
  const { grupos } = estado;
  const notas = notasDeLosTemas(estado, grupos.base, pais, fecha);
  for (const g of GRUPOS_SOCIALES) {
    const antes = grupos.contento[g];
    const gestos = puntosDeGestos(grupos, g, fecha);
    const va = haciaDonde(g, notas, grupos.normal, dureza, gestos, estado.opinion?.pesan);
    grupos.contento[g] = Math.round(100 * (antes + K.ritmo * (va - antes))) / 100;
  }
  grupos.normal = notas.map((n, i) => {
    const antes = grupos.normal[i] ?? n;
    return Math.round(100 * (antes + K.costumbre * (n - antes))) / 100 + 0;
  });
  // Lo que se nota en la popularidad (sin contar otra vez lo que ya han quitado o dado los servicios).
  const cambio = P.porPunto * (mediaDe(grupos.contento, pesosDe(estado, pais)) - grupos.base.media);
  const servicios = estado.presupuesto.servicios?.notada ?? 0;
  const suyo =
    cambio < 0
      ? Math.min(0, cambio - Math.min(0, servicios))
      : Math.max(0, cambio - Math.max(0, servicios));
  const nota = P.alMes * (entre(suyo, -P.maxima, P.maxima) - (grupos.notada ?? 0));
  grupos.notada = (grupos.notada ?? 0) + nota;
  estado.popularidad = entre(estado.popularidad + nota, 0, 100);
  hacerNotar(estado, tamanosDe(estado, pais), pesosDe(estado, pais));
}

/** Guarda cómo están este mes, para el gráfico del jugador. */
function apuntarGrupos(grupos: GruposPais): void {
  const serie = grupos.serie ?? ({} as Record<Grupo, number[]>);
  grupos.serie = Object.fromEntries(
    GRUPOS_SOCIALES.map((g) => [
      g,
      [...(serie[g] ?? [grupos.base.contento[g]]), redondo(grupos.contento[g])].slice(
        -config.mesesSerie,
      ),
    ]),
  ) as Record<Grupo, number[]>;
}

/** Sistema de los grupos sociales: cada mes, después de los servicios. */
export const sistemaGrupos: Sistema = (pasos, partida) => {
  for (const paso of pasos) {
    if (paso.ritmo !== 'mensual') continue;
    const dureza = durezaDe(partida.opciones.dificultad);
    for (const [pais, estado] of Object.entries(partida.paises)) {
      if (!conDatos(estado)) continue;
      if (!estado.grupos) estrenarGrupos(estado, pais, paso.fecha);
      else avanzarGrupos(estado as PaisConDatos & { grupos: GruposPais }, pais, paso.fecha, dureza);
      if (pais === partida.jugador.paisId) apuntarGrupos(estado.grupos!);
    }
  }
};
