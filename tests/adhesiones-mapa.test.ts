// @vitest-environment happy-dom
/** Las entradas y salidas de las organizaciones en el mapa (Fase 62, tarea f62-t4). */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { cambiarOrg } from '../src/sim/decidir-miembros';
import { quienDirige } from '../src/sim/organizaciones';
import { crearPartida, type Partida } from '../src/sim/partida';
import { crearAdhesiones, DURA } from '../src/ui/adhesiones-mapa';

const { paises } = JSON.parse(
  readFileSync('public/data/paises-2010.json', 'utf8'),
) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
const base = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 62 },
  paises,
  gobiernos,
);
const pedidos: string[] = [];
const mapa = {
  enlacesDePaises: (de: string, a: string): [[number, number], [number, number]][] => {
    pedidos.push(`${de} ${a}`);
    // (Uno que no se ve.)
    return a === 'NZL'
      ? []
      : [
          [
            [10, 10],
            [200, 80],
          ],
        ];
  },
};
beforeEach(() => {
  vi.useFakeTimers();
  pedidos.length = 0;
});
afterEach(() => void vi.useRealTimers());

describe('las entradas y salidas en el mapa', () => {
  const nueva = (): Partida => structuredClone(base);
  it('sin cambios no sale nada; al cambiar los miembros, uno por cada uno, y se van solos', () => {
    const partida = nueva();
    const { elemento, refrescar } = crearAdhesiones(mapa, partida);
    expect(refrescar()).toEqual([]);
    cambiarOrg(partida, 'ue', {
      entran: { HRV: '2013-07-01' },
      salen: { GBR: '2013-07-01' },
      suspendidos: { HUN: '2013-07-01' },
    });
    expect(refrescar()).toEqual([
      { org: 'ue', pais: 'HRV', que: 'entra' },
      { org: 'ue', pais: 'GBR', que: 'sale' },
      { org: 'ue', pais: 'HUN', que: 'suspende' },
    ]);
    expect(refrescar()).toEqual([]);
    const hay = [...elemento.querySelectorAll<SVGElement>('[data-pasa]')];
    expect(hay.map((x) => [x.getAttribute('data-pasa'), x.textContent])).toEqual([
      ['entra', 'Entra en la Unión Europea'],
      ['sale', 'Deja la Unión Europea'],
      ['suspende', 'La Unión Europea le quita el voto'],
    ]);
    // (La línea sale del país que dirige la organización.)
    expect(pedidos).toContain(`${quienDirige(partida, 'ue').pais} HRV`);
    expect(hay[0]!.querySelector('path')!.getAttribute('d')).toMatch(/^M/);
    cambiarOrg(partida, 'ue', { suspendidos: { HUN: '' } });
    expect(refrescar()).toEqual([{ org: 'ue', pais: 'HUN', que: 'readmite' }]);
    vi.advanceTimersByTime(DURA);
    expect(elemento.childElementCount).toBe(0);
  });
  it('primero, el propio país; y no se dibuja uno que no se ve', () => {
    const partida = nueva();
    const { elemento, refrescar } = crearAdhesiones(mapa, partida);
    cambiarOrg(partida, 'otan', { entran: { NZL: '2010-02-01' }, salen: { ESP: '2010-02-01' } });
    expect(refrescar().map((x) => x.pais)).toEqual(['ESP', 'NZL']);
    const [yo, otro] = [...elemento.querySelectorAll('[data-pasa]')];
    expect([yo!.hasAttribute('hidden'), otro!.hasAttribute('hidden')]).toEqual([false, true]);
  });
});
