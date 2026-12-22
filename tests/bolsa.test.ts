/** Las bolsas, el dinero del Estado en ellas y la banca pública (tarea f28-t3). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { Acontecimiento, PaisConDatos } from '../src/sim/acontecimientos';
import { crearAzar, type Azar } from '../src/sim/azar';
import { mesDeLaBanca, prestado, prestadoEnCasa, sumar, type Banca } from '../src/sim/banca';
import { creditoDelPais, parteDecidida, ponerMeta, publicaComoIa } from '../src/sim/banca-publica';
import {
  cambioDe,
  excesoDe,
  MEDIDAS_BOLSA,
  mesDeLasBolsas,
  preverMedida,
  riesgoDeDesplome,
  valorDe,
  type Bolsa,
  type MedidaBolsa,
} from '../src/sim/bolsa';
import { pibNominal } from '../src/sim/economia';
import { sumarMeses } from '../src/sim/efectos';
import {
  cambioEntre,
  cobrarDividendos,
  compraMaxima,
  invertir,
  invertirComoIa,
  preverInversion,
  preverVentaDeBanco,
  totalInvertido,
  valorInvertido,
} from '../src/sim/inversion';
import { crearPartida, type Partida } from '../src/sim/partida';
import { decidirBanca } from '../src/sim/politica-bancaria';
import { preverRegulacion } from '../src/sim/regulacion';
import { cerrarVencidas, estaAbierta, responder } from '../src/sim/respuestas';

const leer = (ruta: string) => JSON.parse(readFileSync(resolve(ruta), 'utf8'));
const paises = leer('public/data/paises-2010.json') as ConjuntoPaises;
const original = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 3 },
  paises.paises,
  leer('public/data/gobiernos-2010.json').paises,
);
const nueva = (): Partida => structuredClone(original);
const de = (partida: Partida, id: string) =>
  partida.paises[id] as PaisConDatos & { banca: Banca; bolsa: Bolsa };
/** Un azar sin ruido, en el que lo que puede pasar siempre (o nunca) pasa. */
const quieto = (pasa = false): Azar => ({
  ...crearAzar(1),
  probabilidad: (p) => pasa && p > 0,
  normal: () => 0,
});
/** Unos meses de las bolsas, sin nada más. */
const pasar = (partida: Partida, meses: number, azar: Azar): void => {
  for (let i = 0; i < meses; i++) {
    partida.fecha = sumarMeses(partida.fecha, 1);
    mesDeLasBolsas(partida, partida.fecha, azar);
  }
};
/** España, con su bolsa desplomada y el suceso abierto. */
function conDesplome(): { partida: Partida; hecho: Acontecimiento } {
  const partida = nueva();
  const { bolsa } = de(partida, 'ESP');
  bolsa.indice = 0.7;
  bolsa.serie = [1000, 950, 700];
  mesDeLasBolsas(partida, '2010-02-01', quieto());
  return {
    partida,
    hecho: partida.paises.ESP!.historial!.find((h) => h.tipo === 'desplomeBolsa')!,
  };
}

describe('las bolsas', () => {
  it('tienen bolsa los países que la tenían, con lo que valían sus empresas', () => {
    const { bolsa, economia } = de(original, 'ESP');
    expect(bolsa.serie).toEqual([1000]);
    expect(valorDe(bolsa) / pibNominal(economia)).toBeCloseTo(0.96, 1);
    expect(original.paises.PRK!.bolsa).toBeUndefined();
    expect(original.paises.CUB!.bolsa).toBeUndefined();
    const con = Object.values(original.paises).filter((e) => e.bolsa).length;
    expect(con).toBeGreaterThan(120);
    expect(con).toBeLessThan(200);
  });

  it('siguen a la economía: con más confianza valen más; con tipos o prima más altos, menos', () => {
    const { bolsa, economia, banca } = de(nueva(), 'ESP');
    const cara = (cambio: object): number => excesoDe(bolsa, { ...economia, ...cambio }, banca);
    // (Si vale más de lo que indica el índice, el índice está barato: exceso negativo.)
    expect(cara({ confianzaEmpresas: economia.confianzaEmpresas + 10 })).toBeLessThan(-0.05);
    expect(cara({ primaRiesgo: economia.primaReferencia + 3 })).toBeGreaterThan(0.05);
    expect(
      cara({ monetaria: { ...economia.monetaria!, efecto: economia.monetaria!.efecto + 2 } }),
    ).toBeGreaterThan(0.04);
  });

  it('barata, sube poco a poco; cara, puede desplomarse', () => {
    const partida = nueva();
    const { bolsa, economia, banca } = de(partida, 'ESP');
    bolsa.indice = 0.8;
    bolsa.serie = [800];
    pasar(partida, 12, quieto());
    expect(bolsa.indice).toBeGreaterThan(0.88);
    expect(riesgoDeDesplome(bolsa, economia, banca)).toBe(0);
    bolsa.indice = 1.6;
    expect(riesgoDeDesplome(bolsa, economia, banca)).toBeGreaterThan(0.2);
    bolsa.serie.push(1600);
    mesDeLasBolsas(partida, sumarMeses(partida.fecha, 1), quieto(true));
    expect(cambioDe(bolsa, 1)).toBeLessThan(-0.2);
  });

  it('un impago la hunde, y la caída de una grande arrastra a las demás', () => {
    const partida = nueva();
    const hecho = { ...conDesplome().hecho, tipo: 'impago' as const, pais: 'USA' };
    partida.paises.USA!.historial = [{ ...hecho, fecha: '2010-01-15' }];
    mesDeLasBolsas(partida, '2010-02-01', quieto());
    const cae = (id: string): number => de(partida, id).bolsa.ultimo;
    expect(cae('USA')).toBeLessThan(-0.25);
    expect(cae('DEU')).toBeLessThan(-0.02);
    const otra = nueva();
    otra.paises.CYP!.historial = [{ ...hecho, pais: 'CYP', fecha: '2010-01-15' }];
    mesDeLasBolsas(otra, '2010-02-01', quieto());
    expect(Math.abs(de(otra, 'DEU').bolsa.ultimo)).toBeLessThan(0.01);
  });

  it('si cae mucho en tres meses, hay un desplome con plazo y la economía pierde confianza', () => {
    const { partida, hecho } = conDesplome();
    expect(hecho.bolsa!.cae).toBeGreaterThan(0.25);
    expect(estaAbierta(hecho)).toBe(true);
    expect(de(partida, 'ESP').bolsa.caida!.ritmo).toBeLessThan(0);
    const sin = nueva();
    const con = nueva();
    de(con, 'ESP').bolsa.caida = { meses: 1, ritmo: -0.2 };
    for (const p of [sin, con]) mesDeLasBolsas(p, '2010-02-01', quieto());
    expect(de(con, 'ESP').economia.confianzaEmpresas).toBeLessThan(
      de(sin, 'ESP').economia.confianzaEmpresas - 1,
    );
  });
});

describe('las medidas en un desplome', () => {
  const cae = (medida: MedidaBolsa | null, falla = false): number => {
    const { partida, hecho } = conDesplome();
    if (medida) responder(partida, 'ESP', hecho.id, { opcion: medida }, quieto(falla));
    else cerrarVencidas(partida, hecho.emergencia!.limite, quieto());
    const antes = de(partida, 'ESP').bolsa.indice;
    pasar(partida, 5, quieto());
    return de(partida, 'ESP').bolsa.indice / antes - 1;
  };

  it('si funcionan, cae menos que sin hacer nada; si fallan, no sirven o lo empeoran', () => {
    const nada = cae('esperar');
    expect(nada).toBeLessThan(-0.1);
    expect(cae(null)).toBeCloseTo(nada, 5);
    for (const medida of ['prohibirCortos', 'comprarAcciones', 'suspender'] as const) {
      expect(cae(medida), medida).toBeGreaterThan(nada + 0.03);
    }
    expect(cae('prohibirCortos', true)).toBeLessThanOrEqual(nada);
    expect(cae('suspender', true)).toBeLessThan(nada - 0.02);
  });

  it('ninguna es gratis: dinero, inversores que se marchan, confianza o la caída entera', () => {
    const { partida } = conDesplome();
    const p = Object.fromEntries(
      MEDIDAS_BOLSA.map((m) => [m, preverMedida(partida, 'ESP', m)!]),
    ) as Record<MedidaBolsa, NonNullable<ReturnType<typeof preverMedida>>>;
    expect(p.comprarAcciones.coste).toBeGreaterThan(1e10);
    expect(p.esperar.cae).toBe(p.esperar.sin);
    expect(p.suspender.confianza).toBeLessThan(-1);
    for (const m of ['prohibirCortos', 'comprarAcciones', 'suspender'] as const) {
      expect(p[m].falla).toBeGreaterThan(0.1);
      expect(p[m].cae).toBeLessThan(p[m].sin);
    }
    const { partida: otra, hecho } = conDesplome();
    responder(otra, 'ESP', hecho.id, { opcion: 'prohibirCortos' }, quieto());
    expect(de(otra, 'ESP').bolsa.castigo).toBeGreaterThan(0);
    expect(de(otra, 'ESP').bolsa.medidas!.prohibirCortos).toBe('2010-07-01');
  });

  it('las acciones que compra son del Estado; suspendida, no se compra ni se vende', () => {
    const { partida, hecho } = conDesplome();
    const { tesoreria } = partida.paises.ESP!;
    responder(partida, 'ESP', hecho.id, { opcion: 'comprarAcciones' }, quieto());
    expect(tesoreria - partida.paises.ESP!.tesoreria).toBeCloseTo(hecho.coste, -1);
    expect(valorInvertido(partida, 'ESP', 'ESP')).toBeGreaterThan(0.95 * hecho.coste);
    const { partida: otra, hecho: suyo } = conDesplome();
    responder(otra, 'ESP', suyo.id, { opcion: 'suspender' }, quieto());
    expect(compraMaxima(otra, 'ESP', 'ESP')).toBe(0);
    const antes = de(otra, 'ESP').bolsa.indice;
    mesDeLasBolsas(otra, '2010-01-20', quieto());
    expect(de(otra, 'ESP').bolsa.indice).toBe(antes);
  });

  it('la IA también decide, al momento', () => {
    const partida = nueva();
    const { bolsa } = de(partida, 'FRA');
    bolsa.indice = 0.7;
    bolsa.serie = [1000, 700];
    mesDeLasBolsas(partida, '2010-02-01', quieto());
    const hecho = partida.paises.FRA!.historial!.find((h) => h.tipo === 'desplomeBolsa')!;
    expect(hecho.emergencia).toMatchObject({ cerrada: true });
    expect(MEDIDAS_BOLSA).toContain(hecho.emergencia!.opcion);
    expect(bolsa.crisis).toBeUndefined();
  });
});

describe('el dinero del Estado en bolsa', () => {
  it('comprar en bolsa puede hacer perder dinero al Estado', () => {
    const partida = nueva();
    const { tesoreria } = partida.paises.ESP!;
    expect(invertir(partida, 'ESP', 'USA', 2e10)).toBe(true);
    expect(partida.paises.ESP!.tesoreria).toBeCloseTo(tesoreria - 2e10, -1);
    de(partida, 'USA').bolsa.indice *= 0.6;
    const { valor, pagado } = totalInvertido(partida, 'ESP');
    expect(valor).toBeLessThan(0.62 * pagado);
    const previsto = preverInversion(partida, 'ESP', 'USA', -Infinity)!;
    expect(previsto.gana).toBeLessThan(-7e9);
    expect(previsto.popularidad).toBeLessThan(0);
    expect(invertir(partida, 'ESP', 'USA', -Infinity)).toBe(true);
    expect(partida.paises.ESP!.cartera).toEqual({});
    expect(partida.paises.ESP!.tesoreria).toBeLessThan(tesoreria - 7e9);
    const nota = partida.paises.ESP!.historial!.at(-1)!;
    expect(nota).toMatchObject({ tipo: 'accionesVendidas', para: { pais: 'USA' } });
    expect(nota.danos).toBeGreaterThan(7e9);
  });

  it('comprar sube el precio y vender lo baja: entrar y salir enseguida cuesta dinero', () => {
    const partida = nueva();
    const { tesoreria } = partida.paises.ESP!;
    const antes = de(partida, 'PRT').bolsa.indice;
    const maximo = compraMaxima(partida, 'ESP', 'PRT');
    invertir(partida, 'ESP', 'PRT', 1e15);
    expect(tesoreria - partida.paises.ESP!.tesoreria).toBeCloseTo(maximo, -1);
    expect(de(partida, 'PRT').bolsa.indice).toBeGreaterThan(1.03 * antes);
    expect(compraMaxima(partida, 'ESP', 'PRT')).toBeLessThan(0.1 * maximo);
    invertir(partida, 'ESP', 'PRT', -Infinity);
    expect(partida.paises.ESP!.tesoreria).toBeLessThan(tesoreria - 0.005 * maximo);
    expect(de(partida, 'PRT').bolsa.indice).toBeLessThan(1.02 * antes);
  });

  it('se vende una parte, da dividendos y cuenta la moneda del otro país', () => {
    const partida = nueva();
    invertir(partida, 'ESP', 'BRA', 1e10);
    const todo = valorInvertido(partida, 'ESP', 'BRA');
    invertir(partida, 'ESP', 'BRA', -todo / 4);
    expect(partida.paises.ESP!.cartera!.BRA!.pagado).toBeCloseTo(0.75e10, -7);
    const { tesoreria } = partida.paises.ESP!;
    cobrarDividendos(partida, 'ESP');
    expect(partida.paises.ESP!.tesoreria).toBeGreaterThan(tesoreria + 1e7);
    const antes = valorInvertido(partida, 'ESP', 'BRA');
    partida.monedas!.BRA!.valor -= 0.3;
    expect(cambioEntre(partida, 'BRA', 'ESP')).toBeCloseTo(Math.exp(-0.3), 5);
    expect(valorInvertido(partida, 'ESP', 'BRA')).toBeCloseTo(antes * Math.exp(-0.3), -3);
  });

  it('no se compra donde no hay bolsa, ni se vende lo que no se tiene, ni con datos raros', () => {
    const partida = nueva();
    expect(invertir(partida, 'ESP', 'PRK', 1e9)).toBe(false);
    expect(invertir(partida, 'ESP', 'USA', -1e9)).toBe(false);
    expect(invertir(partida, 'ESP', 'USA', NaN)).toBe(false);
    expect(invertir(partida, 'ESP', 'XXX', 1e9)).toBe(false);
    expect(partida.paises.ESP!.cartera).toBeUndefined();
  });

  it('un banco nacionalizado se vende con ganancia o con pérdida, según cómo vaya', () => {
    const vender = (cambiar: (p: Partida) => void) => {
      const partida = nueva();
      const { banca } = de(partida, 'ESP');
      const b = banca.bancos[1]!;
      Object.assign(b, { publico: 0.8 * b.capital, beneficio: 0.1 * b.capital });
      b.capital = 0.08 * prestado(b);
      cambiar(partida);
      return { partida, previsto: preverVentaDeBanco(partida, 'ESP', 1) };
    };
    const bien = vender(() => {});
    expect(bien.previsto!.precio).toBeGreaterThan(bien.previsto!.puesto);
    const { tesoreria } = bien.partida.paises.ESP!;
    expect(decidirBanca(bien.partida, 'ESP', { tipo: 'venderBanco', banco: 1 })).toBe(true);
    expect(bien.partida.paises.ESP!.tesoreria).toBeCloseTo(tesoreria + bien.previsto!.precio, -1);
    expect(de(bien.partida, 'ESP').banca.bancos[1]!.publico).toBeUndefined();
    expect(decidirBanca(bien.partida, 'ESP', { tipo: 'venderBanco', banco: 1 })).toBe(false);
    const mal = vender((p) => {
      de(p, 'ESP').banca.bancos[1]!.beneficio *= -1;
      de(p, 'ESP').bolsa.indice = 0.6;
    });
    expect(mal.previsto!.precio).toBeLessThan(0.4 * mal.previsto!.puesto);
    expect(mal.previsto!.popularidad).toBeLessThan(0);
    // Sin capital, no lo quiere nadie.
    const nadie = vender((p) => {
      de(p, 'ESP').banca.bancos[1]!.capital *= 0.3;
    });
    expect(nadie.previsto).toBeNull();
  });

  it('la IA invierte fuera lo que le sobra y vende si le falta', () => {
    const partida = nueva();
    const { presupuesto, economia } = de(partida, 'NOR');
    partida.paises.NOR!.tesoreria = 0.2 * pibNominal(economia);
    presupuesto.transversales.intereses = -0.3 * pibNominal(economia);
    invertirComoIa(partida, 'NOR', quieto(true));
    expect(Object.keys(partida.paises.NOR!.cartera!)).toHaveLength(1);
    presupuesto.transversales.intereses = 0.5 * pibNominal(economia);
    invertirComoIa(partida, 'NOR', quieto(true));
    expect(partida.paises.NOR!.cartera).toEqual({});
  });
});

describe('la banca pública', () => {
  const anios = (parte: number, meses: number, falta: boolean): PaisConDatos & { banca: Banca } => {
    const estado = de(nueva(), 'ESP');
    if (falta) for (const b of estado.banca.bancos) b.capital *= 0.55;
    ponerMeta(estado.banca, estado.economia, parte);
    let cuesta = 0;
    for (let i = 0; i < meses; i++) cuesta -= mesDeLaBanca(estado.banca, estado.economia);
    estado.tesoreria = -cuesta;
    return estado;
  };

  it('presta lo que se decide, poco a poco, y cuesta dinero: capital y pérdidas', () => {
    const { banca, economia, tesoreria } = anios(0.1, 36, false);
    expect(parteDecidida(banca, economia)).toBeCloseTo(0.1, 1);
    expect(banca.publica!.creditos / creditoDelPais(banca)).toBeGreaterThan(0.07);
    expect(banca.publica!.resultado).toBeLessThan(0);
    expect(banca.publica!.coste).toBeGreaterThan(0.1 * banca.publica!.creditos);
    expect(tesoreria).toBeCloseTo(-banca.publica!.coste, -3);
  });

  it('si los demás no prestan, hay más crédito; si prestan, sobre todo les quita clientes', () => {
    const gana = (falta: boolean): number => {
      const con = creditoDelPais(anios(0.12, 24, falta).banca);
      return con / creditoDelPais(anios(0, 24, falta).banca) - 1;
    };
    expect(gana(true)).toBeGreaterThan(0.04);
    expect(gana(false)).toBeLessThan(0.6 * gana(true));
    const quita = anios(0.12, 24, false).banca;
    const sin = anios(0, 24, false).banca;
    expect(sumar(quita.bancos, prestadoEnCasa)).toBeLessThan(sumar(sin.bancos, prestadoEnCasa));
  });

  it('se decide como el resto, con su espera, y al cerrarla deja de prestar', () => {
    const partida = nueva();
    const { banca, economia } = de(partida, 'ESP');
    expect(decidirBanca(partida, 'ESP', { tipo: 'publica', parte: 0.05 })).toBe(true);
    expect(partida.paises.ESP!.historial!.at(-1)!.tipo).toBe('bancaPublica');
    expect(decidirBanca(partida, 'ESP', { tipo: 'publica', parte: 0.1 })).toBe(false);
    for (let i = 0; i < 12; i++) mesDeLaBanca(banca, economia);
    partida.fecha = '2011-01-01';
    expect(decidirBanca(partida, 'ESP', { tipo: 'publica', parte: 0 })).toBe(true);
    for (let i = 0; i < 72; i++) mesDeLaBanca(banca, economia);
    expect(banca.publica).toBeUndefined();
    expect(decidirBanca(partida, 'ESP', { tipo: 'publica', parte: NaN })).toBe(false);
  });

  it('la previsión enseña el crédito de más y lo que costará, sin tocar la partida', () => {
    const partida = nueva();
    const antes = structuredClone(partida.paises.ESP);
    const con = preverRegulacion(partida, 'ESP', { publica: 0.1 }).at(-1)!;
    const sin = preverRegulacion(partida, 'ESP', null).at(-1)!;
    expect(con.credito!).toBeGreaterThan(sin.credito!);
    expect(con.bancaPublica).toBeGreaterThan(1e9);
    expect(sin.bancaPublica).toBe(0);
    expect(partida.paises.ESP).toEqual(antes);
  });

  it('la IA la abre cuando falta crédito y la cierra cuando sobra', () => {
    const partida = nueva();
    const { banca, economia } = de(partida, 'ITA');
    publicaComoIa(partida, 'ITA', quieto(true));
    expect(banca.publica).toBeUndefined();
    economia.credito!.oferta = -0.06;
    publicaComoIa(partida, 'ITA', quieto(true));
    expect(banca.publica!.meta).toBeGreaterThan(0);
    economia.credito!.oferta = 0.01;
    partida.fecha = '2011-01-01';
    publicaComoIa(partida, 'ITA', quieto(true));
    expect(banca.publica!.meta).toBe(0);
  });
});
