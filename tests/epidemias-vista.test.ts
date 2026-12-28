// @vitest-environment happy-dom
/** La pestaña «Epidemias» y los contagios en el mapa (tareas f40-t2 y f40-t3). */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { motivoDe } from '../src/sim/acciones';
import type { Acontecimiento } from '../src/sim/acontecimientos';
import { semanaDeEpidemias } from '../src/sim/alerta-sanitaria';
import { tipoDelHecho } from '../src/sim/avisos';
import { crearAzar } from '../src/sim/azar';
import { sumarDias } from '../src/sim/efectos';
import { empezarEpidemia, type Epidemia } from '../src/sim/epidemias';
import { decidirGobierno, type AccionGobierno } from '../src/sim/gobierno';
import { datoVivo } from '../src/sim/historial';
import { crearPartida, type Partida } from '../src/sim/partida';
import { crearPropagacion, propagacionDe } from '../src/ui/epidemia-mapa';
import { refrescarEpidemias, valorMedida, vistaEpidemias } from '../src/ui/epidemias-vista';
import { lineasDe, titularDe } from '../src/ui/hechos-vista';

const { paises } = JSON.parse(
  readFileSync('public/data/paises-2010.json', 'utf8'),
) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
let semilla = 21;
const nueva = (): Partida =>
  crearPartida(
    { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: semilla++ },
    paises,
    gobiernos,
  );
const texto = (e: Element | null | undefined): string =>
  (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
/** Una neumonía conocida que ya ha llegado a España desde Francia. */
function conEpidemia(partida: Partida): Epidemia {
  const epidemia = empezarEpidemia(partida, 'neumonia', 'CHN', partida.fecha, crearAzar(4))!;
  const suyo = { ...epidemia.paises.CHN!, contagiados: 0.0004 };
  Object.assign(epidemia.paises, {
    CHN: { ...suyo },
    FRA: { ...suyo, de: 'CHN' },
    ESP: { ...suyo, de: 'FRA' },
  });
  epidemia.conocida = true;
  return epidemia;
}
function pasar(partida: Partida, semanas: number): void {
  const azar = crearAzar(8);
  for (let i = 0; i < semanas; i++) {
    partida.fecha = sumarDias(partida.fecha, 7);
    semanaDeEpidemias(partida, azar);
  }
}
function montar(partida: Partida) {
  const decidir = vi.fn((accion: AccionGobierno) => {
    decidirGobierno(partida, accion, crearAzar(3));
  });
  const verEnElMapa = vi.fn();
  const { elemento, ...vista } = vistaEpidemias({ partida, decidir, verEnElMapa });
  document.body.append(elemento);
  const foco = (id: string): HTMLElement | null => elemento.querySelector(`[data-foco="${id}"]`);
  return {
    elemento,
    vista,
    decidir,
    verEnElMapa,
    foco,
    mover(palanca: string, valor: number) {
      const mando = foco(`medida-${palanca}`) as HTMLInputElement;
      mando.value = String(valor);
      mando.dispatchEvent(new Event('input'));
      mando.dispatchEvent(new Event('change'));
    },
    fila: (medida: string) => elemento.querySelector(`table [data-medida="${medida}"]`),
  };
}

describe('Política › Sanidad › Epidemias (tarea f40-t2)', () => {
  beforeEach(() => document.body.replaceChildren());

  it('sin epidemias lo dice y lleva a las acciones que preparan al país', () => {
    const { elemento } = montar(nueva());
    expect(texto(elemento)).toContain('no hay ninguna epidemia');
    expect(elemento.querySelector('[data-ir="ministerio-sanidad/acciones"]')).not.toBeNull();
    expect(elemento.querySelector('table')).toBeNull();
  });

  it('enseña cada epidemia, con lo que pasa en el país y en el mundo', () => {
    const partida = nueva();
    conEpidemia(partida);
    const { elemento, foco, verEnElMapa } = montar(partida);
    expect(texto(elemento.querySelector('.epidemia__nombre'))).toBe('Neumonía vírica de 2010');
    expect(texto(elemento.querySelector('.epidemia'))).toMatch(
      /Empezó en .*Países afectados\s*3.*Enfermos en el país\s*19 mil.*Cada enfermo contagia a\s*[12],\d/,
    );
    expect(elemento.querySelector('.epidemia__paises [data-propio]')).not.toBeNull();
    expect(texto(elemento.querySelector('.epidemia__vacuna'))).toMatch(/Investigación.*: 0 %/);
    foco('ver-mapa-epidemias')!.click();
    expect(verEnElMapa).toHaveBeenCalledOnce();
  });

  it('se prueban unas medidas, se ve lo que cambia y se aplican sin votar', () => {
    const partida = nueva();
    conEpidemia(partida);
    const { decidir, foco, mover, fila } = montar(partida);
    expect(foco('aplicar-epidemia')).toBeNull();
    mover('restricciones', 2);
    expect(fila('muertes')!.querySelector('[data-tono]')!.getAttribute('data-tono')).toBe('bien');
    expect(fila('coste')).not.toBeNull();
    mover('refuerzo', 0.5);
    foco('primero-sanitarios')!.click();
    expect(foco('primero-sanitarios')!.getAttribute('aria-pressed')).toBe('true');
    foco('aplicar-epidemia')!.click();
    expect(decidir).toHaveBeenCalledWith({
      tipo: 'epidemia',
      cambio: { restricciones: 2, refuerzo: 0.5, primero: 'sanitarios' },
    });
    expect(partida.paises.ESP!.alerta!.medidas).toMatchObject({ restricciones: 2, refuerzo: 0.5 });
    // Lo aplicado ya es lo actual: no queda nada por aplicar.
    expect(foco('aplicar-epidemia')).toBeNull();
    expect((foco('medida-restricciones') as HTMLInputElement).value).toBe('2');
    mover('restricciones', 3);
    foco('deshacer-epidemia')!.click();
    expect((foco('medida-restricciones') as HTMLInputElement).value).toBe('2');
  });

  it('se pone al día cada semana y, al acabar, queda en las anteriores', () => {
    const partida = nueva();
    const epidemia = conEpidemia(partida);
    epidemia.paises.ESP!.noticia = true;
    const { elemento } = montar(partida);
    const antes = texto(elemento.querySelector('.epidemia'));
    pasar(partida, 4);
    refrescarEpidemias();
    expect(texto(elemento.querySelector('.epidemia'))).not.toBe(antes);
    expect(texto(elemento)).toContain('semana a semana');
    epidemia.semanas = 999;
    pasar(partida, 1);
    refrescarEpidemias();
    expect(texto(elemento)).toMatch(/Epidemias anteriores.*Neumonía vírica de 2010.*En el país, /);
  });

  it('dice cada medida con su nombre', () => {
    expect(valorMedida('restricciones', 3)).toBe('Confinamiento');
    expect(valorMedida('fronteras', 1)).toBe('Con controles');
    expect(valorMedida('rastreo', 0)).toBe('Nada');
    expect(valorMedida('vacunas', 0.6)).toBe('60 %');
  });

  it('la llegada es un aviso grave y permite las acciones de emergencia mientras dure', () => {
    const partida = nueva();
    conEpidemia(partida);
    pasar(partida, 3);
    const esp = partida.paises.ESP!;
    const llega = esp.historial!.find((h) => h.tipo === 'epidemiaLlega') as Acontecimiento;
    expect(titularDe(llega)).toMatch(/^Neumonía vírica: los contagios se extienden/);
    expect(lineasDe(llega)[0]).toContain('Se contagia por el aire');
    expect(tipoDelHecho(llega, 'ESP')).toBe('catastrofes');
    expect(tipoDelHecho(llega, 'FRA')).toBe('paises');
    const muchoDespues = sumarDias(partida.fecha, 200);
    expect(motivoDe(esp as never, 'hospitalesCampana', muchoDespues)?.id).toBe(llega.id);
    delete esp.alerta;
    expect(motivoDe(esp as never, 'hospitalesCampana', muchoDespues)).toBeNull();
  });
});

describe('los contagios en el mapa (tarea f40-t3)', () => {
  const lugar = ({ pais }: { pais: string }) => ({ pais, nombre: pais, lat: 0, lon: 0 });
  const sitios: Record<string, readonly [number, number]> = { CHN: [700, 200], FRA: [100, 100] };
  const mapa = {
    enlacesEnPantalla: (_: unknown, pais: string) => [
      [[700, 200], sitios[pais] ?? [60, 160]] as [[number, number], [number, number]],
    ],
  };

  it('la capa da los enfermos por cada 100.000 habitantes; sin epidemias, cero', () => {
    const partida = nueva();
    expect(datoVivo(partida, 'ESP', 'contagios')).toBe(0);
    const epidemia = conEpidemia(partida);
    expect(datoVivo(partida, 'ESP', 'contagios')).toBeCloseTo(40, 6);
    expect(datoVivo(partida, 'PRT', 'contagios')).toBe(0);
    epidemia.conocida = false;
    expect(datoVivo(partida, 'ESP', 'contagios')).toBe(0);
  });

  it('una línea por cada llegada reciente y un foco donde hay más enfermos', () => {
    const partida = nueva();
    const epidemia = conEpidemia(partida);
    let puesta = false;
    const dibujo = crearPropagacion(mapa as never, partida, () => puesta, lugar as never);
    dibujo.refrescar();
    expect(dibujo.elemento.childElementCount).toBe(0);
    puesta = true;
    dibujo.refrescar();
    const caminos = () => [...dibujo.elemento.querySelectorAll('.propagacion__camino')];
    expect(
      propagacionDe(partida)
        .caminos.map(({ a, de }) => `${de}-${a}`)
        .sort(),
    ).toEqual(['CHN-FRA', 'FRA-ESP']);
    expect(caminos()).toHaveLength(2);
    expect(dibujo.elemento.querySelectorAll('.propagacion__foco')).toHaveLength(3);
    // Los que siguen no vuelven a dibujarse desde el principio; los viejos se quitan.
    const [primero] = caminos();
    epidemia.paises.PRT = { ...epidemia.paises.ESP!, desde: partida.fecha, de: 'ESP' };
    dibujo.refrescar();
    expect(caminos()).toHaveLength(3);
    expect(caminos()).toContain(primero);
    partida.fecha = sumarDias(partida.fecha, 120);
    dibujo.refrescar();
    expect(caminos()).toHaveLength(0);
    puesta = false;
    dibujo.refrescar();
    expect(dibujo.elemento.childElementCount).toBe(0);
  });
});
