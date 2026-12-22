/** Las tasas, los copagos y las multas de cada ministerio (tarea f24-t1). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { desempaquetar, JUEGO } from '../src/sim/guardado';
import {
  cambiarImpuesto,
  crearImpuesto,
  DEFINICIONES,
  delMinisterio,
  efectoEnServicio,
  GRUPOS,
  IMPUESTOS,
  quienPaga,
  sePuedeCrear,
  tipoEfectivoDe,
  tiposDeLosImpuestos,
  type Impuesto,
} from '../src/sim/impuestos';
import { crearPartida, FORMATO_PARTIDA } from '../src/sim/partida';
import {
  completarPresupuesto,
  faltaPresupuesto,
  INGRESOS,
  MINISTERIOS,
  totalIngresos,
} from '../src/sim/presupuesto';
import { calidadObjetivo, serviciosIniciales } from '../src/sim/servicios';
import { paisCompleto } from './ayudas/pais-completo';

const paises = JSON.parse(
  readFileSync(resolve('public/data/paises-2010.json'), 'utf8'),
) as ConjuntoPaises;
const pais = (id: string) => paisCompleto(paises, id, 1, { jugador: true });

/** Un país un año después de poner un impuesto (o sin tocar nada), y lo que sale. */
function trasUnAnio(id: string, k?: Impuesto, tipo = 0) {
  const p = pais(id);
  const { impuestos } = p.presupuesto;
  if (k && impuestos.activos[k]) cambiarImpuesto(impuestos, k, tipo);
  else if (k) {
    crearImpuesto(impuestos, k, tipo);
    impuestos.estreno = {};
  }
  p.avanzar(12);
  return p;
}

describe('los impuestos de cada ministerio (tarea f24-t1)', () => {
  it('todos los ministerios tienen los suyos, y cada uno sabe quién lo paga', () => {
    expect(IMPUESTOS.length).toBeGreaterThanOrEqual(75);
    for (const m of MINISTERIOS) expect(delMinisterio(m).length, m).toBeGreaterThanOrEqual(2);
    for (const k of IMPUESTOS) {
      const { ministerio, afecta, pico, maximo } = DEFINICIONES[k];
      expect(MINISTERIOS, k).toContain(ministerio);
      expect(afecta.length, k).toBeGreaterThan(0);
      for (const g of afecta) expect(GRUPOS[g], `${k} ${g}`).toBeDefined();
      expect(maximo, k).toBeGreaterThan(pico * 0.8);
      const { hogares, empresas } = quienPaga(k);
      expect(hogares + empresas, k).toBeLessThanOrEqual(1);
    }
  });

  it('en 2010 cada país ya cobra muchos, y lo que falta por explicar nunca es negativo', () => {
    for (const { id, jugable } of Object.values(paises.paises)) {
      if (!jugable) continue;
      const { impuestos } = pais(id).presupuesto;
      for (const i of INGRESOS) expect(impuestos.resto[i], `${id} ${i}`).toBeGreaterThanOrEqual(0);
    }
    const espana = pais('ESP').presupuesto.impuestos;
    const suyos = IMPUESTOS.filter((k) => espana.activos[k]);
    expect(suyos.length).toBeGreaterThan(35);
    expect(suyos).toEqual(expect.arrayContaining(['bienesInmuebles', 'copagoSanitario', 'peajes']));
    // La televisión pública la paga cada casa en el Reino Unido, no en España.
    expect(espana.activos.radiotelevision).toBeFalsy();
    expect(pais('GBR').presupuesto.impuestos.activos.radiotelevision).toBe(true);
  });

  it('sin petróleo no se puede cobrar un canon por él', () => {
    expect(sePuedeCrear(pais('ESP').presupuesto.impuestos, 'hidrocarburos')).toBe(false);
    const saudi = pais('SAU').presupuesto;
    expect(saudi.impuestos.activos.hidrocarburos).toBe(true);
    expect(tipoEfectivoDe('hidrocarburos', saudi.impuestos)).toBeGreaterThan(0.02);
    expect(sePuedeCrear(pais('ESP').presupuesto.impuestos, 'plasticos')).toBe(true);
  });

  it('cada una recauda algo creíble: ninguna de las nuevas arregla un país ella sola', () => {
    const p = pais('ESP');
    for (const k of IMPUESTOS) {
      const { impuestos } = p.presupuesto;
      if (impuestos.activos[k] || !sePuedeCrear(impuestos, k)) continue;
      const copia = structuredClone(impuestos);
      crearImpuesto(copia, k, DEFINICIONES[k].pico);
      copia.estreno = {};
      const delPib = tipoEfectivoDe(k, copia) * copia.pesos[DEFINICIONES[k].categoria];
      expect(delPib, k).toBeGreaterThan(0.0001);
      expect(delPib, k).toBeLessThan(0.02);
    }
  });
});

describe('nada es gratis (tarea f24-t1)', () => {
  it('lo que pagan los hogares sale de su consumo; lo de las empresas, de su inversión', () => {
    const igual = trasUnAnio('ESP');
    const casas = trasUnAnio('ESP', 'bienesInmuebles', 3);
    const empresas = trasUnAnio('ESP', 'formacion', 3);
    expect(totalIngresos(casas.presupuesto)).toBeGreaterThan(totalIngresos(igual.presupuesto));
    expect(casas.economia.demandaBase.consumo).toBeLessThan(igual.economia.demandaBase.consumo);
    expect(empresas.economia.demandaBase.inversion).toBeLessThan(
      igual.economia.demandaBase.inversion,
    );
    for (const p of [casas, empresas]) expect(p.economia.pib).toBeLessThan(igual.economia.pib);
  });

  it('un copago caro empeora la sanidad; quitarlo la mejora, pero cuesta dinero', () => {
    const con = (tipo: number) => {
      const p = pais('ESP');
      const servicios = serviciosIniciales('ESP', 0.6, p.presupuesto, p.economia);
      const antes = calidadObjetivo(servicios, p.presupuesto, p.economia, 'sanidad');
      cambiarImpuesto(p.presupuesto.impuestos, 'copagoSanitario', tipo);
      return {
        cambio: calidadObjetivo(servicios, p.presupuesto, p.economia, 'sanidad') - antes,
        recauda: tipoEfectivoDe('copagoSanitario', p.presupuesto.impuestos),
        otro: efectoEnServicio(p.presupuesto.impuestos, 'educacion'),
      };
    };
    expect(con(50).cambio).toBeLessThan(-8);
    expect(con(0).cambio).toBeGreaterThan(1);
    expect(con(0).recauda).toBe(0);
    expect(con(50).recauda).toBeGreaterThan(con(8).recauda);
    expect(con(50).otro).toBe(0);
    // Y con los tipos de 2010 no cambia nada.
    expect(con(8).cambio).toBeCloseTo(0, 10);
  });
});

describe('partidas guardadas de la v0.24 (tarea f24-t1)', () => {
  it('reciben las tasas de cada ministerio y recaudan lo mismo', () => {
    const partida = crearPartida(
      { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 9 },
      paises.paises,
    );
    const antigua = structuredClone(partida);
    const antes = Object.fromEntries(
      Object.entries(antigua.paises).flatMap(([id, { presupuesto }]) => {
        if (!presupuesto) return [];
        const i = presupuesto.impuestos;
        const tipos = tiposDeLosImpuestos(i);
        // Como en la v0.24: sin las tasas nuevas, que estaban en «lo demás».
        for (const k of IMPUESTOS) {
          if (!DEFINICIONES[k].en2010) continue;
          i.resto[DEFINICIONES[k].categoria] += tipoEfectivoDe(k, i);
          for (const campo of ['activos', 'rendimiento', 'picos', 'simples'] as const) {
            delete (i[campo] as Record<string, unknown>)[k];
          }
        }
        for (const campo of ['nivel', 'pesos', 'servicios2010']) {
          delete (i as unknown as Record<string, unknown>)[campo];
        }
        delete presupuesto.referencia.cargas;
        return [[id, tipos]];
      }),
    );
    const cargada = desempaquetar({
      juego: JUEGO,
      formato: 12,
      version: '0.24.0',
      partida: { ...antigua, formato: 12 },
    }).partida;
    expect(cargada.formato).toBe(FORMATO_PARTIDA);
    expect(faltaPresupuesto(cargada)).toBe(true);
    completarPresupuesto(cargada, paises.paises);
    expect(faltaPresupuesto(cargada)).toBe(false);
    for (const [id, tipos] of Object.entries(antes)) {
      const { impuestos } = cargada.paises[id]!.presupuesto!;
      const ahora = tiposDeLosImpuestos(impuestos);
      for (const i of INGRESOS) expect(ahora[i], `${id} ${i}`).toBeCloseTo(tipos[i], 10);
    }
    const { impuestos } = cargada.paises.ESP!.presupuesto!;
    expect(impuestos.activos.bienesInmuebles).toBe(true);
    expect(efectoEnServicio(impuestos, 'sanidad')).toBe(0);
  });
});
