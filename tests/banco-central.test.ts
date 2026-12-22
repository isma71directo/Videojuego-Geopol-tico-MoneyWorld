/** El banco central: los tipos, la inflación y la credibilidad (tarea f26-t1). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar } from '../src/sim/azar';
import {
  avanzarCredibilidad,
  bancoDelPais,
  cambiarCredibilidad,
  crearDinero,
  desvioDeLaIa,
  dineroPosible,
  faltanBancos,
  llevarTipos,
  miembrosDe,
  movimiento,
  papelDe,
  PERFILES,
  pesosDe,
  ponerBancos,
  ponerTipo,
  reunirUnion,
  resultadoDeLaVotacion,
  situacionDe,
  tipoDeLaRegla,
  UNIONES,
  votarTipos,
  type BancoCentral,
} from '../src/sim/banco-central';
import config from '../src/sim/config/banco-central.json';
import { avanzarMes, pibNominal } from '../src/sim/economia';
import { desempaquetar, JUEGO } from '../src/sim/guardado';
import { crearPartida, FORMATO_PARTIDA, type Partida } from '../src/sim/partida';
import { sistemaBancoCentral } from '../src/sim/politica-monetaria';
import { simular } from '../src/sim/prevision';

const leer = (ruta: string) => JSON.parse(readFileSync(resolve(ruta), 'utf8'));
const paises = leer('public/data/paises-2010.json') as ConjuntoPaises;
const gobiernos = leer('public/data/gobiernos-2010.json').paises;

const original = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 3 },
  paises.paises,
  gobiernos,
);
const nueva = (): Partida => structuredClone(original);

/** Una economía sola con su banco: `meses` meses con los tipos que se digan (sin moverse). */
function conTipo(id: string, meses: number, cambio: number, retocar?: (b: BancoCentral) => void) {
  const partida = nueva();
  const { economia } = partida.paises[id]!;
  const banco = partida.bancos![bancoDelPais(id, {})]!;
  retocar?.(banco);
  ponerTipo(banco, banco.tipo + cambio, '2010-01-01');
  for (let m = 0; m < meses; m++) {
    llevarTipos(economia!, banco, papelDe(id, {}) !== 'propio');
    avanzarMes(economia!);
  }
  return economia!;
}

/** Los meses de la partida, solo con los bancos centrales y la economía. */
function avanzar(partida: Partida, meses: number, semilla = 5): void {
  const azar = crearAzar(semilla);
  for (let m = 1; m <= meses; m++) {
    const fecha = `${2010 + Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, '0')}-01`;
    partida.fecha = fecha;
    sistemaBancoCentral([{ ritmo: 'mensual', fecha }], partida, azar);
    for (const { economia } of Object.values(partida.paises)) if (economia) avanzarMes(economia);
  }
}

describe('de quién es cada banco central', () => {
  it('los 16 países del euro de 2010 comparten el BCE, y nadie está en dos sitios', () => {
    expect(miembrosDe('EUR', {})).toHaveLength(16);
    for (const id of ['ESP', 'DEU', 'GRC', 'SVK']) {
      expect(bancoDelPais(id, {})).toBe('EUR');
      expect(papelDe(id, {})).toBe('union');
    }
    // Estonia entra en 2011: en 2010 aún sigue al euro sin voto.
    expect(papelDe('EST', {})).toBe('sigue');
    const todos = [
      ...UNIONES.flatMap((u) => [...miembrosDe(u, {})]),
      ...Object.values(config.siguen).flat(),
    ];
    expect(new Set(todos).size).toBe(todos.length);
    for (const id of todos) expect(paises.paises[id], id).toBeDefined();
  });

  it('los que usan el dólar siguen a la Reserva Federal, y los demás tienen el suyo', () => {
    expect(bancoDelPais('ECU', {})).toBe('USA');
    expect(papelDe('ECU', {})).toBe('sigue');
    expect(bancoDelPais('MEX', {})).toBe('MEX');
    expect(papelDe('MEX', {})).toBe('propio');
    // (El que sigue a otro nunca sigue a uno que, a su vez, sigue a un tercero.)
    for (const banco of Object.keys(config.siguen))
      expect(banco in config.uniones || papelDe(banco, {}) === 'propio', banco).toBe(true);
  });

  it('todos los países con economía tienen tipos, objetivo y credibilidad al empezar', () => {
    const { bancos, paises: estados } = nueva();
    for (const [id, { economia }] of Object.entries(estados)) {
      if (!economia) continue;
      const banco = bancos![bancoDelPais(id, {})]!;
      expect(banco, id).toBeDefined();
      expect(economia.monetaria, id).toMatchObject({ tipo: banco.tipo, tipo2010: banco.tipo });
      expect(banco.tipo).toBeGreaterThanOrEqual(0);
      expect(banco.tipo).toBeLessThanOrEqual(config.tipoInicialMaximo);
      expect(banco.credibilidad).toBeGreaterThan(0);
      expect(banco.credibilidad).toBeLessThan(1);
    }
  });

  it('en 2010 el banco central de una democracia decide solo, y el de China o Venezuela, no', () => {
    const bancos = nueva().bancos!;
    for (const id of ['EUR', 'USA', 'GBR', 'JPN', 'MEX', 'SWE'])
      expect(bancos[id]!.independiente, id).toBe(true);
    for (const id of ['CHN', 'VEN', 'SAU', 'ARG', 'VNM'])
      expect(bancos[id]!.independiente, id).toBe(false);
    expect(bancos.EUR!.credibilidad).toBeGreaterThan(bancos.VEN!.credibilidad + 0.4);
  });
});

describe('subir y bajar los tipos', () => {
  it('subir los tipos reduce la inflación y el crecimiento, con retraso (prueba del GDD)', () => {
    const diferencia = (meses: number) => {
      const igual = conTipo('CHN', meses, 0);
      const alto = conTipo('CHN', meses, 4);
      return {
        inflacion: (alto.inflacion - igual.inflacion) * 100,
        pib: alto.pib / igual.pib - 1,
        paro: (alto.paro - igual.paro) * 100,
      };
    };
    const [mes, anio, tres] = [diferencia(1), diferencia(12), diferencia(36)] as const;
    expect(anio.inflacion).toBeLessThan(-0.1);
    expect(tres.inflacion).toBeLessThan(anio.inflacion - 0.5);
    expect(anio.pib).toBeLessThan(-0.005);
    expect(tres.paro).toBeGreaterThan(0.1);
    // El primer mes apenas se nota.
    expect(Math.abs(mes.inflacion)).toBeLessThan(0.05);
    expect(Math.abs(mes.pib)).toBeLessThan(0.15 * Math.abs(anio.pib));
  });

  it('bajarlos hace lo contrario: más crecimiento y más inflación (nada es gratis)', () => {
    const igual = conTipo('CHN', 36, 0);
    const bajo = conTipo('CHN', 36, -3);
    expect(bajo.pib).toBeGreaterThan(igual.pib);
    expect(bajo.paro).toBeLessThan(igual.paro);
    expect(bajo.inflacion).toBeGreaterThan(igual.inflacion + 0.005);
  });

  it('dejarlos muy por debajo de la inflación durante años la empeora (regla 20)', () => {
    const banco = (b: BancoCentral) => (b.credibilidad = 0.2);
    const igual = conTipo('ARG', 84, 0, banco);
    const muyBajo = conTipo('ARG', 84, -8, banco);
    expect(muyBajo.inflacion).toBeGreaterThan(0.18);
    expect(muyBajo.inflacion).toBeGreaterThan(igual.inflacion + 0.04);
  });

  it('una subida encarece la deuda nueva', () => {
    const partida = nueva();
    const { economia, presupuesto, mercado, tesoreria } = partida.paises.CHN!;
    const pais = {
      economia: economia!,
      presupuesto: presupuesto!,
      mercado: mercado!,
      tesoreria,
    };
    const banco = partida.bancos!.CHN!;
    const alto = { ...banco, tipo: banco.tipo + 5 };
    const final = (b: BancoCentral) =>
      simular('CHN', pais, { fecha: '2010-01-01', banco: b }).meses.at(-1)!;
    expect(final(alto).tipoMercado!).toBeGreaterThan(final(banco).tipoMercado! + 1);
    expect(final(alto).inflacion).toBeLessThan(final(banco).inflacion);
    expect(final(alto).pib).toBeLessThan(final(banco).pib);
    // La previsión no toca la partida.
    expect(partida).toEqual(nueva());
  });
});

describe('la regla de los bancos independientes', () => {
  const banco = (extra: Partial<BancoCentral> = {}): BancoCentral => ({
    ...nueva().bancos!.USA!,
    ajuste: 0,
    tipo: 3,
    objetivo: 2,
    ...extra,
  });
  const situacion = { esperada: 2, inflacion: 2, paro: 0, neutral: 0.5 };

  it('pide tipos más altos con más inflación y más bajos con más paro', () => {
    const con = (s: Partial<typeof situacion>) => tipoDeLaRegla(banco(), { ...situacion, ...s });
    expect(con({ inflacion: 6, esperada: 6 })).toBeGreaterThan(con({}) + 5);
    expect(con({ paro: 4 })).toBeLessThan(con({}));
  });

  it('un gobernador estricto pide más que uno favorable al crecimiento', () => {
    const tipos = PERFILES.map((perfil) =>
      tipoDeLaRegla(banco({ gobernador: { perfil, hasta: '2020-01-01' } }), {
        ...situacion,
        inflacion: 5,
        esperada: 5,
        paro: 2,
      }),
    );
    expect(tipos).toEqual([...tipos].sort((a, b) => b - a));
    expect(tipos[0]! - tipos[2]!).toBeGreaterThan(1);
  });

  it('se mueve poco a poco: un cuarto de punto, y más deprisa si va muy tarde', () => {
    const b = banco();
    expect(movimiento(b, 3.1, '2010-06-01')).toBe(0);
    expect(movimiento(b, 3.6, '2010-06-01')).toBe(0.25);
    expect(movimiento(b, 0.5, '2010-06-01')).toBe(-0.5);
    // Después de un cambio, espera; y con los tipos muy altos, los pasos son mayores.
    ponerTipo(b, 3.25, '2010-06-01');
    expect(b.ultimo).toEqual({ fecha: '2010-06-01', de: 3 });
    expect(movimiento(b, 4, '2010-07-01')).toBe(0);
    expect(movimiento(b, 4, '2010-08-01')).toBe(0.25);
    expect(movimiento(banco({ tipo: 30 }), 60, '2010-06-01')).toBe(3);
  });

  it('los tipos nunca bajan de cero', () => {
    const b = banco({ tipo: 0.25 });
    expect(movimiento(b, -5, '2010-06-01')).toBe(-0.25);
    ponerTipo(b, -2, '2010-06-01');
    expect(b.tipo).toBe(0);
    expect(movimiento(b, -5, '2011-06-01')).toBe(0);
  });
});

describe('las uniones monetarias', () => {
  it('cada miembro pesa según su economía y los votos suman el total', () => {
    const partida = nueva();
    const pesos = pesosDe(partida, 'EUR');
    expect(Object.keys(pesos)).toHaveLength(16);
    expect(Object.values(pesos).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
    expect(pesos.DEU).toBeGreaterThan(pesos.FRA!);
    expect(pesos.ESP).toBeGreaterThan(0.1);
    expect(pesos.ESP).toBeLessThan(0.13);
    const v = votarTipos(partida, 'EUR');
    expect(v.subir + v.mantener + v.bajar).toBeCloseTo(1, 6);
  });

  it('hace falta más de la mitad de los votos, y una postura puede cambiar el resultado', () => {
    expect(resultadoDeLaVotacion({ subir: 0.51, bajar: 0.2 })).toBe(1);
    expect(resultadoDeLaVotacion({ subir: 0.5, bajar: 0.5 })).toBe(0);
    const partida = nueva();
    const { tipo } = partida.bancos!.EUR!;
    const todos = Object.fromEntries(miembrosDe('EUR', {}).map((id) => [id, -1 as const]));
    const reunion = reunirUnion(partida, 'EUR', '2010-02-01', todos)!;
    expect(reunion.bajar).toBeGreaterThan(0.5);
    expect(partida.bancos!.EUR!.tipo).toBeLessThan(tipo);
    expect(partida.bancos!.EUR!.reunion).toEqual(reunion);
  });

  it('todos los miembros tienen el mismo tipo, aunque no les convenga a todos', () => {
    const partida = nueva();
    avanzar(partida, 30);
    const tipos = miembrosDe('EUR', {}).map((id) => partida.paises[id]!.economia!.monetaria!.tipo);
    expect(new Set(tipos).size).toBe(1);
    expect(partida.paises.EST!.economia!.monetaria!.tipo).toBe(tipos[0]);
    // A Grecia (más inflación) le conviene más freno que a Irlanda (precios que bajan).
    const real = (id: string) => partida.paises[id]!.economia!.monetaria!.efecto;
    expect(real('IRL')).toBeGreaterThan(real('GRC'));
  });
});

describe('la credibilidad', () => {
  it('sube si la inflación cumple el objetivo y baja si no', () => {
    const banco = nueva().bancos!.ARG!;
    const antes = banco.credibilidad;
    avanzarCredibilidad(banco, banco.objetivo + 15);
    expect(banco.credibilidad).toBeLessThan(antes);
    const mal = banco.credibilidad;
    for (let m = 0; m < 24; m++) avanzarCredibilidad(banco, banco.objetivo);
    expect(banco.credibilidad).toBeGreaterThan(mal + 0.1);
    // Sin independencia, nunca llega a la de un banco independiente.
    for (let m = 0; m < 400; m++) avanzarCredibilidad(banco, banco.objetivo);
    expect(banco.credibilidad).toBeLessThanOrEqual(config.credibilidad.topeGobierno);
  });

  it('con ella, la inflación vuelve al objetivo; sin ella, se queda alta', () => {
    const con = conTipo('BRA', 60, 0, (b) => {
      b.objetivo = 2;
      b.credibilidad = 0.95;
    });
    const sin = conTipo('BRA', 60, 0, (b) => {
      b.objetivo = 2;
      b.credibilidad = 0.05;
    });
    expect(con.inflacion).toBeLessThan(sin.inflacion - 0.01);
  });

  it('no pasa de sus límites', () => {
    const banco = nueva().bancos!.EUR!;
    cambiarCredibilidad(banco, 5);
    expect(banco.credibilidad).toBe(config.credibilidad.maximo);
    cambiarCredibilidad(banco, -5);
    expect(banco.credibilidad).toBe(config.credibilidad.minimo);
  });
});

describe('crear dinero', () => {
  it('alivia la tesorería al momento, y después suben los precios', () => {
    const [con, sin] = [nueva(), nueva()];
    const estado = con.paises.ARG!;
    const banco = con.bancos!.ARG!;
    const importe = 0.02 * pibNominal(estado.economia!);
    const { tesoreria } = estado;
    const { credibilidad } = banco;
    expect(crearDinero(estado, banco, importe, '2010-02-10')).toBeCloseTo(importe, 0);
    expect(estado.tesoreria).toBeCloseTo(tesoreria + importe, 0);
    expect(banco.credibilidad).toBeLessThan(credibilidad);
    for (let m = 0; m < 12; m++) {
      avanzarMes(estado.economia!);
      avanzarMes(sin.paises.ARG!.economia!);
    }
    expect(estado.economia!.inflacion).toBeGreaterThan(sin.paises.ARG!.economia!.inflacion + 0.005);
  });

  it('si se abusa, los precios se descontrolan (regla 20)', () => {
    const partida = nueva();
    const estado = partida.paises.ARG!;
    const banco = partida.bancos!.ARG!;
    for (let m = 1; m <= 24; m++) {
      const fecha = `${2010 + Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, '0')}-01`;
      crearDinero(estado, banco, dineroPosible(banco, estado.economia!, fecha), fecha);
      avanzarCredibilidad(banco, estado.economia!.inflacion * 100);
      llevarTipos(estado.economia!, banco, false);
      avanzarMes(estado.economia!);
    }
    expect(estado.economia!.inflacion).toBeGreaterThan(0.6);
    expect(banco.credibilidad).toBeLessThan(0.1);
  });

  it('hay un tope al mes, y un banco independiente no crea dinero para el Gobierno', () => {
    const partida = nueva();
    const estado = partida.paises.CHN!;
    const pib = pibNominal(estado.economia!);
    const banco = partida.bancos!.CHN!;
    expect(crearDinero(estado, banco, pib, '2010-02-10')).toBeCloseTo(0.03 * pib, -3);
    expect(crearDinero(estado, banco, pib, '2010-02-20')).toBe(0);
    expect(crearDinero(estado, banco, pib, '2010-03-01')).toBeGreaterThan(0);
    expect(crearDinero(partida.paises.USA!, partida.bancos!.USA!, 1e9, '2010-02-10')).toBe(0);
  });
});

describe('en la partida', () => {
  it('cada mes queda el tipo de todos los bancos, sin huecos, y el mundo no se descontrola', () => {
    const partida = nueva();
    avanzar(partida, 60);
    for (const [id, banco] of Object.entries(partida.bancos!)) {
      expect(banco.serie, id).toHaveLength(61);
      expect(banco.serie.every(Number.isFinite), id).toBe(true);
      expect(banco.serie.at(-1)).toBe(banco.tipo);
    }
    const inflaciones = Object.values(partida.paises)
      .flatMap(({ economia }) => (economia ? [economia.inflacion] : []))
      .sort((a, b) => a - b);
    const p = (n: number) => inflaciones[Math.floor(inflaciones.length * n)]!;
    expect(p(0.1)).toBeGreaterThan(-0.02);
    expect(p(0.5)).toBeLessThan(0.07);
    expect(p(0.95)).toBeLessThan(0.2);
  });

  it('los bancos de los demás se mueven, y el del jugador, si depende de él, le espera', () => {
    const partida = nueva();
    partida.jugador.paisId = 'CHN';
    avanzar(partida, 36);
    expect(partida.bancos!.CHN!.serie.every((t) => t === 5.25)).toBe(true);
    const mueven = Object.values(partida.bancos!).filter((b) => b.ultimo).length;
    expect(mueven).toBeGreaterThan(0.6 * Object.keys(partida.bancos!).length);
  });

  it('un gobierno que gestiona mal deja más a menudo los tipos bajos', () => {
    const veces = (calidad: number, popularidad: number): number => {
      const partida = nueva();
      const estado = partida.paises.ARG!;
      estado.presupuesto!.servicios!.calidad.economia = calidad;
      estado.popularidad = popularidad;
      const azar = crearAzar(9);
      return Array.from({ length: 400 }, () => desvioDeLaIa(estado, azar)).filter((d) => d < 0)
        .length;
    };
    expect(veces(20, 50)).toBeGreaterThan(veces(80, 50) + 80);
    expect(veces(80, 20)).toBeGreaterThan(veces(80, 50) + 30);
  });

  it('al acabar el mandato llega otro gobernador', () => {
    const partida = nueva();
    const { hasta } = partida.bancos!.EUR!.gobernador;
    avanzar(partida, 24);
    expect(partida.bancos!.EUR!.gobernador.hasta > hasta).toBe(true);
  });

  it('la situación de la zona euro es la media de sus miembros', () => {
    const partida = nueva();
    const s = situacionDe(partida, 'EUR')!;
    const [min, max] = ['IRL', 'GRC'].map((id) => partida.paises[id]!.economia!.inflacion * 100);
    expect(s.inflacion).toBeGreaterThan(min!);
    expect(s.inflacion).toBeLessThan(max!);
  });

  it('una partida guardada antes de la v0.27.0 recibe sus bancos al cargarla', () => {
    const antigua = nueva() as Partial<Partida>;
    delete antigua.bancos;
    for (const { economia } of Object.values(antigua.paises!)) delete economia?.monetaria;
    const { partida } = desempaquetar({
      juego: JUEGO,
      formato: 14,
      version: '0.26.1',
      partida: { ...antigua, formato: 14 },
    });
    expect(partida.formato).toBe(FORMATO_PARTIDA);
    expect(faltanBancos(partida)).toBe(true);
    ponerBancos(partida, gobiernos);
    expect(partida).toEqual(nueva());
  });
});
