/**
 * Los refugiados (tarea f35-t4; decisión del jugador, 24/12/2026: decidir en cada llegada grande, sin que
 * se pare la partida):
 *
 * - **Quién huye:** tras una catástrofe, una crisis o un estallido graves, o donde hay mucha violencia,
 *   parte de la población deja el país. Más, cuanto más pobre y menos seguro es.
 * - **A dónde van:** a los países vecinos, a donde ya viven compatriotas suyos y a donde más asilo se
 *   pide. Lo que un país no acepta va a los demás.
 * - **Qué se decide:** acoger a todos, fijar un cupo, cerrar la frontera o pagar a otro país para que los
 *   acoja. Todo tiene su coste y algo que ganar. Sin decidir, se aplica la ley de migración.
 * - **Después:** la acogida cuesta dinero tres años; poco a poco encuentran trabajo, y parte vuelve.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/refugiados.json.
 */
import {
  avisar,
  cambiarPopularidad,
  conDatos,
  malestar,
  ocurrir,
  servicioDe,
  tamanoDe,
  type Acontecimiento,
  type PaisConDatos,
  type TipoHecho,
} from './acontecimientos';
import { hayFrenoDeSalidas } from './acuerdos-migratorios';
import type { Azar } from './azar';
import config from './config/refugiados.json';
import vecinos from './config/vecinos.json';
import { anotarDecision } from './decisiones-ia';
import { enEdadDeTrabajar, habitantes, mover, type Demografia } from './demografia';
import { golpear, pibNominal } from './economia';
import { sumarMeses } from './efectos';
import type { Familias } from './familias';
import { rechazoDe } from './ley-migracion';
import { PARTICIPAN, type Migracion } from './migracion';
import type { EstadoPais, Partida } from './partida';
import { idDelLider, opinionDe, personajeDe, recordarle } from './personajes';
import { atender } from './respuestas';

const { huyen, limites: L, reparto: R, grande: B, acogida: A, convivencia: V } = config;
const { popularidad: P, cerrar: X, cupo: Q, pagar: G, opinion: O, ia: I } = config;

/** Los refugiados de un país que viven en otro, mientras el Estado los acoge. */
export interface Refugiados {
  de: string;
  personas: number;
  /** Los meses que llevan. */
  meses: number;
  /** Cuánto trabajan frente a una persona de su edad (tanto por uno). */
  trabajan: number;
  /** Los que vuelven cada mes (tanto por uno). */
  vuelven: number;
}

/** Por qué huyen. */
export type CausaHuida = keyof typeof huyen | 'violencia';
export type OpcionRefugiados = 'acoger' | 'fijarCupo' | 'cerrarFrontera' | 'pagarVecino';
export const OPCIONES_REFUGIADOS: readonly OpcionRefugiados[] = [
  'acoger',
  'fijarCupo',
  'cerrarFrontera',
  'pagarVecino',
];

/** En lo que se cuenta: de dónde salen, cuántos y a dónde van. */
export interface HechoRefugiados {
  de: string;
  personas: number;
  por: CausaHuida;
  /** A dónde van (en la noticia de quien huye). */
  llegan?: { pais: string; personas: number; opcion?: OpcionRefugiados }[];
  /** En una llegada propia: los otros países a los que van y, al decidir, cómo ha quedado. */
  otros?: string[];
  cupo?: number;
  entran?: number;
  sinPermiso?: number;
  vecino?: string;
}

type ConRefugiados = PaisConDatos & {
  demografia: Demografia;
  migracion: Migracion;
  familias?: Familias;
};
export const conMigracionYDatos = (e: EstadoPais | undefined): e is ConRefugiados =>
  conDatos(e) && !!e.demografia && !!e.migracion;

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const redondo = (n: number): number => Math.round(n * 10) / 10 || 0;
const rentaDe = (estado: ConRefugiados): number =>
  pibNominal(estado.economia) / Math.max(1, habitantes(estado.demografia));

// ── Llegar, trabajar y volver ──

/** Cambian los trabajadores de un país de una vez (personas que trabajan, negativo si se van). */
function moverTrabajadores(estado: ConRefugiados, trabajan: number): void {
  const parte = entre(trabajan / Math.max(1, enEdadDeTrabajar(estado.demografia)), -0.1, 0.1);
  golpear(estado.economia, { capital: 0, productividad: 0, trabajo: parte });
  estado.presupuesto.activos *= 1 + parte;
}

/** Salen del país: se pierden habitantes y trabajadores (negativo: vuelven). */
export function salir(estado: ConRefugiados, personas: number): void {
  moverTrabajadores(estado, -PARTICIPAN * personas);
  mover(estado.demografia, -personas);
  if (estado.familias) estado.familias.fuera = Math.max(0, estado.familias.fuera + personas);
}

/** Lo que trabajarán a los `meses` meses, según lo que se gaste en integración. */
const trabajanA = (meses: number, integracion: number): number =>
  entre((A.trabajan * meses) / A.hastaTrabajar, 0, A.trabajan) *
  (1 + A.porIntegracion * (integracion - 1));

/** Llegan a un país: unos se acogen y otros entran sin permiso. */
export function recibir(
  estado: ConRefugiados,
  { de, por }: Pick<HechoRefugiados, 'de' | 'por'>,
  entran: number,
  sinPermiso: number,
): void {
  const m = estado.migracion;
  const personas = Math.round(entran);
  const ocultos = Math.round(sinPermiso);
  m.convivencia = entre(m.convivencia - bajaLaConvivencia(estado, personas, ocultos), 5, 95);
  mover(estado.demografia, personas + ocultos);
  m.extranjeros += personas + ocultos;
  m.irregulares += ocultos;
  if (personas <= 0) return;
  const catastrofe = por !== 'violencia' && por !== 'estallidoSocial' && por !== 'disturbios';
  m.refugiados = [
    ...(m.refugiados ?? []),
    {
      de,
      personas,
      meses: 0,
      trabajan: 0,
      vuelven: catastrofe ? A.vuelven : A.vuelvenViolencia,
    },
  ];
}

/** Los puntos de convivencia que se pierden al llegar. */
export function bajaLaConvivencia(
  estado: ConRefugiados,
  entran: number,
  sinPermiso: number,
): number {
  const { politica, base } = estado.migracion;
  const porMil = (1000 * (entran + V.sinPermiso * sinPermiso)) / habitantes(estado.demografia);
  const costumbre = 1 + (base.entradas + base.irregular) / V.acostumbra;
  const integra = entre(1.15 - 0.15 * politica.integracion, 0.55, 1.15);
  return Math.min(V.maxima, (V.porMil * porMil * integra) / costumbre);
}

/** Lo que cuesta acogerlos, a lo largo de un año (dólares). */
export function costeDeAcoger(estado: EstadoPais): number {
  const refugiados = estado.migracion?.refugiados;
  if (!refugiados?.length || !conMigracionYDatos(estado)) return 0;
  const porPersona = refugiados.reduce(
    (t, r) => t + r.personas * Math.max(0, 1 - r.meses / A.meses),
    0,
  );
  return Math.round(porPersona * porRefugiado(estado));
}
/** Lo que cuesta cada persona al año, al llegar (dólares). */
const porRefugiado = (estado: ConRefugiados): number =>
  A.coste * rentaDe(estado) * (0.6 + 0.4 * estado.migracion.politica.integracion);

/**
 * Pasa un mes: unos encuentran trabajo y otros vuelven a su país (`alVolver`). Devuelve lo que crecen los
 * trabajadores, al ritmo de un año (tanto por uno).
 */
export function mesDeRefugiados(
  estado: EstadoPais | Pick<EstadoPais, 'demografia' | 'migracion'>,
  alVolver?: (de: string, personas: number) => void,
): number {
  const { demografia, migracion } = estado;
  if (!migracion?.refugiados?.length || !demografia) return 0;
  let trabajo = 0;
  for (const r of migracion.refugiados) {
    const trabajaban = r.trabajan * r.personas;
    const vuelven = Math.min(r.personas, Math.round(r.personas * r.vuelven));
    if (vuelven > 0) {
      mover(demografia, -vuelven);
      r.personas -= vuelven;
      migracion.extranjeros = Math.max(migracion.irregulares, migracion.extranjeros - vuelven);
      alVolver?.(r.de, vuelven);
    }
    r.meses++;
    r.trabajan = trabajanA(r.meses, migracion.politica.integracion);
    trabajo += r.trabajan * r.personas - trabajaban;
  }
  const quedan = migracion.refugiados.filter((r) => r.meses < A.meses && r.personas > 0);
  if (quedan.length > 0) migracion.refugiados = quedan;
  else delete migracion.refugiados;
  return (12 * PARTICIPAN * trabajo) / Math.max(1, enEdadDeTrabajar(demografia));
}

/** Los refugiados que acoge hoy un país. */
export const refugiadosEn = ({ migracion }: Pick<EstadoPais, 'migracion'>): number =>
  (migracion?.refugiados ?? []).reduce((t, r) => t + r.personas, 0);

// ── Lo que trae cada decisión ──

export interface PrevisionRefugiados {
  /** Los que se acogen, los que entran sin permiso y los que van a otros países. */
  entran: number;
  sinPermiso: number;
  otros: number;
  /** Lo que se paga este año (dólares). */
  coste: number;
  popularidad: number;
  convivencia: number;
  /** Los que trabajarán dentro de dos años. */
  trabajadores: number;
  /** Los puntos que cambia lo que piensan los demás países a los que llegan. */
  opinion: number;
  /** Al pagar: a qué país y la probabilidad de que acepte (0 a 1). */
  vecino?: string;
  acepta?: number;
}

/** Los puntos de popularidad de una decisión en un país. */
function gustoDe(
  estado: ConRefugiados,
  personas: number,
  opcion: OpcionRefugiados,
  cupo: number,
): number {
  const porMil = (1000 * personas) / habitantes(estado.demografia);
  const tamano = Math.min(P.maxima, Math.sqrt(porMil / P.referencia));
  const r = rechazoDe(estado);
  const acoger = P.acoger - r;
  const cerrar = P.cerrarParte * (r - P.cerrar);
  const segun: Record<OpcionRefugiados, number> = {
    acoger,
    // (Un término medio se entiende mejor que cualquiera de los extremos.)
    fijarCupo: cupo * acoger + (1 - cupo) * cerrar + P.cupo * 4 * cupo * (1 - cupo),
    cerrarFrontera: cerrar,
    pagarVecino: P.pagarParte * r - P.pagar,
  };
  return redondo(P.puntos * tamano * segun[opcion]);
}

/** El país al que se le puede pagar: el más pobre de los que también los reciben. */
export function vecinoAlQuePagar(
  partida: Partida,
  pais: string,
  { de, otros = [] }: Pick<HechoRefugiados, 'de' | 'otros'>,
): string | null {
  const propio = partida.paises[pais];
  if (!conMigracionYDatos(propio)) return null;
  const tope = G.rentaMaxima * rentaDe(propio);
  const sirve = (id: string): boolean => {
    const e = partida.paises[id];
    // (Ni a uno del que también huye gente por la violencia.)
    return (
      id !== de &&
      id !== pais &&
      conMigracionYDatos(e) &&
      rentaDe(e) < tope &&
      servicioDe(e, 'interior') >= config.violencia.desde
    );
  };
  const elegido = otros.find(sirve);
  if (elegido) return elegido;
  // (Si no hay ninguno, el más grande de los más pobres de su región.)
  const region = partida.paises[de]?.mercado?.region;
  return (
    Object.keys(partida.paises)
      .filter((id) => sirve(id) && partida.paises[id]!.mercado?.region === region)
      .sort(
        (a, b) =>
          habitantes(partida.paises[b]!.demografia!) - habitantes(partida.paises[a]!.demografia!),
      )[0] ?? null
  );
}

/** Lo que trae una decisión ante una llegada. Null si no se puede tomar. */
export function preverLlegada(
  partida: Partida,
  hecho: Pick<Acontecimiento, 'pais' | 'refugiados'>,
  opcion: OpcionRefugiados,
  cupo: number = Q.normal,
): PrevisionRefugiados | null {
  const estado = partida.paises[hecho.pais];
  const { refugiados } = hecho;
  if (!refugiados || !conMigracionYDatos(estado)) return null;
  const { personas } = refugiados;
  const parte = opcion === 'acoger' ? 1 : opcion === 'fijarCupo' ? limitarCupo(cupo) : 0;
  const vecino =
    opcion === 'pagarVecino' ? vecinoAlQuePagar(partida, hecho.pais, refugiados) : null;
  if (opcion === 'pagarVecino' && !vecino) return null;
  const sin =
    opcion === 'cerrarFrontera'
      ? X.sinPermiso * (vigilada(estado) ? X.conControl : 1)
      : opcion === 'fijarCupo'
        ? Q.sinPermiso * (vigilada(estado) ? X.conControl : 1)
        : opcion === 'pagarVecino'
          ? G.sinPermiso
          : 0;
  const entran = Math.round(personas * parte);
  const sinPermiso = Math.round((personas - entran) * sin);
  const pago = vecino ? personas * (1 - sin) * precioEn(partida, vecino) : 0;
  const vigilar = opcion === 'cerrarFrontera' ? X.vigilar * personas * rentaDe(estado) : 0;
  return {
    entran,
    sinPermiso,
    otros: personas - entran - sinPermiso,
    coste: Math.round(entran * porRefugiado(estado) * (1 - 6 / A.meses) + pago + vigilar),
    popularidad: gustoDe(estado, personas, opcion, parte),
    convivencia: -redondo(bajaLaConvivencia(estado, entran, sinPermiso)),
    trabajadores: Math.round(
      PARTICIPAN * entran * trabajanA(24, estado.migracion.politica.integracion) * 0.7,
    ),
    opinion:
      opcion === 'acoger'
        ? O.acoger
        : opcion === 'fijarCupo'
          ? Math.round(O.cerrar + parte * (O.acoger - O.cerrar) + O.cupo)
          : opcion === 'pagarVecino'
            ? O.pagar
            : O.cerrar,
    ...(vecino ? { vecino, acepta: aceptaria(partida, vecino) } : {}),
  };
}
export const limitarCupo = (cupo: number): number =>
  Number.isFinite(cupo) ? entre(cupo, Q.minimo, Q.maximo) : Q.normal;
const vigilada = (estado: EstadoPais): boolean =>
  estado.acciones?.some((x) => x.tipo === 'controlFronteras') ?? false;
const precioEn = (partida: Partida, vecino: string): number =>
  Math.max(G.minimo, G.porPersona * rentaDe(partida.paises[vecino] as ConRefugiados));
function aceptaria(partida: Partida, vecino: string): number {
  const lider = personajeDe(partida, idDelLider(vecino));
  const opinion = lider ? opinionDe(partida, lider) : 50;
  const [min, max] = G.probabilidad as [number, number];
  return Math.round(100 * entre(G.base + G.porOpinion * (opinion - 50), min, max)) / 100;
}

/** Los líderes de los otros países a los que llegan lo recuerdan. */
function queLoRecuerden(partida: Partida, refugiados: HechoRefugiados, puntos: number): void {
  const propio = partida.paises[partida.jugador.paisId] as PaisConDatos;
  if (!puntos || !propio.reuniones) return;
  for (const pais of refugiados.otros ?? []) {
    recordarle(
      propio,
      idDelLider(pais),
      { tipo: puntos > 0 ? 'refugiadosAcogidos' : 'refugiadosDesviados', puntos, meses: O.meses },
      partida.fecha,
    );
  }
}

/** Los que no se quedan van a los otros países a los que llegaban. */
function desviar(partida: Partida, refugiados: HechoRefugiados, personas: number): void {
  const otros = (refugiados.otros ?? []).filter((id) => conMigracionYDatos(partida.paises[id]));
  if (personas <= 0) return;
  // (Si no hay otro país, se quedan en el suyo.)
  if (otros.length === 0) {
    const origen = partida.paises[refugiados.de];
    if (conMigracionYDatos(origen)) salir(origen, -personas);
    return;
  }
  for (const id of otros) {
    recibir(
      partida.paises[id] as ConRefugiados,
      refugiados,
      (personas / otros.length) * 0.8,
      (personas / otros.length) * 0.2,
    );
  }
}

/** El Gobierno del jugador decide ante una llegada. Devuelve si se ha podido. */
export function decidirLlegada(
  partida: Partida,
  hecho: Acontecimiento,
  opcion: OpcionRefugiados,
  azar: Azar,
  cupo?: number,
): boolean {
  const estado = partida.paises[hecho.pais];
  const p = preverLlegada(partida, hecho, opcion, cupo);
  if (!p || !conMigracionYDatos(estado) || !hecho.emergencia) return false;
  const { refugiados } = hecho;
  hecho.emergencia.opcion = opcion;
  if (opcion === 'pagarVecino' && !azar.probabilidad(p.acepta!)) {
    // (No acepta: se aplica la ley de migración.)
    hecho.emergencia.falla = true;
    refugiados!.vecino = p.vecino!;
    aplicarLaLey(partida, hecho);
    return true;
  }
  if (opcion === 'fijarCupo') refugiados!.cupo = limitarCupo(cupo ?? Q.normal);
  const alMomento = p.entran > 0 ? 0 : p.coste;
  estado.tesoreria -= alMomento;
  hecho.coste += Math.round(alMomento);
  if (p.vecino) {
    const vecino = partida.paises[p.vecino] as ConRefugiados;
    vecino.tesoreria += alMomento;
    recibir(vecino, refugiados!, p.otros, 0);
    refugiados!.vecino = p.vecino;
  } else desviar(partida, refugiados!, p.otros);
  terminar(partida, hecho, estado, p.entran, p.sinPermiso, p.popularidad, p.opinion);
  return true;
}

/** Sin decidir a tiempo, se aplica la ley de migración: se acepta la parte del asilo. */
export function aplicarLaLey(partida: Partida, hecho: Acontecimiento): void {
  const estado = partida.paises[hecho.pais];
  if (!conMigracionYDatos(estado) || !hecho.refugiados || !hecho.emergencia) return;
  const p = preverLaLey(estado, hecho.refugiados.personas);
  desviar(partida, hecho.refugiados, p.otros);
  terminar(partida, hecho, estado, p.entran, p.sinPermiso, 0, O.sinDecidir);
}
/** Los que se quedan con la ley de migración que haya. */
export function preverLaLey(
  { migracion }: { migracion: Migracion },
  personas: number,
): { entran: number; sinPermiso: number; otros: number } {
  const entran = Math.round(personas * migracion.politica.asilo);
  const sinPermiso = Math.round((personas - entran) * config.sinDecidir.sinPermiso);
  return { entran, sinPermiso, otros: personas - entran - sinPermiso };
}

function terminar(
  partida: Partida,
  hecho: Acontecimiento,
  estado: ConRefugiados,
  entran: number,
  sinPermiso: number,
  popularidad: number,
  opinion: number,
): void {
  recibir(estado, hecho.refugiados!, entran, sinPermiso);
  cambiarPopularidad(estado, hecho.id, popularidad);
  hecho.popularidad += popularidad;
  Object.assign(hecho.refugiados!, { entran, sinPermiso });
  hecho.emergencia!.cerrada = true;
  queLoRecuerden(partida, hecho.refugiados!, opinion);
}

// ── Quién huye y a dónde ──

/** Los que salen de un país por algo así (personas). */
export function cuantosHuyen(
  estado: ConRefugiados,
  por: CausaHuida,
  intensidad: number,
  suerte = 0.5,
): number {
  const porMil = por === 'violencia' ? config.violencia.porMil : huyen[por];
  const seguridad = servicioDe(estado, 'interior');
  const personas = habitantes(estado.demografia);
  const huirian =
    (porMil / 1000) *
    personas *
    (intensidad >= 5 ? config.porCinco : 1) *
    config.porRenta[estado.economia.nivelRenta] *
    Math.exp((40 - seguridad) / config.porSeguridad) *
    (0.6 + 0.8 * suerte) *
    // (En un país muy grande, casi todos se van a otra región.)
    Math.min(1, 1 / tamanoDe(personas));
  const n = Math.round(Math.min(huirian, L.parte * personas, L.maximo));
  return n >= L.minimo ? n : 0;
}

/** Los países con los que comparte frontera. */
export const vecinosDe = (pais: string): string[] =>
  ((vecinos as Record<string, string>)[pais] ?? '').split(' ').filter(Boolean);

/** A dónde van los que huyen, de más a menos. */
export function aDondeVan(
  partida: Pick<Partida, 'paises'>,
  de: string,
  personas: number,
): { pais: string; personas: number }[] {
  const suyos = new Set(vecinosDe(de));
  const destinos = Object.entries(partida.paises).flatMap(([pais, e]) => {
    if (pais === de || !conMigracionYDatos(e)) return [];
    const { base, extranjeros } = e.migracion;
    const habitan = habitantes(e.demografia);
    const parte = base.origenes?.find(([id]) => id === de)?.[1] ?? 0;
    const va = {
      vecinos: suyos.has(pais) ? habitan ** 0.4 : 0,
      compatriotas: (parte * extranjeros) ** R.exponente,
      asilo: (base.solicitudes * habitan) ** R.exponente,
    };
    return [{ pais, cabe: R.maximo * habitan, va }];
  });
  // Cada motivo se reparte por su cuenta; si nadie lo tiene, cuenta más el resto.
  const partes = { vecinos: R.vecinos, compatriotas: R.compatriotas, asilo: 0 };
  partes.asilo = 1 - partes.vecinos - partes.compatriotas;
  const pesoDe = Object.fromEntries(
    (Object.keys(partes) as (keyof typeof partes)[]).map((que) => {
      const total = destinos.reduce((t, d) => t + d.va[que], 0);
      return [que, total > 0 ? partes[que] / total : 0];
    }),
  ) as typeof partes;
  const elegidos = destinos
    .map(({ pais, cabe, va }) => ({
      pais,
      cabe,
      peso:
        pesoDe.vecinos * va.vecinos +
        pesoDe.compatriotas * va.compatriotas +
        pesoDe.asilo * va.asilo,
    }))
    .sort((a, b) => b.peso - a.peso)
    .slice(0, R.destinos);
  const pesos = elegidos.reduce((t, d) => t + d.peso, 0);
  return elegidos
    .map(({ pais, peso, cabe }) => ({
      pais,
      personas: pesos > 0 ? Math.round(Math.min(cabe, (personas * peso) / pesos)) : 0,
    }))
    .filter((d, i) => i === 0 || d.personas >= R.poco);
}

/** Lo que decide un Gobierno de la IA, y qué parte acepta. */
function decidirComoIa(
  estado: ConRefugiados,
  azar: Azar,
): { opcion: OpcionRefugiados; parte: number } {
  const pobre =
    estado.economia.nivelRenta === 'bajo' || estado.economia.nivelRenta === 'medio-bajo';
  const molesta =
    rechazoDe(estado) + I.azar * (azar.siguiente() - 0.5) * 2 - (pobre ? I.pobres : 0);
  if (molesta < I.acoge) return { opcion: 'acoger', parte: 1 };
  if (molesta < I.cupo) return { opcion: 'fijarCupo', parte: Q.normal };
  return { opcion: 'cerrarFrontera', parte: 0 };
}

/** ¿Llegan tantos como para que el Gobierno tenga que decidir? */
export const esGrande = (estado: ConRefugiados, personas: number): boolean =>
  personas >= B.porRaiz * Math.sqrt(habitantes(estado.demografia));

/** Sale gente de un país: se reparte entre los demás y, si toca, se pregunta al jugador. */
export function huir(
  partida: Partida,
  de: string,
  por: CausaHuida,
  personas: number,
  azar: Azar,
  /** Por qué huyen, si es por algo que ha pasado. */
  causa?: { id: string; tipo: TipoHecho },
): Acontecimiento | null {
  const origen = partida.paises[de];
  if (!conMigracionYDatos(origen) || personas <= 0) return null;
  const jugador = partida.jugador.paisId;
  const { fecha } = partida;
  // (Los países con los que hay un acuerdo para frenar las salidas retienen a parte.)
  const destinos = aDondeVan(partida, de, personas).map((d) => ({
    ...d,
    personas:
      d.pais === jugador ? Math.round(d.personas * hayFrenoDeSalidas(partida, de)) : d.personas,
  }));
  const decisiones = destinos.map((d) => ({
    ...d,
    ...(d.pais === jugador
      ? { opcion: undefined, parte: 1 }
      : decidirComoIa(partida.paises[d.pais] as ConRefugiados, azar)),
  }));
  // Los que unos no aceptan van a los que sí, o se quedan en su país.
  const rechazados = decisiones.reduce((t, d) => t + d.personas * (1 - d.parte), 0);
  const aceptados = decisiones.reduce((t, d) => t + d.personas * d.parte, 0);
  const deMas = aceptados > 0 ? Math.min(0.5, (0.5 * rechazados) / aceptados) : 0;
  const llegan = decisiones.map(({ pais, opcion, parte, personas: n }) => ({
    pais,
    personas: Math.round(n * parte * (1 + deMas) + n * (1 - parte) * X.sinPermiso),
    ...(opcion ? { opcion } : {}),
    parte,
    querian: n,
  }));
  const salen = llegan.reduce((t, d) => t + d.personas, 0);
  salir(origen, salen);
  const hecho = anotarDecision(partida, de, 'huidaRefugiados', {
    fecha,
    intensidad: salen >= 250_000 ? 4 : salen >= 50_000 ? 3 : 2,
  });
  if (causa) hecho.para = { pais: de, hecho: causa.id, tipo: causa.tipo };
  hecho.refugiados = {
    de,
    personas: salen,
    por,
    llegan: llegan.map(({ pais, personas: n, opcion }) => ({
      pais,
      personas: n,
      ...(opcion ? { opcion } : {}),
    })),
  };
  origen.migracion.huyeron = fecha;
  for (const d of llegan) {
    const estado = partida.paises[d.pais] as ConRefugiados;
    if (d.pais === jugador) {
      const otros = llegan
        .filter((x) => x.pais !== jugador)
        .slice(0, O.cuantos)
        .map((x) => x.pais);
      llegar(partida, estado, { de, por, personas: d.personas, otros }, azar);
      continue;
    }
    const sinPermiso = Math.round(d.querian * (1 - d.parte) * X.sinPermiso);
    recibir(estado, { de, por }, d.personas - sinPermiso, sinPermiso);
  }
  if (de === jugador) avisar(partida, hecho, false);
  return hecho;
}

/** Llegan al país del jugador: si son muchos, decide el Gobierno; si no, la ley. */
function llegar(
  partida: Partida,
  estado: ConRefugiados,
  refugiados: HechoRefugiados,
  azar: Azar,
): void {
  const m = estado.migracion;
  const { fecha } = partida;
  const pais = partida.jugador.paisId;
  const puede = !m.preguntado || fecha >= sumarMeses(m.preguntado, B.cada);
  const hecho =
    puede && esGrande(estado, refugiados.personas)
      ? ocurrir(partida, {
          tipo: 'llegadaRefugiados',
          pais,
          fecha,
          lugar: 0,
          intensidad: 3,
        })
      : null;
  if (!hecho) {
    const p = preverLaLey(estado, refugiados.personas);
    recibir(estado, refugiados, p.entran, p.sinPermiso);
    desviar(partida, refugiados, p.otros);
    return;
  }
  m.preguntado = fecha;
  hecho.refugiados = refugiados;
  atender(partida, hecho, azar);
  // (Sin parar la partida: hay unos días para decidir.)
  avisar(partida, hecho, false);
}

/** Cada mes: quién huye por lo que ha pasado desde el mes anterior, o por la violencia. */
export function huidasDelMes(partida: Partida, desde: string, azar: Azar): void {
  for (const [pais, estado] of Object.entries(partida.paises)) {
    if (!conMigracionYDatos(estado)) continue;
    const grave = (estado.historial ?? []).find(
      (h) => h.fecha >= desde && h.fecha < partida.fecha && h.intensidad >= 4 && h.tipo in huyen,
    );
    if (grave) {
      const por = grave.tipo as keyof typeof huyen;
      const personas = cuantosHuyen(estado, por, grave.intensidad, azar.siguiente());
      if (personas > 0) huir(partida, pais, por, personas, azar, grave);
      continue;
    }
    const falta = config.violencia.desde - servicioDe(estado, 'interior');
    if (falta <= 0) continue;
    const { huyeron } = estado.migracion;
    if (huyeron && partida.fecha < sumarMeses(huyeron, config.violencia.meses)) continue;
    if (!azar.probabilidad((config.violencia.porDiez * falta * malestar(estado)) / 10)) continue;
    const personas = cuantosHuyen(estado, 'violencia', 4, azar.siguiente());
    if (personas > 0) huir(partida, pais, 'violencia', personas, azar);
  }
}
