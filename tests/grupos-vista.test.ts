// @vitest-environment happy-dom
/** Política › Sociedad › Grupos sociales: la lista y lo de cada grupo (Fase 63, tarea f63-t2). */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { NOMBRES_ICONOS } from '../src/av/iconos';
import { GRUPOS_SOCIALES, sistemaGrupos } from '../src/sim/grupos';
import { crearPartida, type Partida } from '../src/sim/partida';
import { TEMAS } from '../src/sim/temas-sociales';
import { desplegableDe, GENERAL, lineasDe, quitarDesplegables } from '../src/ui/desplegables';
import { ponerDesplegables } from '../src/ui/desplegables-partida';
import { mirarGrupo, porPeso, vistaGrupo, vistaGrupos } from '../src/ui/grupos-vista';
import {
  dondeSeDecide,
  ICONO_GRUPO,
  losDelGrupo,
  loQuePide,
  nombreTema,
} from '../src/ui/nombres-grupos';
import { APARTADOS, pestanasDe } from '../src/ui/secciones';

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
});
const grupos = () => partida.paises.ESP!.grupos!;

describe('la lista de los grupos', () => {
  it('salen los diecisiete, de más a menos peso, con cuántos son y cómo están', () => {
    const ver = vi.fn();
    const { elemento } = vistaGrupos({ partida, verGrupo: ver });
    const filas = [...elemento.querySelectorAll<HTMLElement>('.grupos__fila')];
    expect(filas.map((f) => f.dataset.grupo)).toEqual(porPeso(partida));
    expect(filas).toHaveLength(17);
    const jubilados = filas.find((f) => f.dataset.grupo === 'jubilados')!;
    expect(jubilados.textContent).toMatch(/7\.\d{3}\.\d{3} · 17\s%/);
    expect(jubilados.querySelector('.grupos__n')!.textContent).toBe(
      String(Math.round(grupos().contento.jubilados)),
    );
    jubilados.click();
    expect(ver).toHaveBeenCalledOnce();
    expect(vistaGrupo({ partida }).elemento.querySelector('h3')!.textContent).toBe('Jubilados');
    expect(elemento.textContent).not.toContain('PIB');
  });

  it('están en la lista de la izquierda, con su cifra', () => {
    ponerDesplegables(partida);
    const lista = desplegableDe('sociedad')!;
    // (Lo que preocupa, de la Fase 64, va en su propio grupo de líneas.)
    const lineas = lineasDe(lista).filter((l) => !l.id.startsWith('tema-'));
    expect(lineas[0]!.id).toBe(GENERAL);
    expect(lineas.slice(1).map((l) => l.id)).toEqual(porPeso(partida));
    expect(lineas.every((l) => l.id === GENERAL || Number(l.detalle) > 0)).toBe(true);
    lista.elegir('jovenes');
    expect(lista.elegida()).toBe('jovenes');
    quitarDesplegables();
  });
});

describe('un grupo', () => {
  it('se ve por qué está así, lo que quiere, con dónde se decide, y lo que hace', () => {
    for (const grupo of GRUPOS_SOCIALES) {
      mirarGrupo(partida, grupo);
      const { elemento } = vistaGrupo({ partida });
      for (const parte of ['quienes', 'porque', 'quiere', 'hace']) {
        expect(elemento.querySelector(`[data-parte="${parte}"]`), `${grupo} ${parte}`).toBeTruthy();
      }
      expect(elemento.querySelectorAll('.grupos__motivos > li').length).toBeGreaterThanOrEqual(5);
      expect(elemento.textContent, grupo).not.toMatch(/juego\.|undefined|NaN|PIB/);
      expect(elemento.querySelector('[data-que="ahora"]')!.textContent).toContain('nada');
    }
  });

  it('si los trabajadores están muy descontentos, se dice lo que hacen', () => {
    grupos().contento.trabajadores = 12;
    mirarGrupo(partida, 'trabajadores');
    const ahora = vistaGrupo({ partida }).elemento.querySelector('[data-que="ahora"]')!;
    expect(ahora.textContent).toMatch(/producción del país cambia un −1,6\s%/);
    expect(ahora.textContent).toContain('protestas son un');
  });

  it('con unos meses ya pasados sale el gráfico', () => {
    mirarGrupo(partida, 'parados');
    expect(vistaGrupo({ partida }).elemento.querySelector('[data-parte="evolucion"]')).toBeNull();
    for (let i = 0; i < 4; i++)
      sistemaGrupos([{ ritmo: 'mensual', fecha: partida.fecha }], partida, null as never);
    expect(grupos().serie!.parados).toHaveLength(5);
    expect(partida.paises.FRA!.grupos!.serie).toBeUndefined();
    expect(vistaGrupo({ partida }).elemento.querySelector('[data-parte="evolucion"]')).toBeTruthy();
  });

  it('todos los temas y los grupos tienen su texto, su icono y una pantalla que existe', () => {
    for (const tema of TEMAS) {
      expect(nombreTema(tema)).not.toContain('juego.');
      expect(loQuePide(tema, false)).not.toContain('juego.');
      const [elemento, pestana] = dondeSeDecide(tema).split('/') as [string, string];
      expect(
        APARTADOS.some((a) => (a.elementos as readonly string[]).includes(elemento)),
        tema,
      ).toBe(true);
      if (!elemento.startsWith('ministerio-'))
        expect(
          pestanasDe(elemento).map((p) => p.id),
          tema,
        ).toContain(pestana);
    }
    expect(loQuePide('religion', true)).not.toBe(loQuePide('religion', false));
    for (const grupo of GRUPOS_SOCIALES) {
      expect(NOMBRES_ICONOS).toContain(ICONO_GRUPO[grupo]);
      expect(losDelGrupo(grupo)).not.toContain('juego.');
    }
    expect(new Set(Object.values(ICONO_GRUPO)).size).toBe(17);
  });
});
