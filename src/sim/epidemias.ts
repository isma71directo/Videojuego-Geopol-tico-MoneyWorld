/**
 * Las epidemias que pasan de un país a otro (tarea f40-t1, GDD 6.11).
 *
 * - **Cómo empiezan:** unas pocas al año en todo el mundo. Casi todas se quedan en unos pocos países; una
 *   gripe o una neumonía nuevas pueden llegar a todos.
 * - **Cómo se extienden:** cada semana, según a cuántos contagia cada enfermo y cuántos quedan sin
 *   protección. Pasan de un país a otro con los viajes: a los vecinos y, lejos, a los que más viajan y
 *   comercian.
 * - **Lo que hacen:** enferman a parte de la población, llenan los hospitales y matan. Con los hospitales
 *   llenos muere más gente. Quien se cura queda protegido una temporada.
 * - **La vacuna:** tarda unos meses o más de un año; al principio hay pocas dosis para todo el mundo.
 *
 * Aquí está cada semana de cada país; lo que se decide y lo que cuesta, en src/sim/alerta-sanitaria.ts.
 * Motor puro, sin interfaz; parámetros en src/sim/config/epidemias.json.
 */
import { enMarcha, type Accion } from './acciones-datos';
import type { Azar } from './azar';
import config from './config/epidemias.json';
import listaVecinos from './config/vecinos.json';
import { habitantes, mayores } from './demografia';
import type { NivelRenta } from './economia';
import type { EstadoPais, Partida } from './partida';

const { mundo: M, hospital: H, medidas: X, miedo: F, vacunas: V, acciones: A } = config;

export type TipoEpidemia = keyof typeof config.tipos;
export const TIPOS_EPIDEMIA = Object.keys(config.tipos) as TipoEpidemia[];
interface DefinicionEpidemia {
  contagio: number[];
  semanas: number;
  letalidad: number[];
  hospital: number;
  viaja: number;
  pobreza: number;
  alarma: number;
  edad: number;
  inmunes: number;
  vacuna: number;
  eficacia: number;
  precio: number;
  frecuencia: number;
  descanso: number;
}
export const EPIDEMIA: Record<TipoEpidemia, DefinicionEpidemia> = config.tipos;

/** Una epidemia en un país. Las partes, en tanto por uno de los habitantes. */
export interface Brote {
  desde: string;
  /** De qué país llegó (sin él: empezó aquí). */
  de?: string;
  /** Los que se han contagiado esta semana. */
  contagiados: number;
  /** Los que la han pasado y siguen protegidos, y los vacunados. */
  inmunes: number;
  vacunados: number;
  /** Personas que han muerto: en total y en la última semana. */
  muertes: number;
  semana: number;
  /** La peor semana (tanto por uno). */
  pico: number;
  /** Si ya se ha dado la noticia de que ha llegado. */
  noticia?: boolean;
}

export interface Epidemia {
  id: string;
  tipo: TipoEpidemia;
  origen: string;
  desde: string;
  /** A cuántos contagia cada enfermo si nadie está protegido, y qué parte muere. */
  contagio: number;
  letalidad: number;
  /** De 0 a 1: lo que falta para la vacuna. `lista`: el día en que se consiguió. */
  vacuna: { avance: number; lista?: string; semanas: number };
  semanas: number;
  /** Los contagiados del mundo la última semana (personas) y las semanas que llevan bajando. */
  mundo: number;
  baja: number;
  paises: Record<string, Brote>;
  /** Si ya se sabe que existe. */
  conocida?: boolean;
}

/** Lo que queda de una que ya ha acabado. */
export interface EpidemiaPasada {
  id: string;
  tipo: TipoEpidemia;
  origen: string;
  desde: string;
  hasta: string;
  muertes: number;
  paises: number;
  /** Las muertes del país del jugador y, por millón, frente a las de los demás países a los que llegó. */
  propias?: { muertes: number; porMillon: number; demas: number };
}

/** Las palancas ante una epidemia (src/sim/alerta-sanitaria.ts). */
export const PRIMERO = ['mayores', 'sanitarios', 'trabajadores'] as const;
export type AQuienPrimero = (typeof PRIMERO)[number];
export interface MedidasEpidemia {
  /** De 0 (nada) a 3 (confinamiento). */
  restricciones: number;
  /** De 0 (abiertas) a 2 (cerradas). */
  fronteras: number;
  /** De 0 a 1. */
  rastreo: number;
  refuerzo: number;
  campana: number;
  ayudas: number;
  investigar: number;
  /** La parte de la población que se quiere vacunar. */
  vacunas: number;
  /** Se paga más para tener antes las dosis (0 o 1). */
  prisa: number;
  primero: AQuienPrimero;
}
export const SIN_MEDIDAS: Readonly<MedidasEpidemia> = {
  restricciones: 0,
  fronteras: 0,
  rastreo: 0,
  refuerzo: 0,
  campana: 0,
  ayudas: 0,
  investigar: 0,
  vacunas: 0,
  prisa: 0,
  primero: 'mayores',
};

/** Lo que cuenta de un país. */
export interface Ficha {
  habitantes: number;
  /** La parte de mayores, frente a la del mundo (veces). */
  mayores: number;
  /** De 0 a 100. */
  calidad: number;
  popularidad: number;
  /** Camas y puestos cubiertos por habitante. */
  camas: number;
  cubiertos: number;
  renta: NivelRenta;
  /** Lo que viaja su gente, frente a la media (veces). */
  viaja: number;
  /** Lo que comercia, en veces su producción. */
  comercio: number;
  acciones: readonly Accion[];
}

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const redondo = (n: number, cifras = 4): number => (n > 0 ? Number(n.toPrecision(cifras)) : 0);
const VECINOS = listaVecinos as Record<string, string>;
export const vecinosDe = (pais: string): string[] =>
  (VECINOS[pais] ?? '').split(' ').filter(Boolean);

/** Lo que cuenta de un país; null si le faltan datos. */
export function fichaDe(estado: EstadoPais | undefined): Ficha | null {
  const { economia, demografia, sanidad, presupuesto } = estado ?? {};
  if (!estado || !economia || !demografia) return null;
  const gente = habitantes(demografia);
  if (!(gente > 0)) return null;
  const renta = economia.pib / gente;
  const comercio = economia.demanda.exportaciones + economia.demanda.importaciones;
  return {
    habitantes: gente,
    mayores: mayores(demografia) / gente / 0.08,
    calidad: presupuesto?.servicios?.calidad.sanidad ?? 50,
    popularidad: estado.popularidad,
    camas: (sanidad?.camas ?? 2) / 1000,
    cubiertos: 1 - (sanidad?.vacantes ?? 0),
    renta: economia.nivelRenta,
    viaja: entre((renta / 10_000) ** M.riqueza, 0.12, 4) * (0.6 + 0.6 * M.comercio * comercio),
    comercio,
    acciones: estado.acciones ?? [],
  };
}

/** Lo que suman las acciones del Ministerio que están en marcha. */
export function porAcciones(
  { acciones }: Pick<Ficha, 'acciones'>,
  que: 'frena' | 'cumple' | 'camas' | 'ponen',
): number {
  let suma = 0;
  for (const accion of acciones) {
    const suya = (A as Record<string, Partial<Record<typeof que, number>> | undefined>)[
      accion.tipo
    ];
    if (suya?.[que] && enMarcha(accion)) suma += suya[que];
  }
  return suma;
}

/** La parte de la gente que cumple las medidas: menos cuando está cansada o no se fía del Gobierno. */
export function cumplimiento(
  medidas: MedidasEpidemia,
  cansancio: number,
  ficha: Pick<Ficha, 'popularidad' | 'acciones'>,
): number {
  const c = X.cumplimiento;
  return entre(
    (c.base +
      (c.popularidad * ficha.popularidad) / 100 +
      X.campana.cumple * medidas.campana +
      X.ayudas.cumple * medidas.ayudas +
      porAcciones(ficha, 'cumple')) *
      (1 - c.cansancio * cansancio),
    c.minimo,
    1,
  );
}

/** Lo que se cuidan por su cuenta cuando muere mucha gente (de 0 a 1). */
export const miedo = (
  tipo: TipoEpidemia,
  { semana }: Pick<Brote, 'semana'>,
  gente: number,
): number => {
  const porMillon = (semana / Math.max(1, gente)) * 1e6 * EPIDEMIA[tipo].alarma;
  return porMillon / (porMillon + F.muertes);
};

/** La parte protegida, por haberla pasado o por la vacuna. */
export function protegidos(
  tipo: TipoEpidemia,
  { inmunes, vacunados }: Pick<Brote, 'inmunes' | 'vacunados'>,
  medidas: Pick<MedidasEpidemia, 'primero'>,
): number {
  const d = EPIDEMIA[tipo];
  const p = medidas.primero === 'trabajadores' ? V.primero.trabajadores : null;
  // (Con quien más contactos tiene vacunado, la vacuna frena más al principio.)
  const empuje = p ? 1 + (p.frena - 1) * Math.max(0, 1 - vacunados / p.con / 2) : 1;
  const vacuna = Math.min(1, vacunados * empuje) * d.eficacia;
  return 1 - (1 - entre(inmunes, 0, 1)) * (1 - vacuna);
}

/** A cuántos contagia hoy cada enfermo en un país. */
export function contagioReal(
  epidemia: Pick<Epidemia, 'tipo' | 'contagio'>,
  brote: Brote,
  medidas: MedidasEpidemia,
  cansancio: number,
  ficha: Ficha,
): number {
  const d = EPIDEMIA[epidemia.tipo];
  const cumple = cumplimiento(medidas, cansancio, ficha);
  const nivel = Math.round(medidas.restricciones);
  const mandado = X.restricciones.frena[nivel]! * cumple;
  // (Lo que ya se hace por orden del Gobierno no se vuelve a hacer por miedo.)
  const solos = Math.max(0, F.frena * miedo(epidemia.tipo, brote, ficha.habitantes) - mandado / 2);
  const r = X.rastreo;
  const rastreo = (r.frena * medidas.rastreo * cumple) / (1 + brote.contagiados / r.satura);
  // (Donde hay agua limpia y buenos hospitales, el cólera o las fiebres se extienden poco.)
  const limpio = 1 - d.pobreza * entre((ficha.calidad - 25) / 45, 0, 1);
  const quedan = 1 - protegidos(epidemia.tipo, brote, medidas);
  return (
    epidemia.contagio *
    limpio *
    (1 - mandado) *
    (1 - solos) *
    (1 - rastreo) *
    Math.max(0.2, 1 - porAcciones(ficha, 'frena')) *
    Math.max(0, quedan) ** M.mezcla
  );
}

/** Las camas libres para la epidemia, por habitante. */
export function camasLibres(medidas: MedidasEpidemia, ficha: Ficha, brote?: Brote): number {
  const v = V.primero.sanitarios;
  const cuidados =
    medidas.primero === 'sanitarios' && brote
      ? H.sanitarios * Math.min(1, brote.vacunados / v.con)
      : 0;
  return (
    ficha.camas *
    H.libres *
    ficha.cubiertos *
    (1 + H.refuerzo * medidas.refuerzo + porAcciones(ficha, 'camas') + cuidados)
  );
}
/** Lo llenos que están los hospitales (1: no cabe nadie más). */
export const ocupacionDe = (
  tipo: TipoEpidemia,
  brote: Brote,
  medidas: MedidasEpidemia,
  ficha: Ficha,
): number =>
  (brote.contagiados * EPIDEMIA[tipo].hospital * H.estancia) /
  Math.max(1e-6, camasLibres(medidas, ficha, brote));

/** La parte de los contagiados que muere en un país. */
export function letalidadReal(
  epidemia: Pick<Epidemia, 'tipo' | 'letalidad'>,
  brote: Brote,
  medidas: MedidasEpidemia,
  ficha: Ficha,
): number {
  const d = EPIDEMIA[epidemia.tipo];
  const edad = 1 + d.edad * (ficha.mayores - 1);
  const p = V.primero[medidas.primero];
  const salvados = d.eficacia * p.salva * Math.min(1, brote.vacunados / p.con);
  const faltan = Math.max(0, ocupacionDe(epidemia.tipo, brote, medidas, ficha) - 1);
  const saturado = Math.min(H.maximo, 1 + H.saturado * faltan);
  const cuidados = 1 + H.calidad * (0.5 - ficha.calidad / 100);
  return entre(epidemia.letalidad * edad * (1 - salvados) * saturado * cuidados, 0, 0.8);
}

/** Lo que pasa en un país en una semana: cambia el brote y devuelve los que mueren. */
export function semanaDelBrote(
  epidemia: Epidemia,
  brote: Brote,
  medidas: MedidasEpidemia,
  cansancio: number,
  ficha: Ficha,
  llegan: number,
  ruido = 1,
): number {
  const d = EPIDEMIA[epidemia.tipo];
  const real = contagioReal(epidemia, brote, medidas, cansancio, ficha);
  const quedan = 1 - protegidos(epidemia.tipo, brote, medidas);
  const nuevos = entre(
    brote.contagiados * real ** (1 / d.semanas) * ruido + llegan,
    0,
    Math.max(0, quedan) * 0.35,
  );
  const letal = letalidadReal(epidemia, brote, medidas, ficha);
  brote.contagiados = redondo(nuevos);
  brote.inmunes = redondo(entre(brote.inmunes * (1 - M.olvido) + nuevos, 0, 1), 6);
  brote.semana = Math.round(nuevos * ficha.habitantes * letal);
  brote.muertes += brote.semana;
  brote.pico = Math.max(brote.pico, brote.contagiados);
  return brote.semana;
}

/** Un brote que empieza en un país. */
export function brotar(
  epidemia: Epidemia,
  ficha: Ficha,
  fecha: string,
  personas: number,
  de?: string,
): Brote {
  const d = EPIDEMIA[epidemia.tipo];
  // (Contra lo que ya tiene vacuna de siempre, hay más protegidos donde la sanidad funciona.)
  const inmunes = d.inmunes * (d.inmunes > 0.5 ? 0.72 + (0.36 * ficha.calidad) / 100 : 1);
  return {
    desde: fecha,
    ...(de ? { de } : {}),
    contagiados: redondo(Math.min(0.01, personas / ficha.habitantes)),
    inmunes: redondo(Math.min(0.97, inmunes)),
    vacunados: 0,
    muertes: 0,
    semana: 0,
    pico: 0,
  };
}

/** Una epidemia nueva en un país. */
export function empezarEpidemia(
  partida: Partida,
  tipo: TipoEpidemia,
  origen: string,
  fecha: string,
  azar: Azar,
): Epidemia | null {
  const ficha = fichaDe(partida.paises[origen]);
  if (!ficha) return null;
  const d = EPIDEMIA[tipo];
  const alAzar = ([min, max]: number[], n: number): number => min! + (max! - min!) * n;
  const numero = (partida.contadorEpidemias = (partida.contadorEpidemias ?? 0) + 1);
  const letal = azar.siguiente();
  const epidemia: Epidemia = {
    id: `ep${numero}`,
    tipo,
    origen,
    desde: fecha,
    contagio: redondo(alAzar(d.contagio, azar.siguiente()), 3),
    // (Las muy graves son raras.)
    letalidad: redondo(d.letalidad[0]! * (d.letalidad[1]! / d.letalidad[0]!) ** (letal * letal), 3),
    vacuna: {
      avance: d.vacuna === 0 ? 1 : 0,
      semanas: 0,
      ...(d.vacuna === 0 ? { lista: fecha } : {}),
    },
    semanas: 0,
    mundo: 0,
    baja: 0,
    paises: {},
  };
  epidemia.paises[origen] = brotar(epidemia, ficha, fecha, M.empiezan);
  partida.epidemias = [...(partida.epidemias ?? []), epidemia];
  return epidemia;
}

/** Lo que llega de fuera cada semana a un país (tanto por uno de sus habitantes) y de dónde. */
export function importados(
  epidemia: Epidemia,
  fichas: ReadonlyMap<string, Ficha>,
  cierre: (pais: string) => number,
): Map<string, { llegan: number; de: string }> {
  const { viaja } = EPIDEMIA[epidemia.tipo];
  const activos = Object.entries(epidemia.paises).filter(([, b]) => b.contagiados > 0);
  let viajeros = 0;
  let enfermos = 0;
  let foco = { pais: epidemia.origen, n: 0 };
  for (const ficha of fichas.values()) viajeros += ficha.habitantes * ficha.viaja;
  for (const [pais, b] of activos) {
    const ficha = fichas.get(pais);
    if (!ficha) continue;
    const salen = b.contagiados * ficha.habitantes * ficha.viaja * (1 - cierre(pais));
    enfermos += salen;
    if (salen > foco.n) foco = { pais, n: salen };
  }
  const mundo = viajeros > 0 ? enfermos / viajeros : 0;
  const llegadas = new Map<string, { llegan: number; de: string }>();
  for (const [pais, ficha] of fichas) {
    const lejos = M.lejos * ficha.viaja * mundo;
    let cerca = 0;
    let vecino = { pais: '', n: 0 };
    for (const otro of vecinosDe(pais)) {
      const suyo = epidemia.paises[otro];
      const suya = fichas.get(otro);
      if (!suyo || !suya || suyo.contagiados <= 0) continue;
      // (De un vecino grande llega más gente que de uno pequeño.)
      const peso = Math.min(3, Math.sqrt(suya.habitantes / ficha.habitantes));
      const n = suyo.contagiados * peso * (1 - cierre(otro)) * M.cerca * Math.sqrt(ficha.viaja);
      cerca += n;
      if (n > vecino.n) vecino = { pais: otro, n };
    }
    const llegan = (lejos + cerca) * viaja * (1 - cierre(pais));
    if (llegan > 0) llegadas.set(pais, { llegan, de: vecino.n > lejos ? vecino.pais : foco.pais });
  }
  return llegadas;
}

/** Todos los contagiados de la semana en el mundo (personas) y las muertes. */
export function totalDe(
  epidemia: Epidemia,
  gente: (pais: string) => number,
): { contagiados: number; muertes: number; semana: number; paises: number } {
  let contagiados = 0;
  let muertes = 0;
  let semana = 0;
  let paises = 0;
  for (const [pais, b] of Object.entries(epidemia.paises)) {
    contagiados += b.contagiados * gente(pais);
    muertes += b.muertes;
    semana += b.semana;
    if (b.contagiados > 0) paises++;
  }
  return { contagiados, muertes, semana, paises };
}

/** Las dosis que hay cada semana para todo el mundo (parte de la población mundial). */
export const dosisDelMundo = ({ semanas }: Epidemia['vacuna']): number =>
  Math.min(V.produccion.maximo, V.produccion.empieza + V.produccion.crece * semanas);

/** Lo que un país puede vacunar en una semana, y hasta dónde llega. */
export const puedePoner = (ficha: Ficha): number =>
  V.ponen * entre(ficha.calidad / 65, 0.25, 1.25) * (1 + porAcciones(ficha, 'ponen'));
export function seVacunan(medidas: MedidasEpidemia, ficha: Ficha): number {
  const [min, max] = V.aceptan as [number, number];
  const aceptan = entre(
    min + ((max - min) * ficha.calidad) / 100 + X.campana.vacunas * medidas.campana,
    0,
    0.95,
  );
  return Math.min(medidas.vacunas, aceptan);
}
/** Lo que pesa un país al repartir las dosis: los ricos, los que pagan más y los que las investigaron, antes. */
export const pesoDosis = (medidas: MedidasEpidemia, ficha: Ficha): number =>
  V.renta[ficha.renta] *
  (1 + (V.prisa.adelanta - 1) * medidas.prisa) *
  (1 + X.investigar.reserva * medidas.investigar);

/** Reparte las dosis de la semana. Devuelve lo que recibe cada país (tanto por uno de su población). */
export function repartirDosis(
  epidemia: Epidemia,
  fichas: ReadonlyMap<string, Ficha>,
  medidasDe: (pais: string) => MedidasEpidemia,
): Map<string, number> {
  const reparto = new Map<string, number>();
  if (!epidemia.vacuna.lista) return reparto;
  const piden: { pais: string; faltan: number; peso: number }[] = [];
  let mundo = 0;
  for (const [pais, ficha] of fichas) {
    mundo += ficha.habitantes;
    const medidas = medidasDe(pais);
    const hay = epidemia.paises[pais]?.vacunados ?? 0;
    const faltan = Math.min(puedePoner(ficha), seVacunan(medidas, ficha) - hay);
    if (!(faltan > 0) || !epidemia.paises[pais]) continue;
    piden.push({ pais, faltan, peso: pesoDosis(medidas, ficha) });
  }
  let quedan = dosisDelMundo(epidemia.vacuna) * mundo;
  // (En dos vueltas: lo que a unos les sobra va a los demás.)
  for (let vuelta = 0; vuelta < 2 && quedan > 1; vuelta++) {
    const total = piden.reduce((t, p) => t + p.peso * fichas.get(p.pais)!.habitantes, 0);
    if (!(total > 0)) break;
    const por = quedan / total;
    for (const p of piden) {
      const gente = fichas.get(p.pais)!.habitantes;
      const toca = Math.min(p.faltan, por * p.peso);
      p.faltan -= toca;
      quedan -= toca * gente;
      if (toca > 0) reparto.set(p.pais, (reparto.get(p.pais) ?? 0) + toca);
      if (p.faltan <= 1e-9) p.peso = 0;
    }
  }
  return reparto;
}
