// @vitest-environment happy-dom
/** Política › Educación: la situación, el sistema educativo y los profesores (Fase 41). */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar } from '../src/sim/azar';
import { decidirGobierno, type AccionGobierno } from '../src/sim/gobierno';
import { votarEducacion } from '../src/sim/ley-educacion';
import { educacionEnTramite } from '../src/sim/medidas';
import { crearPartida, type Partida } from '../src/sim/partida';
import { el } from '../src/ui/dom';
import {
  deCadaCien,
  NIVELES,
  vistaEducacion,
  vistaProfesores,
  vistaSistemaEducativo,
  type OpcionesEducacion,
} from '../src/ui/educacion-vista';
import { titularDe } from '../src/ui/hechos-vista';
import { contenidoVotacion } from '../src/ui/parlamento-vista';
import type { VistaRefrescable } from '../src/ui/vista-refrescable';

const { paises } = JSON.parse(
  readFileSync('public/data/paises-2010.json', 'utf8'),
) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
let semilla = 11;
const nueva = (paisId = 'ESP'): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: semilla++ },
    paises,
    gobiernos,
  );
const texto = (e: Element | null | undefined): string =>
  (e?.textContent ?? '').replace(/\s+/g, ' ').trim();

function montar(partida: Partida, crear: (opciones: OpcionesEducacion) => VistaRefrescable) {
  const decidir = vi.fn((accion: AccionGobierno) => {
    decidirGobierno(partida, accion, crearAzar(3));
  });
  const vista = crear({ partida, decidir });
  document.body.append(vista.elemento);
  const { elemento } = vista;
  return {
    vista,
    elemento,
    decidir,
    mover(foco: string, valor: number) {
      const mando = elemento.querySelector<HTMLInputElement>(`[data-foco="${foco}"]`)!;
      mando.value = String(valor);
      mando.dispatchEvent(new Event('input'));
      mando.dispatchEvent(new Event('change'));
    },
    fila: (medida: string) => texto(elemento.querySelector(`table [data-medida="${medida}"]`)),
    boton: (foco: string) => elemento.querySelector<HTMLButtonElement>(`[data-foco="${foco}"]`),
  };
}

describe('Política › Educación', () => {
  beforeEach(() => document.body.replaceChildren());

  it('enseña los niveles y lo que pasaría con menos dinero dentro de veinte años', () => {
    const partida = nueva();
    const { elemento, mover, fila } = montar(partida, vistaEducacion);
    expect(texto(elemento.querySelector('.poblacion__cifras'))).toMatch(
      /Abandono de los estudios\s*28,0 %.*Alumnos por profesor\s*11,6/,
    );
    expect(elemento.querySelectorAll('[data-nivel]')).toHaveLength(NIVELES.length);
    expect(texto(elemento.querySelector('[data-nivel="secundaria"]'))).toContain('72');
    expect(texto(elemento)).toContain('El abandono está como en 2010');
    expect(texto(elemento)).not.toContain('PIB');
    expect(texto(elemento)).not.toContain('juego.');
    const antes = fila('produccion');
    mover('gasto-educacion', -0.2);
    expect(fila('produccion')).not.toBe(antes);
    expect(elemento.querySelectorAll('[data-medida="produccion"] [data-tono="mal"]')).toHaveLength(
      3,
    );
    expect(texto(elemento.querySelector('.educacion__efectos'))).toMatch(/−20 %.*Ahora/);
    expect(elemento.querySelector('[data-ir="ministerio-educacion/presupuesto"]')).not.toBeNull();
  });

  it('los niveles se comparan con 2010', () => {
    const { educacion } = nueva().paises.ESP!;
    educacion!.abandono = 0.4;
    expect(deCadaCien(educacion!).secundaria).toEqual([60, 72]);
  });

  it('la ley se presenta con las palancas y avisa de la huelga', () => {
    const partida = nueva();
    const { elemento, boton, fila, mover, decidir, vista } = montar(partida, vistaSistemaEducativo);
    expect(texto(elemento)).not.toContain('juego.');
    expect(boton('presentar-educacion')).toBeNull();
    mover('palanca-obligatoria', 18);
    expect(fila('abandono')).toMatch(/−\d/);
    expect(fila('coste')).toMatch(/\+\d/);
    mover('palanca-concertada', 0.7);
    expect(texto(elemento.querySelector('.sanidad__huelga'))).toMatch(/huelga.*\d+ %/);
    boton('presentar-educacion')!.click();
    expect(decidir).toHaveBeenCalledWith({
      tipo: 'educacion',
      cambio: { obligatoria: 18, concertada: 0.7 },
    });
    expect(educacionEnTramite(partida.paises.ESP!.gabinete)).not.toBeNull();
    vista.actualizar();
    expect(texto(elemento)).toContain('de los 16 a los 18 años');
  });

  it('las medidas se aplican sin votar, y se ven las ayudas en marcha', () => {
    const partida = nueva();
    partida.paises.ESP!.acciones = [{ tipo: 'becas' }] as never;
    const { elemento, boton, mover, fila, decidir, vista } = montar(partida, vistaProfesores);
    expect(texto(elemento)).not.toContain('juego.');
    expect(texto(elemento.querySelector('[data-programa="becas"]'))).toContain('En marcha');
    expect(texto(elemento.querySelector('[data-programa="clasesRefuerzo"]'))).toContain(
      'Sin aplicar',
    );
    expect(boton('aplicar-educacion')).toBeNull();
    mover('palanca-profesores', 0.2);
    expect(fila('nota')).toMatch(/\+\d/);
    boton('aplicar-educacion')!.click();
    expect(decidir).toHaveBeenCalledWith({
      tipo: 'politicaEducativa',
      cambio: { profesores: 0.2 },
    });
    expect(partida.paises.ESP!.educacion!.politica.profesores).toBe(0.2);
    vista.actualizar();
    expect(texto(elemento)).toMatch(/de nuevo desde el \d/);
  });

  it('la votación y su titular dicen lo que cambia', () => {
    const partida = nueva();
    partida.paises.ESP!.camara!.vota = false;
    const hecho = votarEducacion(partida, 'ESP', { obligatoria: 17 }, crearAzar(2))!;
    expect(titularDe(hecho)).toMatch(/aprueba una ley de educación$/);
    expect(texto(el('div', {}, ...contenidoVotacion(hecho)))).toContain(
      'Edad obligatoria: de los 16 a los 17 años',
    );
  });
});
