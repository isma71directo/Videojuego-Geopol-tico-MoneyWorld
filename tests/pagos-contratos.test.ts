// @vitest-environment happy-dom
/** Cómo se paga un contrato (0.60.1, ajuste f59-a2): por adelantado, a crédito o con otro producto. */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar, type Azar } from '../src/sim/azar';
import { precioDeHoy } from '../src/sim/bienes';
import type { ConComercio } from '../src/sim/comercio';
import { famaDe, type Contrato } from '../src/sim/contratos';
import {
  aCambioDe,
  conQuePagar,
  decidirContratos,
  preverContrato,
  sistemaContratos,
  type AccionContratos,
  type PideContrato,
} from '../src/sim/decidir-contratos';
import { sumarDias } from '../src/sim/efectos';
import { archivoDe, aTexto, deTexto } from '../src/sim/guardado';
import { interesDe, loQueSeDebe, preverPago } from '../src/sim/pagos-contratos';
import { crearPartida, type Partida } from '../src/sim/partida';
import { mirarContrato, vistaContratos } from '../src/ui/contratos-vista';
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
const pais = (partida: Partida, id = 'ESP') => partida.paises[id] as ConComercio;
const fijo = (n: number): Azar => Object.assign(crearAzar(1), { siguiente: () => n });
/** Un contrato pequeño de coches con Francia (o con quien se diga), a un precio que acepta seguro. */
const pide = (partida: Partida, lo: Partial<PideContrato> = {}): PideContrato => {
  const bien = lo.bien ?? 'coches';
  const papel = lo.papel ?? 'vende';
  return {
    ...{ con: 'FRA', bien, papel, cantidad: 10_000, anios: 3 },
    precio: precioDeHoy(partida, bien) * (papel === 'vende' ? 0.75 : 1.25),
    ...lo,
  };
};
function firmar(partida: Partida, lo: Partial<PideContrato> = {}): Contrato {
  const propone = pide(partida, lo);
  expect(preverContrato(partida, 'ESP', propone).no).toBeNull();
  const c = decidirContratos(partida, 'ESP', { propone }) as Contrato;
  expect(c).toHaveProperty('firma');
  return c;
}
/** Pasan los días con sus meses, sin ofertas ni impagos (o con ellos, según el azar). */
function pasar(partida: Partida, hasta: string, azar = fijo(0.9999)): void {
  while (partida.fecha < hasta) {
    partida.fecha = sumarDias(partida.fecha, 1);
    const { fecha } = partida;
    sistemaContratos([{ ritmo: 'diario', fecha }], partida, azar);
    if (fecha.endsWith('-01')) sistemaContratos([{ ritmo: 'mensual', fecha }], partida, azar);
  }
}

describe('por adelantado', () => {
  it('quien vende cobra un año al firmar y lo devuelve mientras entrega: al final no gana ni pierde', () => {
    const partida = nueva();
    const [antes, suyo] = [pais(partida).tesoreria, pais(partida, 'FRA').tesoreria];
    const c = firmar(partida, { pago: 'adelantado' });
    expect(pais(partida).tesoreria).toBe(antes);
    pasar(partida, c.firma);
    const cobra = pais(partida).tesoreria - antes;
    expect(cobra / (c.cantidad * c.precio * pais(partida).economia.nivelPrecios)).toBeCloseTo(1, 1);
    expect(suyo - pais(partida, 'FRA').tesoreria).toBe(cobra);
    expect(loQueSeDebe(partida, 'ESP')).toEqual({ cobrara: 0, debe: cobra });
    const hecho = partida.noticias!.find((x) => x.tipo === 'contratoFirmado')!;
    expect(hecho.comercio!.dinero).toBe(cobra);
    pasar(partida, sumarDias(c.firma, 550));
    expect(c.debe! / cobra).toBeCloseTo(0.5, 1);
    pasar(partida, c.hasta);
    expect(partida.contratos).toBeUndefined();
    expect(Math.abs(pais(partida).tesoreria - antes)).toBeLessThan(3);
  });

  it('a quien paga antes no le gusta; a quien cobra antes, sí, y más si va mal de dinero', () => {
    const partida = nueva();
    const cambia = (lo: Partial<PideContrato>) =>
      preverContrato(partida, 'ESP', pide(partida, lo)).por.pago;
    expect(cambia({ pago: 'adelantado' })).toBeLessThan(-10);
    expect(cambia({ papel: 'compra', pago: 'adelantado' })).toBeGreaterThan(10);
    const sano = cambia({ papel: 'compra', pago: 'adelantado' });
    pais(partida, 'FRA').mercado!.prima = 9;
    expect(cambia({ papel: 'compra', pago: 'adelantado' })).toBeGreaterThan(sano + 4);
    expect(cambia({})).toBe(0);
  });

  it('hace falta tener el dinero, también al otro país', () => {
    const partida = nueva();
    const compra = pide(partida, { papel: 'compra', pago: 'adelantado' });
    pais(partida).tesoreria = 1e6;
    expect(preverContrato(partida, 'ESP', compra).no).toBe('sinDinero');
    pais(partida, 'FRA').tesoreria = 1e6;
    const vende = pide(partida, { pago: 'adelantado' });
    expect(preverContrato(partida, 'ESP', vende).no).toBe('otroSinDinero');
    expect(preverContrato(partida, 'ESP', { ...vende, pago: 'credito' }).no).toBeNull();
  });
});

describe('a crédito', () => {
  it('se espera un año y después se cobra todo con intereses', () => {
    const partida = nueva();
    const p = preverContrato(partida, 'ESP', pide(partida, { pago: 'credito' }));
    expect(p.pago!.espera).toBeLessThan(0);
    expect(p.pago!.despues).toBeGreaterThan(0);
    const antes = pais(partida).tesoreria;
    const c = firmar(partida, { pago: 'credito' });
    expect(c.interes).toBe(interesDe(partida, 'FRA'));
    pasar(partida, sumarDias(c.firma, 364));
    const debe = c.debe!;
    expect(debe / p.pago!.debe).toBeCloseTo(1, 1);
    expect(antes - pais(partida).tesoreria).toBeLessThan(debe);
    pasar(partida, c.hasta);
    const gana = pais(partida).tesoreria - antes;
    expect(gana).toBeGreaterThan(0);
    expect(gana / p.pago!.intereses).toBeCloseTo(1, 0);
  });

  it('un país que va mal paga más intereses y es más fácil que no pague: se pierde casi todo lo que debe', () => {
    const partida = nueva();
    const ver = (prima: number) => {
      pais(partida, 'FRA').mercado!.prima = prima;
      return preverContrato(partida, 'ESP', pide(partida, { pago: 'credito' })).pago!;
    };
    const [sano, malo] = [ver(0.5), ver(8)];
    expect(malo.interes).toBeGreaterThan(sano.interes);
    expect(malo.riesgo).toBeGreaterThan(sano.riesgo + 0.2);
    const antes = pais(partida).tesoreria;
    const c = firmar(partida, { pago: 'credito' });
    pasar(partida, sumarDias(c.firma, 300));
    const debe = c.debe!;
    const fama = famaDe(pais(partida, 'FRA'));
    // (Con este azar, el mes siguiente deja de pagar.)
    pasar(partida, sumarDias(partida.fecha, 31), fijo(1e-6));
    expect(partida.contratos?.some((x) => x.id === c.id) ?? false).toBe(false);
    expect(antes - pais(partida).tesoreria).toBeGreaterThan(0.6 * debe);
    expect(famaDe(pais(partida, 'FRA'))).toBeLessThan(fama);
    const hecho = partida.noticias!.find((x) => x.tipo === 'contratoImpago')!;
    expect(hecho.comercio!.dinero).toBeGreaterThan(0.6 * debe);
    expect(`${titularDe(hecho)} ${detalleDe(hecho)}`).not.toMatch(/juego\.|\{\w+\}|undefined/);
  });

  it('comprar a crédito da un respiro y sale más caro; al romperlo se paga lo que se debe', () => {
    const partida = nueva();
    const antes = pais(partida).tesoreria;
    const c = firmar(partida, { papel: 'compra', pago: 'credito' });
    pasar(partida, sumarDias(c.firma, 330));
    const debe = c.debe!;
    expect(pais(partida).tesoreria).toBeGreaterThan(antes);
    expect(loQueSeDebe(partida, 'ESP').debe).toBe(debe);
    // (El país del jugador no deja de pagar por azar.)
    decidirContratos(partida, 'ESP', { rompe: c.id });
    expect(pais(partida).tesoreria).toBeLessThan(antes);
    expect(loQueSeDebe(partida, 'ESP').debe).toBe(0);
    const p = preverPago(partida, 'ESP', {
      ...{ con: 'FRA', papel: 'compra', pago: 'credito', vale: 1e9, anios: 3 },
    })!;
    expect(p.intereses).toBeLessThan(0);
    expect(p.riesgo).toBe(0);
  });
});

describe('con otro producto', () => {
  it('son dos contratos que valen lo mismo, sin mover dinero, y acaban a la vez', () => {
    const partida = nueva();
    const lo = { con: 'ARG', bien: 'maquinas', cantidad: 2000 } as const;
    const aCambio = conQuePagar(partida, 'ESP', pide(partida, lo))[0]!;
    expect(aCambio).toBeDefined();
    const caja = pais(partida).tesoreria;
    const c = firmar(partida, { ...lo, pago: 'trueque', aCambio });
    const otro = aCambioDe(partida, c)!;
    expect([otro.vende, otro.compra, otro.bien]).toEqual(['ARG', 'ESP', aCambio]);
    expect([otro.firma, otro.hasta]).toEqual([c.firma, c.hasta]);
    expect((otro.cantidad * otro.precio) / (c.cantidad * c.precio)).toBeCloseTo(1, 4);
    pasar(partida, sumarDias(c.firma, 200));
    expect(pais(partida).tesoreria).toBe(caja);
    // (Una sola noticia por los dos.)
    expect(partida.noticias!.filter((x) => x.tipo === 'contratoFirmado')).toHaveLength(1);
    // No se renueva por separado, y si se rompe uno, acaba el otro.
    const suelto = { ...pide(partida, lo), cambia: c.id };
    expect(preverContrato(partida, 'ESP', suelto).no).toBe('imposible');
    decidirContratos(partida, 'ESP', { rompe: otro.id });
    expect(partida.contratos).toBeUndefined();
  });

  it('conviene con quien va mal de dinero, y no con quien va bien', () => {
    const partida = nueva();
    const puntos = (prima: number): number => {
      pais(partida, 'ARG').mercado!.prima = prima;
      const lo = pide(partida, { con: 'ARG', bien: 'maquinas', cantidad: 2000 });
      return preverContrato(partida, 'ESP', { ...lo, pago: 'trueque', aCambio: 'cereales' }).por
        .pago;
    };
    expect(puntos(9)).toBeGreaterThan(puntos(0) + 10);
  });

  it('ni servicios, ni el mismo producto, ni sin decir cuál', () => {
    const partida = nueva();
    const lo = pide(partida, { con: 'ARG', bien: 'maquinas', cantidad: 2000 });
    for (const aCambio of [undefined, 'maquinas'] as const)
      expect(preverContrato(partida, 'ESP', { ...lo, pago: 'trueque', aCambio }).no).toBe(
        'imposible',
      );
    expect(conQuePagar(partida, 'ESP', { ...lo, bien: 'viajes' })).toEqual([]);
    expect(conQuePagar(partida, 'ESP', lo, 20)).not.toContain('viajes');
  });
});

describe('las ofertas y la partida', () => {
  it('los demás también ofrecen pagar antes o después, y se guarda con la partida', () => {
    const partida = nueva();
    const azar = crearAzar(5);
    const pagos = new Set<string>();
    for (let i = 0; i < 260; i++) {
      delete pais(partida).comercio.ofertas;
      partida.fecha = i % 2 ? '2010-03-01' : '2010-02-01';
      sistemaContratos([{ ritmo: 'mensual', fecha: partida.fecha }], partida, azar);
      for (const o of pais(partida).comercio.ofertas ?? []) pagos.add(o.pago ?? 'recibirlo');
    }
    expect(pagos).toContain('recibirlo');
    expect(pagos.size).toBeGreaterThan(1);
    const otra = nueva();
    const c = firmar(otra, { pago: 'credito' });
    pasar(otra, sumarDias(c.firma, 100));
    const vuelta = deTexto(aTexto(archivoDe(otra, '0.60.1', new Date(0)))).partida;
    expect(vuelta.contratos).toEqual(otra.contratos);
  });
});

describe('la pantalla', () => {
  afterEach(() => document.body.replaceChildren());
  it('se escoge la forma de pago y se ve lo que se cobra, lo que se debe y el riesgo', () => {
    const partida = nueva();
    mirarContrato(partida, { papel: 'vende', bien: 'maquinas', con: 'ARG', precio: -0.2 });
    const decidir = vi.fn(
      (x: { accion: AccionContratos }) => void decidirContratos(partida, 'ESP', x.accion),
    );
    const { elemento } = vistaContratos({ partida, decidir } as unknown as Parameters<
      typeof vistaContratos
    >[0]);
    document.body.append(elemento);
    const pulsar = (foco: string) =>
      elemento.querySelector<HTMLButtonElement>(`[data-foco="${foco}"]`)!.click();
    const limpio = () =>
      expect(elemento.textContent).not.toMatch(/juego\.|\{\w+\}|undefined|NaN|\bPIB\b/);
    pulsar('pago-adelantado');
    expect(elemento.textContent).toContain('Se cobra al firmar');
    limpio();
    pulsar('pago-credito');
    expect(elemento.textContent).toContain('Riesgo de impago');
    limpio();
    pulsar('pago-trueque');
    expect(elemento.textContent).toContain('Llega a cambio');
    limpio();
    pulsar('contrato-proponer');
    expect(decidir).toHaveBeenCalledOnce();
    const [c] = partida.contratos!;
    expect(c!.pago).toBe('trueque');
    pulsar(`abre-${c!.id}`);
    limpio();
  });
});
