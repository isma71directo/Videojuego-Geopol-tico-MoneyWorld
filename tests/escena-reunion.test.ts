// @vitest-environment happy-dom
/** La sala de una reunión: quién hay, sus gestos y los sonidos (tarea f34-t4). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { escenaReunion, GESTOS_REUNION } from '../src/av/escena-reunion';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { PaisConDatos } from '../src/sim/acontecimientos';
import { crearAzar, type Azar } from '../src/sim/azar';
import { crearPartida } from '../src/sim/partida';
import {
  DEL_PAIS,
  idDelLider,
  idDelMinistro,
  personajeDe,
  type IdPersonaje,
} from '../src/sim/personajes';
import { decidirReunion, type AccionReunion, type Reunion } from '../src/sim/reuniones';
import { sonidosDeComponentes } from '../src/ui/componentes/sonidos';
import { rasgosDelPersonaje } from '../src/ui/personajes-piezas';
import { abrirReunion, olvidarReunion, posturaDe } from '../src/ui/reunion-vista';
import { refrescarResumenes } from '../src/ui/vista-refrescable';

const leer = (ruta: string) => JSON.parse(readFileSync(resolve(ruta), 'utf8'));
const { paises } = leer('public/data/paises-2010.json') as ConjuntoPaises;
const gobiernos = leer('public/data/gobiernos-2010.json').paises;
const original = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 3 },
  paises,
  gobiernos,
);
const TODOS: readonly IdPersonaje[] = [...DEL_PAIS, idDelMinistro('sanidad'), idDelLider('FRA')];
const sala = (id: IdPersonaje, gesto: (typeof GESTOS_REUNION)[number]): SVGSVGElement => {
  const personaje = personajeDe(original, id)!;
  return escenaReunion({
    clase: personaje.clase,
    suyo: personaje.pais,
    propio: 'ESP',
    rasgos: rasgosDelPersonaje(personaje, 'neutra'),
    gesto,
  });
};

describe('la sala', () => {
  it('es distinta para cada tipo de personaje, y se dibuja con todos los gestos', () => {
    const paredes = TODOS.map((id) => sala(id, 'levantada').querySelector('stop')!.outerHTML);
    expect(new Set(paredes).size).toBe(TODOS.length);
    for (const id of TODOS) {
      const dibujos = GESTOS_REUNION.map((gesto) => {
        const escena = sala(id, gesto);
        expect(escena.outerHTML, `${id} ${gesto}`).not.toMatch(/NaN|undefined/);
        expect(escena.getAttribute('aria-hidden')).toBe('true');
        expect(escena.querySelector('.escena-reunion__persona svg')).not.toBeNull();
        return [...escena.querySelectorAll('.escena-reunion__manga, .escena-reunion__mano')]
          .map((x) => x.outerHTML)
          .join('');
      });
      expect(new Set(dibujos).size).toBe(GESTOS_REUNION.length);
    }
  });

  it('con el líder de otro país están las dos banderas', () => {
    const banderas = [...sala(idDelLider('FRA'), 'reposo').querySelectorAll('image')].map((x) =>
      x.getAttribute('href'),
    );
    expect(banderas).toHaveLength(2);
    expect(banderas[0]).toContain('FRA');
    expect(banderas[1]).toContain('ESP');
  });

  it('el gesto depende de cómo va', () => {
    const mesa = (datos: Partial<Reunion>) => posturaDe({ actitud: 0, ...datos } as Reunion);
    expect(mesa({})).toBe('reposo');
    expect(mesa({ actitud: 8 })).toBe('abierto');
    expect(mesa({ actitud: -8 })).toBe('cruzado');
    expect(mesa({ fin: 'acuerdo' })).toBe('acuerdo');
    expect(mesa({ fin: 'levantada', actitud: 8 })).toBe('levantada');
  });
});

describe('en la ventana de la reunión', () => {
  afterEach(() => {
    olvidarReunion();
    sonidosDeComponentes(null);
    document.body.replaceChildren();
  });

  it('reacciona a lo que se dice, suena una vez y no se repite al repintar', () => {
    const partida = structuredClone(original);
    const oidos: string[] = [];
    sonidosDeComponentes((efecto) => void oidos.push(efecto));
    const siempre = (bien: boolean): Azar => ({
      ...crearAzar(1),
      probabilidad: () => bien,
      siguiente: () => (bien ? 0 : 0.999),
    });
    const orden = (accion: AccionReunion, bien = true): void => {
      expect(decidirReunion(partida, accion, siempre(bien))).toBe(true);
      refrescarResumenes();
    };
    orden({ tipo: 'convocar', con: 'sindicatos' });
    abrirReunion({ partida, decidir: () => {} });
    const escena = () => document.querySelector('.escena-reunion')!;
    const reaccion = () =>
      escena().querySelector('.escena-reunion__persona')!.getAttribute('data-reaccion');
    const suyos = () => oidos.filter((x) => x.startsWith('reunion'));
    expect(suyos()).toEqual(['reunionEmpieza']);
    expect(reaccion()).toBeNull();
    orden({ tipo: 'hablar', tono: 'escuchar' });
    expect(reaccion()).toBe('si');
    const antes = escena();
    refrescarResumenes();
    expect(escena()).toBe(antes);
    orden({ tipo: 'hablar', tono: 'datos' }, false);
    expect(reaccion()).toBe('no');
    expect(suyos()).toEqual(['reunionEmpieza', 'reunionBien', 'reunionMal']);
    const { mesa } = (partida.paises.ESP as PaisConDatos).reuniones!;
    if (!mesa!.enLaMesa) orden({ tipo: 'sentarse' });
    orden({
      tipo: 'proponer',
      propuesta: { pide: null, dinero: 2e9 },
    });
    expect(escena().getAttribute('data-gesto')).toBe('acuerdo');
    expect(suyos().at(-1)).toBe('reunionAcuerdo');
  });
});
