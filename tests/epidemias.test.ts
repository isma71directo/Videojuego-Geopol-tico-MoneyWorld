/** Las epidemias: contagio entre países, hospitales, medidas, vacunas y la IA (Fase 40). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { PaisConDatos } from '../src/sim/acontecimientos';
import {
  cambioDeMedidas,
  decidirMedidas,
  medidasDeLaIa,
  preverEpidemia,
  rigorDe,
  semanaDeEpidemias,
  sortearEpidemia,
} from '../src/sim/alerta-sanitaria';
import { crearAzar, type Azar } from '../src/sim/azar';
import config from '../src/sim/config/epidemias.json';
import { habitantes } from '../src/sim/demografia';
import { sumarDias } from '../src/sim/efectos';
import {
  contagioReal,
  empezarEpidemia,
  EPIDEMIA,
  fichaDe,
  importados,
  letalidadReal,
  ocupacionDe,
  SIN_MEDIDAS,
  vecinosDe,
  type Brote,
  type Epidemia,
  type Ficha,
} from '../src/sim/epidemias';
import { decidirGobierno } from '../src/sim/gobierno';
import { crearMotor, type EpidemiasMotor } from '../src/sim/motor';
import { sistemaEpidemias } from '../src/sim/alerta-sanitaria';
import { crearPartida, type Partida } from '../src/sim/partida';
import { esperaObjetivo } from '../src/sim/sanidad';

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
const de = (partida: Partida, id = partida.jugador.paisId): PaisConDatos =>
  partida.paises[id] as PaisConDatos;
const siempre = (n: number): Azar => ({
  ...crearAzar(1),
  siguiente: () => n,
  probabilidad: (p) => n < p,
});
/** Pasan unas semanas (sin el resto de la simulación). */
function pasar(partida: Partida, semanas: number, azar: Azar = crearAzar(9)): void {
  for (let i = 0; i < semanas; i++) {
    partida.fecha = sumarDias(partida.fecha, 7);
    semanaDeEpidemias(partida, azar);
  }
}
/** Una neumonía ya extendida en España, Francia y Portugal. */
function enCasa(partida: Partida, contagiados = 0.0005): Epidemia {
  const epidemia = empezarEpidemia(partida, 'neumonia', 'ESP', partida.fecha, siempre(0.5))!;
  epidemia.conocida = true;
  const suyo = epidemia.paises.ESP!;
  suyo.contagiados = contagiados;
  for (const id of ['FRA', 'PRT']) epidemia.paises[id] = { ...suyo };
  return epidemia;
}

describe('cómo se extiende (tarea f40-t1)', () => {
  it('llega antes a los vecinos y a los países que más viajan y comercian', () => {
    const partida = nueva();
    const epidemia = enCasa(partida, 0.01);
    delete epidemia.paises.FRA;
    delete epidemia.paises.PRT;
    const fichas = new Map<string, Ficha>();
    for (const [id, estado] of Object.entries(partida.paises)) {
      const ficha = fichaDe(estado);
      if (ficha) fichas.set(id, ficha);
    }
    const abiertas = importados(epidemia, fichas, () => 0);
    const llegan = (id: string): number => abiertas.get(id)?.llegan ?? 0;
    expect(vecinosDe('ESP')).toContain('PRT');
    expect(abiertas.get('PRT')!.de).toBe('ESP');
    expect(llegan('PRT')).toBeGreaterThan(5 * llegan('GRC'));
    // (Lejos: a un país rico y abierto, mucho más que a uno pobre y cerrado.)
    expect(llegan('SGP')).toBeGreaterThan(5 * llegan('NPL'));
    // Con la frontera cerrada llega mucho menos.
    const cerradas = importados(epidemia, fichas, (id) => (id === 'PRT' ? 0.93 : 0));
    expect(cerradas.get('PRT')!.llegan).toBeCloseTo(0.07 * llegan('PRT'), 8);
  });

  it('una neumonía nueva da la vuelta al mundo en unos meses; una fiebre se queda cerca', () => {
    const partida = nueva();
    const epidemia = empezarEpidemia(partida, 'neumonia', 'CHN', partida.fecha, siempre(0.6))!;
    pasar(partida, 8);
    const alPrincipio = Object.keys(epidemia.paises).length;
    pasar(partida, 18);
    expect(alPrincipio).toBeGreaterThan(1);
    expect(Object.keys(epidemia.paises).length).toBeGreaterThan(150);
    expect(epidemia.conocida).toBe(true);
    expect(Object.values(epidemia.paises).every((b) => b.contagiados < 0.35)).toBe(true);
    const otra = nueva();
    const fiebre = empezarEpidemia(otra, 'fiebre', 'GIN', otra.fecha, siempre(0.5))!;
    pasar(otra, 26);
    expect(Object.keys(fiebre.paises).length).toBeLessThan(12);
  });

  it('quien la pasa queda protegido, y los contagios acaban bajando', () => {
    const partida = nueva();
    const epidemia = enCasa(partida, 0.002);
    const ficha = fichaDe(de(partida))!;
    const suyo = epidemia.paises.ESP!;
    const antes = contagioReal(epidemia, suyo, SIN_MEDIDAS, 0, ficha);
    expect(antes).toBeGreaterThan(1.5);
    const despues: Brote = { ...suyo, inmunes: 0.7 };
    expect(contagioReal(epidemia, despues, SIN_MEDIDAS, 0, ficha)).toBeLessThan(1);
    // El cólera casi no se extiende donde hay buenos hospitales.
    const colera = empezarEpidemia(partida, 'colera', 'HTI', partida.fecha, siempre(0.5))!;
    const enHaiti = fichaDe(de(partida, 'HTI'))!;
    expect(contagioReal(colera, colera.paises.HTI!, SIN_MEDIDAS, 0, enHaiti)).toBeGreaterThan(1.2);
    expect(contagioReal(colera, colera.paises.HTI!, SIN_MEDIDAS, 0, ficha)).toBeLessThan(0.8);
  });

  it('con los hospitales llenos muere más gente y crecen las listas de espera', () => {
    const partida = nueva();
    const epidemia = enCasa(partida);
    const esp = de(partida);
    const ficha = fichaDe(esp)!;
    const pocos = { ...epidemia.paises.ESP!, contagiados: 0.0001 };
    const muchos = { ...pocos, contagiados: 0.05 };
    expect(ocupacionDe('neumonia', pocos, SIN_MEDIDAS, ficha)).toBeLessThan(0.3);
    expect(ocupacionDe('neumonia', muchos, SIN_MEDIDAS, ficha)).toBeGreaterThan(2);
    const [antes, llenos, conCamas] = [
      letalidadReal(epidemia, pocos, SIN_MEDIDAS, ficha),
      letalidadReal(epidemia, muchos, SIN_MEDIDAS, ficha),
      letalidadReal(epidemia, muchos, { ...SIN_MEDIDAS, refuerzo: 1 }, ficha),
    ];
    expect(llenos).toBeGreaterThan(1.5 * antes!);
    expect(conCamas).toBeLessThan(llenos!);
    const espera = esperaObjetivo(esp);
    esp.alerta = {
      medidas: { ...SIN_MEDIDAS },
      cansancio: 0,
      ocupacion: 1.5,
      golpe: 0,
      coste: 0,
    };
    expect(esperaObjetivo(esp)).toBeGreaterThan(1.3 * espera);
  });

  it('mata, para parte de la producción y la devuelve al acabar', () => {
    const partida = nueva();
    const epidemia = enCasa(partida, 0.002);
    const esp = de(partida);
    const [gente, pib] = [habitantes(esp.demografia!), esp.economia.pib];
    pasar(partida, 8);
    expect(epidemia.paises.ESP!.muertes).toBeGreaterThan(1000);
    expect(habitantes(esp.demografia!)).toBeLessThan(gente);
    expect(esp.alerta!.golpe).toBeGreaterThan(0.02);
    expect(esp.economia.pib).toBeLessThan(0.98 * pib);
    expect(esp.alerta!.serie).toHaveLength(8);
    // Se acaba: se juzga lo que se ha hecho y la producción vuelve.
    epidemia.semanas = config.mundo.semanasMaximas;
    pasar(partida, 1);
    expect(partida.epidemias).toBeUndefined();
    expect(esp.alerta).toBeUndefined();
    expect(esp.presupuesto.transversales.epidemia).toBeUndefined();
    expect(esp.economia.pib / pib).toBeGreaterThan(0.99);
    const [pasada] = partida.epidemiasPasadas!;
    expect(pasada!.propias!.muertes).toBe(epidemia.paises.ESP!.muertes);
    expect(esp.historial!.at(-1)!.tipo).toBe('epidemiaAcaba');
  });

  it('empiezan pocas al año, no dos iguales seguidas, y la prevención las aleja', () => {
    const partida = nueva();
    const azar = crearAzar(3);
    let empiezan = 0;
    for (let i = 0; i < 520; i++) {
      partida.fecha = sumarDias(partida.fecha, 7);
      if (sortearEpidemia(partida, azar)) empiezan++;
      delete partida.epidemias;
    }
    expect(empiezan).toBeGreaterThan(8);
    expect(empiezan).toBeLessThan(30);
    enCasa(partida);
    expect(sortearEpidemia(partida, siempre(0.00001))?.tipo).not.toBe('neumonia');
  });
});

describe('lo que se decide (tarea f40-t2)', () => {
  it('las restricciones frenan los contagios y cuestan producción', () => {
    const partida = nueva();
    enCasa(partida);
    const [nada, cierres, confinar] = [0, 2, 3].map((restricciones) =>
      preverEpidemia(partida, 'ESP', { restricciones }, 26)!,
    );
    expect(cierres!.muertes).toBeLessThan(0.8 * nada!.muertes);
    expect(confinar!.muertes).toBeLessThan(cierres!.muertes);
    expect(confinar!.perdida).toBeGreaterThan(1.5 * cierres!.perdida);
    // Las ayudas cuestan dinero y hacen que gusten más.
    const conAyudas = preverEpidemia(partida, 'ESP', { restricciones: 3, ayudas: 1 }, 26)!;
    expect(conAyudas.coste).toBeGreaterThan(1e10);
    expect(conAyudas.popularidad).toBeGreaterThan(confinar!.popularidad);
    // No hacer nada también cuesta: enfermos, miedo y muertes.
    expect(nada!.perdida).toBeGreaterThan(0.01);
    expect(nada!.popularidad).toBeLessThan(-3);
  });

  it('cansan: con los meses se cumplen menos', () => {
    const partida = nueva();
    const epidemia = enCasa(partida);
    const ficha = fichaDe(de(partida))!;
    const medidas = { ...SIN_MEDIDAS, restricciones: 3 };
    const [alEmpezar, cansados] = [0, 1].map((n) =>
      contagioReal(epidemia, epidemia.paises.ESP!, medidas, n, ficha),
    );
    expect(cansados).toBeGreaterThan(1.3 * alEmpezar!);
    decidirMedidas(partida, 'ESP', { restricciones: 3 });
    pasar(partida, 10);
    expect(de(partida).alerta!.cansancio).toBeGreaterThan(0.15);
    decidirMedidas(partida, 'ESP', { restricciones: 0 });
    pasar(partida, 5);
    expect(de(partida).alerta!.cansancio).toBeLessThan(0.15);
  });

  it('la vacuna frena la epidemia; pagar la investigación la adelanta y da preferencia', () => {
    const partida = nueva();
    const epidemia = enCasa(partida, 0.0002);
    epidemia.vacuna = { avance: 1, lista: partida.fecha, semanas: 20 };
    const [sin, con] = [{}, { vacunas: 0.9, campana: 1 }].map((cambio) =>
      preverEpidemia(partida, 'ESP', cambio, 40)!,
    );
    expect(con!.vacunados).toBeGreaterThan(0.4);
    expect(con!.muertes).toBeLessThan(0.6 * sin!.muertes);
    expect(con!.coste).toBeGreaterThan(sin!.coste);
    // (Todos los países quieren vacunarse y aún hay pocas dosis: quien paga más, antes.)
    epidemia.vacuna.semanas = 0;
    for (const [id, estado] of Object.entries(partida.paises)) {
      if (id === 'ESP') continue;
      epidemia.paises[id] ??= { ...epidemia.paises.ESP!, contagiados: 0.0001 };
      estado.alerta = {
        medidas: { ...SIN_MEDIDAS, vacunas: 0.8 },
        cansancio: 0,
        ocupacion: 0,
        golpe: 0,
        coste: 0,
      };
    }
    const prisa = preverEpidemia(partida, 'ESP', { vacunas: 0.9, campana: 1, prisa: 1 }, 12)!;
    const espera = preverEpidemia(partida, 'ESP', { vacunas: 0.9, campana: 1 }, 12)!;
    expect(prisa.vacunados).toBeGreaterThan(1.2 * espera.vacunados);
    expect(prisa.coste).toBeGreaterThan(espera.coste);
    // Estados Unidos, él solo, la adelanta.
    const [a, b] = [0, 1].map((investigar) => {
      const otra = nueva('USA');
      const suya = enCasa(otra);
      decidirMedidas(otra, 'USA', { investigar, campana: 0.5 });
      pasar(otra, 6);
      return suya.vacuna.avance;
    });
    expect(b).toBeGreaterThan(1.3 * a!);
    expect(EPIDEMIA.colera.vacuna).toBe(0);
  });

  it('vacunar antes a los mayores salva más vidas; al personal sanitario, da más camas', () => {
    const partida = nueva();
    const epidemia = enCasa(partida);
    const ficha = fichaDe(de(partida))!;
    const brote = { ...epidemia.paises.ESP!, contagiados: 0.02, vacunados: 0.1 };
    const con = (primero: 'mayores' | 'sanitarios' | 'trabajadores') => ({
      ...SIN_MEDIDAS,
      primero,
    });
    expect(letalidadReal(epidemia, brote, con('mayores'), ficha)).toBeLessThan(
      letalidadReal(epidemia, brote, con('trabajadores'), ficha),
    );
    expect(ocupacionDe('neumonia', brote, con('sanitarios'), ficha)).toBeLessThan(
      ocupacionDe('neumonia', brote, con('mayores'), ficha),
    );
    expect(contagioReal(epidemia, brote, con('trabajadores'), 0, ficha)).toBeLessThan(
      contagioReal(epidemia, brote, con('mayores'), 0, ficha),
    );
  });

  it('se decide sin votar, solo si hay una epidemia, y no vale cualquier cifra', () => {
    const partida = nueva();
    const orden = { tipo: 'epidemia', cambio: { restricciones: 3, rastreo: 0.5 } } as const;
    expect(decidirGobierno(partida, orden, siempre(0.5))).toBe(false);
    enCasa(partida);
    expect(decidirGobierno(partida, orden, siempre(0.5))).toBe(true);
    const esp = de(partida);
    expect(esp.alerta!.medidas).toMatchObject({ restricciones: 3, rastreo: 0.5 });
    expect(esp.historial!.at(-1)!.tipo).toBe('confinamiento');
    pasar(partida, 1);
    expect(esp.presupuesto.transversales.epidemia).toBeGreaterThan(1e8);
    expect(cambioDeMedidas(esp, { restricciones: 3 })).toBeNull();
    expect(cambioDeMedidas(esp, { restricciones: 99, vacunas: -4 })).toBeNull();
    expect(cambioDeMedidas(esp, { rastreo: Number.NaN })).toBeNull();
    expect(cambioDeMedidas(esp, { fronteras: 1.4 })).toEqual({ fronteras: 1 });
    expect(cambioDeMedidas(esp, { primero: 'nadie' as never })).toBeNull();
  });

  it('cerrar sin contagios molesta', () => {
    const partida = nueva();
    const epidemia = enCasa(partida);
    epidemia.paises.ESP!.contagiados = 0;
    decidirMedidas(partida, 'ESP', { restricciones: 2, fronteras: 2 });
    const antes = de(partida).popularidad;
    pasar(partida, 2);
    expect(de(partida).popularidad).toBeLessThan(antes - 0.6);
  });
});

describe('los demás países (Fase 40)', () => {
  it('reaccionan según sus hospitales y su rigor, y abren poco a poco', () => {
    const partida = nueva();
    const epidemia = enCasa(partida, 0.01);
    const ficha = fichaDe(de(partida, 'FRA'))!;
    const alerta = { medidas: { ...SIN_MEDIDAS }, cansancio: 0, ocupacion: 2, golpe: 0, coste: 0 };
    expect(medidasDeLaIa('FRA', ficha, alerta, [epidemia]).restricciones).toBeGreaterThan(1);
    const calma = { ...alerta, ocupacion: 0, medidas: { ...SIN_MEDIDAS, restricciones: 3 } };
    epidemia.paises.FRA!.contagiados = 0.0002;
    epidemia.paises.FRA!.semana = 0;
    expect(medidasDeLaIa('FRA', ficha, calma, [epidemia]).restricciones).toBe(2);
    const rigores = Object.keys(partida.paises).map(rigorDe);
    expect(Math.min(...rigores)).toBeLessThan(0.1);
    expect(Math.max(...rigores)).toBeGreaterThan(0.9);
    pasar(partida, 12);
    expect(de(partida, 'FRA').alerta!.medidas.restricciones).toBeGreaterThan(0);
  });

  it('el motor cuenta cada semana cómo van', () => {
    const partida = nueva();
    enCasa(partida);
    const motor = crearMotor({ sistemas: [sistemaEpidemias] });
    motor.atender({ tipo: 'empezar', partida, pausaAutomatica: false });
    motor.atender({ tipo: 'velocidad', velocidad: 3 });
    const llegan: EpidemiasMotor[] = [];
    for (let i = 0; i < 400 && motor.partida!.fecha < '2010-02-01'; i++) {
      for (const m of motor.avanzar(200)) if (m.tipo === 'epidemias') llegan.push(m);
    }
    expect(llegan.length).toBeGreaterThanOrEqual(4);
    expect(llegan.at(-1)!.propio.alerta!.serie!.length).toBeGreaterThanOrEqual(4);
  });
});
