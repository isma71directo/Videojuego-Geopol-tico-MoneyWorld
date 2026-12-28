/** El equipo de asesores: contratarlos, lo que ven y lo que proponen (tarea f30-t1). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { PaisConDatos } from '../src/sim/acontecimientos';
import {
  AREAS,
  candidatosAsesor,
  costeDelEquipo,
  decidirAsesores,
  equipoCaro,
  equipoInicial,
  mesDeLosAsesores,
  PERFILES_ASESOR,
  ponerAsesores,
  preverContrato,
  preverMedidaDelAsesor,
  PROBLEMAS,
  problemasDe,
  sePuedeAplicar,
  sistemaAsesores,
  type Area,
  type Equipo,
} from '../src/sim/asesores';
import { crearAzar, type Azar } from '../src/sim/azar';
import config from '../src/sim/config/asesores.json';
import { LEY, LEYES } from '../src/sim/decisiones-ia';
import type { TramiteLey } from '../src/sim/medidas';
import type { Gabinete } from '../src/sim/ministros';
import { crearMotor } from '../src/sim/motor';
import { totalGastos } from '../src/sim/presupuesto';
import { personaDe } from '../src/sim/personas';
import { crearPartida, type Partida } from '../src/sim/partida';

const leer = (ruta: string) => JSON.parse(readFileSync(resolve(ruta), 'utf8'));
const { paises } = leer('public/data/paises-2010.json') as ConjuntoPaises;
const gobiernos = leer('public/data/gobiernos-2010.json').paises;
const originales: Record<string, Partida> = {};
const nueva = (paisId = 'ESP'): Partida =>
  structuredClone(
    (originales[paisId] ??= crearPartida(
      { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: 3 },
      paises,
      gobiernos,
    )),
  );
type Pais = PaisConDatos & { gabinete: Gabinete & { asesores: Equipo } };
const de = (partida: Partida): Pais => partida.paises[partida.jugador.paisId] as Pais;
const equipo = (partida: Partida): Equipo => de(partida).gabinete.asesores;
/** Un azar que siempre (o nunca) acierta. */
const seguro = (pasa: boolean): Azar => ({ ...crearAzar(1), probabilidad: (p) => pasa && p > 0 });
const mesNumero = (i: number): string =>
  `${2010 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-01`;
const mes = (partida: Partida, i: number, azar: Azar) => {
  partida.fecha = mesNumero(i);
  return mesDeLosAsesores(partida, partida.fecha, azar);
};
/** Una copia en la que solo cambia el país del jugador (la de todo el mundo tarda). */
const copia = (partida: Partida): Partida => ({
  ...partida,
  paises: { ...partida.paises, [partida.jugador.paisId]: structuredClone(de(partida)) },
});
/** Todos con el mismo acierto (y sin aprender). */
const conAcierto = (partida: Partida, acierto: number): Partida => {
  for (const area of AREAS) {
    const asesor = equipo(partida).asesores[area]!;
    Object.assign(asesor, { acierto, perfil: 'veterano', desde: '2005-01-01' });
  }
  return partida;
};

describe('el equipo', () => {
  it('empieza con cuatro asesores, siempre los mismos en cada país', () => {
    const { asesores } = equipo(nueva());
    expect(Object.keys(asesores)).toEqual([...AREAS]);
    expect(equipoInicial('ESP', '2010-01-01')).toEqual(equipoInicial('ESP', '2010-01-01'));
    expect(equipoInicial('ESP', '2010-01-01')).not.toEqual(equipoInicial('USA', '2010-01-01'));
    // Solo los tiene el jugador.
    expect(nueva().paises.FRA!.gabinete!.asesores).toBeUndefined();
  });

  it('una partida guardada antes los recibe al cargar', () => {
    const partida = nueva();
    delete (de(partida).gabinete as Gabinete).asesores;
    ponerAsesores(partida);
    const puestos = structuredClone(equipo(partida));
    ponerAsesores(partida);
    expect(equipo(partida)).toEqual(puestos);
  });

  it('en cada área hay un candidato de cada perfil, y cambian cada trimestre', () => {
    const partida = nueva();
    const candidatos = candidatosAsesor(partida, 'economia');
    expect(candidatos.map((x) => x.perfil)).toEqual(PERFILES_ASESOR);
    expect(candidatosAsesor(partida, 'economia')).toEqual(candidatos);
    expect(candidatosAsesor(partida, 'mundo')).not.toEqual(candidatos);
    partida.fecha = '2010-04-01';
    expect(candidatosAsesor(partida, 'economia')).not.toEqual(candidatos);
  });

  it('la edad encaja con el perfil', () => {
    for (const pais of ['ESP', 'USA', 'CHN']) {
      const partida = nueva(pais);
      for (const area of AREAS) {
        for (const { perfil, semilla } of candidatosAsesor(partida, area)) {
          const edad = 2010 - personaDe(pais, semilla).nacimiento;
          if (perfil === 'joven') expect(edad).toBeLessThanOrEqual(43);
          if (perfil === 'catedratico') expect(edad).toBeGreaterThanOrEqual(48);
        }
      }
    }
  });

  it('nada es gratis: se paga cada mes, el relevo se indemniza y el más preparado es caro', () => {
    const partida = nueva();
    const estado = de(partida);
    const antes = estado.tesoreria;
    mes(partida, 1, seguro(false));
    const alMes = costeDelEquipo(equipo(partida), estado) / 12;
    expect(alMes).toBeGreaterThan(0);
    expect(antes - estado.tesoreria).toBeCloseTo(alMes, 0);
    const consultor = candidatosAsesor(partida, 'economia').find((x) => x.perfil === 'consultor')!;
    const previsto = preverContrato(partida, 'economia', consultor)!;
    expect(previsto.alAnio).toBeGreaterThan(0);
    expect(previsto.popularidad).toBeLessThan(0);
    const { tesoreria, popularidad } = estado;
    expect(
      decidirAsesores(
        partida,
        { tipo: 'contratar', area: 'economia', semilla: consultor.semilla },
        seguro(true),
      ),
    ).toBe(true);
    expect(tesoreria - estado.tesoreria).toBeCloseTo(previsto.indemnizacion, 0);
    expect(estado.popularidad).toBeCloseTo(popularidad + previsto.popularidad, 5);
    expect(equipo(partida).asesores.economia!.semilla).toBe(consultor.semilla);
  });

  it('contratar a alguien del partido une al Gobierno; quitarle, lo contrario', () => {
    const partida = nueva();
    const lealtad = () => de(partida).gabinete.ministros.sanidad.lealtad;
    const poner = (semilla: number | null) =>
      decidirAsesores(partida, { tipo: 'contratar', area: 'mundo', semilla }, seguro(true));
    poner(null);
    const antes = lealtad();
    poner(candidatosAsesor(partida, 'mundo').find((x) => x.perfil === 'partido')!.semilla);
    expect(lealtad()).toBeGreaterThan(antes);
    poner(null);
    expect(lealtad()).toBeCloseTo(antes, 5);
    // Un candidato que no existe o un puesto ya vacío, nada.
    expect(poner(123)).toBe(false);
    expect(poner(null)).toBe(false);
  });

  it('quien llega tarda en ponerse al día, y un área sin asesor no avisa', () => {
    const partida = conAcierto(nueva(), 90);
    equipo(partida).asesores.economia!.desde = '2010-02-01';
    delete equipo(partida).asesores.sociedad;
    const febrero = mes(partida, 1, seguro(true)).map((x) => x.area);
    expect(febrero).not.toContain('economia');
    expect(febrero).not.toContain('sociedad');
    expect(febrero).toContain('politica');
    expect(mes(partida, 3, seguro(true)).map((x) => x.area)).toContain('economia');
  });

  it('un equipo caro con el país muy mal quita popularidad cada mes', () => {
    const partida = nueva();
    const estado = de(partida);
    for (const area of AREAS) equipo(partida).asesores[area]!.coste = 1.5;
    expect(equipoCaro(equipo(partida), estado)).toBe(false);
    estado.popularidad = 15;
    expect(equipoCaro(equipo(partida), estado)).toBe(true);
    mes(partida, 1, seguro(false));
    expect(estado.popularidad).toBeCloseTo(15 + config.relevo.caro, 5);
  });
});

describe('lo que ven', () => {
  it('cada problema tiene su área y medidas que existen', () => {
    for (const problema of PROBLEMAS) {
      const { area, medidas, otras } = config.problemas[problema];
      expect(AREAS, problema).toContain(area);
      for (const ley of medidas) expect(LEYES, problema).toContain(ley);
      expect(medidas.length + otras.length, problema).toBeGreaterThan(0);
    }
  });

  it('en España ven el paro, el déficit y el precio de la vivienda; en Suiza, casi nada', () => {
    const graves = (id: string) =>
      problemasDe(nueva(id), id)
        .filter(({ gravedad, problema }) => gravedad >= 1 && problema !== 'prioridades')
        .map(({ problema }) => problema);
    expect(graves('ESP')).toEqual(expect.arrayContaining(['paro', 'deficit', 'vivienda']));
    expect(graves('CHE')).toHaveLength(0);
  });

  it('todas las soluciones de todos los avisos se pueden aplicar', () => {
    const vistos = new Set<string>();
    const tipos = new Set<string>();
    for (const id of ['ESP', 'USA', 'CHN', 'GRC', 'NGA', 'IND', 'CHE', 'BRA', 'SAU', 'IRL']) {
      const partida = conAcierto(nueva(id), 70);
      const estado = de(partida);
      // Situaciones que tardan en llegar por sí solas.
      if (id === 'USA') estado.economia.serie = Array.from({ length: 13 }, (_, i) => 100 - i);
      if (id === 'CHE') {
        estado.economia.serie = Array.from({ length: 13 }, () => 100);
        estado.tesoreria = 2 * 10 ** 12;
      }
      if (id === 'BRA') for (const m of Object.values(estado.gabinete.ministros)) m.lealtad = 25;
      if (id === 'SAU') for (const b of estado.banca!.bancos) b.capital *= 0.3;
      // (Listas de espera el doble de largas: tarea f39-t1.)
      if (id === 'BRA') estado.sanidad!.base.espera /= 2;
      // (Y el abandono de los estudios, el doble: tarea f41-t1.)
      if (id === 'CHE') estado.educacion!.base.abandono /= 2;
      // (Y los edificios, en ruinas: tarea f42-t3.)
      if (id === 'IRL') estado.infraestructuras!.redes.prisiones.estado.fill(15);
      if (id === 'IND') {
        estado.presupuesto.efectos!.gini += 4;
        estado.gabinete.ministros.economia.competencia = 15;
        // (Y un ministerio que funciona bien, para que haya algo que contar.)
        estado.presupuesto.servicios!.calidad.cultura = 90;
        estado.popularidad = 25;
      }
      // (Sin crédito, o casi: tarea f31-t3.)
      if (id === 'NGA') estado.mercado!.prima = 13;
      if (id === 'GRC') {
        estado.mercado!.programa = { tipo: 'impago', meses: 40 };
        estado.mercado!.quiebra = {
          desde: partida.fecha,
          fase: 1,
          meses: 1,
          atrasos: totalGastos(estado.presupuesto) / 12,
          aguante: 0,
          tregua: 0,
          hechas: {},
          perdida: 0,
        };
      }
      if (id === 'IRL') {
        for (const b of partida.paises.GBR!.banca!.bancos) b.capital *= 0.1;
        for (const b of partida.paises.USA!.banca!.bancos) b.capital *= 0.1;
      }
      for (let i = 1; i <= 30; i++) {
        for (const aviso of mes(partida, i, seguro(true))) {
          vistos.add(aviso.problema);
          expect(aviso.soluciones.length, aviso.problema).toBeGreaterThan(0);
          for (const [n, solucion] of aviso.soluciones.entries()) {
            tipos.add(solucion.tipo);
            const prueba = copia(partida);
            expect(sePuedeAplicar(prueba, solucion)).toBe(true);
            const orden = { tipo: 'aplicarAviso', aviso: aviso.id, solucion: n } as const;
            expect(decidirAsesores(prueba, orden, crearAzar(i)), JSON.stringify(solucion)).toBe(
              true,
            );
            expect(equipo(prueba).avisos.some((x) => x.id === aviso.id)).toBe(false);
          }
        }
        // (Para que lleguen todos, el jugador los descarta.)
        equipo(partida).avisos = [];
      }
    }
    expect([...vistos].sort()).toEqual([...PROBLEMAS].sort());
    expect([...tipos].sort()).toEqual(
      ['campana', 'gasto', 'iva', 'medida', 'mision', 'prioridades', 'recompra', 'recorte'].concat([
        'regular',
        'sacar',
        'sustituir',
      ]),
    );
  });

  it('si faltan ingresos, lo primero que proponen lo arregla todos los años (f30-a1)', () => {
    const recortes = new Set<string>();
    for (let i = 1; i <= 40; i++) {
      const partida = conAcierto(nueva(), 70);
      const estado = de(partida);
      // (Que sea lo más grave, y con un servicio que no admite recortes.)
      const { ingresos } = estado.presupuesto;
      for (const k of Object.keys(ingresos) as (keyof typeof ingresos)[]) ingresos[k] *= 0.6;
      estado.presupuesto.servicios!.calidad.transportes = 25;
      const aviso = mes(partida, 1, { ...crearAzar(i), probabilidad: (p) => p > 0.1 }).find(
        (x) => x.problema === 'deficit',
      );
      expect(aviso, String(i)).toBeDefined();
      const [primera, ...otras] = aviso!.soluciones;
      const esRecorte = (s: typeof primera): boolean =>
        s?.tipo === 'medida' && Boolean(LEY[s.ley].recorte);
      expect(['recorte', 'iva'].includes(primera!.tipo) || esRecorte(primera)).toBe(true);
      for (const s of [primera!, ...otras]) {
        if (s.tipo === 'medida' && esRecorte(s)) recortes.add(LEY[s.ley].ministerio);
      }
    }
    // De varios ministerios, y nunca del que funciona mal.
    expect(recortes.size).toBeGreaterThan(1);
    expect([...recortes]).not.toContain('transportes');
  });

  it('a un servicio que funciona mal nunca le proponen un recorte', () => {
    for (let i = 1; i <= 25; i++) {
      const partida = conAcierto(nueva(), 70);
      const estado = de(partida);
      for (const m of ['sanidad', 'educacion', 'justicia'] as const) {
        estado.presupuesto.servicios!.calidad[m] = 12;
      }
      const avisos = mes(partida, 1, { ...crearAzar(i), probabilidad: (p) => p > 0.1 });
      for (const { problema, soluciones } of avisos.filter((x) => x.problema === 'servicio')) {
        for (const s of soluciones) {
          if (s.tipo === 'medida') expect(LEY[s.ley].recorte, problema).toBeUndefined();
        }
      }
    }
  });

  /** Lo que pasa en diez años con un equipo que acierta más o menos. */
  const enDiezAnios = (
    acierto: number,
    dificultad: 'normal' | 'facil' = 'normal',
    pais = 'ESP',
  ) => {
    const partida = conAcierto(nueva(pais), acierto);
    partida.opciones.dificultad = dificultad;
    const estado = de(partida);
    const azar = crearAzar(9);
    let avisos = 0;
    let exageran = 0;
    for (let i = 1; i <= 120; i++) {
      const reales = problemasDe(partida, pais).filter(({ gravedad }) => gravedad >= 0.95);
      estado.popularidad = 45;
      const nuevos = mes(partida, i, azar);
      avisos += nuevos.length;
      exageran += nuevos.filter(
        (x) =>
          x.grave &&
          !reales.some((p) => p.problema === x.problema && p.ministerio === x.ministerio),
      ).length;
    }
    return { avisos, exageran };
  };

  it('los buenos cuentan más problemas y casi no dan falsas alarmas', () => {
    const bueno = enDiezAnios(95, 'normal', 'BRA');
    const malo = enDiezAnios(25, 'normal', 'BRA');
    expect(bueno.avisos - bueno.exageran).toBeGreaterThan(malo.avisos - malo.exageran);
    expect(malo.exageran).toBeGreaterThan(2 * bueno.exageran + 2);
  });

  it('avisan pocas veces al año, y más en fácil', () => {
    const normal = enDiezAnios(65);
    expect(normal.avisos / 10).toBeGreaterThan(2);
    expect(normal.avisos / 10).toBeLessThan(9);
    expect(enDiezAnios(65, 'facil').avisos).toBeGreaterThan(normal.avisos);
  });

  it('no repiten lo mismo cada mes, y lo que se arregla deja de estar en la lista', () => {
    const partida = conAcierto(nueva(), 80);
    const primero = mes(partida, 1, seguro(true)).find((x) => x.area === 'economia')!;
    decidirAsesores(partida, { tipo: 'descartarAviso', aviso: primero.id }, seguro(true));
    for (let i = 2; i < config.avisos.repetir; i++) {
      const nuevos = mes(partida, i, seguro(true)).filter((x) => x.area === 'economia');
      expect(nuevos.map((x) => x.problema)).not.toContain(primero.problema);
      equipo(partida).avisos = equipo(partida).avisos.filter((x) => x.area !== 'economia');
    }
    const otra = conAcierto(nueva(), 80);
    const vivienda = mes(otra, 1, seguro(true)).find((x) => x.area === 'sociedad')!;
    expect(vivienda.problema).toBe('vivienda');
    de(otra).banca!.vivienda.precio = de(otra).banca!.vivienda.justo;
    mes(otra, 2, seguro(false));
    expect(equipo(otra).avisos.some((x) => x.id === vivienda.id)).toBe(false);
  });
});

describe('lo que se decide', () => {
  it('una medida sale mejor con un asesor preparado y peor con uno que no lo está', () => {
    const partida = nueva();
    const bien = (preparacion: number): number => {
      Object.assign(equipo(partida).asesores.economia!, { preparacion, perfil: 'veterano' });
      return preverMedidaDelAsesor(partida, 'economia', 'empleoJoven', 'acuerdo')!.sale.bien;
    };
    expect(bien(95)).toBeGreaterThan(bien(50) + 0.05);
    expect(bien(10)).toBeLessThan(bien(50) - 0.05);
    // Y así queda en la ley, también si antes hay que votarla.
    const aplicar = (
      area: Area,
      ley: 'empleoJoven' | 'reformaLaboral',
      via: 'acuerdo' | 'proyecto',
    ) => {
      const aviso = {
        id: 'a1',
        area,
        problema: 'paro' as const,
        valor: 0.2,
        grave: true,
        fecha: partida.fecha,
        caduca: '2010-09-01',
        soluciones: [{ tipo: 'medida' as const, ley }],
      };
      equipo(partida).avisos = [aviso];
      const orden = { tipo: 'aplicarAviso', aviso: 'a1', solucion: 0, via } as const;
      return decidirAsesores(partida, orden, crearAzar(2));
    };
    Object.assign(equipo(partida).asesores.economia!, { preparacion: 90 });
    expect(aplicar('economia', 'empleoJoven', 'acuerdo')).toBe(true);
    expect(de(partida).leyes!.at(-1)!.extra).toBeGreaterThan(0.04);
    expect(aplicar('economia', 'reformaLaboral', 'proyecto')).toBe(true);
    expect((de(partida).gabinete.mesa!.tramites.at(-1) as TramiteLey).extra).toBeGreaterThan(0.04);
    // Una vía que el país no tiene, no.
    expect(aplicar('economia', 'reformaLaboral', 'acuerdo')).toBe(false);
  });

  it('el motor lo cuenta sin parar la partida y atiende lo que se decide', () => {
    const partida = conAcierto(nueva(), 90);
    sistemaAsesores([{ ritmo: 'mensual', fecha: '2010-02-01' }], partida, seguro(true));
    const sucesos = partida.agenda.filter((x) => x.asesor);
    expect(sucesos.length).toBeGreaterThan(0);
    expect(sucesos.every((x) => !x.importante)).toBe(true);
    const motor = crearMotor();
    motor.atender({ tipo: 'empezar', partida });
    const aviso = equipo(partida).avisos.find((x) => x.area === 'economia')!;
    const gasto = aviso.soluciones.findIndex((x) => sePuedeAplicar(partida, x));
    const mensajes = motor.atender({
      tipo: 'gobierno',
      accion: { tipo: 'aplicarAviso', aviso: aviso.id, solucion: gasto },
    });
    const gobierno = mensajes.find((x) => x.tipo === 'gobierno')!;
    expect(
      gobierno.tipo === 'gobierno' &&
        gobierno.propio.gabinete!.asesores!.avisos.some((x) => x.id === aviso.id),
    ).toBe(false);
    expect(mensajes.some((x) => x.tipo === 'banca')).toBe(true);
  });
});
