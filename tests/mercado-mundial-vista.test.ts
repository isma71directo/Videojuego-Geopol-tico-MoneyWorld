// @vitest-environment happy-dom
/** Economía › Comercio: el resumen y el mercado mundial (mejora del comercio, 0.58.1). */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { BIENES, GRUPOS_DE_BIENES, grupoDe, precioDeHoy } from '../src/sim/bienes';
import type { ConComercio } from '../src/sim/comercio';
import { consejosDeComercio } from '../src/sim/consejos-comercio';
import type { Contrato } from '../src/sim/contratos';
import { sumarDias, sumarMeses } from '../src/sim/efectos';
import { golpearLaCosecha, loQueSeVendeA, mesDeMercado } from '../src/sim/mercado-mundial';
import { crearAzar } from '../src/sim/azar';
import { crearPartida, type Partida } from '../src/sim/partida';
import { vistaResumenComercio } from '../src/ui/comercio-resumen-vista';
import { mirarProducto, vistaMercadoMundial } from '../src/ui/mercado-mundial-vista';
import { vistaContratos } from '../src/ui/contratos-vista';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
const deEsp = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: false, semilla: 581 },
  conjunto.paises,
  gobiernos,
);
let n = 0;
const nueva = (): Partida => ({ ...structuredClone(deEsp), id: `p-mercado-${n++}` });
const texto = (e: Element | null | undefined): string =>
  (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
/** Ninguna clave sin traducir, ni marcas, ni palabras que no deben salir. */
const limpio = (e: Element): void => {
  expect(texto(e)).not.toMatch(/juego\.|\{\w+\}|undefined|NaN|Infinity/);
  expect(texto(e)).not.toMatch(/PIB|estimad|estimación/);
};
const contrato = (partida: Partida, cambios: Partial<Contrato> = {}): Contrato => ({
  id: `c${n++}`,
  bien: 'coches',
  vende: 'ESP',
  compra: 'FRA',
  cantidad: 100_000,
  precio: precioDeHoy(partida, 'coches'),
  firma: sumarMeses(partida.fecha, -12),
  hasta: sumarMeses(partida.fecha, 4),
  ...cambios,
});
beforeEach(() => document.body.replaceChildren());

describe('Mercado mundial', () => {
  const abrir = (partida: Partida) => {
    const irAContratos = vi.fn();
    const verEnElMapa = vi.fn();
    const vista = vistaMercadoMundial({
      partida,
      decidir: vi.fn(),
      irAContratos,
      verEnElMapa,
    } as never);
    document.body.append(vista.elemento);
    const pulsar = (foco: string): void =>
      vista.elemento.querySelector<HTMLElement>(`[data-foco="${foco}"]`)!.click();
    return { ...vista, irAContratos, verEnElMapa, pulsar };
  };
  it('todos los productos están en su grupo, con su precio y su texto', () => {
    const { elemento, pulsar } = abrir(nueva());
    const vistos = new Set<string>();
    for (const g of GRUPOS_DE_BIENES) {
      pulsar(`grupo-${g}`);
      limpio(elemento);
      const suyos = [...elemento.querySelectorAll<HTMLElement>('[data-bien]')];
      for (const x of suyos) vistos.add(x.dataset.bien!);
      expect(suyos).toHaveLength(BIENES.filter((b) => grupoDe(b) === g).length);
    }
    expect(vistos.size).toBe(BIENES.length);
  });
  it('un producto abierto enseña quién lo vende, quién lo compra, el puesto del país y por qué cambia', () => {
    const partida = nueva();
    golpearLaCosecha(partida, { bien: 'cafe', pais: 'BRA', por: 'sequia', parte: -0.4, meses: 9 });
    for (let k = 0; k < 5; k++) {
      partida.fecha = sumarMeses(partida.fecha, 1);
      mesDeMercado(partida, partida.fecha, crearAzar(4));
    }
    mirarProducto(partida, 'cafe');
    const { elemento, verEnElMapa, irAContratos, pulsar } = abrir(partida);
    limpio(elemento);
    const venden = [...elemento.querySelectorAll('[data-parte="venden"] li')];
    expect(venden.slice(0, 3).map((x) => (x as HTMLElement).dataset.pais)).toContain('BRA');
    expect(elemento.querySelector('[data-parte="compran"] [data-suyo]')).not.toBeNull();
    expect(texto(elemento.querySelector('[data-motivo="cosecha"]'))).toContain(
      '40 %'.replace(' ', ' '),
    );
    expect(elemento.querySelector('.mercado-mundial__detalle svg')).not.toBeNull();
    expect(elemento.querySelector('[data-bien="cafe"] em')!.getAttribute('data-sube')).toBe('true');
    pulsar('mapa-cafe');
    expect(verEnElMapa).toHaveBeenCalledWith('cafe');
    pulsar('contrato-compra-cafe');
    expect(irAContratos).toHaveBeenCalled();
    const contratos = vistaContratos({ partida, decidir: vi.fn() } as never).elemento;
    expect(
      contratos.querySelector('[data-foco="papel-compra"]')!.getAttribute('aria-pressed'),
    ).toBe('true');
    // Al volver a pulsar, se cierra.
    pulsar('bien-cafe');
    expect(elemento.querySelector('.mercado-mundial__detalle')).toBeNull();
  });
});

describe('Resumen del comercio', () => {
  const abrir = (partida: Partida) => {
    const ir = { irAContratos: vi.fn(), irAProducto: vi.fn(), irASocios: vi.fn() };
    const vista = vistaResumenComercio({ partida, decidir: vi.fn(), ...ir } as never);
    document.body.append(vista.elemento);
    return { ...vista, ...ir };
  };
  it('enseña lo que se vende y se compra, y lleva a cada producto y a cada país', () => {
    const { elemento, irAProducto, irASocios } = abrir(nueva());
    limpio(elemento);
    const vende = elemento.querySelectorAll('[data-parte="vende"] [data-bien]');
    expect(vende).toHaveLength(6);
    expect((vende[0] as HTMLElement).dataset.bien).toBe('viajes');
    elemento.querySelector<HTMLElement>('[data-foco="vende-coches"]')!.click();
    expect(irAProducto).toHaveBeenCalledWith('coches');
    elemento.querySelector<HTMLElement>('[data-foco="vende-FRA"]')!.click();
    expect(irASocios).toHaveBeenCalled();
  });
  it('avisa de las ofertas, de lo que acaba y de lo que falla, y propone vender lo que sobra', () => {
    const partida = nueva();
    const antes = consejosDeComercio(partida, 'ESP');
    const vender = antes.find((c) => c.que === 'vender');
    expect(vender).toMatchObject({ que: 'vender' });
    partida.contratos = [
      contrato(partida),
      contrato(partida, { bien: 'vino', compra: 'DEU', cantidad: 1e8, llega: 0.6 }),
    ];
    (partida.paises.ESP as ConComercio).comercio.ofertas = [
      {
        id: 'o1',
        con: 'DEU',
        bien: 'fruta',
        papel: 'vende',
        cantidad: 1e5,
        precio: precioDeHoy(partida, 'fruta'),
        anios: 3,
        hasta: sumarDias(partida.fecha, 30),
      },
    ];
    const lista = consejosDeComercio(partida, 'ESP');
    expect(lista.map((c) => c.que).slice(0, 3)).toEqual(['ofertas', 'acaba', 'falla']);
    expect(lista.length).toBeLessThanOrEqual(4);
    const { elemento, irAContratos } = abrir(partida);
    limpio(elemento);
    elemento.querySelector<HTMLElement>('[data-foco="consejo-ofertas"]')!.click();
    expect(irAContratos).toHaveBeenCalled();
  });
  it('avisa de lo que sube de precio, salvo si ya está en un contrato', () => {
    const partida = nueva();
    partida.mercado!.precio.quimicos = 1.3;
    const sube = () => consejosDeComercio(partida, 'ESP', 9).find((c) => c.que === 'sube');
    expect(sube()).toMatchObject({ bien: 'quimicos' });
    partida.contratos = [
      contrato(partida, {
        bien: 'quimicos',
        vende: 'DEU',
        compra: 'ESP',
        cantidad: 5e7,
        hasta: '2015-01-01',
      }),
    ];
    expect(sube()).toBeUndefined();
  });
  it('lo que se vende a un país se cuenta por productos', () => {
    const lista = loQueSeVendeA(deEsp, 'ESP', 'FRA');
    expect(lista.some(({ que }) => que === 'fruta')).toBe(true);
    expect(lista.reduce((t, x) => t + x.parte, 0)).toBeLessThanOrEqual(1.0001);
    const deSau = loQueSeVendeA(deEsp, 'SAU', 'JPN');
    expect(deSau[0]).toMatchObject({ que: 'petroleo' });
  });
});
