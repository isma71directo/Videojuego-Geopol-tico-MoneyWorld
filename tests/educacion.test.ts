/** La educación: niveles, abandono, ley, profesores y lo que se nota con los años (Fase 41). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { problemasDe } from '../src/sim/asesores';
import { crearAzar, type Azar } from '../src/sim/azar';
import {
  alumnosPorProfesor,
  aniosDeEstudio,
  cambioDeEducacion,
  cambioDePoliticaEducativa,
  causasDelAbandono,
  costeDelSistema,
  mesDeEducacion,
  programasEducativos,
  puntosDeEducacion,
} from '../src/sim/educacion';
import { decidirGobierno } from '../src/sim/gobierno';
import { datoVivo } from '../src/sim/historial';
import { huelgasDe } from '../src/sim/huelgas';
import {
  costeDeLaLeyEducativa,
  decidirPoliticaEducativa,
  educacionDesde,
  gustoEducacion,
  loQueHariaConLaEducacion,
  loQueHariaConLosProfesores,
  opinionEducacion,
  politicaDesde,
  preverEducacion,
  preverVotoEducacion,
  riesgoPorEducacion,
  sistemaEducacion,
  votarEducacion,
  type EstadoEducacion,
} from '../src/sim/ley-educacion';
import {
  educacionEnTramite,
  registrarEducacion,
  registrarPoliticaEducativa,
  retirarTramite,
} from '../src/sim/medidas';
import { crearPartida, type Partida } from '../src/sim/partida';
import { PARTIDAS } from '../src/sim/presupuesto';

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
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: 5 },
    paises,
    gobiernos,
  );
const de = (partida: Partida, id = partida.jugador.paisId): EstadoEducacion =>
  partida.paises[id] as EstadoEducacion;
const siempre = (n: number): Azar => ({
  ...crearAzar(1),
  siguiente: () => n,
  probabilidad: (p) => n < p,
});
/** Cambia lo que se gasta en el Ministerio, con sus puestos. */
function gastar({ presupuesto }: EstadoEducacion, veces: number): void {
  for (const p of PARTIDAS) presupuesto.ministerios.educacion[p] *= veces;
  presupuesto.empleados.educacion *= veces;
}

describe('la educación al empezar (tarea f41-t1)', () => {
  it('cada país tiene la suya, y sin cambios no cuesta ni quita nada', () => {
    const partida = nueva();
    const esp = de(partida);
    expect(esp.educacion.abandono).toBeCloseTo(0.28, 2);
    expect(esp.educacion.modelo.obligatoria).toBe(16);
    expect(alumnosPorProfesor(esp.educacion, esp.presupuesto)).toBeCloseTo(11.6, 1);
    const nota = (id: string): number => de(partida, id).educacion.nota;
    expect(nota('KOR')).toBeGreaterThan(nota('ESP'));
    expect(nota('ESP')).toBeGreaterThan(nota('BRA'));
    expect(nota('BRA')).toBeGreaterThan(nota('NGA'));
    expect(datoVivo(partida, 'ESP', 'nivelAlumnos')).toBe(nota('ESP'));
    mesDeEducacion(esp);
    expect(esp.presupuesto.transversales.educacion).toBeUndefined();
    expect(puntosDeEducacion(esp.educacion)).toBe(0);
    for (const { educacion } of Object.values(partida.paises)) {
      if (!educacion) continue;
      for (const n of [educacion.primaria, educacion.abandono, educacion.universidad]) {
        expect(n).toBeGreaterThan(0);
        expect(n).toBeLessThanOrEqual(1);
      }
    }
  });

  it('con menos dinero hay más alumnos por profesor, más abandono y peor nota', () => {
    const esp = de(nueva());
    const [igual, recorte] = [1, 0.8].map((gasto) => preverEducacion(esp, { gasto }, [5])[0]!);
    expect(recorte!.educacion.abandono).toBeGreaterThan(igual!.educacion.abandono + 0.05);
    expect(recorte!.educacion.nota).toBeLessThan(igual!.educacion.nota - 10);
    expect(recorte!.calidad).toBeLessThan(igual!.calidad - 8);
    gastar(esp, 0.8);
    expect(alumnosPorProfesor(esp.educacion, esp.presupuesto)).toBeGreaterThan(14);
    // (Y no se ha tocado el presupuesto al preverlo.)
    expect(esp.educacion.nota).toBe(esp.educacion.base.nota);
  });

  it('se sabe por qué dejan los estudios, y el asesor avisa', () => {
    const partida = nueva();
    const esp = de(partida);
    const avisa = (): boolean =>
      problemasDe(partida, 'ESP').some(({ problema }) => problema === 'abandono');
    expect(avisa()).toBe(false);
    esp.presupuesto.servicios!.calidad.educacion -= 25;
    expect(causasDelAbandono(esp).calidad).toBeGreaterThan(1.5);
    for (let i = 0; i < 36; i++) mesDeEducacion(esp);
    expect(esp.educacion.abandono).toBeGreaterThan(1.3 * esp.educacion.base.abandono);
    expect(avisa()).toBe(true);
  });

  it('las acciones del Ministerio reducen el abandono mientras duran', () => {
    const esp = de(nueva());
    expect(causasDelAbandono(esp).acciones).toBe(1);
    esp.acciones = [{ tipo: 'becas' }, { tipo: 'clasesRefuerzo', termina: '2010-05-01' }] as never;
    expect(causasDelAbandono(esp).acciones).toBeCloseTo(0.92, 2);
    expect(programasEducativos(esp).filter((x) => x.enMarcha)).toEqual([
      { tipo: 'becas', enMarcha: true },
    ]);
  });
});

describe('la ley de educación (tarea f41-t2)', () => {
  it('subir la edad obligatoria baja el abandono y el paro, pero cuesta y llena las aulas', () => {
    const esp = de(nueva());
    const cambio = { obligatoria: 18 };
    const [sin] = preverEducacion(esp, {}, [20]);
    const [con] = preverEducacion(esp, { modelo: cambio }, [20]);
    expect(con!.educacion.abandono).toBeLessThan(sin!.educacion.abandono - 0.04);
    expect(con!.paro).toBeLessThan(sin!.paro - 0.003);
    expect(con!.calidad).toBeLessThan(sin!.calidad);
    expect(costeDeLaLeyEducativa(esp, cambio)).toBeGreaterThan(0);
    expect(gustoEducacion(esp.educacion, cambio)).toBeGreaterThan(0);
    expect(gustoEducacion(esp.educacion, { obligatoria: 14 })).toBeLessThan(-2);
  });

  it('los conciertos ahorran al principio; con demasiados, cuestan y baja la calidad', () => {
    const esp = de(nueva());
    esp.educacion.modelo.concertada = esp.educacion.hoy.concertada = 0.1;
    esp.educacion.base.concertada = 0.1;
    const { modelo } = esp.educacion;
    expect(costeDelSistema(esp, { ...modelo, concertada: 0.35 })).toBeLessThan(0);
    expect(costeDelSistema(esp, { ...modelo, concertada: 0.8 })).toBeGreaterThan(0);
    const [sin] = preverEducacion(esp, {}, [20]);
    const [mucha] = preverEducacion(esp, { modelo: { concertada: 0.8 } }, [20]);
    expect(mucha!.calidad).toBeLessThan(sin!.calidad - 3);
    expect(opinionEducacion('sindicatos', { ...modelo, concertada: 0.6 }, modelo)).toBeLessThan(0);
    expect(opinionEducacion('empresarios', { ...modelo, concertada: 0.6 }, modelo)).toBeGreaterThan(
      0,
    );
  });

  it('se presenta con fecha, puede traer una huelga y se puede retirar', () => {
    const partida = nueva();
    const cambio = { concertada: 0.7 };
    expect(riesgoPorEducacion(de(partida), cambio)).toBeGreaterThan(0.3);
    const { tramite } = registrarEducacion(partida, cambio, siempre(0))!;
    expect(tramite!.vota > partida.fecha).toBe(true);
    expect(registrarEducacion(partida, { obligatoria: 17 }, siempre(0.5))).toBeNull();
    const [huelga] = huelgasDe(de(partida));
    expect(huelga).toMatchObject({ motivo: 'educacion', alcance: 'educacion' });
    expect(huelga!.fecha < tramite!.vota).toBe(true);
    expect(retirarTramite(partida, 'ESP', tramite!.id)).toBe(true);
    expect(educacionEnTramite(de(partida).gabinete)).toBeNull();
    expect(huelgasDe(de(partida))).toHaveLength(0);
  });

  it('al votarse cambia el sistema, poco a poco, y hay que esperar para otra', () => {
    const partida = nueva();
    const esp = de(partida);
    esp.camara!.vota = false;
    const hecho = votarEducacion(partida, 'ESP', { obligatoria: 18 }, siempre(0.5))!;
    expect(hecho).toMatchObject({
      tipo: 'leyEducacion',
      educacion: { antes: { obligatoria: 16 } },
    });
    expect(educacionDesde(esp, partida.fecha)).toBe('2011-07-01');
    mesDeEducacion(esp);
    expect(esp.educacion.hoy.obligatoria).toBeCloseTo(16.08, 1);
    for (let i = 0; i < 24; i++) mesDeEducacion(esp);
    expect(esp.educacion.hoy.obligatoria).toBe(18);
    expect(esp.presupuesto.transversales.educacion).toBeGreaterThan(0);
  });

  it('una ley que quita años de clase tiene menos votos', () => {
    const esp = de(nueva());
    const votos = (cambio: { obligatoria: number }): number =>
      preverVotoEducacion(esp, cambio)!.probabilidad;
    expect(votos({ obligatoria: 13 })).toBeLessThan(votos({ obligatoria: 17 }));
  });

  it('lo que no vale no cambia nada', () => {
    const esp = de(nueva());
    expect(cambioDeEducacion(esp, { obligatoria: 16 })).toBeNull();
    expect(cambioDeEducacion(esp, { obligatoria: NaN })).toBeNull();
    expect(cambioDeEducacion(esp, { obligatoria: 99, concertada: -4 })).toEqual({
      obligatoria: 18,
      concertada: 0,
    });
    expect(cambioDePoliticaEducativa(esp, { profesores: 9, sueldo: Infinity })).toEqual({
      profesores: 0.5,
    });
  });
});

describe('los profesores y las plazas (tarea f41-t2)', () => {
  it('se aplican sin votar, cada tres meses, y cuestan dinero', () => {
    const partida = nueva();
    const esp = de(partida);
    const cambio = { profesores: 0.2, sueldo: 0.1 };
    expect(decidirGobierno(partida, { tipo: 'politicaEducativa', cambio }, siempre(0.99))).toBe(
      true,
    );
    expect(esp.educacion.politica).toMatchObject(cambio);
    expect(esp.historial!.at(-1)).toMatchObject({ tipo: 'medidasEducacion' });
    expect(politicaDesde(esp, partida.fecha)).toBe('2010-04-01');
    expect(decidirPoliticaEducativa(partida, 'ESP', { fp: 2 })).toBeNull();
    mesDeEducacion(esp);
    expect(esp.presupuesto.transversales.educacion).toBeGreaterThan(1e9);
    expect(esp.presupuesto.servicios!.sistema!.educacion).toBeGreaterThan(3);
  });

  it('quitar profesores ahorra, empeora la nota y puede traer una huelga', () => {
    const partida = nueva();
    const esp = de(partida);
    const [sin] = preverEducacion(esp, {}, [10]);
    const [con] = preverEducacion(esp, { politica: { profesores: -0.2 } }, [10]);
    expect(con!.coste).toBeLessThan(0);
    expect(con!.educacion.nota).toBeLessThan(sin!.educacion.nota - 5);
    expect(registrarPoliticaEducativa(partida, { profesores: -0.2 }, siempre(0))).toBe(true);
    expect(huelgasDe(esp)[0]).toMatchObject({ motivo: 'profesores', alcance: 'educacion' });
  });

  it('la formación profesional baja el abandono; demasiadas plazas de universidad, la calidad', () => {
    const esp = de(nueva());
    const [sin] = preverEducacion(esp, {}, [10]);
    const [fp] = preverEducacion(esp, { politica: { fp: 2 } }, [10]);
    expect(fp!.educacion.abandono).toBeLessThan(sin!.educacion.abandono - 0.03);
    const [plazas] = preverEducacion(esp, { politica: { plazas: 1.6 } }, [10]);
    expect(plazas!.educacion.universidad).toBeGreaterThan(sin!.educacion.universidad + 0.05);
    expect(plazas!.calidad).toBeLessThan(sin!.calidad - 1);
    // Con unas tasas más altas van menos.
    esp.presupuesto.impuestos.activos.tasasUniversitarias = true;
    esp.presupuesto.impuestos.simples.tasasUniversitarias =
      (esp.presupuesto.impuestos.simples.tasasUniversitarias ?? 0) + 40;
    const [tasas] = preverEducacion(esp, {}, [10]);
    expect(tasas!.educacion.universidad).toBeLessThan(sin!.educacion.universidad - 0.03);
  });
});

describe('los efectos con retraso (tarea f41-t3)', () => {
  it('una buena reforma apenas se nota en cinco años y mucho en veinte', () => {
    const esp = de(nueva());
    const [a, , c] = preverEducacion(
      esp,
      { politica: { profesores: 0.3, fp: 2 }, modelo: { obligatoria: 18 } },
      [5, 10, 20],
    );
    expect(a!.produccion).toBeGreaterThan(0);
    expect(a!.produccion).toBeLessThan(0.006);
    expect(c!.produccion).toBeGreaterThan(4 * a!.produccion);
    expect(c!.paro).toBeLessThan(-0.008);
    expect(c!.educacion.investigadores).toBeGreaterThan(esp.educacion.investigadores);
    expect(aniosDeEstudio(c!.educacion)).toBeGreaterThan(aniosDeEstudio(esp.educacion));
  });

  it('y un recorte deja menos producción, más paro y más desigualdad', () => {
    const partida = nueva();
    const esp = de(partida);
    const { paroEstructural } = esp.economia;
    const { productividad } = esp.economia.sectores.manufactura;
    gastar(esp, 0.7);
    esp.presupuesto.servicios!.calidad.educacion -= 25;
    for (let i = 0; i < 180; i++) mesDeEducacion(esp);
    expect(esp.educacion.puesto.produccion).toBeLessThan(-0.01);
    expect(esp.economia.sectores.manufactura.productividad / productividad).toBeCloseTo(
      1 + esp.educacion.puesto.produccion,
      4,
    );
    expect(esp.economia.paroEstructural).toBeGreaterThan(paroEstructural + 0.004);
    expect(esp.presupuesto.efectos!.educacion).toBeGreaterThan(0.3);
    // Si se arregla, se recupera, pero tarda décadas: los que ya trabajan no vuelven a clase.
    gastar(esp, 1 / 0.7);
    esp.presupuesto.servicios!.calidad.educacion += 25;
    const peor = esp.educacion.puesto.produccion;
    for (let i = 0; i < 120; i++) mesDeEducacion(esp);
    expect(esp.educacion.puesto.produccion).toBeLessThan(0.9 * peor);
    for (let i = 0; i < 480; i++) mesDeEducacion(esp);
    expect(esp.educacion.puesto.produccion).toBeGreaterThan(0.75 * peor);
  });

  it('los demás países deciden según sus cuentas', () => {
    const partida = nueva();
    const fra = de(partida, 'FRA');
    const { ingresos } = fra.presupuesto;
    for (const k of Object.keys(ingresos) as (keyof typeof ingresos)[]) ingresos[k] *= 0.8;
    expect(loQueHariaConLaEducacion(fra)!.concertada).toBeGreaterThan(
      fra.educacion.modelo.concertada,
    );
    expect(loQueHariaConLosProfesores(fra)!.profesores).toBeLessThan(0);
    for (const k of Object.keys(ingresos) as (keyof typeof ingresos)[]) ingresos[k] *= 1.6;
    fra.educacion.abandono = 0.3;
    expect(loQueHariaConLaEducacion(fra)).toEqual({ obligatoria: 17 });
    expect(loQueHariaConLosProfesores(fra)).toEqual({ fp: 1.25 });
  });

  it('cada enero se apunta el abandono y la nota del país del jugador', () => {
    const partida = nueva();
    const pasos = ['2010-12-01', '2011-01-01'].map((fecha) => ({ ritmo: 'mensual', fecha }));
    sistemaEducacion(pasos as never, partida, siempre(0.99));
    expect(de(partida).educacion.serie).toHaveLength(1);
    expect(de(partida, 'FRA').educacion.serie).toBeUndefined();
  });
});
