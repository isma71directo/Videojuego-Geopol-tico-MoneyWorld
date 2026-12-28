/** La imagen de cada país en el mundo (Fase 58, tarea f58-t2): de dónde sale, para qué sirve y lo que se decide. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { Acontecimiento } from '../src/sim/acontecimientos';
import { puntosDelAtractivo } from '../src/sim/atractivo';
import { crearAzar } from '../src/sim/azar';
import {
  asuntosDelMundo,
  decidirImagen,
  loQueCuestaPrioritario,
  preverCampanas,
  preverPrioritario,
  preverPronuncia,
  prioritariosDe,
  rivalesDe,
  sistemaImagen,
} from '../src/sim/decidir-imagen';
import { sumarMeses } from '../src/sim/efectos';
import { archivoDe, aTexto, deTexto } from '../src/sim/guardado';
import {
  atraePorImagen,
  cambioDeImagen,
  haciaDondeVa,
  huellaDe,
  mesDeImagen,
  partesDeLaImagen,
  vendePorImagen,
} from '../src/sim/imagen';
import { crearPartida, ponerElMundo, type EstadoPais, type Partida } from '../src/sim/partida';
import { partesDeLaRelacion, relacionEntre } from '../src/sim/relaciones';
import { cifrasDe, detalleDe, titularDe } from '../src/ui/hechos-vista';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
const base = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 58 },
  conjunto.paises,
  gobiernos,
);
const nueva = (): Partida => structuredClone(base);
const de = (partida: Partida, pais = 'ESP'): Required<Pick<EstadoPais, 'imagen'>> & EstadoPais =>
  partida.paises[pais] as never;
const nota = (partida: Partida, pais = 'ESP'): number => de(partida, pais).imagen.nota;

let cuenta = 0;
/** Algo que ha pasado en un país. */
const pasa = (
  partida: Partida,
  pais: string,
  tipo: string,
  mas: Partial<Acontecimiento> = {},
): Acontecimiento => {
  const h = {
    ...{ id: `x${++cuenta}`, tipo, pais, fecha: partida.fecha, lugar: 0, intensidad: 3 },
    ...{ fallecidos: 0, danos: 0, coste: 0, pib: 0, popularidad: 0 },
    ...mas,
  } as Acontecimiento;
  const estado = partida.paises[pais]!;
  estado.historial = [...(estado.historial ?? []), h];
  return h;
};
const reprimir = { emergencia: { opcion: 'reprimir' } } as unknown as Partial<Acontecimiento>;
const azar = crearAzar(5);
const meses = (partida: Partida, n: number): void => {
  for (let i = 0; i < n; i++) {
    partida.fecha = sumarMeses(partida.fecha, 1);
    sistemaImagen([{ ritmo: 'mensual', fecha: partida.fecha }] as never, partida, azar);
  }
};

describe('la imagen de cada país', () => {
  it('al empezar cada país tiene la suya, y nada la ha cambiado', () => {
    for (const [pais, estado] of Object.entries(base.paises)) {
      if (!estado.economia) continue;
      expect(estado.imagen!.nota, pais).toBeGreaterThanOrEqual(5);
      expect(estado.imagen!.nota, pais).toBeLessThanOrEqual(90);
      expect(cambioDeImagen(estado), pais).toBe(0);
    }
    expect(nota(base, 'DEU')).toBeGreaterThan(nota(base, 'RUS') + 20);
    expect(nota(base, 'RUS')).toBeGreaterThan(nota(base, 'PRK') + 20);
    expect(partesDeLaImagen(base, 'ESP')).toEqual([]);
  });
  it('si no pasa nada, no mejora sola', () => {
    const partida = nueva();
    meses(partida, 12);
    expect(nota(partida)).toBeCloseTo(nota(base), 5);
  });
  it('si se hace mal, empeora: reprimir y no pagar cuestan imagen, y se tarda en recuperarla', () => {
    const partida = nueva();
    pasa(partida, 'ESP', 'manifestaciones', reprimir);
    pasa(partida, 'ESP', 'impago');
    meses(partida, 12);
    const peor = nota(partida);
    expect(peor).toBeLessThan(nota(base) - 9);
    const partes = partesDeLaImagen(partida, 'ESP').map((x) => x.motivo);
    expect(partes).toContain('represion');
    expect(partes).toContain('pagos');
    meses(partida, 60);
    expect(nota(partida)).toBeGreaterThan(peor + 6);
    expect(nota(partida)).toBeLessThanOrEqual(nota(base) + 0.1);
  });
  it('ayudar a otros países la mejora, pero con un límite', () => {
    const partida = nueva();
    de(partida, 'HTI').ayudadoPor = { ESP: 2 };
    meses(partida, 6);
    const poco = nota(partida);
    expect(poco).toBeGreaterThan(nota(base) + 1);
    const mucho = nueva();
    for (const x of ['HTI', 'CHL', 'PAK', 'PER', 'IDN', 'TUR'])
      de(mucho, x).ayudadoPor = { ESP: 9 };
    meses(mucho, 6);
    expect(nota(mucho)).toBeGreaterThan(poco);
    expect(nota(mucho)).toBeLessThan(nota(base) + 8);
  });
  it('cerrar la frontera a quien huye la empeora, y acogerlo la mejora', () => {
    const con = (opcion: string): number =>
      huellaDe({
        ...pasa(nueva(), 'ESP', 'llegadaRefugiados'),
        refugiados: {} as never,
        emergencia: { opcion } as never,
      })[0]!.puntos;
    expect(con('acoger')).toBeGreaterThan(0);
    expect(con('cerrarFrontera')).toBeLessThan(0);
  });
  it('las sanciones de los países que más pesan se notan más', () => {
    const con = (quien: string): number => {
      const partida = nueva();
      partida.sanciones = [{ de: quien, a: 'ESP', nivel: 2, desde: partida.fecha }] as never;
      return haciaDondeVa(partida, 'ESP');
    };
    expect(con('USA')).toBeLessThan(con('PRT'));
    expect(con('USA')).toBeLessThan(nota(base) - 8);
  });
});

describe('para qué sirve', () => {
  const conImagen = (cambio: number): Partida => {
    const partida = nueva();
    de(partida).imagen.nota += cambio;
    return partida;
  };
  it('atrae o aleja a las empresas de fuera y a quienes compran', () => {
    const [mal, bien] = [conImagen(-20), conImagen(10)];
    expect(atraePorImagen(de(mal))).toBeLessThan(-3);
    expect(atraePorImagen(de(bien))).toBeGreaterThan(1);
    expect(puntosDelAtractivo(de(mal) as never).imagen).toBeLessThan(0);
    expect(vendePorImagen('ESP', de(mal))).toBeLessThan(-0.015);
    expect(vendePorImagen('ESP', de(bien))).toBeGreaterThan(0);
    expect(vendePorImagen('ESP', de(base))).toBe(0);
  });
  it('cambia cómo se lleva con los demás, más con quien más libertades tiene', () => {
    const mal = conImagen(-25);
    const cambia = (otro: string): number =>
      relacionEntre(mal, 'ESP', otro) - relacionEntre(base, 'ESP', otro);
    expect(cambia('SWE')).toBeLessThan(-3);
    expect(cambia('CHN')).toBeGreaterThan(cambia('SWE'));
    expect(partesDeLaRelacion(mal, 'ESP', 'SWE').some((x) => x.motivo === 'imagen')).toBe(true);
  });
});

describe('los países prioritarios', () => {
  it('mejoran poco a poco, cuestan dinero todos los meses y molestan a sus rivales', () => {
    const partida = nueva();
    const [rival] = rivalesDe(partida, 'ISR');
    const [antes, conRival] = [
      relacionEntre(base, 'ESP', 'ISR'),
      relacionEntre(base, 'ESP', rival!),
    ];
    expect(decidirImagen(partida, 'ESP', { prioritario: { pais: 'ISR', si: true } })).toBeTruthy();
    const tenia = de(partida).tesoreria!;
    meses(partida, 1);
    expect(tenia - de(partida).tesoreria!).toBeCloseTo(loQueCuestaPrioritario(partida, 'ESP'), -3);
    const alMes = relacionEntre(partida, 'ESP', 'ISR');
    expect(alMes).toBeGreaterThan(antes);
    expect(alMes).toBeLessThan(antes + 2);
    meses(partida, 35);
    expect(relacionEntre(partida, 'ESP', 'ISR')).toBeGreaterThan(antes + 12);
    expect(relacionEntre(partida, 'ESP', rival!)).toBeLessThan(conRival - 3);
  });
  it('son tres como mucho, y no valen los territorios propios', () => {
    const partida = nueva();
    for (const pais of ['MAR', 'FRA', 'MEX'])
      expect(decidirImagen(partida, 'ESP', { prioritario: { pais, si: true } })).toBeTruthy();
    expect(preverPrioritario(partida, 'ESP', 'BRA').no).toBe('llenos');
    expect(decidirImagen(partida, 'ESP', { prioritario: { pais: 'BRA', si: true } })).toBeNull();
    expect(decidirImagen(partida, 'ESP', { prioritario: { pais: 'ESP', si: true } })).toBeNull();
    expect(prioritariosDe(partida, 'ESP')).toHaveLength(3);
  });
  it('dejar a uno se recuerda, y sin dinero se dejan todos', () => {
    const partida = nueva();
    decidirImagen(partida, 'ESP', { prioritario: { pais: 'MAR', si: true } });
    meses(partida, 12);
    decidirImagen(partida, 'ESP', { prioritario: { pais: 'MAR', si: false } });
    expect(relacionEntre(partida, 'ESP', 'MAR')).toBeLessThan(relacionEntre(base, 'ESP', 'MAR'));
    decidirImagen(partida, 'ESP', { prioritario: { pais: 'FRA', si: true } });
    de(partida).tesoreria = 0;
    meses(partida, 1);
    expect(prioritariosDe(partida, 'ESP')).toEqual([]);
  });
});

describe('pronunciarse', () => {
  const conAsunto = (pais = 'EGY', mas = reprimir): Partida => {
    const partida = nueva();
    pasa(partida, pais, 'manifestaciones', { intensidad: 4, ...mas });
    return partida;
  };
  it('solo de lo grave y de lo que acaba de pasar', () => {
    expect(asuntosDelMundo(base, 'ESP')).toEqual([]);
    expect(asuntosDelMundo(conAsunto('EGY', {}), 'ESP')).toEqual([]);
    const partida = conAsunto();
    expect(asuntosDelMundo(partida, 'ESP')).toMatchObject([{ pais: 'EGY', reprime: true }]);
    partida.fecha = sumarMeses(partida.fecha, 3);
    expect(asuntosDelMundo(partida, 'ESP')).toEqual([]);
  });
  it('gusta a unos y molesta a otros, y apoyar a quien reprime cuesta imagen', () => {
    for (const favor of [true, false]) {
      const partida = conAsunto();
      const [asunto] = asuntosDelMundo(partida, 'ESP');
      const p = preverPronuncia(partida, 'ESP', asunto!, favor);
      const antes = relacionEntre(partida, 'ESP', 'EGY');
      const accion = { pronuncia: { hecho: asunto!.hecho, pais: 'EGY', favor } };
      expect(decidirImagen(partida, 'ESP', accion)).toBeTruthy();
      const cambia = relacionEntre(partida, 'ESP', 'EGY') - antes;
      expect(cambia).toBeCloseTo(p.puntos, 0);
      expect(Math.sign(cambia)).toBe(favor ? 1 : -1);
      expect(Math.sign(p.imagen)).toBe(favor ? -1 : 1);
      expect(partesDeLaImagen(partida, 'ESP')).toEqual([
        { motivo: 'declaraciones', puntos: p.imagen },
      ]);
      // (Solo una vez por asunto.)
      expect(decidirImagen(partida, 'ESP', accion)).toBeNull();
    }
  });
  it('los de fuera también critican al país si reprime', () => {
    const partida = nueva();
    pasa(partida, 'ESP', 'disturbios', { intensidad: 4, ...reprimir });
    const antes = relacionEntre(partida, 'ESP', 'USA');
    meses(partida, 2);
    const h = de(partida).historial!.find((x) => x.tipo === 'criticaFuera');
    expect(h?.imagen?.quienes?.length).toBeGreaterThan(1);
    const [quien] = h!.imagen!.quienes!;
    expect(relacionEntre(partida, 'ESP', quien!)).toBeLessThan(
      quien === 'USA' ? antes : relacionEntre(base, 'ESP', quien!),
    );
  });
});

describe('las campañas', () => {
  it('cuestan más cuanto más grandes, y duran un año', () => {
    const partida = nueva();
    const [uno, dos, tres] = preverCampanas(partida, 'ESP');
    expect(uno!.cuesta).toBeLessThan(dos!.cuesta);
    expect(dos!.gana).toBeLessThan(tres!.gana);
    const tenia = de(partida).tesoreria!;
    expect(decidirImagen(partida, 'ESP', { campana: 3 })).toBeTruthy();
    expect(tenia - de(partida).tesoreria!).toBeCloseTo(tres!.cuesta, -1);
    expect(decidirImagen(partida, 'ESP', { campana: 1 })).toBeNull();
    meses(partida, 11);
    expect(nota(partida)).toBeGreaterThan(nota(base) + 4);
    meses(partida, 24);
    expect(de(partida).imagen.campana).toBeUndefined();
    expect(nota(partida)).toBeLessThan(nota(base) + 0.5);
  });
  it('convencen poco si lo que se hace las desmiente, y sin dinero no se pagan', () => {
    const partida = nueva();
    const bien = preverCampanas(partida, 'ESP')[2]!.gana;
    pasa(partida, 'ESP', 'impago');
    meses(partida, 2);
    expect(preverCampanas(partida, 'ESP')[2]!.gana).toBeLessThan(bien / 2);
    de(partida).tesoreria = 1;
    expect(decidirImagen(partida, 'ESP', { campana: 1 })).toBeNull();
  });
});

describe('los avisos y las partidas', () => {
  it('se avisa si cambia mucho, sin repetirlo', () => {
    const partida = nueva();
    pasa(partida, 'ESP', 'impago');
    meses(partida, 12);
    const avisos = de(partida).historial!.filter((x) => x.tipo === 'imagenBaja');
    expect(avisos.length).toBeGreaterThan(0);
    expect(avisos.length).toBeLessThanOrEqual(2);
    expect(avisos[0]!.imagen).toMatchObject({ motivo: 'pagos' });
  });
  it('cada noticia tiene su texto', () => {
    const partida = nueva();
    for (const pais of ['EGY', 'SYR'])
      pasa(partida, pais, 'disturbios', { intensidad: 5, ...reprimir });
    pasa(partida, 'ESP', 'disturbios', { intensidad: 5, ...reprimir });
    pasa(partida, 'ESP', 'impago');
    decidirImagen(partida, 'ESP', { prioritario: { pais: 'MAR', si: true } });
    decidirImagen(partida, 'ESP', { prioritario: { pais: 'MAR', si: false } });
    decidirImagen(partida, 'ESP', { campana: 2 });
    asuntosDelMundo(partida, 'ESP').forEach(({ hecho, pais }, i) =>
      decidirImagen(partida, 'ESP', { pronuncia: { hecho, pais, favor: i === 0 } }),
    );
    meses(partida, 10);
    const suyos = de(partida).historial!.filter((x) => x.imagen);
    expect(new Set(suyos.map((x) => x.tipo)).size).toBe(5);
    for (const h of suyos) {
      const dice = [titularDe(h), detalleDe(h), ...cifrasDe(h).flatMap((x) => Object.values(x))];
      expect(dice.join(' '), h.tipo).not.toMatch(/undefined|NaN|juego\.|\{/);
    }
  });
  it('se guarda, y las partidas de antes la reciben al cargarse', () => {
    const partida = nueva();
    decidirImagen(partida, 'ESP', { campana: 1 });
    const vuelta = deTexto(aTexto(archivoDe(partida, '0.59.0', new Date(0)))).partida;
    expect(vuelta.paises.ESP!.imagen).toEqual(partida.paises.ESP!.imagen);
    mesDeImagen(vuelta);
    expect(nota(vuelta)).toBeGreaterThan(nota(base));
    // (Una partida anterior a la Fase 58 no la tiene.)
    for (const estado of Object.values(vuelta.paises)) delete estado.imagen;
    // (Ni una anterior a la 0.58.1 los precios del mundo y las rutas.)
    delete vuelta.mercado;
    delete vuelta.rutas;
    ponerElMundo(vuelta);
    expect(vuelta.mercado).toEqual(base.mercado);
    expect(vuelta.rutas).toEqual(base.rutas);
    expect(nota(vuelta, 'DEU')).toBe(nota(base, 'DEU'));
  });
});
