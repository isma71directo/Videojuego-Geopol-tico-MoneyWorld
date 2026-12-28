// @vitest-environment happy-dom
/** Política › Infraestructuras › Energía › Petróleo y gas, y sus recorridos en el mapa (Fase 47). */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar } from '../src/sim/azar';
import type { EstadoConCombustibles } from '../src/sim/combustibles';
import { combustiblesDelMundo, comprasDe, quienPuedeVender } from '../src/sim/decidir-combustibles';
import { decidirGobierno, type AccionGobierno } from '../src/sim/gobierno';
import { datoVivo } from '../src/sim/historial';
import { crearPartida, type EstadoPais, type Partida } from '../src/sim/partida';
import { crearFlujosDeCombustible, trazosDeCombustible } from '../src/ui/combustibles-mapa';
import { mirarCombustible } from '../src/ui/combustibles-vista';
import { mirarParte, vistaEnergia } from '../src/ui/energia-vista';
import { cifrasDe, sonidoDelHecho, titularDe } from '../src/ui/hechos-vista';

const { paises } = JSON.parse(
  readFileSync('public/data/paises-2010.json', 'utf8'),
) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
let semilla = 470;
const nueva = (paisId = 'ESP'): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: semilla++ },
    paises,
    gobiernos,
  );
type Estado = EstadoPais & EstadoConCombustibles;
const de = (partida: Partida): Estado => partida.paises[partida.jugador.paisId] as Estado;
const texto = (e: Element | null | undefined): string =>
  (e?.textContent ?? '').replace(/\s+/g, ' ').trim();

function montar(partida: Partida, que: 'petroleo' | 'gas') {
  const decidir = vi.fn((accion: AccionGobierno) => {
    decidirGobierno(partida, accion, crearAzar(3));
  });
  const verCombustibles = vi.fn();
  const lugares = { lugares: null, pedir: () => Promise.reject(new Error('sin mapa')) };
  mirarParte(partida, 'combustibles');
  mirarCombustible(partida.id, que);
  const { elemento } = vistaEnergia({
    partida,
    decidir,
    lugares: lugares as never,
    verCombustibles,
  });
  document.body.append(elemento);
  return {
    elemento,
    decidir,
    verCombustibles,
    foco: (cual: string) => elemento.querySelector<HTMLElement>(`[data-foco="${cual}"]`)!,
    panel: (nombre: string) =>
      elemento.querySelector<HTMLElement>(`section[aria-label="${nombre}"]`),
    mover(cual: string, valor: number): void {
      const control = elemento.querySelector<HTMLInputElement>(`[data-foco="${cual}"]`)!;
      control.value = String(valor);
      control.dispatchEvent(new Event('input', { bubbles: true }));
    },
    pulsar(nombre: string): void {
      [...elemento.querySelectorAll<HTMLButtonElement>('button')]
        .find((b) => texto(b) === nombre)!
        .click();
    },
  };
}
beforeEach(() => document.body.replaceChildren());

describe('el petróleo y el gas en pantalla (tarea f47-t2)', () => {
  it('enseña lo que se gasta, a quién se compra y por dónde entra, sin que falte ningún texto', () => {
    for (const [pais, que] of [
      ['ESP', 'petroleo'],
      ['ESP', 'gas'],
      ['RUS', 'gas'],
      ['AND', 'gas'],
      ['ISL', 'petroleo'],
    ] as const) {
      const { elemento } = montar(nueva(pais), que);
      expect(texto(elemento), pais).not.toContain('juego.');
      expect(texto(elemento), pais).not.toMatch(/NaN|undefined|Infinity/);
      elemento.remove();
    }
    const { panel, elemento } = montar(nueva(), 'gas');
    const vendedores = [...elemento.querySelectorAll<HTMLElement>('[data-vendedor]')];
    expect(vendedores[0]!.dataset.vendedor).toBe('DZA');
    expect(vendedores.at(-1)!.dataset.vendedor).toBe('mercado');
    expect(texto(panel('Por dónde entra el gas'))).toContain('Barcos, en las plantas');
    // El petróleo llega en barco a cualquier parte: no tiene caminos que mirar.
    const otra = montar(nueva(), 'petroleo');
    expect(otra.panel('Por dónde entra el gas')).toBeNull();
  });

  it('comprar menos a un país enseña antes lo que cuesta y lo que falta, y después se aplica', () => {
    const partida = nueva();
    const { foco, mover, elemento, decidir } = montar(partida, 'gas');
    foco('vendedor-DZA').click();
    mover('contrato-parte', 10);
    const antes = de(partida).tesoreria;
    expect(texto(elemento)).toMatch(/Indemnización por romper el contrato/);
    expect(decidir).not.toHaveBeenCalled();
    foco('contrato-aplicar').click();
    expect(decidir).toHaveBeenCalledWith({
      tipo: 'energia',
      accion: { combustible: 'gas', cambio: { compra: { a: 'DZA', parte: 0.1 } } },
    });
    expect(de(partida).energia.combustibles.gas.compra).toMatchObject({ DZA: 0.1 });
    expect(de(partida).tesoreria).toBeLessThan(antes);
  });

  it('se puede buscar otro vendedor, y lo que llega de él se ve antes', () => {
    const partida = nueva();
    const [otro] = quienPuedeVender(partida.paises, 'ESP', 'petroleo').filter(
      (id) => !['RUS', 'SAU', 'IRN', 'LBY', 'MEX', 'NGA', 'IRQ', 'VEN'].includes(id),
    );
    expect(otro).toBeDefined();
    const hoy = comprasDe(partida, 'ESP', 'petroleo')!;
    const tras = comprasDe(partida, 'ESP', 'petroleo', { a: otro!, parte: 0.05 })!;
    expect(hoy.llega.some((l) => l.pais === otro)).toBe(false);
    expect(tras.llega.find((l) => l.pais === otro)!.barco).toBeGreaterThan(0);
    // (Sin tocar la partida.)
    expect(de(partida).energia.combustibles.petroleo.compra).toBeUndefined();
  });

  it('la reserva se llena pagando; venderla da dinero y lo dice antes', () => {
    const partida = nueva();
    const { mover, foco, elemento, pulsar } = montar(partida, 'petroleo');
    mover('reserva-dias', 120);
    expect(texto(elemento)).toContain('Coste de llenarla');
    foco('reserva-aplicar').click();
    expect(de(partida).energia.combustibles.petroleo.dias).toBe(120);
    pulsar('Venderla');
    expect(texto(elemento)).toContain('Se vende poco a poco');
    foco('reserva-aplicar').click();
    expect(de(partida).energia.combustibles.petroleo.uso).toBe('vender');
  });

  it('quien vende puede cortar el suministro a un país, y volver a vender', () => {
    const partida = nueva('RUS');
    const { elemento, foco } = montar(partida, 'gas');
    const cliente = elemento.querySelector<HTMLElement>('[data-cliente]')!.dataset.cliente!;
    foco(`cliente-${cliente}`).click();
    expect(de(partida).energia.combustibles.gas.corta?.[cliente]).toBe('2010-01-01');
    expect(texto(foco(`cliente-${cliente}`))).toBe('Volver a vender');
    foco(`cliente-${cliente}`).click();
    expect(de(partida).energia.combustibles.gas.corta?.[cliente]).toBeFalsy();
  });

  it('buscar yacimientos cuesta dinero, tarda dos años y puede no dar nada', () => {
    const buscar = (suerte: number) => {
      const partida = nueva('DZA');
      const { foco, elemento } = montar(partida, 'gas');
      const { tesoreria } = de(partida);
      const { reservas } = de(partida).energia.combustibles.gas;
      foco('yacimientos-buscar').click();
      expect(de(partida).tesoreria).toBeLessThan(tesoreria);
      expect(texto(elemento)).toContain('Se buscan nuevos yacimientos');
      expect(de(partida).energia.combustibles.gas.busca).toBe('2012-01-01');
      partida.fecha = '2012-01-02';
      const azar = {
        ...crearAzar(5),
        siguiente: () => 0.5,
        probabilidad: (p: number) => suerte < p,
      };
      combustiblesDelMundo(partida, partida.fecha, azar);
      const hecho = de(partida).historial!.find((h) => h.tipo === 'busquedaAcaba')!;
      return { cambia: de(partida).energia.combustibles.gas.reservas - reservas, hecho };
    };
    const bien = buscar(0.1);
    expect(bien.cambia).toBeGreaterThan(100);
    expect(titularDe(bien.hecho)).toMatch(/encuentra nuevos yacimientos de gas/);
    expect(sonidoDelHecho(bien.hecho)).toBe('yacimientoEncontrado');
    expect(JSON.stringify(cifrasDe(bien.hecho))).toMatch(/Encontrado/);
    const mal = buscar(0.99);
    expect(mal.cambia).toBeLessThanOrEqual(0);
    expect(titularDe(mal.hecho)).toMatch(/no encuentra gas/);
    expect(sonidoDelHecho(mal.hecho)).not.toBe('yacimientoEncontrado');
  });
});

describe('los recorridos en el mapa del mundo (tarea f47-t3)', () => {
  it('van del que vende al que compra; el que corta se ve en rojo', () => {
    const partida = nueva();
    const compras = trazosDeCombustible(partida, 'ESP');
    expect(compras.every((l) => l.a === 'ESP' && l.de !== 'ESP')).toBe(true);
    expect(compras.some((l) => l.que === 'gas' && l.de === 'DZA')).toBe(true);
    const ventas = trazosDeCombustible(partida, 'SAU');
    expect(ventas.length).toBeGreaterThan(3);
    expect(ventas.every((l) => l.de === 'SAU')).toBe(true);
    de(partida).energia.combustibles.gas.cortan = { DZA: '9999-01-01' };
    const mapa = {
      enlacesDePaises: () =>
        [
          [
            [0, 0],
            [100, 50],
          ] as const,
        ] as const,
    };
    const flujos = crearFlujosDeCombustible(mapa as never, partida, () => 'ESP');
    flujos.refrescar();
    expect(
      flujos.elemento.querySelectorAll('g[data-combustible="petroleo"]').length,
    ).toBeGreaterThan(3);
    const cortado = flujos.elemento.querySelectorAll('g[data-cortado]');
    expect(cortado).toHaveLength(1);
    expect(cortado[0]!.querySelector('.flujos__pasa')).toBeNull();
    expect(flujos.elemento.querySelector('path')!.getAttribute('d')).toMatch(/^M0 0Q/);
  });
  it('sin la capa no se dibuja nada', () => {
    const flujos = crearFlujosDeCombustible({ enlacesDePaises: () => [] }, nueva(), () => null);
    flujos.refrescar();
    expect(flujos.elemento.childElementCount).toBe(0);
  });
  it('la capa enseña lo que cada país compra fuera', () => {
    const partida = nueva();
    expect(datoVivo(partida, 'ESP', 'energiaComprada')).toBeGreaterThan(90);
    expect(datoVivo(partida, 'SAU', 'energiaComprada')).toBe(0);
    expect(datoVivo(partida, 'CHN', 'energiaComprada')).toBeLessThan(75);
  });
  it('hay un botón para verlos', () => {
    const { foco, verCombustibles } = montar(nueva(), 'gas');
    foco('ver-flujos').click();
    expect(verCombustibles).toHaveBeenCalledOnce();
  });
});
