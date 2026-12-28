// @vitest-environment happy-dom
/** Economía › Comercio › Rutas: la pestaña, las noticias y el aviso en el resumen (0.58.3). */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { HechoComercio } from '../src/sim/decidir-comercio';
import { anotar } from '../src/sim/decidir-contratos';
import { sumarDias, sumarMeses } from '../src/sim/efectos';
import { crearAzar } from '../src/sim/azar';
import { consejosDeComercio } from '../src/sim/consejos-comercio';
import { decidirGobierno, type AccionGobierno } from '../src/sim/gobierno';
import { crearPartida, type Partida } from '../src/sim/partida';
import { PASOS, type CausaDeCorte, type Paso } from '../src/sim/rutas';
import { cifrasDe, detalleDe, titularDe } from '../src/ui/hechos-vista';
import { elPaso, nombrePaso } from '../src/ui/nombres-rutas';
import { mirarPaso, vistaRutas } from '../src/ui/rutas-vista';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
let n = 0;
const nueva = (paisId = 'ESP'): Partida => ({
  ...crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: false, semilla: 5830 },
    conjunto.paises,
    gobiernos,
  ),
  id: `p-rutas-${n++}`,
});
const texto = (e: Element | null | undefined): string =>
  (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
const corta = (partida: Partida, paso: Paso, por: CausaDeCorte = 'accidente'): void => {
  partida.rutas!.cortes.push({
    ...{ paso, por, cuanto: 1 },
    desde: sumarMeses(partida.fecha, -1),
    hasta: sumarDias(partida.fecha, 80),
  });
};
function abrir(partida: Partida, verEnElMapa?: () => void) {
  const decidir = vi.fn((accion: AccionGobierno) => {
    decidirGobierno(partida, accion, crearAzar(3));
  });
  const { elemento } = vistaRutas({ partida, decidir, verEnElMapa } as unknown as Parameters<
    typeof vistaRutas
  >[0]);
  document.body.replaceChildren(elemento);
  const pulsar = (sel: string): void => {
    const e = elemento.querySelector<HTMLElement>(sel);
    if (!e) throw new Error(`Falta ${sel}`);
    e.click();
  };
  return { elemento, decidir, pulsar };
}
const SUELTO = /\bPIB\b|juego\.|\{\w+\}|undefined|NaN/;

describe('la pestaña «Rutas»', () => {
  beforeEach(() => document.body.replaceChildren());

  it('enseña los pasos del país, con lo que va por cada uno y cómo está', () => {
    const { elemento, pulsar } = abrir(nueva());
    const suez = elemento.querySelector('[data-paso="suez"]');
    expect(texto(suez)).toMatch(/Canal de Suez.*\d+\s%.*Abierto/);
    expect(texto(elemento.querySelector('[data-paso="mandeb"]'))).toContain('Peligroso');
    expect(elemento.querySelector('[data-parte="canal"]')).toBeNull();
    pulsar('[data-foco="paso-mandeb"]');
    expect(texto(elemento.querySelector('[data-paso="mandeb"]'))).toContain('piratas');
    expect(texto(elemento)).not.toMatch(SUELTO);
  });
  it('con un paso cortado se escoge seguir o rodear, y se puede ayudar', () => {
    const partida = nueva();
    corta(partida, 'suez');
    mirarPaso(partida, 'suez');
    const { elemento, decidir, pulsar } = abrir(partida);
    expect(texto(elemento.querySelector('[data-paso="suez"]'))).toContain('Cortado');
    pulsar('[data-foco="rumbo-seguir"]');
    expect(decidir).toHaveBeenLastCalledWith({
      tipo: 'rutas',
      accion: { rumbo: { paso: 'suez', va: 'seguir' } },
    });
    expect(elemento.querySelector('[data-foco="rumbo-seguir"]')!.getAttribute('aria-pressed')).toBe(
      'true',
    );
    pulsar('[data-foco="ayuda-suez"]');
    expect(texto(elemento)).toContain('Ya se ha enviado ayuda.');
    expect(texto(elemento)).not.toMatch(SUELTO);
  });
  it('los barcos de guerra se envían y se retiran', () => {
    const partida = nueva();
    mirarPaso(partida, 'mandeb');
    const { elemento, pulsar } = abrir(partida);
    pulsar('[data-foco="protege-mandeb"]');
    expect(partida.rutas!.protegen.mandeb).not.toContain('ESP');
    expect(texto(elemento.querySelector('[data-foco="protege-mandeb"]'))).toMatch(/Enviar/);
    pulsar('[data-foco="protege-mandeb"]');
    expect(partida.rutas!.protegen.mandeb).toContain('ESP');
  });
  it('quien tiene un canal decide el peaje y las obras', () => {
    const partida = nueva('EGY');
    const { elemento, pulsar } = abrir(partida);
    pulsar('[data-foco="peaje-1"]');
    expect(partida.rutas!.canales.suez.peaje).toBe(1);
    expect(elemento.querySelector<HTMLButtonElement>('[data-foco="peaje-2"]')!.disabled).toBe(true);
    pulsar('[data-foco="canal-obra"]');
    expect(partida.rutas!.canales.suez.obra).toBeDefined();
    expect(texto(elemento)).toContain('en obras');
    expect(texto(elemento)).not.toMatch(SUELTO);
  });
  it('se ven en el mapa si se puede', () => {
    const ver = vi.fn();
    abrir(nueva(), ver).pulsar('[data-foco="rutas-mapa"]');
    expect(ver).toHaveBeenCalledOnce();
  });
});

describe('los avisos', () => {
  it('cada paso y cada noticia tienen su texto', () => {
    const partida = nueva();
    const corte = { por: 'accidente', hasta: '2010-04-02', cuanto: 1 } as const;
    const hechos: [string, HechoComercio][] = PASOS.flatMap((paso): [string, HechoComercio][] => [
      ['rutaCorta', { paso, corte, parte: 0.1, con: 'EGY' }],
      ['rutaCorta', { paso, corte: { ...corte, por: 'sequia' }, parte: 0 }],
      ['rutaAbre', { paso, parte: 0.1 }],
      ['rutaPeligro', { paso, parte: 0.1, con: 'IRN' }],
      ['rutaPeligro', { paso, amenaza: true, parte: 0.1, con: 'IRN' }],
      ['rutaProtege', { paso, gana: true }],
      ['rutaProtege', { paso, gana: false }],
      ['rutaAyuda', { paso, con: 'EGY', corte }],
      ['canalPeaje', { paso, peaje: 1, antes: 0, ahora: 1 }],
      ['canalObra', { paso, fecha: '2014-01-01' }],
      ['canalAmplia', { paso, parte: 0.3 }],
    ]);
    for (const [tipo, datos] of hechos) {
      const h = anotar(partida, 'ESP', tipo as never, datos);
      const dice = [
        titularDe(h),
        detalleDe(h),
        ...cifrasDe(h).flatMap((x) => Object.values(x).map(String)),
      ].join(' ');
      expect(dice, tipo).not.toMatch(SUELTO);
      expect(titularDe(h), tipo).toContain(elPaso(datos.paso!));
    }
    for (const paso of PASOS) expect(nombrePaso(paso)).not.toMatch(SUELTO);
  });
  it('el resumen avisa del corte que más importa', () => {
    const partida = nueva();
    expect(consejosDeComercio(partida, 'ESP').some((x) => x.que === 'ruta')).toBe(false);
    corta(partida, 'suez');
    expect(consejosDeComercio(partida, 'ESP')).toContainEqual(
      expect.objectContaining({ que: 'ruta', paso: 'suez' }),
    );
  });
});
