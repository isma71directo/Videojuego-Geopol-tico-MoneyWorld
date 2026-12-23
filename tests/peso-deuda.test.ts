// @vitest-environment happy-dom
/** Lo que pesa la deuda: un castigo gradual, también con moneda propia (tarea f31-t1). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import config from '../src/sim/config/deuda.json';
import { sistemaMercado } from '../src/sim/deuda';
import { crearPartida } from '../src/sim/partida';
import {
  aniosDeIngresos,
  efectoDeLaDeuda,
  pesoInicial,
  popularidadDeLaDeuda,
} from '../src/sim/peso-deuda';
import { MINISTERIOS, PARTIDAS, totalIngresos } from '../src/sim/presupuesto';
import { apuroDe, evolucion, pesoDeLaDeuda } from '../src/ui/peso-deuda-vista';
import { paisCompleto } from './ayudas/pais-completo';

const paises = JSON.parse(
  readFileSync(resolve('public/data/paises-2010.json'), 'utf8'),
) as ConjuntoPaises;

/** Un país cuyo Gobierno gasta una parte de más desde 2010 y no vuelve a decidir nada. */
function trasAnios(id: string, gastoDeMas: number, anios: number) {
  const pais = paisCompleto(paises, id, 1, { jugador: true });
  for (const m of MINISTERIOS) {
    for (const p of PARTIDAS) pais.presupuesto.ministerios[m][p] *= 1 + gastoDeMas;
  }
  let crisis = false;
  for (let i = 0; i < 12 * anios; i++) {
    pais.avanzar(1);
    crisis ||= pais.mercado.programa !== null;
  }
  return { ...pais, crisis };
}

describe('lo que hace la deuda', () => {
  it('en 2010 nadie nota nada, tenga la deuda que tenga', () => {
    for (const id of ['JPN', 'USA', 'ESP', 'GRC', 'NGA']) {
      const { mercado, presupuesto } = paisCompleto(paises, id);
      const efecto = efectoDeLaDeuda(mercado.peso, presupuesto, 1);
      expect(efecto.crecimiento, id).toBeCloseTo(0, 10);
      expect(efecto.popularidad, id).toBeCloseTo(0, 10);
      expect(efecto.riesgo, id).toBe(0);
    }
  });

  it('cuanto más se debe, menos crecimiento, menos popularidad y más prima; deber menos, ayuda', () => {
    const { mercado, presupuesto } = paisCompleto(paises, 'USA');
    const { deuda } = presupuesto;
    const con = (veces: number) => {
      presupuesto.deuda = deuda * veces;
      return efectoDeLaDeuda(mercado.peso, presupuesto, 1);
    };
    const [menos, algo, mucho] = [con(0.5), con(1.5), con(2)];
    expect(algo.crecimiento).toBeLessThan(0);
    expect(mucho.crecimiento).toBeLessThan(algo.crecimiento);
    expect(mucho.popularidad).toBeLessThan(algo.popularidad);
    expect(mucho.riesgo).toBeGreaterThan(algo.riesgo);
    // Bajarla también se gana, pero menos de lo que se pierde al subirla lo mismo.
    expect(menos.crecimiento).toBeGreaterThan(0);
    expect(menos.crecimiento).toBeLessThan(-algo.crecimiento);
    expect(menos.popularidad).toBeGreaterThan(0);
    expect(menos.riesgo).toBe(0);
    // Y tiene un límite.
    expect(con(100).crecimiento).toBe(-config.peso.crecimientoMaximo);
    expect(con(100).popularidad).toBe(-config.peso.popularidadMaxima);
  });

  it('una deuda de menos de un año de ingresos no pesa, aunque suba', () => {
    const { mercado, presupuesto } = paisCompleto(paises, 'NGA');
    presupuesto.deuda *= 1.25;
    expect(aniosDeIngresos(presupuesto)).toBeLessThan(1);
    expect(efectoDeLaDeuda(mercado.peso, presupuesto, 1).crecimiento).toBeCloseTo(0, 10);
  });

  it('en fácil pesa menos', () => {
    const { mercado, presupuesto } = paisCompleto(paises, 'USA');
    presupuesto.deuda *= 1.5;
    const en = (dureza: number): number =>
      efectoDeLaDeuda(mercado.peso, presupuesto, dureza).crecimiento;
    expect(en(0.5)).toBeGreaterThan(en(1));
  });

  it('la popularidad se va poco a poco', () => {
    const { mercado, presupuesto } = paisCompleto(paises, 'USA');
    const peso = mercado.peso!;
    presupuesto.deuda *= 2;
    const efecto = efectoDeLaDeuda(peso, presupuesto, 1);
    const primero = popularidadDeLaDeuda(peso, efecto);
    expect(primero).toBeLessThan(0);
    expect(primero).toBeGreaterThan(efecto.popularidad / 5);
    for (let i = 0; i < 100; i++) popularidadDeLaDeuda(peso, efecto);
    expect(peso.popularidad).toBeCloseTo(efecto.popularidad, 1);
  });

  it('gastar mucho a crédito sale mal también con moneda propia (Estados Unidos)', () => {
    const sin = trasAnios('USA', 0, 10);
    const con = trasAnios('USA', 0.5, 10);
    // Al principio se crece más; con los años, la deuda se lo come.
    const [al2, al10] = [24, 120].map((m) => con.economia.serie[m]! / sin.economia.serie[m]!);
    expect(al2).toBeGreaterThan(1.02);
    expect(al10).toBeLessThan(1);
    expect(con.mercado.prima).toBeGreaterThan(2 * sin.mercado.prima);
  });

  it('Japón no quiebra en diez años solo por la deuda que tenía en 2010', () => {
    const { crisis, mercado } = trasAnios('JPN', 0, 10);
    expect(crisis).toBe(false);
    expect(mercado.prima).toBeLessThan(4);
  });

  it('en la partida, la deuda mueve la popularidad de cada país', () => {
    const partida = crearPartida(
      { paisId: 'USA', dificultad: 'normal', eventosHistoricos: true, semilla: 3 },
      paises.paises,
    );
    const usa = partida.paises.USA!;
    const antes = usa.popularidad;
    usa.presupuesto!.deuda *= 2;
    const mes = [{ ritmo: 'mensual' as const, fecha: '2010-02-01' }];
    sistemaMercado(mes, partida, null as never);
    expect(usa.popularidad).toBeLessThan(antes);
    expect(usa.popularidad - antes).toBeCloseTo(usa.mercado!.peso!.popularidad, 6);
  });

  it('una partida ya empezada cuenta desde lo primero que guardó', () => {
    const pais = paisCompleto(paises, 'ESP', 1, { jugador: true });
    const en2010 = aniosDeIngresos(pais.presupuesto);
    pais.avanzar(24);
    expect(aniosDeIngresos(pais.presupuesto)).toBeGreaterThan(en2010 + 0.2);
    expect(Math.abs(pesoInicial(pais.presupuesto).anios2010 - en2010)).toBeLessThan(0.15);
  });
});

describe('lo que se ve en «Deuda y Tesoro»', () => {
  const vista = (id: string, meses: number) => {
    const pais = paisCompleto(paises, id, 1, { jugador: true });
    pais.avanzar(meses);
    const elemento = pesoDeLaDeuda({
      id,
      presupuesto: pais.presupuesto,
      economia: pais.economia,
      mercado: pais.mercado,
      tesoreria: pais.estado.tesoreria,
      fecha: '2012-01-15',
      dureza: 1,
    })!;
    return { ...pais, texto: elemento.textContent!, elemento };
  };

  it('dice cuánto se debe frente a lo que se ingresa, en 2010, ahora y dentro de un año', () => {
    const { texto, elemento, presupuesto } = vista('USA', 24);
    const n = (100 * presupuesto.deuda) / totalIngresos(presupuesto);
    expect(texto).toContain(`${n.toFixed(1).replace('.', ',')} %`);
    expect(elemento.querySelectorAll('.peso-deuda__leyenda li')).toHaveLength(3);
    expect(texto).toContain('Se debe más que en 2010');
    expect(texto).not.toMatch(/juego\.|\{|NaN|undefined|PIB/);
  });

  it('sin moneda propia, la prima es la que ya mira la deuda', () => {
    expect(vista('ESP', 12).texto).toContain('Prima (según la deuda)');
    expect(vista('USA', 12).texto).toContain('Prima, por deber más');
  });

  it('enseña la deuda mes a mes, con la de 2010 y hacia dónde va; al empezar, aún no', () => {
    const serie = { ingresos: [40, 40, 38], gastos: [44, 44, 45], deuda: [60, 62, 66] };
    expect(evolucion({ ingresos: [40], gastos: [44], deuda: [60] }, 1.5, 1.8)).toBeNull();
    const grafico = evolucion(serie, 1.5, 1.8)!;
    expect(grafico.textContent).toContain('Hasta hoy');
    expect(grafico.textContent).toContain('Con lo decidido, dentro de un año');
    expect(grafico.textContent).toContain('En 2010');
    // La tabla: cada mes, lo que se debe por cada 100 que se ingresan.
    grafico.querySelector('button')!.click();
    expect(grafico.querySelector('table')!.textContent).toMatch(/173,7/);
    expect(grafico.textContent).not.toMatch(/juego\.|NaN|undefined/);
  });

  it('una partida antigua recién cargada ya compara con lo primero que guardó', () => {
    const { presupuesto } = paisCompleto(paises, 'ESP');
    presupuesto.serie = { ingresos: [40, 40], gastos: [44, 44], deuda: [60, 80] };
    expect(efectoDeLaDeuda(undefined, presupuesto, 1).anios2010).toBeCloseTo(1.5, 10);
  });

  it('aprieta según la parte de los ingresos que se va en intereses', () => {
    expect([0.02, 0.1, 0.2, 0.4].map(apuroDe)).toEqual(['poco', 'algo', 'mucho', 'demasiado']);
  });
});
