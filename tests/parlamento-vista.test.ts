// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { formatearFechaLarga } from '../src/compartido/fechas';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar } from '../src/sim/azar';
import { anotarDecision } from '../src/sim/decisiones-ia';
import { valorDelImpuesto } from '../src/sim/impuestos';
import { decidirGobierno, type AccionGobierno } from '../src/sim/gobierno';
import { registrarImpuestos } from '../src/sim/medidas';
import { votarImpuestos, type Votacion } from '../src/sim/parlamento';
import { crearPartida } from '../src/sim/partida';
import { sonidosDeComponentes } from '../src/ui/componentes/sonidos';
import { cerrarVentanas } from '../src/ui/componentes/ventana';
import { cifrasDe, titularDe } from '../src/ui/hechos-vista';
import {
  escanosDelHemiciclo,
  hemiciclo,
  mostrarVotacion,
  refrescarParlamento,
  vistaParlamento,
} from '../src/ui/parlamento-vista';
import { entradasDe } from '../src/ui/entradas-agenda';
import { pestanasDe } from '../src/ui/secciones';
import { listaDeTramites, pendientesDelConsejo } from '../src/ui/tramites-vista';

const { paises } = JSON.parse(
  readFileSync(resolve('public/data/paises-2010.json'), 'utf8'),
) as ConjuntoPaises;
const tres = { ESP: paises.ESP!, FRA: paises.FRA!, CUB: paises.CUB! };
const nueva = (paisId = 'ESP') =>
  crearPartida({ paisId, dificultad: 'normal', eventosHistoricos: true, semilla: 24 }, tres, {
    CUB: { regimen: 'partido-unico', estado: null, gobierno: null },
  });

describe('el hemiciclo (tarea f24-t3)', () => {
  it('un asiento por diputado, dentro del semicírculo y de izquierda a derecha', () => {
    for (const n of [21, 60, 350, 435, 646]) {
      const { escanos, radio } = escanosDelHemiciclo(n);
      expect(escanos, String(n)).toHaveLength(n);
      for (const { x, y } of escanos) {
        expect(Math.hypot(x, y)).toBeGreaterThan(0.41);
        expect(Math.hypot(x, y)).toBeLessThan(1.001);
        expect(y).toBeGreaterThan(-1e-9);
      }
      expect(escanos[0]!.x).toBeLessThan(0);
      expect(escanos.at(-1)!.x).toBeGreaterThan(0);
      // Los asientos de una fila no se pisan.
      const fuera = escanos.filter(({ x, y }) => Math.hypot(x, y) > 0.99);
      for (let i = 1; i < fuera.length; i++) {
        const [a, b] = [fuera[i - 1]!, fuera[i]!];
        expect(Math.hypot(a.x - b.x, a.y - b.y), String(n)).toBeGreaterThan(radio * 1.6);
      }
    }
  });

  it('cada diputado, del color de lo que vota', () => {
    const dibujo = hemiciclo({ favor: 180, duda: 20, contra: 150 });
    expect(dibujo.querySelectorAll('circle')).toHaveLength(350);
    expect(dibujo.querySelectorAll('[data-lado="favor"]')).toHaveLength(180);
    expect(dibujo.getAttribute('aria-label')).toBe('180 a favor · 150 en contra · 20 indecisos');
  });
});

describe('Política › Parlamento', () => {
  it('cómo votarían hoy, por qué y las últimas votaciones', () => {
    expect(pestanasDe('parlamento').slice(0, 2)).toEqual([
      { id: 'hemiciclo', fase: 24 },
      { id: 'impuestos', fase: 24 },
    ]);
    const partida = nueva();
    const abrir = vi.fn();
    const proponer = vi.fn();
    const vista = vistaParlamento({ partida, abrir, proponer });
    document.body.replaceChildren(vista);
    expect(vista.textContent).toContain('350 diputados');
    expect(vista.querySelectorAll('circle')).toHaveLength(350);
    expect(vista.textContent).toContain('Popularidad del Gobierno');
    expect(vista.textContent).toContain('Todavía no se ha celebrado ninguna votación');
    vista.querySelector<HTMLButtonElement>('.boton')!.click();
    expect(proponer).toHaveBeenCalledOnce();
    // Se vota algo y sale en la lista, con sus votos.
    const { impuestos } = partida.paises.ESP!.presupuesto!;
    const hecho = votarImpuestos(
      partida,
      [
        {
          tipo: 'impuesto',
          impuesto: 'museos',
          valor: (valorDelImpuesto(impuestos, 'museos') as number) + 1,
        },
      ],
      crearAzar(3),
    )!;
    refrescarParlamento();
    const fila = vista.querySelector<HTMLButtonElement>('.parlamento__ultimas button')!;
    const { aFavor, enContra } = hecho.votacion!;
    expect(fila.textContent).toContain(`Aprobado por ${aFavor} votos a ${enContra}`);
    fila.click();
    expect(abrir).toHaveBeenCalledWith(hecho);
  });

  it('las leyes en trámite: cuándo se votan, cómo se votarían hoy y retirarlas (tarea f34-a2)', () => {
    const partida = nueva();
    const { impuestos } = partida.paises.ESP!.presupuesto!;
    const valor = (valorDelImpuesto(impuestos, 'museos') as number) + 1;
    registrarImpuestos(partida, [{ tipo: 'impuesto', impuesto: 'museos', valor }], crearAzar(1));
    const decidir = vi.fn((accion: AccionGobierno) => {
      decidirGobierno(partida, accion, crearAzar(1));
      refrescarParlamento();
    });
    const vista = vistaParlamento({
      partida,
      abrir: vi.fn(),
      proponer: vi.fn(),
      tramites: () => listaDeTramites({ partida, decidir }, { soloVotos: true }),
    });
    document.body.replaceChildren(vista);
    const [ley] = partida.paises.ESP!.gabinete!.mesa!.tramites;
    expect(vista.textContent).toContain('Leyes en trámite (1)');
    expect(vista.textContent).toContain(`Se vota el ${formatearFechaLarga(ley!.vota)}`);
    expect(vista.querySelector('.gob__tramite .votos')).not.toBeNull();
    expect(pendientesDelConsejo(partida)[0]!.texto).toContain('Ley de impuestos');
    // En la agenda, su día.
    expect(entradasDe(partida)[0]).toMatchObject({
      ...{ desde: ley!.vota, icono: 'urna', tono: 'fecha' },
      ir: 'parlamento/hemiciclo',
    });
    vista.querySelector<HTMLElement>('[data-que="retirar-ley"]')!.click();
    expect(decidir).toHaveBeenCalledWith({ tipo: 'retirar', tramite: ley!.id });
    expect(vista.textContent).not.toContain('Leyes en trámite');
    expect(vista.textContent).not.toMatch(/juego\.|undefined|NaN/);
  });

  it('en un régimen de partido único no hay votos que contar', () => {
    const vista = vistaParlamento({ partida: nueva('CUB'), abrir: vi.fn(), proponer: vi.fn() });
    expect(vista.textContent).toContain('se aprueban por decreto');
    expect(vista.querySelector('.hemiciclo')).toBeNull();
  });
});

describe('el resultado de una votación', () => {
  const votacion: Votacion = {
    escanos: 350,
    aFavor: 150,
    enContra: 190,
    abstenciones: 10,
    aprobada: false,
    cambios: [{ tipo: 'impuesto', impuesto: 'tabaco', valor: 90 }],
    dinero: 2e9,
  };

  it('la ventana dice por cuánto, qué se votaba y lo que cuesta perder', () => {
    const partida = nueva();
    const hecho = anotarDecision(partida, 'ESP', 'impuestosRechazados', {
      fecha: '2010-03-04',
      popularidad: -3.4,
      votacion,
    });
    const { elemento } = mostrarVotacion(hecho, 'alto').ventana;
    expect(elemento.textContent).toContain('Rechazado por 190 votos a 150');
    expect(elemento.textContent).toContain('10 se abstienen');
    expect(elemento.textContent).toContain('Tabaco: 90 %');
    expect(elemento.textContent).toContain('Popularidad: −3,4 puntos');
    // Lo rechazado no vale desde ningún día.
    expect(elemento.querySelector('.votacion__cambios small')).toBeNull();
    cerrarVentanas();
  });

  it('el recuento enciende los escaños poco a poco y al final dice el resultado (tarea f24-t4)', async () => {
    const partida = nueva();
    const hecho = anotarDecision(partida, 'ESP', 'impuestosRechazados', {
      fecha: '2010-03-04',
      popularidad: -3.4,
      votacion,
    });
    const suena: string[] = [];
    sonidosDeComponentes((efecto) => suena.push(efecto));
    // Un navegador que anima, con el tiempo en la mano.
    const fotogramas: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => fotogramas.push(f));
    const ahora = vi.spyOn(performance, 'now').mockReturnValue(1000);
    const animate = vi.fn(() => ({ finished: Promise.resolve(), cancel: vi.fn() }));
    Object.assign(HTMLElement.prototype, { animate });
    const { ventana, fin } = mostrarVotacion(hecho, 'alto', { contar: true });
    const vistos = () => ventana.elemento.querySelectorAll('[data-visto]').length;
    expect(ventana.elemento.textContent).toContain('Votando…');
    expect(vistos()).toBe(0);
    fotogramas.shift()!(1800);
    expect(vistos()).toBeGreaterThan(150);
    expect(vistos()).toBeLessThan(200);
    expect(ventana.elemento.textContent).not.toContain('Rechazado');
    fotogramas.shift()!(2700);
    await fin;
    expect(vistos()).toBe(350);
    expect(ventana.elemento.textContent).toContain('Rechazado por 190 votos a 150');
    expect(suena).toContain('votacionEmpieza');
    expect(suena).toContain('votoCuenta');
    expect(suena.at(-1)).toBe('votacionPerdida');
    // Si se cierra a medias, no se queda esperando.
    const otra = mostrarVotacion(hecho, 'alto', { contar: true });
    otra.ventana.cerrar(true);
    await otra.fin;
    delete (HTMLElement.prototype as { animate?: unknown }).animate;
    ahora.mockRestore();
    vi.unstubAllGlobals();
    sonidosDeComponentes(null);
    cerrarVentanas();
  });

  it('en las noticias, con los votos; y un impuesto nuevo, con su nombre', () => {
    const partida = nueva();
    const perdida = anotarDecision(partida, 'FRA', 'impuestosRechazados', {
      fecha: '2011-01-01',
      votacion: { ...votacion, cambios: [] },
    });
    expect(cifrasDe(perdida).find((c) => c.id === 'votos')).toMatchObject({
      valor: '150 – 190',
      tono: 'mal',
    });
    const nuevo = anotarDecision(partida, 'FRA', 'impuestoNuevo', {
      fecha: '2011-01-01',
      votacion: {
        ...votacion,
        aprobada: true,
        cambios: [{ tipo: 'crearImpuesto', impuesto: 'banca', valor: 1 }],
      },
    });
    expect(titularDe(nuevo)).toMatch(/crea un impuesto: \S+/);
  });
});
