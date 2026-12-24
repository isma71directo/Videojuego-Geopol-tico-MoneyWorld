// @vitest-environment happy-dom
/** Política › Población: la pirámide, la proyección y lo que cambia (tarea f35-t1). */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { habitantes } from '../src/sim/demografia';
import { crearPartida, type Partida } from '../src/sim/partida';
import { crearAzar } from '../src/sim/azar';
import { sistemaPoblacion } from '../src/sim/poblacion';
import { sistemaEconomia } from '../src/sim/economia';
import { datosDePoblacion, vistaPoblacion } from '../src/ui/poblacion-vista';

const { paises } = JSON.parse(
  readFileSync('public/data/paises-2010.json', 'utf8'),
) as ConjuntoPaises;
const nueva = (paisId = 'ESP'): Partida =>
  crearPartida(
    {
      paisId,
      dificultad: 'normal',
      eventosHistoricos: true,
      semilla: 7,
      finPorQuiebra: true,
    },
    paises,
  );
function montar(partida: Partida): HTMLElement {
  const { elemento } = vistaPoblacion({ partida });
  document.body.append(elemento);
  return elemento;
}
const texto = (e: Element | null): string => (e?.textContent ?? '').replace(/\s+/g, ' ');

describe('Política › Población', () => {
  beforeEach(() => {
    document.body.replaceChildren();
  });

  it('enseña los habitantes, la pirámide y la proyección a 2030 y 2050', () => {
    const vista = montar(nueva());
    expect(texto(vista.querySelector('.poblacion__cifras'))).toContain('46,6 M');
    expect(vista.querySelectorAll('.piramide__fila')).toHaveLength(17);
    // (De los mayores, arriba, a los niños, abajo.)
    expect(vista.querySelector('.piramide__fila')!.getAttribute('aria-label')).toMatch(/^80\+/);
    const filas = [...vista.querySelectorAll('.poblacion__proyeccion tbody tr')].map(texto);
    expect(filas).toHaveLength(7);
    expect(filas.find((f) => f.startsWith('Trabajadores'))).toMatch(/−\d/);
    expect(texto(vista.querySelector('.poblacion__cambia'))).toContain('Las pensiones costarán');
  });

  it('al elegir 2050, la misma pirámide cambia y deja marcada la de ahora', () => {
    const vista = montar(nueva('JPN'));
    const piramide = vista.querySelector<HTMLElement>('.piramide')!;
    const mayores = () =>
      Number(
        vista
          .querySelector<HTMLElement>('.piramide__lado[data-sexo="m"]')!
          .style.getPropertyValue('--parte'),
      );
    const antes = mayores();
    expect(piramide.hasAttribute('data-marca')).toBe(false);
    vista.querySelector<HTMLButtonElement>('[data-foco="anio-2050"]')!.click();
    expect(vista.querySelector('.piramide')).toBe(piramide);
    expect(piramide.hasAttribute('data-marca')).toBe(true);
    expect(mayores()).toBeGreaterThan(antes * 1.5);
    vista.querySelector<HTMLButtonElement>('[data-foco="anio-ahora"]')!.click();
    expect(mayores()).toBe(antes);
  });

  it('cada mes apunta la población del país del jugador, para los gráficos', () => {
    const partida = nueva();
    const mes = [{ ritmo: 'mensual', fecha: partida.fecha }] as never;
    for (let i = 0; i < 3; i++) {
      sistemaPoblacion(mes, partida, crearAzar(1));
      sistemaEconomia(mes, partida, null as never);
    }
    const { ESP, FRA } = partida.paises;
    expect(ESP!.demografia!.serie!.habitantes).toHaveLength(4);
    expect(FRA!.demografia!.serie).toBeUndefined();
    expect(montar(partida).querySelectorAll('.indicador')).toHaveLength(4);
    // Y la ficha del país enseña los de ahora.
    const datos = datosDePoblacion(ESP, 500_000);
    expect(datos.poblacion).toBe(habitantes(ESP!.demografia!));
    expect(datos.densidad).toBeCloseTo(datos.poblacion! / 500_000, 6);
  });

  it('sin datos de su población, lo dice', () => {
    const partida = nueva();
    delete partida.paises.ESP!.demografia;
    expect(texto(montar(partida))).toBe('No hay datos de la población de este país.');
  });
});
