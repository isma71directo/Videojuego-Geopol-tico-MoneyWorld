/** Los refugiados: quién huye, a dónde va, lo que se decide y lo que pasa después (tarea f35-t4). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { Acontecimiento } from '../src/sim/acontecimientos';
import { crearAzar, type Azar } from '../src/sim/azar';
import config from '../src/sim/config/refugiados.json';
import { habitantes } from '../src/sim/demografia';
import { crearMotor } from '../src/sim/motor';
import { mesDeMigracion, mundoMigratorio } from '../src/sim/migracion';
import { crearPartida, type Partida } from '../src/sim/partida';
import { idDelLider, opinionDe, personajeDe } from '../src/sim/personajes';
import { sistemaPoblacion } from '../src/sim/poblacion';
import {
  aDondeVan,
  conMigracionYDatos,
  costeDeAcoger,
  cuantosHuyen,
  huidasDelMes,
  huir,
  mesDeRefugiados,
  OPCIONES_REFUGIADOS,
  preverLaLey,
  preverLlegada,
  refugiadosEn,
  vecinosDe,
  type OpcionRefugiados,
} from '../src/sim/refugiados';
import { cerrarEmergencia, estaAbierta, responder } from '../src/sim/respuestas';

const leer = <T>(ruta: string): T => JSON.parse(readFileSync(ruta, 'utf8')) as T;
const { paises } = leer<ConjuntoPaises>('public/data/paises-2010.json');
const gobiernos = leer<{ paises: Parameters<typeof crearPartida>[2] }>(
  'public/data/gobiernos-2010.json',
).paises;
const originales = new Map<string, Partida>();
const nueva = (paisId = 'ESP'): Partida => {
  if (!originales.has(paisId)) {
    originales.set(
      paisId,
      crearPartida(
        { paisId, dificultad: 'normal', eventosHistoricos: false, semilla: 7, finPorQuiebra: true },
        paises,
        gobiernos,
      ),
    );
  }
  return structuredClone(originales.get(paisId)!);
};
const de = (partida: Partida, id = partida.jugador.paisId) => {
  const estado = partida.paises[id];
  if (!conMigracionYDatos(estado)) throw new Error(id);
  return estado;
};
const siempre: Azar = { ...crearAzar(1), siguiente: () => 0.5, probabilidad: () => true };
const nunca: Azar = { ...crearAzar(1), siguiente: () => 0.5, probabilidad: () => false };
const enElMundo = (partida: Partida): number =>
  Object.values(partida.paises).reduce(
    (n, { demografia }) => n + (demografia ? habitantes(demografia) : 0),
    0,
  );

/** Marruecos sufre un terremoto y muchos llegan a España. */
function llegada(partida: Partida, personas = 160_000): Acontecimiento {
  huir(partida, 'MAR', 'terremoto', personas, siempre);
  return de(partida).historial?.find(({ tipo }) => tipo === 'llegadaRefugiados') as Acontecimiento;
}
const decidir = (
  partida: Partida,
  hecho: Acontecimiento,
  opcion: OpcionRefugiados,
  cupo?: number,
) => responder(partida, 'ESP', hecho.id, { opcion, ...(cupo ? { cupo } : {}) }, siempre);

describe('quién huye y a dónde', () => {
  it('huyen más de un país pobre y poco seguro, y con lo más grave', () => {
    const partida = nueva();
    const parte = (id: string, intensidad = 4): number =>
      cuantosHuyen(de(partida, id), 'crisisAlimentaria', intensidad) /
      habitantes(de(partida, id).demografia);
    expect(parte('HTI')).toBeGreaterThan(5 * parte('FRA'));
    expect(parte('HTI', 5)).toBeGreaterThan(1.8 * parte('HTI'));
    // En un país pequeño y rico no llega a contarse.
    expect(cuantosHuyen(de(partida, 'LUX'), 'inundacion', 4)).toBe(0);
  });

  it('van sobre todo a los países vecinos y a donde ya viven compatriotas suyos', () => {
    const partida = nueva();
    const van = (id: string) => aDondeVan(partida, id, 100_000).map(({ pais }) => pais);
    expect(vecinosDe('SYR')).toContain('TUR');
    expect(van('SYR').slice(0, 5)).toContain('TUR');
    expect(van('HTI')).toEqual(expect.arrayContaining(['DOM', 'USA']));
    expect(van('MAR')).toEqual(expect.arrayContaining(['ESP', 'FRA']));
    expect(van('SYR')).not.toContain('SYR');
    // Ninguno recibe de golpe más de lo que cabe.
    for (const { pais, personas } of aDondeVan(partida, 'SYR', 5e6)) {
      expect(personas).toBeLessThanOrEqual(
        config.reparto.maximo * habitantes(de(partida, pais).demografia) + 1,
      );
    }
  });

  it('nadie aparece ni desaparece: los que salen de un país están en otros', () => {
    const partida = nueva('JPN');
    const antes = enElMundo(partida);
    const hecho = huir(partida, 'SYR', 'violencia', 200_000, siempre)!;
    expect(hecho.refugiados!.personas).toBeGreaterThan(100_000);
    expect(Math.abs(enElMundo(partida) - antes)).toBeLessThan(50);
    expect(hecho.refugiados!.llegan!.reduce((n, { personas }) => n + personas, 0)).toBe(
      hecho.refugiados!.personas,
    );
  });

  it('cada mes huyen de lo grave que haya pasado, no de lo leve', () => {
    const partida = nueva('JPN');
    const pasa = (intensidad: number): number => {
      const copia = structuredClone(partida);
      copia.fecha = '2010-02-01';
      de(copia, 'HTI').historial = [
        {
          id: 'x',
          tipo: 'terremoto',
          pais: 'HTI',
          fecha: '2010-01-12',
          intensidad,
        } as Acontecimiento,
      ];
      huidasDelMes(copia, '2010-01-01', nunca);
      return de(copia, 'HTI').historial!.filter(({ tipo }) => tipo === 'huidaRefugiados').length;
    };
    expect(pasa(5)).toBe(1);
    expect(pasa(2)).toBe(0);
  });
});

describe('lo que se decide ante una llegada', () => {
  it('se avisa sin parar la partida y hay unos días para responder', () => {
    const partida = nueva();
    const motor = crearMotor({ sistemas: [] });
    const hecho = llegada(partida);
    expect(estaAbierta(hecho)).toBe(true);
    motor.atender({ tipo: 'empezar', partida });
    motor.atender({ tipo: 'velocidad', velocidad: 3 });
    const mensajes = Array.from({ length: 8 }, () => motor.avanzar(250)).flat();
    expect(mensajes).toContainEqual(expect.objectContaining({ tipo: 'suceso', pausado: false }));
    expect(motor.velocidad).toBe(3);
  });

  it('las pocas personas no preguntan, ni otra vez a los pocos meses: decide la ley', () => {
    const partida = nueva();
    const antes = habitantes(de(partida).demografia);
    expect(llegada(partida, 4000)).toBeUndefined();
    expect(habitantes(de(partida).demografia)).toBeGreaterThan(antes);
    expect(llegada(partida)).toBeDefined();
    partida.fecha = '2010-04-01';
    huir(partida, 'MAR', 'terremoto', 160_000, siempre);
    const cuantas = () =>
      de(partida).historial!.filter(({ tipo }) => tipo === 'llegadaRefugiados').length;
    expect(cuantas()).toBe(1);
    partida.fecha = '2010-11-01';
    huir(partida, 'MAR', 'terremoto', 160_000, siempre);
    expect(cuantas()).toBe(2);
  });

  it('se cumple lo previsto en cada opción', () => {
    for (const opcion of OPCIONES_REFUGIADOS) {
      const partida = nueva();
      const hecho = llegada(partida);
      const previsto = preverLlegada(partida, hecho, opcion)!;
      const { popularidad, tesoreria, migracion } = structuredClone(de(partida));
      expect(decidir(partida, hecho, opcion), opcion).toBe(true);
      const ahora = de(partida);
      expect(refugiadosEn(ahora), opcion).toBe(previsto.entran);
      expect(ahora.migracion.irregulares - migracion.irregulares).toBe(previsto.sinPermiso);
      expect(ahora.popularidad - popularidad).toBeCloseTo(previsto.popularidad, 5);
      expect(ahora.migracion.convivencia - migracion.convivencia).toBeCloseTo(
        previsto.convivencia,
        1,
      );
      // (La acogida se paga mes a mes; lo demás, en el momento.)
      expect(tesoreria - ahora.tesoreria).toBeCloseTo(previsto.entran ? 0 : previsto.coste, 0);
      expect(estaAbierta(hecho)).toBe(false);
      expect(decidir(partida, hecho, opcion)).toBe(false);
    }
  });

  it('ninguna opción es gratis y todas tienen algo a favor', () => {
    const partida = nueva();
    const hecho = llegada(partida);
    const p = Object.fromEntries(
      OPCIONES_REFUGIADOS.map((o) => [o, preverLlegada(partida, hecho, o)!]),
    ) as Record<OpcionRefugiados, NonNullable<ReturnType<typeof preverLlegada>>>;
    for (const opcion of OPCIONES_REFUGIADOS) expect(p[opcion].coste).toBeGreaterThan(0);
    // Acoger: trabajadores y mejor opinión fuera, pero cuesta más y tensa la convivencia.
    expect(p.acoger.trabajadores).toBeGreaterThan(10_000);
    expect(p.acoger.opinion).toBeGreaterThan(0);
    expect(p.acoger.convivencia).toBeLessThan(p.fijarCupo.convivencia);
    expect(p.acoger.coste).toBeGreaterThan(p.fijarCupo.coste);
    // Cerrar: cuesta poco, pero entran sin permiso y los demás países lo recuerdan.
    expect(p.cerrarFrontera.sinPermiso).toBeGreaterThan(p.fijarCupo.sinPermiso);
    expect(p.cerrarFrontera.opinion).toBeLessThan(0);
    // Pagar: puede que no acepte.
    expect(p.pagarVecino.acepta).toBeGreaterThan(0);
    expect(p.pagarVecino.acepta).toBeLessThan(1);
    // (Y no se paga a un país del que huye gente.)
    de(partida, p.pagarVecino.vecino!).presupuesto.servicios!.calidad.interior = 10;
    expect(preverLlegada(partida, hecho, 'pagarVecino')?.vecino).not.toBe(p.pagarVecino.vecino);
  });

  it('el cupo se elige entre unos límites', () => {
    const partida = nueva();
    const hecho = llegada(partida);
    const con = (cupo: number) => preverLlegada(partida, hecho, 'fijarCupo', cupo)!.entran;
    const { personas } = hecho.refugiados!;
    expect(con(0.3)).toBe(Math.round(0.3 * personas));
    expect(con(7)).toBe(Math.round(config.cupo.maximo * personas));
    expect(con(-1)).toBe(Math.round(config.cupo.minimo * personas));
    expect(con(Number.NaN)).toBe(Math.round(config.cupo.normal * personas));
    decidir(partida, hecho, 'fijarCupo', 0.2);
    expect(hecho.refugiados).toMatchObject({ cupo: 0.2, entran: Math.round(0.2 * personas) });
  });

  it('el país al que se paga recibe el dinero y a las personas; si se niega, se aplica la ley', () => {
    const si = nueva();
    const hecho = llegada(si);
    const { vecino, coste, otros } = preverLlegada(si, hecho, 'pagarVecino')!;
    const antes = structuredClone(de(si, vecino));
    decidir(si, hecho, 'pagarVecino');
    expect(de(si, vecino).tesoreria - antes.tesoreria).toBeCloseTo(coste, 0);
    expect(refugiadosEn(de(si, vecino)) - refugiadosEn(antes)).toBe(otros);
    const no = nueva();
    const suyo = llegada(no);
    const { tesoreria, migracion } = structuredClone(de(no));
    responder(no, 'ESP', suyo.id, { opcion: 'pagarVecino' }, nunca);
    expect(suyo.emergencia).toMatchObject({ falla: true, cerrada: true });
    expect(de(no).tesoreria).toBe(tesoreria);
    expect(refugiadosEn(de(no))).toBe(preverLaLey({ migracion }, suyo.refugiados!.personas).entran);
  });

  it('sin decidir a tiempo, se aplica la ley de migración', () => {
    const partida = nueva();
    const hecho = llegada(partida);
    const { popularidad, migracion } = structuredClone(de(partida));
    const ley = preverLaLey({ migracion }, hecho.refugiados!.personas);
    cerrarEmergencia(partida, hecho, siempre);
    expect(hecho.refugiados).toMatchObject({ entran: ley.entran, sinPermiso: ley.sinPermiso });
    expect(hecho.emergencia!.opcion).toBeUndefined();
    expect(de(partida).popularidad).toBe(popularidad);
    // Con una ley que acepta más asilo, se quedan más con permiso.
    const abierta = { ...migracion, politica: { ...migracion.politica, asilo: 0.9 } };
    expect(preverLaLey({ migracion: abierta }, 1000).entran).toBe(900);
  });

  it('los líderes de los países que reciben a los demás recuerdan lo que se hizo', () => {
    const opinionTras = (opcion: OpcionRefugiados): number => {
      const partida = nueva();
      const hecho = llegada(partida);
      const lider = personajeDe(partida, idDelLider(hecho.refugiados!.otros![0]!))!;
      const antes = opinionDe(partida, lider);
      decidir(partida, hecho, opcion);
      return opinionDe(partida, lider) - antes;
    };
    expect(opinionTras('acoger')).toBeCloseTo(config.opinion.acoger, 5);
    expect(opinionTras('cerrarFrontera')).toBeCloseTo(config.opinion.cerrar, 5);
  });
});

describe('después de llegar', () => {
  it('la acogida cuesta cada vez menos, encuentran trabajo y parte vuelve a su país', () => {
    const partida = nueva();
    const hecho = llegada(partida);
    decidir(partida, hecho, 'acoger');
    const estado = de(partida);
    const coste = costeDeAcoger(estado);
    const personas = refugiadosEn(estado);
    let vuelven = 0;
    const crece = mesDeRefugiados(estado, (_, n) => (vuelven += n));
    expect(crece).toBeGreaterThan(0);
    for (let i = 0; i < 23; i++) mesDeRefugiados(estado, (_, n) => (vuelven += n));
    expect(costeDeAcoger(estado)).toBeLessThan(0.4 * coste);
    expect(estado.migracion.refugiados![0]!.trabajan).toBeCloseTo(config.acogida.trabajan, 2);
    expect(vuelven).toBe(personas - refugiadosEn(estado));
    expect(vuelven).toBeGreaterThan(0.2 * personas);
    for (let i = 0; i < 12; i++) mesDeRefugiados(estado);
    expect(estado.migracion.refugiados).toBeUndefined();
    expect(costeDeAcoger(estado)).toBe(0);
  });

  it('con más dinero para la integración se quejan menos y trabajan más', () => {
    const con = (integracion: number) => {
      const partida = nueva();
      de(partida).migracion.politica.integracion = integracion;
      return preverLlegada(partida, llegada(partida), 'acoger')!;
    };
    expect(con(3).trabajadores).toBeGreaterThan(con(0).trabajadores);
    expect(con(3).convivencia).toBeGreaterThan(con(0).convivencia);
    expect(con(3).coste).toBeGreaterThan(con(0).coste);
  });

  it('el gasto entra en el presupuesto y los que vuelven aparecen en su país', () => {
    const partida = nueva();
    const sin = structuredClone(de(partida));
    decidir(partida, llegada(partida), 'acoger');
    const mundo = mundoMigratorio(partida);
    const con = de(partida);
    const gasto = (estado: typeof con): number => {
      mesDeMigracion(estado, mundo, costeDeAcoger(estado));
      return estado.presupuesto.transversales.migracion ?? 0;
    };
    expect(gasto(con) - gasto(sin)).toBeGreaterThan(0.8 * costeDeAcoger(con));
    const marroquies = habitantes(de(partida, 'MAR').demografia);
    const otra = structuredClone(partida);
    delete de(otra).migracion.refugiados;
    const mes = [{ ritmo: 'mensual', fecha: partida.fecha }] as never;
    sistemaPoblacion(mes, partida, nunca);
    sistemaPoblacion(mes, otra, nunca);
    expect(marroquies).toBeGreaterThan(0);
    expect(habitantes(de(partida, 'MAR').demografia)).toBeGreaterThan(
      habitantes(de(otra, 'MAR').demografia),
    );
  });
});
