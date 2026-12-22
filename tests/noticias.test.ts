// @vitest-environment happy-dom
/** Noticias, historial de cada país y marcas en el mapa (tarea f23-t4). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NOMBRES_ICONOS } from '../src/av/iconos';
import { EFECTOS } from '../src/av/sonido';
import type { ConjuntoPaises } from '../src/datos/paises';
import {
  CLASES,
  ocurrir,
  TIPOS,
  type Acontecimiento,
  type PaisConDatos,
  type TipoAcontecimiento,
} from '../src/sim/acontecimientos';
import { anotarDecision, DECISIONES_HACIENDA, LEYES } from '../src/sim/decisiones-ia';
import { crearPartida, type Partida } from '../src/sim/partida';
import { abrirEmergencia } from '../src/sim/respuestas';
import { iconoDe, ponerContexto, SONIDO_CLASE } from '../src/ui/hechos-vista';
import { conMarca, crearMarcas } from '../src/ui/marcas-mapa';
import {
  balanceDelAnio,
  crearFranja,
  historialPais,
  importanciaDe,
  IMPORTANTE,
  noticiasDe,
  vistaNoticias,
} from '../src/ui/noticias';

const paises = JSON.parse(
  readFileSync(resolve('public/data/paises-2010.json'), 'utf8'),
) as ConjuntoPaises;
// (Con más de quince grandes economías, para que Haití no sea una de ellas.)
const mayores = Object.values(paises.paises)
  .sort((a, b) => (b.datos.pib ?? 0) - (a.datos.pib ?? 0))
  .slice(0, 16)
  .map((p) => p.id);
const pocos = Object.fromEntries(
  [...new Set([...mayores, 'ESP', 'PRT', 'HTI'])].map((id) => [id, paises.paises[id]!]),
);

let partida: Partida;
const pasa = (
  tipo: TipoAcontecimiento,
  pais: string,
  intensidad: number,
  fecha = '2010-01-01',
): Acontecimiento => ocurrir(partida, { tipo, pais, fecha, lugar: 0, intensidad })!;

beforeEach(() => {
  partida = crearPartida(
    { paisId: 'ESP', dificultad: 'realista', eventosHistoricos: true, semilla: 5 },
    pocos,
  );
  ponerContexto({
    nombreDe: (id) => pocos[id]?.nombre ?? id,
    ciudades: () => [
      { nombre: 'Madrid', pais: 'ESP', lat: 40.4, lon: -3.7, poblacion: 3_200_000 },
      { nombre: 'Puerto Príncipe', pais: 'HTI', lat: 18.5, lon: -72.3, poblacion: 2_000_000 },
    ],
  });
});
afterEach(() => document.body.replaceChildren());

describe('qué es noticia (tarea f23-t4)', () => {
  it('cada suceso y cada decisión tienen su icono; cada clase, su sonido', () => {
    const decisiones = [...LEYES, ...Object.keys(DECISIONES_HACIENDA)] as (typeof LEYES)[number][];
    for (const tipo of [...TIPOS, ...decisiones]) expect(NOMBRES_ICONOS).toContain(iconoDe(tipo));
    expect(new Set(CLASES.map((c) => SONIDO_CLASE[c])).size).toBe(CLASES.length);
    for (const clase of CLASES) expect(EFECTOS[SONIDO_CLASE[clase]]).toBeDefined();
  });

  it('importa todo lo propio y, de los demás, lo muy grave o lo que pasa cerca', () => {
    expect(importanciaDe(pasa('sequia', 'ESP', 1), partida)).toBeGreaterThanOrEqual(IMPORTANTE);
    expect(importanciaDe(pasa('terremoto', 'HTI', 5), partida)).toBeGreaterThanOrEqual(IMPORTANTE);
    expect(importanciaDe(pasa('terremoto', 'HTI', 4), partida)).toBeLessThan(IMPORTANTE);
    expect(importanciaDe(pasa('incendio', 'PRT', 4), partida)).toBeGreaterThanOrEqual(IMPORTANTE);
    const impago = anotarDecision(partida, 'HTI', 'impago', { fecha: '2010-01-01' });
    expect(importanciaDe(impago, partida)).toBeGreaterThanOrEqual(IMPORTANTE);
    const ley = anotarDecision(partida, 'HTI', LEYES[0]!, { fecha: '2010-01-01' });
    expect(importanciaDe(ley, partida)).toBeLessThan(IMPORTANTE);
  });

  it('se filtran por ámbito y por clase, de la más nueva a la más vieja', () => {
    pasa('huelga', 'ESP', 2, '2010-02-01');
    pasa('terremoto', 'HTI', 2, '2010-03-01');
    pasa('incendio', 'PRT', 3, '2010-01-10');
    const tipos = (filtro: Parameters<typeof noticiasDe>[1]) =>
      noticiasDe(partida, filtro).map((h) => h.tipo);
    expect(tipos({ ambito: 'mundo' })).toEqual(['terremoto', 'huelga', 'incendio']);
    expect(tipos({ ambito: 'propio' })).toEqual(['huelga']);
    expect(tipos({ ambito: 'region' })).toEqual(['huelga', 'incendio']);
    expect(tipos({ ambito: 'importantes' })).toEqual(['huelga']);
    expect(tipos({ ambito: 'mundo', clase: 'catastrofe' })).toEqual(['terremoto', 'incendio']);
    expect(tipos({ ambito: 'mundo', maximo: 1 })).toEqual(['terremoto']);
  });
});

describe('dónde se ve (tarea f23-t4)', () => {
  it('la lista cambia con los filtros y abre cada noticia', () => {
    pasa('huelga', 'ESP', 2);
    const lejos = pasa('sequia', 'HTI', 2);
    const abrir = vi.fn();
    const vista = vistaNoticias(partida, abrir);
    expect(vista.querySelectorAll('.noticia')).toHaveLength(1);
    const boton = (texto: string) =>
      [...vista.querySelectorAll<HTMLButtonElement>('.noticias__filtro button')].find(
        (b) => b.textContent === texto,
      )!;
    boton('Todo el mundo').click();
    expect(boton('Todo el mundo').getAttribute('aria-pressed')).toBe('true');
    expect(vista.querySelectorAll('.noticia')).toHaveLength(2);
    boton('Catástrofe').click();
    const [fila] = vista.querySelectorAll<HTMLButtonElement>('.noticia');
    expect(fila!.dataset.hecho).toBe(lejos.id);
    fila!.click();
    expect(abrir).toHaveBeenCalledWith(lejos);
    boton('Todos los tipos').click();
    boton('Principales').click();
  });

  it('en la franja entran las importantes por la izquierda, y no se repiten', () => {
    const abrir = vi.fn();
    const todas = vi.fn();
    const franja = crearFranja(partida, { abrir, abrirTodas: todas });
    document.body.append(franja.elemento);
    expect(franja.elemento.textContent).toContain('Sin novedades por el momento');
    const primera = pasa('huelga', 'ESP', 2);
    franja.llegan([primera, pasa('sequia', 'HTI', 2)]);
    const segunda = pasa('terremoto', 'HTI', 5);
    franja.llegan([segunda]);
    franja.llegan([{ ...primera, coste: 5 }]);
    const ids = () =>
      [...franja.elemento.querySelectorAll('li')].map((li) => li.getAttribute('data-hecho'));
    expect(ids()).toEqual([segunda.id, primera.id]);
    // Una ley que sale mal vuelve a ser noticia.
    const ley = anotarDecision(partida, 'ESP', LEYES[0]!, { fecha: '2010-01-01' });
    franja.llegan([ley]);
    franja.llegan([primera]);
    franja.llegan([{ ...ley, resultado: 'mal' }]);
    expect(ids()[0]).toBe(ley.id);
    expect(ids()).toHaveLength(3);
    franja.elemento.querySelector<HTMLButtonElement>('.franja__todas')!.click();
    expect(todas).toHaveBeenCalled();
  });

  it('la ficha de un país explica su último año', () => {
    expect(historialPais(partida, 'HTI', vi.fn()).textContent).toContain('Todavía no');
    const viejo = pasa('terremoto', 'HTI', 5, '2008-01-01');
    const nuevo = pasa('terremoto', 'HTI', 4, '2009-12-01');
    const historial = partida.paises.HTI!.historial!;
    const balance = balanceDelAnio(historial, partida.fecha);
    expect(balance.sucesos).toBeCloseTo(nuevo.pib, 10);
    expect(balance.fallecidos).toBe(nuevo.fallecidos);
    expect(balance.decisiones).toBe(0);
    const vista = historialPais(partida, 'HTI', vi.fn());
    expect(vista.querySelectorAll('.noticia')).toHaveLength(2);
    expect(vista.querySelector('.noticia')!.getAttribute('data-hecho')).toBe(nuevo.id);
    expect(vista.textContent).toContain('% del PIB');
    void viejo;
  });

  it('las marcas del mapa: recientes, en su sitio, y laten mientras se pueda responder', () => {
    pasa('terremoto', 'ESP', 5, '2009-06-01');
    const uno = pasa('terremoto', 'ESP', 4);
    const dos = pasa('huelga', 'ESP', 3);
    const lejos = pasa('terremoto', 'HTI', 5);
    pasa('sequia', 'HTI', 2);
    abrirEmergencia(partida.paises.ESP! as PaisConDatos, uno);
    expect(new Set(conMarca(partida).map((h) => h.id))).toEqual(
      new Set([uno.id, dos.id, lejos.id]),
    );
    const abrir = vi.fn();
    let vista = true;
    const marcas = crearMarcas(
      { puntosEnPantalla: (lat) => (vista && lat > 30 ? [[100, 50]] : []) },
      partida,
      abrir,
    );
    marcas.refrescar();
    const marca = (id: string) =>
      marcas.elemento.querySelector<HTMLElement>(`[data-hecho="${id}"]`)!;
    expect(marca(uno.id).dataset.abierta).toBe('true');
    expect(marca(dos.id).dataset.abierta).toBe('false');
    expect(marca(lejos.id).hidden).toBe(true);
    // Las dos de Madrid, una al lado de otra.
    expect(new Set([marca(uno.id).style.transform, marca(dos.id).style.transform]).size).toBe(2);
    marca(dos.id).click();
    expect(abrir).toHaveBeenCalledWith(dos);
    uno.emergencia!.cerrada = true;
    marcas.refrescar();
    expect(marca(uno.id).dataset.abierta).toBe('false');
    vista = false;
    marcas.colocar();
    expect(marca(uno.id).hidden).toBe(true);
    partida.fecha = '2010-06-01';
    marcas.refrescar();
    expect(marcas.elemento.children).toHaveLength(0);
  });
});
