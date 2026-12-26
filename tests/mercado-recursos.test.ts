// @vitest-environment happy-dom
/** El mercado mundial de los minerales y quién los explota (Fase 51). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar, type Azar } from '../src/sim/azar';
import {
  condicionesDeCobro,
  condicionesDeEmpresa,
  condicionesDeReserva,
  condicionesDeVeto,
  impedimentoEmpresa,
  impedimentoVeto,
  valorHoy,
} from '../src/sim/decidir-explotacion';
import { decidirRecursos, sistemaRecursos } from '../src/sim/decidir-recursos';
import { sumarMeses } from '../src/sim/efectos';
import { mesDeEnergia } from '../src/sim/energia';
import { animaDe, explotaEn2010, explotaHoy } from '../src/sim/explotacion';
import {
  balanceDelMundo,
  comercioDe,
  loQueGana,
  loQueGasta,
  mesDelMercado,
  ponerMinerales,
  quienVende,
  rentaDe,
  type MercadoDeMinerales,
} from '../src/sim/mercado-recursos';
import { crearPartida, type EstadoPais, type Partida } from '../src/sim/partida';
import type { ConRecursos } from '../src/sim/recursos';
import { MINERALES, mundoEn2010, type Mineral } from '../src/sim/recursos-2010';
import { cifrasDe, titularDe } from '../src/ui/hechos-vista';

const { paises } = JSON.parse(
  readFileSync('public/data/paises-2010.json', 'utf8'),
) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
let semilla = 5150;
const nueva = (paisId = 'ESP'): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: semilla++ },
    paises,
    gobiernos,
  );
type Estado = EstadoPais & ConRecursos;
const de = (partida: Partida, id = partida.jugador.paisId): Estado => partida.paises[id] as Estado;
const mundoDe = (partida: Partida): MercadoDeMinerales => partida.minerales!;
/** Sin suerte ni para bien ni para mal: el precio no baila. */
const quieto: Azar = { ...crearAzar(1), siguiente: () => 0.5, probabilidad: () => false };
const pasar = (partida: Partida, meses: number, azar: Azar = quieto): void => {
  for (let i = 0; i < meses; i++) {
    partida.fecha = sumarMeses(partida.fecha, 1);
    sistemaRecursos([{ ritmo: 'mensual', fecha: partida.fecha } as never], partida, azar);
  }
};

describe('El precio mundial de los minerales', () => {
  it('en 2010 se gasta lo que se saca, y venden y compran quienes toca', () => {
    const partida = nueva();
    for (const que of MINERALES) {
      const { gastan, sacan } = balanceDelMundo(partida.paises, que, mundoDe(partida));
      expect(gastan / sacan, que).toBeCloseTo(1, 2);
    }
    const primero = (que: Mineral, mirar: 'vende' | 'compra'): string =>
      quienVende(partida, que, mirar)[0]!.pais;
    expect(primero('cobre', 'vende')).toBe('CHL');
    expect(primero('hierro', 'vende')).toBe('AUS');
    expect(primero('hierro', 'compra')).toBe('CHN');
    expect(primero('tierrasRaras', 'vende')).toBe('CHN');
    expect(primero('tierrasRaras', 'compra')).toBe('JPN');
    expect(primero('cobalto', 'vende')).toBe('COD');
  });

  it('si un gran vendedor saca menos, el precio sube en todo el mundo; si sobra, baja', () => {
    const [igual, sube, baja] = [nueva(), nueva(), nueva()];
    decidirRecursos(sube, 'CHL', { cambio: { ritmo: { cobre: 0 } } });
    for (const m of de(baja, 'CHL').recursos.minas.cobre!.hay) m[1] *= 1.6;
    for (const p of [igual, sube, baja]) pasar(p, 18);
    const cobre = (p: Partida): number => mundoDe(p).precio.cobre;
    expect(cobre(igual)).toBeGreaterThan(0.85);
    expect(cobre(igual)).toBeLessThan(1.15);
    expect(cobre(sube)).toBeGreaterThan(1.7);
    expect(cobre(baja)).toBeLessThan(0.75);
    // Los demás minerales no se mueven por ello.
    expect(mundoDe(sube).precio.hierro).toBeCloseTo(mundoDe(igual).precio.hierro, 1);
    expect(mundoDe(sube).serie).toHaveLength(18);
  });

  it('quien vende gana con el precio alto y pierde con el bajo; quien compra, al revés', () => {
    const partida = nueva();
    const mundo = mundoDe(partida);
    const renta = (pais: string, precio: number): number => {
      mundo.precio.cobre = precio;
      return rentaDe(de(partida, pais), pais, mundo);
    };
    expect(renta('CHL', 1)).toBeCloseTo(0, 6);
    expect(renta('CHL', 1.8)).toBeGreaterThan(0.02);
    expect(renta('CHL', 0.5)).toBeLessThan(-0.02);
    expect(renta('DEU', 1.8)).toBeLessThan(0);
    expect(renta('DEU', 0.5)).toBeGreaterThan(0);
    // Y se nota: el país de verdad produce menos.
    const [igual, malo] = [nueva('CHL'), nueva('CHL')];
    for (const p of [igual, malo]) pasar(p, 1);
    mundoDe(malo).precio.cobre = 0.5;
    mundoDe(malo).baila.cobre = -0.8;
    for (const p of [igual, malo]) pasar(p, 8);
    expect(de(malo).economia.pib).toBeLessThan(0.985 * de(igual).economia.pib);
    expect(de(malo).recursos.gasto!).toBeGreaterThan(de(igual).recursos.gasto ?? 0);
  });

  it('el carbón caro encarece la electricidad de quien lo quema', () => {
    const partida = nueva('POL');
    const mundo = mundoDe(partida);
    mundo.precio.carbon = 2;
    mundo.baila.carbon = 0.7;
    pasar(partida, 2);
    const { energia } = de(partida);
    expect(energia!.minerales![0]).toBeGreaterThan(1.3);
    const cuesta = (carbon: number): number => {
      const copia = structuredClone(de(partida));
      copia.energia!.minerales = [carbon, 1];
      mesDeEnergia(copia as never, partida.fecha, 0);
      return copia.energia!.coste;
    };
    expect(cuesta(1.6)).toBeGreaterThan(1.05 * cuesta(1));
  });

  it('con buenos precios las empresas amplían las minas, y con malos las dejan caer', () => {
    const [bien, mal] = [nueva('CHL'), nueva('CHL')];
    for (const [p, n] of [
      [bien, 2],
      [mal, 0.5],
    ] as const) {
      const mundo = mundoDe(p);
      mundo.lento.cobre = n;
      mundo.precio.cobre = n;
      mundo.baila.cobre = Math.log(n);
      pasar(p, 12);
    }
    const era = mundoEn2010().cobre.saca;
    const saca = (p: Partida): number => de(p).recursos.minas.cobre!.saca / era;
    expect(saca(bien)).toBeGreaterThan(1.05 * saca(mal));
  });

  it('se mueve de un año a otro, sin salirse de lo posible', () => {
    const partida = nueva();
    const azar = crearAzar(77);
    for (let i = 0; i < 120; i++) mesDelMercado(partida, azar);
    for (const [k, que] of MINERALES.entries()) {
      const serie = mundoDe(partida).serie.map((f) => f[k]!);
      expect(Math.max(...serie) - Math.min(...serie), que).toBeGreaterThan(0.08);
      expect(Math.min(...serie), que).toBeGreaterThanOrEqual(0.3);
      expect(Math.max(...serie), que).toBeLessThanOrEqual(7);
    }
  });

  it('una partida antigua empieza el mercado al cargarla, y una nueva no cambia nada el primer día', () => {
    const partida = nueva();
    const antes = JSON.stringify(partida.minerales);
    delete partida.minerales;
    ponerMinerales(partida);
    expect(JSON.stringify(partida.minerales)).toBe(antes);
    const chile = de(partida, 'CHL');
    const comercio = comercioDe(chile, 'CHL', mundoDe(partida));
    expect(loQueGana(comercio, mundoDe(partida).precio)).toBe(0);
    expect(chile.recursos.gasto).toBeUndefined();
  });
});

describe('De quién son las empresas y lo que cobra el Estado', () => {
  it('en 2010, el petróleo saudí y el cobre chileno son del Estado; en Perú, de empresas de fuera', () => {
    const partida = nueva();
    const quien = (pais: string, que: 'petroleo' | Mineral): string =>
      explotaEn2010(de(partida, pais), pais, que).quien;
    expect(quien('SAU', 'petroleo')).toBe('estado');
    expect(quien('CHL', 'cobre')).toBe('estado');
    expect(quien('PER', 'cobre')).toBe('fuera');
    expect(quien('AUS', 'hierro')).toBe('pais');
    expect(quien('USA', 'petroleo')).toBe('pais');
  });

  it('cobrar más da dinero hoy y quita producción cada año; cobrar menos, al revés', () => {
    const [igual, mas, menos] = [nueva('AUS'), nueva('AUS'), nueva('AUS')];
    const c = condicionesDeCobro(de(mas), 'AUS', 'hierro', 0.4, mas);
    expect(c.alAnio).toBeGreaterThan(5e9);
    expect(c.anima).toBeLessThan(-0.03);
    decidirRecursos(mas, 'AUS', { cobra: { que: 'hierro', parte: 0.4 } });
    decidirRecursos(menos, 'AUS', { cobra: { que: 'hierro', parte: 0 } });
    expect(de(mas).recursos.gasto!).toBeLessThan(-5e9);
    expect(de(menos).recursos.gasto!).toBeGreaterThan(1e9);
    for (const p of [igual, mas, menos]) pasar(p, 48);
    const saca = (p: Partida): number => de(p).recursos.minas.hierro!.saca;
    expect(saca(mas)).toBeLessThan(0.9 * saca(igual));
    expect(saca(menos)).toBeGreaterThan(saca(igual));
  });

  it('pasar las empresas al Estado cuesta dinero durante años, o trae un conflicto si no se paga', () => {
    const [paga, no] = [nueva('PER'), nueva('PER')];
    const con = condicionesDeEmpresa(de(paga), 'PER', 'cobre', 'estado', true, paga);
    const sin = condicionesDeEmpresa(de(no), 'PER', 'cobre', 'estado', false, no);
    expect(con.coste).toBeGreaterThan(5e9);
    expect(sin.coste).toBe(0);
    expect(sin.prima).toBeGreaterThan(5 * con.prima);
    expect(sin.enfado).toBeGreaterThan(0.2);
    expect(con.enfado).toBe(0);
    expect(con.alAnio).toBeGreaterThan(0);
    expect(con.anima).toBeLessThan(0);
    for (const [p, si] of [
      [paga, true],
      [no, false],
    ] as const) {
      const hecho = decidirRecursos(p, 'PER', {
        empresa: { que: 'cobre', quien: 'estado', paga: si },
      });
      expect(hecho?.tipo).toBe('nacionaliza');
      expect(explotaHoy(de(p), 'PER', 'cobre')).toMatchObject({ quien: 'estado', cobra: 0.3 });
    }
    expect(de(no).mercado!.recargo).toBeGreaterThan(1.5);
    expect(de(paga).recursos.gasto!).toBeGreaterThan(de(no).recursos.gasto!);
    // El primer año, sin pagar se ingresa más que pagando; pero el país vende menos de lo demás.
    pasar(no, 12);
    pasar(paga, 12);
    expect(de(no).recursos.renta!).toBeLessThan(de(paga).recursos.renta!);
    // No se cambia otra vez hasta pasados dos años.
    expect(impedimentoEmpresa(de(no), 'PER', 'cobre', 'pais', no.fecha)).toBe('pronto');
    pasar(no, 40);
    expect(de(no).recursos.explotacion?.conflicto).toBeUndefined();
  });

  it('venderlas da dinero de una vez y se ingresa menos cada año', () => {
    const partida = nueva('CHL');
    const estado = de(partida);
    const { tesoreria } = estado;
    const c = condicionesDeEmpresa(estado, 'CHL', 'cobre', 'fuera', true, partida);
    expect(c.coste).toBeLessThan(-1e10);
    expect(c.alAnio).toBeLessThan(-1e9);
    expect(c.popularidad).toBeLessThan(-1);
    const hecho = decidirRecursos(partida, 'CHL', { empresa: { que: 'cobre', quien: 'fuera' } });
    expect(hecho?.tipo).toBe('privatiza');
    expect(estado.tesoreria).toBeCloseTo(tesoreria - c.coste, -3);
    // Vender y volver a comprar sale a perder.
    const otra = condicionesDeEmpresa(estado, 'CHL', 'cobre', 'estado', true, partida);
    expect(otra.coste).toBeGreaterThan(-c.coste);
  });

  it('con el petróleo también: Arabia Saudí cobra más y sus pozos sacan menos', () => {
    const partida = nueva('SAU');
    const estado = de(partida);
    expect(valorHoy(estado, 'petroleo', partida)).toBeGreaterThan(1e11);
    decidirRecursos(partida, 'SAU', { cobra: { que: 'petroleo', parte: 0.75 } });
    expect(estado.recursos.gasto!).toBeLessThan(-2e10);
    expect(estado.energia!.combustibles!.petroleo.anima!).toBeLessThan(-0.05);
    decidirRecursos(partida, 'SAU', { cobra: { que: 'petroleo', parte: 0.6 } });
    expect(estado.energia!.combustibles!.petroleo.anima).toBeUndefined();
    expect(estado.recursos.gasto).toBeUndefined();
    expect(estado.recursos.explotacion?.de).toBeUndefined();
  });

  it('sin decidir nada, nada cambia por ello', () => {
    const partida = nueva('CHL');
    for (const que of MINERALES) expect(animaDe(de(partida), 'CHL', que)).toBe(0);
    pasar(partida, 24);
    expect(de(partida).recursos.explotacion).toBeUndefined();
  });
});

describe('No dejar vender fuera, y las reservas', () => {
  it('encarece el mineral en el mundo, para las minas propias y falta en los países que lo compraban', () => {
    const [igual, veta] = [nueva('JPN'), nueva('JPN')];
    const c = condicionesDeVeto(veta, 'CHN', 'tierrasRaras');
    expect(c.parte).toBeGreaterThan(0.9);
    expect(c.compran).toContain('JPN');
    decidirRecursos(veta, 'CHN', { veto: { que: 'tierrasRaras', si: true } });
    const antes = de(veta, 'CHN').recursos.minas.tierrasRaras!.saca;
    for (const p of [igual, veta]) pasar(p, 14);
    expect(mundoDe(veta).precio.tierrasRaras).toBeGreaterThan(4);
    expect(mundoDe(veta).falta!.tierrasRaras).toBeGreaterThan(0.5);
    expect(de(veta, 'CHN').recursos.minas.tierrasRaras!.saca).toBeLessThan(0.6 * antes);
    expect(de(veta).economia.pib).toBeLessThan(0.997 * de(igual).economia.pib);
    // Los demás venden menos a China mientras dura el enfado.
    expect(de(veta, 'CHN').recursos.renta!).toBeLessThan(de(igual, 'CHN').recursos.renta ?? 0);
    expect(impedimentoVeto(veta, 'CHN', 'tierrasRaras')).toBeNull();
    decidirRecursos(veta, 'CHN', { veto: { que: 'tierrasRaras', si: false } });
    pasar(veta, 24);
    expect(mundoDe(veta).precio.tierrasRaras).toBeLessThan(2);
  });

  it('con los años, las fábricas se hacen en el país; al volver a vender fuera, se van perdiendo', () => {
    const partida = nueva('IDN');
    decidirRecursos(partida, 'IDN', { veto: { que: 'niquel', si: true } });
    pasar(partida, 48);
    const hay = de(partida).recursos.explotacion!.fabrica!.niquel!;
    expect(hay).toBeGreaterThan(0.15 * mundoEn2010().niquel.saca * 0.15);
    decidirRecursos(partida, 'IDN', { veto: { que: 'niquel', si: false } });
    pasar(partida, 24);
    expect(de(partida).recursos.explotacion?.fabrica?.niquel ?? 0).toBeLessThan(0.8 * hay);
  });

  it('una reserva cuesta dinero al llenarla y cubre lo que falta', () => {
    const [sin, con] = [nueva('JPN'), nueva('JPN')];
    const { coste, cuanto } = condicionesDeReserva(
      de(con),
      'JPN',
      'tierrasRaras',
      24,
      mundoDe(con),
    );
    expect(coste).toBeGreaterThan(1e8);
    decidirRecursos(con, 'JPN', { guarda: { que: 'tierrasRaras', meses: 24 } });
    for (const p of [sin, con]) pasar(p, 42);
    expect(de(con).recursos.explotacion!.guarda!.tierrasRaras!.hay).toBeGreaterThan(0.9 * cuanto);
    expect(de(con).recursos.gasto!).toBeGreaterThan(0);
    for (const p of [sin, con]) {
      decidirRecursos(p, 'CHN', { veto: { que: 'tierrasRaras', si: true } });
      pasar(p, 14);
    }
    expect(de(con).recursos.renta!).toBeGreaterThan(de(sin).recursos.renta! + 0.001);
    expect(de(con).recursos.explotacion!.guarda!.tierrasRaras!.hay).toBeLessThan(0.75 * cuanto);
    // Al dejar de guardar se vende, al precio de hoy.
    decidirRecursos(con, 'JPN', { guarda: { que: 'tierrasRaras', meses: 0 } });
    pasar(con, 1);
    expect(de(con).recursos.explotacion!.compras!).toBeLessThan(0);
  });

  it('no se puede dejar de vender lo que no se vende, ni aceptar lo que no existe', () => {
    const partida = nueva('ESP');
    expect(impedimentoVeto(partida, 'ESP', 'hierro')).toBe('nadaQueVender');
    for (const accion of [
      { veto: { que: 'hierro', si: true } },
      { guarda: { que: 'hierro', meses: 5 } },
      { cobra: { que: 'bauxita', parte: 0.5 } },
      { cobra: { que: 'carbon', parte: Number.NaN } },
      { empresa: { que: 'carbon', quien: 'nadie' } },
    ]) {
      expect(decidirRecursos(partida, 'ESP', accion as never), JSON.stringify(accion)).toBeNull();
    }
  });
});

describe('Lo que se cuenta y lo que hacen los demás', () => {
  it('cada hecho tiene su titular y sus cifras', () => {
    const partida = nueva('CHL');
    const hechos = [
      decidirRecursos(partida, 'CHL', { cobra: { que: 'cobre', parte: 0.4 } }),
      decidirRecursos(partida, 'CHL', { empresa: { que: 'cobre', quien: 'fuera' } }),
      decidirRecursos(partida, 'CHL', { empresa: { que: 'oro', quien: 'estado', paga: false } }),
      decidirRecursos(partida, 'CHL', { veto: { que: 'litio', si: true } }),
      decidirRecursos(partida, 'CHL', { guarda: { que: 'carbon', meses: 6 } }),
    ];
    for (const h of hechos) {
      expect(h).not.toBeNull();
      const titular = titularDe(h!);
      expect(titular).not.toMatch(/[{}]|juego\./);
      expect(cifrasDe(h!).map((c) => c.nombre + c.valor)).not.toEqual([]);
      expect(JSON.stringify(cifrasDe(h!))).not.toMatch(/juego\.|undefined|NaN/);
    }
    expect(titularDe(hechos[0]!)).toMatch(/cobra más a las empresas de cobre: del 30\s% al 40\s%/);
  });

  it('si algo que se vende cambia mucho de precio, se avisa una vez', () => {
    const partida = nueva('CHL');
    pasar(partida, 13);
    partida.noticias = [];
    mundoDe(partida).precio.cobre = 1.8;
    mundoDe(partida).baila.cobre = 1.2;
    pasar(partida, 4);
    const suyas = partida.noticias.filter((h) => h.tipo === 'precioMineral');
    expect(suyas).toHaveLength(1);
    expect(titularDe(suyas[0]!)).toMatch(/El precio mundial de cobre sube un \d+\s%/);
  });

  it('los demás países deciden solos, unos bien y otros mal', () => {
    const partida = nueva();
    const azar = crearAzar(9);
    const tipos = new Set<string>();
    let veces = 0;
    for (let i = 0; i < 72; i++) {
      pasar(partida, 1, azar);
      for (const h of partida.noticias ?? []) {
        if (h.recursos && h.pais !== 'ESP') tipos.add(h.tipo);
        if (h.tipo === 'nacionaliza' || h.tipo === 'veto') veces++;
      }
      partida.noticias = [];
      partida.agenda = [];
    }
    expect(tipos.has('explotacion')).toBe(true);
    // (Sin exagerar: no pasa cada mes.)
    expect(veces).toBeLessThan(20);
    expect(de(partida).recursos.explotacion).toBeUndefined();
    expect(loQueGasta(de(partida), 'ESP', 'cobre', mundoDe(partida))).toBeGreaterThan(0);
  });
});
