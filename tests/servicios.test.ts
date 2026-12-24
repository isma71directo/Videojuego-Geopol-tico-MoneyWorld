// @vitest-environment happy-dom
/** La calidad de los servicios de cada ministerio, su resumen y el Consejo (tarea f22-t2). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { institucionesDe2010 } from '../src/sim/instituciones';
import { crearPartida } from '../src/sim/partida';
import {
  efectoDelServicio,
  efectoDeLosServicios,
  notarLosServicios,
} from '../src/sim/peso-servicios';
import { MINISTERIOS, PARTIDAS, type Ministerio } from '../src/sim/presupuesto';
import {
  avanzarServicios,
  calidadObjetivo,
  nivelServicio,
  serviciosIniciales,
} from '../src/sim/servicios';
import { consejoMinistros, estadoServicio, resumenMinisterio } from '../src/ui/resumen-ministerio';
import { paisCompleto } from './ayudas/pais-completo';

const paises = JSON.parse(
  readFileSync(resolve('public/data/paises-2010.json'), 'utf8'),
) as ConjuntoPaises;

/** Un país con sus servicios; `gastar` cambia el gasto de un ministerio y pasan unos meses. */
function conServicios(id: string) {
  const pais = paisCompleto(paises, id, 1, { jugador: true });
  const { presupuesto, economia } = pais;
  presupuesto.servicios = serviciosIniciales(
    id,
    institucionesDe2010(id, pais.mercado),
    presupuesto,
    economia,
  );
  const gastar = (m: Ministerio, factor: number, meses: number): number => {
    for (const p of PARTIDAS) presupuesto.ministerios[m][p] *= factor;
    presupuesto.empleados[m] *= factor;
    for (let i = 0; i < meses; i++) avanzarServicios(presupuesto.servicios!, presupuesto, economia);
    return presupuesto.servicios!.calidad[m];
  };
  return { ...pais, presupuesto, gastar };
}

describe('la calidad de los servicios (tarea f22-t2)', () => {
  it('empieza según las instituciones de cada país, y siempre igual', () => {
    const media = (id: string): number => {
      const { calidad } = conServicios(id).presupuesto.servicios!;
      return MINISTERIOS.reduce((s, m) => s + calidad[m], 0) / MINISTERIOS.length;
    };
    expect(media('NOR')).toBeGreaterThan(media('ESP'));
    expect(media('ESP')).toBeGreaterThan(media('MAR'));
    expect(media('MAR')).toBeGreaterThan(media('SOM'));
    expect(conServicios('ESP').presupuesto.servicios).toEqual(
      conServicios('ESP').presupuesto.servicios,
    );
    expect(nivelServicio(90)).toBe('muyBuena');
    expect(nivelServicio(10)).toBe('muyMala');
  });

  it('si no se toca, se mantiene; recortar la empeora antes de lo que gastar más la mejora', () => {
    const igual = conServicios('ESP').gastar('sanidad', 1, 12);
    const menos = conServicios('ESP').gastar('sanidad', 0.7, 12);
    const mas = conServicios('ESP').gastar('sanidad', 1.3, 12);
    expect(conServicios('ESP').presupuesto.servicios!.calidad.sanidad).toBeCloseTo(igual, 6);
    expect(menos).toBeLessThan(igual - 5);
    expect(mas).toBeGreaterThan(igual + 1);
    expect(igual - menos).toBeGreaterThan(mas - igual);
  });

  it('sin subir el presupuesto, los precios y las exigencias la van empeorando', () => {
    const { presupuesto, economia } = conServicios('ESP');
    const antes = calidadObjetivo(presupuesto.servicios!, presupuesto, economia, 'educacion');
    const despues = calidadObjetivo(
      presupuesto.servicios!,
      presupuesto,
      { ...economia, nivelPrecios: 1.1, pib: economia.pib * 1.1 },
      'educacion',
    );
    expect(despues).toBeLessThan(antes - 1);
  });

  it('subir solo los sueldos ayuda menos que contratar', () => {
    const con = (cambio: 'sueldos' | 'puestos'): number => {
      const { presupuesto, economia } = conServicios('ESP');
      presupuesto.ministerios.interior.personal *= 1.2;
      if (cambio === 'puestos') presupuesto.empleados.interior *= 1.2;
      return calidadObjetivo(presupuesto.servicios!, presupuesto, economia, 'interior');
    };
    expect(con('puestos')).toBeGreaterThan(con('sueldos') + 1);
  });

  it('todos los países de una partida nueva tienen los suyos', () => {
    const partida = crearPartida(
      { paisId: 'ESP', dificultad: 'realista', eventosHistoricos: true, semilla: 7 },
      paises.paises,
    );
    for (const [id, estado] of Object.entries(partida.paises)) {
      if (!estado.presupuesto || !estado.economia) continue;
      for (const m of MINISTERIOS) {
        const nota = estado.presupuesto.servicios!.calidad[m];
        expect(nota >= 3 && nota <= 98, `${id} ${m}: ${nota}`).toBe(true);
      }
    }
  });
});

describe('el resumen de un ministerio y el Consejo (tarea f22-t2)', () => {
  it('dice cómo está el servicio, hacia dónde va, lo que gasta y con quién', () => {
    const pais = conServicios('ESP');
    const fuente = () => ({ ...pais, fecha: '2010-03-01' });
    const vista = resumenMinisterio('sanidad', fuente);
    document.body.replaceChildren(vista.elemento);
    const texto = () => vista.elemento.textContent!;
    expect(texto()).toMatch(/Calidad del servicio: (buena|regular)/);
    expect(texto()).toContain('se mantiene');
    expect(texto()).toContain('Empleados públicos877.508');
    expect(
      vista.elemento.querySelector('[data-ir="ministerio-sanidad/presupuesto"]'),
    ).not.toBeNull();
    pais.gastar('sanidad', 0.6, 1);
    vista.actualizar();
    expect(texto()).toContain('empeora hacia');
    expect(estadoServicio(fuente(), 'sanidad')!.tendencia).toBe('baja');
    expect(vista.elemento.querySelector('.medidor__marca')).not.toBeNull();
  });

  it('el Consejo enseña los 20 ministerios y lleva a cada uno', () => {
    const pais = conServicios('ESP');
    const { elemento } = consejoMinistros(() => ({ ...pais, fecha: '2010-03-01' }));
    const filas = [...elemento.querySelectorAll<HTMLElement>('.consejo__fila')];
    expect(filas).toHaveLength(MINISTERIOS.length);
    expect(filas[0]!.dataset.ir).toBe('presidencia/resumen');
    expect(filas[1]!.dataset.ir).toBe('ministerio-economia/resumen');
    expect(filas[1]!.textContent).toMatch(/Economía y Hacienda\d+/);
  });

  it('una partida antigua, sin servicios todavía, no falla', () => {
    const pais = paisCompleto(paises, 'ESP');
    const fuente = () => ({ ...pais, fecha: '2010-03-01' });
    expect(estadoServicio(fuente(), 'sanidad')).toBeNull();
    expect(resumenMinisterio('sanidad', fuente).elemento.textContent).toContain('Gasto anual');
    expect(consejoMinistros(fuente).elemento.textContent).toContain('Sanidad');
  });
});

describe('lo que pesan los servicios (ajuste f33-a1)', () => {
  const con = (cambio: number, solo?: Ministerio) => {
    const { servicios } = conServicios('ESP').presupuesto;
    for (const m of MINISTERIOS) {
      servicios!.base[m] = 60;
      servicios!.calidad[m] = 60 + (!solo || m === solo ? cambio : 0);
    }
    return servicios!;
  };

  it('en 2010 nadie nota nada; si empeoran, quitan popularidad y crecimiento', () => {
    expect(efectoDeLosServicios(con(0), 1)).toEqual({ popularidad: 0, crecimiento: 0 });
    const peor = efectoDeLosServicios(con(-20), 1);
    expect(peor.popularidad).toBeCloseTo(-10);
    expect(peor.crecimiento).toBeCloseTo(-0.008);
    // Mejorarlos ayuda, pero la mitad; y todo tiene un máximo.
    const mejor = efectoDeLosServicios(con(20), 1);
    expect(mejor.popularidad).toBeGreaterThan(0);
    expect(mejor.popularidad).toBeLessThan(-peor.popularidad);
    expect(mejor.crecimiento).toBeGreaterThan(0);
    expect(efectoDeLosServicios(con(-57), 2).popularidad).toBe(-18);
  });

  it('a la gente le importa más Sanidad que Exteriores, y a la economía, más Educación que Cultura', () => {
    const efecto = (m: Ministerio) => efectoDelServicio(con(-20, m), m, 1);
    expect(efecto('sanidad').popularidad).toBeLessThan(efecto('exteriores').popularidad);
    expect(efecto('educacion').crecimiento).toBeLessThan(efecto('cultura').crecimiento);
    expect(efecto('defensa').crecimiento).toBeCloseTo(0);
  });

  it('se nota poco a poco, y al recuperarse el servicio se devuelve', () => {
    const { economia } = conServicios('ESP');
    const servicios = con(-20);
    const antes = economia.pib;
    const primero = notarLosServicios(servicios, economia, 1);
    expect(primero).toBeLessThan(0);
    expect(primero).toBeGreaterThan(-1);
    for (let i = 0; i < 60; i++) notarLosServicios(servicios, economia, 1);
    expect(servicios.notada).toBeCloseTo(-10, 0);
    expect(economia.pib).toBeLessThan(antes);
    for (const m of MINISTERIOS) servicios.calidad[m] = 60;
    for (let i = 0; i < 90; i++) notarLosServicios(servicios, economia, 1);
    expect(servicios.notada).toBeCloseTo(0, 1);
  });

  it('se ve en el resumen de cada ministerio', () => {
    const pais = conServicios('ESP');
    pais.presupuesto.servicios!.calidad.sanidad -= 30;
    const vista = resumenMinisterio('sanidad', () => ({ ...pais, fecha: '2012-01-01' }) as never);
    const datos = [...vista.elemento.querySelectorAll('[data-tono="mal"]')].map(
      (d) => d.textContent,
    );
    expect(datos).toHaveLength(2);
    expect(datos[0]).toMatch(/Efecto en la popularidad−\d,\dfrente a 2010/);
    expect(datos[1]).toMatch(/Efecto en el crecimiento−0,\d+ % al año/);
  });
});
