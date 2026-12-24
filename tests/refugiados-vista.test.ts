// @vitest-environment happy-dom
/** Los refugiados y los acuerdos migratorios en la pantalla, y la pirámide que se anima (f35-t4). */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { escenaFrontera, MOMENTOS_FRONTERA } from '../src/av/escena-frontera';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { Acontecimiento } from '../src/sim/acontecimientos';
import { crearAzar, type Azar } from '../src/sim/azar';
import type { OrdenMotor } from '../src/sim/motor';
import { crearPartida, type Partida } from '../src/sim/partida';
import { huir, preverLlegada } from '../src/sim/refugiados';
import { responder } from '../src/sim/respuestas';
import { contagiosALaVista, crearContagio, flujosDe } from '../src/ui/contagio-mapa';
import { cifrasDe, iconoDe, lineasDe, ponerContexto, titularDe } from '../src/ui/hechos-vista';
import { vistaMigracion } from '../src/ui/migracion-vista';
import { vistaPoblacion } from '../src/ui/poblacion-vista';
import { contenidoRespuesta, prepararRespuestas } from '../src/ui/respuesta-vista';

const { paises } = JSON.parse(
  readFileSync('public/data/paises-2010.json', 'utf8'),
) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
const original = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: false, semilla: 7 },
  paises,
  gobiernos,
);
const siempre: Azar = { ...crearAzar(1), siguiente: () => 0.5, probabilidad: () => true };
const SIN_TRADUCIR = /juego\.|\{[a-z]+\}|undefined|NaN/i;
const texto = (e: Element | null | undefined): string =>
  (e?.textContent ?? '').replace(/\s+/g, ' ');
const nombreDe = (id: string): string => paises[id]?.nombre ?? id;

let partida: Partida;
let hecho: Acontecimiento;
beforeEach(() => {
  document.body.replaceChildren();
  partida = structuredClone(original);
  ponerContexto({ nombreDe, ciudades: () => [] });
  huir(partida, 'MAR', 'terremoto', 160_000, siempre);
  hecho = partida.paises.ESP!.historial!.find(({ tipo }) => tipo === 'llegadaRefugiados')!;
});
afterEach(() => {
  prepararRespuestas(null);
  vi.useRealTimers();
});

describe('la ventana de una llegada de refugiados', () => {
  it('cuenta de dónde vienen y enseña las cuatro opciones con sus cifras', () => {
    const enviar = vi.fn((orden: OrdenMotor) => {
      if (orden.tipo === 'responder') {
        responder(partida, 'ESP', orden.hecho, orden.respuesta, siempre);
      }
    });
    const verContagio = vi.fn();
    prepararRespuestas({ partida, enviar, verContagio });
    expect(titularDe(hecho)).toMatch(/^Llegan a España [\d.]+ refugiados de Marruecos$/);
    const ventana = contenidoRespuesta(hecho);
    expect(texto(ventana)).toContain('Huyen de un terremoto.');
    expect(texto(ventana)).not.toMatch(SIN_TRADUCIR);
    expect(ventana.querySelector('.escena-frontera')).not.toBeNull();
    const opciones = [...ventana.querySelectorAll<HTMLButtonElement>('button[data-opcion]')];
    expect(opciones.map((b) => b.dataset.opcion)).toEqual([
      'acoger',
      'fijarCupo',
      'cerrarFrontera',
      'pagarVecino',
    ]);
    expect(texto(opciones[3])).toMatch(/Pagar a .+ para que los acoja/);
    // En el mapa se ve a dónde van.
    ventana.querySelector<HTMLButtonElement>('.refugiados__destinos button')!.click();
    expect(verContagio.mock.calls[0]![0]).toMatchObject({ tipo: 'huidaRefugiados', pais: 'MAR' });
    // Al mover el cupo cambian sus cifras, y se aprueba el que se ve.
    const mando = ventana.querySelector<HTMLInputElement>('.refugiados__cupo input')!;
    mando.value = '20';
    mando.dispatchEvent(new Event('input'));
    const { entran } = preverLlegada(partida, hecho, 'fijarCupo', 0.2)!;
    expect(texto(ventana.querySelector('.refugiados__cupo [data-cifra="entran"] b'))).toBe(
      entran.toLocaleString('es-ES'),
    );
    opciones[1]!.click();
    expect(enviar).toHaveBeenCalledWith({
      tipo: 'responder',
      hecho: hecho.id,
      respuesta: { opcion: 'fijarCupo', cupo: 0.2 },
    });
    // Y cuenta cómo ha acabado.
    const balance = contenidoRespuesta(hecho);
    expect(texto(balance)).toContain('El Gobierno acogió al 20 %.');
    expect(cifrasDe(hecho).map(({ id }) => id)).toEqual(
      expect.arrayContaining(['acogidos', 'sinPermiso', 'enOtros']),
    );
    expect(balance.querySelector('.escena-frontera')!.getAttribute('data-momento')).toBe(
      'fijarCupo',
    );
    expect(texto(balance)).not.toMatch(SIN_TRADUCIR);
  });

  it('la noticia de quien huye dice por qué, a dónde y cuántos', () => {
    prepararRespuestas({ partida, enviar: vi.fn(), verContagio: vi.fn() });
    const huida = partida.paises.MAR!.historial!.find((h) => h.tipo === 'huidaRefugiados')!;
    expect(titularDe(huida)).toMatch(/^[\d.]+ personas huyen de Marruecos$/);
    expect(lineasDe(huida).join(' ')).toMatch(/Huyen de un terremoto\. La mayoría va a .+ y .+\./);
    expect(iconoDe('huidaRefugiados')).toBe('refugiados');
    const ventana = contenidoRespuesta(huida);
    expect(ventana.querySelectorAll('.respuesta__ayudas li').length).toBeGreaterThan(3);
    expect(texto(ventana)).not.toMatch(SIN_TRADUCIR);
  });

  it('el puesto fronterizo cambia con lo que se decide', () => {
    const escenas = MOMENTOS_FRONTERA.map((m) => escenaFrontera('ESP', 'MAR', m));
    const hay = (clase: string) => escenas.map((e) => e.querySelector(clase) !== null);
    expect(hay('.escena-frontera__tienda')).toEqual([false, true, true, false, false]);
    expect(hay('.escena-frontera__valla')).toEqual([false, false, false, true, false]);
    expect(hay('.escena-frontera__autobus')).toEqual([false, false, false, false, true]);
    expect(escenas.every((e) => e.getAttribute('aria-hidden') === 'true')).toBe(true);
  });
});

describe('los que huyen, en el mapa', () => {
  it('sale una línea hacia cada país al que van, con las personas', () => {
    const [huida] = contagiosALaVista(partida, null);
    expect(huida).toMatchObject({ tipo: 'huidaRefugiados', pais: 'MAR' });
    const flujos = flujosDe(huida!);
    expect(flujos.every(({ personas }) => personas)).toBe(true);
    const mapa = { enlacesEnPantalla: () => [[[0, 0] as const, [90, 40] as const] as const] };
    const lugar = () => ({ nombre: 'Rabat', pais: 'MAR', lat: 34, lon: -6.8 });
    const { elemento, mostrar } = crearContagio(mapa, partida, lugar);
    mostrar(huida!);
    expect(elemento.querySelectorAll('[data-de="personas"]')).toHaveLength(flujos.length);
    expect(elemento.querySelector('[data-propio]')!.textContent).toBe(
      hecho.refugiados!.personas.toLocaleString('es-ES'),
    );
  });
});

describe('Política › Población', () => {
  it('en «Migración» están los refugiados que se acogen y los acuerdos posibles', () => {
    responder(partida, 'ESP', hecho.id, { opcion: 'acoger' }, siempre);
    const { elemento } = vistaMigracion({ partida, decidir: vi.fn(), nombreDe });
    expect(texto(elemento)).toMatch(/Refugiados: [\d.]+ personasMarruecos/);
    expect(texto(elemento)).toMatch(/La acogida cuesta .+ al año/);
    const marruecos = elemento.querySelector('.migracion__acuerdos [data-pais="MAR"]');
    expect(texto(marruecos)).toMatch(/Vigilar sus fronteras: −[\d.]+ entradas sin permiso al año/);
    expect(texto(marruecos)).toMatch(/Enviar trabajadores: \+[\d.]+ al año \(\d+ %\)/);
    expect(texto(elemento)).not.toMatch(SIN_TRADUCIR);
  });

  it('«Ver cómo cambia» pasa la pirámide por todos los años, hasta 2050', () => {
    vi.useFakeTimers();
    const { elemento } = vistaPoblacion({ partida });
    document.body.append(elemento);
    const boton = elemento.querySelector<HTMLButtonElement>('.poblacion__cine')!;
    const primera = () =>
      elemento.querySelector<HTMLElement>('.piramide__lado')!.style.getPropertyValue('--parte');
    const ahora = primera();
    boton.click();
    vi.advanceTimersByTime(2000);
    expect(texto(boton).trim()).toMatch(/^20[1-4]\d$/);
    expect(primera()).not.toBe(ahora);
    vi.advanceTimersByTime(15_000);
    expect(texto(boton).trim()).toBe('Ver cómo cambia');
    expect(elemento.querySelector('[data-foco="anio-2050"]')!.getAttribute('aria-pressed')).toBe(
      'true',
    );
    // Se puede detener a medias.
    boton.click();
    vi.advanceTimersByTime(1000);
    boton.click();
    expect(texto(boton).trim()).toBe('Ver cómo cambia');
  });
});
