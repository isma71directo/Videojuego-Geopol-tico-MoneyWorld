/**
 * Lo que hace cada país ante una epidemia y lo que le cuesta (tareas f40-t1 y f40-t2, GDD 6.11).
 *
 * - **Medidas:** restricciones (de recomendaciones a confinamiento), fronteras, pruebas y rastreo, más camas
 *   y personal, una campaña, ayudas a quien no puede trabajar y vacunas. Se cambian cuando se quiera, sin
 *   votación, y se notan esa misma semana.
 * - **Lo que cuestan:** las restricciones frenan los contagios y también la producción, y cansan: con los
 *   meses se cumplen menos. No hacer nada también cuesta: enfermos, muertes y miedo.
 * - **Vacunas:** se puede pagar la investigación, para que lleguen antes y con preferencia, y se decide a
 *   cuántos vacunar, a quién primero y si se paga más por no esperar.
 * - **Al acabar:** la opinión compara las muertes con las de los demás países.
 * - **La IA** decide con las mismas palancas; cada gobierno tiene su rigor y los hay que llegan tarde.
 *
 * El contagio está en src/sim/epidemias.ts. Motor puro, sin interfaz; parámetros en
 * src/sim/config/epidemias.json.
 */
import { avisar, conDatos, riesgoDe, type PaisConDatos } from './acontecimientos';
import type { Azar } from './azar';
import config from './config/epidemias.json';
import { anotarDecision } from './decisiones-ia';
import { perderHabitantes } from './demografia';
import { cambiarConfianza, golpear, pibNominal } from './economia';
import {
  brotar,
  cumplimiento,
  dosisDelMundo,
  empezarEpidemia,
  EPIDEMIA,
  fichaDe,
  importados,
  miedo,
  ocupacionDe,
  pesoDosis,
  PRIMERO,
  puedePoner,
  repartirDosis,
  semanaDelBrote,
  seVacunan,
  SIN_MEDIDAS,
  TIPOS_EPIDEMIA,
  totalDe,
  type AQuienPrimero,
  type Brote,
  type Epidemia,
  type EpidemiaPasada,
  type Ficha,
  type MedidasEpidemia,
  type TipoEpidemia,
} from './epidemias';
import { sumarMeses } from './efectos';
import type { Sistema } from './motor';
import type { EstadoPais, Partida } from './partida';
import { numeroDe } from './personas';

const { mundo: M, medidas: X, miedo: F, vacunas: V, opinion: O, ia: I } = config;

/** La alerta sanitaria de un país: lo que ha decidido y cómo está. */
export interface AlertaSanitaria {
  medidas: MedidasEpidemia;
  /** De 0 a 1: el cansancio de la población con las restricciones. */
  cansancio: number;
  /** Lo llenos que están los hospitales (1: no cabe nadie más). */
  ocupacion: number;
  /** La producción que se pierde ahora (tanto por uno). */
  golpe: number;
  /** Lo que cuestan las medidas al ritmo de un año (dólares). */
  coste: number;
  /** Desde cuándo hay aforos, cierres o confinamiento, y el último confinamiento. */
  desde?: string;
  confinado?: string;
  /** Los contagiados y las muertes de cada semana (solo en el país del jugador). */
  serie?: [contagiados: number, muertes: number][];
}
export type CambioMedidas = Partial<MedidasEpidemia>;

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const redondo = (n: number, decimales = 5): number =>
  Math.round(n * 10 ** decimales) / 10 ** decimales || 0;

/** Los límites de cada palanca; las dos primeras van por niveles. */
export const LIMITES_MEDIDAS = {
  restricciones: 3,
  fronteras: 2,
  rastreo: 1,
  refuerzo: 1,
  campana: 1,
  ayudas: 1,
  investigar: 1,
  vacunas: 0.95,
  prisa: 1,
} as const;
export type PalancaMedidas = keyof typeof LIMITES_MEDIDAS;
export const PALANCAS_MEDIDAS = Object.keys(LIMITES_MEDIDAS) as PalancaMedidas[];
const POR_NIVELES: ReadonlySet<string> = new Set(['restricciones', 'fronteras', 'prisa']);

export const medidasDe = (estado: Pick<EstadoPais, 'alerta'> | undefined): MedidasEpidemia =>
  estado?.alerta?.medidas ?? SIN_MEDIDAS;

/** Lo que cambia de verdad de lo pedido, dentro de sus límites; null si nada o si no vale. */
export function cambioDeMedidas(
  estado: Pick<EstadoPais, 'alerta'>,
  pedido: CambioMedidas,
): CambioMedidas | null {
  const ahora = medidasDe(estado);
  const cambio: CambioMedidas = {};
  for (const palanca of PALANCAS_MEDIDAS) {
    const n = pedido[palanca];
    if (n === undefined) continue;
    if (!Number.isFinite(n)) return null;
    const suyo = entre(n, 0, LIMITES_MEDIDAS[palanca]);
    const valor = POR_NIVELES.has(palanca) ? Math.round(suyo) : redondo(suyo, 3);
    if (valor !== ahora[palanca]) cambio[palanca] = valor;
  }
  if (pedido.primero !== undefined) {
    if (!PRIMERO.includes(pedido.primero)) return null;
    if (pedido.primero !== ahora.primero) cambio.primero = pedido.primero;
  }
  return Object.keys(cambio).length > 0 ? cambio : null;
}

/** Las epidemias que ya se conocen. */
export const conocidas = ({ epidemias }: Pick<Partida, 'epidemias'>): Epidemia[] =>
  (epidemias ?? []).filter((e) => e.conocida);

/** Lo que deja de entrar y salir por la frontera (tanto por uno). */
const cierreCon = (medidas: MedidasEpidemia): number =>
  X.fronteras.frena[Math.round(medidas.fronteras)]!;

/** Lo que pasa en un país en una semana con sus medidas. */
export interface SemanaDelPais {
  muertes: number;
  contagiados: number;
  /** Tanto por uno de la producción que se pierde. */
  perdida: number;
  /** Dólares al ritmo de un año. */
  coste: number;
  popularidad: number;
}

/** Los brotes de un país en una semana: cambia los brotes y la alerta. */
export function semanaDelPais(
  alerta: AlertaSanitaria,
  ficha: Ficha,
  brotes: readonly {
    epidemia: Epidemia;
    brote: Brote;
    llegan: number;
    dosis: number;
    ruido?: number;
  }[],
  pib: number,
  precios: number,
): SemanaDelPais {
  const { medidas } = alerta;
  const nivel = Math.round(medidas.restricciones);
  const r = X.restricciones;
  const cumple = cumplimiento(medidas, alerta.cansancio, ficha);
  let muertes = 0;
  let contagiados = 0;
  let peor = 0;
  let ocupacion = 0;
  let miedos = 0;
  let porDosis = 0;
  for (const { epidemia, brote, llegan, dosis, ruido } of brotes) {
    if (dosis > 0) {
      brote.vacunados = redondo(Math.min(0.95, brote.vacunados + dosis), 6);
      porDosis += dosis * EPIDEMIA[epidemia.tipo].precio;
    }
    muertes += semanaDelBrote(epidemia, brote, medidas, alerta.cansancio, ficha, llegan, ruido);
    contagiados += brote.contagiados;
    peor = Math.max(peor, brote.contagiados * EPIDEMIA[epidemia.tipo].alarma);
    ocupacion += ocupacionDe(epidemia.tipo, brote, medidas, ficha);
    miedos = Math.max(miedos, miedo(epidemia.tipo, brote, ficha.habitantes));
  }
  alerta.ocupacion = redondo(ocupacion, 3);
  alerta.cansancio = redondo(entre(alerta.cansancio + r.cansa[nivel]!, 0, 1), 4);
  const parada = r.produccion[nivel]! * Math.sqrt(cumple);
  const perdida =
    parada * (1 - X.ayudas.produccion * medidas.ayudas) +
    X.fronteras.produccion[Math.round(medidas.fronteras)]! * Math.min(1.6, ficha.comercio) +
    0.6 * contagiados +
    F.produccion * miedos * (1 - nivel / 3);
  const coste =
    pib *
      (X.rastreo.coste * medidas.rastreo +
        X.refuerzo.coste * medidas.refuerzo +
        X.campana.coste * medidas.campana +
        X.investigar.coste * medidas.investigar +
        X.ayudas.coste * medidas.ayudas * parada) +
    52 * porDosis * ficha.habitantes * precios * (1 + (V.prisa.precio - 1) * medidas.prisa);
  const porMillon = (muertes / ficha.habitantes) * 1e6;
  const hayMotivo = peor >= O.motivo;
  const popularidad =
    -Math.min(O.maxima, O.muertes * Math.sqrt(porMillon)) +
    r.popularidad[nivel]! *
      (1 + 2 * alerta.cansancio) *
      (1 - X.ayudas.popularidad * medidas.ayudas) +
    (hayMotivo && nivel >= 1 ? O.seriedad * (1 - alerta.cansancio) : 0) -
    (!hayMotivo && nivel >= 2 ? O.sinMotivo : 0);
  return {
    muertes,
    contagiados: contagiados * ficha.habitantes,
    perdida: redondo(entre(perdida, 0, 0.35)),
    coste,
    popularidad,
  };
}

/** Pone en la economía la producción que se pierde ahora (y devuelve la que se perdía). */
function ponerGolpe(estado: PaisConDatos, alerta: AlertaSanitaria, perdida: number): void {
  if (Math.abs(perdida - alerta.golpe) < 0.0002 && perdida > 0) return;
  const cambio = (1 - perdida) / (1 - alerta.golpe) - 1;
  golpear(estado.economia, { capital: 0, productividad: cambio, trabajo: 0 });
  alerta.golpe = perdida;
}

export const alertaNueva = (): AlertaSanitaria => ({
  medidas: { ...SIN_MEDIDAS },
  cansancio: 0,
  ocupacion: 0,
  golpe: 0,
  coste: 0,
});

// ── Lo que decide cada uno ──

/** Aplica unas medidas en un país. Dice si se ha podido. */
export function decidirMedidas(partida: Partida, pais: string, pedido: CambioMedidas): boolean {
  const estado = partida.paises[pais];
  if (!conDatos(estado) || conocidas(partida).length === 0) return false;
  const cambio = cambioDeMedidas(estado, pedido);
  if (!cambio) return false;
  const alerta = (estado.alerta ??= alertaNueva());
  const antes = alerta.medidas.restricciones;
  Object.assign(alerta.medidas, cambio);
  const ahora = alerta.medidas.restricciones;
  if (ahora < 2) delete alerta.desde;
  else if (antes < 2) alerta.desde = partida.fecha;
  if (ahora === 3 && antes < 3) {
    // (Volver a confinar a los pocos meses no es noticia.)
    const hace = alerta.confinado && sumarMeses(alerta.confinado, 8) > partida.fecha;
    alerta.confinado = partida.fecha;
    const [peor] = conocidas(partida).sort(
      (a, b) => (b.paises[pais]?.contagiados ?? 0) - (a.paises[pais]?.contagiados ?? 0),
    );
    const suya = pais === partida.jugador.paisId;
    if (suya || (!hace && (fichaDe(estado)?.habitantes ?? 0) >= I.noticia)) {
      anotarDecision(partida, pais, 'confinamiento', {
        fecha: partida.fecha,
        epidemia: { id: peor!.id, tipo: peor!.tipo },
        intensidad: 3,
      });
    }
  }
  return true;
}

/** Lo estricto que es el gobierno de un país con las epidemias (de 0 a 1; no cambia). */
export const rigorDe = (pais: string): number => (numeroDe(`rigor-${pais}`) % 1000) / 1000;

/** Lo que haría la IA con sus hospitales, sus muertes y sus contagiados de ahora. */
export function medidasDeLaIa(
  pais: string,
  ficha: Ficha,
  alerta: AlertaSanitaria,
  epidemias: readonly Epidemia[],
): CambioMedidas {
  const rigor = rigorDe(pais);
  // (Una fiebre que mata a la mitad alarma con muchos menos casos.)
  const suma = (que: 'semana' | 'contagiados'): number =>
    epidemias.reduce((t, e) => t + (e.paises[pais]?.[que] ?? 0) * EPIDEMIA[e.tipo].alarma, 0);
  const porMillon = (suma('semana') / ficha.habitantes) * 1e6;
  const contagiados = suma('contagiados');
  const holgura = 1.6 - 1.2 * rigor;
  let nivel = I.ocupacion.filter(
    (n, i) => alerta.ocupacion > n * holgura || porMillon > I.muertes[i]! * holgura,
  ).length;
  if (alerta.cansancio > I.cansancio) nivel--;
  if (ficha.renta === 'bajo' && rigor < 0.8) nivel = Math.min(nivel, 2);
  // (Se abre poco a poco.)
  nivel = entre(nivel, Math.max(0, alerta.medidas.restricciones - 1), 3);
  if (contagiados < O.motivo) nivel = Math.min(nivel, 1);
  const letal = Math.max(0, ...epidemias.map((e) => e.letalidad));
  const pocos = contagiados < 0.001;
  const rica = ficha.renta === 'alto';
  return {
    restricciones: nivel,
    fronteras: letal >= I.letal && pocos ? (rigor > 0.7 ? 2 : rigor > 0.35 ? 1 : 0) : 0,
    rastreo: pocos || rica ? redondo(Math.min(1, (rigor * ficha.calidad) / 65), 2) : 0,
    refuerzo:
      alerta.ocupacion > 0.4 * holgura && ficha.renta !== 'bajo'
        ? redondo(0.3 + 0.7 * rigor, 2)
        : 0,
    campana: rigor > 0.3 ? 0.7 : 0.2,
    ayudas: nivel < 2 ? 0 : rica ? 0.7 : ficha.renta === 'medio-alto' ? 0.4 : 0.1,
    investigar: rica ? redondo(0.2 + 0.6 * rigor, 2) : 0,
    vacunas: I.vacunas[ficha.renta],
    prisa: rica && rigor > 0.5 ? 1 : 0,
    primero: rigor > 0.2 ? 'mayores' : 'trabajadores',
  };
}

// ── Cada semana ──

/** Dónde puede empezar una epidemia: más donde hay más gente, peores hospitales y menos prevención. */
function origenAlAzar(partida: Partida, tipo: TipoEpidemia, azar: Azar): string | null {
  const pesos: [string, number][] = [];
  for (const [pais, estado] of Object.entries(partida.paises)) {
    const ficha = fichaDe(estado);
    if (!ficha) continue;
    const pobre = 1 - EPIDEMIA[tipo].pobreza * entre((ficha.calidad - 20) / 45, 0, 1);
    pesos.push([
      pais,
      Math.sqrt(ficha.habitantes) *
        riesgoDe('epidemia', pais) *
        pobre ** 2 *
        (estado.prevencion?.epidemia ?? 1),
    ]);
  }
  let resto = azar.siguiente() * pesos.reduce((t, [, p]) => t + p, 0);
  for (const [pais, peso] of pesos) {
    resto -= peso;
    if (resto < 0) return pais;
  }
  return pesos[0]?.[0] ?? null;
}

const hechoDe = ({ id, tipo }: Epidemia): { id: string; tipo: TipoEpidemia } => ({ id, tipo });

/** Se da a conocer una epidemia, llega a un país o se consigue su vacuna. */
function darNoticias(
  partida: Partida,
  epidemia: Epidemia,
  fichas: ReadonlyMap<string, Ficha>,
): void {
  const { paisId } = partida.jugador;
  const { fecha } = partida;
  const brotes = Object.entries(epidemia.paises);
  if (!epidemia.conocida) {
    const llega = brotes.some(([, b]) => b.contagiados >= M.seConoce);
    if (!llega && brotes.length < 4) return;
    epidemia.conocida = true;
    if (epidemia.origen !== paisId) {
      const hecho = anotarDecision(partida, epidemia.origen, 'epidemiaNueva', {
        fecha,
        epidemia: hechoDe(epidemia),
        intensidad: 4,
      });
      avisar(partida, hecho, false);
    }
  }
  for (const [pais, brote] of brotes) {
    if (brote.noticia || brote.contagiados * EPIDEMIA[epidemia.tipo].alarma < M.seNota) continue;
    brote.noticia = true;
    const suya = pais === paisId;
    if (!suya && ((fichas.get(pais)?.habitantes ?? 0) < I.noticia || pais === epidemia.origen)) {
      continue;
    }
    const hecho = anotarDecision(partida, pais, 'epidemiaLlega', {
      fecha,
      epidemia: hechoDe(epidemia),
      intensidad: suya ? 4 : 2,
    });
    if (suya) avisar(partida, hecho, true);
  }
}

/** Un paso de la investigación de la vacuna, con lo que pagan los países. */
export function avanzarVacuna(epidemia: Epidemia, aporta: number): void {
  const { vacuna: semanas } = EPIDEMIA[epidemia.tipo];
  const { vacuna } = epidemia;
  if (vacuna.lista) vacuna.semanas++;
  else vacuna.avance = Math.min(1, vacuna.avance + (0.5 + X.investigar.acelera * aporta) / semanas);
}

/** Lo que ponen todos en la investigación (tanto por uno de la producción mundial). */
function aportacion(partida: Partida): number {
  let pone = 0;
  let mundo = 0;
  for (const { economia, alerta } of Object.values(partida.paises)) {
    if (!economia) continue;
    mundo += economia.pib;
    pone += economia.pib * (alerta?.medidas.investigar ?? 0);
  }
  return mundo > 0 ? pone / mundo : 0;
}

/** Acaba una epidemia: queda en el recuerdo y se juzga cómo se ha hecho. */
function acabar(partida: Partida, epidemia: Epidemia, fichas: ReadonlyMap<string, Ficha>): void {
  const { paisId } = partida.jugador;
  partida.epidemias = partida.epidemias!.filter((e) => e !== epidemia);
  if (partida.epidemias.length === 0) delete partida.epidemias;
  if (!epidemia.conocida) return;
  const gente = (pais: string): number => fichas.get(pais)?.habitantes ?? 0;
  const notados = Object.entries(epidemia.paises).filter(([, b]) => b.noticia);
  const porMillon = ([pais, b]: [string, Brote]): number =>
    (b.muertes / Math.max(1, gente(pais))) * 1e6;
  const media = (sin: string): number => {
    const demas = notados.filter(([pais]) => pais !== sin);
    const personas = demas.reduce((t, [pais]) => t + gente(pais), 0);
    return personas > 0 ? (demas.reduce((t, [, b]) => t + b.muertes, 0) / personas) * 1e6 : 0;
  };
  const propio = epidemia.paises[paisId];
  const pasada: EpidemiaPasada = {
    id: epidemia.id,
    tipo: epidemia.tipo,
    origen: epidemia.origen,
    desde: epidemia.desde,
    hasta: partida.fecha,
    muertes: totalDe(epidemia, gente).muertes,
    paises: notados.length,
    ...(propio?.noticia
      ? {
          propias: {
            muertes: propio.muertes,
            porMillon: redondo(porMillon([paisId, propio]), 2),
            demas: redondo(media(paisId), 2),
          },
        }
      : {}),
  };
  if (pasada.muertes >= M.recordar || pasada.propias) {
    partida.epidemiasPasadas = [pasada, ...(partida.epidemiasPasadas ?? [])].slice(0, M.pasadas);
  }
  for (const [pais, brote] of notados) {
    const estado = partida.paises[pais];
    if (!estado) continue;
    const demas = media(pais);
    const suyas = porMillon([pais, brote]);
    // (Una epidemia que casi no ha matado a nadie se olvida.)
    const grave = Math.min(1, Math.max(demas, suyas) / 40);
    const puntos = O.balance * grave * (entre(Math.log2((demas + 1) / (suyas + 1)), -2, 2) / 2);
    if (pais !== paisId) {
      estado.popularidad = entre(estado.popularidad + puntos, 0, 100);
      continue;
    }
    const hecho = anotarDecision(partida, pais, 'epidemiaAcaba', {
      fecha: partida.fecha,
      popularidad: redondo(puntos, 1),
      epidemia: { ...hechoDe(epidemia), ...pasada.propias },
      intensidad: 2,
    });
    avisar(partida, hecho, false);
  }
}

/** Una semana de todas las epidemias en todo el mundo. */
export function semanaDeEpidemias(partida: Partida, azar: Azar): void {
  const { epidemias } = partida;
  if (!epidemias?.length) return;
  const { paisId } = partida.jugador;
  const fichas = new Map<string, Ficha>();
  for (const [pais, estado] of Object.entries(partida.paises)) {
    const ficha = fichaDe(estado);
    if (ficha) fichas.set(pais, ficha);
  }
  const suyas = (pais: string): MedidasEpidemia => medidasDe(partida.paises[pais]);
  const cierre = (pais: string): number => cierreCon(suyas(pais));
  const aporta = aportacion(partida);
  const conBrote = new Map<
    string,
    { epidemia: Epidemia; brote: Brote; llegan: number; dosis: number; ruido: number }[]
  >();
  for (const epidemia of epidemias) {
    epidemia.semanas++;
    if (epidemia.conocida) {
      const { lista } = epidemia.vacuna;
      avanzarVacuna(epidemia, aporta);
      if (!lista && epidemia.vacuna.avance >= 1) {
        epidemia.vacuna.lista = partida.fecha;
        // (La consigue uno de los que más han puesto.)
        const [quien] = [...fichas.keys()].sort((a, b) => {
          const pone = (p: string): number =>
            suyas(p).investigar * (partida.paises[p]!.economia?.pib ?? 0);
          return pone(b) - pone(a);
        });
        const hecho = anotarDecision(partida, quien ?? epidemia.origen, 'vacunaLista', {
          fecha: partida.fecha,
          epidemia: hechoDe(epidemia),
          intensidad: 4,
        });
        avisar(partida, hecho, false);
      }
    }
    const llegadas = importados(epidemia, fichas, cierre);
    for (const [pais, { llegan, de }] of llegadas) {
      if (epidemia.paises[pais]) continue;
      const ficha = fichas.get(pais)!;
      const personas = llegan * ficha.habitantes;
      if (azar.siguiente() < 1 - Math.exp(-personas / 2)) {
        epidemia.paises[pais] = brotar(epidemia, ficha, partida.fecha, Math.max(3, personas), de);
      }
    }
    const dosis = repartirDosis(epidemia, fichas, suyas);
    for (const [pais, brote] of Object.entries(epidemia.paises)) {
      const lista = conBrote.get(pais) ?? [];
      lista.push({
        epidemia,
        brote,
        llegan: llegadas.get(pais)?.llegan ?? 0,
        dosis: dosis.get(pais) ?? 0,
        ruido: Math.exp(M.ruido * (azar.siguiente() + azar.siguiente() - 1)),
      });
      conBrote.set(pais, lista);
    }
  }
  const nuevas = conocidas(partida);
  const mundo = [...fichas.values()].reduce((t, f) => t + f.habitantes, 0);
  for (const [pais, brotes] of conBrote) {
    const estado = partida.paises[pais]!;
    const ficha = fichas.get(pais);
    if (!conDatos(estado) || !ficha) continue;
    const suya = pais === paisId;
    const alerta = estado.alerta ?? alertaNueva();
    const hace = semanaDelPais(
      alerta,
      ficha,
      brotes,
      pibNominal(estado.economia),
      estado.economia.nivelPrecios,
    );
    // (Donde apenas hay casos, nada cambia ni hace falta guardar nada.)
    const seVe = brotes.some(({ brote }) => brote.contagiados >= M.seConoce);
    if (!estado.alerta && !seVe && !suya) continue;
    estado.alerta = alerta;
    if (hace.muertes > 0) {
      if (estado.demografia) perderHabitantes(estado.demografia, hace.muertes);
      golpear(estado.economia, {
        capital: 0,
        productividad: 0,
        trabajo: (-0.25 * hace.muertes) / ficha.habitantes,
      });
      cambiarConfianza(
        estado.economia,
        -O.confianza *
          Math.max(
            ...brotes.map(({ epidemia, brote }) => miedo(epidemia.tipo, brote, ficha.habitantes)),
          ),
      );
    }
    ponerGolpe(estado, alerta, hace.perdida);
    alerta.coste = Math.round(hace.coste);
    if (hace.coste > 0) estado.presupuesto.transversales.epidemia = alerta.coste;
    else delete estado.presupuesto.transversales.epidemia;
    estado.popularidad = entre(estado.popularidad + hace.popularidad, 0, 100);
    if (suya) {
      alerta.serie = [
        ...(alerta.serie ?? []),
        [Math.round(hace.contagiados), hace.muertes] as [number, number],
      ].slice(-M.semanasSerie);
      continue;
    }
    // La IA revisa sus medidas; los gobiernos menos rigurosos, tarde.
    const turno = (numeroDe(pais) + nuevas.reduce((t, e) => t + e.semanas, 0)) % I.semanas === 0;
    if (!turno || nuevas.length === 0) continue;
    if (azar.probabilidad(I.tarde * (1 - rigorDe(pais)))) continue;
    decidirMedidas(partida, pais, medidasDeLaIa(pais, ficha, alerta, nuevas));
  }
  for (const epidemia of [...epidemias]) {
    darNoticias(partida, epidemia, fichas);
    // (Las que dejan casi de contagiar se dan por acabadas.)
    const { contagiados } = totalDe(epidemia, (pais) => fichas.get(pais)?.habitantes ?? 0);
    epidemia.baja = contagiados < epidemia.mundo ? epidemia.baja + 1 : 0;
    epidemia.mundo = Math.round(contagiados);
    const quedan =
      contagiados >= 1 &&
      (epidemia.semanas < M.semanasMinimas ||
        epidemia.baja < M.semanasBajando ||
        contagiados * EPIDEMIA[epidemia.tipo].alarma > M.acaba * mundo);
    if (!quedan || epidemia.semanas >= M.semanasMaximas) acabar(partida, epidemia, fichas);
  }
  quitarAlertas(partida);
}

/** Sin epidemias, las medidas se retiran y la producción vuelve. */
function quitarAlertas(partida: Partida): void {
  const nada = conocidas(partida).length === 0;
  for (const [pais, estado] of Object.entries(partida.paises)) {
    const { alerta } = estado;
    if (!alerta || !conDatos(estado)) continue;
    const tiene = (partida.epidemias ?? []).some((e) => e.paises[pais]);
    if (!nada && (tiene || pais === partida.jugador.paisId)) continue;
    ponerGolpe(estado, alerta, 0);
    delete estado.presupuesto.transversales.epidemia;
    delete estado.alerta;
  }
}

/** ¿Empieza una esta semana? */
export function sortearEpidemia(partida: Partida, azar: Azar): Epidemia | null {
  for (const tipo of TIPOS_EPIDEMIA) {
    const toca = azar.probabilidad(EPIDEMIA[tipo].frecuencia / 52);
    const activas = partida.epidemias ?? [];
    if (!toca || activas.length >= M.aLaVez || activas.some((e) => e.tipo === tipo)) continue;
    const reciente = (partida.epidemiasPasadas ?? []).some(
      (e) => e.tipo === tipo && sumarMeses(e.hasta, EPIDEMIA[tipo].descanso) > partida.fecha,
    );
    if (reciente) continue;
    const origen = origenAlAzar(partida, tipo, azar);
    if (origen) return empezarEpidemia(partida, tipo, origen, partida.fecha, azar);
  }
  return null;
}

/** Cada semana: quizá empieza una epidemia, y las que hay siguen. */
export const sistemaEpidemias: Sistema = (pasos, partida, azar) => {
  for (const { ritmo } of pasos) {
    if (ritmo !== 'semanal') continue;
    sortearEpidemia(partida, azar);
    semanaDeEpidemias(partida, azar);
  }
};

// ── Lo que se prevé ──

export interface PrevisionEpidemia {
  /** Los contagiados de cada semana (personas). */
  serie: number[];
  muertes: number;
  /** Lo más llenos que estarán los hospitales. */
  ocupacion: number;
  /** La producción que se pierde de media (tanto por uno) y lo que cuestan las medidas (dólares). */
  perdida: number;
  coste: number;
  popularidad: number;
  vacunados: number;
}

/** Cómo irá en un país las próximas semanas con unas medidas, si fuera todo sigue como ahora. */
export function preverEpidemia(
  partida: Partida,
  pais: string,
  cambio: CambioMedidas = {},
  semanas = 26,
): PrevisionEpidemia | null {
  const estado = partida.paises[pais];
  const ficha = fichaDe(estado);
  if (!conDatos(estado) || !ficha) return null;
  const alerta = structuredClone(estado.alerta ?? alertaNueva());
  const antes = medidasDe(estado).investigar;
  Object.assign(alerta.medidas, cambio);
  const fichas = new Map<string, Ficha>();
  for (const [id, otro] of Object.entries(partida.paises)) {
    const suya = fichaDe(otro);
    if (suya) fichas.set(id, suya);
  }
  const suyas = (id: string): MedidasEpidemia =>
    id === pais ? alerta.medidas : medidasDe(partida.paises[id]);
  let mundo = 0;
  for (const otro of Object.values(partida.paises)) mundo += otro.economia?.pib ?? 0;
  const aporta =
    aportacion(partida) +
    ((alerta.medidas.investigar - antes) * estado.economia.pib) / Math.max(1, mundo);
  const siguen = conocidas(partida).map((original) => {
    const epidemia: Epidemia = {
      ...original,
      vacuna: { ...original.vacuna },
      paises: { ...original.paises },
    };
    const llega = importados(original, fichas, (id) => cierreCon(suyas(id))).get(pais);
    const brote = original.paises[pais]
      ? { ...original.paises[pais] }
      : brotar(original, ficha, partida.fecha, 0);
    epidemia.paises[pais] = brote;
    // (La parte de las dosis de los demás no cambia mucho: se calcula una vez.)
    let pesos = 0;
    for (const [id, suya] of fichas) {
      if (!epidemia.paises[id] || seVacunan(suyas(id), suya) <= epidemia.paises[id].vacunados) {
        continue;
      }
      pesos += pesoDosis(suyas(id), suya) * suya.habitantes;
    }
    return { epidemia, brote, llegan: llega?.llegan ?? 0, pesos };
  });
  const gente = [...fichas.values()].reduce((t, f) => t + f.habitantes, 0);
  const total: PrevisionEpidemia = {
    serie: [],
    muertes: 0,
    ocupacion: alerta.ocupacion,
    perdida: 0,
    coste: 0,
    popularidad: 0,
    vacunados: 0,
  };
  for (let i = 0; i < semanas; i++) {
    const brotes = siguen.map(({ epidemia, brote, llegan, pesos }) => {
      avanzarVacuna(epidemia, aporta);
      if (epidemia.vacuna.avance >= 1) epidemia.vacuna.lista ??= partida.fecha;
      const faltan = Math.min(
        puedePoner(ficha),
        seVacunan(alerta.medidas, ficha) - brote.vacunados,
      );
      const dosis =
        epidemia.vacuna.lista && faltan > 0 && pesos > 0
          ? Math.min(
              faltan,
              (dosisDelMundo(epidemia.vacuna) * gente * pesoDosis(alerta.medidas, ficha)) / pesos,
            )
          : 0;
      return { epidemia, brote, llegan, dosis };
    });
    const hace = semanaDelPais(
      alerta,
      ficha,
      brotes,
      pibNominal(estado.economia),
      estado.economia.nivelPrecios,
    );
    total.serie.push(Math.round(hace.contagiados));
    total.muertes += hace.muertes;
    total.ocupacion = Math.max(total.ocupacion, alerta.ocupacion);
    total.perdida += hace.perdida / semanas;
    total.coste += hace.coste / 52;
    total.popularidad += hace.popularidad;
  }
  total.vacunados = Math.max(0, ...siguen.map(({ brote }) => brote.vacunados));
  return total;
}
export type { AQuienPrimero };
