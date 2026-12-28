// @vitest-environment happy-dom
/** Los desplegables de la lista del despacho (ajuste f60-a1): se escoge en la lista y las pestañas son las de lo escogido. */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { icono } from '../src/av/iconos';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearPartida } from '../src/sim/partida';
import { ponerElMundo } from '../src/sim/partida';
import { vistaSocio, vistaSocios } from '../src/ui/comercio-vista';
import { abrirElemento, cerrarDespacho, prepararDespacho } from '../src/ui/despacho';
import {
  avisarLineas,
  conGeneral,
  desplegableDe,
  GENERAL,
  lineasDe,
  ponerDesplegable,
  quitarDesplegables,
  type Linea,
} from '../src/ui/desplegables';
import { ponerDesplegables } from '../src/ui/desplegables-partida';
import { el } from '../src/ui/dom';
import { vistaDueno } from '../src/ui/empresas-recursos-vista';
import { olvidarPersonajes, vistaPersonaje, vistaPersonajes } from '../src/ui/personajes-vista';
import { vistaPrecio } from '../src/ui/precios-vista';
import { pestanasDe, ponerContenidoPestana } from '../src/ui/secciones';
import { vistaSector, vistaSectores } from '../src/ui/sectores-vista';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const { paises: gobiernos } = JSON.parse(
  readFileSync('public/data/gobiernos-2010.json', 'utf8'),
) as { paises: Parameters<typeof crearPartida>[2] };
const linea = (id: string, mas: Partial<Linea> = {}): Linea => ({
  ...{ id, nombre: id.toUpperCase(), dibujo: () => icono('mundo') },
  ...mas,
});
let escogida = 'fra';
const pulsar = (cual: string): void =>
  document.querySelector<HTMLButtonElement>(`[data-linea="${cual}"]`)!.click();
const lineas = (): string[] =>
  [...document.querySelectorAll<HTMLElement>('.despacho__linea')].map((x) => x.dataset.linea!);
const pestanas = (): (string | null)[] =>
  [...document.querySelectorAll('[role="tab"]')].map((x) => x.textContent);
const titulo = (): string => document.querySelector('.despacho__titulo')!.textContent!;
const seccion = (): HTMLButtonElement =>
  document.querySelector<HTMLButtonElement>('[data-elemento="diplomacia"]')!;
function poner(): void {
  escogida = 'fra';
  for (const pestana of ['imagen', 'relaciones', 'cumbres', 'acciones'])
    ponerContenidoPestana('diplomacia', pestana, () =>
      el('p', { class: 'prueba' }, `${pestana} ${escogida}`),
    );
  ponerDesplegable(
    'diplomacia',
    conGeneral({
      general: { nombre: 'General', dibujo: () => icono('mundo') },
      delGeneral: ['imagen', 'cumbres'],
      deLaLinea: ['relaciones', 'acciones'],
      mirada: () => escogida,
      mirar: (id) => (escogida = id),
      grupos: () => [
        {
          ...{ id: 'amigos', titulo: 'Amigos' },
          lineas: [
            linea('fra', { titulo: 'Francia', detalle: '+40', tono: 'bien' }),
            linea('usa', { avisa: 'Espera respuesta' }),
          ],
        },
        { ...{ id: 'otros', titulo: 'Otros', cerrado: true }, lineas: [linea('irn')] },
      ],
      otras: { texto: 'Otro país…', opciones: () => [['chn', 'China']] },
    }),
  );
}
afterEach(() => {
  cerrarDespacho(true);
  prepararDespacho({});
  quitarDesplegables();
  for (const pestana of ['imagen', 'relaciones', 'cumbres', 'acciones'])
    ponerContenidoPestana('diplomacia', pestana, null);
});

describe('los desplegables de la lista', () => {
  it('se despliega la sección que se abre, y al pulsarla otra vez se recoge', () => {
    poner();
    abrirElemento('pactos');
    expect(seccion().getAttribute('aria-expanded')).toBe('false');
    expect(lineas()).toEqual([]);
    seccion().click();
    expect(seccion().getAttribute('aria-expanded')).toBe('true');
    expect(lineas()).toEqual([GENERAL, 'fra', 'usa']);
    seccion().click();
    expect(seccion().getAttribute('aria-expanded')).toBe('false');
    expect(lineas()).toEqual([]);
    // (Lo escogido sigue a la vista.)
    expect(titulo()).toBe('Diplomacia › General');
  });
  it('las pestañas son las de lo escogido, y la cabecera lo dice', () => {
    poner();
    abrirElemento('diplomacia');
    const generales = pestanas();
    expect(generales).toHaveLength(2);
    pulsar('fra');
    expect(titulo()).toBe('Diplomacia › Francia');
    expect(pestanas()).toHaveLength(2);
    expect(pestanas()).not.toEqual(generales);
    pulsar('usa');
    expect(document.querySelector('.prueba')!.textContent).toBe('relaciones usa');
    expect(document.querySelector('[data-linea="usa"]')!.getAttribute('aria-current')).toBe('true');
    pulsar(GENERAL);
    expect(pestanas()).toEqual(generales);
  });
  it('al cambiar de línea se queda en la misma pestaña', () => {
    poner();
    abrirElemento('diplomacia', 'acciones');
    expect(titulo()).toBe('Diplomacia › Francia');
    pulsar('usa');
    expect(document.querySelector('.prueba')!.textContent).toBe('acciones usa');
  });
  it('una pestaña que se pide desde fuera se abre en la línea donde está', () => {
    poner();
    escogida = 'usa';
    abrirElemento('diplomacia', 'relaciones');
    expect(titulo()).toBe('Diplomacia › USA');
    abrirElemento('diplomacia', 'cumbres');
    expect(titulo()).toBe('Diplomacia › General');
  });
  it('los grupos se abren y se recogen, y se abre el de lo escogido', () => {
    poner();
    abrirElemento('diplomacia');
    pulsar('grupo-otros');
    expect(lineas()).toEqual([GENERAL, 'fra', 'usa', 'irn']);
    pulsar('grupo-amigos');
    expect(lineas()).toEqual([GENERAL, 'irn']);
  });
  it('con muchas, el resto se escoge en una lista', () => {
    poner();
    abrirElemento('diplomacia');
    const lista = document.querySelector<HTMLSelectElement>('.despacho__otras')!;
    lista.value = 'chn';
    lista.dispatchEvent(new Event('change'));
    expect(escogida).toBe('chn');
  });
  it('si la derecha escoge otra, la lista se entera; y lo que espera algo se marca', () => {
    poner();
    abrirElemento('diplomacia', 'relaciones');
    escogida = 'usa';
    avisarLineas();
    expect(titulo()).toBe('Diplomacia › USA');
    const [marcada] = document.querySelectorAll<HTMLElement>('[data-avisa]');
    expect(marcada!.dataset.linea).toBe('usa');
    expect(marcada!.textContent).toMatch(/Espera respuesta/);
  });
  it('con las flechas se recorren también sus líneas', () => {
    poner();
    abrirElemento('diplomacia');
    seccion().focus();
    seccion().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect((document.activeElement as HTMLElement).dataset.linea).toBe(GENERAL);
  });
});

describe('los países, en la lista', () => {
  const partida = crearPartida(
    { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 60 },
    conjunto.paises,
    gobiernos,
  );
  const ids = (elemento: string): string[] => lineasDe(desplegableDe(elemento)!).map((x) => x.id);
  it('en «Diplomacia», los prioritarios, los cercanos y los alejados, sin repetir ninguno', () => {
    ponerDesplegables(partida);
    const lista = ids('diplomacia');
    expect(lista[0]).toBe(GENERAL);
    expect(new Set(lista).size).toBe(lista.length);
    expect(lista.length).toBeGreaterThan(8);
    const d = desplegableDe('diplomacia')!;
    const [cerca] = d.grupos().find((x) => x.id === 'cercanos')!.lineas;
    expect(cerca).toMatchObject({ tono: 'bien', detalle: expect.stringMatching(/^\+\d+$/) });
    d.elegir('BRA');
    expect(
      d
        .grupos()
        .find((x) => x.id === 'escogido')!
        .lineas.map((x) => x.id),
    ).toEqual(['BRA']);
    expect(d.pestanas!('BRA')).toEqual(['pais', 'acciones']);
    // (Es el mismo país en las otras secciones.)
    expect(ids('pactos')).toContain('BRA');
  });
  it('se marca el que espera respuesta, en la sección donde se contesta', () => {
    ponerDesplegables(partida);
    const suya = partida.paises.ESP!.diplomacia!;
    const avisan = (elemento: string): string[] =>
      lineasDe(desplegableDe(elemento)!)
        .filter((x) => x.avisa)
        .map((x) => x.id);
    suya.invitacion = {
      ...{ id: 'i1', de: 'ARG', clase: 'pacto', pacto: 'energia' },
      ...{ desde: '2010-02-20', hasta: '2010-01-28' },
    };
    expect(avisan('pactos')).toEqual(['ARG']);
    expect(avisan('diplomacia')).toEqual([]);
    delete suya.invitacion;
  });
  it('en «Servicios secretos», también el propio país, sin agentes que enviar', () => {
    ponerDesplegables(partida);
    const d = desplegableDe('secretos')!;
    d.elegir('ESP');
    expect(d.elegida()).toBe('ESP');
    expect(d.pestanas!('ESP')).toEqual(['operaciones']);
    d.aPestana!('redes');
    expect(d.elegida()).not.toBe('ESP');
    d.aPestana!('contra');
    expect(d.elegida()).toBe(GENERAL);
  });
});

describe('regiones, sectores, recursos, personajes y socios (ajuste f60-a3)', () => {
  const partida = crearPartida(
    { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 61 },
    conjunto.paises,
    gobiernos,
  );
  ponerElMundo(partida);
  const de = (elemento: string) => {
    ponerDesplegables(partida);
    return desplegableDe(elemento)!;
  };
  it('cada sección tiene «General» con sus pestañas y, en cada línea, otras', () => {
    for (const elemento of ['regiones', 'sectores', 'recursos', 'reuniones', 'comercio']) {
      const d = de(elemento);
      const lineas = lineasDe(d);
      expect(lineas[0]!.id, elemento).toBe(GENERAL);
      expect(lineas.length, elemento).toBeGreaterThan(5);
      expect(new Set(lineas.map((x) => x.id)).size, elemento).toBe(lineas.length);
      for (const { id, nombre, titulo = '', detalle = '', avisa = '' } of lineas) {
        const suyas = d.pestanas!(id);
        expect(suyas.length, `${elemento} ${id}`).toBeGreaterThan(0);
        expect(`${nombre}${titulo}${detalle}${avisa}`).not.toMatch(/juego\.|undefined|NaN|\bPIB\b/);
        d.elegir(id);
        expect(d.elegida(), `${elemento} ${id}`).toBe(id);
        // (Todas las pestañas están en la configuración de la sección.)
        for (const pestana of suyas)
          expect(pestanasDe(elemento).map((x) => x.id)).toContain(pestana);
      }
    }
  });
  it('el recurso escogido es el mismo en la explotación, los propietarios y el precio', () => {
    const d = de('recursos');
    d.elegir('cobre');
    expect(d.pestanas!('cobre')).toEqual(['mina', 'dueno', 'precio']);
    // El petróleo se saca en otra pantalla, y de lo que no hay solo se ve el precio.
    expect(d.pestanas!('petroleo')).toEqual(['dueno', 'precio']);
    const falta = d.grupos().find((x) => x.id === 'faltan')!;
    expect(falta.cerrado).toBe(true);
    expect(d.pestanas!(falta.lineas[0]!.id)).toEqual(['precio']);
    const opciones = { partida, decidir: vi.fn(), irACombustibles: vi.fn() };
    expect(
      vistaDueno(opciones).elemento.querySelector('[data-que]')!.getAttribute('data-que'),
    ).toBe('cobre');
    const { elemento } = vistaPrecio(opciones);
    expect(elemento.querySelector('[data-que]')!.getAttribute('data-que')).toBe('cobre');
    expect(elemento.querySelector('.precios__lista')).toBeNull();
  });
  it('en la de todos se escoge uno y se abre el suyo', () => {
    const ver = vi.fn();
    const opciones = {
      partida,
      decidir: vi.fn(),
      verSector: ver,
      verSocio: ver,
      verPersonaje: ver,
    };
    const pulsar = (elemento: HTMLElement, que: string): void =>
      elemento.querySelector<HTMLElement>(`[data-foco="${que}"]`)!.click();
    pulsar(vistaSectores(opciones).elemento, 'sector-turismo');
    expect(vistaSector(opciones).elemento.querySelector('section')!.dataset.rama).toBe('turismo');
    pulsar(vistaSocios(opciones).elemento, 'socio-FRA');
    expect(vistaSocio(opciones).elemento.querySelector('section')!.dataset.pais).toBe('FRA');
    olvidarPersonajes();
    pulsar(vistaPersonajes(opciones).elemento, 'personaje-prensa');
    const personaje = vistaPersonaje(opciones).elemento.querySelector('article')!;
    expect(personaje.dataset.personaje).toBe('prensa');
    expect(ver).toHaveBeenCalledTimes(3);
  });
});
