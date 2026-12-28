// @vitest-environment happy-dom
/** Los cambios de las relaciones en el mapa (Fase 58, tarea f58-t4). */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { Acontecimiento } from '../src/sim/acontecimientos';
import { decidirImagen } from '../src/sim/decidir-imagen';
import { sumarMeses } from '../src/sim/efectos';
import { crearPartida, type Partida } from '../src/sim/partida';
import { apuntarEntre } from '../src/sim/relaciones';
import { cambiosDeRelacion, crearCambiosDeRelacion, DURA } from '../src/ui/relaciones-mapa';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
const base = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 58 },
  conjunto.paises,
  gobiernos,
);
const nueva = (): Partida => structuredClone(base);
const mapa = {
  enlacesDePaises: (_: string, a: string): [[number, number], [number, number]][] =>
    // (Un país que no se ve.)
    a === 'NZL'
      ? []
      : [
          [
            [10, 10],
            [200, 80],
          ],
        ],
};

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('los cambios de las relaciones', () => {
  it('solo cuentan los que se notan, de más a menos, y no más de seis', () => {
    const antes = new Map([...'ABCDEFGHI'].map((x) => [x, 10] as const));
    const ahora = new Map([...'ABCDEFGHI'].map((x, i) => [x, 10 + (i % 2 ? i : -i)] as const));
    const cambios = cambiosDeRelacion(antes, ahora);
    expect(cambios.map((x) => x.pais).join('')).toBe('IHGFED');
    expect(cambios[0]!.puntos).toBe(-8);
    expect(cambiosDeRelacion(ahora, ahora)).toEqual([]);
  });
  it('al empezar otro mes sale una línea por cada uno, y se va sola', () => {
    const partida = nueva();
    const { elemento, refrescar } = crearCambiosDeRelacion(mapa, partida);
    expect(refrescar()).toEqual([]);
    apuntarEntre(partida, 'ESP', 'MAR', { tipo: 'regalo', puntos: 5, meses: 24 });
    apuntarEntre(partida, 'ESP', 'CUB', { tipo: 'critica', puntos: -4, meses: 24 });
    apuntarEntre(partida, 'ESP', 'NZL', { tipo: 'critica', puntos: -3, meses: 24 });
    partida.fecha = sumarMeses(partida.fecha, 1);
    expect(refrescar().map((x) => x.pais)).toEqual(['MAR', 'CUB', 'NZL']);
    expect(refrescar()).toEqual([]);
    const lineas = [...elemento.querySelectorAll('[data-cambio]')];
    expect(lineas.map((x) => x.getAttribute('data-cambio'))).toEqual([
      'mejora',
      'empeora',
      'empeora',
    ]);
    expect(lineas.map((x) => x.hasAttribute('hidden'))).toEqual([false, false, true]);
    expect(lineas[0]!.querySelector('text')!.textContent).toMatch(/^\+\d+$/);
    expect(lineas[1]!.querySelector('text')!.textContent).toMatch(/^−\d+$/);
    expect(lineas[0]!.querySelector('path')!.getAttribute('d')).toMatch(/^M10 10Q/);
    vi.advanceTimersByTime(DURA + 1);
    expect(elemento.childElementCount).toBe(0);
  });
  it('una decisión propia se ve en el momento', () => {
    const partida = nueva();
    partida.paises.EGY!.historial = [
      {
        ...{ id: 'h-egy', tipo: 'disturbios', pais: 'EGY', fecha: partida.fecha, intensidad: 4 },
        ...{ lugar: 0, fallecidos: 0, danos: 0, coste: 0, pib: 0, popularidad: 0 },
      } as Acontecimiento,
    ];
    const { refrescar } = crearCambiosDeRelacion(mapa, partida);
    decidirImagen(partida, 'ESP', { pronuncia: { hecho: 'h-egy', pais: 'EGY', favor: false } });
    expect(refrescar()[0]).toMatchObject({ pais: 'EGY', puntos: -7 });
  });
});
