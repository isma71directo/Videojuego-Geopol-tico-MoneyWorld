/** Los contratos entre países para vender un producto (Fase 57): el motor. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar, type Azar } from '../src/sim/azar';
import {
  BIENES,
  esMineral,
  loQueHay,
  loQueHayDe,
  loQueSePreve,
  precioDeHoy,
  ramaDe,
} from '../src/sim/bienes';
import { conCombustibles } from '../src/sim/combustibles';
import { conComercio, sociosDe, type ConComercio } from '../src/sim/comercio';
import config from '../src/sim/config/contratos.json';
import {
  comprometido,
  famaDe,
  frenteAHoy,
  mesDeContratos,
  type Contrato,
  type OfertaDeContrato,
} from '../src/sim/contratos';
import {
  conQuienContratar,
  decidirContratos,
  loQueCuestaRomper,
  preverContrato,
  queContratar,
  sistemaContratos,
  type PideContrato,
} from '../src/sim/decidir-contratos';
import { sumarDias, sumarMeses } from '../src/sim/efectos';
import { fechasSenaladas } from '../src/sim/fechas-senaladas';
import { decidirIndustria } from '../src/sim/decidir-industria';
import { decidirGobierno } from '../src/sim/gobierno';
import { archivoDe, aTexto, deTexto } from '../src/sim/guardado';
import { mejorRegion } from '../src/sim/industria';
import { crearPartida, type Partida } from '../src/sim/partida';
import { idDelLider, opinionDe, personajeDe } from '../src/sim/personajes';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
const deEsp = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 5757 },
  conjunto.paises,
  gobiernos,
);
const nueva = (): Partida => structuredClone(deEsp);
const de = (partida: Partida, id = 'ESP'): ConComercio => partida.paises[id] as ConComercio;
const quieto = (dado = 0.5): Azar => ({
  ...crearAzar(1),
  siguiente: () => dado,
  probabilidad: () => false,
  normal: (media = 0) => media,
});
/** Pasa un día tras otro, y cada mes lo que toca. */
const pasar = (partida: Partida, meses: number, azar: Azar = quieto()): void => {
  const fin = sumarMeses(partida.fecha, meses);
  while (partida.fecha < fin) {
    partida.fecha = sumarDias(partida.fecha, 1);
    const { fecha } = partida;
    sistemaContratos([{ ritmo: 'diario', fecha } as never], partida, azar);
    if (fecha.endsWith('-01')) {
      sistemaContratos([{ ritmo: 'mensual', fecha } as never], partida, azar);
    }
  }
};
const coches = (partida: Partida, cambios: Partial<PideContrato> = {}): PideContrato => ({
  con: 'FRA',
  bien: 'coches',
  papel: 'vende',
  cantidad: 300_000,
  precio: precioDeHoy(partida, 'coches'),
  anios: 3,
  ...cambios,
});
/** Un contrato que ya está en vigor. */
const enVigor = (partida: Partida, cambios: Partial<Contrato> = {}): Contrato => {
  const c: Contrato = {
    id: 'prueba',
    bien: 'coches',
    vende: 'ESP',
    compra: 'FRA',
    cantidad: 300_000,
    precio: precioDeHoy(partida, 'coches'),
    firma: sumarMeses(partida.fecha, -1),
    hasta: sumarMeses(partida.fecha, 36),
    ...cambios,
  };
  partida.contratos = [...(partida.contratos ?? []), c];
  return c;
};
const hechos = (partida: Partida, id = 'ESP'): string[] =>
  (partida.paises[id]!.historial ?? []).map(({ tipo }) => tipo);

describe('Lo que se puede vender', () => {
  it('cada país hace, gasta y le sobra lo suyo', () => {
    const partida = nueva();
    const todo = loQueHayDe(partida, 'ESP');
    expect([...todo.keys()]).toEqual([...BIENES]);
    for (const [bien, { hace, gasta, sobra, compra, guarda }] of todo) {
      for (const n of [hace, gasta, sobra, compra, guarda]) {
        expect(Number.isFinite(n) && n >= 0, bien).toBe(true);
      }
      expect(sobra, bien).toBeLessThanOrEqual(hace + 1e-6);
      expect(compra, bien).toBeLessThanOrEqual(gasta + 1e-6);
    }
    expect(todo.get('coches')!.sobra).toBeGreaterThan(5e5);
    expect(todo.get('petroleo')!.compra).toBeGreaterThan(3e8);
    expect(loQueHay(partida, 'SAU', 'petroleo').sobra).toBeGreaterThan(1.5e9);
  });

  it('no se puede vender más de lo que se tiene, se produce y se prevé producir', () => {
    const partida = nueva();
    const p = preverContrato(partida, 'ESP', coches(partida));
    const { hace, guarda } = p.vendedor;
    expect(p.maximo).toBeLessThanOrEqual(hace + p.preve + guarda);
    const mucho = coches(partida, { cantidad: p.maximo * 1.01 });
    expect(preverContrato(partida, 'ESP', mucho).no).toBe('imposible');
    expect(decidirContratos(partida, 'ESP', { propone: mucho })).toBeNull();
    // Lo que ya está vendido no se puede volver a vender.
    enVigor(partida, { compra: 'DEU', cantidad: 0.9 * hace });
    expect(comprometido(partida, 'ESP', 'coches', 'vende')).toBeCloseTo(0.9 * hace);
    const despues = preverContrato(partida, 'ESP', coches(partida));
    expect(despues.maximo).toBeLessThan(0.2 * hace + despues.preve);
    expect(despues.libre).toBe(0);
  });

  it('un plan industrial en marcha cuenta como lo que se prevé producir', () => {
    const partida = nueva();
    expect(loQueSePreve(partida, 'ESP', 'aviones', 5)).toBe(0);
    const region = mejorRegion(partida.paises.ESP as never, 'crea', 'aeroespacial');
    const plan = { rama: 'aeroespacial', clase: 'crea', region, tamano: 'grande' } as const;
    decidirIndustria(partida, 'ESP', { plan }, quieto());
    expect(loQueSePreve(partida, 'ESP', 'aviones', 5)).toBeGreaterThan(0);
  });

  it('quien no hace un producto no lo puede vender', () => {
    const partida = nueva();
    const p = preverContrato(
      partida,
      'ESP',
      coches(partida, { bien: 'oro', precio: precioDeHoy(partida, 'oro'), cantidad: 1e6 }),
    );
    expect(['noTiene', 'imposible']).toContain(p.no);
  });

  it('el gas solo llega por tubería o en barco', () => {
    const partida = nueva();
    const gas = (con: string): PideContrato => ({
      con,
      bien: 'gas',
      papel: 'compra',
      cantidad: 1e6,
      precio: precioDeHoy(partida, 'gas'),
      anios: 5,
    });
    expect(preverContrato(partida, 'ESP', gas('DZA')).no).toBeNull();
    expect(preverContrato(partida, 'ESP', gas('BOL')).no).toBe('sinPaso');
  });
});

describe('Lo que contesta el otro país', () => {
  it('le importan el precio, lo que necesita, la distancia, la opinión y la fama', () => {
    const partida = nueva();
    const con = (cambios: Partial<PideContrato>): number =>
      preverContrato(partida, 'ESP', coches(partida, cambios)).interes;
    const hoy = precioDeHoy(partida, 'coches');
    expect(con({ precio: 0.9 * hoy })).toBeGreaterThan(con({}) + 10);
    expect(con({ precio: 1.15 * hoy })).toBeLessThan(con({}) - 15);
    expect(con({ con: 'AUS' })).toBeLessThan(con({}));
    expect(con({ anios: 10 })).toBeLessThan(con({ anios: 3 }));
    const antes = con({});
    de(partida).comercio.fama = 0.5;
    expect(con({})).toBeLessThan(antes - 15);
    // Al comprar, al revés: quiere cobrar más.
    const compra = (precio: number): number =>
      preverContrato(partida, 'ESP', coches(partida, { con: 'DEU', papel: 'compra', precio }))
        .interes;
    expect(compra(1.1 * hoy)).toBeGreaterThan(compra(hoy) + 10);
  });

  it('acepta, duda o dice que no, y si duda pide otro precio', () => {
    const hoy = precioDeHoy(deEsp, 'coches');
    const propone = (precio: number): [Partida, unknown] => {
      const partida = nueva();
      return [partida, decidirContratos(partida, 'ESP', { propone: coches(partida, { precio }) })];
    };
    const [si, contrato] = propone(0.9 * hoy);
    expect((contrato as Contrato).vende).toBe('ESP');
    expect(si.contratos).toHaveLength(1);
    const [duda, contra] = propone(1.12 * hoy);
    const oferta = contra as OfertaDeContrato;
    expect(duda.contratos).toBeUndefined();
    expect(oferta.precio).toBeLessThan(1.12 * hoy);
    expect(de(duda).comercio.ofertas).toEqual([oferta]);
    // Con el precio que pide, acepta seguro.
    decidirContratos(duda, 'ESP', { acepta: oferta.id });
    expect(duda.contratos?.[0]).toMatchObject({ vende: 'ESP', compra: 'FRA', cantidad: 300_000 });
    expect(de(duda).comercio.ofertas).toBeUndefined();
    const [no] = propone(1.3 * hoy);
    expect(no.contratos).toBeUndefined();
    expect(hechos(no)).toContain('contratoNo');
    // Y no se puede volver a proponer enseguida.
    expect(preverContrato(no, 'ESP', coches(no)).no).toBe('espera');
  });

  it('se firma unas semanas después, con su fecha en la agenda, y acaba cuando toca', () => {
    const partida = nueva();
    decidirContratos(partida, 'ESP', {
      propone: coches(partida, { precio: 0.92 * precioDeHoy(partida, 'coches'), anios: 1 }),
    });
    const [c] = partida.contratos!;
    expect(c!.firma > partida.fecha).toBe(true);
    const suyas = fechasSenaladas(partida).filter((f) => f.clase === 'contrato');
    expect(suyas.map((f) => f.dia)).toEqual([c!.firma]);
    const lider = personajeDe(partida, idDelLider('FRA'))!;
    const antes = opinionDe(partida, lider);
    mesDeContratos(partida);
    expect(de(partida).comercio.tratos).toBeUndefined();
    pasar(partida, 2);
    expect(hechos(partida)).toContain('contratoFirmado');
    expect(opinionDe(partida, lider)).toBeGreaterThan(antes);
    expect(de(partida).comercio.tratos?.FRA).toBeGreaterThan(0);
    pasar(partida, 13);
    expect(partida.contratos).toBeUndefined();
    expect(hechos(partida)).toContain('contratoAcaba');
    expect(de(partida).comercio.tratos).toBeUndefined();
  });
});

describe('Lo que se nota', () => {
  it('quien vende exporta más y su sector hace más', () => {
    const partida = nueva();
    const antes = sociosDe(partida, 'ESP')!.lista.find((s) => s.pais === 'FRA')!.vende;
    enVigor(partida);
    mesDeContratos(partida);
    const x = de(partida).comercio;
    expect(x.tratos?.FRA).toBeGreaterThan(0);
    expect(x.pedidos?.[ramaDe('coches')]).toBeGreaterThan(0);
    const despues = sociosDe(partida, 'ESP')!.lista.find((s) => s.pais === 'FRA')!.vende;
    expect(despues).toBeGreaterThan(antes);
    // Pero no todo es nuevo: mucho se habría vendido igual.
    expect(despues - antes).toBeLessThan(0.4 * 300_000 * precioDeHoy(partida, 'coches'));
  });

  it('el precio fijo hace ganar o perder: lo que gana uno lo pierde el otro', () => {
    const partida = nueva();
    const c = enVigor(partida, {
      cantidad: 1e6,
      precio: 1.25 * precioDeHoy(partida, 'coches'),
    });
    expect(frenteAHoy(partida, c)).toBeGreaterThan(0);
    const pib = [de(partida).economia.pib, de(partida, 'FRA').economia.pib];
    for (let i = 0; i < 8; i++) mesDeContratos(partida);
    expect(de(partida).comercio.renta).toBeGreaterThan(0);
    expect(de(partida, 'FRA').comercio.renta).toBeLessThan(0);
    expect(de(partida).economia.pib).toBeGreaterThan(pib[0]!);
    expect(de(partida, 'FRA').economia.pib).toBeLessThan(pib[1]!);
    // Al acabar, todo vuelve a su sitio.
    delete partida.contratos;
    for (let i = 0; i < 90; i++) mesDeContratos(partida);
    expect(de(partida).comercio.renta ?? 0).toBeCloseTo(0, 5);
    expect(de(partida).economia.pib / pib[0]!).toBeCloseTo(1, 4);
  });

  it('vender lo que hace falta en casa encarece la vida', () => {
    const partida = nueva();
    const { hace, sobra } = loQueHay(partida, 'ESP', 'alimentos');
    enVigor(partida, {
      bien: 'alimentos',
      cantidad: sobra + 0.4 * (hace - sobra),
      precio: precioDeHoy(partida, 'alimentos'),
    });
    const antes = de(partida).economia.preciosPendientes ?? 0;
    for (let i = 0; i < 6; i++) mesDeContratos(partida);
    expect(de(partida).economia.preciosPendientes ?? 0).toBeGreaterThan(antes);
    const poco = nueva();
    enVigor(poco, {
      bien: 'alimentos',
      cantidad: 0.5 * sobra,
      precio: precioDeHoy(poco, 'alimentos'),
    });
    mesDeContratos(poco);
    expect(de(poco).comercio.aprieta).toBeUndefined();
  });

  it('lo contratado llega aunque falte en el mundo', () => {
    const partida = nueva();
    const { gasta } = loQueHay(partida, 'ESP', 'petroleo');
    enVigor(partida, {
      bien: 'petroleo',
      vende: 'SAU',
      compra: 'ESP',
      cantidad: 0.3 * gasta,
      precio: precioDeHoy(partida, 'petroleo'),
    });
    mesDeContratos(partida);
    expect(de(partida).comercio.cubre?.petroleo).toBeCloseTo(0.3, 2);
  });
});

describe('Si se vende de más o no se cumple', () => {
  /** España vende más coches de los que hace. */
  const deMas = (cambios: Partial<Contrato> = {}): [Partida, Contrato] => {
    const partida = nueva();
    const { hace } = loQueHay(partida, 'ESP', 'coches');
    return [partida, enVigor(partida, { cantidad: 1.6 * hace, ...cambios })];
  };

  it('no entregar cuesta una multa y fama, y el comprador acaba rompiendo el contrato', () => {
    const [partida, c] = deMas();
    expect(mesDeContratos(structuredClone(partida)).fallan).toMatchObject([{ id: c.id }]);
    pasar(partida, 1);
    expect(c.llega).toBeCloseTo(1 / 1.6, 1);
    expect(de(partida).comercio.cuesta).toBeGreaterThan(0);
    // (La multa la cobra quien compra.)
    expect(de(partida, 'FRA').comercio.cuesta).toBeLessThan(0);
    pasar(partida, 8);
    expect(partida.contratos).toBeUndefined();
    expect(famaDe(de(partida))).toBeLessThan(0.95);
    const lider = personajeDe(partida, idDelLider('FRA'))!;
    expect(opinionDe(partida, lider)).toBeLessThan(
      opinionDe(nueva(), personajeDe(deEsp, idDelLider('FRA'))!),
    );
    expect(hechos(partida)).toEqual(expect.arrayContaining(['contratoFalla', 'contratoRoto']));
  });

  it('comprarlo fuera cuesta dinero, pero se cumple', () => {
    const [partida, c] = deMas();
    expect(decidirContratos(partida, 'ESP', { siFalta: { id: c.id, compra: true } })).toBe(true);
    pasar(partida, 12);
    expect(partida.contratos).toHaveLength(1);
    expect(famaDe(de(partida))).toBe(1);
    const [sin] = deMas();
    mesDeContratos(sin);
    expect(de(partida).comercio.cuesta).toBeGreaterThan(0);
  });

  it('la reserva se gasta para cumplir', () => {
    const partida = nueva();
    const estado = partida.paises.SAU;
    if (!conCombustibles(estado)) throw new Error('sin combustibles');
    const { hace } = loQueHay(partida, 'SAU', 'petroleo');
    const antes = (estado.energia.combustibles.petroleo.guarda = 900);
    enVigor(partida, {
      bien: 'petroleo',
      vende: 'SAU',
      cantidad: 1.05 * hace,
      precio: precioDeHoy(partida, 'petroleo'),
    });
    mesDeContratos(partida);
    expect(estado.energia.combustibles.petroleo.guarda).toBeLessThan(antes);
  });

  it('romper un contrato se paga y se recuerda', () => {
    const partida = nueva();
    const c = enVigor(partida);
    const paga = loQueCuestaRomper(c, partida.fecha);
    expect(paga).toBeCloseTo(config.romper.paga * c.cantidad * c.precio, -3);
    const [antes, suya] = [de(partida).tesoreria, de(partida, 'FRA').tesoreria];
    expect(decidirGobierno(partida, { tipo: 'contratos', accion: { rompe: c.id } }, quieto())).toBe(
      true,
    );
    expect(de(partida).tesoreria).toBeLessThan(antes);
    expect(de(partida, 'FRA').tesoreria).toBeGreaterThan(suya);
    expect(famaDe(de(partida))).toBeCloseTo(1 - config.romper.fama);
    expect(partida.contratos).toBeUndefined();
    // La fama vuelve poco a poco.
    pasar(partida, 12);
    expect(famaDe(de(partida))).toBeGreaterThan(1 - config.romper.fama);
    expect(famaDe(de(partida))).toBeLessThan(1);
  });
});

describe('Los demás países', () => {
  const activo = (semilla: number): Azar => crearAzar(semilla);
  it('ofrecen contratos de vez en cuando, con unas semanas para contestar', () => {
    const partida = nueva();
    const azar = activo(77);
    const ids = new Set<string>();
    for (let i = 0; i < 48; i++) {
      pasar(partida, 1, azar);
      const { ofertas = [] } = de(partida).comercio;
      expect(ofertas.length).toBeLessThanOrEqual(config.ofertas.aLaVez);
      for (const o of ofertas) ids.add(o.id);
      expect(ofertas.every((o) => o.hasta > partida.fecha)).toBe(true);
    }
    expect(ids.size).toBeGreaterThan(2);
    expect(ids.size).toBeLessThan(14);
    // Entre ellos también firman, y no solo contra el jugador.
    const suyos = (partida.contratos ?? []).filter((c) => c.vende !== 'ESP' && c.compra !== 'ESP');
    expect(suyos.length).toBeGreaterThan(5);
    for (const [id, estado] of Object.entries(partida.paises)) {
      if (!conComercio(estado)) continue;
      expect(Number.isFinite(estado.economia.pib), id).toBe(true);
      expect(Math.abs(estado.comercio.renta ?? 0), id).toBeLessThanOrEqual(0.04);
    }
  });

  it('aceptar una oferta la convierte en contrato; rechazarla no cuesta nada', () => {
    const partida = nueva();
    const oferta: OfertaDeContrato = {
      id: 'o1',
      con: 'ITA',
      bien: 'alimentos',
      papel: 'vende',
      cantidad: 1e6,
      precio: precioDeHoy(partida, 'alimentos'),
      anios: 5,
      hasta: sumarDias(partida.fecha, 50),
    };
    de(partida).comercio.ofertas = [oferta];
    const otra = structuredClone(partida);
    decidirContratos(partida, 'ESP', { acepta: 'o1' });
    expect(partida.contratos).toMatchObject([{ vende: 'ESP', compra: 'ITA', bien: 'alimentos' }]);
    decidirContratos(otra, 'ESP', { rechaza: 'o1' });
    expect(otra.contratos).toBeUndefined();
    expect(de(otra).comercio.ofertas).toBeUndefined();
    expect(famaDe(de(otra))).toBe(1);
    expect(decidirContratos(otra, 'ESP', { acepta: 'o1' })).toBeNull();
  });

  it('se propone primero lo que más conviene', () => {
    const partida = nueva();
    const vende = queContratar(partida, 'ESP', 'vende');
    expect(vende.map(({ bien }) => bien)).toContain('coches');
    expect(queContratar(partida, 'ESP', 'compra').map(({ bien }) => bien)).toContain('petroleo');
    const suyos = conQuienContratar(partida, 'ESP', { bien: 'petroleo', papel: 'compra' });
    expect(suyos.map(({ con }) => con)).toContain('SAU');
    for (const { cantidad, p } of suyos) {
      expect(p.no).toBeNull();
      expect(cantidad).toBeLessThanOrEqual(p.maximo);
    }
    expect(vende.some(({ bien }) => esMineral(bien) && bien === 'uranio')).toBe(false);
  });
});

it('se guarda con la partida', () => {
  const partida = nueva();
  enVigor(partida, { siFalta: 'comprar' });
  mesDeContratos(partida);
  const vuelta = deTexto(aTexto(archivoDe(partida, '0.58.0', new Date(0))));
  expect(vuelta.partida.contratos).toEqual(partida.contratos);
  expect(de(vuelta.partida).comercio).toEqual(de(partida).comercio);
});
