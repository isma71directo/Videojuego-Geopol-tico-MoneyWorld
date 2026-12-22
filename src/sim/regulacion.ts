/**
 * Regular los bancos (tarea f28-t1; decisión del jugador, 22/12/2026, GDD 6.1): cuánto capital tienen
 * que guardar y qué parte de una vivienda se puede financiar. Ser estricto frena el crédito, la
 * construcción y el crecimiento; ser permisivo los acelera, pero infla burbujas y deja a los bancos
 * con menos para cubrir los impagos. La IA decide con las mismas reglas.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/banca.json.
 */
import { conDatos, servicioDe } from './acontecimientos';
import type { Azar } from './azar';
import { bancoDelPais } from './banco-central';
import { burbujaDe, estadoDe, riesgoDeEstallido, type Regulacion } from './banca';
import { ponerMeta } from './banca-publica';
import { centroDe } from './centro-financiero';
import config from './config/banca.json';
import { ponerAcuerdo, type PropuestaAcuerdo } from './credito-dirigido';
import { anotarDecision } from './decisiones-ia';
import { cambiarConfianza, durezaDe, paroCiclico } from './economia';
import { sumarMeses } from './efectos';
import { cambioPara } from './moneda';
import type { Partida } from './partida';
import { simular, type MesPrevisto } from './prevision';
import type { OrdenBanco } from './socio-bancos';

export type ClaveRegulacion = keyof Regulacion;
export interface AccionRegular {
  tipo: 'regular';
  que: ClaveRegulacion;
  valor: number;
}

const r = config.regulacion;
export const LIMITES_REGULACION: Record<
  ClaveRegulacion,
  { minimo: number; maximo: number; paso: number }
> = { capital: r.capital, hipotecas: r.hipotecas };

/** Un valor posible: dentro de los límites y en uno de sus pasos. */
export function ajustar(que: ClaveRegulacion, valor: number): number {
  const { minimo, maximo, paso } = LIMITES_REGULACION[que];
  return Math.min(maximo, Math.max(minimo, Math.round(valor / paso) * paso));
}

/** Por qué no se puede cambiar algo, o null si se puede. */
export function impedimentoRegular(
  partida: Partida,
  pais: string,
  { que, valor }: Omit<AccionRegular, 'tipo'>,
): 'sinBancos' | 'igual' | 'espera' | null {
  const banca = partida.paises[pais]?.banca;
  if (!banca) return 'sinBancos';
  if (banca.regulacion[que] === ajustar(que, valor)) return 'igual';
  const desde = banca.desde[que];
  return desde && partida.fecha < desde ? 'espera' : null;
}

/** Lo que cuesta cambiar la regulación, en puntos de popularidad y de confianza. */
export function costeDeRegular(
  que: ClaveRegulacion,
  cambio: number,
): { popularidad: number; confianza: number } {
  if (que === 'capital') return { popularidad: 0, confianza: -r.confianzaPorCapital * cambio || 0 };
  // (A quien quiere comprar no le gusta que le financien menos; que le financien más, un poco.)
  const porPunto = cambio < 0 ? r.popularidadPorHipotecas : r.popularidadPorHipotecasSuben;
  return { popularidad: porPunto * cambio || 0, confianza: 0 };
}

/** El Gobierno cambia la regulación. Devuelve si ha hecho algo. */
export function regular(partida: Partida, pais: string, accion: AccionRegular): boolean {
  const estado = partida.paises[pais];
  if (!conDatos(estado) || !estado.banca) return false;
  if (!(accion.que in LIMITES_REGULACION) || !Number.isFinite(accion.valor)) return false;
  if (impedimentoRegular(partida, pais, accion)) return false;
  const { banca, economia } = estado;
  const { que } = accion;
  const antes = banca.regulacion[que];
  const ahora = ajustar(que, accion.valor);
  banca.regulacion[que] = ahora;
  banca.desde[que] = sumarMeses(partida.fecha, r.meses);
  const coste = costeDeRegular(que, ahora - antes);
  cambiarConfianza(economia, coste.confianza);
  const estricta = que === 'capital' ? ahora > antes : ahora < antes;
  anotarDecision(partida, pais, estricta ? 'creditoFrenado' : 'creditoLiberado', {
    fecha: partida.fecha,
    popularidad: Math.round(coste.popularidad * 10) / 10 || 0,
    regulacion: { que, antes, ahora },
  });
  return true;
}

/** Lo que se puede probar: otras normas, otra parte de banca pública o un acuerdo de crédito. */
export type PropuestaBancos = Partial<Regulacion> & {
  publica?: number;
  acuerdo?: PropuestaAcuerdo;
  /** Lo que se le pide a un banco en el que manda el Estado (null: que decida solo). */
  orden?: { banco: number; pide: OrdenBanco | null };
  /** Lo que se ofrece a los bancos de otros países (0 a 2). */
  centro?: number;
};

/** Los meses que se prevén de un cambio de la regulación. */
export const MESES_REGULACION = 24;

/** Lo que pasaría con otra regulación (o con la de ahora): dos años, si no se dice más. */
export function preverRegulacion(
  partida: Partida,
  pais: string,
  propuesta: PropuestaBancos | null,
  meses = MESES_REGULACION,
): MesPrevisto[] {
  const estado = partida.paises[pais];
  if (!conDatos(estado) || !estado.banca) return [];
  const { presupuesto, mercado, tesoreria, popularidad } = estado;
  const economia = structuredClone(estado.economia);
  const banca = structuredClone(estado.banca);
  const { publica, acuerdo, orden, centro, ...normas } = propuesta ?? {};
  banca.centro = centroDe(partida, pais);
  if (centro !== undefined) banca.centro.nivel = centro;
  if (orden) {
    const b = banca.bancos.find(({ id }) => id === orden.banco);
    if (b && orden.pide) b.orden = orden.pide;
    else if (b) delete b.orden;
  }
  if (publica !== undefined) ponerMeta(banca, economia, publica);
  if (acuerdo) ponerAcuerdo(banca, economia, acuerdo, servicioDe(estado, 'economia'));
  for (const [que, valor] of Object.entries(normas) as [ClaveRegulacion, number][]) {
    const nuevo = ajustar(que, valor);
    cambiarConfianza(economia, costeDeRegular(que, nuevo - banca.regulacion[que]).confianza);
    banca.regulacion[que] = nuevo;
  }
  return simular(
    pais,
    { economia, presupuesto, mercado: mercado ?? null, tesoreria },
    {
      fecha: partida.fecha,
      meses,
      dureza: durezaDe(partida.opciones.dificultad),
      popularidad,
      banco: partida.bancos?.[bancoDelPais(pais, partida)],
      cambio: cambioPara(partida, pais),
      banca,
    },
  ).meses;
}

/**
 * Lo que hace la IA con la regulación, de vez en cuando: con un buen Ministerio de Economía ve venir las
 * burbujas y prepara a los bancos; con uno malo, abre la mano para crecer más.
 */
export function regularComoIa(partida: Partida, pais: string, azar: Azar): void {
  const estado = partida.paises[pais];
  const { ia } = config;
  if (!conDatos(estado) || !estado.banca || !azar.probabilidad(1 / ia.meses)) return;
  const { banca, economia } = estado;
  const servicio = servicioDe(estado, 'economia') / 100;
  const cambiar = (que: ClaveRegulacion, cambio: number): boolean =>
    regular(partida, pais, { tipo: 'regular', que, valor: banca.regulacion[que] + cambio });
  const malos = banca.bancos.some((b) => ['debil', 'apuros'].includes(estadoDe(b, banca)));
  if (azar.probabilidad(ia.ver + ia.verPorServicio * servicio)) {
    const burbuja = burbujaDe(banca.vivienda) > ia.burbuja;
    if (burbuja && riesgoDeEstallido(banca, economia) > 0) cambiar('hipotecas', -ia.pasoHipotecas);
    // (Con los bancos mal no es el momento de pedirles más capital.)
    else if (malos) cambiar('capital', -ia.pasoCapital);
    else if (banca.regulacion.capital < banca.de2010.capital + ia.maximoCapital) {
      cambiar('capital', ia.pasoCapital);
    }
    return;
  }
  const mal = estado.popularidad < ia.popularidad || paroCiclico(economia) > ia.paro;
  const tentacion = ia.tentacion - ia.tentacionPorServicio * servicio + (mal ? ia.siVaMal : 0);
  if (!azar.probabilidad(Math.min(1, Math.max(0, tentacion)))) return;
  if (azar.probabilidad(0.6)) cambiar('hipotecas', ia.pasoHipotecas);
  else cambiar('capital', -ia.pasoCapital);
}
