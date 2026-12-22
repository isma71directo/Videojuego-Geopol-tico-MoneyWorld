/** Lo que deciden los gobiernos de la IA, y cómo les sale (tarea f23-t2). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { claseDe, sistemaAcontecimientos, type PaisConDatos } from '../src/sim/acontecimientos';
import { sistemaAcreedores } from '../src/sim/acreedores';
import { crearAzar } from '../src/sim/azar';
import configEconomia from '../src/sim/config/economia.json';
import {
  aprobarLey,
  elegirLey,
  LEY,
  LEYES,
  posturaDe,
  resolverLey,
  resultadoDe,
  sistemaDecisiones,
  tutelado,
} from '../src/sim/decisiones-ia';
import { sistemaMercado } from '../src/sim/deuda';
import { sistemaEconomia } from '../src/sim/economia';
import { desempaquetar, JUEGO } from '../src/sim/guardado';
import { presupuestoDeLaIa, sistemaHacienda } from '../src/sim/hacienda';
import { institucionesDe2010 } from '../src/sim/instituciones';
import { crearMotor } from '../src/sim/motor';
import { crearPartida, FORMATO_PARTIDA, type Partida } from '../src/sim/partida';
import { MINISTERIOS, sistemaPresupuesto } from '../src/sim/presupuesto';
import { sistemaServicios } from '../src/sim/servicios';
import { paisCompleto } from './ayudas/pais-completo';

const paises = JSON.parse(
  readFileSync(resolve('public/data/paises-2010.json'), 'utf8'),
) as ConjuntoPaises;
const nueva = (semilla = 5): Partida =>
  crearPartida(
    { paisId: 'DEU', dificultad: 'realista', eventosHistoricos: true, semilla },
    paises.paises,
  );
const conServicio = (partida: Partida, id: string, nota: number): PaisConDatos => {
  const estado = partida.paises[id]! as PaisConDatos;
  for (const m of MINISTERIOS) estado.presupuesto.servicios!.calidad[m] = nota;
  return estado;
};
/** Qué parte de `veces` leyes acaba en cada resultado. */
const repartoDe = (servicio: number, vigilado = false, tipo = 'reformaEducativa' as const) => {
  const azar = crearAzar(3);
  const cuenta = { bien: 0, regular: 0, mal: 0 };
  for (let i = 0; i < 2000; i++) cuenta[resultadoDe(tipo, servicio, vigilado, azar)] += 1 / 2000;
  return cuenta;
};

describe('las leyes de la IA (tarea f23-t2)', () => {
  it('salen mejor con buenos servicios, pero nada está escrito', () => {
    const malo = repartoDe(20);
    const bueno = repartoDe(85);
    expect(malo.mal).toBeGreaterThan(bueno.mal + 0.3);
    expect(bueno.bien).toBeGreaterThan(malo.bien + 0.3);
    // Un país mal gobernado puede acertar, y uno bueno, equivocarse.
    expect(malo.bien).toBeGreaterThan(0.08);
    expect(bueno.mal).toBeGreaterThan(0.05);
    // Con vigilancia de fuera, se equivoca menos.
    expect(repartoDe(20, true).mal).toBeLessThan(malo.mal - 0.1);
  });

  it('cada una es de un ministerio y tiene sus textos; las hay arriesgadas', () => {
    const { tipos } = JSON.parse(readFileSync(resolve('src/i18n/es.json'), 'utf8')).juego.hechos;
    for (const tipo of LEYES) {
      expect(MINISTERIOS, tipo).toContain(LEY[tipo].ministerio);
      expect(tipos[tipo]?.titular, tipo).toContain('{pais}');
      expect(claseDe(tipo)).toBe('decision');
    }
    expect(LEY.controlPrecios.riesgo).toBeLessThan(LEY.planCiencia.riesgo);
    expect(new Set(LEYES.map((tipo) => LEY[tipo].ministerio)).size).toBe(MINISTERIOS.length);
  });

  it('se eligen según lo que pasa: con mucho paro, más reformas del trabajo', () => {
    const cuantas = (paro: number): number => {
      const azar = crearAzar(9);
      const espana = conServicio(nueva(), 'ESP', 50);
      espana.economia.paro = paro;
      return Array.from({ length: 1000 }, () => elegirLey(espana, azar)).filter(
        (tipo) => tipo === 'reformaLaboral',
      ).length;
    };
    expect(cuantas(0.3)).toBeGreaterThan(2 * cuantas(0.05));
  });

  it('cuesta dinero al aprobarla y, si sale mal, el país produce menos y el servicio empeora', () => {
    const tras = (nota: number, semilla: number) => {
      const partida = nueva();
      const estado = conServicio(partida, 'ESP', nota);
      const { tesoreria } = estado;
      const azar = crearAzar(semilla);
      aprobarLey(partida, 'ESP', 'planInfraestructuras', '2010-03-01', azar);
      expect(estado.tesoreria).toBeLessThan(tesoreria);
      expect(estado.historial!.at(-1)).toMatchObject({ tipo: 'planInfraestructuras' });
      const [ley] = estado.leyes!;
      expect(ley!.resuelve > '2010-06-30' && ley!.resuelve < '2011-04-01').toBe(true);
      const resultado = resolverLey(partida, 'ESP', ley!, ley!.resuelve, azar);
      const enMarcha = estado.enCurso!.filter((e) => e.productividad !== 0);
      return {
        estado,
        resultado,
        productividad: enMarcha.reduce((t, e) => t + e.productividad, 0),
      };
    };
    /** La primera semilla (de 40) con la que sale así. */
    const conResultado = (nota: number, resultado: string) => {
      for (let semilla = 1; semilla <= 40; semilla++) {
        const visto = tras(nota, semilla);
        if (visto.resultado === resultado) return visto;
      }
      throw new Error(`Nunca sale ${resultado}`);
    };
    const mal = conResultado(15, 'mal');
    expect(mal.productividad).toBeLessThan(0);
    expect(mal.estado.presupuesto.servicios!.calidad.transportes).toBeLessThan(15);
    // En el historial queda una sola vez, con su resultado.
    expect(mal.estado.historial!.filter((h) => h.tipo === 'planInfraestructuras')).toMatchObject([
      { resultado: 'mal', aprobada: '2010-03-01' },
    ]);
    const bien = conResultado(85, 'bien');
    expect(bien.productividad).toBeGreaterThan(0);
    expect(bien.estado.presupuesto.servicios!.calidad.transportes).toBeGreaterThan(85);
  });
});

describe('el presupuesto de cada enero (tarea f23-t2)', () => {
  it('con peor Hacienda, más años de derroche; vigilado desde fuera, prudente', () => {
    const derroches = (nota: number): number => {
      const azar = crearAzar(4);
      const espana = conServicio(nueva(), 'ESP', nota);
      return Array.from({ length: 500 }, () => posturaDe(espana, azar)).filter(
        (p) => p === 'derroche',
      ).length;
    };
    expect(derroches(20)).toBeGreaterThan(4 * derroches(75));
    const haiti = conServicio(nueva(), 'HTI', 15);
    haiti.mercado!.programa = { tipo: 'fmi', meses: 36 };
    expect(tutelado(haiti.mercado)).toBe(true);
    const azar = crearAzar(4);
    for (let i = 0; i < 50; i++) expect(posturaDe(haiti, azar)).toBe('prudente');
  });

  it('con el mismo déficit, el prudente recorta, el laxo lo deja pasar y el otro derrocha', () => {
    const espana = paisCompleto(paises, 'ESP');
    const factor = (postura: 'prudente' | 'laxo' | 'derroche'): number =>
      presupuestoDeLaIa(espana.presupuesto, espana.economia, espana.mercado, postura).ministerios
        .sanidad.personal / espana.presupuesto.ministerios.sanidad.personal;
    expect(factor('prudente')).toBeLessThan(1);
    expect(factor('laxo')).toBeGreaterThan(1);
    expect(factor('derroche')).toBeGreaterThan(factor('laxo') + 0.015);
  });
});

describe('a cada país le va según lo que le pasa y decide (tarea f23-t2)', () => {
  /** El mundo hasta `hasta`, con Alemania de jugador. */
  const mundo = (semilla: number, hasta: string): Partida => {
    const motor = crearMotor({
      sistemas: [
        sistemaDecisiones,
        sistemaAcontecimientos,
        sistemaEconomia,
        sistemaPresupuesto,
        sistemaMercado,
        sistemaAcreedores,
        sistemaHacienda,
        sistemaServicios,
      ],
    });
    motor.atender({ tipo: 'empezar', partida: nueva(semilla), pausaAutomatica: false });
    motor.atender({ tipo: 'velocidad', velocidad: 64 });
    while (motor.partida!.fecha < hasta) motor.avanzar(400);
    return motor.partida!;
  };

  it(
    'en cinco años, unos avanzan y otros empobrecen; y cada partida es distinta',
    { timeout: 30_000 },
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
      }
      // Lo que pasa y se decide hace más daño donde peores eran las instituciones…
      const grupo = (min: number, max: number): string[] =>
        ids.filter((id) => {
          const nota = institucionesDe2010(id, una.paises[id]!.mercado);
          return nota >= min && nota < max;
        });
      const media = (lista: number[]): number => lista.reduce((a, b) => a + b, 0) / lista.length;
      const cambio = (grupoIds: string[]): number =>
        media(
          grupoIds.flatMap((id) =>
            [una, otra].flatMap((p) => p.paises[id]!.historial!.map((h) => h.pib)),
          ),
        );
      const debiles = grupo(0, 0.25);
      const fuertes = grupo(0.55, 1.01);
      expect(cambio(debiles)).toBeLessThan(cambio(fuertes) - 0.003);
      // … pero en cada grupo hay de todo: nadie está condenado ni a salvo.
      const van = (grupoIds: string[]): number[] =>
        grupoIds.flatMap((id) => [porHabitante(una, id), porHabitante(otra, id)]);
      expect(Math.max(...van(debiles))).toBeGreaterThan(1.05);
      expect(Math.min(...van(fuertes))).toBeLessThan(1);
      // Con otro azar, muchos países acaban de forma distinta.
      const distintos = ids.filter(
        (id) => Math.abs(porHabitante(una, id) - porHabitante(otra, id)) > 0.03,
      );
      expect(distintos.length / ids.length).toBeGreaterThan(0.3);
      // Todo tiene su porqué en el historial, y en el del jugador no hay leyes que no haya hecho.
      const conHistorial = ids.filter((id) => (una.paises[id]!.historial?.length ?? 0) > 3);
      expect(conHistorial.length / ids.length).toBeGreaterThan(0.95);
      expect(una.paises.DEU!.leyes).toBeUndefined();
      expect(una.paises.DEU!.historial!.some((h) => LEYES.includes(h.tipo as never))).toBe(false);
    },
  );
});

describe('las partidas de antes (tarea f23-t2)', () => {
  it('una de la v0.23 (formato 11) pierde la gestión fija al cargarla', () => {
    const antigua = structuredClone(nueva()) as unknown as {
      formato: number;
      paises: Record<string, { gobierno?: unknown; economia: Record<string, unknown> | null }>;
    };
    antigua.formato = 11;
    antigua.paises.ESP!.gobierno = { gestion: 0.4, hasta: '2013-01-01' };
    antigua.paises.ESP!.economia!.gestion = 0.4;
    const { partida } = desempaquetar({
      juego: JUEGO,
      formato: 11,
      version: '0.23.0',
      partida: antigua,
    });
    expect(partida.formato).toBe(FORMATO_PARTIDA);
    expect(partida).toEqual(nueva());
  });
});
