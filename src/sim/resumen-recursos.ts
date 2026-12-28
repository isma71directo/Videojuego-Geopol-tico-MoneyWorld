/**
 * Lo que se ve de los recursos naturales de un país (tarea f50-t4): los dieciocho en la misma lista, con lo que se saca,
 * lo que vale, la parte del mundo y los años que quedan, y quién más los tiene. Motor puro, sin interfaz.
 */
import { balancePorRegiones, conAgua } from './agua';
import { USOS_AGUA } from './agua-2010';
import { conCombustibles, loQueVale } from './combustibles';
import config from './config/recursos.json';
import { habitantes } from './demografia';
import { zonasDe } from './infraestructuras';
import type { EstadoPais, Partida } from './partida';
import { conRecursos, de2010, maderaYPesca, type ConRecursos } from './recursos';
import {
  esMineral,
  MINERALES,
  RECURSOS,
  valeEn2010,
  type Mineral,
  type Recurso,
} from './recursos-2010';

export interface FilaRecurso {
  que: Recurso;
  /** Lo que se saca al año, en su unidad, y lo que queda (o la superficie). */
  saca: number;
  queda: number;
  /** Lo que vale lo de un año (dólares de hoy); 0 si no se vende. */
  vale: number;
  /** La parte de lo que se saca en el mundo, y la de lo que queda (0 a 1). */
  mundo: number;
  mundoQueda: number;
  /** Los años que durará al ritmo de ahora; Infinity si no se saca o si se recupera. */
  anios: number;
}
type Cantidad = [saca: number, queda: number];
const suma = (l: readonly number[]): number => l.reduce((t, n) => t + n, 0);

/** Lo que saca y lo que le queda a un país de un recurso, en su unidad. */
export function cuantoTiene(estado: EstadoPais | undefined, que: Recurso, fecha: string): Cantidad {
  if (!estado) return [0, 0];
  if (que === 'petroleo' || que === 'gas') {
    if (!conCombustibles(estado)) return [0, 0];
    const { saca, reservas } = estado.energia.combustibles[que];
    return [saca, reservas];
  }
  if (que === 'agua') {
    if (!conAgua(estado)) return [0, 0];
    const balance = balancePorRegiones(estado, fecha);
    return [
      suma(balance.map((b) => suma(USOS_AGUA.map((u) => b.usan[u])))),
      suma(balance.map((b) => b.rios)),
    ];
  }
  if (!conRecursos(estado)) return [0, 0];
  const r = estado.recursos;
  if (esMineral(que)) {
    const m = r.minas[que];
    return m ? [m.saca, suma(m.hay.map((y) => y[2]))] : [0, 0];
  }
  const suyo = de2010(estado);
  if (que === 'madera') {
    return [suyo.bosque.madera * r.bosque.madera, suyo.bosque.km2 * r.bosque.hay];
  }
  if (que === 'pesca') {
    return [suyo.pesca.captura * r.pesca.captura + suyo.pesca.cria * r.pesca.cria, 0];
  }
  const tierra = suyo.cultivo.hectareas * r.tierra;
  return [tierra, tierra];
}
function loQueValeUnAnio(partida: Partida, estado: EstadoPais, que: Recurso, saca: number): number {
  const precios = estado.economia?.nivelPrecios ?? 1;
  if (que === 'petroleo' || que === 'gas') {
    return loQueVale(que, saca, partida.combustibles?.precio[que] ?? 1) * precios;
  }
  if (esMineral(que)) {
    return valeEn2010(que, saca) * (partida.minerales?.precio[que] ?? 1) * precios;
  }
  if ((que === 'madera' || que === 'pesca') && conRecursos(estado)) {
    return maderaYPesca(estado)[que][0] * precios;
  }
  return 0;
}

/** Los recursos que tiene un país, en el orden de siempre. */
export function resumenDeRecursos(partida: Partida, pais: string): FilaRecurso[] {
  const { paises, fecha } = partida;
  const estado = paises[pais];
  if (!estado) return [];
  return RECURSOS.flatMap((que) => {
    const [saca, queda] = cuantoTiene(estado, que, fecha);
    if (!(saca > 0) && !(queda > 0)) return [];
    let total = 0;
    let quedan = 0;
    // (El agua no se compara con la de los demás: no se vende de un país a otro.)
    if (que !== 'agua') {
      for (const otro of Object.values(paises)) {
        const [a, b] = cuantoTiene(otro, que, fecha);
        total += a;
        quedan += b;
      }
    }
    const seAcaba = que === 'petroleo' || que === 'gas' || esMineral(que);
    return [
      {
        que,
        saca,
        queda,
        vale: Math.round(loQueValeUnAnio(partida, estado, que, saca)),
        mundo: total > 0 ? saca / total : 0,
        mundoQueda: quedan > 0 ? queda / quedan : 0,
        anios: seAcaba && saca > 0 ? queda / saca : Infinity,
      },
    ];
  });
}

/** Los países que más tienen de un recurso (o que más sacan), con su parte del mundo. */
export function quienTieneMas(
  partida: Pick<Partida, 'paises' | 'fecha'>,
  que: Recurso,
  mirar: MirarRecurso,
  cuantos = 5,
): { pais: string; parte: number }[] {
  const lista = Object.entries(partida.paises).map(([pais, estado]) => ({
    pais,
    n: cuantoTiene(estado, que, partida.fecha)[mirar === 'saca' ? 0 : 1],
  }));
  const total = suma(lista.map((x) => x.n));
  if (!(total > 0)) return [];
  return lista
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, cuantos)
    .map(({ pais, n }) => ({ pais, parte: n / total }));
}

export interface MinasDeRegion {
  region: string;
  /** Lo que se saca al año y lo que queda. */
  saca: number;
  queda: number;
  anios: number;
}
/** Las regiones de un país con un mineral: primero, las que más tienen. */
export function minasPorRegion(estado: ConRecursos, que: Mineral): MinasDeRegion[] {
  const m = estado.recursos.minas[que];
  const zonas = zonasDe(estado);
  if (!m) return [];
  const ritmo = m.va ?? config.ritmo.veces[m.ritmo ?? 2]!;
  return m.hay
    .map(([k, cap, queda]) => ({
      region: zonas[k] ?? '',
      saca: cap * ritmo,
      queda,
      anios: cap * ritmo > 0 ? queda / (cap * ritmo) : Infinity,
    }))
    .sort((a, b) => b.saca - a.saca || b.queda - a.queda);
}
/** La gente que vive de las minas de un país (aproximadamente). */
export function mineros(estado: ConRecursos): number {
  const vale = suma(MINERALES.map((que) => valeEn2010(que, estado.recursos.minas[que]?.saca ?? 0)));
  const parte = (config.efectos.empleo * vale) / Math.max(1, estado.economia.pib);
  // (Trabaja algo menos de la mitad de la población.)
  return Math.round(0.42 * habitantes(estado.demografia) * Math.min(0.3, parte));
}

/** Lo que se mira en el mapa del mundo: lo que queda de un recurso o lo que se saca. */
export type MirarRecurso = 'queda' | 'saca';
/** La parte del mundo (en %) que tiene cada país de un recurso. */
export function partesPorPais(
  { paises, fecha }: Pick<Partida, 'paises' | 'fecha'>,
  que: Recurso,
  mirar: MirarRecurso,
): Map<string, number> {
  const cual = mirar === 'saca' ? 0 : 1;
  const suyos = Object.entries(paises).map(
    ([pais, estado]) => [pais, cuantoTiene(estado, que, fecha)[cual]] as const,
  );
  const total = suma(suyos.map(([, n]) => n));
  return new Map(suyos.map(([pais, n]) => [pais, total > 0 ? (100 * n) / total : 0]));
}
/** Cómo se reparte entre las regiones de un país (la suma es 1); vacío si no tiene. */
export function repartoPorRegion(
  estado: EstadoPais | undefined,
  que: Recurso,
  mirar: MirarRecurso,
): [region: string, parte: number][] {
  if (!conRecursos(estado)) return [];
  const zonas = zonasDe(estado);
  const suyo = de2010(estado);
  const r = estado.recursos;
  const partes: [number, number][] = esMineral(que)
    ? (r.minas[que]?.hay ?? []).map((y) => [y[0], y[mirar === 'saca' ? 1 : 2]])
    : que === 'petroleo' || que === 'gas'
      ? (suyo.pozos[que] ?? [])
      : que === 'agua'
        ? []
        : { madera: suyo.bosque, pesca: suyo.pesca, cultivo: suyo.cultivo }[que].partes.map(
            (n, k) => [k, n],
          );
  const total = suma(partes.map(([, n]) => n));
  if (!(total > 0)) return [];
  return partes.flatMap(([k, n]) => (n > 0 && zonas[k] ? [[zonas[k], n / total]] : []));
}
