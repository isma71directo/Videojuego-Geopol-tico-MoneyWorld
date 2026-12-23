/**
 * A quién se debe (tarea f32-t2; decisión del jugador, 23/12/2026: «Elegir a quién se debe»): la
 * deuda pública está en manos de los bancos del país, las familias, los fondos de inversión, otros
 * países y los organismos internacionales. Cada mes vence una parte y la deuda nueva va a quien se
 * prefiere. Quien la tiene cambia lo que cuesta: los fondos salen baratos hasta que algo va mal; los
 * países, baratos siempre, pero pueden presionar; los bancos, seguros, pero prestan menos a las
 * empresas. Aquí, las cuentas; lo que se decide y lo que pasa, en src/sim/quien-presta.ts.
 *
 * Motor puro; parámetros en src/sim/config/tenedores.json.
 */
import config from './config/tenedores.json';

export const GRUPOS = ['bancos', 'poblacion', 'fondos', 'organismos'] as const;
export type Grupo = (typeof GRUPOS)[number];
/** Los grupos y, juntos, los demás países. */
export type Tenedor = Grupo | 'paises';
export const TENEDORES = ['bancos', 'fondos', 'paises', 'poblacion', 'organismos'] as const;

/** A quién se ofrece la deuda nueva. */
export const PREFERENCIAS = ['equilibrado', 'bancos', 'fondos', 'paises'] as const;
export type Preferencia = (typeof PREFERENCIAS)[number];

export const INTERESES_BONOS = ['bajo', 'mercado', 'alto'] as const;
export type InteresBonos = (typeof INTERESES_BONOS)[number];

/** Una venta de bonos a la población. */
export interface Campania {
  fecha: string;
  interes: InteresBonos;
  /** El tipo que se paga (tanto por uno) y lo que se quiere vender (dólares). */
  tipo: number;
  objetivo: number;
  vendido: number;
  /** Los meses que le quedan (0: terminada). */
  quedan: number;
}

export interface Tenedores {
  /** Lo que se debe a cada grupo y a cada país (dólares). */
  manos: Record<Grupo, number>;
  paises: Record<string, number>;
  preferencia: Preferencia;
  /**
   * Lo que han comprado otros Estados con su tesorería (tarea f32-t3, src/sim/deuda-ajena.ts), y lo
   * que hay que darles: lo que ha vencido y lo que han perdido con una quita (dólares).
   */
  tesoros?: Record<string, number>;
  devuelto?: Record<string, number>;
  perdido?: Record<string, number>;
  /** El reparto de 2010 (tanto por uno), y el de los países entre ellos. */
  de2010: Record<Tenedor, number>;
  prestamistas: Record<string, number>;
  /** Hasta cuándo no presta, o no presiona, un país. */
  vetos?: Record<string, string>;
  contentos?: Record<string, string>;
  /** La última vez que presionó alguien, y la última venta de deuda a un país. */
  presion?: string;
  acuerdo?: string;
  campania?: Campania;
  /** Con un rescate del FMI, lo nuevo se le debe a los organismos. */
  rescate?: boolean;
  /** El impago ya se ha notado (se borra al terminar). */
  impago?: boolean;
}

/** Lo que hace falta saber de un presupuesto para esto (sin importarlo: lo usa él). */
interface ConDeuda {
  deuda: number;
  tenedores?: Tenedores;
}

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const sumar = (r: Record<string, number>): number => Object.values(r).reduce((a, b) => a + b, 0);

/** Lo que tienen, juntos, los demás países y sus Estados (dólares). */
export const deLosPaises = (t: Tenedores): number => sumar(t.paises) + sumar(t.tesoros ?? {});
/** Lo que se le debe a un país: lo de sus bancos y ahorradores, y lo de su Estado (dólares). */
export const loQueTiene = (t: Tenedores | undefined, pais: string): number =>
  (t?.paises[pais] ?? 0) + (t?.tesoros?.[pais] ?? 0);

/** La parte de la deuda que tiene cada uno (tanto por uno). */
export function partesDe({ deuda, tenedores }: ConDeuda): Record<Tenedor, number> {
  const parte = (n: number): number => (deuda > 0 ? n / deuda : 0);
  const { bancos, poblacion, fondos, organismos } = tenedores?.manos ?? {
    bancos: 0,
    poblacion: 0,
    fondos: 0,
    organismos: 0,
  };
  return {
    bancos: parte(bancos),
    fondos: parte(fondos),
    paises: tenedores ? parte(deLosPaises(tenedores)) : 0,
    poblacion: parte(poblacion),
    organismos: parte(organismos),
  };
}

/** La parte de la deuda que tiene un país (tanto por uno). */
export const parteDelPais = ({ deuda, tenedores }: ConDeuda, pais: string): number =>
  deuda > 0 ? loQueTiene(tenedores, pais) / deuda : 0;

/** Lo que tiene cada uno de más, o de menos, que en 2010 (tanto por uno). */
export const deMas = (presupuesto: ConDeuda, quien: Tenedor): number =>
  presupuesto.tenedores && presupuesto.deuda > 0
    ? partesDe(presupuesto)[quien] - presupuesto.tenedores.de2010[quien]
    : 0;

/** Pone los de 2010: la deuda, repartida entre todos. */
export function repartoInicial(
  deuda: number,
  de2010: Record<Tenedor, number>,
  prestamistas: Record<string, number>,
): Tenedores {
  // (Si no hay quien preste, lo suyo es de los fondos.)
  const hay = Object.keys(prestamistas).length > 0;
  const partes = hay
    ? { ...de2010 }
    : { ...de2010, fondos: de2010.fondos + de2010.paises, paises: 0 };
  return {
    manos: {
      bancos: partes.bancos * deuda,
      poblacion: partes.poblacion * deuda,
      fondos: partes.fondos * deuda,
      organismos: partes.organismos * deuda,
    },
    paises: Object.fromEntries(
      Object.entries(prestamistas).map(([id, parte]) => [id, parte * partes.paises * deuda]),
    ),
    preferencia: 'equilibrado',
    de2010: partes,
    prestamistas,
  };
}

/** A quién va la deuda nueva (tanto por uno). */
export function destinoDeLaNueva(
  t: Tenedores,
  preferencia = t.preferencia,
): Record<Tenedor, number> {
  const { parte } = config.preferencia;
  if (preferencia === 'equilibrado') return t.de2010;
  return Object.fromEntries(
    TENEDORES.map((q) => [q, (1 - parte) * t.de2010[q] + (q === preferencia ? parte : 0)]),
  ) as Record<Tenedor, number>;
}

/** Los países que siguen prestando, y en qué parte. */
function losQuePrestan(t: Tenedores): [string, number][] {
  const todos = Object.entries(t.prestamistas).filter(([id]) => !t.vetos?.[id]);
  const total = todos.reduce((n, [, parte]) => n + parte, 0);
  return total > 0 ? todos.map(([id, parte]) => [id, parte / total]) : [];
}

/** Reparte deuda nueva entre todos. */
function colocar(t: Tenedores, importe: number, destino: Record<Tenedor, number>): void {
  for (const g of GRUPOS) t.manos[g] += importe * destino[g];
  const paises = losQuePrestan(t);
  for (const [id, parte] of paises) {
    t.paises[id] = (t.paises[id] ?? 0) + importe * destino.paises * parte;
  }
  if (paises.length === 0) t.manos.fondos += importe * destino.paises;
}

/** Lo de todos vale más o menos. Lo que pierden otros Estados se les devuelve o se da por perdido. */
function escalar(t: Tenedores, factor: number, donde?: 'devuelto' | 'perdido'): void {
  for (const g of GRUPOS) t.manos[g] *= factor;
  for (const id of Object.keys(t.paises)) t.paises[id]! *= factor;
  for (const [id, tiene] of Object.entries(t.tesoros ?? {})) {
    t.tesoros![id] = tiene * factor;
    if (!donde || factor >= 1) continue;
    const cuenta = (t[donde] ??= {});
    cuenta[id] = (cuenta[id] ?? 0) + tiene * (1 - factor);
  }
}

/** Toda la deuda cambia de valor: por una quita, que se pierde, o por la moneda en que está. */
export function revalorar({ tenedores }: ConDeuda, factor: number, quita = false): void {
  if (tenedores) escalar(tenedores, factor, quita ? 'perdido' : undefined);
}

/**
 * Pone al día quién tiene la deuda: a todos les vence la misma parte y lo que falta hasta la de hoy
 * es deuda nueva, que va a quien se prefiere (con un rescate, a los organismos). Si hay menos, es
 * que se ha pagado antes: a todos por igual.
 */
export function cuadrarTenedores(presupuesto: ConDeuda, vence = 0): void {
  const t = presupuesto.tenedores;
  if (!t) return;
  const { deuda } = presupuesto;
  if (vence > 0) escalar(t, 1 - entre(vence, 0, 1), 'devuelto');
  const tienen = sumar(t.manos) + deLosPaises(t);
  const falta = deuda - tienen;
  if (falta < 0) escalar(t, tienen > 0 ? Math.max(0, deuda) / tienen : 0, 'devuelto');
  else if (falta > 0) {
    if (t.rescate) t.manos.organismos += falta;
    else colocar(t, falta, destinoDeLaNueva(t));
  }
}

/** Deuda que se vende a alguien en concreto (ya está emitida). */
export function anotarVenta(
  presupuesto: ConDeuda,
  a: { grupo: Grupo } | { pais: string },
  importe: number,
): void {
  const t = presupuesto.tenedores;
  if (!t) return;
  if ('grupo' in a) t.manos[a.grupo] += importe;
  else t.paises[a.pais] = (t.paises[a.pais] ?? 0) + importe;
}

/** Los puntos de interés de más, o de menos, por ofrecer la deuda nueva a unos o a otros. */
export function ajusteDelTipo(preferencia: Preferencia, prima: number): number {
  const p = config.preferencia;
  if (preferencia === 'equilibrado') return 0;
  if (preferencia === 'fondos') {
    const [minimo, maximo] = p.fondos.limites as [number, number];
    return entre(p.fondos.tipo + p.fondos.porPrima * prima, minimo, maximo);
  }
  return p[preferencia].tipo;
}

/** Por cuánto se multiplica la prima de riesgo según lo que tengan los fondos. */
export function factorDeLosFondos(presupuesto: ConDeuda): number {
  const { porFondos, limites } = config.huida;
  return entre(1 + porFondos * deMas(presupuesto, 'fondos'), limites[0]!, limites[1]!);
}

/** Lo que los bancos dejan de prestar a las empresas por prestar más al Estado (tanto por uno). */
export function creditoQueFalta(presupuesto: ConDeuda, credito: number): number {
  if (!(credito > 0)) return 0;
  const c = config.credito;
  const deMasEnBancos = deMas(presupuesto, 'bancos') * presupuesto.deuda;
  return entre((c.porBancos * deMasEnBancos) / credito, c.limites[0]!, c.limites[1]!);
}
