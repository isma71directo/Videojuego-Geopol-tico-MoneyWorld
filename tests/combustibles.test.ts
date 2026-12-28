/** El petróleo y el gas: lo que se compra, se saca y se guarda, y lo que pasa si alguien corta (Fase 47). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { crearAzar, type Azar } from '../src/sim/azar';
import {
  conCombustibles,
  contratosDe,
  diasGuardados,
  loQueCabe,
  loQueCompra,
  ponerCombustibles,
  type Combustible,
  type EstadoConCombustibles,
} from '../src/sim/combustibles';
import { COMBUSTIBLES, combustiblesDe2010 } from '../src/sim/combustibles-2010';
import {
  cambioDeCombustible,
  clientesDe,
  condicionesDeCombustible,
  impedimentoContrato,
  type CambioCombustible,
} from '../src/sim/decidir-combustibles';
import { sistemaEnergia } from '../src/sim/decidir-energia';
import { sistemaInfraestructuras } from '../src/sim/decidir-infraestructuras';
import { decidirGobierno } from '../src/sim/gobierno';
import { resumenDe, zonasDe } from '../src/sim/infraestructuras';
import {
  condicionesDeGasoducto,
  impedimentoGasoducto,
  sitiosDeGasoducto,
} from '../src/sim/obras-gas';
import { impedimentoNueva, type AccionObra } from '../src/sim/obras-publicas';
import { crearPartida, type EstadoPais, type Partida } from '../src/sim/partida';

const leer = <T>(archivo: string): T =>
  JSON.parse(readFileSync(new URL(`../public/data/${archivo}`, import.meta.url), 'utf8')) as T;
const { paises } = leer<{ paises: Parameters<typeof crearPartida>[1] }>('paises-2010.json');
const { paises: gobiernos } = leer<{ paises: Parameters<typeof crearPartida>[2] }>(
  'gobiernos-2010.json',
);
const nueva = (paisId = 'ESP'): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: false, semilla: 7 },
    paises,
    gobiernos,
  );
type Estado = EstadoPais & EstadoConCombustibles;
const de = (partida: Partida, id = partida.jugador.paisId): Estado => partida.paises[id] as Estado;
const suyo = (partida: Partida, que: 'petroleo' | 'gas', id?: string): Combustible =>
  de(partida, id).energia.combustibles[que];
/** Sin sorpresas: ni cortes, ni paros, ni cambios de precio porque sí. */
const siempre = (n: number): Azar => ({
  ...crearAzar(1),
  siguiente: () => n,
  probabilidad: (p) => n < p,
});
/** Pasan meses en unos cuantos países (los que compran y venden a los de la prueba). */
function pasar(
  partida: Partida,
  meses: number,
  quienes: readonly string[],
  azar = siempre(0.5),
): void {
  const { paises: todos } = partida;
  partida.paises = Object.fromEntries(quienes.map((id) => [id, todos[id]!]));
  // (El mercado, solo entre ellos.)
  const suyo2010: Pick<Partida, 'paises' | 'combustibles'> = { paises: partida.paises };
  ponerCombustibles(suyo2010);
  partida.combustibles!.base = suyo2010.combustibles!.base;
  for (let i = 0; i < meses; i++) {
    const [a, m] = partida.fecha.split('-').map(Number) as [number, number];
    partida.fecha = `${m === 12 ? a + 1 : a}-${String((m % 12) + 1).padStart(2, '0')}-01`;
    const pasos = [{ ritmo: 'mensual', fecha: partida.fecha }] as const;
    sistemaInfraestructuras(pasos as never, partida, azar);
    sistemaEnergia(pasos as never, partida, azar);
  }
  partida.paises = todos;
}
const decidir = (partida: Partida, combustible: 'petroleo' | 'gas', cambio: CambioCombustible) =>
  decidirGobierno(partida, { tipo: 'energia', accion: { combustible, cambio } }, siempre(0.5));
const obra = (partida: Partida, accion: AccionObra): boolean =>
  decidirGobierno(partida, { tipo: 'infraestructuras', accion }, siempre(0.5));
const EUROPA = ['ESP', 'DZA', 'NOR', 'NGA', 'QAT', 'RUS', 'EGY', 'TTO', 'SAU', 'LBY', 'IRN', 'MEX'];

describe('el petróleo y el gas de 2010 (Fase 47)', () => {
  it('cada país tiene lo suyo: unos venden y otros compran', () => {
    const partida = nueva();
    for (const [id, estado] of Object.entries(partida.paises)) {
      if (!conCombustibles(estado)) continue;
      for (const que of COMBUSTIBLES) {
        const c = estado.energia.combustibles[que];
        for (const n of [c.gasta, c.saca, c.vende, c.falta, c.reservas, c.guarda, c.precio]) {
          expect(Number.isFinite(n) && n >= 0, `${id} ${que}`).toBe(true);
        }
        const partes = Object.values(contratosDe(c, id, que)).reduce((t, n) => t + n, 0);
        expect(partes, `${id} ${que}`).toBeLessThanOrEqual(1.02);
      }
    }
    // España compra casi todo; Arabia Saudí y Rusia venden.
    expect(loQueCompra(suyo(partida, 'petroleo'))).toBeGreaterThan(700);
    expect(suyo(partida, 'petroleo', 'SAU').vende).toBeGreaterThan(3000);
    expect(suyo(partida, 'gas', 'RUS').vende).toBeGreaterThan(1500);
    expect(Object.keys(contratosDe(suyo(partida, 'gas'), 'ESP', 'gas'))[0]).toBe('DZA');
    // Y se sabe a quién vende cada uno.
    const clientes = clientesDe(partida.paises, 'DZA', 'gas').map((c) => c.pais);
    expect(clientes).toContain('ESP');
    expect(clientes).toContain('ITA');
  });

  it('si nadie cambia nada, todo sigue parecido', () => {
    const partida = nueva();
    const antes = structuredClone(de(partida).energia.combustibles);
    pasar(partida, 12, EUROPA);
    const ahora = de(partida).energia.combustibles;
    for (const que of COMBUSTIBLES) {
      expect(ahora[que].falta, que).toBe(0);
      expect(Math.abs(ahora[que].gasta / antes[que].gasta - 1), que).toBeLessThan(0.05);
    }
    expect(partida.combustibles!.serie.length).toBe(13);
  });
});

describe('comprar y cortar (Fase 47)', () => {
  it('cortar el gas importado sube el precio de la electricidad y hace daño', () => {
    const [normal, cortado] = [nueva(), nueva()] as [Partida, Partida];
    expect(suyo(cortado, 'gas').cortan).toBeUndefined();
    // Todos los que le venden gas dejan de hacerlo.
    suyo(cortado, 'gas').cortan = Object.fromEntries(
      Object.keys(combustiblesDe2010('ESP')!.gas.compra).map((v) => [v, '2030-01-01']),
    );
    // (Y en el mercado no encuentra dónde descargar.)
    de(cortado).infraestructuras.redes.regasificadoras.cap.fill(0);
    pasar(cortado, 8, EUROPA);
    pasar(normal, 8, EUROPA);
    expect(suyo(cortado, 'gas').falta).toBeGreaterThan(0);
    expect(suyo(cortado, 'gas').precio).toBeGreaterThan(1.2 * suyo(normal, 'gas').precio);
    expect(de(cortado).energia.precio!.mayor).toBeGreaterThan(
      1.15 * de(normal).energia.precio!.mayor,
    );
    expect(de(cortado).energia.genera.gas).toBeLessThan(0.6 * de(normal).energia.genera.gas);
    expect(de(cortado).energia.puestoCombustibles).toBeLessThan(-0.005);
    // Primero se gastó la reserva.
    expect(diasGuardados(suyo(cortado, 'gas'))).toBeLessThan(2);
    expect((cortado.noticias ?? []).some((h) => h.tipo === 'faltaCombustible')).toBe(true);
  });

  it('con más sitios por donde entrar, un corte se nota menos', () => {
    const conPlantas = nueva();
    const sinPlantas = nueva();
    for (const p of [conPlantas, sinPlantas]) suyo(p, 'gas').cortan = { DZA: '2030-01-01' };
    de(sinPlantas).infraestructuras.redes.regasificadoras.cap = zonasDe(de(sinPlantas)).map(
      (_, k) => (k === 0 ? 150 : 0),
    );
    pasar(conPlantas, 6, EUROPA);
    pasar(sinPlantas, 6, EUROPA);
    expect(suyo(conPlantas, 'gas').falta).toBe(0);
    expect(suyo(sinPlantas, 'gas').falta).toBeGreaterThan(0);
  });

  it('se cambia lo que se compra a cada país: romper un contrato se paga', () => {
    const partida = nueva();
    const { tesoreria } = de(partida);
    const accion = { combustible: 'gas', cambio: { compra: { a: 'DZA', parte: 0.2 } } } as const;
    const c = condicionesDeCombustible(partida, 'ESP', accion)!;
    expect(c.coste).toBeGreaterThan(0);
    expect(decidir(partida, 'gas', accion.cambio)).toBe(true);
    expect(de(partida).tesoreria).toBeCloseTo(tesoreria - c.coste, -1);
    expect(contratosDe(suyo(partida, 'gas'), 'ESP', 'gas').DZA).toBe(0.2);
    // Lo que queda libre se puede comprar a otro que tenga; a quien no tiene, no.
    expect(decidir(partida, 'gas', { compra: { a: 'NOR', parte: 0.2 } })).toBe(true);
    expect(impedimentoContrato(partida.paises, 'ESP', 'gas', 'FRA')).toBe('noTiene');
    expect(decidir(partida, 'gas', { compra: { a: 'FRA', parte: 0.2 } })).toBe(false);
    // Nunca más del total, ni más de lo que se admite de un solo país.
    const mucho = cambioDeCombustible(partida, 'ESP', {
      combustible: 'gas',
      cambio: { compra: { a: 'RUS', parte: 5 } },
    });
    expect(mucho!.compra!.parte).toBeLessThanOrEqual(0.6);
    const total = Object.values(contratosDe(suyo(partida, 'gas'), 'ESP', 'gas'));
    expect(total.reduce((t, n) => t + n, 0)).toBeLessThanOrEqual(1.02);
  });

  it('comprar en el mercado sale más caro que con contrato', () => {
    const con = nueva();
    const sin = nueva();
    for (const vendedor of Object.keys(contratosDe(suyo(sin, 'petroleo'), 'ESP', 'petroleo'))) {
      decidir(sin, 'petroleo', { compra: { a: vendedor, parte: 0 } });
    }
    pasar(con, 6, EUROPA);
    pasar(sin, 6, EUROPA);
    expect(suyo(sin, 'petroleo').suelto).toBeGreaterThan(3 * suyo(con, 'petroleo').suelto);
    expect(suyo(sin, 'petroleo').precio).toBeGreaterThan(1.02 * suyo(con, 'petroleo').precio);
  });
});

describe('la reserva, los yacimientos y vender (Fase 47)', () => {
  it('llenar la reserva cuesta dinero, y tapa un corte unos meses', () => {
    const partida = nueva();
    const c = condicionesDeCombustible(partida, 'ESP', {
      combustible: 'gas',
      cambio: { dias: 90 },
    })!;
    expect(c.reserva).toBeGreaterThan(0);
    expect(c.tener).toBeGreaterThan(0);
    expect(decidir(partida, 'gas', { dias: 90 })).toBe(true);
    pasar(partida, 4, EUROPA);
    expect(de(partida).energia.gastoCombustibles).toBeGreaterThan(0);
    pasar(partida, 10, EUROPA);
    expect(diasGuardados(suyo(partida, 'gas'))).toBeGreaterThan(80);
    // Se corta todo: con reserva no falta; «guardar» no la toca.
    const guarda = structuredClone(partida);
    for (const p of [partida, guarda]) {
      de(p).infraestructuras.redes.regasificadoras.cap.fill(0);
      suyo(p, 'gas').cortan = { DZA: '2030-01-01', NOR: '2030-01-01' };
    }
    expect(decidir(guarda, 'gas', { uso: 'guardar' })).toBe(true);
    pasar(partida, 1, EUROPA);
    pasar(guarda, 1, EUROPA);
    expect(suyo(partida, 'gas').falta).toBeLessThan(0.4 * suyo(guarda, 'gas').falta);
    expect(diasGuardados(suyo(guarda, 'gas'))).toBeGreaterThan(80);
  });

  it('vender la reserva da dinero y abarata, hasta que se acaba', () => {
    const partida = nueva();
    const quieto = nueva();
    expect(decidir(partida, 'petroleo', { uso: 'vender' })).toBe(true);
    pasar(partida, 4, EUROPA);
    pasar(quieto, 4, EUROPA);
    expect(de(partida).energia.gastoCombustibles).toBeLessThan(0);
    expect(suyo(partida, 'petroleo').precio).toBeLessThan(suyo(quieto, 'petroleo').precio);
    pasar(partida, 16, EUROPA);
    expect(diasGuardados(suyo(partida, 'petroleo'))).toBeLessThan(5);
  });

  it('quien vende puede sacar menos: sube el precio, pero vende menos y agota antes o después', () => {
    const menos = nueva('SAU');
    const mas = nueva('SAU');
    expect(decidir(menos, 'petroleo', { ritmo: -1 })).toBe(true);
    expect(decidir(mas, 'petroleo', { ritmo: 1 })).toBe(true);
    // (Aquí, con todos los que compran y venden.)
    const todos = Object.keys(menos.paises);
    pasar(menos, 14, todos);
    pasar(mas, 14, todos);
    expect(menos.combustibles!.precio.petroleo).toBeGreaterThan(
      1.05 * mas.combustibles!.precio.petroleo,
    );
    expect(suyo(menos, 'petroleo').vende).toBeLessThan(0.85 * suyo(mas, 'petroleo').vende);
    expect(suyo(menos, 'petroleo').reservas).toBeGreaterThan(suyo(mas, 'petroleo').reservas);
    // Donde no hay nada que sacar no se decide.
    expect(decidir(nueva('BEL'), 'petroleo', { ritmo: 1 })).toBe(false);
  });

  it('dejar de vender a un país le hace daño y también cuesta a quien corta', () => {
    const partida = nueva('DZA');
    const quieto = nueva('DZA');
    const c = condicionesDeCombustible(partida, 'DZA', {
      combustible: 'gas',
      cambio: { corta: { a: 'ESP', si: true } },
    })!;
    expect(c.pierde).toBeGreaterThan(1e9);
    expect(decidir(partida, 'gas', { corta: { a: 'ESP', si: true } })).toBe(true);
    pasar(partida, 6, EUROPA);
    pasar(quieto, 6, EUROPA);
    expect(suyo(partida, 'gas').vende).toBeLessThan(suyo(quieto, 'gas').vende);
    expect(de(partida).energia.gastoCombustibles).toBeGreaterThan(
      de(quieto).energia.gastoCombustibles ?? 0,
    );
    expect(suyo(partida, 'gas', 'ESP').precio).toBeGreaterThan(suyo(quieto, 'gas', 'ESP').precio);
    // Y se puede volver a vender.
    expect(decidir(partida, 'gas', { corta: { a: 'ESP', si: false } })).toBe(true);
    expect(suyo(partida, 'gas', 'ESP').cortan).toBeUndefined();
  });

  it('un petróleo caro empeora a quien lo compra y mejora a quien lo vende', () => {
    const partida = nueva();
    partida.combustibles!.precio.petroleo = 2;
    for (let i = 0; i < 6; i++) {
      partida.combustibles!.precio.petroleo = 2;
      pasar(partida, 1, Object.keys(partida.paises));
    }
    expect(de(partida).energia.puestoCombustibles).toBeLessThan(-0.003);
    expect(de(partida, 'SAU').energia.puestoCombustibles).toBeGreaterThan(0.01);
    expect(de(partida, 'SAU').energia.gastoCombustibles).toBeLessThan(0);
    expect((partida.noticias ?? []).some((h) => h.tipo === 'subeCombustible')).toBe(true);
  });
});

describe('gasoductos y plantas de gas (Fase 47)', () => {
  it('un gasoducto nuevo deja traer más gas de ese país', () => {
    const partida = nueva();
    const [sitio] = sitiosDeGasoducto(de(partida));
    expect(sitio!.otro).toBe('DZA');
    const { otro: hasta, region } = sitio!;
    expect(impedimentoGasoducto(de(partida), hasta, partida.paises[hasta])).toBeNull();
    const c = condicionesDeGasoducto(de(partida), { hasta, tubos: 1 }, 'normal')!;
    expect(c.coste).toBeGreaterThan(1e8);
    const antes = loQueCabe(de(partida), 'ESP').tubos[hasta]!;
    const accion = { tipo: 'construir', que: 'gasoductos', region, hasta, edificios: 1 } as const;
    expect(obra(partida, { ...accion, ritmo: 'normal' })).toBe(true);
    expect(obra(partida, { ...accion, ritmo: 'normal' })).toBe(false);
    pasar(partida, 2 * c.meses + 12, ['ESP', 'DZA'], siempre(0.9999));
    expect(loQueCabe(de(partida), 'ESP').tubos[hasta]).toBeCloseTo(antes + c.twh, 1);
    expect(resumenDe(de(partida), 'gasoductos').cap).toBeCloseTo(c.twh, 1);
  });

  it('una planta para descargar barcos solo cabe en la costa y si se compra gas', () => {
    const partida = nueva();
    expect(impedimentoNueva(de(partida), 'regasificadoras', 'ESP-comunidad-de-madrid')).toBe(
      'sinMar',
    );
    const region = 'ESP-andalucia';
    expect(impedimentoNueva(de(partida), 'regasificadoras', region)).toBeNull();
    const antes = loQueCabe(de(partida), 'ESP').barcos;
    expect(
      obra(partida, {
        tipo: 'construir',
        que: 'regasificadoras',
        region,
        edificios: 1,
        ritmo: 'normal',
      }),
    ).toBe(true);
    pasar(partida, 80, ['ESP'], siempre(0.9999));
    expect(loQueCabe(de(partida), 'ESP').barcos).toBeGreaterThan(antes + 50);
    const rus = nueva('RUS');
    expect(impedimentoNueva(de(rus), 'regasificadoras', zonasDe(de(rus))[0]!)).toBe('sinCompras');
  });
});

describe('lo que hacen los demás (Fase 47)', () => {
  it('un país puede cortar a otro que depende de él, y se cuenta', () => {
    const partida = nueva();
    // (Con el azar a favor, el primero que puede corta al que más le compra.)
    pasar(partida, 1, EUROPA, siempre(0));
    const cortes = (partida.noticias ?? []).filter((h) => h.tipo === 'cortaCombustible');
    expect(cortes.length).toBeGreaterThan(0);
    const { otro, que } = cortes[0]!.energia!.combustible!;
    expect(suyo(partida, que, otro).cortan).toBeDefined();
    // Y el corte acaba.
    pasar(partida, 9, EUROPA, siempre(0.5));
    expect(suyo(partida, que, otro).cortan).toBeUndefined();
  });

  it('al terminar un paro, las centrales de gas de quien lo saca vuelven a funcionar', () => {
    const partida = nueva('RUS');
    const gas = suyo(partida, 'gas', 'RUS');
    gas.paro = { parte: 0.7, hasta: '2010-09-01' };
    pasar(partida, 6, EUROPA);
    expect(suyo(partida, 'gas', 'RUS').paradas).toBeGreaterThan(0.3);
    pasar(partida, 30, EUROPA);
    expect(suyo(partida, 'gas', 'RUS').falta).toBe(0);
    expect(suyo(partida, 'gas', 'RUS').paradas ?? 0).toBeLessThan(0.05);
  });
  it('un paro en los pozos quita petróleo del mercado y sube el precio', () => {
    const partida = nueva();
    const quieto = nueva();
    suyo(partida, 'petroleo', 'SAU').paro = { parte: 0.6, hasta: '2011-06-01' };
    pasar(partida, 8, EUROPA);
    pasar(quieto, 8, EUROPA);
    expect(partida.combustibles!.precio.petroleo).toBeGreaterThan(
      1.15 * quieto.combustibles!.precio.petroleo,
    );
    pasar(partida, 12, EUROPA);
    expect(suyo(partida, 'petroleo', 'SAU').paro).toBeUndefined();
  });
});
