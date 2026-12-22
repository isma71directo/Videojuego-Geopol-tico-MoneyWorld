/** Cómo se llama y cómo se escribe cada moneda (Fase 27): «libra egipcia», «EGP», «1 $ = 5,62 EGP». */
import configBanco from '../sim/config/banco-central.json';
import config from '../sim/config/moneda.json';
import type { Partida } from '../sim/partida';
import { bancoDelPais, esUnion, papelDe } from '../sim/uniones';
import { cambioPorDolar, codigoDe, type Monedas } from '../sim/moneda';
import { t } from '../i18n';
import simbolos from './config/simbolos-moneda.json';

/** El código de la moneda que emite un banco («EUR» es el del euro; «ARG», el del peso argentino). */
export function codigoDelBanco(banco: string): string {
  if (esUnion(banco)) return banco;
  // (Quien en 2010 usaba la de otros y ahora emite la suya.)
  return papelDe(banco, {}) === 'propio' ? codigoDe(banco) : codigoAlSalir(banco);
}

/** La moneda que recupera un país al dejar de compartirla: la que tenía antes («ESP», la peseta). */
export function codigoAlSalir(pais: string): string {
  const antes: Record<string, string> = config.codigosPropios;
  const codigo = codigoDe(pais);
  // (Algunos ya tenían la suya, atada a otra sin margen: la corona estonia.)
  const deOtros = esUnion(codigo) || monedaDeOtro.has(codigo);
  return antes[pais] ?? (deOtros ? pais : codigo);
}
const monedaDeOtro = new Set(Object.keys(configBanco.siguen).map(codigoDe));

const nombres = new Intl.DisplayNames('es', { type: 'currency' });

/** «peso argentino», «franco CFA (África Occidental)». */
export function nombreMoneda(codigo: string): string {
  const clave = `juego.moneda.nombres.${codigo}`;
  const propio = t(clave);
  if (propio !== clave) return propio;
  // (Los navegadores no traen los de las monedas antiguas, como la peseta: están en es.json. Los de
  // las que cambiaron después llevan los años: «leona sierraleonesa (1964–2022)».)
  const nombre = nombres.of(codigo) ?? codigo;
  return nombre === codigo ? t('juego.moneda.nacional') : nombre.replace(/ \(\d{4}.*\)$/, '');
}

const propios: Record<string, string> = simbolos.texto;

/** El símbolo que lleva la moneda dibujada: el peso mexicano, «$». */
export const simboloDibujado = (codigo: string): string => propios[codigo] ?? delNavegador(codigo);

/** Cómo se escribe una moneda en una cifra: su símbolo, o su código si no tiene uno propio. */
export function simboloMoneda(codigo: string): string {
  const simbolo = simboloDibujado(codigo);
  // (El dólar es el «$» de todo el juego: los demás pesos y dólares llevan su código.)
  return simbolo === '$' && codigo !== 'USD' ? codigo : simbolo;
}

function delNavegador(codigo: string): string {
  try {
    const partes = new Intl.NumberFormat('es-ES', {
      style: 'currency',
      currency: codigo,
      currencyDisplay: 'narrowSymbol',
    }).formatToParts(1);
    return partes.find((p) => p.type === 'currency')?.value ?? codigo;
  } catch {
    return codigo;
  }
}

const cifras = new Intl.NumberFormat('es-ES', { maximumSignificantDigits: 4 });
const grandes = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0 });
const numero = (n: number): string => (n >= 1000 ? grandes : cifras).format(n);

/** «1 $ = 5,622 EGP»; con una moneda que vale más que el dólar, al revés: «1 € = 1,326 $». */
export function textoCambio(monedas: Monedas, banco: string): string {
  // (El dólar, frente al euro.)
  return cambioEscrito(banco, cambioPorDolar(monedas, banco === 'USA' ? 'EUR' : banco));
}

/** Lo mismo, con el cambio que se diga (el de otro mes, para los gráficos). */
export function cambioEscrito(banco: string, porDolar: number): string {
  const simbolo = simboloMoneda(codigoDelBanco(banco === 'USA' ? 'EUR' : banco));
  return porDolar < 1
    ? t('juego.moneda.cambio', { a: simbolo, n: numero(1 / porDolar), b: '$' })
    : t('juego.moneda.cambio', { a: '$', n: numero(porDolar), b: simbolo });
}

/**
 * Lo que ha ganado (o perdido) una moneda frente al dólar en los últimos `meses` meses (tanto por
 * uno), o desde enero de 2010 si no se dice; null, si aún no hay tantos.
 */
export function cambioDeValor(monedas: Monedas, banco: string, meses?: number): number | null {
  // (El dólar, frente al euro: lo que pierde uno lo gana el otro.)
  const cual = banco === 'USA' ? 'EUR' : banco;
  const { serie, cambio2010 } = monedas[cual]!;
  const antes = meses === undefined ? cambio2010 : serie[serie.length - 1 - meses];
  if (!antes) return null;
  const sube = antes / cambioPorDolar(monedas, cual) - 1;
  return banco === 'USA' ? 1 / (1 + sube) - 1 : sube;
}

/** La moneda de un país en una línea: «Libra egipcia · 1 $ = 5,622 EGP», para su ficha. */
export function monedaEnUnaLinea(
  partida: Pick<Partida, 'monedas' | 'monedasPropias'>,
  pais: string,
): string | undefined {
  const { monedas } = partida;
  const banco = bancoDelPais(pais, partida);
  if (!monedas?.[banco]) return undefined;
  // (La que emite su banco, si es el suyo; si no, la que usa el país.)
  const codigo = banco === pais ? codigoDelBanco(banco) : codigoDe(pais);
  const nombre = nombreMoneda(codigo);
  const inicial = nombre.charAt(0).toUpperCase() + nombre.slice(1);
  // (Las que siguen a otra sin margen, como la corona estonia, no tienen un cambio propio.)
  const suya = codigo === codigoDelBanco(banco);
  const detalle = suya
    ? textoCambio(monedas, banco)
    : t('juego.moneda.atada', { moneda: nombreMoneda(codigoDelBanco(banco)) });
  return `${inicial} · ${detalle}`;
}
