/**
 * Economía › Bancos, los acuerdos de crédito (ajuste f28-a1): se elige un sector, cuánto se pide que
 * presten los bancos y qué parte avala el Estado, y se ve lo que cambiaría en dos años y lo que cuesta.
 * Debajo, los acuerdos en vigor, con lo que han hecho. Lo aplica el motor (src/sim/credito-dirigido.ts).
 */
import { icono } from '../av/iconos';
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import type { PaisConDatos } from '../sim/acontecimientos';
import type { Banca } from '../sim/banca';
import config from '../sim/config/credito-dirigido.json';
import {
  impedimentoAcuerdo,
  maximoAcuerdo,
  parteDesviada,
  parteQuePrestan,
  SECTORES_CREDITO,
  type AcuerdoCredito,
  type SectorCredito,
} from '../sim/credito-dirigido';
import type { Partida } from '../sim/partida';
import type { AccionBanca } from '../sim/politica-bancaria';
import { preverRegulacion } from '../sim/regulacion';
import { comparacion, filasDelAcuerdo } from './bancos-prevision';
import { crearDeslizador } from './componentes/deslizador';

import { sonar } from './componentes/sonidos';
import { el } from './dom';
import { ICONO_SECTOR } from './economia-en-vivo';

const c = 'juego.bancos.acuerdos';
const enteros = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0 });
const nota = (texto: string): HTMLElement => el('p', { class: 'banco__nota' }, texto);
const apartado = (texto: string): HTMLElement => el('h3', { class: 'panel-pais__apartado' }, texto);
const nombreDe = (sector: SectorCredito): string => t(`juego.economia.sectores.${sector}`);

/** Lo que se está preparando (se conserva al refrescar la pestaña cada mes). */
export interface BorradorAcuerdo {
  sector: SectorCredito;
  /** De lo más que se puede pedir, cuánto (de 1 a `config.pasos`), y el aval en %. */
  pasos: number;
  aval: number;
}
export const borradorAcuerdo = (): BorradorAcuerdo => ({
  sector: 'manufactura',
  pasos: config.pasos / 2,
  aval: 50,
});

export function panelAcuerdos(
  partida: Partida,
  banca: Banca,
  borrador: BorradorAcuerdo,
  alMover: (moviendo: boolean) => void,
  alElegir: () => void,
  decidir: (accion: AccionBanca) => void,
): HTMLElement {
  const { paisId } = partida.jugador;
  const { economia } = partida.paises[paisId] as PaisConDatos;
  const { sector } = borrador;
  const impide = impedimentoAcuerdo(partida, paisId, sector);
  const maximo = maximoAcuerdo(economia);
  const sin = preverRegulacion(partida, paisId, null);
  const consecuencias = el('div', { class: 'banco__panel moneda__consecuencias' });
  const prestan = nota('');
  prestan.setAttribute('aria-live', 'polite');

  const probar = (): void => {
    const dinero = (maximo * borrador.pasos) / config.pasos;
    const aval = borrador.aval / 100;
    const parte = parteQuePrestan(banca, aval);
    prestan.textContent = t(`${c}.prestan`, {
      dinero: dolares(dinero * parte),
      parte: Math.round(100 * parte),
    });
    const con = impide
      ? null
      : preverRegulacion(partida, paisId, { acuerdo: { sector, dinero, aval } });
    const aprobar = el(
      'button',
      { type: 'button', class: 'boton boton--principal', disabled: impide !== null },
      t(`${c}.aprobar`),
    );
    aprobar.addEventListener('click', () => {
      sonar('presupuestoAprobado');
      decidir({ tipo: 'acordar', sector, dinero, aval });
    });
    consecuencias.replaceChildren(
      apartado(t('juego.bancos.prevision.titulo')),
      comparacion(sin, con, filasDelAcuerdo(sector)),
      nota(impide ? t(`${c}.impide.${impide}`) : t(`${c}.${demas(economia)}`)),
      el('div', { class: 'banco__pie' }, aprobar),
    );
  };

  const elegir = el(
    'div',
    { class: 'bancos__sectores', role: 'group', 'aria-label': t(`${c}.sector`) },
    ...SECTORES_CREDITO.map((s) => {
      const boton = el(
        'button',
        {
          type: 'button',
          class: 'bancos__sector',
          'aria-pressed': String(s === sector),
          'data-sector': s,
        },
        icono(ICONO_SECTOR[s]),
        el('span', {}, nombreDe(s)),
      );
      boton.addEventListener('click', () => {
        borrador.sector = s;
        alElegir();
      });
      return boton;
    }),
  );
  const mando = (
    id: 'dinero' | 'aval',
    limites: { min: number; max: number; paso: number },
    valor: number,
    formato: (n: number) => string,
    poner: (n: number) => void,
  ): HTMLElement => {
    const m = crearDeslizador({
      etiqueta: t(`${c}.${id}`),
      ayuda: t(`${c}.${id}Ayuda`),
      ...limites,
      valor,
      formato,
      alCambiar: (n) => {
        alMover(true);
        poner(n);
        probar();
      },
      alSoltar: () => alMover(false),
    });
    m.control.disabled = impide !== null;
    m.elemento.dataset.regula = `acuerdo-${id}`;
    return m.elemento;
  };
  probar();
  return el(
    'div',
    { class: 'bancos__regulacion' },
    el(
      'div',
      { class: 'banco__panel' },
      apartado(t(`${c}.titulo`)),
      nota(t(`${c}.texto`)),
      elegir,
      mando(
        'dinero',
        { min: 1, max: config.pasos, paso: 1 },
        borrador.pasos,
        (n) => t(`${c}.alAnio`, { dinero: dolares((maximo * n) / config.pasos) }),
        (n) => (borrador.pasos = n),
      ),
      mando(
        'aval',
        { min: 0, max: 100 * config.avalMaximo, paso: 100 * config.pasoAval },
        borrador.aval,
        (n) => (n === 0 ? t(`${c}.sinAval`) : `${n} %`),
        (n) => (borrador.aval = n),
      ),
      prestan,
      ...(banca.acuerdos ?? []).map((a) => enVigor(a, economia.nivelPrecios, decidir)),
    ),
    consecuencias,
  );
}

/** Si los demás sectores pierden mucho, algo o nada con un acuerdo ahora. */
function demas(economia: PaisConDatos['economia']): 'quitaMucho' | 'quitaAlgo' | 'noQuita' {
  const parte = parteDesviada(economia) / config.desvia;
  return parte > 0.6 ? 'quitaMucho' : parte > 0.1 ? 'quitaAlgo' : 'noQuita';
}

/** Un acuerdo en vigor: lo prestado, los empleos y lo que ha costado. */
function enVigor(
  a: AcuerdoCredito,
  nivelPrecios: number,
  decidir: (accion: AccionBanca) => void,
): HTMLElement {
  const dato = (id: string, valor: string, tono?: string): HTMLElement =>
    el('li', { 'data-tono': tono }, el('span', {}, t(`${c}.${id}`)), el('strong', {}, valor));
  const terminar = el('button', { type: 'button', class: 'boton' }, t(`${c}.terminar`));
  terminar.addEventListener('click', () => decidir({ tipo: 'terminarAcuerdo', sector: a.sector }));
  return el(
    'section',
    { class: 'bancos__acuerdo', 'data-acuerdo': a.sector },
    el(
      'h4',
      {},
      icono(ICONO_SECTOR[a.sector]),
      nombreDe(a.sector),
      el(
        'span',
        {},
        a.meses === 0
          ? t(`${c}.devolviendo`)
          : t(`${c}.${a.meses === 1 ? 'quedaUno' : 'quedan'}`, { meses: a.meses }),
      ),
    ),
    el(
      'ul',
      { class: 'moneda__costes' },
      dato('prestado', dolares(a.prestado * nivelPrecios)),
      dato('vivo', dolares(a.vivo * nivelPrecios)),
      dato('empleos', enteros.format(a.empleos), a.empleos < 0 ? 'mal' : 'bien'),
      dato('coste', dolares(a.coste * nivelPrecios), 'mal'),
    ),
    a.meses > 0 ? el('div', { class: 'banco__pie' }, terminar) : null,
  );
}
