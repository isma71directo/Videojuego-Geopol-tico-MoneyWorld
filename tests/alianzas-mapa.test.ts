// @vitest-environment happy-dom
/** La capa «Alianzas» (Fase 62, tarea f62-t3): miembros, suspendidos, los que quieren entrar, los que se van, y los aliados. */
import { readFileSync } from 'node:fs';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { capaPorId, colorDe, colorearCapa, COLOR_SIN_RESERVAS } from '../src/map/capas';
import { distancia, simularDaltonismo, type Daltonismo } from '../src/map/rampas';
import { avisarDeLaSalida, cambiarOrg } from '../src/sim/decidir-miembros';
import { miembrosDe, ORGS } from '../src/sim/organizaciones';
import { crearPartida, type Partida } from '../src/sim/partida';
import {
  claseEnElMapa,
  elegirAlianza,
  mirarAlianza,
  pieDeAlianzas,
  textoDeClase,
} from '../src/ui/alianzas-mapa';
import { contenidoLeyenda, textoValorCapa } from '../src/ui/leyenda';
import { reemplazar } from '../src/ui/dom';

const { paises } = JSON.parse(
  readFileSync('public/data/paises-2010.json', 'utf8'),
) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
let hecha: Partida;
beforeAll(() => {
  hecha = crearPartida(
    { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: false, semilla: 5 },
    paises,
    gobiernos,
  );
});
const capa = capaPorId('alianzas')!;
const como = (partida: Partida, pais: string, de = 'ESP'): string =>
  textoDeClase(claseEnElMapa(partida, de, pais));

describe('la capa de las alianzas', () => {
  let partida: Partida;
  beforeEach(() => {
    partida = structuredClone(hecha);
    mirarAlianza('otan');
  });
  it('pinta a los miembros de la organización que se escoge, y a los territorios de una alianza militar', () => {
    for (const org of ORGS) {
      mirarAlianza(org);
      for (const id of miembrosDe(partida, org))
        expect(como(partida, id), `${org} ${id}`).toMatch(/Miembro|Suspendido/);
      expect(pieDeAlianzas(partida, 'España')).toContain(String(miembrosDe(partida, org).length));
    }
    mirarAlianza('otan');
    expect([como(partida, 'GRL'), como(partida, 'RUS')]).toEqual(['Miembro', 'No pertenece']);
    mirarAlianza('ue');
    expect([como(partida, 'GRL'), como(partida, 'HRV')]).toEqual(['No pertenece', 'No pertenece']);
  });
  it('distingue al suspendido, al que se va y al que quiere entrar', () => {
    mirarAlianza('ue');
    cambiarOrg(partida, 'ue', {
      suspendidos: { HUN: '2010-01-01' },
      vienen: { HRV: '2012-01-01' },
    });
    avisarDeLaSalida(partida, 'GBR', 'ue');
    partida.propuestasOrg = [
      ...(partida.propuestasOrg ?? []),
      { id: 'x', org: 'ue', tipo: 'entra', a: 'ISL', de: 'ISL', fecha: '2010-06-01' },
    ] as NonNullable<Partida['propuestasOrg']>;
    expect(['HUN', 'HRV', 'ISL', 'GBR', 'FRA'].map((id) => como(partida, id))).toEqual([
      'Suspendido, no vota',
      'Quiere entrar',
      'Quiere entrar',
      'Ha avisado de que se va',
      'Miembro',
    ]);
  });
  it('los aliados del país que se mira: por una alianza, por un pacto o con uno de no agresión', () => {
    mirarAlianza('defensa');
    expect(como(partida, 'MAR')).toBe('Sin alianza');
    const pacto = { desde: '2010-01-01', id: 'p' };
    partida.pactos = [
      { ...pacto, tipo: 'defensa', entre: ['ESP', 'MAR'] },
      { ...pacto, tipo: 'noAgresion', entre: ['ESP', 'DZA'] },
    ] as unknown as NonNullable<Partida['pactos']>;
    expect(['USA', 'MAR', 'DZA'].map((id) => como(partida, id))).toEqual([
      'Misma alianza militar',
      'Pacto de defensa',
      'Pacto de no agresión',
    ]);
    expect(como(partida, 'MAR', 'FRA')).toBe('Sin alianza');
  });
  it('la leyenda solo enseña los colores de lo que se mira, y se puede cambiar', () => {
    const lineas = (): string[] => {
      const leyenda = document.createElement('div');
      reemplazar(leyenda, ...contenidoLeyenda(capa, false, '#000', partida.fecha));
      return [...leyenda.querySelectorAll('.leyenda__linea')].map((x) => x.textContent);
    };
    expect(lineas()).toEqual([
      'Miembro',
      'Suspendido, no vota',
      'Ha avisado de que se va',
      'Quiere entrar',
      'No pertenece',
    ]);
    const [alCambiar, abrir] = [vi.fn(), vi.fn()];
    const elegir = elegirAlianza(alCambiar, abrir);
    const lista = elegir.querySelector('select')!;
    expect(lista.options).toHaveLength(ORGS.length + 1);
    lista.value = 'defensa';
    lista.dispatchEvent(new Event('change'));
    expect(alCambiar).toHaveBeenCalled();
    elegir.querySelector('button')!.click();
    expect(abrir).toHaveBeenCalledWith('defensa');
    expect(lineas()).toEqual([
      'Misma alianza militar',
      'Pacto de defensa',
      'Pacto de no agresión',
      'Sin alianza',
    ]);
    expect(textoValorCapa(capa, 6)).toBe('Pacto de defensa');
  });
  it('cada cosa tiene su color, y se distinguen todos con los tres tipos de daltonismo', () => {
    const { colores } = colorearCapa(capa, paises, (campo, pais) =>
      campo === 'alianza' ? claseEnElMapa(partida, 'ESP', pais.id) : undefined,
    );
    expect(colores.get('FRA')).toBe(colorDe(capa, 4));
    expect(colores.get('RUS')).toBe(COLOR_SIN_RESERVAS);
    const visiones = [null, 'protanopia', 'deuteranopia', 'tritanopia'] as (Daltonismo | null)[];
    for (const grupo of [
      [0, 1, 2, 3, 4],
      [0, 5, 6, 7],
    ])
      for (const a of grupo)
        for (const b of grupo.filter((x) => x > a))
          for (const vision of visiones) {
            const [x, y] = [a, b].map((n) => {
              const color = colorDe(capa, n);
              return vision ? simularDaltonismo(color, vision) : color;
            });
            expect(distancia(x!, y!), `${a} ${b} ${vision}`).toBeGreaterThan(0.07);
          }
  });
});
