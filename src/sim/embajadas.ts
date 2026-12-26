/**
 * Las embajadas (Fase 59; GDD 6.19): de qué tamaño es la que tiene cada país en cada otro.
 *
 * - Lo de 2010 se calcula (no se guarda): los países que más comercian, los vecinos y los que se llevan bien tienen más. Solo se
 *   guarda lo que cambia.
 * - Los diplomáticos son los que son: para abrir en un sitio hay que tener libres, reducir otra o convocar plazas.
 * - Abrir o ampliar cuesta dinero, tarda en notarse y mejora la relación y lo que se vende; cerrar ahorra y hace lo contrario.
 *
 * Motor puro, sin interfaz; parámetros en «embajadas», en src/sim/config/diplomacia.json.
 */
import { parteDe, vendiaEn2010 } from './comercio';
import config from './config/diplomacia.json';
import { sumarMeses } from './efectos';
import type { EstadoPais, Partida } from './partida';
import { relacionDeAntes } from './relaciones';
import { seReconocen, sinRelaciones } from './tension';
import { deQuienDepende } from './tratados';

const E = config.embajadas;
export type NivelEmbajada = 0 | 1 | 2 | 3;
export const NIVELES_EMBAJADA: readonly NivelEmbajada[] = [0, 1, 2, 3];

const ROTAS = new Set(E.rotas.split(',').map((x) => x.split(' ').sort().join(' ')));
const parDe = (a: string, b: string): string => (a < b ? `${a} ${b}` : `${b} ${a}`);
const RECONOCEN = new Map(
  Object.entries(config.estados).map(([id, x]) => [id, new Set(x ? x.split(' ') : [])] as const),
);
/** Los Estados que no todos reconocen. */
export const EN_DISPUTA: readonly string[] = [...RECONOCEN.keys()];
/** ¿Reconocía un país a otro en 2010? */
export const reconocia = (quien: string, a: string): boolean =>
  RECONOCEN.get(a)?.has(quien) ?? true;
/** Las que estaban rotas en 2010 (sin contar a los Estados que uno de los dos no reconoce). */
export const rotasEn2010 = (a: string, b: string): boolean =>
  ROTAS.has(parDe(a, b)) || relacionDeAntes(a, b) <= E.rotaDesde;
/** ¿Tenían relaciones diplomáticas en 2010? */
export const sinRelaciones2010 = (a: string, b: string): boolean =>
  rotasEn2010(a, b) ||
  !reconocia(a, b) ||
  !reconocia(b, a) ||
  // (Quien reconoce a Taiwán no tiene embajada en China, y al revés.)
  (a === 'CHN' && reconocia(b, 'TWN')) ||
  (b === 'CHN' && reconocia(a, 'TWN'));

const vistas = new Map<string, NivelEmbajada>();
/** La que tenía un país en otro en 2010. */
export function embajadaDe2010(de: string, en: string): NivelEmbajada {
  if (deQuienDepende(de) !== de || deQuienDepende(en) !== en || de === en) return 0;
  const clave = `${de}>${en}`;
  const vista = vistas.get(clave);
  if (vista !== undefined) return vista;
  let nivel: NivelEmbajada = 0;
  if (!sinRelaciones2010(de, en)) {
    const peso = (x: string): number => Math.log10(1 + vendiaEn2010(x) / 1e3);
    const nota =
      E.de * peso(de) +
      E.en * peso(en) +
      E.comercio * Math.log10(1 + 10 * parteDe(de, en)) +
      E.relacion * relacionDeAntes(de, en);
    nivel = E.desde.filter((n) => nota >= n).length as NivelEmbajada;
  }
  vistas.set(clave, nivel);
  return nivel;
}

// ── Hoy ──

/** Una embajada que ha cambiado: el tamaño, lo que se notaba al cambiarla y desde cuándo. */
export interface Embajada {
  nivel: NivelEmbajada;
  antes: number;
  desde: string;
}
export type Embajadas = Record<string, Embajada>;
type ConEmbajadas = Pick<Partida, 'embajadas' | 'fecha'>;
const claveDe = (de: string, en: string): string => `${de}>${en}`;
const MES = 30.4 * 864e5;

export const embajadaDe = (
  { embajadas }: Pick<Partida, 'embajadas'>,
  de: string,
  en: string,
): NivelEmbajada => embajadas?.[claveDe(de, en)]?.nivel ?? embajadaDe2010(de, en);
/** Lo que se nota de ella: al abrirla o cambiarla, poco a poco (de 0 a 3). */
function seNota({ nivel, antes, desde }: Embajada, fecha: string): number {
  const lleva = (Date.parse(fecha) - Date.parse(desde)) / (E.tarda * MES);
  return antes + (nivel - antes) * Math.min(1, Math.max(0, lleva));
}
/** Cuánto más (o menos) se nota que la de 2010. */
export function cambioDeEmbajada(
  { embajadas, fecha }: ConEmbajadas,
  de: string,
  en: string,
): number {
  const suya = embajadas?.[claveDe(de, en)];
  return suya ? seNota(suya, fecha) - embajadaDe2010(de, en) : 0;
}
/** Lo que cambia la relación entre dos países por sus embajadas. */
export const relacionPorEmbajadas = (partida: ConEmbajadas, a: string, b: string): number =>
  partida.embajadas
    ? E.puntos * (cambioDeEmbajada(partida, a, b) + cambioDeEmbajada(partida, b, a))
    : 0;
/** Los países en los que ha cambiado la embajada de uno. */
export const dondeHaCambiado = ({ embajadas }: Pick<Partida, 'embajadas'>, de: string): string[] =>
  Object.keys(embajadas ?? {})
    .filter((clave) => clave.startsWith(`${de}>`))
    .map((clave) => clave.slice(de.length + 1));
export const ventasPorEmbajada = (partida: ConEmbajadas, de: string, en: string): number =>
  E.vende * cambioDeEmbajada(partida, de, en);

/** Cambia el tamaño de una embajada. */
export function ponerEmbajada(
  partida: Partida,
  de: string,
  en: string,
  nivel: NivelEmbajada,
): void {
  const clave = claveDe(de, en);
  const hoy = partida.embajadas?.[clave];
  const antes = hoy ? seNota(hoy, partida.fecha) : embajadaDe2010(de, en);
  partida.embajadas = {
    ...partida.embajadas,
    [clave]: { nivel, antes: Math.round(100 * antes) / 100, desde: partida.fecha },
  };
}
/** Olvida las que han vuelto a ser como en 2010. */
export function olvidarEmbajadas(partida: Partida): void {
  if (!partida.embajadas) return;
  const quedan = Object.entries(partida.embajadas).filter(([clave, x]) => {
    const [de, en] = clave.split('>') as [string, string];
    return (
      x.nivel !== embajadaDe2010(de, en) || Math.abs(seNota(x, partida.fecha) - x.nivel) > 0.01
    );
  });
  if (quedan.length) partida.embajadas = Object.fromEntries(quedan);
  else delete partida.embajadas;
}

// ── Los diplomáticos y lo que cuestan ──

const de2010 = new Map<string, number>();
/** Los que había en 2010 en las embajadas de un país, con los que tenía de más. */
export function diplomaticosDe2010(partida: Pick<Partida, 'paises'>, pais: string): number {
  let suyos = de2010.get(pais);
  if (suyos === undefined) {
    suyos = Object.keys(partida.paises).reduce(
      (n, en) => n + E.diplomaticos[embajadaDe2010(pais, en)]!,
      0,
    );
    de2010.set(pais, suyos);
  }
  return Math.ceil(suyos * (1 + E.libres)) + E.plaza.minimo;
}
/** Los que hacen falta para las embajadas que tiene hoy. */
export const enSuPuesto = (partida: Pick<Partida, 'paises' | 'embajadas'>, pais: string): number =>
  Object.keys(partida.paises).reduce(
    (n, en) => n + E.diplomaticos[embajadaDe(partida, pais, en)]!,
    0,
  );
export const loQueNecesita = (nivel: NivelEmbajada): number => E.diplomaticos[nivel]!;
/** Lo que cambia los precios de fuera según el tamaño del país y sus precios. */
export const escalaDe = ({ economia }: Pick<EstadoPais, 'economia'>): number =>
  economia ? Math.min(3, Math.max(0.25, (economia.pib / 1e12) ** 0.5)) * economia.nivelPrecios : 0;
/** Lo que cuesta al mes de más (o de menos) que la red de 2010 (dólares de hoy). */
export function loQueCuestanLasEmbajadas(partida: Partida, pais: string): number {
  const estado = partida.paises[pais];
  if (!estado?.diplomacia) return 0;
  const mas = estado.diplomacia.diplomaticos - diplomaticosDe2010(partida, pais);
  const edificios = dondeHaCambiado(partida, pais).reduce(
    (n, en) => n + E.mes[embajadaDe(partida, pais, en)]! - E.mes[embajadaDe2010(pais, en)]!,
    0,
  );
  return (mas * E.plaza.mes + edificios) * escalaDe(estado);
}

// ── Lo que se decide ──

export type NoEmbajada =
  | 'suya'
  | 'territorio'
  | 'noReconocido'
  | 'sinRelaciones'
  | 'igual'
  | 'diplomaticos'
  | 'muchas'
  | 'dinero'
  | null;
export interface PrevisionEmbajada {
  no: NoEmbajada;
  hoy: NivelEmbajada;
  /** Lo que cuesta ahora y lo que cambia cada mes (dólares de hoy). */
  coste: number;
  mes: number;
  /** Los diplomáticos que hacen falta de más (o que quedan libres). */
  diplomaticos: number;
  /** Cuando se note del todo: los puntos de la relación y lo que se vende a ese país (tanto por uno). */
  puntos: number;
  vende: number;
}
export const diplomaticosLibres = (partida: Partida, pais: string): number =>
  (partida.paises[pais]?.diplomacia?.diplomaticos ?? 0) - enSuPuesto(partida, pais);
/** Cuántas embajadas se han abierto o ampliado en el último año. */
export function abiertasEsteAno(partida: Partida, pais: string): number {
  const desde = sumarMeses(partida.fecha, -12);
  return dondeHaCambiado(partida, pais).filter((en) => {
    const x = partida.embajadas![claveDe(pais, en)]!;
    return x.desde > desde && x.nivel > x.antes;
  }).length;
}
export function preverEmbajada(
  partida: Partida,
  pais: string,
  en: string,
  nivel: NivelEmbajada,
): PrevisionEmbajada {
  const estado = partida.paises[pais];
  const hoy = embajadaDe(partida, pais, en);
  const escala = estado ? escalaDe(estado) : 0;
  const mes = (E.mes[nivel]! - E.mes[hoy]!) * escala;
  const coste = nivel > hoy ? E.abrir * mes : 0;
  const diplomaticos = loQueNecesita(nivel) - loQueNecesita(hoy);
  const sube = nivel > hoy;
  const no: NoEmbajada =
    deQuienDepende(en) === deQuienDepende(pais)
      ? 'suya'
      : deQuienDepende(en) !== en
        ? 'territorio'
        : !seReconocen(partida, pais, en)
          ? 'noReconocido'
          : sinRelaciones(partida, pais, en)
            ? 'sinRelaciones'
            : nivel === hoy
              ? 'igual'
              : sube && diplomaticos > diplomaticosLibres(partida, pais)
                ? 'diplomaticos'
                : sube && abiertasEsteAno(partida, pais) >= E.aLaVez
                  ? 'muchas'
                  : sube && coste > (estado?.tesoreria ?? 0)
                    ? 'dinero'
                    : null;
  return {
    ...{ no, hoy, coste, mes, diplomaticos },
    puntos: E.puntos * (nivel - hoy) + (sube ? 0 : 2 * E.cierra[0]!),
    vende: Math.exp(E.vende * (nivel - hoy)) - 1,
  };
}
export interface PrevisionPlazas {
  cuantas: number;
  coste: number;
  mes: number;
  meses: number;
  no: 'ya' | 'dinero' | null;
}
/** Ampliar el cuerpo diplomático. */
export function preverPlazas(partida: Partida, pais: string): PrevisionPlazas {
  const estado = partida.paises[pais]!;
  const { parte, minimo, meses, convocar, mes } = E.plaza;
  const total = estado.diplomacia?.diplomaticos ?? 0;
  const cuantas = Math.max(minimo, Math.round(parte * total));
  const coste = cuantas * convocar * escalaDe(estado);
  return {
    ...{ cuantas, coste, meses, mes: cuantas * mes * escalaDe(estado) },
    no: estado.diplomacia?.plazas ? 'ya' : estado.tesoreria < coste ? 'dinero' : null,
  };
}
