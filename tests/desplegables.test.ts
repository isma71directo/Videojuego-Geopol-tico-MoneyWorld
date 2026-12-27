// @vitest-environment happy-dom
/** Los desplegables de la lista del despacho (ajuste f60-a1): se escoge en la lista y las pestañas son las de lo escogido. */
import { afterEach, describe, expect, it } from 'vitest';
import { icono } from '../src/av/iconos';
import { abrirElemento, cerrarDespacho, prepararDespacho } from '../src/ui/despacho';
import {
  avisarLineas,
  conGeneral,
  GENERAL,
  ponerDesplegable,
  quitarDesplegables,
  type Linea,
} from '../src/ui/desplegables';
import { el } from '../src/ui/dom';
import { ponerContenidoPestana } from '../src/ui/secciones';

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
