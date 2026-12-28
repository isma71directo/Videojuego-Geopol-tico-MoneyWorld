// @vitest-environment happy-dom
/** Economía › Sectores y empresas › Sectores: los veintiocho sectores de cualquier país (Fase 52). */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar } from '../src/sim/azar';
import { decidirRamas, nivelDeAyuda } from '../src/sim/decidir-ramas';
import { decidirGobierno, type AccionGobierno } from '../src/sim/gobierno';
import { crearPartida, type Partida } from '../src/sim/partida';
import { RAMAS, sitioDeRama, type ConRamas, type Rama } from '../src/sim/ramas';
import { filasDeRamas, quienLoUsa, quienProduce } from '../src/sim/resumen-ramas';
import { contenidoPanel } from '../src/ui/ficha-pais';
import { repartirMosaico } from '../src/ui/mosaico';
import { mirarSectores, sectoresDeLaFicha, vistaSectores } from '../src/ui/sectores-vista';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
let semilla = 5290;
const nueva = (paisId: string): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: semilla++ },
    conjunto.paises,
    gobiernos,
  );
const de = (partida: Partida, pais = partida.jugador.paisId): ConRamas =>
  partida.paises[pais] as ConRamas;
const texto = (e: Element | null | undefined): string =>
  (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
function abrir(partida: Partida, pais?: string, rama?: Rama) {
  mirarSectores(partida, pais, rama);
  const decidir = vi.fn((accion: AccionGobierno) => {
    decidirGobierno(partida, accion, crearAzar(3));
  });
  const { elemento } = vistaSectores({ partida, decidir });
  document.body.replaceChildren(elemento);
  const ver = (sel: string): HTMLElement => {
    const e = elemento.querySelector<HTMLElement>(sel);
    if (!e) throw new Error(`no está ${sel}`);
    return e;
  };
  return {
    elemento,
    decidir,
    ver,
    hay: (sel: string) => !!elemento.querySelector(sel),
    pulsar: (foco: string) => ver(`[data-foco="${foco}"]`).click(),
  };
}
beforeEach(() => document.body.replaceChildren());

describe('el mosaico', () => {
  it('ocupa todo el sitio, sin huecos ni cuadros encima de otros, y cada uno según lo que vale', () => {
    const vale = [30, 20, 14, 9, 9, 6, 5, 3, 2, 1, 0.6, 0.3, 0.1];
    const teselas = repartirMosaico(
      vale.map((n, i) => ({ de: i, vale: n })),
      160,
      100,
    );
    const total = vale.reduce((n, x) => n + x, 0);
    expect(teselas).toHaveLength(vale.length);
    for (const a of teselas) {
      expect(a.ancho * a.alto).toBeCloseTo(vale[a.de]! / total, 8);
      expect(a.x).toBeGreaterThanOrEqual(-1e-9);
      expect(a.y).toBeGreaterThanOrEqual(-1e-9);
      expect(a.x + a.ancho).toBeLessThanOrEqual(1 + 1e-9);
      expect(a.y + a.alto).toBeLessThanOrEqual(1 + 1e-9);
      for (const b of teselas) {
        if (a.de >= b.de) continue;
        const juntos =
          Math.min(a.x + a.ancho, b.x + b.ancho) - Math.max(a.x, b.x) > 1e-9 &&
          Math.min(a.y + a.alto, b.y + b.alto) - Math.max(a.y, b.y) > 1e-9;
        expect(juntos).toBe(false);
      }
    }
  });
  it('no salen los que valen cero, y sin nada no hay mosaico', () => {
    expect(
      repartirMosaico(
        [
          { de: 'a', vale: 2 },
          { de: 'b', vale: 0 },
        ],
        10,
        10,
      ).map((x) => x.de),
    ).toEqual(['a']);
    expect(repartirMosaico([{ de: 'a', vale: 0 }], 10, 10)).toEqual([]);
  });
});

describe('las cuentas de la pantalla', () => {
  it('los sectores suman todo lo que produce el país, de más a menos', () => {
    const partida = nueva('DEU');
    const filas = filasDeRamas(partida, 'DEU');
    expect(filas).toHaveLength(28);
    expect(filas.reduce((n, f) => n + f.parte, 0)).toBeCloseTo(1, 4);
    expect(filas.every((f, i) => i === 0 || f.valor <= filas[i - 1]!.valor)).toBe(true);
    expect(filas.every((f) => Math.abs(f.desde2010) < 0.02)).toBe(true);
  });
  it('dice quién hace más y quién lo usa', () => {
    const partida = nueva('ESP');
    const coches = quienProduce(partida, 'automocion', 'DEU');
    expect(coches.paises.map((x) => x.pais)).toContain('DEU');
    expect(coches.puesto).toBeLessThanOrEqual(5);
    expect(coches.parte).toBe(coches.paises[coches.puesto - 1]!.parte);
    expect(quienLoUsa('electronica').map(([r]) => r)).toContain('automocion');
  });
});

describe('la pantalla de los sectores', () => {
  it('enseña los veintiocho, en el mosaico y en la lista, sin hablar del PIB', () => {
    const { elemento } = abrir(nueva('ESP'));
    expect(elemento.querySelectorAll('.sectores__tesela')).toHaveLength(28);
    expect(elemento.querySelectorAll('.sectores__lista tbody tr')).toHaveLength(28);
    expect(texto(elemento)).not.toMatch(/PIB|juego\./);
  });
  it('todos los sectores se pueden abrir, sin textos perdidos', () => {
    const vista = abrir(nueva('KEN'));
    for (const rama of RAMAS) {
      vista.pulsar(`sector-${rama}`);
      expect(vista.hay(`section[data-rama="${rama}"]`)).toBe(true);
      expect(texto(vista.elemento)).not.toMatch(/juego\.|undefined|NaN/);
    }
  });
  it('se puede mirar cualquier país, pero solo se decide en el propio', () => {
    const partida = nueva('DEU');
    decidirRamas(partida, 'SAU', { ayuda: { rama: 'quimica', nivel: 2 } });
    const vista = abrir(partida, 'SAU', 'petroleoGas');
    expect(vista.hay('[data-bloque="hacer"]')).toBe(false);
    expect(texto(vista.ver('.sectores__tesela[data-rama="petroleoGas"]'))).toMatch(/4\d %/);
    vista.pulsar('sector-quimica');
    expect(texto(vista.elemento)).toContain('Su Gobierno ayuda a este sector');
    const lista = vista.ver('[data-foco="sectores-pais"]') as HTMLSelectElement;
    lista.value = 'DEU';
    lista.dispatchEvent(new Event('change'));
    expect(vista.hay('[data-bloque="hacer"]')).toBe(true);
  });
  it('antes de ayudar se ve lo que cuesta y lo que se gana; después se aplica', () => {
    const partida = nueva('DEU');
    const vista = abrir(partida, 'DEU', 'maquinaria');
    expect(vista.hay('[data-foco="ayuda-aplicar"]')).toBe(false);
    vista.pulsar('nivel-2');
    const hacer = texto(vista.ver('[data-bloque="hacer"]'));
    expect(hacer).toMatch(/Coste al año.*Producirá en unos 5 años.*Empleos.*\+/);
    vista.pulsar('ayuda-deshacer');
    expect(vista.hay('[data-foco="ayuda-aplicar"]')).toBe(false);
    vista.pulsar('nivel-2');
    vista.pulsar('ayuda-aplicar');
    expect(vista.decidir).toHaveBeenCalledWith({
      tipo: 'sectores',
      accion: { ayuda: { rama: 'maquinaria', nivel: 2 } },
    });
    expect(nivelDeAyuda(de(partida), 'maquinaria')).toBe(2);
    expect(vista.ver('.sectores__tesela[data-rama="maquinaria"]').dataset.nivel).toBe('ayuda');
    // Recién cambiado, no se puede volver a cambiar.
    vista.pulsar('nivel-0');
    expect(vista.hay('[data-foco="ayuda-aplicar"]')).toBe(false);
    expect(texto(vista.elemento)).toContain('Se cambió hace poco');
  });
  it('avisa de que la ayuda se perdería si el país no tiene lo que hace falta', () => {
    const vista = abrir(nueva('SOM'), 'SOM', 'aeroespacial');
    vista.pulsar('nivel-3');
    expect(texto(vista.elemento)).toContain('casi todo el dinero se perdería');
  });
  it('a los servicios públicos no se les ayuda desde aquí', () => {
    const partida = nueva('ESP');
    const vista = abrir(partida, 'ESP', 'publicos');
    expect(vista.hay('.sectores__nivel')).toBe(false);
    expect(decidirRamas(partida, 'ESP', { ayuda: { rama: 'publicos', nivel: 1 } })).toBeNull();
  });
  it('con fábricas paradas o sin piezas se ve arriba y se puede hacer algo', () => {
    const partida = nueva('ESP');
    partida.ramas!.parones = [
      { rama: 'electronica', pais: 'JPN', parte: 0.6, desde: partida.fecha, meses: 6 },
      { rama: 'automocion', pais: 'ESP', parte: 0.4, desde: partida.fecha, meses: 5 },
    ];
    partida.ramas!.falta[sitioDeRama('electronica')] = 0.12;
    de(partida).ramas.parado = { automocion: 0.4 };
    const vista = abrir(partida);
    expect(texto(vista.ver('[data-crisis="paron"]'))).toContain('Fábricas paradas: Automoción');
    expect(texto(vista.ver('[data-crisis="falta"]'))).toContain('JPN');
    expect(vista.ver('.sectores__tesela[data-rama="automocion"]').dataset.parado).toBe('');
    vista.pulsar('piezas-electronica');
    expect(de(partida).ramas.compran).toEqual({ electronica: true });
    expect(texto(vista.ver('[data-crisis="falta"]'))).toContain('Dejar de comprar');
    vista.pulsar('acelera-automocion');
    expect(texto(vista.ver('[data-crisis="paron"]'))).toContain('Ya se ha pagado');
  });
  it('dice por qué ha cambiado un sector, y las partes dan el total', () => {
    const partida = nueva('ESP');
    const estado = de(partida);
    estado.ramas.ayudas = {
      turismo: { nivel: 2, desde: '2010-01-01', va: 0.12, queda: 0.01 },
    };
    const vista = abrir(partida, 'ESP', 'turismo');
    expect(texto(vista.ver('[data-bloque="motivos"]'))).toMatch(/La ayuda del Estado\s?\+12 %/);
  });
});

describe('los sectores en la ficha de un país', () => {
  it('salen los seis más grandes y se pueden ver todos', () => {
    const partida = nueva('DEU');
    const abrirTodos = vi.fn();
    const panel = document.createElement('div');
    panel.append(
      ...contenidoPanel(conjunto.paises.SAU!, conjunto, () => undefined, {
        pestana: 'economia',
        economiaEnVivo: () => ({
          economia: partida.paises.SAU!.economia!,
          fecha: partida.fecha,
        }),
        sectores: () => sectoresDeLaFicha(partida, 'SAU', abrirTodos),
      }).filter((x): x is HTMLElement => x instanceof HTMLElement),
    );
    const lista = panel.querySelectorAll('.sectores-ficha li');
    expect(lista).toHaveLength(6);
    expect((lista[0] as HTMLElement).dataset.rama).toBe('petroleoGas');
    [...panel.querySelectorAll('button')]
      .find((b) => texto(b) === 'Ver todos sus sectores')!
      .click();
    expect(abrirTodos).toHaveBeenCalled();
  });
});
