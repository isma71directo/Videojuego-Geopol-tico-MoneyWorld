// @vitest-environment happy-dom
/** Política › Infraestructuras › Vivienda y su capa del mapa (Fase 49). */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar } from '../src/sim/azar';
import { decidirGobierno, type AccionGobierno } from '../src/sim/gobierno';
import { datoVivo } from '../src/sim/historial';
import type { InfraCompleta } from '../src/sim/infraestructuras';
import { crearPartida, type EstadoPais, type Partida } from '../src/sim/partida';
import type { ConVivienda } from '../src/sim/vivienda';
import { vistaVivienda } from '../src/ui/vivienda-vista';

const { paises } = JSON.parse(
  readFileSync('public/data/paises-2010.json', 'utf8'),
) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
let semilla = 490;
const nueva = (paisId = 'ESP'): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: semilla++ },
    paises,
    gobiernos,
  );
type Estado = EstadoPais & InfraCompleta & ConVivienda;
const de = (partida: Partida): Estado => partida.paises[partida.jugador.paisId] as Estado;
const texto = (e: Element | null | undefined): string =>
  (e?.textContent ?? '').replace(/\s+/g, ' ').trim();

const regiones = ['ESP-comunidad-de-madrid', 'ESP-region-de-murcia', 'ESP-galicia'];
function montar(partida: Partida, enElMinisterio = false) {
  const decidir = vi.fn((accion: AccionGobierno) => {
    decidirGobierno(partida, accion, crearAzar(3));
  });
  const verEnElMapa = vi.fn();
  const lugares = {
    lugares: {
      regiones: regiones.map((id) => ({ id, punto: [1, 1], camino: 'M0 0h1v1z' })),
      ciudades: [],
      vista: [0, 0, 10, 10],
    },
    pedir: () => Promise.reject(new Error('sin mapa')),
  };
  const { elemento } = vistaVivienda({
    partida,
    decidir,
    lugares: lugares as never,
    ...(enElMinisterio ? { enElMinisterio } : { verEnElMapa }),
  });
  document.body.replaceChildren(elemento);
  const pulsar = (nombre: string, dentro: ParentNode = elemento): void => {
    const b = [...dentro.querySelectorAll<HTMLButtonElement>('button')].find(
      (x) => texto(x) === nombre,
    );
    expect(b, nombre).toBeDefined();
    b!.click();
  };
  return { elemento, decidir, verEnElMapa, pulsar };
}
const MADRID = 'ESP-comunidad-de-madrid';
beforeEach(() => document.body.replaceChildren());

describe('la pantalla «Vivienda» (tarea f49-t4)', () => {
  it('enseña las tres partes en países muy distintos, sin que falte ningún texto', () => {
    for (const id of ['ESP', 'USA', 'CHN', 'PRK', 'LUX', 'TCD', 'CUB']) {
      const { elemento, pulsar } = montar(nueva(id));
      for (const parte of ['Por regiones', 'Alquiler y permisos', 'Personas sin hogar']) {
        pulsar(parte);
        expect(texto(elemento), `${id} ${parte}`).not.toMatch(/juego\.|NaN|undefined|Infinity/);
      }
    }
  });

  it('se encarga vivienda pública en una región y se ve en cuánto queda el alquiler', () => {
    const partida = nueva();
    const { elemento, decidir, pulsar } = montar(partida);
    elemento.querySelector<HTMLElement>(`[data-foco="abre-${MADRID}"]`)!.click();
    const pedido = elemento.querySelector('.obras__pedido');
    expect(texto(pedido)).toContain('Alquiler previsto en la región');
    expect(texto(pedido)).not.toMatch(/juego\.|NaN/);
    pedido!.querySelector<HTMLElement>('.boton--principal')!.click();
    expect(decidir).toHaveBeenCalledTimes(1);
    expect(
      de(partida).infraestructuras.obras.some((o) => o.tipo === 'viviendas' && o.region === MADRID),
    ).toBe(true);
    expect(elemento.querySelector('.obras__pedido')).toBeNull();
    // Y al cerrar la región deja de verse su detalle.
    pulsar('Cerrar');
    expect(elemento.querySelector('.infra__detalle')).toBeNull();
  });

  it('el mapa pequeño enseña el alquiler, su cambio o lo que falta, y al pulsar se elige la región', () => {
    const { elemento, pulsar } = montar(nueva());
    const marco = (): HTMLElement => elemento.querySelector<HTMLElement>('.regiones__marco')!;
    for (const [ver, leyenda] of [
      ['Alquiler', 'Más caro'],
      ['Cambio desde 2010', 'Sube más'],
      ['Viviendas que faltan', 'Sobran'],
    ] as const) {
      pulsar(ver);
      expect(texto(marco()), ver).toContain(leyenda);
      expect(texto(marco()), ver).not.toContain('juego.');
    }
    const color = (id: string): string =>
      marco().querySelector<SVGElement>(`[data-lugar="${id}"]`)!.style.fill;
    expect(color(MADRID)).not.toBe(color('ESP-region-de-murcia'));
    marco()
      .querySelector(`[data-lugar="${MADRID}"]`)!
      .dispatchEvent(new Event('click', { bubbles: true }));
    expect(elemento.querySelector(`[data-region="${MADRID}"][data-elegida]`)).not.toBeNull();
  });

  it('vender da dinero y deja menos vivienda pública', () => {
    const partida = nueva();
    const { elemento, decidir, pulsar } = montar(partida);
    elemento.querySelector<HTMLElement>(`[data-foco="abre-${MADRID}"]`)!.click();
    const { tesoreria } = de(partida);
    const antes = texto(elemento.querySelector(`[data-region="${MADRID}"]`));
    pulsar('Vender');
    expect(texto(elemento.querySelector('.obras__pedido'))).toContain('Ingreso del Estado');
    elemento.querySelector<HTMLElement>('[data-foco="vivienda-vender"]')!.click();
    expect(decidir.mock.lastCall![0]).toMatchObject({ tipo: 'vivienda' });
    expect(de(partida).tesoreria).toBeGreaterThan(tesoreria);
    expect(texto(elemento.querySelector(`[data-region="${MADRID}"]`))).not.toBe(antes);
  });

  it('las normas se prueban antes: se ve lo que cambiarían, y se aplican o se deshacen', () => {
    const partida = nueva();
    const { elemento, decidir, pulsar } = montar(partida);
    pulsar('Alquiler y permisos');
    const norma = (k: string): HTMLElement =>
      elemento.querySelector<HTMLElement>(`[data-norma="${k}"]`)!;
    pulsar('Estricto', norma('limite'));
    expect(texto(norma('limite'))).toContain('muchas viviendas dejan de alquilarse');
    expect(texto(elemento)).toContain('Previsión con los cambios');
    expect(decidir).not.toHaveBeenCalled();
    pulsar('Deshacer los cambios');
    expect(texto(elemento)).toContain('Previsión si todo sigue igual');
    pulsar('Limitados', norma('turismo'));
    pulsar('Aplicar');
    expect(decidir).toHaveBeenCalledWith({
      tipo: 'vivienda',
      accion: { cambio: { turismo: 2 } },
    });
    expect(de(partida).vivienda.turismo).toBe(2);
  });

  it('las personas sin hogar: tres maneras de atenderlas, cada una con su coste', () => {
    const partida = nueva();
    const { elemento, decidir, pulsar } = montar(partida);
    pulsar('Personas sin hogar');
    const hoy = de(partida).vivienda.techo;
    expect(elemento.querySelectorAll('[data-techo]')).toHaveLength(3);
    expect(elemento.querySelector(`[data-techo="${hoy}"][data-elegida]`)).not.toBeNull();
    elemento.querySelector<HTMLElement>('[data-foco="techo-vivienda"]')!.click();
    expect(decidir).toHaveBeenCalledTimes(1);
    expect(de(partida).vivienda.techo).toBe('vivienda');
  });

  it('se va al mapa y al ministerio; desde el ministerio, no hace falta', () => {
    const partida = nueva();
    const { elemento, verEnElMapa } = montar(partida);
    elemento.querySelector<HTMLElement>('[data-foco="vivienda-mapa"]')!.click();
    expect(verEnElMapa).toHaveBeenCalledTimes(1);
    expect(elemento.querySelector('[data-ir$="/infraestructuras"]')).not.toBeNull();
    expect(montar(partida, true).elemento.querySelector('[data-ir]')).toBeNull();
    const dato = datoVivo(partida, 'ESP', 'pesoDelAlquiler');
    expect(dato).toBeGreaterThan(10);
    expect(dato).toBeLessThan(60);
  });
});
