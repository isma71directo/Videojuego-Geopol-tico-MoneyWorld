/**
 * Los bancos, el crédito y el precio de la vivienda (tarea f28-t1; decisiones del jugador,
 * 22/12/2026, GDD 6.1).
 *
 * - Cada país tiene de tres a cinco bancos. Prestan a empresas y familias, dan hipotecas y tienen
 *   dinero en otros países; guardan un capital con el que cubren lo que no les devuelven.
 * - En una recesión, con más paro, con los tipos más altos o si baja la vivienda, les devuelven menos
 *   y pierden capital. Con menos del que quieren tener, prestan menos, y la economía lo nota.
 * - El precio de la vivienda sube con el crédito y la economía, y si ha subido se espera que siga
 *   subiendo: así crecen las burbujas. Cuanto mayor es una burbuja, más probable es que estalle.
 * - El Gobierno regula cuánto capital guardan los bancos y qué parte de una vivienda se financia
 *   (src/sim/regulacion.ts).
 *
 * Los importes van en dólares de 2010, sin la subida de los precios (como los sectores de la
 * economía); para enseñarlos o pagarlos se multiplican por el nivel de precios. Motor puro, sin
 * interfaz; parámetros en src/sim/config/banca.json.
 */
import { creditoDelPais, mesDeLaPublica, type BancaPublica } from './banca-publica';
import config from './config/banca.json';
import ordenes from './config/socio-bancos.json';
import { mesDelCentro, type CentroFinanciero } from './centro-financiero';
import { mesDeLosAcuerdos, type AcuerdoCredito } from './credito-dirigido';
import {
  crecimientoInteranual,
  crecimientoPotencial,
  impulsoEnMes,
  paroCiclico,
  type EconomiaPais,
  type NivelRenta,
} from './economia';
import type { Partida } from './partida';
import type { OrdenBanco, Participacion } from './socio-bancos';
import { bancoDelPais } from './uniones';

/** Un banco. Los importes, en dólares de 2010. */
export interface Banco {
  /** Su número en el país (0 es el mayor de 2010): no cambia aunque otros cierren. */
  id: number;
  /** Lo que ha prestado a empresas y familias, en hipotecas y a otros países. */
  creditos: number;
  hipotecas: number;
  exterior: number;
  /** Su dinero propio: lo que puede perder sin dejar de devolver los depósitos. */
  capital: number;
  /** Parte de lo prestado que no se está pagando (tanto por uno). */
  morosidad: number;
  /** Cuánto arriesga (1 = normal): multiplica los impagos. */
  riesgo: number;
  /** El capital que guarda por encima del exigido (% de lo prestado). */
  colchon: number;
  /** Lo que gana (o pierde) al año, al ritmo de este mes. */
  beneficio: number;
  /** El suceso de su crisis, mientras no se decida qué hacer con él (tarea f28-t2). */
  crisis?: string;
  /** Es del Estado: lo que ha puesto en él (dólares de 2010). */
  publico?: number;
  /** Lo que tiene el Estado de él sin que sea suyo, y lo que le pide si manda en él (ajuste f28-a2). */
  socio?: Participacion;
  orden?: OrdenBanco;
  /** Desde cuándo se le puede pedir otra cosa. */
  desdeOrden?: string;
}

/** Lo que el Gobierno exige a los bancos (%). */
export interface Regulacion {
  /** Capital que hay que guardar por cada 100 prestados. */
  capital: number;
  /** Parte de una vivienda que se puede financiar, como mucho. */
  hipotecas: number;
}

export interface Vivienda {
  /** Precio sin la subida general de los precios (1 = enero de 2010), y el que tendría sin burbuja. */
  precio: number;
  justo: number;
  /** Lo que cambia al año (tanto por uno). */
  ritmo: number;
  /** Si la burbuja ha estallado: los meses que le quedan de caída y lo que cae al año. */
  caida?: { meses: number; ritmo: number };
  /** El precio de cada mes desde que empezó la partida (enero de 2010 = 100). */
  serie: number[];
}

export interface Banca {
  bancos: Banco[];
  regulacion: Regulacion;
  /** El capital que se exige ya: tras subirlo, los bancos tienen un tiempo para reunirlo. */
  exigido: number;
  /** Cómo era en 2010: la regulación y los impagos de un año normal (tanto por uno). */
  de2010: Regulacion & { impagos: number };
  /** En qué países está el dinero que los bancos tienen fuera (partes que suman 1). */
  exposicion: Record<string, number>;
  vivienda: Vivienda;
  /** Lo prestado en el país cada mes (dólares de 2010). */
  serieCredito: number[];
  /** Desde cuándo se puede volver a cambiar la regulación. */
  desde: { capital?: string; hipotecas?: string; publica?: string };
  /** El banco del Estado que presta cuando los demás no lo hacen (tarea f28-t3). */
  publica?: BancaPublica;
  /** Los préstamos acordados con los bancos para un sector (ajuste f28-a1). */
  acuerdos?: AcuerdoCredito[];
  /** Los bancos de fuera que se han instalado aquí (ajuste f28-a3); null si no hay. */
  centro?: CentroFinanciero | null;
  /** Desde cuándo garantiza el Estado todos los ahorros (tarea f28-t2). */
  garantia?: string;
  /** Desde cuándo se puede volver a sacar dinero de cada país. */
  sacado?: Record<string, string>;
}

type PorRenta = Record<NivelRenta, number>;
type PorPais = Record<string, number>;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

export const prestadoEnCasa = (b: Pick<Banco, 'creditos' | 'hipotecas'>): number =>
  b.creditos + b.hipotecas;
/** Todo lo que ha prestado un banco, dentro y fuera. */
export const prestado = (b: Pick<Banco, 'creditos' | 'hipotecas' | 'exterior'>): number =>
  b.creditos + b.hipotecas + b.exterior;
/** Capital por cada 100 prestados. */
export const solvencia = (b: Banco): number =>
  prestado(b) > 0 ? (100 * b.capital) / prestado(b) : 0;
/** Lo que le pide el Estado, si manda en él. */
const ordenDe = (b: Pick<Banco, 'orden'>) => (b.orden ? ordenes.ordenes[b.orden] : null);
/** El capital que quiere tener un banco (% de lo prestado): el exigido y su colchón. */
export const objetivoDe = (
  b: Pick<Banco, 'colchon' | 'orden'>,
  { exigido }: Pick<Banca, 'exigido'>,
): number => exigido + Math.max(0.1, b.colchon + (ordenDe(b)?.colchon ?? 0));

/** Lo que gana (o pierde) un banco al año; recién empezada la partida, lo de un año normal. */
export const beneficioDe = (b: Banco, economia: Pick<EconomiaPais, 'nivelRenta'>): number =>
  b.beneficio ||
  config.negocio.ganancia[economia.nivelRenta] * prestadoEnCasa(b) +
    config.negocio.gananciaExterior * b.exterior;

/** Lo que suman todos los bancos de un país. */
export const sumar = (bancos: readonly Banco[], de: (b: Banco) => number): number =>
  bancos.reduce((t, b) => t + de(b), 0);

export type EstadoBanco = 'solido' | 'justo' | 'debil' | 'apuros';
/** Cómo está un banco, según su capital frente al exigido. */
export function estadoDe(b: Banco, { exigido }: Pick<Banca, 'exigido'>): EstadoBanco {
  const parte = solvencia(b) / exigido;
  const { solido, justo, debil } = config.estado;
  if (parte >= solido) return 'solido';
  if (parte >= justo) return 'justo';
  return parte >= debil ? 'debil' : 'apuros';
}

/** Cuánto de lo que vale la vivienda es burbuja (tanto por uno; negativo, si está barata). */
export const burbujaDe = (v: Pick<Vivienda, 'precio' | 'justo'>): number =>
  Math.log(v.precio / v.justo);

// ── Al empezar ──

/** Lo que hace falta de los datos de 2010 de un país. */
export interface PaisParaBanca {
  datos: Record<string, number | null | undefined>;
  region?: string | null;
}

const VINCULOS = new Map<string, Map<string, number>>(
  Object.entries(config.vinculos).map(([pais, texto]) => [
    pais,
    new Map(
      texto.split(' ').map((par): [string, number] => {
        const [otro, veces] = par.split(':') as [string, string];
        return [otro, Number(veces)];
      }),
    ),
  ]),
);

/** Un país en el que pueden tener dinero los bancos de los demás. */
interface Destino {
  id: string;
  /** Lo que atrae por su tamaño. */
  peso: number;
  region: string | null | undefined;
  /** El banco que emite su moneda. */
  union: string;
}

/** (Se calculan una vez para todos los países: son miles de combinaciones.) */
function destinosDe(
  paises: Readonly<Record<string, PaisParaBanca | undefined>>,
  candidatos: readonly string[],
): Destino[] {
  return candidatos.map((id) => ({
    id,
    peso: Math.pow(paises[id]?.datos.pib ?? 0, config.tamanoDestino),
    region: paises[id]?.region,
    union: bancoDelPais(id, {}),
  }));
}

/** En qué países tienen su dinero los bancos de uno (partes que suman 1). */
function exposicionDe2010(pais: Destino, destinos: readonly Destino[]): Record<string, number> {
  const suyos = VINCULOS.get(pais.id);
  const pesos: [string, number][] = [];
  for (const { id, peso, region, union } of destinos) {
    if (id === pais.id || !peso) continue;
    const misma = pais.region && region === pais.region ? config.mismaRegion : 1;
    const moneda = union === pais.union ? config.mismaUnion : 1;
    pesos.push([id, peso * misma * moneda * (suyos?.get(id) ?? 1)]);
  }
  const mayores = pesos.sort((a, b) => b[1] - a[1]).slice(0, config.destinos);
  const total = mayores.reduce((t, [, peso]) => t + peso, 0);
  return Object.fromEntries(mayores.map(([id, peso]) => [id, peso / total]));
}

/** La banca de un país en 2010, con su economía de ahora (también en una partida ya empezada). */
export function bancaInicial(
  pais: string,
  economia: EconomiaPais,
  datos: PaisParaBanca['datos'],
  exposicion: Record<string, number>,
): Banca {
  const renta = economia.nivelRenta;
  const de = (propios: PorPais, dato: number | null | undefined, porRenta: PorRenta): number =>
    propios[pais] ?? dato ?? porRenta[renta];
  const pib = economia.pib;
  const credito =
    (de(config.creditoDe as PorPais, datos.creditoPrivadoPib, config.credito) / 100) * pib;
  const enHipotecas = de(config.hipotecasDe as PorPais, null, config.hipotecas);
  const exterior =
    (Math.min(
      config.exteriorMaximo,
      de(config.exteriorDe as PorPais, null, config.exterior as PorRenta),
    ) /
      100) *
    pib;
  const [minimo, maximo] = config.capitalLimites as [number, number];
  const capital = entre(
    de(config.capitalDe as PorPais, datos.capitalBancos, config.capital),
    minimo,
    maximo,
  );
  const morosidad =
    Math.min(
      config.morosidadMaxima,
      de(config.morosidadDe as PorPais, datos.morosidadBancos, config.morosidad),
    ) / 100;
  const r = config.regulacion;
  const regulacion: Regulacion = {
    capital: Math.max(r.capital.minimo, Math.round(capital * r.exigencia2010 * 2) / 2),
    hipotecas: (r.hipotecas2010De as PorPais)[pais] ?? r.hipotecas2010[renta],
  };
  const numero = config.numero.find(([desde]) => (datos.pib ?? pib) >= desde!)![1] as 3 | 4 | 5;
  const cuotas = config.cuotas[numero];
  const caracter = config.caracter[numero];
  // (Los pesos de cada carácter, para que entre todos sumen lo del país.)
  const pesoHipotecas = cuotas.reduce(
    (t, cuota, i) => t + cuota * (1 + config.masHipotecasPorRiesgo * (caracter[i]! - 1)),
    0,
  );
  const pesoCapital = cuotas.reduce(
    (t, cuota, i) => t + cuota * (1 - config.menosCapitalPorRiesgo * (caracter[i]! - 1)),
    0,
  );
  const bancos = cuotas.map((cuota, i): Banco => {
    const riesgo = caracter[i]!;
    const suHipoteca = Math.min(
      0.85,
      (enHipotecas * (1 + config.masHipotecasPorRiesgo * (riesgo - 1))) / pesoHipotecas,
    );
    const suyo = {
      creditos: credito * cuota * (1 - suHipoteca),
      hipotecas: credito * cuota * suHipoteca,
      exterior: exterior * cuota,
    };
    const suCapital = (capital * (1 - config.menosCapitalPorRiesgo * (riesgo - 1))) / pesoCapital;
    return {
      id: i,
      ...suyo,
      capital: (suCapital / 100) * prestado(suyo),
      morosidad: morosidad * riesgo,
      riesgo,
      colchon: Math.max(0.3, suCapital - regulacion.capital),
      beneficio: 0,
    };
  });
  const v = config.vivienda;
  const burbuja = (v.burbujaDe as PorPais)[pais] ?? v.burbuja2010[renta];
  return {
    bancos,
    regulacion,
    exigido: regulacion.capital,
    de2010: { ...regulacion, impagos: morosidad * config.negocio.salida },
    exposicion,
    vivienda: {
      precio: 1,
      justo: Math.exp(-burbuja),
      ritmo: (v.ritmoDe as PorPais)[pais] ?? v.porCrecimiento * crecimientoPotencial(economia),
      serie: [100],
    },
    serieCredito: [redondear(credito)],
    desde: {},
  };
}

const redondear = (n: number): number => Number(n.toPrecision(5));

/** Pone los bancos de una partida, nueva o guardada antes de la v0.29.0. */
export function ponerBanca(
  partida: Partida,
  paises: Readonly<Record<string, PaisParaBanca | undefined>>,
): void {
  const candidatos = Object.keys(partida.paises).filter((id) => partida.paises[id]!.economia);
  const destinos = destinosDe(paises, candidatos);
  for (const destino of destinos) {
    const { id } = destino;
    const estado = partida.paises[id]!;
    estado.banca = bancaInicial(
      id,
      estado.economia!,
      paises[id]?.datos ?? {},
      exposicionDe2010(destino, destinos),
    );
    estado.economia!.credito = { oferta: 0, vivienda: 0 };
  }
}

export const faltaBanca = (partida: Partida): boolean =>
  Object.values(partida.paises).some((estado) => estado.economia && !estado.banca);

// ── Cada mes ──

/** Cómo va la economía para los bancos, en puntos. */
interface Clima {
  /** Lo que la economía crece por encima de lo que podría (negativo, por debajo). */
  crecimiento: number;
  paro: number;
  tipos: number;
  prima: number;
}

function climaDe(economia: EconomiaPais): Clima {
  const potencial = crecimientoPotencial(economia);
  // (El primer año, el que arrastra de 2010.)
  const crece =
    crecimientoInteranual(economia) ?? potencial + impulsoEnMes(economia, economia.meses);
  return {
    crecimiento: 100 * (crece - potencial),
    paro: 100 * paroCiclico(economia),
    tipos: economia.monetaria?.efecto ?? 0,
    prima: Math.max(0, economia.primaRiesgo - economia.primaReferencia),
  };
}

/** Lo que cambia la vivienda en un año (tanto por uno), con los meses que haya. */
export function viviendaEnUnAnio(v: Vivienda): number {
  const antes = v.serie.at(-13) ?? v.serie[0]!;
  return v.serie.at(-1)! / antes - 1;
}

/** Cuántas veces los impagos de un año normal hay ahora: en el crédito y en las hipotecas. */
export function impagosDe(
  economia: EconomiaPais,
  banca: Pick<Banca, 'vivienda' | 'regulacion' | 'de2010'>,
): { creditos: number; hipotecas: number } {
  const i = config.impagos;
  const clima = climaDe(economia);
  const baja = 100 * Math.max(0, -viviendaEnUnAnio(banca.vivienda));
  const comun =
    1 +
    i.porParo * Math.max(0, clima.paro) +
    i.porCrecimiento * Math.min(i.maximoCrecimiento, Math.max(0, -clima.crecimiento)) +
    i.porTipos * Math.max(0, clima.tipos) +
    i.porPrima * Math.min(i.maximoPrima, clima.prima);
  // (Quien compró con más dinero prestado deja antes de pagar.)
  const financiada = 1 + i.porFinanciacion * (banca.regulacion.hipotecas - banca.de2010.hipotecas);
  return {
    creditos: Math.min(i.maximo, comun + i.porVivienda2 * baja),
    hipotecas: Math.min(i.maximo, (comun + i.porVivienda * baja) * Math.max(0.5, financiada)),
  };
}

/** Lo que crece al año el crédito de un banco (tanto por uno) por lo que puede y quiere prestar. */
export function ofertaDe(
  b: Banco,
  { regulacion, exigido, de2010 }: Pick<Banca, 'regulacion' | 'exigido' | 'de2010'>,
): { creditos: number; hipotecas: number } {
  const c = config.crecimiento;
  const falta = solvencia(b) - objetivoDe(b, { exigido });
  const comun =
    falta < 0
      ? c.porCapitalQueFalta * Math.max(-c.maximoFalta, falta)
      : c.porCapitalQueSobra * Math.min(c.maximoSobra, falta);
  const exigida = c.porExigencia * (de2010.capital - exigido);
  const financiada = (c.porFinanciacion * (regulacion.hipotecas - de2010.hipotecas)) / 10;
  const pide = ordenDe(b)?.credito ?? 0;
  return {
    creditos: (comun + exigida) / 100 + pide,
    hipotecas: (comun + exigida + financiada) / 100 + pide,
  };
}

/** Un mes de un banco: lo que gana, lo que no le devuelven y lo que presta. */
function mesDelBanco(
  b: Banco,
  banca: Banca,
  economia: EconomiaPais,
  impagos: { creditos: number; hipotecas: number },
  demanda: { creditos: number; hipotecas: number },
): number {
  const n = config.negocio;
  const { de2010, vivienda } = banca;
  const enCasa = prestadoEnCasa(b);
  if (enCasa <= 0) return 0;
  // Lo que deja de pagarse este año, a este ritmo, y lo que se pierde de ello. (Una hipoteca se
  // cobra con la vivienda, que puede valer menos que al comprarla.)
  const riesgo = b.riesgo * (ordenDe(b)?.riesgo ?? 1);
  const dejaCreditos = de2010.impagos * riesgo * impagos.creditos * b.creditos;
  const dejaHipotecas =
    de2010.impagos * riesgo * n.impagosHipotecas * impagos.hipotecas * b.hipotecas;
  const maximo = Math.max(...vivienda.serie.slice(-60), 100 * vivienda.precio) / 100;
  const caida = 1 - vivienda.precio / maximo;
  const pierde =
    n.perdida * dejaCreditos +
    Math.min(0.9, n.perdidaHipotecas + n.perdidaPorCaida * caida) * dejaHipotecas;
  // El margen que cobra cubre los impagos de un año normal, según lo que arriesga.
  const normal =
    de2010.impagos *
    b.riesgo *
    (n.perdida * b.creditos + n.perdidaHipotecas * n.impagosHipotecas * b.hipotecas);
  b.beneficio =
    normal + n.ganancia[economia.nivelRenta] * enCasa + n.gananciaExterior * b.exterior - pierde;
  b.beneficio -= (ordenDe(b)?.margen ?? 0) * enCasa;
  b.capital += b.beneficio / 12;
  b.morosidad = entre(
    b.morosidad + ((dejaCreditos + dejaHipotecas) / enCasa - n.salida * b.morosidad) / 12,
    0,
    0.9,
  );
  // Lo que presta de más o de menos.
  const [minimo, tope] = config.crecimiento.limites as [number, number];
  const oferta = ofertaDe(b, banca);
  const potencial = crecimientoPotencial(economia);
  const crecer = (clave: 'creditos' | 'hipotecas'): number =>
    Math.pow(1 + entre(potencial + oferta[clave] + demanda[clave], minimo, tope), 1 / 12);
  b.creditos *= crecer('creditos');
  b.hipotecas *= crecer('hipotecas');
  b.exterior *= Math.pow(1 + entre(potencial + oferta.creditos, minimo, tope), 1 / 12);
  // El capital que le sobra lo reparte entre sus accionistas. Si le falta y gana dinero, lo consigue
  // vendiendo acciones nuevas; a un banco en apuros o con pérdidas no se las compra nadie.
  const sobra = b.capital - (objetivoDe(b, banca) / 100) * prestado(b);
  if (sobra > 0) {
    b.capital -= n.reparto * sobra;
    // (Lo que le toca al Estado: todo, si el banco es suyo, o su parte.)
    const suyo = n.reparto * sobra * (b.publico === undefined ? (b.socio?.parte ?? 0) : 1);
    if (b.socio) b.socio.cobrado += suyo;
    return suyo;
  }
  // (Las de un banco público no salen a la venta mes a mes: lo vende el Gobierno.)
  if (b.publico === undefined && b.beneficio > 0 && estadoDe(b, banca) !== 'apuros') {
    b.capital += Math.min(-sobra, (n.ampliacion / 12) * prestado(b));
  }
  return 0;
}

/** Un mes del precio de la vivienda. `oferta`, el crédito de más o de menos (tanto por uno). */
function mesDeLaVivienda(
  { vivienda: v, regulacion, de2010 }: Banca,
  economia: EconomiaPais,
  oferta: number,
): void {
  const c = config.vivienda;
  const justo = c.porCrecimiento * crecimientoPotencial(economia);
  const clima = climaDe(economia);
  if (v.caida) {
    v.ritmo = v.caida.ritmo;
    v.caida.meses -= 1;
    if (v.caida.meses <= 0) {
      delete v.caida;
      v.ritmo = 0;
    }
  } else {
    const empuje =
      c.porCredito * oferta +
      (c.porFinanciacion * (regulacion.hipotecas - de2010.hipotecas)) / 10 -
      c.porTipos * clima.tipos -
      c.porParo * Math.max(0, clima.paro) +
      entre((c.porEconomia * clima.crecimiento) / 100, -c.maximoEconomia, c.maximoEconomia) -
      (burbujaDe(v) > 0 ? c.vuelta : c.vueltaBarata) * burbujaDe(v);
    const objetivo = justo + empuje + c.inercia * (v.ritmo - justo);
    v.ritmo += c.ajuste * (objetivo - v.ritmo);
  }
  v.ritmo = entre(v.ritmo, c.ritmo[0]!, c.ritmo[1]!);
  v.precio *= Math.pow(1 + v.ritmo, 1 / 12);
  v.justo *= Math.pow(1 + justo, 1 / 12);
  v.serie.push(Math.round(v.precio * 1000) / 10);
}

/** La probabilidad de que la burbuja de la vivienda estalle en un año (tanto por uno). */
export function riesgoDeEstallido(banca: Banca, economia: EconomiaPais): number {
  const e = config.estallido;
  const { vivienda } = banca;
  const pasa = burbujaDe(vivienda) - e.desde;
  if (vivienda.caida || pasa <= 0) return 0;
  const clima = climaDe(economia);
  const cortan = 100 * Math.max(0, -(economia.credito?.oferta ?? 0));
  const motivos =
    1 +
    e.porTipos * Math.max(0, clima.tipos) +
    e.porParo * Math.max(0, clima.paro) +
    e.porCredito * cortan;
  return Math.min(e.maximo, e.fuerza * Math.pow(pasa, e.exponente) * motivos);
}

/** Un corte repentino del crédito (tanto por uno), que la economía nota enseguida. */
export function cortarCredito(economia: EconomiaPais, parte: number): void {
  const { credito } = economia;
  if (credito) credito.oferta = Math.max(config.efecto.limites[0]!, credito.oferta - parte);
}

/**
 * Un mes de los bancos y la vivienda de un país: también en las previsiones, sin sucesos. Devuelve lo que
 * recibe (o paga) el Estado por sus bancos, en dólares de 2010.
 */
export function mesDeLaBanca(banca: Banca, economia: EconomiaPais, normas = 1): number {
  // (Bajar la exigencia vale desde ya; al subirla, los bancos tienen un tiempo para cumplirla.)
  banca.exigido = Math.min(
    banca.regulacion.capital,
    banca.exigido + config.regulacion.subidaAlAnio / 12,
  );
  const c = config.crecimiento;
  const clima = climaDe(economia);
  const suben = impagosDe(economia, banca);
  // (Con las normas que acuerda una organización, una mala racha se nota menos: Fase 61.)
  const suave = (n: number): number => (n > 1 ? 1 + normas * (n - 1) : n);
  const impagos = { creditos: suave(suben.creditos), hipotecas: suave(suben.hipotecas) };
  const animo =
    (c.porEconomia * entre(clima.crecimiento, -c.maximoEconomia, c.maximoEconomia)) / 100;
  const justo = config.vivienda.porCrecimiento * crecimientoPotencial(economia);
  // (Tras perder mucho crédito, vuelve a haber quien lo pida; si ya se debe mucho, se pide menos.)
  const { serieCredito } = banca;
  const de2010 = serieCredito[0]! / economia.serie[0]!;
  const ahora = creditoDelPais(banca) / economia.pib;
  const vuelta =
    ahora > 0 && de2010 > 0
      ? entre(c.vuelta * Math.log(de2010 / ahora), -c.maximoVuelta, c.maximoVuelta)
      : 0;
  const demanda = {
    creditos: animo + vuelta,
    hipotecas: vuelta + animo / 2 + c.porVivienda * (banca.vivienda.ritmo - justo),
  };
  const { bancos } = banca;
  const total = sumar(bancos, prestadoEnCasa);
  const ofertas = bancos.map((b) => ofertaDe(b, banca));
  const media = (clave: 'creditos' | 'hipotecas'): number => {
    const de = sumar(bancos, (b) => b[clave]);
    return de > 0 ? bancos.reduce((t, b, i) => t + b[clave] * ofertas[i]![clave], 0) / de : 0;
  };
  const oferta =
    total > 0
      ? bancos.reduce(
          (t, b, i) => t + b.creditos * ofertas[i]!.creditos + b.hipotecas * ofertas[i]!.hipotecas,
          0,
        ) / total
      : 0;
  mesDeLaVivienda(banca, economia, media('creditos'));
  const reparten = sumar(bancos, (b) => mesDelBanco(b, banca, economia, impagos, demanda));
  const publica = mesDeLaPublica(banca, economia, oferta, impagos.creditos);
  const acuerdos = mesDeLosAcuerdos(banca, economia, total, impagos.creditos);
  const centro = mesDelCentro(banca, economia);
  banca.serieCredito.push(redondear(creditoDelPais(banca)));
  // Lo que nota la economía, con un poco de retraso.
  const ef = config.efecto;
  const nota = (economia.credito ??= { oferta: 0, vivienda: 0 });
  const [minimo, maximo] = ef.limites as [number, number];
  nota.oferta +=
    ef.retraso * (entre(oferta + publica.oferta + acuerdos.oferta, minimo, maximo) - nota.oferta);
  nota.vivienda += ef.retraso * (banca.vivienda.ritmo - justo - nota.vivienda);
  return reparten + publica.estado + acuerdos.estado + centro;
}
