import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { capaPorId, colorDe, colorearCapa, type DatosVivos } from '../src/map/capas';
import { bancoDelPais } from '../src/sim/banco-central';
import { sistemaMercado } from '../src/sim/deuda';
import { pibNominal, sistemaEconomia } from '../src/sim/economia';
import {
  cambioEnUnAnio,
  CAMPOS_VIVOS,
  datoVivo,
  historialDe,
  INDICADORES,
} from '../src/sim/historial';
import { crearMotor } from '../src/sim/motor';
import { crearPartida, type Partida } from '../src/sim/partida';
import { sistemaBancoCentral } from '../src/sim/politica-monetaria';
import { saldo, sistemaPresupuesto } from '../src/sim/presupuesto';

const { paises } = JSON.parse(
  readFileSync(resolve('public/data/paises-2010.json'), 'utf8'),
) as ConjuntoPaises;
const IDS = ['ESP', 'DEU', 'USA', 'VEN', 'ECU'];
const varios = Object.fromEntries(IDS.map((id) => [id, paises[id]!]));

/** Una partida con los meses que se pidan ya jugados. */
function jugada(hasta: string): Partida {
  const partida = crearPartida(
    { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 26 },
    varios,
  );
  const motor = crearMotor({
    sistemas: [sistemaBancoCentral, sistemaEconomia, sistemaPresupuesto, sistemaMercado],
  });
  motor.atender({ tipo: 'empezar', partida, pausaAutomatica: false });
  motor.atender({ tipo: 'velocidad', velocidad: 3 });
  while (motor.partida!.fecha < hasta) motor.avanzar(400);
  return motor.partida!;
}
const partida = jugada('2011-07-02');

describe('historial de los indicadores (tarea f26-t3)', () => {
  it('guarda un valor por mes de cada indicador, sin huecos', () => {
    // De enero de 2010 a julio de 2011: 19 valores.
    for (const pais of IDS) {
      for (const indicador of INDICADORES) {
        for (const medida of ['propia', 'comparable'] as const) {
          const serie = historialDe(partida, pais, indicador, medida)!;
          const donde = `${pais} ${indicador} ${medida}`;
          expect(serie.desde, donde).toBe(0);
          expect(serie.valores, donde).toHaveLength(19);
          expect(serie.valores.every(Number.isFinite), donde).toBe(true);
        }
      }
    }
  });

  it('el último valor es la cifra de ahora', () => {
    const { economia, presupuesto } = partida.paises.ESP!;
    const ultimo = (indicador: (typeof INDICADORES)[number]) =>
      historialDe(partida, 'ESP', indicador)!.valores.at(-1)!;
    expect(ultimo('pib')).toBeCloseTo(economia!.pib, -3);
    expect(ultimo('paro')).toBeCloseTo(economia!.paro * 100, 2);
    expect(ultimo('inflacion')).toBeCloseTo(economia!.inflacion * 100, 2);
    expect(ultimo('tipos')).toBe(partida.bancos!.EUR!.tipo);
    expect(ultimo('deuda')).toBe(presupuesto!.deuda);
    expect(ultimo('saldo')).toBe(saldo(presupuesto!));
  });

  it('para comparar no cuenta el tamaño: índice de 2010 y % de los ingresos del Estado', () => {
    const pib = historialDe(partida, 'USA', 'pib', 'comparable')!.valores;
    expect(pib[0]).toBe(100);
    const { deuda, ingresos } = partida.paises.USA!.presupuesto!;
    const total = Object.values(ingresos).reduce((a, b) => a + b, 0);
    expect(historialDe(partida, 'USA', 'deuda', 'comparable')!.valores.at(-1)).toBeCloseTo(
      (deuda / total) * 100,
      0,
    );
    // Un país de la zona euro y otro que usa el dólar siguen el tipo de su banco.
    const tipos = (pais: string) => historialDe(partida, pais, 'tipos')!.valores;
    expect(tipos('ESP')).toEqual(tipos('DEU'));
    expect(tipos('ECU')).toEqual(tipos('USA'));
    expect(historialDe(partida, 'XXX', 'pib')).toBeNull();
  });

  it('en una partida antigua, los tipos empiezan el mes en que se cargó', () => {
    const vieja = structuredClone(partida);
    vieja.bancos!.EUR!.serie = [1, 1.25, 1.25];
    expect(historialDe(vieja, 'ESP', 'tipos')).toEqual({ desde: 16, valores: [1, 1.25, 1.25] });
  });

  it('el cambio es el de los últimos 12 meses, o el que haya', () => {
    expect(cambioEnUnAnio({ desde: 0, valores: [5] })).toBeNull();
    expect(cambioEnUnAnio({ desde: 0, valores: [5, 6, 8] })).toEqual({ antes: 5, ahora: 8 });
    const veinte = Array.from({ length: 20 }, (_, i) => i);
    expect(cambioEnUnAnio({ desde: 0, valores: veinte })).toEqual({ antes: 7, ahora: 19 });
  });
});

describe('capas del mapa al día (tarea f26-t3)', () => {
  const vivos =
    (p: Partida): DatosVivos =>
    (campo, pais) =>
      datoVivo(p, pais.id, campo as never, pais.datos);

  it('cada dato es el de la partida', () => {
    const { economia, presupuesto } = partida.paises.VEN!;
    const dato = (campo: (typeof CAMPOS_VIVOS)[number]) => datoVivo(partida, 'VEN', campo);
    expect(dato('paro')).toBe(economia!.paro * 100);
    expect(dato('inflacion')).toBe(economia!.inflacion * 100);
    expect(dato('deudaPib')).toBe((presupuesto!.deuda / pibNominal(economia!)) * 100);
    expect(dato('tipoInteres')).toBe(partida.bancos![bancoDelPais('VEN', {})]!.tipo);
    expect(dato('crecimientoPib')).toBeCloseTo(
      (economia!.serie.at(-1)! / economia!.serie.at(-13)! - 1) * 100,
      6,
    );
    expect(datoVivo(partida, 'XXX', 'paro')).toBeNull();
  });

  it('el crecimiento empieza en el de 2010 y pasa poco a poco al de la partida', () => {
    const nueva = jugada('2010-01-01');
    expect(datoVivo(nueva, 'ESP', 'crecimientoPib', { crecimientoPib: 3 })).toBeCloseTo(3, 9);
    nueva.paises.ESP!.economia!.serie = [100, 100, 100, 100, 100, 100, 100];
    // Seis meses sin crecer y medio año al 3 %.
    expect(datoVivo(nueva, 'ESP', 'crecimientoPib', { crecimientoPib: 3 })).toBeCloseTo(1.489, 2);
  });

  it('el mapa se colorea con ellos y lo que no cambia sigue con los de 2010', () => {
    const inflacion = capaPorId('inflacion')!;
    const cambiada = structuredClone(partida);
    cambiada.paises.ESP!.economia!.inflacion = 0.25;
    const color = colorearCapa(inflacion, varios, vivos(cambiada)).colores.get('ESP');
    expect(color).toBe(colorDe(inflacion, 25));
    expect(color).not.toBe(colorearCapa(inflacion, varios).colores.get('ESP'));
    const tipos = capaPorId('tipos')!;
    expect(colorearCapa(tipos, varios, vivos(partida)).colores.size).toBe(IDS.length);
    expect(colorearCapa(tipos, varios).colores.size).toBe(0);
    const poblacion = capaPorId('poblacion')!;
    expect(colorearCapa(poblacion, varios, () => undefined).colores).toEqual(
      colorearCapa(poblacion, varios).colores,
    );
  });
});
