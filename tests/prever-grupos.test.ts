// @vitest-environment happy-dom
/** Quién gana y quién pierde antes de decidir (Fase 63, tarea f63-t3). */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { avanzarGrupos, GRUPOS_SOCIALES, type Grupo, type GruposPais } from '../src/sim/grupos';
import { aplicarLaboral } from '../src/sim/laboral';
import { crearPartida, type Partida } from '../src/sim/partida';
import {
  LEYES_CON_GRUPOS,
  preverGrupos,
  type LeyConGrupos,
  type LoQueSePrueba,
} from '../src/sim/prever-grupos';
import type { CambioPresupuesto, Ministerio } from '../src/sim/presupuesto';
import type { PaisConDatos } from '../src/sim/acontecimientos';
import { losGrupos } from '../src/ui/ley-poblacion';
import { presupuestoMinisterio } from '../src/ui/presupuesto-ministerio';
import { quienGana, quienGanaEnBreve } from '../src/ui/quien-gana';

const { paises } = JSON.parse(
  readFileSync('public/data/paises-2010.json', 'utf8'),
) as ConjuntoPaises;
const gobiernos = JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')).paises;
const nueva = (paisId = 'ESP'): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: false, semilla: 3 },
    paises,
    gobiernos,
  );
let partida: Partida;
beforeAll(() => {
  partida = nueva();
});
const esp = () => partida.paises.ESP as PaisConDatos & { grupos: GruposPais };
const con = (prueba: LoQueSePrueba) => {
  const { grupos, media } = preverGrupos(partida, 'ESP', prueba)!;
  const de = (g: Grupo): number => grupos.find((x) => x.grupo === g)?.puntos ?? 0;
  return { grupos, media, de };
};
const ley = (cual: LeyConGrupos, cambio: object) => con({ ley: cual, cambio });
const impuesto = (tipo: 'impuesto' | 'crearImpuesto', k: string, valor: unknown) =>
  con({ cambios: [{ tipo, impuesto: k, valor } as CambioPresupuesto] });
const gasta = (ministerio: Ministerio, factor: number) =>
  con({
    cambios: [{ tipo: 'partida', ministerio, partida: 'todas', factor, cuando: 'mes' }],
  });

describe('quién gana y quién pierde', () => {
  it('sin cambiar nada, nadie; y lo de la partida no se toca', () => {
    const antes = JSON.stringify(esp());
    expect(con({ cambios: [] })).toMatchObject({ grupos: [], media: 0 });
    for (const cual of LEYES_CON_GRUPOS) expect(ley(cual, {}).grupos, cual).toEqual([]);
    ley('laboral', { minimo: 0.6 });
    ley('educacion', { concertada: 0.5 });
    ley('migracion', { integracion: 1.5 });
    gasta('sanidad', 0.7);
    expect(JSON.stringify(esp())).toBe(antes);
  });

  it('subir el salario mínimo gusta a los trabajadores y molesta a los empresarios', () => {
    const { minimo } = esp().laboral!.politica;
    const sube = ley('laboral', { minimo: minimo * 1.25 });
    expect(sube.de('trabajadores')).toBeGreaterThan(1);
    expect(sube.de('empresarios')).toBeLessThan(-1);
    const baja = ley('laboral', { minimo: minimo * 0.75 });
    expect(baja.de('trabajadores')).toBeLessThan(-1);
    expect(baja.de('empresarios')).toBeGreaterThan(1);
    // De quien más gana a quien más pierde.
    const puntos = sube.grupos.map((g) => g.puntos);
    expect(puntos).toEqual([...puntos].sort((a, b) => b - a));
  });

  it('cada impuesto lo nota quien lo paga', () => {
    const { iva, sociedades } = esp().presupuesto.impuestos;
    const masIva = impuesto('impuesto', 'iva', { ...iva, general: iva.general + 5 });
    expect(masIva.de('claseMedia')).toBeLessThan(-2);
    expect(masIva.de('claseMedia')).toBeLessThan(masIva.de('empresarios'));
    expect(masIva.media).toBeLessThan(0);
    const mas = impuesto('impuesto', 'sociedades', { ...sociedades, general: 40, pymes: 35 });
    expect(mas.de('empresarios')).toBeLessThan(-3);
    expect(mas.de('claseMedia')).toBeGreaterThan(-1);
    const ricos = impuesto('crearImpuesto', 'patrimonio', 1);
    expect(ricos.de('claseAlta')).toBeLessThan(-5);
    expect(ricos.de('trabajadores')).toBeGreaterThanOrEqual(0);
    expect(impuesto('impuesto', 'tasasUniversitarias', 60).de('estudiantes')).toBeLessThan(-3);
  });

  it('el gasto, quien usa el servicio y quien trabaja en él', () => {
    const [menos, mas] = [gasta('sanidad', 0.8), gasta('sanidad', 1.3)];
    expect(menos.de('jubilados')).toBeLessThan(-3);
    expect(menos.de('funcionarios')).toBeLessThan(-3);
    expect(mas.de('jubilados')).toBeGreaterThan(3);
    expect(menos.media).toBeLessThan(0);
    expect(gasta('defensa', 1.3).de('militares')).toBeGreaterThan(5);
    expect(gasta('territorial', 0.7).de('regionalistas')).toBeLessThan(-5);
    // (Gastar menos en otra cosa no contenta a las regiones.)
    expect(menos.de('regionalistas')).toBeLessThanOrEqual(0.2);
    const paro = esp().presupuesto.prestacionParado;
    expect(
      con({ cambios: [{ tipo: 'prestacion', prestacionParado: paro * 0.7 }] }).de('parados'),
    ).toBeLessThan(-3);
  });

  it('las demás leyes', () => {
    expect(ley('pensiones', { edad: 70 }).de('jubilados')).toBeLessThan(-5);
    expect(ley('pensiones', { edad: 70 }).de('trabajadores')).toBeLessThan(0);
    const menosMedida = esp().familias!.politica.planificacion / 2;
    expect(ley('familias', { planificacion: menosMedida }).de('laicos')).toBeLessThan(0);
    expect(ley('familias', { planificacion: menosMedida }).de('religiosos')).toBeGreaterThan(0);
    expect(ley('migracion', { integracion: 2 }).de('inmigrantes')).toBeGreaterThan(5);
    expect(ley('sanidad', { cobertura: 0.5 }).de('jubilados')).toBeLessThan(-1);
    const { concertada } = esp().educacion!.modelo;
    const mas = ley('educacion', { concertada: concertada + 0.2 });
    expect(mas.de('religiosos')).toBeGreaterThan(2);
    expect(mas.de('laicos')).toBeLessThan(-2);
    expect(ley('politicaEducativa', { sueldo: 0.1 }).de('estudiantes')).toBeGreaterThan(1);
    // Gastar más en todo lo pagan las cuentas: a quien las mira no le gusta.
    expect(ley('politicaEducativa', { sueldo: 0.1 }).de('claseAlta')).toBeLessThanOrEqual(0);
  });

  it('se cumple: aprobado el cambio, los grupos van hacia donde se dijo', () => {
    const p = nueva();
    const estado = p.paises.ESP as PaisConDatos & { grupos: GruposPais };
    const cambio = { minimo: estado.laboral!.politica.minimo * 1.3 };
    const dicho = preverGrupos(p, 'ESP', { ley: 'laboral', cambio })!;
    const antes = { ...estado.grupos.contento };
    aplicarLaboral(estado as Parameters<typeof aplicarLaboral>[0], cambio, p.fecha);
    for (let i = 0; i < 6; i++) avanzarGrupos(estado, 'ESP', p.fecha, 1);
    for (const { grupo, puntos } of dicho.grupos) {
      if (Math.abs(puntos) < 1) continue;
      expect(Math.sign(estado.grupos.contento[grupo] - antes[grupo]), grupo).toBe(
        Math.sign(puntos),
      );
    }
  });
});

describe('en la pantalla', () => {
  it('salen los que ganan y los que pierden, con sus puntos', () => {
    const caja = document.createElement('div');
    caja.append(
      ...quienGana({
        grupos: [
          { grupo: 'trabajadores', puntos: 2.2 },
          { grupo: 'jovenes', puntos: 1 },
          ...GRUPOS_SOCIALES.slice(2, 10).map((grupo) => ({ grupo, puntos: -1 })),
          { grupo: 'claseAlta', puntos: -5 },
        ],
        media: -0.4,
      }),
    );
    const [ganan, pierden] = [...caja.querySelectorAll('[data-lado]')];
    expect(ganan!.querySelectorAll('li')).toHaveLength(2);
    expect(pierden!.querySelector('li')!.textContent!.trim()).toBe('Clase alta−5');
    expect(pierden!.querySelector('.quien-gana__mas')!.textContent).toBe('y 3 más');
    expect(caja.textContent).toContain('−0,4 puntos');
    expect(quienGana(null)).toEqual([]);
    expect(quienGana({ grupos: [], media: 0 })[0]!.textContent).toContain('Ningún grupo');
    const [linea] = quienGanaEnBreve({
      grupos: [{ grupo: 'claseAlta', puntos: 2 }],
      media: 0,
    });
    expect(linea!.textContent).toBe('Ganan: clase alta (+2). Pierden: ninguno.');
  });

  it('en una ley, y en el presupuesto de un ministerio al mover una partida', () => {
    const [seccion] = losGrupos(partida, 'laboral', { minimo: 0.7 });
    expect(seccion!.querySelector('[data-lado="ganan"]')!.textContent).toContain('Trabajadores');
    expect(losGrupos(partida, 'industria', {})).toEqual([]);
    const { presupuesto, economia } = esp();
    const prever = vi.fn((cambios: readonly CambioPresupuesto[]) =>
      preverGrupos(partida, 'ESP', { cambios }),
    );
    const { elemento } = presupuestoMinisterio({
      ministerio: 'sanidad',
      ordenar: () => undefined,
      fuente: () => ({ presupuesto, economia, fecha: partida.fecha, quienGana: prever }),
    });
    expect(elemento.querySelector('.quien-gana')).toBeNull();
    const mandos = [...elemento.querySelectorAll<HTMLInputElement>('input[type="range"]')];
    mandos[1]!.value = '-40';
    mandos[1]!.dispatchEvent(new Event('input'));
    expect(prever).toHaveBeenCalled();
    expect(elemento.querySelector('.quien-gana [data-lado="pierden"]')!.textContent).toContain(
      'Jubilados',
    );
  });
});
