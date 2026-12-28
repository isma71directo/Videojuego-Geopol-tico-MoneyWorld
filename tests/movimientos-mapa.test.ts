// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearPartida, type Partida } from '../src/sim/partida';
import { conTerritorio, flujosEntreRegiones, movimientos } from '../src/sim/regiones';
import type { LugaresPais } from '../src/ui/lugares-accion';
import { CAMINOS, crearMovimientos, ponerMovimientos } from '../src/ui/movimientos-mapa';

/** Los movimientos entre regiones dibujados en los mapas (tarea f36-t3). */
const leer = <T>(ruta: string): T => JSON.parse(readFileSync(ruta, 'utf8')) as T;
const { paises } = leer<ConjuntoPaises>('public/data/paises-2010.json');
const gobiernos = leer<{ paises: Parameters<typeof crearPartida>[2] }>(
  'public/data/gobiernos-2010.json',
).paises;
let partida: Partida;
beforeEach(() => {
  partida = crearPartida(
    { paisId: 'CHN', dificultad: 'normal', eventosHistoricos: true, semilla: 5 } as never,
    paises,
    gobiernos,
  );
});
const suyo = () => {
  const estado = partida.paises.CHN;
  if (!conTerritorio(estado)) throw new Error('sin regiones');
  return estado;
};

describe('Movimientos entre regiones en el mapa', () => {
  it('cada camino va de una región que pierde gente a una que la gana', () => {
    const netos = movimientos(suyo());
    const caminos = flujosEntreRegiones(suyo(), CAMINOS);
    expect(caminos.length).toBeGreaterThan(3);
    for (const { de, a } of caminos) {
      expect(netos[de]!).toBeLessThan(0);
      expect(netos[a]!).toBeGreaterThan(0);
    }
  });

  it('en el mapa del mundo solo se ven los del país que toca, y se quitan al dejar de verlo', () => {
    let pais: string | null = 'CHN';
    const capa = crearMovimientos(
      {
        enlacesDeRegiones: () => [
          [
            [10, 10],
            [200, 80],
          ],
        ],
      },
      partida,
      () => pais,
    );
    capa.refrescar();
    const lineas = capa.elemento.querySelectorAll('.movimientos__gente');
    expect(lineas).toHaveLength(flujosEntreRegiones(suyo(), CAMINOS).length);
    expect(lineas[0]!.getAttribute('d')).toMatch(/^M10 10Q/);
    // Todas acaban en el mismo sitio: solo se pone una cifra, para que no se tapen.
    const cifras = [...capa.elemento.querySelectorAll('.movimientos__cifra')].filter(
      (c) => !c.parentElement!.hasAttribute('hidden'),
    );
    expect(cifras).toHaveLength(1);
    expect(cifras[0]!.textContent).toMatch(/^\+/);
    pais = null;
    capa.refrescar();
    expect(capa.elemento.childElementCount).toBe(0);
  });

  it('de lejos, sin regiones a la vista, no se dibuja ninguna línea', () => {
    const capa = crearMovimientos({ enlacesDeRegiones: () => [] }, partida, () => 'CHN');
    capa.refrescar();
    const grupos = [...capa.elemento.children];
    expect(grupos.length).toBeGreaterThan(0);
    expect(grupos.every((g) => g.hasAttribute('hidden'))).toBe(true);
  });

  it('en el mapa pequeño no salen los caminos hasta las islas que quedan fuera', () => {
    const lugares = {
      vista: [0, 0, 10, 10],
      regiones: [
        { id: 'a', punto: [2, 2] },
        { id: 'b', punto: [8, 6] },
        { id: 'isla', punto: [40, 40] },
      ],
    } as unknown as LugaresPais;
    const dibujo = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    ponerMovimientos(dibujo, lugares, [
      { de: 'a', a: 'b', personas: 900 },
      { de: 'a', a: 'isla', personas: 400 },
    ]);
    expect(dibujo.querySelectorAll('.movimientos__gente')).toHaveLength(1);
  });
});
