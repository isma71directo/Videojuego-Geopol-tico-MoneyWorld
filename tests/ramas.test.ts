// @vitest-environment happy-dom
/** Los veintiocho sectores de la economía (Fase 52). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar, type Azar } from '../src/sim/azar';
import config from '../src/sim/config/ramas.json';
import reparto from '../src/sim/config/sectores-2010.json';
import {
  costeDeAcelerar,
  decidirRamas,
  nivelDeAyuda,
  piezasQueFaltan,
  preverAyuda,
  sistemaRamas,
  type AccionRamas,
} from '../src/sim/decidir-ramas';
import { SECTORES } from '../src/sim/economia';
import { sumarMeses } from '../src/sim/efectos';
import { crearPartida, type Partida } from '../src/sim/partida';
import {
  conRamas,
  costesDeRamas,
  DEL_GRUPO,
  encajeDe,
  FICHAS,
  NECESIDADES,
  nuevoParon,
  partesDeRamas,
  ponerRamas,
  porQueCuesta,
  RAMAS,
  sitioDeRama,
  trabajoDeRamas,
  valoresDeRamas,
  type ConRamas,
  type Rama,
} from '../src/sim/ramas';

const { paises } = JSON.parse(
  readFileSync('public/data/paises-2010.json', 'utf8'),
) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
let semilla = 5250;
const nueva = (paisId = 'ESP'): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: semilla++ },
    paises,
    gobiernos,
  );
const de = (partida: Partida, id = partida.jugador.paisId): ConRamas =>
  partida.paises[id] as ConRamas;
const suma = (lista: readonly number[]): number => lista.reduce((n, x) => n + x, 0);
/** Sin suerte ni para bien ni para mal: nada se para y los demás países no deciden nada. */
const quieto: Azar = { ...crearAzar(1), siguiente: () => 0.999, probabilidad: () => false };
const pasar = (partida: Partida, meses: number, azar: Azar = quieto): void => {
  for (let i = 0; i < meses; i++) {
    partida.fecha = sumarMeses(partida.fecha, 1);
    sistemaRamas([{ ritmo: 'mensual', fecha: partida.fecha } as never], partida, azar);
  }
};
const valor = (partida: Partida, rama: Rama, id = partida.jugador.paisId): number =>
  valoresDeRamas(id, de(partida, id))[sitioDeRama(rama)]!;
const parte = (partida: Partida, rama: Rama, id = partida.jugador.paisId): number =>
  valor(partida, rama, id) / de(partida, id).economia.pib;
const mayores = (partida: Partida, id: string, cuantos: number): Rama[] =>
  valoresDeRamas(id, de(partida, id))
    .map((v, i): [Rama, number] => [RAMAS[i]!, v])
    .sort((a, b) => b[1] - a[1])
    .slice(0, cuantos)
    .map(([rama]) => rama);
const ayudar = (partida: Partida, rama: Rama, nivel: -2 | -1 | 0 | 1 | 2 | 3) =>
  decidirRamas(partida, partida.jugador.paisId, { ayuda: { rama, nivel } });

describe('Los veintiocho sectores en 2010', () => {
  it('son veintiocho, en los siete grupos, y lo que necesitan suma uno', () => {
    expect(RAMAS).toHaveLength(28);
    expect(DEL_GRUPO.flat().sort((a, b) => a - b)).toEqual(RAMAS.map((_, i) => i));
    expect(DEL_GRUPO).toHaveLength(SECTORES.length);
    for (const rama of RAMAS) {
      const { necesita, usa } = FICHAS[rama];
      expect(suma(Object.values(necesita)), rama).toBeCloseTo(1, 6);
      expect(suma(Object.values(usa)), rama).toBeLessThan(0.7);
      for (const que of Object.keys(necesita)) expect(NECESIDADES).toContain(que);
    }
    for (const [pais, partes] of Object.entries(reparto.paises)) {
      expect(partes, pais).toHaveLength(28);
      for (const lista of DEL_GRUPO) expect(suma(lista.map((i) => partes[i]!)), pais).toBe(1e4);
    }
  });

  it('el PIB de cada país es la suma de sus sectores, al empezar y años después', () => {
    const partida = nueva();
    const comprobar = (): void => {
      let cuantos = 0;
      for (const [id, estado] of Object.entries(partida.paises)) {
        if (!conRamas(estado)) continue;
        cuantos += 1;
        const valores = valoresDeRamas(id, estado);
        expect(suma(valores) / estado.economia.pib, id).toBeCloseTo(1, 6);
        expect(
          valores.every((v) => v >= 0 && Number.isFinite(v)),
          id,
        ).toBe(true);
      }
      expect(cuantos).toBeGreaterThan(200);
    };
    comprobar();
    ayudar(partida, 'automocion', 3);
    pasar(partida, 30);
    comprobar();
  });

  it('los más grandes son los que tocan en cada país', () => {
    const partida = nueva();
    expect(mayores(partida, 'SAU', 1)).toEqual(['petroleoGas']);
    expect(mayores(partida, 'CHL', 3)).toContain('mineria');
    const industria: Rama[] = [
      'automocion',
      'maquinaria',
      'textil',
      'aeroespacial',
      'alimentacion',
    ];
    const enOrden = (id: string): Rama =>
      [...industria].sort((a, b) => parte(partida, b, id) - parte(partida, a, id))[0]!;
    expect(enOrden('DEU')).toBe('automocion');
    expect(enOrden('BGD')).toBe('textil');
    expect(parte(partida, 'electronica', 'TWN')).toBeGreaterThan(
      5 * parte(partida, 'electronica', 'ESP'),
    );
    expect(parte(partida, 'turismo', 'ESP')).toBeGreaterThan(parte(partida, 'turismo', 'DEU'));
    expect(parte(partida, 'finanzas', 'LUX')).toBeGreaterThan(0.3);
  });

  it('se sabe quién trabaja en cada uno, lo que cobra y lo que se invierte', () => {
    const partida = nueva('DEU');
    const estado = de(partida);
    const { empleos, sueldos, inversion } = trabajoDeRamas(estado, valoresDeRamas('DEU', estado));
    const { activos } = estado.presupuesto;
    expect(suma(empleos) / (activos * (1 - estado.economia.paro))).toBeCloseTo(1, 3);
    expect(suma(inversion) / estado.economia.pib).toBeCloseTo(estado.economia.demanda.inversion, 3);
    const cobra = (rama: Rama): number => sueldos[sitioDeRama(rama)]!;
    expect(cobra('farmaceutica')).toBeGreaterThan(cobra('textil'));
    expect(cobra('informatica')).toBeGreaterThan(cobra('turismo'));
    expect(cobra('comercio')).toBeGreaterThan(8_000);
    expect(cobra('comercio')).toBeLessThan(90_000);
  });
});

describe('Lo que cuesta producir', () => {
  it('si sube el petróleo, lo notan el transporte y la química, y ganan los que lo venden', () => {
    const con = nueva();
    const sin = nueva();
    con.combustibles!.precio.petroleo = 2.2;
    const sube = costesDeRamas(con, de(con));
    const de_ = (rama: Rama): number => sube[sitioDeRama(rama)]!;
    expect(de_('transporte')).toBeGreaterThan(0.12);
    expect(de_('quimica')).toBeGreaterThan(0.12);
    expect(de_('informatica')).toBeLessThan(0.02);
    expect(porQueCuesta(con, de(con), 'transporte')[0]!.slice(0, 1)).toEqual(['petroleo']);
    pasar(con, 24);
    pasar(sin, 24);
    const industria = (p: Partida, id: string): number =>
      de(p, id).economia.sectores.manufactura.valor / de(p, id).economia.pib;
    expect(industria(con, 'DEU')).toBeLessThan(industria(sin, 'DEU'));
    expect(parte(con, 'quimica', 'DEU')).toBeLessThan(parte(sin, 'quimica', 'DEU'));
    expect(parte(con, 'petroleoGas', 'SAU')).toBeGreaterThan(parte(sin, 'petroleoGas', 'SAU'));
    // La química más cara encarece, a su vez, lo que se hace con ella.
    expect(con.ramas!.precio[sitioDeRama('quimica')]).toBeGreaterThan(1.05);
    expect(de_('farmaceutica')).toBeLessThan(
      costesDeRamas(con, de(con))[sitioDeRama('farmaceutica')]!,
    );
  });

  it('lo que gana un grupo lo pierden los demás: cambiar de sitio no crea riqueza', () => {
    const partida = nueva();
    const antes = de(partida).economia.pib;
    de(partida).ramas.base.notas = de(partida).ramas.base.notas.map((n) => n / 2);
    pasar(partida, 24);
    expect(de(partida).economia.pib / antes).toBeCloseTo(1, 4);
    expect(de(partida).ramas.puesto.giro.some((n) => Math.abs(n) > 1e-3)).toBe(true);
  });

  it('quien no hace nada mientras los demás mejoran pierde sitio', () => {
    const partida = nueva();
    for (const [id, estado] of Object.entries(partida.paises)) {
      if (id !== 'ESP' && estado.telecom) estado.telecom.nota += 35;
    }
    const antes = parte(partida, 'informatica') / parte(partida, 'transporte');
    pasar(partida, 36);
    const otro = nueva();
    pasar(otro, 36);
    const despues = parte(partida, 'informatica') / parte(partida, 'transporte');
    expect(despues / antes).toBeLessThan(
      parte(otro, 'informatica') / parte(otro, 'transporte') / antes,
    );
  });
});

describe('Ayudar a un sector o cobrarle un impuesto especial', () => {
  it('crece si el país tiene lo que necesita; si no, el dinero casi se pierde', () => {
    const buena = nueva('DEU');
    const mala = nueva('SOM');
    const saque = (p: Partida, rama: Rama): number => {
      const v = preverAyuda(p, p.jugador.paisId, rama, 3)!;
      return (v.llega - v.sigue) / (v.coste / de(p).economia.nivelPrecios);
    };
    expect(encajeDe('DEU', de(buena), 'maquinaria').nota).toBeGreaterThan(0.6);
    expect(encajeDe('SOM', de(mala), 'maquinaria').nota).toBeLessThan(0.35);
    expect(saque(buena, 'maquinaria')).toBeGreaterThan(1.8);
    expect(saque(mala, 'maquinaria')).toBeLessThan(0.6);
  });

  it('cuesta dinero cada año, y lo que se dijo es lo que pasa', () => {
    const partida = nueva('DEU');
    const sin = nueva('DEU');
    const v = preverAyuda(partida, 'DEU', 'maquinaria', 2)!;
    expect(v.coste).toBeGreaterThan(0);
    expect(v.empleos).toBeGreaterThan(0);
    const { paro } = de(partida).economia;
    expect(ayudar(partida, 'maquinaria', 2)?.ramas?.nivel).toEqual([0, 2]);
    pasar(partida, 1);
    const pagado = de(partida).presupuesto.transversales.sectores!;
    expect(pagado / v.coste).toBeCloseTo(1, 1);
    pasar(partida, 83);
    pasar(sin, 84);
    const crece = valor(partida, 'maquinaria') / valor(sin, 'maquinaria');
    expect(crece).toBeCloseTo(v.llega / v.sigue, 1);
    expect(crece).toBeGreaterThan(1.12);
    expect(de(partida).economia.pib).toBeGreaterThan(de(sin).economia.pib);
    expect(de(partida).economia.paroEstructural).toBeLessThan(paro + 0.001);
    // Una parte se la quita a los demás de su grupo.
    expect(valor(partida, 'textil')).toBeLessThan(valor(sin, 'textil'));
  });

  it('al quitarla se pierde casi todo, salvo si ha durado y al sector le va bien', () => {
    const queda = (meses: number): number => {
      const partida = nueva('DEU');
      ayudar(partida, 'maquinaria', 2);
      pasar(partida, meses);
      expect(ayudar(partida, 'maquinaria', 0)).not.toBeNull();
      const tope = de(partida).ramas.ayudas!.maquinaria!.va;
      pasar(partida, 120);
      expect(de(partida).ramas.gasto).toBeUndefined();
      return (de(partida).ramas.ayudas?.maquinaria?.va ?? 0) / tope;
    };
    const corta = queda(12);
    const larga = queda(96);
    expect(corta).toBeLessThan(0.15);
    expect(larga).toBeGreaterThan(0.25);
    expect(larga).toBeLessThan(0.6);
  });

  it('un impuesto especial da dinero y encoge el sector, más si le es fácil irse', () => {
    const partida = nueva();
    const textil = preverAyuda(partida, 'ESP', 'textil', -2)!;
    const luz = preverAyuda(partida, 'ESP', 'electricidad', -2)!;
    expect(luz.coste).toBeLessThan(0);
    expect(textil.llega / textil.sigue).toBeLessThan(luz.llega / luz.sigue);
    expect(luz.popularidad).toBeGreaterThan(0);
    expect(textil.popularidad).toBeLessThan(0);
    const confianza = de(partida).economia.confianzaEmpresas;
    ayudar(partida, 'textil', -2);
    expect(de(partida).economia.confianzaEmpresas).toBeLessThan(confianza);
    pasar(partida, 48);
    expect(de(partida).presupuesto.transversales.sectores).toBeLessThan(0);
    expect(de(partida).ramas.ayudas!.textil!.va).toBeLessThan(-0.15);
  });

  it('un sector que casi no existe se puede levantar, pero no de cualquier tamaño', () => {
    const partida = nueva('KEN');
    const v = preverAyuda(partida, 'KEN', 'textil', 3)!;
    const nada = preverAyuda(partida, 'KEN', 'aeroespacial', 3)!;
    expect(v.llega / v.sigue).toBeGreaterThan(1.2);
    expect((nada.llega - nada.sigue) / de(partida).economia.pib).toBeLessThan(1e-3);
  });

  it('hay que esperar entre dos cambios, y no se puede ayudar a todos', () => {
    const partida = nueva();
    expect(ayudar(partida, 'turismo', 1)).not.toBeNull();
    expect(ayudar(partida, 'turismo', 1)).toBeNull();
    expect(preverAyuda(partida, 'ESP', 'turismo', 2)?.no).toBe('espera');
    expect(ayudar(partida, 'turismo', 2)).toBeNull();
    const otros = RAMAS.filter((r) => r !== 'turismo');
    for (const rama of otros.slice(0, config.ayuda.maximo - 1)) ayudar(partida, rama, 1);
    expect(preverAyuda(partida, 'ESP', otros.at(-1)!, 1)?.no).toBe('maximo');
    partida.fecha = sumarMeses(partida.fecha, config.ayuda.espera);
    expect(ayudar(partida, 'turismo', 2)).not.toBeNull();
    expect(nivelDeAyuda(de(partida), 'turismo')).toBe(2);
    expect(decidirRamas(partida, 'ESP', { ayuda: { rama: 'nada' as Rama, nivel: 1 } })).toBeNull();
  });
});

describe('Lo que se para en un gran productor', () => {
  const parar = (partida: Partida, pais: string, rama: Rama, cuanto = 0.5, meses = 8): void => {
    partida.ramas!.parones.push({ pais, rama, parte: cuanto, desde: partida.fecha, meses });
  };

  it('faltan piezas en los demás países: a más dependencia, más se pierde', () => {
    const con = nueva();
    const sin = nueva();
    parar(con, 'CHN', 'electronica');
    pasar(con, 3);
    pasar(sin, 3);
    const i = sitioDeRama('electronica');
    expect(con.ramas!.falta[i]).toBeGreaterThan(0.02);
    expect(con.ramas!.precio[i]).toBeGreaterThan(sin.ramas!.precio[i]! + 0.02);
    const pierde = (id: string): number =>
      1 -
      de(con, id).economia.sectores.manufactura.valor /
        de(sin, id).economia.sectores.manufactura.valor;
    expect(pierde('ESP')).toBeGreaterThan(0.002);
    expect(pierde('KOR')).toBeLessThan(pierde('ESP'));
    expect(pierde('CHN')).toBeGreaterThan(0.02);
    const [falta] = piezasQueFaltan(con, 'ESP');
    expect(falta).toMatchObject({ rama: 'electronica', de: ['CHN'], compra: false });
    expect(falta!.afecta.map(([r]) => r)).toContain('automocion');
    // Al volver, todo sigue como estaba.
    pasar(con, 24);
    pasar(sin, 24);
    expect(con.ramas!.parones).toEqual([]);
    expect(Math.abs(pierde('ESP'))).toBeLessThan(0.004);
  });

  it('se pueden comprar las piezas a cualquier precio: se pierde menos y se paga', () => {
    const partida = nueva();
    const accion: AccionRamas = { piezas: { rama: 'electronica', si: true } };
    expect(decidirRamas(partida, 'ESP', accion)).toBeNull();
    parar(partida, 'CHN', 'electronica');
    pasar(partida, 2);
    const antes = de(partida).ramas.puesto.falta[SECTORES.indexOf('manufactura')]!;
    const [x] = piezasQueFaltan(partida, 'ESP');
    expect(x!.evita).toBeGreaterThan(0);
    expect(x!.evita).toBeLessThan(x!.quita);
    expect(x!.coste).toBeGreaterThan(0);
    expect(decidirRamas(partida, 'ESP', accion)).not.toBeNull();
    pasar(partida, 1);
    expect(de(partida).ramas.puesto.falta[SECTORES.indexOf('manufactura')]).toBeLessThan(antes);
    expect(de(partida).ramas.gasto).toBeGreaterThan(0);
    pasar(partida, 12);
    expect(de(partida).ramas.compran).toBeUndefined();
    expect(de(partida).ramas.gasto).toBeUndefined();
  });

  it('si pasa en el país, se puede pagar para que vuelva antes', () => {
    const partida = nueva('DEU');
    parar(partida, 'DEU', 'automocion', 0.4, 9);
    pasar(partida, 1);
    const { tesoreria } = de(partida);
    const coste = costeDeAcelerar(partida, 'DEU', 'automocion')!;
    expect(coste).toBeGreaterThan(0);
    expect(decidirRamas(partida, 'DEU', { acelera: { rama: 'automocion' } })).not.toBeNull();
    expect(de(partida).tesoreria).toBeCloseTo(tesoreria - coste, -3);
    expect(partida.ramas!.parones[0]!.meses).toBe(4);
    expect(decidirRamas(partida, 'DEU', { acelera: { rama: 'automocion' } })).toBeNull();
  });

  it('pasa de vez en cuando, y solo en países que hacen mucho de algo', () => {
    const partida = nueva();
    const azar = crearAzar(77);
    let cuantos = 0;
    for (let i = 0; i < 400; i++) {
      const p = nuevoParon(partida, '2012-05-01', azar);
      if (!p) continue;
      cuantos += 1;
      expect(config.parones.ramas).toContain(p.rama);
      expect(parte(partida, p.rama, p.pais)).toBeGreaterThan(0);
      partida.ramas!.parones = [];
    }
    expect(cuantos).toBeGreaterThan(4);
    expect(cuantos).toBeLessThan(26);
  });

  it('un gran desastre también para lo que más hace el país', () => {
    const partida = nueva();
    de(partida, 'JPN').historial = [
      { tipo: 'terremoto', fecha: '2011-03-11', intensidad: 5 } as never,
    ];
    const p = nuevoParon(partida, '2011-03-01', quieto);
    expect(p).toMatchObject({ pais: 'JPN', por: 'terremoto' });
  });
});

describe('Los demás países, los avisos y las partidas guardadas', () => {
  it('ayudan y cobran por su cuenta, y a veces se equivocan', () => {
    const partida = nueva();
    pasar(partida, 60, crearAzar(12));
    const notas: number[] = [];
    for (const [id, estado] of Object.entries(partida.paises)) {
      if (id === 'ESP' || !conRamas(estado)) continue;
      for (const [rama, x] of Object.entries(estado.ramas.ayudas ?? {})) {
        if (x!.nivel > 0) notas.push(encajeDe(id, estado, rama as Rama).nota);
      }
    }
    expect(notas.length).toBeGreaterThan(25);
    expect(notas.some((n) => n < 0.4)).toBe(true);
    expect(notas.some((n) => n > 0.55)).toBe(true);
    expect(de(partida).ramas.ayudas).toBeUndefined();
  });

  it('avisa si faltan piezas o si un sector se hunde, sin llenar de avisos', () => {
    const partida = nueva();
    partida.ramas!.parones.push({
      pais: 'CHN',
      rama: 'electronica',
      parte: 0.5,
      desde: partida.fecha,
      meses: 8,
    });
    ayudar(partida, 'maquinaria', -2);
    pasar(partida, 30);
    const suyos = (de(partida).historial ?? []).filter((h) => h.ramas).map((h) => h.tipo);
    expect(suyos).toContain('faltanPiezas');
    expect(suyos.filter((t) => t === 'sectorCae').length).toBeLessThanOrEqual(3);
    expect(suyos.length).toBeLessThan(8);
    expect(de(partida).ramas.serie).toHaveLength(11);
  });

  it('una partida anterior recibe sus sectores, y sigue igual al guardarla y cargarla', () => {
    const partida = nueva();
    delete partida.ramas;
    for (const estado of Object.values(partida.paises)) delete estado.ramas;
    ponerRamas(partida);
    expect(conRamas(partida.paises.FRA)).toBe(true);
    pasar(partida, 5);
    const copia = JSON.parse(JSON.stringify(partida)) as Partida;
    pasar(partida, 7);
    pasar(copia, 7);
    expect(JSON.stringify(copia.ramas)).toBe(JSON.stringify(partida.ramas));
    expect(partesDeRamas('FRA', de(copia, 'FRA'))).toEqual(
      partesDeRamas('FRA', de(partida, 'FRA')),
    );
  });
});
