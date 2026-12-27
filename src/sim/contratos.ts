/**
 * Los contratos entre dos países para vender un producto (Fase 57): tanto al año, a un precio y durante unos años. El precio puede
 * ser fijo, seguir al del mundo o moverse entre un mínimo y un máximo; la cantidad puede crecer cada año, y los dos pueden acordar
 * no contratar ese producto con nadie más. Cada mes se entrega lo acordado y se nota:
 *
 * - **Quien vende** coloca fuera más de lo que habría vendido y sabe a qué precio. Si el precio del mundo sube, pierde lo que
 *   podría haber cobrado; si vende más de lo que le sobra, sube lo que cuesta en casa.
 * - **Quien compra** paga lo acordado aunque suba, y lo contratado llega aunque falte en el mundo.
 * - **Si no hay bastante,** quien vende lo compra fuera o no lo entrega: paga una multa y pierde fama.
 *
 * Lo que se decide está en decidir-contratos.ts, y los productos, en bienes.ts. Motor puro, sin interfaz; los parámetros, en
 * config/contratos.json.
 */
import {
  enSuMercado,
  esCombustible,
  esMineral,
  loQueHayDe,
  precioDe2010,
  precioDeHoy,
  ramaDe,
  repartoDe,
  type Bien,
  type LoQueHay,
} from './bienes';
import { conCombustibles } from './combustibles';
import { conComercio, loQueExporta, parteDe, type ConComercio } from './comercio';
import config from './config/contratos.json';
import { golpear } from './economia';
import { loQuePoneElEstado, loQueVendenLasObras, type EncargosPais } from './encargos';
import type { Partida } from './partida';
import { loQueRetiene, type Paso } from './rutas';
import { conRamas, sitioDeRama, valoresDeRamas, type Rama } from './ramas';
import { conRecursos } from './recursos';

const E = config.efectos;
const F = config.falla;
const D = config.condiciones;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const redondo = (n: number, c = 5): number => Number(n.toFixed(c));

/** Cómo se fija el precio: siempre el mismo, el del mundo, o el del mundo con un mínimo y un máximo. */
export const TIPOS_DE_PRECIO = ['fijo', 'mercado', 'tope'] as const;
export type TipoDePrecio = (typeof TIPOS_DE_PRECIO)[number];
/** Lo que se pacta además de la cantidad, el precio y los años. */
export interface Condiciones {
  /** Sin decirlo, el precio es fijo. */
  tipo?: Exclude<TipoDePrecio, 'fijo'> | undefined;
  /** Lo que crece la cantidad cada año (tanto por uno). */
  crece?: number | undefined;
  /** Mientras dure, ninguno de los dos contrata ese producto con otros. */
  exclusivo?: true | undefined;
}
/** Cómo se paga (src/sim/pagos-contratos.ts). */
export const FORMAS_DE_PAGO = ['recibirlo', 'adelantado', 'credito', 'trueque'] as const;
export type FormaDePago = (typeof FORMAS_DE_PAGO)[number];
export interface ComoSePaga {
  /** Sin decirlo, al recibirlo. */
  pago?: Exclude<FormaDePago, 'recibirlo'> | undefined;
  /** Si se paga con otro producto, cuál (al proponerlo). */
  aCambio?: Bien | undefined;
}
export interface Contrato extends Condiciones, Pick<ComoSePaga, 'pago'> {
  id: string;
  bien: Bien;
  vende: string;
  compra: string;
  /** Lo que se entrega al año (en su unidad) y lo que se paga por cada una (dólares de 2010). */
  cantidad: number;
  precio: number;
  /** Si el precio sigue al del mundo, lo que se paga de más o de menos que él (tanto por uno). */
  prima?: number;
  /** El día de la firma (hasta entonces no se entrega nada) y el último. */
  firma: string;
  hasta: string;
  /** Si no hay bastante, el Estado lo compra fuera; sin decirlo, no se entrega. */
  siFalta?: 'comprar';
  /** La parte que ha llegado este mes, si no ha llegado todo, y los meses seguidos que lleva así. */
  llega?: number;
  /** El canal o el estrecho en el que se ha quedado parte de lo que iba este mes. */
  retiene?: Paso;
  malos?: number;
  /** Lo que queda por pagar o por entregar (dólares corrientes), y el interés al año. */
  debe?: number;
  interes?: number;
  /** El otro contrato, si se paga con otro producto. */
  pareja?: string;
  /** El precio del mundo cuando se acordó, y la última vez que el otro pidió revisarlo o renovarlo. */
  mundo?: number;
  pidio?: string;
}
/** Lo que se ofrece desde fuera, o la respuesta a lo que se ha propuesto. */
export interface OfertaDeContrato extends Condiciones, ComoSePaga {
  id: string;
  con: string;
  bien: Bien;
  /** Lo que haría el país que la recibe. */
  papel: Papel;
  cantidad: number;
  precio: number;
  anios: number;
  /** Hasta cuándo se puede contestar. */
  hasta: string;
  /** El contrato que cambiaría (para renovarlo o revisarlo), y el concurso al que responde. */
  cambia?: string;
  concurso?: string;
}
export type Papel = 'vende' | 'compra';
/** Lo que guarda cada país de sus contratos (en `comercio`). */
export interface TratosPais {
  /** Lo que se fían de él los demás (0 a 1); sin decirlo, del todo. */
  fama?: number;
  /** Lo que vende de más a cada país por sus contratos (logaritmo). */
  tratos?: Record<string, number>;
  /** Lo que le piden de más a cada sector (parte de lo que hace). */
  pedidos?: Partial<Record<Rama, number>>;
  /** La parte de lo que gasta de cada cosa que llega por contrato. */
  cubre?: Partial<Record<Bien, number>>;
  /** Lo que ganan (o pierden) las empresas con el precio (parte de la producción) y lo que encarece lo que se vende de más. */
  renta?: number;
  aprieta?: number;
  /** Lo que cuestan al Estado las faltas, las multas y las compras, menos lo que cobra (dólares de 2010 al año). */
  cuesta?: number;
  ofertas?: OfertaDeContrato[];
  /** Los concursos que ha convocado, y los de otros países a los que se puede presentar. */
  concursos?: Concurso[];
  ajenos?: ConcursoAjeno[];
  /** Los grandes encargos de otros países (src/sim/encargos.ts). */
  encargos?: EncargosPais;
  /** Lo que otros no quieren, y hasta cuándo no se puede volver a proponer. */
  rechazos?: Record<string, string>;
}

/** Un concurso para vender o comprar un producto: las ofertas llegan el último día. */
export interface Concurso extends Condiciones {
  id: string;
  bien: Bien;
  papel: Papel;
  cantidad: number;
  anios: number;
  hasta: string;
}
/** El de otro país: lo que ha ofrecido el del jugador (dólares de 2010 por unidad), y quién más se presenta. */
export interface ConcursoAjeno extends Concurso {
  con: string;
  rivales: string[];
  precio?: number;
}

type ConContratos = Pick<Partida, 'contratos' | 'fecha'>;
export const contratosDelPais = ({ contratos = [] }: ConContratos, pais: string): Contrato[] =>
  contratos.filter((c) => c.vende === pais || c.compra === pais);
export const enVigor = (c: Contrato, fecha: string): boolean => c.firma <= fecha && c.hasta > fecha;
/** Lo que un país tiene comprometido de un producto (también lo que está por firmar). */
export const comprometido = (
  { contratos = [] }: ConContratos,
  pais: string,
  bien: Bien,
  papel: Papel,
): number =>
  contratos.reduce((n, c) => n + (c.bien === bien && c[papel] === pais ? c.cantidad : 0), 0);
/** Lo que se entrega el último año, y de media, si crece. */
export const alFinal = (cantidad: number, anios: number, crece = 0): number =>
  cantidad * (1 + crece) ** (Math.max(1, anios) - 1);
export const deMedia = (cantidad: number, anios: number, crece = 0): number =>
  crece ? (cantidad * ((1 + crece) ** anios - 1)) / (crece * anios) : cantidad;
/** Lo que se paga hoy por cada unidad: depende de cómo se acordó el precio. */
export function loQuePaga(
  partida: Partida,
  c: Pick<Contrato, 'bien' | 'precio' | 'tipo' | 'prima'>,
  cambia = 0,
): number {
  // (Sin la prima es una propuesta: se paga lo que dice, y si el precio cambia, según el tipo.)
  const hoy = precioDeHoy(partida, c.bien);
  if (!c.tipo) return c.precio;
  const sigue = (1 + cambia) * hoy * (1 + (c.prima ?? c.precio / hoy - 1));
  return c.tipo === 'mercado'
    ? sigue
    : entre(sigue, c.precio * (1 - D.tope), c.precio * (1 + D.tope));
}
/** Lo que se gana al año frente a venderlo (o comprarlo) al precio del mundo, si este cambia (dólares de 2010). */
export const siCambiaElPrecio = (
  partida: Partida,
  c: Pick<Contrato, 'bien' | 'precio' | 'tipo' | 'prima' | 'cantidad'>,
  papel: Papel,
  cambia: number,
): number =>
  (papel === 'vende' ? 1 : -1) *
  c.cantidad *
  (loQuePaga(partida, c, cambia) - (1 + cambia) * precioDeHoy(partida, c.bien));
export const famaDe = ({ comercio }: Pick<ConComercio, 'comercio'>): number => comercio.fama ?? 1;
export function cambiarFama({ comercio }: Pick<ConComercio, 'comercio'>, cambio: number): void {
  const fama = redondo(entre((comercio.fama ?? 1) + cambio, 0, 1), 4);
  if (fama >= 1) delete comercio.fama;
  else comercio.fama = fama;
}

/** Lo que se vende de más gracias a un contrato (dólares de 2010 al año): menos, a quien ya lo compraba. */
export function ventasNuevas(
  partida: Partida,
  {
    bien,
    vende,
    compra,
    cantidad,
    exclusivo,
  }: Pick<Contrato, 'bien' | 'vende' | 'compra' | 'cantidad' | 'exclusivo'>,
): number {
  const estado = partida.paises[vende];
  if (!conComercio(estado)) return 0;
  const vale = cantidad * precioDeHoy(partida, bien);
  const propio = esCombustible(bien) || esMineral(bien);
  const suyo = propio ? { hace: 1 } : repartoDe(vende)[bien];
  const ya =
    estado.economia.pib *
    estado.economia.demanda.exportaciones *
    (parteDe(vende, compra) / 100) *
    loQueExporta(partida, vende, estado)[sitioDeRama(ramaDe(bien))]! *
    suyo.hace;
  const [antes, nuevo] = E.nuevo as [number, number];
  // (Con exclusividad deja de comprárselo a otros.)
  const solo = exclusivo ? D.exclusivo : 1;
  return (
    solo * (propio ? E.propio : 1) * (antes * Math.min(vale, ya) + nuevo * Math.max(0, vale - ya))
  );
}

/** Lo que se paga al año de más (o de menos) que al precio de hoy (dólares de 2010). */
export const frenteAHoy = (
  partida: Partida,
  c: Pick<Contrato, 'bien' | 'cantidad' | 'precio' | 'tipo' | 'prima'>,
): number => c.cantidad * (loQuePaga(partida, c) - precioDeHoy(partida, c.bien));

/** Lo que guarda el Estado de los productos que no tienen su propia reserva (src/sim/almacen.ts). */
const guardadoDelEstado = (
  { comercio }: Pick<ConComercio, 'comercio'>,
  bien: Bien,
): { hay: number } | undefined =>
  (comercio.almacen?.hay as Partial<Record<Bien, { hay: number }>>)?.[bien];
/** Saca de la reserva lo que no llega a hacerse. */
function sacarDeLaReserva(partida: Partida, pais: string, bien: Bien, unidades: number): void {
  const estado = partida.paises[pais];
  if (esCombustible(bien) && conCombustibles(estado)) {
    const c = estado.energia.combustibles[bien];
    c.guarda = redondo(Math.max(0, c.guarda - enSuMercado(bien, unidades)));
  } else if (esMineral(bien) && conRecursos(estado)) {
    const g = estado.recursos.explotacion?.guarda?.[bien];
    if (g) g.hay = redondo(Math.max(0, g.hay - enSuMercado(bien, unidades)));
  } else if (conComercio(estado)) {
    const g = guardadoDelEstado(estado, bien);
    if (g) g.hay = Number(Math.max(0, g.hay - unidades).toPrecision(7));
  }
}

/** Lo que pasa en un país este mes por sus contratos. */
interface Cuenta {
  /** Lo que gana o pierde con el precio, y la parte que es del Estado (dólares de 2010 al año). */
  precio: number;
  estado: number;
  nuevas: Record<string, number>;
  pedidos: Partial<Record<Rama, number>>;
  cubre: Partial<Record<Bien, number>>;
  aprieta: number;
  fama: number;
}
/**
 * Un mes de todos los contratos: lo que se entrega, lo que falta y lo que nota cada país. Devuelve los que empiezan a fallar y
 * los que llevan demasiados meses así.
 */
export function mesDeContratos(partida: Partida): { fallan: Contrato[]; rompen: Contrato[] } {
  const { fecha } = partida;
  const vivos = (partida.contratos ?? []).filter((c) => enVigor(c, fecha));
  const cuentas = new Map<string, Cuenta>();
  const cuentaDe = (pais: string): Cuenta => {
    let c = cuentas.get(pais);
    if (!c) {
      c = { precio: 0, estado: 0, nuevas: {}, pedidos: {}, cubre: {}, aprieta: 0, fama: 0 };
      cuentas.set(pais, c);
    }
    return c;
  };
  const tienen = new Map<string, Map<Bien, LoQueHay>>();
  const hayEn = (pais: string, bien: Bien): LoQueHay | undefined => {
    let suyo = tienen.get(pais);
    if (!suyo) {
      const bienes = vivos.flatMap((c) => (c.vende === pais || c.compra === pais ? [c.bien] : []));
      tienen.set(pais, (suyo = loQueHayDe(partida, pais, [...new Set(bienes)])));
    }
    return suyo.get(bien);
  };
  // Lo que puede entregar cada uno de cada producto.
  const puede = new Map<string, number>();
  for (const { vende, bien } of vivos) {
    const clave = `${vende}-${bien}`;
    if (puede.has(clave)) continue;
    const hay = hayEn(vende, bien);
    const pide = vivos.reduce(
      (n, c) => n + (c.vende === vende && c.bien === bien ? c.cantidad : 0),
      0,
    );
    const { hace = 0, guarda = 0, sobra = 0, gasta = 0 } = hay ?? {};
    // (De la reserva del Estado sale todo lo que no sobra: así no falta en casa.)
    const propio = esCombustible(bien) || esMineral(bien);
    const falta = Math.max(0, pide - (propio ? hace : Math.min(sobra, hace)));
    const saca = Math.min(falta / 12, guarda);
    if (saca > 0) {
      sacarDeLaReserva(partida, vende, bien, saca);
      if (!propio) cuentaDe(vende).estado += 12 * saca * precioDeHoy(partida, bien);
    }
    puede.set(clave, entre((hace + 12 * saca) / Math.max(1e-9, pide), 0, 1));
    // (Si se vende más de lo que sobra, en casa hay menos.)
    const deCasa = Math.min(pide - 12 * saca, hace);
    const deMas = entre((deCasa - sobra) / Math.max(1e-9, gasta), 0, 0.6);
    const { economia } = partida.paises[vende]!;
    if (deMas > 0 && economia) {
      const pesa = (gasta * precioDe2010(bien)) / Math.max(1, economia.pib);
      cuentaDe(vende).aprieta += E.aprieta * deMas * Math.min(0.12, pesa);
    }
  }
  const fallan: Contrato[] = [];
  const rompen: Contrato[] = [];
  for (const c of vivos) {
    const [de, a] = [cuentaDe(c.vende), cuentaDe(c.compra)];
    const llega = puede.get(`${c.vende}-${c.bien}`)!;
    const paga = loQuePaga(partida, c);
    const vale = c.cantidad * paga;
    let entrega = llega;
    // (Lo que se queda parado en un canal o un estrecho llega tarde, sin culpa de nadie.)
    const retiene = loQueRetiene(partida, c);
    const sale = 1 - (retiene?.falta ?? 0);
    if (llega < 0.995) {
      if (!c.malos) fallan.push(c);
      c.llega = redondo(llega, 3);
      c.malos = (c.malos ?? 0) + 1;
      if (c.siFalta === 'comprar') {
        // (Se compra deprisa, y más caro.)
        entrega = 1;
        const caro = (1 + F.recargo) * precioDeHoy(partida, c.bien) - paga;
        de.estado -=
          c.cantidad * (1 - llega) * Math.max(F.recargo * precioDeHoy(partida, c.bien), caro);
      } else {
        de.estado -= F.multa * vale * (1 - llega);
        a.estado += F.multa * vale * (1 - llega);
        de.fama -= F.fama * (1 - llega);
        if (c.malos >= F.aguanta && llega < 0.9) rompen.push(c);
      }
    } else {
      delete c.llega;
      delete c.malos;
    }
    if (retiene) {
      c.llega = redondo(llega * sale, 3);
      c.retiene = retiene.paso;
      entrega *= sale;
    } else delete c.retiene;
    // El precio: lo que gana uno lo pierde el otro.
    const gana = entrega * frenteAHoy(partida, c);
    const delEstado = esCombustible(c.bien) || esMineral(c.bien) ? E.estado : 0;
    de.precio += (1 - delEstado) * gana;
    de.estado += delEstado * gana;
    a.precio -= gana;
    // Lo que se vende de más y lo que piden a su sector.
    const nuevas = sale * llega * ventasNuevas(partida, c);
    de.nuevas[c.compra] = (de.nuevas[c.compra] ?? 0) + nuevas;
    const hay = hayEn(c.vende, c.bien);
    if (hay && !esCombustible(c.bien) && !esMineral(c.bien)) {
      const rama = ramaDe(c.bien);
      const hace = Math.max(1, hay.hace * precioDeHoy(partida, c.bien));
      // (De todo lo que hace el sector, la parte que es de este producto.)
      de.pedidos[rama] =
        (de.pedidos[rama] ?? 0) + (nuevas / hace) * repartoDe(c.vende)[c.bien].hace;
    }
    const gasta = hayEn(c.compra, c.bien)?.gasta ?? 0;
    if (gasta > 0) {
      a.cubre[c.bien] = Math.min(1, (a.cubre[c.bien] ?? 0) + (entrega * c.cantidad) / gasta);
    }
  }
  // Las obras que se hacen en otros países también son ventas, y trabajo para su sector.
  for (const [pais, estado] of Object.entries(partida.paises)) {
    if (!conComercio(estado) || !estado.comercio.encargos?.obras || !conRamas(estado)) continue;
    const cuenta = cuentaDe(pais);
    const valores = valoresDeRamas(pais, estado);
    for (const { a, rama, vale } of loQueVendenLasObras(estado)) {
      cuenta.nuevas[a] = (cuenta.nuevas[a] ?? 0) + vale;
      const hace = Math.max(1, valores[sitioDeRama(rama)]!);
      cuenta.pedidos[rama] = (cuenta.pedidos[rama] ?? 0) + Math.min(0.5, vale / hace);
    }
    cuenta.estado -= loQuePoneElEstado(estado);
  }
  // Lo que se gana (o se pierde) porque los productos del país tienen más fama que en 2010.
  for (const [pais, estado] of Object.entries(partida.paises)) {
    const precio = estado.comercio?.prestigio?.precio;
    if (precio) cuentaDe(pais).precio += precio;
  }
  for (const [pais, estado] of Object.entries(partida.paises)) {
    if (conComercio(estado)) notar(pais, estado, cuentas.get(pais));
  }
  return { fallan, rompen };
}
/** Lo que nota un país: lo que vende, los precios, sus empresas y el Estado. */
function notar(pais: string, estado: ConComercio, cuenta: Cuenta | undefined): void {
  const { comercio: x, economia } = estado;
  if (!cuenta && !x.renta && !x.aprieta && !x.tratos && x.fama === undefined) return;
  const pib = Math.max(1, economia.pib);
  const fuera = pib * economia.demanda.exportaciones;
  const nuevas = Object.entries(cuenta?.nuevas ?? {}).map(([a, n]) => {
    const vende = Math.max(1, (fuera * parteDe(pais, a)) / 100);
    return [a, redondo(Math.log(1 + n / vende))] as const;
  });
  if (nuevas.length) x.tratos = Object.fromEntries(nuevas);
  else delete x.tratos;
  const pedidos = Object.entries(cuenta?.pedidos ?? {}).map(([r, n]) => [r, redondo(n)] as const);
  if (pedidos.length) x.pedidos = Object.fromEntries(pedidos);
  else delete x.pedidos;
  const cubre = Object.entries(cuenta?.cubre ?? {}).map(([b, n]) => [b, redondo(n, 4)] as const);
  if (cubre.length) x.cubre = Object.fromEntries(cubre);
  else delete x.cubre;
  // Las empresas ganan o pierden con el precio.
  const [min, max] = E.limites as [number, number];
  const meta = entre((E.renta * (cuenta?.precio ?? 0)) / pib, min, max);
  const antes = x.renta ?? 0;
  const ahora = Math.round(1e7 * (antes + (meta - antes) / E.meses)) / 1e7;
  if (Math.abs(ahora - antes) > 5e-8) {
    golpear(economia, { capital: 0, productividad: (1 + ahora) / (1 + antes) - 1, trabajo: 0 });
    x.renta = ahora;
  }
  if (!cuenta && Math.abs(x.renta ?? 0) < 2e-6) delete x.renta;
  // Lo que se vende de más encarece lo de casa.
  const aprieta = cuenta?.aprieta ?? 0;
  const cambia = (aprieta - (x.aprieta ?? 0)) / E.meses;
  if (Math.abs(cambia) > 1e-6) {
    economia.preciosPendientes = (economia.preciosPendientes ?? 0) + cambia;
    x.aprieta = redondo((x.aprieta ?? 0) + cambia, 6);
  } else if (!aprieta) delete x.aprieta;
  if (cuenta?.estado) x.cuesta = Math.round(-cuenta.estado);
  else delete x.cuesta;
  if (x.fama !== undefined || cuenta?.fama) cambiarFama(estado, (cuenta?.fama ?? 0) + F.vuelve);
}
/** Lo que ha cambiado el precio del mundo desde que se acordó un contrato (tanto por uno). */
export const desdeQueSeAcordo = (
  partida: Partida,
  { bien, precio, mundo = precio }: Pick<Contrato, 'bien' | 'precio' | 'mundo'>,
): number => precioDeHoy(partida, bien) / Math.max(1e-9, mundo) - 1;
