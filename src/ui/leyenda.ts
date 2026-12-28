/**
 * Leyenda de la capa del mapa (tarea f6-t1), abajo a la izquierda: el nombre de la capa, su
 * unidad, un color por tramo (del más alto al más bajo) y las muestras de «dato estimado»
 * (rayado) y «sin datos». También da el texto del dato de la capa para la ficha del país.
 */
import { dolaresPorPersona, enteros, personas, porcentaje } from '../compartido/formato';
import { formatearFechaLarga } from '../compartido/fechas';
import { entradasLeyenda, type CapaDatos, type EntradaLeyenda } from '../map/capas';
import { t } from '../i18n';
import { nivelDeRelacion } from '../sim/relaciones';
import { el, type Hijo } from './dom';
import { seVeLaClase, textoDeClase } from './alianzas-mapa';
import { recursoDelMapa } from './recursos-mapa';

const formatoNumero = new Intl.NumberFormat('es-ES', {
  maximumFractionDigits: 1,
  useGrouping: 'always',
});
/** Cifra de la leyenda, con el signo menos tipográfico: «−5», «7,5», «40.000». */
const numero = { format: (valor: number): string => formatoNumero.format(valor).replace('-', '−') };

/** Lo que sigue a cada cifra de la leyenda: « $», « %» o nada (la unidad va en el título). */
function sufijo(capa: CapaDatos): string {
  if (capa.formato === 'dolaresPorPersona') return ' $';
  if (capa.formato === 'porcentaje' || capa.formato === 'cambio') return ' %';
  return '';
}

/** El valor 0, si tiene su propio color: «Sin reservas», «Sin contagios» o «No compra nada». */
const textoCero = ({ id, formato }: CapaDatos): string =>
  t(
    `juego.mapa.capas.${id === 'recursos' ? 'sinNada' : ({ cadaCienMil: 'sinContagios', porcentaje: 'sinCompras' }[formato as string] ?? 'sinReservas')}`,
  );

/** En una capa de clases, el número de la entrada (el tramo que empieza en 1,5 es la clase 2). */
const claseDeEntrada = ({ tipo, desde }: EntradaLeyenda): number =>
  tipo === 'cero' ? 0 : Math.ceil(desde ?? 0.5);

/** «Menos de 1.000 $», «1.000 a 2.500 $», «40.000 $ o más» o «Sin reservas». */
export function textoEntrada(capa: CapaDatos, entrada: EntradaLeyenda): string {
  if (capa.formato === 'clase') return textoDeClase(claseDeEntrada(entrada));
  if (entrada.tipo === 'cero') return textoCero(capa);
  const texto = tramo(capa, entrada);
  if (capa.formato !== 'puntos') return texto;
  // (Cómo se llama ese tramo de la relación: «Aliado: 60 o más».)
  const { desde, hasta } = entrada;
  const nivel = nivelDeRelacion(desde ?? hasta! - 1);
  return t('juego.diplomacia.mapa.tramo', {
    nivel: t(`juego.diplomacia.niveles.${nivel}`),
    texto: `${texto.charAt(0).toLocaleLowerCase('es')}${texto.slice(1)}`,
  });
}
function tramo(capa: CapaDatos, entrada: EntradaLeyenda): string {
  const fin = sufijo(capa);
  if (entrada.desde === null) {
    return t('juego.mapa.capas.menosDe', { valor: numero.format(entrada.hasta!) + fin });
  }
  if (entrada.hasta === null) {
    return t('juego.mapa.capas.oMas', { valor: numero.format(entrada.desde) + fin });
  }
  return t('juego.mapa.capas.entre', {
    desde: numero.format(entrada.desde),
    hasta: numero.format(entrada.hasta) + fin,
  });
}

/** Nombre de la capa: «Riqueza (PIB por habitante)», «Paro»… */
export function nombreCapa(capa: CapaDatos): string {
  // (De los recursos naturales, el que se ha elegido: «Cobre: 24 %».)
  return capa.id === 'recursos' ? recursoDelMapa() : t(`juego.mapa.capas.${capa.id}.nombre`);
}

/** Dato de un país en la capa, ya escrito: «30.659 $», «19,9 %», «Sin reservas»… */
export function textoValorCapa(capa: CapaDatos, valor: number): string {
  switch (capa.formato) {
    case 'dolaresPorPersona':
      return dolaresPorPersona(valor);
    case 'personas':
      return personas(valor);
    case 'porcentaje':
      return capa.cero && valor <= 0 ? textoCero(capa) : porcentaje(valor);
    case 'cambio':
      return `${valor > 0.05 ? '+' : ''}${porcentaje(valor)}`;
    case 'densidad':
      return t('juego.mapa.capas.densidad.valor', {
        valor: valor < 10 ? numero.format(Math.round(valor * 10) / 10) : enteros(valor),
      });
    case 'cadaCienMil':
      return valor <= 0
        ? textoCero(capa)
        : t(`juego.mapa.capas.${capa.id}.valor`, {
            valor: numero.format(valor < 10 ? Math.round(valor * 10) / 10 : Math.round(valor)),
          });
    case 'puntos':
      return t(`juego.mapa.capas.${capa.id}.valor`, {
        valor: `${valor > 0.5 ? '+' : ''}${numero.format(Math.round(valor))}`,
      });
    case 'clase':
      return textoDeClase(valor);
    case 'nota':
      return t(`juego.mapa.capas.${capa.id}.valor`, { valor: enteros(valor) });
    case 'reservas':
      return valor <= 0
        ? textoCero(capa)
        : t(`juego.mapa.capas.${capa.id}.valor`, { valor: enteros(valor) });
  }
}

function muestra(clase: string, color?: string): HTMLElement {
  const elemento = el('span', { class: `leyenda__muestra ${clase}`, 'aria-hidden': 'true' });
  if (color) elemento.style.background = color;
  return elemento;
}

/** Contenido de la leyenda; la muestra de «sin datos», solo si hace falta. */
export function contenidoLeyenda(
  capa: CapaDatos,
  haySinDatos: boolean,
  colorSinDatos: string,
  /** La fecha de la partida, si sus datos son los de ahora (tarea f26-t3). */
  fecha?: string,
): Hijo[] {
  const lineas = entradasLeyenda(capa)
    .filter((entrada) => capa.formato !== 'clase' || seVeLaClase(claseDeEntrada(entrada)))
    .map((entrada) =>
      el(
        'li',
        { class: 'leyenda__linea' },
        muestra('', entrada.color),
        textoEntrada(capa, entrada),
      ),
    );
  const extras = [
    haySinDatos
      ? el(
          'li',
          { class: 'leyenda__linea' },
          muestra('', colorSinDatos),
          t('juego.mapa.capas.sinDatos'),
        )
      : null,
  ].filter((linea) => linea !== null);
  return [
    el(
      'h2',
      { class: 'leyenda__titulo', id: 'leyenda-titulo' },
      t(`juego.mapa.capas.${capa.id}.nombre`),
    ),
    el(
      'p',
      { class: 'leyenda__unidad' },
      t(`juego.mapa.capas.${capa.id}.${fecha ? 'unidadViva' : 'unidad'}`),
    ),
    el('ul', { class: 'leyenda__lista' }, ...lineas),
    extras.length > 0 ? el('ul', { class: 'leyenda__lista leyenda__extras' }, ...extras) : null,
    el(
      'p',
      { class: 'leyenda__pie' },
      fecha
        ? t('juego.mapa.capas.alDia', { fecha: formatearFechaLarga(fecha) })
        : t('juego.mapa.capas.datos2010'),
    ),
    capa.porRegion
      ? el(
          'p',
          { class: 'leyenda__pie' },
          t('juego.mapa.capas.porRegiones'),
          capa.campo === 'densidad' ? ` ${t('juego.mapa.capas.regionesDensidad')}` : null,
        )
      : null,
  ];
}
