// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { anotarDecision } from '../src/sim/decisiones-ia';
import { crearAzar } from '../src/sim/azar';
import { crearPartida, type Partida } from '../src/sim/partida';
import { decidirBanco, politicaDe, type AccionBanco } from '../src/sim/politica-monetaria';
import {
  pendientesDelBanco,
  refrescarBancoCentral,
  vistaBancoCentral,
} from '../src/ui/banco-central-vista';
import { ponerNombresDePaises } from '../src/ui/cambios-presupuesto';
import { panelPendientes } from '../src/ui/cuadro-mando';
import { cifrasDe, ponerContexto, titularDe } from '../src/ui/hechos-vista';
import { importanciaDe } from '../src/ui/noticias';
import { elBancoInicial, nombreBanco } from '../src/ui/nombres-banco';
import { pestanasDe } from '../src/ui/secciones';

const { paises } = JSON.parse(
  readFileSync(resolve('public/data/paises-2010.json'), 'utf8'),
) as ConjuntoPaises;
const IDS = ['ESP', 'DEU', 'FRA', 'ITA', 'USA', 'CHN', 'ECU', 'KEN'];
const varios = Object.fromEntries(IDS.map((id) => [id, paises[id]!]));
const nueva = (paisId: string): Partida =>
  crearPartida({ paisId, dificultad: 'normal', eventosHistoricos: true, semilla: 26 }, varios, {
    CHN: { regimen: 'partido-unico', estado: null, gobierno: null },
  });

/** La pestaña en la página, con las decisiones aplicadas al momento como hace el motor. */
function montar(paisId: string) {
  const partida = nueva(paisId);
  const azar = crearAzar(26);
  const decidir = vi.fn((accion: AccionBanco) => {
    decidirBanco(partida, accion, azar);
    refrescarBancoCentral();
  });
  const vista = vistaBancoCentral({ partida, decidir });
  document.body.replaceChildren(vista);
  const boton = (texto: string | RegExp): HTMLButtonElement =>
    [...vista.querySelectorAll('button')].find((b) =>
      typeof texto === 'string' ? b.textContent === texto : texto.test(b.textContent),
    )!;
  const mover = (indice: number, valor: number, soltar = true): void => {
    const mando = vista.querySelectorAll<HTMLInputElement>('input[type="range"]')[indice]!;
    mando.value = String(valor);
    mando.dispatchEvent(new Event('input', { bubbles: true }));
    if (soltar) mando.dispatchEvent(new Event('change', { bubbles: true }));
  };
  return { partida, vista, decidir, boton, mover };
}

beforeAll(() => {
  const nombreDe = (id: string) => paises[id]!.nombre;
  ponerNombresDePaises(nombreDe);
  ponerContexto({ nombreDe, ciudades: () => [] });
});

describe('Economía › Banco central (tarea f26-t2)', () => {
  it('es la segunda pestaña de Economía', () => {
    expect(pestanasDe('economia').map(({ id }) => id)).toEqual([
      'indicadores',
      'banco',
      'moneda',
      'bancos',
      'bolsa',
    ]);
  });

  it('zona euro: se pide un cambio, se ve la votación y se busca el apoyo de los demás', () => {
    const { partida, vista, decidir, boton } = montar('ESP');
    expect(vista.textContent).toContain('Banco Central Europeo');
    expect(vista.textContent).toContain('1,00 %');
    expect(vista.querySelectorAll('.banco__miembros li[data-pais]')).toHaveLength(3);
    // Sin petición no hay nada que apoyar.
    expect(vista.querySelector('.banco__accion .boton')).toBeNull();
    boton('Pedir una subida').click();
    expect(decidir).toHaveBeenLastCalledWith({ tipo: 'pedir', sentido: 1 });
    expect(boton('Pedir una subida').getAttribute('aria-pressed')).toBe('true');
    const apoyo = boton(/^Pedir apoyo · \d+ %$/);
    const pais = apoyo.closest('li')!.dataset.pais!;
    apoyo.click();
    expect(decidir).toHaveBeenLastCalledWith({ tipo: 'apoyo', pais });
    expect(vista.querySelector(`li[data-pais="${pais}"]`)!.textContent).toMatch(
      /Apoya la petición|No la apoya/,
    );
    expect(pendientesDelBanco(partida)).toEqual([
      { desde: '2010-02-01', texto: 'Petición de subir los tipos' },
    ]);
    // Pulsada otra vez, se retira.
    boton('Pedir una subida').click();
    expect(politicaDe(partida).peticion).toBeNull();
    expect(pendientesDelBanco(partida)).toEqual([]);
  });

  it('banco independiente: se presiona, se sustituye al gobernador o se cambia la ley', () => {
    const { partida, vista, decidir, boton } = montar('USA');
    expect(vista.textContent).toContain('Reserva Federal');
    expect(vista.querySelector('input[type="range"]')).toBeNull();
    boton(/^Reclamar una subida/).click();
    expect(decidir).toHaveBeenLastCalledWith({ tipo: 'presionar', sentido: 1 });
    expect(vista.textContent).toContain('ha reclamado en público una subida');
    boton(/^Favorable al crecimiento/).click();
    expect(decidir).toHaveBeenLastCalledWith({ tipo: 'sustituir', perfil: 'crecimiento' });
    boton('Presentar la ley para quitarle la independencia').click();
    expect(decidir).toHaveBeenLastCalledWith({ tipo: 'reformar', independiente: false });
    expect(vista.textContent).toContain('el Parlamento la vota el');
    const textos = pendientesDelBanco(partida).map(({ texto }) => texto);
    expect(textos).toEqual([
      'Reclamación pública de una subida de los tipos',
      'Ley que quita la independencia al banco central',
    ]);
    expect(panelPendientes([], pendientesDelBanco(partida)).textContent).toContain(textos[1]!);
  });

  it('con el Gobierno al mando: el tipo, el objetivo y crear dinero, con lo que cambiaría', () => {
    const { partida, vista, decidir, boton, mover } = montar('CHN');
    const inflacion = () =>
      [...vista.querySelectorAll('[data-medida="inflacion"] td')].map((c) => c.textContent);
    expect(inflacion()[1]).toBe('—');
    expect(boton('Fijar el tipo').disabled).toBe(true);
    const tipo = partida.bancos!.CHN!.tipo;
    mover(0, tipo + 3);
    // Subir los tipos baja la inflación prevista y sube el paro.
    expect(vista.querySelector('[data-medida="inflacion"] [data-tono="bien"]')).not.toBeNull();
    expect(vista.querySelector('[data-medida="paro"] [data-tono="mal"]')).not.toBeNull();
    boton('Fijar el tipo').click();
    expect(decidir).toHaveBeenLastCalledWith({ tipo: 'fijar', valor: tipo + 3 });
    // Vale desde la próxima reunión, no al momento.
    expect(partida.bancos!.CHN!.tipo).toBe(tipo);
    expect(vista.textContent).toContain('desde el 1 de febrero de 2010');
    boton('Anular').click();
    expect(politicaDe(partida).tipo).toBeNull();

    mover(1, 5);
    boton('Cambiar el objetivo').click();
    expect(partida.bancos!.CHN!.objetivo).toBe(5);

    const antes = partida.paises.CHN!.tesoreria!;
    mover(2, 50);
    expect(vista.textContent).toMatch(/para la tesorería\. Inflación: \+/);
    boton('Crear dinero').click();
    expect(decidir.mock.lastCall![0]).toMatchObject({ tipo: 'dinero' });
    expect(partida.paises.CHN!.tesoreria!).toBeGreaterThan(antes);
  });

  it('un mes nuevo no quita el mando de la mano', () => {
    const { vista, mover } = montar('CHN');
    const mando = vista.querySelector('input[type="range"]');
    mover(0, 9, false);
    refrescarBancoCentral();
    expect(vista.querySelector('input[type="range"]')).toBe(mando);
    mando!.dispatchEvent(new Event('change', { bubbles: true }));
    // Al soltarlo se pone al día, con lo que se estaba probando.
    const nuevo = vista.querySelector<HTMLInputElement>('input[type="range"]')!;
    expect(nuevo).not.toBe(mando);
    expect(nuevo.value).toBe('9');
  });

  it('quien usa la moneda de otro país solo lo ve', () => {
    const { vista } = montar('ECU');
    expect(vista.textContent).toContain('Sin política monetaria propia');
    expect(vista.textContent).toContain('la Reserva Federal');
    expect(vista.querySelector('.banco__opcion, input[type="range"]')).toBeNull();
  });
});

describe('los bancos centrales en las noticias', () => {
  it('cada uno con su nombre', () => {
    expect(nombreBanco('EUR')).toBe('Banco Central Europeo');
    expect(elBancoInicial('USA')).toBe('La Reserva Federal');
    expect(elBancoInicial('KEN')).toBe('El banco central de Kenia');
  });

  it('una subida de los tipos se cuenta con su cifra, y la del banco propio importa más', () => {
    const partida = nueva('ESP');
    const suceso = (pais: string, id: string) =>
      anotarDecision(partida, pais, 'tiposSuben', {
        fecha: partida.fecha,
        banco: { id, tipo: 1.25, de: 1 },
      });
    const propio = suceso('DEU', 'EUR');
    expect(titularDe(propio)).toBe('El BCE sube los tipos al 1,25 %');
    expect(cifrasDe(propio).map(({ valor }) => valor)).toContain('1,00 % → 1,25 %');
    expect(importanciaDe(propio, partida)).toBeGreaterThan(
      importanciaDe(suceso('KEN', 'KEN'), partida),
    );
  });
});
