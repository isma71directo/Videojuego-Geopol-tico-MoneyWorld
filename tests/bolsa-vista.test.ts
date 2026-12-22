// @vitest-environment happy-dom
/** Economía › Bolsa y los bancos del Estado en la pantalla (tarea f28-t3). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearPartida, type Partida } from '../src/sim/partida';
import { decidirBanca, type AccionBanca } from '../src/sim/politica-bancaria';
import { invertir } from '../src/sim/inversion';
import { refrescarBancos, vistaBancos } from '../src/ui/bancos-vista';
import { refrescarBolsa, vistaBolsa } from '../src/ui/bolsa-vista';
import { ponerContexto, titularDe } from '../src/ui/hechos-vista';

const leer = (ruta: string) => JSON.parse(readFileSync(resolve(ruta), 'utf8'));
const paises = leer('public/data/paises-2010.json') as ConjuntoPaises;
beforeAll(() => {
  ponerContexto({ nombreDe: (id) => paises.paises[id]?.nombre ?? id, ciudades: () => [] });
});

function abrir(vista: 'bolsa' | 'bancos', cambiar: (p: Partida) => void = () => {}, pais = 'ESP') {
  const partida = crearPartida(
    { paisId: pais, dificultad: 'normal', eventosHistoricos: true, semilla: 3 },
    paises.paises,
  );
  cambiar(partida);
  const decidir = vi.fn((accion: AccionBanca) => {
    decidirBanca(partida, pais, accion);
    refrescarBolsa();
    refrescarBancos();
  });
  const atender = vi.fn();
  const elemento = (vista === 'bolsa' ? vistaBolsa : vistaBancos)({ partida, decidir, atender });
  document.body.replaceChildren(elemento);
  const pulsar = (texto: string, en: Element = elemento): void => {
    const boton = [...en.querySelectorAll('button')].find((b) => b.textContent === texto);
    if (!boton) throw new Error(`No hay ningún botón «${texto}»`);
    boton.click();
  };
  const fila = (id: string): Element => elemento.querySelector(`[data-pais="${id}"]`)!;
  const mover = (selector: string, valor: number): void => {
    const mando = elemento.querySelector<HTMLInputElement>(`${selector} input[type="range"]`)!;
    mando.value = String(valor);
    mando.dispatchEvent(new Event('input', { bubbles: true }));
    mando.dispatchEvent(new Event('change', { bubbles: true }));
  };
  return { partida, elemento, decidir, atender, pulsar, fila, mover };
}
const limpio = (e: Element): void => {
  expect(e.textContent).not.toMatch(/juego\.|NaN|undefined|Infinity|\{|PIB/);
};

describe('Economía › Bolsa', () => {
  it('enseña el índice, las mayores bolsas y el conjunto del mundo', () => {
    const { elemento } = abrir('bolsa');
    expect(elemento.textContent).toContain('1.000 puntos');
    expect(elemento.textContent).toContain('No tiene acciones');
    expect(elemento.querySelectorAll('.indicador')).toHaveLength(2);
    expect(elemento.querySelectorAll('tbody tr').length).toBeGreaterThanOrEqual(8);
    limpio(elemento);
  });

  it('se compra y se vende viendo antes lo que pasará', () => {
    const { elemento, decidir, fila, pulsar, mover, partida } = abrir('bolsa');
    pulsar('Comprar', fila('USA'));
    mover('.bancos__preparado', 10);
    expect(elemento.querySelector('.bancos__preparado')!.textContent).toMatch(
      /El precio de esa bolsa subirá un \d.*Tesorería después de la compra/,
    );
    expect(decidir).not.toHaveBeenCalled();
    limpio(elemento);
    pulsar('Comprar acciones');
    expect(decidir.mock.calls[0]![0]).toMatchObject({ tipo: 'invertir', pais: 'USA' });
    expect(partida.paises.ESP!.cartera!.USA!.pagado).toBeGreaterThan(1e10);
    partida.paises.USA!.bolsa!.indice *= 0.7;
    refrescarBolsa();
    expect(fila('USA').querySelector('small')!.dataset.tono).toBe('mal');
    pulsar('Vender', fila('USA'));
    mover('.bancos__preparado', 20);
    expect(elemento.querySelector('.bancos__preparado')!.textContent).toMatch(/perderá/);
    pulsar('Vender acciones');
    expect(partida.paises.ESP!.cartera).toEqual({});
    expect(titularDe(partida.paises.ESP!.historial!.at(-1)!)).toBe(
      'España vende acciones de la bolsa de Estados Unidos',
    );
  });

  it('se busca la bolsa de cualquier otro país', () => {
    const { elemento, fila } = abrir('bolsa');
    expect(fila('KEN')).toBeNull();
    const selector = elemento.querySelector('select')!;
    selector.value = 'KEN';
    selector.dispatchEvent(new Event('change'));
    expect(fila('KEN').textContent).toContain('Kenia');
  });

  it('en un desplome lleva a decidir; sin bolsa propia, se invierte fuera', () => {
    const { atender, pulsar } = abrir('bolsa', (p) => {
      Object.assign(p.paises.ESP!.bolsa!, { crisis: 'h3', caida: { meses: 4, ritmo: -0.05 } });
    });
    pulsar('Decidir');
    expect(atender).toHaveBeenCalledWith('h3');
    const { elemento } = abrir('bolsa', undefined, 'CUB');
    expect(elemento.textContent).toContain('En Cuba no hay bolsa');
    limpio(elemento);
  });
});

describe('los bancos del Estado', () => {
  it('se prueba la banca pública y se aprueba', () => {
    const { partida, elemento, decidir, mover, pulsar } = abrir('bancos');
    mover('[data-regula="publica"]', 8);
    expect(elemento.querySelector('[data-medida="costePublica"]')!.textContent).toMatch(/\+/);
    limpio(elemento);
    pulsar('Abrir la banca pública');
    expect(decidir).toHaveBeenCalledWith({ tipo: 'publica', parte: 0.08 });
    expect(elemento.textContent).toContain('Empezará a prestar el mes que viene');
    Object.assign(partida.paises.ESP!.banca!.publica!, { creditos: 5e9, coste: 6e8 });
    refrescarBancos();
    expect(elemento.querySelector('.bancos__publica')!.textContent).toContain('Ha prestado');
    limpio(elemento);
  });

  it('un banco nacionalizado se vende viendo lo que se gana o se pierde', () => {
    const { elemento, decidir, pulsar } = abrir('bancos', (p) => {
      const b = p.paises.ESP!.banca!.bancos[1]!;
      b.publico = 3 * b.capital;
      invertir(p, 'ESP', 'USA', 1e9);
    });
    pulsar('Vender en bolsa');
    expect(elemento.querySelector('.bancos__preparado')!.textContent).toMatch(
      /Por Banca Gredos se pagan .* pierde/,
    );
    limpio(elemento);
    pulsar('Vender el banco');
    expect(decidir).toHaveBeenCalledWith({ tipo: 'venderBanco', banco: 1 });
    expect(elemento.querySelector('[data-banco="1"]')!.textContent).not.toContain('del Estado');
  });
});
