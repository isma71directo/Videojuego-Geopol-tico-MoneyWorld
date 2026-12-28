/**
 * La electricidad de 2010 (tarea f45-t1): las centrales de cada región, lo que producía cada tipo, el viento, el
 * sol y los ríos que hay en ellas y en qué se gastaba. Es fijo: lo que cambia en la partida está en las
 * infraestructuras (la potencia y su estado) y en la energía de cada país. Los datos, en config/energia-2010.json.
 */
import datos from './config/energia-2010.json';

export const CENTRALES = [
  'carbon',
  'gas',
  'petroleo',
  'nuclear',
  'hidraulica',
  'eolica',
  'solar',
  'biomasa',
] as const;
export type TipoCentral = (typeof CENTRALES)[number];
export const USOS_ENERGIA = ['industria', 'servicios', 'hogares', 'transporte', 'campo'] as const;
export type UsoEnergia = (typeof USOS_ENERGIA)[number];

export const esCentral = (tipo: string): tipo is TipoCentral =>
  (CENTRALES as readonly string[]).includes(tipo);

const LETRAS: Readonly<Record<TipoCentral, LetraCentral>> = {
  carbon: 'C',
  gas: 'G',
  petroleo: 'P',
  nuclear: 'N',
  hidraulica: 'H',
  eolica: 'W',
  solar: 'S',
  biomasa: 'B',
};
type LetraCentral = 'C' | 'G' | 'P' | 'N' | 'H' | 'W' | 'S' | 'B';
type EnergiaPais = Partial<Record<LetraCentral | 'u', number[]>> & {
  w: number[];
  s: number[];
  f: number[];
  g: number[];
  q: number[];
  d: number;
  i: number;
  x: number;
};
const PAISES = (datos as unknown as { paises: Record<string, EnergiaPais | undefined> }).paises;

/** Los megavatios de un tipo en cada región de un país, en su orden; null si no hay. */
export const centralesDe2010 = (pais: string, tipo: TipoCentral): readonly number[] | null =>
  PAISES[pais]?.[LETRAS[tipo]] ?? null;

/** La electricidad de un país en 2010 (TWh al año). */
export interface Energia2010 {
  demanda: number;
  /** Lo que compra fuera (negativo: vende). */
  compra: number;
  genera: Readonly<Record<TipoCentral, number>>;
  /** La parte del año que trabaja cada tipo (0, no hay). */
  carga: Readonly<Record<TipoCentral, number>>;
  usos: Readonly<Record<UsoEnergia, number>>;
  /** La parte que producen empresas públicas. */
  publica: number;
  /** Por regiones: la parte del año que dan de sí el viento y el sol, y los megavatios de ríos sin usar. */
  viento: readonly number[];
  sol: readonly number[];
  rios: readonly number[];
}
const HECHOS = new Map<string, Energia2010>();
const porTipo = (de: (k: number) => number): Record<TipoCentral, number> =>
  Object.fromEntries(CENTRALES.map((tipo, k) => [tipo, de(k)])) as Record<TipoCentral, number>;

export function energiaDe2010(pais: string): Energia2010 | null {
  const hecho = HECHOS.get(pais);
  if (hecho) return hecho;
  const d = PAISES[pais];
  if (!d) return null;
  const total = d.q.reduce((t, n) => t + n, 0) || 1;
  const suya: Energia2010 = {
    demanda: d.d,
    compra: d.i,
    genera: porTipo((k) => d.g[k] ?? 0),
    carga: porTipo((k) => d.f[k] ?? 0),
    usos: Object.fromEntries(
      USOS_ENERGIA.map((uso, k) => [uso, (d.d * (d.q[k] ?? 0)) / total]),
    ) as Record<UsoEnergia, number>,
    publica: d.x,
    viento: d.w,
    sol: d.s,
    rios: d.u ?? d.w.map(() => 0),
  };
  HECHOS.set(pais, suya);
  return suya;
}

const suma = (l: readonly number[]): number => l.reduce((t, n) => t + n, 0);
/** Lo que dan el viento y el sol de cada región, frente a la media de donde había centrales en 2010. */
const RECURSOS = new Map<string, Partial<Record<TipoCentral, readonly number[]>>>();
export function recursoDe(pais: string, tipo: TipoCentral): readonly number[] | null {
  if (tipo !== 'eolica' && tipo !== 'solar') return null;
  let suyos = RECURSOS.get(pais);
  if (!suyos) RECURSOS.set(pais, (suyos = {}));
  const hecho = suyos[tipo];
  if (hecho) return hecho;
  const de2010 = energiaDe2010(pais);
  if (!de2010) return null;
  const dan = tipo === 'eolica' ? de2010.viento : de2010.sol;
  const hay = centralesDe2010(pais, tipo) ?? [];
  const total = suma(hay);
  const media =
    total > 0 ? suma(dan.map((n, k) => (n * (hay[k] ?? 0)) / total)) : suma(dan) / dan.length;
  return (suyos[tipo] = dan.map((n) => n / Math.max(0.01, media)));
}
