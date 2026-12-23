/**
 * El fin de la partida (tarea f31-t3; decisión del jugador: si no se salva al país de la quiebra, cae
 * el Gobierno y acaba la partida). Cuenta cuánto ha durado el Gobierno, cómo se ha llegado hasta aquí
 * y cómo queda el país frente a 2010. Desde aquí se carga otra partida, se vuelve al menú o se mira el
 * país, que se queda parado en ese día.
 */
import { escenaQuiebra } from '../av/escena-quiebra';
import { icono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares, porcentaje } from '../compartido/formato';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import { FECHA_INICIO, type Partida } from '../sim/partida';
import { totalIngresos } from '../sim/presupuesto';
import { FASES_QUIEBRA } from '../sim/quiebra';
import { animar, CURVA, retirar } from './componentes/animacion';
import { el } from './dom';
import { nombrePais } from './hechos-vista';
import { reproducir } from './sonido';
import './estilos/fin-partida.css';

const c = 'juego.finPartida';

export interface OpcionesFin {
  /** Elegir una partida guardada (sin esto, no sale el botón). */
  alCargar?: () => void;
  alSalir: () => void;
  /** Al cerrarla para mirar el país. */
  alMirar?: () => void;
}

/** «1 año y 7 meses». */
export function tiempoEnElGobierno(desde: string, hasta: string): string {
  const mesDe = (f: string): number => 12 * Number(f.slice(0, 4)) + Number(f.slice(5, 7));
  const total = Math.max(0, mesDe(hasta) - mesDe(desde));
  const anios = Math.floor(total / 12);
  const meses = total % 12;
  const partes = [
    anios > 0 ? t(`${c}.${anios === 1 ? 'anio' : 'anios'}`, { n: anios }) : '',
    meses > 0 || anios === 0 ? t(`${c}.${meses === 1 ? 'mes' : 'meses'}`, { n: meses }) : '',
  ].filter(Boolean);
  return partes.join(` ${t(`${c}.y`)} `);
}

/** Lo que llevó hasta el final: el impago, las fases, las medidas y la caída. */
export function comoSeLlego(partida: Partida): Acontecimiento[] {
  const cuentan: ReadonlySet<string> = new Set([
    'impago',
    ...FASES_QUIEBRA,
    'medidaQuiebra',
    'caidaGobierno',
  ]);
  return (partida.paises[partida.jugador.paisId]?.historial ?? [])
    .filter((h) => cuentan.has(h.tipo))
    .slice(-9);
}

/** Lo que se cuenta de un paso: su nombre, o el de la medida que se tomó. */
const nombreDelPaso = (hecho: Acontecimiento): string =>
  hecho.medida
    ? t(`juego.quiebra.medidas.${hecho.medida}.nombre`)
    : t(`juego.hechos.tipos.${hecho.tipo}.nombre`);

/** Cómo estaba el país en 2010 y cómo queda. */
function comparacion(partida: Partida): HTMLElement | null {
  const estado = partida.paises[partida.jugador.paisId];
  const { economia, presupuesto } = estado ?? {};
  if (!estado || !economia || !presupuesto) return null;
  // (La serie del presupuesto va en % del PIB, y en 2010 los precios son los de 2010.)
  const en2010 = (serie: readonly number[]): number =>
    ((serie[0] ?? 0) / 100) * (economia.serie[0] ?? 0);
  const deuda2010 = en2010(presupuesto.serie.deuda);
  const ingresos2010 = en2010(presupuesto.serie.ingresos);
  const ingresos = totalIngresos(presupuesto);
  const fila = (id: string, antes: string | null, ahora: string, mal: boolean): HTMLElement =>
    el(
      'tr',
      { 'data-dato': id },
      el('th', { scope: 'row' }, t(`${c}.datos.${id}`)),
      el('td', {}, antes ?? '—'),
      el('td', { 'data-tono': antes === ahora ? 'igual' : mal ? 'mal' : 'bien' }, ahora),
    );
  const paro2010 = economia.serieParo[0] ?? economia.paro;
  const pib = economia.serie[0] ? economia.pib / economia.serie[0] - 1 : 0;
  const cambio = `${pib < 0 ? '−' : '+'}${porcentaje(Math.abs(pib) * 100)}`;
  return el(
    'table',
    { class: 'fin-partida__tabla' },
    el(
      'thead',
      {},
      el(
        'tr',
        {},
        el('td', {}),
        el('th', { scope: 'col' }, t(`${c}.antes`)),
        el('th', { scope: 'col' }, t(`${c}.ahora`)),
      ),
    ),
    el(
      'tbody',
      {},
      fila('deuda', dolares(deuda2010), dolares(presupuesto.deuda), presupuesto.deuda > deuda2010),
      fila('ingresos', dolares(ingresos2010), dolares(ingresos), ingresos < ingresos2010),
      fila('produccion', null, cambio, pib < 0),
      fila(
        'paro',
        porcentaje(paro2010 * 100),
        porcentaje(economia.paro * 100),
        economia.paro > paro2010,
      ),
      fila('popularidad', null, `${Math.round(estado.popularidad)} %`, estado.popularidad < 50),
    ),
  );
}

let abierta: { cerrar(alInstante?: boolean): void } | null = null;
export const finAbierto = (): boolean => abierta !== null;
/** Se cierra sin más (al salir de la partida). */
export function cerrarFin(): void {
  abierta?.cerrar(true);
}

/** Abre la pantalla del fin de la partida. Null si la partida no ha acabado. */
export function mostrarFin(partida: Partida, opciones: OpcionesFin): HTMLElement | null {
  const { fin, jugador } = partida;
  if (!fin) return null;
  abierta?.cerrar(true);
  const pais = nombrePais(jugador.paisId);
  const boton = (id: string, accion: () => void, principal = false): HTMLButtonElement => {
    const b = el(
      'button',
      {
        class: `boton${principal ? ' boton--principal' : ''}`,
        type: 'button',
        'data-accion': id,
      },
      t(`${c}.acciones.${id}`),
    );
    b.addEventListener('click', () => {
      reproducir('boton');
      accion();
    });
    return b;
  };
  const botones = [
    boton('mirar', () => {
      cerrar();
      opciones.alMirar?.();
    }),
    boton('salir', () => {
      cerrar(true);
      opciones.alSalir();
    }),
    ...(opciones.alCargar ? [boton('cargar', opciones.alCargar, true)] : []),
  ];
  const caja = el(
    'div',
    { class: 'fin-partida__caja' },
    el(
      'header',
      { class: 'fin-partida__cabecera' },
      escenaQuiebra(jugador.paisId, 'caida'),
      el(
        'div',
        {},
        el('p', { class: 'fin-partida__motivo' }, icono('gobierno'), t(`${c}.titulo`)),
        el(
          'h2',
          { id: 'fin-partida-titulo' },
          t('juego.hechos.tipos.caidaGobierno.titular', { pais }),
        ),
        el(
          'p',
          {},
          el('time', { datetime: fin.fecha }, formatearFechaLarga(fin.fecha)),
          ' · ',
          t(`${c}.duracion`, { tiempo: tiempoEnElGobierno(FECHA_INICIO, fin.fecha) }),
        ),
      ),
    ),
    el('p', { class: 'fin-partida__texto' }, t(`${c}.${fin.motivo}`)),
    el(
      'div',
      { class: 'fin-partida__columnas' },
      el(
        'section',
        {},
        el('h3', {}, t(`${c}.camino`)),
        el(
          'ol',
          { class: 'fin-partida__camino' },
          ...comoSeLlego(partida).map((hecho) =>
            el(
              'li',
              { 'data-tipo': hecho.tipo },
              el('time', { datetime: hecho.fecha }, formatearFechaLarga(hecho.fecha)),
              el('span', {}, nombreDelPaso(hecho)),
            ),
          ),
        ),
      ),
      el('section', {}, el('h3', {}, t(`${c}.comparacion`)), comparacion(partida)),
    ),
    el('div', { class: 'fin-partida__botones' }, ...botones),
  );
  const elemento = el(
    'div',
    {
      class: 'fin-partida',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': 'fin-partida-titulo',
    },
    el('div', { class: 'fin-partida__fondo' }),
    caja,
  );
  // El foco no sale de la ventana, y las teclas del mapa no actúan detrás.
  const alTeclear = (evento: KeyboardEvent): void => {
    // (Si hay otra ventana encima, como la de cargar, las teclas son suyas.)
    if (!elemento.contains(document.activeElement) && document.activeElement !== document.body) {
      return;
    }
    if (evento.key === 'Escape') {
      evento.preventDefault();
      botones[0]!.click();
    } else if (evento.key === 'Tab') {
      evento.preventDefault();
      const actual = botones.indexOf(document.activeElement as HTMLButtonElement);
      const paso = evento.shiftKey ? -1 : 1;
      botones[(actual + paso + botones.length) % botones.length]!.focus();
    }
    if (!['Enter', ' '].includes(evento.key)) evento.stopPropagation();
  };
  const cerrar = (alInstante = false): void => {
    if (abierta !== esta) return;
    abierta = null;
    document.removeEventListener('keydown', alTeclear, true);
    if (alInstante) elemento.remove();
    else retirar(elemento, [{ opacity: 1 }, { opacity: 0 }], 260);
  };
  const esta = { cerrar };
  abierta = esta;
  document.addEventListener('keydown', alTeclear, true);
  document.body.append(elemento);
  reproducir('finPartida');
  void animar(elemento, [{ opacity: 0 }, { opacity: 1 }], 500);
  void animar(
    caja,
    [
      { opacity: 0, translate: '0 22px' },
      { opacity: 1, translate: '0 0' },
    ],
    700,
    CURVA,
  );
  botones.at(-1)!.focus({ preventScroll: true });
  return elemento;
}
