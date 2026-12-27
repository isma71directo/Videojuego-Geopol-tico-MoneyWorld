// @vitest-environment happy-dom
/** Las reservas de productos del Estado (0.60.1, ajuste f59-a1): comprar, guardar, vender, sacar al país y las órdenes. */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import {
  BIENES_QUE_SE_GUARDAN,
  decidirReserva,
  gastoDelAlmacen,
  guardadoDe,
  loQueCabeGuardar,
  preverReserva,
  sistemaAlmacen,
  type AccionReserva,
  type BienGuardable,
} from '../src/sim/almacen';
import { crearAzar, type Azar } from '../src/sim/azar';
import { esCombustible, esMineral, grupoDe, loQueHay, precioDeHoy } from '../src/sim/bienes';
import type { ConComercio } from '../src/sim/comercio';
import { consejosDeComercio } from '../src/sim/consejos-comercio';
import { mesDeContratos, type Contrato } from '../src/sim/contratos';
import { preverContrato } from '../src/sim/decidir-contratos';
import { sumarMeses } from '../src/sim/efectos';
import { archivoDe, aTexto, deTexto } from '../src/sim/guardado';
import { crearPartida, type Partida } from '../src/sim/partida';
import { mirarReserva, vistaReservas } from '../src/ui/almacen-vista';
import { detalleDe, titularDe } from '../src/ui/hechos-vista';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
const base = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 61 },
  conjunto.paises,
  gobiernos,
);
const nueva = (): Partida => structuredClone(base);
const esp = (partida: Partida): ConComercio => partida.paises.ESP as ConComercio;
const hacer = (partida: Partida, accion: AccionReserva) => decidirReserva(partida, 'ESP', accion);
const fijo = (n: number): Azar => Object.assign(crearAzar(1), { siguiente: () => n });
/** Pone el precio de un producto frente al normal. */
const precio = (partida: Partida, bien: BienGuardable, n: number): void => {
  partida.mercado!.precio[bien] = n;
};
function meses(partida: Partida, cuantos: number, azar = fijo(0.999)): void {
  for (let i = 0; i < cuantos; i++) {
    partida.fecha = sumarMeses(partida.fecha, 1);
    sistemaAlmacen([{ ritmo: 'mensual', fecha: partida.fecha }], partida, azar);
  }
}
/** Compra una parte de lo más que se puede. */
function compra(partida: Partida, bien: BienGuardable, parte = 0.5): number {
  const { maximo } = preverReserva(partida, 'ESP', { bien, que: 'compra', cantidad: 1 });
  const cantidad = maximo * parte;
  expect(hacer(partida, { bien, que: 'compra', cantidad })).toBe(true);
  return cantidad;
}

describe('comprar y vender', () => {
  it('solo se guarda lo que se puede llevar de un sitio a otro y no tiene su propia reserva', () => {
    for (const bien of BIENES_QUE_SE_GUARDAN) {
      expect(esCombustible(bien) || esMineral(bien), bien).toBe(false);
      expect(grupoDe(bien), bien).not.toBe('servicios');
    }
  });

  it('comprar cuesta dinero, encarece un poco el producto en el mundo y se apunta lo pagado', () => {
    const partida = nueva();
    const { tesoreria } = esp(partida);
    const antes = precioDeHoy(partida, 'cereales');
    const p = preverReserva(partida, 'ESP', { bien: 'cereales', que: 'compra', cantidad: 2e6 });
    expect(p.no).toBeNull();
    expect(hacer(partida, { bien: 'cereales', que: 'compra', cantidad: 2e6 })).toBe(true);
    expect(tesoreria - esp(partida).tesoreria).toBeCloseTo(p.dinero, 0);
    expect(guardadoDe(esp(partida), 'cereales')!.hay).toBe(2e6);
    expect(guardadoDe(esp(partida), 'cereales')!.pagado).toBeCloseTo(p.precio, 3);
    expect(precioDeHoy(partida, 'cereales')).toBeGreaterThan(antes);
    expect(loQueHay(partida, 'ESP', 'cereales').guarda).toBe(2e6);
  });

  it('comprar barato y vender caro gana dinero; al revés, se pierde', () => {
    const ciclo = (a: number, b: number): number => {
      const partida = nueva();
      precio(partida, 'azucar', a);
      const caja = esp(partida).tesoreria;
      const cantidad = compra(partida, 'azucar');
      meses(partida, 12);
      precio(partida, 'azucar', b);
      const hay = guardadoDe(esp(partida), 'azucar')!.hay;
      expect(hay).toBeLessThan(cantidad);
      expect(hacer(partida, { bien: 'azucar', que: 'vende', cantidad: hay })).toBe(true);
      expect(guardadoDe(esp(partida), 'azucar')).toBeUndefined();
      return esp(partida).tesoreria - caja;
    };
    expect(ciclo(0.85, 1.1)).toBeGreaterThan(0);
    expect(ciclo(1.1, 0.85)).toBeLessThan(0);
    // Si el precio no se mueve, guardar solo cuesta.
    expect(ciclo(1, 1)).toBeLessThan(0);
  });

  it('no se puede comprar y vender a la vez para ganar con el precio que se mueve', () => {
    const partida = nueva();
    const caja = esp(partida).tesoreria;
    const cantidad = compra(partida, 'cafe', 0.95);
    hacer(partida, { bien: 'cafe', que: 'vende', cantidad });
    expect(esp(partida).tesoreria).toBeLessThan(caja);
  });

  it('hay límites: lo que cabe, el mercado, el dinero y lo que hay', () => {
    const partida = nueva();
    const cabe = loQueCabeGuardar(partida, 'ESP', 'cereales');
    expect(
      preverReserva(partida, 'ESP', { bien: 'cereales', que: 'compra', cantidad: 2 * cabe }).no,
    ).toBe('mucho');
    expect(hacer(partida, { bien: 'cereales', que: 'compra', cantidad: 2 * cabe })).toBe(false);
    expect(hacer(partida, { bien: 'cereales', que: 'vende', cantidad: 1000 })).toBe(false);
    expect(hacer(partida, { bien: 'cereales', que: 'compra', cantidad: -5 })).toBe(false);
    esp(partida).tesoreria = 0;
    const sinDinero = preverReserva(partida, 'ESP', {
      bien: 'cereales',
      que: 'compra',
      cantidad: 1e5,
    });
    expect([sinDinero.no, sinDinero.tope]).toEqual(['dinero', 'dinero']);
  });
});

describe('guardar cuesta', () => {
  it('cada mes se paga el almacén y se estropea una parte: más, lo que dura menos', () => {
    const partida = nueva();
    for (const bien of ['cereales', 'carne'] as const) compra(partida, bien, 0.4);
    const antes = structuredClone(esp(partida).comercio.almacen!.hay);
    const caja = esp(partida).tesoreria;
    expect(gastoDelAlmacen(esp(partida))).toBeGreaterThan(0);
    meses(partida, 12);
    expect(esp(partida).tesoreria).toBeLessThan(caja);
    const queda = (bien: BienGuardable) => guardadoDe(esp(partida), bien)!.hay / antes[bien]!.hay;
    expect(queda('cereales')).toBeLessThan(1);
    expect(queda('carne')).toBeLessThan(queda('cereales') - 0.03);
  });
});

describe('sacar al país', () => {
  it('con la comida cara, frena los precios mientras dura y gusta; si no está cara, molesta', () => {
    const partida = nueva();
    compra(partida, 'cereales', 0.95);
    const cantidad = guardadoDe(esp(partida), 'cereales')!.hay;
    const pide = { bien: 'cereales', que: 'suelta', cantidad, meses: 6 } as const;
    expect(preverReserva(partida, 'ESP', pide).gusto).toBeLessThan(0);
    precio(partida, 'cereales', 1.4);
    const p = preverReserva(partida, 'ESP', pide);
    expect(p.gusto).toBeGreaterThan(0.5);
    expect(p.precios).toBeLessThan(0);
    const [gusto, precios] = [
      esp(partida).popularidad,
      esp(partida).economia.preciosPendientes ?? 0,
    ];
    expect(hacer(partida, pide)).toBe(true);
    expect(esp(partida).popularidad).toBeGreaterThan(gusto);
    meses(partida, 4);
    expect(esp(partida).economia.preciosPendientes ?? 0).toBeLessThan(precios);
    expect(guardadoDe(esp(partida), 'cereales')!.hay).toBeLessThan(0.5 * cantidad);
    // Al acabar, los precios vuelven a donde estaban, y no queda nada.
    meses(partida, 30);
    expect(esp(partida).economia.preciosPendientes ?? 0).toBeCloseTo(precios, 4);
    expect(guardadoDe(esp(partida), 'cereales')).toBeUndefined();
    // (La segunda vez seguida ya no gusta.)
    compra(partida, 'cereales', 0.5);
    partida.fecha = sumarMeses(esp(partida).comercio.almacen!.gusto!.cereales!, 2);
    expect(preverReserva(partida, 'ESP', { ...pide, cantidad: 1e6 }).gusto).toBeLessThanOrEqual(0);
  });

  it('se puede dejar de sacar', () => {
    const partida = nueva();
    compra(partida, 'azucar');
    const { hay } = guardadoDe(esp(partida), 'azucar')!;
    hacer(partida, { bien: 'azucar', que: 'suelta', cantidad: hay, meses: 12 });
    meses(partida, 2);
    expect(hacer(partida, { para: 'azucar' })).toBe(true);
    expect(hacer(partida, { para: 'azucar' })).toBe(false);
    const queda = guardadoDe(esp(partida), 'azucar')!.hay;
    meses(partida, 1);
    expect(guardadoDe(esp(partida), 'azucar')!.hay).toBeGreaterThan(0.99 * queda);
  });
});

describe('las órdenes', () => {
  it('se cumplen solas cuando llega el precio, no antes, y se avisa', () => {
    const partida = nueva();
    const hoy = precioDeHoy(partida, 'cafe');
    const orden = { bien: 'cafe', que: 'compra', precio: 0.9 * hoy, cantidad: 20_000 } as const;
    expect(hacer(partida, { orden })).toBe(true);
    meses(partida, 2);
    expect(guardadoDe(esp(partida), 'cafe')).toBeUndefined();
    precio(partida, 'cafe', 0.85);
    meses(partida, 1);
    expect(guardadoDe(esp(partida), 'cafe')!.hay).toBeGreaterThan(19_000);
    expect(esp(partida).comercio.almacen!.ordenes).toBeUndefined();
    const hecho = partida.noticias!.find((x) => x.tipo === 'reservaCompra')!;
    expect(hecho.comercio!.orden).toBe(true);
    expect(`${titularDe(hecho)} ${detalleDe(hecho)}`).not.toMatch(/juego\.|\{\w+\}|undefined/);
    // Y otra para vender.
    hacer(partida, { orden: { bien: 'cafe', que: 'vende', precio: hoy, cantidad: 1e9 } });
    precio(partida, 'cafe', 1.2);
    meses(partida, 1);
    expect(guardadoDe(esp(partida), 'cafe')).toBeUndefined();
  });

  it('se quitan, y las que no tienen sentido no se guardan', () => {
    const partida = nueva();
    const mala = { bien: 'cafe', que: 'compra', precio: -1, cantidad: 5 } as const;
    expect(hacer(partida, { orden: mala })).toBe(false);
    hacer(partida, { orden: { ...mala, precio: 100 } });
    expect(hacer(partida, { quita: { bien: 'cafe', que: 'vende' } })).toBe(false);
    expect(hacer(partida, { quita: { bien: 'cafe', que: 'compra' } })).toBe(true);
  });
});

describe('con lo demás', () => {
  it('lo guardado sirve para cumplir un contrato sin que falte en casa, y lo cobra el Estado', () => {
    const contrato = (partida: Partida): Contrato => ({
      ...{ id: 'x', bien: 'cereales', vende: 'ESP', compra: 'MAR', precio: 260 },
      cantidad: loQueHay(partida, 'ESP', 'cereales').sobra + 2e6,
      ...{ firma: '2010-01-01', hasta: '2015-01-01' },
    });
    const [sin, con] = [nueva(), nueva()];
    compra(con, 'cereales', 0.9);
    const { hay } = guardadoDe(esp(con), 'cereales')!;
    for (const x of [sin, con]) {
      x.contratos = [contrato(x)];
      x.fecha = '2010-02-01';
      mesDeContratos(x);
    }
    expect(hay - guardadoDe(esp(con), 'cereales')!.hay).toBeCloseTo(2e6 / 12, -3);
    expect(esp(con).comercio.aprieta ?? 0).toBeLessThan(esp(sin).comercio.aprieta!);
    expect(esp(con).comercio.cuesta ?? 0).toBeLessThan(esp(sin).comercio.cuesta ?? 0);
    // Y se puede vender más por contrato que lo que se produce.
    const maximo = (x: Partida) =>
      preverContrato(x, 'ESP', {
        ...{ con: 'MAR', bien: 'cafe', papel: 'vende', cantidad: 1, precio: 3100, anios: 1 },
      }).maximo;
    const mas = nueva();
    compra(mas, 'cafe');
    expect(maximo(mas)).toBeGreaterThanOrEqual(maximo(nueva()));
  });

  it('se guarda con la partida, y el resumen aconseja sin llenar la lista', () => {
    const partida = nueva();
    compra(partida, 'azucar');
    const vuelta = deTexto(aTexto(archivoDe(partida, '0.60.1', new Date(0)))).partida;
    expect(esp(vuelta).comercio.almacen).toEqual(esp(partida).comercio.almacen);
    precio(partida, 'azucar', 1.4);
    precio(partida, 'cereales', 0.8);
    const consejos = consejosDeComercio(partida, 'ESP', 9);
    expect(consejos).toContainEqual(expect.objectContaining({ que: 'sacar', bien: 'azucar' }));
    expect(consejos).toContainEqual(expect.objectContaining({ que: 'guardar', bien: 'cereales' }));
    expect(consejosDeComercio(partida, 'ESP').length).toBeLessThanOrEqual(4);
  });

  it('los demás países compran barato con las mismas reglas', () => {
    const partida = nueva();
    for (const bien of BIENES_QUE_SE_GUARDAN) precio(partida, bien, 0.7);
    for (const x of Object.values(partida.paises)) x.tesoreria = 1e12;
    meses(partida, 1, fijo(0.05));
    const quien = Object.entries(partida.paises).filter(
      ([, x]) => (x as ConComercio).comercio?.almacen,
    );
    expect(quien).toHaveLength(1);
    expect(quien[0]![1].tesoreria).toBeLessThan(1e12);
    expect(quien[0]![0]).not.toBe('ESP');
  });
});

describe('la pantalla', () => {
  afterEach(() => document.body.replaceChildren());
  const abrir = (partida: Partida) => {
    const decidir = vi.fn((x: { accion: AccionReserva }) => void hacer(partida, x.accion));
    const { elemento } = vistaReservas({ partida, decidir } as unknown as Parameters<
      typeof vistaReservas
    >[0]);
    document.body.append(elemento);
    const pulsar = (foco: string) =>
      elemento.querySelector<HTMLButtonElement>(`[data-foco="${foco}"]`)!.click();
    return { elemento, decidir, pulsar };
  };
  it('se compra, se saca al país y se deja una orden', () => {
    const partida = nueva();
    mirarReserva(partida, 'cereales');
    const { elemento, pulsar } = abrir(partida);
    const limpio = () =>
      expect(elemento.textContent).not.toMatch(/juego\.|\{\w+\}|undefined|NaN|\bPIB\b/);
    limpio();
    expect(elemento.querySelector<HTMLButtonElement>('[data-foco="que-vende"]')!.disabled).toBe(
      true,
    );
    pulsar('reserva-hacer');
    expect(guardadoDe(esp(partida), 'cereales')!.hay).toBeGreaterThan(0);
    limpio();
    pulsar('suelta-cereales');
    pulsar('meses-3');
    limpio();
    pulsar('reserva-hacer');
    expect(esp(partida).comercio.almacen!.suelta!.cereales).toBeDefined();
    limpio();
    pulsar('para-cereales');
    pulsar('vende-cereales');
    pulsar('orden-preparar');
    limpio();
    pulsar('orden-dejar');
    const [orden] = esp(partida).comercio.almacen!.ordenes!;
    expect(orden!.precio).toBeGreaterThan(1.09 * precioDeHoy(partida, 'cereales'));
    limpio();
    pulsar('quita-vende-cereales');
    expect(esp(partida).comercio.almacen!.ordenes).toBeUndefined();
  });
});
