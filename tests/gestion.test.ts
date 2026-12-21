/** Cómo gobierna la IA: no todos los países mejoran (ajuste f20-a4). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { sistemaAcreedores } from '../src/sim/acreedores';
import { crearAzar } from '../src/sim/azar';
import config from '../src/sim/config/gestion.json';
import configEconomia from '../src/sim/config/economia.json';
import { sistemaMercado } from '../src/sim/deuda';
import { efectoDeLaGestion, pibNominal, sistemaEconomia } from '../src/sim/economia';
import {
  calidadDelGobierno,
  gestionEfectiva,
  gobiernoNuevo,
  nivelGestion,
  sistemaGobiernos,
  tutelado,
} from '../src/sim/gestion';
import { presupuestoDeLaIa, sistemaHacienda } from '../src/sim/hacienda';
import { crearMotor } from '../src/sim/motor';
import { crearPartida, type Partida } from '../src/sim/partida';
import { saldo, sistemaPresupuesto } from '../src/sim/presupuesto';
import { paisCompleto } from './ayudas/pais-completo';

const paises = JSON.parse(
  readFileSync(resolve('public/data/paises-2010.json'), 'utf8'),
) as ConjuntoPaises;

/** El mundo hasta `hasta`, con Alemania de jugador. */
function mundo(semilla: number, hasta: string): Partida {
  const motor = crearMotor({
    sistemas: [
      sistemaGobiernos,
      sistemaEconomia,
      sistemaPresupuesto,
      sistemaMercado,
      sistemaAcreedores,
      sistemaHacienda,
    ],
  });
  const partida = crearPartida(
    { paisId: 'DEU', dificultad: 'realista', eventosHistoricos: true, semilla },
    paises.paises,
  );
  motor.atender({ tipo: 'empezar', partida, pausaAutomatica: false });
  motor.atender({ tipo: 'velocidad', velocidad: 64 });
  while (motor.partida!.fecha < hasta) motor.avanzar(400);
  return motor.partida!;
}

describe('la gestión de cada gobierno (ajuste f20-a4)', () => {
  const calidad = (id: string) => calidadDelGobierno(id, paisCompleto(paises, id).mercado);

  it('sale de las instituciones del país: Dinamarca gobierna mejor que Haití o Venezuela', () => {
    expect(nivelGestion(calidad('DNK'))).toBe('buena');
    expect(nivelGestion(calidad('HTI'))).toBe('mala');
    expect(nivelGestion(calidad('VEN'))).toBe('mala');
    expect(calidad('CHN')).toBeGreaterThan(calidad('IND'));
  });

  it('cada gobierno es distinto, según el azar de la partida, y dura unos años', () => {
    const azar = crearAzar(7);
    const gobiernos = Array.from({ length: 200 }, () => gobiernoNuevo(0.5, '2010-02-01', azar));
    const gestiones = gobiernos.map((g) => g.gestion);
    expect(Math.min(...gestiones)).toBeLessThan(config.mala);
    expect(Math.max(...gestiones)).toBeGreaterThan(config.buena);
    for (const g of gobiernos) {
      expect(g.gestion).toBeGreaterThanOrEqual(0);
      expect(g.gestion).toBeLessThanOrEqual(1);
      expect(g.hasta >= '2012-08-01' && g.hasta <= '2015-02-01', g.hasta).toBe(true);
    }
  });

  it('una mala gestión desgasta la productividad más de lo que una buena la empuja', () => {
    expect(efectoDeLaGestion(undefined)).toBe(0);
    expect(efectoDeLaGestion(config.centro)).toBe(0);
    expect(efectoDeLaGestion(1)).toBeGreaterThan(0);
    expect(-efectoDeLaGestion(0)).toBeGreaterThan(3 * efectoDeLaGestion(1));
  });

  it('con el mismo déficit, el bueno recorta, el regular lo deja pasar y el malo derrocha', () => {
    const factor = (gestion: number) => {
      const espana = paisCompleto(paises, 'ESP');
      espana.economia.gestion = gestion;
      const d = presupuestoDeLaIa(espana.presupuesto, espana.economia, espana.mercado);
      return d.ministerios.sanidad.personal / espana.presupuesto.ministerios.sanidad.personal;
    };
    expect(factor(0.8)).toBeLessThan(1);
    expect(factor(0.45)).toBeGreaterThan(1);
    expect(factor(0.1)).toBeGreaterThan(factor(0.45) + 0.015);
  });
});

describe('la intervención de fuera (ajuste f20-a4)', () => {
  it('tutelado por el FMI o por una ayuda con condiciones, gestiona mejor; al acabar, vuelve a lo suyo', () => {
    const haiti = paisCompleto(paises, 'HTI');
    const gobierno = { gestion: 0.3, hasta: '2014-01-01' };
    expect(tutelado(haiti.mercado)).toBe(false);
    expect(gestionEfectiva(gobierno, haiti.mercado)).toBe(0.3);
    haiti.mercado.programa = { tipo: 'fmi', meses: 36 };
    expect(gestionEfectiva(gobierno, haiti.mercado)).toBeCloseTo(0.3 + config.mejoraTutela, 10);
    // A un buen gobierno, la tutela no lo empeora; a uno pésimo, no lo arregla.
    expect(gestionEfectiva({ ...gobierno, gestion: 0.9 }, haiti.mercado)).toBe(0.9);
    expect(nivelGestion(gestionEfectiva({ ...gobierno, gestion: 0 }, haiti.mercado))).toBe('mala');
    haiti.mercado.programa = null;
    expect(gestionEfectiva(gobierno, haiti.mercado)).toBe(0.3);
  });
});

describe('no todos los países mejoran (ajuste f20-a4)', () => {
  it(
    'en cinco años, unos avanzan y otros empobrecen o se endeudan; y cada partida es distinta',
    { timeout: 20_000 },
    () => {
      const una = mundo(11, '2015-01-02');
      const otra = mundo(12, '2015-01-02');
      const porHabitante = (p: Partida, id: string): number => {
        const e = p.paises[id]!.economia!;
        const poblacion = (1 + configEconomia.crecimientoPoblacion[e.nivelRenta]) ** 5;
        return e.pib / paises.paises[id]!.datos.pib! / poblacion;
      };
      const ids = Object.keys(una.paises).filter((id) => una.paises[id]!.presupuesto);
      const parte = (p: Partida, prueba: (id: string) => boolean): number =>
        ids.filter((id) => p.paises[id]!.economia && prueba(id)).length / ids.length;
      for (const p of [una, otra]) {
        const empeoran = parte(p, (id) => porHabitante(p, id) < 1);
        expect(empeoran).toBeGreaterThan(0.12);
        expect(empeoran).toBeLessThan(0.45);
        expect(parte(p, (id) => porHabitante(p, id) > 1.05)).toBeGreaterThan(0.35);
        const deficit = (id: string) =>
          -saldo(p.paises[id]!.presupuesto!) / pibNominal(p.paises[id]!.economia!);
        const deficit2010 = (id: string) => {
          const { gastoPublicoPib, ingresosPublicosPib } = paises.paises[id]!.datos;
          return (gastoPublicoPib! - ingresosPublicosPib!) / 100;
        };
        expect(parte(p, (id) => deficit(id) > deficit2010(id))).toBeGreaterThan(0.35);
      }
      // Los mal gobernados van peor que los bien gobernados.
      const media = (nivel: string) => {
        const grupo = ids.filter((id) => {
          const g = una.paises[id]!.gobierno;
          return g && nivelGestion(calidadDelGobierno(id, una.paises[id]!.mercado)) === nivel;
        });
        return grupo.reduce((t, id) => t + porHabitante(una, id), 0) / grupo.length;
      };
      expect(media('mala')).toBeLessThan(media('buena') - 0.1);
      // Con otro azar, otros gobiernos: muchos países acaban de forma distinta.
      const distintos = ids.filter(
        (id) => Math.abs(porHabitante(una, id) - porHabitante(otra, id)) > 0.03,
      );
      expect(distintos.length / ids.length).toBeGreaterThan(0.3);
      // El país del jugador lo gobierna el jugador: sin gestión de la IA.
      expect(una.paises.DEU!.gobierno).toBeUndefined();
      expect(una.paises.DEU!.economia!.gestion).toBeUndefined();
    },
  );
});
