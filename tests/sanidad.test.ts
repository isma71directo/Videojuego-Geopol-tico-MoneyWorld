/** La sanidad: personal, listas de espera, modelo sanitario y lo que hacen los demás países (Fase 39). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { problemasDe } from '../src/sim/asesores';
import { crearAzar } from '../src/sim/azar';
import type { Azar } from '../src/sim/azar';
import config from '../src/sim/config/sanidad.json';
import { esperanzaDeVida } from '../src/sim/demografia';
import { decidirGobierno } from '../src/sim/gobierno';
import { huelgasDe } from '../src/sim/huelgas';
import {
  costeDeLaLey,
  decidirPersonal,
  gustoSanidad,
  loQueHariaConElPersonal,
  loQueHariaConLaSanidad,
  opinionSanidad,
  personalDesde,
  preverSanidad,
  preverVotoSanidad,
  riesgoPorSanidad,
  sanidadDesde,
  sistemaSanidad,
  votarSanidad,
  type EstadoSanidad,
} from '../src/sim/ley-sanidad';
import { registrarSanidad, retirarTramite, sanidadEnTramite } from '../src/sim/medidas';
import { crearPartida, type Partida } from '../src/sim/partida';
import {
  cambioDePersonal,
  cambioDeSanidad,
  causasDeLaEspera,
  esperaObjetivo,
  gastoDeLasFamilias,
  mesDeSanidad,
  mortalidadInfantil,
  movimientoDelPersonal,
  nombreDelModelo,
  sanitariosPorMil,
  sueldoSanitario,
} from '../src/sim/sanidad';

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
const de = (partida: Partida, id = partida.jugador.paisId): EstadoSanidad =>
  partida.paises[id] as EstadoSanidad;
const siempre = (n: number): Azar => ({
  ...crearAzar(1),
  siguiente: () => n,
  probabilidad: (p) => n < p,
});

describe('la sanidad al empezar (tarea f39-t1)', () => {
  it('cada país tiene la suya, y sin cambios no cuesta ni quita nada', () => {
    const partida = nueva();
    const esp = de(partida);
    const { medicos, enfermeros } = sanitariosPorMil(esp.sanidad, esp.demografia);
    expect(medicos).toBeCloseTo(3.74, 1);
    expect(enfermeros).toBeCloseTo(5.28, 1);
    expect(nombreDelModelo(esp.sanidad.modelo)).toBe('publico');
    expect(nombreDelModelo(de(partida, 'USA').sanidad.modelo)).toBe('privado');
    expect(nombreDelModelo(de(partida, 'NLD').sanidad.modelo)).toBe('mixto');
    expect(mortalidadInfantil(esp)).toBeCloseTo(3.8, 1);
    expect(mortalidadInfantil(de(partida, 'NGA'))!).toBeGreaterThan(80);
    mesDeSanidad(esp);
    expect(esp.presupuesto.transversales.sanidad).toBeUndefined();
    expect(esp.sanidad.espera / esp.sanidad.base.espera).toBeCloseTo(1, 1);
    // Las familias pagan más donde el Estado cubre a menos.
    expect(gastoDeLasFamilias(de(partida, 'USA'))).toBeGreaterThan(3 * gastoDeLasFamilias(esp));
  });

  it('un recorte alarga las listas de espera en meses y acorta la vida en años', () => {
    const esp = de(nueva());
    const vida = (n: number, gasto: number): number =>
      esperanzaDeVida(preverSanidad(esp, { gasto }, n).demografia);
    const [igual, recorte] = [1, 0.8].map((gasto) => preverSanidad(esp, { gasto }, 1).espera);
    expect(recorte).toBeGreaterThan(1.4 * igual!);
    expect(vida(1, 1) - vida(1, 0.8)).toBeLessThan(0.1);
    expect(vida(10, 1) - vida(10, 0.8)).toBeGreaterThan(0.4);
    // Gastar más no lo arregla todo de golpe: faltan médicos para los puestos nuevos.
    const mas = preverSanidad(esp, { gasto: 1.2 }, 1);
    expect(mas.vacantes).toBeGreaterThan(0.1);
    expect(preverSanidad(esp, { gasto: 1.2 }, 10).vacantes).toBeLessThan(mas.vacantes);
    // Y con el mismo dinero, al haber más mayores, también empeora.
    expect(preverSanidad(esp, {}, 10).espera).toBeGreaterThan(esp.sanidad.espera * 1.1);
  });

  it('si los sueldos bajan, el personal se marcha y quedan puestos sin cubrir', () => {
    const esp = de(nueva());
    expect(movimientoDelPersonal(esp).seVan).toBe(0);
    esp.presupuesto.ministerios.sanidad.personal *= 0.8;
    expect(sueldoSanitario(esp)).toBeCloseTo(0.8, 2);
    expect(movimientoDelPersonal(esp).seVan).toBeGreaterThan(0.02 * esp.sanidad.personal);
    const luego = preverSanidad(esp, {}, 5);
    expect(luego.vacantes).toBeGreaterThan(0.05);
    // Un incentivo lo frena.
    const con = preverSanidad(esp, { politica: { incentivo: 0.25 } }, 5);
    expect(con.vacantes).toBeLessThan(luego.vacantes / 2);
    expect(con.espera).toBeLessThan(luego.espera);
    expect(con.coste).toBeGreaterThan(0);
  });

  it('se sabe qué alarga las listas, y el asesor avisa', () => {
    const partida = nueva();
    const esp = de(partida);
    expect(problemasDe(partida, 'ESP').some((x) => x.problema === 'listas')).toBe(false);
    for (const p of ['personal', 'inversion', 'mantenimiento', 'programas'] as const) {
      esp.presupuesto.ministerios.sanidad[p] *= 0.75;
    }
    esp.presupuesto.empleados.sanidad *= 0.75;
    expect(causasDeLaEspera(esp).calidad).toBeGreaterThan(1.3);
    for (let i = 0; i < 12; i++) mesDeSanidad(esp);
    expect(esp.sanidad.espera).toBeGreaterThan(1.4 * esp.sanidad.base.espera);
    expect(problemasDe(partida, 'ESP').some((x) => x.problema === 'listas')).toBe(true);
    // Un plan de choque las acorta mientras dura.
    const sinPlan = esperaObjetivo(esp);
    esp.acciones = [{ tipo: 'listasDeEspera' } as never];
    expect(esperaObjetivo(esp)).toBeCloseTo(sinPlan * (1 - config.espera.plan), 5);
  });
});

describe('el modelo sanitario (tarea f39-t2)', () => {
  it('ampliar la cobertura cuesta, ahorra a las familias y mejora la salud; pide más médicos', () => {
    const usa = de(nueva('USA'));
    const cambio = { cobertura: 1 };
    expect(costeDeLaLey(usa, cambio)).toBeGreaterThan(2e11);
    expect(gastoDeLasFamilias(usa, { ...usa.sanidad.modelo, ...cambio })).toBeLessThan(
      0.5 * gastoDeLasFamilias(usa),
    );
    expect(gustoSanidad(usa.sanidad, cambio)).toBeGreaterThan(4);
    const [sin, con] = [{}, cambio].map((modelo) => preverSanidad(usa, { modelo }, 10));
    expect(mortalidadInfantil(con!.estado)!).toBeLessThan(mortalidadInfantil(sin!.estado)!);
    expect(esperanzaDeVida(con!.demografia)).toBeGreaterThan(esperanzaDeVida(sin!.demografia));
    expect(con!.vacantes).toBeGreaterThan(sin!.vacantes);
    // Quitarla ahorra, pero empeora la salud y gusta mucho menos de lo que gusta darla.
    const esp = de(nueva());
    const quitar = { cobertura: 0.8 };
    expect(costeDeLaLey(esp, quitar)).toBeLessThan(-1e10);
    expect(gustoSanidad(esp.sanidad, quitar)).toBeLessThan(-4);
    expect(esperanzaDeVida(preverSanidad(esp, { modelo: quitar }, 10).demografia)).toBeLessThan(
      esperanzaDeVida(preverSanidad(esp, {}, 10).demografia),
    );
  });

  it('los centros concertados acortan la espera; si son muchos, cuestan más y baja la calidad', () => {
    const esp = de(nueva());
    const [nada, algo, mucho] = [{}, { concertada: 0.3 }, { concertada: 0.8 }].map((modelo) =>
      preverSanidad(esp, { modelo }, 8),
    );
    expect(algo!.espera).toBeLessThan(nada!.espera);
    expect(mucho!.espera).toBeLessThan(nada!.espera);
    expect(costeDeLaLey(esp, { concertada: 0.3 })).toBeLessThan(0);
    expect(costeDeLaLey(esp, { concertada: 0.8 })).toBeGreaterThan(0);
    expect(mucho!.calidad).toBeLessThan(nada!.calidad - 2);
    const { modelo } = esp.sanidad;
    expect(opinionSanidad('sindicatos', { ...modelo, concertada: 0.8 }, modelo)).toBeLessThan(-10);
    expect(opinionSanidad('empresarios', { ...modelo, concertada: 0.8 }, modelo)).toBeGreaterThan(
      8,
    );
  });

  it('se presenta, se vota a los sesenta días y no se puede cambiar otra vez hasta pasado un tiempo', () => {
    const partida = nueva();
    const esp = de(partida);
    expect(preverVotoSanidad(esp, { concertada: 0.3 })).not.toBeNull();
    expect(registrarSanidad(partida, { concertada: 0.3 }, siempre(0.99))).not.toBeNull();
    const tramite = sanidadEnTramite(partida.paises.ESP!.gabinete)!;
    expect(tramite.vota > partida.fecha).toBe(true);
    // (Solo una a la vez.)
    expect(registrarSanidad(partida, { concertada: 0.4 }, siempre(0.99))).toBeNull();
    expect(retirarTramite(partida, 'ESP', tramite.id)).toBe(true);
    esp.camara!.vota = false;
    const hecho = votarSanidad(partida, 'ESP', { concertada: 0.3 }, siempre(0.5))!;
    expect(hecho.tipo).toBe('sanidadReforma');
    expect(hecho.sanidad!.antes.concertada).toBe(0.22);
    expect(esp.sanidad.modelo.concertada).toBe(0.3);
    // (Se nota poco a poco.)
    expect(esp.sanidad.hoy.concertada).toBe(0.22);
    expect(sanidadDesde(esp, partida.fecha)).not.toBeNull();
    expect(registrarSanidad(partida, { concertada: 0.4 }, siempre(0.99))).toBeNull();
    expect(cambioDeSanidad(esp, { concertada: Number.NaN })).toBeNull();
    expect(cambioDeSanidad(esp, { cobertura: 9 })).toBeNull();
  });

  it('privatizar o quitar cobertura puede acabar en una huelga de la sanidad', () => {
    const partida = nueva();
    const esp = de(partida);
    expect(riesgoPorSanidad(esp, { cobertura: 1, concertada: 0.25 })).toBe(0);
    expect(riesgoPorSanidad(esp, { concertada: 0.6 })).toBeGreaterThan(0.2);
    registrarSanidad(partida, { concertada: 0.6 }, siempre(0.01));
    const [huelga] = huelgasDe(partida.paises.ESP);
    expect(huelga).toMatchObject({ motivo: 'sanidad', alcance: 'sanidad' });
    const tramite = sanidadEnTramite(partida.paises.ESP!.gabinete)!;
    expect(huelga!.fecha < tramite.vota).toBe(true);
    // Si se retira la ley, se desconvoca.
    retirarTramite(partida, 'ESP', tramite.id);
    expect(huelgasDe(partida.paises.ESP)).toHaveLength(0);
  });
});

describe('el personal sanitario (tarea f39-t3)', () => {
  it('las plazas tardan seis años; contratar fuera se nota en meses', () => {
    const esp = de(nueva());
    const con = (politica: object, n: number): number =>
      preverSanidad(esp, { politica }, n).personal;
    expect(con({ plazas: 2 }, 2) / con({}, 2)).toBeLessThan(1.01);
    expect(con({ plazas: 2 }, 12) / con({}, 12)).toBeGreaterThan(1.1);
    expect(con({ fuera: 1 }, 2) / con({}, 2)).toBeGreaterThan(1.04);
    // Quitar plazas ahorra ahora y se paga después.
    const menos = preverSanidad(esp, { politica: { plazas: 0.5 } }, 12);
    expect(menos.coste).toBeLessThan(0);
    expect(menos.espera).toBeGreaterThan(preverSanidad(esp, {}, 12).espera);
  });

  it('se decide sin votar, cuesta cada año y no se cambia cada mes', () => {
    const partida = nueva();
    const esp = de(partida);
    expect(
      decidirGobierno(
        partida,
        { tipo: 'personalSanitario', cambio: { incentivo: 0.1, fuera: 0.5 } },
        siempre(0.5),
      ),
    ).toBe(true);
    expect(esp.historial![0]!.tipo).toBe('personalSanitario');
    mesDeSanidad(esp);
    expect(esp.presupuesto.transversales.sanidad).toBeGreaterThan(1e9);
    expect(personalDesde(esp, partida.fecha)).not.toBeNull();
    expect(decidirPersonal(partida, 'ESP', { fuera: 0 })).toBe(false);
    expect(cambioDePersonal(esp, { plazas: 99 })).toEqual({ plazas: 2 });
    expect(cambioDePersonal(esp, { plazas: Number.POSITIVE_INFINITY })).toBeNull();
  });
});

describe('los demás países (Fase 39)', () => {
  it('reforman según cómo están, y a veces quitan cobertura', () => {
    const partida = nueva();
    const chn = de(partida, 'CHN');
    const saldo = (estado: EstadoSanidad, parte: number): void => {
      const { presupuesto, economia } = estado;
      presupuesto.ingresos.otrosIngresos += parte * economia.pib * economia.nivelPrecios;
    };
    saldo(chn, 0.1);
    expect(loQueHariaConLaSanidad(chn)!.cobertura).toBeGreaterThan(chn.sanidad.modelo.cobertura);
    const fra = de(partida, 'FRA');
    saldo(fra, -0.1);
    expect(loQueHariaConLaSanidad(fra)!.concertada).toBeGreaterThan(fra.sanidad.modelo.concertada);
    fra.sanidad.modelo.concertada = 0.7;
    expect(loQueHariaConLaSanidad(fra)!.cobertura).toBeLessThan(1);
    chn.sanidad.vacantes = 0.1;
    expect(loQueHariaConElPersonal(chn)!.plazas).toBeGreaterThan(1);
  });

  it('cada mes cuenta en la popularidad, y el del jugador guarda sus listas', () => {
    const partida = nueva();
    const esp = de(partida);
    esp.sanidad.espera = 2.5 * esp.sanidad.base.espera;
    const antes = esp.popularidad;
    sistemaSanidad([{ ritmo: 'mensual', fecha: '2010-02-01' } as never], partida, siempre(0.99));
    expect(esp.popularidad).toBeLessThan(antes);
    expect(esp.sanidad.serie).toHaveLength(1);
    expect(de(partida, 'FRA').sanidad.serie).toBeUndefined();
  });
});
