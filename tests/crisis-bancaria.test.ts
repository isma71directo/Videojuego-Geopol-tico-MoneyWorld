/** Las crisis de los bancos, sus cinco salidas y el contagio (tarea f28-t2). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { Acontecimiento, PaisConDatos } from '../src/sim/acontecimientos';
import { crearAzar, type Azar } from '../src/sim/azar';
import { estadoDe, prestado, prestadoEnCasa, solvencia, sumar } from '../src/sim/banca';
import { contagiar, contagiarSucesos, dineroEn } from '../src/sim/contagio';
import {
  abrirBanco,
  agujeroDe,
  empezarCrisisBancarias,
  preverBanco,
  SALIDAS_BANCO,
  salidaDeLaIaAnteUnBanco,
  type SalidaBanco,
} from '../src/sim/crisis-bancaria';
import { pibNominal } from '../src/sim/economia';
import { crearPartida, type Partida } from '../src/sim/partida';
import {
  agujeroDelPais,
  cobrarPrestamos,
  decidirBanca,
  prestamoMaximo,
  preverExposicion,
  protegerComoIa,
} from '../src/sim/politica-bancaria';
import { cerrarVencidas, estaAbierta, responder } from '../src/sim/respuestas';
import { sistemaBanca } from '../src/sim/sistema-banca';

const leer = (ruta: string) => JSON.parse(readFileSync(resolve(ruta), 'utf8'));
const paises = leer('public/data/paises-2010.json') as ConjuntoPaises;
const original = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 3 },
  paises.paises,
  leer('public/data/gobiernos-2010.json').paises,
);
const de = (partida: Partida, id: string) =>
  partida.paises[id] as PaisConDatos & { banca: NonNullable<PaisConDatos['banca']> };
/** Un azar que siempre (o nunca) hace que pase lo que puede pasar. */
const seguro = (pasa: boolean): Azar => ({ ...crearAzar(1), probabilidad: (p) => pasa && p > 0 });

/** Una partida con un banco de España sin capital y su crisis abierta. */
function conCrisis(cual = 1, queda = 0.2): { partida: Partida; hecho: Acontecimiento } {
  const partida = structuredClone(original);
  de(partida, 'ESP').banca.bancos[cual]!.capital *= queda;
  empezarCrisisBancarias(partida, 'ESP', partida.fecha, crearAzar(1));
  return { partida, hecho: partida.paises.ESP!.historial!.at(-1)! };
}
const elegir = (salida: SalidaBanco, panico = false, cual = 1) => {
  const { partida, hecho } = conCrisis(cual);
  const antes = structuredClone(partida);
  const hecha = responder(partida, 'ESP', hecho.id, { opcion: salida }, seguro(panico));
  return { partida, antes, hecho, hecha };
};

describe('la crisis de un banco', () => {
  it('empieza al quedarse con menos de la mitad del capital exigido: una por banco y con plazo', () => {
    const { partida, hecho } = conCrisis();
    expect(hecho).toMatchObject({ tipo: 'crisisBancaria', entidad: 1 });
    expect(estaAbierta(hecho)).toBe(true);
    expect(hecho.emergencia!.limite > partida.fecha).toBe(true);
    expect(partida.agenda).toHaveLength(1);
    // No se repite cada mes, y otro banco abre la suya.
    empezarCrisisBancarias(partida, 'ESP', partida.fecha, crearAzar(1));
    expect(partida.paises.ESP!.historial).toHaveLength(1);
    de(partida, 'ESP').banca.bancos[3]!.capital = 0;
    empezarCrisisBancarias(partida, 'ESP', partida.fecha, crearAzar(1));
    expect(partida.paises.ESP!.historial!.map((h) => h.entidad)).toEqual([1, 3]);
  });

  it('ninguna salida es gratis: o cuesta dinero, o cuesta crédito, empleos o riesgo de pánico', () => {
    const { partida, hecho } = conCrisis();
    const p = Object.fromEntries(
      SALIDAS_BANCO.map((salida) => [salida, preverBanco(partida, hecho, salida)!]),
    ) as Record<SalidaBanco, NonNullable<ReturnType<typeof preverBanco>>>;
    for (const salida of SALIDAS_BANCO) {
      expect(p[salida].popularidad, salida).toBeLessThan(0);
      expect(p[salida].confianza, salida).toBeLessThan(0);
      expect(p[salida].coste + p[salida].pagan, salida).toBeGreaterThan(0);
    }
    expect(p.inyectar.coste).toBe(p.nacionalizar.coste);
    expect(p.vender.coste).toBeLessThan(0.5 * p.inyectar.coste);
    expect(p.accionistas.coste).toBe(0);
    expect(p.accionistas.panico).toBeGreaterThan(3 * p.inyectar.panico);
    expect(p.caer.panico).toBeGreaterThan(p.accionistas.panico);
    expect(p.caer.credito).toBeGreaterThan(0);
    expect(p.caer.empleos).toBeGreaterThan(p.vender.empleos);
    // (Rescatarlo es lo que peor sienta de lo que cuesta dinero.)
    expect(p.inyectar.popularidad).toBeLessThan(p.nacionalizar.popularidad);
  });

  it('poner dinero público lo salva, sale de la tesorería y el banco arriesgará más', () => {
    const { partida, antes, hecho, hecha } = elegir('inyectar');
    expect(hecha).toBe(true);
    const [b, era] = [de(partida, 'ESP').banca.bancos[1]!, de(antes, 'ESP').banca.bancos[1]!];
    expect(estadoDe(b, de(partida, 'ESP').banca)).toBe('solido');
    expect(b.crisis).toBeUndefined();
    expect(b.riesgo).toBeGreaterThan(era.riesgo);
    expect(antes.paises.ESP!.tesoreria - partida.paises.ESP!.tesoreria).toBeCloseTo(hecho.coste);
    expect(hecho.coste).toBeGreaterThan(1e9);
    expect(partida.paises.ESP!.popularidad).toBeLessThan(antes.paises.ESP!.popularidad);
    expect(hecho.emergencia).toMatchObject({ cerrada: true, opcion: 'inyectar', panico: false });
    // Ya no se puede elegir otra cosa.
    expect(responder(partida, 'ESP', hecho.id, { opcion: 'caer' }, seguro(false))).toBe(false);
  });

  it('nacionalizado, es del Estado y sus beneficios van a la tesorería', () => {
    const { partida } = elegir('nacionalizar');
    const { banca } = de(partida, 'ESP');
    const b = banca.bancos[1]!;
    expect(b.publico).toBeGreaterThan(0);
    b.capital = 0.12 * prestado(b);
    const antes = partida.paises.ESP!.tesoreria;
    sistemaBanca([{ ritmo: 'mensual', fecha: '2010-02-01' }], partida, crearAzar(4));
    expect(partida.paises.ESP!.tesoreria).toBeGreaterThan(antes);
  });

  it('vendido, desaparece y el comprador queda más justo; si nadie puede, no se vende', () => {
    const { partida, antes, hecho } = elegir('vender');
    const { banca } = de(partida, 'ESP');
    expect(banca.bancos.map((b) => b.id)).toEqual([0, 2, 3, 4]);
    expect(sumar(banca.bancos, prestado)).toBeCloseTo(
      sumar(de(antes, 'ESP').banca.bancos, prestado),
      -3,
    );
    const compra = preverBanco(antes, hecho, 'vender')!.compra!;
    const solidez = (p: Partida): number =>
      solvencia(de(p, 'ESP').banca.bancos.find((b) => b.id === compra)!);
    expect(solidez(partida)).toBeLessThan(solidez(antes));
    const { partida: otra, hecho: suyo } = conCrisis();
    for (const b of de(otra, 'ESP').banca.bancos) b.capital *= 0.4;
    expect(preverBanco(otra, suyo, 'vender')).toBeNull();
    expect(responder(otra, 'ESP', suyo.id, { opcion: 'vender' }, seguro(false))).toBe(false);
    expect(estaAbierta(suyo)).toBe(true);
  });

  it('dejar caer uno grande arrastra a otros, y con pánico, más', () => {
    const calma = elegir('caer', false, 0);
    const panico = elegir('caer', true, 0);
    const capital = (p: Partida): number => {
      const bancos = de(p, 'ESP').banca.bancos.filter((b) => b.id !== 0);
      return (100 * sumar(bancos, (b) => b.capital)) / sumar(bancos, prestado);
    };
    const credito = (p: Partida): number => sumar(de(p, 'ESP').banca.bancos, prestadoEnCasa);
    expect(calma.partida.paises.ESP!.banca!.bancos).toHaveLength(4);
    expect(capital(calma.partida)).toBeLessThan(capital(calma.antes));
    expect(capital(panico.partida)).toBeLessThan(capital(calma.partida));
    expect(credito(calma.partida)).toBeLessThan(0.95 * credito(calma.antes));
    expect(de(calma.partida, 'ESP').economia.credito!.oferta).toBeLessThan(-0.05);
    expect(de(calma.partida, 'ESP').economia.paro).toBeGreaterThan(
      de(calma.antes, 'ESP').economia.paro,
    );
    expect(panico.hecho.emergencia!.panico).toBe(true);
    expect(panico.partida.paises.ESP!.popularidad).toBeLessThan(
      calma.partida.paises.ESP!.popularidad,
    );
  });

  it('sin decidir antes del plazo, el banco cae', () => {
    const { partida, hecho } = conCrisis();
    cerrarVencidas(partida, hecho.emergencia!.limite, seguro(false));
    expect(hecho.emergencia).toMatchObject({ cerrada: true });
    expect(hecho.emergencia!.opcion).toBeUndefined();
    expect(de(partida, 'ESP').banca.bancos.some((b) => b.id === 1)).toBe(false);
  });

  it('si solo queda uno y cae, abre otro con lo que funciona; con pocos, abren nuevos', () => {
    const { partida, hecho } = conCrisis();
    const { banca } = de(partida, 'ESP');
    banca.bancos = banca.bancos.filter((b) => b.id === 1);
    responder(partida, 'ESP', hecho.id, { opcion: 'caer' }, seguro(true));
    expect(banca.bancos).toHaveLength(1);
    expect(banca.bancos[0]!.id).toBe(2);
    expect(estadoDe(banca.bancos[0]!, banca)).toBe('solido');
    const credito = sumar(banca.bancos, prestadoEnCasa);
    abrirBanco(banca, seguro(true));
    expect(banca.bancos.map((b) => b.id)).toEqual([2, 3]);
    expect(sumar(banca.bancos, prestadoEnCasa)).toBeCloseTo(credito, -3);
  });

  it('la IA decide al momento; sin quien le preste, rescata menos', () => {
    const { partida, hecho } = conCrisis();
    const cuenta = (cerrado: boolean): number => {
      const azar = crearAzar(9);
      partida.paises.ESP!.mercado!.cerrado = cerrado;
      return Array.from({ length: 300 }, () =>
        salidaDeLaIaAnteUnBanco(partida, hecho, azar),
      ).filter((s) => s === 'inyectar' || s === 'nacionalizar').length;
    };
    expect(cuenta(true)).toBeLessThan(0.6 * cuenta(false));
    de(partida, 'FRA').banca.bancos[0]!.capital = 0;
    empezarCrisisBancarias(partida, 'FRA', partida.fecha, crearAzar(2));
    const suyo = partida.paises.FRA!.historial!.find((h) => h.tipo === 'crisisBancaria')!;
    // (La de uno grande sigue abierta hasta su plazo, por si otro país le presta el dinero.)
    expect(suyo.intensidad).toBeGreaterThanOrEqual(4);
    expect(estaAbierta(suyo)).toBe(true);
    cerrarVencidas(partida, suyo.emergencia!.limite, crearAzar(2));
    expect(estaAbierta(suyo)).toBe(false);
    expect(suyo.emergencia!.opcion).toBeDefined();
    de(partida, 'KEN').banca.bancos[2]!.capital = 0;
    empezarCrisisBancarias(partida, 'KEN', partida.fecha, crearAzar(2));
    const pequena = partida.paises.KEN!.historial!.at(-1)!;
    expect(pequena.emergencia!.opcion).toBeDefined();
  });

  it('un préstamo de otro país a tiempo salva a un banco grande', () => {
    const partida = structuredClone(original);
    de(partida, 'PRT').banca.bancos[0]!.capital *= 0.25;
    empezarCrisisBancarias(partida, 'PRT', partida.fecha, crearAzar(2));
    const hecho = partida.paises.PRT!.historial!.at(-1)!;
    expect(estaAbierta(hecho)).toBe(true);
    const dinero = prestamoMaximo(partida, 'ESP', 'PRT');
    expect(decidirBanca(partida, 'ESP', { tipo: 'prestar', pais: 'PRT', dinero })).toBe(true);
    expect(hecho.emergencia).toMatchObject({ cerrada: true, prestamo: 'ESP' });
    const { banca } = de(partida, 'PRT');
    expect(estadoDe(banca.bancos[0]!, banca)).toBe('solido');
    expect(banca.bancos[0]!.crisis).toBeUndefined();
  });
});

describe('el contagio', () => {
  it('una crisis bancaria se contagia a los socios con mucha exposición', () => {
    const { partida, antes, hecho } = elegir('caer', true, 0);
    const pierde = (id: string): number => {
      const capital = (p: Partida): number => sumar(de(p, id).banca.bancos, (b) => b.capital);
      return 1 - capital(partida) / capital(antes);
    };
    expect(pierde('PRT')).toBeGreaterThan(0.01);
    expect(pierde('PRT')).toBeGreaterThan(3 * pierde('JPN'));
    expect(dineroEn(de(antes, 'JPN').banca, 'ESP')).toBeLessThan(
      dineroEn(de(antes, 'DEU').banca, 'ESP'),
    );
    expect(hecho.contagia!.length).toBeGreaterThan(1);
    expect(hecho.contagia!.map((c) => c.pais)).toContain('DEU');
  });

  it('también cuando un país deja de pagar o se hunde su moneda, y solo una vez', () => {
    const partida = structuredClone(original);
    const hecho = {
      ...conCrisis().hecho,
      id: 'h99',
      tipo: 'impago' as const,
      pais: 'GRC',
      fecha: '2010-01-15',
    };
    partida.paises.GRC!.historial = [hecho];
    const capital = (): number => sumar(de(partida, 'CYP').banca.bancos, (b) => b.capital);
    const antes = capital();
    contagiarSucesos(partida, '2010-01-01', '2010-02-01');
    const tras = capital();
    expect(tras).toBeLessThan(0.95 * antes);
    contagiarSucesos(partida, '2010-01-01', '2010-02-01');
    expect(capital()).toBe(tras);
    const nota = partida.paises.CYP!.historial!.at(-1)!;
    expect(nota).toMatchObject({ tipo: 'contagio', para: { pais: 'GRC', tipo: 'impago' } });
    expect(nota.dinero).toBeGreaterThan(0);
  });

  it('quien ha sacado su dinero a tiempo pierde menos', () => {
    const pierde = (saca: boolean): number => {
      const { partida, hecho } = conCrisis();
      if (saca) decidirBanca(partida, 'PRT', { tipo: 'exposicion', pais: 'ESP' });
      const capital = (): number => sumar(de(partida, 'PRT').banca.bancos, (b) => b.capital);
      const antes = capital();
      contagiar(partida, hecho, 0.2);
      return antes - capital();
    };
    expect(pierde(true)).toBeLessThan(0.6 * pierde(false));
  });
});

describe('protegerse o ayudar', () => {
  it('sacar el dinero de un país tiene pérdidas, más si ya está en crisis, y allí falta crédito', () => {
    const partida = structuredClone(original);
    const tranquilo = preverExposicion(partida, 'ESP', 'PRT')!;
    de(partida, 'PRT').banca.bancos[0]!.capital = 0;
    const tarde = preverExposicion(partida, 'ESP', 'PRT')!;
    expect(tarde.saca).toBeCloseTo(tranquilo.saca);
    expect(tarde.pierde).toBeGreaterThan(3 * tranquilo.pierde);
    const { exposicion } = de(partida, 'ESP').banca;
    const parte = exposicion.PRT!;
    expect(decidirBanca(partida, 'ESP', { tipo: 'exposicion', pais: 'PRT' })).toBe(true);
    expect(exposicion.PRT!).toBeLessThan(0.6 * parte);
    expect(Object.values(exposicion).reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    expect(partida.paises.PRT!.economia!.credito!.oferta).toBeLessThan(0);
    // Hasta dentro de tres meses no se puede repetir; ni consigo mismo ni donde no hay dinero.
    expect(decidirBanca(partida, 'ESP', { tipo: 'exposicion', pais: 'PRT' })).toBe(false);
    expect(preverExposicion(partida, 'ESP', 'ESP')).toBeNull();
    expect(preverExposicion(partida, 'ESP', 'XXX')).toBeNull();
  });

  it('garantizar los ahorros frena el pánico, pero sube la prima y lo que se paga si cae un banco', () => {
    const { partida, hecho } = conCrisis();
    const sin = preverBanco(partida, hecho, 'caer')!;
    expect(decidirBanca(partida, 'ESP', { tipo: 'garantia', activa: true })).toBe(true);
    expect(decidirBanca(partida, 'ESP', { tipo: 'garantia', activa: true })).toBe(false);
    const con = preverBanco(partida, hecho, 'caer')!;
    expect(con.panico).toBeLessThan(0.5 * sin.panico);
    expect(con.coste).toBeCloseTo(2 * sin.coste, -1);
    const antes = partida.paises.ESP!.mercado!.recargo;
    sistemaBanca([{ ritmo: 'mensual', fecha: '2010-02-01' }], partida, crearAzar(3));
    expect(partida.paises.ESP!.mercado!.recargo).toBeGreaterThan(antes + 0.3);
    expect(decidirBanca(partida, 'ESP', { tipo: 'garantia', activa: false })).toBe(true);
  });

  it('prestar a un país en crisis salva a sus bancos; se cobra con intereses o se pierde', () => {
    const partida = structuredClone(original);
    expect(prestamoMaximo(partida, 'ESP', 'PRT')).toBe(0);
    de(partida, 'PRT').banca.bancos[0]!.capital = 0;
    const maximo = prestamoMaximo(partida, 'ESP', 'PRT');
    expect(maximo).toBeGreaterThan(1e9);
    expect(maximo).toBeLessThanOrEqual(0.02 * pibNominal(de(partida, 'ESP').economia));
    const { tesoreria } = partida.paises.ESP!;
    const deuda = partida.paises.PRT!.presupuesto!.deuda;
    const falta = agujeroDelPais(partida, 'PRT');
    expect(decidirBanca(partida, 'ESP', { tipo: 'prestar', pais: 'PRT', dinero: 1e15 })).toBe(true);
    expect(tesoreria - partida.paises.ESP!.tesoreria).toBeCloseTo(maximo, -1);
    expect(partida.paises.PRT!.presupuesto!.deuda - deuda).toBeCloseTo(maximo, -1);
    const banca = de(partida, 'PRT').banca;
    expect(sumar(banca.bancos, (b) => agujeroDe(banca, b))).toBeLessThan(falta);
    expect(partida.paises.PRT!.ayudadoPor!.ESP).toBe(2);
    // Al cabo de cinco años, vuelve con intereses.
    const prestada = partida.paises.ESP!.tesoreria;
    const otra = structuredClone(partida);
    for (let mes = 1; mes <= 60; mes++) {
      const fecha = `${2010 + Math.floor(mes / 12)}-${String((mes % 12) + 1).padStart(2, '0')}-01`;
      cobrarPrestamos(partida, 'ESP', fecha);
    }
    expect(partida.paises.ESP!.prestamos).toEqual([]);
    expect(partida.paises.ESP!.tesoreria - prestada).toBeCloseTo(1.15 * maximo, -4);
    // Y si deja de pagar, se pierde la mayor parte.
    otra.paises.PRT!.mercado!.programa = { tipo: 'impago', meses: 12, tipoInteres: 0.05 };
    cobrarPrestamos(otra, 'ESP', '2010-02-01');
    expect(otra.paises.ESP!.tesoreria - prestada).toBeCloseTo(0.4 * maximo, -4);
    expect(otra.paises.ESP!.historial!.at(-1)!.tipo).toBe('prestamoPerdido');
    expect(decidirBanca(partida, 'ESP', { tipo: 'prestar', pais: 'PRT', dinero: NaN })).toBe(false);
  });

  it('la IA también se protege o ayuda cuando tiene mucho dinero en un país en crisis', () => {
    const partida = structuredClone(original);
    protegerComoIa(partida, 'PRT', seguro(true));
    expect(partida.paises.PRT!.historial ?? []).toHaveLength(0);
    de(partida, 'ESP').banca.bancos[0]!.capital = 0;
    protegerComoIa(partida, 'PRT', seguro(true));
    protegerComoIa(partida, 'DEU', seguro(true));
    const hace = (id: string) => (partida.paises[id]!.historial ?? []).map((h) => h.tipo);
    expect(hace('PRT')).toEqual(['exposicionReducida']);
    expect(['prestamoBancos', 'exposicionReducida']).toContain(hace('DEU')[0]);
  });
});
