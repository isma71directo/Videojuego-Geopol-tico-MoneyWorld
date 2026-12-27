// @vitest-environment happy-dom
/** Mundo › Diplomacia (Fase 58, tarea f58-t3): las relaciones, los países prioritarios, lo que se dice y la imagen. */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { Acontecimiento } from '../src/sim/acontecimientos';
import { decidirImagen, type AccionImagen } from '../src/sim/decidir-imagen';
import { sumarMeses } from '../src/sim/efectos';
import { MOTIVOS_IMAGEN, mesDeImagen, partesDeLaImagen } from '../src/sim/imagen';
import { crearPartida, type Partida } from '../src/sim/partida';
import {
  apuntarEntre,
  NIVELES_RELACION,
  partesDeLaRelacion,
  relacionesDe,
} from '../src/sim/relaciones';
import { mirarRelacion, vistaImagen, vistaPais, vistaRelaciones } from '../src/ui/diplomacia-vista';
import { capaPorId, entradasLeyenda } from '../src/map/capas';
import { nombreMotivoImagen } from '../src/ui/nombres-diplomacia';
import { textoEntrada, textoValorCapa } from '../src/ui/leyenda';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
const base = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 58 },
  conjunto.paises,
  gobiernos,
);
let n = 0;
const nueva = (): Partida => ({ ...structuredClone(base), id: `d${++n}` });
/** Una clave de texto sin traducir, o algo sin rellenar. */
const SUELTO = /juego\.|\{\w+\}|undefined|NaN|\bPIB\b/;

type Vista = typeof vistaRelaciones;
function abrir(vista: Vista, partida: Partida, verEnElMapa = vi.fn(), verPais = vi.fn()) {
  const decidir = vi.fn(({ accion }: { accion: AccionImagen }) => {
    decidirImagen(partida, 'ESP', accion);
    return Promise.resolve(true);
  });
  const { elemento } = vista({
    ...{ partida, decidir, verEnElMapa, verPais },
  } as unknown as Parameters<Vista>[0]);
  document.body.replaceChildren(elemento);
  return {
    elemento,
    decidir,
    verEnElMapa,
    verPais,
    pulsar: (que: string) => elemento.querySelector<HTMLElement>(que)!.click(),
    parte: (que: string) => elemento.querySelector<HTMLElement>(`[data-parte="${que}"]`)!,
  };
}
const confirmar = async (): Promise<void> => {
  await vi.waitFor(() =>
    expect(document.querySelector('dialog, [role="alertdialog"]')).toBeTruthy(),
  );
  const botones = [
    ...document.querySelectorAll<HTMLButtonElement>('dialog button, [role="alertdialog"] button'),
  ];
  botones.find((b) => /Pagar|Quitar/.test(b.textContent ?? ''))!.click();
  await Promise.resolve();
};
const pasa = (partida: Partida, pais: string): void => {
  partida.paises[pais]!.historial = [
    {
      ...{ id: `h-${pais}`, tipo: 'disturbios', pais, fecha: partida.fecha, intensidad: 4 },
      ...{ lugar: 0, fallecidos: 0, danos: 0, coste: 0, pib: 0, popularidad: 0 },
      emergencia: { opcion: 'reprimir' },
    } as unknown as Acontecimiento,
  ];
};

beforeEach(() => document.body.replaceChildren());

describe('las relaciones', () => {
  it('enseña los más cercanos y los más alejados, y de dónde sale cada punto', () => {
    const partida = nueva();
    const { elemento, parte, pulsar, verPais } = abrir(vistaRelaciones, partida);
    const lista = relacionesDe(partida, 'ESP');
    const filas = [...parte('conQuien').querySelectorAll<HTMLElement>('.diplomacia__fila')];
    expect(filas).toHaveLength(16);
    expect(filas[0]!.dataset.pais).toBe(lista[0]!.pais);
    expect(filas[8]!.dataset.pais).toBe(lista.at(-1)!.pais);
    pulsar(`[data-foco="relacion-${lista.at(-1)!.pais}"]`);
    // (Al pulsar un país se abre el suyo.)
    expect(verPais).toHaveBeenCalledWith('relacion');
    const suyo = abrir(vistaPais, partida).parte('pais');
    expect(suyo.dataset.pais).toBe(lista.at(-1)!.pais);
    expect(suyo.querySelectorAll('.diplomacia__partes li')).toHaveLength(
      partesDeLaRelacion(partida, 'ESP', lista.at(-1)!.pais).filter((x) => Math.round(x.puntos))
        .length,
    );
    expect(elemento.textContent).not.toMatch(SUELTO);
  });
  it('todos los países tienen sus textos', () => {
    const partida = nueva();
    apuntarEntre(partida, 'ESP', 'MAR', { tipo: 'critica', puntos: -6, meses: 24 });
    for (const pais of ['USA', 'RUS', 'MAR', 'GEO', 'ISR', 'VEN', 'IND', 'COD', 'NOR']) {
      mirarRelacion(partida, pais);
      const { elemento, parte } = abrir(vistaPais, partida);
      expect(parte('pais').dataset.pais).toBe(pais);
      expect(elemento.textContent, pais).not.toMatch(SUELTO);
    }
    mirarRelacion(partida, 'MAR');
    expect(abrir(vistaPais, partida).parte('pais').textContent).toContain('Una crítica en público');
  });
  it('se da prioridad a un país, y para quitarla se pregunta antes', async () => {
    const partida = nueva();
    mirarRelacion(partida, 'MAR');
    const pais = abrir(vistaPais, partida);
    expect(pais.parte('pais').textContent).toContain('Molesta a');
    pais.pulsar('[data-foco="prioridad"]');
    expect(partida.paises.ESP!.imagen!.prioritarios).toEqual({ MAR: partida.fecha });
    const { pulsar, parte } = abrir(vistaRelaciones, partida);
    expect(parte('prioritarios').textContent).not.toMatch(SUELTO);
    expect(parte('prioritarios').querySelectorAll('li[data-pais]')).toHaveLength(1);
    pulsar('[data-parte="prioritarios"] [data-foco="sin-prioridad-MAR"]');
    expect(partida.paises.ESP!.imagen!.prioritarios).toBeDefined();
    await confirmar();
    await vi.waitFor(() => expect(partida.paises.ESP!.imagen!.prioritarios).toBeUndefined());
  });
  it('se habla una vez de lo que pasa fuera, viendo antes lo que cambia', () => {
    const partida = nueva();
    pasa(partida, 'EGY');
    const { pulsar, parte, decidir } = abrir(vistaRelaciones, partida);
    const favor = parte('mundo').querySelector('[data-foco="dice-h-EGY-favor"]')!;
    expect(favor.querySelectorAll('[data-tono="bien"]')).toHaveLength(1);
    expect(favor.querySelectorAll('[data-tono="mal"]')).toHaveLength(1);
    pulsar('[data-foco="dice-h-EGY-contra"]');
    expect(decidir).toHaveBeenCalledOnce();
    expect(parte('mundo').querySelector('button')).toBeNull();
    expect(parte('mundo').textContent).toContain('ha criticado');
    expect(parte('mundo').textContent).not.toMatch(SUELTO);
  });
  it('se ven en el mapa las propias o las del otro país', () => {
    const partida = nueva();
    mirarRelacion(partida, 'RUS');
    const todas = abrir(vistaRelaciones, partida);
    todas.pulsar('[data-foco="relaciones-mapa"]');
    expect(todas.verEnElMapa.mock.calls).toEqual([['ESP']]);
    const suyas = abrir(vistaPais, partida);
    suyas.pulsar('[data-foco="pais-mapa"]');
    expect(suyas.verEnElMapa.mock.calls).toEqual([['RUS']]);
  });
});

describe('la imagen', () => {
  it('al empezar no la ha cambiado nada', () => {
    const { elemento, parte } = abrir(vistaImagen, nueva());
    expect(parte('nota').textContent).toContain('77 / 100');
    expect(parte('porque').querySelector('li')).toBeNull();
    expect(elemento.textContent).not.toMatch(SUELTO);
  });
  it('enseña por qué cambia, para qué sirve y cómo ha ido', () => {
    const partida = nueva();
    pasa(partida, 'ESP');
    for (let i = 0; i < 6; i++) {
      partida.fecha = sumarMeses(partida.fecha, 1);
      mesDeImagen(partida);
    }
    const { elemento, parte } = abrir(vistaImagen, partida);
    expect(parte('porque').querySelectorAll('li')).toHaveLength(
      partesDeLaImagen(partida, 'ESP').length,
    );
    expect(parte('nota').querySelector('svg')).toBeTruthy();
    expect(parte('sirve').querySelectorAll('[data-tono="mal"]').length).toBeGreaterThan(1);
    expect(elemento.textContent).not.toMatch(SUELTO);
  });
  it('una campaña se confirma antes de pagarla', async () => {
    const partida = nueva();
    const { pulsar, parte } = abrir(vistaImagen, partida);
    pulsar('[data-foco="campana-2"]');
    expect(partida.paises.ESP!.imagen!.campana).toBeUndefined();
    await confirmar();
    await vi.waitFor(() => expect(partida.paises.ESP!.imagen!.campana?.nivel).toBe(2));
    expect(parte('campanas').querySelector('button')).toBeNull();
    expect(parte('campanas').textContent).not.toMatch(SUELTO);
  });
  it('todos los motivos y los niveles tienen nombre', () => {
    for (const motivo of MOTIVOS_IMAGEN) expect(nombreMotivoImagen(motivo)).not.toMatch(SUELTO);
    const textos = JSON.parse(readFileSync('src/i18n/es.json', 'utf8')).juego.diplomacia;
    for (const nivel of NIVELES_RELACION) expect(textos.niveles[nivel]).toBeTruthy();
  });
  it('la capa del mapa dice los puntos con su signo', () => {
    const capa = capaPorId('relaciones')!;
    expect(textoValorCapa(capa, 61.2)).toBe('+61 puntos');
    expect(textoValorCapa(capa, -40)).toBe('−40 puntos');
    expect(entradasLeyenda(capa).map((x) => textoEntrada(capa, x))[0]).toBe('Aliado: 60 o más');
  });
});
