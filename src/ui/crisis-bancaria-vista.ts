/**
 * La crisis de un banco propio (tarea f28-t2): cómo está el banco y las cinco salidas, cada una con lo
 * que cuesta en dinero, deuda, empleos, popularidad y riesgo de pánico; y, al decidir, cómo ha acabado.
 * Lo calcula y lo aplica el motor (src/sim/crisis-bancaria.ts).
 */
import { icono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares, enteros } from '../compartido/formato';
import { t } from '../i18n';
import type { Acontecimiento, PaisConDatos } from '../sim/acontecimientos';
import { prestado, solvencia } from '../sim/banca';
import {
  agujeroDe,
  bancoDelHecho,
  preverBanco,
  tamanoDe,
  type PrevisionBanco,
  type SalidaBanco,
} from '../sim/crisis-bancaria';
import type { Partida } from '../sim/partida';
import { el, type Hijo } from './dom';
import { conSigno, nombrePais } from './hechos-vista';
import { nombreDelBanco } from './nombres-bancos';
import './estilos/respuesta.css';
import './estilos/bancos.css';

const ORDEN: readonly SalidaBanco[] = ['inyectar', 'nacionalizar', 'vender', 'accionistas', 'caer'];
const unDecimal = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });
const parte = (n: number): string => `${unDecimal.format(100 * n)} %`;
const c = 'juego.respuesta.banco';

const nota = (texto: string): HTMLElement => el('p', { class: 'respuesta__nota' }, texto);

/** Lo que trae una salida, en cinco cifras que se comparan de una a otra. */
function cifras(p: PrevisionBanco, deuda: number): HTMLElement {
  const datos: [string, string, boolean][] = [
    ['coste', p.coste > 0 ? dolares(p.coste) : '0', p.coste > 0],
    ['deuda', p.coste > 0 && deuda > 0 ? `+${parte(p.coste / deuda)}` : '=', p.coste > 0],
    ['empleos', p.empleos > 0 ? `−${enteros(p.empleos)}` : '=', p.empleos > 0],
    ['popularidad', conSigno(p.popularidad), p.popularidad < -0.05],
    ['panico', parte(Math.round(p.panico * 100) / 100), p.panico >= 0.15],
  ];
  return el(
    'span',
    { class: 'salida-banco__cifras' },
    ...datos.map(([id, valor, mal]) =>
      el(
        'span',
        { 'data-cifra': id, 'data-tono': mal ? 'mal' : 'neutro' },
        el('small', {}, t(`${c}.cifras.${id}`)),
        el('b', {}, valor),
      ),
    ),
  );
}

/** Lo que pasa con cada salida, con palabras. */
function descripcion(pais: string, salida: SalidaBanco, p: PrevisionBanco): string {
  return t(`${c}.salidas.${salida}`, {
    comprador: p.compra === undefined ? '' : nombreDelBanco(pais, p.compra),
    pagan: dolares(p.pagan),
    credito: dolares(p.credito),
  });
}

/** Cómo está el banco y entre qué se elige. */
export function crisisDelBanco(
  partida: Partida,
  hecho: Acontecimiento,
  decidir: (salida: SalidaBanco) => void,
): Hijo[] {
  const { pais } = hecho;
  const estado = partida.paises[pais] as PaisConDatos;
  const b = bancoDelHecho(partida, hecho);
  if (!b || !estado.banca) return [];
  const { banca, economia, presupuesto } = estado;
  const botones = ORDEN.map((salida) => {
    const previsto = preverBanco(partida, hecho, salida);
    const boton = el(
      'button',
      { type: 'button', 'data-opcion': salida, disabled: previsto === null },
      el('strong', {}, t(`juego.respuesta.opciones.${salida}`)),
      el('span', {}, previsto ? descripcion(pais, salida, previsto) : t(`${c}.sinComprador`)),
      previsto?.socio
        ? el(
            'span',
            { class: 'salida-banco__socio' },
            t(`${c}.${salida === 'nacionalizar' ? 'socioSigue' : 'socioPierde'}`, {
              dinero: dolares(previsto.socio),
            }),
          )
        : null,
      previsto ? cifras(previsto, presupuesto.deuda) : null,
    );
    boton.addEventListener('click', () => decidir(salida));
    return el('li', {}, boton);
  });
  return [
    el(
      'section',
      { class: 'respuesta__apartado' },
      el('h3', {}, t('juego.respuesta.protesta.titulo')),
      nota(
        t(`${c}.situacion`, {
          prestado: dolares(prestado(b) * economia.nivelPrecios),
          tamano: parte(Math.round(tamanoDe(banca, b) * 100) / 100),
          capital: parte(solvencia(b) / 100),
          exigido: parte(banca.exigido / 100),
          falta: dolares(agujeroDe(banca, b) * economia.nivelPrecios),
        }),
      ),
      el('ul', { class: 'respuesta__opciones respuesta__opciones--banco' }, ...botones),
      nota(t(`${c}.sinDecidir`)),
    ),
  ];
}

/** La de un banco grande de otro país, mientras dura: dónde se le puede prestar dinero. */
export const crisisAjena = (hecho: Acontecimiento): Hijo[] => [
  nota(
    t(`${c}.ajena`, {
      pais: nombrePais(hecho.pais),
      fecha: formatearFechaLarga(hecho.emergencia!.limite),
    }),
  ),
];

/** Quién pierde fuera por la crisis, y cuánto. */
export function listaDeContagio(
  hecho: Acontecimiento,
  ver?: (hecho: Acontecimiento) => void,
): HTMLElement | null {
  if (!hecho.contagia?.length) return null;
  const boton = el(
    'button',
    { class: 'respuesta__mapa', type: 'button' },
    icono('mundo'),
    t(`${c}.verContagio`),
  );
  boton.addEventListener('click', () => ver?.(hecho));
  return el(
    'section',
    { class: 'respuesta__apartado' },
    el('h3', {}, t(`${c}.contagio`)),
    el(
      'ul',
      { class: 'respuesta__ayudas' },
      ...hecho.contagia.map(({ pais, dinero }) =>
        el('li', {}, el('span', {}, nombrePais(pais)), el('strong', {}, `−${dolares(dinero)}`)),
      ),
    ),
    ver ? boton : null,
  );
}

/** Cómo ha acabado. */
export function balanceDelBanco(hecho: Acontecimiento): Hijo[] {
  // (Lo que se ha decidido, y el pánico, ya se cuentan arriba.)
  const { panico, prestamo } = hecho.emergencia!;
  return panico || prestamo ? [] : [nota(t(`${c}.calma`))];
}
