/** Las acciones que ordena la IA (tarea f33-t3): con las mismas reglas que el jugador. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { ocurrir, type PaisConDatos } from '../src/sim/acontecimientos';
import { duraciones, ordenarAccion, preverAccion } from '../src/sim/acciones';
import { ACCION, enMarcha, type TipoAccion } from '../src/sim/acciones-datos';
import { loQueAtrae, sistemaAccionesIa } from '../src/sim/acciones-ia';
import { crearAzar } from '../src/sim/azar';
import config from '../src/sim/config/acciones.json';
import { sumarMeses } from '../src/sim/efectos';
import { crearPartida, type Partida } from '../src/sim/partida';
import { totalIngresos, type Ministerio } from '../src/sim/presupuesto';

const { paises } = JSON.parse(
  readFileSync(resolve('public/data/paises-2010.json'), 'utf8'),
) as ConjuntoPaises;
const pocos = Object.fromEntries(
  ['ESP', 'FRA', 'DEU', 'NGA', 'BRA', 'IND', 'PRT', 'CHL'].map((id) => [id, paises[id]!]),
);

let partida: Partida;
const de = (pais: string): PaisConDatos => partida.paises[pais] as PaisConDatos;
beforeEach(() => {
  partida = crearPartida(
    { paisId: 'ESP', dificultad: 'realista', eventosHistoricos: true, semilla: 5 },
    pocos,
  );
});
/** Pasan los meses solo para lo que decide la IA. */
const pasan = (meses: number, semilla = 7): void => {
  const azar = crearAzar(semilla);
  for (let i = 0; i < meses; i++) {
    partida.fecha = sumarMeses(partida.fecha, 1);
    sistemaAccionesIa([{ ritmo: 'mensual', fecha: partida.fecha }], partida, azar);
  }
};
/** Con las cuentas saneadas (o hundidas). */
const cuentas = (pais: string, parte: number): void => {
  const { presupuesto } = de(pais);
  const { ingresos } = presupuesto;
  const gasto = totalIngresos(presupuesto);
  for (const k of Object.keys(ingresos) as (keyof typeof ingresos)[]) ingresos[k] *= parte;
  de(pais).tesoreria = gasto * (parte > 1 ? 0.5 : 0.05);
};
const ministros = (pais: string, competencia: number): void => {
  for (const m of Object.values(de(pais).gabinete!.ministros)) m.competencia = competencia;
};

describe('Las acciones de la IA', () => {
  it('ordena alguna de vez en cuando, nunca en el país del jugador, y sin pasarse de su tope', () => {
    for (const pais of Object.keys(pocos)) cuentas(pais, 1.4);
    for (let i = 0; i < 24; i++) {
      pasan(1, 100 + i);
      for (const pais of Object.keys(pocos)) {
        const activas = (de(pais).acciones ?? []).filter(enMarcha);
        const alAnio = activas.reduce((t, a) => t + a.alAnio, 0);
        expect(alAnio).toBeLessThanOrEqual(
          totalIngresos(de(pais).presupuesto) * config.ia.tope * 1.05,
        );
      }
    }
    expect(de('ESP').acciones ?? []).toEqual([]);
    const total = Object.values(partida.paises).reduce((t, e) => t + (e.acciones?.length ?? 0), 0);
    // (Siete países, dos años.)
    expect(total).toBeGreaterThan(4);
    expect(total).toBeLessThan(30);
  });

  it('con las cuentas hundidas no gasta en acciones, y va quitando sus programas', () => {
    const pais = 'DEU';
    cuentas(pais, 1.4);
    ministros(pais, 90);
    const accion = 'contratarMedicos';
    expect(
      ordenarAccion(partida, pais, { accion, tamano: 1, dura: duraciones(accion).maxima }),
    ).not.toBeNull();
    cuentas(pais, 0.3);
    pasan(24);
    const suyas = de(pais).acciones!;
    expect(suyas).toHaveLength(1);
    expect(suyas[0]!.retirada).toBe(true);
  });

  it('una intervención la retira antes quien es competente', () => {
    const accion = 'controlPrecios';
    const retiradas = (competencia: number): number => {
      let n = 0;
      for (let semilla = 1; semilla <= 30; semilla++) {
        partida = crearPartida(
          { paisId: 'ESP', dificultad: 'realista', eventosHistoricos: true, semilla: 5 },
          pocos,
        );
        ministros('FRA', competencia);
        cuentas('FRA', 1.4);
        ordenarAccion(partida, 'FRA', { accion, tamano: 1, dura: 0 });
        partida.fecha = sumarMeses(partida.fecha, 12 * config.ia.aguanta);
        pasan(8, semilla);
        if (de('FRA').acciones![0]!.retirada) n++;
      }
      return n;
    };
    expect(retiradas(90)).toBeGreaterThan(retiradas(10));
  });

  it('ante algo grave ordena una acción de emergencia que sirve; sin nada grave, ninguna', () => {
    const emergencias = (pais: string) =>
      (de(pais).acciones ?? []).filter((a) => ACCION[a.tipo].clase === 'emergencia');
    const hecho = ocurrir(partida, {
      tipo: 'epidemia',
      pais: 'FRA',
      fecha: partida.fecha,
      lugar: 0,
      intensidad: 3,
    })!;
    for (let i = 0; i < 20 && emergencias('FRA').length === 0; i++) {
      sistemaAccionesIa([{ ritmo: 'mensual', fecha: partida.fecha }], partida, crearAzar(50 + i));
    }
    expect(emergencias('FRA')).toHaveLength(1);
    expect(emergencias('FRA')[0]!.hecho).toBe(hecho.id);
    expect(ACCION[emergencias('FRA')[0]!.tipo].cuando).toContain('epidemia');
    expect(emergencias('DEU')).toEqual([]);
    // Una por suceso, si no es de los más graves.
    for (let i = 0; i < 20; i++) {
      sistemaAccionesIa([{ ritmo: 'mensual', fecha: partida.fecha }], partida, crearAzar(90 + i));
    }
    expect(emergencias('FRA')).toHaveLength(1);
  });

  it('elige según lo que pasa: poca popularidad, precios altos o mucho paro', () => {
    const vale = (accion: TipoAccion): number =>
      loQueAtrae(
        partida,
        'BRA',
        preverAccion(partida, 'BRA', { accion, tamano: 1, dura: duraciones(accion).normal })!,
      );
    de('BRA').popularidad = 60;
    const [tranquilo, precios] = [vale('toparLuz'), vale('controlPrecios')];
    de('BRA').popularidad = 20;
    expect(vale('toparLuz')).toBeGreaterThan(tranquilo);
    de('BRA').popularidad = 60;
    de('BRA').economia.inflacion = 0.15;
    expect(vale('controlPrecios')).toBeGreaterThan(precios);
    // (Y pesa lo que opina quien lleva el ministerio.)
    expect(ACCION.toparLuz.ministerio satisfies Ministerio).toBe('energia');
  });
});
