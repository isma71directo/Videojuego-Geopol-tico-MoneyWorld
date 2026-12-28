/**
 * Lo que se decide para ayudar o presionar a otro país (Fase 59): ayuda en dinero o en alimentos, perdonar su deuda, los tres
 * pasos de la presión, volver a tener relaciones, reconocer Estados y mediar entre dos países enfrentados. Las cuentas de la
 * tensión están en tension.ts. Parámetros en config/tension.json. Motor puro, sin interfaz.
 */
import { avisar, cambiarPopularidad, conDatos, type Acontecimiento } from './acontecimientos';
import type { Azar } from './azar';
import { pibNominal } from './economia';
import operaciones from './config/operaciones-secretas.json';
import config from './config/tension.json';
import { ofensaDe, prometerNoEspiar } from './contraespionaje';
import relaciones from './config/relaciones.json';
import { proteccionDe } from './defensa-comun';
import { quitarBarreras } from './decidir-aranceles';
import { motivoContra } from './decidir-sanciones';
import { perdonarDeuda, tieneDe, valorDeLaDeuda } from './deuda-ajena';
import { sumarMeses } from './efectos';
import { embajadaDe, escalaDe, ponerEmbajada, rotasEn2010 } from './embajadas';
import { pesoEnElMundo } from './imagen';
import type { Partida } from './partida';
import { habitantesDe, totalIngresos } from './presupuesto';
import { apuntarEntre, CONFLICTOS, libertadesDe, relacionEntre } from './relaciones';
import { efectoEn } from './secretos';
import {
  apuntarRestablecidas,
  claveTension,
  cuantosReconocen,
  duenoDe,
  esEstado,
  NIVELES_TENSION,
  nivelDeTension,
  otrosQueOpinan,
  porTaiwan,
  reconoce,
  seReconocen,
  sinRelaciones,
  tensionDe,
  tensionEntre,
  type Estado,
  type MotivoTension,
  type NivelTension,
} from './tension';
import { aduanaDe, deQuienDepende } from './tratados';
import { MODOS_MEDIAR, type DiplomaciaPais, type Mediacion, type ModoMediar } from './viajes';
import { anotarDiplomacia, enLaImagen, losImportantes } from './visitas';

const { ayuda: A, pide: P, perdona: D, tension: T, ia: I, restablece: V, media: M } = config;
const R = config.reconoce;
const VECES = relaciones.partes.recuerdos.veces;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const decima = (n: number): number => Math.round(10 * n) / 10 || 0;
type Par = readonly [number, number];
/** La probabilidad según una nota: con «mitad», una de cada dos veces. */
const segun = (nota: number, [mitad, ancho]: Par): number =>
  Math.round(100 / (1 + Math.exp(-(nota - mitad) / ancho))) / 100;

export type NivelAyuda = 1 | 2 | 3;
export const NIVELES_AYUDA: readonly NivelAyuda[] = [1, 2, 3];
export const CLASES_AYUDA = ['dinero', 'alimentos'] as const;
export type ClaseAyuda = (typeof CLASES_AYUDA)[number];

export type AccionTension =
  | { ayuda: { a: string; que: ClaseAyuda; nivel: NivelAyuda } }
  | { pideAyuda: string }
  | { perdona: string }
  /** Sube, baja o quita la presión sobre un país. */
  | { presiona: { a: string; nivel: NivelTension } }
  /** Volver a tener relaciones con un país con el que no hay. */
  | { restablece: string }
  | { reconoce: { estado: string; si: boolean } }
  /** Un Estado en disputa pide a otro país que lo reconozca. */
  | { pideReconocer: string }
  | { media: { entre: [string, string]; modo: ModoMediar } };

const CLAVES = [
  'ayuda',
  'pideAyuda',
  'perdona',
  'presiona',
  'restablece',
  'reconoce',
  'pideReconocer',
  'media',
] as const;
/** Los que pueden subir la presión contra un país: se llevan mal con él y tienen relaciones. */
export const quienesPresionarian = (partida: Partida, contra: string): string[] =>
  losImportantes(partida, 80).filter(
    (x) => relacionEntre(partida, contra, x) <= I.contra && !sinRelaciones(partida, contra, x),
  );
/** La probabilidad de que uno la suba en un año. */
export function presionariaEnUnAno(partida: Partida, de: string, contra: string): number {
  const lista = quienesPresionarian(partida, contra);
  // (Una alianza que protege los hace pensárselo.)
  const alMes = (I.jugador * (1 - proteccionDe(partida, contra))) / lista.length;
  return lista.includes(de) ? 1 - (1 - alMes) ** 12 : 0;
}
export const esDeTension = (accion: object): accion is AccionTension =>
  CLAVES.some((x) => x in accion);

const diplomaciaDe = (partida: Partida): DiplomaciaPais | undefined =>
  partida.paises[partida.jugador.paisId]?.diplomacia;
/** Hasta cuándo no se puede repetir algo, si aún no se puede. */
export function descansaHasta(partida: Partida, que: string): string | undefined {
  const hasta = diplomaciaDe(partida)?.descansos?.[que];
  return hasta && hasta > partida.fecha ? hasta : undefined;
}
function descansar(partida: Partida, que: string, meses: number): void {
  const suya = diplomaciaDe(partida);
  if (!suya) return;
  const siguen = Object.entries(suya.descansos ?? {}).filter(([, x]) => x > partida.fecha);
  suya.descansos = { ...Object.fromEntries(siguen), [que]: sumarMeses(partida.fecha, meses) };
}
const ingresosDe = (partida: Partida, pais: string): number => {
  const { presupuesto } = partida.paises[pais] ?? {};
  return presupuesto ? totalIngresos(presupuesto) : 0;
};
/** Lo que produce un país por habitante. */
const porHabitante = (partida: Partida, pais: string): number => {
  const estado = partida.paises[pais];
  return conDatos(estado) ? pibNominal(estado.economia) / Math.max(1, habitantesDe(estado)) : 0;
};
/** Lo que se recuerda entre dos países, en puntos de la relación. */
const recordar = (
  partida: Partida,
  a: string,
  b: string,
  tipo: string,
  puntos: number,
  meses: number,
): void => apuntarEntre(partida, a, b, { tipo, puntos: puntos / VECES, meses });

// ── Ayudar ──

export type NoAyuda =
  'suya' | 'territorio' | 'sinRelaciones' | 'rico' | 'pobre' | 'sobra' | 'pronto' | 'dinero' | null;
export interface PrevisionAyuda {
  no: NoAyuda;
  desde?: string;
  coste: number;
  /** Los puntos de la relación, la popularidad y la imagen. */
  puntos: number;
  popularidad: number;
  imagen: number;
  /** La probabilidad de que la mitad se pierda por el camino. */
  pierde: number;
}
const ajeno = (partida: Partida, pais: string, con: string): 'suya' | 'territorio' | null =>
  deQuienDepende(con) === deQuienDepende(pais)
    ? 'suya'
    : deQuienDepende(con) !== con || !conDatos(partida.paises[con])
      ? 'territorio'
      : null;
export function preverAyudaPais(
  partida: Partida,
  pais: string,
  { a, que, nivel }: { a: string; que: ClaseAyuda; nivel: NivelAyuda },
): PrevisionAyuda {
  const estado = partida.paises[pais]!;
  const vale = A.parte[nivel - 1]! * ingresosDe(partida, pais);
  const coste = vale * (que === 'alimentos' ? A.alimentos.cuesta : 1);
  const desde = descansaHasta(partida, `ayuda ${a}`);
  const no: NoAyuda =
    ajeno(partida, pais, a) ??
    (sinRelaciones(partida, pais, a)
      ? 'sinRelaciones'
      : porHabitante(partida, a) >= A.rico * porHabitante(partida, pais)
        ? 'rico'
        : desde
          ? 'pronto'
          : (estado.tesoreria ?? 0) < coste
            ? 'dinero'
            : null);
  const paro = (estado.economia?.paro ?? 0) > A.paro ? 1.5 : 1;
  return {
    ...{ no, coste, ...(desde ? { desde } : {}) },
    puntos: decima(
      Math.min(
        A.maximo[nivel - 1]!,
        A.puntos * Math.sqrt(vale / Math.max(1, ingresosDe(partida, a))),
      ),
    ),
    popularidad: decima(
      A.popularidad[nivel - 1]! * paro + (que === 'alimentos' ? A.alimentos.popularidad : 0),
    ),
    imagen: A.imagen[nivel - 1]!,
    pierde: que === 'dinero' && libertadesDe(a) < A.pocas ? A.pierde : 0,
  };
}
/** Manda la ayuda. Devuelve la parte que ha llegado. */
function mandar(
  partida: Partida,
  pais: string,
  pide: { a: string; que: ClaseAyuda; nivel: NivelAyuda },
  p: PrevisionAyuda,
  azar: Azar,
): number {
  const { a, que } = pide;
  const llega = p.pierde && azar.probabilidad(p.pierde) ? 0.5 : 1;
  const otro = partida.paises[a]!;
  partida.paises[pais]!.tesoreria! -= p.coste;
  if (que === 'dinero') otro.tesoreria = (otro.tesoreria ?? 0) + llega * p.coste;
  else if (conDatos(otro))
    cambiarPopularidad(otro, `ayuda-${pais}-${partida.fecha}`, A.alimentos.suya);
  recordar(partida, pais, a, 'ayudaPais', llega * p.puntos, A.meses);
  enLaImagen(partida, pais, p.imagen, A.imagen[3]!);
  return llega;
}

export interface PrevisionPide {
  no: NoAyuda;
  desde?: string;
  acepta: number;
  /** Lo que daría, la imagen que se pierde y lo que baja la relación. */
  da: number;
  imagen: number;
  puntos: number;
}
export function preverPedirAyuda(partida: Partida, pais: string, con: string): PrevisionPide {
  const estado = partida.paises[pais]!;
  const desde = [`pide ${con}`, 'pide']
    .flatMap((x) => descansaHasta(partida, x) ?? [])
    .sort()
    .at(-1);
  const no: NoAyuda =
    ajeno(partida, pais, con) ??
    (sinRelaciones(partida, pais, con)
      ? 'sinRelaciones'
      : porHabitante(partida, pais) > P.hasta
        ? 'sobra'
        : porHabitante(partida, con) <= P.veces * porHabitante(partida, pais)
          ? 'pobre'
          : desde
            ? 'pronto'
            : null);
  return {
    ...{ no, ...(desde ? { desde } : {}) },
    acepta: segun(relacionEntre(partida, pais, con), P.relacion as unknown as Par),
    da: Math.min(
      P.parte * (estado.economia ? pibNominal(estado.economia) : 0),
      P.tope * ingresosDe(partida, con),
    ),
    imagen: P.imagen[0]!,
    puntos: P.recuerda[0]!,
  };
}

export interface PrevisionPerdon {
  no: 'suya' | 'territorio' | 'nada' | null;
  /** Lo que se deja de cobrar. */
  valor: number;
  puntos: number;
  popularidad: number;
  imagen: number;
}
export function preverPerdon(partida: Partida, pais: string, con: string): PrevisionPerdon {
  const valor = valorDeLaDeuda(partida, pais, con);
  return {
    no: ajeno(partida, pais, con) ?? (tieneDe(partida, pais, con) > 0 ? null : 'nada'),
    valor,
    puntos: decima(
      Math.min(D.maximo, D.puntos * Math.sqrt(valor / Math.max(1, ingresosDe(partida, con)))),
    ),
    popularidad: decima(
      Math.max(D.peor, D.popularidad * Math.sqrt(valor / Math.max(1, ingresosDe(partida, pais)))),
    ),
    imagen: D.imagen[0]!,
  };
}

// ── Presionar ──

export interface PrevisionTension {
  no: 'suya' | 'territorio' | 'noReconocido' | 'sinRelaciones' | 'igual' | 'pronto' | null;
  desde?: string;
  hoy: NivelTension;
  motivo: MotivoTension | null;
  /** La probabilidad de que haga lo mismo y, al mes, de que ceda. */
  responde: number;
  cede: number;
  /** Los puntos de la relación, lo que se vende de menos (tanto por uno), la popularidad y la imagen. */
  puntos: number;
  vende: number;
  popularidad: number;
  imagen: number;
}
/** Por qué se le presiona: porque pone barreras, porque reprime a su población o porque espía. */
const porQue = (partida: Partida, pais: string, a: string): MotivoTension | null =>
  motivoContra(partida, aduanaDe(partida, pais), a) ??
  motivoContra(partida, pais, a) ??
  (ofensaDe(partida, pais, a) ? 'espionaje' : null);
export function preverTension(
  partida: Partida,
  pais: string,
  a: string,
  nivel: NivelTension,
): PrevisionTension {
  const ya = tensionDe(partida, pais, a);
  const hoy = ya?.nivel ?? 0;
  const sube = nivel > hoy;
  const motivo = porQue(partida, pais, a);
  const desde = ya && !sube ? sumarMeses(ya.desde, T.calma) : undefined;
  const pronto = desde !== undefined && desde > partida.fecha;
  const no =
    ajeno(partida, pais, a) ??
    (!seReconocen(partida, pais, a)
      ? 'noReconocido'
      : sinRelaciones(partida, pais, a)
        ? 'sinRelaciones'
        : nivel === hoy
          ? 'igual'
          : pronto
            ? 'pronto'
            : null);
  // (Lo que cuenta es el paso más alto de los dos.)
  const suyo = nivelDeTension(partida, a, pais);
  const contesta = tensionDe(partida, a, pais)?.motivo === 'responde';
  const queda = Math.max(nivel, contesta && !sube ? 0 : suyo);
  const antes = tensionEntre(partida, pais, a);
  const con = motivo ? 'con' : 'sin';
  const cambio = (lista: readonly number[]): number => lista[nivel]! - lista[hoy]!;
  return {
    ...{ no, hoy, motivo, ...(pronto ? { desde } : {}) },
    responde: sube ? T.responde[nivel]! : 0,
    cede: motivo && nivel ? T.cede[nivel]! : 0,
    puntos: decima(T.puntos[queda]! - T.puntos[antes]! + (sube ? VECES * T.recuerda[nivel]! : 0)),
    vende: Math.exp(T.vende[queda]!) - Math.exp(T.vende[antes]!),
    popularidad: sube && motivo ? decima(cambio(T.gusta)) : 0,
    imagen: sube ? decima(cambio(T.imagen[con])) : 0,
  };
}
/** Pone (o quita) la presión de un país sobre otro. */
export function ponerTension(
  partida: Partida,
  de: string,
  a: string,
  nivel: NivelTension,
  motivo?: MotivoTension,
): void {
  const { [claveTension(de, a)]: ya, ...resto } = partida.tension ?? {};
  const antes = tensionEntre(partida, de, a);
  const nueva = nivel
    ? {
        ...resto,
        [claveTension(de, a)]: { nivel, desde: partida.fecha, ...(motivo ? { motivo } : {}) },
      }
    : resto;
  if (Object.keys(nueva).length) partida.tension = nueva;
  else delete partida.tension;
  // (La crisis se recuerda una vez, aunque el otro haga lo mismo.)
  if (nivel > (ya?.nivel ?? 0) && motivo !== 'responde')
    recordar(partida, de, a, 'tension', VECES * T.recuerda[nivel]!, T.meses);
  if (nivel === 3 && antes < 3) {
    // Se cierran las dos embajadas.
    for (const [x, y] of [
      [de, a],
      [a, de],
    ] as const)
      if (embajadaDe(partida, x, y)) ponerEmbajada(partida, x, y, 0);
  } else if (antes === 3 && tensionEntre(partida, de, a) < 3) volverAbrir(partida, de, a);
}
/** Vuelve a haber relaciones: cada uno abre una embajada pequeña. */
function volverAbrir(partida: Partida, a: string, b: string): void {
  if (sinRelaciones(partida, a, b)) return;
  for (const [x, y] of [
    [a, b],
    [b, a],
  ] as const)
    if (!embajadaDe(partida, x, y)) ponerEmbajada(partida, x, y, 1);
}
/** El otro hace lo mismo, o no. */
function responderIgual(partida: Partida, de: string, a: string, azar: Azar): boolean {
  const nivel = nivelDeTension(partida, de, a);
  if (nivelDeTension(partida, a, de) >= nivel || !azar.probabilidad(T.responde[nivel]!))
    return false;
  ponerTension(partida, a, de, nivel, 'responde');
  return true;
}

export interface PrevisionVuelve {
  no: 'suya' | 'territorio' | 'noReconocido' | 'yaHay' | 'taiwan' | 'pronto' | null;
  desde?: string;
  acepta: number;
  puntos: number;
  imagen: number;
}
export function preverVuelve(partida: Partida, pais: string, con: string): PrevisionVuelve {
  // (Tras romperlas, hay que esperar unos meses.)
  const rota = [tensionDe(partida, pais, con), tensionDe(partida, con, pais)]
    .flatMap((x) => (x?.nivel === 3 ? [sumarMeses(x.desde, T.calma)] : []))
    .filter((x) => x > partida.fecha);
  const desde = [...rota, descansaHasta(partida, `vuelve ${con}`) ?? ''].sort().findLast(Boolean);
  return {
    no:
      ajeno(partida, pais, con) ??
      (!seReconocen(partida, pais, con)
        ? 'noReconocido'
        : porTaiwan(partida, pais, con)
          ? 'taiwan'
          : !sinRelaciones(partida, pais, con)
            ? 'yaHay'
            : desde
              ? 'pronto'
              : null),
    ...(desde ? { desde } : {}),
    acepta: segun(relacionEntre(partida, pais, con), V.acepta as unknown as Par),
    puntos: V.recuerda[0]! - T.puntos[tensionEntre(partida, pais, con)]!,
    imagen: V.imagen[0]!,
  };
}
function volver(partida: Partida, a: string, b: string): void {
  for (const [x, y] of [
    [a, b],
    [b, a],
  ] as const)
    if (tensionDe(partida, x, y)) ponerTension(partida, x, y, 0);
  apuntarRestablecidas(partida, a, b);
  volverAbrir(partida, a, b);
  recordar(partida, a, b, 'relacionesVuelven', V.recuerda[0]!, V.recuerda[1]!);
}

// ── Reconocer Estados ──

export interface PrevisionReconoce {
  no: 'suyo' | 'igual' | 'pronto' | null;
  desde?: string;
  hoy: boolean;
  cuantos: number;
  parte: number;
  /** Cómo cambia la relación con el Estado, con quien lo considera suyo y con los demás. */
  con: { pais: string; puntos: number }[];
  dueno: string;
  /** Lo que hará el país que lo considera suyo. */
  responde: NivelTension;
  popularidad: number;
  imagen: number;
}
export function preverReconoce(
  partida: Partida,
  pais: string,
  estado: Estado,
  si: boolean,
): PrevisionReconoce {
  const hoy = reconoce(partida, pais, estado);
  const x = config.estados[estado];
  const { cuantos, parte } = cuantosReconocen(partida, estado);
  const desde = descansaHasta(partida, `reconoce ${estado}`);
  const veces = si ? 1 : -0.5;
  // (Con más de medio mundo a favor, sube la imagen; en contra de casi todos, baja.)
  const imagen = parte >= R.muchos[0]! ? R.muchos[1]! : parte < R.pocos[0]! ? R.pocos[1]! : 0;
  return {
    no: estado === pais || x.de === pais ? 'suyo' : hoy === si ? 'igual' : desde ? 'pronto' : null,
    ...{ hoy, cuantos, parte, dueno: x.de, ...(desde ? { desde } : {}) },
    con: [
      { pais: estado as string, puntos: config.suyo * veces },
      { pais: x.de, puntos: x.puntos * veces },
      ...Object.entries(otrosQueOpinan(estado)).map(([id, n]) => ({ pais: id, puntos: n * veces })),
    ].filter((y) => y.pais !== pais && y.puntos && partida.paises[y.pais]),
    responde:
      si && nivelDeTension(partida, x.de, pais) < x.responde ? (x.responde as NivelTension) : 0,
    popularidad: decima(si ? x.gusta : -x.gusta / 2),
    imagen: decima(si ? imagen : -imagen / 2),
  };
}
/** Un país empieza (o deja) de reconocer a un Estado, y quien lo considera suyo contesta. */
export function ponerReconoce(
  partida: Partida,
  pais: string,
  estado: Estado,
  si: boolean,
): NivelTension {
  const p = preverReconoce(partida, pais, estado, si);
  partida.reconocen = { ...partida.reconocen, [claveTension(pais, estado)]: si };
  enLaImagen(partida, pais, p.imagen, R.muchos[2]!);
  if (!si) {
    recordar(partida, pais, estado, 'dejaDeReconocer', config.quita[0]!, config.quita[1]!);
    // (Quien había contestado por ello, vuelve.)
    if (tensionDe(partida, p.dueno, pais)?.motivo === 'reconoce')
      ponerTension(partida, p.dueno, pais, 0);
  } else if (p.responde) ponerTension(partida, p.dueno, pais, p.responde, 'reconoce');
  return p.responde;
}
export interface PrevisionPideReconocer {
  no: 'suyo' | 'ya' | 'pronto' | null;
  desde?: string;
  acepta: number;
  puntos: number;
  imagen: number;
}
/** El país es un Estado en disputa: ¿lo reconocería otro? */
export function preverPideReconocer(
  partida: Partida,
  pais: string,
  con: string,
): PrevisionPideReconocer {
  const desde = descansaHasta(partida, `pidereconocer ${con}`);
  const { parte } = cuantosReconocen(partida, pais);
  return {
    no:
      !esEstado(pais) || duenoDe(pais) === con || ajeno(partida, pais, con)
        ? 'suyo'
        : reconoce(partida, con, pais)
          ? 'ya'
          : desde || pedidosEsteMes(partida) >= R.pide.mes
            ? 'pronto'
            : null,
    ...(desde ? { desde } : {}),
    acepta: segun(
      relacionEntre(partida, pais, con) + 25 * parte,
      R.pide.relacion as unknown as Par,
    ),
    puntos: config.suyo,
    imagen: R.muchos[1]!,
  };
}
const pedidosEsteMes = (partida: Partida): number => {
  const hace = sumarMeses(partida.fecha, R.pide.descanso - 1);
  return Object.entries(diplomaciaDe(partida)?.descansos ?? {}).filter(
    ([que, hasta]) => que.startsWith('pidereconocer') && hasta > hace,
  ).length;
};

// ── Mediar ──

export interface Conflicto {
  entre: [string, string];
  motivo: string;
  puntos: number;
  relacion: number;
}
/** Los países enfrentados entre los que se podría mediar, de los que más pesan a los que menos. */
export function conflictosDelMundo(partida: Partida, pais: string, cuantos = 12): Conflicto[] {
  const mio = deQuienDepende(pais);
  return CONFLICTOS.filter(
    ({ entre: [a, b], puntos }) =>
      puntos <= M.conflicto &&
      a !== mio &&
      b !== mio &&
      conDatos(partida.paises[a]) &&
      conDatos(partida.paises[b]),
  )
    .map((x) => ({ ...x, relacion: relacionEntre(partida, ...x.entre) }))
    .filter((x) => x.relacion <= M.relacion)
    .map((x) => ({
      x,
      // (Primero, los que lo aceptarían.)
      quieren: x.entre.every(
        (y) => relacionEntre(partida, pais, y) >= M.acepta && !sinRelaciones(partida, pais, y),
      ),
      pesa:
        Math.sqrt(pesoEnElMundo(partida, x.entre[0]) * pesoEnElMundo(partida, x.entre[1])) *
        Math.sqrt(-x.puntos),
    }))
    .sort((x, y) => Number(y.quieren) - Number(x.quieren) || y.pesa - x.pesa)
    .slice(0, cuantos)
    .map(({ x }) => x);
}
export interface PrevisionMedia {
  no: 'nadie' | 'sinRelaciones' | 'noQuiere' | 'yaHay' | 'pronto' | 'dinero' | null;
  desde?: string;
  /** Quién no quiere, y la relación que hace falta. */
  quien?: string;
  pide: number;
  coste: number;
  meses: number;
  /** La probabilidad de un acuerdo y de que al menos se calmen. */
  suerte: number;
  calma: number;
}
const parDeLaMediacion = ([a, b]: readonly [string, string]): string =>
  a < b ? `${a} ${b}` : `${b} ${a}`;
export function preverMedia(
  partida: Partida,
  pais: string,
  par: readonly [string, string],
  modo: ModoMediar,
): PrevisionMedia {
  const estado = partida.paises[pais]!;
  const clave = parDeLaMediacion(par);
  const conflicto = CONFLICTOS.find((x) => parDeLaMediacion(x.entre) === clave);
  const con = par.map((x) => ({ x, relacion: relacionEntre(partida, pais, x) }));
  const peor = con[0]!.relacion < con[1]!.relacion ? con[0]! : con[1]!;
  const desde = descansaHasta(partida, `media ${clave}`);
  const coste = M.cuesta[modo] * Math.max(0.25, escalaDe(estado));
  const S = M.suerte;
  const suerte = conflicto
    ? entre(
        S.base +
          M.suma[modo] +
          (S.relacion * (con[0]!.relacion + con[1]!.relacion)) / 2 +
          S.imagen * ((estado.imagen?.nota ?? 50) - 50) +
          S.conflicto * conflicto.puntos +
          S.peso * Math.log10(1 + 100 * pesoEnElMundo(partida, pais)),
        S.limites[0]!,
        S.limites[1]!,
      )
    : 0;
  const cortado = con.find(({ x }) => sinRelaciones(partida, pais, x));
  const no =
    !conflicto || par.some((x) => deQuienDepende(x) === deQuienDepende(pais))
      ? 'nadie'
      : cortado
        ? 'sinRelaciones'
        : peor.relacion < M.acepta
          ? 'noQuiere'
          : estado.diplomacia?.mediaciones?.length
            ? 'yaHay'
            : desde
              ? 'pronto'
              : (estado.tesoreria ?? 0) < coste
                ? 'dinero'
                : null;
  return {
    ...{ no, ...(desde ? { desde } : {}), pide: M.acepta, coste, meses: M.meses },
    ...(no === 'sinRelaciones'
      ? { quien: cortado!.x }
      : no === 'noQuiere'
        ? { quien: peor.x }
        : {}),
    suerte: Math.round(100 * suerte) / 100,
    calma: Math.round(100 * (1 - suerte) * M.tregua) / 100,
  };
}
/** Llega el día: hay acuerdo, se calman o no se consigue nada. */
export function terminarMediacion(partida: Partida, x: Mediacion, azar: Azar): Acontecimiento {
  const pais = partida.jugador.paisId;
  const suya = partida.paises[pais]!.diplomacia!;
  suya.mediaciones = suya.mediaciones?.filter((y) => y !== x);
  if (!suya.mediaciones?.length) delete suya.mediaciones;
  const p = preverMedia(partida, pais, x.entre, x.modo);
  const dado = azar.siguiente();
  const como = dado < p.suerte ? 'bien' : dado < p.suerte + p.calma ? 'regular' : 'mal';
  const [puntos, meses, conQuien, imagen, popularidad] = (
    como === 'bien' ? M.bien : como === 'regular' ? M.calma : M.mal
  ) as [number, number, number, number, number];
  const [a, b] = x.entre;
  recordar(partida, a, b, 'mediacion', VECES * puntos, meses);
  if (como === 'bien')
    for (const [y, z] of [
      [a, b],
      [b, a],
    ] as const)
      if (tensionDe(partida, y, z)) ponerTension(partida, y, z, 0);
  for (const con of x.entre) recordar(partida, pais, con, 'mediacion', VECES * conQuien, 48);
  enLaImagen(partida, pais, imagen, 24);
  descansar(partida, `media ${parDeLaMediacion(x.entre)}`, M.descanso);
  return anotarDiplomacia(
    partida,
    pais,
    'mediaConflicto',
    { con: a, y: b, como },
    { coste: 0, intensidad: como === 'bien' ? 4 : 2, popularidad },
  );
}

// ── Decidir ──

const PAIS = (partida: Partida, x: unknown): x is string =>
  typeof x === 'string' && Boolean(partida.paises[x]?.economia);
export function decidirTension(
  partida: Partida,
  accion: AccionTension,
  azar: Azar,
): Acontecimiento | boolean {
  const pais = partida.jugador.paisId;
  const estado = partida.paises[pais];
  if (!conDatos(estado) || !estado.diplomacia) return false;
  if ('ayuda' in accion) {
    const { a, que, nivel } = accion.ayuda;
    if (!PAIS(partida, a) || !CLASES_AYUDA.includes(que) || !NIVELES_AYUDA.includes(nivel))
      return false;
    const p = preverAyudaPais(partida, pais, accion.ayuda);
    if (p.no) return false;
    const llega = mandar(partida, pais, accion.ayuda, p, azar);
    descansar(partida, `ayuda ${a}`, A.descanso);
    return anotarDiplomacia(
      partida,
      pais,
      'ayudaPais',
      { con: a, ayuda: que, como: llega < 1 ? 'mal' : 'bien' },
      { coste: p.coste, intensidad: 1, popularidad: decima(p.popularidad - (llega < 1 ? 0.5 : 0)) },
    );
  }
  if ('pideAyuda' in accion) {
    const con = accion.pideAyuda;
    if (!PAIS(partida, con)) return false;
    const p = preverPedirAyuda(partida, pais, con);
    if (p.no) return false;
    const da = azar.probabilidad(p.acepta);
    descansar(partida, `pide ${con}`, P.descanso);
    descansar(partida, 'pide', P.otra);
    enLaImagen(partida, pais, p.imagen, P.imagen[1]!);
    recordar(partida, pais, con, 'ayudaPedida', P.recuerda[0]!, P.recuerda[1]!);
    if (da) {
      estado.tesoreria += p.da;
      partida.paises[con]!.tesoreria! -= p.da;
    }
    return anotarDiplomacia(
      partida,
      pais,
      'ayudaPedida',
      { con, como: da ? 'bien' : 'mal', ...(da ? { dinero: Math.round(p.da) } : {}) },
      { intensidad: 2 },
    );
  }
  if ('perdona' in accion) {
    const con = accion.perdona;
    if (!PAIS(partida, con)) return false;
    const p = preverPerdon(partida, pais, con);
    if (p.no) return false;
    // (Ya no se le debe nada: los puntos que daba prestarle se cuentan en los del perdón.)
    const antes = relacionEntre(partida, pais, con);
    perdonarDeuda(partida, pais, con);
    const pierde = Math.max(0, antes - relacionEntre(partida, pais, con));
    recordar(partida, pais, con, 'deudaPerdonada', p.puntos + pierde, D.meses);
    enLaImagen(partida, pais, p.imagen, D.imagen[1]!);
    return anotarDiplomacia(
      partida,
      pais,
      'deudaPerdonada',
      { con, dinero: Math.round(p.valor) },
      { intensidad: 2, popularidad: p.popularidad },
    );
  }
  if ('presiona' in accion) {
    const { a, nivel } = accion.presiona;
    if (!PAIS(partida, a) || !NIVELES_TENSION.includes(nivel)) return false;
    const p = preverTension(partida, pais, a, nivel);
    if (p.no) return false;
    ponerTension(partida, pais, a, nivel, p.motivo ?? undefined);
    enLaImagen(partida, pais, p.imagen, T.imagen.meses);
    const sube = nivel > p.hoy;
    const responde = sube && responderIgual(partida, pais, a, azar);
    // (Si se da marcha atrás, el otro también, salvo que tuviera otro motivo.)
    const suya = tensionDe(partida, a, pais);
    if (!sube && suya?.motivo === 'responde') ponerTension(partida, a, pais, nivel, 'responde');
    return anotarDiplomacia(
      partida,
      pais,
      'tension',
      { con: a, paso: nivel, pasoAntes: p.hoy, ...(responde ? { responde: true } : {}) },
      { intensidad: Math.max(1, nivel), popularidad: p.popularidad },
    );
  }
  if ('restablece' in accion) {
    const con = accion.restablece;
    if (!PAIS(partida, con)) return false;
    const p = preverVuelve(partida, pais, con);
    if (p.no) return false;
    const si = azar.probabilidad(p.acepta);
    if (si) {
      volver(partida, pais, con);
      enLaImagen(partida, pais, p.imagen, V.imagen[1]!);
    } else descansar(partida, `vuelve ${con}`, V.descanso);
    return anotarDiplomacia(
      partida,
      pais,
      'relacionesVuelven',
      { con, como: si ? 'bien' : 'mal' },
      { intensidad: si ? 3 : 1 },
    );
  }
  if ('reconoce' in accion) {
    const { estado: cual, si } = accion.reconoce;
    if (!esEstado(cual) || typeof si !== 'boolean') return false;
    const p = preverReconoce(partida, pais, cual, si);
    if (p.no) return false;
    const paso = ponerReconoce(partida, pais, cual, si);
    descansar(partida, `reconoce ${cual}`, R.descanso);
    return anotarDiplomacia(
      partida,
      pais,
      'reconoceEstado',
      { con: cual, y: p.dueno, si, ...(paso ? { paso } : {}) },
      { intensidad: 3, popularidad: p.popularidad },
    );
  }
  if ('pideReconocer' in accion) {
    const con = accion.pideReconocer;
    if (!PAIS(partida, con) || !esEstado(pais)) return false;
    const p = preverPideReconocer(partida, pais, con);
    if (p.no) return false;
    const si = azar.probabilidad(p.acepta);
    descansar(partida, `pidereconocer ${con}`, R.pide.descanso);
    if (si) {
      ponerReconoce(partida, con, pais, true);
      enLaImagen(partida, pais, p.imagen, R.muchos[2]!);
    }
    return anotarDiplomacia(
      partida,
      pais,
      'reconoceEstado',
      { con, y: duenoDe(pais), si, ajena: true },
      { intensidad: si ? 3 : 1, popularidad: si ? 0.5 : 0 },
    );
  }
  const { entre: par, modo } = accion.media;
  if (!Array.isArray(par) || par.length !== 2 || !par.every((x) => PAIS(partida, x))) return false;
  if (!MODOS_MEDIAR.includes(modo)) return false;
  const p = preverMedia(partida, pais, par, modo);
  if (p.no) return false;
  estado.tesoreria -= p.coste;
  const hasta = sumarMeses(partida.fecha, M.meses);
  estado.diplomacia.mediaciones = [
    ...(estado.diplomacia.mediaciones ?? []),
    {
      id: `media-${par.join('-')}-${partida.fecha}`,
      entre: [...par],
      modo,
      hasta,
      coste: Math.round(p.coste),
    },
  ];
  return true;
}

// ── Cada día y cada mes ──

export function tensionCadaDia(partida: Partida, fecha: string, azar: Azar): void {
  for (const x of diplomaciaDe(partida)?.mediaciones?.filter((y) => y.hasta <= fecha) ?? [])
    avisar(partida, terminarMediacion(partida, x, azar), true);
}
/** El otro cede: quita sus barreras o deja de reprimir, y se acaba la presión. */
function ceden(partida: Partida, azar: Azar): void {
  const yo = partida.jugador.paisId;
  for (const [clave, x] of Object.entries(partida.tension ?? {})) {
    const [de, a] = clave.split('>') as [string, string];
    if (x.motivo !== 'aranceles' && x.motivo !== 'represion' && x.motivo !== 'espionaje') continue;
    // (El jugador no cede solo: decide él.)
    // (Y un Gobierno al que se ha desacreditado cede antes: Fase 60.)
    const veces = efectoEn(partida, de, 'desacreditar', a) ? operaciones.gana.desacreditar.cede : 1;
    if (a === yo || !azar.probabilidad(veces * T.cede[x.nivel]!)) continue;
    if (x.motivo === 'aranceles')
      for (const contra of new Set([de, aduanaDe(partida, de)]))
        quitarBarreras(partida, aduanaDe(partida, a), contra);
    if (x.motivo === 'espionaje') prometerNoEspiar(partida, de, a);
    ponerTension(partida, de, a, 0);
    if (tensionDe(partida, a, de)) ponerTension(partida, a, de, 0);
    if (de !== yo) continue;
    enLaImagen(partida, yo, 1.5, 24);
    const hecho = anotarDiplomacia(
      partida,
      yo,
      'tensionCede',
      { con: a, porque: x.motivo },
      { intensidad: 3, popularidad: 1.2 },
    );
    avisar(partida, hecho, true);
  }
}
/** Los demás también se presionan y se calman; pocas veces. */
function losDemas(partida: Partida, azar: Azar): void {
  const yo = partida.jugador.paisId;
  for (const [clave, x] of Object.entries(partida.tension ?? {})) {
    const [de, a] = clave.split('>') as [string, string];
    // (Lo del jugador lo decide él; y quien contesta a otro, cuando el otro se calma.)
    if (de === yo || (x.motivo === 'reconoce' && x.nivel === 3)) continue;
    if (x.motivo === 'responde' && tensionDe(partida, a, de)) continue;
    if (sumarMeses(x.desde, T.calma) > partida.fecha || !azar.probabilidad(I.baja)) continue;
    ponerTension(partida, de, a, 0);
    if (tensionDe(partida, a, de)?.motivo === 'responde') ponerTension(partida, a, de, 0);
    if (a !== yo) continue;
    avisar(
      partida,
      anotarDiplomacia(
        partida,
        yo,
        'tension',
        { con: de, paso: 0, pasoAntes: x.nivel, ajena: true },
        { intensidad: 2 },
      ),
      false,
    );
  }
  const subir = (de: string, a: string): void => {
    const hoy = nivelDeTension(partida, de, a);
    // (Romper del todo, solo si se llevan muy mal.)
    if (hoy >= 2 && relacionEntre(partida, de, a) > 1.6 * I.desde) return;
    const nivel = Math.min(3, hoy + 1) as Exclude<NivelTension, 0>;
    if (nivel === hoy || sinRelaciones(partida, de, a)) return;
    ponerTension(partida, de, a, nivel, 'conflicto');
    const contraMi = a === yo;
    if (!contraMi) responderIgual(partida, de, a, azar);
    const hecho = anotarDiplomacia(
      partida,
      contraMi ? yo : de,
      'tension',
      { con: contraMi ? de : a, paso: nivel, pasoAntes: hoy, ...(contraMi ? { ajena: true } : {}) },
      { intensidad: contraMi ? 1 + nivel : nivel },
    );
    if (contraMi) avisar(partida, hecho, nivel === 3);
  };
  if (azar.probabilidad(I.mes)) {
    const enfrentados = conflictosDelMundo(partida, yo, 40).filter(
      (x) => x.relacion <= I.desde && !sinRelaciones(partida, ...x.entre),
    );
    if (enfrentados.length) {
      const [a, b] = azar.elegir(enfrentados).entre;
      const [de, contra] = azar.probabilidad(0.5) ? [a, b] : [b, a];
      const protege = proteccionDe(partida, contra);
      if (!protege || !azar.probabilidad(protege)) subir(de, contra);
    }
  }
  if (azar.probabilidad(I.jugador * (1 - proteccionDe(partida, yo)))) {
    const contra = quienesPresionarian(partida, yo);
    if (contra.length) subir(azar.elegir(contra), yo);
  }
  if (azar.probabilidad(R.ia)) {
    const cual = azar.elegir(R.cuales.split(' ')) as Estado;
    const lista = losImportantes(partida, 190).filter(
      (x) =>
        x !== duenoDe(cual) &&
        !reconoce(partida, x, cual) &&
        relacionEntre(partida, x, cual) > relacionEntre(partida, x, duenoDe(cual)),
    );
    if (lista.length) {
      const quien = azar.elegir(lista);
      ponerReconoce(partida, quien, cual, true);
      anotarDiplomacia(
        partida,
        cual === yo ? yo : quien,
        'reconoceEstado',
        {
          ...{ con: cual === yo ? quien : cual, y: duenoDe(cual), si: true },
          ...(cual === yo ? { ajena: true } : {}),
        },
        { intensidad: 2 },
      );
    }
  }
  // De vez en cuando, un país con dinero ayuda a otro con menos.
  if (azar.probabilidad(A.ia)) {
    const de = azar.elegir(losImportantes(partida, 15));
    const pueden = losImportantes(partida, 190).filter(
      (x) => x !== de && relacionEntre(partida, de, x) > 10,
    );
    const a = pueden.length ? azar.elegir(pueden) : null;
    if (a) {
      const pide = { a, que: 'dinero' as const, nivel: 1 as const };
      const p = preverAyudaPais(partida, de, pide);
      if (!p.no) {
        const llega = mandar(partida, de, pide, p, azar);
        anotarDiplomacia(
          partida,
          de,
          'ayudaPais',
          { con: a, ayuda: 'dinero', como: llega < 1 ? 'mal' : 'bien' },
          { coste: p.coste, intensidad: 1 },
        );
      }
    }
  }
}
export function tensionCadaMes(partida: Partida, azar: Azar): void {
  const suya = diplomaciaDe(partida);
  if (suya?.descansos) {
    const siguen = Object.entries(suya.descansos).filter(([, x]) => x > partida.fecha);
    if (siguen.length) suya.descansos = Object.fromEntries(siguen);
    else delete suya.descansos;
  }
  ceden(partida, azar);
  losDemas(partida, azar);
}
/** ¿Se puede hablar de volver a tener relaciones? */
export const sinRelacionesDe = (partida: Partida, pais: string): string[] =>
  Object.keys(partida.paises).filter(
    (x) =>
      x !== pais &&
      !ajeno(partida, pais, x) &&
      (rotasEn2010(pais, x) || tensionEntre(partida, pais, x) === 3) &&
      sinRelaciones(partida, pais, x),
  );
