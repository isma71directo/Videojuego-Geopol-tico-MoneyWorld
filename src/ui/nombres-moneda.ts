/** Cómo se llama y cómo se escribe cada moneda (Fase 27): «libra egipcia», «EGP», «1 $ = 5,62 EGP». */
import { bancoDelPais } from '../sim/banco-central';
import { cambioPorDolar, codigoDe, type Monedas } from '../sim/moneda';
import { t } from '../i18n';

/** El código de la moneda que emite un banco («EUR» es el del euro; «ARG», el del peso argentino). */
export const codigoDelBanco = (banco: string): string =>
  ['EUR', 'XOF', 'XAF', 'XCD'].includes(banco) ? banco : codigoDe(banco);

const nombres = new Intl.DisplayNames('es', { type: 'currency' });

/** «peso argentino», «franco CFA (África Occidental)». */
export function nombreMoneda(codigo: string): string {
  const clave = `juego.moneda.nombres.${codigo}`;
  const propio = t(clave);
  if (propio !== clave) return propio;
  // (Los nombres de monedas antiguas llevan los años: «rublo bielorruso (2000–2016)».)
  return (nombres.of(codigo) ?? codigo).replace(/ \(\d{4}.*\)$/, '');
}

/** El símbolo de una moneda, o su código si no tiene uno propio. */
export function simboloMoneda(codigo: string): string {
  try {
    const partes = new Intl.NumberFormat('es-ES', {
      style: 'currency',
      currency: codigo,
      currencyDisplay: 'narrowSymbol',
    }).formatToParts(1);
    const simbolo = partes.find((p) => p.type === 'currency')?.value ?? codigo;
    // (El dólar es el «$» de todo el juego: los demás pesos y dólares llevan su código.)
    return simbolo === '$' && codigo !== 'USD' ? codigo : simbolo;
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
  const cual = banco === 'USA' ? 'EUR' : banco;
  const simbolo = simboloMoneda(codigoDelBanco(cual));
  const porDolar = cambioPorDolar(monedas, cual);
  return porDolar < 1
    ? t('juego.moneda.cambio', { a: simbolo, n: numero(1 / porDolar), b: '$' })
    : t('juego.moneda.cambio', { a: '$', n: numero(porDolar), b: simbolo });
}

/**
 * Lo que ha ganado (o perdido) una moneda frente al dólar en los últimos `meses` meses (tanto por
 * uno), o desde el principio si no se dice; null, si aún no hay tantos.
 */
export function cambioDeValor(monedas: Monedas, banco: string, meses?: number): number | null {
  // (El dólar, frente al euro: lo que pierde uno lo gana el otro.)
  const cual = banco === 'USA' ? 'EUR' : banco;
  const { serie } = monedas[cual]!;
  const antes = meses === undefined ? serie[0] : serie[serie.length - 1 - meses];
  if (!antes) return null;
  const sube = antes / cambioPorDolar(monedas, cual) - 1;
  return banco === 'USA' ? 1 / (1 + sube) - 1 : sube;
}

/** La moneda de un país en una línea: «Libra egipcia · 1 $ = 5,622 EGP», para su ficha. */
export function monedaEnUnaLinea(monedas: Monedas | undefined, pais: string): string | undefined {
  const banco = bancoDelPais(pais);
  if (!monedas?.[banco]) return undefined;
  const nombre = nombreMoneda(codigoDe(pais));
  const inicial = nombre.charAt(0).toUpperCase() + nombre.slice(1);
  // (Las que siguen a otra sin margen, como la corona estonia, no tienen un cambio propio.)
  const suya = codigoDe(pais) === codigoDelBanco(banco);
  const detalle = suya
    ? textoCambio(monedas, banco)
    : t('juego.moneda.atada', { moneda: nombreMoneda(codigoDelBanco(banco)) });
  return `${inicial} · ${detalle}`;
}
