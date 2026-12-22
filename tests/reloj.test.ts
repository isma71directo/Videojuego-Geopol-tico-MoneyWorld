/** Reloj del juego por horas (tarea f11-t1). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import config from '../src/sim/config/tiempo.json';
import { avanzarPartida, crearPartida, FECHA_INICIO, HORA_INICIO } from '../src/sim/partida';
import {
  avanzarHoras,
  diaDeLaSemana,
  EMPIEZA_EN_PAUSA,
  horaAbsoluta,
  horasQueTocan,
  momentoDe,
  msPorHora,
  pasosDelDia,
  seVeLaNoche,
  velocidadVecina,
  VELOCIDADES,
  type Paso,
  type Ritmo,
} from '../src/sim/reloj';

const inicio = { fecha: '2010-01-01', hora: 0 };
const cuenta = (pasos: Paso[]): Record<Ritmo, number> => {
  const total = { diario: 0, semanal: 0, mensual: 0, anual: 0 };
  for (const paso of pasos) total[paso.ritmo]++;
  return total;
};

describe('calendario del reloj (tarea f11-t1)', () => {
  it('un año de juego: 365 pasos diarios, 52 semanales, 12 mensuales y 1 anual (prueba del GDD)', () => {
    const { momento, pasos } = avanzarHoras(inicio, 365 * 24);
    expect(momento).toEqual({ fecha: '2011-01-01', hora: 0 });
    expect(cuenta(pasos)).toEqual({ diario: 365, semanal: 52, mensual: 12, anual: 1 });
  });

  it('el mismo año, hora a hora o de golpe, da los mismos pasos en el mismo orden', () => {
    let momento = inicio;
    const pasos: Paso[] = [];
    for (let i = 0; i < 365 * 24; i++) {
      const paso = avanzarHoras(momento, 1);
      momento = paso.momento;
      pasos.push(...paso.pasos);
    }
    expect(momento).toEqual({ fecha: '2011-01-01', hora: 0 });
    expect(pasos).toEqual(avanzarHoras(inicio, 365 * 24).pasos);
  });

  it('un día tiene 24 horas: el paso diario llega justo a medianoche', () => {
    expect(avanzarHoras(inicio, 23)).toEqual({
      momento: { fecha: '2010-01-01', hora: 23 },
      pasos: [],
    });
    expect(avanzarHoras(inicio, 24).pasos).toEqual([{ ritmo: 'diario', fecha: '2010-01-02' }]);
    expect(avanzarHoras({ fecha: '2010-01-01', hora: 23 }, 1).momento).toEqual({
      fecha: '2010-01-02',
      hora: 0,
    });
    expect(avanzarHoras(inicio, 0)).toEqual({ momento: inicio, pasos: [] });
  });

  it('lunes, día 1 y 1 de enero; 2012 es bisiesto', () => {
    // El 1 de enero de 2010 fue viernes y el 4, lunes.
    expect(diaDeLaSemana('2010-01-01')).toBe(4);
    expect(diaDeLaSemana('2010-01-04')).toBe(0);
    expect(pasosDelDia('2010-01-04').map((p) => p.ritmo)).toEqual(['diario', 'semanal']);
    expect(pasosDelDia('2010-03-01').map((p) => p.ritmo)).toEqual(['diario', 'semanal', 'mensual']);
    expect(pasosDelDia('2011-01-01').map((p) => p.ritmo)).toEqual(['diario', 'mensual', 'anual']);
    expect(avanzarHoras({ fecha: '2012-02-28', hora: 12 }, 24).momento.fecha).toBe('2012-02-29');
    expect(cuenta(avanzarHoras({ fecha: '2012-01-01', hora: 0 }, 366 * 24).pasos).diario).toBe(366);
  });

  it('momentos válidos y no válidos', () => {
    expect(momentoDe(horaAbsoluta({ fecha: '2010-07-15', hora: 13 }))).toEqual({
      fecha: '2010-07-15',
      hora: 13,
    });
    expect(() => horaAbsoluta({ fecha: '2010-1-1', hora: 0 })).toThrow(/no válido/);
    expect(() => horaAbsoluta({ fecha: '2010-01-01', hora: 24 })).toThrow(/no válido/);
    expect(() => avanzarHoras(inicio, -1)).toThrow(/no válidas/);
    expect(() => avanzarHoras(inicio, 1.5)).toThrow(/no válidas/);
  });
});

describe('velocidades (ajuste f25-a3, petición del jugador: más rápido y con tres flechas)', () => {
  it('pausa, normal, rápida y muy rápida: un año en unos 29, 9 y 3 minutos', () => {
    expect(VELOCIDADES).toEqual([0, 1, 2, 3]);
    const minutosPorAnio = (v: number) => (msPorHora(v) * 24 * 365) / 60_000;
    expect(minutosPorAnio(1)).toBeCloseTo(29.2, 1);
    expect(minutosPorAnio(2)).toBeCloseTo(8.8, 1);
    expect(minutosPorAnio(3)).toBeCloseTo(2.9, 1);
    expect(msPorHora(0)).toBe(Infinity);
    expect(EMPIEZA_EN_PAUSA).toBe(true);
  });

  it('la noche no se dibuja a la más rápida: parpadearía dos veces por segundo', () => {
    expect([1, 2, 3].map(seVeLaNoche)).toEqual([true, true, false]);
    for (const v of [1, 2, 3].filter(seVeLaNoche)) expect(msPorHora(v) * 24).toBeGreaterThan(1000);
  });

  it('cuenta las horas fotograma a fotograma, guardando lo que sobra', () => {
    // Un segundo a velocidad normal en fotogramas de 16 ms: 5 horas y lo que sobra.
    let resto = 0;
    let horas = 0;
    for (let i = 0; i < 63; i++) {
      const r = horasQueTocan(1, 16, resto);
      horas += r.horas;
      resto = r.restoMs;
    }
    expect(horas).toBe(5);
    expect(resto).toBeCloseTo(8, 6);
    expect(horasQueTocan(2, 60)).toEqual({ horas: 1, restoMs: 0 });
    expect(horasQueTocan(1, 100, 150)).toEqual({ horas: 1, restoMs: 50 });
  });

  it('en pausa no avanza, y un fotograma muy largo no hace saltar el tiempo', () => {
    expect(horasQueTocan(0, 5000, 300)).toEqual({ horas: 0, restoMs: 0 });
    expect(horasQueTocan(3, 60_000).horas).toBe(
      Math.floor(config.maxMsPorFotograma / msPorHora(3)),
    );
    expect(horasQueTocan(1, -5, 100)).toEqual({ horas: 0, restoMs: 100 });
  });

  it('se sube y se baja de velocidad sin salirse', () => {
    expect([0, 1, 2, 3].map((v) => velocidadVecina(v, 1))).toEqual([1, 2, 3, 3]);
    expect([0, 1, 2, 3].map((v) => velocidadVecina(v, -1))).toEqual([0, 0, 1, 2]);
  });
});

describe('la partida avanza (tarea f11-t1)', () => {
  it('empieza el 1 de enero de 2010 a medianoche y guarda la hora', () => {
    const paises = JSON.parse(
      readFileSync(resolve('public/data/paises-2010.json'), 'utf8'),
    ) as ConjuntoPaises;
    const partida = crearPartida(
      { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 3 },
      paises.paises,
    );
    expect([partida.fecha, partida.hora]).toEqual([FECHA_INICIO, HORA_INICIO]);
    const { partida: despues, pasos } = avanzarPartida(partida, 24 * 31 + 9);
    expect([despues.fecha, despues.hora]).toEqual(['2010-02-01', 9]);
    expect(pasos.at(-1)).toEqual({ ritmo: 'mensual', fecha: '2010-02-01' });
    // La partida de antes no cambia y el resto del estado se conserva.
    expect(partida.fecha).toBe(FECHA_INICIO);
    expect(despues.paises).toBe(partida.paises);
    expect(despues.jugador).toEqual(partida.jugador);
  });
});
