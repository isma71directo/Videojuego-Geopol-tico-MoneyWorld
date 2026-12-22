// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearPartida, type Partida } from '../src/sim/partida';
import { contenidoPanel } from '../src/ui/ficha-pais';
import { ponerContexto } from '../src/ui/hechos-vista';
import {
  compararCon,
  marcasDelPeriodo,
  refrescarIndicadores,
  vistaIndicadores,
} from '../src/ui/indicadores-vista';
import { contenidoLeyenda } from '../src/ui/leyenda';
import { capaPorId } from '../src/map/capas';
import { opcionesCapas } from '../src/ui/selector-capas';

const conjunto = JSON.parse(
  readFileSync(resolve('public/data/paises-2010.json'), 'utf8'),
) as ConjuntoPaises;
const { paises } = conjunto;
const varios = { ESP: paises.ESP!, DEU: paises.DEU!, USA: paises.USA! };

/** Una partida con dos años de historial. */
function nueva(): Partida {
  const partida = crearPartida(
    { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 26 },
    varios,
  );
  for (const { economia, presupuesto } of Object.values(partida.paises)) {
    economia!.meses = 24;
    const serie = (valor: number, paso: number) =>
      Array.from({ length: 25 }, (_, i) => valor * (1 + paso * i));
    economia!.serie = serie(economia!.pib, 0.001);
    economia!.pib = economia!.serie.at(-1)!;
    economia!.serieParo = serie(economia!.paro, 0.01);
    economia!.serieInflacion = serie(economia!.inflacion, 0);
    for (const clave of ['ingresos', 'gastos', 'deuda'] as const) {
      presupuesto!.serie[clave] = serie(presupuesto!.serie[clave].at(-1) ?? 40, 0);
    }
  }
  for (const banco of Object.values(partida.bancos!)) {
    banco.serie = Array.from({ length: 25 }, () => banco.tipo);
  }
  return partida;
}
const montar = (partida = nueva()) => {
  const vista = vistaIndicadores({ partida });
  document.body.replaceChildren(vista);
  const tarjeta = (id: string) => vista.querySelector<HTMLElement>(`[data-indicador="${id}"]`)!;
  return { partida, vista, tarjeta };
};

beforeAll(() => ponerContexto({ nombreDe: (id) => paises[id]!.nombre, ciudades: () => [] }));
beforeEach(() => compararCon(null));

describe('Economía › Indicadores (tarea f26-t3)', () => {
  it('los seis indicadores, con su cifra, su cambio en un año y su gráfico', () => {
    const { vista, tarjeta } = montar();
    expect(
      [...vista.querySelectorAll('.indicador')].map((t) => t.querySelector('span')!.textContent),
    ).toEqual(['PIB', 'Paro', 'Inflación', 'Tipos de interés', 'Deuda pública', 'Saldo público']);
    expect(vista.querySelectorAll('.indicador .grafico__svg')).toHaveLength(6);
    expect(tarjeta('paro').textContent).toMatch(/\+2,\d puntos/);
    expect(tarjeta('paro').querySelector('[data-tono="mal"]')).not.toBeNull();
    expect(tarjeta('pib').querySelector('[data-tono="bien"]')).not.toBeNull();
    expect(tarjeta('tipos').textContent).toContain('1,00 %');
    expect(tarjeta('tipos').textContent).toContain('Sin cambios');
    // En la pantalla no se mide con el % del PIB.
    expect(vista.querySelector('.indicadores__rejilla')!.textContent).not.toContain('del PIB');
  });

  it('con otro país, los dos en la misma medida', () => {
    const { vista, tarjeta } = montar();
    const selector = vista.querySelector('select')!;
    expect([...selector.options].map((o) => o.textContent)).toEqual([
      'Comparar con…',
      'Alemania',
      'Estados Unidos',
    ]);
    selector.value = 'USA';
    selector.dispatchEvent(new Event('change'));
    expect(tarjeta('pib').textContent).toContain('Enero de 2010 = 100');
    expect(tarjeta('deuda').textContent).toContain('% de los ingresos del Estado');
    expect(tarjeta('deuda').querySelectorAll('.indicador__cifra')).toHaveLength(2);
    expect(tarjeta('deuda').querySelectorAll('.grafico__linea')).toHaveLength(2);
    expect(vista.querySelector('.indicadores__detalle thead')!.textContent).toBe(
      'EspañaEstados Unidos',
    );
    // Se conserva al volver a abrir la ventana.
    expect(montar().vista.querySelector('select')!.value).toBe('USA');
  });

  it('el periodo, y un gráfico ampliado que no pierde su tabla al llegar otro mes', () => {
    const { vista, tarjeta } = montar();
    vista.querySelector<HTMLElement>('[data-periodo="uno"]')!.click();
    tarjeta('paro').querySelector<HTMLElement>('.indicador__nombre')!.click();
    expect(tarjeta('paro').dataset.ampliado).toBe('true');
    tarjeta('paro').querySelector<HTMLElement>('.grafico__alternar')!.click();
    // Un año: 13 meses, de enero de 2011 a enero de 2012.
    expect(tarjeta('paro').querySelectorAll('tbody tr')).toHaveLength(13);
    refrescarIndicadores();
    expect(tarjeta('paro').querySelectorAll('tbody tr')).toHaveLength(13);
    tarjeta('paro').querySelector<HTMLElement>('.indicador__nombre')!.click();
    expect(tarjeta('paro').dataset.ampliado).toBe('false');
    vista.querySelector<HTMLElement>('[data-periodo="todo"]')!.click();
  });

  it('pocas marcas en el eje y en enero si se ven varios años', () => {
    expect(marcasDelPeriodo(0, 0)).toEqual([0]);
    expect(marcasDelPeriodo(0, 42)).toEqual([0, 12, 24, 36]);
    expect(marcasDelPeriodo(30, 42)).toEqual([30, 33, 36, 39, 42]);
    for (const meses of [1, 7, 30, 95, 300, 480]) {
      expect(marcasDelPeriodo(0, meses).length, String(meses)).toBeLessThanOrEqual(5);
    }
  });

  it('desde la ficha de otro país se compara con un clic', () => {
    const alPulsar = vi.fn();
    const partida = nueva();
    document.body.replaceChildren(
      ...(contenidoPanel(paises.DEU!, conjunto, () => undefined, {
        pestana: 'economia',
        economiaEnVivo: () => ({ economia: partida.paises.DEU!.economia!, fecha: partida.fecha }),
        comparar: { con: 'España', alPulsar },
      }) as Node[]),
    );
    const boton = document.querySelector<HTMLElement>('.panel-pais__comparar')!;
    expect(boton.textContent.trim()).toBe('Comparar con España');
    boton.click();
    expect(alPulsar).toHaveBeenCalledOnce();
  });
});

describe('las capas del mapa en una partida', () => {
  it('la de los tipos de interés solo sale con una partida', () => {
    expect(opcionesCapas().map(({ id }) => id)).toContain('tipos');
    expect(opcionesCapas(false).map(({ id }) => id)).not.toContain('tipos');
  });

  it('la leyenda dice de qué día son los datos', () => {
    const texto = (fecha?: string) => {
      const caja = document.createElement('div');
      caja.append(
        ...(contenidoLeyenda(capaPorId('inflacion')!, false, '#333333', fecha).filter(
          Boolean,
        ) as Node[]),
      );
      return caja.textContent;
    };
    expect(texto('2013-07-03')).toContain('A 3 de julio de 2013');
    expect(texto()).toContain('A 1 de enero de 2010');
  });
});
