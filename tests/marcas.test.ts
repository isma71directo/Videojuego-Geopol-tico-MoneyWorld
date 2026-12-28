// @vitest-environment happy-dom
/** La fama de los productos de cada país (0.60.3, ajuste f59-a4): invertir, exigir calidad y responder a un escándalo. */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar, type Azar } from '../src/sim/azar';
import { loQueHay } from '../src/sim/bienes';
import { mesDeComercio, mirarElMundo, type ConComercio } from '../src/sim/comercio';
import { consejosDeComercio } from '../src/sim/consejos-comercio';
import { mesDeContratos } from '../src/sim/contratos';
import { preverContrato } from '../src/sim/decidir-contratos';
import { sumarMeses } from '../src/sim/efectos';
import { fechasSenaladas } from '../src/sim/fechas-senaladas';
import { archivoDe, aTexto, deTexto } from '../src/sim/guardado';
import {
  BIENES_CON_MARCA,
  cambiaPorMarca,
  decidirMarcas,
  escandalo,
  famaDe2010,
  famaDeMarca,
  loQuePuedePasar,
  loQueSeVende,
  losMasFamosos,
  marcaDe,
  mesDeMarcas,
  preverEscandalo,
  preverMarca,
  PRODUCTOS_A_LA_VEZ,
  riesgoDeEscandalo,
  sistemaMarcas,
  susProductos,
  type AccionMarcas,
} from '../src/sim/marcas';
import { crearPartida, type Partida } from '../src/sim/partida';
import { cerrarVentanas } from '../src/ui/componentes/ventana';
import { detalleDe, titularDe } from '../src/ui/hechos-vista';
import { mirarMarca, vistaMarcas } from '../src/ui/marcas-vista';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
const base = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 63 },
  conjunto.paises,
  gobiernos,
);
const nueva = (): Partida => structuredClone(base);
const de = (partida: Partida, pais = 'ESP'): ConComercio => partida.paises[pais] as ConComercio;
/** Un azar que siempre da lo mismo. */
const fijo = (n: number): Azar =>
  Object.assign(crearAzar(1), {
    siguiente: () => n,
    probabilidad: (p: number) => n < p,
    entero: (min: number, max: number) => Math.min(max, min + Math.floor(n * (max - min + 1))),
    elegir: <T>(lista: readonly T[]): T => lista[Math.floor(n * lista.length)]!,
  });
const hacer = (partida: Partida, accion: AccionMarcas, azar = fijo(0)) =>
  decidirMarcas(partida, 'ESP', accion, azar);
const pasan = (partida: Partida, meses: number, pais = 'ESP'): void => {
  for (let i = 0; i < meses; i++) {
    partida.fecha = sumarMeses(partida.fecha, 1);
    mesDeMarcas(partida, pais);
  }
};

describe('La fama de los productos', () => {
  it('empieza como en 2010: el vino francés, por delante; el cemento y el acero no tienen marca', () => {
    const partida = nueva();
    expect(losMasFamosos(partida, 'vino')[0]!.pais).toBe('FRA');
    expect(losMasFamosos(partida, 'coches')[0]!.pais).toBe('DEU');
    expect(BIENES_CON_MARCA).not.toContain('acero');
    expect(BIENES_CON_MARCA).not.toContain('cereales');
    expect(famaDeMarca(partida, 'ESP', 'vino')).toBe(famaDe2010(partida, 'ESP', 'vino'));
    // (De los que no salen en la lista, más si el país es rico.)
    expect(famaDe2010(partida, 'AUT', 'moviles')).toBeGreaterThan(
      famaDe2010(partida, 'ETH', 'moviles'),
    );
    for (const bien of BIENES_CON_MARCA)
      expect(loQuePuedePasar(bien).length, bien).toBeGreaterThan(0);
  });
  it('sin hacer nada no cambia nada, ni se guarda nada', () => {
    const partida = nueva();
    const antes = loQueHay(partida, 'ESP', 'vino').sobra;
    pasan(partida, 12);
    expect(de(partida).comercio.marcas).toBeUndefined();
    expect(de(partida).comercio.prestigio).toBeUndefined();
    expect(cambiaPorMarca(partida, 'ESP', 'vino')).toEqual({ precio: 0, ventas: 0 });
    expect(loQueHay(partida, 'ESP', 'vino').sobra).toBe(antes);
  });
});

describe('Invertir en un producto', () => {
  it('sube la fama poco a poco hasta donde se había dicho, y no más', () => {
    const partida = nueva();
    const p = preverMarca(partida, 'ESP', 'coches', 3, false);
    expect(p.llega).toBeGreaterThan(p.fama + 10);
    expect(p.anios).toBeGreaterThanOrEqual(2);
    hacer(partida, { bien: 'coches', nivel: 3 });
    pasan(partida, 12);
    const alAnio = famaDeMarca(partida, 'ESP', 'coches');
    expect(alAnio).toBeGreaterThan(p.fama + 3);
    expect(alAnio).toBeLessThan(p.fama + 0.6 * (p.llega - p.fama));
    pasan(partida, 180);
    expect(Math.abs(famaDeMarca(partida, 'ESP', 'coches') - p.llega)).toBeLessThan(1.2);
  });
  it('se vende más y más caro, y lo nota toda la economía; al dejarlo, se pierde poco a poco', () => {
    const partida = nueva();
    const antes = loQueHay(partida, 'ESP', 'coches').sobra;
    hacer(partida, { bien: 'coches', nivel: 3 });
    pasan(partida, 60);
    const { prestigio } = de(partida).comercio;
    expect(prestigio!.vende).toBeGreaterThan(0);
    expect(prestigio!.precio).toBeGreaterThan(1e8);
    expect(prestigio!.sectores.automocion).toBeGreaterThan(0);
    expect(loQueHay(partida, 'ESP', 'coches').sobra).toBeGreaterThan(antes * 1.02);
    // (Lo que se vendería sin la fama no se infla con ella.)
    expect(loQueSeVende(partida, 'ESP', 'coches')).toBeCloseTo(
      loQueSeVende(nueva(), 'ESP', 'coches'),
      -5,
    );
    // Lo cobran las empresas, y lo que venden sus clientes.
    mesDeContratos(partida);
    expect(de(partida).comercio.renta).toBeGreaterThan(0);
    const sin = structuredClone(partida);
    delete de(sin).comercio.prestigio;
    for (const x of [partida, sin]) mesDeComercio('ESP', de(x), mirarElMundo(x));
    expect(de(partida).economia.clientes ?? 0).toBeGreaterThan(de(sin).economia.clientes ?? 0);
    // Y se pierde.
    const fama = famaDeMarca(partida, 'ESP', 'coches');
    hacer(partida, { bien: 'coches', nivel: 0 });
    pasan(partida, 24);
    expect(famaDeMarca(partida, 'ESP', 'coches')).toBeLessThan(fama - 3);
    pasan(partida, 400);
    expect(de(partida).comercio.marcas).toBeUndefined();
    expect(de(partida).comercio.prestigio).toBeUndefined();
  });
  it('cuesta dinero cada año, más cuanto más se vende, y solo en tres productos a la vez', () => {
    const partida = nueva();
    const [uno, dos] = [1, 3].map((n) => preverMarca(partida, 'ESP', 'coches', n as 1 | 3, false));
    expect(dos!.cuesta).toBeGreaterThan(3 * uno!.cuesta);
    expect(preverMarca(partida, 'ESP', 'viajes', 3, false).cuesta).toBeGreaterThan(dos!.cuesta);
    hacer(partida, { bien: 'coches', nivel: 3 });
    expect(de(partida).comercio.prestigio!.paga).toBeGreaterThan(1e8);
    const mas = susProductos(partida, 'ESP')
      .map((x) => x.bien)
      .filter((b) => b !== 'coches');
    for (const bien of mas.slice(0, PRODUCTOS_A_LA_VEZ - 1))
      expect(hacer(partida, { bien, nivel: 1 }), bien).not.toBeNull();
    const otro = mas[PRODUCTOS_A_LA_VEZ]!;
    expect(preverMarca(partida, 'ESP', otro, 1, false).no).toBe('muchos');
    expect(hacer(partida, { bien: otro, nivel: 1 })).toBeNull();
    // (El sello se puede exigir a todos.)
    expect(hacer(partida, { bien: otro, sello: true })).not.toBeNull();
    expect(hacer(partida, { bien: otro, sello: true })).toBeNull();
  });
  it('el sello de calidad cuesta a las empresas, y evita la mitad de los escándalos', () => {
    const partida = nueva();
    const [sin, con] = [false, true].map((s) => preverMarca(partida, 'ESP', 'coches', 0, s));
    expect(con!.cuesta).toBe(0);
    expect(con!.precio).toBeLessThan(sin!.precio);
    expect(con!.llega).toBeGreaterThan(sin!.llega);
    expect(con!.riesgo).toBeLessThan(0.6 * sin!.riesgo);
    expect(riesgoDeEscandalo(90, false)).toBeGreaterThan(riesgoDeEscandalo(30, false));
  });
  it('por un producto con más fama se acepta pagar más en un contrato', () => {
    const partida = nueva();
    const pide = {
      con: 'MAR',
      bien: 'coches',
      papel: 'vende',
      cantidad: 5000,
      precio: 0,
      anios: 3,
    };
    const hoy = loQueSeVende(partida, 'ESP', 'coches') / loQueHay(partida, 'ESP', 'coches').sobra;
    const mirar = () =>
      preverContrato(partida, 'ESP', { ...pide, precio: hoy } as Parameters<
        typeof preverContrato
      >[2]);
    const antes = mirar();
    expect(antes.por.marca).toBeCloseTo(0);
    hacer(partida, { bien: 'coches', nivel: 3 });
    pasan(partida, 60);
    expect(mirar().por.marca).toBeGreaterThan(1);
  });
});

describe('Un escándalo', () => {
  it('quita fama y ventas de golpe, y hay que decidir antes de un día', () => {
    const partida = nueva();
    const antes = famaDeMarca(partida, 'ESP', 'fruta');
    escandalo(partida, 'ESP', 'fruta', 'intoxicacion', 20);
    const m = marcaDe(de(partida), 'fruta')!;
    expect(m.fama).toBeLessThan(antes - 5);
    expect(m.vende).toBeLessThan(-0.05);
    expect(m.escandalo).toMatchObject({ que: 'intoxicacion', pierde: 13 });
    expect(de(partida).comercio.prestigio!.vende).toBeLessThan(0);
    // Está en la agenda, en las noticias y en «Qué conviene mirar».
    expect(
      fechasSenaladas(partida).some((x) => x.clase === 'escandaloMarca' && x.bien === 'fruta'),
    ).toBe(true);
    expect(consejosDeComercio(partida, 'ESP')).toContainEqual(
      expect.objectContaining({ que: 'marca', bien: 'fruta' }),
    );
    const hecho = de(partida).historial!.at(-1)!;
    expect(hecho.tipo).toBe('marcaEscandalo');
    expect(titularDe(hecho)).toMatch(/fruta y verdura/i);
    expect(detalleDe(hecho)).toMatch(/han enfermado/);
  });
  it('retirarlo cuesta dinero y salva la fama; investigar, a medias; no contestar es lo peor', () => {
    const fama: Record<string, number> = {};
    for (const salida of ['retirar', 'investigar', 'nada'] as const) {
      const partida = nueva();
      escandalo(partida, 'ESP', 'fruta', 'intoxicacion', 20);
      const tenia = de(partida).tesoreria;
      if (salida === 'nada') {
        partida.fecha = marcaDe(de(partida), 'fruta')!.escandalo!.hasta;
        sistemaMarcas([{ ritmo: 'diario', fecha: partida.fecha }] as never, partida, fijo(0.99));
      } else {
        const p = preverEscandalo(partida, 'ESP', 'fruta', salida)!;
        expect(hacer(partida, { bien: 'fruta', salida })).not.toBeNull();
        expect(tenia - de(partida).tesoreria).toBeCloseTo(p.cuesta, -3);
      }
      expect(marcaDe(de(partida), 'fruta')!.escandalo).toBeUndefined();
      fama[salida] = famaDeMarca(partida, 'ESP', 'fruta');
    }
    expect(fama.retirar).toBeGreaterThan(fama.investigar!);
    expect(fama.investigar).toBeGreaterThan(fama.nada!);
  });
  it('negarlo es gratis: si lo creen, casi no se nota; si no, es peor que callar y molesta', () => {
    const [bien, mal] = [0, 0.99].map((n) => {
      const partida = nueva();
      escandalo(partida, 'ESP', 'fruta', 'intoxicacion', 20);
      hacer(partida, { bien: 'fruta', salida: 'negar' }, fijo(n));
      return partida;
    });
    expect(famaDeMarca(bien!, 'ESP', 'fruta')).toBeGreaterThan(
      famaDeMarca(mal!, 'ESP', 'fruta') + 15,
    );
    expect(de(mal!).historial!.at(-1)!.popularidad).toBeLessThan(0);
    expect(de(bien!).historial!.at(-1)!.popularidad ?? 0).toBe(0);
    expect(de(mal!).tesoreria).toBe(de(nueva()).tesoreria);
  });
  it('el de otro país es una ocasión: durante un año se vende más, y la fama sube el doble de deprisa', () => {
    const [con, sin] = [true, false].map((hay) => {
      const partida = nueva();
      if (hay) escandalo(partida, 'DEU', 'coches', 'emisiones', 20);
      hacer(partida, { bien: 'coches', nivel: 2 });
      pasan(partida, 6);
      return partida;
    });
    expect(marcaDe(de(con!), 'coches')!.gana).toMatchObject({ a: 'DEU' });
    expect(famaDeMarca(con!, 'DEU', 'coches')).toBeLessThan(famaDe2010(con!, 'DEU', 'coches') - 5);
    const sube = (x: Partida) => famaDeMarca(x, 'ESP', 'coches') - famaDe2010(x, 'ESP', 'coches');
    expect(sube(con!)).toBeGreaterThan(1.6 * sube(sin!));
    pasan(con!, 12);
    expect(marcaDe(de(con!), 'coches')!.gana).toBeUndefined();
    const hecho = con!.paises.DEU!.historial!.at(-1)!;
    expect(titularDe(hecho)).toMatch(/Alemania|DEU/);
    expect(detalleDe(hecho)).toMatch(/contamina/);
  });
  it('de vez en cuando pasa solo, y los de la época, en su día', () => {
    const partida = nueva();
    sistemaMarcas([{ ritmo: 'mensual', fecha: partida.fecha }] as never, partida, fijo(0));
    expect(Object.values(de(partida).comercio.marcas!).some((m) => m.escandalo)).toBe(true);
    const otra = nueva();
    otra.fecha = '2015-09-18';
    sistemaMarcas([{ ritmo: 'diario', fecha: otra.fecha }] as never, otra, fijo(0.99));
    expect(marcaDe(de(otra, 'DEU'), 'coches')!.cae).toBeDefined();
    const sinHistoria = nueva();
    sinHistoria.opciones = { ...sinHistoria.opciones, eventosHistoricos: false };
    sistemaMarcas([{ ritmo: 'diario', fecha: '2015-09-18' }] as never, sinHistoria, fijo(0.99));
    expect(de(sinHistoria, 'DEU').comercio.marcas).toBeUndefined();
  });
  it('se guarda y se carga igual', () => {
    const partida = nueva();
    escandalo(partida, 'ESP', 'fruta', 'intoxicacion', 20);
    hacer(partida, { bien: 'coches', nivel: 2, sello: true });
    const leida = deTexto(aTexto(archivoDe(partida, '0.60.3', new Date('2026-12-27T00:00:00Z'))));
    expect(de(leida.partida).comercio.marcas).toEqual(de(partida).comercio.marcas);
  });
});

describe('La pestaña Marcas', () => {
  afterEach(cerrarVentanas);
  const montar = (partida: Partida) => {
    const decidir = vi.fn((accion: { tipo: string; accion: AccionMarcas }) => {
      hacer(partida, accion.accion);
    });
    const { elemento } = vistaMarcas({ partida, decidir } as never);
    const pulsar = (foco: string) =>
      elemento.querySelector<HTMLButtonElement>(`[data-foco="${foco}"]`)!.click();
    return { elemento, decidir, pulsar };
  };
  it('muestra los productos con su fama, y antes de aprobar se ve lo que cuesta y lo que da', () => {
    const partida = nueva();
    const { elemento, decidir, pulsar } = montar(partida);
    expect(elemento.querySelectorAll('.famosos__lista li').length).toBe(10);
    pulsar('marca-coches');
    expect(elemento.querySelector('[data-foco="marca-aplicar"]')).toBeNull();
    pulsar('marca-nivel-3');
    const texto = elemento.querySelector('[data-parte="invertir"]')!.textContent!;
    expect(texto).toMatch(/Paga el Estado al año/);
    expect(texto).toMatch(/en unos \d+ años/);
    pulsar('marca-aplicar');
    expect(decidir).toHaveBeenCalledWith({
      tipo: 'marcas',
      accion: { bien: 'coches', nivel: 3, sello: false },
    });
    expect(
      elemento.querySelector('[data-foco="marca-nivel-3"]')!.getAttribute('aria-pressed'),
    ).toBe('true');
    expect(elemento.textContent).toMatch(/1\/3/);
    expect(elemento.textContent).not.toMatch(/PIB/);
  });
  it('con un escándalo, sale delante con tres salidas y lo que pasaría con cada una', () => {
    const partida = nueva();
    escandalo(partida, 'ESP', 'fruta', 'intoxicacion', 20);
    mirarMarca(partida, 'fruta');
    const { elemento, pulsar } = montar(partida);
    expect(elemento.firstElementChild!.getAttribute('data-parte')).toBe('escandalo');
    expect(elemento.querySelectorAll('.famosos__salida').length).toBe(3);
    expect(elemento.querySelector('[data-foco="escandalo-negar"]')!.textContent).toMatch(
      /probabilidad del/,
    );
    pulsar('escandalo-retirar');
    expect(elemento.querySelector('[data-parte="escandalo"]')).toBeNull();
  });
});
