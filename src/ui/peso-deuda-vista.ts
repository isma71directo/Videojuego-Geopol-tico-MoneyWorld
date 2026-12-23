/**
 * Lo que pesa la deuda, a la vista (tarea f31-t1): cuánto se debe frente a lo que se ingresa en un
 * año, en 2010, ahora y dentro de un año si no se decide nada; cuánto se va en intereses; y lo que hace
 * eso a la prima, al crecimiento y a la popularidad. Va en «Deuda y Tesoro».
 */
import { dolares, porcentaje, puntos } from '../compartido/formato';
import { t } from '../i18n';
import config from '../sim/config/deuda.json';
import { tieneMonedaPropia } from '../sim/deuda';
import { efectoDeLaDeuda } from '../sim/peso-deuda';
import { prever } from '../sim/prevision';
import { totalIngresos, type PresupuestoPais } from '../sim/presupuesto';
import { graficoLineas } from './componentes/graficos';
import { el } from './dom';
import { cifra, cifras, nota } from './gobierno-piezas';
import { conSigno } from './hechos-vista';
import type { FuenteEditor } from './presupuesto-editable';
import './estilos/gobierno.css';
import './estilos/deuda-tesoro.css';

const c = 'juego.pesoDeuda';

/** Cuánto aprieta la deuda, por la parte de los ingresos que se va en intereses. */
export const APUROS = ['poco', 'algo', 'mucho', 'demasiado'] as const;
export type Apuro = (typeof APUROS)[number];
export function apuroDe(intereses: number): Apuro {
  const { algo, mucho, demasiado } = config.peso.niveles;
  if (intereses >= demasiado) return 'demasiado';
  if (intereses >= mucho) return 'mucho';
  return intereses >= algo ? 'algo' : 'poco';
}

/** La deuda en una barra, con una marca de 2010 y otra de dentro de un año. */
function barra(ahora: number, en2010: number, enUnAnio: number | null, apuro: Apuro): HTMLElement {
  const tope = Math.max(config.peso.escala, 1.12 * Math.max(ahora, en2010, enUnAnio ?? 0));
  const sitio = (n: number): string => `${((100 * n) / tope).toFixed(1)}%`;
  const relleno = el('span', { class: 'peso-deuda__relleno', 'data-apuro': apuro });
  relleno.style.width = sitio(ahora);
  const marca = (id: string, n: number): HTMLElement => {
    const m = el('span', { class: 'peso-deuda__marca', 'data-marca': id });
    m.style.left = sitio(n);
    return m;
  };
  const leyenda = (id: string, n: number): HTMLElement =>
    el(
      'li',
      { 'data-marca': id },
      el('span', {}, t(`${c}.${id}`)),
      el('strong', {}, porcentaje(100 * n)),
    );
  return el(
    'div',
    { class: 'peso-deuda__medidor' },
    el(
      'div',
      { class: 'peso-deuda__barra', 'aria-hidden': 'true' },
      relleno,
      marca('en2010', en2010),
      enUnAnio === null ? null : marca('enUnAnio', enUnAnio),
    ),
    el(
      'ul',
      { class: 'peso-deuda__leyenda' },
      leyenda('en2010', en2010),
      leyenda('ahora', ahora),
      enUnAnio === null ? null : leyenda('enUnAnio', enUnAnio),
    ),
  );
}

/**
 * La deuda mes a mes desde 2010, frente a lo que se ingresa en un año, y hacia dónde va con lo decidido
 * hasta hoy (tarea f31-t4). Desde el tercer mes: antes no hay nada que comparar.
 */
export function evolucion(
  serie: PresupuestoPais['serie'],
  en2010: number,
  enUnAnio: number | null,
): HTMLElement | null {
  const puntosSerie = serie.deuda.flatMap((deuda, mes) => {
    const ingresos = serie.ingresos[mes] ?? 0;
    return ingresos > 0 ? [[mes, (100 * Math.max(0, deuda)) / ingresos] as const] : [];
  });
  const ultimo = puntosSerie.at(-1);
  if (!ultimo || puntosSerie.length < 3) return null;
  const hasta = ultimo[0] + 12;
  const cada = 12 * Math.max(1, Math.ceil(hasta / 12 / 8));
  const marcasX = Array.from({ length: Math.floor(hasta / cada) + 1 }, (_, i) => i * cada);
  return graficoLineas({
    titulo: t(`${c}.grafico`),
    series: [
      { nombre: t(`${c}.serie`), puntos: puntosSerie },
      ...(enUnAnio === null
        ? []
        : [
            {
              nombre: t(`${c}.seriePrevista`),
              puntos: [ultimo, [hasta, 100 * enUnAnio] as const],
            },
          ]),
    ],
    ancho: 440,
    alto: 190,
    desdeCero: false,
    aireMinimo: 10,
    etiquetas: false,
    formatoY: (v) => porcentaje(v),
    formatoX: (mes) =>
      mes % 12 === 0
        ? String(2010 + mes / 12)
        : `${String((mes % 12) + 1).padStart(2, '0')}/${2010 + Math.floor(mes / 12)}`,
    nombreX: t(`${c}.fecha`),
    marcasX,
    referencias: [{ valor: 100 * en2010, etiqueta: t(`${c}.en2010`) }],
  });
}

/** El apartado entero; null si no hay deuda que contar. */
export function pesoDeLaDeuda(actual: NonNullable<ReturnType<FuenteEditor>>): HTMLElement | null {
  const { presupuesto, economia, mercado } = actual;
  if (!presupuesto || !economia || !mercado) return null;
  const id = actual.id ?? '';
  const dureza = actual.dureza ?? 1;
  const hoy = efectoDeLaDeuda(mercado.peso, presupuesto, dureza);
  const previsto = prever(
    id,
    { presupuesto, economia, mercado, tesoreria: actual.tesoreria ?? 0 },
    {
      fecha: actual.fecha,
      dureza,
      banco: actual.banco,
      cambio: actual.cambio,
      banca: actual.banca,
    },
  );
  const enUnAnio = previsto.ingresos > 0 ? Math.max(0, previsto.deuda) / previsto.ingresos : null;
  const apuro = apuroDe(hoy.intereses);
  const conPropia = Boolean(economia.monetaria?.propia) || tieneMonedaPropia(id);
  // Lo que sube la prima: con moneda propia, por esto; sin ella, la prima entera ya mira la deuda.
  const prima = conPropia ? mercado.prima * (1 - Math.exp(-hoy.riesgo)) : null;
  const tono = (n: number): 'bien' | 'mal' | undefined =>
    n > 0.0001 ? 'bien' : n < -0.0001 ? 'mal' : undefined;
  return el(
    'section',
    { class: 'peso-deuda', 'aria-label': t(`${c}.titulo`) },
    el(
      'h3',
      { class: 'panel-pais__apartado' },
      t(`${c}.titulo`),
      el('span', { class: 'peso-deuda__apuro', 'data-apuro': apuro }, t(`${c}.apuros.${apuro}`)),
    ),
    el('p', { class: 'peso-deuda__frase' }, t(`${c}.frase`, { n: porcentaje(100 * hoy.anios) })),
    barra(hoy.anios, hoy.anios2010, enUnAnio, apuro),
    evolucion(presupuesto.serie, hoy.anios2010, enUnAnio),
    cifras(
      cifra(
        t(`${c}.intereses`),
        t(`${c}.interesesValor`, {
          parte: porcentaje(100 * hoy.intereses),
          dinero: dolares(hoy.intereses * totalIngresos(presupuesto)),
        }),
      ),
      prima === null
        ? cifra(t(`${c}.primaEuro`), t(`${c}.puntos`, { n: puntos(mercado.prima) }))
        : cifra(
            t(`${c}.prima`),
            t(`${c}.puntos`, { n: conSigno(Math.round(10 * prima) / 10) }),
            tono(-prima),
          ),
      cifra(
        t(`${c}.crecimiento`),
        t(`${c}.alAnio`, { n: conSigno(Math.round(1000 * hoy.crecimiento) / 10) }),
        tono(hoy.crecimiento),
      ),
      cifra(
        t(`${c}.popularidad`),
        t(`${c}.puntos`, { n: conSigno(Math.round(10 * (mercado.peso?.popularidad ?? 0)) / 10) }),
        tono(mercado.peso?.popularidad ?? 0),
      ),
    ),
    nota(
      t(
        `${c}.${hoy.anios > hoy.anios2010 + 0.02 ? 'notaMas' : hoy.anios < hoy.anios2010 - 0.02 ? 'notaMenos' : 'notaIgual'}`,
      ),
    ),
  );
}
