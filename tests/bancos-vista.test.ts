/** Economía › Bancos y los nombres de los bancos (tarea f28-t1). */
// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearPartida, type Partida } from '../src/sim/partida';
import { decidirBanca, type AccionBanca } from '../src/sim/politica-bancaria';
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
  const decidir = vi.fn((accion: AccionBanca) => {
    decidirBanca(partida, partida.jugador.paisId, accion);
    refrescarBancos();
  });
  const atender = vi.fn();
  const elemento = vistaBancos({ partida, decidir, atender });
  document.body.replaceChildren(elemento);
  const mover = (que: string, valor: number): void => {
    const mando = elemento.querySelector<HTMLInputElement>(`[data-regula="${que}"] input`)!;
    mando.value = String(valor);
    mando.dispatchEvent(new Event('input', { bubbles: true }));
    mando.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const pulsar = (texto: string): void => {
    const boton = [...elemento.querySelectorAll('button')].find((b) => b.textContent === texto);
    if (!boton) throw new Error(`No hay ningún botón «${texto}»`);
    boton.click();
  };
  return { partida, elemento, decidir, mover, atender, pulsar };
}

/** El botón de aprobar las normas (el primer panel con mandos). */
const aprobarNormas = (elemento: HTMLElement): HTMLButtonElement | null =>
  elemento.querySelector('.bancos__regulacion')!.querySelector('.boton--principal');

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
    const boton = (): HTMLButtonElement | null => aprobarNormas(elemento);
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
    expect(aprobarNormas(elemento)).not.toBeNull();
    mover('capital', original.paises.ESP!.banca!.regulacion.capital);
    expect(aprobarNormas(elemento)).toBeNull();
  });

  it('un banco en crisis lleva a su ventana; el que es del Estado, lo dice', () => {
    const { elemento, atender, pulsar } = abrir((p) => {
      p.paises.ESP!.banca!.bancos[1]!.crisis = 'h7';
      p.paises.ESP!.banca!.bancos[2]!.publico = 1e9;
    });
    pulsar('Decidir');
    expect(atender).toHaveBeenCalledWith('h7');
    expect(elemento.querySelector('[data-banco="2"]')!.textContent).toContain('del Estado');
  });

  it('enseña el dinero en otros países y deja retirarlo, viendo antes lo que se pierde', () => {
    const { elemento, decidir, partida } = abrir();
    const fila = (): Element => elemento.querySelector('.bancos__exterior [data-pais="PRT"]')!;
    expect(fila().textContent).toMatch(/Portugal.*%/);
    const parte = partida.paises.ESP!.banca!.exposicion.PRT!;
    fila().querySelector<HTMLButtonElement>('[data-accion="exposicion"]')!.click();
    expect(elemento.querySelector('.bancos__preparado')!.textContent).toMatch(/pierden/);
    expect(decidir).not.toHaveBeenCalled();
    elemento.querySelector<HTMLButtonElement>('.bancos__preparado .boton--principal')!.click();
    expect(decidir).toHaveBeenCalledWith({ tipo: 'exposicion', pais: 'PRT' });
    expect(partida.paises.ESP!.banca!.exposicion.PRT!).toBeLessThan(0.6 * parte);
    expect(fila().querySelector<HTMLButtonElement>('[data-accion="exposicion"]')!.disabled).toBe(
      true,
    );
    expect(titularDe(partida.paises.ESP!.historial!.at(-1)!)).toBe(
      'Los bancos de España se marchan de Portugal',
    );
  });

  it('solo se presta a un país con sus bancos en crisis', () => {
    const { elemento, decidir, partida } = abrir((p) => {
      p.paises.PRT!.banca!.bancos[0]!.capital *= 0.2;
    });
    expect(elemento.querySelector('[data-pais="DEU"] [data-accion="prestar"]')).toBeNull();
    elemento.querySelector<HTMLButtonElement>('[data-pais="PRT"] [data-accion="prestar"]')!.click();
    const mando = elemento.querySelector<HTMLInputElement>('.bancos__preparado input')!;
    mando.value = '10';
    mando.dispatchEvent(new Event('input', { bubbles: true }));
    expect(elemento.querySelector('.bancos__preparado')!.textContent).toMatch(/Tesorería/);
    elemento.querySelector<HTMLButtonElement>('.bancos__preparado .boton--principal')!.click();
    expect(decidir.mock.calls[0]![0]).toMatchObject({ tipo: 'prestar', pais: 'PRT' });
    expect(partida.paises.ESP!.prestamos).toHaveLength(1);
    expect(elemento.textContent).toContain('Prestado a Portugal');
  });

  it('se pueden garantizar todos los ahorros, y dejar de hacerlo', () => {
    const { elemento, partida, pulsar } = abrir();
    pulsar('Garantizar todos los ahorros');
    expect(partida.paises.ESP!.banca!.garantia).toBe('2010-01-01');
    expect(elemento.querySelector('[data-garantia="true"]')).not.toBeNull();
    pulsar('Retirar la garantía');
    expect(partida.paises.ESP!.banca!.garantia).toBeUndefined();
    expect(elemento.textContent).not.toMatch(/juego\.|NaN|undefined|\{/);
  });

  it('sin datos del país, lo dice', () => {
    const { elemento } = abrir((p) => {
      delete p.paises.ESP!.banca;
    });
    expect(elemento.querySelector('.economia__vacio')).not.toBeNull();
  });

  it('comprar una parte de un banco: se ve lo que cuesta y, con un 30 %, se le pide que preste más', () => {
    const { elemento, decidir, mover, pulsar, partida } = abrir();
    const abrirBanco = () => elemento.querySelector<HTMLButtonElement>('[data-socio]')!.click();
    abrirBanco();
    const panel = () => elemento.querySelector('.bancos__socio-panel')!;
    expect(panel().querySelector('.boton--principal')).toBeNull();
    expect(panel().querySelector('[data-orden]')).toBeNull();
    mover('socio', 30);
    expect(panel().textContent).toContain('Se pagan');
    pulsar('Comprar un 30 %');
    const { bancos } = partida.paises.ESP!.banca!;
    expect(decidir.mock.lastCall![0]).toEqual({
      tipo: 'participar',
      banco: bancos[0]!.id,
      parte: 0.3,
    });
    expect(elemento.querySelector('.bancos__socio')!.textContent).toContain('30 %');
    expect(titularDe(partida.paises.ESP!.historial!.at(-1)!)).toMatch(
      /^España compra una parte de/,
    );
    abrirBanco();
    elemento.querySelector<HTMLButtonElement>('[data-orden="prestar"]')!.click();
    expect(panel().querySelector('[data-medida="capital"] [data-tono="mal"]')).not.toBeNull();
    pulsar('Aprobar el cambio');
    expect(bancos[0]!.orden).toBe('prestar');
    expect(elemento.textContent).not.toMatch(/juego\.|NaN|undefined|\{/);
  });

  it('el centro financiero: de qué depende, lo que cambiaría en cinco años y quiénes compiten', () => {
    const { elemento, decidir, pulsar, partida } = abrir();
    const panel = () => elemento.querySelector('[data-panel="centro"]')!;
    expect(panel().querySelectorAll('[data-componente]')).toHaveLength(6);
    expect(panel().querySelector('.boton--principal')).toBeNull();
    const puntos = () => Number.parseInt(panel().querySelector('[data-puntos]')!.textContent!);
    const antes = puntos();
    panel().querySelector<HTMLButtonElement>('[data-nivel="2"]')!.click();
    expect(puntos()).toBe(antes + 25);
    expect(panel().querySelector('[data-medida="centro"] [data-tono="bien"]')).not.toBeNull();
    expect(panel().querySelector('[data-medida="costeCentro"] [data-tono="mal"]')).not.toBeNull();
    expect(panel().textContent).toContain('Popularidad');
    expect(panel().querySelector('.bancos__centros li')!.textContent).toContain('Estados Unidos');
    pulsar('Aprobar las ventajas');
    expect(decidir.mock.lastCall![0]).toEqual({ tipo: 'centro', nivel: 2 });
    expect(partida.paises.ESP!.banca!.centro!.nivel).toBe(2);
    expect(titularDe(partida.paises.ESP!.historial!.at(-1)!)).toBe(
      'España ofrece muchas ventajas a los bancos de otros países',
    );
    // No se puede cambiar otra vez hasta pasado un año.
    expect(panel().querySelector<HTMLButtonElement>('[data-nivel="0"]')!.disabled).toBe(true);
    expect(elemento.textContent).not.toMatch(/juego\.|NaN|undefined|\{/);
  });

  it('un acuerdo de crédito: se elige el sector, se ve lo que cambia y, al firmarlo, lo que hace', () => {
    const { elemento, decidir, mover, pulsar, partida } = abrir();
    elemento.querySelector<HTMLButtonElement>('[data-sector="agricultura"]')!.click();
    expect(
      elemento.querySelector('[data-sector="agricultura"]')!.getAttribute('aria-pressed'),
    ).toBe('true');
    const panel = () => elemento.querySelector('[data-medida="sector"]')!;
    const antes = panel().textContent;
    mover('acuerdo-dinero', 20);
    mover('acuerdo-aval', 80);
    expect(panel().textContent).not.toBe(antes);
    expect(panel().querySelector('[data-tono="bien"]')).not.toBeNull();
    expect(
      elemento.querySelector('[data-medida="costeAcuerdos"] [data-tono="mal"]'),
    ).not.toBeNull();
    pulsar('Firmar el acuerdo');
    expect(decidir.mock.lastCall![0]).toMatchObject({
      tipo: 'acordar',
      sector: 'agricultura',
      aval: 0.8,
    });
    const vigor = elemento.querySelector('[data-acuerdo="agricultura"]')!;
    expect(vigor.textContent).toContain('quedan 24 meses');
    expect(elemento.textContent).toContain('Este sector ya tiene un acuerdo en vigor');
    expect(titularDe(partida.paises.ESP!.historial!.at(-1)!)).toBe(
      'España acuerda préstamos baratos para la agricultura y la pesca',
    );
    pulsar('Terminar el acuerdo');
    expect(partida.paises.ESP!.banca!.acuerdos![0]!.meses).toBe(0);
  });
});
