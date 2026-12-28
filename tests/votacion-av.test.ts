// @vitest-environment happy-dom
/** Los emblemas de las organizaciones y la sala de votación (Fase 61, tarea f61-t4). */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { escenaVotacion, sitiosDeLaSala, type AsientoVotacion } from '../src/av/escena-votacion';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { Acontecimiento } from '../src/sim/acontecimientos';
import { crearAzar } from '../src/sim/azar';
import { presentar, votar } from '../src/sim/decidir-propuestas';
import { ORGS } from '../src/sim/organizaciones';
import { crearPartida, type Partida } from '../src/sim/partida';
import { emblemaOrg } from '../src/ui/componentes/emblema-org';
import { cerrarVentanas } from '../src/ui/componentes/ventana';
import config from '../src/ui/config/emblemas-organizaciones.json';
import type { OpcionesDiplomacia } from '../src/ui/diplomacia-vista';
import { mostrarMomento } from '../src/ui/momento-diplomatico';
import { mirarOrg } from '../src/ui/nombres-organizaciones';
import { vistaVotaciones } from '../src/ui/votaciones-vista';

const leer = <T>(cual: string): T =>
  JSON.parse(readFileSync(`public/data/${cual}.json`, 'utf8')) as T;
const nueva = (): Partida =>
  crearPartida(
    { paisId: 'FRA', dificultad: 'normal', eventosHistoricos: false, semilla: 61 },
    leer<ConjuntoPaises>('paises-2010').paises,
    leer<{ paises: Parameters<typeof crearPartida>[2] }>('gobiernos-2010').paises,
  );

describe('los emblemas de las organizaciones', () => {
  it('cada una tiene el suyo, y no hay dos iguales', () => {
    expect(Object.keys(config.emblemas).sort()).toEqual([...ORGS].sort());
    const vistos = ORGS.map((org) => emblemaOrg(org).innerHTML);
    expect(new Set(vistos).size).toBe(ORGS.length);
    for (const x of vistos) {
      expect(x).not.toMatch(/undefined|NaN/);
      expect((x.match(/<path/g) ?? []).length).toBeGreaterThan(1);
    }
    const colores = Object.values(config.emblemas).map((x) => x.color);
    expect(new Set(colores).size).toBe(colores.length);
  });
});

describe('la sala de votación', () => {
  const asientos = (n: number): AsientoVotacion[] =>
    Array.from({ length: n }, (_, i) => ({
      pais: `P${i}`,
      voto: i % 3 === 0 ? 'no' : i % 3 === 1 ? 'si' : 'abs',
    }));

  it('caben todos los países, sin salirse ni taparse', () => {
    for (const n of [1, 4, 8, 15, 27, 34, 53, 153, 192]) {
      const sitios = sitiosDeLaSala(n);
      expect(sitios, String(n)).toHaveLength(n);
      for (const { x, y, ancho } of sitios) {
        expect(x - ancho / 2, String(n)).toBeGreaterThan(0);
        expect(x + ancho / 2, String(n)).toBeLessThan(640);
        expect(y - ancho / 2, String(n)).toBeGreaterThan(0);
        expect(y + ancho / 3, String(n)).toBeLessThan(200);
      }
      for (const [i, a] of sitios.entries())
        for (const b of sitios.slice(i + 1))
          expect(Math.hypot(a.x - b.x, a.y - b.y), String(n)).toBeGreaterThan(0.75 * a.ancho);
    }
  });

  it('los votos se juntan por lados, y los que vetan se ven', () => {
    const sala = escenaVotacion({
      ...{ org: 'onu', momento: 'resultado', sale: false },
      asientos: asientos(15).map((x) => ({ ...x, veta: x.pais === 'P0' })),
    });
    const votos = [...sala.querySelectorAll('.escena-votacion__asiento')].map((x) =>
      x.getAttribute('data-voto'),
    );
    expect(votos).toEqual(
      [...votos].sort((a, b) => 'sian'.indexOf(a![0]!) - 'sian'.indexOf(b![0]!)),
    );
    expect(sala.querySelectorAll('.escena-votacion__veto')).toHaveLength(1);
    expect(sala.getAttribute('data-sale')).toBe('false');
    expect([...sala.querySelectorAll('text')].slice(0, 3).map((x) => x.textContent)).toEqual([
      '5',
      '5',
      '5',
    ]);
  });
});

describe('en las pantallas', () => {
  afterEach(() => {
    cerrarVentanas();
    document.body.replaceChildren();
    vi.useRealTimers();
  });

  it('antes de votar se ve la sala, y después se puede volver a ver el recuento', async () => {
    const partida = nueva();
    presentar(partida, 'USA', { org: 'onu', tipo: 'condena', a: 'PRK' }, partida.fecha);
    presentar(partida, 'DEU', { org: 'ue', tipo: 'acuerdo', acuerdo: 'banca' }, partida.fecha);
    mirarOrg(partida, 'onu');
    const abrir = (): HTMLElement => {
      const { elemento } = vistaVotaciones({
        partida,
        decidir: vi.fn(),
      } as unknown as OpcionesDiplomacia);
      document.body.replaceChildren(elemento);
      return elemento;
    };
    expect(abrir().querySelector('[data-momento="antes"]')).toBeTruthy();
    const hecho = votar(partida, partida.propuestasOrg![0]!, crearAzar(1));
    const vista = abrir();
    expect(vista.querySelector('[data-momento="resultado"]')).toBeNull();
    vista.querySelector<HTMLElement>('[data-foco^="pasada-"]')!.click();
    expect(vista.querySelector('[data-momento="resultado"]')).toBeTruthy();
    // (Y la noticia abre la sala, con el botón para ir a ella.)
    vi.useFakeTimers();
    const alPulsar = vi.fn();
    const suya = { ...hecho, pais: 'FRA' } as Acontecimiento;
    expect(mostrarMomento(partida, suya, { texto: 'Ver', alPulsar })).toBe(true);
    const ventana = document.querySelector('.ventana')!;
    expect(ventana.querySelector('.escena-votacion')).toBeTruthy();
    await vi.advanceTimersByTimeAsync(4000);
    ventana.querySelector<HTMLElement>('.boton--principal')!.click();
    expect(alPulsar).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1000);
    expect(document.querySelector('.ventana .escena-votacion')).toBeNull();
  });
});
