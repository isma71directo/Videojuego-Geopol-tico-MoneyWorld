// @vitest-environment happy-dom
/** Política › Sanidad: la situación, el modelo sanitario y el personal (Fase 39). */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { consultasAbiertas, cuantosEsperan, escenaHospital } from '../src/av/escena-hospital';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar } from '../src/sim/azar';
import { decidirGobierno, type AccionGobierno } from '../src/sim/gobierno';
import { votarSanidad } from '../src/sim/ley-sanidad';
import { sanidadEnTramite } from '../src/sim/medidas';
import { crearPartida, type Partida } from '../src/sim/partida';
import { el } from '../src/ui/dom';
import { titularDe } from '../src/ui/hechos-vista';
import { contenidoVotacion } from '../src/ui/parlamento-vista';
import {
  vistaModeloSanitario,
  vistaPersonalSanitario,
  vistaSanidad,
  type OpcionesSanidad,
} from '../src/ui/sanidad-vista';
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

function montar(partida: Partida, crear: (opciones: OpcionesSanidad) => VistaRefrescable) {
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

describe('Política › Sanidad', () => {
  beforeEach(() => document.body.replaceChildren());

  it('enseña cómo está y lo que pasaría con menos dinero, sin cambiar el presupuesto', () => {
    const partida = nueva();
    const { elemento, mover, fila } = montar(partida, vistaSanidad);
    expect(texto(elemento.querySelector('.poblacion__cifras'))).toMatch(
      /Espera para una operación\s*63 días.*Esperanza de vida\s*82,\d años.*Médicos por cada 1\.000 hab\.\s*3,7/,
    );
    expect(texto(elemento)).toContain('Las listas de espera están como en 2010');
    expect(texto(elemento)).not.toContain('PIB');
    const antes = fila('espera');
    mover('gasto-sanidad', -0.2);
    expect(fila('espera')).not.toBe(antes);
    expect(elemento.querySelectorAll('[data-medida="espera"] [data-tono="mal"]')).toHaveLength(3);
    expect(elemento.querySelector('[data-ir="ministerio-sanidad/presupuesto"]')).not.toBeNull();
  });

  it('con vacantes, dice lo que alarga la espera', () => {
    const partida = nueva();
    partida.paises.ESP!.sanidad!.vacantes = 0.2;
    const { elemento } = montar(partida, vistaSanidad);
    expect(texto(elemento.querySelector('[data-causa="vacantes"]'))).toMatch(/\+10 %/);
  });

  it('el modelo se elige de una vez o con las palancas, y se presenta como ley', () => {
    const partida = nueva('USA');
    const { elemento, boton, fila, mover, decidir, vista } = montar(partida, vistaModeloSanitario);
    expect(boton('modelo-privado')!.getAttribute('aria-pressed')).toBe('true');
    expect(boton('presentar-sanidad')).toBeNull();
    boton('modelo-publico')!.click();
    expect(boton('modelo-publico')!.getAttribute('aria-pressed')).toBe('true');
    expect(fila('coste')).toMatch(/\+\d/);
    expect(fila('familias')).toMatch(/−\d/);
    mover('palanca-concertada', 0.75);
    mover('palanca-cobertura', 0.5);
    boton('presentar-sanidad')!.click();
    expect(decidir).toHaveBeenCalledWith({ tipo: 'sanidad', cambio: { cobertura: 0.5 } });
    expect(sanidadEnTramite(partida.paises.USA!.gabinete)).not.toBeNull();
    vista.actualizar();
    expect(boton('modelo-publico')!.disabled).toBe(true);
    expect(texto(elemento)).toContain('de 31 % a 50 %');
  });

  it('avisa de la huelga si se quita cobertura', () => {
    const { elemento, mover } = montar(nueva(), vistaModeloSanitario);
    mover('palanca-cobertura', 0.6);
    expect(texto(elemento.querySelector('.sanidad__huelga'))).toMatch(/huelga.*\d+ %/);
  });

  it('las medidas para el personal se aplican sin votar', () => {
    const partida = nueva();
    const { elemento, boton, mover, fila, decidir, vista } = montar(
      partida,
      vistaPersonalSanitario,
    );
    expect(texto(elemento)).toMatch(/Médicos y enfermeros\s*42\d\.?\d* ?/);
    expect(boton('aplicar-personal')).toBeNull();
    mover('palanca-fuera', 1);
    expect(fila('personal')).toMatch(/\+\d/);
    boton('aplicar-personal')!.click();
    expect(decidir).toHaveBeenCalledWith({ tipo: 'personalSanitario', cambio: { fuera: 1 } });
    expect(partida.paises.ESP!.sanidad!.politica.fuera).toBe(1);
    vista.actualizar();
    expect(texto(elemento)).toMatch(/de nuevo desde el \d/);
  });

  it('la votación y su titular dicen lo que cambia', () => {
    const partida = nueva('USA');
    partida.paises.USA!.camara!.vota = false;
    const hecho = votarSanidad(partida, 'USA', { cobertura: 0.6 }, crearAzar(2))!;
    expect(titularDe(hecho)).toMatch(/amplía la sanidad pública$/);
    expect(texto(el('div', {}, ...contenidoVotacion(hecho)))).toContain(
      'Habitantes con sanidad pública: de 31 % a 60 %',
    );
  });

  it('en la sala de espera hay más gente cuanto más larga es la lista', () => {
    expect(cuantosEsperan({ espera: 3 })).toBeGreaterThan(cuantosEsperan({ espera: 1 }));
    expect(cuantosEsperan({ espera: 50 })).toBeLessThan(40);
    expect(consultasAbiertas({ vacantes: 0 })).toBe(4);
    expect(consultasAbiertas({ vacantes: 0.25 })).toBe(1);
    const dibujo = escenaHospital({ pais: 'ESP', espera: 2, vacantes: 0.1 });
    expect(dibujo.querySelectorAll('.escena-hospital__persona')).toHaveLength(
      Number(dibujo.getAttribute('data-esperan')),
    );
  });
});
