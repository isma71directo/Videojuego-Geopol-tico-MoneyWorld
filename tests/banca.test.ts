/** Los bancos, el crédito, la vivienda y su regulación (tarea f28-t1). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar } from '../src/sim/azar';
import {
  burbujaDe,
  estadoDe,
  faltaBanca,
  impagosDe,
  mesDeLaBanca,
  ponerBanca,
  prestado,
  prestadoEnCasa,
  riesgoDeEstallido,
  solvencia,
  sumar,
  type Banca,
} from '../src/sim/banca';
import { avanzarMes, golpearSector, type EconomiaPais } from '../src/sim/economia';
import { desempaquetar, JUEGO } from '../src/sim/guardado';
import { crearPartida, FORMATO_PARTIDA, type Partida } from '../src/sim/partida';
import {
  costeDeRegular,
  impedimentoRegular,
  preverRegulacion,
  regular,
  regularComoIa,
} from '../src/sim/regulacion';
import { estallarBurbuja, sistemaBanca } from '../src/sim/sistema-banca';

const leer = (ruta: string) => JSON.parse(readFileSync(resolve(ruta), 'utf8'));
const paises = leer('public/data/paises-2010.json') as ConjuntoPaises;
const gobiernos = leer('public/data/gobiernos-2010.json').paises;
const original = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 3 },
  paises.paises,
  gobiernos,
);
const nueva = (): Partida => structuredClone(original);
const de = (partida: Partida, id: string): { banca: Banca; economia: EconomiaPais } =>
  partida.paises[id] as { banca: Banca; economia: EconomiaPais };

/** Unos meses de los bancos y la economía de un país, y nada más. */
function pasar(
  { banca, economia }: { banca: Banca; economia: EconomiaPais },
  meses: number,
  cadaMes?: () => void,
): void {
  for (let mes = 0; mes < meses; mes++) {
    cadaMes?.();
    mesDeLaBanca(banca, economia);
    avanzarMes(economia);
  }
}
const credito = (banca: Banca): number => sumar(banca.bancos, prestadoEnCasa);
const capital = (banca: Banca): number =>
  sumar(banca.bancos, (b) => b.capital) / sumar(banca.bancos, prestado);

describe('los bancos en 2010', () => {
  it('cada país con economía tiene de tres a cinco, y entre todos dan el crédito del país', () => {
    for (const [id, { economia, banca }] of Object.entries(original.paises)) {
      if (!economia) continue;
      expect(banca!.bancos.length, id).toBeGreaterThanOrEqual(3);
      expect(banca!.bancos.length, id).toBeLessThanOrEqual(5);
      for (const b of banca!.bancos) {
        expect(b.capital, id).toBeGreaterThan(0);
        expect(['solido', 'justo'], `${id} ${solvencia(b)}`).toContain(estadoDe(b, banca!));
      }
      const partes = Object.values(banca!.exposicion);
      expect(partes.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
      expect(banca!.exposicion[id]).toBeUndefined();
    }
    const { banca, economia } = de(original, 'ESP');
    expect(credito(banca) / economia.pib).toBeCloseTo(2.25, 1);
    // España empieza con una burbuja; Alemania, no.
    expect(burbujaDe(banca.vivienda)).toBeGreaterThan(0.2);
    expect(burbujaDe(de(original, 'DEU').banca.vivienda)).toBeLessThan(0);
  });

  it('el dinero que tienen fuera está donde tienen más vínculos', () => {
    const { exposicion } = de(original, 'AUT').banca;
    // (Hungría es cien veces más pequeña que Estados Unidos, pero su banca es en parte austriaca.)
    for (const id of ['CZE', 'HUN', 'ROU', 'SVN']) {
      expect(exposicion[id], id).toBeGreaterThan(exposicion.CHN ?? 0);
    }
    expect(Object.keys(de(original, 'ESP').banca.exposicion)).toContain('PRT');
  });

  it('las partidas guardadas antes los reciben al cargar', () => {
    const vieja = structuredClone(original) as unknown as Record<string, unknown>;
    vieja.formato = 16;
    for (const estado of Object.values(vieja.paises as Partida['paises'])) {
      delete estado.banca;
      if (estado.economia) delete estado.economia.credito;
    }
    const { partida } = desempaquetar({ juego: JUEGO, partida: vieja });
    expect(partida.formato).toBe(FORMATO_PARTIDA);
    expect(faltaBanca(partida)).toBe(true);
    ponerBanca(partida, paises.paises);
    expect(faltaBanca(partida)).toBe(false);
    expect(partida.paises).toEqual(original.paises);
  });
});

describe('el crédito y la economía', () => {
  it('sin nada nuevo, el crédito no empuja ni frena la economía', () => {
    const con = de(nueva(), 'DEU');
    const sin = de(nueva(), 'DEU');
    pasar(con, 24);
    for (let mes = 0; mes < 24; mes++) avanzarMes(sin.economia);
    expect(Math.abs(con.economia.pib / sin.economia.pib - 1)).toBeLessThan(0.004);
    expect(capital(con.banca)).toBeGreaterThan(0.045);
  });

  it('con más paro hay más impagos, los bancos pierden capital y dan menos crédito', () => {
    const bien = de(nueva(), 'FRA');
    const mal = de(nueva(), 'FRA');
    const antes = impagosDe(mal.economia, mal.banca).creditos;
    pasar(bien, 36);
    pasar(mal, 36, () => {
      mal.economia.paro = mal.economia.paroEstructural + 0.08;
    });
    expect(impagosDe(mal.economia, mal.banca).creditos).toBeGreaterThan(antes);
    expect(sumar(mal.banca.bancos, (b) => b.morosidad)).toBeGreaterThan(
      1.5 * sumar(bien.banca.bancos, (b) => b.morosidad),
    );
    expect(capital(mal.banca)).toBeLessThan(capital(bien.banca) - 0.01);
    expect(credito(mal.banca)).toBeLessThan(0.95 * credito(bien.banca));
    expect(mal.economia.credito!.oferta).toBeLessThan(-0.03);
    // El banco que más arriesga es el que peor queda.
    const peor = mal.banca.bancos.reduce((a, b) => (solvencia(b) < solvencia(a) ? b : a));
    expect(peor.riesgo).toBe(Math.max(...mal.banca.bancos.map((b) => b.riesgo)));
  });

  it('con menos crédito se invierte menos', () => {
    const normal = de(nueva(), 'ITA');
    const seco = de(nueva(), 'ITA');
    pasar(normal, 12);
    for (const b of seco.banca.bancos) b.capital *= 0.5;
    pasar(seco, 12);
    expect(seco.economia.demanda.inversion).toBeLessThan(normal.economia.demanda.inversion * 0.96);
    expect(seco.economia.pib).toBeLessThan(normal.economia.pib);
    expect(seco.economia.paro).toBeGreaterThan(normal.economia.paro);
  });
});

describe('la vivienda', () => {
  it('una burbuja no se deshace sola, y cuanto mayor es, más probable es que estalle', () => {
    const { banca, economia } = de(nueva(), 'AUS');
    const antes = burbujaDe(banca.vivienda);
    pasar({ banca, economia }, 24);
    expect(burbujaDe(banca.vivienda)).toBeGreaterThan(antes - 0.05);
    const riesgo = riesgoDeEstallido(banca, economia);
    expect(riesgo).toBeGreaterThan(0.03);
    banca.vivienda.precio *= 1.2;
    expect(riesgoDeEstallido(banca, economia)).toBeGreaterThan(1.5 * riesgo);
    banca.vivienda.precio = banca.vivienda.justo;
    expect(riesgoDeEstallido(banca, economia)).toBe(0);
  });

  it('al estallar, el precio cae durante meses, se para la construcción y sufren los bancos', () => {
    const partida = nueva();
    const { banca, economia } = de(partida, 'ESP');
    const tranquila = de(nueva(), 'ESP');
    const paro = economia.paro;
    const construccion = economia.sectores.construccion.trabajo;
    estallarBurbuja(partida, 'ESP', '2010-02-01', crearAzar(1));
    expect(partida.paises.ESP!.historial!.at(-1)!.tipo).toBe('crisisVivienda');
    expect(economia.sectores.construccion.trabajo).toBeLessThan(0.8 * construccion);
    expect(economia.paro).toBeGreaterThan(paro + 0.01);
    pasar({ banca, economia }, 30);
    pasar(tranquila, 30);
    expect(banca.vivienda.precio).toBeLessThan(0.8);
    expect(burbujaDe(banca.vivienda)).toBeLessThan(0.05);
    expect(banca.vivienda.caida).toBeUndefined();
    expect(capital(banca)).toBeLessThan(capital(tranquila.banca));
    expect(economia.pib).toBeLessThan(tranquila.economia.pib);
  });

  it('un sector que se para deja a gente en paro', () => {
    const { economia } = de(nueva(), 'ESP');
    const { paro, paroEstructural, pib } = economia;
    golpearSector(economia, 'construccion', 0.3, 0.4);
    expect(economia.paro).toBeGreaterThan(paro);
    expect(economia.paroEstructural).toBeGreaterThan(paroEstructural);
    expect(economia.pib).toBeLessThan(pib);
  });
});

describe('regular los bancos', () => {
  const decidir = (partida: Partida, que: 'capital' | 'hipotecas', valor: number): boolean =>
    regular(partida, partida.jugador.paisId, { tipo: 'regular', que, valor });

  it('ser permisivo crece más ahora, pero infla la burbuja y debilita a los bancos', () => {
    const partida = nueva();
    partida.jugador.paisId = 'AUS';
    const meses = 36;
    const normal = preverRegulacion(partida, 'AUS', null, meses).at(-1)!;
    const laxo = preverRegulacion(partida, 'AUS', { capital: 2, hipotecas: 100 }, meses).at(-1)!;
    const estricto = preverRegulacion(partida, 'AUS', { capital: 7, hipotecas: 65 }, meses).at(-1)!;
    expect(laxo.credito!).toBeGreaterThan(normal.credito!);
    expect(estricto.credito!).toBeLessThan(normal.credito!);
    expect(laxo.pib).toBeGreaterThan(normal.pib);
    expect(estricto.pib).toBeLessThan(normal.pib);
    expect(laxo.vivienda!).toBeGreaterThan(normal.vivienda!);
    expect(laxo.estallido!).toBeGreaterThan(1.2 * normal.estallido!);
    expect(estricto.estallido!).toBeLessThan(normal.estallido!);
  });

  it('con poca regulación, una crisis deja a los bancos con menos capital', () => {
    const capitalTras = (exigido: number): number => {
      const pais = de(nueva(), 'FRA');
      pais.banca.regulacion.capital = exigido;
      pasar(pais, 36);
      pasar(pais, 36, () => {
        pais.economia.paro = pais.economia.paroEstructural + 0.07;
      });
      return capital(pais.banca);
    };
    expect(capitalTras(6)).toBeGreaterThan(capitalTras(2) + 0.01);
  });

  it('se puede cambiar cada tres meses, dentro de unos límites, y queda anotado', () => {
    const partida = nueva();
    const { banca } = de(partida, 'ESP');
    expect(impedimentoRegular(partida, 'ESP', { que: 'hipotecas', valor: 95 })).toBe('igual');
    expect(decidir(partida, 'hipotecas', 82)).toBe(true);
    expect(banca.regulacion.hipotecas).toBe(80);
    expect(decidir(partida, 'hipotecas', 60)).toBe(false);
    expect(decidir(partida, 'capital', 99)).toBe(true);
    expect(banca.regulacion.capital).toBe(16);
    const [una, otra] = partida.paises.ESP!.historial!.slice(-2);
    expect(una).toMatchObject({
      tipo: 'creditoFrenado',
      regulacion: { que: 'hipotecas', antes: 95, ahora: 80 },
    });
    expect(una!.popularidad).toBeLessThan(0);
    expect(otra!.tipo).toBe('creditoFrenado');
    partida.fecha = '2010-05-02';
    expect(decidir(partida, 'hipotecas', 90)).toBe(true);
    expect(partida.paises.ESP!.historial!.at(-1)!.tipo).toBe('creditoLiberado');
    expect(decidir(partida, 'capital', NaN)).toBe(false);
    expect(regular(partida, 'XXX', { tipo: 'regular', que: 'capital', valor: 8 })).toBe(false);
  });

  it('nada es gratis: pedir más capital resta confianza, y financiar menos, popularidad', () => {
    expect(costeDeRegular('capital', 2).confianza).toBeLessThan(0);
    expect(costeDeRegular('hipotecas', -10).popularidad).toBeLessThan(0);
    expect(costeDeRegular('hipotecas', 10).popularidad).toBeLessThan(
      -costeDeRegular('hipotecas', -10).popularidad,
    );
  });

  it('la IA también regula: un buen ministerio, para prevenir; uno malo, para crecer', () => {
    const partida = nueva();
    const estado = partida.paises.AUS!;
    const { regulacion, de2010 } = estado.banca!;
    /** Cuántas veces relaja las normas, de cada cien que las cambia. */
    const relaja = (servicio: number): number => {
      const azar = crearAzar(5);
      estado.presupuesto!.servicios!.calidad.economia = servicio;
      let laxas = 0;
      let todas = 0;
      for (let i = 0; i < 4000; i++) {
        const { capital, hipotecas } = de2010;
        Object.assign(regulacion, { capital, hipotecas });
        estado.banca!.desde = {};
        estado.historial = [];
        regularComoIa(partida, 'AUS', azar);
        if (regulacion.hipotecas > hipotecas || regulacion.capital < capital) laxas++;
        if (regulacion.hipotecas !== hipotecas || regulacion.capital !== capital) todas++;
      }
      return (100 * laxas) / todas;
    };
    expect(relaja(90)).toBeLessThan(20);
    expect(relaja(10)).toBeGreaterThan(50);
  });

  it('el sistema avanza cada mes a todos los países, y al del jugador no le toca las normas', () => {
    const partida = nueva();
    const antes = { ...de(partida, 'ESP').banca.regulacion };
    const azar = crearAzar(2);
    for (let mes = 2; mes <= 12; mes++) {
      const fecha = `2010-${String(mes).padStart(2, '0')}-01`;
      sistemaBanca([{ ritmo: 'mensual', fecha }], partida, azar);
    }
    expect(de(partida, 'ESP').banca.regulacion).toEqual(antes);
    expect(de(partida, 'KEN').banca.serieCredito).toHaveLength(12);
    expect(de(partida, 'ESP').banca.vivienda.serie).toHaveLength(12);
  });
});
