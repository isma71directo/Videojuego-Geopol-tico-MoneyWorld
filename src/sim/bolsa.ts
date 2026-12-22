/**
 * Las bolsas (tarea f28-t3; decisiones del jugador, 22/12/2026, GDD 6.1).
 *
 * - El índice de cada país sigue a lo que produce su economía y a lo que se espera de ella: la confianza
 *   de las empresas, los tipos de interés, la prima de riesgo y la solidez de los bancos. Se aparta de
 *   ese valor por la inercia y el azar, y vuelve poco a poco.
 * - Lo que pasa en el país (un banco sin capital, un impago, una burbuja que estalla) lo hunde, y una
 *   caída en una bolsa grande arrastra a las demás.
 * - Si cae mucho en poco tiempo hay un desplome: quien tiene miedo sigue vendiendo durante meses. El
 *   Gobierno puede prohibir las apuestas a la baja, suspender la sesión, comprar acciones o esperar.
 *
 * Los índices empiezan en 1 (en pantalla, 1.000 puntos) y van en la moneda de cada país, con sus precios.
 * Motor puro, sin interfaz; parámetros en src/sim/config/bolsa.json.
 */
import {
  avisar,
  cambiarPopularidad,
  conDatos,
  ocurrir,
  servicioDe,
  type Acontecimiento,
  type PaisConDatos,
} from './acontecimientos';
import type { Azar } from './azar';
import { prestado, sumar, type Banca } from './banca';
import config from './config/bolsa.json';
import { cambiarConfianza, crecimientoPotencial, pibNominal, type EconomiaPais } from './economia';
import { sumarMeses } from './efectos';
import type { Partida } from './partida';
import { atender } from './respuestas';

export interface Bolsa {
  /** El índice (1 = enero de 2010). */
  indice: number;
  /** Lo que valían todas sus empresas en enero de 2010 (dólares). */
  valor2010: number;
  /** Lo que se esperaba de la economía en 2010 (logaritmo): se compara con ello. */
  base: number;
  /** Lo que cambió el último mes (logaritmo). */
  ultimo: number;
  /** Un desplome: los meses que quedan de ventas por miedo y lo que cae en cada uno. */
  caida?: { meses: number; ritmo: number };
  /** Lo que pierde de valor por la desconfianza de los inversores; se olvida poco a poco. */
  castigo?: number;
  /** Las medidas en vigor y hasta cuándo. */
  medidas?: Partial<Record<MedidaBolsa, string>>;
  /** Desde cuándo puede haber otro desplome. */
  desde?: string;
  /** El suceso del desplome, mientras no se decida. */
  crisis?: string;
  /** El índice de cada mes desde que empezó la partida (enero de 2010 = 1.000). */
  serie: number[];
}

export const MEDIDAS_BOLSA = ['prohibirCortos', 'comprarAcciones', 'esperar', 'suspender'] as const;
export type MedidaBolsa = (typeof MEDIDAS_BOLSA)[number];

interface DefinicionMedida {
  frena: number;
  falla: number;
  agrava?: number;
  castigo: number;
  confianza: number;
  popularidad: number;
  meses: number;
  parte?: number;
  maximoPib?: number;
}
const MEDIDA = config.medidas as Record<MedidaBolsa, DefinicionMedida>;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

/** Lo que valen todas las empresas de una bolsa, en la moneda del país (al cambio de 2010). */
export const valorDe = (bolsa: Pick<Bolsa, 'indice' | 'valor2010'>): number =>
  bolsa.valor2010 * bolsa.indice;

/** Los puntos de su índice, como se enseñan. */
export const puntosDe = (bolsa: Pick<Bolsa, 'indice'>): number => 1000 * bolsa.indice;

/** Lo que ha cambiado en unos meses (tanto por uno). */
export function cambioDe(bolsa: Pick<Bolsa, 'serie'>, meses: number): number {
  const { serie } = bolsa;
  const antes = serie.at(-1 - meses) ?? serie[0]!;
  return serie.at(-1)! / antes - 1;
}

/** Lo que vale la bolsa por lo que produce la economía y lo que se espera de ella (logaritmo). */
function esperado(economia: EconomiaPais, banca: Banca | undefined): number {
  const j = config.justo;
  const prima = Math.max(0, economia.primaRiesgo - economia.primaReferencia);
  const debe = banca ? sumar(banca.bancos, prestado) : 0;
  const tiene = banca ? sumar(banca.bancos, (b) => b.capital) : 0;
  const falta =
    banca && debe > 0 ? Math.max(0, 1 - (100 * tiene) / debe / Math.max(1, banca.exigido)) : 0;
  return (
    Math.log(pibNominal(economia)) +
    j.confianza * (economia.confianzaEmpresas - 100) -
    j.tipos * (economia.monetaria?.efecto ?? 0) -
    j.prima * Math.min(j.maximoPrima, prima) -
    j.bancos * Math.min(1, falta)
  );
}

/** Lo que se aparta el índice de lo que vale (logaritmo; positivo: está cara). */
export const excesoDe = (
  bolsa: Pick<Bolsa, 'indice' | 'base' | 'castigo'>,
  economia: EconomiaPais,
  banca: Banca | undefined,
): number =>
  Math.log(bolsa.indice) - (esperado(economia, banca) - bolsa.base - (bolsa.castigo ?? 0));

/** Pone las bolsas de una partida, nueva o guardada. */
export function ponerBolsas(
  partida: Partida,
  paises: Readonly<
    Record<string, { datos: Record<string, number | null | undefined> } | undefined>
  >,
): void {
  for (const [id, estado] of Object.entries(partida.paises)) {
    const { economia, banca } = estado;
    if (!economia || config.sin.includes(id)) continue;
    const parte = paises[id]?.datos.capitalizacionBolsaPib ?? config.valor[economia.nivelRenta];
    if (!(parte >= config.minimo)) continue;
    estado.bolsa = {
      indice: 1,
      valor2010: (Math.min(config.maximo, parte) / 100) * pibNominal(economia),
      base: esperado(economia, banca),
      ultimo: 0,
      serie: [1000],
    };
  }
}

/** ¿Es una partida guardada antes de que hubiera bolsas? */
export const faltanBolsas = (partida: Partida): boolean =>
  !Object.values(partida.paises).some((estado) => estado.bolsa);

/** Lo que pesa cada bolsa en el mundo (tanto por uno). */
function pesosDelMundo(partida: Partida): Map<string, number> {
  const valores = Object.entries(partida.paises).flatMap(([id, { bolsa }]): [string, number][] =>
    bolsa ? [[id, valorDe(bolsa)]] : [],
  );
  const total = valores.reduce((t, [, v]) => t + v, 0);
  return new Map(valores.map(([id, v]) => [id, total > 0 ? v / total : 0]));
}

/** Lo que cae al momento por lo que ha pasado en el país desde el mes anterior (logaritmo). */
function golpesDe(estado: PaisConDatos, desde: string, hasta: string): number {
  const g = config.golpes as Record<string, number>;
  let golpe = 0;
  for (const hecho of estado.historial ?? []) {
    if (hecho.fecha < desde || hecho.fecha >= hasta || !(hecho.tipo in g)) continue;
    const porIntensidad = hecho.tipo === 'crisisBancaria' || hecho.tipo === 'crisisVivienda';
    golpe += g[hecho.tipo]! * (porIntensidad ? hecho.intensidad : 1);
  }
  return golpe;
}

/** La probabilidad de que una bolsa demasiado cara se desplome en un año (tanto por uno). */
export function riesgoDeDesplome(
  bolsa: Bolsa,
  economia: EconomiaPais,
  banca: Banca | undefined,
): number {
  const e = config.estallido;
  if (bolsa.caida) return 0;
  return entre(e.fuerza * (excesoDe(bolsa, economia, banca) - e.desde), 0, e.maximo);
}

/** Un mes de todas las bolsas: suben o bajan, y las que caen mucho entran en un desplome. */
export function mesDeLasBolsas(partida: Partida, fecha: string, azar: Azar): void {
  const desde = sumarMeses(fecha, -1);
  const pesos = pesosDelMundo(partida);
  const delMundo = azar.normal();
  const [minimo, maximo] = config.limites as [number, number];
  // Primero, lo que cae cada una por lo suyo: así se sabe lo que arrastran las grandes.
  const golpes = new Map<string, number>();
  let arrastre = 0;
  for (const [id, peso] of pesos) {
    const estado = partida.paises[id] as PaisConDatos;
    const { bolsa, economia, banca } = estado;
    let golpe = golpesDe(estado, desde, fecha);
    if (azar.probabilidad(1 - Math.pow(1 - riesgoDeDesplome(bolsa!, economia, banca), 1 / 12))) {
      golpe += config.desplome.caida + 0.5 * excesoDe(bolsa!, economia, banca);
    }
    if (bolsa!.caida) golpe -= bolsa!.caida.ritmo;
    golpes.set(id, golpe);
    arrastre += config.arrastre * peso * golpe;
  }
  for (const [id, peso] of pesos) {
    const estado = partida.paises[id] as PaisConDatos;
    const { economia, banca } = estado;
    const bolsa = estado.bolsa!;
    const suspendida = (bolsa.medidas?.suspender ?? '') > fecha;
    for (const [medida, hasta] of Object.entries(bolsa.medidas ?? {})) {
      if (hasta <= fecha) delete bolsa.medidas![medida as MedidaBolsa];
    }
    const exceso = excesoDe(bolsa, economia, banca);
    if (bolsa.castigo) bolsa.castigo *= 1 - config.olvido;
    const propio = azar.normal();
    const golpe = golpes.get(id)!;
    const ajeno = Math.max(0, arrastre - config.arrastre * peso * golpe);
    const m = config.mundo;
    const calma = bolsa.medidas?.prohibirCortos ? 0.8 : 1;
    const ruido =
      calma *
      config.azar[economia.nivelRenta] *
      (Math.sqrt(m) * delMundo + Math.sqrt(1 - m) * propio);
    // (Durante un desplome manda el miedo: no vuelve todavía a lo que vale.)
    const vuelve = bolsa.caida ? 0 : config.prima - config.vuelta * exceso;
    const cambio = suspendida
      ? 0
      : entre(vuelve + config.inercia * bolsa.ultimo + ruido - golpe - ajeno, minimo, maximo);
    mover(bolsa, economia, cambio);
    if (bolsa.caida && !suspendida) {
      bolsa.caida.meses -= 1;
      if (bolsa.caida.meses <= 0) delete bolsa.caida;
    }
    bolsa.serie.push(Math.round(10000 * bolsa.indice) / 10);
    empezarDesplome(partida, id, fecha, azar);
  }
}

/** Mueve el índice (`cambio`, logaritmo) y la economía nota lo que se aparta de lo normal. */
export function mover(bolsa: Bolsa, economia: EconomiaPais, cambio: number): void {
  bolsa.indice *= Math.exp(cambio);
  bolsa.ultimo = cambio;
  const normal = (economia.inflacion + crecimientoPotencial(economia)) / 12;
  const tamano = Math.min(config.efecto.maximoTamano, valorDe(bolsa) / pibNominal(economia));
  cambiarConfianza(economia, 100 * config.efecto.confianza * tamano * (cambio - normal));
}

/** Si ha caído mucho en pocos meses, empieza un desplome: un suceso con plazo. */
function empezarDesplome(partida: Partida, pais: string, fecha: string, azar: Azar): void {
  const d = config.desplome;
  const estado = partida.paises[pais] as PaisConDatos;
  const bolsa = estado.bolsa!;
  if (bolsa.caida || bolsa.crisis || (bolsa.desde ?? '') > fecha) return;
  const maximo = Math.max(...bolsa.serie.slice(-1 - d.ventana));
  const cae = -Math.log(bolsa.serie.at(-1)! / maximo);
  if (cae < d.caida) return;
  bolsa.caida = { meses: d.meses, ritmo: (-d.sigue * cae) / d.meses };
  bolsa.desde = sumarMeses(fecha, d.espera);
  const intensidad = 2 + d.intensidad.filter((desde) => cae >= desde).length;
  const hecho = ocurrir(partida, { tipo: 'desplomeBolsa', pais, fecha, lugar: 0, intensidad });
  if (!hecho) return;
  hecho.bolsa = { cae: 1 - Math.exp(-cae) };
  bolsa.crisis = hecho.id;
  atender(partida, hecho, azar);
  if (!hecho.emergencia) delete bolsa.crisis;
  if (pais === partida.jugador.paisId) avisar(partida, hecho, true);
}

/** Lo que haría cada medida en un desplome. */
export interface PrevisionBolsa {
  /** Lo que paga el Estado por las acciones (dólares). */
  coste: number;
  /** Lo que se espera que siga cayendo (tanto por uno) si funciona, y si no se hace nada. */
  cae: number;
  sin: number;
  /** Probabilidad de que no sirva (tanto por uno). */
  falla: number;
  confianza: number;
  popularidad: number;
  meses: number;
}

export function preverMedida(
  partida: Partida,
  pais: string,
  medida: MedidaBolsa,
): PrevisionBolsa | null {
  const estado = partida.paises[pais];
  if (!conDatos(estado) || !estado.bolsa?.caida) return null;
  const { bolsa, economia } = estado;
  const m = MEDIDA[medida];
  const { meses, ritmo } = bolsa.caida!;
  return {
    coste: Math.round(
      Math.min((m.parte ?? 0) * valorDe(bolsa), (m.maximoPib ?? 0) * pibNominal(economia)),
    ),
    cae: 1 - Math.exp(meses * ritmo * (1 - m.frena)),
    sin: 1 - Math.exp(meses * ritmo),
    falla: m.falla,
    confianza: m.confianza,
    popularidad: m.popularidad,
    meses: m.meses,
  };
}

/** El Gobierno toma una medida en un desplome. `comprar` pone las acciones a nombre del Estado. */
export function frenarDesplome(
  partida: Partida,
  hecho: Acontecimiento,
  medida: MedidaBolsa,
  azar: Azar,
  comprar: (dinero: number) => void,
): boolean {
  const estado = partida.paises[hecho.pais];
  const previsto = preverMedida(partida, hecho.pais, medida);
  if (!previsto || !conDatos(estado)) return false;
  const bolsa = estado.bolsa!;
  const m = MEDIDA[medida];
  const falla = medida !== 'esperar' && azar.probabilidad(m.falla);
  bolsa.caida!.ritmo *= falla ? 1 + (m.agrava ?? 0) : 1 - m.frena;
  if (m.castigo > 0) bolsa.castigo = (bolsa.castigo ?? 0) + m.castigo;
  if (medida !== 'esperar' && medida !== 'comprarAcciones') {
    bolsa.medidas = { ...bolsa.medidas, [medida]: sumarMeses(partida.fecha, m.meses) };
  }
  if (previsto.coste > 0) {
    comprar(previsto.coste);
    hecho.coste += previsto.coste;
  }
  cambiarConfianza(estado.economia, m.confianza);
  cambiarPopularidad(estado, hecho.id, m.popularidad);
  hecho.popularidad += m.popularidad;
  delete bolsa.crisis;
  hecho.emergencia!.cerrada = true;
  hecho.emergencia!.falla = falla;
  return true;
}

/** Lo que elige la IA en un desplome. */
export function medidaDeLaIa(estado: PaisConDatos, azar: Azar): MedidaBolsa {
  const { ia } = config;
  const servicio = servicioDe(estado, 'economia') / 100;
  const pesos = MEDIDAS_BOLSA.map((medida) => {
    const [base, porServicio] = ia[medida] as [number, number];
    const peso = Math.max(0, base + porServicio * servicio);
    return medida === 'comprarAcciones' && estado.mercado?.cerrado ? peso * ia.sinDinero : peso;
  });
  let resto = azar.siguiente() * pesos.reduce((a, b) => a + b, 0);
  return MEDIDAS_BOLSA.find((_, i) => (resto -= pesos[i]!) < 0) ?? 'esperar';
}
