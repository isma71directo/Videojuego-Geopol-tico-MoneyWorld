/** Economía › Moneda y los nombres de las monedas (tarea f27-t2). */
// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import config from '../src/sim/config/moneda.json';
import es from '../src/i18n/es.json';
import { crearPartida, type Partida } from '../src/sim/partida';
import { decidirMoneda, type AccionMoneda } from '../src/sim/politica-cambiaria';
import { decidirSalida, type AccionUnion } from '../src/sim/salida-union';
import { valorMesAMes } from '../src/ui/moneda-graficos';
import { pendientesDeLaMoneda, refrescarMoneda, vistaMoneda } from '../src/ui/moneda-vista';
import {
  cambioDeValor,
  monedaEnUnaLinea,
  nombreMoneda,
  simboloDibujado,
  simboloMoneda,
  textoCambio,
} from '../src/ui/nombres-moneda';

const leer = (ruta: string) => JSON.parse(readFileSync(resolve(ruta), 'utf8'));
const paises = leer('public/data/paises-2010.json') as ConjuntoPaises;
const gobiernos = leer('public/data/gobiernos-2010.json').paises;
const original = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 3 },
  paises.paises,
  gobiernos,
);

function abrir(paisId: string, preparar?: (partida: Partida) => void) {
  const partida = structuredClone(original);
  partida.jugador = { ...partida.jugador, paisId };
  preparar?.(partida);
  const decidir = vi.fn((accion: AccionMoneda | AccionUnion) => {
    if (accion.tipo === 'salir' || accion.tipo === 'quedarse') {
      decidirSalida(partida, paisId, accion);
    } else decidirMoneda(partida, paisId, accion);
    refrescarMoneda();
  });
  const elemento = vistaMoneda({ partida, decidir });
  document.body.replaceChildren(elemento);
  const pulsar = (texto: string): void => {
    const b = [...elemento.querySelectorAll('button')].find((x) => x.textContent === texto);
    if (!b) throw new Error(`No está el botón «${texto}»`);
    b.click();
  };
  const mover = (valor: number): void => {
    const mando = elemento.querySelector<HTMLInputElement>('.deslizador__control')!;
    mando.value = String(valor);
    mando.dispatchEvent(new Event('input', { bubbles: true }));
    mando.dispatchEvent(new Event('change', { bubbles: true }));
  };
  return { partida, elemento, decidir, pulsar, mover };
}

beforeEach(() => document.body.replaceChildren());

describe('los nombres de las monedas', () => {
  it('todas tienen nombre en español, sin años ni códigos sueltos', () => {
    for (const codigo of new Set([...Object.values(config.codigos), 'XOF', 'XAF', 'XCD'])) {
      const nombre = nombreMoneda(codigo);
      expect(nombre, codigo).not.toBe(codigo);
      expect(nombre, codigo).not.toMatch(/\d{4}/);
      expect(simboloMoneda(codigo), codigo).toBeTruthy();
    }
    expect(nombreMoneda('EGP')).toBe('libra egipcia');
    expect(simboloMoneda('EUR')).toBe('€');
    // El «$» a secas es siempre el dólar de Estados Unidos.
    expect(simboloMoneda('ARS')).toBe('ARS');
  });

  it('el cambio se lee en el sentido que da un número mayor que uno', () => {
    expect(textoCambio(original.monedas!, 'EGY')).toBe('1 $ = 5,622 E£');
    expect(textoCambio(original.monedas!, 'EUR')).toMatch(/^1 € = 1,3\d* \$$/);
    expect(textoCambio(original.monedas!, 'USA')).toMatch(/^1 € = 1,3/);
    expect(cambioDeValor(original.monedas!, 'EGY', 12)).toBeNull();
    expect(cambioDeValor(original.monedas!, 'EGY')).toBeCloseTo(0);
  });

  it('en la ficha de un país, en una línea', () => {
    expect(monedaEnUnaLinea(original, 'EGY')).toBe('Libra egipcia · 1 $ = 5,622 E£');
    expect(monedaEnUnaLinea(original, 'EST')).toBe('Corona estonia · atada al euro');
    expect(monedaEnUnaLinea({}, 'EGY')).toBeUndefined();
  });
});

describe('la pestaña Moneda', () => {
  it('avisa de cuándo se agotan las reservas y enseña lo que cuesta antes de devaluar', () => {
    const { elemento, mover, pulsar, decidir, partida } = abrir('EGY', (p) => {
      p.monedas!.EGY!.equilibrio = -0.3;
      p.monedas!.EGY!.mercado = -0.3;
    });
    expect(elemento.textContent).toContain('Libra egipcia'.toLowerCase());
    expect(elemento.textContent).toContain('Fija al dólar');
    expect(elemento.querySelector('.moneda__aviso')!.textContent).toMatch(
      /se agotarán en \S+ de 20/,
    );
    expect(elemento.querySelector('.boton--principal')).toBeNull();
    mover(-20);
    const costes = elemento.querySelector('.moneda__costes')!.textContent!;
    expect(costes).toContain('Popularidad');
    expect(costes).toContain('−');
    const exportaciones = elemento.querySelector('[data-medida="exportaciones"]')!;
    expect(exportaciones.lastElementChild!.getAttribute('data-tono')).toBe('bien');
    // (Mover el mando no decide nada: hace falta el botón.)
    expect(decidir).not.toHaveBeenCalled();
    pulsar('Devaluar un 20 %');
    expect(decidir).toHaveBeenCalledWith({ tipo: 'mover', cambio: -0.2 });
    expect(partida.monedas!.EGY!.valor).toBeCloseTo(Math.log(0.8));
    // Y no se puede repetir hasta dentro de unos meses.
    expect(elemento.querySelector<HTMLInputElement>('.deslizador__control')!.disabled).toBe(true);
    expect(elemento.textContent).toContain('Solo se puede volver a cambiar desde el');
  });

  it('una moneda flotante compra o vende reservas, y puede atarse', () => {
    const { elemento, mover, pulsar, decidir, partida } = abrir('MEX');
    expect(elemento.textContent).toContain('Flotante');
    mover(100);
    const antes = partida.monedas!.MEX!.reservas;
    elemento.querySelector<HTMLButtonElement>('.boton--principal')!.click();
    expect(decidir.mock.calls[0]![0].tipo).toBe('reservas');
    expect(partida.monedas!.MEX!.reservas).toBeGreaterThan(antes);
    pulsar('Atarla al dólar');
    expect(elemento.querySelector<HTMLElement>('.moneda__decisiones')!.dataset.prueba).toBe(
      'regimen',
    );
    pulsar('Atar la moneda al dólar');
    expect(partida.monedas!.MEX).toMatchObject({ regimen: 'fija', ancla: 'USA' });
  });

  it('los controles explican lo que cuestan, y elegirlos dos veces los descarta', () => {
    const { elemento, pulsar } = abrir('MEX');
    pulsar('Corralito');
    expect(elemento.textContent).toContain('la inversión baja un 14 %');
    expect(elemento.textContent).toContain('Decretar el corralito');
    pulsar('Corralito');
    expect(elemento.textContent).not.toContain('Decretar el corralito');
    expect(elemento.textContent).toContain('El dinero entra y sale sin límites.');
  });

  it('dice por qué no se puede: sin reservas no se ata una moneda', () => {
    const { elemento, pulsar } = abrir('MEX', (p) => {
      p.monedas!.MEX!.reservas = 1e9;
    });
    pulsar('Atarla al euro');
    expect(elemento.textContent).toContain('hacen falta al menos 3 meses de importaciones');
    expect(elemento.querySelector('.boton--principal')).toBeNull();
  });

  it('quien comparte la moneda no tiene mandos: solo puede dejar de compartirla', () => {
    const { elemento } = abrir('ESP');
    expect(elemento.textContent).toContain('comparte el euro con otros 15 países');
    expect(elemento.querySelector('input')).toBeNull();
    const suyos = elemento.querySelectorAll('.moneda__salida button');
    expect([...suyos].map((b) => b.textContent)).toEqual(['Salida pactada', 'Salida inmediata']);
    expect(abrir('ECU').elemento.textContent).toContain('usa el dólar estadounidense');
  });

  it('salir del euro: antes de decidirlo se ve la moneda nueva, los votos y lo que cambia', () => {
    const { elemento, pulsar, decidir, partida } = abrir('ESP');
    pulsar('Salida pactada');
    const panel = elemento.querySelector<HTMLElement>('.moneda__consecuencias')!;
    expect(panel.hidden).toBe(false);
    expect(panel.textContent).toContain('peseta española');
    expect(panel.textContent).toMatch(/Perdería un \d+ % de su valor/);
    expect(panel.querySelector('.votos')).not.toBeNull();
    expect(panel.querySelector('[data-medida="pib"] td')!.getAttribute('data-tono')).toBe('mal');
    expect(decidir).not.toHaveBeenCalled();
    pulsar('Presentar la ley en el Parlamento');
    expect(decidir).toHaveBeenCalledWith({ tipo: 'salir', modo: 'pactada' });
    expect(elemento.textContent).toContain('el Parlamento la vota el 1 de marzo de 2010');
    expect(pendientesDeLaMoneda(partida)).toHaveLength(1);
    pulsar('Retirar la ley');
    expect(pendientesDeLaMoneda(partida)).toHaveLength(0);
    expect(elemento.textContent).toContain('No se puede volver a proponer');
  });

  it('la moneda lleva su símbolo dibujado, y otro al estrenar moneda', () => {
    const { elemento, pulsar } = abrir('ESP');
    const simbolo = () => elemento.querySelector('.moneda-dibujada text')!.textContent;
    expect(simbolo()).toBe('€');
    pulsar('Salida inmediata');
    pulsar('Dejar la moneda común hoy');
    expect(simbolo()).toBe('₧');
    // (El peso mexicano lleva «$» dibujado, pero su código en las cifras.)
    expect(simboloDibujado('MXN')).toBe('$');
    expect(simboloMoneda('MXN')).toBe('MXN');
  });

  it('los gráficos: baja si pierde valor, y las reservas avisan solo con una moneda fija', () => {
    const { elemento } = abrir('EGY');
    expect(elemento.querySelectorAll('.moneda__evolucion .grafico')).toHaveLength(2);
    expect(elemento.querySelectorAll('.grafico__referencia')).toHaveLength(1);
    expect(abrir('GBR').elemento.querySelector('.grafico__referencia')).toBeNull();
    const partida = structuredClone(original);
    Object.assign(partida.monedas!.EGY!, { cambio2010: 5, serie: [5, 5, 10] });
    Object.assign(partida.monedas!.EUR!, { cambio2010: 0.8, serie: [0.8, 0.8, 0.4] });
    expect(valorMesAMes(partida, 'EGY', 7)).toEqual([
      [5, 100],
      [6, 100],
      [7, 50],
    ]);
    // (Una partida de otra versión empieza su serie más tarde, pero cuenta desde 2010.)
    partida.monedas!.EGY!.serie = [10];
    expect(valorMesAMes(partida, 'EGY', 7)).toEqual([[7, 50]]);
    // El dólar, frente al euro: vale la mitad de euros.
    expect(valorMesAMes(partida, 'USA', 2).at(-1)).toEqual([2, 50]);
  });

  it('las monedas antiguas tienen su nombre en el juego: los navegadores no los traen', () => {
    for (const codigo of [...Object.values(config.codigosPropios), 'EEK', 'LTL', 'VEF', 'ZMK']) {
      expect(es.juego.moneda.nombres, codigo).toHaveProperty(codigo);
    }
  });

  it('salida inmediata: la pestaña pasa a tener todos los mandos de la moneda nueva', () => {
    const { elemento, pulsar } = abrir('ESP');
    pulsar('Salida inmediata');
    expect(elemento.querySelector('.votos')).toBeNull();
    pulsar('Dejar la moneda común hoy');
    expect(elemento.querySelector('.banco__nombre')!.textContent).toBe('peseta española');
    expect(elemento.querySelector('.deslizador__control')).not.toBeNull();
    expect(elemento.textContent).toContain('Corralito');
  });

  it('el dólar no se ata a nada', () => {
    const { elemento } = abrir('USA');
    expect(elemento.textContent).toContain('siempre flota');
  });
});
