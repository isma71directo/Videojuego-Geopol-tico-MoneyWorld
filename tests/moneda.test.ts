/** La moneda, las reservas y lo que le hacen a la economía (tarea f27-t1). */
import { sistemaMoneda } from '../src/sim/sistema-moneda';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar } from '../src/sim/azar';
import { bancoDelPais, UNIONES } from '../src/sim/banco-central';
import config from '../src/sim/config/moneda.json';
import { avanzarMes, pibNominal } from '../src/sim/economia';
import { sumarMeses } from '../src/sim/efectos';
import { desempaquetar, JUEGO } from '../src/sim/guardado';
import {
  ANCLAS,
  cambioPara,
  cambioPorDolar,
  codigoDe,
  desalineacion,
  faltanMonedas,
  flujoDeReservas,
  mesesDeReservas,
  mundoDe,
  notarLaMoneda,
  ponerMonedas,
  type Moneda,
} from '../src/sim/moneda';
import {
  aplicarAccion,
  costeDe,
  decidirMoneda,
  impedimento,
  limitesDeReservas,
} from '../src/sim/politica-cambiaria';
import { crearPartida, FORMATO_PARTIDA, type Partida } from '../src/sim/partida';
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
const azar = crearAzar(1);

/** Unos meses con la moneda y la economía, y nada más. */
function pasar(partida: Partida, meses: number, cadaMes?: (mes: number) => void): void {
  for (let mes = 0; mes < meses; mes++) {
    cadaMes?.(mes);
    const fecha = sumarMeses('2010-02-01', mes);
    partida.fecha = fecha;
    sistemaMoneda([{ ritmo: 'mensual', fecha }], partida, azar);
    for (const { economia } of Object.values(partida.paises)) if (economia) avanzarMes(economia);
  }
}

/** Devalúa (o revalúa) de golpe una moneda fija, sin tocar nada más. */
const mover = (moneda: Moneda, cambio: number): void => {
  moneda.valor += Math.log(1 + cambio);
};

describe('las monedas de 2010', () => {
  it('todos los países tienen moneda, y cada banco central, la suya', () => {
    const { monedas, bancos } = original;
    expect(Object.keys(monedas!)).toEqual(Object.keys(bancos!));
    for (const [id, { economia }] of Object.entries(original.paises)) {
      expect(config.codigos, id).toHaveProperty(id);
      if (!economia) continue;
      expect(monedas![bancoDelPais(id, {})], id).toBeDefined();
      expect(economia.exterior, id).toMatchObject({ real: 0, notado: 0 });
    }
    expect(codigoDe('ESP')).toBe('EUR');
    expect(codigoDe('ARG')).toBe('ARS');
  });

  it('el cambio, el régimen y las reservas son creíbles', () => {
    const { monedas } = original;
    expect(cambioPorDolar(monedas!, 'USA')).toBe(1);
    expect(cambioPorDolar(monedas!, 'EUR')).toBeCloseTo(0.75, 1);
    expect(cambioPorDolar(monedas!, 'CHN')).toBeCloseTo(6.77, 1);
    expect(monedas!.CHN).toMatchObject({ regimen: 'fija', ancla: 'USA' });
    expect(monedas!.DNK).toMatchObject({ regimen: 'fija', ancla: 'EUR' });
    for (const id of ['USA', 'JPN', 'GBR', 'MEX', 'EUR'] as const) {
      expect(monedas![id]!.regimen, id).toBe('flotante');
    }
    for (const [id, moneda] of Object.entries(monedas!)) {
      expect(moneda.cambio2010, id).toBeGreaterThan(0);
      expect(Number.isFinite(moneda.reservas) && moneda.reservas >= 0, id).toBe(true);
    }
    expect(monedas!.CHN!.reservas).toBeGreaterThan(2e12);
  });

  it('las listas de la configuración solo nombran bancos que existen', () => {
    for (const ancla of ANCLAS) {
      for (const id of config.fijas[ancla]) expect(original.monedas, id).toHaveProperty(id);
    }
    for (const id of Object.keys(config.desalineacion)) {
      expect(original.monedas![id]?.regimen, id).toBe('fija');
    }
    expect(UNIONES.every((u) => u in original.monedas!)).toBe(true);
  });

  it('el dólar y el euro nunca están atados a nada', () => {
    for (const ancla of ANCLAS) expect(original.monedas![ancla]!.ancla).toBeNull();
  });
});

describe('lo que hace una moneda más barata', () => {
  /** China con su moneda un 20 % más barata (o igual), al cabo de unos meses. */
  const china = (cambio: number, meses: number) => {
    const partida = nueva();
    if (cambio) mover(partida.monedas!.CHN!, cambio);
    pasar(partida, meses);
    const { economia, presupuesto } = partida.paises.CHN!;
    return { partida, economia: economia!, presupuesto: presupuesto! };
  };

  it('abarata las exportaciones y encarece las importaciones, con retraso', () => {
    const igual = china(0, 12).economia.demanda;
    const pronto = china(-0.2, 1).economia.demanda;
    const despues = china(-0.2, 12).economia.demanda;
    expect(despues.exportaciones).toBeGreaterThan(igual.exportaciones * 1.03);
    expect(despues.importaciones).toBeLessThan(igual.importaciones * 0.98);
    expect(despues.exportaciones).toBeGreaterThan(pronto.exportaciones);
  });

  it('no es gratis: suben los precios, pesa más la deuda en divisas y se consume menos', () => {
    const igual = china(0, 6);
    const barata = china(-0.2, 6);
    expect(barata.economia.nivelPrecios).toBeGreaterThan(igual.economia.nivelPrecios * 1.005);
    expect(barata.presupuesto.deuda).toBeGreaterThan(igual.presupuesto.deuda);
    expect(china(-0.2, 1).economia.demanda.consumo).toBeLessThan(
      china(0, 1).economia.demanda.consumo,
    );
  });

  it('la deuda y sus vencimientos crecen a la par', () => {
    const { presupuesto } = china(-0.2, 3);
    const vence = presupuesto.vencimientos.reduce((a, b) => a + b, 0);
    expect(vence / presupuesto.deuda).toBeCloseTo(
      original.paises.CHN!.presupuesto!.vencimientos.reduce((a, b) => a + b, 0) /
        original.paises.CHN!.presupuesto!.deuda,
      6,
    );
  });

  it('una más cara hace lo contrario: se exporta menos', () => {
    expect(china(0.2, 12).economia.demanda.exportaciones).toBeLessThan(
      china(0, 12).economia.demanda.exportaciones,
    );
  });

  it('en una unión, el país que más sube los precios se encarece frente a sus socios', () => {
    const partida = nueva();
    partida.paises.ESP!.economia!.nivelPrecios = 1.1;
    pasar(partida, 1);
    const real = (id: string): number => partida.paises[id]!.economia!.exterior!.real;
    expect(real('ESP') - real('DEU')).toBeCloseTo(Math.log(1.1), 2);
  });
});

describe('las monedas que flotan', () => {
  it('con más inflación que los demás, pierden valor', () => {
    const partida = nueva();
    const antes = cambioPorDolar(partida.monedas!, 'IND');
    pasar(partida, 36);
    expect(cambioPorDolar(partida.monedas!, 'IND')).toBeGreaterThan(antes * 1.1);
    // … pero no se abaratan de verdad: solo compensan sus precios.
    expect(Math.abs(partida.paises.IND!.economia!.exterior!.real)).toBeLessThan(0.1);
  });

  it('suben con tipos de interés más altos y bajan con más prima de riesgo', () => {
    const cambioCon = (tocar: (partida: Partida) => void): number => {
      const partida = nueva();
      tocar(partida);
      pasar(partida, 4, () => tocar(partida));
      return cambioPorDolar(partida.monedas!, 'MEX');
    };
    const igual = cambioCon(() => undefined);
    const tipos = cambioCon((p) => {
      p.paises.MEX!.economia!.monetaria!.tipo = p.paises.MEX!.economia!.monetaria!.tipo2010 + 3;
    });
    const prima = cambioCon((p) => {
      p.paises.MEX!.economia!.primaRiesgo = p.paises.MEX!.economia!.primaReferencia + 6;
    });
    expect(tipos).toBeLessThan(igual);
    expect(prima).toBeGreaterThan(igual);
  });

  it('no pueden abaratarse todas a la vez: el valor real es frente a los demás', () => {
    const partida = nueva();
    pasar(partida, 24);
    const { precios } = mundoDe(partida);
    let suma = 0;
    let peso = 0;
    for (const { economia } of Object.values(partida.paises)) {
      if (!economia?.exterior) continue;
      suma += economia.pib * economia.exterior.real;
      peso += economia.pib;
    }
    expect(Math.abs(suma / peso)).toBeLessThan(0.02);
    expect(Number.isFinite(precios)).toBe(true);
  });
});

describe('las reservas de una moneda fija', () => {
  const moneda = (cara: number): Moneda => ({
    ...original.monedas!.EGY!,
    valor: cara,
    mercado: 0,
  });

  it('más cara que el mercado, las gasta; más barata, las acumula; y con pocas, huyen', () => {
    expect(flujoDeReservas(moneda(0.2), 1e11, 12)).toBeLessThan(0);
    expect(flujoDeReservas(moneda(-0.2), 1e11, 12)).toBeGreaterThan(0);
    expect(flujoDeReservas(moneda(0), 1e11, 12)).toBeCloseTo(0);
    expect(flujoDeReservas(moneda(0.2), 1e11, 1)).toBeLessThan(
      flujoDeReservas(moneda(0.2), 1e11, 12),
    );
  });

  it('China las acumula y Egipto las gasta', () => {
    const partida = nueva();
    pasar(partida, 12);
    expect(partida.monedas!.CHN!.reservas).toBeGreaterThan(original.monedas!.CHN!.reservas);
    expect(partida.monedas!.EGY!.reservas).toBeLessThan(original.monedas!.EGY!.reservas);
  });

  it('mantenerla más cara de lo que dice el mercado las agota, y la moneda se hunde', () => {
    const partida = nueva();
    const { EGY } = partida.monedas!;
    EGY!.equilibrio = -0.4;
    const antes = partida.paises.EGY!.economia!.confianzaEmpresas;
    let mes = 0;
    while (partida.monedas!.EGY!.regimen === 'fija' && mes < 60) {
      pasar(partida, 1);
      mes++;
    }
    expect(mes).toBeLessThan(36);
    expect(partida.monedas!.EGY!.valor).toBeLessThan(-0.3);
    expect(partida.paises.EGY!.economia!.confianzaEmpresas).toBeLessThan(antes);
    const hecho = partida.paises.EGY!.historial!.find((h) => h.tipo === 'monedaHundida')!;
    expect(hecho.moneda!.caida).toBeGreaterThan(0.2);
    expect(hecho.popularidad).toBeLessThan(0);
    // Quien la tenía de ancla no cambia, y las demás fijas siguen.
    expect(partida.monedas!.SAU!.regimen).toBe('fija');
  });

  it('una fija sigue a su ancla', () => {
    const partida = nueva();
    pasar(partida, 12);
    expect(cambioPorDolar(partida.monedas!, 'SAU')).toBeCloseTo(3.75, 4);
    const euro = cambioPorDolar(partida.monedas!, 'DNK') / cambioPorDolar(partida.monedas!, 'EUR');
    expect(euro).toBeCloseTo(
      cambioPorDolar(original.monedas!, 'DNK') / cambioPorDolar(original.monedas!, 'EUR'),
      6,
    );
  });

  it('se miden en meses de importaciones', () => {
    expect(mesesDeReservas(original, 'CHN')).toBeGreaterThan(10);
    expect(mesesDeReservas(original, 'EGY')).toBeLessThan(12);
  });
});

describe('lo que decide un Gobierno con su moneda (tarea f27-t2)', () => {
  const egipto = (): Partida => {
    const partida = nueva();
    partida.jugador = { ...partida.jugador, paisId: 'EGY' };
    return partida;
  };

  it('devaluar cambia el valor al momento, y cuesta popularidad, confianza y credibilidad', () => {
    const partida = egipto();
    const estado = partida.paises.EGY!;
    const antes = {
      cambio: cambioPorDolar(partida.monedas!, 'EGY'),
      popularidad: estado.popularidad,
      confianza: estado.economia!.confianzaEmpresas,
      credibilidad: partida.bancos!.EGY!.credibilidad,
    };
    expect(decidirMoneda(partida, 'EGY', { tipo: 'mover', cambio: -0.2 })).toBe(true);
    expect(cambioPorDolar(partida.monedas!, 'EGY')).toBeCloseTo(antes.cambio / 0.8, 6);
    expect(estado.popularidad).toBeLessThan(antes.popularidad);
    expect(estado.economia!.confianzaEmpresas).toBeLessThan(antes.confianza);
    expect(partida.bancos!.EGY!.credibilidad).toBeLessThan(antes.credibilidad);
    const hecho = estado.historial!.at(-1)!;
    expect(hecho).toMatchObject({ tipo: 'monedaDevaluada', moneda: { id: 'EGY' } });
    expect(hecho.moneda!.caida).toBeCloseTo(0.2);
    // Otra seguida, no.
    expect(impedimento(partida, 'EGY', { tipo: 'mover', cambio: -0.1 })).toBe('espera');
    expect(decidirMoneda(partida, 'EGY', { tipo: 'mover', cambio: -0.1 })).toBe(false);
  });

  it('cuanto más se devalúa, más cuesta', () => {
    const moneda = original.monedas!.EGY!;
    const poco = costeDe(moneda, { tipo: 'mover', cambio: -0.05 });
    const mucho = costeDe(moneda, { tipo: 'mover', cambio: -0.4 });
    expect(mucho.popularidad).toBeLessThan(poco.popularidad);
    expect(mucho.credibilidad).toBeLessThan(poco.credibilidad);
    expect(poco.popularidad).toBeLessThan(0);
  });

  it('devaluar a tiempo salva las reservas; aguantar las agota', () => {
    const aguanta = egipto();
    const devalua = egipto();
    for (const p of [aguanta, devalua]) p.monedas!.EGY!.equilibrio = -0.35;
    decidirMoneda(devalua, 'EGY', { tipo: 'mover', cambio: -0.3 });
    pasar(aguanta, 24);
    pasar(devalua, 24);
    // (La crisis se queda esperando a que el jugador decida: tests/crisis-divisas.test.ts.)
    expect(aguanta.monedas!.EGY!.crisis).toBeTruthy();
    expect(devalua.monedas!.EGY!.crisis).toBeUndefined();
    expect(devalua.monedas!.EGY!.reservas).toBeGreaterThan(aguanta.monedas!.EGY!.reservas);
  });

  it('dejarla flotar la acerca al mercado, y atarla pide reservas', () => {
    const partida = egipto();
    const { EGY } = partida.monedas!;
    EGY!.mercado = -0.2;
    decidirMoneda(partida, 'EGY', { tipo: 'regimen', ancla: null });
    expect(EGY).toMatchObject({ regimen: 'flotante', ancla: null });
    expect(EGY!.valor).toBeCloseTo(-0.1);
    expect(impedimento(partida, 'EGY', { tipo: 'regimen', ancla: 'EUR' })).toBe('espera');
    EGY!.desde = {};
    EGY!.reservas = 1e9;
    expect(impedimento(partida, 'EGY', { tipo: 'regimen', ancla: 'EUR' })).toBe('pocasReservas');
    EGY!.reservas = 60e9;
    expect(decidirMoneda(partida, 'EGY', { tipo: 'regimen', ancla: 'EUR' })).toBe(true);
    expect(EGY).toMatchObject({ regimen: 'fija', ancla: 'EUR' });
  });

  it('comprar reservas abarata la moneda y sube los precios; venderlas las gasta', () => {
    const partida = nueva();
    const { MEX } = partida.monedas!;
    const { comprar, vender } = limitesDeReservas(partida, 'MEX');
    expect(comprar).toBeGreaterThan(1e9);
    decidirMoneda(partida, 'MEX', { tipo: 'reservas', importe: comprar * 2 });
    // (No más de lo que se puede en un mes.)
    expect(MEX!.reservas).toBeCloseTo(original.monedas!.MEX!.reservas + comprar, -3);
    expect(MEX!.valor).toBeLessThan(0);
    expect(partida.paises.MEX!.economia!.preciosPendientes).toBeGreaterThan(0);
    expect(impedimento(partida, 'MEX', { tipo: 'reservas', importe: 1e9 })).toBe('tope');
    const otra = nueva();
    decidirMoneda(otra, 'MEX', { tipo: 'reservas', importe: -vender });
    expect(otra.monedas!.MEX!.valor).toBeGreaterThan(0);
    expect(otra.monedas!.MEX!.reservas).toBeLessThan(original.monedas!.MEX!.reservas);
  });

  it('si una decisión mueve el dólar, las monedas atadas a él lo siguen', () => {
    const partida = nueva();
    const { comprar } = limitesDeReservas(partida, 'USA');
    decidirMoneda(partida, 'USA', { tipo: 'reservas', importe: comprar });
    expect(partida.monedas!.USA!.valor).toBeLessThan(0);
    expect(cambioPorDolar(partida.monedas!, 'SAU')).toBeCloseTo(3.75, 4);
    expect(cambioPorDolar(partida.monedas!, 'JPN')).toBeLessThan(
      cambioPorDolar(original.monedas!, 'JPN'),
    );
  });

  it('con una moneda fija demasiado cara, nadie vende dólares al banco central', () => {
    expect(impedimento(original, 'EGY', { tipo: 'reservas', importe: 1e9 })).toBe('nadieVende');
    expect(impedimento(original, 'EGY', { tipo: 'reservas', importe: -1e9 })).toBe('automatica');
    expect(impedimento(original, 'CHN', { tipo: 'reservas', importe: 1e9 })).toBeNull();
    expect(impedimento(original, 'CHN', { tipo: 'mover', cambio: -0.4 })).toBe('barata');
  });

  it('los controles frenan la fuga, pero cuestan inversión, consumo y popularidad', () => {
    const libre = egipto();
    const cerrado = egipto();
    for (const p of [libre, cerrado]) p.monedas!.EGY!.equilibrio = -0.3;
    const antes = cerrado.paises.EGY!.popularidad;
    decidirMoneda(cerrado, 'EGY', { tipo: 'controles', nivel: 2 });
    expect(cerrado.paises.EGY!.popularidad).toBeLessThan(antes - 5);
    pasar(libre, 4);
    pasar(cerrado, 4);
    expect(cerrado.monedas!.EGY!.reservas).toBeGreaterThan(libre.monedas!.EGY!.reservas);
    const a = libre.paises.EGY!.economia!.demanda;
    const b = cerrado.paises.EGY!.economia!.demanda;
    expect(b.inversion).toBeLessThan(a.inversion);
    expect(b.consumo).toBeLessThan(a.consumo);
    // Al quitarlos, sale el dinero retenido y no se recupera toda la popularidad.
    const { reservas } = cerrado.monedas!.EGY!;
    const moneda = structuredClone(cerrado.monedas!.EGY!);
    const vuelve = costeDe(moneda, { tipo: 'controles', nivel: 0 }).popularidad;
    expect(vuelve).toBeGreaterThan(0);
    expect(vuelve).toBeLessThan(antes - cerrado.paises.EGY!.popularidad + 20);
    aplicarAccion(moneda, { tipo: 'controles', nivel: 0 }, { pib: 2e11, importaciones: 4e9 });
    expect(moneda.reservas).toBeLessThan(reservas);
  });

  it('quien comparte la moneda no decide sobre ella, y el dólar no se ata a nada', () => {
    const partida = nueva();
    for (const pais of ['ESP', 'ECU', 'SEN']) {
      expect(impedimento(partida, pais, { tipo: 'mover', cambio: -0.1 }), pais).toBe('compartida');
      expect(decidirMoneda(partida, pais, { tipo: 'controles', nivel: 1 }), pais).toBe(false);
    }
    expect(impedimento(partida, 'USA', { tipo: 'regimen', ancla: 'EUR' })).toBe('ancla');
    expect(impedimento(partida, 'JPN', { tipo: 'mover', cambio: -0.1 })).toBe('flota');
  });

  it('no acepta cifras imposibles', () => {
    const partida = egipto();
    const antes = structuredClone(partida.monedas!.EGY!);
    expect(decidirMoneda(partida, 'EGY', { tipo: 'mover', cambio: NaN })).toBe(false);
    expect(decidirMoneda(partida, 'EGY', { tipo: 'regimen', ancla: 'JPN' as never })).toBe(false);
    expect(decidirMoneda(partida, 'EGY', { tipo: 'controles', nivel: 7 as never })).toBe(false);
    expect(partida.monedas!.EGY).toEqual(antes);
  });

  it('la IA decide con las mismas reglas: unos devalúan a tiempo y otros se quedan sin reservas', () => {
    const partida = nueva();
    pasar(partida, 60);
    const hechos = Object.values(partida.paises).flatMap((e) => e.historial ?? []);
    const cuantos = (tipo: string): number => hechos.filter((h) => h.tipo === tipo).length;
    expect(cuantos('monedaDevaluada')).toBeGreaterThan(5);
    expect(cuantos('monedaHundida')).toBeGreaterThan(0);
    // Por el jugador no decide nadie.
    const suya = egipto();
    pasar(suya, 10);
    expect(suya.paises.EGY!.historial ?? []).toEqual([]);
  });
});

describe('guardar, cargar y prever', () => {
  it('una partida de la v0.27 recibe sus monedas sin que le cambie la economía', () => {
    const vieja = nueva();
    delete vieja.monedas;
    for (const { economia } of Object.values(vieja.paises)) {
      if (!economia) continue;
      delete economia.exterior;
      economia.nivelPrecios *= 1.3;
    }
    vieja.formato = 15;
    const { partida } = desempaquetar({ juego: JUEGO, partida: vieja });
    expect(partida.formato).toBe(FORMATO_PARTIDA);
    expect(faltanMonedas(partida)).toBe(true);
    ponerMonedas(partida, paises.paises);
    expect(faltanMonedas(partida)).toBe(false);
    const moneda = partida.monedas!.MEX!;
    const estado = partida.paises.MEX!;
    const deuda = estado.presupuesto!.deuda;
    notarLaMoneda(estado, moneda, mundoDe(partida));
    expect(estado.economia!.exterior!.real).toBeCloseTo(0, 6);
    expect(estado.presupuesto!.deuda).toBeCloseTo(deuda, -3);
  });

  it('la previsión cuenta con la moneda', () => {
    const partida = nueva();
    const { economia, presupuesto, mercado, tesoreria } = partida.paises.CHN!;
    const pais = {
      economia: economia!,
      presupuesto: presupuesto!,
      mercado,
      tesoreria,
    };
    const al12 = (cambio?: ReturnType<typeof cambioPara>) =>
      simular('CHN', pais, { fecha: '2010-01-01', cambio }).meses.at(-1)!;
    const barata = cambioPara(partida, 'CHN')!;
    barata.moneda.valor += Math.log(0.8);
    expect(al12(barata).inflacion).toBeGreaterThan(al12(cambioPara(partida, 'CHN')).inflacion);
    // No toca la partida.
    expect(partida.monedas!.CHN!.valor).toBe(0);
    expect(pibNominal(economia!)).toBe(pibNominal(original.paises.CHN!.economia!));
    expect(desalineacion(partida.monedas!.CHN!)).toBeCloseTo(config.desalineacion.CHN);
  });
});
