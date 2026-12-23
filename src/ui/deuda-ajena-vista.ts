/**
 * Deuda y Tesoro › Deuda de otros países (tarea f32-t3): lo que se tiene y lo que da, comprar la de
 * un país, venderla y presionar con ella. Lo calcula y lo aplica el motor (src/sim/deuda-ajena.ts).
 */
import { escenaCumbre } from '../av/escena-cumbre';
import { formatearFechaLarga } from '../compartido/fechas';
import { dineroConSigno, dolares, porcentaje } from '../compartido/formato';
import { t } from '../i18n';
import { conDatos, type PaisConDatos } from '../sim/acontecimientos';
import config from '../sim/config/tenedores.json';
import {
  carteraDeDeuda,
  deudaEnVenta,
  impedimentoPedir,
  paisesQueDeben,
  PEDIDOS,
  preverVentaDeDeuda,
  probabilidadDeQueAcepte,
  type DeudaEnVenta,
  type Posicion,
} from '../sim/deuda-ajena';
import type { AccionDeuda } from '../sim/jugar-deuda';
import type { Partida } from '../sim/partida';
import { parteDelPais } from '../sim/tenedores';
import { crearDeslizador } from './componentes/deslizador';
import { sonar } from './componentes/sonidos';
import { el, type Hijo } from './dom';
import {
  boton,
  cambioPorCiento,
  cifra,
  cifras,
  nota,
  porCiento,
  titulo,
  tonoDe,
} from './gobierno-piezas';
import { nombrePais } from './hechos-vista';
import { distintivoRating } from './rating';
import { banderaDe } from './tenedores-vista';
import './estilos/gobierno.css';
import './estilos/tenedores.css';

const c = 'juego.ajena';
const CUANTOS = 6;

/** Cómo se ordenan los países cuya deuda se puede comprar. */
const ORDENES = ['seguros', 'rinden', 'grandes'] as const;
type Orden = (typeof ORDENES)[number];

/** Lo que se está preparando (se conserva al cambiar de mes). */
export interface BorradorAjena {
  orden: Orden;
  pais: string | null;
  /** Lo que se compra, en centésimas de lo más que se puede. */
  parte: number;
  /** El país al que se le acaba de pedir algo, y si ya ha sonado su respuesta. */
  pedido?: { pais: string; suena: boolean };
}
export const borradorAjena = (): BorradorAjena => ({ orden: 'rinden', pais: null, parte: 25 });

export interface OpcionesAjena {
  partida: Partida;
  pais: string;
  estado: PaisConDatos;
  borrador: BorradorAjena;
  decidir: (accion: AccionDeuda) => void;
  alMover: (moviendo: boolean) => void;
  alElegir: () => void;
}

const vacio = (texto: string): HTMLElement => el('p', { class: 'prestamos__impide' }, texto);
const celda = (texto: string, tono?: string): HTMLElement =>
  el('td', tono ? { 'data-tono': tono } : {}, texto);
const encabezado = (columnas: readonly string[]): HTMLElement =>
  el(
    'thead',
    {},
    el(
      'tr',
      {},
      ...columnas.map((id) => el('th', { scope: 'col' }, id ? t(`${c}.columnas.${id}`) : '')),
    ),
  );

/** Lo que se tiene, en total. */
function resumen(cartera: readonly Posicion[]): HTMLElement {
  const suma = (de: (p: Posicion) => number): number => cartera.reduce((n, p) => n + de(p), 0);
  const gana = suma((p) => p.valor - p.pagado + p.cobrado);
  return cifras(
    cifra(t(`${c}.valor`), dolares(suma((p) => p.valor))),
    cifra(t(`${c}.alAnio`), dolares(suma((p) => p.alAnio))),
    cifra(t(`${c}.gana`), dineroConSigno(gana), tonoDe(Math.round(gana / 1e6))),
  );
}

/** Cada país del que se tiene deuda, con lo que da y para venderla. */
function tablaDeLaCartera(o: OpcionesAjena, cartera: readonly Posicion[]): HTMLElement {
  const vender = (p: Posicion, parte: number): HTMLElement => {
    const previsto = preverVentaDeDeuda(o.partida, o.pais, p.pais, parte);
    return boton(
      t(`${c}.${parte < 1 ? 'venderMitad' : 'venderTodo'}`),
      () => {
        sonar('subasta');
        o.decidir({ tipo: 'venderDeuda', pais: p.pais, parte });
      },
      {
        class: 'boton boton--pequeno',
        title: previsto
          ? t(`${c}.siSeVende`, {
              dinero: dolares(previsto.recibe),
              gana: dineroConSigno(previsto.gana),
              prima: porcentaje(previsto.prima).replace(' %', ''),
            })
          : '',
      },
    );
  };
  return el(
    'table',
    { class: 'tenedores__paises ajena__cartera' },
    encabezado(['pais', 'valor', 'alAnio', 'gana', 'parte', '']),
    el(
      'tbody',
      {},
      ...cartera.map((p) => {
        const gana = p.valor - p.pagado + p.cobrado;
        return el(
          'tr',
          { 'data-pais': p.pais },
          el('th', { scope: 'row' }, banderaDe(p.pais), nombrePais(p.pais)),
          celda(dolares(p.valor)),
          celda(dolares(p.alAnio)),
          celda(dineroConSigno(gana), tonoDe(Math.round(gana / 1e6))),
          celda(porcentaje(100 * p.parte)),
          el('td', { class: 'ajena__acciones' }, vender(p, 0.5), vender(p, 1)),
        );
      }),
    ),
  );
}

/** Los países cuya deuda se puede comprar, en el orden elegido. */
function enVenta({ partida, pais, borrador }: OpcionesAjena): DeudaEnVenta[] {
  const todas = Object.keys(partida.paises).flatMap((id) => {
    const venta = deudaEnVenta(partida, pais, id);
    return venta ? [venta] : [];
  });
  const deuda = (v: DeudaEnVenta): number => partida.paises[v.pais]!.presupuesto!.deuda;
  const mayor = todas.reduce((n, v) => Math.max(n, deuda(v)), 0);
  // (Los que apenas deben nada no interesan.)
  const visibles = todas.filter((v) => deuda(v) > 0.0005 * mayor);
  const orden: Record<Orden, (x: DeudaEnVenta, y: DeudaEnVenta) => number> = {
    seguros: (x, y) => x.riesgo - y.riesgo || deuda(y) - deuda(x),
    // Lo que rinden, quitando lo que se espera perder.
    rinden: (x, y) => y.neto - x.neto,
    grandes: (x, y) => deuda(y) - deuda(x),
  };
  return visibles.sort(orden[borrador.orden]).slice(0, CUANTOS);
}

/** Comprar deuda de un país. */
function comprar(o: OpcionesAjena): HTMLElement[] {
  const { partida, estado, borrador } = o;
  const lista = enVenta(o);
  if (lista.length === 0) return [vacio(t(`${c}.nadie`))];
  const elegido = lista.find((v) => v.pais === borrador.pais) ?? lista[0]!;
  const ordenes = el(
    'div',
    { class: 'tenedores__intereses', role: 'group', 'aria-label': t(`${c}.orden`) },
    el('span', {}, t(`${c}.orden`)),
    ...ORDENES.map((id) => {
      const elegir = el(
        'button',
        { type: 'button', 'data-orden': id, 'aria-pressed': String(borrador.orden === id) },
        t(`${c}.ordenes.${id}`),
      );
      elegir.addEventListener('click', () => {
        sonar('pestana');
        borrador.orden = id;
        borrador.pais = null;
        o.alElegir();
      });
      return elegir;
    }),
  );
  const filas = el(
    'div',
    { class: 'ajena__lista', role: 'group', 'aria-label': t(`${c}.comprar`) },
    ...lista.map((v) => {
      const mercado = partida.paises[v.pais]!.mercado!;
      const fila = el(
        'button',
        {
          type: 'button',
          class: 'ajena__pais',
          'data-pais': v.pais,
          'aria-pressed': String(v.pais === elegido.pais),
        },
        banderaDe(v.pais),
        el('strong', {}, nombrePais(v.pais)),
        distintivoRating(mercado.rating),
        el('b', {}, porcentaje(100 * v.rinde)),
        el(
          'small',
          { 'data-tono': v.riesgo >= 0.08 ? 'mal' : 'neutro' },
          t(`${c}.riesgo`, { parte: porcentaje(100 * v.riesgo) }),
        ),
      );
      fila.addEventListener('click', () => {
        sonar('pestana');
        borrador.pais = v.pais;
        o.alElegir();
      });
      return fila;
    }),
  );
  return [
    ordenes,
    el('div', { class: 'ajena__cuerpo' }, filas, prepararCompra(o, estado, elegido)),
  ];
}

/** Cuánta deuda se compra de un país y lo que da. */
function prepararCompra(o: OpcionesAjena, estado: PaisConDatos, v: DeudaEnVenta): HTMLElement {
  const { borrador } = o;
  const propio = estado.presupuesto.tesoro.tipos.bonos10;
  const cabecera = el('h4', {}, banderaDe(v.pais), nombrePais(v.pais));
  const cuesta = nota(
    t(`${c}.cuesta`, { interes: porcentaje(100 * propio).replace(' ', '\u00a0') }),
  );
  // Lo que se gana de verdad: el interés, menos lo que se espera perder con su moneda y un impago.
  const dato = (id: string, valor: number, tono?: string): HTMLElement[] => [
    el('dt', {}, t(`${c}.cuentas.${id}`)),
    el('dd', tono ? { 'data-tono': tono } : {}, cambioPorCiento(valor)),
  ];
  const cuentas = el(
    'dl',
    { class: 'ajena__cuentas' },
    ...dato('interes', v.rinde),
    ...(v.moneda ? dato('moneda', -v.moneda) : []),
    ...dato('impago', v.neto - v.rinde + v.moneda),
    ...dato('neto', v.neto, v.neto > propio ? 'bien' : 'mal'),
  );
  if (v.maximo <= 0) {
    return el('div', { class: 'ajena__preparar' }, cabecera, vacio(t(`${c}.sinDinero`)));
  }
  const paga = (): number => Math.max(config.ajena.minimo, (borrador.parte / 100) * v.maximo);
  const previsto = el('div', { 'aria-live': 'polite' });
  const comprarla = boton(
    '',
    () => {
      sonar('subasta');
      o.decidir({ tipo: 'comprarDeuda', pais: v.pais, importe: paga() });
    },
    { class: 'boton boton--principal' },
  );
  const pintar = (): void => {
    const tendria = v.parte + paga() * v.porDolar;
    previsto.replaceChildren(
      cifras(
        cifra(t(`${c}.alAnio`), dolares(paga() * v.rinde)),
        cifra(
          t(`${c}.tendria`),
          porcentaje(100 * tendria),
          tendria >= config.presion.desde ? 'bien' : undefined,
        ),
      ),
    );
    comprarla.textContent = t(`${c}.comprarPor`, { dinero: dolares(paga()) });
  };
  const mando = crearDeslizador({
    etiqueta: t(`${c}.importe`),
    min: 5,
    max: 100,
    paso: 5,
    valor: borrador.parte,
    formato: () => dolares(paga()),
    alCambiar: (n) => {
      o.alMover(true);
      borrador.parte = n;
      pintar();
    },
    alSoltar: () => o.alMover(false),
  });
  pintar();
  return el(
    'div',
    { class: 'ajena__preparar' },
    cabecera,
    cuentas,
    mando.elemento,
    previsto,
    cuesta,
    el('div', { class: 'prestamos__pie' }, comprarla),
  );
}

const SONIDO_RESPUESTA = {
  bien: 'negociacionAcuerdo',
  regular: 'negociacionContraoferta',
  mal: 'negociacionRechazo',
} as const;

/** La respuesta a lo que se acaba de pedir: la sala, y cómo ha acabado. */
function respuestaDelPais({ pais, estado, borrador }: OpcionesAjena): HTMLElement | null {
  const { pedido } = borrador;
  const resultado = pedido && estado.pedido?.[pedido.pais]?.resultado;
  if (!pedido || !resultado) return null;
  if (!pedido.suena) sonar(SONIDO_RESPUESTA[resultado]);
  pedido.suena = true;
  return el(
    'div',
    { class: 'ajena__respuesta', 'data-resultado': resultado, role: 'status' },
    escenaCumbre(pais, pedido.pais, resultado === 'mal' ? 'ruptura' : 'acuerdo'),
    el(
      'p',
      {},
      el('strong', {}, `${nombrePais(pedido.pais)}: `),
      t(`juego.hechos.peticion.${resultado}`),
    ),
  );
}

/** Pedirle algo a un país que debe mucho. */
function presionar(o: OpcionesAjena): HTMLElement[] {
  const { partida, pais } = o;
  const desde = porCiento(config.presion.desde);
  const deudores = paisesQueDeben(partida, pais);
  if (deudores.length === 0) return [vacio(t(`${c}.sinInfluencia`, { parte: desde }))];
  return [
    ...[respuestaDelPais(o)].filter((x) => x !== null),
    el(
      'ul',
      { class: 'ajena__deudores' },
      ...deudores.map((id) => {
        const otro = partida.paises[id];
        if (!conDatos(otro)) return null;
        const impide = impedimentoPedir(partida, pais, id);
        const acepta = probabilidadDeQueAcepte(partida, pais, id);
        return el(
          'li',
          { 'data-pais': id },
          banderaDe(id),
          el(
            'span',
            {},
            el('strong', {}, nombrePais(id)),
            el(
              'small',
              {},
              t(`${c}.influencia`, {
                parte: porcentaje(100 * parteDelPais(otro.presupuesto, pais)),
              }),
            ),
          ),
          impide
            ? el(
                'small',
                { class: 'ajena__espera' },
                t(`${c}.impide.${impide}`, {
                  fecha:
                    impide === 'hacePoco' ? formatearFechaLarga(o.estado.pedido![id]!.hasta) : '',
                }),
              )
            : el(
                'span',
                { class: 'ajena__pedidos' },
                el('small', {}, t(`${c}.acepta`, { parte: porCiento(acepta) })),
                ...PEDIDOS.map((pide) =>
                  boton(
                    t(`${c}.pedidos.${pide}.nombre`),
                    () => {
                      sonar('boton');
                      o.borrador.pedido = { pais: id, suena: false };
                      o.decidir({ tipo: 'pedir', pais: id, pide });
                    },
                    {
                      class: 'boton boton--pequeno',
                      'data-pide': pide,
                      title: t(`${c}.pedidos.${pide}.gana`),
                    },
                  ),
                ),
              ),
        );
      }),
    ),
  ];
}

/** El panel entero. */
export function panelAjena(o: OpcionesAjena): HTMLElement {
  const cartera = carteraDeDeuda(o.partida, o.pais);
  const apartado = (id: string, ...hijos: Hijo[]): HTMLElement =>
    el(
      'section',
      { class: 'tenedores__apartado', 'data-apartado': id },
      titulo(t(`${c}.${id}`)),
      nota(t(`${c}.${id}Ayuda`, { parte: porCiento(config.presion.desde) })),
      ...hijos,
    );
  return el(
    'div',
    { class: 'tenedores ajena' },
    nota(t(`${c}.intro`)),
    ...(cartera.length > 0 ? [resumen(cartera), tablaDeLaCartera(o, cartera)] : []),
    apartado('comprar', ...comprar(o)),
    apartado('presionar', ...presionar(o)),
  );
}
