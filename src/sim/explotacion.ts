/**
 * Quién explota los recursos de un país y qué saca de ello (Fase 51, GDD 6.8): el petróleo, el gas y los minerales.
 *
 * - **Las empresas son del país, de fuera o del Estado,** y el Estado cobra una parte de lo que vale lo que sacan. Si
 *   cobra más, ingresa más hoy, pero las empresas invierten menos y cada año se saca menos.
 * - **Las de fuera sacan más y se llevan parte de lo que ganan;** la del Estado deja más dinero y rinde menos.
 * - **No dejar vender fuera** encarece el mineral en el mundo, enfada a los que compraban y deja sin trabajo a las minas;
 *   con los años, las fábricas que lo usan se hacen en el país.
 * - **Una reserva** cubre un tiempo lo que falta o lo que se encarece.
 *
 * Lo que se decide está en src/sim/decidir-explotacion.ts. Motor puro, sin interfaz; los parámetros, en
 * config/explotacion.json.
 */
import { conCombustibles, loQueVale } from './combustibles';
import { COMBUSTIBLES, type TipoCombustible } from './combustibles-2010';
import contratos from './config/contratos.json';
import config from './config/explotacion.json';
import { rentaPorHabitante } from './infraestructuras';
import type { MercadoDeMinerales } from './mercado-recursos';
import { de2010, type ConRecursos } from './recursos';
import { esMineral, MINERALES, valeEn2010, type Mineral } from './recursos-2010';

export type Explotable = TipoCombustible | Mineral;
export const EXPLOTABLES: readonly Explotable[] = [...COMBUSTIBLES, ...MINERALES];
export const QUIENES = ['pais', 'fuera', 'estado'] as const;
export type Quien = (typeof QUIENES)[number];
export interface Explota {
  quien: Quien;
  /** La parte de lo que vale lo que se saca que cobra el Estado (0 a 1), aparte de los demás impuestos. */
  cobra: number;
  /** Desde cuándo es de quien es, si ha cambiado. */
  desde?: string;
}
export interface Reserva {
  /** Los meses de gasto que se quieren guardar, y lo que hay. */
  meses: number;
  hay: number;
}
export interface Explotacion {
  /** Lo que ha cambiado desde 2010. */
  de?: Partial<Record<Explotable, Explota>>;
  /** Lo que gastan de más las fábricas hechas mientras no se dejaba vender fuera. */
  fabrica?: Partial<Record<Mineral, number>>;
  guarda?: Partial<Record<Mineral, Reserva>>;
  /** Lo que cuesta al año llenar las reservas, o lo que se ingresa al venderlas (dólares de 2010). */
  compras?: number;
  /** Lo que cobra el Estado al año de más (o de menos) que con las reglas de 2010 (dólares de 2010). */
  ingresa?: number;
  /** Lo que se paga a plazos por las empresas que han pasado al Estado. */
  pagos?: { que: Explotable; coste: number; meses: number; quedan: number }[];
  /** Las empresas que se han quitado sin pagar: hasta cuándo dura el conflicto. */
  conflicto?: Partial<Record<Explotable, string>>;
  /** Lo enfadados que están los demás países (0 a 1), y hasta cuándo. */
  enfado?: { parte: number; hasta: string };
}

const N = config.normal;
const F = config.falta;
const G = config.reserva;
const V = config.veto;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const suma = (l: readonly number[]): number => l.reduce((t, n) => t + n, 0);
export const claseDe = (que: Explotable): 'mineral' | 'combustible' =>
  esMineral(que) ? 'mineral' : 'combustible';

// ── De quién son ──

const ESTADO = Object.fromEntries(
  Object.entries(config.estado).map(([que, l]) => [que, new Set(l.split(' '))]),
) as unknown as Record<Explotable, ReadonlySet<string>>;
const PROPIAS = new Set(config.propias.split(' '));

/** Quién lo explotaba en 2010 y lo que cobraba el Estado. */
export function explotaEn2010(estado: ConRecursos, pais: string, que: Explotable): Explota {
  const { base } = estado.recursos;
  const quien: Quien = ESTADO[que].has(pais)
    ? 'estado'
    : PROPIAS.has(pais) || (base.renta ?? rentaPorHabitante(estado)) >= config.rico
      ? 'pais'
      : 'fuera';
  return { quien, cobra: N[claseDe(que)][quien] };
}
export const explotaHoy = (estado: ConRecursos, pais: string, que: Explotable): Explota =>
  estado.recursos.explotacion?.de?.[que] ?? explotaEn2010(estado, pais, que);

/** Lo que cambia al año lo que sacan las empresas por ser de quien son y por lo que cobra el Estado. */
export function animaDe(
  estado: ConRecursos,
  pais: string,
  que: Explotable,
  hoy: Explota = explotaHoy(estado, pais, que),
): number {
  const era = explotaEn2010(estado, pais, que);
  if (hoy.quien === era.quien && hoy.cobra === era.cobra) return 0;
  const normal = N[claseDe(que)][hoy.quien];
  const queda = Math.max(0.05, 1 - hoy.cobra) / (1 - normal);
  const [min, max] = config.limites as [number, number];
  return entre(
    config.sensible * Math.log2(queda) + config.eficacia[hoy.quien] - config.eficacia[era.quien],
    min,
    max,
  );
}

// ── Lo que valen ──

/** Lo que vale lo que se saca al año, al precio de hoy (dólares de 2010). */
export function valorAlAnio(
  estado: ConRecursos,
  que: Explotable,
  mundo: MercadoDeMinerales | undefined,
  precios: Partial<Record<TipoCombustible, number>> = {},
): number {
  if (esMineral(que)) {
    return valeEn2010(que, estado.recursos.minas[que]?.saca ?? 0) * (mundo?.precio[que] ?? 1);
  }
  if (!conCombustibles(estado)) return 0;
  return loQueVale(que, estado.energia.combustibles[que].saca, precios[que] ?? 1);
}
/** Los recursos que un país explota (o podría). */
export function explotablesDe(estado: ConRecursos): Explotable[] {
  return EXPLOTABLES.filter((que) => {
    if (esMineral(que)) return !!estado.recursos.minas[que];
    if (!conCombustibles(estado)) return false;
    const { saca, reservas } = estado.energia.combustibles[que];
    return saca > 0 && reservas > 0;
  });
}
/** Lo que valen las empresas que lo explotan (dólares de hoy). */
export function valenLasEmpresas(
  { economia }: ConRecursos,
  que: Explotable,
  valor: number,
  cobra: number,
): number {
  const { gana, anios } = config.empresa;
  return Math.round(
    valor * economia.nivelPrecios * gana[claseDe(que)] * Math.max(0.1, 1 - cobra) * anios,
  );
}

/** Lo que cobra el Estado al año de más (o de menos) que con las reglas de 2010 (dólares de 2010). */
export function cobraDeMas(
  estado: ConRecursos,
  pais: string,
  que: Explotable,
  valor: number,
  hoy: Explota = explotaHoy(estado, pais, que),
): number {
  const era = explotaEn2010(estado, pais, que);
  // (Si se quitó sin pagar, muchos no quieren comprarlo: se vende más barato.)
  const pierde = estado.recursos.explotacion?.conflicto?.[que] ? config.conflicto.pierde : 0;
  return valor * (hoy.cobra * (1 - pierde) - era.cobra);
}
/** Lo que se llevan del país las empresas de fuera (parte de lo que vale). */
const fugaDe = (que: Explotable, { quien, cobra }: Explota): number =>
  quien === 'fuera' ? config.fuga[claseDe(que)] * (1 - cobra) : 0;
/** Lo que se queda en el país de más que en 2010 (dólares de 2010 al año). */
export function seQueda(
  estado: ConRecursos,
  pais: string,
  que: Explotable,
  valor: number,
  hoy: Explota = explotaHoy(estado, pais, que),
): number {
  return valor * (fugaDe(que, explotaEn2010(estado, pais, que)) - fugaDe(que, hoy));
}

// ── No dejar vender fuera, y las reservas ──

/** Lo que falta en el mundo de un mineral, de lo que se nota (0 a 1). */
export const faltaDe = (mundo: MercadoDeMinerales, que: Mineral): number => mundo.falta?.[que] ?? 0;
/** La parte de lo que gasta un país que cubre este mes su reserva. */
export function cubreLaReserva(
  { recursos: r }: ConRecursos,
  que: Mineral,
  gasta: number,
  mundo: MercadoDeMinerales,
): number {
  const g = r.explotacion?.guarda?.[que];
  if (!g || !(g.hay > 0) || !(gasta > 0)) return 0;
  const salta = mundo.precio[que] > G.sube * mundo.lento[que] || faltaDe(mundo, que) > 0;
  return salta ? Math.min(G.cubre, (12 * g.hay) / gasta) : 0;
}
/** Mueve las reservas un mes: lo que se compra, lo que se saca y lo que cuesta al año (dólares de 2010). */
export function moverReservas(
  estado: ConRecursos,
  gasta: Readonly<Record<Mineral, number>>,
  mundo: MercadoDeMinerales,
): void {
  const x = estado.recursos.explotacion;
  if (!x?.guarda) return;
  let coste = 0;
  for (const [clave, g] of Object.entries(x.guarda)) {
    const que = clave as Mineral;
    const alMes = gasta[que] / 12;
    const cubre = cubreLaReserva(estado, que, gasta[que], mundo);
    const quiere = g.meses * alMes;
    const mueve =
      cubre > 0
        ? -cubre * alMes
        : g.hay < quiere
          ? Math.min(G.llena * alMes, quiere - g.hay)
          : -Math.min(G.vende * alMes, g.hay - quiere);
    // (Con el gasto creciendo, unas décimas no cuentan.)
    g.hay = Number(Math.max(0, g.hay + mueve).toPrecision(6));
    // (Si no se deja vender fuera, dentro no se encarece: no se gana con ello.)
    const precio = estado.recursos.veto?.[que] ? Math.min(1, mundo.precio[que]) : mundo.precio[que];
    coste += precio * (valeEn2010(que, 12 * mueve) + G.tener * valeEn2010(que, g.hay));
    if (g.meses === 0 && g.hay < 0.01 * alMes) delete x.guarda[que];
  }
  if (Object.keys(x.guarda).length === 0) delete x.guarda;
  if (coste) x.compras = Math.round(coste);
  else delete x.compras;
}
/** Mueve un mes las fábricas que gastan aquí lo que antes se vendía fuera. */
export function moverFabricas(estado: ConRecursos): void {
  const { recursos: r } = estado;
  const x = r.explotacion;
  if (!r.veto && !x?.fabrica) return;
  const suyos = de2010(estado).minas;
  for (const que of MINERALES) {
    const vetado = r.veto?.[que];
    const hay = x?.fabrica?.[que] ?? 0;
    if (!vetado && !hay) continue;
    const era = suma((suyos[que] ?? []).map((y) => y[1]));
    const va = vetado
      ? Math.max(hay, Math.min(V.tope * era, hay + (V.fabrica * era) / 12))
      : hay * (1 - V.pierde / 12);
    const suya = (r.explotacion ??= {});
    if (va > 1e-3 * era) (suya.fabrica ??= {})[que] = Number(va.toPrecision(5));
    else if (suya.fabrica) delete suya.fabrica[que];
  }
  if (r.explotacion?.fabrica && Object.keys(r.explotacion.fabrica).length === 0) {
    delete r.explotacion.fabrica;
  }
}

// ── Lo que se nota ──

/** Lo que pesa la industria en un país, frente a lo normal. */
const industrial = ({ economia }: ConRecursos): number =>
  entre(economia.sectores.manufactura.valor / Math.max(1, economia.pib) / F.industria, 0.2, 2);
/** Lo que baja la producción porque falta un mineral (parte), con lo que cubre la reserva. */
export function loQueQuita(
  estado: ConRecursos,
  que: Mineral,
  gasta: number,
  mundo: MercadoDeMinerales,
): number {
  const falta = faltaDe(mundo, que);
  if (!(falta > 0) || !(gasta > 0)) return 0;
  const compra = entre(1 - (estado.recursos.minas[que]?.saca ?? 0) / gasta, 0, 1);
  // (Lo que tapa la reserva y lo que llega por contrato: Fase 57.)
  const porContrato = contratos.efectos.cubre * (estado.comercio?.cubre?.[que] ?? 0);
  const cubre = Math.min(1, cubreLaReserva(estado, que, gasta, mundo) / G.cubre + porContrato);
  return F.pesa[que] * falta * compra * industrial(estado) * (1 - cubre);
}
/** Lo que añaden las fábricas nuevas (dólares de 2010 al año). */
export const loQueAnaden = ({ recursos: r }: ConRecursos): number =>
  suma(
    Object.entries(r.explotacion?.fabrica ?? {}).map(
      ([que, n]) => V.anade * valeEn2010(que as Mineral, n),
    ),
  );
/** Lo que cobra de más el Estado al año por todo ello, sin contar lo que se paga (dólares de 2010). */
export function ingresaDeMas(
  estado: ConRecursos,
  pais: string,
  mundo: MercadoDeMinerales | undefined,
  precios: Partial<Record<TipoCombustible, number>> = {},
): number {
  const x = estado.recursos.explotacion;
  if (!x?.de) return 0;
  return suma(
    (Object.keys(x.de) as Explotable[]).map((que) =>
      cobraDeMas(estado, pais, que, valorAlAnio(estado, que, mundo, precios)),
    ),
  );
}
/** Un dólar de lo que saca un país, en los sectores de siempre: para comparar lo que pesa. */
export const pesaEnElPais = ({ economia }: ConRecursos, valor: number): number =>
  entre(valor / Math.max(1, economia.pib) / config.opinion.pesa, 0, 1);
