/**
 * Lo que se vende y se compra entre países (Fase 57): 59 productos, cada uno en su medida (barriles, toneladas, coches…). De
 * cada uno se sabe lo que hace un país, lo que gasta, lo que le sobra, lo que tiene guardado y lo que se prevé que haga.
 *
 * El petróleo, el gas y los minerales salen de sus propios mercados; los demás, de lo que produce cada sector y de a qué se
 * dedica cada país dentro de él (el café de Brasil, el vino de Francia). Motor puro, sin interfaz; los parámetros, en
 * config/productos.json.
 */
import { conCombustibles, enDolares } from './combustibles';
import { COMBUSTIBLES, type TipoCombustible } from './combustibles-2010';
import { conComercio, loQueExporta, loQueLeFalta } from './comercio';
import combustibles from './config/combustibles.json';
import comercio from './config/comercio.json';
import config from './config/contratos.json';
import productos from './config/productos.json';
import recursos from './config/recursos.json';
import { enMarcha } from './industria';
import { empujeDe, loQueGasta } from './mercado-recursos';
import type { EstadoPais, Partida } from './partida';
import { conRamas, RAMAS, sitioDeRama, valoresDeRamas, type Rama } from './ramas';
import { conRecursos } from './recursos';
import { MINERALES, valeEn2010, type Mineral } from './recursos-2010';
import type { MercadoMundial } from './mercado-mundial';

export type BienDeSector = keyof typeof productos.bienes;
export type Bien = TipoCombustible | Mineral | BienDeSector;
interface FichaBien {
  rama: Rama;
  unidad: string;
  precio: number;
  /** Qué parte del sector es. */
  parte: number;
  bruto: number;
  pesa: number;
  /** De qué grupo es, en la pantalla del mercado. */
  grupo: string;
  /** Lo que cambia su precio cada mes por su cuenta. */
  baila: number;
  /** A qué se dedica más cada país dentro de su sector («BRA5 VNM8»), y los que no salen. */
  fuertes: string;
  resto: number;
}
const FICHA = productos.bienes as Readonly<Record<BienDeSector, FichaBien>>;
export const BIENES_DE_SECTOR = Object.keys(FICHA) as BienDeSector[];
export const BIENES: readonly Bien[] = [...COMBUSTIBLES, ...MINERALES, ...BIENES_DE_SECTOR];

type ConMundo = Pick<Partida, 'paises' | 'ramas' | 'minerales' | 'combustibles' | 'mercado'>;
const suma = (l: readonly number[]): number => l.reduce((t, n) => t + n, 0);

export const esCombustible = (bien: Bien): bien is TipoCombustible =>
  (COMBUSTIBLES as readonly string[]).includes(bien);
export const esMineral = (bien: Bien): bien is Mineral =>
  (MINERALES as readonly string[]).includes(bien);
/** El sector que lo hace. */
export const ramaDe = (bien: Bien): Rama =>
  esCombustible(bien) ? 'petroleoGas' : esMineral(bien) ? 'mineria' : FICHA[bien].rama;
export const GRUPOS_DE_BIENES = [
  'energia',
  'minerales',
  'campo',
  'materiales',
  'industria',
  'tecnologia',
  'transporte',
  'servicios',
] as const;
export type GrupoDeBienes = (typeof GRUPOS_DE_BIENES)[number];
export const grupoDe = (bien: Bien): GrupoDeBienes =>
  esCombustible(bien)
    ? 'energia'
    : esMineral(bien)
      ? 'minerales'
      : (FICHA[bien].grupo as GrupoDeBienes);
export const loQueBaila = (bien: BienDeSector): number => FICHA[bien].baila;

// ── A qué se dedica cada país ──

/** De cada producto, cuánto más (o menos) que los demás se dedica a él cada país dentro de su sector. */
const FUERTES = Object.fromEntries(
  BIENES_DE_SECTOR.map((bien) => [
    bien,
    new Map(
      [...FICHA[bien].fuertes.matchAll(/([A-Z]{3})([\d.]+)/g)].map(([, id, n]) => [id!, Number(n)]),
    ),
  ]),
) as unknown as Record<BienDeSector, ReadonlyMap<string, number>>;
const DEL_SECTOR = new Map<Rama, BienDeSector[]>();
for (const bien of BIENES_DE_SECTOR) {
  DEL_SECTOR.set(FICHA[bien].rama, [...(DEL_SECTOR.get(FICHA[bien].rama) ?? []), bien]);
}
/** Por debajo de esto, no lo hace. */
const NO_LO_HACE = 0.05;
interface Reparto {
  /** La parte de lo que hace y vende su sector que es de este producto, y la de lo que compra. */
  hace: number;
  compra: number;
}
const repartos = new Map<string, Readonly<Record<BienDeSector, Reparto>>>();
/** De qué se componen los sectores de un país: siempre lo mismo para el mismo país. */
export function repartoDe(pais: string): Readonly<Record<BienDeSector, Reparto>> {
  let suyo = repartos.get(pais);
  if (suyo) return suyo;
  const nuevo = {} as Record<BienDeSector, Reparto>;
  for (const bienes of DEL_SECTOR.values()) {
    const pesan = bienes.map((bien) => {
      const { parte, resto } = FICHA[bien];
      const dedica = FUERTES[bien].get(pais) ?? resto;
      return {
        bien,
        hace: dedica < NO_LO_HACE ? 0 : parte * dedica,
        // (Quien más hace de algo compra menos de fuera.)
        compra: parte * Math.min(1.25, Math.max(0.2, Math.max(0.05, dedica) ** -0.8)),
      };
    });
    const otros = Math.max(0, 1 - suma(bienes.map((bien) => FICHA[bien].parte)));
    const [hacen, compran] = [suma(pesan.map((p) => p.hace)), suma(pesan.map((p) => p.compra))];
    for (const { bien, hace, compra } of pesan) {
      nuevo[bien] = {
        hace: hace / Math.max(1e-9, hacen + otros),
        compra: compra / Math.max(1e-9, compran + otros),
      };
    }
  }
  repartos.set(pais, (suyo = nuevo));
  return suyo;
}

/** En qué se cuenta. */
export const unidadDe = (bien: Bien): string =>
  bien === 'petroleo'
    ? 'barriles'
    : bien === 'gas'
      ? 'milesM3'
      : esMineral(bien)
        ? 'toneladas'
        : FICHA[bien].unidad;
/** Lo que cuesta llevarlo lejos (0, nada). */
export const pesaDe = (bien: Bien): number =>
  esCombustible(bien)
    ? config.pesan[bien]
    : esMineral(bien)
      ? config.pesan.mineral
      : FICHA[bien].pesa;

/** Las unidades que hay en un TWh de un combustible, o en la medida de un mineral. */
const porTWh = (que: TipoCombustible): number => 1e6 / combustibles.tipos[que].unidad;
const porMedida = (que: Mineral): number =>
  (config.medida as Record<string, number>)[recursos.minerales[que].unidad]!;
/** De la unidad de un contrato a la de su mercado (TWh, o la medida del mineral). */
export const enSuMercado = (bien: TipoCombustible | Mineral, unidades: number): number =>
  unidades / (esCombustible(bien) ? porTWh(bien) : porMedida(bien));

/** Lo que vale una unidad en 2010 y hoy (dólares de 2010). */
export const precioDe2010 = (bien: Bien): number =>
  esCombustible(bien)
    ? enDolares(bien, 1)
    : esMineral(bien)
      ? valeEn2010(bien, 1) / porMedida(bien)
      : FICHA[bien].precio;
/** Cuánto ha cambiado su precio en el mundo desde 2010 (1, igual). */
export const cambioDelPrecio = (partida: ConMundo, bien: Bien): number =>
  esCombustible(bien)
    ? (partida.combustibles?.precio[bien] ?? 1)
    : esMineral(bien)
      ? (partida.minerales?.precio[bien] ?? 1)
      : (partida.ramas?.precio[sitioDeRama(FICHA[bien].rama)] ?? 1) *
        (partida.mercado?.precio[bien] ?? 1);
export const precioDeHoy = (partida: ConMundo, bien: Bien): number =>
  precioDe2010(bien) * cambioDelPrecio(partida, bien);
/** Si sube (más de 0) o baja: el precio de hoy frente al de los últimos meses (logaritmo). */
export function tendenciaDe(partida: ConMundo, bien: Bien): number {
  const lento = esCombustible(bien)
    ? partida.combustibles?.lento[bien]
    : esMineral(bien)
      ? partida.minerales?.lento[bien]
      : partida.mercado?.lento[bien];
  return lento ? Math.log(cambioDelPrecio(partida, bien) / lento) : 0;
}
/** Lo que falta en el mundo (0 a 1). */
export const faltaEnElMundo = (partida: ConMundo, bien: Bien): number =>
  esMineral(bien)
    ? (partida.minerales?.falta?.[bien] ?? 0)
    : esCombustible(bien)
      ? 0
      : (partida.ramas?.falta[sitioDeRama(FICHA[bien].rama)] ?? 0);

// ── Lo que tiene cada país ──

/** Lo que una cosecha buena o mala cambia lo que hace un país de un producto (tanto por uno). */
export const loQueCambiaLaCosecha = (
  { golpes }: Pick<MercadoMundial, 'golpes'>,
  pais: string,
  bien: Bien,
): number =>
  Math.max(
    -0.7,
    golpes.reduce((n, g) => n + (g.pais === pais && g.bien === bien ? g.parte : 0), 0),
  );

/** Lo que un país tiene de un producto (en su unidad y al año, salvo lo guardado). */
export interface LoQueHay {
  hace: number;
  gasta: number;
  /** Lo que vende fuera de lo que hace, y lo que compra fuera de lo que gasta. */
  sobra: number;
  compra: number;
  guarda: number;
}
const NADA: LoQueHay = { hace: 0, gasta: 0, sobra: 0, compra: 0, guarda: 0 };
/** De todo lo que se compra en el mundo, la parte de cada sector. */
const mezclas = new WeakMap<readonly number[], number[]>();
function mezclaDelMundo(base: readonly number[]): number[] {
  let mezcla = mezclas.get(base);
  if (!mezcla) {
    const sale = comercio.sale as Readonly<Record<Rama, number>>;
    const pesan = RAMAS.map((rama, i) => sale[rama] * (base[i] ?? 0));
    const total = Math.max(1e-9, suma(pesan));
    mezclas.set(base, (mezcla = pesan.map((n) => n / total)));
  }
  return mezcla;
}
/** Lo que produce, vende y compra fuera un país de cada sector (dólares de 2010). */
interface DeSectores {
  valores: readonly number[];
  vende: readonly number[];
  compra: readonly number[];
}
function sectoresDe(partida: ConMundo, pais: string, estado: EstadoPais): DeSectores | null {
  if (!conRamas(estado)) return null;
  const { economia } = estado;
  const fuera = economia.pib * economia.demanda.exportaciones;
  const dentro = economia.pib * economia.demanda.importaciones;
  const falta = loQueLeFalta(partida, pais, estado);
  const mezcla = mezclaDelMundo(partida.ramas?.base ?? RAMAS.map(() => 1));
  const pide = mezcla.map((n, i) => n * falta[i]!);
  const total = Math.max(1e-9, suma(pide));
  return {
    valores: valoresDeRamas(pais, estado),
    vende: loQueExporta(partida, pais, estado).map((n) => n * fuera),
    compra: pide.map((n) => (n / total) * dentro),
  };
}
/** Cuánto más que la cosecha cambia lo que se vende fuera: primero se guarda para el país. */
const SE_NOTA_FUERA = 1.5;
/** Lo que tiene un país de cada producto. Mirar varios a la vez cuesta casi lo mismo que mirar uno. */
export function loQueHayDe(
  partida: ConMundo,
  pais: string,
  bienes: readonly Bien[] = BIENES,
): Map<Bien, LoQueHay> {
  const estado = partida.paises[pais];
  const hay = new Map<Bien, LoQueHay>();
  if (!conComercio(estado)) return hay;
  const suyos = bienes.some((b) => !esCombustible(b) && !esMineral(b))
    ? sectoresDe(partida, pais, estado)
    : null;
  const reparto = repartoDe(pais);
  for (const bien of bienes) {
    if (esCombustible(bien)) {
      if (!conCombustibles(estado)) continue;
      const { saca, gasta, guarda } = estado.energia.combustibles[bien];
      hay.set(bien, conSaldo(saca, gasta, guarda, porTWh(bien)));
    } else if (esMineral(bien)) {
      if (!conRecursos(estado) || !partida.minerales) continue;
      const saca = estado.recursos.minas[bien]?.saca ?? 0;
      const gasta = loQueGasta(estado, pais, bien, partida.minerales);
      const guarda = estado.recursos.explotacion?.guarda?.[bien]?.hay ?? 0;
      hay.set(bien, conSaldo(saca, gasta, guarda, porMedida(bien)));
    } else if (suyos) {
      const { rama, bruto, precio } = FICHA[bien];
      const parte = reparto[bien];
      const i = sitioDeRama(rama);
      // (Una mala cosecha deja menos: se vende menos fuera, y también se gasta menos dentro.)
      const cosecha = 1 + (partida.mercado ? loQueCambiaLaCosecha(partida.mercado, pais, bien) : 0);
      const normal = (suyos.vende[i]! * parte.hace) / precio;
      const compra = (suyos.compra[i]! * parte.compra) / precio;
      const haria = Math.max((suyos.valores[i]! * bruto * parte.hace) / precio, 1.15 * normal);
      const hace = haria * cosecha;
      const cambia = Math.min(
        Math.abs(hace - haria),
        SE_NOTA_FUERA * normal * Math.abs(cosecha - 1),
      );
      // (Y lo que no se deja vender fuera se queda en casa: src/sim/limites.ts.)
      const corta = estado.comercio.limites?.[bien]?.corta ?? 0;
      // (Con más fama que en 2010 se vende más fuera: src/sim/marcas.ts.)
      const fama = 1 + (estado.comercio.marcas?.[bien]?.vende ?? 0);
      const sobra = Math.max(0, normal + Math.sign(cosecha - 1) * cambia) * (1 - corta) * fama;
      // (Lo que tiene guardado el Estado: src/sim/almacen.ts.)
      const reserva = estado.comercio.almacen?.hay as Partial<Record<Bien, { hay: number }>>;
      const guarda = reserva?.[bien]?.hay ?? 0;
      hay.set(bien, { hace, gasta: hace - sobra + compra, sobra, compra, guarda });
    }
  }
  return hay;
}
const conSaldo = (saca: number, gasta: number, guarda: number, veces: number): LoQueHay => ({
  hace: saca * veces,
  gasta: gasta * veces,
  sobra: Math.max(0, saca - gasta) * veces,
  compra: Math.max(0, gasta - saca) * veces,
  guarda: guarda * veces,
});
export const loQueHay = (partida: ConMundo, pais: string, bien: Bien): LoQueHay =>
  loQueHayDe(partida, pais, [bien]).get(bien) ?? NADA;

/** Lo que se prevé que haga de más al año, de media durante esos años: los planes en marcha y lo que crecen las minas y los pozos. */
export function loQueSePreve(
  partida: ConMundo,
  pais: string,
  bien: Bien,
  anios: number,
  { hace } = loQueHay(partida, pais, bien),
): number {
  const estado = partida.paises[pais];
  if (!estado || !(anios > 0)) return 0;
  if (esCombustible(bien)) {
    if (!conCombustibles(estado)) return 0;
    const c = estado.energia.combustibles[bien];
    // (Lo que se podría sacar y no se saca, y lo que crece por lo que mandan el Gobierno y las empresas.)
    const parado = Math.max(0, (c.puede ?? c.saca) - c.saca) * porTWh(bien);
    const crece = Math.max(0, c.anima ?? 0) + (c.ritmo === 1 ? 0.03 : 0) + (c.busca ? 0.02 : 0);
    return parado + hace * crece * (anios / 2);
  }
  if (esMineral(bien)) {
    if (!conRecursos(estado)) return 0;
    const crece = Math.max(0, empujeDe(estado, pais, partida.minerales).crece?.[bien] ?? 0);
    return hace * (crece * (anios / 2));
  }
  if (!conRamas(estado)) return 0;
  const suyos = enMarcha(estado).filter(
    (p) => p.rama === FICHA[bien].rama && p.clase !== 'reconvierte',
  );
  const ya = 1 + (estado.ramas.mejoras?.[FICHA[bien].rama]?.sube ?? 0);
  // (Solo cuenta a partir de que el plan acaba, y puede salir peor de lo previsto.)
  return suma(suyos.map((p) => (hace * 0.7 * Math.max(0, p.meta - p.lleva)) / ya));
}
