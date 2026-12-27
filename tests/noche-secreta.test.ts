// @vitest-environment happy-dom
/** Lo que se ve y se oye de los servicios secretos: las noches y la carpeta de un país (Fase 60, tarea f60-t4). */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { escenaNoche, LUGARES_NOCHE } from '../src/av/escena-noche';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { Acontecimiento } from '../src/sim/acontecimientos';
import type { HechoSecretos } from '../src/sim/decidir-secretos';
import { OPERACIONES } from '../src/sim/operaciones-secretas';
import { crearPartida } from '../src/sim/partida';
import { QUE_SE_SABE } from '../src/sim/secretos';
import { cerrarVentanas } from '../src/ui/componentes/ventana';
import { abrirInforme, carpetaDe } from '../src/ui/informe-secreto';
import { escenaSecreta, LUGAR_OPERACION } from '../src/ui/momento-secreto';

const lista = (JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises)
  .paises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
const partida = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 64 },
  lista,
  gobiernos,
);
const hecho = (tipo: string, secretos: HechoSecretos): Acontecimiento =>
  ({ id: 'h1', tipo, pais: 'ESP', fecha: '2010-03-01', secretos }) as unknown as Acontecimiento;
const banderas = (escena: Element): string[] =>
  [...escena.querySelectorAll('image')].map((x) => x.getAttribute('href')!);
afterEach(() => {
  cerrarVentanas();
  document.body.replaceChildren();
});

describe('las noches', () => {
  it.each(LUGARES_NOCHE)('«%s» se dibuja, con la bandera de donde pasa', (lugar) => {
    for (const descubierta of [false, true]) {
      const escena = escenaNoche({ lugar, en: 'FRA', con: 'RUS', descubierta });
      expect(escena.dataset.lugar).toBe(lugar);
      expect(banderas(escena)).toContain('./av/banderas/FRA.svg');
      expect(escena.outerHTML).not.toMatch(/NaN|undefined/);
      expect(escena.getAttribute('aria-hidden')).toBe('true');
      expect(!!escena.querySelector('.escena-noche__sirena-roja')).toBe(
        descubierta && lugar !== 'pantallas',
      );
    }
    expect(banderas(escenaNoche({ lugar: 'puente', en: 'FRA', con: 'RUS' }))).toHaveLength(2);
  });
  it('un sabotaje que sale bien deja la ciudad sin luz; si falla, no', () => {
    const luces = (falla: boolean) =>
      escenaNoche({ lugar: 'torres', en: 'FRA', falla })
        .querySelector('.escena-noche__luces-ciudad')!
        .getAttribute('d')!.length;
    expect(luces(false)).toBe(0);
    expect(luces(true)).toBeGreaterThan(100);
  });
  it('cada operación tiene su lugar y cada noticia, su dibujo', () => {
    for (const operacion of OPERACIONES) {
      const escena = escenaSecreta(
        hecho('operacionHecha', { con: 'MAR', operacion, salio: true }),
      )!;
      expect(escena.dataset.lugar).toBe(LUGAR_OPERACION[operacion]);
      expect(escena.dataset.descubierta).toBe('false');
      expect(banderas(escena)).toEqual(['./av/banderas/MAR.svg']);
      const pillada = escenaSecreta(hecho('operacionDescubierta', { con: 'MAR', operacion }))!;
      expect(pillada.dataset.descubierta).toBe('true');
    }
    // Los ataques pasan en el propio país; el cambio de presos, en un puente.
    const ataque = escenaSecreta(hecho('ataqueSecreto', { operacion: 'sabotear' }))!;
    expect(banderas(ataque)).toEqual(['./av/banderas/ESP.svg']);
    const canje = escenaSecreta(hecho('presosVuelven', { con: 'RUS', que: 'canje' }))!;
    expect(banderas(canje)).toEqual(['./av/banderas/RUS.svg', './av/banderas/ESP.svg']);
    expect(escenaSecreta(hecho('redSalida', { con: 'RUS', salida: 'expulsar' }))).toBeNull();
    expect(escenaSecreta({ ...hecho('sismo', {}), secretos: undefined } as never)).toBeNull();
  });
});

describe('la carpeta de un país', () => {
  const con = (contactos: number) => {
    const otra = structuredClone(partida);
    const suyo = otra.paises.ESP!.secretos!;
    suyo.redes = { RUS: { agentes: 4, contactos, desde: '2010-01-01' } };
    return otra;
  };
  it('lo que no se sabe sale tachado; con más contactos, se lee', () => {
    const sabe = (contactos: number): string[] =>
      [
        ...carpetaDe(con(contactos), 'ESP', 'RUS').querySelectorAll<HTMLElement>(
          '[data-sabe=true]',
        ),
      ].map((x) => x.dataset.que!);
    expect(sabe(0)).toEqual([]);
    expect(sabe(100)).toEqual([...QUE_SE_SABE]);
    expect(sabe(40).length).toBeGreaterThan(0);
    expect(sabe(40).length).toBeLessThan(QUE_SE_SABE.length);
    const nada = carpetaDe(con(0), 'ESP', 'RUS');
    expect(nada.querySelectorAll('.expediente__tachado')).toHaveLength(QUE_SE_SABE.length);
    expect(nada.textContent).not.toMatch(/\{|juego\.|PIB|undefined/);
  });
  it('desde la ventana se va a preparar una operación', () => {
    const operar = vi.fn();
    abrirInforme(con(60), 'ESP', 'RUS', { operar });
    abrirInforme(con(60), 'ESP', 'RUS', { operar });
    expect(document.querySelectorAll('.expediente')).toHaveLength(1);
    const botones = document.querySelectorAll<HTMLElement>('.expediente__marco .boton');
    expect(botones).toHaveLength(1);
    botones[0]!.click();
    expect(operar).toHaveBeenCalledOnce();
    expect(document.querySelector('.expediente')).toBeNull();
  });
});
