/**
 * Economía › Bancos, los bancos del Estado (tarea f28-t3): cuánto presta la banca pública, con lo que
 * cambiaría en dos años y lo que cuesta, y la venta en la bolsa de un banco nacionalizado. Lo aplica el
 * motor (src/sim/banca-publica.ts e inversion.ts).
 */
import { formatearFechaLarga } from '../compartido/fechas';
import { dineroConSigno, dolares } from '../compartido/formato';
import { t } from '../i18n';
import type { PaisConDatos } from '../sim/acontecimientos';
import type { Banca } from '../sim/banca';
import { esperaPublica, parteDecidida } from '../sim/banca-publica';
import config from '../sim/config/banca-publica.json';
import { preverVentaDeBanco } from '../sim/inversion';
import type { Partida } from '../sim/partida';
import type { AccionBanca } from '../sim/politica-bancaria';
import { preverRegulacion } from '../sim/regulacion';
import { comparacion, FILAS_PUBLICA } from './bancos-prevision';
import { crearDeslizador } from './componentes/deslizador';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import { conSigno } from './hechos-vista';
import { nombreDelBanco } from './nombres-bancos';

const c = 'juego.bancos.publica';
const nota = (texto: string): HTMLElement => el('p', { class: 'banco__nota' }, texto);
const aprobar = (texto: string, accion: () => void): HTMLElement => {
  const boton = el('button', { type: 'button', class: 'boton boton--principal' }, texto);
  boton.addEventListener('click', () => {
    sonar('presupuestoAprobado');
    accion();
  });
  return boton;
};

/** Qué parte del crédito da la banca pública. `borrador.parte`: lo que se está probando (en %). */
export function panelPublica(
  partida: Partida,
  banca: Banca,
  borrador: { parte?: number },
  alMover: (moviendo: boolean) => void,
  decidir: (accion: AccionBanca) => void,
): HTMLElement {
  const { paisId } = partida.jugador;
  const { economia } = partida.paises[paisId] as PaisConDatos;
  const { publica } = banca;
  const actual = Math.round(100 * parteDecidida(banca, economia));
  const espera = esperaPublica(banca, partida.fecha);
  const sin = preverRegulacion(partida, paisId, null);
  const consecuencias = el('div', { class: 'banco__panel moneda__consecuencias' });
  const probar = (): void => {
    if (borrador.parte === actual) delete borrador.parte;
    const { parte } = borrador;
    const con =
      parte === undefined ? null : preverRegulacion(partida, paisId, { publica: parte / 100 });
    consecuencias.replaceChildren(
      el('h3', { class: 'panel-pais__apartado' }, t('juego.bancos.prevision.titulo')),
      comparacion(sin, con, FILAS_PUBLICA),
      parte === undefined
        ? nota(t('juego.bancos.probar'))
        : el(
            'div',
            { class: 'banco__pie' },
            aprobar(
              t(`${c}.${parte === 0 ? 'cerrar' : actual === 0 ? 'abrir' : 'aplicar'}`),
              () => {
                delete borrador.parte;
                decidir({ tipo: 'publica', parte: parte / 100 });
              },
            ),
          ),
    );
  };
  const mando = crearDeslizador({
    etiqueta: t(`${c}.mando`),
    ayuda: t(`${c}.ayuda`),
    min: 0,
    max: 100 * config.maximo,
    paso: 100 * config.paso,
    valor: borrador.parte ?? actual,
    formato: (n) => (n === 0 ? t(`${c}.nada`) : `${n} %`),
    alCambiar: (n) => {
      alMover(true);
      borrador.parte = n;
      probar();
    },
    alSoltar: () => alMover(false),
  });
  mando.control.disabled = espera !== null;
  mando.elemento.dataset.regula = 'publica';
  probar();
  const { nivelPrecios } = economia;
  const dato = (id: string, valor: string, tono?: string): HTMLElement =>
    el('li', { 'data-tono': tono }, el('span', {}, t(`${c}.${id}`)), el('strong', {}, valor));
  return el(
    'div',
    { class: 'bancos__regulacion' },
    el(
      'div',
      { class: 'banco__panel' },
      el('h3', { class: 'panel-pais__apartado' }, t(`${c}.titulo`)),
      mando.elemento,
      nota(
        espera ? t('juego.bancos.espera', { fecha: formatearFechaLarga(espera) }) : t(`${c}.nota`),
      ),
      publica && publica.meta > 0 && publica.creditos === 0 ? nota(t(`${c}.empieza`)) : null,
      publica && publica.creditos > 0
        ? el(
            'ul',
            { class: 'moneda__costes bancos__publica' },
            dato('prestado', dolares(publica.creditos * nivelPrecios)),
            dato(
              'resultado',
              dineroConSigno(publica.resultado * nivelPrecios),
              publica.resultado < 0 ? 'mal' : undefined,
            ),
            dato('coste', dolares(Math.max(0, publica.coste) * nivelPrecios), 'mal'),
          )
        : null,
    ),
    consecuencias,
  );
}

/** Lo que pagarían por un banco del Estado, frente a lo que ha costado, y el botón de venderlo. */
export function ventaDeBanco(
  partida: Partida,
  id: number,
  cerrar: () => void,
  decidir: (accion: AccionBanca) => void,
): HTMLElement {
  const { paisId } = partida.jugador;
  const previsto = preverVentaDeBanco(partida, paisId, id);
  const cancelar = el(
    'button',
    { type: 'button', class: 'boton' },
    t('juego.bancos.exterior.cancelar'),
  );
  cancelar.addEventListener('click', cerrar);
  const v = 'juego.bancos.venta';
  if (!previsto) return el('div', {}, nota(t(`${v}.nadie`)), cancelar);
  const { precio, puesto, popularidad } = previsto;
  return el(
    'div',
    {},
    nota(
      t(`${v}.${precio >= puesto ? 'gana' : 'pierde'}`, {
        banco: nombreDelBanco(paisId, id),
        precio: dolares(precio),
        puesto: dolares(puesto),
        cambio: dolares(Math.abs(precio - puesto)),
        popularidad: conSigno(popularidad),
      }),
    ),
    el(
      'div',
      { class: 'banco__pie' },
      aprobar(t(`${v}.aprobar`), () => {
        cerrar();
        decidir({ tipo: 'venderBanco', banco: id });
      }),
      cancelar,
    ),
  );
}
