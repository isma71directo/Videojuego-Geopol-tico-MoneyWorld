/** Los impuestos en el motor (Fase 21). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import config from '../src/sim/config/impuestos.json';
import { completarMercado } from '../src/sim/deuda';
import { completarEconomia, pibNominal } from '../src/sim/economia';
import { desempaquetar, JUEGO } from '../src/sim/guardado';
import { fechaDeAplicacion, haciendaDelMes } from '../src/sim/hacienda';
import {
  avanzarEstrenos,
  conImpuesto,
  crearImpuesto,
  cuotaIrpf,
  DEFINICIONES,
  economiaSumergida,
  IMPUESTOS,
  impuestosDeLaIa,
  multiplicarTipos,
  parametrosDe2010,
  picoDe,
  quitarImpuesto,
  rendimientoDe,
  rinde,
  tipoEfectivoDe,
  tipoMedio,
  tiposDeLosImpuestos,
} from '../src/sim/impuestos';
import { crearPartida, FORMATO_PARTIDA } from '../src/sim/partida';
import {
  avanzarPresupuesto,
  completarPresupuesto,
  faltaPresupuesto,
  INGRESOS,
  totalIngresos,
  type CambioPresupuesto,
} from '../src/sim/presupuesto';
import { paisCompleto, type PaisCompleto } from './ayudas/pais-completo';

const paises = JSON.parse(
  readFileSync(resolve('public/data/paises-2010.json'), 'utf8'),
) as ConjuntoPaises;
const jugables = Object.values(paises.paises).filter((p) => p.jugable);

describe('los impuestos de 2010 (tarea f21-t1)', () => {
  it('cada país empieza con sus tipos: España, un IVA del 16 % y un IRPF de hasta el 43 %', () => {
    const espana = parametrosDe2010('ESP', 'alto');
    expect(espana.iva).toEqual({ general: 16, reducido: 7, superreducido: 4 });
    expect(espana.sociedades.general).toBe(30);
    expect(espana.irpf.at(-1)!.tipo).toBe(43);
    expect(espana.irpf[0]!.desde).toBeGreaterThan(0);
    // Irlanda, el de sociedades más bajo; Rusia, un IRPF plano; los Emiratos, sin IVA ni IRPF.
    expect(parametrosDe2010('IRL', 'alto').sociedades.general).toBe(12.5);
    expect(parametrosDe2010('RUS', 'medio-alto').irpf).toHaveLength(1);
    const emiratos = parametrosDe2010('ARE', 'alto');
    expect(emiratos.iva.general).toBe(0);
    expect(emiratos.irpf).toEqual([]);
  });

  it('en todos los países, con los tipos de 2010 se recauda justo lo de 2010', () => {
    for (const { id } of jugables) {
      const { presupuesto } = paisCompleto(paises, id);
      const tipos = tiposDeLosImpuestos(presupuesto.impuestos);
      for (const i of INGRESOS) {
        expect(tipos[i], `${id} ${i}`).toBeCloseTo(presupuesto.tipos[i], 10);
      }
      for (const k of IMPUESTOS) {
        const { impuestos } = presupuesto;
        expect(Number.isFinite(rendimientoDe(impuestos, k)), `${id} ${k}`).toBe(true);
        // Nadie empieza por encima de su pico: subir un poco siempre recauda más.
        expect(tipoMedio(k, impuestos, impuestos.desigualdad), `${id} ${k}`).toBeLessThan(
          picoDe(impuestos, k),
        );
      }
    }
  });

  it('el IRPF por tramos: cada parte del sueldo paga su tipo, y quien más gana paga más parte', () => {
    const tramos = [
      { desde: 0.5, tipo: 20 },
      { desde: 1, tipo: 40 },
    ];
    expect(cuotaIrpf(0.4, tramos)).toBe(0);
    expect(cuotaIrpf(1, tramos)).toBeCloseTo(0.1, 10);
    expect(cuotaIrpf(3, tramos)).toBeCloseTo(0.1 + 0.8, 10);
    expect(cuotaIrpf(3, tramos) / 3).toBeGreaterThan(cuotaIrpf(1, tramos) / 1);
    // Bajar el mínimo exento o subir un tramo sube el tipo medio.
    const p = parametrosDe2010('ESP', 'alto');
    const medio = tipoMedio('irpf', p);
    expect(medio).toBeGreaterThan(10);
    expect(medio).toBeLessThan(35);
    const sinMinimo = { ...p, irpf: [{ ...p.irpf[0]!, desde: 0 }, ...p.irpf.slice(1)] };
    expect(tipoMedio('irpf', sinMinimo)).toBeGreaterThan(medio);
  });
});

describe('subir un impuesto (Fase 21)', () => {
  it('recauda más hasta un punto y después menos (prueba del GDD), en todos los impuestos', () => {
    for (const k of IMPUESTOS) {
      const { pico } = DEFINICIONES[k];
      expect(rinde(pico * 0.5, pico), k).toBeLessThan(rinde(pico, pico));
      expect(rinde(pico * 1.5, pico), k).toBeLessThan(rinde(pico, pico));
      // Y nunca es negativo ni gratis: a tipos muy bajos, casi todo el tipo se cobra.
      expect(rinde(pico * 0.1, pico), k).toBeCloseTo(pico * 0.1, pico > 10 ? 1 : 2);
    }
  });

  it('subir el IVA en España recauda más; ponerlo al 40 %, menos que en su punto óptimo', () => {
    const conIva = (general: number): number => {
      const espana = paisCompleto(paises, 'ESP');
      espana.presupuesto.impuestos.iva = { general, reducido: general / 2, superreducido: 4 };
      avanzarPresupuesto(espana.presupuesto, espana.economia, espana.estado);
      return totalIngresos(espana.presupuesto) / pibNominal(espana.economia);
    };
    expect(conIva(21)).toBeGreaterThan(conIva(16) + 0.005);
    const { impuestos } = paisCompleto(paises, 'ESP').presupuesto;
    const con = (t: number) =>
      tipoEfectivoDe('iva', impuestos, {
        ...impuestos,
        iva: { general: t, reducido: t, superreducido: t },
      });
    expect(con(40)).toBeLessThan(con(30));
  });

  it('el ajuste de un rescate sube los tipos de verdad', () => {
    const { impuestos } = paisCompleto(paises, 'GRC').presupuesto;
    const iva = impuestos.iva.general;
    const tramo = impuestos.irpf.at(-1)!.tipo;
    multiplicarTipos(impuestos, 1.1);
    expect(impuestos.iva.general).toBeCloseTo(iva * 1.1, 10);
    expect(impuestos.irpf.at(-1)!.tipo).toBeCloseTo(tramo * 1.1, 10);
    multiplicarTipos(impuestos, 100);
    expect(impuestos.iva.general).toBe(DEFINICIONES.iva.maximo);
  });
});

describe('cambiar, crear y quitar impuestos (tarea f21-t2)', () => {
  /** Un país del jugador, y un mes de Hacienda con unos cambios. */
  const delJugador = (id: string) => paisCompleto(paises, id, 1, { jugador: true });
  const mes = (p: PaisCompleto, fecha: string, cambios?: CambioPresupuesto[]): void => {
    haciendaDelMes(p.presupuesto, p.economia, p.mercado, {
      esJugador: true,
      fecha,
      cambios,
      estado: p.estado,
    });
  };

  it('cada cambio vale según su impuesto: el IVA, el mes siguiente; el IRPF, en enero; uno nuevo, a los 6 meses', () => {
    const iva: CambioPresupuesto = {
      tipo: 'impuesto',
      impuesto: 'iva',
      valor: { general: 18, reducido: 8, superreducido: 4 },
    };
    const irpf: CambioPresupuesto = { tipo: 'impuesto', impuesto: 'irpf', valor: [] };
    const lujo: CambioPresupuesto = { tipo: 'crearImpuesto', impuesto: 'lujo', valor: 10 };
    expect(fechaDeAplicacion(iva, '2010-06-10', 'alto')).toBe('2010-07-01');
    expect(fechaDeAplicacion(irpf, '2010-06-10', 'alto')).toBe('2011-01-01');
    expect(fechaDeAplicacion(lujo, '2010-06-10', 'alto')).toBe('2011-01-01');
    expect(fechaDeAplicacion(lujo, '2010-02-10', 'alto')).toBe('2010-09-01');
    const espana = delJugador('ESP');
    mes(espana, '2010-07-01', [iva, irpf]);
    expect(espana.presupuesto.impuestos.iva.general).toBe(18);
    expect(espana.presupuesto.impuestos.irpf.length).toBeGreaterThan(0);
    mes(espana, '2011-01-01');
    expect(espana.presupuesto.impuestos.irpf).toEqual([]);
  });

  it('un impuesto nuevo no recauda hasta que acaba su plazo, y al principio recauda menos', () => {
    const espana = delJugador('ESP');
    const { impuestos } = espana.presupuesto;
    expect(impuestos.activos.azucaradas).toBeFalsy();
    expect(tipoEfectivoDe('azucaradas', impuestos)).toBe(0);
    crearImpuesto(impuestos, 'azucaradas', 20);
    const alEstrenarse = tipoEfectivoDe('azucaradas', impuestos);
    for (let i = 0; i < 12; i++) avanzarEstrenos(impuestos);
    const alAnio = tipoEfectivoDe('azucaradas', impuestos);
    expect(alEstrenarse).toBeGreaterThan(0);
    expect(alEstrenarse).toBeCloseTo(alAnio * config.parteEstreno, 10);
    expect(impuestos.estreno).toEqual({});
    quitarImpuesto(impuestos, 'azucaradas');
    expect(tipoEfectivoDe('azucaradas', impuestos)).toBe(0);
  });

  it('lo que no tiene sentido no se aplica: tipos negativos, de más o tramos desordenados', () => {
    const { impuestos } = delJugador('ESP').presupuesto;
    const iva = conImpuesto(impuestos, 'iva', { general: 900, reducido: -5 } as never).iva;
    expect(iva).toEqual({ general: DEFINICIONES.iva.maximo, reducido: 0, superreducido: 4 });
    const { irpf } = conImpuesto(impuestos, 'irpf', [
      { desde: 2, tipo: 45 },
      { desde: 0.4, tipo: 20 },
      { desde: 2, tipo: 50 },
    ]);
    expect(irpf.map((t) => t.desde)).toEqual([0.4, 2]);
    // Y el impuesto de verdad no se toca hasta que se aplica.
    expect(impuestos.iva.general).toBe(16);
  });

  it('subir impuestos frena el consumo (y la economía); y la economía sumergida crece con la presión', () => {
    const sube = delJugador('ESP');
    const igual = delJugador('ESP');
    mes(sube, '2010-02-01', [
      {
        tipo: 'impuesto',
        impuesto: 'iva',
        valor: { general: 30, reducido: 25, superreducido: 20 },
      },
    ]);
    sube.avanzar(12);
    igual.avanzar(12);
    expect(totalIngresos(sube.presupuesto)).toBeGreaterThan(totalIngresos(igual.presupuesto));
    expect(sube.economia.pib).toBeLessThan(igual.economia.pib * 0.995);
    const sumergida = (p: PaisCompleto) =>
      economiaSumergida(p.presupuesto.impuestos, p.economia.nivelRenta, 50);
    expect(sumergida(sube)).toBeGreaterThan(sumergida(igual) + 0.02);
    expect(sumergida(delJugador('NGA'))).toBeGreaterThan(sumergida(igual));
  });

  it('la IA: con un déficit alto, un buen gobierno sube impuestos; uno malo los baja, sin mirar el déficit', () => {
    const tras = (deficit: number, postura: 'prudente' | 'laxo' | 'derroche') => {
      const { impuestos } = paisCompleto(paises, 'ESP').presupuesto;
      impuestosDeLaIa(impuestos, deficit, postura);
      return impuestos.iva.general;
    };
    expect(tras(0.09, 'prudente')).toBeGreaterThan(16);
    expect(tras(0.09, 'laxo')).toBe(16);
    expect(tras(0.09, 'derroche')).toBeLessThan(16);
    expect(tras(-0.02, 'prudente')).toBeLessThan(16);
    expect(tras(0.02, 'prudente')).toBe(16);
  });
});

describe('partidas guardadas (tarea f21-t1)', () => {
  it('una partida de la v0.21 (formato 9) recibe sus impuestos y recauda lo mismo', () => {
    const partida = crearPartida(
      { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 9 },
      paises.paises,
    );
    const antigua = structuredClone(partida) as unknown as {
      paises: Record<string, { presupuesto: Record<string, unknown> | null }>;
    };
    for (const estado of Object.values(antigua.paises)) delete estado.presupuesto?.impuestos;
    const cargada = desempaquetar({
      juego: JUEGO,
      formato: 9,
      version: '0.21.2',
      partida: { ...antigua, formato: 9 },
    }).partida;
    expect(cargada.formato).toBe(FORMATO_PARTIDA);
    expect(faltaPresupuesto(cargada)).toBe(true);
    completarEconomia(cargada, paises.paises);
    completarPresupuesto(cargada, paises.paises);
    completarMercado(cargada, paises.paises);
    expect(faltaPresupuesto(cargada)).toBe(false);
    expect(cargada).toEqual(partida);
  });
});
