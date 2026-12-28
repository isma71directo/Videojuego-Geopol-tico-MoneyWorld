/**
 * Lo que se ve del mercado de los recursos (Fase 51): el precio del petróleo, el gas y los minerales, lo que vende y
 * compra un país, y lo que gana o pierde con ello. Motor puro, sin interfaz.
 */
import { conCombustibles, loQueCompra, loQueVale } from './combustibles';
import { valorHoy } from './decidir-explotacion';
import {
  explotablesDe,
  explotaEn2010,
  explotaHoy,
  EXPLOTABLES,
  type Explota,
  type Explotable,
} from './explotacion';
import { comercioDe } from './mercado-recursos';
import type { Partida } from './partida';
import { conRecursos } from './recursos';
import { esMineral, MINERALES, valeEn2010 } from './recursos-2010';

/** El precio de un recurso, frente a 2010, al empezar cada mes. */
export function serieDe(
  { minerales, combustibles }: Pick<Partida, 'minerales' | 'combustibles'>,
  que: Explotable,
): number[] {
  if (esMineral(que)) {
    const k = MINERALES.indexOf(que);
    return [1, ...(minerales?.serie ?? []).map((f) => f[k] ?? 1)];
  }
  return (combustibles?.serie ?? []).map((f) => f[que === 'petroleo' ? 0 : 1]);
}

export interface FilaPrecio {
  que: Explotable;
  /** El precio frente a 2010, y lo que ha cambiado en un año (parte). */
  precio: number;
  cambia: number;
  /** Lo que vende (negativo, lo que compra) al año, en su unidad y en dólares de hoy. */
  vende: number;
  vale: number;
  /** Lo que gana o pierde al año porque el precio no es el de 2010 (dólares de hoy). */
  gana: number;
}
export function preciosDeHoy(partida: Partida, pais: string): FilaPrecio[] {
  const { minerales: mundo, combustibles } = partida;
  const estado = partida.paises[pais];
  const deMinerales = mundo && conRecursos(estado) ? comercioDe(estado, pais, mundo) : [];
  const nivel = estado?.economia?.nivelPrecios ?? 1;
  return EXPLOTABLES.map((que) => {
    const serie = serieDe(partida, que);
    const precio =
      (esMineral(que) ? mundo?.precio[que] : combustibles?.precio[que]) ?? serie.at(-1) ?? 1;
    const antes = serie.at(-13) ?? serie[0] ?? 1;
    let vende = 0;
    let a2010 = 0;
    if (esMineral(que)) {
      vende = deMinerales.find((c) => c.que === que)?.vende ?? 0;
      a2010 = valeEn2010(que, vende);
    } else if (conCombustibles(estado)) {
      const c = estado.energia.combustibles[que];
      vende = c.vende > 0 ? c.vende : -loQueCompra(c);
      a2010 = loQueVale(que, vende, 1);
    }
    return {
      que,
      precio,
      cambia: precio / antes - 1,
      vende,
      vale: Math.round(a2010 * precio * nivel),
      // (Sin «|| 0», una compra al precio de 2010 daría −0.)
      gana: Math.round(a2010 * (precio - 1) * nivel) || 0,
    };
  });
}

export interface FilaEmpresa {
  que: Explotable;
  hoy: Explota;
  de2010: Explota;
  /** Lo que vale lo que se saca en un año (dólares de hoy). */
  vale: number;
  /** Lo que queda del conflicto por no pagarlas, y lo que falta por pagar (dólares). */
  conflicto?: string;
  debe: number;
}
/** De quién son las empresas de cada recurso de un país: primero, los que más valen. */
export function empresasDe(partida: Partida, pais: string): FilaEmpresa[] {
  const estado = partida.paises[pais];
  if (!conRecursos(estado)) return [];
  const x = estado.recursos.explotacion;
  return explotablesDe(estado)
    .map((que): FilaEmpresa => {
      const conflicto = x?.conflicto?.[que];
      const debe = (x?.pagos ?? [])
        .filter((p) => p.que === que)
        .reduce((n, p) => n + (p.coste * p.quedan) / p.meses, 0);
      return {
        que,
        hoy: explotaHoy(estado, pais, que),
        de2010: explotaEn2010(estado, pais, que),
        vale: Math.round(valorHoy(estado, que, partida) * estado.economia.nivelPrecios),
        ...(conflicto ? { conflicto } : {}),
        debe: Math.round(debe),
      };
    })
    .sort((a, b) => b.vale - a.vale);
}
