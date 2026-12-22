// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { graficoLineas } from '../src/ui/componentes/graficos';
import { anguloDe, crearMedidorTipos, maximoDelMedidor } from '../src/ui/componentes/medidor-tipos';

describe('medidor de los tipos de interés (tarea f26-t4)', () => {
  it('la escala deja sitio por encima y la aguja va de izquierda a derecha', () => {
    expect(maximoDelMedidor([0.25])).toBe(5);
    expect(maximoDelMedidor([5, 1])).toBe(10);
    expect(maximoDelMedidor([45])).toBe(60);
    expect(maximoDelMedidor([99])).toBe(100);
    expect(anguloDe(0, 10)).toBe(-90);
    expect(anguloDe(5, 10)).toBe(0);
    expect(anguloDe(50, 10)).toBe(90);
  });

  it('al ponerse al día mueve la misma aguja, y al probar otro tipo queda la sombra', () => {
    const { elemento, poner } = crearMedidorTipos({ tipo: 1 });
    const aguja = elemento.querySelector<SVGElement>('.medidor-tipos__aguja')!;
    const sombra = elemento.querySelector('.medidor-tipos__sombra')!;
    const marca = elemento.querySelector('.medidor-tipos__recomendado')!;
    expect(aguja.style.transform).toBe('rotate(-54.00deg)');
    expect(sombra.getAttribute('visibility')).toBe('hidden');
    expect(marca.getAttribute('visibility')).toBe('hidden');
    poner({ tipo: 1, prueba: 2.5, recomendado: 3 });
    expect(elemento.querySelector('.medidor-tipos__aguja')).toBe(aguja);
    expect(aguja.style.transform).toBe('rotate(0.00deg)');
    expect(sombra.getAttribute('visibility')).toBe('visible');
    expect(marca.getAttribute('visibility')).toBe('visible');
    expect(elemento.getAttribute('aria-label')).toBe(
      'Tipo de interés: 2,50 %. Recomendado: 3,00 %',
    );
  });
});

describe('gráficos que avanzan mes a mes (tarea f26-t4)', () => {
  const grafico = (latido: boolean, puntos = 4) =>
    graficoLineas({
      titulo: 'Paro',
      series: [
        { nombre: 'España', puntos: Array.from({ length: puntos }, (_, i) => [i, i * 2] as const) },
      ],
      latido,
    });

  it('solo se dibuja el último tramo, y el punto sale del mes anterior', () => {
    const quieto = grafico(false);
    const avanza = grafico(true);
    expect(quieto.querySelector('.grafico__tramo')).toBeNull();
    const largo = (g: HTMLElement) =>
      g.querySelector('.grafico__linea')!.getAttribute('d')!.match(/[ML]/g)!.length;
    expect(largo(quieto)).toBe(4);
    expect(largo(avanza)).toBe(3);
    expect(avanza.querySelector('.grafico__tramo')!.getAttribute('d')).toMatch(/^M.*L[^L]*$/);
    const punto = avanza.querySelector('.grafico__punto--latido')!;
    expect(punto.getAttribute('style')).toMatch(/--desde-x: -\d+(\.\d+)?px; --desde-y: \d/);
  });

  it('con un solo mes no hay tramo', () => {
    expect(grafico(true, 1).querySelector('.grafico__tramo')).toBeNull();
  });
});
