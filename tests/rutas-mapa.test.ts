// @vitest-environment happy-dom
/** Las rutas por mar y los productos en el mapa (tarea f57-a8). */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { caminoVisible, camaraInicial } from '../src/map/camara';
import { ALTO_MUNDO, ANCHO_MUNDO } from '../src/map/proyeccion';
import { sumarDias } from '../src/sim/efectos';
import { crearPartida, type Partida } from '../src/sim/partida';
import { PASOS, puntoDe } from '../src/sim/rutas';
import {
  elegirProducto,
  mirarProductoEnElMapa,
  parteDelProducto,
  unidadDelProducto,
} from '../src/ui/producto-mapa';
import { crearPasosMapa, largoDe, lineaSuave, rutaDibujada } from '../src/ui/rutas-mapa';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
const deEsp = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: false, semilla: 5838 },
  conjunto.paises,
  gobiernos,
);
let n = 0;
const nueva = (): Partida => ({ ...structuredClone(deEsp), id: `p-rutas-mapa-${n++}` });
const corta = (partida: Partida, paso: 'suez' | 'panama'): void => {
  partida.rutas!.cortes.push({
    ...{ paso, por: 'accidente', cuanto: 1 },
    desde: partida.fecha,
    hasta: sumarDias(partida.fecha, 60),
  });
};

describe('las rutas en el mapa', () => {
  it('van por el canal; si se cierra, dan el rodeo o esperan delante', () => {
    const partida = nueva();
    const suez = puntoDe('suez');
    expect(rutaDibujada(partida, 'ESP', 'ESP', 'FRA')).toBeNull();
    const normal = rutaDibujada(partida, 'ESP', 'CHN', 'ESP')!;
    expect(normal.sitios).toContainEqual(suez);
    expect(normal.espera).toBeUndefined();
    corta(partida, 'suez');
    const rodeo = rutaDibujada(partida, 'ESP', 'CHN', 'ESP')!;
    expect(rodeo.sitios).not.toContainEqual(suez);
    partida.paises.ESP!.comercio!.rutas = { rumbo: { suez: 'seguir' } };
    const espera = rutaDibujada(partida, 'ESP', 'CHN', 'ESP')!;
    expect(espera.sitios[espera.espera! - 1]).toEqual(suez);
  });
  it('una línea suave empieza y acaba donde debe', () => {
    const d = lineaSuave([
      [0, 0],
      [100, 0],
      [100, 100],
    ]);
    expect(d).toMatch(/^M0\.0 0\.0L84\.0 0\.0Q100\.0 0\.0 100\.0 16\.0L100\.0 100\.0$/);
    expect(
      largoDe([
        [0, 0],
        [3, 4],
      ]),
    ).toBe(5);
    expect(lineaSuave([[1, 1]])).toBe('');
  });
  it('por el Pacífico no dan la vuelta al mundo por el otro lado', () => {
    const camara = camaraInicial(1280, 720);
    const camino = caminoVisible(camara, [
      [ANCHO_MUNDO * 0.95, ALTO_MUNDO / 2],
      [ANCHO_MUNDO * 0.05, ALTO_MUNDO / 2],
    ])!;
    const ancho = Math.abs(camino[1]![0] - camino[0]![0]);
    expect(ancho).toBeCloseTo(0.1 * ANCHO_MUNDO * camara.k, 0);
  });
  it('los pasos cortados se ven siempre; los demás, con la capa', () => {
    const partida = nueva();
    let capa = false;
    const abrir = vi.fn();
    const pasos = crearPasosMapa(
      { puntosEnPantalla: (lat, lon) => (lon > 100 ? [] : [[lon, lat]]) },
      partida,
      () => capa,
      abrir,
    );
    pasos.refrescar();
    expect(pasos.elemento.childElementCount).toBe(0);
    corta(partida, 'suez');
    pasos.refrescar();
    const suya = pasos.elemento.querySelector<HTMLElement>('[data-paso="suez"]')!;
    expect(suya.dataset.estado).toBe('cortado');
    expect(suya.title).toContain('Canal de Suez');
    suya.click();
    expect(abrir).toHaveBeenCalledWith('suez');
    capa = true;
    pasos.refrescar();
    expect(pasos.elemento.childElementCount).toBe(PASOS.length);
    expect(pasos.elemento.querySelector<HTMLElement>('[data-paso="malaca"]')!.hidden).toBe(true);
  });
});

describe('la capa de un producto', () => {
  it('da a cada país su parte del mundo, vendiendo o comprando', () => {
    const partida = nueva();
    mirarProductoEnElMapa('cereales');
    const vende = parteDelProducto(partida, 'USA');
    const japon = parteDelProducto(partida, 'JPN');
    expect(vende).toBeGreaterThan(10);
    mirarProductoEnElMapa('cereales', 'compran');
    expect(parteDelProducto(partida, 'USA')).toBeLessThan(vende);
    expect(parteDelProducto(partida, 'JPN')).toBeGreaterThan(japon + 2);
    expect(unidadDelProducto()).toContain('compra');
  });
  it('se escoge en la leyenda', () => {
    mirarProductoEnElMapa('cereales');
    const cambia = vi.fn();
    const pieza = elegirProducto(cambia);
    expect(pieza.querySelector('option[selected]')!.getAttribute('value')).toBe('cereales');
    const lista = pieza.querySelector('select')!;
    lista.value = 'vino';
    lista.dispatchEvent(new Event('change'));
    expect(cambia).toHaveBeenCalledOnce();
    expect(parteDelProducto(nueva(), 'FRA')).toBeGreaterThan(5);
    pieza.querySelectorAll('button')[1]!.click();
    expect(cambia).toHaveBeenCalledTimes(2);
    expect(unidadDelProducto()).toContain('compra');
  });
});
