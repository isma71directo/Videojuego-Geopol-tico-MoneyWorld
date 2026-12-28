/** Las uniones aduaneras cambian con los miembros de su organización (Fase 62, tarea f62-t1). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import {
  arancelMedio,
  loQueVendePorGrupos,
  medir,
  politicaDe,
  ponerArancel,
} from '../src/sim/aranceles';
import { preverUnion } from '../src/sim/cambio-de-aduana';
import type { ConComercio } from '../src/sim/comercio';
import { aplicarMiembro, cambiarOrg, miembrosCadaDia } from '../src/sim/decidir-miembros';
import { hayTratado, mapaDe } from '../src/sim/libre-comercio';
import { crearPartida, type Partida } from '../src/sim/partida';
import { aduanaDe, paisesDeLaAduana, sinAranceles } from '../src/sim/tratados';

const leer = <T>(cual: string): T =>
  JSON.parse(readFileSync(`public/data/${cual}.json`, 'utf8')) as T;
const nueva = (paisId = 'ESP'): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: false, semilla: 62 },
    leer<ConjuntoPaises>('paises-2010').paises,
    leer<{ paises: Parameters<typeof crearPartida>[2] }>('gobiernos-2010').paises,
  );
const de = (partida: Partida, id: string): ConComercio => partida.paises[id] as ConComercio;
/** Cuánto menos vende cada país en uno (logaritmo). */
const frenos = (partida: Partida, id: string): Record<string, number> =>
  medir(id, de(partida, id), politicaDe(partida, id, de(partida, id)), loQueVendePorGrupos(partida))
    .frenos;
const sale = (partida: Partida, org: 'ue' | 'mercosur', id: string): void => {
  cambiarOrg(partida, org, { van: { [id]: partida.fecha } });
  miembrosCadaDia(partida, partida.fecha);
};
const entra = (partida: Partida, org: 'ue' | 'mercosur', id: string): void => {
  aplicarMiembro(partida, { org, tipo: 'entra', a: id });
  cambiarOrg(partida, org, { vienen: { [id]: partida.fecha } });
  miembrosCadaDia(partida, partida.fecha);
};

describe('al entrar en la Unión Europea', () => {
  it('se dejan los aranceles propios y se deja de pagar dentro', () => {
    const partida = nueva();
    const hrv = de(partida, 'HRV');
    ponerArancel(hrv, 'vehiculos', 20);
    partida.aduanas = {
      ...partida.aduanas,
      HRV: { contra: { CHN: { textil: { valor: 10, desde: partida.fecha } } } },
      UE: { contra: { HRV: { alimentos: { valor: 5, desde: partida.fecha } } } },
    };
    partida.tratados = [
      {
        entre: ['HRV', 'USA'],
        desde: partida.fecha,
        abre: { alimentos: 1, industria: 1, servicios: 0, inversion: 0, normas: 0 },
      },
    ];
    entra(partida, 'ue', 'HRV');
    expect(aduanaDe(partida, 'HRV')).toBe('UE');
    expect(paisesDeLaAduana(partida, 'UE')).toHaveLength(28);
    expect(arancelMedio(hrv)).toBeCloseTo(arancelMedio(de(partida, 'DEU')), 1);
    expect(partida.aduanas?.HRV).toBeUndefined();
    expect(partida.aduanas?.UE?.contra?.HRV).toBeUndefined();
    expect(partida.tratados).toBeUndefined();
    // (Los tratados de la Unión ya valen también para él.)
    expect(sinAranceles(partida, 'HRV', 'KNA')).toBe(true);
    expect(sinAranceles(partida, 'HRV', 'DEU')).toBe(true);
  });
});

describe('al salir', () => {
  it('se vuelve a pagar en los países de la Unión, y ellos en el país: se vende menos', () => {
    const partida = nueva();
    expect(frenos(partida, 'DEU').ESP).toBeUndefined();
    const antes = preverUnion(partida, 'ESP', 'ue', false)!;
    expect(antes.parte).toBeGreaterThan(0.4);
    expect(antes.ventas).toBeLessThan(-0.01);
    expect(antes.arancel[1]).toBe(antes.arancel[0]);
    sale(partida, 'ue', 'ESP');
    expect(aduanaDe(partida, 'ESP')).toBe('ESP');
    expect(sinAranceles(partida, 'ESP', 'DEU')).toBe(false);
    expect(hayTratado(partida, 'ESP', 'TUR')).toBe(false);
    expect(mapaDe(partida).entre('ESP', 'DEU').industria).toBe(0);
    expect(frenos(partida, 'DEU').ESP).toBeLessThan(-0.02);
    expect(frenos(partida, 'TUR').ESP).toBeLessThan(0);
    expect(frenos(partida, 'ESP').FRA).toBeLessThan(-0.02);
    // (Entre los demás no cambia nada.)
    expect(frenos(partida, 'DEU').FRA).toBeUndefined();
    expect(aduanaDe(nueva(), 'ESP')).toBe('UE');
  });

  it('con Mercosur pasa lo mismo, y lo que se negociaba con quien entra se acaba', () => {
    const partida = nueva('PRY');
    sale(partida, 'mercosur', 'PRY');
    expect(sinAranceles(partida, 'PRY', 'BRA')).toBe(false);
    expect(frenos(partida, 'BRA').PRY).toBeLessThan(0);
    partida.negociaciones = [{ entre: ['VEN', 'USA'] }, { entre: ['CHN', 'USA'] }] as never;
    entra(partida, 'mercosur', 'VEN');
    expect(sinAranceles(partida, 'VEN', 'BRA')).toBe(true);
    expect(partida.negociaciones).toHaveLength(1);
  });

  it('entrar no cambia lo que se vende si ya había un tratado', () => {
    const partida = nueva('ISL');
    expect(preverUnion(partida, 'ISL', 'ue', true)!.ventas).toBe(0);
    expect(preverUnion(nueva('UKR'), 'UKR', 'ue', true)!.ventas).toBeGreaterThan(0);
    expect(preverUnion(partida, 'ISL', 'otan', true)).toBeNull();
  });
});
