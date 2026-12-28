// @vitest-environment happy-dom
/** Economía › Sectores y empresas › Inversión (Fase 55): la pantalla, las noticias y el viaje de las empresas en el mapa. */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import textos from '../src/i18n/es.json';
import { crearAzar } from '../src/sim/azar';
import { conTodo, sistemaInversores, type ConTodo } from '../src/sim/decidir-inversores';
import { sumarDias } from '../src/sim/efectos';
import { empezarFuera } from '../src/sim/traslados';
import { decidirGobierno, type AccionGobierno } from '../src/sim/gobierno';
import type { Proyecto } from '../src/sim/inversores';
import { crearPartida, type Partida } from '../src/sim/partida';
import { entradasDe } from '../src/ui/entradas-agenda';
import { cifrasDe, titularDe } from '../src/ui/hechos-vista';
import { vistaInversores } from '../src/ui/inversores-vista';
import { crearMudanzas, mudanzaDe, mudanzasALaVista } from '../src/ui/mudanzas-mapa';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
let semilla = 5590;
const nueva = (paisId = 'ESP'): Partida => {
  const partida = crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: semilla++ },
    conjunto.paises,
    gobiernos,
  );
  partida.paises = Object.fromEntries(
    [...new Set([paisId, 'DEU', 'POL', 'MAR'])].map((id) => [id, partida.paises[id]!]),
  );
  return partida;
};
const de = (partida: Partida, id = partida.jugador.paisId): ConTodo => conTodo(partida, id)!;
const texto = (e: Element | null | undefined): string =>
  (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
const proyecto = (partida: Partida, cambio: Partial<Proyecto> = {}): Proyecto =>
  (de(partida).inversores.proyecto = {
    de: 'DEU',
    nombre: 'Weber',
    forma: 0,
    rama: 'automocion',
    region: Object.keys(de(partida).territorio!.regiones)[0]!,
    desde: partida.fecha,
    hasta: sumarDias(partida.fecha, 75),
    produce: 1e9,
    invierte: 1.7e9,
    rivales: [
      ['POL', 60],
      ['MAR', 52],
    ],
    importa: 'suelo',
    ...cambio,
  });
const compra = (partida: Partida) => {
  const { id } = de(partida).empresas.lista.find((e) => !e.estado)!;
  de(partida).inversores.operacion = {
    clase: 'deFuera',
    vendida: id,
    de: 'DEU',
    nombre: 'Weber',
    forma: 1,
    desde: partida.fecha,
    hasta: sumarDias(partida.fecha, 60),
  };
};
function abrir(partida: Partida, verEmpresa?: (id: string) => void) {
  const decidir = vi.fn((accion: AccionGobierno) => {
    decidirGobierno(partida, accion, { ...crearAzar(3), probabilidad: () => false });
  });
  const vista = vistaInversores({
    partida,
    decidir,
    ...(verEmpresa ? { verEmpresa } : {}),
  } as unknown as Parameters<typeof vistaInversores>[0]);
  const { elemento } = vista;
  document.body.replaceChildren(elemento);
  const ver = (sel: string): HTMLElement => {
    const e = elemento.querySelector<HTMLElement>(sel);
    if (!e) throw new Error(`Falta ${sel}`);
    return e;
  };
  return {
    vista,
    elemento,
    decidir,
    ver,
    parte: (p: string) => elemento.querySelector<HTMLElement>(`[data-parte="${p}"]`),
    pulsar: (foco: string) => ver(`[data-foco="${foco}"]`).click(),
  };
}
beforeEach(() => document.body.replaceChildren());

describe('La pestaña Inversión', () => {
  it('compara lo que atrae el país con otro, factor a factor, y se puede cambiar de país', () => {
    const { parte, elemento, ver } = abrir(nueva());
    const filas = parte('atrae')!.querySelectorAll('tbody tr, [data-factor]');
    // (Lo que no suma ni resta en ninguno de los dos no sale.)
    expect(filas.length).toBeGreaterThanOrEqual(7);
    expect(texto(parte('atrae'))).toMatch(/ESP: \d+/);
    const otro = ver('[data-foco="comparar"]') as HTMLSelectElement;
    otro.value = 'MAR';
    otro.dispatchEvent(new Event('change', { bubbles: true }));
    expect(texto(elemento.querySelector('[data-parte="atrae"]'))).toMatch(/MAR: \d+/);
  });
  it('no usa la palabra «PIB» ni deja textos sin escribir', () => {
    const partida = nueva();
    proyecto(partida);
    compra(partida);
    const todo = texto(abrir(partida).elemento);
    expect(todo).not.toMatch(/PIB/);
    expect(todo).not.toMatch(/juego\.|undefined|NaN|\{/);
  });
  it('sin nadie que busque sitio, lo dice; con alguien, enseña las ofertas y se elige una', () => {
    const partida = nueva();
    expect(abrir(partida).parte('proyecto')).toBeNull();
    proyecto(partida);
    const { parte, pulsar, decidir, elemento } = abrir(partida);
    expect(texto(parte('proyecto'))).toContain('DEU');
    expect(elemento.querySelectorAll('[data-foco^="oferta-"]')).toHaveLength(4);
    pulsar('oferta-suelo');
    expect(decidir).toHaveBeenCalledWith({ tipo: 'inversores', accion: { oferta: 'suelo' } });
    expect(de(partida).inversores.proyecto!.oferta).toBe('suelo');
    expect(elemento.querySelector('[data-foco="oferta-suelo"]')).toBeNull();
    expect(texto(parte('proyecto') ?? elemento)).toContain('Es la oferta actual');
  });
  it('una compra de fuera se autoriza, se condiciona o se impide', () => {
    const partida = nueva();
    compra(partida);
    const { vendida } = de(partida).inversores.operacion as { vendida: string };
    const { elemento, pulsar, decidir } = abrir(partida);
    expect(elemento.querySelectorAll('[data-foco^="operacion-"]')).toHaveLength(3);
    pulsar('operacion-condiciones');
    expect(decidir).toHaveBeenCalledOnce();
    expect(elemento.querySelector('[data-parte="operacion"]')).toBeNull();
    expect(de(partida).empresas.lista.find((e) => e.id === vendida)!.de).toBe('DEU');
    expect(texto(elemento.querySelector('[data-parte="deFuera"]'))).toContain('De DEU');
  });
  it('empieza una campaña y cierra un sector', () => {
    const partida = nueva();
    const { pulsar, elemento } = abrir(partida);
    elemento.querySelectorAll<HTMLElement>('.chip, [data-foco^="campana-"]')[1]!.click();
    pulsar('campana-hacer');
    expect(de(partida).inversores.campana).toBeDefined();
    expect(elemento.querySelector('[data-foco="campana-hacer"]')).toBeNull();
    pulsar('cierre-hacer');
    expect(Object.keys(de(partida).inversores.protege!)).toHaveLength(1);
    const [[rama]] = Object.entries(de(partida).inversores.protege!) as [[string, string]];
    // (Hasta pasado un año no se puede volver a abrir.)
    expect(elemento.querySelector(`[data-foco="abrir-${rama}"]`)).toBeNull();
  });
  it('las que ya están en el país llevan a su ficha', () => {
    const partida = nueva();
    const e = de(partida).empresas.lista.find((x) => !x.estado)!;
    e.de = 'DEU';
    const verEmpresa = vi.fn();
    abrir(partida, verEmpresa).pulsar(`verla-${e.id}`);
    expect(verEmpresa).toHaveBeenCalledWith(e.id);
  });
});

describe('En la agenda y en las noticias', () => {
  it('los plazos salen en la agenda', () => {
    const partida = nueva();
    proyecto(partida);
    compra(partida);
    const todas = JSON.stringify(entradasDe(partida));
    expect(todas).toContain('Weber');
    expect(todas).toContain('decide dónde abrir');
  });
  it('cada noticia tiene titular, con el nombre de la empresa y el del país, y sus cifras', () => {
    const partida = nueva();
    const estado = de(partida);
    const p = proyecto(partida, { rivales: [['POL', 90]], oferta: 'suelo' });
    partida.fecha = p.hasta;
    const azar = { ...crearAzar(3), siguiente: () => 0.95, probabilidad: () => false };
    sistemaInversores([{ ritmo: 'diario', fecha: p.hasta } as never], partida, azar);
    const hecho = estado.historial!.at(-1)!;
    expect(hecho.tipo).toBe('proyectoPerdido');
    expect(titularDe(hecho)).toMatch(/Weber abrirá en POL$/);
    for (const { nombre, valor } of cifrasDe(hecho) as { nombre: string; valor: string }[]) {
      expect(`${nombre} ${valor}`).not.toMatch(/juego\.|undefined|NaN/);
    }
  });
  it('todos los tipos nuevos tienen textos sin huecos raros', () => {
    const tipos = textos.juego.hechos.tipos as Record<string, Record<string, string>>;
    for (const tipo of ['proyectoLlega', 'proyectoGanado', 'fusionHecha', 'empresaSeVa']) {
      expect(Object.keys(tipos[tipo]!), tipo).toEqual(
        expect.arrayContaining(['nombre', 'titular', 'texto']),
      );
    }
  });
});

describe('El viaje de las empresas en el mapa', () => {
  const mapa = {
    enlacesEnPantalla: () => [
      [
        [10, 20],
        [300, 40],
      ] as const,
    ],
    enlacesDePaises: () => [
      [
        [50, 60],
        [400, 80],
      ] as const,
    ],
    puntosEnPantalla: () => [[120, 130] as const],
  };
  const sitio = () => ({ nombre: 'X', pais: 'ESP', lat: 40, lon: -3 });
  const hechos = () => {
    const partida = nueva();
    const p = proyecto(partida, { rivales: [['MAR', 5]], oferta: 'suelo' });
    partida.fecha = p.hasta;
    const azar = { ...crearAzar(3), siguiente: () => 0.01, probabilidad: () => false };
    sistemaInversores([{ ritmo: 'diario', fecha: p.hasta } as never], partida, azar);
    return { partida, gana: de(partida).historial!.at(-1)! };
  };
  it('la que llega va desde su país hasta la región; se ve sola unos días', () => {
    const { partida, gana } = hechos();
    expect(mudanzaDe(gana)).toMatchObject({ clase: 'llega', de: 'DEU', a: 'ESP' });
    const antes = crearMudanzas(mapa, { ...partida, fecha: '2010-01-02' }, sitio as never);
    expect(antes.refrescar()).toHaveLength(0);
    const capa = crearMudanzas(mapa, partida, sitio as never);
    capa.refrescar();
    expect(capa.elemento.querySelectorAll('.mudanzas__empresa[data-viaja]')).toHaveLength(1);
    // (De Alemania, a 300 px, a la región, a 10.)
    expect(capa.elemento.querySelector('path')!.getAttribute('d')).toMatch(/^M300 40.* 10 20$/);
    partida.fecha = sumarDias(partida.fecha, 40);
    expect(mudanzasALaVista(partida, null)).toHaveLength(0);
    expect(mudanzasALaVista(partida, gana.id)).toHaveLength(1);
    capa.refrescar();
    expect(capa.elemento.querySelector('.mudanzas__empresa')).toBeNull();
    expect(capa.mostrar(gana)?.clase).toBe('llega');
    expect(capa.elemento.querySelector('.mudanzas__empresa')).not.toBeNull();
  });
  it('la que se va sale de la región, y la que pasa al Estado no viaja: un anillo', () => {
    const { partida, gana } = hechos();
    const seVa = {
      ...gana,
      id: 'h1',
      tipo: 'empresaSeVa' as const,
      empresa: { ...gana.empresa!, a: 'MAR' },
    };
    const quitada = {
      ...gana,
      id: 'h2',
      tipo: 'empresaQuitada' as const,
      empresa: { ...gana.empresa!, partes: [0, 1] as [number, number] },
    };
    expect(mudanzaDe(seVa)).toMatchObject({ clase: 'seVa', de: 'ESP', a: 'MAR' });
    expect(mudanzaDe(quitada)).not.toHaveProperty('de');
    const capa = crearMudanzas(mapa, partida, sitio as never);
    capa.mostrar(seVa);
    expect(capa.elemento.querySelector('path')!.getAttribute('d')).toMatch(/^M10 20.* 300 40$/);
    capa.mostrar(quitada);
    const empresa = capa.elemento.querySelector<HTMLElement>('.mudanzas__empresa')!;
    expect(empresa.hasAttribute('data-viaja')).toBe(false);
    expect(empresa.style.getPropertyValue('--x')).toBe('120px');
    expect(capa.elemento.querySelector('g')!.hasAttribute('hidden')).toBe(true);
  });
  it('las que empiezan a construir se ven en su pestaña, con su fecha', () => {
    const partida = nueva();
    const datos = { nombre: 'Weber', forma: 0, rama: 'automocion' as const, de: 'DEU' };
    empezarFuera('ESP', de(partida), { ...datos, produce: 1e9 }, partida.fecha, crearAzar(2));
    expect(texto(abrir(partida).parte('deFuera'))).toMatch(/Weber.*DEU.*Abre en/);
  });
});
