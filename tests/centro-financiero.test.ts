/** El centro financiero (ajuste f28-a3). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { PaisConDatos } from '../src/sim/acontecimientos';
import { crearAzar, type Azar } from '../src/sim/azar';
import { mesDeLaBanca, sumar, type Banca } from '../src/sim/banca';
import {
  anotarHuida,
  atractivoDe,
  centroComoIa,
  centroDe,
  golpearCentro,
  impedimentoCentro,
  maximoDelCentro,
  mayoresCentros,
  ofrecer,
  ponerAlDiaElCentro,
} from '../src/sim/centro-financiero';
import config from '../src/sim/config/centro-financiero.json';
import { contagiar } from '../src/sim/contagio';
import { avanzarMes } from '../src/sim/economia';
import { crearPartida, type Partida } from '../src/sim/partida';
import { decidirBanca } from '../src/sim/politica-bancaria';
import { preverRegulacion } from '../src/sim/regulacion';

const leer = (ruta: string) => JSON.parse(readFileSync(resolve(ruta), 'utf8'));
const original = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 3 },
  (leer('public/data/paises-2010.json') as ConjuntoPaises).paises,
  leer('public/data/gobiernos-2010.json').paises,
);
const nueva = (): Partida => structuredClone(original);
const de = (partida: Partida, id: string) => partida.paises[id] as PaisConDatos & { banca: Banca };
const seguro = (pasa: boolean): Azar => ({ ...crearAzar(1), probabilidad: (p) => pasa && p > 0 });

/** Unos años con lo que se ofrece, sin nada más que cambie. */
function pasar(
  pais: string,
  nivel: number,
  meses: number,
  cambia?: (mes: number, estado: PaisConDatos & { banca: Banca }) => void,
) {
  const partida = nueva();
  const estado = de(partida, pais);
  if (nivel > 0) ofrecer(partida, pais, nivel);
  let recibe = 0;
  for (let i = 0; i < meses; i++) {
    cambia?.(i, estado);
    ponerAlDiaElCentro(partida, pais);
    recibe += mesDeLaBanca(estado.banca, estado.economia);
    avanzarMes(estado.economia);
  }
  return { partida, estado, centro: estado.banca.centro!, recibe };
}

describe('el centro financiero', () => {
  it('los grandes de 2010 ya lo son; los demás empiezan sin nada y nada mejora solo', () => {
    const lista = mayoresCentros(original);
    const grandes = lista.slice(0, 10).map(({ pais }) => pais);
    for (const pais of ['USA', 'GBR', 'CHE', 'HKG', 'SGP']) expect(grandes).toContain(pais);
    expect(lista.length).toBeLessThan(60);
    expect(centroDe(original, 'ESP').tamano).toBe(0);
    // Sin decidir nada, no llega nadie, aunque el país sea atractivo.
    const { estado } = pasar('URY', 0, 36);
    expect(estado.banca.centro).toBeNull();
    // Y el que ya lo era se queda como estaba.
    const suiza = pasar('CHE', 0, 36).centro;
    expect(suiza.tamano).toBeCloseTo(suiza.raiz, 2);
  });

  it('con ventajas llegan bancos poco a poco: más producción y empleo, y la vivienda más cara', () => {
    const con = pasar('URY', 2, 60);
    const sin = pasar('URY', 0, 60);
    expect(con.centro.tamano).toBeGreaterThan(0.02);
    expect(con.centro.tamano).toBeLessThan(maximoDelCentro(con.estado.economia));
    expect(con.estado.economia.pib).toBeGreaterThan(1.02 * sin.estado.economia.pib);
    expect(con.estado.economia.paro).toBeLessThan(sin.estado.economia.paro - 0.003);
    expect(con.centro.empleos).toBeGreaterThan(5000);
    expect(con.estado.banca.vivienda.precio).toBeGreaterThan(
      1.02 * sin.estado.banca.vivienda.precio,
    );
    const fuera = (e: typeof con.estado) => sumar(e.banca.bancos, (b) => b.exterior);
    expect(fuera(con.estado)).toBeGreaterThan(fuera(sin.estado));
    // Tarda: al año no ha llegado ni la mitad.
    expect(pasar('URY', 2, 12).centro.tamano).toBeLessThan(con.centro.tamano / 2);
  });

  it('no es gratis: cuesta dinero desde el primer mes y popularidad al anunciarlo', () => {
    const uno = pasar('ESP', 1, 6);
    const dos = pasar('ESP', 2, 6);
    expect(uno.recibe).toBeLessThan(0);
    expect(dos.recibe).toBeLessThan(2 * uno.recibe);
    const popularidad = (nivel: number) =>
      de(pasar('ESP', nivel, 0).partida, 'ESP').historial!.at(-1)!.popularidad;
    expect(popularidad(1)).toBeLessThan(0);
    expect(popularidad(2)).toBeLessThan(popularidad(1));
  });

  it('en un país con mala fama se pierde dinero sin conseguir nada', () => {
    const { centro, recibe, partida } = pasar('NGA', 2, 24);
    expect(atractivoDe(partida, 'NGA').total).toBeLessThan(config.umbral);
    expect(centro.tamano).toBe(0);
    expect(recibe).toBeLessThan(0);
  });

  it('si se pierde la confianza se van mucho antes de lo que vinieron, y es noticia', () => {
    const crisis = pasar('URY', 2, 60, (mes, { economia }) => {
      if (mes >= 36) economia.primaRiesgo = 9;
    });
    const antes = pasar('URY', 2, 36);
    expect(crisis.centro.tamano).toBeLessThan(0.6 * antes.centro.tamano);
    expect(crisis.centro.empleos).toBeLessThan(antes.centro.empleos);
    anotarHuida(crisis.partida, 'URY', '2015-01-01');
    const hecho = de(crisis.partida, 'URY').historial!.at(-1)!;
    expect(hecho.tipo).toBe('centroHuye');
    expect(hecho.parte).toBeGreaterThan(25);
    // No se repite cada mes.
    anotarHuida(crisis.partida, 'URY', '2015-02-01');
    expect(de(crisis.partida, 'URY').historial!.at(-1)).toBe(hecho);
  });

  it('una crisis fuera hace más daño a un país con centro financiero', () => {
    const { estado, centro } = pasar('URY', 2, 48);
    const { pib, paro } = estado.economia;
    const { tamano } = centro;
    golpearCentro(estado.banca, estado.economia, 0.5);
    expect(centro.tamano).toBeCloseTo(0.7 * tamano, 4);
    expect(estado.economia.pib).toBeLessThan(pib);
    expect(estado.economia.paro).toBeGreaterThan(paro);
    // Y llega con el contagio de los bancos.
    const partida = nueva();
    ponerAlDiaElCentro(partida, 'CHE');
    const suiza = de(partida, 'CHE').banca;
    const antes = suiza.centro!.tamano;
    suiza.exposicion = { USA: 1 };
    const hecho = { id: 'x', tipo: 'crisisBancaria', pais: 'USA' } as never;
    contagiar(partida, hecho, 0.2);
    expect(suiza.centro!.tamano).toBeLessThan(antes);
  });

  it('al retirar las ventajas se van; no se cambia cada mes', () => {
    const { partida, centro } = pasar('URY', 2, 36);
    expect(impedimentoCentro(partida, 'URY', 0)).toBe('espera');
    partida.fecha = '2013-01-01';
    expect(decidirBanca(partida, 'URY', { tipo: 'centro', nivel: 2 })).toBe(false);
    expect(decidirBanca(partida, 'URY', { tipo: 'centro', nivel: 7 })).toBe(false);
    expect(decidirBanca(partida, 'URY', { tipo: 'centro', nivel: 0 })).toBe(true);
    const { banca, economia } = de(partida, 'URY');
    for (let i = 0; i < 24; i++) {
      mesDeLaBanca(banca, economia);
      avanzarMes(economia);
    }
    expect(banca.centro!.tamano).toBeLessThan(0.3 * centro.tamano);
  });

  it('los países compiten: cuantos más lo intentan, menos atrae cada uno', () => {
    const partida = nueva();
    const antes = atractivoDe(partida, 'ESP', 2).total;
    for (const pais of ['PRT', 'ITA', 'IRL', 'NLD']) {
      ofrecer(partida, pais, 2);
      de(partida, pais).banca.centro!.tamano = 0.02;
    }
    const ahora = atractivoDe(partida, 'ESP', 2);
    expect(ahora.rivales).toBeLessThan(0);
    expect(ahora.total).toBeLessThan(antes - 3);
  });

  it('subir el impuesto de sociedades lo hace menos atractivo', () => {
    const partida = nueva();
    const antes = atractivoDe(partida, 'ESP').total;
    de(partida, 'ESP').presupuesto.impuestos!.sociedades.general = 38;
    expect(atractivoDe(partida, 'ESP').total).toBeLessThan(antes);
  });

  it('prever no cambia la partida', () => {
    const partida = nueva();
    const antes = structuredClone(partida.paises.ESP);
    const [sin, con] = [null, { centro: 2 }].map((p) => preverRegulacion(partida, 'ESP', p, 60));
    expect(con!.at(-1)!.centro).toBeGreaterThan(sin!.at(-1)!.centro);
    expect(con!.at(-1)!.costeCentro).toBeGreaterThan(0);
    expect(partida.paises.ESP).toEqual(antes);
  });

  it('la IA lo intenta si puede atraerlos, y lo deja si le urge el dinero', () => {
    const partida = nueva();
    centroComoIa(partida, 'URY', seguro(false));
    expect(de(partida, 'URY').banca.centro).toBeUndefined();
    centroComoIa(partida, 'URY', seguro(true));
    expect(de(partida, 'URY').banca.centro!.nivel).toBeGreaterThan(0);
    // (Solo se equivoca con un mal ministerio.)
    de(partida, 'NGA').presupuesto.servicios!.calidad.economia = 100;
    centroComoIa(partida, 'NGA', seguro(true));
    expect(de(partida, 'NGA').banca.centro).toBeUndefined();
    partida.fecha = '2012-01-01';
    de(partida, 'URY').mercado!.cerrado = true;
    centroComoIa(partida, 'URY', seguro(true));
    expect(de(partida, 'URY').banca.centro!.nivel).toBe(0);
  });
});
