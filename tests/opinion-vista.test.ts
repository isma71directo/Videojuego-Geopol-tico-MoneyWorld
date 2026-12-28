// @vitest-environment happy-dom
/** Las pantallas de la opinión pública (Fase 64, tarea f64-t3). */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar } from '../src/sim/azar';
import { cambiarPopularidad } from '../src/sim/acontecimientos';
import { MODOS_HABLAR } from '../src/sim/decidir-opinion';
import { sumarMeses } from '../src/sim/efectos';
import { sistemaOpinion } from '../src/sim/opinion';
import { crearPartida, type Partida } from '../src/sim/partida';
import { PREOCUPACIONES } from '../src/sim/preocupaciones';
import { cerrarVentanas } from '../src/ui/componentes/ventana';
import { desplegableDe, lineasDe, quitarDesplegables } from '../src/ui/desplegables';
import { ponerDesplegables } from '../src/ui/desplegables-partida';
import { entradasDe } from '../src/ui/entradas-agenda';
import { vistaHablar } from '../src/ui/hablar-vista';
import { detalleDe, titularDe } from '../src/ui/hechos-vista';
import {
  mirarPreocupacion,
  pasarLosMeses,
  porPreocupa,
  vistaPopularidad,
  vistaPreocupa,
  vistaTemas,
} from '../src/ui/opinion-vista';

const { paises } = JSON.parse(
  readFileSync('public/data/paises-2010.json', 'utf8'),
) as ConjuntoPaises;
const gobiernos = JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')).paises;
let partida: Partida;
beforeEach(() => {
  partida = crearPartida(
    { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: false, semilla: 3 },
    paises,
    gobiernos,
  );
  for (let i = 1; i <= 4; i++) {
    partida.paises.ESP!.economia!.paro += 0.5;
    sistemaOpinion(
      [{ ritmo: 'mensual', fecha: sumarMeses('2010-01-01', i) }],
      partida,
      crearAzar(1),
    );
  }
  partida.fecha = '2010-05-02';
});
afterEach(() => {
  vi.useRealTimers();
  cerrarVentanas();
  quitarDesplegables();
  document.body.replaceChildren();
});
const esp = () => partida.paises.ESP!;
const sinHuecos = /juego\.|undefined|NaN|PIB|\{/;

describe('lo que más preocupa', () => {
  it('la lista va de más a menos y lleva a cada tema', () => {
    const verPreocupacion = vi.fn();
    const { elemento } = vistaTemas({ partida, verPreocupacion });
    const filas = [...elemento.querySelectorAll<HTMLElement>('[data-preocupa]')];
    expect(filas).toHaveLength(12);
    expect(filas[0]!.dataset.preocupa).toBe('paro');
    expect(filas.map((x) => x.dataset.preocupa)).toEqual(porPreocupa(partida).slice(0, 12));
    expect(elemento.textContent).not.toMatch(sinHuecos);
    filas[1]!.click();
    expect(verPreocupacion).toHaveBeenCalled();
    const una = vistaPreocupa({ partida }).elemento;
    expect(una.querySelector('h3')!.textContent).toBe(
      filas[1]!.querySelector('strong')!.textContent,
    );
  });

  it('el gráfico animado pasa los meses uno a uno y acaba en el de hoy', () => {
    vi.useFakeTimers();
    const { elemento } = vistaTemas({ partida });
    document.body.append(elemento);
    const lista = elemento.querySelector<HTMLElement>('.opinion__lista')!;
    const dice = document.createElement('small');
    const acaba = vi.fn();
    const { serie, base } = esp().opinion!;
    pasarLosMeses(lista, serie!.nombran, base, partida.fecha, dice, acaba, 100);
    expect(lista.classList.contains('opinion__lista--pasa')).toBe(true);
    expect(dice.textContent).toMatch(/ene|dic/);
    expect(lista.children).toHaveLength(12);
    vi.advanceTimersByTime(250);
    expect(acaba).not.toHaveBeenCalled();
    vi.advanceTimersByTime(600);
    expect(acaba).toHaveBeenCalledOnce();
    expect(dice.textContent).toBe('');
  });

  it('cada tema dice de qué depende, a quién le preocupa y dónde se decide', () => {
    for (const p of PREOCUPACIONES) {
      mirarPreocupacion(partida, p);
      const { elemento } = vistaPreocupa({ partida });
      expect(elemento.textContent, p).not.toMatch(sinHuecos);
      expect(elemento.querySelectorAll('[data-ir]').length, p).toBeGreaterThan(0);
      expect(elemento.querySelectorAll('[data-grupo]'), p).toHaveLength(6);
    }
  });
});

it('la popularidad dice qué la mueve, lo que se recuerda y la nota de los ministros', () => {
  const hecho = { id: 'h1', pais: 'ESP', tipo: 'huelga', fecha: '2010-04-10', intensidad: 3 };
  esp().historial = [hecho as never];
  cambiarPopularidad(esp(), 'h1', -3);
  const { elemento } = vistaPopularidad({ partida });
  expect(elemento.textContent).not.toMatch(sinHuecos);
  const suya = elemento.querySelector('[data-lista="hechos"] [data-que="h1"]')!;
  expect(suya.querySelector('b')!.textContent).toBe('−3');
  expect(elemento.querySelectorAll('[data-ministerio]').length).toBeGreaterThan(10);
  expect(elemento.querySelector('[data-ir="consejo/ministros"]')).toBeTruthy();
});

describe('hablar de un tema', () => {
  it('se ve la probabilidad y lo que pasa si sale bien o mal, y se manda lo decidido', () => {
    mirarPreocupacion(partida, 'sanidad');
    const decidir = vi.fn();
    const { elemento } = vistaHablar({ partida, decidir });
    for (const modo of MODOS_HABLAR) {
      const b = [...elemento.querySelectorAll<HTMLButtonElement>('.acciones-dip__opciones button')];
      b[MODOS_HABLAR.indexOf(modo)]!.click();
      expect(elemento.querySelectorAll('[data-suerte]')).toHaveLength(2);
      expect(elemento.textContent).not.toMatch(sinHuecos);
    }
    elemento.querySelector<HTMLButtonElement>('[data-foco="programar-discurso"]')!.click();
    expect(decidir).toHaveBeenCalledWith({
      tipo: 'opinion',
      accion: { discurso: { sobre: 'sanidad', como: 'restar', desde: '2010-05-04' } },
    });
  });

  it('el que está en la agenda se ve y se puede anular', () => {
    const discurso = { id: 'd', sobre: 'paro', como: 'defender', desde: '2010-05-20' } as const;
    esp().opinion!.discurso = discurso;
    const decidir = vi.fn();
    const { elemento } = vistaHablar({ partida, decidir });
    elemento.querySelector<HTMLButtonElement>('[data-foco="anular-discurso"]')!.click();
    expect(decidir).toHaveBeenCalledWith({ tipo: 'opinion', accion: { anular: 'd' } });
    expect(entradasDe(partida).some((x) => x.texto === 'Discurso del líder sobre el paro')).toBe(
      true,
    );
    expect(
      vistaTemas({ partida }).elemento.querySelector('[data-parte="habla"]')!.textContent,
    ).toContain('Paro: discurso en la agenda');
  });

  it('las noticias de cada discurso tienen su texto', () => {
    for (const como of MODOS_HABLAR)
      for (const bien of [true, false]) {
        const hecho = {
          ...{ id: 'x', pais: 'ESP', tipo: 'discursoTema', fecha: '2010-05-01', intensidad: 1 },
          discurso: { sobre: 'vivienda', como, bien, lider: bien ? 2 : -2 },
        } as never;
        expect(titularDe(hecho)).toContain('la vivienda');
        expect(`${titularDe(hecho)} ${detalleDe(hecho)}`).not.toMatch(sinHuecos);
      }
  });
});

it('la lista de Sociedad enseña lo que más preocupa, con sus pestañas', () => {
  ponerDesplegables(partida);
  const d = desplegableDe('sociedad')!;
  const [paro] = lineasDe(d).filter((l) => l.id.startsWith('tema-'));
  expect(paro).toMatchObject({ id: 'tema-paro', nombre: 'Paro' });
  d.elegir('tema-paro');
  expect(d.pestanas!(d.elegida())).toEqual(['preocupa', 'hablar']);
  d.elegir('jubilados');
  expect(d.pestanas!(d.elegida())).toEqual(['grupo', 'gestos']);
  // Uno que no está entre los seis primeros también se ve si se está mirando.
  const ultimo = porPreocupa(partida).at(-1)!;
  d.elegir(`tema-${ultimo}`);
  expect(lineasDe(d).some((l) => l.id === `tema-${ultimo}`)).toBe(true);
});
