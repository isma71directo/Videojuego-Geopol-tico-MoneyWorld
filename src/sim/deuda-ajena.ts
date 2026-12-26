/**
 * Comprar deuda de otros países (tarea f32-t3; decisión del jugador, 23/12/2026): con la tesorería se
 * compran bonos ajenos, que dan intereses y, al vencer, devuelven el dinero. Se ganan o se pierden
 * según a qué precio se vendan y lo que valga su moneda, y si el otro país deja de pagar se pierde una
 * parte. Tener mucha deuda de un país permite presionarlo. La IA hace lo mismo con las mismas reglas.
 *
 * Lo que tiene cada Estado está en el país que lo debe (`tenedores.tesoros`, src/sim/tenedores.ts);
 * aquí, lo que pagó y lo que ha cobrado. Motor puro; parámetros en src/sim/config/tenedores.json.
 */
import {
  avisar,
  conDatos,
  ocurrir,
  type Acontecimiento,
  type PaisConDatos,
} from './acontecimientos';
import type { Azar } from './azar';
import config from './config/tenedores.json';
import { anotarDecision } from './decisiones-ia';
import { ratingDe, RATINGS } from './deuda';
import { durezaDe, pibNominal } from './economia';
import { sumarMeses } from './efectos';
import { cambioEntre, juicio } from './inversion';
import { monedaDelPais } from './moneda';
import type { Sistema } from './motor';
import type { Partida } from './partida';
import { totalGastos } from './presupuesto';
import {
  efectoEnQuienPide,
  golpeDeVender,
  responderAlAcreedor,
  type Peticion,
  type RespuestaAcreedor,
} from './quien-presta';
import { abrirEmergencia } from './respuestas';
import { loQueTiene, parteDelPais } from './tenedores';

const c = config.ajena;
const pe = config.pedir;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

/** Lo que un Estado ha pagado por la deuda que tiene de otro, y los intereses que ha cobrado. */
export interface DeudaAjena {
  pagado: number;
  cobrado: number;
}

/** La última petición a un país: hasta cuándo no se le puede pedir nada más y cómo acabó. */
export interface PeticionHecha {
  hasta: string;
  resultado: 'bien' | 'regular' | 'mal';
}

/** Lo que piden al otro país los que tienen su deuda desde el Gobierno (sin comprarle empresas). */
export const PEDIDOS = ['mercado', 'apoyo', 'interes'] as const satisfies readonly Peticion[];
export type Pedido = (typeof PEDIDOS)[number];

/** Lo que vale hoy un dólar de la deuda de un país: menos si el mercado pide más de lo que paga. */
export const precioDe = (estado: PaisConDatos): number => estado.presupuesto.tesoro.precioRecompra;

/** Lo que da hoy, en el país que la tiene, un dólar de la deuda de otro: su precio y su moneda. */
const valeEn = (partida: Partida, pais: string, en: string, otro: PaisConDatos): number =>
  precioDe(otro) * cambioEntre(partida, en, pais);

/** Lo que se espera que pierda al año la moneda de otro país frente a la propia (tanto por uno). */
function perderaSuMoneda(partida: Partida, pais: string, en: string): number {
  if (monedaDelPais(partida, en) === monedaDelPais(partida, pais)) return 0;
  const esperada = (id: string): number => partida.paises[id]?.economia?.inflacionEsperada ?? 0;
  // (Si tiene menos inflación no se cuenta con que suba.)
  return Math.max(0, esperada(en) - esperada(pais));
}

/** La deuda de otro país que tiene el Estado (dólares, lo que devolverán). */
export const tieneDe = (partida: Partida, pais: string, en: string): number =>
  partida.paises[en]?.presupuesto?.tenedores?.tesoros?.[pais] ?? 0;

/** La probabilidad de que un país deje de pagar en un año, según su prima de riesgo (0 a 1). */
export const riesgoDeImpago = (prima: number): number =>
  1 - Math.exp(-prima / 100 / (1 - c.recupera));

/** Lo que se le ofrece a quien compra deuda de un país. */
export interface DeudaEnVenta {
  pais: string;
  /** Lo que rinde al año (tanto por uno), con el precio de hoy, y el precio de cada dólar. */
  rinde: number;
  precio: number;
  /** La probabilidad de impago en un año (0 a 1). */
  riesgo: number;
  /** Lo que se espera que pierda su moneda al año, y lo que queda después de todo (tanto por uno). */
  moneda: number;
  neto: number;
  /** Lo más que se puede gastar en ella (dólares). */
  maximo: number;
  /** La parte de su deuda que ya tiene el país, y la que da cada dólar gastado. */
  parte: number;
  porDolar: number;
}

/** La deuda de un país, vista por otro que la quiere comprar; null si no se vende. */
export function deudaEnVenta(partida: Partida, pais: string, en: string): DeudaEnVenta | null {
  const propio = partida.paises[pais];
  const otro = partida.paises[en];
  if (pais === en || !conDatos(propio) || !conDatos(otro) || !otro.mercado) return null;
  const { presupuesto, mercado } = otro;
  const { tenedores, deuda } = presupuesto;
  if (!tenedores || deuda <= 0 || mercado.programa) return null;
  const precio = valeEn(partida, pais, en, otro);
  const rinde = mercado.tipoMercado / 100;
  const riesgo = riesgoDeImpago(mercado.prima);
  const moneda = perderaSuMoneda(partida, pais, en);
  const maximo = Math.min(
    c.parteTesoreria * Math.max(0, propio.tesoreria),
    c.parteFondos * tenedores.manos.fondos * precio,
  );
  return {
    pais: en,
    rinde,
    precio,
    riesgo,
    moneda,
    neto: rinde - moneda - riesgo * (1 - c.recupera),
    maximo: maximo >= c.minimo ? maximo : 0,
    parte: parteDelPais(presupuesto, pais),
    porDolar: 1 / precio / deuda,
  };
}

/** Compra deuda de otro país por ese dinero. Devuelve si se ha podido. */
export function comprarDeuda(partida: Partida, pais: string, en: string, dinero: number): boolean {
  const venta = deudaEnVenta(partida, pais, en);
  if (!venta?.maximo || !(dinero > 0)) return false;
  const estado = partida.paises[pais]!;
  const otro = partida.paises[en] as PaisConDatos;
  const t = otro.presupuesto.tenedores!;
  const paga = entre(dinero, c.minimo, venta.maximo);
  const nominal = paga / venta.precio;
  estado.tesoreria -= paga;
  t.manos.fondos -= nominal;
  t.tesoros = { ...t.tesoros, [pais]: (t.tesoros?.[pais] ?? 0) + nominal };
  const antes = estado.deudaAjena?.[en];
  estado.deudaAjena = {
    ...estado.deudaAjena,
    [en]: { pagado: (antes?.pagado ?? 0) + paga, cobrado: antes?.cobrado ?? 0 },
  };
  moverPrima(partida, otro, (-c.alComprar * nominal) / otro.presupuesto.deuda);
  const hecho = anotarDecision(partida, pais, 'deudaComprada', {
    fecha: partida.fecha,
    dinero: paga,
    intensidad: 1,
  });
  hecho.para = { pais: en, hecho: '', tipo: hecho.tipo };
  return true;
}

function moverPrima(partida: Partida, otro: PaisConDatos, parte: number): void {
  otro.mercado!.recargo += golpeDeVender(parte, durezaDe(partida.opciones.dificultad));
}

/** Lo que se cobraría por una parte (0 a 1) de la deuda de un país, y lo que se gana o se pierde. */
export function preverVentaDeDeuda(
  partida: Partida,
  pais: string,
  en: string,
  parte: number,
): { recibe: number; gana: number; nominal: number; prima: number; popularidad: number } | null {
  const tiene = tieneDe(partida, pais, en);
  const estado = partida.paises[pais];
  const otro = partida.paises[en];
  if (!(tiene > 0) || !(parte > 0) || !conDatos(estado) || !conDatos(otro)) return null;
  const cuanto = Math.min(1, parte);
  const nominal = tiene * cuanto;
  const recibe = nominal * valeEn(partida, pais, en, otro) * (1 - c.comision);
  const gana = recibe - (estado.deudaAjena?.[en]?.pagado ?? recibe) * cuanto;
  return {
    recibe,
    gana,
    nominal,
    prima: golpeDeVender(nominal / otro.presupuesto.deuda, durezaDe(partida.opciones.dificultad)),
    popularidad: juicio((100 * gana) / pibNominal(estado.economia)),
  };
}

/** Vende una parte (0 a 1) de la deuda que tiene de un país: la compran los fondos. */
export function venderDeudaAjena(
  partida: Partida,
  pais: string,
  en: string,
  parte: number,
): boolean {
  const previsto = preverVentaDeDeuda(partida, pais, en, parte);
  if (!previsto) return false;
  const estado = partida.paises[pais] as PaisConDatos;
  const otro = partida.paises[en] as PaisConDatos;
  const t = otro.presupuesto.tenedores!;
  t.tesoros![pais]! -= previsto.nominal;
  t.manos.fondos += previsto.nominal;
  estado.tesoreria += previsto.recibe;
  moverPrima(partida, otro, previsto.nominal / otro.presupuesto.deuda);
  apuntarMenos(estado, en, Math.min(1, parte));
  const hecho = anotarDecision(partida, pais, 'deudaVendida', {
    fecha: partida.fecha,
    dinero: previsto.recibe,
    popularidad: Math.round(10 * previsto.popularidad) / 10 || 0,
    intensidad: 1,
  });
  // (En lo que se vende, los daños son lo que se pierde; en negativo, lo que se gana.)
  hecho.danos = -Math.round(previsto.gana) || 0;
  hecho.para = { pais: en, hecho: '', tipo: hecho.tipo };
  return true;
}

/** Lo que vale hoy toda la deuda de otro país que tiene el Estado (dólares). */
export function valorDeLaDeuda(partida: Partida, pais: string, en: string): number {
  const otro = partida.paises[en];
  return conDatos(otro) ? tieneDe(partida, pais, en) * valeEn(partida, pais, en, otro) : 0;
}
/** Se perdona toda la deuda que se tiene de otro país: ya no la tiene que devolver. */
export function perdonarDeuda(partida: Partida, pais: string, en: string): void {
  const tiene = tieneDe(partida, pais, en);
  const otro = partida.paises[en];
  if (!(tiene > 0) || !conDatos(otro)) return;
  const t = otro.presupuesto.tenedores!;
  t.tesoros = { ...t.tesoros };
  delete t.tesoros[pais];
  otro.presupuesto.deuda = Math.max(0, otro.presupuesto.deuda - tiene);
  apuntarMenos(partida.paises[pais] as PaisConDatos, en, 1);
}

/** Ya no se tiene una parte (0 a 1) de lo que se pagó; si no queda nada, se borra. */
function apuntarMenos(estado: PaisConDatos, en: string, parte: number): void {
  const suya = estado.deudaAjena?.[en];
  if (!suya) return;
  if (parte >= 0.999) {
    delete estado.deudaAjena![en];
    return;
  }
  suya.pagado *= 1 - parte;
}

// ── Presionar a otro país ──

export type ImpedimentoPedir = 'poca' | 'hacePoco' | 'impago';

/** Lo que falta para poder presionar a un país con su deuda. */
export function impedimentoPedir(
  partida: Partida,
  pais: string,
  a: string,
): ImpedimentoPedir | null {
  const otro = partida.paises[a];
  if (!conDatos(otro) || otro.mercado?.programa) return 'impago';
  if (parteDelPais(otro.presupuesto, pais) < config.presion.desde) return 'poca';
  const desde = partida.paises[pais]?.pedido?.[a]?.hasta;
  return desde && partida.fecha < desde ? 'hacePoco' : null;
}

/** La probabilidad de que acepte (0 a 1): según lo que se tiene de su deuda y cómo está. */
export function probabilidadDeQueAcepte(partida: Partida, pais: string, a: string): number {
  const otro = partida.paises[a];
  if (!conDatos(otro)) return 0;
  return entre(
    pe.base +
      pe.porParte * parteDelPais(otro.presupuesto, pais) +
      pe.porPrima * (otro.mercado?.prima ?? 0),
    pe.limites[0]!,
    pe.limites[1]!,
  );
}

/** Pide algo a un país a cambio de no vender su deuda; responde al momento. */
export function presionarA(
  partida: Partida,
  pais: string,
  a: string,
  pide: Pedido,
  azar: Azar,
): Acontecimiento | null {
  const estado = partida.paises[pais];
  const otro = partida.paises[a];
  if (!conDatos(estado) || !conDatos(otro) || !PEDIDOS.includes(pide)) return null;
  if (impedimentoPedir(partida, pais, a)) return null;
  const acepta = probabilidadDeQueAcepte(partida, pais, a);
  const hecho = ocurrir(partida, {
    tipo: 'presionAcreedor',
    pais: a,
    fecha: partida.fecha,
    lugar: 0,
    intensidad: 3,
  });
  if (!hecho) return null;
  hecho.acreedor = { pais, pide };
  abrirEmergencia(otro, hecho);
  const suerte = azar.siguiente();
  const opcion: RespuestaAcreedor =
    suerte < acepta * pe.entera ? 'ceder' : suerte < acepta ? 'negociar' : 'plantarse';
  const gana = efectoEnQuienPide(partida, hecho, opcion);
  // (Quien pide es el Estado: si le dicen que no, decide él si vende.)
  responderAlAcreedor(partida, hecho, opcion, { ...azar, probabilidad: () => false });
  const resultado = opcion === 'ceder' ? 'bien' : opcion === 'negociar' ? 'regular' : 'mal';
  const bien = resultado !== 'mal';
  estado.pedido = {
    ...estado.pedido,
    [a]: { hasta: sumarMeses(partida.fecha, pe.cada), resultado },
  };
  const nota = anotarDecision(partida, pais, 'presionHecha', {
    fecha: partida.fecha,
    // (Si acepta, lo que gana quien pide ya se lo ha dado `responderAlAcreedor`.)
    popularidad: bien ? 0 : pe.rechazo,
    dinero: bien ? gana.dinero : 0,
    intensidad: 1,
  });
  nota.acreedor = { pais: a, pide };
  nota.resultado = resultado;
  if (bien) {
    nota.pib = gana.economia;
    nota.popularidad = gana.popularidad;
  }
  return nota;
}

// ── Mes a mes ──

/** Cobra los intereses y lo que ha vencido, y da por perdido lo de una quita. */
function cobrar(partida: Partida, pais: string, estado: PaisConDatos): void {
  for (const en of Object.keys(estado.deudaAjena ?? {})) {
    const suya = estado.deudaAjena![en]!;
    const otro = partida.paises[en]?.presupuesto;
    const t = otro?.tenedores;
    if (!otro || !t) continue;
    const cambio = cambioEntre(partida, en, pais);
    const tiene = cambio * (t.tesoros?.[pais] ?? 0);
    const intereses = (tiene * otro.tipoInteres) / 12;
    const vuelve = cambio * (t.devuelto?.[pais] ?? 0);
    const pierde = cambio * (t.perdido?.[pais] ?? 0);
    estado.tesoreria += intereses + vuelve;
    suya.cobrado += intereses;
    if (vuelve > 0) apuntarMenos(estado, en, vuelve / (tiene + vuelve + pierde));
    if (t.devuelto) delete t.devuelto[pais];
    if (t.perdido) delete t.perdido[pais];
    if (pierde > 0) contarPerdida(partida, pais, estado, en, pierde);
    if (tiene < 1) {
      delete t.tesoros?.[pais];
      delete estado.deudaAjena![en];
    }
  }
}

/** Un país ha dejado de pagar parte de lo que se le debe al Estado: se cuenta. */
function contarPerdida(
  partida: Partida,
  pais: string,
  estado: PaisConDatos,
  en: string,
  dinero: number,
): void {
  const popularidad = juicio((-100 * dinero) / pibNominal(estado.economia));
  const hecho = anotarDecision(partida, pais, 'deudaPerdida', {
    fecha: partida.fecha,
    dinero,
    popularidad: Math.round(10 * popularidad) / 10 || 0,
    intensidad: 2,
  });
  hecho.para = { pais: en, hecho: '', tipo: hecho.tipo };
  if (pais === partida.jugador.paisId) avisar(partida, hecho, true);
}

/** Lo que hace la IA cada enero: compra si le sobra dinero y vende la de quien está en apuros. */
function decidirComoIa(partida: Partida, pais: string, estado: PaisConDatos, azar: Azar): void {
  const { ia } = c;
  for (const en of Object.keys(estado.deudaAjena ?? {})) {
    const prima = partida.paises[en]?.mercado?.prima ?? 0;
    const apuros = estado.mercado?.programa || estado.tesoreria < 0;
    if ((prima > ia.primaVender || apuros) && azar.probabilidad(ia.vender)) {
      venderDeudaAjena(partida, pais, en, 1);
    }
  }
  // (Le sobra dinero si tiene más de dos meses de gasto.)
  const sobra = estado.tesoreria - totalGastos(estado.presupuesto) / 6;
  if (sobra <= 0 || estado.mercado?.programa || !azar.probabilidad(ia.comprar)) return;
  const peor = RATINGS.indexOf(ratingDe(ia.primaMaxima));
  const mayores = Object.entries(partida.paises)
    .filter(([id, e]) => id !== pais && conDatos(e) && e.mercado && !e.mercado.programa)
    .filter(([, e]) => RATINGS.indexOf(e.mercado!.rating as (typeof RATINGS)[number]) <= peor)
    .sort(([, x], [, y]) => y.presupuesto!.deuda - x.presupuesto!.deuda)
    .slice(0, ia.paises);
  if (mayores.length > 0) {
    comprarDeuda(partida, pais, azar.elegir(mayores)[0], ia.parte * estado.tesoreria);
  }
}

/** Sistema de la deuda ajena (tarea f32-t3): cada mes, después de quién presta. */
export const sistemaDeudaAjena: Sistema = (pasos, partida, azar) => {
  for (const paso of pasos) {
    if (paso.ritmo !== 'mensual') continue;
    for (const [pais, estado] of Object.entries(partida.paises)) {
      if (!conDatos(estado)) continue;
      cobrar(partida, pais, estado);
      if (pais !== partida.jugador.paisId && paso.fecha.slice(5, 7) === '01') {
        decidirComoIa(partida, pais, estado, azar);
      }
    }
  }
};

/** Lo que se tiene de la deuda de otros países, de más a menos (para la pantalla). */
export interface Posicion {
  pais: string;
  /** Lo que vale hoy y lo que se pagó (dólares). */
  valor: number;
  pagado: number;
  /** Los intereses de un año, y los que se han cobrado. */
  alAnio: number;
  cobrado: number;
  /** La parte de su deuda que se tiene, con la de los bancos y ahorradores del país. */
  parte: number;
}

export function carteraDeDeuda(partida: Partida, pais: string): Posicion[] {
  const { deudaAjena } = partida.paises[pais] ?? {};
  return Object.entries(deudaAjena ?? {})
    .flatMap(([en, { pagado, cobrado }]): Posicion[] => {
      const otro = partida.paises[en];
      if (!conDatos(otro)) return [];
      const tiene = tieneDe(partida, pais, en);
      return [
        {
          pais: en,
          valor: tiene * valeEn(partida, pais, en, otro),
          pagado,
          alAnio: tiene * cambioEntre(partida, en, pais) * otro.presupuesto.tipoInteres,
          cobrado,
          parte: parteDelPais(otro.presupuesto, pais),
        },
      ];
    })
    .sort((a, b) => b.valor - a.valor);
}

/** Los países a los que se puede presionar (o casi): de quien más deuda se tiene a quien menos. */
export function paisesQueDeben(partida: Partida, pais: string, cuantos = 6): string[] {
  return Object.entries(partida.paises)
    .filter(([id, e]) => id !== pais && conDatos(e))
    .map(([id, e]): [string, number] => [
      id,
      loQueTiene(e.presupuesto!.tenedores, pais) > 0 ? parteDelPais(e.presupuesto!, pais) : 0,
    ])
    .filter(([, parte]) => parte >= config.presion.desde)
    .sort((x, y) => {
      // (Los que más deben en dinero, primero.)
      const debe = ([id, parte]: [string, number]): number =>
        parte * partida.paises[id]!.presupuesto!.deuda;
      return debe(y) - debe(x);
    })
    .slice(0, cuantos)
    .map(([id]) => id);
}
