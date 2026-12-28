/** Tesorería y popularidad iniciales provisionales, estimadas con fórmula (tarea f10-t2). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ConjuntoGobiernos } from '../src/datos/gobiernos';
import type { ConjuntoPaises } from '../src/datos/paises';
import config from '../src/sim/config/inicio.json';
import { crearPartida, FECHA_INICIO, paisesJugables } from '../src/sim/partida';
import { institucionesDe2010 } from '../src/sim/instituciones';
import { serviciosIniciales } from '../src/sim/servicios';
import { efectosIniciales } from '../src/sim/efectos-impuestos';
import { economiaInicial, nivelDe } from '../src/sim/economia';
import { presupuestoInicial } from '../src/sim/presupuesto';
import { mercadoInicial } from '../src/sim/deuda';
import {
  aniosEnElCargo,
  llegadaDelLider,
  popularidadInicial,
  tesoreriaInicial,
  valoresIniciales,
  type GobiernoParaInicio,
} from '../src/sim/valores-iniciales';

const leer = <T>(ruta: string): T => JSON.parse(readFileSync(resolve(ruta), 'utf8')) as T;
const paises = leer<ConjuntoPaises>('public/data/paises-2010.json');
const gobiernos = leer<ConjuntoGobiernos>('public/data/gobiernos-2010.json');

/** Datos «neutros»: cada factor económico en su referencia, así no suma ni resta. */
const neutros = { crecimientoPib: 2, paro: 7, inflacion: 3 };
const gobiernoDesde = (desde: string, regimen = 'parlamentario'): GobiernoParaInicio => ({
  regimen,
  estado: null,
  gobierno: { desde },
});
const puntos = (resultado: ReturnType<typeof popularidadInicial>, factor: string) =>
  resultado.desglose.find((a) => a.factor === factor)?.puntos;

describe('tesorería inicial (tarea f10-t2)', () => {
  it('son los ingresos públicos de un mes, redondeados al millón', () => {
    // 40 % de 1,2 billones al año = 480 000 M$; un mes, 40 000 M$.
    expect(tesoreriaInicial({ pib: 1.2e12, ingresosPublicosPib: 40 })).toBe(40_000_000_000);
    expect(tesoreriaInicial({ pib: 123_456_789, ingresosPublicosPib: 10 })).toBe(1_000_000);
    expect(config.tesoreria.mesesDeIngresos).toBe(1);
  });

  it('sin PIB o sin ingresos, 0', () => {
    expect(tesoreriaInicial({ pib: null, ingresosPublicosPib: 30 })).toBe(0);
    expect(tesoreriaInicial({ pib: 1e9 })).toBe(0);
  });

  it('España: unos 43 000 M$ (36,4 % de un PIB de 1,43 billones, entre 12)', () => {
    const espana = paises.paises.ESP!.datos;
    expect(espana.ingresosPublicosPib).toBeCloseTo(36.36, 1);
    expect(tesoreriaInicial(espana) / 1e9).toBeCloseTo(43.3, 0);
  });
});

describe('popularidad inicial (tarea f10-t2)', () => {
  it('sin nada que la mueva, la base (50)', () => {
    expect(popularidadInicial(neutros, null, FECHA_INICIO)).toEqual({
      valor: 50,
      desglose: [
        { factor: 'base', puntos: 50 },
        { factor: 'crecimiento', puntos: 0 },
        { factor: 'paro', puntos: 0 },
        { factor: 'inflacion', puntos: 0 },
      ],
    });
    // Sin datos económicos, solo la base.
    expect(popularidadInicial({}, null, FECHA_INICIO).desglose).toHaveLength(1);
  });

  it('la economía suma o resta, con un tope por factor', () => {
    const buena = popularidadInicial(
      { crecimientoPib: 5, paro: 4, inflacion: 2 },
      null,
      FECHA_INICIO,
    );
    expect(puntos(buena, 'crecimiento')).toBeCloseTo(6);
    expect(puntos(buena, 'paro')).toBeCloseTo(1.8);
    expect(puntos(buena, 'inflacion')).toBeCloseTo(0.5);
    expect(buena.valor).toBe(58);
    // Valores extremos: cada factor se queda en su tope.
    const crisis = popularidadInicial(
      { crecimientoPib: -20, paro: 50, inflacion: 500 },
      null,
      FECHA_INICIO,
    );
    expect(puntos(crisis, 'crecimiento')).toBe(-10);
    expect(puntos(crisis, 'paro')).toBe(-12);
    expect(puntos(crisis, 'inflacion')).toBe(-10);
    expect(crisis.valor).toBe(18);
  });

  it('desgaste por años en el cargo (con tope) y un empujón el primer año', () => {
    const cinco = popularidadInicial(neutros, gobiernoDesde('2005-01-01'), FECHA_INICIO);
    expect(puntos(cinco, 'desgaste')).toBeCloseTo(-6, 1);
    expect(puntos(cinco, 'lunaDeMiel')).toBeUndefined();
    const treinta = popularidadInicial(neutros, gobiernoDesde('1980-01-01'), FECHA_INICIO);
    expect(puntos(treinta, 'desgaste')).toBe(-12);
    const recien = popularidadInicial(neutros, gobiernoDesde('2009-09-16'), FECHA_INICIO);
    expect(puntos(recien, 'lunaDeMiel')).toBe(6);
    expect(recien.valor).toBe(56);
  });

  it('los regímenes sin elecciones libres suman; el jefe de Estado cuenta si gobierna', () => {
    const cerrado: GobiernoParaInicio = {
      regimen: 'partido-unico',
      estado: { desde: '2000-01-01' },
      gobierno: 'estado',
    };
    expect(llegadaDelLider(cerrado)).toBe('2000-01-01');
    const resultado = popularidadInicial(neutros, cerrado, FECHA_INICIO);
    expect(puntos(resultado, 'regimen')).toBe(5);
    expect(puntos(resultado, 'desgaste')).toBeCloseTo(-12);
    expect(resultado.valor).toBe(43);
    expect(llegadaDelLider({ regimen: null, estado: null, gobierno: null })).toBeNull();
  });

  it('nunca sale de los límites', () => {
    const peor = popularidadInicial(
      { crecimientoPib: -20, paro: 50, inflacion: 500 },
      gobiernoDesde('1970-01-01'),
      FECHA_INICIO,
    );
    expect(peor.valor).toBe(config.popularidad.limites[0]);
  });

  it('años en el cargo', () => {
    expect(aniosEnElCargo('2004-04-16', FECHA_INICIO)).toBeCloseTo(5.71, 2);
    expect(aniosEnElCargo('2010-06-01', FECHA_INICIO)).toBe(0);
    expect(aniosEnElCargo(null, FECHA_INICIO)).toBeNull();
    expect(aniosEnElCargo('no es una fecha', FECHA_INICIO)).toBeNull();
  });
});

describe('valores iniciales con los datos reales (tarea f10-t2)', () => {
  const jugables = paisesJugables(paises.paises);

  it('todos los países jugables tienen ingresos y gasto públicos, y el FMI da la mayoría', () => {
    const conDatoReal = jugables.filter((id) =>
      paises.paises[id]!.origen.ingresosPublicosPib?.startsWith('FMI:'),
    );
    expect(conDatoReal.length).toBeGreaterThan(180);
    for (const id of jugables) {
      const datos = paises.paises[id]!.datos;
      expect(datos.ingresosPublicosPib, id).toBeGreaterThan(0);
      expect(datos.gastoPublicoPib, id).toBeGreaterThan(0);
    }
    // Ingresos menos gasto es, más o menos, el saldo fiscal que ya da el FMI.
    const espana = paises.paises.ESP!.datos;
    expect(espana.ingresosPublicosPib! - espana.gastoPublicoPib!).toBeCloseTo(
      espana.saldoFiscalPib!,
      0,
    );
  });

  it('cada país jugable empieza con tesorería y una popularidad entera dentro de los límites', () => {
    const [minimo, maximo] = config.popularidad.limites as [number, number];
    for (const id of jugables) {
      const { tesoreria, popularidad } = valoresIniciales(
        paises.paises[id]!.datos,
        gobiernos.paises[id],
        FECHA_INICIO,
      );
      expect(tesoreria, id).toBeGreaterThan(0);
      expect(Number.isInteger(popularidad), id).toBe(true);
      expect(popularidad, id).toBeGreaterThanOrEqual(minimo);
      expect(popularidad, id).toBeLessThanOrEqual(maximo);
    }
  });

  it('España: Zapatero lleva casi seis años, con casi un 20 % de paro y sin crecimiento', () => {
    const espana = popularidadInicial(paises.paises.ESP!.datos, gobiernos.paises.ESP, FECHA_INICIO);
    expect(puntos(espana, 'desgaste')).toBeCloseTo(-6.9, 1);
    expect(espana.valor).toBeGreaterThan(25);
    expect(espana.valor).toBeLessThan(40);
  });

  it('la partida guarda los valores iniciales de todos los países jugables', () => {
    const partida = crearPartida(
      { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 1 },
      paises.paises,
      gobiernos.paises,
    );
    expect(Object.keys(partida.paises)).toEqual(jugables);
    // Y su economía de 2010 (tarea f15-t2), su presupuesto (Fase 17) y su mercado (Fase 18).
    const espana = paises.paises.ESP!;
    const economia = economiaInicial(espana.datos, espana.nivelRenta, espana.demografia)!;
    const presupuesto = presupuestoInicial(
      espana.datos,
      nivelDe(espana.nivelRenta),
      economia,
      'ESP',
    )!;
    const mercado = mercadoInicial(
      'ESP',
      espana.datos as never,
      espana.region,
      economia,
      presupuesto,
    );
    // Y la calidad de sus servicios (Fase 22), con las instituciones que da ese mercado.
    const servicios = serviciosIniciales(
      'ESP',
      institucionesDe2010('ESP', mercado),
      presupuesto,
      economia,
    );
    expect(partida.paises.ESP).toEqual({
      ...valoresIniciales(espana.datos, gobiernos.paises.ESP, FECHA_INICIO),
      // (Con los tipos de interés de su banco central, Fase 26, y su moneda, Fase 27: debe en euros.)
      economia: {
        ...economia,
        monetaria: expect.objectContaining({ tipo: 1, objetivo: 2 }),
        exterior: { real: 0, notado: 0, deficit2010: mercado!.deficitExterior, deudaDivisas: 0 },
        // (Y el crédito de sus bancos, Fase 28: en 2010, ni más ni menos de lo normal.)
        credito: { oferta: 0, vivienda: 0 },
      },
      // (Y su desigualdad y sus empresas, Fase 25.)
      presupuesto: {
        ...presupuesto,
        // (Y lo que rinde cada ministerio con su ministro, Fase 29: al empezar, lo normal.)
        servicios: { ...servicios, rendimiento: expect.objectContaining({ sanidad: 1 }) },
        efectos: efectosIniciales(espana.datos.gini, presupuesto, economia),
        // (Y a quién se debe, tarea f32-t2.)
        tenedores: expect.objectContaining({ preferencia: 'equilibrado' }),
        // (Y lo que cambia con su población, Fase 35.)
        crecimientoMayores: expect.any(Number),
        usuarios: partida.paises.ESP!.presupuesto!.usuarios,
      },
      mercado,
      // Y su Parlamento (Fase 24).
      camara: { escanos: 350, mayoria: -0.01, vota: true, cansancio: 0 },
      // Y su población por edades (Fase 35).
      demografia: partida.paises.ESP!.demografia,
      migracion: partida.paises.ESP!.migracion,
      familias: partida.paises.ESP!.familias,
      // Y su electricidad (Fase 45).
      energia: partida.paises.ESP!.energia,
      telecom: partida.paises.ESP!.telecom,
      vivienda: partida.paises.ESP!.vivienda,
      agua: partida.paises.ESP!.agua,
      recursos: partida.paises.ESP!.recursos,
      ramas: partida.paises.ESP!.ramas,
      empresas: partida.paises.ESP!.empresas,
      inversores: partida.paises.ESP!.inversores,
      comercio: partida.paises.ESP!.comercio,
      // (Y su imagen en el mundo, Fase 58.)
      imagen: { nota: 77, base: 77 },
      // (Y los diplomáticos que tiene, Fase 59.)
      diplomacia: { diplomaticos: expect.any(Number) },
      // (Y su servicio secreto, Fase 60.)
      secretos: partida.paises.ESP!.secretos,
      // (Y dónde se compra, 0.60.3.)
      tiendas: partida.paises.ESP!.tiendas,
      // (Y sus grupos sociales, Fase 63.)
      grupos: partida.paises.ESP!.grupos,
      opinion: partida.paises.ESP!.opinion,
      // Los fondos de la Unión Europea y su límite de gasto (tarea f62-t1).
      fondos: partida.paises.ESP!.fondos,
      // Y sus regiones (Fase 36).
      territorio: partida.paises.ESP!.territorio,
      // Y su ley laboral (Fase 37).
      laboral: partida.paises.ESP!.laboral,
      // Y su sistema de pensiones (Fase 38).
      pensiones: partida.paises.ESP!.pensiones,
      // Y su sanidad (Fase 39).
      sanidad: partida.paises.ESP!.sanidad,
      // Y su educación (Fase 41).
      educacion: partida.paises.ESP!.educacion,
      // Y sus infraestructuras (Fase 42).
      infraestructuras: partida.paises.ESP!.infraestructuras,
      // Y sus bancos (Fase 28).
      banca: partida.paises.ESP!.banca,
      bolsa: partida.paises.ESP!.bolsa,
      // Y sus ministros (Fase 29).
      gabinete: partida.paises.ESP!.gabinete,
      // Y las reuniones del jugador (Fase 34).
      reuniones: partida.paises.ESP!.reuniones,
    });
    expect(partida.paises.ESP!.banca!.bancos).toHaveLength(5);
    // Sin los gobiernos (si no se han podido cargar): sin desgaste ni régimen.
    const sinGobiernos = crearPartida(
      { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 1 },
      paises.paises,
    );
    expect(sinGobiernos.paises.ESP!.popularidad).toBe(
      popularidadInicial(paises.paises.ESP!.datos, null, FECHA_INICIO).valor,
    );
  });

  it('las fórmulas están documentadas en el GDD', () => {
    const gdd = readFileSync(resolve('docs/GDD.md'), 'utf8');
    expect(gdd).toContain('src/sim/config/inicio.json');
    expect(gdd).toContain('Popularidad inicial (provisional)');
  });
});
