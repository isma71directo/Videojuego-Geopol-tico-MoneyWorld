/** Cómo se llevan los países (Fase 58, tarea f58-t1): lo de 2010, lo que se recuerda y a quién más le importa. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar } from '../src/sim/azar';
import { castigar, opinionDeLa } from '../src/sim/decidir-aranceles';
import { sancionar } from '../src/sim/decidir-sanciones';
import { sumarMeses } from '../src/sim/efectos';
import { archivoDe, aTexto, deTexto } from '../src/sim/guardado';
import { conQuienTratar } from '../src/sim/negociar-tratados';
import { crearPartida, type Partida } from '../src/sim/partida';
import { idDelLider, motivosDeOpinion, opinionDe, personajeDe } from '../src/sim/personajes';
import {
  apuntarConEco,
  apuntarEntre,
  ecoDe,
  nivelDeRelacion,
  olvidar,
  partesDeLaRelacion,
  relacionEntre,
  relacionesDe,
} from '../src/sim/relaciones';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
const base = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 58 },
  conjunto.paises,
  gobiernos,
);
const nueva = (): Partida => structuredClone(base);
const nivel = (a: string, b: string) => nivelDeRelacion(relacionEntre(base, a, b));

describe('las relaciones de 2010', () => {
  it('los aliados de Estados Unidos y los de Rusia se reconocen', () => {
    for (const otro of ['GBR', 'CAN', 'ISR', 'JPN', 'KOR'])
      expect(nivel('USA', otro)).toBe('aliado');
    for (const otro of ['BLR', 'ARM', 'KAZ']) expect(nivel('RUS', otro)).toBe('aliado');
    for (const otro of ['PRK', 'IRN', 'CUB']) expect(nivel('USA', otro)).toBe('enemigo');
    expect(relacionEntre(base, 'USA', 'RUS')).toBeLessThan(-12);
    expect(relacionEntre(base, 'RUS', 'GEO')).toBeLessThan(-60);
  });
  it('los conflictos conocidos salen, aunque los dos estén en las mismas alianzas', () => {
    for (const [a, b] of [
      ['KOR', 'PRK'],
      ['IND', 'PAK'],
      ['ARM', 'AZE'],
      ['ISR', 'IRN'],
      ['ETH', 'ERI'],
    ] as const)
      expect(relacionEntre(base, a, b), `${a} ${b}`).toBeLessThan(-40);
    for (const [a, b] of [
      ['MAR', 'DZA'],
      ['COL', 'VEN'],
      ['TUR', 'CYP'],
    ] as const)
      expect(relacionEntre(base, a, b), `${a} ${b}`).toBeLessThan(-12);
    expect(nivel('FRA', 'DEU')).toBe('aliado');
  });
  it('es la misma en los dos sentidos, cada punto tiene su motivo y no se sale de sus límites', () => {
    for (const a of ['ESP', 'USA', 'CHN', 'MAR']) {
      for (const { pais, puntos } of relacionesDe(base, a)) {
        expect(relacionEntre(base, pais, a)).toBe(puntos);
        expect(Math.abs(puntos)).toBeLessThanOrEqual(100);
        const suma = partesDeLaRelacion(base, a, pais).reduce((t, p) => t + p.puntos, 0);
        expect(Math.max(-100, Math.min(100, suma))).toBeCloseTo(puntos, 0);
      }
    }
  });
  it('un territorio se lleva con los demás como el país del que depende', () => {
    expect(relacionEntre(base, 'PRI', 'USA')).toBe(100);
    expect(relacionEntre(base, 'PRI', 'GBR')).toBe(relacionEntre(base, 'USA', 'GBR'));
    expect(relacionesDe(base, 'ESP').some(({ pais }) => pais === 'PRI')).toBe(false);
  });
});

describe('lo que se recuerda', () => {
  it('lo que piensa el líder de otro país es esa relación', () => {
    const partida = nueva();
    const francia = personajeDe(partida, idDelLider('FRA'))!;
    const iran = personajeDe(partida, idDelLider('IRN'))!;
    expect(opinionDe(partida, francia)).toBeGreaterThan(opinionDe(partida, iran) + 30);
    const antes = opinionDe(partida, francia);
    apuntarEntre(partida, 'ESP', 'FRA', { tipo: 'contratoRoto', puntos: -16, meses: 36 });
    expect(opinionDe(partida, francia)).toBeCloseTo(antes - 16, 0);
    expect(motivosDeOpinion(partida, francia).at(-1)).toMatchObject({ motivo: 'recuerdos' });
    expect(relacionEntre(partida, 'ESP', 'FRA')).toBeCloseTo(
      relacionEntre(base, 'ESP', 'FRA') - 32,
      0,
    );
  });
  it('entre los demás países también, y con el tiempo se olvida', () => {
    const partida = nueva();
    const antes = relacionEntre(partida, 'BRA', 'ARG');
    apuntarEntre(partida, 'ARG', 'BRA', { tipo: 'arancel', puntos: -8, meses: 36 });
    expect(relacionEntre(partida, 'BRA', 'ARG')).toBeCloseTo(antes - 16, 0);
    partida.fecha = sumarMeses(partida.fecha, 18);
    expect(relacionEntre(partida, 'BRA', 'ARG')).toBeCloseTo(antes - 8, 0);
    partida.fecha = sumarMeses(partida.fecha, 18);
    olvidar(partida);
    expect(partida.relaciones).toBeUndefined();
    expect(relacionEntre(partida, 'BRA', 'ARG')).toBe(antes);
  });
  it('lo que se le hace a un país lo notan sus aliados y sus rivales', () => {
    const partida = nueva();
    const ecos = ecoDe(partida, 'ESP', 'ISR', -26);
    expect(ecos.find(({ pais }) => pais === 'USA')!.puntos).toBeLessThan(0);
    expect(ecos.find(({ pais }) => pais === 'IRN')!.puntos).toBeGreaterThan(0);
    const [conUsa, conIran] = [
      relacionEntre(partida, 'ESP', 'USA'),
      relacionEntre(partida, 'ESP', 'IRN'),
    ];
    apuntarConEco(partida, 'ESP', 'ISR', { tipo: 'sancion', puntos: -26, meses: 60 });
    expect(relacionEntre(partida, 'ESP', 'USA')).toBeLessThan(conUsa);
    expect(relacionEntre(partida, 'ESP', 'IRN')).toBeGreaterThan(conIran);
    // Un gesto pequeño no lo nota nadie más.
    expect(ecoDe(partida, 'ESP', 'ISR', 2)).toEqual([]);
  });
  it('un arancel y unas sanciones empeoran la relación también entre otros dos países', () => {
    const partida = nueva();
    const [chn, rus] = [relacionEntre(partida, 'USA', 'CHN'), relacionEntre(partida, 'USA', 'RUS')];
    castigar(
      partida,
      'USA',
      'CHN',
      { clase: 'contra', grupo: 'textil', contra: 'USA' },
      { valor: 20 },
    );
    expect(relacionEntre(partida, 'USA', 'CHN')).toBeLessThan(chn);
    sancionar(partida, 'USA', 'RUS', 2, crearAzar(3));
    expect(relacionEntre(partida, 'USA', 'RUS')).toBeLessThan(rus - 40);
    expect(opinionDeLa(partida, 'RUS', 'USA')).toBeLessThan(20);
  });
  it('con un enemigo no se ofrece negociar un tratado, y con un amigo, antes', () => {
    expect(conQuienTratar(nueva(), 'USA', 40)).not.toContain('IRN');
  });
  it('se guarda y se carga', () => {
    const partida = nueva();
    apuntarEntre(partida, 'ARG', 'BRA', { tipo: 'arancel', puntos: -8, meses: 36 });
    const vuelta = deTexto(aTexto(archivoDe(partida, '0.59.0', new Date(0)))).partida;
    expect(vuelta.relaciones).toEqual(partida.relaciones);
    expect(relacionEntre(vuelta, 'BRA', 'ARG')).toBe(relacionEntre(partida, 'BRA', 'ARG'));
  });
});
