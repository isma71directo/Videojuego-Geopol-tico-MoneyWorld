/** Las propuestas de los ministros y cómo se aprueban (tarea f29-t2). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { PaisConDatos } from '../src/sim/acontecimientos';
import { crearAzar, type Azar } from '../src/sim/azar';
import config from '../src/sim/config/medidas.json';
import { LEY, LEYES, RECORTES, sistemaDecisiones, type TipoLey } from '../src/sim/decisiones-ia';
import {
  aprietoDe,
  aprobarMedida,
  decidirConsejo,
  medidaComoIa,
  medidasPosibles,
  mesaVacia,
  miraLasCuentas,
  preverMedida,
  probabilidadDeMediar,
  sePuedePedir,
  sistemaMedidas,
  vaMuyMal,
  viasDe,
  type Mesa,
} from '../src/sim/medidas';
import type { Gabinete } from '../src/sim/ministros';
import { crearMotor } from '../src/sim/motor';
import { crearPartida, type Partida } from '../src/sim/partida';
import { gastoMinisterio, MINISTERIOS, saldo, totalIngresos } from '../src/sim/presupuesto';
import { avanzarServicios } from '../src/sim/servicios';

const leer = (ruta: string) => JSON.parse(readFileSync(resolve(ruta), 'utf8'));
const { paises } = leer('public/data/paises-2010.json') as ConjuntoPaises;
const gobiernos = leer('public/data/gobiernos-2010.json').paises;
const crear = (paisId: string): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: 3 },
    paises,
    gobiernos,
  );
const originales: Record<string, Partida> = { ESP: crear('ESP'), USA: crear('USA') };
const nueva = (paisId = 'ESP'): Partida => structuredClone((originales[paisId] ??= crear(paisId)));
type Pais = PaisConDatos & { gabinete: Gabinete };
const de = (partida: Partida, id = partida.jugador.paisId): Pais => partida.paises[id] as Pais;
const mesa = (partida: Partida): Mesa => (de(partida).gabinete.mesa ??= mesaVacia());
/** Un azar que siempre (o nunca) acierta. */
const seguro = (pasa: boolean): Azar => ({ ...crearAzar(1), probabilidad: (p) => pasa && p > 0 });
const mes = (partida: Partida, fecha: string, azar: Azar = crearAzar(4)): void =>
  sistemaMedidas([{ ritmo: 'mensual', fecha }], partida, azar);
const dia = (partida: Partida, fecha: string, azar: Azar = crearAzar(4)): void =>
  sistemaMedidas([{ ritmo: 'diario', fecha }], partida, azar);
/** Con la popularidad y la mayoría de sobra, o sin nadie que apoye al Gobierno. */
const conApoyo = (partida: Partida, mucho: boolean): Partida => {
  const pais = de(partida);
  pais.popularidad = mucho ? 90 : 5;
  pais.camara!.mayoria = mucho ? 0.1 : -0.1;
  return partida;
};

describe('cómo se aprueba una medida en cada país', () => {
  const vias = (id: string, ley = LEYES.find((l) => LEY[l].rango === 'ley')!) =>
    viasDe(nueva().paises[id]!.gabinete!, ley);

  it('depende del sistema y de las leyes del país', () => {
    expect(vias('ESP')).toEqual(['decretoLey', 'proyecto']);
    expect(vias('USA')).toEqual(['orden', 'proyecto']);
    expect(vias('GBR')).toEqual(['urgente', 'proyecto']);
    expect(vias('DEU')).toEqual(['urgente', 'proyecto']);
    expect(vias('CHN')).toEqual(['decreto']);
    expect(vias('SAU')).toEqual(['decreto']);
  });

  it('lo que es competencia del Gobierno se aprueba por acuerdo en todos', () => {
    for (const id of ['ESP', 'USA', 'CHN']) expect(vias(id, 'planCiencia')).toEqual(['acuerdo']);
  });

  it('por una vía que el país no tiene, no se puede', () => {
    const partida = nueva();
    expect(aprobarMedida(partida, 'ESP', 'renovables', 'orden', crearAzar(1))).toBe(false);
    expect(preverMedida(partida, 'ESP', 'renovables', 'decreto')).toBeNull();
    expect(de(partida).leyes ?? []).toHaveLength(0);
  });

  it('cada ministerio tiene al menos tres medidas, y ninguna sale bien siempre', () => {
    const partida = nueva();
    for (const m of MINISTERIOS) {
      expect(medidasPosibles(partida, 'ESP', m).length, m).toBeGreaterThanOrEqual(3);
    }
    for (const ley of LEYES) {
      for (const via of viasDe(de(partida).gabinete, ley)) {
        const { sale, efectos } = preverMedida(partida, 'ESP', ley, via)!;
        expect(sale.bien + sale.regular + sale.mal, ley).toBeCloseTo(1, 5);
        expect(sale.mal, ley).toBeGreaterThan(0.02);
        expect(sale.bien, ley).toBeGreaterThan(0.02);
        expect(efectos.mal.popularidad, ley).toBeLessThan(0);
        expect(efectos.bien.popularidad, ley).toBeGreaterThan(0);
      }
    }
  });

  it('con un mal ministerio y un mal ministro, sale peor', () => {
    const partida = nueva();
    const prever = () => preverMedida(partida, 'ESP', 'listasEspera', 'acuerdo')!.sale;
    const pais = de(partida);
    pais.gabinete.ministros.sanidad.competencia = 90;
    pais.presupuesto.servicios!.calidad.sanidad = 85;
    const bueno = prever();
    pais.gabinete.ministros.sanidad.competencia = 25;
    pais.presupuesto.servicios!.calidad.sanidad = 25;
    const malo = prever();
    expect(malo.mal).toBeGreaterThan(bueno.mal + 0.1);
    expect(malo.bien).toBeLessThan(bueno.bien - 0.1);
  });
});

describe('los recortes y las cuentas del Estado (tarea f30-a1; petición del jugador)', () => {
  /** Ingresa la parte que se diga de lo que gasta (sin tocar el gasto). */
  const conSaldo = (partida: Partida, parte: number): Partida => {
    const { presupuesto } = de(partida);
    const gastos = totalIngresos(presupuesto) - saldo(presupuesto);
    const factor = (parte * gastos) / totalIngresos(presupuesto);
    for (const k of Object.keys(presupuesto.ingresos) as (keyof typeof presupuesto.ingresos)[]) {
      presupuesto.ingresos[k] *= factor;
    }
    return partida;
  };
  /** Lo que proponen los ministros en diez años, sin responder a nada. */
  const enDiezAnios = (partida: Partida, competencia: number, servicio = 60): TipoLey[] => {
    const pais = de(partida);
    pais.popularidad = 55;
    pais.economia.paro = 0.12;
    const vistas: TipoLey[] = [];
    const azar = crearAzar(8);
    for (let i = 0; i < 120; i++) {
      const fecha = `${2010 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-01`;
      partida.fecha = fecha;
      for (const m of MINISTERIOS) {
        Object.assign(pais.gabinete.ministros[m], { competencia, desde: fecha });
        pais.presupuesto.servicios!.calidad[m] = servicio;
      }
      mes(partida, fecha, azar);
      vistas.push(
        ...mesa(partida)
          .propuestas.filter((x) => x.fecha === fecha)
          .map((x) => x.ley),
      );
    }
    return vistas;
  };
  const parteQueRecorta = (leyes: TipoLey[]): number =>
    leyes.filter((ley) => LEY[ley].recorte).length / leyes.length;

  it('cada ministerio puede recortar, y el ahorro es el previsto, todos los años', () => {
    expect(new Set(RECORTES.map((ley) => LEY[ley].ministerio)).size).toBe(MINISTERIOS.length);
    for (const ley of RECORTES) {
      const partida = nueva();
      const pais = de(partida);
      const { ministerio } = LEY[ley];
      const antes = {
        gasto: gastoMinisterio(pais.presupuesto, ministerio),
        saldo: saldo(pais.presupuesto),
        tesoreria: pais.tesoreria,
      };
      const { recorte, coste } = preverMedida(partida, 'ESP', ley, 'acuerdo')!;
      expect(coste, ley).toBe(0);
      // Se nota en el ministerio, pero no lo vacía; y el servicio siempre empeora.
      expect(recorte!.alAnio / antes.gasto, ley).toBeGreaterThan(0.01);
      expect(recorte!.alAnio / antes.gasto, ley).toBeLessThan(0.1);
      expect(recorte!.servicio, ley).toBeLessThan(0);
      expect(aprobarMedida(partida, 'ESP', ley, 'acuerdo', crearAzar(1))).toBe(true);
      expect(antes.gasto - gastoMinisterio(pais.presupuesto, ministerio)).toBeCloseTo(
        recorte!.alAnio,
        -2,
      );
      expect(saldo(pais.presupuesto) - antes.saldo).toBeCloseTo(recorte!.alAnio, -2);
      expect(pais.tesoreria).toBe(antes.tesoreria);
    }
  });

  it('recortar no es gratis: el servicio acaba peor', () => {
    const calidad = (recortar: boolean): number => {
      const partida = nueva();
      const { presupuesto, economia } = de(partida);
      if (recortar) {
        aprobarMedida(partida, 'ESP', 'aplazarObrasAmbientales', 'acuerdo', crearAzar(1));
      }
      for (let i = 0; i < 24; i++) avanzarServicios(presupuesto.servicios!, presupuesto, economia);
      return presupuesto.servicios!.calidad.medioambiente;
    };
    expect(calidad(true)).toBeLessThan(calidad(false) - 0.3);
  });

  it('si falta dinero, los ministros competentes proponen sobre todo ahorrar', () => {
    const partida = conSaldo(nueva(), 0.75);
    expect(aprietoDe(de(partida))).toBeGreaterThan(1);
    const recorta = parteQueRecorta(enDiezAnios(partida, 85));
    expect(recorta).toBeGreaterThan(0.45);
    expect(recorta).toBeLessThan(0.95);
  });

  it('un ministro incompetente no mira las cuentas y sigue pidiendo dinero', () => {
    expect(miraLasCuentas(20)).toBe(0);
    expect(miraLasCuentas(85)).toBe(1);
    expect(parteQueRecorta(enDiezAnios(conSaldo(nueva(), 0.75), 20))).toBeLessThan(0.1);
  });

  it('con las cuentas en orden, casi nadie propone recortar', () => {
    const partida = conSaldo(nueva(), 1.1);
    expect(aprietoDe(de(partida))).toBe(0);
    expect(parteQueRecorta(enDiezAnios(partida, 85))).toBeLessThan(0.1);
  });

  it('nadie propone quitar dinero a un servicio que funciona mal', () => {
    expect(parteQueRecorta(enDiezAnios(conSaldo(nueva(), 0.75), 85, 28))).toBe(0);
  });

  it('proponer recortes no hace que lleguen más propuestas', () => {
    const conDeficit = enDiezAnios(conSaldo(nueva(), 0.75), 60).length;
    const sinDeficit = enDiezAnios(conSaldo(nueva(), 1.1), 60).length;
    expect(conDeficit).toBeLessThan(1.35 * sinDeficit);
    expect(conDeficit / 10).toBeLessThan(6);
  });

  it('se puede pedir un recorte: llega el mes siguiente y le cuesta lealtad', () => {
    const partida = nueva();
    const { ministros } = de(partida).gabinete;
    const { lealtad } = ministros.cultura;
    const pedir = (ministerio: 'cultura' | 'energia' | 'justicia', recorte?: true): boolean =>
      decidirConsejo(
        partida,
        { tipo: 'pedir', ministerio, ...(recorte ? { recorte } : {}) },
        crearAzar(1),
      );
    expect(pedir('cultura', true)).toBe(true);
    expect(ministros.cultura.lealtad).toBeLessThan(lealtad);
    // Cuenta entre las dos del mes, y no se pide dos veces al mismo.
    expect(pedir('cultura')).toBe(false);
    expect(pedir('energia')).toBe(true);
    expect(pedir('justicia', true)).toBe(false);
    partida.fecha = '2010-02-01';
    mes(partida, '2010-02-01', seguro(false));
    const propuesta = mesa(partida).propuestas.find((x) => x.ministerio === 'cultura')!;
    expect(propuesta).toMatchObject({ ley: 'aplazarInstalaciones', pedida: true });
    expect(mesa(partida).recortesPedidos).toBeUndefined();
    // Aprobárselo no se lo compensa, y no se puede volver a pedir enseguida.
    const antes = ministros.cultura.lealtad;
    decidirConsejo(partida, { tipo: 'propuesta', id: propuesta.id, via: 'acuerdo' }, crearAzar(1));
    expect(ministros.cultura.lealtad).toBe(antes);
    expect(sePuedePedir(partida, 'ESP', 'cultura', true)).toBe(false);
    expect(sePuedePedir(partida, 'ESP', 'cultura')).toBe(true);
  });
});

describe('las distintas vías', () => {
  it('un acuerdo vale desde hoy: cuesta dinero y el resultado se sabe después', () => {
    const partida = nueva();
    const pais = de(partida);
    const { tesoreria } = pais;
    const { coste } = preverMedida(partida, 'ESP', 'listasEspera', 'acuerdo')!;
    expect(aprobarMedida(partida, 'ESP', 'listasEspera', 'acuerdo', crearAzar(1))).toBe(true);
    expect(coste).toBeGreaterThan(1e8);
    expect(tesoreria - pais.tesoreria).toBeCloseTo(coste, -2);
    expect(pais.leyes).toHaveLength(1);
    // Y se resuelve como las de la IA, con un aviso.
    const [ley] = pais.leyes!;
    sistemaDecisiones([{ ritmo: 'mensual', fecha: ley!.resuelve }], partida, crearAzar(1));
    expect(pais.leyes).toHaveLength(0);
    const hecho = pais.historial!.find((h) => h.id === ley!.id)!;
    expect(hecho.resultado).toBeDefined();
    expect(partida.agenda.some((x) => x.hecho?.id === ley!.id)).toBe(true);
  });

  it('un decreto ley vale desde hoy, y el Parlamento lo confirma', () => {
    const partida = conApoyo(nueva(), true);
    aprobarMedida(partida, 'ESP', 'renovables', 'decretoLey', crearAzar(1));
    const [tramite] = mesa(partida).tramites;
    expect(de(partida).leyes).toHaveLength(1);
    expect(tramite!.vota).toBe('2010-01-31');
    dia(partida, '2010-01-30');
    expect(mesa(partida).tramites).toHaveLength(1);
    dia(partida, '2010-01-31');
    expect(mesa(partida).tramites).toHaveLength(0);
    expect(de(partida).leyes).toHaveLength(1);
    const hecho = de(partida).historial!.at(-1)!;
    expect(hecho.tipo).toBe('decretoConfirmado');
    expect(hecho.votacion!.aFavor).toBeGreaterThan(hecho.votacion!.enContra);
  });

  it('si el Parlamento lo anula, deja de valer y lo gastado no vuelve', () => {
    const partida = conApoyo(nueva(), false);
    aprobarMedida(partida, 'ESP', 'renovables', 'decretoLey', crearAzar(1));
    const { tesoreria, popularidad } = de(partida);
    dia(partida, '2010-01-31');
    expect(de(partida).leyes).toHaveLength(0);
    expect(de(partida).historial!.at(-1)!.tipo).toBe('decretoAnulado');
    expect(de(partida).tesoreria).toBe(tesoreria);
    expect(de(partida).popularidad).toBeLessThan(popularidad);
  });

  it('un proyecto de ley no cambia nada hasta que se vota', () => {
    for (const apoyo of [true, false]) {
      const partida = conApoyo(nueva(), apoyo);
      const { tesoreria } = de(partida);
      aprobarMedida(partida, 'ESP', 'renovables', 'proyecto', crearAzar(1));
      expect(de(partida).tesoreria).toBe(tesoreria);
      expect(de(partida).leyes ?? []).toHaveLength(0);
      dia(partida, mesa(partida).tramites[0]!.vota);
      expect(de(partida).leyes ?? []).toHaveLength(apoyo ? 1 : 0);
      expect(de(partida).historial!.at(-1)!.tipo).toBe(apoyo ? 'renovables' : 'leyRechazada');
    }
  });

  it('una orden ejecutiva hace menos, y los tribunales pueden suspenderla', () => {
    const partida = nueva('USA');
    const orden = preverMedida(partida, 'USA', 'renovables', 'orden')!;
    const ley = preverMedida(partida, 'USA', 'renovables', 'proyecto')!;
    expect(orden.coste).toBeCloseTo(ley.coste * 0.6, -3);
    expect(orden.efectos.bien.servicio).toBeCloseTo(ley.efectos.bien.servicio * 0.6, 5);
    expect(orden.voto).toBeNull();
    expect(orden.suspende).toBeGreaterThan(0.05);
    for (const suspendida of [true, false]) {
      const prueba = nueva('USA');
      aprobarMedida(prueba, 'USA', 'renovables', 'orden', crearAzar(1));
      dia(prueba, '2010-04-01', seguro(suspendida));
      expect(de(prueba).leyes).toHaveLength(suspendida ? 0 : 1);
      // Y cuantas más órdenes, más fácil que las suspendan.
      expect(preverMedida(prueba, 'USA', 'residuos', 'orden')!.suspende).toBeGreaterThan(
        orden.suspende,
      );
    }
  });

  it('abusar de la urgencia quita apoyos, y se olvida con el tiempo', () => {
    const partida = nueva();
    const apoyo = () => preverMedida(partida, 'ESP', 'residuos', 'decretoLey')!.voto!.apoyo;
    const antes = apoyo();
    mesa(partida).urgencias = 4;
    expect(apoyo()).toBeLessThan(antes);
    for (let i = 0; i < 60; i++) mes(partida, '2010-02-01', seguro(false));
    expect(mesa(partida).urgencias).toBe(0);
  });

  it('la IA también lleva sus leyes a votar y a veces pierde', () => {
    const partida = nueva();
    const alemania = de(partida, 'DEU');
    alemania.popularidad = 5;
    alemania.camara!.mayoria = -0.1;
    const pocoAzar: Azar = { ...crearAzar(1), probabilidad: () => false };
    medidaComoIa(partida, 'DEU', 'renovables', '2010-02-01', pocoAzar);
    expect(alemania.historial!.at(-1)!.tipo).toBe('leyRechazada');
    alemania.popularidad = 90;
    medidaComoIa(partida, 'DEU', 'renovables', '2010-02-01', pocoAzar);
    expect(alemania.historial!.at(-1)!.tipo).toBe('renovables');
    // China, por decreto.
    medidaComoIa(partida, 'CHN', 'renovables', '2010-02-01', pocoAzar);
    expect(de(partida, 'CHN').historial!.at(-1)!.votacion).toBeUndefined();
  });
});

describe('las propuestas de los ministros', () => {
  /** Meses hasta que llega la primera. */
  const conPropuesta = (paisId = 'ESP'): Partida => {
    const partida = nueva(paisId);
    const azar = crearAzar(8);
    for (let i = 2; i <= 24 && mesa(partida).propuestas.length === 0; i++) {
      partida.fecha = `${i > 12 ? 2011 : 2010}-${String(((i - 1) % 12) + 1).padStart(2, '0')}-01`;
      mes(partida, partida.fecha, azar);
    }
    expect(mesa(partida).propuestas.length).toBeGreaterThan(0);
    return partida;
  };

  it('llegan de vez en cuando, con un aviso, y son de su ministerio', () => {
    const partida = conPropuesta();
    const [propuesta] = mesa(partida).propuestas;
    expect(LEY[propuesta!.ley].ministerio).toBe(propuesta!.ministerio);
    const aviso = partida.agenda.find((x) => x.hecho?.id === propuesta!.id)!;
    expect(aviso.hecho!.tipo).toBe('propuesta');
    expect(aviso.importante).toBe(false);
  });

  /** Cuántas llegan en diez años (sin responder a ninguna). */
  const enDiezAnios = (preparar: (partida: Partida) => void): number => {
    const partida = nueva();
    // (España empieza 2010 con mucho paro: se parte de un país en calma.)
    de(partida).popularidad = 55;
    de(partida).economia.paro = 0.12;
    preparar(partida);
    const azar = crearAzar(5);
    let total = 0;
    for (let i = 0; i < 120; i++) {
      const fecha = `${2010 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-01`;
      partida.fecha = fecha;
      mes(partida, fecha, azar);
      total += mesa(partida).propuestas.filter((x) => x.fecha === fecha).length;
      expect(mesa(partida).propuestas.length).toBeLessThanOrEqual(config.propuestas.pendientes);
    }
    return total;
  };

  it('son pocas si el país no va muy mal, y más en fácil (petición del jugador)', () => {
    const calma = enDiezAnios(() => {});
    const facil = enDiezAnios((p) => (p.opciones.dificultad = 'facil'));
    // Unas pocas al año, y nunca más de seis.
    expect(calma / 10).toBeGreaterThan(1);
    expect(calma / 10).toBeLessThan(6);
    // En fácil, alrededor de una al mes o más.
    expect(facil / 10).toBeGreaterThan(8);
    expect(facil).toBeGreaterThan(2.5 * calma);
    // Igual en realista que en normal.
    expect(enDiezAnios((p) => (p.opciones.dificultad = 'realista'))).toBe(calma);
  });

  it('si el país va muy mal, los ministros proponen mucho más', () => {
    const calma = enDiezAnios(() => {});
    for (const empeora of [
      (p: Partida) => (de(p).popularidad = 12),
      (p: Partida) => (de(p).economia.paro = 0.3),
      (p: Partida) => (de(p).economia.inflacion = 0.35),
    ]) {
      expect(enDiezAnios(empeora)).toBeGreaterThan(2.5 * calma);
    }
    const partida = nueva();
    de(partida).popularidad = 55;
    expect(vaMuyMal(de(partida))).toBe(false);
    const { serie } = de(partida).economia;
    de(partida).economia.serie = [...Array.from({ length: 12 }, () => serie[0]! * 1.05), serie[0]!];
    expect(vaMuyMal(de(partida))).toBe(true);
  });

  it('aceptarla gana la lealtad del ministro; rechazarla o no responder, la quita', () => {
    const lealtadTras = (hacer: (partida: Partida, id: string) => void): number => {
      const partida = conPropuesta();
      const { id, ministerio } = mesa(partida).propuestas[0]!;
      const ministro = de(partida).gabinete.ministros[ministerio];
      ministro.lealtad = 50;
      hacer(partida, id);
      expect(mesa(partida).propuestas.some((x) => x.id === id)).toBe(false);
      return ministro.lealtad;
    };
    const aceptar = lealtadTras((partida, id) => {
      const { ley } = mesa(partida).propuestas[0]!;
      const [via] = viasDe(de(partida).gabinete, ley);
      expect(decidirConsejo(partida, { tipo: 'propuesta', id, via: via! }, crearAzar(1))).toBe(
        true,
      );
    });
    const rechazar = lealtadTras((partida, id) => {
      expect(decidirConsejo(partida, { tipo: 'propuesta', id, via: null }, crearAzar(1))).toBe(
        true,
      );
      expect(de(partida).leyes ?? []).toHaveLength(0);
    });
    const callar = lealtadTras((partida) => mes(partida, '2011-06-01', seguro(false)));
    expect(aceptar).toBeGreaterThan(50);
    expect(rechazar).toBeLessThan(callar);
    expect(callar).toBeLessThan(50);
  });

  it('se puede pedir una a un ministro: llega el mes siguiente, y rechazarla sienta peor', () => {
    const partida = nueva();
    expect(sePuedePedir(partida, 'ESP', 'cultura')).toBe(true);
    decidirConsejo(partida, { tipo: 'pedir', ministerio: 'cultura' }, crearAzar(1));
    expect(sePuedePedir(partida, 'ESP', 'cultura')).toBe(false);
    decidirConsejo(partida, { tipo: 'pedir', ministerio: 'justicia' }, crearAzar(1));
    // Dos al mes, como mucho.
    expect(decidirConsejo(partida, { tipo: 'pedir', ministerio: 'energia' }, crearAzar(1))).toBe(
      false,
    );
    mes(partida, '2010-02-01', { ...crearAzar(1), probabilidad: () => false });
    const pedida = mesa(partida).propuestas.find((x) => x.ministerio === 'cultura')!;
    expect(pedida.pedida).toBe(true);
    const ministro = de(partida).gabinete.ministros.cultura;
    ministro.lealtad = 50;
    decidirConsejo(partida, { tipo: 'propuesta', id: pedida.id, via: null }, crearAzar(1));
    expect(ministro.lealtad).toBe(50 + 2 * config.lealtad.rechazar);
    // Y no vuelve a traer lo mismo enseguida.
    expect(medidasPosibles(partida, 'ESP', 'cultura')).not.toContain(pedida.ley);
  });
});

describe('dos ministros que no se entienden', () => {
  const conChoque = (): Partida => {
    const partida = nueva();
    mesa(partida).choques = [
      { id: 'x1', tema: 'agua', a: 'agricultura', b: 'medioambiente', fecha: '2010-01-01', caduca: '2010-03-01' }, // prettier-ignore
    ];
    for (const m of ['agricultura', 'medioambiente'] as const) {
      de(partida).gabinete.ministros[m].lealtad = 50;
    }
    return partida;
  };
  const como = (partida: Partida) => {
    const { ministros } = de(partida).gabinete;
    const { calidad } = de(partida).presupuesto.servicios!;
    return [ministros.agricultura.lealtad, ministros.medioambiente.lealtad, calidad.agricultura, calidad.medioambiente] as const; // prettier-ignore
  };

  it('apoyar a uno pierde al otro, y se nota en los dos ministerios', () => {
    const partida = conChoque();
    const antes = como(partida);
    decidirConsejo(partida, { tipo: 'choque', id: 'x1', lado: 'b' }, crearAzar(1));
    const despues = como(partida);
    expect(despues[0]).toBeLessThan(antes[0]);
    expect(despues[1]).toBeGreaterThan(antes[1]);
    expect(despues[2]).toBeLessThan(antes[2]);
    expect(despues[3]).toBeGreaterThan(antes[3]);
    // Pierde más el que pierde de lo que gana el otro.
    expect(antes[0] - despues[0]).toBeGreaterThan(despues[1] - antes[1]);
    expect(mesa(partida).choques).toHaveLength(0);
    expect(de(partida).historial!.at(-1)).toMatchObject({ tipo: 'choqueResuelto', como: 'apoyo' });
  });

  it('mediar puede salir bien o mal, y sale mejor en un Gobierno unido', () => {
    for (const bien of [true, false]) {
      const partida = conChoque();
      decidirConsejo(partida, { tipo: 'choque', id: 'x1', lado: 'mediar' }, seguro(bien));
      const [a, b] = como(partida);
      expect(a > 50 && b > 50).toBe(bien);
      expect(de(partida).historial!.at(-1)!.como).toBe(bien ? 'acuerdo' : 'roto');
    }
    const { gabinete } = de(nueva());
    const poner = (lealtad: number): number => {
      for (const m of MINISTERIOS) gabinete.ministros[m].lealtad = lealtad;
      return probabilidadDeMediar(gabinete);
    };
    expect(poner(90)).toBeGreaterThan(poner(20) + 0.2);
  });

  it('si no se decide nada, los dos quedan descontentos', () => {
    const partida = conChoque();
    mes(partida, '2010-03-01', seguro(false));
    const [a, b] = como(partida);
    expect(a).toBeLessThan(50);
    expect(b).toBeLessThan(50);
    expect(mesa(partida).choques).toHaveLength(0);
  });
});

describe('en el motor', () => {
  it('la orden se aplica al momento y vuelve el Gobierno', () => {
    const motor = crearMotor({ sistemas: [sistemaMedidas] });
    const partida = nueva();
    mesa(partida).propuestas = [
      { id: 'p1', ministerio: 'sanidad', ley: 'listasEspera', fecha: '2010-01-01', caduca: '2010-03-01' }, // prettier-ignore
    ];
    motor.atender({ tipo: 'empezar', partida });
    const mensajes = motor.atender({
      tipo: 'gobierno',
      accion: { tipo: 'propuesta', id: 'p1', via: 'acuerdo' },
    });
    expect(mensajes.map((m) => m.tipo)).toEqual(['gobierno', 'noticias']);
    const [gobierno] = mensajes;
    if (gobierno?.tipo !== 'gobierno') throw new Error('falta el Gobierno');
    expect(gobierno.propio.leyes).toHaveLength(1);
    expect(gobierno.propio.gabinete!.mesa!.propuestas).toHaveLength(0);
    // Lo que no se puede, no devuelve nada.
    expect(
      motor.atender({ tipo: 'gobierno', accion: { tipo: 'choque', id: 'nada', lado: 'a' } }),
    ).toEqual([]);
  });
});
