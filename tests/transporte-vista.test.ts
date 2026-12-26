// @vitest-environment happy-dom
/** Política › Infraestructuras: la cola de obras, sus problemas y la situación de todas (Fase 43). */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar } from '../src/sim/azar';
import type { EstadoInfra } from '../src/sim/decidir-infraestructuras';
import { decidirGobierno, type AccionGobierno } from '../src/sim/gobierno';
import { crearPartida, type Partida } from '../src/sim/partida';
import type { Acontecimiento } from '../src/sim/acontecimientos';
import { cifrasDe, iconoDe, lineasDe, titularDe } from '../src/ui/hechos-vista';
import { crearRedes, trazosDe } from '../src/ui/redes-mapa';
import { vistaTransporte } from '../src/ui/transporte-vista';
import { maquetaObra } from '../src/av/maqueta-obra';
import { TIPOS_INFRA } from '../src/sim/infraestructuras';

const { paises } = JSON.parse(
  readFileSync('public/data/paises-2010.json', 'utf8'),
) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
let semilla = 71;
const nueva = (paisId = 'ESP'): Partida => {
  const partida = crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: semilla++ },
    paises,
    gobiernos,
  );
  return partida;
};
const texto = (e: Element | null | undefined): string =>
  (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
const de = (partida: Partida): EstadoInfra => partida.paises[partida.jugador.paisId] as EstadoInfra;
const decidirEn = (partida: Partida) =>
  vi.fn((accion: AccionGobierno) => {
    decidirGobierno(partida, accion, crearAzar(3));
  });

function montar(partida: Partida) {
  const lugares = { lugares: null, pedir: () => Promise.reject(new Error('sin mapa')) };
  const { elemento } = vistaTransporte({
    partida,
    decidir: decidirEn(partida),
    lugares: lugares as never,
  });
  document.body.append(elemento);
  const boton = (foco: string) =>
    elemento.querySelector<HTMLButtonElement>(`[data-foco="${foco}"]`);
  return {
    elemento,
    boton,
    region(id: string): void {
      const lista = elemento.querySelector<HTMLSelectElement>('select')!;
      lista.value = id;
      lista.dispatchEvent(new Event('change'));
    },
    pulsar(nombre: string): void {
      [...elemento.querySelectorAll<HTMLButtonElement>('button')]
        .find((b) => texto(b).startsWith(nombre))!
        .click();
    },
  };
}
const VAL = 'ESP-comunidad-valenciana';

describe('Política › Infraestructuras › Transporte', () => {
  beforeEach(() => document.body.replaceChildren());

  it('enseña los enlaces de una región con sus vecinas, y lo que está en obras', () => {
    const { elemento, region, boton } = montar(nueva());
    expect(texto(elemento)).toMatch(/Conexión media de las regiones\s*7\d/);
    region(VAL);
    expect(texto(elemento.querySelector('.infra__elegida'))).toContain('Comunidad Valenciana');
    const celda = (tipo: string, con: string): string => texto(boton(`enlace-${tipo}-ESP-${con}`));
    expect(celda('autopistas', 'cataluna')).toBe('En servicio');
    expect(celda('altaVelocidad', 'cataluna')).toBe('Construir');
    expect(celda('altaVelocidad', 'castilla-la-mancha')).toBe('En obras');
    boton('enlace-altaVelocidad-ESP-castilla-la-mancha')!.click();
    expect(texto(elemento.querySelector('.obras__obra h4'))).toContain('Alta velocidad');
    expect(texto(elemento)).not.toContain('juego.');
  });

  it('pide un enlace que paga el Estado o una empresa con peajes', () => {
    const partida = nueva();
    const { elemento, region, boton, pulsar } = montar(partida);
    region(VAL);
    boton('enlace-altaVelocidad-ESP-cataluna')!.click();
    expect(texto(elemento)).toMatch(/Coste\s*[\d.,]+ .*\$/);
    expect(texto(elemento)).toMatch(/Uso previsto\s*\d+ %/);
    expect(texto(elemento)).toMatch(/Conexión de .*\d+ → \d+/);
    pulsar('Una empresa, con peajes');
    expect(texto(elemento)).toContain('Lo paga la empresa');
    boton('enlace-empezar')!.click();
    expect(de(partida).infraestructuras.obras.at(-1)).toMatchObject({
      tipo: 'altaVelocidad',
      region: VAL,
      hasta: 'ESP-cataluna',
      paga: 'empresa',
    });
    expect(texto(boton('enlace-altaVelocidad-ESP-cataluna'))).toBe('En obras');
    expect(texto(elemento)).not.toContain('juego.');
  });

  it('se cierra un enlace, y se amplía el metro o un puerto desde la misma región', () => {
    const partida = nueva();
    const { elemento, region, boton } = montar(partida);
    region('ESP-comunidad-de-madrid');
    // (Madrid no tiene mar.)
    expect(elemento.querySelector('[data-parte="puertos"]')).toBeNull();
    boton('enlace-trenes-ESP-castilla-y-leon')!.click();
    boton('enlace-cerrar')!.click();
    expect(texto(boton('enlace-trenes-ESP-castilla-y-leon'))).toBe('Construir');
    elemento.querySelector<HTMLButtonElement>('[data-parte="metro"]')!.click();
    elemento.querySelector<HTMLButtonElement>('[data-parte="construir"]')!.click();
    expect(texto(elemento)).toMatch(/1 línea de metro/);
    expect(texto(elemento)).toMatch(/Conexión\s*\d+/);
    boton('obra-empezar')!.click();
    expect(de(partida).infraestructuras.obras.at(-1)).toMatchObject({ tipo: 'metro' });
    expect(texto(elemento)).not.toContain('juego.');
  });

  it('una empresa en crisis se rescata o se deja cerrar', () => {
    const partida = nueva();
    const { infraestructuras: i } = de(partida);
    i.obras = [];
    i.enlaces = [{ a: VAL, b: 'ESP-cataluna', tipo: 'altaVelocidad', peaje: true }];
    i.concesiones = [
      {
        id: 'o9',
        tipo: 'altaVelocidad',
        region: VAL,
        hasta: 'ESP-cataluna',
        plazas: 365,
        coste: 7e9,
        desde: '2006-01-01',
        acaba: '2031-01-01',
        usan: 0.2,
        van: i.usan.altaVelocidad,
        crisis: '2010-01-01',
      },
    ];
    const { elemento, boton } = montar(partida);
    expect(texto(elemento)).toMatch(/Sin decisión, cierra en may(\.|o)? 2010/);
    expect(texto(elemento)).not.toContain('juego.');
    boton('empresa-o9-rescatar')!.click();
    expect(i.concesiones).toBeUndefined();
    expect(i.enlaces[0]!.peaje).toBeUndefined();
  });
});

describe('los hechos y la red dibujada', () => {
  it('cada hecho de los peajes tiene icono, titular y texto', () => {
    for (const tipo of [
      'empresaQuiebra',
      'peajesDecididos',
      'peajesFin',
      'obraNueva',
      'inauguracion',
    ]) {
      const h = {
        id: 'h1',
        fecha: '2014-01-01',
        pais: 'ESP',
        tipo,
        popularidad: 1,
        coste: 5e7,
        infraestructuras: {
          que: 'altaVelocidad',
          region: VAL,
          hasta: 'ESP-cataluna',
          clase: 'construir',
          edificios: 1,
          plazas: 365,
          decision: 'rescatar',
        },
      } as unknown as Acontecimiento;
      const todo = [titularDe(h), ...lineasDe(h), JSON.stringify(cifrasDe(h))].join(' ');
      expect(todo, tipo).not.toMatch(/juego\.|\{\w+\}|undefined/);
      expect(titularDe(h), tipo).toContain('Alta velocidad Comunidad Valenciana – Cataluña');
      expect(iconoDe(h.tipo), tipo).toBeTruthy();
    }
  });

  it('dibuja lo hecho, los peajes y las obras', () => {
    const partida = nueva();
    const esp = de(partida);
    const trazos = trazosDe(esp);
    const n = (como: string): number =>
      trazos.filter((x) => x.tipo === 'altaVelocidad' && x.como === como).length;
    expect(n('hecho')).toBeGreaterThan(3);
    expect(n('obras')).toBe(2);
    const enlacesDeNudos = vi.fn(() => [
      [
        [0, 0],
        [10, 10],
      ],
    ]);
    // (Sin el país o con otra capa no se ve nada.)
    const red = crearRedes({ enlacesDeNudos } as never, partida, () => null);
    red.refrescar();
    expect(red.elemento.childNodes).toHaveLength(0);
  });

  it('cada tipo tiene su maqueta, en obras y terminada', () => {
    for (const tipo of TIPOS_INFRA) {
      for (const momento of ['obras', 'terminada'] as const) {
        const m = maquetaObra(tipo, 0.6, momento);
        expect(m.outerHTML, tipo).not.toContain('NaN');
        expect(m.querySelectorAll('path').length, tipo).toBeGreaterThan(6);
      }
    }
  });
});
