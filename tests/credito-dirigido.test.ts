/** Los acuerdos de crédito para un sector (ajuste f28-a1). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { PaisConDatos } from '../src/sim/acontecimientos';
import { crearAzar, type Azar } from '../src/sim/azar';
import { mesDeLaBanca, prestado, type Banca } from '../src/sim/banca';
import { creditoDelPais } from '../src/sim/banca-publica';
import config from '../src/sim/config/credito-dirigido.json';
import {
  acordarComoIa,
  maximoAcuerdo,
  parteDesviada,
  parteQuePrestan,
  ponerAcuerdo,
  type PropuestaAcuerdo,
} from '../src/sim/credito-dirigido';
import { avanzarMes, invertirEnSector, SECTORES } from '../src/sim/economia';
import { crearPartida, type Partida } from '../src/sim/partida';
import { decidirBanca } from '../src/sim/politica-bancaria';
import { preverRegulacion } from '../src/sim/regulacion';
import { sistemaBanca } from '../src/sim/sistema-banca';

const leer = (ruta: string) => JSON.parse(readFileSync(resolve(ruta), 'utf8'));
const original = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 3 },
  (leer('public/data/paises-2010.json') as ConjuntoPaises).paises,
  leer('public/data/gobiernos-2010.json').paises,
);
const nueva = (): Partida => structuredClone(original);
const de = (partida: Partida, id: string) => partida.paises[id] as PaisConDatos & { banca: Banca };
const quieto = (pasa = false): Azar => ({
  ...crearAzar(1),
  probabilidad: (p) => pasa && p > 0,
  normal: () => 0,
});
/** Unos meses de la banca y la economía de un país, con un acuerdo o sin él. */
function meses(
  pais: string,
  cuantos: number,
  propuesta: Partial<PropuestaAcuerdo> | null,
  {
    servicio = 60,
    preparar,
  }: { servicio?: number; preparar?: (estado: PaisConDatos & { banca: Banca }) => void } = {},
) {
  const estado = de(nueva(), pais);
  preparar?.(estado);
  const { banca, economia } = estado;
  const base = { sector: 'manufactura' as const, dinero: maximoAcuerdo(economia), aval: 0.8 };
  const acuerdo = propuesta && ponerAcuerdo(banca, economia, { ...base, ...propuesta }, servicio);
  let cuesta = 0;
  for (let i = 0; i < cuantos; i++) {
    cuesta -= mesDeLaBanca(banca, economia);
    avanzarMes(economia);
  }
  return { banca, economia, acuerdo: acuerdo!, cuesta };
}

describe('los acuerdos de crédito', () => {
  it('el sector produce más y hay más empleo, pero al Estado le cuesta dinero', () => {
    const con = meses('ESP', 24, {});
    const sin = meses('ESP', 24, null);
    expect(con.economia.sectores.manufactura.valor).toBeGreaterThan(
      1.015 * sin.economia.sectores.manufactura.valor,
    );
    expect(con.economia.paro).toBeLessThan(sin.economia.paro - 0.001);
    expect(con.acuerdo.empleos).toBeGreaterThan(10_000);
    expect(creditoDelPais(con.banca)).toBeGreaterThan(creditoDelPais(sin.banca));
    expect(con.cuesta).toBeCloseTo(con.acuerdo.coste, -3);
    expect(con.acuerdo.coste).toBeGreaterThan(1e9);
  });

  it('con más aval prestan más, pero se devuelve menos y lo paga el Estado', () => {
    const { banca } = de(original, 'ESP');
    expect(parteQuePrestan(banca, 0)).toBeLessThan(0.5);
    expect(parteQuePrestan(banca, 0.9)).toBeGreaterThan(0.9);
    const poco = meses('ESP', 60, { aval: 0 }).acuerdo;
    const mucho = meses('ESP', 60, { aval: 0.9 }).acuerdo;
    expect(poco.avales).toBe(0);
    expect(mucho.coste / mucho.prestado).toBeGreaterThan(1.5 * (poco.coste / poco.prestado));
  });

  it('en una crisis se devuelve mucho menos', () => {
    const mal = meses('ESP', 60, {}, { preparar: ({ economia }) => (economia.primaRiesgo += 9) });
    const bien = meses('ESP', 60, {});
    // (También prestan menos: cuenta lo que se paga por cada dólar prestado.)
    const pagan = ({ acuerdo }: typeof mal): number => acuerdo.avales / acuerdo.prestado;
    expect(pagan(mal)).toBeGreaterThan(1.15 * pagan(bien));
  });

  it('con un mal ministerio, el mismo dinero crea menos empleo', () => {
    const mal = meses('ESP', 24, {}, { servicio: 10 }).acuerdo;
    const bien = meses('ESP', 24, {}, { servicio: 90 }).acuerdo;
    expect(mal.prestado).toBeCloseTo(bien.prestado, -8);
    expect(mal.empleos).toBeLessThan(0.55 * bien.empleos);
  });

  it('con poco paro, los demás sectores pierden recursos; con mucho, no', () => {
    expect(parteDesviada({ paro: 0.2 })).toBe(0);
    expect(parteDesviada({ paro: 0.03 })).toBeCloseTo(config.desvia);
    // (Si los bancos han cortado el crédito, tampoco.)
    expect(parteDesviada({ paro: 0.03, credito: { oferta: -0.05, vivienda: 0 } })).toBe(0);
    const otros = (propuesta: object | null): number => {
      const { economia } = meses('ESP', 12, propuesta, {
        preparar: (e) => {
          e.economia.paro = e.economia.paroEstructural = 0.04;
        },
      });
      return SECTORES.filter((s) => s !== 'manufactura').reduce(
        (t, s) => t + economia.sectores[s].capital,
        0,
      );
    };
    expect(otros({})).toBeLessThan(otros(null));
  });

  it('los bancos sin capital no participan', () => {
    const partida = nueva();
    const { banca } = de(partida, 'ESP');
    for (const b of banca.bancos) b.capital = 0.01 * prestado(b);
    const pide = { tipo: 'acordar', sector: 'agricultura', dinero: 1e9, aval: 0.5 } as const;
    expect(parteQuePrestan(banca, 0.9)).toBe(0);
    expect(decidirBanca(partida, 'ESP', pide)).toBe(false);
  });

  it('se firma uno por sector y dos a la vez, y al terminar se cuenta lo que ha hecho', () => {
    const partida = nueva();
    const { banca, historial = [] } = de(partida, 'ESP');
    const pide = (sector: PropuestaAcuerdo['sector'], dinero = 5e9) =>
      decidirBanca(partida, 'ESP', { tipo: 'acordar', sector, dinero, aval: 0.5 });
    expect(pide('manufactura', NaN)).toBe(false);
    expect(pide('otrosServicios' as never)).toBe(false);
    expect(pide('manufactura')).toBe(true);
    expect(pide('manufactura')).toBe(false);
    expect(pide('agricultura', 1e15)).toBe(true);
    // (Nunca se pide más del máximo.)
    expect(banca.acuerdos![1]!.alAnio).toBeCloseTo(maximoAcuerdo(de(partida, 'ESP').economia), -3);
    expect(pide('comercio')).toBe(false);
    expect(decidirBanca(partida, 'ESP', { tipo: 'terminarAcuerdo', sector: 'comercio' })).toBe(
      false,
    );
    expect(decidirBanca(partida, 'ESP', { tipo: 'terminarAcuerdo', sector: 'agricultura' })).toBe(
      true,
    );
    expect(pide('comercio')).toBe(true);
    const tipos = (partida.paises.ESP!.historial ?? historial).map((h) => h.tipo);
    expect(tipos.filter((x) => x === 'acuerdoCredito')).toHaveLength(3);
    expect(tipos.filter((x) => x === 'acuerdoTerminado')).toHaveLength(1);
  });

  it('dura dos años; después se devuelve y desaparece', () => {
    const partida = nueva();
    decidirBanca(partida, 'ESP', {
      tipo: 'acordar',
      sector: 'transporte',
      dinero: 5e9,
      aval: 0.5,
    });
    const mes = (i: number) =>
      `${2010 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-01`;
    for (let i = 1; i <= config.meses; i++) {
      sistemaBanca([{ ritmo: 'mensual', fecha: mes(i) } as never], partida, quieto());
    }
    const final = partida.paises.ESP!.historial!.find((h) => h.tipo === 'acuerdoTerminado')!;
    expect(final.fecha).toBe(mes(config.meses));
    expect(final.sector).toBe('transporte');
    expect(final.empleos).toBeGreaterThan(0);
    expect(final.coste).toBeGreaterThan(0);
    const { banca, economia } = de(partida, 'ESP');
    const vivo = banca.acuerdos![0]!.vivo;
    for (let i = 0; i < 36; i++) mesDeLaBanca(banca, economia);
    expect(banca.acuerdos![0]!.vivo).toBeLessThan(0.65 * vivo);
  });

  it('la previsión enseña lo que cambia y lo que cuesta, sin tocar la partida', () => {
    const partida = nueva();
    const antes = structuredClone(partida.paises.ESP);
    const acuerdo = { sector: 'agricultura', dinero: 1e10, aval: 0.5 } as const;
    const con = preverRegulacion(partida, 'ESP', { acuerdo }).at(-1)!;
    const sin = preverRegulacion(partida, 'ESP', null).at(-1)!;
    expect(con.sectores.agricultura).toBeGreaterThan(1.02 * sin.sectores.agricultura);
    expect(con.acuerdos).toBeGreaterThan(1e8);
    expect(sin.acuerdos).toBe(0);
    expect(partida.paises.ESP).toEqual(antes);
  });

  it('la IA los firma cuando hay paro o se crece poco', () => {
    const partida = nueva();
    const { banca, economia } = de(partida, 'ITA');
    acordarComoIa(partida, 'ITA', quieto(true));
    expect(banca.acuerdos).toBeUndefined();
    economia.paro += 0.03;
    acordarComoIa(partida, 'ITA', quieto(true));
    expect(banca.acuerdos).toHaveLength(1);
  });

  it('un sector no contrata a más parados de los que hay', () => {
    const { economia } = de(nueva(), 'ESP');
    economia.paro = economia.paroEstructural = 0.021;
    invertirEnSector(economia, 'comercio', economia.sectores.comercio.capital, 1);
    expect(economia.paro).toBeGreaterThanOrEqual(0.01);
    expect(economia.paroEstructural).toBeGreaterThanOrEqual(0.01);
  });
});
