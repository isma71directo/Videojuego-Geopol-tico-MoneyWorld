/**
 * Un calendario de un mes (tarea f34-a1): una tabla con los días, lo que hay en cada uno y flechas para
 * cambiar de mes. Con el teclado, las flechas mueven el foco de un día a otro, y Re Pág y Av Pág cambian
 * de mes.
 */
import { icono, type NombreIcono } from '../../av/iconos';
import { formatearFechaLarga } from '../../compartido/fechas';
import { t } from '../../i18n';
import { sumarDias, sumarMeses } from '../../sim/efectos';
import { diaDeLaSemana } from '../../sim/reloj';
import { el } from '../dom';
import { sonar } from './sonidos';
import '../estilos/calendario.css';

const c = 'juego.calendario';

/** Algo que hay en un día. Lo que dura varios se repite en cada uno, con `tramo`. */
export interface MarcaDia {
  icono: NombreIcono;
  texto: string;
  /** Lo que se ve en el calendario, si hay sitio. */
  corto?: string;
  /** De qué color: lo que depende del jugador, lo que ya ha pasado, lo demás. */
  tono?: 'cita' | 'pasada' | 'fecha' | 'plazo';
  tramo?: 'inicio' | 'medio' | 'fin';
  /** Los días que le quedan, contando este. */
  quedan?: number;
}

export interface OpcionesCalendario {
  /** «2010-03». */
  mes: string;
  hoy: string;
  /** El día elegido y, si se va a ocupar más de uno, cuántos. */
  elegido?: string | null;
  dias?: number;
  marcas(fecha: string): readonly MarcaDia[];
  /** Por qué no se puede elegir un día, o null. */
  impide?: (fecha: string) => string | null;
  alElegir(fecha: string): void;
  alCambiarMes(mes: string): void;
  /** El primer y el último mes que se pueden ver. */
  desde?: string;
  hasta?: string;
}

const NOMBRE_MES = new Intl.DateTimeFormat('es-ES', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const nombreDelMes = (mes: string): string => {
  const texto = NOMBRE_MES.format(new Date(`${mes}-01T00:00:00Z`));
  return texto.charAt(0).toUpperCase() + texto.slice(1);
};
/** «jueves, 14 de enero de 2010». */
export const diaCompleto = (fecha: string): string =>
  t(`${c}.dia`, {
    semana: t(`${c}.semana.${diaDeLaSemana(fecha)}`),
    fecha: formatearFechaLarga(fecha),
  });

const mesDe = (fecha: string): string => fecha.slice(0, 7);
const otroMes = (mes: string, n: number): string => mesDe(sumarMeses(`${mes}-01`, n));

/** Los días que se ven en un mes: semanas enteras, de lunes a domingo. */
export function semanasDelMes(mes: string): string[][] {
  const primero = `${mes}-01`;
  let dia = sumarDias(primero, -diaDeLaSemana(primero));
  const semanas: string[][] = [];
  do {
    semanas.push(Array.from({ length: 7 }, (_, i) => sumarDias(dia, i)));
    dia = sumarDias(dia, 7);
  } while (mesDe(dia) === mes);
  return semanas;
}

const PASOS: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};
/** Las marcas que caben en un día; de las demás se dice cuántas son. */
const CABEN = 2;

/** Una marca: lo que dura varios días lleva el nombre donde empieza y al empezar otra semana. */
function marcaDe(
  { icono: cual, texto, corto = texto, tono = 'fecha', tramo, quedan = 1 }: MarcaDia,
  fecha: string,
): HTMLElement {
  const semana = diaDeLaSemana(fecha);
  const conNombre = !tramo || tramo === 'inicio' || semana === 0;
  const marca = el(
    'span',
    {
      class: 'calendario__marca',
      'data-tono': tono,
      'data-tramo': tramo,
      'data-nombre': tramo && conNombre && quedan > 1 ? 'true' : undefined,
    },
    ...(conNombre ? [icono(cual), el('span', {}, corto)] : []),
  );
  marca.style.setProperty('--dias', String(Math.min(quedan, 7 - semana)));
  return marca;
}

function celda(opciones: OpcionesCalendario, fecha: string): HTMLElement {
  const { hoy, elegido, dias = 1, marcas, impide, alElegir } = opciones;
  const suyas = marcas(fecha);
  const motivo = impide?.(fecha) ?? null;
  const enElTramo = elegido && fecha >= elegido && fecha < sumarDias(elegido, dias);
  const textos = suyas.map(({ texto }) => texto);
  const boton = el(
    'button',
    {
      type: 'button',
      class: 'calendario__dia',
      'data-fecha': fecha,
      'data-foco': `dia-${fecha}`,
      'data-fuera': mesDe(fecha) === opciones.mes ? undefined : 'true',
      'data-pasado': fecha < hoy ? 'true' : undefined,
      'data-hoy': fecha === hoy ? 'true' : undefined,
      'data-elegido': enElTramo ? (fecha === elegido ? 'primero' : 'sigue') : undefined,
      'aria-pressed': String(fecha === elegido),
      'aria-disabled': motivo ? 'true' : undefined,
      tabindex: fecha === (elegido ?? hoy) ? 0 : -1,
      'aria-label': [diaCompleto(fecha), ...textos, ...(motivo ? [motivo] : [])].join('. '),
      title: [...textos, ...(motivo ? [motivo] : [])].join('\n') || undefined,
    },
    el('span', { class: 'calendario__numero' }, String(Number(fecha.slice(8)))),
    ...suyas.slice(0, CABEN).map((marca) => marcaDe(marca, fecha)),
    suyas.length > CABEN
      ? el('span', { class: 'calendario__mas' }, `+${suyas.length - CABEN}`)
      : null,
  );
  boton.addEventListener('click', () => {
    if (motivo) return;
    sonar('boton');
    alElegir(fecha);
  });
  return el('td', {}, boton);
}

export function crearCalendario(opciones: OpcionesCalendario): HTMLElement {
  const { mes, desde, hasta, alCambiarMes } = opciones;
  const flecha = (n: 1 | -1): HTMLElement => {
    const otro = otroMes(mes, n);
    const boton = el(
      'button',
      {
        type: 'button',
        class: 'calendario__flecha',
        'data-foco': `mes-${n}`,
        'data-que': n > 0 ? 'siguiente' : 'anterior',
        'aria-label': t(`${c}.${n > 0 ? 'siguiente' : 'anterior'}`),
        disabled: n > 0 ? hasta !== undefined && otro > hasta : desde !== undefined && otro < desde,
      },
      n > 0 ? '›' : '‹',
    );
    boton.addEventListener('click', () => {
      sonar('pestana');
      alCambiarMes(otro);
    });
    return boton;
  };
  const semanas = semanasDelMes(mes);
  const tabla = el(
    'table',
    { class: 'calendario__tabla' },
    el(
      'thead',
      {},
      el(
        'tr',
        {},
        ...semanas[0]!.map((_, i) =>
          el('th', { scope: 'col', abbr: t(`${c}.semana.${i}`) }, t(`${c}.corta.${i}`)),
        ),
      ),
    ),
    el(
      'tbody',
      {},
      ...semanas.map((semana) => el('tr', {}, ...semana.map((dia) => celda(opciones, dia)))),
    ),
  );
  // (Que siempre haya un día al que llegar con el tabulador.)
  if (!tabla.querySelector('[tabindex="0"]')) {
    tabla.querySelector(`[data-fecha="${mes}-01"]`)?.setAttribute('tabindex', '0');
  }
  tabla.addEventListener('keydown', (evento) => {
    const actual = (evento.target as HTMLElement).dataset.fecha;
    if (!actual) return;
    const pagina = evento.key === 'PageUp' ? -1 : evento.key === 'PageDown' ? 1 : 0;
    const paso = PASOS[evento.key];
    if (!paso && !pagina) return;
    evento.preventDefault();
    evento.stopPropagation();
    if (pagina) {
      tabla.parentElement
        ?.querySelector<HTMLButtonElement>(`[data-que="${pagina > 0 ? 'siguiente' : 'anterior'}"]`)
        ?.click();
      return;
    }
    tabla.querySelector<HTMLElement>(`[data-fecha="${sumarDias(actual, paso!)}"]`)?.focus();
  });
  return el(
    'div',
    { class: 'calendario' },
    el(
      'div',
      { class: 'calendario__mes' },
      flecha(-1),
      el('strong', { 'aria-live': 'polite' }, nombreDelMes(mes)),
      flecha(1),
    ),
    tabla,
  );
}
