/** El mercado mundial (mejora del comercio): a qué se dedica cada país, los precios de cada producto y quién los nota. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { Azar } from '../src/sim/azar';
import {
  BIENES,
  BIENES_DE_SECTOR,
  cambioDelPrecio,
  loQueHay,
  repartoDe,
  tendenciaDe,
} from '../src/sim/bienes';
import productos from '../src/sim/config/productos.json';
import { archivoDe, aTexto, deTexto } from '../src/sim/guardado';
import {
  cambiaEn,
  golpearLaCosecha,
  loQueNota,
  mercadoDe,
  mesDeMercado,
  ponerMercado,
  serieDelPrecio,
} from '../src/sim/mercado-mundial';
import { crearPartida, type Partida } from '../src/sim/partida';
import { sumarMeses } from '../src/sim/efectos';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
const crear = (eventosHistoricos: boolean): Partida =>
  crearPartida(
    { paisId: 'ESP', dificultad: 'normal', eventosHistoricos, semilla: 81 },
    conjunto.paises,
    gobiernos,
  );
const base = crear(false);
const nueva = (): Partida => structuredClone(base);
const quieto: Azar = {
  siguiente: () => 0.5,
  entero: (min) => min,
  elegir: (l) => l[0]!,
  barajar: (l) => [...l],
  estado: () => 1 as never,
  probabilidad: () => true,
  normal: (media = 0) => media,
};
const pasar = (partida: Partida, meses: number): void => {
  for (let k = 0; k < meses; k++) {
    partida.fecha = sumarMeses(partida.fecha, 1);
    mesDeMercado(partida, partida.fecha, quieto);
  }
};
const primeros = (bien: (typeof BIENES)[number], n: number): string[] =>
  mercadoDe(base, bien)
    .venden.slice(0, n)
    .map(({ pais }) => pais);

describe('a qué se dedica cada país', () => {
  it('son muchos productos, y los de un sector suman como mucho todo el sector', () => {
    expect(BIENES.length).toBeGreaterThanOrEqual(55);
    for (const pais of ['ESP', 'BRA', 'SAU', 'NOR']) {
      const suyo = repartoDe(pais);
      const suma: Record<string, number> = {};
      for (const bien of BIENES_DE_SECTOR) {
        const { rama } = productos.bienes[bien];
        suma[rama] = (suma[rama] ?? 0) + suyo[bien].hace;
      }
      for (const [rama, n] of Object.entries(suma)) expect(n, rama).toBeLessThanOrEqual(1.0001);
    }
  });
  it('los que más venden de cada cosa son los que se espera', () => {
    expect(primeros('cafe', 2)).toEqual(['BRA', 'VNM']);
    expect(primeros('vino', 1)).toEqual(['FRA']);
    expect(primeros('barcos', 3).sort()).toEqual(['CHN', 'JPN', 'KOR']);
    expect(primeros('petroleo', 2)).toContain('SAU');
    expect(primeros('coches', 3)).toEqual(expect.arrayContaining(['DEU', 'JPN']));
    expect(primeros('soja', 3)).toEqual(expect.arrayContaining(['USA', 'BRA', 'ARG']));
    expect(loQueHay(base, 'NOR', 'cafe').hace).toBe(0);
    expect(loQueHay(base, 'SAU', 'vino').hace).toBe(0);
  });
  it('todo lo que se vende y se compra tiene su parte', () => {
    for (const bien of ['cafe', 'chips', 'petroleo', 'cobre'] as const) {
      for (const lista of [mercadoDe(base, bien).venden, mercadoDe(base, bien).compran]) {
        expect(lista.reduce((n, x) => n + x.parte, 0)).toBeCloseTo(1, 5);
      }
    }
  });
});

describe('los precios', () => {
  it('sin nada que los cambie, siguen igual', () => {
    const partida = nueva();
    pasar(partida, 12);
    expect(partida.mercado!.precio.cafe).toBe(1);
    expect(loQueNota(partida, 'BRA').gana).toBe(0);
    expect(partida.paises.BRA!.comercio!.mundo).toBeUndefined();
  });
  it('una mala cosecha de quien más vende encarece el producto: gana quien lo vende y paga quien lo compra', () => {
    const partida = nueva();
    const [vendia, producia] = [
      loQueHay(partida, 'BRA', 'cafe').sobra,
      loQueHay(partida, 'BRA', 'cafe').hace,
    ];
    golpearLaCosecha(partida, { bien: 'cafe', pais: 'BRA', por: 'frio', parte: -0.4, meses: 10 });
    expect(loQueHay(partida, 'BRA', 'cafe').hace).toBeCloseTo(0.6 * producia, 0);
    expect(loQueHay(partida, 'BRA', 'cafe').sobra).toBeLessThan(vendia);
    pasar(partida, 6);
    expect(cambioDelPrecio(partida, 'cafe')).toBeGreaterThan(1.15);
    expect(tendenciaDe(partida, 'cafe')).toBeGreaterThan(0);
    expect(cambiaEn(partida, 'cafe')).toBeGreaterThan(0.15);
    expect(partida.mercado!.precio.coches).toBe(1);
    expect(partida.paises.VNM!.comercio!.mundo).toBeGreaterThan(0);
    expect(partida.paises.DEU!.comercio!.mundo).toBeLessThan(0);
    expect(partida.paises.DEU!.comercio!.cesta).toBeGreaterThan(0);
    // Al año siguiente vuelve a su precio.
    pasar(partida, 18);
    expect(partida.mercado!.golpes).toEqual([]);
    expect(cambioDelPrecio(partida, 'cafe')).toBeLessThan(1.02);
    expect(Math.abs(partida.paises.DEU!.comercio!.cesta!)).toBeLessThan(1e-4);
  });
  it('una sequía y una buena cosecha se notan en lo que se cultiva', () => {
    const partida = nueva();
    const suceso = (tipo: string) =>
      ({ id: tipo, tipo, fecha: '2010-01-15', pais: 'USA', intensidad: 4 }) as never;
    partida.paises.USA!.historial = [suceso('sequia')];
    pasar(partida, 1);
    expect(partida.mercado!.golpes.some((g) => g.bien === 'soja' && g.parte < 0)).toBe(true);
    expect(partida.mercado!.golpes.every((g) => g.pais === 'USA')).toBe(true);
    const buena = nueva();
    buena.paises.USA!.historial = [suceso('cosecha')];
    pasar(buena, 4);
    expect(buena.mercado!.precio.cereales).toBeLessThan(1);
  });
  it('en el verano de 2010, la sequía de Rusia encarece los cereales si hay sucesos históricos', () => {
    const partida = crear(true);
    pasar(partida, 6);
    expect(partida.mercado!.precio.cereales).toBe(1);
    pasar(partida, 5);
    expect(partida.mercado!.precio.cereales).toBeGreaterThan(1.03);
  });
  it('guarda la historia de cada precio, y se guarda con la partida', () => {
    const partida = nueva();
    golpearLaCosecha(partida, { bien: 'cafe', pais: 'BRA', por: 'frio', parte: -0.4, meses: 10 });
    pasar(partida, 5);
    const serie = serieDelPrecio(partida, 'cafe');
    expect(serie).toHaveLength(6);
    expect(serie.at(-1)).toBeGreaterThan(serie[0]!);
    const vuelta = deTexto(aTexto(archivoDe(partida, '0.58.1', new Date(0)))).partida;
    expect(vuelta.mercado).toEqual(partida.mercado);
  });
  it('una partida anterior estrena el mercado, y los productos nuevos se añaden', () => {
    const partida = nueva();
    delete partida.mercado;
    ponerMercado(partida);
    expect(Object.keys(partida.mercado!.precio)).toHaveLength(BIENES_DE_SECTOR.length);
    delete (partida.mercado!.precio as Partial<Record<string, number>>).vino;
    ponerMercado(partida);
    expect(partida.mercado!.precio.vino).toBe(1);
  });
});
