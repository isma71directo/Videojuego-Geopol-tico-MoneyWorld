// @vitest-environment happy-dom
/** Los apagones y la red eléctrica dibujados en el mapa, y el precio de la electricidad en pantalla (Fase 46). */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { ocurrir, type Acontecimiento } from '../src/sim/acontecimientos';
import { crearAzar } from '../src/sim/azar';
import type { EstadoConEnergia } from '../src/sim/energia';
import { decidirGobierno, type AccionGobierno } from '../src/sim/gobierno';
import { datoVivo } from '../src/sim/historial';
import { crearPartida, type EstadoPais, type Partida } from '../src/sim/partida';
import { crearApagonMapa } from '../src/ui/apagon-mapa';
import { vistaEnergia } from '../src/ui/energia-vista';
import { cifrasDe, iconoDe, lineasDe, SONIDO_TIPO, titularDe } from '../src/ui/hechos-vista';
import { crearRedDeLuz, trazosDeLuz } from '../src/ui/red-mapa';

const { paises } = JSON.parse(
  readFileSync('public/data/paises-2010.json', 'utf8'),
) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
const nueva = (paisId = 'ESP'): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: 46 },
    paises,
    gobiernos,
  );
type Estado = EstadoPais & EstadoConEnergia;
const de = (partida: Partida): Estado => partida.paises[partida.jugador.paisId] as Estado;
const texto = (e: Element | null | undefined): string =>
  (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
const apagar = (partida: Partida, intensidad: 1 | 4 = 4): Acontecimiento =>
  ocurrir(partida, {
    tipo: 'apagon',
    pais: partida.jugador.paisId,
    fecha: partida.fecha,
    lugar: 0,
    intensidad,
  })!;
beforeEach(() => document.body.replaceChildren());

describe('la red eléctrica en el mapa del mundo (tarea f46-t3)', () => {
  it('cada línea va hacia donde se gasta, y también se ven las que van a otros países', () => {
    const partida = nueva();
    const trazos = trazosDeLuz(partida, 'ESP');
    expect(trazos.filter((l) => !l.fuera).length).toBeGreaterThan(15);
    const fuera = trazos.filter((l) => l.fuera);
    const conOtros = fuera.map((l) => [l.de, l.hasta].find((id) => !id.startsWith('ESP'))!);
    expect(new Set(conOtros.map((id) => id.slice(0, 3)))).toEqual(
      new Set(['FRA', 'PRT', 'MAR', 'AND']),
    );
    // Madrid gasta más de lo que produce: le llega de las demás.
    const aMadrid = trazos.filter(
      (l) => l.hasta === 'ESP-comunidad-de-madrid' || l.de === 'ESP-comunidad-de-madrid',
    );
    expect(aMadrid.length).toBeGreaterThan(0);
    expect(aMadrid.some((l) => l.hasta === 'ESP-comunidad-de-madrid')).toBe(true);
  });

  it('sin su capa no se dibuja, y sin las ciudades espera', () => {
    let pais: string | null = null;
    vi.stubGlobal('fetch', () => new Promise(() => undefined));
    const red = crearRedDeLuz({ enlacesDeNudos: () => [] } as never, nueva(), () => pais);
    red.refrescar();
    pais = 'ESP';
    red.refrescar();
    expect(red.elemento.childNodes).toHaveLength(0);
    vi.unstubAllGlobals();
  });

  it('la capa enseña lo que se puede producir frente a lo que se gasta', () => {
    const partida = nueva();
    const dato = (id: string): number => datoVivo(partida, id, 'margenElectrico')!;
    expect(dato('ESP')).toBeGreaterThan(150);
    expect(dato('NPL')).toBeLessThan(105);
    const { energia } = de(partida);
    energia.falta = 0.2 * energia.demanda;
    expect(dato('ESP')).toBeCloseTo(80, 0);
  });
});

describe('un apagón en el mapa', () => {
  it('oscurece sus regiones y las enciende cuando vuelve la electricidad', () => {
    const partida = nueva();
    let ahora = 0;
    const abrir = vi.fn();
    const mapa = { enlacesDeRegiones: () => [[[10, 20] as const, [10, 20] as const]] };
    const capa = crearApagonMapa(mapa as never, partida, abrir, () => ahora);
    const marcas = () => capa.elemento.querySelectorAll<HTMLElement>('.apagon-mapa__marca');
    capa.refrescar();
    expect(marcas()).toHaveLength(0);
    apagar(partida);
    const { regiones, hasta } = de(partida).energia.apagon!;
    capa.refrescar();
    expect(marcas()).toHaveLength(regiones.length);
    expect(marcas()[0]!.getAttribute('aria-label')).toMatch(/: sin electricidad$/);
    expect(marcas()[0]!.style.transform).toContain('10px, 20px');
    marcas()[0]!.click();
    expect(abrir).toHaveBeenCalled();
    // Aunque el tiempo vaya deprisa, se ve unos segundos.
    partida.fecha = '2010-02-01';
    expect(partida.fecha > hasta).toBe(true);
    capa.refrescar();
    expect(marcas()).toHaveLength(regiones.length);
    ahora = 7000;
    capa.refrescar();
    expect(marcas()).toHaveLength(0);
  });

  it('tiene icono, sonido, titular y las regiones en su noticia', () => {
    const partida = nueva();
    const hecho = apagar(partida, 1);
    expect(iconoDe(hecho.tipo)).toBe('apagon');
    expect(SONIDO_TIPO.apagon).toBe('apagon');
    expect(SONIDO_TIPO.faltaLuz).toBe('corteLuz');
    const todo = [
      titularDe(hecho),
      ...lineasDe(hecho),
      ...cifrasDe(hecho).map((c) => `${c.nombre} ${c.valor}`),
    ].join(' ');
    expect(todo).not.toContain('juego.');
    expect(todo).not.toMatch(/\{\w+\}/);
  });
});

describe('Energía › Precio y cortes', () => {
  function montar(partida: Partida) {
    const decidir = vi.fn((accion: AccionGobierno) => {
      decidirGobierno(partida, accion, crearAzar(3));
    });
    const lugares = { lugares: null, pedir: () => Promise.reject(new Error('sin mapa')) };
    const { elemento } = vistaEnergia({ partida, decidir, lugares: lugares as never });
    document.body.append(elemento);
    const foco = (cual: string) =>
      elemento.querySelector<HTMLInputElement>(`[data-foco="${cual}"]`);
    const pulsar = (nombre: string): void =>
      [...elemento.querySelectorAll<HTMLButtonElement>('button')]
        .find((b) => texto(b) === nombre)!
        .click();
    pulsar('Precio y cortes');
    return { elemento, decidir, foco, pulsar };
  }

  it('probar una tarifa más baja enseña lo que cuesta; al aplicarla, se paga', () => {
    const partida = nueva();
    const { elemento, decidir, foco } = montar(partida);
    expect(texto(elemento)).not.toContain('juego.');
    expect(foco('precio-aplicar')).toBeNull();
    const barra = foco('precio-hogares')!;
    barra.value = '80';
    barra.dispatchEvent(new Event('input', { bubbles: true }));
    expect(texto(elemento)).toContain('Coste para el Estado, al año');
    foco('precio-aplicar')!.click();
    expect(decidir).toHaveBeenCalledTimes(1);
    expect(de(partida).energia.precio!.hogares).toBeCloseTo(0.8 * 225, -1);
    expect(foco('precio-aplicar')).toBeNull();
  });

  it('con un precio máximo cambian los controles, y también se elige a quién se corta antes', () => {
    const partida = nueva();
    const { elemento, foco, pulsar } = montar(partida);
    pulsar('Precio máximo');
    expect(foco('precio-hogares')).toBeNull();
    expect(foco('precio-tope')).not.toBeNull();
    pulsar('Primero, la industria');
    foco('precio-aplicar')!.click();
    expect(de(partida).energia.precio).toMatchObject({ regimen: 'maximo', cortes: 'industria' });
    expect(texto(elemento)).toContain('Probabilidad de un apagón en un año');
    expect(texto(elemento)).not.toContain('juego.');
  });
});
