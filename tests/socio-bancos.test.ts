/** El Estado, socio de los bancos (ajuste f28-a2). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { PaisConDatos } from '../src/sim/acontecimientos';
import { crearAzar, type Azar } from '../src/sim/azar';
import { mesDeLaBanca, solvencia, type Banca } from '../src/sim/banca';
import config from '../src/sim/config/socio-bancos.json';
import { empezarCrisisBancarias, preverBanco } from '../src/sim/crisis-bancaria';
import { avanzarMes } from '../src/sim/economia';
import { crearPartida, type Partida } from '../src/sim/partida';
import { decidirBanca } from '../src/sim/politica-bancaria';
import { preverRegulacion } from '../src/sim/regulacion';
import { responder } from '../src/sim/respuestas';
import {
  manda,
  ordenar,
  participar,
  participarComoIa,
  preverSocio,
  valorDelBanco,
} from '../src/sim/socio-bancos';

const leer = (ruta: string) => JSON.parse(readFileSync(resolve(ruta), 'utf8'));
const original = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 3 },
  (leer('public/data/paises-2010.json') as ConjuntoPaises).paises,
  leer('public/data/gobiernos-2010.json').paises,
);
const nueva = (): Partida => structuredClone(original);
const de = (partida: Partida, id: string) => partida.paises[id] as PaisConDatos & { banca: Banca };
const seguro = (pasa: boolean): Azar => ({ ...crearAzar(1), probabilidad: (p) => pasa && p > 0 });

describe('ser socio de un banco', () => {
  it('comprar cuesta más de lo que vale y se pierde popularidad; vender enseguida da pérdidas', () => {
    const partida = nueva();
    const estado = de(partida, 'ESP');
    const [b] = estado.banca.bancos;
    const antes = estado.tesoreria;
    const previsto = preverSocio(partida, 'ESP', b!.id, 0.2)!;
    expect(previsto.dinero).toBeGreaterThan(0.2 * valorDelBanco(estado, b!));
    expect(previsto.popularidad).toBeLessThan(0);
    expect(decidirBanca(partida, 'ESP', { tipo: 'participar', banco: b!.id, parte: 0.2 })).toBe(
      true,
    );
    expect(b!.socio!.parte).toBeCloseTo(0.2);
    expect(estado.tesoreria).toBeCloseTo(antes - previsto.dinero, -3);
    const venta = preverSocio(partida, 'ESP', b!.id, 0)!;
    expect(venta.dinero).toBeLessThan(0);
    expect(venta.gana).toBeLessThan(0);
    expect(participar(partida, 'ESP', b!.id, 0)).toBe(true);
    expect(b!.socio).toBeUndefined();
    expect(estado.tesoreria).toBeLessThan(antes);
    expect(estado.historial!.map((h) => h.tipo)).toEqual(['parteComprada', 'parteVendida']);
  });

  it('cobra su parte de lo que reparte el banco; si le falta capital, no reparte nada', () => {
    const cobrado = (parte: number, meses = 24, capital = 1) => {
      const partida = nueva();
      const { banca, economia } = de(partida, 'IND');
      if (parte) participar(partida, 'IND', banca.bancos[0]!.id, parte);
      banca.bancos[0]!.capital *= capital;
      let total = 0;
      for (let i = 0; i < meses; i++) {
        total += mesDeLaBanca(banca, economia);
        avanzarMes(economia);
      }
      return { total, cobrado: banca.bancos[0]!.socio?.cobrado ?? 0 };
    };
    expect(cobrado(0).total).toBe(0);
    const poco = cobrado(0.1);
    const mucho = cobrado(0.4);
    expect(poco.total).toBeGreaterThan(0);
    expect(mucho.total).toBeGreaterThan(3 * poco.total);
    expect(mucho.cobrado).toBeGreaterThan(0);
    expect(cobrado(0.4, 6).total).toBeGreaterThan(0);
    expect(cobrado(0.4, 6, 0.6).total).toBe(0);
  });

  it('no se compra más de la mitad, ni un banco débil, ni el que ya es del Estado', () => {
    const partida = nueva();
    const { banca } = de(partida, 'ESP');
    const [a, b, c] = banca.bancos;
    expect(preverSocio(partida, 'ESP', a!.id, 0.9)!.parte).toBeCloseTo(config.maximo);
    b!.capital *= 0.6;
    expect(preverSocio(partida, 'ESP', b!.id, 0.2)).toBeNull();
    c!.publico = 1e9;
    expect(preverSocio(partida, 'ESP', c!.id, 0.2)).toBeNull();
    expect(preverSocio(partida, 'ESP', a!.id, 0)).toBeNull();
    expect(preverSocio(partida, 'ESP', 99, 0.2)).toBeNull();
    expect(preverSocio(partida, 'ESP', a!.id, Number.NaN)).toBeNull();
  });

  it('si el banco cae, el Estado pierde lo que puso; si se rescata con dinero público, no', () => {
    const caso = (opcion: 'caer' | 'inyectar' | 'nacionalizar') => {
      const partida = nueva();
      const estado = de(partida, 'ESP');
      const b = estado.banca.bancos[1]!;
      participar(partida, 'ESP', b.id, 0.3);
      const { pagado } = b.socio!;
      b.capital *= 0.2;
      empezarCrisisBancarias(partida, 'ESP', partida.fecha, crearAzar(1));
      const hecho = estado.historial!.at(-1)!;
      const previsto = preverBanco(partida, hecho, opcion)!;
      expect(responder(partida, 'ESP', hecho.id, { opcion }, seguro(false))).not.toBeNull();
      return { b, pagado, previsto, hecho };
    };
    const cae = caso('caer');
    expect(cae.previsto.socio).toBeCloseTo(cae.pagado, -3);
    expect(cae.hecho.dinero).toBeCloseTo(cae.pagado, -3);
    const salva = caso('inyectar');
    expect(salva.previsto.socio).toBe(0);
    expect(salva.b.socio!.pagado).toBe(salva.pagado);
    const suyo = caso('nacionalizar');
    expect(suyo.b.socio).toBeUndefined();
    expect(suyo.b.publico).toBeGreaterThan(suyo.pagado);
  });
});

describe('decidir cuánto presta', () => {
  it('hace falta una parte grande, y no se cambia cada mes', () => {
    const partida = nueva();
    const { banca } = de(partida, 'ESP');
    const [b] = banca.bancos;
    participar(partida, 'ESP', b!.id, 0.2);
    expect(manda(b!)).toBe(false);
    expect(ordenar(partida, 'ESP', b!.id, 'prestar')).toBe(false);
    participar(partida, 'ESP', b!.id, 0.3);
    expect(manda(b!)).toBe(true);
    expect(ordenar(partida, 'ESP', b!.id, 'prestar')).toBe(true);
    expect(ordenar(partida, 'ESP', b!.id, 'guardar')).toBe(false);
    partida.fecha = '2010-07-02';
    expect(ordenar(partida, 'ESP', b!.id, 'guardar')).toBe(true);
    // Al vender deja de mandar.
    participar(partida, 'ESP', b!.id, 0.1);
    expect(b!.orden).toBeUndefined();
  });

  it('prestar más anima la economía y debilita el banco; guardar capital, al revés', () => {
    const partida = nueva();
    const fin = (pide: 'prestar' | 'guardar' | null) =>
      preverRegulacion(partida, 'ESP', pide ? { orden: { banco: 0, pide } } : null).at(-1)!;
    const [libre, prestar, guardar] = [fin(null), fin('prestar'), fin('guardar')];
    expect(prestar.pib).toBeGreaterThan(1.002 * libre.pib);
    expect(prestar.paro).toBeLessThan(libre.paro);
    expect(prestar.capital[0]).toBeLessThan(libre.capital[0]! - 1);
    expect(guardar.pib).toBeLessThan(libre.pib);
    expect(guardar.capital[0]).toBeGreaterThan(libre.capital[0]! + 1);
    // (Prever no cambia nada.)
    expect(de(partida, 'ESP').banca.bancos[0]!.orden).toBeUndefined();
  });

  it('en una crisis, el que ha prestado más acaba peor', () => {
    const capital = (orden?: 'prestar') => {
      const { banca, economia } = de(nueva(), 'ESP');
      const b = banca.bancos[0]!;
      if (orden) Object.assign(b, { publico: 1, orden });
      economia.primaRiesgo += 6;
      for (let i = 0; i < 24; i++) {
        mesDeLaBanca(banca, economia);
        avanzarMes(economia);
      }
      return solvencia(b);
    };
    expect(capital('prestar')).toBeLessThan(capital() - 1);
  });
});

describe('la IA', () => {
  it('compra si le sobra dinero y vende si le urge', () => {
    const partida = nueva();
    const estado = de(partida, 'NOR');
    const partes = () => estado.banca.bancos.filter((b) => b.socio).length;
    participarComoIa(partida, 'NOR', seguro(false));
    expect(partes()).toBe(0);
    participarComoIa(partida, 'NOR', seguro(true));
    expect(partes()).toBe(1);
    estado.mercado!.cerrado = true;
    participarComoIa(partida, 'NOR', seguro(true));
    expect(partes()).toBe(0);
    // Sin dinero de sobra, no compra.
    const pobre = de(partida, 'ESP');
    participarComoIa(partida, 'ESP', seguro(true));
    expect(pobre.banca.bancos.every((b) => !b.socio)).toBe(true);
  });
});
