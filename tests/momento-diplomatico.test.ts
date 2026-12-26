// @vitest-environment happy-dom
/** Las escenas de las visitas, las cumbres y las firmas, y su ventana (Fase 59, tarea f59-t4). */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { CABEN, escenaMesa } from '../src/av/escena-mesa';
import { COMO_VISITA, escenaVisita } from '../src/av/escena-visita';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { Acontecimiento } from '../src/sim/acontecimientos';
import type { HechoDiplomacia } from '../src/sim/decidir-diplomacia';
import { crearPartida } from '../src/sim/partida';
import { TEMAS_CUMBRE } from '../src/sim/viajes';
import { cerrarVentanas } from '../src/ui/componentes/ventana';
import { escenaDe, mostrarMomento } from '../src/ui/momento-diplomatico';

const lista = (JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises)
  .paises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
const partida = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 62 },
  lista,
  gobiernos,
);
const hecho = (tipo: string, diplomacia: HechoDiplomacia): Acontecimiento =>
  ({
    ...{ id: 'h1', tipo, pais: 'ESP', fecha: '2010-03-01', intensidad: 2, coste: 3e6, danos: 0 },
    ...{ fallecidos: 0, pib: 0, popularidad: 0.6, diplomacia },
  }) as unknown as Acontecimiento;
const banderas = (escena: Element): string[] =>
  [...escena.querySelectorAll('image')].map((x) => x.getAttribute('href')!);
afterEach(() => {
  cerrarVentanas();
  document.body.replaceChildren();
});

describe('las escenas', () => {
  it.each(COMO_VISITA)(
    'una visita que va %s: las banderas de los dos y cómo se saludan',
    (como) => {
      const escena = escenaVisita('FRA', 'ESP', como);
      const suyas = banderas(escena).join(' ').toLowerCase();
      expect(suyas).toContain('fra');
      expect(suyas).toContain('esp');
      expect(escena.querySelectorAll('.escena-visita__brazo')).toHaveLength(
        como === 'bien' ? 2 : como === 'regular' ? 1 : 0,
      );
      expect(Boolean(escena.querySelector('.escena-visita__lluvia'))).toBe(como === 'mal');
      expect(escena.outerHTML).not.toMatch(/NaN|undefined/);
    },
  );

  it.each(TEMAS_CUMBRE)('una cumbre sobre %s: un sitio y una bandera por país', (tema) => {
    const paises = ['ESP', 'FRA', 'DEU', 'ITA', 'PRT', 'GBR'];
    const bien = escenaMesa(paises, tema, 'bien');
    expect(banderas(bien)).toHaveLength(6);
    expect(bien.querySelectorAll('.escena-mesa__persona')).toHaveLength(6);
    expect(bien.querySelector('.escena-mesa__documento')).not.toBeNull();
    const mal = escenaMesa(paises, tema, 'mal');
    expect(mal.querySelectorAll('.escena-mesa__silla').length).toBeGreaterThan(0);
    expect(mal.querySelector('.escena-mesa__documento')).toBeNull();
    expect(bien.outerHTML + mal.outerHTML).not.toMatch(/NaN|undefined/);
  });

  it('en la mesa no caben más de la cuenta, y con dos países tampoco se rompe', () => {
    const muchos = Object.keys(lista).slice(0, 25);
    expect(banderas(escenaMesa(muchos, 'paz', 'regular'))).toHaveLength(CABEN);
    expect(escenaMesa(['ESP', 'FRA'], 'paz', 'bien').outerHTML).not.toMatch(/NaN|undefined/);
  });
});

describe('la ventana', () => {
  it.each<[string, HechoDiplomacia, string]>([
    [
      'visitaOficial',
      { con: 'FRA', sentido: 'va', motivo: 'comercio', dice: 'cordial', como: 'bien' },
      '.escena-visita',
    ],
    [
      'cumbre',
      { con: 'ESP', sede: 'ESP', tema: 'clima', como: 'mal', quienes: ['FRA', 'DEU'] },
      '.escena-mesa',
    ],
    ['pactoFirmado', { con: 'BRA', pacto: 'tecnologia' }, '.escena-firma'],
    ['relacionesVuelven', { con: 'MAR', como: 'bien' }, '.escena-firma'],
    ['mediaConflicto', { con: 'ARG', y: 'GBR', como: 'bien' }, '.escena-firma'],
  ])('%s: el dibujo, lo que ha pasado y cómo queda la relación', (tipo, datos, escena) => {
    expect(mostrarMomento(partida, hecho(tipo, datos))).toBe(true);
    const sitio = document.querySelector(`[data-momento="${tipo}"]`)!;
    expect(sitio.querySelector(escena)).not.toBeNull();
    expect(sitio.textContent).not.toMatch(/juego\.|\{\w+\}|undefined|NaN|\bPIB\b/);
    expect(sitio.textContent!.includes('Relación con')).toBe(
      tipo !== 'mediaConflicto' && datos.con !== 'ESP',
    );
  });

  it('las demás noticias no la tienen', () => {
    expect(escenaDe(hecho('tension', { con: 'MAR', paso: 1, pasoAntes: 0 }))).toBeNull();
    expect(escenaDe(hecho('relacionesVuelven', { con: 'MAR', como: 'mal' }))).toBeNull();
    expect(escenaDe(hecho('mediaConflicto', { con: 'ARG', y: 'GBR', como: 'mal' }))).toBeNull();
    expect(mostrarMomento(partida, hecho('embajada', { con: 'MAR', nivel: 2, antes: 1 }))).toBe(
      false,
    );
  });
});
