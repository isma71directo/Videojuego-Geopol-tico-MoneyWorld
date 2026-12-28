// @vitest-environment happy-dom
/** Política › Regiones y los datos vivos de las regiones (tarea f36-t2). */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { capaPorId, colorDe, valorRegion } from '../src/map/capas';
import { decidirRegiones, type AccionRegional } from '../src/sim/decidir-regiones';
import type { AccionGobierno } from '../src/sim/gobierno';
import { crearPartida, type Partida } from '../src/sim/partida';
import type { EstadoConTerritorio } from '../src/sim/regiones';
import { contenidoPanelRegion, type ConjuntoRegiones } from '../src/ui/ficha-region';
import type { crearLugares } from '../src/ui/lugares-accion';
import { regionesEnVivo } from '../src/ui/regiones-en-vivo';
import {
  cambioDesde2010,
  regionMirada,
  textoReparto,
  vistaPlanRegional,
  vistaRegion,
  vistaRegiones,
} from '../src/ui/regiones-vista';

const leer = <T>(ruta: string): T => JSON.parse(readFileSync(ruta, 'utf8')) as T;
const { paises } = leer<ConjuntoPaises>('public/data/paises-2010.json');
const gobiernos = leer<{ paises: Parameters<typeof crearPartida>[2] }>(
  'public/data/gobiernos-2010.json',
).paises;
const datos = leer<ConjuntoRegiones>('public/data/regiones-2010-datos.json').regiones;

let partida: Partida;
const estado = (id = 'ESP'): EstadoConTerritorio => partida.paises[id] as EstadoConTerritorio;
let cuantas = 0;
beforeEach(() => {
  partida = crearPartida(
    { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 3 } as never,
    paises,
    gobiernos,
  );
  partida.id = `regiones-${cuantas++}`;
});

/** El mapa pequeño, con un cuadrado por región. */
const lugares = (ids: readonly string[]): ReturnType<typeof crearLugares> => {
  const hechos = {
    regiones: ids.map((id, i) => ({
      id,
      nombre: id,
      parte: 0.1,
      renta: 1,
      punto: [i, 0] as const,
      camino: `M${i},0h1v1h-1z`,
    })),
    ciudades: [],
    vista: [0, 0, 20, 10] as const,
  };
  return { lugares: hechos, pedir: () => Promise.resolve(hechos) };
};
const montar = () => {
  const decidir = vi.fn((accion: AccionGobierno) => {
    if (accion.tipo === 'regiones') decidirRegiones(partida, 'ESP', accion.accion);
  });
  const vista = vistaRegiones({
    partida,
    decidir,
    lugares: lugares(Object.keys(estado().territorio.regiones)),
  });
  document.body.replaceChildren(vista.elemento);
  const pulsar = (foco: string): void =>
    vista.elemento.querySelector<HTMLElement>(`[data-foco="${foco}"]`)!.click();
  return { vista, decidir, pulsar, raiz: vista.elemento };
};
const accionDe = (decidir: { mock: { calls: AccionGobierno[][] } }): AccionRegional => {
  const accion = decidir.mock.calls.at(-1)![0]!;
  if (accion.tipo !== 'regiones') throw new Error(accion.tipo);
  return accion.accion;
};

describe('Política › Regiones', () => {
  it('enseña las cifras, el mapa y la tabla con todas las regiones', () => {
    estado().territorio.regiones['ESP-extremadura']!.hab *= 0.9;
    const { raiz, pulsar } = montar();
    expect(raiz.textContent).toContain('Cohesión territorial');
    expect(raiz.textContent).not.toMatch(/juego\.|undefined|NaN/);
    expect(raiz.querySelectorAll('.regiones__tabla tbody tr')).toHaveLength(19);
    // Cada región, con el color de lo que ha cambiado.
    const extremadura = raiz.querySelector<SVGElement>('path[data-lugar="ESP-extremadura"]')!;
    const capa = capaPorId('cambioPoblacion')!;
    const cambio = 100 * cambioDesde2010('ESP', estado())['ESP-extremadura']!;
    expect(cambio).toBeCloseTo(-10, 1);
    const muestra = document.createElement('i');
    muestra.style.fill = colorDe(capa, cambio);
    expect(extremadura.style.fill).toBe(muestra.style.fill);
    pulsar('que-renta');
    expect(
      raiz.querySelector('path[data-lugar="ESP-extremadura"]')!.getAttribute('data-renta'),
    ).toBe('2');
  });

  it('«Ver diez años» hace pasar los años en el mapa y vuelve a hoy (tarea f36-t3)', () => {
    vi.useFakeTimers();
    try {
      const { raiz, pulsar, decidir } = montar();
      const boton = (): string => raiz.querySelector('[data-foco="cine"]')!.textContent!.trim();
      const color = (): string =>
        raiz.querySelector<SVGElement>('path[data-lugar="ESP-comunidad-de-madrid"]')!.style.fill;
      const [hoy, texto] = [color(), boton()];
      expect(raiz.querySelectorAll('.movimientos__gente').length).toBeGreaterThan(3);
      pulsar('cine');
      expect(boton()).toBe('2011');
      vi.advanceTimersByTime(650 * 9);
      expect(boton()).toBe('2020');
      expect(color()).not.toBe(hoy);
      // El último año se queda un rato a la vista, y después vuelve el mapa de ahora.
      vi.advanceTimersByTime(650 * 5);
      expect([color(), boton()]).toEqual([hoy, texto]);
      // Solo se mira: no se ha decidido nada.
      expect(decidir).not.toHaveBeenCalled();
      // Un segundo clic lo para.
      pulsar('cine');
      vi.advanceTimersByTime(650);
      pulsar('cine');
      expect([color(), boton()]).toEqual([hoy, texto]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('se elige una región en el mapa o en la tabla', () => {
    const { raiz, pulsar } = montar();
    const elegida = (): string | null | undefined =>
      raiz.querySelector('.regiones__region .gob__titulo')?.textContent;
    raiz
      .querySelector('path[data-lugar="ESP-galicia"]')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(elegida()).toBe('Galicia');
    pulsar('region-ESP-canarias');
    expect(elegida()).toBe('Canarias');
  });

  it('en el despacho, la región va en su pestaña y las demás en «General» (ajuste f60-a3)', () => {
    const verRegion = vi.fn();
    const opciones = {
      ...{ partida, decidir: vi.fn(), verRegion },
      lugares: lugares(Object.keys(estado().territorio.regiones)),
    };
    const { elemento: todas } = vistaRegiones(opciones);
    expect(todas.querySelector('.regiones__region')).toBeNull();
    todas.querySelector<HTMLElement>('[data-foco="region-ESP-galicia"]')!.click();
    expect(verRegion).toHaveBeenCalledOnce();
    expect(regionMirada(partida)).toBe('ESP-galicia');
    const { elemento: una } = vistaRegion(opciones);
    expect(una.querySelector('.gob__titulo')!.textContent).toBe('Galicia');
    expect(una.querySelector('.regiones__tabla')).toBeNull();
    expect(una.querySelector('.regiones__reparto')).toBeNull();
    expect(una.querySelector('[data-foco="plan-aprobar"]')).toBeNull();
    const { elemento: plan } = vistaPlanRegional(opciones);
    plan.querySelector<HTMLElement>('[data-foco="plan-aprobar"]')!.click();
    expect(opciones.decidir).toHaveBeenCalledWith({
      tipo: 'regiones',
      accion: { tipo: 'plan', region: 'ESP-galicia', tamano: expect.any(String) as string },
    });
  });

  it('se aprueba un plan con su previsión, se ve cómo va y se puede retirar', () => {
    const { raiz, pulsar, decidir } = montar();
    pulsar('region-ESP-extremadura');
    pulsar('plan-grande');
    const fila = (medida: string): string =>
      raiz.querySelector(`.regiones__region tr[data-medida="${medida}"]`)!.textContent!;
    expect(fila('hab')).toContain('+');
    expect(fila('gasto')).toContain('+');
    pulsar('plan-aprobar');
    expect(accionDe(decidir)).toEqual({
      tipo: 'plan',
      region: 'ESP-extremadura',
      tamano: 'grande',
    });
    expect(raiz.querySelector('.regiones__enMarcha')!.textContent).toContain('Plan grande');
    expect(raiz.querySelector('.regiones__tabla')!.textContent).toContain('con plan');
    pulsar('plan-retirar');
    expect(accionDe(decidir)).toEqual({ tipo: 'retirarPlan', region: 'ESP-extremadura' });
    expect(raiz.querySelector('.regiones__enMarcha')).toBeNull();
  });

  it('la palanca enseña lo que cambiaría y no se decide hasta aplicarla', () => {
    const { raiz, pulsar, decidir } = montar();
    const palanca = raiz.querySelector<HTMLInputElement>('[data-foco="reparto-palanca"]')!;
    expect(raiz.querySelector('[data-foco="reparto-aplicar"]')).toBeNull();
    palanca.value = '-60';
    palanca.dispatchEvent(new Event('input'));
    palanca.dispatchEvent(new Event('change'));
    const tono = (medida: string): string | null =>
      raiz
        .querySelector(`.regiones__reparto tr[data-medida="${medida}"] td:last-child`)!
        .getAttribute('data-tono');
    // Concentrar: más economía, pero menos cohesión y más diferencia.
    expect([tono('produccion'), tono('cohesion'), tono('brecha')]).toEqual(['bien', 'mal', 'mal']);
    expect(decidir).not.toHaveBeenCalled();
    pulsar('reparto-aplicar');
    expect(accionDe(decidir)).toEqual({ tipo: 'reparto', valor: -0.6 });
    expect(textoReparto(-0.6)).toBe('60 % a las ciudades');
    expect(textoReparto(0)).toBe('Equilibrado');
  });

  it('en un país sin regiones lo dice', () => {
    delete partida.paises.ESP!.territorio;
    const vista = vistaRegiones({ partida, decidir: vi.fn(), lugares: lugares([]) });
    expect(vista.elemento.textContent).toBe('Este país no se divide en regiones.');
  });
});

describe('las regiones en el mapa', () => {
  it('las capas y la ficha usan los habitantes de ahora', () => {
    const { regiones } = estado().territorio;
    const antes = regiones['ESP-extremadura']!.hab;
    regiones['ESP-extremadura']!.hab = Math.round(0.8 * antes);
    const vivas = regionesEnVivo(partida, datos);
    const suya = vivas['ESP-extremadura']!;
    expect(suya.poblacion).toBe(Math.round(0.8 * antes));
    expect(valorRegion(capaPorId('cambioPoblacion')!, suya)).toBeCloseTo(-20, 1);
    expect(suya.paro).toBeGreaterThan(vivas['ESP-pais-vasco']!.paro!);
    // Lo que producen todas juntas es lo del país.
    const total = Object.entries(vivas)
      .filter(([id]) => id.startsWith('ESP-'))
      .reduce((t, [, d]) => t + d.pib!, 0);
    expect(total / estado().economia.pib).toBeGreaterThan(0.99);
    expect(total / estado().economia.pib).toBeLessThan(1.01);
    // La ficha dice lo que ha cambiado, y sin textos sin traducir.
    const region = { id: 'ESP-extremadura', pais: 'ESP', nombre: 'Extremadura', superficie: 41634 };
    const ficha = document.createElement('div');
    const nada = (): void => undefined;
    ficha.append(
      ...(contenidoPanelRegion(region, null, suya, nada, nada).filter(Boolean) as HTMLElement[]),
    );
    expect(ficha.textContent).toContain('Cambio desde 2010−20 %');
    expect(ficha.textContent).toContain('Vive en ciudades');
    expect(ficha.textContent).not.toMatch(/juego\.|undefined|NaN/);
    // Las de los países sin regiones en la partida, con lo de 2010.
    expect(Object.keys(vivas)).toHaveLength(Object.keys(datos).length);
  });
});
