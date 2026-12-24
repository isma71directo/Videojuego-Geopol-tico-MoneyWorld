// @vitest-environment happy-dom
/** Política › Población › Familias: las medidas, su efecto previsto y la ley (tarea f35-t3). */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar } from '../src/sim/azar';
import { decidirGobierno, type AccionGobierno } from '../src/sim/gobierno';
import { votarFamilias } from '../src/sim/ley-familias';
import { crearPartida, type Partida } from '../src/sim/partida';
import { vistaFamilias } from '../src/ui/familias-vista';
import { cifrasDe, titularDe } from '../src/ui/hechos-vista';
import { contenidoVotacion } from '../src/ui/parlamento-vista';

const { paises } = JSON.parse(
  readFileSync('public/data/paises-2010.json', 'utf8'),
) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
let semilla = 7;
const nueva = (paisId = 'ESP'): Partida =>
  crearPartida(
    {
      paisId,
      dificultad: 'normal',
      eventosHistoricos: true,
      semilla: semilla++,
      finPorQuiebra: true,
    },
    paises,
    gobiernos,
  );
const texto = (e: Element | null | undefined): string =>
  (e?.textContent ?? '').replace(/\s+/g, ' ');

function montar(partida: Partida) {
  const decidir = vi.fn((accion: AccionGobierno) => {
    decidirGobierno(partida, accion, crearAzar(3));
  });
  const vista = vistaFamilias({ partida, decidir });
  document.body.append(vista.elemento);
  const { elemento } = vista;
  return {
    vista,
    elemento,
    decidir,
    mover(medida: string, valor: number) {
      const mando = elemento.querySelector<HTMLInputElement>(`[data-foco="palanca-${medida}"]`)!;
      mando.value = String(valor);
      mando.dispatchEvent(new Event('input'));
      mando.dispatchEvent(new Event('change'));
    },
    fila: (medida: string, tabla = 'migracion__tabla') =>
      texto(elemento.querySelector(`.${tabla} [data-medida="${medida}"]`)),
    boton: (foco: string) => elemento.querySelector<HTMLButtonElement>(`[data-foco="${foco}"]`),
  };
}

describe('Política › Población › Familias', () => {
  beforeEach(() => {
    document.body.replaceChildren();
  });

  it('enseña las medidas de 2010; la planificación familiar, solo donde nacen muchos niños', () => {
    const { elemento, fila, boton } = montar(nueva());
    expect(texto(elemento.querySelector('.poblacion__cifras'))).toMatch(
      /Hijos por mujer\s*1,4.*Nacionales en otros países\s*664 mil/,
    );
    expect(elemento.querySelectorAll('[type="range"]')).toHaveLength(4);
    expect(texto(elemento)).toContain('30 $ al mes');
    expect(fila('gasto')).toBe('Coste añadido0 $—');
    expect(boton('presentar-familias')).toBeNull();
    const nigeria = montar(nueva('NGA'));
    expect(nigeria.boton('palanca-planificacion')).not.toBeNull();
  });

  it('al subir la ayuda se ve lo que cambia en dos años, en 2030 y en 2050, y cómo se votaría', () => {
    const partida = nueva();
    const { mover, fila, boton, decidir, elemento, vista } = montar(partida);
    mover('ayuda', 150);
    expect(fila('nacimientos')).toMatch(/\+\d(,\d)? %$/);
    expect(fila('gasto')).toMatch(/\+[\d.]+ M\$$/);
    expect(fila('nacimientos', 'familias__futuro')).toMatch(/\+\d+(,\d)? %.*\+\d+(,\d)? %$/);
    expect(texto(elemento.querySelector('.votos'))).toContain('Probabilidad');
    boton('presentar-familias')!.click();
    expect(decidir).toHaveBeenCalledWith({ tipo: 'familias', cambio: { ayuda: 150 } });
    vista.actualizar();
    expect(texto(elemento.querySelector('.gob__tramite'))).toMatch(
      /Ley de familias.*Ayuda por hijo: de 30 \$ al mes a 150 \$ al mes/,
    );
    expect(
      elemento.querySelector<HTMLInputElement>('[data-foco="palanca-permiso"]')!.disabled,
    ).toBe(true);
  });

  it('cuenta la ley con sus cambios en la votación y en las noticias', () => {
    const partida = nueva();
    const hecho = votarFamilias(partida, 'ESP', { permiso: 30, guarderias: 0.5 }, crearAzar(3))!;
    const ventana = document.createElement('div');
    ventana.append(...(contenidoVotacion(hecho).filter(Boolean) as Node[]));
    expect(texto(ventana)).toMatch(
      /Ley de familias.*Permiso de nacimiento: de 18 semanas a 30 semanas.*guardería: de 36 % a 50 %/,
    );
    expect(titularDe(hecho)).toMatch(/familias/);
    expect(cifrasDe(hecho).map(({ id }) => id)).toContain('votos');
  });
});
