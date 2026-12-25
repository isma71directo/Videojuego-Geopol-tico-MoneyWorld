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
import { crearObrasMapa } from '../src/ui/obras-mapa';
import { vistaObras } from '../src/ui/obras-vista';
import { vistaPanorama } from '../src/ui/panorama-infra';
import { contenidoRespuesta, prepararRespuestas } from '../src/ui/respuesta-vista';

const { paises } = JSON.parse(
  readFileSync('public/data/paises-2010.json', 'utf8'),
) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
let semilla = 71;
/** (Sin las obras de alta velocidad que España ya tenía en marcha.) */
const nueva = (paisId = 'ESP'): Partida => {
  const partida = crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: semilla++ },
    paises,
    gobiernos,
  );
  partida.paises[paisId]!.infraestructuras!.obras = [];
  return partida;
};
const texto = (e: Element | null | undefined): string =>
  (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
const de = (partida: Partida): EstadoInfra => partida.paises[partida.jugador.paisId] as EstadoInfra;
const decidirEn = (partida: Partida) =>
  vi.fn((accion: AccionGobierno) => {
    decidirGobierno(partida, accion, crearAzar(3));
  });
const pedir = (partida: Partida, region: string, edificios = 1): void =>
  decidirEn(partida)({
    tipo: 'infraestructuras',
    accion: { tipo: 'construir', que: 'hospitales', region, edificios, ritmo: 'normal' },
  });

function montar(partida: Partida, cual: 'obras' | 'situacion') {
  const opciones = { partida, decidir: decidirEn(partida) };
  const lugares = { lugares: null, pedir: () => Promise.reject(new Error('sin mapa')) };
  const vista =
    cual === 'obras'
      ? vistaObras(opciones)
      : vistaPanorama({ ...opciones, lugares: lugares as never });
  document.body.append(vista.elemento);
  const { elemento } = vista;
  return {
    vista,
    elemento,
    parte: (id: string) => elemento.querySelector<HTMLButtonElement>(`[data-parte="${id}"]`),
    boton: (foco: string) => elemento.querySelector<HTMLButtonElement>(`[data-foco="${foco}"]`),
    orden: (id: string) =>
      [...elemento.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
        texto(b).startsWith(id),
      ),
  };
}

describe('Política › Infraestructuras › Obras', () => {
  beforeEach(() => document.body.replaceChildren());

  it('sin obras, dice dónde se piden', () => {
    const { elemento } = montar(nueva(), 'obras');
    expect(texto(elemento)).toContain('No hay obras.');
    expect(texto(elemento)).not.toContain('juego.');
  });

  it('enseña la cola con su maqueta, y se para, se acelera y se cancela', () => {
    const partida = nueva();
    pedir(partida, 'ESP-galicia', 2);
    pedir(partida, 'ESP-aragon');
    const { elemento, orden } = montar(partida, 'obras');
    expect(texto(elemento)).toMatch(/Obras en marcha\s*2/);
    expect(texto(elemento)).toContain('Construir 2 hospitales · Galicia');
    expect(texto(elemento)).toContain('Construir 1 hospital · Aragón');
    expect(texto(elemento)).not.toContain('juego.');
    expect(elemento.querySelectorAll('.obras__obra svg').length).toBeGreaterThan(1);
    const [obra] = de(partida).infraestructuras.obras;
    orden('Acelerar')!.click();
    expect(obra!.ritmo).toBe('rapida');
    orden('Parar')!.click();
    expect(obra!.ritmo).toBe('parada');
    expect(texto(elemento)).toMatch(/Paradas o en espera\s*1/);
    orden('Reanudar')!.click();
    expect(obra!.ritmo ?? 'normal').toBe('normal');
    orden('Cancelar')!.click();
    expect(de(partida).infraestructuras.obras).toHaveLength(1);
  });

  it('un caso de corrupción se decide desde la lista', () => {
    const partida = nueva();
    pedir(partida, 'ESP-galicia', 3);
    const [obra] = de(partida).infraestructuras.obras;
    obra!.caso = partida.fecha;
    obra!.problemas = [
      { tipo: 'retraso', fecha: partida.fecha, meses: 3 },
      { tipo: 'corrupcion', fecha: partida.fecha, coste: 9e6 },
    ];
    const { elemento, orden } = montar(partida, 'obras');
    expect(texto(elemento.querySelector('.obras__caso'))).toMatch(/recupera .*\$.*retrasa/);
    expect(texto(elemento.querySelector('.obras__problemas'))).toMatch(
      /ene 2010: retraso de 3 meses.*caso de corrupción, 9 M\$ de más/,
    );
    expect(texto(elemento)).not.toContain('juego.');
    orden('Contratar otra empresa')!.click();
    expect(obra!.caso).toBeUndefined();
    expect(texto(elemento)).toContain('Contratando otra empresa');
  });
});

describe('Política › Infraestructuras › Situación', () => {
  beforeEach(() => document.body.replaceChildren());

  it('junta todos los tipos y pide obras en cualquier región, sin elegir contrato', () => {
    const partida = nueva();
    const { elemento, boton, parte } = montar(partida, 'situacion');
    expect(elemento.querySelectorAll('tbody tr[data-tipo]')).toHaveLength(15);
    expect(texto(elemento)).not.toContain('juego.');
    boton('panorama-colegios')!.click();
    const lista = elemento.querySelector<HTMLSelectElement>('select')!;
    lista.value = 'ESP-galicia';
    lista.dispatchEvent(new Event('change'));
    expect(texto(elemento.querySelector('.infra__elegida'))).toContain('Galicia');
    parte('ampliar')!.click();
    expect(texto(elemento)).toMatch(/Ritmo\s*Normal\s*Acelerado/);
    expect(texto(elemento)).not.toMatch(/concurso|contrato/i);
    expect(texto(elemento)).toMatch(/Riesgo de retraso\s*\d+ %/);
    boton('obra-empezar')!.click();
    expect(de(partida).infraestructuras.obras[0]).toMatchObject({
      tipo: 'colegios',
      clase: 'ampliar',
      region: 'ESP-galicia',
    });
    expect(texto(elemento)).toContain('En obras');
    expect(texto(elemento)).not.toContain('juego.');
  });
});

describe('los hechos y el mapa (tarea f43-t3)', () => {
  const hecho = (tipo: string, mas: object = {}): Acontecimiento =>
    ({
      id: 'h1',
      fecha: '2014-01-01',
      pais: 'ESP',
      tipo,
      popularidad: 1,
      coste: 5e7,
      infraestructuras: {
        que: 'hospitales',
        region: 'ESP-galicia',
        clase: 'construir',
        edificios: 2,
        plazas: 360,
        meses: 4,
        decision: 'cambiar',
      },
      ...mas,
    }) as unknown as Acontecimiento;

  it('cada hecho tiene icono, titular, texto y cifras', () => {
    for (const tipo of [
      'obraNueva',
      'inauguracion',
      'obraRetrasada',
      'obraEncarecida',
      'obraCorrupta',
      'obraCaso',
      'obraCancelada',
      'cierreDecidido',
    ]) {
      const h = hecho(tipo);
      const todo = [
        titularDe(h),
        ...lineasDe(h),
        ...cifrasDe(h).map((c) => JSON.stringify(c)),
      ].join(' ');
      expect(todo, tipo).not.toMatch(/juego\.|\{\w+\}|undefined/);
      expect(titularDe(h), tipo).toContain('Galicia');
      expect(iconoDe(h.tipo), tipo).toBeTruthy();
    }
  });

  it('una inauguración se ve con su maqueta', () => {
    const partida = nueva();
    prepararRespuestas({ partida, decidir: decidirEn(partida) } as never);
    const caja = contenidoRespuesta(hecho('inauguracion'));
    expect(caja.querySelector('.respuesta__maqueta svg')).not.toBeNull();
    expect(texto(caja)).not.toContain('juego.');
  });

  it('una grúa por región con obras, que abre la lista', () => {
    const partida = nueva();
    pedir(partida, 'ESP-galicia');
    pedir(partida, 'ESP-aragon');
    const abrir = vi.fn();
    const enlacesDeRegiones = vi.fn((a: string) => (a === 'ESP-aragon' ? [] : [[[10, 20]]]));
    const mapa = crearObrasMapa({ enlacesDeRegiones } as never, partida, abrir);
    mapa.refrescar();
    const marcas = [...mapa.elemento.querySelectorAll<HTMLButtonElement>('button')];
    expect(marcas).toHaveLength(2);
    expect(marcas.map((m) => m.hidden)).toEqual([false, true]);
    expect(marcas[0]!.title).toContain('Galicia');
    marcas[0]!.click();
    expect(abrir).toHaveBeenCalledOnce();
    de(partida).infraestructuras.obras.length = 0;
    mapa.refrescar();
    expect(mapa.elemento.childElementCount).toBe(0);
  });
});
