import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { problemasDe } from '../src/sim/asesores';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar, type Azar } from '../src/sim/azar';
import config from '../src/sim/config/infraestructuras.json';
import obras from '../src/sim/config/obras-publicas.json';
import {
  decidirInfraestructuras,
  enPeligro,
  loQueHariaConLasInfraestructuras,
  preverInfraestructuras,
  sistemaInfraestructuras,
  type EstadoInfra,
} from '../src/sim/decidir-infraestructuras';
import { habitantes } from '../src/sim/demografia';

import { decidirGobierno } from '../src/sim/gobierno';
import {
  costeDeConservar,
  costeDeReparar,
  impedimentoReparar,
  INFRA,
  mesDeInfraestructuras,
  obrasEnMarcha,
  parteAbierta,
  ponerInfraestructuras,
  porRegiones,
  puntosDeEdificios,
  resumenDe,
  TIPOS_INFRA,
  type TipoInfra,
} from '../src/sim/infraestructuras';
import { crearPartida, type Partida } from '../src/sim/partida';
import { ponerConexion } from '../src/sim/transporte';
import { mesDeSanidad } from '../src/sim/sanidad';

const { paises } = JSON.parse(
  readFileSync('public/data/paises-2010.json', 'utf8'),
) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
/** (Sin las obras de alta velocidad que España ya tenía en marcha: tests/transporte.test.ts.) */
const nueva = (paisId = 'ESP'): Partida => {
  const partida = crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: 5 },
    paises,
    gobiernos,
  );
  partida.paises[paisId]!.infraestructuras!.obras = [];
  return partida;
};
const de = (partida: Partida, id = partida.jugador.paisId): EstadoInfra =>
  partida.paises[id] as EstadoInfra;
const siempre = (n: number): Azar => ({
  ...crearAzar(1),
  siguiente: () => n,
  probabilidad: (p) => n < p,
});
const meses = (estado: EstadoInfra, n: number): void => {
  for (let i = 0; i < n; i++) mesDeInfraestructuras(estado);
};
const conserva = (n: number): Record<TipoInfra, number> =>
  Object.fromEntries(TIPOS_INFRA.map((tipo) => [tipo, n])) as Record<TipoInfra, number>;
const mes = (partida: Partida, fecha: string, azar: Azar): void =>
  sistemaInfraestructuras([{ ritmo: 'mensual', fecha, hora: 0 } as never], partida, azar);

describe('las infraestructuras de 2010 (tareas f42-t1 y f42-t2)', () => {
  it('cada región de cada país tiene las suyas, y al empezar no cuestan ni cambian nada', () => {
    const partida = nueva();
    let paisesConEllas = 0;
    for (const [id, estado] of Object.entries(partida.paises)) {
      const { infraestructuras: i, territorio } = estado;
      if (!i) continue;
      paisesConEllas++;
      const regiones = territorio ? Object.keys(territorio.regiones).length : 1;
      for (const tipo of TIPOS_INFRA) {
        const filas = porRegiones(estado as EstadoInfra, tipo);
        expect(filas, `${id} ${tipo}`).toHaveLength(regiones);
        for (const r of filas) {
          // (Hay sitios sin metro, sin mar o sin autopistas.)
          if (INFRA[tipo].red && r.cap === 0) continue;
          expect(r.edificios, `${id} ${tipo} ${r.region}`).toBeGreaterThan(0);
          expect(r.estado).toBeGreaterThan(5);
          expect(r.estado).toBeLessThan(97);
          // (Una central no trabaja todo el año; las de petróleo, a veces, casi nada.)
          expect(r.llenas).toBeGreaterThan(INFRA[tipo].central ? 0 : 0.3);
          expect(r.llenas).toBeLessThan(INFRA[tipo].central ? 1 : 6);
        }
      }
      for (const ministerio of ['sanidad', 'educacion', 'justicia', 'interior'] as const) {
        expect(puntosDeEdificios(estado as EstadoInfra, ministerio)).toBeCloseTo(0, 1);
      }
      expect(estado.presupuesto!.transversales.infraestructuras).toBeUndefined();
    }
    expect(paisesConEllas).toBeGreaterThan(190);
  });

  it('en España se parecen a las que había', () => {
    const esp = de(nueva());
    const n = (tipo: TipoInfra): number => resumenDe(esp, tipo).edificios;
    expect(n('hospitales')).toBeGreaterThan(700);
    expect(n('hospitales')).toBeLessThan(900);
    expect(n('universidades')).toBeGreaterThan(55);
    expect(n('universidades')).toBeLessThan(90);
    expect(n('prisiones')).toBeGreaterThan(70);
    expect(n('prisiones')).toBeLessThan(100);
    expect(resumenDe(esp, 'prisiones').llenas).toBeCloseTo(1.18, 1);
    // Las camas son las de la sanidad.
    const { abiertas } = resumenDe(esp, 'hospitales');
    expect((1000 * abiertas) / habitantes(esp.demografia)).toBeCloseTo(esp.sanidad!.base.camas, 2);
    // Una región con más gente tiene más.
    const hospitales = porRegiones(esp, 'hospitales');
    const camas = (id: string): number => hospitales.find((r) => r.region === id)!.cap;
    expect(camas('ESP-andalucia')).toBeGreaterThan(5 * camas('ESP-extremadura'));
  });

  it('una partida anterior las recibe al cargar', () => {
    const partida = nueva();
    const antes = structuredClone(partida.paises.FRA!.infraestructuras);
    for (const estado of Object.values(partida.paises)) delete estado.infraestructuras;
    ponerInfraestructuras(partida);
    ponerConexion(partida);
    expect(partida.paises.FRA!.infraestructuras).toEqual(antes);
  });
});

describe('sin conservarlas, envejecen (tarea f42-t3)', () => {
  it('una infraestructura sin mantenimiento pierde estado y, después, capacidad', () => {
    const esp = de(nueva());
    const antes = resumenDe(esp, 'colegios');
    Object.assign(esp.infraestructuras.conserva, conserva(0));
    meses(esp, 24);
    const pronto = resumenDe(esp, 'colegios');
    expect(pronto.estado).toBeLessThan(antes.estado - 6);
    meses(esp, 96);
    const tarde = resumenDe(esp, 'colegios');
    expect(tarde.estado).toBeLessThan(config.cabe.desde);
    expect(tarde.abiertas).toBeLessThan(0.9 * tarde.cap);
    expect(tarde.llenas).toBeGreaterThan(antes.llenas);
    expect(puntosDeEdificios(esp, 'educacion')).toBeLessThan(-4);
    // Se ahorra dinero mientras tanto.
    expect(esp.presupuesto.transversales.infraestructuras).toBeLessThan(0);
    expect(parteAbierta(100)).toBe(1);
    expect(parteAbierta(0)).toBeCloseTo(config.cabe.minimo);
  });

  it('con lo de 2010 no mejoran solas, y recortar en el ministerio también las envejece', () => {
    const igual = de(nueva());
    const recorte = de(nueva());
    recorte.presupuesto.ministerios.sanidad.mantenimiento *= 0.6;
    recorte.presupuesto.ministerios.sanidad.inversion *= 0.6;
    const { estado } = resumenDe(igual, 'hospitales');
    meses(igual, 120);
    meses(recorte, 120);
    expect(resumenDe(igual, 'hospitales').estado).toBeLessThan(estado);
    expect(resumenDe(igual, 'hospitales').estado).toBeGreaterThan(estado - 6);
    expect(resumenDe(recorte, 'hospitales').estado).toBeLessThan(estado - 12);
    // Los de otros ministerios, no.
    expect(resumenDe(recorte, 'prisiones').estado).toBeCloseTo(
      resumenDe(igual, 'prisiones').estado,
      1,
    );
  });

  it('las camas que se cierran alargan las listas de espera', () => {
    const esp = de(nueva());
    for (const k of esp.infraestructuras.redes.hospitales.estado.keys()) {
      esp.infraestructuras.redes.hospitales.estado[k] = 15;
    }
    const { camas } = esp.sanidad!;
    mesDeInfraestructuras(esp);
    mesDeSanidad(esp);
    expect(esp.sanidad!.camas).toBeLessThan(0.65 * camas);
  });

  it('si se dejan caer, cierran algunas de urgencia, y el asesor lo avisa antes', () => {
    const partida = nueva();
    const esp = de(partida);
    const edificios = (): boolean =>
      problemasDe(partida, 'ESP').some(({ problema }) => problema === 'edificios');
    expect(edificios()).toBe(false);
    expect(enPeligro(esp)).toHaveLength(0);
    Object.assign(esp.infraestructuras.conserva, conserva(0));
    meses(esp, 36);
    expect(edificios()).toBe(true);
    meses(esp, 84);
    expect(enPeligro(esp).length).toBeGreaterThan(20);
    const { popularidad } = esp;
    const cierres = (): number =>
      esp.historial!.filter(({ tipo }) => tipo === 'cierreEdificios').length;
    mes(partida, '2020-02-01', siempre(0));
    expect(cierres()).toBe(1);
    expect(esp.popularidad).toBeLessThan(popularidad);
    // (No todos los meses.)
    mes(partida, '2020-03-01', siempre(0));
    expect(cierres()).toBe(1);
  });
});

describe('lo que se decide (Fase 42)', () => {
  it('conservar más cuesta dinero y las mejora poco a poco', () => {
    const partida = nueva();
    const esp = de(partida);
    const orden = {
      tipo: 'infraestructuras',
      accion: { tipo: 'conservar', cambio: { prisiones: 2.7, hospitales: Number.NaN } },
    } as const;
    expect(decidirGobierno(partida, orden, siempre(0.5))).toBe(true);
    expect(esp.infraestructuras.conserva.prisiones).toBe(2);
    expect(esp.infraestructuras.conserva.hospitales).toBe(1);
    expect(esp.presupuesto.transversales.infraestructuras).toBeCloseTo(
      costeDeConservar(esp, 'prisiones', 1),
      -2,
    );
    expect(esp.historial!.at(-1)).toMatchObject({
      tipo: 'conservacion',
      infraestructuras: { conserva: [{ que: 'prisiones', antes: 1, ahora: 2 }] },
    });
    // (Lo mismo otra vez no hace nada.)
    expect(decidirGobierno(partida, orden, siempre(0.5))).toBe(false);
    const { estado } = resumenDe(esp, 'prisiones');
    meses(esp, 120);
    expect(resumenDe(esp, 'prisiones').estado).toBeGreaterThan(estado + 8);
    expect(puntosDeEdificios(esp, 'justicia')).toBeGreaterThan(1);
  });

  it('reparar las de una región cuesta, cierra una parte y las deja casi nuevas', () => {
    const partida = nueva();
    const esp = de(partida);
    const region = 'ESP-galicia';
    const suya = () => porRegiones(esp, 'hospitales').find((r) => r.region === region)!;
    const antes = suya();
    const { coste, meses: dura } = costeDeReparar(esp, 'hospitales', region);
    expect(coste).toBeGreaterThan(1e8);
    const reparar = (): unknown =>
      decidirInfraestructuras(partida, 'ESP', { tipo: 'reparar', que: 'hospitales', region });
    expect(reparar()).toMatchObject({ tipo: 'reparacion', coste });
    expect(impedimentoReparar(esp, 'hospitales', region)).toBe('enObras');
    expect(reparar()).toBeNull();
    expect(suya().abiertas).toBeLessThan(antes.abiertas);
    expect(esp.presupuesto.transversales.infraestructuras).toBeCloseTo((12 * coste) / dura, -2);
    for (let i = 0; i < dura; i++) mes(partida, '2011-02-01', siempre(0.99));
    expect(suya().estado).toBeGreaterThan(90);
    expect(suya().obra).toBeUndefined();
    expect(esp.presupuesto.transversales.infraestructuras).toBeUndefined();
    expect(esp.historial!.at(-1)).toMatchObject({ tipo: 'reparacionAcaba', coste });
    expect(impedimentoReparar(esp, 'hospitales', region)).toBe('bien');
    // Y vuelven a envejecer.
    meses(esp, 60);
    expect(suya().estado).toBeLessThan(88);
  });

  it('hay un máximo de obras a la vez en cada ministerio: las demás esperan su turno', () => {
    const partida = nueva();
    const esp = de(partida);
    const ids = porRegiones(esp, 'colegios').map((r) => r.region);
    const hechas = ids.map((region) =>
      decidirInfraestructuras(partida, 'ESP', { tipo: 'reparar', que: 'colegios', region }),
    );
    expect(hechas.filter(Boolean)).toHaveLength(obras.cola.maximo);
    expect(obrasEnMarcha(esp.infraestructuras).size).toBe(obras.cola.aLaVez);
    expect(impedimentoReparar(esp, 'universidades', ids[0]!)).toBe('demasiadas');
    expect(impedimentoReparar(esp, 'hospitales', ids[0]!)).toBeNull();
    expect(impedimentoReparar(esp, 'hospitales', 'FRA-bretana')).toBe('bien');
  });

  it('la previsión coincide con lo que pasa, y no toca la partida', () => {
    const esp = de(nueva());
    const antes = structuredClone(esp.infraestructuras);
    const [, diez] = preverInfraestructuras(esp, { conserva: conserva(0.5) }, [5, 10]);
    expect(esp.infraestructuras).toEqual(antes);
    Object.assign(esp.infraestructuras.conserva, conserva(0.5));
    meses(esp, 120);
    for (const tipo of TIPOS_INFRA) {
      expect(Math.abs(diez!.tipos[tipo].estado - resumenDe(esp, tipo).estado), tipo).toBeLessThan(
        3,
      );
    }
  });

  it('la IA conserva menos si las cuentas van mal y repara lo peor si le sobra', () => {
    const deu = de(nueva(), 'DEU');
    for (const m of Object.values(deu.presupuesto.ministerios)) m.programas *= 6;
    expect(loQueHariaConLasInfraestructuras(deu)).toMatchObject({
      tipo: 'conservar',
      cambio: { hospitales: 0.8 },
    });
    for (const m of Object.values(deu.presupuesto.ministerios)) m.programas = 0;
    expect(loQueHariaConLasInfraestructuras(deu)).toMatchObject({ tipo: 'conservar' });
    deu.infraestructuras.redes.comisarias.estado[2] = 20;
    expect(loQueHariaConLasInfraestructuras(deu)).toMatchObject({
      tipo: 'reparar',
      que: 'comisarias',
    });
  });

  it('cada tipo tiene su ministerio, su coste y su plazo', () => {
    for (const tipo of TIPOS_INFRA) {
      const { coste, meses: dura, mantiene, tamano, central, dolares } = INFRA[tipo];
      expect(Math.min(dura, tamano), tipo).toBeGreaterThan(0);
      // (Una central cuesta lo que su potencia, y la mantiene lo que vende.)
      expect(central ? dolares : Math.min(dolares ?? coste, mantiene), tipo).toBeGreaterThan(0);
    }
  });
});
