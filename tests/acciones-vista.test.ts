// @vitest-environment happy-dom
/** La pestaña «Acciones» de cada ministerio, su mapa de lugares y el buscador (tarea f33-t2). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { ConjuntoCiudades } from '../src/map/ciudades';
import { prepararRegiones, type CapaRegionesPreparada } from '../src/map/regiones';
import { ocurrir, type PaisConDatos } from '../src/sim/acontecimientos';
import { decidirAccion, duraciones, preverAccion, type OrdenAccion } from '../src/sim/acciones';
import { ACCION, ACCIONES, accionesDe, enMarcha } from '../src/sim/acciones-datos';
import { sumarMeses } from '../src/sim/efectos';
import { opinionDelMinistro } from '../src/sim/opinion-ministro';
import { crearPartida, type Partida } from '../src/sim/partida';
import { MINISTERIOS, type Ministerio } from '../src/sim/presupuesto';
import {
  accionesDePresidencia,
  avanzarAcciones,
  conDecimales,
  olvidarAcciones,
  prepararAccion,
  vistaAcciones,
} from '../src/ui/acciones-vista';
import { buscar, crearIndice, type EntradaBusqueda } from '../src/ui/busqueda';
import { nombreDeLaAccion, ponerContexto } from '../src/ui/hechos-vista';
import { ICONO_ACCION } from '../src/ui/iconos-acciones';
import { crearLugares, lugaresDe, type LugaresPais } from '../src/ui/lugares-accion';
import { nombreMinisterio } from '../src/ui/nombres-gobierno';
import { contenidoRespuesta, prepararRespuestas } from '../src/ui/respuesta-vista';

const leer = <T>(ruta: string): T => JSON.parse(readFileSync(resolve(ruta), 'utf8')) as T;
const paises = leer<ConjuntoPaises>('public/data/paises-2010.json').paises;
const ciudades = leer<ConjuntoCiudades>('public/data/ciudades-2010.json').ciudades;
const datos = leer<{ regiones: Record<string, { poblacion: number | null; pib: number | null }> }>(
  'public/data/regiones-2010-datos.json',
).regiones;
let capa: CapaRegionesPreparada;
const lugaresDelPais = (pais: string): LugaresPais =>
  lugaresDe(
    capa.porPais.get(pais) ?? [],
    datos,
    ciudades.filter((c) => c.pais === pais),
  );

beforeAll(() => {
  capa = prepararRegiones(leer('public/data/regiones-2010.json'));
  ponerContexto({ nombreDe: (id) => paises[id]?.nombre ?? id, ciudades: () => [] });
});
beforeEach(() => olvidarAcciones());
afterEach(() => {
  prepararRespuestas(null);
  document.body.replaceChildren();
});

const limpio = (e: Element): void => {
  expect(e.textContent).not.toMatch(/juego\.|NaN|undefined|Infinity|\{|PIB/);
};
const nueva = (pais = 'ESP'): Partida =>
  crearPartida({ paisId: pais, dificultad: 'normal', eventosHistoricos: true, semilla: 3 }, paises);

const epidemia = (partida: Partida) =>
  ocurrir(partida, {
    tipo: 'epidemia',
    pais: 'ESP',
    fecha: partida.fecha,
    lugar: 0,
    intensidad: 3,
  })!;

function abrir(ministerio: Ministerio, partida = nueva(), conMapa = true) {
  const pais = partida.jugador.paisId;
  const lugares = conMapa ? lugaresDelPais(pais) : null;
  const decidir = vi.fn((orden: OrdenAccion) => void decidirAccion(partida, orden));
  const vista = vistaAcciones({
    partida,
    ministerio,
    decidir,
    lugares: { lugares, pedir: () => Promise.reject(new Error('sin conexión')) },
  });
  document.body.replaceChildren(vista.elemento);
  const uno = <E extends HTMLElement>(selector: string): E => {
    const e = vista.elemento.querySelector<E>(selector);
    if (!e) throw new Error(`No está «${selector}»`);
    return e;
  };
  return {
    partida,
    vista,
    decidir,
    uno,
    estado: partida.paises[pais] as PaisConDatos,
    panel: () => uno('.acciones__preparar'),
    ordenar: () => uno<HTMLButtonElement>('.acciones__ordenar'),
    mover: (foco: string, valor: number, soltar = true) => {
      const mando = uno<HTMLInputElement>(`[data-foco='${foco}']`);
      mando.value = String(valor);
      mando.dispatchEvent(new Event('input', { bubbles: true }));
      if (soltar) mando.dispatchEvent(new Event('change', { bubbles: true }));
    },
  };
}

describe('La pestaña «Acciones»', () => {
  it('los 20 ministerios ofrecen las suyas, por clases, y se prepara cualquiera', () => {
    const partida = nueva();
    for (const m of MINISTERIOS) {
      const { vista, uno, panel } = abrir(m, partida);
      expect(vista.elemento.querySelectorAll('.acciones__fila')).toHaveLength(accionesDe(m).length);
      for (const accion of accionesDe(m)) {
        uno<HTMLButtonElement>(`[data-accion='${accion}'].acciones__fila`).click();
        expect(panel().dataset.accion).toBe(accion);
        limpio(vista.elemento);
      }
    }
  });

  it('dice antes lo que cuesta, cómo puede salir, lo que cambia y qué opina el ministro', () => {
    const { panel, partida } = abrir('sanidad');
    const [accion] = accionesDe('sanidad');
    const p = preverAccion(partida, 'ESP', {
      accion: accion!,
      tamano: 1,
      dura: duraciones(accion!).normal,
    })!;
    const texto = panel().textContent!;
    expect(texto).toContain(`Bien: ${Math.round(100 * p.sale!.bien)} %`);
    expect(texto).toMatch(/M\$ · [\d,]+ % de los ingresos/);
    expect(texto).toMatch(/A favor|Con dudas|En contra/);
    // (Quien duda dice por qué: no basta con un motivo a favor.)
    for (const m of MINISTERIOS) {
      for (const a of accionesDe(m)) {
        const pedido = { accion: a, tamano: 1, dura: duraciones(a).normal };
        const opina = opinionDelMinistro(partida, 'ESP', preverAccion(partida, 'ESP', pedido)!)!;
        const enContra = ['noUrge', 'otrasIdeas', 'cuentas', 'saldraMal', 'desgaste', 'repetida'];
        if (opina.acuerdo === 'dudas') {
          expect(
            opina.motivos.some((x) => enContra.includes(x)),
            a,
          ).toBe(true);
        }
      }
    }
    expect(panel().querySelectorAll('.acciones__tabla tbody tr')).toHaveLength(3);
  });

  it('más tamaño, más coste; se ordena lo preparado y aparece en marcha', () => {
    const { mover, ordenar, decidir, vista, estado, uno } = abrir('sanidad');
    prepararAccion('contratarMedicos');
    vista.actualizar();
    const antes = ordenar().textContent;
    mover('accion-tamano', 2);
    expect(ordenar().textContent).not.toBe(antes);
    mover('accion-dura', 73);
    ordenar().click();
    expect(decidir).toHaveBeenCalledWith({
      tipo: 'ordenar',
      pedido: { accion: 'contratarMedicos', tamano: 2, dura: 0 },
    });
    expect(estado.acciones!.filter(enMarcha)).toHaveLength(1);
    vista.actualizar();
    expect(uno('.acciones__tarjeta').textContent).toContain('Contratar médicos y enfermeros');
    expect(ordenar().disabled).toBe(true);
    expect(uno('.acciones__impide').textContent).toContain('Ya está en marcha');
    limpio(vista.elemento);
  });

  it('un programa se amplía, se reduce y se cancela', () => {
    const { vista, uno, estado, ordenar } = abrir('sanidad');
    prepararAccion('contratarMedicos');
    vista.actualizar();
    ordenar().click();
    vista.actualizar();
    const accion = estado.acciones![0]!;
    const { alAnio } = accion;
    uno<HTMLButtonElement>(`[data-foco='${accion.id}-1']`).click();
    expect(accion.alAnio).toBeGreaterThan(alAnio);
    vista.actualizar();
    uno<HTMLButtonElement>(`[data-foco='${accion.id}--1']`).click();
    expect(accion.alAnio).toBeCloseTo(alAnio, 0);
    vista.actualizar();
    uno<HTMLButtonElement>(`[data-foco='${accion.id}-retirar']`).click();
    vista.actualizar();
    expect(vista.elemento.querySelector('.acciones__tarjeta')).toBeNull();
    expect(uno('.acciones__hechas').textContent).toContain('Retirada');
  });

  it('se filtra por clase, y una emergencia solo se puede ordenar cuando hace falta', () => {
    const { vista, uno, ordenar, partida } = abrir('sanidad');
    uno<HTMLButtonElement>("[data-foco='clase-emergencia']").click();
    const filas = [...vista.elemento.querySelectorAll<HTMLElement>('.acciones__fila')];
    expect(filas.every((f) => f.dataset.clase === 'emergencia')).toBe(true);
    expect(ordenar().disabled).toBe(true);
    expect(uno('.acciones__impide').textContent).toMatch(
      /en los 45 días siguientes a: .*brote infeccioso/,
    );
    epidemia(partida);
    vista.actualizar();
    expect(ordenar().disabled).toBe(false);
    expect(uno('.acciones__marca').textContent).toBe('Disponible ahora');
  });

  it('mientras se mueve un mando, el mes nuevo no lo repinta', () => {
    const { vista, mover, uno } = abrir('sanidad');
    const mando = uno("[data-foco='accion-tamano']");
    mover('accion-tamano', 1.5, false);
    vista.actualizar();
    expect(uno("[data-foco='accion-tamano']")).toBe(mando);
    mover('accion-tamano', 1.5);
    expect(uno("[data-foco='accion-tamano']")).not.toBe(mando);
  });

  it('cada día avanza lo que falta', () => {
    const { vista, uno, ordenar, partida } = abrir('sanidad');
    ordenar().click();
    vista.actualizar();
    const tarjeta = uno('.acciones__tarjeta');
    const antes = tarjeta.textContent;
    avanzarAcciones(sumarMeses(partida.fecha, 1));
    expect(tarjeta.textContent).not.toBe(antes);
    expect(tarjeta.querySelector<HTMLElement>('.acciones__avance span')!.style.inlineSize).not.toBe(
      '0%',
    );
  });

  it('en Presidencia, también la dirección del Gobierno', () => {
    const [uno, otro] = ['a', 'b'].map((x) => {
      const e = document.createElement('p');
      e.textContent = x;
      return () => e;
    });
    const elemento = accionesDePresidencia(uno!, otro!);
    expect(elemento.querySelector('p')!.textContent).toBe('a');
    elemento.querySelector<HTMLButtonElement>("[data-parte='gobierno']")!.click();
    expect(elemento.querySelector('p')!.textContent).toBe('b');
    elemento.querySelector<HTMLButtonElement>("[data-parte='acciones']")!.click();
  });

  it('ninguna comparte icono con otra de su ministerio', () => {
    for (const m of MINISTERIOS) {
      const suyos = accionesDe(m).map((a) => ICONO_ACCION[a]);
      expect(new Set(suyos).size, m).toBe(suyos.length);
    }
  });

  it('los números pequeños no se quedan en cero', () => {
    expect([1.24, 0.04, -0.03, 0].map(conDecimales)).toEqual(['+1,2', '+0,04', '−0,03', '+0']);
  });
});

describe('El lugar', () => {
  it('se elige una región en el mapa o en la lista, y cuesta su parte', () => {
    prepararAccion('modernizarRegadios');
    const { vista, uno, ordenar, estado } = abrir('agricultura');
    const todo = ordenar().textContent;
    const region = vista.elemento.querySelector<SVGElement>("[data-lugar='ESP-aragon']")!;
    region.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(uno<HTMLSelectElement>('.lugar__lista').value).toBe('ESP-aragon');
    expect(uno('.lugar__pie').textContent).toMatch(/Aragón 3 % de la población · renta 1\d\d %/);
    expect(ordenar().textContent).not.toBe(todo);
    ordenar().click();
    expect(estado.acciones![0]!.lugar).toMatchObject({ id: 'ESP-aragon', nombre: 'Aragón' });
    // (Al motor solo va lo que necesita, sin el dibujo.)
    expect(Object.keys(estado.acciones![0]!.lugar!).sort()).toEqual([
      'id',
      'nombre',
      'parte',
      'renta',
    ]);
  });

  it('en una ciudad: de entrada, la mayor; sin mapa, lo decide el ministerio', async () => {
    prepararAccion('visitaOficial');
    const { uno, ordenar } = abrir('presidencia');
    expect(uno('.lugar__pie').textContent).toContain('Madrid');
    expect(ordenar().disabled).toBe(false);
    olvidarAcciones();
    prepararAccion('visitaOficial');
    const sin = abrir('presidencia', nueva(), false);
    expect(sin.ordenar().disabled).toBe(false);
    await vi.waitFor(() => expect(sin.panel().textContent).toContain('No se ha podido cargar'));
    limpio(sin.vista.elemento);
  });

  it('las partes de las regiones suman la población, y el mapa enseña lo principal del país', () => {
    for (const pais of ['ESP', 'USA', 'FRA', 'RUS', 'NGA', 'PRT']) {
      const { regiones, ciudades: suyas, vista } = lugaresDelPais(pais);
      expect(regiones.reduce((t, r) => t + r.parte, 0)).toBeCloseTo(1, 5);
      expect(suyas.length).toBeGreaterThan(0);
      for (const l of [...regiones, ...suyas]) {
        expect(l.parte).toBeGreaterThanOrEqual(0);
        expect(l.renta).toBeGreaterThan(0);
      }
      const [x, y, ancho, alto] = vista!;
      const dentro = regiones.filter(
        ({ punto: [px, py] }) => px >= x && px <= x + ancho && py >= y && py <= y + alto,
      );
      expect(dentro.reduce((t, r) => t + r.parte, 0)).toBeGreaterThan(0.6);
    }
    // (Estados Unidos, sin Alaska ni las islas: si no, saldría diminuto.)
    expect(lugaresDelPais('USA').vista![2]).toBeLessThan(200);
    // (Un país de una sola región: todo el país.)
    expect(lugaresDelPais('VAT').regiones).toEqual([]);
  });

  it('se piden una vez y, si fallan, se vuelven a pedir', async () => {
    let va = 0;
    const fuente = {
      regiones: () => (++va === 1 ? Promise.reject(new Error()) : Promise.resolve(capa)),
      datos: () => Promise.resolve(datos),
      ciudades: () => ciudades,
    };
    const lugares = crearLugares('ESP', fuente);
    await expect(lugares.pedir()).rejects.toThrow();
    expect(lugares.lugares).toBeNull();
    expect((await lugares.pedir()).regiones).toHaveLength(19);
    await lugares.pedir();
    expect(va).toBe(2);
    expect(lugares.lugares!.regiones).toHaveLength(19);
  });
});

describe('Las acciones desde otras pantallas', () => {
  it('se encuentran en el buscador, también por su ministerio', () => {
    const indice = crearIndice(
      ACCIONES.map((accion): EntradaBusqueda => ({
        tipo: 'accion',
        id: accion,
        nombre: nombreDeLaAccion(accion),
        pais: 'ESP',
        alias: [nombreMinisterio(ACCION[accion].ministerio)],
        peso: 0,
      })),
    );
    expect(buscar(indice, 'vacunacion')[0]!.entrada.id).toBe('vacunacion');
    const deSanidad = buscar(indice, 'sanidad').map(({ entrada }) => entrada.id);
    expect(deSanidad.sort()).toEqual([...accionesDe('sanidad')].sort());
  });

  it('la ventana de una emergencia propia lleva a las acciones que sirven ante ella', () => {
    const partida = nueva();
    const verAccion = vi.fn();
    prepararRespuestas({ partida, enviar: vi.fn(), verAccion });
    const hecho = epidemia(partida);
    const ventana = contenidoRespuesta(hecho);
    const botones = [...ventana.querySelectorAll<HTMLButtonElement>('.respuesta__acciones button')];
    expect(botones.map((b) => b.dataset.accion)).toContain('cuarentena');
    botones[0]!.click();
    expect(verAccion).toHaveBeenCalledWith(botones[0]!.dataset.accion);
    limpio(ventana.querySelector('.respuesta__acciones')!);
  });
});
