/** Los acuerdos migratorios con otros países: qué traen, cuándo se pueden pedir y su firma (f35-t4). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import {
  acuerdosPosibles,
  parteQueViene,
  trabajadoresQueEnviaria,
} from '../src/sim/acuerdos-migratorios';
import { crearAzar, type Azar } from '../src/sim/azar';
import { fechasPasadas, fechasSenaladas } from '../src/sim/fechas-senaladas';
import { celebrarFirma, firmasDe } from '../src/sim/firmas';
import { entradasCon, mundoMigratorio, puestosDeFuera } from '../src/sim/migracion';
import { impedimentoPeticion, preverPropuesta } from '../src/sim/negociacion';
import { crearPartida, type Partida } from '../src/sim/partida';
import { idDelLider, personajeDe } from '../src/sim/personajes';
import { comprobar, metaDe, sePuedePrometer, valorDe, type Promesa } from '../src/sim/promesas';
import { huir } from '../src/sim/refugiados';
import { decidirReunion, ponerAlDia } from '../src/sim/reuniones';
import { entradasDe } from '../src/ui/entradas-agenda';
import { reunirYa } from './ayudas/reunir';

const leer = <T>(ruta: string): T => JSON.parse(readFileSync(ruta, 'utf8')) as T;
const { paises } = leer<ConjuntoPaises>('public/data/paises-2010.json');
const gobiernos = leer<{ paises: Parameters<typeof crearPartida>[2] }>(
  'public/data/gobiernos-2010.json',
).paises;
const original = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: false, semilla: 7 },
  paises,
  gobiernos,
);
const nueva = (): Partida => structuredClone(original);
const siempre: Azar = { ...crearAzar(1), siguiente: () => 0, probabilidad: () => true };
const lider = (partida: Partida, pais: string) => personajeDe(partida, idDelLider(pais))!;
const entran = (partida: Partida) => entradasCon(partida.paises.ESP!, mundoMigratorio(partida));

/** Acuerda algo en una reunión y llega el día de la firma. */
function acordar(partida: Partida, pais: string, pide: 'frenarSalidas' | 'trabajadores'): void {
  reunirYa(partida, idDelLider(pais), siempre);
  decidirReunion(partida, { tipo: 'sentarse' }, siempre);
  expect(
    decidirReunion(partida, { tipo: 'proponer', propuesta: { pide, dinero: 0 } }, siempre),
  ).toBe(true);
  const firma = firmasDe(partida)[0]!;
  partida.fecha = firma.dia;
  celebrarFirma(partida, firma.id, siempre);
  ponerAlDia(partida);
}

describe('los acuerdos migratorios', () => {
  it('solo se piden a los países de los que viene gente y donde sirven de algo', () => {
    const partida = nueva();
    const impide = (pais: string, pide: 'frenarSalidas' | 'trabajadores') =>
      impedimentoPeticion(partida, lider(partida, pais), pide);
    expect(impide('MAR', 'frenarSalidas')).toBeNull();
    expect(impide('MAR', 'trabajadores')).toBeNull();
    expect(impide('JPN', 'frenarSalidas')).toBe('procedencia');
    expect(impide('USA', 'trabajadores')).toBe('trabajadores');
    // (Entre los países de la Unión Europea se entra sin permiso ni visado.)
    expect(partida.paises.ESP!.migracion!.base.origenes!.map(([id]) => id)).toContain('ROU');
    expect(impide('ROU', 'frenarSalidas')).toBe('procedencia');
    expect(impide('ROU', 'trabajadores')).toBe('trabajadores');
    const posibles = acuerdosPosibles(partida);
    expect(posibles.map(({ pais }) => pais)).toContain('MAR');
    expect(posibles.map(({ pais }) => pais)).not.toContain('ROU');
    expect(posibles.every((x) => x.frena > 0 || x.trabajadores > 0)).toBe(true);
  });

  it('se firman otro día; desde entonces entran menos personas sin permiso', () => {
    const partida = nueva();
    const antes = entran(partida);
    const previsto = preverPropuesta(partida, lider(partida, 'MAR'), {
      pide: 'frenarSalidas',
      dinero: 0,
    }).mientras.irregulares!;
    expect(previsto).toBeCloseTo(0.7 * parteQueViene(partida, 'MAR'), 5);
    acordar(partida, 'MAR', 'frenarSalidas');
    expect(partida.paises.ESP!.reuniones!.irregulares).toBeCloseTo(previsto, 5);
    expect(entran(partida).irregular).toBeLessThan(antes.irregular * (1 - 0.7 * previsto));
    const [hecho] = partida.paises.ESP!.historial!;
    expect(hecho).toMatchObject({ tipo: 'firmaMigratoria', reunion: { pide: 'frenarSalidas' } });
    expect(fechasPasadas(partida, 6)).toContain(hecho);
    expect(fechasSenaladas(partida)).toContainEqual(
      expect.objectContaining({ clase: 'finAcuerdo' }),
    );
    expect(entradasDe(partida).some(({ hecho: h }) => h?.id === hecho!.id)).toBe(true);
    // Al acabarse, vuelve a lo de antes.
    partida.paises.ESP!.reuniones!.acuerdos = [];
    ponerAlDia(partida);
    expect(partida.paises.ESP!.reuniones!.irregulares).toBeUndefined();
  });

  it('llegan trabajadores con contrato, hasta los empleos que hay', () => {
    const partida = nueva();
    const antes = entran(partida);
    const envia = trabajadoresQueEnviaria(partida, 'MAR');
    acordar(partida, 'MAR', 'trabajadores');
    expect(entran(partida).trabajo - antes.trabajo).toBeGreaterThan(0.9 * envia);
    const estado = partida.paises.ESP!;
    estado.reuniones!.trabajadores = 1e7;
    expect(entran(partida).trabajo).toBeLessThanOrEqual(
      Math.ceil(puestosDeFuera(estado, mundoMigratorio(partida))),
    );
    // Con mucho paro no hay empleos para más, y no se puede pedir.
    const enCrisis = nueva();
    enCrisis.paises.ESP!.economia!.paro += 0.15;
    expect(trabajadoresQueEnviaria(enCrisis, 'MAR')).toBe(0);
  });

  it('si hay una huida, el país con el que se ha acordado retiene a parte', () => {
    const llegan = (conAcuerdo: boolean): number => {
      const partida = nueva();
      if (conAcuerdo) acordar(partida, 'MAR', 'frenarSalidas');
      const hecho = huir(partida, 'MAR', 'terremoto', 160_000, siempre)!;
      return hecho.refugiados!.llegan!.find(({ pais }) => pais === 'ESP')!.personas;
    };
    expect(llegan(true)).toBeLessThan(0.65 * llegan(false));
  });

  it('prometer más visados convence, y hay que aprobar una ley para cumplirlo', () => {
    const partida = nueva();
    const con = idDelLider('MAR');
    const promesa = { tipo: 'visados' } as const;
    expect(sePuedePrometer(partida, con, promesa)).toBe(true);
    expect(sePuedePrometer(partida, idDelLider('USA'), promesa)).toBe(false);
    const probabilidad = (mas = {}) =>
      preverPropuesta(partida, lider(partida, 'MAR'), {
        pide: 'frenarSalidas',
        dinero: 0,
        ...mas,
      }).probabilidad;
    expect(probabilidad({ promesa })).toBeGreaterThan(probabilidad() + 0.1);
    const antes = valorDe(partida, promesa, con);
    const pendiente = {
      ...promesa,
      id: 'p',
      con,
      desde: '2010-01-01',
      hasta: '2011-01-01',
      de: antes,
      meta: metaDe(partida, promesa, antes),
    } as unknown as Promesa;
    expect(comprobar(partida, pendiente, '2010-06-01')).toBe('sigue');
    expect(comprobar(partida, pendiente, '2011-01-01')).toBe('rota');
    partida.paises.ESP!.migracion!.politica.entradas *= 1.1;
    expect(comprobar(partida, pendiente, '2010-06-01')).toBe('cumplida');
  });
});
