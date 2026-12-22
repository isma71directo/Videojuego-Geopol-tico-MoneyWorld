// @vitest-environment happy-dom
/** El contagio en el mapa y los emblemas de los bancos (tarea f28-t4). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { Acontecimiento } from '../src/sim/acontecimientos';
import { crearPartida, type Partida } from '../src/sim/partida';
import { emblemaBanco, rasgosDelEmblema } from '../src/ui/componentes/emblema-banco';
import emblemas from '../src/ui/config/emblemas-bancos.json';
import nombres from '../src/ui/config/nombres-bancos.json';
import { contagiosALaVista, crearContagio, curva } from '../src/ui/contagio-mapa';
import { ponerContexto } from '../src/ui/hechos-vista';

const paises = JSON.parse(
  readFileSync(resolve('public/data/paises-2010.json'), 'utf8'),
) as ConjuntoPaises;
let partida: Partida;
beforeAll(() => {
  ponerContexto({
    nombreDe: (id) => paises.paises[id]?.nombre ?? id,
    ciudades: () => [{ nombre: 'Atenas', pais: 'GRC', lat: 38, lon: 23.7, poblacion: 3e6 }],
  });
});
const crisis = (id: string, fecha: string, contagia?: string[]): Acontecimiento => ({
  id,
  tipo: 'crisisBancaria',
  fecha,
  pais: 'GRC',
  lugar: 0,
  intensidad: 4,
  fallecidos: 0,
  danos: 0,
  coste: 0,
  pib: 0,
  popularidad: 0,
  entidad: 0,
  ...(contagia ? { contagia: contagia.map((pais, i) => ({ pais, dinero: 3e10 / (i + 1) })) } : {}),
});
beforeEach(() => {
  partida = crearPartida(
    { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 3 },
    paises.paises,
  );
  partida.fecha = '2012-03-10';
});

/** Un mapa en el que cada país está en un sitio fijo, y se ve una vez (o ninguna, o dos). */
const sitios: Record<string, readonly [number, number]> = {
  FRA: [100, 100],
  DEU: [300, 60],
  CYP: [310, 66],
};
const mapaCon = (veces: () => number) => ({
  enlacesEnPantalla: (_: unknown, pais: string) =>
    Array.from({ length: veces() }, (__, i) => {
      const [x, y] = sitios[pais]!;
      return [
        [400 + 1000 * i, 300],
        [x + 1000 * i, y],
      ] as const;
    }),
});

describe('el contagio en el mapa', () => {
  it('sale una línea hacia cada país que pierde dinero, más gruesa cuanto más pierde', () => {
    const contagio = crearContagio(
      mapaCon(() => 1),
      partida,
    );
    expect(contagio.elemento.childElementCount).toBe(0);
    partida.paises.GRC!.historial = [crisis('g1', '2012-03-05', ['FRA', 'DEU'])];
    expect(contagio.refrescar().map(({ id }) => id)).toEqual(['g1']);
    const lineas = [...contagio.elemento.querySelectorAll('.contagio__linea')];
    expect(lineas).toHaveLength(2);
    const grueso = lineas.map((l) => Number(l.getAttribute('stroke-width')));
    expect(grueso[0]).toBeGreaterThan(grueso[1]!);
    expect(lineas[0]!.getAttribute('d')).toMatch(/^M400 300Q.* 100 100$/);
    expect(contagio.elemento.textContent).toContain('−30.000 M$');
    // Lo mismo otra vez no es nuevo, y con los días desaparece.
    expect(contagio.refrescar()).toEqual([]);
    partida.fecha = '2012-04-10';
    expect(contagio.refrescar()).toEqual([]);
    expect(contagio.elemento.childElementCount).toBe(0);
  });

  it('se vuelve a ver al pedirlo, aunque ya no aparezca solo', () => {
    const viejo = crisis('g1', '2012-02-01', ['FRA']);
    partida.paises.GRC!.historial = [viejo, crisis('g2', '2012-03-09', ['DEU'])];
    const contagio = crearContagio(
      mapaCon(() => 1),
      partida,
    );
    // (Los que ya estaban al cargar la partida se dibujan, pero no son una noticia.)
    expect(contagio.refrescar()).toEqual([]);
    expect(contagio.elemento.querySelector('[data-pais="DEU"]')).not.toBeNull();
    contagio.mostrar(viejo);
    contagio.refrescar();
    expect(contagio.elemento.querySelector('[data-pais="FRA"]')).not.toBeNull();
    expect(contagio.elemento.querySelector('[data-pais="DEU"]')).toBeNull();
  });

  it('solo salen los que tocan al jugador o son importantes, y dos a la vez como mucho', () => {
    const pequena = { ...crisis('p', '2012-03-09', ['CYP']), intensidad: 1, pais: 'TLS' };
    partida.paises.TLS!.historial = [pequena];
    expect(contagiosALaVista(partida, null)).toEqual([]);
    partida.paises.TLS!.historial = [
      { ...pequena, contagia: [{ pais: 'ESP', dinero: 1e8 }] },
      crisis('sin', '2012-03-09'),
    ];
    expect(contagiosALaVista(partida, null).map(({ id }) => id)).toEqual(['p']);
    partida.paises.GRC!.historial = ['a', 'b', 'c'].map((id, i) =>
      crisis(id, `2012-03-0${i + 1}`, ['ESP']),
    );
    expect(contagiosALaVista(partida, null).map(({ id }) => id)).toEqual(['p', 'c']);
  });

  it('al mover el mapa siguen a los países; fuera de la pantalla se esconden', () => {
    let veces = 2;
    const contagio = crearContagio(
      mapaCon(() => veces),
      partida,
    );
    contagio.mostrar(crisis('g1', '2012-03-05', ['DEU', 'CYP']));
    const grupos = [...contagio.elemento.children];
    expect(grupos).toHaveLength(4);
    // (Alemania y Chipre caen casi en el mismo sitio: solo se pone la cifra de la primera.)
    expect(contagio.elemento.querySelectorAll('[data-sin-cifra]')).toHaveLength(2);
    veces = 0;
    contagio.colocar();
    expect(grupos.every((g) => g.hasAttribute('hidden'))).toBe(true);
    expect(curva([0, 0], [100, 0])).toBe('M0 0Q50 -22 100 0');
  });
});

describe('los emblemas de los bancos', () => {
  it('en cada país, ninguno repite símbolo, color ni forma', () => {
    for (const [pais, bancos] of Object.entries(nombres.paises)) {
      const rasgos = bancos.map((_, i) => rasgosDelEmblema(pais, i));
      for (const que of ['simbolo', 'color', 'forma'] as const) {
        expect(new Set(rasgos.map((r) => r[que])).size, `${pais} ${que}`).toBe(bancos.length);
      }
    }
  });

  it('los nombres comunes también tienen el suyo, y todos los símbolos existen', () => {
    expect(emblemas.comunes).toHaveLength(nombres.comunes.length);
    const usados = [...emblemas.comunes, ...Object.values(emblemas.paises).flat()];
    for (const simbolo of usados) expect(Object.keys(emblemas.simbolos)).toContain(simbolo);
    expect(new Set([0, 1, 2].map((i) => rasgosDelEmblema('KEN', i).simbolo)).size).toBe(3);
  });

  it('en una crisis, se agrieta', () => {
    expect(emblemaBanco('ESP', 0).querySelector('.emblema-banco__grieta')).toBeNull();
    const roto = emblemaBanco('ESP', 0, 48, true);
    expect(roto.querySelector('.emblema-banco__grieta')).not.toBeNull();
    expect(roto.getAttribute('aria-hidden')).toBe('true');
  });
});
