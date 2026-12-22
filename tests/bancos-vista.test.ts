/** Economía › Bancos y los nombres de los bancos (tarea f28-t1). */
// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearPartida, type Partida } from '../src/sim/partida';
import { regular, type AccionRegular } from '../src/sim/regulacion';
import { refrescarBancos, vistaBancos } from '../src/ui/bancos-vista';
import { ponerContexto, titularDe } from '../src/ui/hechos-vista';
import { nombreDelBanco } from '../src/ui/nombres-bancos';

const leer = (ruta: string) => JSON.parse(readFileSync(resolve(ruta), 'utf8'));
const paises = leer('public/data/paises-2010.json') as ConjuntoPaises;
const original = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 3 },
  paises.paises,
  leer('public/data/gobiernos-2010.json').paises,
);

function abrir(preparar?: (partida: Partida) => void) {
  const partida = structuredClone(original);
  preparar?.(partida);
  const decidir = vi.fn((accion: AccionRegular) => {
    regular(partida, partida.jugador.paisId, accion);
    refrescarBancos();
  });
  const elemento = vistaBancos({ partida, decidir });
  document.body.replaceChildren(elemento);
  const mover = (que: string, valor: number): void => {
    const mando = elemento.querySelector<HTMLInputElement>(`[data-regula="${que}"] input`)!;
    mando.value = String(valor);
    mando.dispatchEvent(new Event('input', { bubbles: true }));
    mando.dispatchEvent(new Event('change', { bubbles: true }));
  };
  return { partida, elemento, decidir, mover };
}

beforeEach(() => {
  document.body.replaceChildren();
  ponerContexto({
    nombreDe: (id) => paises.paises[id]!.nombre,
    ciudades: () => [],
    capitalDe: (id) => paises.paises[id]!.capital ?? undefined,
  });
});

describe('los nombres de los bancos', () => {
  it('cada banco tiene uno, y no se repiten en un país', () => {
    for (const [id, { banca }] of Object.entries(original.paises)) {
      if (!banca) continue;
      const nombres = banca.bancos.map((_, i) => nombreDelBanco(id, i));
      expect(new Set(nombres).size, id).toBe(nombres.length);
      for (const nombre of nombres) expect(nombre, id).not.toMatch(/[{}]/);
    }
    expect(nombreDelBanco('ESP', 0)).toBe('Banco Peñalara');
    expect(nombreDelBanco('KEN', 0)).toContain('Nairobi');
  });
});

describe('Economía › Bancos', () => {
  it('enseña cada banco con lo que ha prestado, su capital y cómo está', () => {
    const { elemento } = abrir((p) => {
      p.paises.ESP!.banca!.bancos[3]!.capital *= 0.3;
    });
    const filas = [...elemento.querySelectorAll('.bancos__tabla tbody tr')];
    expect(filas).toHaveLength(5);
    expect(filas[0]!.textContent).toContain('Banco Peñalara');
    expect(filas[0]!.querySelector('.bancos__estado')!.textContent).toBe('Sólido');
    expect(filas[3]!.querySelector('.bancos__estado')!.textContent).toBe('En apuros');
    expect(elemento.textContent).not.toMatch(/juego\.|NaN|undefined|\{/);
    expect(elemento.textContent).not.toMatch(/PIB/);
  });

  it('al mover un mando se ve lo que cambiaría, y no se aplica hasta aprobarlo', () => {
    const { elemento, partida, decidir, mover } = abrir();
    const boton = (): HTMLButtonElement | null => elemento.querySelector('.boton--principal');
    expect(boton()).toBeNull();
    mover('hipotecas', 70);
    const fila = elemento.querySelector('[data-medida="credito"]')!;
    expect(fila.querySelector('[data-tono]')!.textContent).toMatch(/^−/);
    expect(decidir).not.toHaveBeenCalled();
    boton()!.click();
    expect(decidir).toHaveBeenCalledWith({ tipo: 'regular', que: 'hipotecas', valor: 70 });
    expect(partida.paises.ESP!.banca!.regulacion.hipotecas).toBe(70);
    // Hasta dentro de tres meses no se puede volver a cambiar.
    expect(
      elemento.querySelector<HTMLInputElement>('[data-regula="hipotecas"] input')!.disabled,
    ).toBe(true);
    expect(elemento.textContent).toContain('abril de 2010');
    expect(titularDe(partida.paises.ESP!.historial!.at(-1)!)).toBe('España limita las hipotecas');
  });

  it('si el mando vuelve a su sitio, no hay nada que aprobar', () => {
    const { elemento, mover } = abrir();
    mover('capital', 8);
    expect(elemento.querySelector('.boton--principal')).not.toBeNull();
    mover('capital', original.paises.ESP!.banca!.regulacion.capital);
    expect(elemento.querySelector('.boton--principal')).toBeNull();
  });

  it('sin datos del país, lo dice', () => {
    const { elemento } = abrir((p) => {
      delete p.paises.ESP!.banca;
    });
    expect(elemento.querySelector('.economia__vacio')).not.toBeNull();
  });
});
