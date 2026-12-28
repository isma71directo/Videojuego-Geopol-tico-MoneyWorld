/**
 * Cómo se llevan los países (Fase 58; GDD 6.19): una nota de −100 a 100 entre cada dos, que se suma por partes.
 *
 * - Lo que venía de antes (config/relaciones-2010.json): lo que votan en las Naciones Unidas, si sus gobiernos se parecen,
 *   sus alianzas, las amistades y los conflictos, y lo que comercian.
 * - Lo que pasa en la partida: tratados, sanciones, ayudas, préstamos y lo que cada uno recuerda. No se guarda la nota: se
 *   calcula, y así cada punto tiene su motivo.
 * - Con el país del jugador, los recuerdos son los de su líder (personajes.ts); entre los demás se guardan en la partida.
 * - Lo que se le hace a un país también lo notan sus aliados y sus rivales.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/relaciones.json.
 */
import { conDatos } from './acontecimientos';
import { gruposJuntos, hanCambiado, type Grupo } from './alianzas';
import { parteDe } from './comercio';
import config from './config/relaciones.json';
import imagen from './config/imagen.json';
import datos from './config/relaciones-2010.json';
import { sumarMeses } from './efectos';
import { relacionPorEmbajadas } from './embajadas';
import { relacionPorImagen } from './imagen';
import { relacionPorPactos } from './pactos-paises';
import { relacionPorEstados, relacionPorTension } from './tension';
import { hayTratado, sancionesEntre } from './libre-comercio';
import type { Sistema } from './motor';
import type { Partida } from './partida';
import { totalIngresos } from './presupuesto';
import { puntosDelRecuerdo, type Recuerdo } from './recuerdos';
import { loQueTiene } from './tenedores';
import { deQuienDepende, paisesDeLaAduana, unionAduaneraDe } from './tratados';

const { partes: P, eco: E } = config;
export const NIVELES_RELACION = Object.keys(config.niveles) as NivelRelacion[];
export type NivelRelacion = keyof typeof config.niveles;
export type { Grupo };
export type MotivoRelacion =
  | 'votos'
  | 'libertades'
  | 'alianzas'
  | 'amistad'
  | 'conflicto'
  | 'comercio'
  | 'cercania'
  | 'tratado'
  | 'sanciones'
  | 'ayuda'
  | 'presion'
  | 'acreedor'
  | 'imagen'
  | 'prioritario'
  | 'suRival'
  | 'embajadas'
  | 'pactos'
  | 'tension'
  | 'estados'
  | 'recuerdos';
export interface ParteRelacion {
  motivo: MotivoRelacion;
  puntos: number;
  /** En las alianzas, cuáles; en las amistades y los conflictos, por qué. */
  detalle?: string[];
}
type ConRelaciones = Pick<
  Partida,
  | 'paises'
  | 'jugador'
  | 'fecha'
  | 'relaciones'
  | 'tratados'
  | 'rotos'
  | 'sanciones'
  | 'embajadas'
  | 'pactos'
  | 'tension'
  | 'reconocen'
  | 'restablecidas'
  | 'castigos'
  | 'convenios'
  | 'organizaciones'
>;

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const redondo = (n: number): number => Math.round(n * 10) / 10 || 0;
const suma = (l: readonly number[]): number => l.reduce((t, n) => t + n, 0);
export const claveDelPar = (a: string, b: string): string => (a < b ? `${a} ${b}` : `${b} ${a}`);

// ── Lo de 2010 ──

const VOTOS = datos.votos as Readonly<Record<string, number>>;
const LIBERTADES = datos.libertades as Readonly<Record<string, number>>;
const PARES = datos.pares as unknown as Readonly<Record<string, readonly [string, number][]>>;
/** Los países que estaban enfrentados en 2010, con los puntos de su conflicto y el motivo. */
export const CONFLICTOS = Object.entries(PARES).flatMap(
  ([par, lista]): { entre: [string, string]; puntos: number; motivo: string }[] => {
    const malos = lista.filter(([, n]) => n < 0);
    const peor = malos.reduce((m, x) => (x[1] < m[1] ? x : m), ['', 0] as [string, number]);
    const puntos = malos.reduce((n, x) => n + x[1], 0);
    return puntos ? [{ entre: par.split(' ') as [string, string], puntos, motivo: peor[0] }] : [];
  },
);
/** De 0 (ninguna) a 100. */
export const libertadesDe = (pais: string): number => LIBERTADES[pais] ?? 50;
/** Lo que suman las alianzas y los grupos en los que están los dos. */
function susAlianzas(partida: ConRelaciones | null, a: string, b: string): ParteRelacion | null {
  const suyas = gruposJuntos(partida, a, b);
  if (!suyas.length) return null;
  const [primera, ...otras] = suyas.map(({ puntos }) => puntos);
  const puntos = redondo(Math.min(P.alianzas.maximo, primera! + P.alianzas.otras * suma(otras)));
  return puntos ? { motivo: 'alianzas', puntos, detalle: suyas.map(({ id }) => id) } : null;
}
const yaVistas = new Map<string, readonly ParteRelacion[]>();
/** Lo que venía de antes: no cambia durante la partida. */
function deAntes(a: string, b: string): readonly ParteRelacion[] {
  const clave = claveDelPar(a, b);
  const vista = yaVistas.get(clave);
  if (vista) return vista;
  const partes: ParteRelacion[] = [];
  const sumar = (motivo: MotivoRelacion, puntos: number, detalle?: string[]): void => {
    const n = redondo(puntos);
    if (n) partes.push({ motivo, puntos: n, ...(detalle ? { detalle } : {}) });
  };
  const alianzas = susAlianzas(null, a, b);
  if (alianzas) partes.push(alianzas);
  const pares = PARES[clave] ?? [];
  for (const [motivo, vale] of [
    ['amistad', (n: number) => n > 0],
    ['conflicto', (n: number) => n < 0],
  ] as const) {
    const lista = pares.filter(([, n]) => vale(n));
    if (lista.length)
      sumar(
        motivo,
        suma(lista.map(([, n]) => n)),
        lista.map(([que]) => que),
      );
  }
  const distancia = Math.abs((VOTOS[a] ?? 0) - (VOTOS[b] ?? 0));
  sumar('votos', P.votos.igual + P.votos.distancia * distancia);
  const diferencia = Math.abs(libertadesDe(a) - libertadesDe(b));
  sumar('libertades', P.libertades.igual + P.libertades.distancia * diferencia);
  const vende = Math.max(parteDe(a, b), parteDe(b, a));
  sumar('comercio', P.comercio.puntos * Math.sqrt(Math.min(1, vende / P.comercio.lleno)));
  yaVistas.set(clave, partes);
  return partes;
}

/** Cómo se llevaban en 2010, sin nada de lo que ha pasado después. */
export const relacionDeAntes = (a: string, b: string): number =>
  deQuienDepende(a) === deQuienDepende(b)
    ? 100
    : suma(deAntes(deQuienDepende(a), deQuienDepende(b)).map((p) => p.puntos));

// ── Hoy ──

/** Lo que recuerda un país de otro. */
export function recuerdosEntre(partida: ConRelaciones, a: string, b: string): readonly Recuerdo[] {
  const propio = partida.jugador.paisId;
  if (a === propio || b === propio) {
    const otro = a === propio ? b : a;
    return partida.paises[propio]?.reuniones?.recuerdos[`lider-${otro}`] ?? [];
  }
  return partida.relaciones?.[claveDelPar(a, b)] ?? [];
}
/** Por qué se llevan así dos países: los puntos de cada cosa. */
export function partesDeLaRelacion(
  partida: ConRelaciones,
  uno: string,
  otro: string,
): ParteRelacion[] {
  // (Un territorio se lleva con los demás como el país del que depende.)
  const [a, b] = [deQuienDepende(uno), deQuienDepende(otro)];
  if (a === b) return [];
  const [estadoA, estadoB] = [partida.paises[a], partida.paises[b]];
  const partes = [...deAntes(a, b)];
  // (Al entrar en una alianza o salir de ella, cambia quiénes son sus aliados.)
  const cambiados = hanCambiado(partida);
  if (cambiados.has(a) || cambiados.has(b)) {
    const [antes, hoy] = [
      partes.findIndex((x) => x.motivo === 'alianzas'),
      susAlianzas(partida, a, b),
    ];
    if (antes >= 0) partes.splice(antes, 1);
    if (hoy) partes.unshift(hoy);
  }
  const sumar = (motivo: MotivoRelacion, puntos: number): void => {
    const n = redondo(puntos);
    if (n) partes.push({ motivo, puntos: n });
  };
  if (estadoA?.mercado && estadoA.mercado.region === estadoB?.mercado?.region)
    sumar('cercania', P.cercania.region);
  const union = unionAduaneraDe(partida, a);
  if (!(union && union === unionAduaneraDe(partida, b)) && hayTratado(partida, a, b))
    sumar('tratado', P.tratado);
  sumar('sanciones', suma(sancionesEntre(partida, a, b).map(({ nivel }) => P.sanciones[nivel]!)));
  const ayudas = (estadoA?.ayudadoPor?.[b] ?? 0) + (estadoB?.ayudadoPor?.[a] ?? 0);
  sumar('ayuda', Math.min(P.ayuda.maximo, P.ayuda.vez * ayudas));
  // (A nadie le gusta que le pidan algo a cambio de no vender su deuda.)
  if (
    (estadoA?.pedido?.[b]?.hasta ?? '') > partida.fecha ||
    (estadoB?.pedido?.[a]?.hasta ?? '') > partida.fecha
  )
    sumar('presion', P.presion);
  for (const [x, y] of [
    [estadoA, b],
    [estadoB, a],
  ] as const) {
    if (!conDatos(x)) continue;
    const { presupuesto } = x;
    if (loQueTiene(presupuesto.tenedores, y) > 0.01 * totalIngresos(presupuesto)) {
      sumar('acreedor', P.acreedor);
      break;
    }
  }
  // (La buena o la mala fama de cada uno cae mejor o peor a los demás: src/sim/imagen.ts.)
  sumar(
    'imagen',
    relacionPorImagen(estadoA, libertadesDe(b)) + relacionPorImagen(estadoB, libertadesDe(a)),
  );
  for (const [x, y] of [
    [a, b],
    [b, a],
  ] as const) {
    const suyos = partida.paises[x]?.imagen?.prioritarios;
    if (!suyos) continue;
    const { puntos, tarda, rival } = imagen.prioritarios;
    const lleva = (desde: string): number =>
      Math.min(1, (Date.parse(partida.fecha) - Date.parse(desde)) / (tarda * 30.4 * 864e5));
    for (const [con, desde] of Object.entries(suyos)) {
      if (con === y) sumar('prioritario', puntos * lleva(desde));
      else if (con !== x && relacionDeAntes(con, y) <= rival[0]!)
        sumar('suRival', rival[1]! * lleva(desde));
    }
  }
  sumar('embajadas', relacionPorEmbajadas(partida, a, b));
  sumar(
    'pactos',
    relacionPorPactos(partida, a, b, partes.find((x) => x.motivo === 'conflicto')?.puntos),
  );
  sumar('tension', relacionPorTension(partida, a, b));
  sumar('estados', relacionPorEstados(partida, a, b));
  const { veces, maximo } = P.recuerdos;
  const recuerdan = suma(
    recuerdosEntre(partida, a, b).map((r) => puntosDelRecuerdo(r, partida.fecha)),
  );
  sumar('recuerdos', entre(veces * recuerdan, -maximo, maximo));
  return partes;
}
/** Cómo se llevan dos países, de −100 a 100; un país con sus territorios, del todo. */
export function relacionEntre(partida: ConRelaciones, a: string, b: string): number {
  if (deQuienDepende(a) === deQuienDepende(b)) return 100;
  return redondo(entre(suma(partesDeLaRelacion(partida, a, b).map((p) => p.puntos)), -100, 100));
}
export const nivelDeRelacion = (n: number): NivelRelacion =>
  NIVELES_RELACION.find((nivel) => n >= config.niveles[nivel])!;
/** La misma nota, de 0 a 100: lo que un país opina de otro al decidir. */
export const opinionEntre = (partida: ConRelaciones, a: string, b: string): number =>
  redondo(50 + relacionEntre(partida, a, b) / 2);

export interface Relacion {
  pais: string;
  puntos: number;
}
/** Con quién se lleva mejor y peor un país, de más a menos. */
export function relacionesDe(partida: ConRelaciones, pais: string): Relacion[] {
  return Object.keys(partida.paises)
    .filter((id) => deQuienDepende(id) === id && id !== deQuienDepende(pais))
    .map((id) => ({ pais: id, puntos: relacionEntre(partida, pais, id) }))
    .sort((a, b) => b.puntos - a.puntos);
}

// ── Lo que se recuerda ──

/** Apunta algo que ha hecho un país a otro. Con el del jugador, lo recuerda su líder. */
export function apuntarEntre(
  partida: Partida,
  uno: string,
  otro: string,
  { tipo, puntos, meses }: { tipo: string; puntos: number; meses: number },
): void {
  const [a, b] = [deQuienDepende(uno), deQuienDepende(otro)];
  if (a === b || !puntos) return;
  const { fecha } = partida;
  const nuevo: Recuerdo = { tipo, puntos: redondo(puntos), fecha, hasta: sumarMeses(fecha, meses) };
  const siguen = recuerdosEntre(partida, a, b).filter((r) => r.hasta > fecha);
  const propio = partida.jugador.paisId;
  if (a === propio || b === propio) {
    const reuniones = partida.paises[propio]?.reuniones;
    if (reuniones)
      reuniones.recuerdos[`lider-${a === propio ? b : a}`] = [...siguen, nuevo].slice(-12);
    return;
  }
  partida.relaciones = {
    ...partida.relaciones,
    [claveDelPar(a, b)]: [...siguen, nuevo].slice(-config.guarda),
  };
}
/** Lo que un país le hace a otro lo notan los aliados y los rivales de este. Dice quiénes. */
export function ecoDe(
  partida: ConRelaciones,
  de: string,
  a: string,
  puntos: number,
): { pais: string; puntos: number }[] {
  return relacionesDe(partida, a)
    .filter(({ pais, puntos: r }) => pais !== deQuienDepende(de) && Math.abs(r) >= E.desde)
    .map(({ pais, puntos: r }) => ({ pais, puntos: redondo((E.parte * puntos * r) / 100) }))
    .filter((x) => Math.abs(x.puntos) >= E.minimo)
    .sort((x, y) => Math.abs(y.puntos) - Math.abs(x.puntos))
    .slice(0, E.cuantos);
}
export function apuntarConEco(
  partida: Partida,
  de: string,
  a: string,
  recuerdo: { tipo: string; puntos: number; meses: number },
): void {
  const ecos = ecoDe(partida, de, a, recuerdo.puntos);
  apuntarEntre(partida, de, a, recuerdo);
  for (const { pais, puntos } of ecos)
    apuntarEntre(partida, de, pais, { tipo: 'eco', puntos, meses: recuerdo.meses });
}
/** Lo mismo entre dos aduanas: lo que hace una unión lo hacen todos los suyos, y lo que se le hace, también. */
export function apuntarEntreAduanas(
  partida: Partida,
  de: string,
  a: string,
  recuerdo: { tipo: string; puntos: number; meses: number },
): void {
  const pesa = (id: string): number => partida.paises[id]?.economia?.pib ?? 0;
  const [suyos, otros] = [de, a].map((x) =>
    paisesDeLaAduana(partida, x)
      .filter((id) => pesa(id) > 0)
      .sort((x, y) => pesa(y) - pesa(x)),
  ) as [string[], string[]];
  if (!suyos.length || !otros.length) return;
  const ecos = ecoDe(partida, suyos[0]!, otros[0]!, recuerdo.puntos).filter(
    ({ pais }) => !suyos.includes(pais) && !otros.includes(pais),
  );
  for (const x of suyos) {
    for (const y of otros) apuntarEntre(partida, x, y, recuerdo);
    for (const { pais, puntos } of ecos)
      apuntarEntre(partida, x, pais, { tipo: 'eco', puntos, meses: recuerdo.meses });
  }
}
/** Cada mes se borra lo que ya nadie recuerda. */
export const sistemaRelaciones: Sistema = (pasos, partida) => {
  if (pasos.some(({ ritmo }) => ritmo === 'mensual')) olvidar(partida);
};
/** Borra lo que ya nadie recuerda. */
export function olvidar(partida: Partida): void {
  if (!partida.relaciones) return;
  const quedan = Object.entries(partida.relaciones)
    .map(([par, l]) => [par, l.filter((r) => r.hasta > partida.fecha)] as const)
    .filter(([, l]) => l.length);
  if (quedan.length) partida.relaciones = Object.fromEntries(quedan);
  else delete partida.relaciones;
}
