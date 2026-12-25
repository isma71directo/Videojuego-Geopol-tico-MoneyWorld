// @vitest-environment happy-dom
/** Economía › Trabajo: la ley laboral, su efecto previsto y el pacto (tarea f37-t2). */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar } from '../src/sim/azar';
import { decidirGobierno, type AccionGobierno } from '../src/sim/gobierno';
import { pactar } from '../src/sim/pactos';
import { votarLaboral } from '../src/sim/ley-laboral';
import { laboralEnTramite } from '../src/sim/medidas';
import { crearPartida, type Partida } from '../src/sim/partida';
import { olvidarCitar, prepararReuniones } from '../src/ui/citar-vista';
import { titularDe } from '../src/ui/hechos-vista';
import { vistaLaboral } from '../src/ui/laboral-vista';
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
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: semilla++ },
    paises,
    gobiernos,
  );
const texto = (e: Element | null | undefined): string =>
  (e?.textContent ?? '').replace(/\s+/g, ' ').trim();

function montar(partida: Partida) {
  const decidir = vi.fn((accion: AccionGobierno) => {
    decidirGobierno(partida, accion, crearAzar(3));
  });
  prepararReuniones({ partida, decidir: vi.fn() });
  const vista = vistaLaboral({ partida, decidir });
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
    fila: (medida: string) =>
      texto(elemento.querySelector(`.migracion__tabla [data-medida="${medida}"]`)),
    boton: (foco: string) => elemento.querySelector<HTMLButtonElement>(`[data-foco="${foco}"]`),
    pacto: (quien = '') =>
      texto(elemento.querySelector(quien ? `[data-quien="${quien}"]` : '.laboral__pacto')),
  };
}

describe('Economía › Trabajo › Ley laboral', () => {
  beforeEach(() => {
    olvidarCitar();
    document.body.replaceChildren();
  });

  it('enseña los salarios y las nueve medidas de 2010, sin nada que presentar', () => {
    const { elemento, fila, boton, pacto } = montar(nueva());
    expect(texto(elemento.querySelector('.poblacion__cifras'))).toMatch(
      /Salario medio al mes\s*3\.\d{3} \$.*Fuerza de los sindicatos\s*48 de 100/,
    );
    expect(elemento.querySelectorAll('[type="range"]')).toHaveLength(9);
    expect(texto(elemento)).toContain('40 horas');
    expect(fila('paro')).toMatch(/—$/);
    expect(boton('presentar-laboral')).toBeNull();
    expect(pacto()).toBe('');
    // Donde no hay salario mínimo se dice, y donde hay mucho empleo informal, también.
    expect(texto(montar(nueva('DEU')).elemento)).toContain('Sin salario mínimo');
    expect(texto(montar(nueva('NGA')).elemento)).toContain('empleo es informal');
  });

  it('subir mucho el salario mínimo: suben los salarios bajos y el paro', () => {
    const { mover, fila, boton, decidir, elemento, vista } = montar(nueva());
    mover('minimo', 0.6);
    expect(fila('bajo')).toMatch(/\+\d+(,\d)? %$/);
    expect(fila('paro')).toMatch(/\+\d(,\d)?$/);
    // En la escala de los salarios, la marca del mínimo va de donde estaría a donde llegaría.
    const marca = elemento.querySelector<HTMLElement>('[data-marca="minimo"]')!;
    expect(parseFloat(marca.style.left)).toBeGreaterThan(
      1.7 * parseFloat(marca.style.getPropertyValue('--de')),
    );
    expect(elemento.querySelector('[data-medida="paro"] [data-tono="mal"]')).not.toBeNull();
    boton('presentar-laboral')!.click();
    expect(decidir).toHaveBeenCalledWith({ tipo: 'laboral', cambio: { minimo: 0.6 } });
    vista.actualizar();
    expect(texto(elemento.querySelector('.gob__tramite'))).toContain(
      'Salario mínimo: de 30 % a 60 %',
    );
    expect(boton('palanca-minimo')!.disabled).toBe(true);
  });

  it('una reforma que molesta a los sindicatos avisa de la huelga y se puede llevar a una reunión', () => {
    const partida = nueva();
    const { mover, boton, pacto, decidir } = montar(partida);
    mover('despido', 15);
    expect(pacto('sindicatos')).toMatch(/Opinión del Gobierno con esta ley: −\d/);
    expect(pacto('empresarios')).toMatch(/Opinión del Gobierno con esta ley: \+\d/);
    expect(pacto()).toMatch(/Probabilidad de huelga general si se aprueba: \d+ %/);
    // Al reunirse, la ley queda preparada para enseñarla.
    boton('reunirse-sindicatos')!.click();
    expect(decidir).toHaveBeenCalledWith({
      tipo: 'laboral',
      cambio: { despido: 15 },
      borrador: true,
    });
    expect(partida.paises.ESP!.laboral!.borrador).toEqual({ despido: 15 });
  });

  it('una ley pactada lo dice; si después se cambia a peor, avisa de que el pacto se rompe', () => {
    const partida = nueva();
    const laboral = partida.paises.ESP!.laboral!;
    laboral.borrador = { despido: 30 };
    pactar(partida.paises.ESP!, 'laboral', 'sindicatos', partida.fecha);
    // (La ley preparada sigue ahí al abrir la pantalla.)
    const { mover, boton, pacto } = montar(partida);
    expect(pacto('sindicatos')).toContain('Pactada hasta el 1 de julio de 2010');
    expect(pacto()).toContain('No se espera una huelga');
    mover('despido', 5);
    expect(pacto('sindicatos')).toContain('se rompe el pacto');
    mover('despido', 30);
    boton('presentar-laboral')!.click();
    expect(laboralEnTramite(partida.paises.ESP!.gabinete)!.pactos).toEqual(['sindicatos']);
  });

  it('la votación y la noticia dicen lo que cambia', () => {
    const partida = nueva();
    partida.paises.ESP!.camara!.vota = false;
    const hecho = votarLaboral(partida, 'ESP', { minimo: 0.4 }, crearAzar(1))!;
    expect(titularDe(hecho)).toContain('protege más a los trabajadores');
    const ventana = document.createElement('div');
    ventana.append(...contenidoVotacion(hecho).filter((x): x is HTMLElement => !!x));
    expect(texto(ventana)).toContain('Salario mínimo: de 30 % a 40 %');
  });
});
