// @vitest-environment happy-dom
/** Política › Infraestructuras › Agua y su capa del mapa (Fase 49). */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { ConAgua } from '../src/sim/agua';
import { decidirAgua } from '../src/sim/decidir-agua';
import { SONIDO_TIPO } from '../src/ui/hechos-vista';
import { crearAzar } from '../src/sim/azar';
import { decidirGobierno, type AccionGobierno } from '../src/sim/gobierno';
import { datoVivo } from '../src/sim/historial';
import type { InfraCompleta } from '../src/sim/infraestructuras';
import { crearPartida, type Partida } from '../src/sim/partida';
import { crearAguaMapa } from '../src/ui/agua-mapa';
import { loQueEsperaAgua, mirarAgua, vistaAgua, type ParteAgua } from '../src/ui/agua-vista';

const { paises } = JSON.parse(
  readFileSync('public/data/paises-2010.json', 'utf8'),
) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
let semilla = 590;
const nueva = (paisId = 'ESP'): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: semilla++ },
    paises,
    gobiernos,
  );
type Estado = InfraCompleta & ConAgua;
const de = (partida: Partida): Estado => partida.paises[partida.jugador.paisId] as Estado;
const texto = (e: Element | null | undefined): string =>
  (e?.textContent ?? '').replace(/\s+/g, ' ').trim();

const regiones = ['ESP-comunidad-de-madrid', 'ESP-region-de-murcia', 'ESP-galicia'];
function montar(partida: Partida, parte: ParteAgua, region?: string, enElMinisterio = false) {
  const decidir = vi.fn((accion: AccionGobierno) => {
    decidirGobierno(partida, accion, crearAzar(3));
  });
  const verEnElMapa = vi.fn();
  const lugares = {
    lugares: {
      regiones: regiones.map((id) => ({ id, punto: [1, 1], camino: 'M0 0h1v1z' })),
      ciudades: [],
      vista: [0, 0, 10, 10],
    },
    pedir: () => Promise.reject(new Error('sin mapa')),
  };
  mirarAgua(partida, parte, region);
  const { elemento } = vistaAgua({
    partida,
    decidir,
    lugares: lugares as never,
    ...(enElMinisterio ? { enElMinisterio } : { verEnElMapa }),
  });
  document.body.replaceChildren(elemento);
  const pulsar = (nombre: string, dentro: ParentNode = elemento): void => {
    const b = [...dentro.querySelectorAll<HTMLButtonElement>('button')].find(
      (x) => texto(x) === nombre,
    );
    expect(b, nombre).toBeDefined();
    b!.click();
  };
  return { elemento, decidir, verEnElMapa, pulsar };
}
const MURCIA = 'ESP-region-de-murcia';
beforeEach(() => document.body.replaceChildren());

describe('la pantalla «Agua» (tarea f49-t4)', () => {
  it('enseña las dos partes en países muy distintos, sin que falte ningún texto', () => {
    for (const id of ['ESP', 'USA', 'EGY', 'SAU', 'LUX', 'TCD', 'NOR']) {
      for (const parte of ['regiones', 'normas'] as const) {
        const { elemento } = montar(nueva(id), parte);
        expect(texto(elemento), `${id} ${parte}`).not.toMatch(/juego\.|NaN|undefined|Infinity/);
      }
    }
  });

  it('en cada región se ve lo que llega y lo que se gasta, y qué hace cada obra', () => {
    const partida = nueva();
    const { elemento, decidir, pulsar } = montar(partida, 'regiones', MURCIA);
    const balance = elemento.querySelector('.agua__balance');
    expect(balance!.querySelectorAll('[data-que="gasta"]')).toHaveLength(3);
    expect(balance!.querySelector('[data-agua="rios"]')).not.toBeNull();
    for (const [nombre, dice] of [
      ['Embalses', 'Aguanta con la mitad de lluvia'],
      ['Desaladoras', 'Aguanta con la mitad de lluvia'],
      ['Depuradoras', 'Agua usada que se depura'],
    ] as const) {
      pulsar(nombre, elemento.querySelector('.infra__detalle')!);
      expect(texto(elemento.querySelector('.obras__pedido')), nombre).toContain(dice);
    }
    elemento.querySelector<HTMLElement>('.obras__pedido .boton--principal')!.click();
    expect(decidir).toHaveBeenCalledTimes(1);
    expect(de(partida).infraestructuras.obras.some((o) => o.tipo === 'depuradoras')).toBe(true);
  });

  it('el mapa pequeño enseña los embalses, el gasto o el agua subterránea', () => {
    const { elemento, pulsar } = montar(nueva(), 'regiones');
    for (const [ver, leyenda] of [
      ['Embalses', 'Vacíos'],
      ['Gasto frente a lo que llega', 'Sobra agua'],
      ['Agua subterránea', 'Llenos'],
    ] as const) {
      pulsar(ver);
      const dice = texto(elemento.querySelector('.regiones__marco'));
      expect(dice, ver).toContain(leyenda);
      expect(dice, ver).not.toContain('juego.');
    }
  });

  it('un trasvase: se elige de dónde, se ve cuánto da y cuánto cuesta, y se puede retirar', () => {
    const partida = nueva();
    const { elemento, decidir, pulsar } = montar(partida, 'regiones', MURCIA);
    pulsar('Traer agua');
    expect(texto(elemento.querySelector('.obras__pedido'))).toContain('Región que da el agua');
    elemento.querySelector<HTMLElement>('[data-foco="trasvase-empezar"]')!.click();
    expect(decidir.mock.lastCall![0]).toMatchObject({
      tipo: 'agua',
      accion: { trasvase: { a: MURCIA, parte: 0.5 } },
    });
    expect(de(partida).agua.trasvases).toHaveLength(1);
    const fila = elemento.querySelector<HTMLElement>('[data-trasvase]')!;
    expect(fila.dataset.como).toBe('enObras');
    pulsar('Retirar', fila);
    expect(de(partida).agua.trasvases ?? []).toHaveLength(0);
    expect(elemento.querySelector('[data-trasvase]')).toBeNull();
  });

  it('las normas se prueban antes: se ve la previsión, y se aplican o se deshacen', () => {
    const partida = nueva('EGY');
    const { elemento, decidir, pulsar } = montar(partida, 'normas');
    const norma = (k: string): HTMLElement =>
      elemento.querySelector<HTMLElement>(`[data-norma="${k}"]`)!;
    pulsar('Los hogares', norma('corta'));
    expect(texto(norma('corta'))).toContain('la popularidad se hunde');
    pulsar('Deshacer los cambios');
    expect(decidir).not.toHaveBeenCalled();
    pulsar('Todo', norma('riego'));
    expect(texto(elemento)).toContain('Previsión con los cambios');
    pulsar('Aplicar');
    expect(decidir).toHaveBeenCalledWith({ tipo: 'agua', accion: { cambio: { riego: 3 } } });
    expect(de(partida).agua.riego).toBe(3);
  });

  it('si falta agua, lo dice, y el aviso lleva a esa región', () => {
    const partida = nueva();
    const hecho = { tipo: 'faltaAgua', pais: 'ESP', agua: { region: MURCIA } } as const;
    expect(loQueEsperaAgua(partida, hecho as never)).toBeNull();
    de(partida).agua.aviso = { region: MURCIA, fecha: partida.fecha } as never;
    expect(loQueEsperaAgua(partida, hecho as never)).toEqual({ region: MURCIA });
    expect(loQueEsperaAgua(partida, { ...hecho, pais: 'FRA' } as never)).toBeNull();
    const { elemento, pulsar } = montar(partida, 'regiones', MURCIA);
    expect(texto(elemento.querySelector('.internet__urgente'))).toContain('Falta agua en');
    pulsar('Decidir');
    expect(elemento.querySelector('[data-norma="corta"]')).not.toBeNull();
  });

  it('se va al mapa y al ministerio; desde el ministerio, no hace falta', () => {
    const partida = nueva();
    const { elemento, verEnElMapa } = montar(partida, 'regiones');
    elemento.querySelector<HTMLElement>('[data-foco="agua-mapa"]')!.click();
    expect(verEnElMapa).toHaveBeenCalledTimes(1);
    expect(elemento.querySelector('[data-ir$="/infraestructuras"]')).not.toBeNull();
    expect(
      montar(partida, 'regiones', undefined, true).elemento.querySelector('[data-ir]'),
    ).toBeNull();
    const [egipto, noruega] = ['EGY', 'NOR'].map((id) => datoVivo(partida, id, 'esfuerzoDelAgua')!);
    expect(egipto!).toBeGreaterThan(noruega! * 5);
  });
});

describe('el agua en el mapa (tarea f49-t3)', () => {
  const mapa = {
    enlacesDeRegiones: (a: string, b: string) => [[[100, 80], a === b ? [100, 80] : [200, 80]]],
  };

  it('marca las regiones secas, con lo que les queda, y deja de hacerlo cuando se recuperan', () => {
    const partida = nueva();
    const abrir = vi.fn();
    const capa = crearAguaMapa(mapa as never, partida, abrir);
    const marcas = () => capa.elemento.querySelectorAll<HTMLElement>('.agua-mapa__marca');
    capa.refrescar();
    expect(marcas()).toHaveLength(0);
    const { agua, infraestructuras } = de(partida);
    const k = Math.max(
      ...agua.guarda.map((_, i) => (infraestructuras.redes.embalses.cap[i]! > 0 ? i : -1)),
    );
    const habia = agua.guarda[k]!;
    agua.guarda[k] = 0;
    agua.falta.campo[k] = 0.3;
    capa.refrescar();
    expect(marcas()).toHaveLength(1);
    expect(marcas()[0]!.title).toMatch(/: falta el 30\s%/);
    expect(marcas()[0]!.hasAttribute('data-cortes')).toBe(true);
    expect(marcas()[0]!.style.transform).toBe('translate(100px, 50px)');
    marcas()[0]!.click();
    expect(abrir).toHaveBeenCalledWith(marcas()[0]!.dataset.region);
    agua.guarda[k] = habia;
    agua.falta.campo[k] = 0;
    capa.refrescar();
    expect(marcas()).toHaveLength(0);
  });

  it('dibuja los trasvases: en obras, sin agua; al abrirse, con el agua que corre', () => {
    const partida = nueva();
    const capa = crearAguaMapa(mapa as never, partida, vi.fn());
    decidirAgua(partida, 'ESP', {
      trasvase: { de: 'ESP-castilla-la-mancha', a: MURCIA, parte: 0.5 },
    });
    capa.refrescar();
    const grupo = () => capa.elemento.querySelector<SVGElement>('[data-trasvase]')!;
    expect(grupo().dataset.como).toBe('obras');
    expect(grupo().querySelector('.trasvases__agua')).toBeNull();
    de(partida).agua.trasvases![0]!.quedan = 0;
    capa.refrescar();
    expect(grupo().dataset.como).toBe('abierto');
    expect(grupo().querySelector('.trasvases__agua')!.getAttribute('d')).toMatch(/^M100/);
    decidirAgua(partida, 'ESP', { cierra: de(partida).agua.trasvases![0]!.id });
    capa.refrescar();
    expect(grupo()).toBeNull();
  });

  it('los cortes, el agua que vuelve y los trasvases tienen su sonido', () => {
    expect(SONIDO_TIPO.faltaAgua).toBe('cortesDeAgua');
    expect(SONIDO_TIPO.vuelveAgua).toBe('vuelveElAgua');
    expect(SONIDO_TIPO.trasvaseListo).toBe('llegaElTrasvase');
  });
});
