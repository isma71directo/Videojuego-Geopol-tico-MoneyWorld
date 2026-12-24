// @vitest-environment happy-dom
/** La ventana de una reunión: la conversación, la mesa y cómo acaba (tarea f34-t2). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import es from '../src/i18n/es.json';
import type { Acontecimiento, PaisConDatos } from '../src/sim/acontecimientos';
import { crearAzar, type Azar } from '../src/sim/azar';
import config from '../src/sim/config/reuniones.json';
import { temasPosibles } from '../src/sim/conversacion';
import { PETICION, PETICIONES, POR_CLASE } from '../src/sim/negociacion';
import { crearPartida, type Partida } from '../src/sim/partida';
import {
  CLASES,
  DEL_PAIS,
  idDelLider,
  idDelMinistro,
  personajeDe,
  TONOS,
  type IdPersonaje,
} from '../src/sim/personajes';
import { promesasPara } from '../src/sim/promesas';
import { decidirReunion, ponerReuniones, type AccionReunion } from '../src/sim/reuniones';
import { lineasDe, titularDe } from '../src/ui/hechos-vista';
import { textoPromesa } from '../src/ui/nombres-reunion';
import { loQueDice, loQueSeContesta } from '../src/ui/reunion-piezas';
import { abrirReunion, olvidarReunion } from '../src/ui/reunion-vista';
import { refrescarResumenes } from '../src/ui/vista-refrescable';
import { reunirYa } from './ayudas/reunir';

const leer = (ruta: string) => JSON.parse(readFileSync(resolve(ruta), 'utf8'));
const { paises } = leer('public/data/paises-2010.json') as ConjuntoPaises;
const gobiernos = leer('public/data/gobiernos-2010.json').paises;
const original = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 3 },
  paises,
  gobiernos,
);
const SIN_TRADUCIR = /juego\.|\{\w+\}|undefined|NaN/;
const limpio = (texto: string | null): void => expect(texto).not.toMatch(SIN_TRADUCIR);
const suerte = (valor: number): Azar => ({
  ...crearAzar(1),
  siguiente: () => valor,
  probabilidad: (p) => valor < p,
});

/** Empieza una reunión y abre su ventana; `suerteDe` cambia la suerte de lo que se decide. */
function reunirse(con: IdPersonaje, valor = 0) {
  const partida: Partida = structuredClone(original);
  ponerReuniones(partida);
  const azar = { valor };
  const decidir = (accion: AccionReunion): void => {
    decidirReunion(partida, accion, suerte(azar.valor));
    refrescarResumenes();
  };
  reunirYa(partida, con, suerte(azar.valor));
  abrirReunion({ partida, decidir });
  const vista = () => document.querySelector<HTMLElement>('.reunion')!;
  const pulsar = (que: string): void =>
    vista().querySelector<HTMLButtonElement>(`[data-que="${que}"]`)!.click();
  const estado = partida.paises.ESP as PaisConDatos;
  return { partida, estado, azar, vista, pulsar, mesa: () => estado.reuniones!.mesa };
}

afterEach(() => {
  olvidarReunion();
  document.body.replaceChildren();
});

describe('la ventana de la reunión', () => {
  it('empieza hablando: cuatro respuestas con su probabilidad y lo que mueven', () => {
    const { vista, pulsar, mesa } = reunirse('sindicatos');
    expect(vista().dataset.fase).toBe('conversacion');
    const tonos = vista().querySelectorAll('.reunion__tono');
    expect(tonos).toHaveLength(4);
    for (const tono of tonos) expect(tono.textContent).toMatch(/\d+ %\+\d+ \/ −\d+/);
    limpio(vista().textContent);
    pulsar('escuchar');
    expect(mesa()!.dichos).toHaveLength(1);
    expect(vista().querySelector('.reunion__reaccion')!.textContent).toContain('+4');
    pulsar('datos');
    pulsar('elogio');
    expect(vista().dataset.fase).toBe('mesa');
    limpio(vista().textContent);
  });

  it('en la mesa se ve cómo cambia la probabilidad con lo que se ofrece', () => {
    const { vista, pulsar, mesa, estado } = reunirse('sindicatos');
    pulsar('sentarse');
    const probabilidad = (): number =>
      Number.parseInt(vista().querySelector('[data-prob]')!.textContent!, 10);
    const antes = probabilidad();
    const dinero = vista().querySelector<HTMLInputElement>('[data-foco="dinero"]')!;
    dinero.value = '600000000';
    dinero.dispatchEvent(new Event('input'));
    const conDinero = probabilidad();
    expect(conDinero).toBeGreaterThan(antes);
    const lista = vista().querySelector('select')!;
    lista.value = lista.options[1]!.value;
    lista.dispatchEvent(new Event('change'));
    expect(probabilidad()).toBeGreaterThan(conDinero);
    limpio(vista().textContent);
    const { tesoreria } = estado;
    pulsar('proponer');
    expect(mesa()!.fin).toBe('acuerdo');
    expect(estado.tesoreria).toBeCloseTo(tesoreria - 6e8, -3);
    expect(vista().dataset.fase).toBe('fin');
    limpio(vista().textContent);
    pulsar('terminar');
    expect(mesa()).toBeUndefined();
    expect(document.querySelector('[data-ventana="reunion"]')).toBeNull();
  });

  it('un gesto necesita dinero o una promesa', () => {
    const { vista, pulsar, mesa } = reunirse('prensa');
    pulsar('sentarse');
    vista().querySelector<HTMLButtonElement>('[data-pide="nada"]')!.click();
    const enviar = () => vista().querySelector<HTMLButtonElement>('[data-que="proponer"]')!;
    expect(enviar().disabled).toBe(true);
    const lista = vista().querySelector('select')!;
    lista.value = lista.options[1]!.value;
    lista.dispatchEvent(new Event('change'));
    expect(enviar().disabled).toBe(false);
    enviar().click();
    expect(mesa()!.fin).toBe('gesto');
  });

  it('una amenaza que no funciona hay que cumplirla o retirarla', () => {
    const { vista, pulsar, mesa, estado } = reunirse('prensa', 0.999);
    pulsar('sentarse');
    for (let i = 0; i < 3; i++) {
      const amenaza = vista().querySelector<HTMLInputElement>('[data-foco="amenaza"]')!;
      amenaza.checked = true;
      amenaza.dispatchEvent(new Event('change'));
      pulsar('proponer');
      limpio(vista().textContent);
    }
    expect(mesa()!.fin).toBe('levantada');
    expect(vista().querySelector('[data-que="terminar"]')).toBeNull();
    pulsar('retirar');
    expect(estado.reuniones!.palabra).toBe(config.palabra.inicial + config.palabra.farol);
    expect(vista().querySelector('[data-que="terminar"]')).not.toBeNull();
  });

  it('funciona con todos: ministros y líderes también', () => {
    for (const con of [...DEL_PAIS, idDelMinistro('sanidad'), idDelLider('FRA')]) {
      const { vista, pulsar } = reunirse(con);
      limpio(vista().textContent);
      pulsar('sentarse');
      expect(vista().querySelectorAll('.reunion__peticion').length).toBeGreaterThanOrEqual(4);
      for (const b of vista().querySelectorAll<HTMLButtonElement>('.reunion__peticion')) {
        b.click();
        limpio(vista().textContent);
      }
      olvidarReunion();
    }
  });
});

describe('los textos', () => {
  const { reuniones: textos, hechos } = es.juego;
  it('cada recuerdo, petición, amenaza y promesa tiene el suyo', () => {
    for (const tipo of [
      ...Object.keys(config.recuerdos).filter((k) => !k.startsWith('$')),
      'dinero',
      'conversacion',
      'palabraRota',
    ]) {
      expect(textos.recuerdos, tipo).toHaveProperty(tipo);
    }
    for (const pide of PETICIONES) {
      expect(textos.peticiones, pide).toHaveProperty(pide);
      expect(CLASES).toContain(PETICION[pide].clase);
    }
    for (const clase of CLASES) {
      expect(textos.amenazas).toHaveProperty(clase);
      expect(textos.conQuien).toHaveProperty(clase);
      expect(POR_CLASE[clase].promesas.length).toBeGreaterThan(0);
    }
  });

  it('todos saben qué decir de cada tema, vaya bien o mal, y hay respuesta para todo', () => {
    const partida = structuredClone(original);
    const estado = partida.paises.ESP as PaisConDatos;
    for (const id of [...DEL_PAIS, idDelMinistro('sanidad'), idDelLider('FRA')]) {
      const personaje = personajeDe(partida, id)!;
      for (const p of promesasPara(partida, personaje)) limpio(textoPromesa(p));
      for (const paro of [0.05, 0.4]) {
        estado.economia.paro = paro;
        estado.economia.inflacion = paro / 4;
        estado.popularidad = paro > 0.1 ? 10 : 80;
        for (const tema of temasPosibles(partida, personaje)) {
          limpio(loQueDice(tema, personaje));
          for (const tono of TONOS) limpio(loQueSeContesta(tema, tono, 7));
        }
      }
    }
  });

  it('lo que sale de una reunión se cuenta con palabras', () => {
    const hecho = (tipo: string, reunion: Acontecimiento['reunion']): Acontecimiento =>
      ({
        ...{ id: 'x', pais: 'ESP', fecha: '2010-01-01', lugar: 0, intensidad: 1 },
        ...{ fallecidos: 0, danos: 0, pib: 0, popularidad: 0, coste: 0 },
        tipo,
        reunion,
      }) as unknown as Acontecimiento;
    for (const tipo of [
      'acuerdoReunion',
      'promesaCumplida',
      'promesaRota',
      'amenazaCumplida',
      'pagoPublicado',
    ]) {
      expect(hechos.tipos).toHaveProperty(tipo);
      for (const con of ['sindicatos', 'ministro-sanidad', 'lider-FRA']) {
        const h = hecho(tipo, {
          con,
          semilla: 1,
          pide: 'pazSocial',
          promesa: { tipo: 'masGasto', ministerio: 'sanidad' },
        });
        limpio(titularDe(h));
        limpio(lineasDe(h).join(' '));
      }
    }
    expect(titularDe(hecho('acuerdoReunion', { con: 'sindicatos', semilla: 1 }))).toContain(
      'los sindicatos',
    );
  });
});
