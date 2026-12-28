/** Contratos con más condiciones, concursos y límites a la exportación (mejora del comercio, 0.58.2). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar, type Azar } from '../src/sim/azar';
import { loQueHay, precioDeHoy } from '../src/sim/bienes';
import type { ConComercio } from '../src/sim/comercio';
import {
  decidirConcursos,
  preverConcurso,
  preverPresentarse,
  sistemaConcursos,
  type PideConcurso,
} from '../src/sim/concursos';
import {
  loQuePaga,
  mesDeContratos,
  siCambiaElPrecio,
  type ConcursoAjeno,
  type Contrato,
} from '../src/sim/contratos';
import {
  decidirContratos,
  preverContrato,
  sistemaContratos,
  type PideContrato,
} from '../src/sim/decidir-contratos';
import { sumarDias, sumarMeses } from '../src/sim/efectos';
import { fechasSenaladas } from '../src/sim/fechas-senaladas';
import { decidirGobierno } from '../src/sim/gobierno';
import { archivoDe, aTexto, deTexto } from '../src/sim/guardado';
import {
  decidirLimites,
  faltaPorLimites,
  fueraDeSuUnion,
  limiteDe,
  preverLimite,
  sistemaLimites,
} from '../src/sim/limites';
import { mercadoDe, mesDeMercado } from '../src/sim/mercado-mundial';
import { crearPartida, type Partida } from '../src/sim/partida';
import { relacionEntre } from '../src/sim/relaciones';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
const crear = (paisId: string): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: false, semilla: 582 },
    conjunto.paises,
    gobiernos,
  );
const hechas: Record<string, Partida> = {};
const nueva = (id = 'ESP'): Partida => structuredClone((hechas[id] ??= crear(id)));
const de = (partida: Partida, id = partida.jugador.paisId): ConComercio =>
  partida.paises[id] as ConComercio;
const quieto = (dado = 0.5, si = false): Azar => ({
  ...crearAzar(1),
  siguiente: () => dado,
  probabilidad: (p: number) => si && p > 0,
  normal: (media = 0) => media,
});
const dia = (partida: Partida, sistema: typeof sistemaContratos, azar = quieto()): void =>
  sistema([{ ritmo: 'diario', fecha: partida.fecha } as never], partida, azar);
const mes = (partida: Partida, sistema: typeof sistemaContratos, azar = quieto()): void =>
  sistema([{ ritmo: 'mensual', fecha: partida.fecha } as never], partida, azar);
const enVigor = (partida: Partida, cambios: Partial<Contrato> = {}): Contrato => {
  const c: Contrato = {
    id: `prueba-${partida.contratos?.length ?? 0}`,
    bien: 'coches',
    vende: 'ESP',
    compra: 'FRA',
    cantidad: 200_000,
    precio: precioDeHoy(partida, 'coches'),
    firma: sumarMeses(partida.fecha, -12),
    hasta: sumarMeses(partida.fecha, 36),
    ...cambios,
  };
  partida.contratos = [...(partida.contratos ?? []), c];
  return c;
};
const coches = (partida: Partida, cambios: Partial<PideContrato> = {}): PideContrato => ({
  con: 'FRA',
  bien: 'coches',
  papel: 'vende',
  cantidad: 200_000,
  precio: precioDeHoy(partida, 'coches'),
  anios: 5,
  ...cambios,
});
const tipos = (partida: Partida, id = partida.jugador.paisId): string[] =>
  (partida.paises[id]!.historial ?? []).map(({ tipo }) => tipo);

describe('Las condiciones de un contrato', () => {
  it('el precio fijo no cambia; el del mundo lo sigue, y con mínimo y máximo, solo hasta ahí', () => {
    const partida = nueva();
    const hoy = precioDeHoy(partida, 'coches');
    const fijo = enVigor(partida);
    const mercado = enVigor(partida, { tipo: 'mercado', prima: 0.02 });
    const tope = enVigor(partida, { tipo: 'tope', prima: 0 });
    partida.mercado!.precio.coches = 1.4;
    expect(loQuePaga(partida, fijo)).toBe(fijo.precio);
    expect(loQuePaga(partida, mercado) / hoy).toBeCloseTo(1.4 * 1.02, 4);
    expect(loQuePaga(partida, tope) / hoy).toBeCloseTo(1.1, 4);
    partida.mercado!.precio.coches = 0.6;
    expect(loQuePaga(partida, tope) / hoy).toBeCloseTo(0.9, 4);
  });
  it('un precio fijo es una apuesta: si sube el del mundo, pierde quien vende y gana quien compra', () => {
    const partida = nueva();
    const pide = coches(partida);
    expect(siCambiaElPrecio(partida, pide, 'vende', 0.2)).toBeLessThan(0);
    expect(siCambiaElPrecio(partida, pide, 'compra', 0.2)).toBeGreaterThan(0);
    expect(siCambiaElPrecio(partida, pide, 'vende', -0.2)).toBeGreaterThan(0);
    expect(siCambiaElPrecio(partida, { ...pide, tipo: 'mercado' }, 'vende', 0.2)).toBeCloseTo(0, 0);
    const tope = siCambiaElPrecio(partida, { ...pide, tipo: 'tope' }, 'vende', 0.2);
    expect(tope).toBeLessThan(0);
    expect(tope).toBeGreaterThan(siCambiaElPrecio(partida, pide, 'vende', 0.2));
  });
  it('si la cantidad crece, cada aniversario se entrega más, y cuenta lo que se entregaría el último año', () => {
    const partida = nueva();
    const p = preverContrato(partida, 'ESP', coches(partida, { crece: 0.1 }));
    expect(p.ultima).toBeCloseTo(200_000 * 1.1 ** 4, 0);
    const mucho = coches(partida, { cantidad: 0.9 * p.maximo, crece: 0.2 });
    expect(preverContrato(partida, 'ESP', mucho).no).toBe('imposible');
    const c = enVigor(partida, { crece: 0.1, firma: '2009-03-10' });
    partida.fecha = '2010-03-09';
    dia(partida, sistemaContratos);
    expect(c.cantidad).toBe(200_000);
    partida.fecha = '2010-03-10';
    dia(partida, sistemaContratos);
    expect(c.cantidad).toBe(220_000);
  });
  it('la exclusividad vende más, pero cierra la puerta a los demás países', () => {
    const partida = nueva();
    const con = preverContrato(partida, 'ESP', coches(partida, { exclusivo: true }));
    expect(con.nuevas).toBeGreaterThan(preverContrato(partida, 'ESP', coches(partida)).nuevas);
    // Por poca cantidad, atarse no le interesa.
    const poco = coches(partida, { cantidad: 5000, exclusivo: true });
    expect(preverContrato(partida, 'ESP', poco).por.exclusivo).toBeLessThan(0);
    enVigor(partida, { exclusivo: true });
    expect(preverContrato(partida, 'ESP', coches(partida, { con: 'DEU' })).no).toBe('exclusivo');
    expect(preverContrato(partida, 'DEU', coches(partida)).no).toBe('exclusivo');
    const otra = nueva();
    enVigor(otra, { compra: 'ITA' });
    expect(preverContrato(otra, 'ESP', coches(otra, { exclusivo: true })).no).toBe('otros');
  });
});

describe('Renovar y cambiar un contrato', () => {
  it('no se puede cambiar uno muy reciente ni pedir de más; con buenas condiciones, sí', () => {
    const partida = nueva();
    const nuevo = enVigor(partida, { firma: sumarMeses(partida.fecha, -2) });
    expect(preverContrato(partida, 'ESP', coches(partida, { cambia: nuevo.id })).no).toBe('pronto');
    nuevo.firma = sumarMeses(partida.fecha, -18);
    const hoy = precioDeHoy(partida, 'coches');
    const caro = preverContrato(
      partida,
      'ESP',
      coches(partida, { cambia: nuevo.id, precio: 1.2 * hoy }),
    );
    const igual = preverContrato(partida, 'ESP', coches(partida, { cambia: nuevo.id }));
    expect(igual.no).toBeNull();
    expect(igual.por.historia).toBeGreaterThan(0);
    expect(caro.por.ahora).toBeLessThan(-15);
    expect(caro.responde).toBe('no');
    // Si no se cumple, el otro no quiere seguir.
    nuevo.malos = 3;
    expect(
      preverContrato(partida, 'ESP', coches(partida, { cambia: nuevo.id })).por.historia,
    ).toBeLessThan(0);
  });
  it('al renovarlo cambian las condiciones y los años, y sigue siendo el mismo', () => {
    const partida = nueva();
    const c = enVigor(partida, { hasta: sumarMeses(partida.fecha, 4) });
    const precio = 0.86 * precioDeHoy(partida, 'coches');
    const hecho = decidirContratos(partida, 'ESP', {
      propone: coches(partida, { cambia: c.id, precio, tipo: 'mercado', cantidad: 150_000 }),
    });
    expect(hecho).toMatchObject({ id: c.id, tipo: 'mercado', cantidad: 150_000, firma: c.firma });
    expect(partida.contratos).toHaveLength(1);
    expect(partida.contratos![0]!.hasta).toBe(sumarMeses(partida.fecha, 60));
    expect(tipos(partida)).toContain('contratoCambia');
  });
  it('el otro ofrece renovar el que se acaba, y pide revisarlo si pierde mucho; decir que no tiene consecuencias', () => {
    const partida = nueva();
    const hoy = precioDeHoy(partida, 'coches');
    enVigor(partida, { id: 'acaba', hasta: sumarMeses(partida.fecha, 3), precio: 0.95 * hoy });
    const caro = enVigor(partida, {
      id: 'caro',
      compra: 'PRT',
      cantidad: 40_000,
      precio: 1.3 * hoy,
    });
    mes(partida, sistemaContratos, quieto(0.99, true));
    const ofertas = de(partida).comercio.ofertas!;
    expect(ofertas.map((o) => o.cambia)).toEqual(expect.arrayContaining(['caro']));
    const revisa = ofertas.find((o) => o.cambia === 'caro')!;
    expect(revisa.precio).toBeCloseTo(1.15 * hoy, -1);
    const antes = relacionEntre(partida, 'ESP', 'PRT');
    decidirContratos(partida, 'ESP', { rechaza: revisa.id });
    expect(relacionEntre(partida, 'ESP', 'PRT')).toBeLessThan(antes);
    // Al aceptar, se paga lo que pedía.
    const otra = nueva();
    enVigor(otra, { ...caro, pidio: undefined });
    mes(otra, sistemaContratos, quieto(0.99, true));
    const pide = de(otra).comercio.ofertas!.find((o) => o.cambia === 'caro')!;
    expect(decidirContratos(otra, 'ESP', { acepta: pide.id })).toMatchObject({ id: 'caro' });
    expect(otra.contratos![0]!.precio).toBeCloseTo(1.15 * hoy, -1);
  });
  it('si el contrato ya no existe, desaparece lo que se pedía sobre él', () => {
    const partida = nueva();
    const c = enVigor(partida);
    de(partida).comercio.ofertas = [
      { ...coches(partida), id: 'o9', cambia: c.id, hasta: sumarDias(partida.fecha, 30) },
    ];
    decidirContratos(partida, 'ESP', { rompe: c.id });
    dia(partida, sistemaContratos);
    expect(de(partida).comercio.ofertas).toBeUndefined();
  });
});

describe('Los concursos', () => {
  const pide = (cambios: Partial<PideConcurso> = {}): PideConcurso => ({
    bien: 'coches',
    papel: 'vende',
    cantidad: 200_000,
    anios: 3,
    ...cambios,
  });
  it('cuesta dinero, tarda un mes y llegan ofertas de varios países para elegir una', () => {
    const partida = nueva();
    const p = preverConcurso(partida, 'ESP', pide());
    expect(p.no).toBeNull();
    expect(p.vienen.length).toBeGreaterThanOrEqual(3);
    const { tesoreria } = de(partida);
    expect(
      decidirGobierno(partida, { tipo: 'concursos', accion: { convoca: pide() } }, quieto()),
    ).toBe(true);
    expect(de(partida).tesoreria).toBeLessThan(tesoreria);
    const [c] = de(partida).comercio.concursos!;
    expect(fechasSenaladas(partida).some((f) => f.id === c!.id)).toBe(true);
    dia(partida, sistemaConcursos);
    expect(de(partida).comercio.ofertas).toBeUndefined();
    partida.fecha = c!.hasta;
    dia(partida, sistemaConcursos);
    const { ofertas, concursos } = de(partida).comercio;
    expect(concursos).toBeUndefined();
    expect(ofertas!.length).toBeGreaterThanOrEqual(3);
    // En la agenda, un solo plazo para todas.
    expect(fechasSenaladas(partida).filter((f) => f.clase === 'oferta')).toHaveLength(1);
    expect(decidirContratos(partida, 'ESP', { acepta: ofertas![1]!.id })).toMatchObject({
      compra: ofertas![1]!.con,
    });
    expect(de(partida).comercio.ofertas).toBeUndefined();
    expect(partida.contratos).toHaveLength(1);
  });
  it('cuantos más se presentan, mejor es el precio; y lo que nadie quiere se queda sin ofertas', () => {
    const partida = nueva();
    const hoy = precioDeHoy(partida, 'coches');
    const { vienen } = preverConcurso(partida, 'ESP', pide());
    const [mejor] = vienen;
    // Con ese mismo país y sin competencia, el precio al que diría que sí es peor.
    const solo = preverContrato(partida, 'ESP', {
      ...pide(),
      con: mejor!.con,
      cantidad: mejor!.cantidad,
      precio: mejor!.precio,
    });
    expect(solo.interes).toBeLessThan(60);
    expect(vienen.every((x, i) => !i || x.precio <= vienen[i - 1]!.precio + 1e-6)).toBe(true);
    expect(mejor!.precio).toBeLessThan(1.2 * hoy);
    const { hace } = loQueHay(partida, 'ESP', 'coches');
    expect(preverConcurso(partida, 'ESP', pide({ cantidad: 3 * hace })).no).toBe('imposible');
    de(partida).comercio.concursos = [{ ...pide(), id: 'q1', hasta: partida.fecha }];
    for (const id of Object.keys(partida.paises))
      if (id !== 'ESP')
        (partida.sanciones ??= []).push({
          de: id,
          a: 'ESP',
          nivel: 3,
          desde: '2009-01-01',
        } as never);
    partida.sanciones = [...partida.sanciones!];
    dia(partida, sistemaConcursos);
    expect(tipos(partida)).toContain('concursoNadie');
  });
  const ajeno = (partida: Partida): ConcursoAjeno => ({
    ...{ id: 'q7', con: 'DEU', bien: 'fruta', papel: 'vende', cantidad: 300_000, anios: 3 },
    rivales: ['NLD', 'ITA', 'MAR'],
    hasta: sumarDias(partida.fecha, 20),
  });
  it('en uno de otro país, cuanto más barato se ofrece más fácil es ganar, y ganar obliga', () => {
    const partida = nueva();
    const c = ajeno(partida);
    de(partida).comercio.ajenos = [c];
    const hoy = precioDeHoy(partida, 'fruta');
    const gana = (n: number): number => preverPresentarse(partida, 'ESP', c, n * hoy).gana;
    expect(gana(0.9)).toBeGreaterThan(gana(1));
    expect(gana(1)).toBeGreaterThan(gana(1.1));
    expect(gana(0.9)).toBeLessThan(1);
    expect(decidirConcursos(partida, 'ESP', { presenta: { id: 'q7', precio: 0.95 * hoy } })).toBe(
      true,
    );
    const pierde = structuredClone(partida);
    partida.fecha = c.hasta;
    dia(partida, sistemaConcursos, quieto(0.1, true));
    expect(partida.contratos).toMatchObject([{ vende: 'ESP', compra: 'DEU', bien: 'fruta' }]);
    expect(tipos(partida)).toContain('concursoGana');
    // Si pierde, el contrato es para otro.
    pierde.fecha = c.hasta;
    dia(pierde, sistemaConcursos, quieto(0.1));
    expect(tipos(pierde)).toContain('concursoPierde');
    expect(pierde.contratos![0]!.vende).not.toBe('ESP');
    expect(de(pierde).comercio.ajenos).toBeUndefined();
  });
  it('los demás convocan concursos, y todo se guarda', () => {
    const partida = nueva();
    mes(partida, sistemaConcursos, quieto(0.2, true));
    expect(de(partida).comercio.ajenos).toHaveLength(1);
    expect(tipos(partida)).toContain('concursoAjeno');
    decidirConcursos(partida, 'ESP', { convoca: pide() });
    const vuelta = deTexto(aTexto(archivoDe(partida, '0.58.2', new Date(0)))).partida;
    expect(de(vuelta).comercio.concursos).toEqual(de(partida).comercio.concursos);
    expect(de(vuelta).comercio.ajenos).toEqual(de(partida).comercio.ajenos);
    expect(
      decidirConcursos(partida, 'ESP', { retira: de(partida).comercio.concursos![0]!.id }),
    ).toBe(true);
    expect(de(partida).comercio.concursos).toBeUndefined();
  });
});

describe('Limitar lo que se vende fuera', () => {
  it('se vende menos, el sector produce menos y los clientes lo recuerdan', () => {
    const partida = nueva('ARG');
    const antes = loQueHay(partida, 'ARG', 'cereales').sobra;
    const p = preverLimite(partida, 'ARG', 'cereales', 2);
    expect(p.no).toBeNull();
    expect(p.pierde).toBeGreaterThan(0);
    expect(p.sector).toBeLessThan(0);
    expect(p.precios).toBeLessThan(0);
    expect(p.mundo).toBeGreaterThan(0);
    const [cliente] = p.clientes;
    const relacion = relacionEntre(partida, 'ARG', cliente!.pais);
    expect(
      decidirGobierno(
        partida,
        { tipo: 'limites', accion: { bien: 'cereales', nivel: 2 } },
        quieto(),
      ),
    ).toBe(true);
    expect(loQueHay(partida, 'ARG', 'cereales').sobra).toBeLessThan(0.6 * antes);
    expect(relacionEntre(partida, 'ARG', cliente!.pais)).toBeLessThan(relacion);
    mes(partida, sistemaLimites);
    const { quedan } = de(partida).comercio;
    expect(quedan!.vende).toBeLessThan(0);
    expect(quedan!.sectores.agricultura).toBeLessThan(0);
    expect(de(partida).economia.preciosPendientes ?? 0).toBeLessThan(0);
    // Y no se pueden firmar contratos nuevos para venderlo.
    expect(
      preverContrato(partida, 'ARG', {
        ...{ con: 'EGY', bien: 'cereales', papel: 'vende', cantidad: 1e5, anios: 3 },
        precio: precioDeHoy(partida, 'cereales'),
      }).no,
    ).toBe('limite');
  });
  it('sube el precio en el mundo si el país vende mucho, hasta que los demás producen lo que falta', () => {
    const partida = nueva('CHN');
    const cual = (
      Object.keys(partida.mercado!.precio) as (keyof NonNullable<Partida['mercado']>['precio'])[]
    )
      .filter((b) => b !== 'viajes')
      .map((b) => ({
        b,
        n: mercadoDe(partida, b).venden.find((x) => x.pais === 'CHN')?.parte ?? 0,
      }))
      .sort((x, y) => y.n - x.n)
      .find(({ b }) => preverLimite(partida, 'CHN', b, 2).no === null)!.b;
    decidirLimites(partida, 'CHN', { bien: cual, nivel: 2 });
    const falta = faltaPorLimites(partida)[cual]!;
    expect(falta).toBeGreaterThan(0.1);
    const otro = structuredClone(partida);
    for (let k = 0; k < 8; k++) {
      partida.fecha = sumarMeses(partida.fecha, 1);
      mesDeMercado(partida, partida.fecha, quieto());
    }
    expect(partida.mercado!.precio[cual]).toBeGreaterThan(1.15);
    otro.fecha = sumarMeses(otro.fecha, 60);
    expect(faltaPorLimites(otro)[cual]!).toBeLessThan(0.2 * falta);
  });
  it('dentro de la Unión Europea se sigue vendiendo, y los contratos firmados se respetan', () => {
    const partida = nueva();
    expect(fueraDeSuUnion({} as Partida, 'ESP')).toBeLessThan(0.6);
    expect(fueraDeSuUnion({} as Partida, 'ARG')).toBeGreaterThan(0.6);
    enVigor(partida, {
      bien: 'fruta',
      compra: 'CHE',
      cantidad: 2e5,
      precio: precioDeHoy(partida, 'fruta'),
    });
    decidirLimites(partida, 'ESP', { bien: 'fruta', nivel: 2 });
    expect(loQueHay(partida, 'ESP', 'fruta').sobra).toBeGreaterThan(0);
    const { fallan } = mesDeContratos(partida);
    expect(fallan).toEqual([]);
  });
  it('si la comida está cara, gusta; si no, molesta a los productores; al quitarlo vuelve todo', () => {
    const partida = nueva('ARG');
    expect(preverLimite(partida, 'ARG', 'cereales', 2).gusto).toBeLessThan(0);
    partida.mercado!.precio.cereales = 1.4;
    expect(preverLimite(partida, 'ARG', 'cereales', 2).gusto).toBeGreaterThan(
      preverLimite(nueva('ARG'), 'ARG', 'cereales', 2).gusto,
    );
    decidirLimites(partida, 'ARG', { bien: 'cereales', nivel: 1 });
    for (let k = 0; k < 6; k++) mes(partida, sistemaLimites);
    expect(de(partida).comercio.quedan!.cesta).toBeGreaterThan(0);
    decidirLimites(partida, 'ARG', { bien: 'cereales', nivel: 0 });
    expect(de(partida).comercio.limites).toBeUndefined();
    for (let k = 0; k < 60; k++) mes(partida, sistemaLimites);
    expect(de(partida).comercio.quedan).toBeUndefined();
  });
  it('los demás también limitan con una mala cosecha, durante unos meses, y se avisa si se les compra', () => {
    const partida = nueva('EGY');
    partida.mercado!.golpes = [
      {
        ...{ bien: 'cereales', pais: 'RUS', por: 'sequia', parte: -0.35, pesa: 0.05 },
        desde: partida.fecha,
        hasta: sumarMeses(partida.fecha, 10),
      },
    ];
    mes(partida, sistemaLimites, quieto(0.5, true));
    const l = limiteDe(de(partida, 'RUS'), 'cereales')!;
    expect(l.hasta).toBeDefined();
    expect(tipos(partida, 'RUS')).toContain('limiteExportar');
    expect(tipos(partida)).toContain('limiteAjeno');
    partida.mercado!.golpes = [];
    partida.fecha = l.hasta!;
    mes(partida, sistemaLimites);
    expect(limiteDe(de(partida, 'RUS'), 'cereales')).toBeUndefined();
  });
});
