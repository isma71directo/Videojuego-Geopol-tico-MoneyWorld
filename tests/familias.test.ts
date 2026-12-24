/** Las medidas de población: ayudas, permisos, guarderías, planificación y retorno (tarea f35-t3). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar, type Azar } from '../src/sim/azar';
import config from '../src/sim/config/familias.json';
import { habitantes, usuarios } from '../src/sim/demografia';
import {
  cambioDeFamilias,
  costeDeFamilias,
  limitesDeFamilias,
  losQueVuelven,
  medidasDe,
  mesDeFamilias,
  ofrecePlanificacion,
  rentaPorHabitante,
  trabajoDeFamilias,
} from '../src/sim/familias';
import {
  costeDelCambio,
  familiasComoIa,
  familiasDesde,
  gustoDeFamilias,
  loQueHariaLaIa,
  preverFamilias,
  preverVotoFamilias,
  proyectarFamilias,
  votarFamilias,
  type EstadoConFamilias,
} from '../src/sim/ley-familias';
import {
  familiasEnTramite,
  preverTramite,
  registrarFamilias,
  registrarMigracion,
  retirarTramite,
  sistemaMedidas,
} from '../src/sim/medidas';
import { entradasCon, llegan, mundoMigratorio } from '../src/sim/migracion';
import { crearPartida, type Partida } from '../src/sim/partida';
import { avanzarPoblacion, faltaPoblacion, ponerPoblacion } from '../src/sim/poblacion';
import { totalGastos } from '../src/sim/presupuesto';

const leer = <T>(ruta: string): T => JSON.parse(readFileSync(ruta, 'utf8')) as T;
const { paises } = leer<ConjuntoPaises>('public/data/paises-2010.json');
const gobiernos = leer<{ paises: Parameters<typeof crearPartida>[2] }>(
  'public/data/gobiernos-2010.json',
).paises;
const nueva = (paisId = 'ESP'): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: 7, finPorQuiebra: true },
    paises,
    gobiernos,
  );
const de = (partida: Partida, id = partida.jugador.paisId): EstadoConFamilias =>
  partida.paises[id] as EstadoConFamilias;
const siempre = (n: number): Azar =>
  ({ ...crearAzar(1), siguiente: () => n, probabilidad: (p: number) => n < p }) as Azar;

describe('medidas de población', () => {
  it('sin decisiones no cambian nada: ni nacimientos, ni gasto, ni trabajadores', () => {
    const partida = nueva();
    for (let mes = 0; mes < 24; mes++) {
      const mundo = mundoMigratorio(partida);
      for (const estado of Object.values(partida.paises)) avanzarPoblacion(estado, mundo);
    }
    for (const [id, estado] of Object.entries(partida.paises)) {
      if (!estado.familias) continue;
      expect(medidasDe(estado), id).toBe(1);
      expect(costeDeFamilias(estado), id).toBe(0);
      expect(estado.familias.trabajo, id).toBe(0);
      expect(estado.presupuesto?.transversales.familias, id).toBeUndefined();
      expect(estado.familias.vuelven, id).toBe(0);
    }
  });

  it('la ayuda por hijo sube los nacimientos despacio, y cada año cuesta más', () => {
    const estado = de(nueva());
    const cambio = { ayuda: 200 };
    const [antes, con] = [
      preverFamilias(nueva(), 'ESP', null)!,
      preverFamilias(nueva(), 'ESP', cambio)!,
    ];
    const enDosAnios = con.nacimientos / antes.nacimientos - 1;
    expect(enDosAnios).toBeGreaterThan(0.02);
    expect(con.mes.saldo).toBeLessThan(antes.mes.saldo - 5e9);
    const [sin30, con30] = [
      proyectarFamilias(estado, null, 20),
      proyectarFamilias(estado, cambio, 20),
    ];
    const en2030 = con30.d.alAnio.nacimientos / sin30.d.alAnio.nacimientos - 1;
    expect(en2030).toBeGreaterThan(1.5 * enDosAnios);
    expect(en2030).toBeLessThan(0.15);
    // Más niños: más alumnos ahora y más trabajadores solo mucho después.
    expect(usuarios(con30.d, 'educacion')).toBeGreaterThan(usuarios(sin30.d, 'educacion'));
    // Con la inflación, la misma cantidad vale menos.
    estado.familias.politica.ayuda = 200;
    const efecto = medidasDe(estado);
    estado.economia.nivelPrecios *= 1.5;
    expect(medidasDe(estado)).toBeLessThan(efecto - 0.01);
  });

  it('quitar las ayudas ahorra dinero, pero nacen menos niños y cae la popularidad', () => {
    const estado = de(nueva('DEU'));
    const quita = { ayuda: 0, permiso: 10, guarderias: 0.05 };
    expect(costeDelCambio(estado, quita)).toBeLessThan(-2e10);
    expect(gustoDeFamilias(estado, quita)).toBeLessThan(-3);
    const sin = proyectarFamilias(estado, null, 20).d;
    const con = proyectarFamilias(estado, quita, 20).d;
    expect(con.alAnio.nacimientos).toBeLessThan(0.9 * sin.alAnio.nacimientos);
    // Quitar pesa más que dar lo mismo.
    const da = gustoDeFamilias(estado, { ayuda: estado.familias.politica.ayuda + 100 });
    const recorta = gustoDeFamilias(estado, { ayuda: estado.familias.politica.ayuda - 100 });
    expect(-recorta).toBeGreaterThan(1.3 * da);
  });

  it('las guarderías se abren poco a poco y dejan trabajar a más padres y madres', () => {
    const partida = nueva('POL');
    const estado = de(partida);
    const { familias, demografia } = estado;
    const habia = familias.hoy.guarderias;
    familias.politica.guarderias = habia + 0.3;
    mesDeFamilias(estado);
    expect(familias.hoy.guarderias - habia).toBeCloseTo(config.ritmo.guarderias, 5);
    const elPrimerMes = estado.presupuesto.transversales.familias!;
    const gasto = totalGastos(estado.presupuesto);
    for (let mes = 0; mes < 48; mes++) mesDeFamilias(estado);
    expect(familias.hoy.guarderias).toBeCloseTo(habia + 0.3, 5);
    expect(estado.presupuesto.transversales.familias!).toBeGreaterThan(20 * elPrimerMes);
    expect(totalGastos(estado.presupuesto)).toBeGreaterThan(gasto + 5e8);
    expect(familias.trabajo).toBeGreaterThan(0.001);
    expect(familias.trabajo).toBeCloseTo(trabajoDeFamilias(familias, demografia), 3);
  });

  it('un permiso muy largo quita trabajadores, y a las empresas no les gusta', () => {
    const partida = nueva('USA');
    const estado = de(partida);
    const con = (permiso: number): number =>
      trabajoDeFamilias(
        { ...estado.familias, politica: { ...estado.familias.politica, permiso } },
        estado.demografia,
      );
    expect(con(20)).toBeGreaterThan(0);
    expect(con(104)).toBeLessThan(0);
    const confianza = estado.economia.confianzaEmpresas;
    votarFamilias(partida, 'USA', { permiso: 30 }, siempre(0));
    expect(estado.familias.politica.permiso).toBe(30);
    expect(estado.economia.confianzaEmpresas).toBeLessThan(confianza - 1);
  });

  it('la planificación familiar baja los nacimientos donde son muchos, y tiene oposición', () => {
    const nigeria = de(nueva('NGA'));
    expect(ofrecePlanificacion(nigeria)).toBe(true);
    const cambio = { planificacion: nigeria.familias.politica.planificacion + 0.3 };
    expect(gustoDeFamilias(nigeria, cambio)).toBeLessThan(-1.5);
    const [sin, con] = [null, cambio].map((x) => proyectarFamilias(nigeria, x, 20).d);
    expect(con!.alAnio.nacimientos).toBeLessThan(0.75 * sin!.alAnio.nacimientos);
    expect(usuarios(con!, 'educacion')).toBeLessThan(0.85 * usuarios(sin!, 'educacion'));
    // En España ya la tienen casi todas: no se ofrece ni se puede votar.
    const espana = de(nueva());
    expect(ofrecePlanificacion(espana)).toBe(false);
    expect(cambioDeFamilias(espana, { planificacion: 0.9 })).toBeNull();
  });

  it('los emigrados vuelven si se les paga y hay empleo; cuestan dinero y dejan de estar fuera', () => {
    const partida = nueva('POL');
    const estado = de(partida);
    const { familias, economia } = estado;
    const ayuda = rentaPorHabitante(estado);
    const vuelven = losQueVuelven(estado, ayuda);
    expect(vuelven).toBeGreaterThan(5000);
    economia.paro += 0.12;
    expect(losQueVuelven(estado, ayuda)).toBeLessThan(0.3 * vuelven);
    // (Con tanto paro, además, molesta.)
    expect(gustoDeFamilias(estado, { retorno: ayuda })).toBeLessThan(0);
    economia.paro -= 0.12;
    familias.politica.retorno = ayuda;
    const [fuera, antes] = [familias.fuera, llegan(entradasCon(estado, mundoMigratorio(partida)))];
    mesDeFamilias(estado);
    const entradas = entradasCon(estado, mundoMigratorio(partida));
    expect(entradas.retorno).toBe(familias.vuelven);
    expect(llegan(entradas) - antes).toBeCloseTo(familias.vuelven, -1);
    expect(familias.fuera).toBeLessThan(fuera);
    expect(estado.presupuesto.transversales.familias).toBeCloseTo(ayuda * familias.vuelven, -6);
  });

  it('una partida anterior las recibe al cargar, con los nacionales que viven fuera', () => {
    const partida = nueva('MEX');
    for (const estado of Object.values(partida.paises)) delete estado.familias;
    expect(faltaPoblacion(partida)).toBe(true);
    ponerPoblacion(partida, paises);
    expect(faltaPoblacion(partida)).toBe(false);
    expect(de(partida).familias.fuera).toBeGreaterThan(8e6);
    expect(de(partida, 'SWE').familias.politica.guarderias).toBeGreaterThan(0.45);
  });
});

describe('la ley de familias', () => {
  it('se vota en su fecha, se puede retirar y no estorba a la de migración', () => {
    const partida = nueva();
    const estado = de(partida);
    const { ayuda } = estado.familias.politica;
    const { tramite } = registrarFamilias(partida, { ayuda: 100 }, siempre(0.5))!;
    expect(tramite!.vota > partida.fecha).toBe(true);
    expect(registrarFamilias(partida, { permiso: 30 }, siempre(0.5))).toBeNull();
    expect(registrarMigracion(partida, { asilo: 0.6 }, siempre(0.5))!.tramite).toBeDefined();
    expect(preverTramite(estado, tramite!)!.probabilidad).toBeGreaterThan(0.5);
    expect(retirarTramite(partida, 'ESP', tramite!.id)).toBe(true);
    expect(familiasEnTramite(estado.gabinete)).toBeNull();
    expect(estado.familias.politica.ayuda).toBe(ayuda);

    const otra = registrarFamilias(partida, { ayuda: 100 }, siempre(0.5))!.tramite!;
    const paso = { ritmo: 'diario', fecha: otra.vota } as const;
    sistemaMedidas([paso as never], partida, crearAzar(4));
    const hecho = estado.historial!.find((h) => h.familias)!;
    expect(hecho.votacion).toMatchObject({ ley: 'familias', aprobada: true });
    expect(hecho.tipo).toBe('familiasAprobada');
    expect(hecho.familias!.coste).toBeGreaterThan(1e9);
    expect(estado.familias.politica.ayuda).toBe(100);
    expect(familiasDesde(estado, otra.vota)! > otra.vota).toBe(true);
  });

  it('el Parlamento no aprueba lo que el país no puede pagar', () => {
    const [espana, noruega] = [de(nueva()), de(nueva('NOR'))];
    const maximo = (estado: EstadoConFamilias) => ({ ayuda: limitesDeFamilias(estado).ayuda[1] });
    expect(preverVotoFamilias(espana, maximo(espana))!.probabilidad).toBeLessThan(0.05);
    expect(preverVotoFamilias(espana, maximo(espana))!.apoyo).toBeLessThan(
      preverVotoFamilias(noruega, maximo(noruega))!.apoyo,
    );
    const nigeria = de(nueva('NGA'));
    expect(costeDelCambio(nigeria, maximo(nigeria))).toBeGreaterThan(2e10);
    expect(preverVotoFamilias(nigeria, maximo(nigeria))!.probabilidad).toBeLessThan(0.05);
  });

  it('solo se puede decidir lo que cabe en los límites', () => {
    const estado = de(nueva());
    const { politica } = estado.familias;
    expect(cambioDeFamilias(estado, { ...politica })).toBeNull();
    expect(cambioDeFamilias(estado, { ayuda: NaN })).toBeNull();
    const maximo = cambioDeFamilias(estado, { ayuda: 1e9, permiso: 500, retorno: -5 })!;
    expect(maximo.ayuda).toBe(limitesDeFamilias(estado).ayuda[1]);
    expect(maximo.permiso).toBe(104);
    expect(maximo.retorno).toBeUndefined();
  });
});

describe('las medidas de población de la IA', () => {
  it('ayuda a tener hijos si hay pocos y dinero, amplía la planificación si hay muchos y recorta en crisis', () => {
    const partida = nueva();
    const suiza = de(partida, 'CHE');
    expect(loQueHariaLaIa(suiza)!.ayuda).toBeGreaterThan(suiza.familias.politica.ayuda);
    expect(loQueHariaLaIa(de(partida, 'UGA'))!.planificacion).toBeGreaterThan(
      de(partida, 'UGA').familias.politica.planificacion,
    );
    const grecia = de(partida, 'GRC');
    expect(loQueHariaLaIa(grecia)!.ayuda).toBeLessThan(grecia.familias.politica.ayuda);
  });

  it('una mala Presidencia recorta sin motivo, y ninguna cambia la ley a todas horas', () => {
    const partida = nueva();
    const corea = de(partida, 'KOR');
    corea.familias.politica.ayuda = 100;
    corea.presupuesto.servicios!.calidad.presidencia = 0;
    familiasComoIa(partida, 'KOR', partida.fecha, siempre(0));
    expect(corea.familias.politica.ayuda).toBeLessThan(100);
    const leyes = (): number => corea.historial!.filter((h) => h.familias).length;
    expect(leyes()).toBe(1);
    familiasComoIa(partida, 'KOR', '2010-09-01', siempre(0));
    expect(leyes()).toBe(1);
    expect(habitantes(corea.demografia)).toBeGreaterThan(4e7);
  });
});
