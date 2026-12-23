// @vitest-environment happy-dom
/** La pestaña «Personajes» de las reuniones (tarea f34-t1). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearPartida, type Partida } from '../src/sim/partida';
import {
  CARACTERES,
  CLASES,
  idDelLider,
  motivosDeOpinion,
  personajeDe,
  recordarle,
} from '../src/sim/personajes';
import { mirarPersonaje, olvidarPersonajes, vistaPersonajes } from '../src/ui/personajes-vista';
import { quienEs } from '../src/ui/personajes-piezas';

const leer = (ruta: string) => JSON.parse(readFileSync(resolve(ruta), 'utf8'));
const { paises } = leer('public/data/paises-2010.json') as ConjuntoPaises;
const gobiernos = leer('public/data/gobiernos-2010.json').paises;
const nueva = (): Partida =>
  crearPartida(
    { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 3 },
    paises,
    gobiernos,
  );
/** Ningún texto sin traducir ni marca sin sustituir. */
const limpio = (elemento: HTMLElement): void =>
  expect(elemento.textContent).not.toMatch(/juego\.|\{\w+\}|undefined|NaN/);

afterEach(() => {
  olvidarPersonajes();
  document.body.replaceChildren();
});

describe('la pestaña «Personajes»', () => {
  it('enseña los cinco del país, los ministros y los líderes, con lo que piensan', () => {
    const { elemento } = vistaPersonajes({ partida: nueva() });
    document.body.append(elemento);
    const fichas = () => [...elemento.querySelectorAll<HTMLButtonElement>('.reuniones__ficha')];
    expect(fichas()).toHaveLength(5);
    limpio(elemento);
    fichas()[2]!.click();
    expect(elemento.querySelector('article')!.dataset.personaje).toBe('oposicion');
    expect(fichas()[2]!.getAttribute('aria-pressed')).toBe('true');
    elemento.querySelector<HTMLButtonElement>('[data-parte="gobierno"]')!.click();
    expect(fichas()).toHaveLength(19);
    limpio(elemento);
    elemento.querySelector<HTMLButtonElement>('[data-parte="mundo"]')!.click();
    expect(fichas().length).toBeGreaterThanOrEqual(8);
    limpio(elemento);
    // Cualquier otro país, desde el desplegable.
    const lista = elemento.querySelector('select')!;
    lista.value = 'BOL';
    lista.dispatchEvent(new Event('change'));
    expect(elemento.querySelector('article')!.dataset.personaje).toBe('lider-BOL');
    expect(fichas()[0]!.dataset.personaje).toBe('lider-BOL');
  });

  it('todos los motivos y los caracteres tienen su texto', () => {
    const partida = nueva();
    const estado = partida.paises.ESP!;
    estado.economia!.paro += 0.05;
    estado.economia!.inflacion = 0.09;
    estado.presupuesto!.servicios!.calidad.sanidad -= 20;
    estado.presupuesto!.ministerios.territorial.programas *= 0.5;
    const vistos = new Set<string>();
    for (const clase of CLASES) {
      if (clase === 'ministro' || clase === 'lider') continue;
      mirarPersonaje(clase);
      const { elemento } = vistaPersonajes({ partida });
      limpio(elemento);
      for (const m of motivosDeOpinion(partida, personajeDe(partida, clase)!)) vistos.add(m.motivo);
    }
    expect(vistos.size).toBeGreaterThan(5);
    const caracteres = new Set<string>();
    for (const id of Object.keys(partida.paises)) {
      const personaje = personajeDe(partida, idDelLider(id));
      if (!personaje || caracteres.has(personaje.caracter)) continue;
      caracteres.add(personaje.caracter);
      mirarPersonaje(personaje.id);
      limpio(vistaPersonajes({ partida }).elemento);
      expect(quienEs(personaje).nombre).not.toBe('');
    }
    expect(caracteres.size).toBe(CARACTERES.length);
    recordarle(estado, 'prensa', { tipo: 'ninguno', puntos: 0, meses: 3 }, partida.fecha);
  });
});
