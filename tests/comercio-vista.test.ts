// @vitest-environment happy-dom
/** Economía › Comercio (Fase 56): las dos pestañas, las noticias, la agenda, la ficha y las líneas del mapa. */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import textos from '../src/i18n/es.json';
import { crearAzar } from '../src/sim/azar';
import type { ConComercio } from '../src/sim/comercio';
import { sistemaComercio } from '../src/sim/decidir-comercio';
import { sumarMeses } from '../src/sim/efectos';
import { decidirGobierno, type AccionGobierno } from '../src/sim/gobierno';
import { crearPartida, type Partida } from '../src/sim/partida';
import {
  crearFlujosDeComercio,
  leyendaDeComercio,
  parteDelComercio,
  trazosDeComercio,
} from '../src/ui/comercio-mapa';
import {
  comercioDeLaFicha,
  mirarComercio,
  vistaMercados,
  vistaSocios,
} from '../src/ui/comercio-vista';
import { vistaResumenComercio } from '../src/ui/comercio-resumen-vista';
import { entradasDe } from '../src/ui/entradas-agenda';
import { cifrasDe, titularDe } from '../src/ui/hechos-vista';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
const deEsp = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 5690 },
  conjunto.paises,
  gobiernos,
);
let n = 0;
const nueva = (paisId = 'ESP'): Partida => {
  const partida = structuredClone(deEsp);
  partida.id = `p-vista-${n++}`;
  partida.jugador.paisId = paisId;
  return partida;
};
const de = (partida: Partida, id = partida.jugador.paisId): ConComercio =>
  partida.paises[id] as ConComercio;
const texto = (e: Element | null | undefined): string =>
  (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
const pasar = (partida: Partida, meses: number, dado = 0.01): void => {
  const azar = { ...crearAzar(2), siguiente: () => dado, probabilidad: () => false };
  for (let i = 0; i < meses; i++) {
    partida.fecha = sumarMeses(partida.fecha, 1);
    sistemaComercio([{ ritmo: 'mensual', fecha: partida.fecha } as never], partida, azar);
  }
};
function abrir(partida: Partida, que: 'socios' | 'mercados' = 'socios') {
  const decidir = vi.fn((accion: AccionGobierno) => {
    decidirGobierno(partida, accion, crearAzar(3));
  });
  const verEnElMapa = vi.fn();
  const irAMercados = vi.fn();
  const vista = (que === 'socios' ? vistaSocios : vistaMercados)({
    partida,
    decidir,
    verEnElMapa,
    irAMercados,
  } as unknown as Parameters<typeof vistaSocios>[0]);
  const { elemento } = vista;
  document.body.replaceChildren(elemento);
  const ver = (sel: string): HTMLElement => {
    const e = elemento.querySelector<HTMLElement>(sel);
    if (!e) throw new Error(`Falta ${sel}`);
    return e;
  };
  return {
    elemento,
    decidir,
    verEnElMapa,
    irAMercados,
    ver,
    parte: (p: string) => elemento.querySelector<HTMLElement>(`[data-parte="${p}"]`),
    pulsar: (foco: string) => ver(`[data-foco="${foco}"]`).click(),
    elegir: (foco: string, valor: string) => {
      const lista = ver(`[data-foco="${foco}"]`) as HTMLSelectElement;
      lista.value = valor;
      lista.dispatchEvent(new Event('change', { bubbles: true }));
    },
  };
}
beforeEach(() => document.body.replaceChildren());

describe('La pestaña Socios', () => {
  it('ordena a los socios por lo que se les vende, por lo que se les compra o por la diferencia', () => {
    const { elemento, pulsar } = abrir(nueva());
    const paises = (): string[] =>
      [...elemento.querySelectorAll<HTMLElement>('tr[data-pais]')].map((f) => f.dataset.pais!);
    expect(paises().slice(0, 3)).toEqual(['FRA', 'DEU', 'PRT']);
    expect(paises()).toHaveLength(10);
    pulsar('orden-compra');
    expect(paises().slice(0, 2)).toEqual(['FRA', 'DEU']);
    expect(paises()).toContain('CHN');
    pulsar('orden-saldo');
    expect(texto(elemento.querySelector('thead'))).toContain('Diferencia');
    pulsar('socios-mas');
    expect(paises().length).toBeGreaterThan(20);
  });
  it('de un país se ve qué se le vende, qué se le compra y por qué cambia', () => {
    const partida = nueva();
    de(partida).comercio.lazos = { FRA: 0.1 };
    const { parte, pulsar, irAMercados, verEnElMapa } = abrir(partida);
    expect(parte('detalle')).toBeNull();
    pulsar('socio-FRA');
    const detalle = parte('detalle')!;
    expect(detalle.dataset.pais).toBe('FRA');
    expect(detalle.querySelectorAll('ul[data-que="vende"] > li')).toHaveLength(7);
    expect(texto(detalle.querySelector('[data-motivo="lazos"]'))).toMatch(/\+10,5\s%/);
    pulsar('mapa-FRA');
    expect(verEnElMapa).toHaveBeenCalledWith('FRA');
    pulsar('detalle-mision');
    expect(irAMercados).toHaveBeenCalled();
    const mercados = abrir(partida, 'mercados');
    expect(mercados.ver('[data-foco="mision-pais"] option[selected]').getAttribute('value')).toBe(
      'FRA',
    );
  });
  it('avisa cuando casi todo va a un solo país', () => {
    const { ver } = abrir(nueva('MEX'));
    const aviso = ver('.comercio__depende');
    expect(aviso.dataset.tono).toBe('mal');
    expect(texto(aviso)).toContain('USA');
    expect(abrir(nueva()).ver('.comercio__depende').dataset.tono).toBeUndefined();
  });
  it('enseña lo que se vende y se compra con los años', () => {
    const partida = nueva();
    const evolucion = () =>
      vistaResumenComercio({ partida, decidir: vi.fn() } as never).elemento.querySelector(
        '[data-parte="evolucion"]',
      );
    expect(evolucion()).toBeNull();
    pasar(partida, 12);
    expect(evolucion()!.querySelector('svg')).not.toBeNull();
  });
  it('no usa la palabra «PIB» ni deja textos sin escribir, en países muy distintos', () => {
    for (const id of ['ESP', 'USA', 'TCD', 'LUX', 'PRK']) {
      const partida = nueva(id);
      for (const que of ['socios', 'mercados'] as const) {
        const { elemento } = abrir(partida, que);
        elemento.querySelector<HTMLElement>('.comercio__socio')?.click();
        expect(texto(elemento), `${id} ${que}`).not.toMatch(/PIB|juego\.|NaN|undefined|Infinity/);
      }
    }
    expect(JSON.stringify(textos.juego.comercio)).not.toContain('PIB');
  });
});

describe('La pestaña Abrir mercados', () => {
  it('propone sectores y países; al enviar la misión, se cobra y se ve cómo avanza', () => {
    const partida = nueva();
    const { ver, parte, pulsar, elegir, elemento, decidir } = abrir(partida, 'mercados');
    expect(elemento.querySelectorAll('[data-foco^="destino-"]').length).toBeGreaterThan(3);
    elegir('mision-sector', 'maquinaria');
    elegir('mision-pais', 'POL');
    expect(texto(parte('mision'))).toMatch(/Bien: \d+\s%/);
    expect(elemento.querySelectorAll('[data-razon]').length).toBeGreaterThan(2);
    const antes = de(partida).tesoreria;
    pulsar('mision-enviar');
    expect(decidir).toHaveBeenCalledWith({
      tipo: 'comercio',
      accion: { mision: { con: 'POL', rama: 'maquinaria' } },
    });
    expect(de(partida).tesoreria).toBeLessThan(antes);
    expect(ver('.comercio__marcha').dataset.pais).toBe('POL');
    expect(elemento.querySelector('[data-foco="mision-enviar"]')).toBeNull();
    expect(texto(parte('mision'))).toContain('Ya hay una misión en ese país');
    // En la agenda sale el día en que acaba.
    const { hasta } = de(partida).comercio.misiones![0]!;
    const entrada = entradasDe(partida).find((e) => e.ir === 'politicaComercial/mercados')!;
    expect(entrada.desde).toBe(hasta);
    expect(entrada.texto).toContain('POL');
  });
  it('compara los tres seguros y deja poner uno', () => {
    const partida = nueva();
    const { parte, pulsar, elemento } = abrir(partida, 'mercados');
    expect(parte('seguro')!.querySelectorAll('[data-nivel]')).toHaveLength(3);
    pulsar('seguro-2');
    expect(de(partida).comercio.seguro).toBe(2);
    expect(elemento.querySelector('[data-nivel="2"]')!.hasAttribute('data-elegida')).toBe(true);
    const quitar = elemento.querySelector<HTMLButtonElement>('[data-foco="seguro-0"]')!;
    expect(quitar.disabled).toBe(true);
    expect(texto(parte('seguro'))).toContain('Se puede cambiar desde');
  });
});

describe('Las noticias y la ficha', () => {
  it('cuentan la misión, el éxito, el fracaso y al cliente que compra menos', () => {
    const partida = nueva();
    const manda = (con: string) =>
      decidirGobierno(
        partida,
        { tipo: 'comercio', accion: { mision: { con, rama: 'maquinaria' } } },
        crearAzar(3),
      );
    manda('POL');
    pasar(partida, 12);
    manda('USA');
    de(partida, 'FRA').economia.demanda.importaciones *= 0.8;
    pasar(partida, 12, 0.99);
    const suyas = de(partida).historial!.filter((h) => h.comercio);
    expect(suyas.map((h) => h.tipo)).toEqual(
      expect.arrayContaining(['misionComercial', 'misionLogra', 'misionFalla', 'clienteCae']),
    );
    for (const hecho of suyas) {
      expect(titularDe(hecho), hecho.tipo).not.toMatch(/juego\.|undefined|\{/);
      for (const c of cifrasDe(hecho)) expect(c.valor).not.toMatch(/NaN|undefined/);
    }
    const logra = suyas.find((h) => h.tipo === 'misionLogra')!;
    expect(titularDe(logra)).toContain('POL');
    expect(cifrasDe(logra).some((c) => c.tono === 'bien')).toBe(true);
  });
  it('la ficha de otro país enseña lo que se comercia con él; la del propio, sus clientes', () => {
    const partida = nueva();
    const abrirla = vi.fn();
    const [titulo, datos, ver] = comercioDeLaFicha(partida, 'DEU', abrirla);
    expect(texto(titulo)).toContain('ESP');
    expect(datos!.querySelectorAll('dd')).toHaveLength(2);
    ver!.click();
    expect(abrirla).toHaveBeenCalledWith('DEU');
    expect(comercioDeLaFicha(partida, 'ESP', abrirla)[1]!.querySelectorAll('dd')).toHaveLength(3);
    mirarComercio(partida, { socio: 'DEU' });
    expect(abrir(partida).parte('detalle')!.dataset.pais).toBe('DEU');
  });
});

describe('Las líneas del mapa', () => {
  const mapa = {
    enlacesDePaises: (_: string, a: string) =>
      a === 'USA'
        ? []
        : [
            [
              [0, 0],
              [100, 50],
            ] as const,
          ],
    caminoEnPantalla: (sitios: readonly (readonly [number, number])[]) =>
      sitios.map(([x, y]) => [5 * x, -5 * y]),
  } as unknown as Parameters<typeof crearFlujosDeComercio>[0];
  it('unen al país con sus mayores clientes y proveedores; más gruesas, cuanto más dinero', () => {
    const partida = nueva();
    const trazos = trazosDeComercio(partida, 'ESP');
    expect(trazos.filter((x) => x.que === 'vende')[0]).toMatchObject({ de: 'ESP', a: 'FRA' });
    expect(trazos.filter((x) => x.que === 'compra').every((x) => x.a === 'ESP')).toBe(true);
    let pais: string | null = null;
    const flujos = crearFlujosDeComercio(mapa, partida, () => pais);
    flujos.refrescar();
    expect(flujos.elemento.childElementCount).toBe(0);
    pais = 'ESP';
    flujos.refrescar();
    const grupos = [...flujos.elemento.children];
    expect(grupos).toHaveLength(trazos.length);
    const ancho = (e: Element): number => Number(e.firstElementChild!.getAttribute('stroke-width'));
    expect(Math.max(...grupos.map(ancho))).toBeCloseTo(6, 0);
    // (Con los vecinos, por tierra; con los de lejos, por mar y con barcos.)
    const porMar = grupos.filter((g) => g.hasAttribute('data-mar'));
    expect(porMar.length).toBeGreaterThan(0);
    expect(porMar.length).toBeLessThan(grupos.length);
    const barcos = flujos.elemento.querySelectorAll('.comercio-mapa__barco');
    expect(barcos.length).toBeGreaterThan(0);
    expect(barcos.length).toBeLessThanOrEqual(12);
    expect(flujos.elemento.querySelector('[data-espera]')).toBeNull();
    // Con Suez cerrado y sin dar el rodeo, los barcos de China esperan delante.
    partida.rutas!.cortes.push({
      ...{ paso: 'suez', por: 'accidente', cuanto: 1 },
      desde: '2009-12-20',
      hasta: '2010-03-01',
    });
    partida.paises.ESP!.comercio!.rutas = { rumbo: { suez: 'seguir' } };
    flujos.refrescar();
    expect(flujos.elemento.querySelector('[data-espera]')).not.toBeNull();
    partida.paises.ESP!.comercio!.rutas = { rumbo: { suez: 'rodeo' } };
    flujos.refrescar();
    expect(flujos.elemento.querySelector('[data-espera]')).toBeNull();
    pais = null;
    flujos.refrescar();
    expect(flujos.elemento.childElementCount).toBe(0);
  });
  it('la capa da a cada país lo que pesa en el comercio del que se mira', () => {
    const partida = nueva();
    expect(parteDelComercio(partida, 'ESP', 'FRA')).toBeGreaterThan(10);
    expect(parteDelComercio(partida, 'ESP', 'ESP')).toBeNull();
    expect(parteDelComercio(partida, 'MEX', 'USA')).toBeGreaterThan(50);
    expect(parteDelComercio(partida, 'ESP', 'TUV')).toBeLessThan(0.2);
    expect(leyendaDeComercio('ESP').children).toHaveLength(2);
  });
});
