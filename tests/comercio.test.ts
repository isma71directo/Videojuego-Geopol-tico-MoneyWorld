// @vitest-environment happy-dom
/** El comercio entre países (Fase 56): el motor. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar, type Azar } from '../src/sim/azar';
import {
  loQueExporta,
  loQueLlega,
  mesDeComercio,
  mirarClientes,
  mirarElMundo,
  parteDe,
  ponerComercio,
  queSeVende,
  sociosDe,
  type ConComercio,
} from '../src/sim/comercio';
import tabla from '../src/sim/config/comercio-2010.json';
import config from '../src/sim/config/comercio.json';
import {
  decidirComercio,
  esperaDelSeguro,
  mejoresDestinos,
  mejoresSectores,
  preverMision,
  preverSeguro,
  RAMAS_QUE_SALEN,
  sistemaComercio,
} from '../src/sim/decidir-comercio';
import { demandaConConfianza, pibNominal } from '../src/sim/economia';
import { sumarMeses } from '../src/sim/efectos';
import { decidirGobierno } from '../src/sim/gobierno';
import { archivoDe, aTexto, deTexto } from '../src/sim/guardado';
import { crearPartida, type Partida } from '../src/sim/partida';
import { totalGastos } from '../src/sim/presupuesto';
import { RAMAS, sitioDeRama } from '../src/sim/ramas';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
const mundo = (paisId: string): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: 5650 },
    conjunto.paises,
    gobiernos,
  );
const deEsp = mundo('ESP');
/** Una partida nueva con todos los países (copiarla cuesta menos que crearla). */
const nueva = (): Partida => structuredClone(deEsp);
const de = (partida: Partida, id = partida.jugador.paisId): ConComercio =>
  partida.paises[id] as ConComercio;
const quieto = (dado = 0.5): Azar => ({
  ...crearAzar(1),
  siguiente: () => dado,
  probabilidad: () => false,
  normal: (media = 0) => media,
});
const pasar = (partida: Partida, meses: number, azar: Azar = quieto()): void => {
  for (let i = 0; i < meses; i++) {
    partida.fecha = sumarMeses(partida.fecha, 1);
    sistemaComercio([{ ritmo: 'mensual', fecha: partida.fecha } as never], partida, azar);
  }
};
/** Que un país compre fuera menos (o más). */
const compra = (partida: Partida, id: string, veces: number): void => {
  de(partida, id).economia.demanda.importaciones *= veces;
};
const parteDeVentas = (partida: Partida, a: string, id = 'ESP'): number => {
  const s = sociosDe(partida, id)!;
  return s.lista.find((x) => x.pais === a)!.vende / s.vende;
};

describe('El comercio de 2010', () => {
  it('cuadra con lo que vende y compra cada país', () => {
    for (const [id, estado] of Object.entries(deEsp.paises)) {
      if (!estado.economia) continue;
      const { datos } = conjunto.paises[id]!;
      const s = sociosDe(deEsp, id)!;
      const pib = pibNominal(estado.economia);
      if (typeof datos.exportacionesPib === 'number')
        expect(Math.abs((100 * s.vende) / pib - datos.exportacionesPib), id).toBeLessThan(0.5);
      if (typeof datos.importacionesPib === 'number')
        expect(Math.abs((100 * s.compra) / pib - datos.importacionesPib), id).toBeLessThan(0.5);
      const vende = s.lista.reduce((n, x) => n + x.vende, 0) + s.otrosVende;
      const compraDe = s.lista.reduce((n, x) => n + x.compra, 0) + s.otrosCompra;
      expect(vende / s.vende, id).toBeCloseTo(1, 6);
      expect(compraDe / s.compra, id).toBeCloseTo(1, 6);
      expect(s.otrosVende, id).toBeGreaterThan(-1);
      expect(s.otrosCompra, id).toBeGreaterThan(-1);
    }
  });
  it('los socios son los que tocan', () => {
    const primeros = (id: string, que: 'vende' | 'compra', n = 3): string[] =>
      sociosDe(deEsp, id)!
        .lista.sort((a, b) => b[que] - a[que])
        .slice(0, n)
        .map((x) => x.pais);
    expect(primeros('ESP', 'vende')).toEqual(['FRA', 'DEU', 'PRT']);
    expect(primeros('PRT', 'compra', 1)).toEqual(['ESP']);
    expect(primeros('CHN', 'vende', 1)).toEqual(['USA']);
    expect(primeros('MEX', 'vende', 1)).toEqual(['USA']);
    expect(primeros('POL', 'compra', 1)).toEqual(['DEU']);
    expect(parteDe('ESP', 'FRA')).toBeGreaterThan(14);
    expect(parteDe('ESP', 'TUV')).toBeLessThan(0.1);
  });
  it('la tabla lleva a todos los países del juego, y ninguno pasa de 100', () => {
    for (const id of Object.keys(deEsp.paises)) {
      const suyos = (tabla.vende as Record<string, Record<string, number>>)[id]!;
      expect(suyos, id).toBeDefined();
      expect(suyos[id], id).toBeUndefined();
      expect(
        Object.values(suyos).reduce((a, b) => a + b, 0),
        id,
      ).toBeLessThan(100.5);
    }
  });
  it('cada uno vende lo que produce: petróleo, coches o turismo', () => {
    const pesa = (id: string, rama: (typeof RAMAS)[number]): number =>
      loQueExporta(deEsp, id, deEsp.paises[id]!)[sitioDeRama(rama)]!;
    expect(pesa('SAU', 'petroleoGas')).toBeGreaterThan(0.5);
    expect(pesa('DEU', 'automocion')).toBeGreaterThan(pesa('NOR', 'automocion'));
    expect(pesa('ESP', 'turismo')).toBeGreaterThan(pesa('DEU', 'turismo'));
    const suma = queSeVende(deEsp, 'ESP', 'FRA').reduce((n, x) => n + x.parte, 0);
    expect(suma).toBeGreaterThan(0.97);
    expect(suma).toBeLessThanOrEqual(1.0001);
  });
});

describe('Lo que cambia', () => {
  it('sin cambios, no se nota nada', () => {
    const partida = nueva();
    const x = mirarElMundo(partida);
    const { piden, gana } = mirarClientes('ESP', de(partida), x);
    expect(piden).toBeCloseTo(0, 6);
    expect(gana).toBeCloseTo(0, 6);
    expect(sociosDe(partida, 'ESP')!.lista.length).toBeGreaterThan(20);
  });
  it('si un buen cliente entra en crisis, se vende y se produce menos; con uno pequeño, apenas', () => {
    const caida = (quien: string): number => {
      const partida = nueva();
      compra(partida, quien, 0.7);
      mesDeComercio('ESP', de(partida), mirarElMundo(partida));
      const { economia } = de(partida);
      const { exportaciones } = demandaConConfianza(economia);
      return exportaciones / economia.demandaBase.exportaciones - 1;
    };
    expect(caida('FRA')).toBeLessThan(-0.025);
    expect(Math.abs(caida('NOR'))).toBeLessThan(0.01);
    expect(caida('FRA')).toBeLessThan(3 * caida('PRT') * 0.5);
  });
  it('si los clientes crecen, se vende más; y con los años, lo nuevo pasa a ser lo normal', () => {
    const partida = nueva();
    for (const id of ['FRA', 'DEU', 'PRT', 'ITA', 'GBR']) compra(partida, id, 1.2);
    pasar(partida, 1);
    const { economia, comercio } = de(partida);
    expect(economia.clientes).toBeGreaterThan(0.05);
    const antes = economia.clientes!;
    pasar(partida, 90);
    expect(Math.abs(loQueLlega(comercio))).toBeLessThan(0.5 * antes);
  });
  it('el que compra más pesa más: los socios cambian', () => {
    const partida = nueva();
    const antes = parteDeVentas(partida, 'CHN');
    compra(partida, 'CHN', 1.8);
    expect(parteDeVentas(partida, 'CHN')).toBeGreaterThan(1.6 * antes);
  });
  it('lo que gana un país en otro lo pierden los demás que venden allí', () => {
    const partida = nueva();
    const antes = parteDeVentas(partida, 'FRA');
    de(partida, 'DEU').comercio.lazos = { FRA: 0.6 };
    const x = mirarElMundo(partida);
    expect(mirarClientes('DEU', de(partida, 'DEU'), x).gana).toBeGreaterThan(0.01);
    expect(mirarClientes('ESP', de(partida), x).gana).toBeLessThan(-0.005);
    expect(parteDeVentas(partida, 'FRA')).toBeLessThan(antes);
  });
});

describe('Una misión comercial', () => {
  it('cuesta dinero, dura un año y no siempre sale bien; se ve de qué depende', () => {
    const partida = nueva();
    const p = preverMision(partida, 'ESP', { con: 'FRA', rama: 'agricultura' });
    expect(p.no).toBeNull();
    expect(p.coste).toBeGreaterThan(1e7);
    expect(p.bien + p.medias).toBeLessThan(1);
    expect(p.por.cerca).toBeGreaterThan(0.1);
    const lejos = preverMision(partida, 'ESP', { con: 'NZL', rama: 'agricultura' });
    expect(lejos.bien).toBeLessThan(p.bien);
    expect(preverMision(partida, 'ESP', { con: 'ESP', rama: 'agricultura' }).no).toBe('imposible');
    expect(preverMision(partida, 'ESP', { con: 'FRA', rama: 'publicos' }).no).toBe('imposible');
    expect(RAMAS_QUE_SALEN).not.toContain('petroleoGas');
  });
  it('si sale bien, se vende más a ese país; si sale mal, se pierde el dinero', () => {
    const tras = (dado: number) => {
      const partida = nueva();
      const estado = de(partida);
      const antes = { tesoreria: estado.tesoreria, parte: parteDeVentas(partida, 'POL') };
      const mision = { con: 'POL', rama: 'maquinaria' as const };
      const p = preverMision(partida, 'ESP', mision);
      expect(decidirComercio(partida, 'ESP', { mision })?.tipo).toBe('misionComercial');
      expect(antes.tesoreria - estado.tesoreria).toBeCloseTo(p.coste, 0);
      expect(preverMision(partida, 'ESP', mision).no).toBe('ya');
      pasar(partida, 12, quieto(dado));
      expect(estado.comercio.misiones).toBeUndefined();
      expect(preverMision(partida, 'ESP', mision).no).toBe('pronto');
      const hecho = estado.historial!.findLast((h) => h.comercio?.con === 'POL')!;
      return { sube: parteDeVentas(partida, 'POL') / antes.parte, hecho, p, estado };
    };
    const bien = tras(0.01);
    expect(bien.hecho.tipo).toBe('misionLogra');
    expect(bien.sube).toBeGreaterThan(1.05);
    expect(bien.estado.comercio.gana).toBeGreaterThan(0.0015);
    expect(bien.hecho.comercio!.ventas! / bien.p.vende).toBeGreaterThan(0.9);
    const mal = tras(0.99);
    expect(mal.hecho.tipo).toBe('misionFalla');
    expect(mal.sube).toBeCloseTo(1, 2);
  });
  it('dos a la vez como mucho, y lo ganado se pierde si no se cuida', () => {
    const partida = nueva();
    const manda = (con: string): boolean =>
      decidirGobierno(
        partida,
        { tipo: 'comercio', accion: { mision: { con, rama: 'maquinaria' } } },
        quieto(),
      );
    expect([manda('POL'), manda('USA'), manda('CHN')]).toEqual([true, true, false]);
    const estado = de(partida);
    estado.comercio.lazos = { FRA: 0.4 };
    pasar(partida, 60);
    expect(estado.comercio.lazos.FRA!).toBeLessThan(0.3);
    expect(estado.comercio.lazos.FRA!).toBeGreaterThan(0.2);
  });
  it('propone sectores y países con los que tiene sentido', () => {
    const [rama] = mejoresSectores(deEsp, 'ESP', de(deEsp));
    const destinos = mejoresDestinos(deEsp, 'ESP', rama!, 5);
    expect(destinos).toHaveLength(5);
    expect(destinos.map((x) => x.con)).toContain('DEU');
    expect(destinos[0]!.p.bien).toBeGreaterThan(0.2);
  });
});

describe('El seguro a la exportación', () => {
  it('cuesta todos los años y amortigua la caída, que paga en parte el Estado', () => {
    const con = (seguro: 0 | 2) => {
      const partida = nueva();
      const estado = de(partida);
      const antes = totalGastos(estado.presupuesto!);
      if (seguro) expect(decidirComercio(partida, 'ESP', { seguro })).not.toBeNull();
      const prima = totalGastos(estado.presupuesto!) - antes;
      for (const id of ['FRA', 'DEU', 'PRT']) compra(partida, id, 0.7);
      pasar(partida, 1);
      return {
        prima,
        clientes: estado.economia.clientes!,
        gasto: totalGastos(estado.presupuesto!) - antes,
      };
    };
    const [sin, amplio] = [con(0), con(2)];
    expect(sin.prima).toBe(0);
    expect(amplio.prima).toBeGreaterThan(1e8);
    expect(sin.clientes).toBeLessThan(-0.05);
    expect(amplio.clientes).toBeGreaterThan(0.6 * sin.clientes);
    expect(amplio.gasto).toBeGreaterThan(3 * amplio.prima);
  });
  it('no se puede cambiar a cada momento, y la previsión crece con el nivel', () => {
    const partida = nueva();
    expect(decidirComercio(partida, 'ESP', { seguro: 1 })).not.toBeNull();
    expect(decidirComercio(partida, 'ESP', { seguro: 2 })).toBeNull();
    expect(esperaDelSeguro(de(partida), partida.fecha)).not.toBeNull();
    partida.fecha = sumarMeses(partida.fecha, config.seguro.cada);
    expect(decidirComercio(partida, 'ESP', { seguro: 0 })).not.toBeNull();
    expect(de(partida).comercio.gasto).toBeUndefined();
    const [nada, basico, amplio] = preverSeguro(de(partida));
    expect(nada!.prima).toBe(0);
    expect(amplio!.prima).toBeGreaterThan(basico!.prima);
    expect(amplio!.pierde).toBeLessThan(basico!.pierde);
  });
});

describe('En la partida', () => {
  it('avisa una vez cuando un buen cliente compra bastante menos', () => {
    const partida = nueva();
    pasar(partida, 4);
    compra(partida, 'FRA', 0.85);
    pasar(partida, 9);
    const avisos = de(partida).historial!.filter((h) => h.tipo === 'clienteCae');
    expect(avisos).toHaveLength(1);
    expect(avisos[0]!.comercio).toMatchObject({ con: 'FRA' });
    expect(avisos[0]!.comercio!.cambio).toBeLessThan(-0.05);
    expect(avisos[0]!.comercio!.ventas).toBeLessThan(0);
  });
  it('los demás países también envían misiones y quitan clientes', () => {
    const partida = nueva();
    pasar(partida, 12, { ...crearAzar(8), probabilidad: () => true });
    const conLazos = Object.entries(partida.paises).filter(
      ([id, e]) => id !== 'ESP' && Object.keys(e.comercio?.lazos ?? {}).length > 0,
    );
    expect(conLazos.length).toBeGreaterThan(40);
    expect(de(partida).comercio.gana).toBeLessThan(0);
  });
  it('se guarda y se carga; las partidas de antes empiezan sin cambios', () => {
    const partida = nueva();
    decidirComercio(partida, 'ESP', { mision: { con: 'POL', rama: 'maquinaria' } });
    const leida = deTexto(aTexto(archivoDe(partida, '0.57.0', new Date(0)))).partida;
    expect(leida.paises.ESP!.comercio).toEqual(de(partida).comercio);
    delete leida.paises.ESP!.comercio;
    ponerComercio(leida);
    expect(leida.paises.ESP!.comercio).toMatchObject({ piden: 0, gana: 0 });
  });
});
