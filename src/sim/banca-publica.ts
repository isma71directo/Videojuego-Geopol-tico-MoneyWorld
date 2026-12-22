/**
 * La banca pública (tarea f28-t3; decisión del jugador, 22/12/2026, GDD 6.1): un banco del Estado que
 * presta a empresas y familias cuando los privados no lo hacen. El Gobierno decide qué parte del crédito
 * del país da. Sostiene la economía cuando falta crédito, pero cuesta dinero: hay que ponerle capital y
 * cubrir sus pérdidas, que en una crisis son grandes. Si los bancos privados prestan con normalidad, casi
 * todo lo que hace es quitarles clientes.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/banca-publica.json.
 */
import { conDatos, servicioDe } from './acontecimientos';
import type { Azar } from './azar';
import type { Banca, Banco } from './banca';
import config from './config/banca-publica.json';
import { creditoAcordado } from './credito-dirigido';
import { anotarDecision } from './decisiones-ia';
import type { EconomiaPais } from './economia';
import { sumarMeses } from './efectos';
import type { Partida } from './partida';

/** Los importes, en dólares de 2010. */
export interface BancaPublica {
  /** Lo que quiere prestar, frente a lo que produce el país en un año (tanto por uno). */
  meta: number;
  creditos: number;
  /** Lo que gana (o pierde) al año, al ritmo de este mes. */
  resultado: number;
  /** Lo que ha costado al Estado desde que abrió: el capital que ha puesto y sus pérdidas. */
  coste: number;
}

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const enCasa = (b: Pick<Banco, 'creditos' | 'hipotecas'>): number => b.creditos + b.hipotecas;

/** Lo que han prestado en el país los bancos privados (dólares de 2010). */
const privado = (banca: Pick<Banca, 'bancos'>): number =>
  banca.bancos.reduce((t, b) => t + enCasa(b), 0);

/** Todo lo prestado en el país: por sus bancos, con los acuerdos, y por la banca pública (dólares de 2010). */
export const creditoDelPais = (banca: Pick<Banca, 'bancos' | 'publica' | 'acuerdos'>): number =>
  privado(banca) + (banca.publica?.creditos ?? 0) + creditoAcordado(banca);

/** La parte del crédito del país que quiere dar la banca pública (tanto por uno). */
export function parteDecidida(banca: Banca, economia: Pick<EconomiaPais, 'pib'>): number {
  const suyo = (banca.publica?.meta ?? 0) * economia.pib;
  const total = privado(banca) + suyo;
  return total > 0 ? suyo / total : 0;
}

/** Lo que tendría que prestar para dar esa parte del crédito (tanto por uno de la economía). */
export function metaPara(banca: Banca, economia: Pick<EconomiaPais, 'pib'>, parte: number): number {
  const p = entre(parte, 0, config.maximo);
  return economia.pib > 0 ? (p * privado(banca)) / (1 - p) / economia.pib : 0;
}

/**
 * Un mes de la banca pública. `oferta`: lo que los privados prestan de más o de menos (al año, tanto por
 * uno); `impagos`: las veces que hay ahora los de un año normal. Devuelve lo que recibe (o paga) el
 * Estado y el crédito de más que nota la economía.
 */
export function mesDeLaPublica(
  banca: Banca,
  economia: EconomiaPais,
  oferta: number,
  impagos: number,
): { estado: number; oferta: number } {
  const { publica } = banca;
  if (!publica) return { estado: 0, oferta: 0 };
  const total = creditoDelPais(banca);
  const falta = publica.meta * economia.pib - publica.creditos;
  const devuelven = Math.max(config.baja * publica.creditos, config.bajaMinima * total);
  const presta = entre(falta, -devuelven / 12, (config.sube * total) / 12);
  // Lo que gana y lo que no le devuelven: presta a quien más dudas tiene de poder pagar.
  const normal = config.perdida * banca.de2010.impagos * publica.creditos;
  publica.resultado = config.ganancia * publica.creditos + normal * (1 - config.riesgo * impagos);
  publica.creditos += presta;
  const estado = publica.resultado / 12 - config.capital * presta;
  publica.coste -= estado;
  // De lo que presta, lo que no habrían prestado los demás.
  const [minimo, maximo] = config.aprovecha as [number, number];
  const util = entre(minimo + (maximo - minimo) * (-oferta / config.faltaTotal), minimo, maximo);
  if (presta > 0) {
    const suyo = privado(banca);
    const quita = suyo > 0 ? Math.min(0.02, ((1 - util) * presta) / suyo) : 0;
    for (const b of banca.bancos) {
      b.creditos *= 1 - quita;
      b.hipotecas *= 1 - quita;
    }
  }
  if (publica.meta === 0 && publica.creditos < 0.0005 * economia.pib) delete banca.publica;
  return { estado, oferta: total > 0 ? (12 * presta * (presta > 0 ? util : maximo)) / total : 0 };
}

/** Fija la parte del crédito que tiene que dar, sin anotarlo (también en las previsiones). */
export function ponerMeta(banca: Banca, economia: EconomiaPais, parte: number): number {
  const meta = metaPara(banca, economia, parte);
  if (banca.publica) banca.publica.meta = meta;
  else banca.publica = { meta, creditos: 0, resultado: 0, coste: 0 };
  return meta;
}

/** Desde cuándo se puede volver a cambiar; null si ya se puede. */
export function esperaPublica(banca: Banca, fecha: string): string | null {
  const desde = banca.desde.publica;
  return desde && desde > fecha ? desde : null;
}

/** El Gobierno decide qué parte del crédito da la banca pública (0: la cierra poco a poco). */
export function decidirPublica(partida: Partida, pais: string, parte: number): boolean {
  const estado = partida.paises[pais];
  if (!conDatos(estado) || !estado.banca || !Number.isFinite(parte)) return false;
  const { banca, economia } = estado;
  if (esperaPublica(banca, partida.fecha)) return false;
  const nueva = entre(Math.round(parte / config.paso) * config.paso, 0, config.maximo);
  const antes = parteDecidida(banca, economia);
  if (Math.abs(nueva - antes) < config.paso / 2) return false;
  const meta = ponerMeta(banca, economia, nueva);
  banca.desde.publica = sumarMeses(partida.fecha, config.meses);
  anotarDecision(partida, pais, nueva > antes ? 'bancaPublica' : 'bancaPublicaMenos', {
    fecha: partida.fecha,
    dinero: meta * economia.pib * economia.nivelPrecios,
  });
  return true;
}

/** Lo que hace la IA cada mes: la abre si falta crédito y la reduce cuando sobra. */
export function publicaComoIa(partida: Partida, pais: string, azar: Azar): void {
  const estado = partida.paises[pais];
  if (!conDatos(estado) || !estado.banca) return;
  const { ia } = config;
  const { banca, economia, mercado } = estado;
  const oferta = economia.credito?.oferta ?? 0;
  const servicio = servicioDe(estado, 'economia') / 100;
  if (!banca.publica?.meta) {
    if (oferta < -ia.falta && !mercado?.cerrado && azar.probabilidad(ia.abrir)) {
      const [minimo, maximo] = ia.parte as [number, number];
      decidirPublica(partida, pais, minimo + (maximo - minimo) * azar.siguiente());
    }
  } else if (
    (oferta > ia.sobra || banca.publica.coste > ia.costeMaximo * economia.pib) &&
    azar.probabilidad(ia.cerrar * servicio)
  ) {
    decidirPublica(partida, pais, 0);
  }
}
