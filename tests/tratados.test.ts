/** Los tratados de libre comercio, las sanciones y de quién se depende (Fase 57, tarea f57-t3): el motor. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { medir, politicaDe, loQueVendePorGrupos } from '../src/sim/aranceles';
import { crearAzar, type Azar } from '../src/sim/azar';
import { contratosDe } from '../src/sim/combustibles';
import { conComercio, sociosDe, type ConComercio } from '../src/sim/comercio';
import { preverContrato } from '../src/sim/decidir-contratos';
import { sistemaComercio } from '../src/sim/decidir-comercio';
import { decidirAranceles, sistemaAranceles } from '../src/sim/decidir-aranceles';
import { motivoContra, preverSancion, reprime, sancionDe } from '../src/sim/decidir-sanciones';
import {
  decidirTratados,
  gustaPropuesta,
  sistemaTratados,
  type AccionTratados,
} from '../src/sim/decidir-tratados';
import { dependenciasDe, riesgoDeDepender } from '../src/sim/dependencias';
import { precioDeHoy } from '../src/sim/bienes';
import { sumarDias, sumarMeses } from '../src/sim/efectos';
import { fechasSenaladas } from '../src/sim/fechas-senaladas';
import { decidirGobierno } from '../src/sim/gobierno';
import { archivoDe, aTexto, deTexto } from '../src/sim/guardado';
import {
  CAPITULOS,
  conQuienHayTratado,
  eraDe2010,
  hayTratado,
  mapaDe,
  todosA,
  type Capitulos,
} from '../src/sim/libre-comercio';
import { tratadoEnTramite } from '../src/sim/medidas';
import {
  aMedias,
  conQuienTratar,
  impideAbrir,
  loQueQuiere,
  preverTratado,
  preverVotoTratado,
  probabilidadDeAbrir,
  probabilidadDeCeder,
} from '../src/sim/negociar-tratados';
import { crearPartida, type Partida } from '../src/sim/partida';
import { idDelLider, opinionDe, personajeDe } from '../src/sim/personajes';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
const crear = (paisId: string): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: 5760 },
    conjunto.paises,
    gobiernos,
  );
const base = { USA: crear('USA'), ESP: crear('ESP'), CHN: crear('CHN') };
const nueva = (pais: keyof typeof base = 'USA'): Partida => structuredClone(base[pais]);
const de = (partida: Partida, id: string): ConComercio => partida.paises[id] as ConComercio;
/** Un azar que siempre saca lo mismo; `suerte`: si sale lo que es probable. */
const dado = (suerte: (p: number) => boolean = () => false, n = 0.5): Azar => ({
  ...crearAzar(1),
  siguiente: () => n,
  probabilidad: suerte,
  normal: (media = 0) => media,
});
const SALE = dado((p) => p >= 0.3);
const orden = (partida: Partida, accion: AccionTratados, azar: Azar = SALE) =>
  decidirTratados(partida, partida.jugador.paisId, accion, azar);
const pasar = (partida: Partida, meses: number, azar: Azar = dado()): void => {
  const fin = sumarMeses(partida.fecha, meses);
  while (partida.fecha < fin) {
    partida.fecha = sumarDias(partida.fecha, 1);
    const { fecha } = partida;
    for (const ritmo of fecha.endsWith('-01') ? ['diario', 'mensual'] : ['diario']) {
      sistemaTratados([{ ritmo, fecha } as never], partida, azar);
      sistemaAranceles([{ ritmo, fecha } as never], partida, azar);
    }
    if (fecha.endsWith('-01')) {
      sistemaComercio([{ ritmo: 'mensual', fecha } as never], partida, azar);
    }
  }
};
const hechos = (partida: Partida, tipo: string) =>
  (partida.paises[partida.jugador.paisId]!.historial ?? []).filter((h) => h.tipo === tipo);
const opinion = (partida: Partida, pais: string): number =>
  opinionDe(partida, personajeDe(partida, idDelLider(pais))!);
/** Lo que se venden dos países al año. */
const comercioCon = (partida: Partida, pais: string, con: string): number => {
  const s = sociosDe(partida, pais)!.lista.find((x) => x.pais === con);
  return (s?.vende ?? 0) + (s?.compra ?? 0);
};
const TODO: Capitulos = todosA(2);

describe('lo que hay entre los países', () => {
  it('los tratados de 2010 y las uniones ya cuentan, y sin nada nuevo nada cambia', () => {
    const partida = nueva();
    expect(hayTratado(partida, 'USA', 'MEX')).toBe(true);
    expect(hayTratado(partida, 'USA', 'CHN')).toBe(false);
    expect(eraDe2010(partida, 'USA', 'CAN')).toBe(true);
    expect(conQuienHayTratado(partida, 'USA', Object.keys(partida.paises))).toContain('CAN');
    const mapa = mapaDe(partida);
    expect(mapa.entre('USA', 'MEX').industria).toBe(1);
    expect(mapa.entre('USA', 'JPN')).toMatchObject({ industria: 0, cierra: 0, embargo: false });
    expect(mapa.cambia('USA')).toBe(false);
  });
  it('una sanción de una unión cuenta en todos sus países, y en los dos sentidos', () => {
    const partida = nueva('ESP');
    partida.sanciones = [{ id: 's', de: 'UE', a: 'IRN', nivel: 2, desde: partida.fecha }];
    const mapa = mapaDe(partida);
    for (const [a, b] of [
      ['ESP', 'IRN'],
      ['IRN', 'DEU'],
    ] as const) {
      expect(mapa.entre(a, b).cierra).toBeGreaterThan(0.3);
    }
    expect(mapa.entre('USA', 'IRN').cierra).toBe(0);
  });
});

describe('lo que se espera de un tratado', () => {
  it('los dos se venden más, y los sectores que compiten pierden', () => {
    const partida = nueva();
    const p = preverTratado(partida, 'USA', 'JPN', TODO);
    expect(p.ventas).toBeGreaterThan(0);
    expect(p.compras).toBeGreaterThan(0);
    expect(p.recauda).toBeLessThan(0);
    expect(p.precios).toBeLessThan(0);
    expect(p.produccion).toBeGreaterThan(0);
    expect(p.sectores.some((s) => s.cambio > 0)).toBe(true);
    expect(p.sectores.some((s) => s.cambio < 0)).toBe(true);
    // Cuanto más se abre, más se nota; y no se cambia nada al mirarlo.
    const poco = preverTratado(partida, 'USA', 'JPN', todosA(1));
    expect(poco.ventas).toBeGreaterThan(0);
    expect(poco.ventas).toBeLessThan(p.ventas);
    expect(partida.tratados).toBeUndefined();
  });
  it('si se hace mal, empeora: abrir todo con quien vende más barato cuesta empleos y popularidad', () => {
    const partida = nueva('ESP');
    const { aduanas } = partida;
    expect(aduanas).toBeUndefined();
    const suyo = crear('MAR');
    const mal = preverTratado(suyo, 'MAR', 'CHN', TODO);
    const bien = preverTratado(suyo, 'MAR', 'CHN', {
      ...todosA(0),
      servicios: 2,
      inversion: 2,
      normas: 1,
    });
    expect(mal.gusto).toBeLessThan(-1);
    expect(mal.sectores.at(-1)!.cambio).toBeLessThan(-0.02);
    expect(bien.gusto).toBeGreaterThan(mal.gusto);
    expect(bien.recauda).toBeGreaterThan(mal.recauda);
  });
  it('de verdad: con un tratado se comercia más entre los dos, y se va perdiendo lo que se protegía', () => {
    const con = nueva();
    const sin = nueva();
    con.tratados = [{ entre: ['USA', 'KOR'], desde: con.fecha, abre: TODO }];
    pasar(con, 18);
    pasar(sin, 18);
    expect(comercioCon(con, 'USA', 'KOR')).toBeGreaterThan(1.02 * comercioCon(sin, 'USA', 'KOR'));
    const vende = loQueVendePorGrupos(con);
    const usa = de(con, 'USA');
    const mide = medir('USA', usa, politicaDe(con, 'USA', usa), vende);
    const antes = medir('USA', de(sin, 'USA'), politicaDe(sin, 'USA', de(sin, 'USA')), vende);
    expect(mide.recauda).toBeLessThan(antes.recauda);
    // Quien queda fuera del tratado vende un poco menos.
    expect(de(con, 'JPN').comercio.gana).toBeLessThan(de(sin, 'JPN').comercio.gana);
  });
});

describe('la negociación', () => {
  it('cada uno quiere abrir lo que vende bien y cerrar lo que protege', () => {
    const partida = nueva();
    const [usa, japon] = [loQueQuiere(partida, 'USA', 'JPN'), loQueQuiere(partida, 'JPN', 'USA')];
    expect(usa.alimentos).toBeGreaterThan(japon.alimentos - 1);
    expect(loQueQuiere(partida, 'USA', 'IND').servicios).toBe(2);
    expect(loQueQuiere(partida, 'IND', 'USA').servicios).toBe(0);
    const medio = aMedias(usa, japon);
    for (const c of CAPITULOS) {
      expect(medio[c]).toBeGreaterThanOrEqual(Math.min(usa[c], japon[c]));
      expect(medio[c]).toBeLessThanOrEqual(Math.max(usa[c], japon[c]));
    }
    expect(conQuienTratar(partida, 'USA')).not.toContain('CAN');
    expect(impideAbrir(partida, 'USA', 'MEX')).toBe('tratado');
    expect(impideAbrir(partida, 'USA', 'USA')).toBe('mismo');
    expect(impideAbrir(partida, 'USA', 'DEU')).toBe('mismo');
  });
  it('se abre, avanza por rondas, se firma y lo vota el Parlamento en su día', () => {
    const partida = nueva();
    expect(orden(partida, { abre: 'JPN' })!.tipo).toBe('tratadoAbre');
    const [n] = partida.negociaciones!;
    expect(impideAbrir(partida, 'USA', 'JPN')).toBe('ya');
    expect(fechasSenaladas(partida)).toContainEqual(
      expect.objectContaining({ clase: 'tratado', dia: n!.proxima }),
    );
    // Se acercan de uno en uno y los capítulos iguales se cierran.
    pasar(
      partida,
      2,
      dado(() => true),
    );
    expect(partida.negociaciones![0]!.ronda).toBe(1);
    expect(partida.negociaciones![0]!.cerrados.length).toBeGreaterThan(0);
    orden(partida, { acepta: n!.id });
    const listo = partida.negociaciones![0]!;
    expect(listo.hasta! > partida.fecha).toBe(true);
    expect(hechos(partida, 'tratadoListo')).toHaveLength(1);
    expect(hayTratado(partida, 'USA', 'JPN')).toBe(false);
    decidirGobierno(partida, { tipo: 'tratados', accion: { firma: n!.id } }, SALE);
    const tramite = tratadoEnTramite(partida.paises.USA!.gabinete)!;
    expect(tramite.cambio.con).toBe('JPN');
    expect(tramite.vota > partida.fecha).toBe(true);
    expect(fechasSenaladas(partida)).toContainEqual(
      expect.objectContaining({ clase: 'votacion', dia: tramite.vota }),
    );
    // No se puede presentar dos veces.
    expect(decidirGobierno(partida, { tipo: 'tratados', accion: { firma: n!.id } }, SALE)).toBe(
      false,
    );
  });
  it('sin Parlamento que vote se aprueba al firmar, y entra en vigor si el otro lo ratifica', () => {
    const partida = nueva('CHN');
    orden(partida, { abre: 'KOR' });
    const { id } = partida.negociaciones![0]!;
    orden(partida, { acepta: id });
    const antes = opinion(partida, 'KOR');
    decidirGobierno(partida, { tipo: 'tratados', accion: { firma: id } }, SALE);
    expect(hayTratado(partida, 'CHN', 'KOR')).toBe(true);
    expect(partida.negociaciones).toBeUndefined();
    expect(opinion(partida, 'KOR')).toBeGreaterThan(antes);
    expect(hechos(partida, 'tratadoFirmado')).toHaveLength(1);
    // Romperlo sale caro: vuelve a pagar, empeora la relación y no se negocia en años.
    const { popularidad } = partida.paises.CHN!;
    expect(orden(partida, { rompe: 'KOR' })!.tipo).toBe('tratadoRoto');
    expect(hayTratado(partida, 'CHN', 'KOR')).toBe(false);
    expect(opinion(partida, 'KOR')).toBeLessThan(antes);
    expect(partida.paises.CHN!.popularidad).toBeLessThan(popularidad);
    expect(impideAbrir(partida, 'CHN', 'KOR')).toBe('pronto');
  });
  it('si no se cede en nada, el otro pierde el interés y fracasa', () => {
    const partida = nueva();
    orden(partida, { abre: 'MERCOSUR' });
    const n = partida.negociaciones![0]!;
    for (const c of CAPITULOS) {
      const otra = n.quiere[c] === 2 ? 0 : 2;
      if (n.pide[c] !== otra) orden(partida, { pide: n.id, capitulo: c, apertura: otra });
    }
    const { animo } = n;
    pasar(partida, 2);
    expect(partida.negociaciones![0]!.animo).toBeLessThan(animo);
    pasar(partida, 8);
    expect(partida.negociaciones).toBeUndefined();
    expect(hechos(partida, 'tratadoFracasa')).toHaveLength(1);
    expect(impideAbrir(partida, 'USA', 'MERCOSUR')).toBe('pronto');
  });
  it('al otro le cuesta más ceder en lo que más le importa, y acepta sentarse si gana con ello', () => {
    const partida = nueva();
    orden(partida, { abre: 'JPN' });
    const n = partida.negociaciones![0]!;
    n.pide = todosA(2);
    n.quiere = { ...todosA(1), alimentos: 0 };
    expect(probabilidadDeCeder(partida, n, 'alimentos')).toBeLessThan(
      probabilidadDeCeder(partida, n, 'industria'),
    );
    expect(probabilidadDeAbrir(partida, 'USA', 'JPN', 0.02)).toBeGreaterThan(
      probabilidadDeAbrir(partida, 'USA', 'JPN', 0.001),
    );
  });
  it('un tratado que gusta tiene más votos, y uno rechazado no entra en vigor', () => {
    const partida = nueva();
    const usa = partida.paises.USA!;
    const con = (gusto: number) => preverVotoTratado(usa, { con: 'JPN', abre: TODO, gusto })!.apoyo;
    expect(con(2)).toBeGreaterThan(con(-3));
  });
  it('otro país lo puede pedir: se contesta, y si no se contesta se retira', () => {
    const partida = nueva();
    pasar(
      partida,
      1,
      dado((p) => p > 0.04 && p < 0.05),
    );
    const [oferta] = partida.negociaciones!;
    expect(oferta!.espera).toBeDefined();
    expect(hechos(partida, 'tratadoOferta')).toHaveLength(1);
    const otra = structuredClone(partida);
    expect(orden(partida, { contesta: oferta!.id, si: true })!.tipo).toBe('tratadoAbre');
    expect(partida.negociaciones![0]!.espera).toBeUndefined();
    pasar(otra, 4);
    expect(otra.negociaciones).toBeUndefined();
  });
  it('los datos que no son de una negociación no hacen nada', () => {
    const partida = nueva();
    const antes = structuredClone(partida);
    for (const mala of [
      { abre: 'nada' },
      { abre: 'MEX' },
      { pide: 'x', capitulo: 'industria', apertura: 1 },
      { acepta: 'x' },
      { deja: 'x' },
      { rompe: 'CHN' },
      { sanciona: 'USA', nivel: 1 },
      { sanciona: 'IRN', nivel: 7 },
      { sanciona: 'IRN', nivel: 0 },
      { vota: 'x', favor: true },
    ] as never[]) {
      expect(orden(partida, mala)).toBeNull();
    }
    expect(partida).toEqual(antes);
  });
});

describe('en la Unión Europea', () => {
  it('se pide, se vota entre todos y negocia la Unión', () => {
    const partida = nueva('ESP');
    expect(orden(partida, { abre: 'KOR' })!.tipo).toBe('propuestaPide');
    expect(partida.negociaciones).toBeUndefined();
    const [p] = partida.propuestas!;
    expect(p).toMatchObject({ union: 'UE', pide: 'ESP', voto: true });
    expect(fechasSenaladas(partida)).toContainEqual(
      expect.objectContaining({ clase: 'propuesta', dia: p!.fecha }),
    );
    expect(orden(partida, { abre: 'KOR' })).toBeNull();
    expect(gustaPropuesta(partida, 'DEU', { hace: 'abrir', con: 'KOR' })).toBeGreaterThan(0);
    pasar(
      partida,
      3,
      dado((q) => q >= 0.3),
    );
    expect(partida.propuestas).toBeUndefined();
    expect(hechos(partida, 'propuestaVota')[0]!.comercio).toMatchObject({ gana: true });
    const [n] = partida.negociaciones!;
    expect(n!.entre).toEqual(['UE', 'KOR']);
    // La lleva la Unión: el país no decide en la mesa, y al cerrar se vuelve a votar.
    expect(orden(partida, { acepta: n!.id })).toBeNull();
    pasar(
      partida,
      8,
      dado(() => true),
    );
    expect(hayTratado(partida, 'ESP', 'KOR')).toBe(true);
    expect(hayTratado(partida, 'DEU', 'KOR')).toBe(true);
  });
  it('para sancionar también se vota: sin motivo es difícil que salga', () => {
    const partida = nueva('ESP');
    const que = { hace: 'sancionar', con: 'RUS', nivel: 3 } as const;
    expect(gustaPropuesta(partida, 'DEU', que)).toBeLessThan(0);
    orden(partida, { sanciona: 'RUS', nivel: 3 });
    pasar(partida, 3);
    expect(partida.sanciones).toBeUndefined();
    expect(hechos(partida, 'propuestaVota')[0]!.comercio).toMatchObject({ gana: false });
  });
});

describe('las sanciones', () => {
  it('sancionar a un socio reduce el comercio de los dos, más cuanto más duras son', () => {
    const queda = ([1, 2, 3] as const).map((nivel) => {
      const partida = nueva();
      expect(orden(partida, { sanciona: 'CHN', nivel })!.tipo).toBe('sancionPuesta');
      pasar(partida, 14);
      return [comercioCon(partida, 'USA', 'CHN'), comercioCon(partida, 'CHN', 'USA')] as const;
    });
    const nada = nueva();
    pasar(nada, 14);
    const antes = comercioCon(nada, 'USA', 'CHN');
    expect(queda[0]![0]).toBeLessThan(0.95 * antes);
    expect(queda[1]![0]).toBeLessThan(0.7 * antes);
    expect(queda[2]![0]).toBeLessThan(0.15 * antes);
    expect(queda[2]![1]).toBeLessThan(0.15 * comercioCon(nada, 'CHN', 'USA'));
  });
  it('cuestan dinero y opinión: antes de decidir se ve lo que pierde cada uno', () => {
    const partida = nueva();
    const p = preverSancion(partida, 'USA', 'CHN', 2);
    expect(p.no).toBeNull();
    expect(p.ventas).toBeLessThan(0);
    expect(p.compras).toBeLessThan(0);
    expect(p.produccion).toBeLessThan(0);
    expect(p.precios).toBeGreaterThan(0);
    expect(p.suyo).toBeLessThan(0);
    const antes = opinion(partida, 'CHN');
    orden(partida, { sanciona: 'CHN', nivel: 2 });
    expect(opinion(partida, 'CHN')).toBeLessThan(antes - 15);
    // No se quitan al día siguiente; a los tres meses, sí.
    expect(preverSancion(partida, 'USA', 'CHN', 0).no).toBe('pronto');
    pasar(partida, 4);
    expect(orden(partida, { sanciona: 'CHN', nivel: 0 })!.tipo).toBe('sancionQuitada');
    expect(partida.sanciones).toBeUndefined();
  });
  it('un embargo corta el petróleo y rompe los contratos; al levantarlo se puede volver a vender', () => {
    const partida = nueva();
    const compra = (): number =>
      contratosDe(partida.paises.USA!.energia!.combustibles!.petroleo, 'USA', 'petroleo').VEN ?? 0;
    expect(compra()).toBeGreaterThan(0.02);
    expect(preverSancion(partida, 'USA', 'VEN', 3).energia[0]).toMatchObject({ que: 'petroleo' });
    orden(partida, { sanciona: 'VEN', nivel: 3 });
    const { cortan = [] } = partida.paises.USA!.energia!.combustibles!.petroleo as {
      cortan?: unknown;
    };
    expect(JSON.stringify(cortan)).toContain('VEN');
    pasar(partida, 4);
    orden(partida, { sanciona: 'VEN', nivel: 0 });
    expect(
      JSON.stringify(partida.paises.USA!.energia!.combustibles!.petroleo.cortan ?? {}),
    ).not.toContain('VEN');
  });
  it('si se hace por algo y pierde mucho, el otro cede: retira sus aranceles', () => {
    const partida = nueva();
    expect(motivoContra(partida, 'USA', 'MEX')).toBeNull();
    decidirAranceles(partida, 'MEX', { cambia: { contra: 'USA', grupo: 'alimentos', valor: 40 } });
    expect(motivoContra(partida, 'USA', 'MEX')).toBe('aranceles');
    const p = preverSancion(partida, 'USA', 'MEX', 2);
    expect(p.cede).toBeGreaterThan(0.5);
    orden(partida, { sanciona: 'MEX', nivel: 2 }, dado());
    pasar(
      partida,
      1,
      dado((q) => q >= 0.1),
    );
    expect(partida.aduanas?.MEX?.contra?.USA).toBeUndefined();
    expect(hechos(partida, 'sancionCede')).toHaveLength(1);
    expect(sancionDe(partida, 'USA', 'MEX')!.motivo).toBeUndefined();
  });
  it('el sancionado puede contestar con un arancel', () => {
    const partida = nueva();
    orden(
      partida,
      { sanciona: 'IND', nivel: 1 },
      dado(() => true),
    );
    expect(partida.sanciones![0]!.contesta).toBeDefined();
    pasar(partida, 5);
    expect(partida.aduanas?.IND?.contra?.USA).toBeDefined();
    expect(partida.sanciones![0]!.contesta).toBeUndefined();
  });
  it('los demás sancionan a quien reprime, también al jugador, y con el tiempo lo retiran', () => {
    const partida = nueva('CHN');
    expect(reprime(partida, 'CHN')).toBe(false);
    partida.paises.CHN!.historial = [
      {
        ...hechoDe(partida),
        tipo: 'estallidoSocial',
        fecha: partida.fecha,
      },
    ] as never;
    expect(reprime(partida, 'CHN')).toBe(true);
    pasar(
      partida,
      1,
      dado((q) => q >= 0.35),
    );
    expect(partida.sanciones!.some((s) => s.de === 'USA' && s.a === 'CHN')).toBe(true);
    expect(hechos(partida, 'sancionRecibe').length).toBeGreaterThan(0);
    pasar(
      partida,
      24,
      dado((q) => q >= 0.05 && q < 0.09),
    );
    expect(partida.sanciones?.some((s) => s.de === 'USA' && s.a === 'CHN') ?? false).toBe(false);
  });
});
const hechoDe = (partida: Partida) => ({
  id: 'x',
  pais: partida.jugador.paisId,
  intensidad: 4,
  poblacion: 0,
  coste: 0,
  popularidad: 0,
});

describe('la partida', () => {
  it('lo nuevo se guarda y se carga', () => {
    const partida = nueva();
    orden(partida, { abre: 'JPN' });
    orden(partida, { sanciona: 'IRN', nivel: 2 });
    partida.tratados = [{ entre: ['USA', 'KOR'], desde: partida.fecha, abre: TODO }];
    const vuelta = deTexto(aTexto(archivoDe(partida, '0.58.0', new Date(0)))).partida;
    expect(vuelta.negociaciones).toEqual(partida.negociaciones);
    expect(vuelta.sanciones).toEqual(partida.sanciones);
    expect(hayTratado(vuelta, 'USA', 'KOR')).toBe(true);
  });
  it('los demás también firman tratados entre ellos, y se cuenta en su país', () => {
    const partida = nueva();
    pasar(
      partida,
      1,
      dado((p) => p >= 0.15 && p < 0.25),
    );
    expect(partida.tratados).toHaveLength(1);
    const [quien, con] = partida.tratados![0]!.entre;
    expect([quien, con]).not.toContain('USA');
    expect(quien).not.toBe(con);
  });
  it('un contrato no se puede tener con quien se tiene un embargo', () => {
    const partida = nueva();
    orden(partida, { sanciona: 'CHN', nivel: 3 });
    expect(
      preverContrato(partida, 'USA', {
        con: 'CHN',
        papel: 'vende',
        bien: 'cereales',
        cantidad: 1e6,
        precio: precioDeHoy(partida, 'cereales'),
        anios: 3,
      }).no,
    ).toBe('embargo');
  });
});

describe('de quién se depende', () => {
  it('dice el país al que más se compra de cada cosa y qué parte es', () => {
    const partida = nueva('ESP');
    const todas = dependenciasDe(partida, 'ESP');
    expect(todas.map((d) => d.que)).toEqual([
      'alimentos',
      'textil',
      'materias',
      'quimica',
      'vehiculos',
      'maquinas',
      'petroleo',
      'gas',
    ]);
    for (const { de: quien, parte } of todas) {
      expect(conComercio(partida.paises[quien!])).toBe(true);
      expect(parte).toBeGreaterThan(0);
      expect(parte).toBeLessThanOrEqual(1);
    }
    expect(todas.at(-1)!.de).toBe('DZA');
    expect(riesgoDeDepender(0.7)).toBe('alto');
    expect(riesgoDeDepender(0.1)).toBe('bajo');
  });
});
