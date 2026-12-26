/**
 * Quién vende y quién compra un producto, en el mapa (tarea f57-a8): la capa «Productos» da a cada país la parte que tiene de
 * todo lo que se vende (o se compra) en el mundo. El producto se escoge en la leyenda o en el mercado mundial.
 */
import { icono } from '../av/iconos';
import { t } from '../i18n';
import { BIENES, type Bien } from '../sim/bienes';
import { mercadoDe } from '../sim/mercado-mundial';
import type { Partida } from '../sim/partida';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import { iconoBien, nombreBien } from './nombres-bienes';

const v = 'juego.mercadoMundial.enElMapa';
const LADOS = ['venden', 'compran'] as const;
type Lado = (typeof LADOS)[number];
let elegido: Bien = 'cereales';
let lado: Lado = 'venden';
/** Deja escogido un producto antes de poner la capa. */
export function mirarProductoEnElMapa(bien: Bien, como: Lado = 'venden'): void {
  if (BIENES.includes(bien)) elegido = bien;
  lado = como;
}
let cuenta: { clave: string; partes: Map<string, number> } | null = null;
function partes(partida: Partida): Map<string, number> {
  const clave = `${partida.id}|${partida.fecha.slice(0, 7)}|${elegido}|${lado}`;
  if (cuenta?.clave !== clave) {
    const lista = mercadoDe(partida, elegido)[lado];
    cuenta = { clave, partes: new Map(lista.map(({ pais, parte }) => [pais, 100 * parte])) };
  }
  return cuenta.partes;
}
/** La parte del mundo que vende (o compra) un país del producto que se mira (%). */
export const parteDelProducto = (partida: Partida, pais: string): number =>
  partes(partida).get(pais) ?? 0;
export const unidadDelProducto = (): string => t(`${v}.unidad.${lado}`);

/** En la leyenda: qué producto se mira, y si es lo que se vende o lo que se compra. */
export function elegirProducto(alCambiar: () => void): HTMLElement {
  const lista = el(
    'select',
    { class: 'leyenda__recurso', 'aria-label': t(`${v}.producto`) },
    ...[...BIENES]
      .sort((a, b) => nombreBien(a).localeCompare(nombreBien(b), 'es'))
      .map((bien) =>
        el(
          'option',
          { value: bien, ...(bien === elegido ? { selected: '' } : {}) },
          nombreBien(bien),
        ),
      ),
  );
  lista.addEventListener('change', () => {
    elegido = lista.value as Bien;
    sonar('capa');
    alCambiar();
  });
  return el(
    'div',
    { class: 'leyenda__elegir' },
    el('span', { class: 'leyenda__icono' }, icono(iconoBien(elegido))),
    lista,
    el(
      'div',
      { class: 'leyenda__mirar', role: 'group', 'aria-label': t(`${v}.dato`) },
      ...LADOS.map((como) => {
        const boton = el(
          'button',
          { type: 'button', class: 'boton', 'aria-pressed': String(como === lado) },
          t(`${v}.${como}`),
        );
        boton.addEventListener('click', () => {
          if (como === lado) return;
          lado = como;
          sonar('capa');
          alCambiar();
        });
        return boton;
      }),
    ),
  );
}
