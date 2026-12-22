// @vitest-environment happy-dom
/** El simulador de impuestos (tarea f25-t2): lo que prevé y su pestaña. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { ConjuntoGobiernos } from '../src/datos/gobiernos';
import type { ConjuntoPaises } from '../src/datos/paises';
import { sistemaAcontecimientos } from '../src/sim/acontecimientos';
import { sistemaAcreedores } from '../src/sim/acreedores';
import { sistemaDecisiones } from '../src/sim/decisiones-ia';
import { sistemaMercado } from '../src/sim/deuda';
import { sistemaEconomia } from '../src/sim/economia';
import {
  conCambios,
  recaudacionDeImpuestos,
  recaudacionPorGrupo,
  sistemaEfectos,
} from '../src/sim/efectos-impuestos';
import { sistemaHacienda } from '../src/sim/hacienda';
import { IMPUESTOS, propuestaDe } from '../src/sim/impuestos';
import { crearMotor } from '../src/sim/motor';
import { crearPartida, type Partida } from '../src/sim/partida';
import { sistemaPresupuesto, type CambioPresupuesto } from '../src/sim/presupuesto';
import { MESES_RECORDADOS, prever, recordarPrevision, simular } from '../src/sim/prevision';
import { sistemaServicios } from '../src/sim/servicios';
import {
  impuestosVotados,
  vistaImpuestos,
  type BorradorImpuestos,
} from '../src/ui/impuestos-vista';
import { sonidosDeComponentes } from '../src/ui/componentes/sonidos';
import { curvaImpuesto } from '../src/ui/curva-impuesto';
import {
  barrasPorGrupo,
  IDEAS,
  loQuePaso,
  MEDIDAS,
  vistaSimulador,
} from '../src/ui/simulador-vista';
import { paisCompleto } from './ayudas/pais-completo';

const leer = <T>(ruta: string): T => JSON.parse(readFileSync(resolve(ruta), 'utf8')) as T;
const paises = leer<ConjuntoPaises>('public/data/paises-2010.json');
const gobiernos = leer<ConjuntoGobiernos>('public/data/gobiernos-2010.json');

const subirIva = (partida: Partida, puntos: number): CambioPresupuesto => {
  const { iva } = partida.paises[partida.jugador.paisId]!.presupuesto!.impuestos;
  return { tipo: 'impuesto', impuesto: 'iva', valor: { ...iva, general: iva.general + puntos } };
};

describe('lo que prevé el simulador (tarea f25-t2)', () => {
  const espana = () => {
    const { economia, presupuesto, mercado, estado } = paisCompleto(paises, 'ESP', 1, {
      jugador: true,
    });
    return { economia, presupuesto, mercado, tesoreria: estado.tesoreria };
  };

  it('da cada mes, desde hoy, y acaba donde la previsión del presupuesto', () => {
    const pais = espana();
    const { meses, final } = simular('ESP', pais, { fecha: '2010-01-01', meses: 12 });
    expect(meses.map((m) => m.fecha).slice(0, 3)).toEqual([
      '2010-01-01',
      '2010-02-01',
      '2010-03-01',
    ]);
    expect(meses).toHaveLength(13);
    expect(final).toEqual(prever('ESP', pais, { fecha: '2010-01-01', meses: 12 }));
    expect(meses[12]!.deuda).toBe(final.deuda);
    expect(meses[0]!.recaudacion).toBeCloseTo(
      recaudacionDeImpuestos(pais.presupuesto, pais.economia),
      -1,
    );
    expect(meses[0]!.protestas).toBeGreaterThan(0);
  });

  it('subir el IVA recauda más, pero sube los precios y el paro y frena la economía', () => {
    const pais = espana();
    const { iva } = pais.presupuesto.impuestos;
    const opciones = { fecha: '2010-01-01', meses: 12 };
    const sin = simular('ESP', pais, opciones).meses[12]!;
    const con = simular('ESP', pais, {
      ...opciones,
      cambios: [{ tipo: 'impuesto', impuesto: 'iva', valor: { ...iva, general: iva.general + 3 } }],
    }).meses[12]!;
    expect(con.recaudacion).toBeGreaterThan(sin.recaudacion);
    expect(con.precios).toBeGreaterThan(sin.precios);
    expect(con.paro).toBeGreaterThan(sin.paro);
    expect(con.pib).toBeLessThan(sin.pib);
    expect(con.protestas!).toBeGreaterThan(sin.protestas!);
  });

  /** España a los 6 meses en una partida de verdad, con todo lo que pasa en el mundo. */
  const seisMeses = (puntosDeIva: number) => {
    const motor = crearMotor({
      sistemas: [
        sistemaDecisiones,
        sistemaAcontecimientos,
        sistemaEconomia,
        sistemaPresupuesto,
        sistemaMercado,
        sistemaAcreedores,
        sistemaHacienda,
        sistemaEfectos,
        sistemaServicios,
      ],
    });
    motor.atender({
      tipo: 'empezar',
      partida: crearPartida(
        { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 3 },
        paises.paises,
        gobiernos.paises,
      ),
      pausaAutomatica: false,
    });
    motor.atender({ tipo: 'velocidad', velocidad: 3 });
    const partida = motor.partida!;
    partida.cambiosPresupuesto = puntosDeIva === 0 ? [] : [subirIva(partida, puntosDeIva)];
    recordarPrevision(partida);
    while (motor.partida!.fecha < '2010-07-02') motor.avanzar(400);
    return motor.partida!.paises.ESP!.presupuesto!.efectos!.prevista!;
  };

  it('acierta lo que se recauda a los 6 meses en la partida de verdad (prueba del GDD)', () => {
    const con = seisMeses(5);
    const sin = seisMeses(0);
    expect(con.previsto).toHaveLength(MESES_RECORDADOS + 1);
    expect(con.real).toHaveLength(7);
    for (const { previsto, real } of [con, sin]) {
      expect(Math.abs(real[6]!.recaudacion / previsto[6]!.recaudacion - 1)).toBeLessThan(0.03);
      expect(Math.abs(real[6]!.precios / previsto[6]!.precios - 1)).toBeLessThan(0.01);
      expect(Math.abs(real[6]!.paro - previsto[6]!.paro)).toBeLessThan(0.01);
    }
    // Y acierta la diferencia entre hacerlo y no hacerlo.
    const cambia = (serie: 'previsto' | 'real') =>
      con[serie][6]!.recaudacion / sin[serie][6]!.recaudacion - 1;
    expect(cambia('previsto')).toBeGreaterThan(0.02);
    expect(Math.abs(cambia('real') - cambia('previsto'))).toBeLessThan(0.012);
  });

  it('solo se recuerda lo previsto al aprobarse', () => {
    const partida = crearPartida(
      { paisId: 'CUB', dificultad: 'normal', eventosHistoricos: true, semilla: 1 },
      paises.paises,
      gobiernos.paises,
    );
    const motor = crearMotor({ sistemas: [] });
    motor.atender({ tipo: 'empezar', partida, pausaAutomatica: false });
    const efectos = () => motor.partida!.paises.CUB!.presupuesto!.efectos!;
    expect(efectos().prevista).toBeUndefined();
    const { impuestos } = motor.partida!.paises.CUB!.presupuesto!;
    const k = IMPUESTOS.find((i) => impuestos.activos[i])!;
    // (Por decreto: sale siempre.)
    motor.atender({ tipo: 'votarImpuestos', cambios: [{ tipo: 'quitarImpuesto', impuesto: k }] });
    expect(efectos().prevista!.fecha).toBe(motor.partida!.fecha);
    expect(efectos().prevista!.real).toHaveLength(1);
  });
});

describe('la pestaña «Simulador» (tarea f25-t2)', () => {
  const montar = (borrador: BorradorImpuestos = new Map()) => {
    const pais = paisCompleto(paises, 'ESP', 1, { jugador: true });
    const ordenar = vi.fn();
    const camara = { escanos: 350, mayoria: 0, vota: true, cansancio: 0 };
    const fuente = () => ({
      id: 'ESP',
      presupuesto: pais.presupuesto,
      economia: pais.economia,
      mercado: pais.mercado,
      tesoreria: pais.estado.tesoreria,
      fecha: '2010-03-10',
      popularidad: 45,
      camara,
    });
    const vista = vistaSimulador({ fuente, ordenar, borrador });
    document.body.replaceChildren(vista.elemento);
    const raiz = vista.elemento;
    return {
      pais,
      ordenar,
      fuente,
      raiz,
      vista,
      borrador,
      pulsar: (selector: string) => raiz.querySelector<HTMLElement>(selector)!.click(),
      boton: (texto: string) =>
        [...raiz.querySelectorAll('button')].find((b) => b.textContent === texto)!,
      fila: (medida: string) =>
        [...raiz.querySelectorAll(`[data-medida="${medida}"] > span, [data-medida] > strong`)]
          .filter((e) => e.closest(`[data-medida="${medida}"]`))
          .map((e) => e.textContent),
    };
  };

  it('sin nada que probar enseña lo que pasará si no se toca nada', () => {
    const { raiz, boton, fila } = montar();
    expect(raiz.querySelector('.simulador__frase')!.textContent).toContain('sin cambios');
    expect(raiz.querySelectorAll('[data-medida]')).toHaveLength(Object.keys(MEDIDAS).length);
    expect(fila('recaudacion')[2]).toBe('—');
    expect(boton('Presentar en el Parlamento').disabled).toBe(true);
    expect(boton('Descartar').disabled).toBe(true);
  });

  it('una idea de un clic dice cuánto se recaudaría de más, sin tocar el país', () => {
    const { raiz, pulsar, pais, ordenar, boton, fila, borrador } = montar();
    const antes = structuredClone(pais.presupuesto);
    pulsar('[data-idea="ivaSube"]');
    pulsar('[data-idea="ivaSube"]');
    expect(borrador.get('iva')).toEqual({
      ...antes.impuestos.iva,
      general: antes.impuestos.iva.general + 2,
    });
    expect(raiz.querySelector('.simulador__frase')!.textContent).toMatch(
      /^Dentro de un año, la recaudación sería de .+ más que sin cambios\.$/,
    );
    expect(fila('recaudacion')[3]).toMatch(/^\+/);
    expect(raiz.querySelector('[data-medida="precios"] strong')!.getAttribute('data-tono')).toBe(
      'mal',
    );
    expect(pais.presupuesto).toEqual(antes);
    expect(ordenar).not.toHaveBeenCalled();
    // Y se lleva al Parlamento lo mismo que se ha probado.
    boton('Presentar en el Parlamento').click();
    expect(ordenar).toHaveBeenCalledWith([
      { tipo: 'impuesto', impuesto: 'iva', valor: borrador.get('iva') },
    ]);
  });

  it('todas las ideas cambian un impuesto que España tiene o no salen', () => {
    const { raiz, pais } = montar();
    for (const [nombre, { k }] of Object.entries(IDEAS)) {
      expect(raiz.querySelector(`[data-idea="${nombre}"]`) !== null).toBe(
        Boolean(pais.presupuesto.impuestos.activos[k]),
      );
    }
  });

  it('cambia el plazo y el gráfico, y avisa si aún no se notaría', () => {
    const { raiz, pulsar } = montar();
    pulsar('[data-idea="sociedadesSube"]');
    pulsar('[data-plazo="6"]');
    // (Sociedades vale desde el 1 de enero.)
    expect(raiz.querySelector('.simulador__frase')!.textContent).toContain('1 de enero de 2011');
    pulsar('[data-plazo="24"]');
    expect(raiz.querySelector('.simulador__frase')!.textContent).toContain('Dentro de dos años');
    pulsar('[data-medida="empresas"]');
    expect(raiz.querySelector('.grafico figcaption')!.textContent).toContain('Empresas');
    expect(raiz.querySelector('[data-medida="empresas"]')!.getAttribute('aria-pressed')).toBe(
      'true',
    );
  });

  it('se puede probar cualquier otro impuesto, crear uno o quitarlo, y descartarlo todo', () => {
    const { raiz, borrador, boton, pais } = montar();
    const elegir = (k: string) => {
      const lista = raiz.querySelector<HTMLSelectElement>('.simulador__anadir')!;
      lista.value = k;
      lista.dispatchEvent(new Event('change'));
    };
    elegir('tabaco');
    expect(borrador.size).toBe(0);
    boton('Simular su supresión').click();
    expect(borrador.get('tabaco')).toBeNull();
    const nuevo = IMPUESTOS.find((k) => !pais.presupuesto.impuestos.activos[k])!;
    elegir(nuevo);
    expect(borrador.get(nuevo)).toBeDefined();
    expect(raiz.querySelectorAll('.simulador__impuesto')).toHaveLength(2);
    boton('Descartar').click();
    expect(borrador.size).toBe(0);
    expect(raiz.querySelectorAll('.simulador__impuesto')).toHaveLength(0);
  });

  it('comparte lo que se prepara con la ventana de impuestos y se vacía al aprobarse', () => {
    const borrador: BorradorImpuestos = new Map();
    const { pulsar, fuente, raiz, vista } = montar(borrador);
    pulsar('[data-idea="ivaSube"]');
    const simular = vi.fn();
    const ventana = vistaImpuestos({ fuente, ordenar: vi.fn(), borrador, simular });
    document.body.append(ventana.elemento);
    expect(ventana.elemento.querySelector('.impuestos__cambio')!.textContent).toContain('+');
    ventana.elemento.querySelector<HTMLElement>('.impuestos__simular')!.click();
    expect(simular).toHaveBeenCalledWith(borrador);
    // La que no se ve no se queda con el aviso.
    const oculta = document.createElement('div');
    oculta.hidden = true;
    ventana.elemento.replaceWith(oculta);
    oculta.append(ventana.elemento);
    impuestosVotados({
      escanos: 350,
      aFavor: 200,
      enContra: 140,
      abstenciones: 10,
      aprobada: true,
      cambios: [{ tipo: 'impuesto', impuesto: 'iva', valor: borrador.get('iva')! }] as never,
      dinero: 1e9,
    });
    expect(borrador.size).toBe(0);
    expect(raiz.querySelector('[role=status].presupuesto-editable__aviso')!.textContent).toContain(
      'Aprobado',
    );
    expect(vista.elemento.querySelectorAll('.simulador__impuesto')).toHaveLength(0);
  });

  it('compara lo que se previó con lo que ha pasado', () => {
    const mes = (recaudacion: number) => ({ recaudacion, precios: 1, paro: 0.2, gini: 35 });
    const previsto = [mes(100e9), mes(101e9), mes(102e9)];
    const espera = loQuePaso({ fecha: '2010-03-10', previsto, real: [mes(100e9)] });
    expect(espera.querySelector('table')).toBeNull();
    const pasados = loQuePaso({
      fecha: '2010-03-10',
      previsto,
      real: [mes(100e9), mes(101e9), mes(103.02e9)],
    });
    expect(pasados.textContent).toContain('Tiempo transcurrido: 2 meses');
    expect(pasados.querySelector('tbody tr')!.textContent).toContain('+1 %');
  });
});

describe('la curva y el reparto de la recaudación (tarea f25-t3)', () => {
  const { presupuesto, economia } = paisCompleto(paises, 'ESP', 1, { jugador: true });
  const { impuestos } = presupuesto;
  const sociedades = (general: number) => ({ ...impuestos.sociedades, general, pymes: general });

  it('avisa al pasarse del máximo, una sola vez', () => {
    const sonidos: string[] = [];
    sonidosDeComponentes((efecto) => sonidos.push(efecto));
    const curva = curvaImpuesto('sociedades', impuestos, 1e11);
    curva.poner(impuestos.sociedades);
    const consejo = () => curva.elemento.querySelector<HTMLElement>('.curva__consejo')!;
    expect(consejo().textContent).toContain('La recaudación máxima sería');
    curva.poner(sociedades(60));
    curva.poner(sociedades(62));
    expect(consejo().dataset.pasado).toBe('true');
    expect(sonidos).toEqual(['pasaMaximo']);
    curva.poner(impuestos.sociedades);
    expect(consejo().dataset.pasado).toBe('false');
    sonidosDeComponentes(null);
  });

  it('la curva sirve para los 79, los tenga o no el país, y para quitarlos', () => {
    for (const k of IMPUESTOS) {
      const curva = curvaImpuesto(k, impuestos, 1e11);
      curva.poner(propuestaDe(k));
      curva.poner(null);
      const dibujo = curva.elemento.querySelector('svg')!;
      expect(dibujo.outerHTML, k).not.toMatch(/NaN|Infinity|undefined/);
      expect(curva.elemento.querySelector('.curva__punto--hoy')!.getAttribute('visibility')).toBe(
        impuestos.activos[k] ? null : 'hidden',
      );
    }
  });

  it('los grupos suman lo mismo que la recaudación y las barras no cambian de sitio', () => {
    const antes = recaudacionPorGrupo(presupuesto, economia);
    const suma = Object.values(antes).reduce((t, n) => t + n, 0);
    expect(suma).toBeCloseTo(recaudacionDeImpuestos(presupuesto, economia), 0);
    const barras = barrasPorGrupo();
    document.body.replaceChildren(barras.elemento);
    barras.poner(antes, null);
    const filas = [...barras.elemento.querySelectorAll('[data-grupo]')];
    expect(filas).toHaveLength(6);
    const { iva } = impuestos;
    const cambio = {
      tipo: 'impuesto',
      impuesto: 'iva',
      valor: { ...iva, general: iva.general + 4 },
    } as const;
    barras.poner(
      antes,
      recaudacionPorGrupo({ impuestos: conCambios(impuestos, [cambio]) }, economia),
    );
    expect([...barras.elemento.querySelectorAll('[data-grupo]')]).toEqual(filas);
    expect(barras.elemento.querySelector('[data-grupo="consumo"] strong')!.textContent).toMatch(
      /^\+/,
    );
    expect(barras.elemento.querySelector('[data-grupo="trabajo"] strong')!.textContent).toBe('');
  });
});
