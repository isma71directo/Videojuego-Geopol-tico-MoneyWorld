/**
 * Economía › Bancos, el Estado como socio de un banco (ajuste f28-a2): qué parte se quiere tener, lo que
 * cuesta o se cobra y lo que dará al año; y, con una parte grande o si el banco es del Estado, si se le
 * pide que preste más o que guarde más capital. Lo aplica el motor (src/sim/socio-bancos.ts).
 */
import { formatearFechaLarga } from '../compartido/fechas';
import { dineroConSigno, dolares } from '../compartido/formato';
import { t } from '../i18n';
import type { PaisConDatos } from '../sim/acontecimientos';
import type { Banco } from '../sim/banca';
import config from '../sim/config/socio-bancos.json';
import type { Partida } from '../sim/partida';
import type { AccionBanca } from '../sim/politica-bancaria';
import { preverRegulacion } from '../sim/regulacion';
import {
  esperaOrden,
  manda,
  preverSocio,
  valorDelBanco,
  type OrdenBanco,
} from '../sim/socio-bancos';
import { comparacion, filasDeLaOrden } from './bancos-prevision';
import { crearDeslizador } from './componentes/deslizador';
import { sonar } from './componentes/sonidos';
import { el, type Hijo } from './dom';
import { conSigno } from './hechos-vista';

const c = 'juego.bancos.socio';
const nota = (texto: string): HTMLElement => el('p', { class: 'banco__nota' }, texto);
const boton = (texto: string, alPulsar: () => void, clase = 'boton'): HTMLButtonElement => {
  const b = el('button', { type: 'button', class: clase }, texto);
  b.addEventListener('click', alPulsar);
  return b;
};
const dato = (id: string, valor: string, tono?: string): HTMLElement =>
  el('li', { 'data-tono': tono }, el('span', {}, t(`${c}.${id}`)), el('strong', {}, valor));

/** Lo que se está preparando con un banco (se conserva al refrescar la pestaña cada mes). */
export interface PreparadoSocio {
  banco: number;
  /** La parte que se quiere tener (%). */
  parte?: number;
  orden?: OrdenBanco | 'libre';
}

/** Lo que se tiene de un banco, en una línea de la tabla. */
export function lineaSocio(estado: PaisConDatos, b: Banco): HTMLElement | null {
  if (!b.socio) return null;
  return el(
    'span',
    { class: 'bancos__socio' },
    t(`${c}.tiene`, {
      parte: Math.round(100 * b.socio.parte),
      valor: dolares(b.socio.parte * valorDelBanco(estado, b)),
    }),
  );
}

/** El mando de la parte que se quiere tener, y lo que se paga o se cobra por ella. */
function comprarOVender(
  partida: Partida,
  estado: PaisConDatos,
  b: Banco,
  preparado: PreparadoSocio,
  alMover: (moviendo: boolean) => void,
  cerrar: () => void,
  decidir: (accion: AccionBanca) => void,
): Hijo[] {
  const { paisId } = partida.jugador;
  const actual = Math.round(100 * (b.socio?.parte ?? 0));
  const resultado = el('div', { 'aria-live': 'polite' });
  const pintar = (): void => {
    const parte = preparado.parte ?? actual;
    const previsto = preverSocio(partida, paisId, b.id, parte / 100);
    if (!previsto) {
      resultado.replaceChildren(nota(t(`${c}.${parte > actual ? 'noVenden' : 'mover'}`)));
      return;
    }
    const { dinero, gana, alAnio, popularidad } = previsto;
    const compra = dinero > 0;
    resultado.replaceChildren(
      el(
        'ul',
        { class: 'moneda__costes' },
        dato(compra ? 'paga' : 'cobra', dolares(Math.abs(dinero)), compra ? 'mal' : 'bien'),
        compra ? null : dato('gana', dineroConSigno(gana), gana < 0 ? 'mal' : 'bien'),
        alAnio > 0 ? dato('alAnio', dolares(alAnio)) : null,
        Math.abs(popularidad) >= 0.05
          ? dato('popularidad', conSigno(popularidad), popularidad < 0 ? 'mal' : 'bien')
          : null,
        dato('tesoreria', dineroConSigno(estado.tesoreria - dinero)),
      ),
      alAnio === 0 && parte > 0 ? nota(t(`${c}.sinBeneficio`)) : '',
      el(
        'div',
        { class: 'banco__pie' },
        boton(
          t(`${c}.${compra ? 'comprar' : 'vender'}`, { parte: Math.abs(parte - actual) }),
          () => {
            sonar('presupuestoAprobado');
            cerrar();
            decidir({ tipo: 'participar', banco: b.id, parte: parte / 100 });
          },
          'boton boton--principal',
        ),
      ),
    );
  };
  const mando = crearDeslizador({
    etiqueta: t(`${c}.mando`),
    ayuda: t(`${c}.ayuda`, { minimo: Math.round(100 * config.manda) }),
    min: 0,
    max: Math.round(100 * config.maximo),
    paso: Math.round(100 * config.paso),
    valor: preparado.parte ?? actual,
    formato: (n) => `${n} %`,
    alCambiar: (n) => {
      alMover(true);
      preparado.parte = n;
      pintar();
    },
    alSoltar: () => alMover(false),
  });
  mando.elemento.dataset.regula = 'socio';
  pintar();
  return [mando.elemento, resultado];
}

/** Lo que se le puede pedir a un banco en el que manda el Estado, con lo que cambiaría. */
function pedir(
  partida: Partida,
  b: Banco,
  preparado: PreparadoSocio,
  alElegir: () => void,
  decidir: (accion: AccionBanca) => void,
): Hijo[] {
  const { paisId } = partida.jugador;
  const actual = b.orden ?? 'libre';
  const elegida = preparado.orden ?? actual;
  const espera = esperaOrden(b, partida.fecha);
  const opciones = (['libre', 'prestar', 'guardar'] as const).map((id) => {
    const opcion = el(
      'button',
      {
        type: 'button',
        class: 'bancos__sector',
        'aria-pressed': String(id === elegida),
        'data-orden': id,
        disabled: espera !== null,
      },
      el('span', {}, t(`${c}.ordenes.${id}.titulo`)),
    );
    opcion.addEventListener('click', () => {
      preparado.orden = id;
      alElegir();
    });
    return opcion;
  });
  const cambia = elegida !== actual && !espera;
  const pide = elegida === 'libre' ? null : elegida;
  return [
    el('h4', { class: 'bancos__subtitulo' }, t(`${c}.pedir`)),
    el(
      'div',
      { class: 'bancos__sectores', role: 'group', 'aria-label': t(`${c}.pedir`) },
      ...opciones,
    ),
    nota(
      espera
        ? t('juego.bancos.espera', { fecha: formatearFechaLarga(espera) })
        : t(`${c}.ordenes.${elegida}.texto`),
    ),
    cambia
      ? comparacion(
          preverRegulacion(partida, paisId, null),
          preverRegulacion(partida, paisId, { orden: { banco: b.id, pide } }),
          filasDeLaOrden(b.id),
        )
      : null,
    cambia
      ? el(
          'div',
          { class: 'banco__pie' },
          boton(
            t(`${c}.aprobarOrden`),
            () => {
              sonar('presupuestoAprobado');
              delete preparado.orden;
              decidir({ tipo: 'ordenar', banco: b.id, orden: pide });
            },
            'boton boton--principal',
          ),
        )
      : null,
  ];
}

/** Lo que se abre bajo un banco al pulsar «Participar» o «Dirigir». */
export function panelSocio(
  partida: Partida,
  b: Banco,
  preparado: PreparadoSocio,
  alMover: (moviendo: boolean) => void,
  alElegir: () => void,
  cerrar: () => void,
  decidir: (accion: AccionBanca) => void,
): HTMLElement {
  const estado = partida.paises[partida.jugador.paisId] as PaisConDatos;
  const { nivelPrecios } = estado.economia;
  return el(
    'div',
    { class: 'bancos__socio-panel' },
    b.socio
      ? el(
          'ul',
          { class: 'moneda__costes' },
          dato('puesto', dolares(b.socio.pagado * nivelPrecios)),
          dato('vale', dolares(b.socio.parte * valorDelBanco(estado, b))),
          dato('cobrado', dolares(b.socio.cobrado * nivelPrecios)),
        )
      : null,
    ...(b.publico === undefined
      ? comprarOVender(partida, estado, b, preparado, alMover, cerrar, decidir)
      : []),
    ...(manda(b) ? pedir(partida, b, preparado, alElegir, decidir) : []),
    boton(t(`${c}.cerrar`), cerrar),
  );
}
