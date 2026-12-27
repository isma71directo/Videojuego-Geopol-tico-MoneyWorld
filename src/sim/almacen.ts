/**
 * Las reservas de productos del Estado (segunda mejora del comercio): se compra un producto en el mercado mundial, se guarda y,
 * después, se vende fuera, se saca al país o se usa para cumplir un contrato.
 *
 * - **Guardar cuesta:** cada mes se paga el almacén y se estropea una parte. Si el precio no sube, se pierde dinero.
 * - **Comprar mucho encarece** el producto en todo el mundo; vender mucho lo abarata.
 * - **Sacarlo al país** frena los precios mientras dura y cubre lo que falta. Gusta si está caro; si no, molesta a quienes lo producen.
 * - **Órdenes:** comprar si baja de un precio, o vender si sube de otro, sin tener que estar pendiente.
 *
 * El petróleo, el gas y los minerales tienen sus propias reservas (combustibles.ts y explotacion.ts). Los demás países también
 * compran y venden con las mismas reglas. Motor puro, sin interfaz; los parámetros, en config/almacen.json.
 */
import type { Acontecimiento } from './acontecimientos';
import type { Azar } from './azar';
import { loQueHay, precioDe2010, precioDeHoy, type Bien, type BienDeSector } from './bienes';
import { conComercio, type ConComercio } from './comercio';
import config from './config/almacen.json';
import mercado from './config/mercado-mundial.json';
import { anotar } from './decidir-contratos';
import { sumarMeses } from './efectos';
import { cambiaEn, mercadoDe } from './mercado-mundial';
import type { Sistema } from './motor';
import type { Partida } from './partida';

const { limites: L, precio: P, suelta: U, gusto: G, ia: A } = config;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const redondo = (n: number, c = 4): number => Number(n.toFixed(c));
const cifras = (n: number, c = 7): number => Number(n.toPrecision(c));

export type BienGuardable = keyof typeof config.productos & BienDeSector;
export const BIENES_QUE_SE_GUARDAN = Object.keys(config.productos) as BienGuardable[];
export const seGuarda = (bien: Bien): bien is BienGuardable =>
  (BIENES_QUE_SE_GUARDAN as readonly string[]).includes(bien);
/** Lo que se estropea al mes y lo que cuesta guardarlo al año (parte de su precio). */
export const loQueCuestaGuardar = (bien: BienGuardable): { pierde: number; cuesta: number } => {
  const [pierde, cuesta] = config.productos[bien] as [number, number];
  return { pierde, cuesta };
};
const COME: readonly string[] = mercado.nota.come;
export const seCome = (bien: BienGuardable): boolean => COME.includes(bien) || bien === 'alimentos';

export interface Guardado {
  /** Lo que hay (en su unidad) y lo que se pagó de media por cada una (dólares de 2010). */
  hay: number;
  pagado: number;
}
/** Lo que se está sacando al país: cada mes, hasta cuándo y la parte de lo que gasta que cubre (0 a 1). */
export interface Suelta {
  alMes: number;
  hasta: string;
  cubre: number;
}
export type QueReserva = 'compra' | 'vende';
/** Comprar si el precio baja de uno, o vender si sube de otro. */
export interface OrdenDeReserva {
  bien: BienGuardable;
  que: QueReserva;
  precio: number;
  cantidad: number;
}
/** Lo que guarda un país (en `comercio`). */
export interface Almacen {
  hay: Partial<Record<BienGuardable, Guardado>>;
  suelta?: Partial<Record<BienGuardable, Suelta>>;
  ordenes?: OrdenDeReserva[];
  /** Lo que bajan los precios de casa por lo que se saca (tanto por uno). */
  alivia?: number;
  /** Lo que se ha ganado o perdido al vender, sin contar el almacén, y lo pagado por él (dólares corrientes). */
  gana?: number;
  gasto?: number;
  /** Cuándo gustó por última vez que se sacara cada producto. */
  gusto?: Partial<Record<BienGuardable, string>>;
}
const almacenDe = (estado: ConComercio): Almacen => (estado.comercio.almacen ??= { hay: {} });
export const guardadoDe = (
  estado: Pick<ConComercio, 'comercio'> | undefined,
  bien: Bien,
): Guardado | undefined => estado?.comercio.almacen?.hay[bien as BienGuardable];

// ── Caro o barato ──

/** El precio de hoy frente al que tendría por lo que cuesta producirlo (tanto por uno): por debajo de 0, está barato. */
export const frenteALoNormal = (partida: Partida, bien: BienGuardable): number =>
  (partida.mercado?.precio[bien] ?? 1) - 1;

// ── Lo que se prevé ──

export interface PrevisionReserva {
  no: 'imposible' | 'dinero' | 'lleno' | 'vacio' | 'poco' | 'mucho' | null;
  /** Lo más que se puede mover ahora, y por qué no más. */
  maximo: number;
  tope: 'cabe' | 'mercado' | 'dinero' | 'hay';
  /** Lo que se paga o se cobra por unidad (dólares de 2010) y en total (dólares corrientes). */
  precio: number;
  dinero: number;
  /** Lo que cambia el precio del mundo (tanto por uno). */
  mundo: number;
  /** Lo que habría después, para cuántos meses de lo que gasta el país, y lo que costaría guardarlo al mes (dólares corrientes). */
  queda: number;
  meses: number;
  alMes: number;
  /** Lo que se estropea en un año (tanto por uno) y lo que tendría que subir el precio en un año para no perder. */
  pierde: number;
  empata: number;
  /** Al vender o sacar: lo que se gana (o se pierde) frente a lo que se pagó (dólares corrientes). */
  gana: number;
  /** Al sacarlo: lo que bajan los precios, la parte de lo que gasta el país y la popularidad. */
  precios: number;
  cubre: number;
  gusto: number;
}
export interface PideReserva {
  bien: BienGuardable;
  que: QueReserva | 'suelta';
  cantidad: number;
  /** Al sacarlo, en cuántos meses. */
  meses?: number;
}
export const MESES_DE_SUELTA: readonly number[] = U.meses;

/** Lo que cabe de un producto en un país. */
export function loQueCabeGuardar(partida: Partida, pais: string, bien: BienGuardable): number {
  const { gasta } = loQueHay(partida, pais, bien);
  return Math.max((gasta * L.meses) / 12, L.minimo / precioDe2010(bien));
}
export function preverReserva(
  partida: Partida,
  pais: string,
  { bien, que, cantidad, meses = U.meses[1]! }: PideReserva,
): PrevisionReserva {
  const estado = partida.paises[pais];
  const nada: PrevisionReserva = {
    ...{ no: 'imposible', maximo: 0, tope: 'cabe', precio: 0, dinero: 0, mundo: 0, queda: 0 },
    ...{ meses: 0, alMes: 0, pierde: 0, empata: 0, gana: 0, precios: 0, cubre: 0, gusto: 0 },
  };
  if (!conComercio(estado) || !seGuarda(bien) || !partida.mercado) return nada;
  const { economia, tesoreria } = estado;
  const nivel = economia.nivelPrecios;
  const tiene = guardadoDe(estado, bien);
  const hay = tiene?.hay ?? 0;
  const { gasta } = loQueHay(partida, pais, bien);
  const hoy = precioDeHoy(partida, bien);
  const total = Math.max(1e-9, mercadoDe(partida, bien).total);
  const { pierde, cuesta } = loQueCuestaGuardar(bien);
  const signo = que === 'compra' ? 1 : -1;
  const delMercado = L.deUnaVez * total;
  let maximo = hay;
  let tope = 'hay' as PrevisionReserva['tope'];
  const limitar = (n: number, por: PrevisionReserva['tope']): void => {
    if (n < maximo) [maximo, tope] = [Math.max(0, n), por];
  };
  if (que === 'compra') {
    [maximo, tope] = [Math.max(0, loQueCabeGuardar(partida, pais, bien) - hay), 'cabe'];
    limitar(delMercado, 'mercado');
    // (Con el margen y lo que sube el precio al comprar tanto.)
    limitar(Math.max(0, tesoreria) / (hoy * nivel * (1 + P.margen) * 1.05), 'dinero');
  } else if (que === 'vende') limitar(delMercado, 'mercado');
  const n = entre(cantidad, 0, maximo);
  // Lo que se mueve el precio mientras se compra o se vende.
  const empuje = que === 'suelta' ? 0 : signo * P.empuja * (n / total);
  const precio =
    que === 'suelta' ? hoy * (1 - U.rebaja) : hoy * Math.exp(empuje / 2) * (1 + signo * P.margen);
  const dinero = n * precio * nivel;
  const queda = Math.max(0, hay + signo * n);
  const alMes = (queda * precioDe2010(bien) * cuesta * nivel) / 12;
  const alAnio = (12 / meses) * n;
  const deCasa = (alAnio * hoy) / Math.max(1, economia.pib);
  const come = seCome(bien);
  const cubre = que === 'suelta' ? entre(alAnio / Math.max(1e-9, gasta), 0, 1) : 0;
  const no = ((): PrevisionReserva['no'] => {
    if (!(cantidad > 0)) return 'imposible';
    if (que === 'compra' && maximo * hoy < L.pequena) return tope === 'dinero' ? 'dinero' : 'lleno';
    if (que !== 'compra' && !(hay > 0)) return 'vacio';
    if (cantidad > maximo * 1.0001) return 'mucho';
    return cantidad * hoy < L.pequena && cantidad < hay ? 'poco' : null;
  })();
  return {
    no,
    maximo,
    tope,
    precio,
    dinero,
    mundo: Math.exp(empuje) - 1,
    queda,
    meses: (12 * queda) / Math.max(1e-9, gasta),
    alMes,
    pierde: 1 - (1 - pierde) ** 12,
    empata: (1 + cuesta) / ((1 - pierde) ** 12 * (1 - P.margen)) - 1,
    gana: que === 'compra' ? 0 : n * (precio - (tiene?.pagado ?? precio)) * nivel,
    precios:
      que === 'suelta' ? -Math.min(U.maximo, U.cesta[come ? 0 : 1]! * deCasa) * Number(n > 0) : 0,
    cubre,
    gusto: que === 'suelta' ? loQueGusta(partida, estado, bien, cubre) : 0,
  };
}
/** Si está caro, gusta que se saque; si no, molesta a quienes lo producen. */
function loQueGusta(
  partida: Partida,
  estado: ConComercio,
  bien: BienGuardable,
  cubre: number,
): number {
  const pesa = Math.min(1, cubre / 0.1);
  const sube = cambiaEn(partida, bien);
  if (sube < G.desde) return redondo(-G.productores * pesa, 2) || 0;
  const antes = estado.comercio.almacen?.gusto?.[bien];
  if (!seCome(bien) || (antes && sumarMeses(antes, G.espera) > partida.fecha)) return 0;
  return redondo(Math.min(G.maximo, 10 * G.sube * sube) * pesa, 2);
}

// ── Decidir ──

export type AccionReserva =
  | PideReserva
  /** Deja de sacar un producto al país. */
  | { para: BienGuardable }
  | { orden: OrdenDeReserva }
  | { quita: Pick<OrdenDeReserva, 'bien' | 'que'> };

/** Compra, vende o empieza a sacar al país. Devuelve lo que se ha movido. */
function mover(partida: Partida, pais: string, pide: PideReserva): PrevisionReserva | null {
  const p = preverReserva(partida, pais, pide);
  const estado = partida.paises[pais];
  if (p.no || !conComercio(estado)) return null;
  const { bien, que, cantidad, meses = U.meses[1]! } = pide;
  const x = almacenDe(estado);
  if (que === 'suelta') {
    if (!U.meses.includes(meses)) return null;
    x.suelta = {
      ...x.suelta,
      [bien]: {
        alMes: cifras(cantidad / meses),
        hasta: sumarMeses(partida.fecha, meses),
        cubre: redondo(p.cubre),
      },
    };
    if (p.gusto > 0) x.gusto = { ...x.gusto, [bien]: partida.fecha };
    return p;
  }
  const ya = x.hay[bien] ?? { hay: 0, pagado: 0 };
  if (que === 'compra') {
    const hay = ya.hay + cantidad;
    x.hay[bien] = {
      hay: cifras(hay),
      pagado: cifras((ya.hay * ya.pagado + cantidad * p.precio) / hay),
    };
    estado.tesoreria -= p.dinero;
  } else {
    sacar(x, bien, cantidad);
    estado.tesoreria += p.dinero;
    x.gana = Math.round((x.gana ?? 0) + p.gana);
  }
  const { mercado: m } = partida;
  if (m) m.precio[bien] = redondo(m.precio[bien] * (1 + p.mundo));
  return p;
}
/** Quita de lo guardado; si no queda nada, se borra. */
export function sacar(x: Almacen, bien: BienGuardable, cantidad: number): void {
  const g = x.hay[bien];
  if (!g) return;
  g.hay = cifras(Math.max(0, g.hay - cantidad));
  if (g.hay * precioDe2010(bien) < 1000) {
    delete x.hay[bien];
    if (x.suelta?.[bien]) dejarDeSoltar(x, bien);
  }
}
function dejarDeSoltar(x: Almacen, bien: BienGuardable): void {
  const otras = Object.fromEntries(Object.entries(x.suelta ?? {}).filter(([b]) => b !== bien));
  if (Object.keys(otras).length) x.suelta = otras;
  else delete x.suelta;
}
const TIPO = {
  compra: 'reservaCompra',
  vende: 'reservaVende',
  suelta: 'reservaSuelta',
} as const;
function contar(
  partida: Partida,
  pais: string,
  { bien, que, cantidad }: PideReserva,
  p: PrevisionReserva,
  orden = false,
): Acontecimiento {
  return anotar(
    partida,
    pais,
    TIPO[que],
    {
      bien,
      cantidad: cifras(cantidad, 4),
      dinero: Math.round(que === 'suelta' ? p.gana : p.dinero),
      ...(que === 'vende' ? { ventas: Math.round(p.gana) } : {}),
      ...(Math.abs(p.mundo) >= 0.005 ? { cambio: redondo(p.mundo) } : {}),
      ...(orden ? { orden: true as const } : {}),
    },
    {
      intensidad: Math.abs(p.mundo) >= 0.03 ? 2 : 1,
      popularidad: pais === partida.jugador.paisId ? p.gusto : 0,
      // (Solo se avisa de lo que hace una orden: lo demás se acaba de decidir.)
      aviso: orden,
    },
  );
}
export function decidirReserva(partida: Partida, pais: string, accion: AccionReserva): boolean {
  const estado = partida.paises[pais];
  if (!conComercio(estado)) return false;
  const x = estado.comercio.almacen;
  if ('para' in accion) {
    if (!x?.suelta?.[accion.para]) return false;
    dejarDeSoltar(x, accion.para);
    return true;
  }
  if ('quita' in accion) {
    const { bien, que } = accion.quita;
    const quedan = (x?.ordenes ?? []).filter((o) => o.bien !== bien || o.que !== que);
    if (!x || quedan.length === (x.ordenes ?? []).length) return false;
    if (quedan.length) x.ordenes = quedan;
    else delete x.ordenes;
    return true;
  }
  if ('orden' in accion) {
    const { bien, que, precio, cantidad } = accion.orden;
    if (!seGuarda(bien) || !(precio > 0 && cantidad > 0) || (que !== 'compra' && que !== 'vende'))
      return false;
    const otras = (x?.ordenes ?? []).filter((o) => o.bien !== bien || o.que !== que);
    if (otras.length >= L.ordenes) return false;
    almacenDe(estado).ordenes = [
      ...otras,
      { bien, que, precio: cifras(precio), cantidad: cifras(cantidad) },
    ];
    return true;
  }
  const p = mover(partida, pais, accion);
  if (!p) return false;
  contar(partida, pais, accion, p);
  return true;
}

// ── Cada mes ──

/** Lo que cuesta al mes todo lo que se guarda (dólares corrientes). */
export function gastoDelAlmacen(estado: ConComercio): number {
  const nivel = estado.economia.nivelPrecios;
  return Object.entries(estado.comercio.almacen?.hay ?? {}).reduce(
    (n, [bien, g]) =>
      n +
      (g.hay *
        precioDe2010(bien as Bien) *
        loQueCuestaGuardar(bien as BienGuardable).cuesta *
        nivel) /
        12,
    0,
  );
}
/** Las órdenes: se compra o se vende si el precio llega, todo lo que se puede; lo demás, los meses siguientes. */
function cumplirOrdenes(partida: Partida, pais: string, x: Almacen): void {
  for (const o of [...(x.ordenes ?? [])]) {
    const hoy = precioDeHoy(partida, o.bien);
    if (o.que === 'compra' ? hoy > o.precio : hoy < o.precio) continue;
    const { maximo } = preverReserva(partida, pais, o);
    const pide: PideReserva = {
      bien: o.bien,
      que: o.que,
      // (Al comprar, un poco menos de lo que da el dinero; al vender, todo lo que haya.)
      cantidad: Math.min(o.cantidad, o.que === 'compra' ? 0.999 * maximo : maximo),
    };
    const p = pide.cantidad > 0 ? mover(partida, pais, pide) : null;
    if (!p) continue;
    contar(partida, pais, pide, p, true);
    const falta = o.cantidad - pide.cantidad;
    if (falta > 0.02 * o.cantidad && (o.que === 'compra' || x.hay[o.bien])) {
      x.ordenes = x.ordenes!.map((y) => (y === o ? { ...o, cantidad: cifras(falta) } : y));
    } else decidirReserva(partida, pais, { quita: o });
  }
}
function unMes(partida: Partida, pais: string, estado: ConComercio): void {
  const { comercio, economia } = estado;
  const x = comercio.almacen;
  if (!x) return;
  // El almacén, y lo que se estropea.
  const gasto = gastoDelAlmacen(estado);
  if (gasto) {
    estado.tesoreria -= gasto;
    x.gasto = Math.round((x.gasto ?? 0) + gasto);
  }
  for (const [clave, g] of Object.entries(x.hay)) {
    const bien = clave as BienGuardable;
    sacar(x, bien, g.hay * loQueCuestaGuardar(bien).pierde);
  }
  // Lo que se saca al país.
  let baja = 0;
  for (const [clave, u] of Object.entries(x.suelta ?? {})) {
    const bien = clave as BienGuardable;
    const g = x.hay[bien];
    if (!g || u.hasta < partida.fecha) {
      dejarDeSoltar(x, bien);
      continue;
    }
    const n = Math.min(g.hay, u.alMes);
    const hoy = precioDeHoy(partida, bien);
    const cobra = hoy * (1 - U.rebaja);
    estado.tesoreria += n * cobra * economia.nivelPrecios;
    x.gana = Math.round((x.gana ?? 0) + n * (cobra - g.pagado) * economia.nivelPrecios);
    baja += (U.cesta[seCome(bien) ? 0 : 1]! * 12 * n * hoy) / Math.max(1, economia.pib);
    sacar(x, bien, n);
  }
  // (Los precios bajan mientras dura y, al acabar, vuelven.)
  const antes = x.alivia ?? 0;
  const cambia = (Math.min(U.maximo, baja) - antes) / U.tarda;
  if (Math.abs(cambia) > 1e-6) {
    economia.preciosPendientes = (economia.preciosPendientes ?? 0) - cambia;
    x.alivia = redondo(antes + cambia, 6);
  } else if (!baja) delete x.alivia;
  cumplirOrdenes(partida, pais, x);
  if (!Object.keys(x.hay).length && !x.ordenes && !x.alivia && !x.gasto) delete comercio.almacen;
}
/** Los demás países compran cuando está barato y venden cuando está caro. */
function losDemas(partida: Partida, azar: Azar): void {
  if (!azar.probabilidad(A.mes)) return;
  const paises = A.paises.split(' ').filter((id) => id !== partida.jugador.paisId);
  const pais = azar.elegir(paises);
  const bien = azar.elegir(A.productos) as BienGuardable;
  const estado = partida.paises[pais];
  if (!conComercio(estado) || !estado.presupuesto) return;
  const frente = frenteALoNormal(partida, bien);
  const hay = guardadoDe(estado, bien)?.hay ?? 0;
  if (frente >= A.caro && hay > 0) {
    // (Con la comida cara la saca en casa; lo demás lo vende.)
    const que = seCome(bien) ? 'suelta' : 'vende';
    const { maximo } = preverReserva(partida, pais, { bien, que, cantidad: hay });
    decidirReserva(partida, pais, { bien, que, cantidad: 0.999 * Math.min(hay, maximo) });
  } else if (frente <= A.barato) {
    const [min, max] = A.compra as [number, number];
    const { gasta } = loQueHay(partida, pais, bien);
    const quiere = (gasta * (min + (max - min) * azar.siguiente())) / 12;
    const { maximo, dinero } = preverReserva(partida, pais, {
      bien,
      que: 'compra',
      cantidad: quiere,
    });
    if (dinero * A.tesoro > estado.tesoreria) return;
    decidirReserva(partida, pais, {
      bien,
      que: 'compra',
      cantidad: Math.min(quiere, 0.999 * maximo),
    });
  }
}
export const sistemaAlmacen: Sistema = (pasos, partida, azar) => {
  for (const { ritmo } of pasos) {
    if (ritmo !== 'mensual') continue;
    losDemas(partida, azar);
    for (const [pais, estado] of Object.entries(partida.paises)) {
      if (conComercio(estado) && estado.comercio.almacen) unMes(partida, pais, estado);
    }
  }
};
