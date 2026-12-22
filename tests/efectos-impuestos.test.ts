/** Lo que los impuestos hacen a los precios, la desigualdad y las empresas (tarea f25-t1). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import {
  malestar,
  probabilidadAlMes,
  type Acontecimiento,
  type PaisConDatos,
} from '../src/sim/acontecimientos';
import { crearAzar } from '../src/sim/azar';
import configEfectos from '../src/sim/config/efectos-impuestos.json';
import {
  avanzarEfectos,
  completarEfectos,
  empresasObjetivo,
  faltanEfectos,
  giniObjetivo,
  pesoDeLosImpuestos,
  presionEmpresas,
  tentacion,
} from '../src/sim/efectos-impuestos';
import { desempaquetar, JUEGO } from '../src/sim/guardado';
import {
  cambiarImpuesto,
  crearImpuesto,
  DEFINICIONES,
  GRUPOS,
  IMPUESTOS,
  quitarImpuesto,
  type ImpuestosPais,
} from '../src/sim/impuestos';
import { crearPartida, FORMATO_PARTIDA } from '../src/sim/partida';
import { atender, estaAbierta, opcionesDe, preverOpcion, responder } from '../src/sim/respuestas';
import { ocurrir } from '../src/sim/acontecimientos';
import { paisCompleto } from './ayudas/pais-completo';

const paises = JSON.parse(
  readFileSync(resolve('public/data/paises-2010.json'), 'utf8'),
) as ConjuntoPaises;

/** Un país del jugador `meses` meses después de cambiar sus impuestos el primer día. */
function tras(meses: number, cambiar: (i: ImpuestosPais) => void = () => {}, id = 'ESP') {
  const p = paisCompleto(paises, id, 1, { jugador: true });
  cambiar(p.presupuesto.impuestos);
  p.avanzar(meses);
  return { ...p, efectos: p.presupuesto.efectos! };
}
const subirIva =
  (puntos: number) =>
  (i: ImpuestosPais): void =>
    cambiarImpuesto(i, 'iva', { ...i.iva, general: i.iva.general + puntos });
const subirSociedades =
  (puntos: number) =>
  (i: ImpuestosPais): void =>
    cambiarImpuesto(i, 'sociedades', {
      general: i.sociedades.general + puntos,
      pymes: i.sociedades.pymes + puntos,
    });

describe('los datos y los parámetros', () => {
  it('cada país tiene su desigualdad de 2010, y es creíble', () => {
    for (const pais of Object.values(paises.paises)) {
      expect(pais.datos.gini, pais.id).toBeGreaterThan(20);
      expect(pais.datos.gini, pais.id).toBeLessThan(65);
    }
    const de = (id: string) => paises.paises[id]!.datos.gini!;
    expect(de('SWE')).toBeLessThan(de('ESP'));
    expect(de('ESP')).toBeLessThan(de('BRA'));
    expect(de('BRA')).toBeLessThan(de('ZAF'));
  });

  it('todos los grupos de impuestos y de gente tienen su parámetro', () => {
    for (const k of IMPUESTOS) {
      expect(configEfectos.precios.traslado, k).toHaveProperty(DEFINICIONES[k].grupo);
    }
    expect(Object.keys(configEfectos.desigualdad.reparto).sort()).toEqual(
      Object.keys(GRUPOS).sort(),
    );
  });
});

describe('sin decisiones', () => {
  it('los impuestos no cambian ni los precios ni las empresas', () => {
    const p = paisCompleto(paises, 'ESP', 1, { jugador: true });
    expect(giniObjetivo(p.presupuesto, p.economia)).toBeCloseTo(p.presupuesto.efectos!.gini, 10);
    p.avanzar(24);
    expect(presionEmpresas(p.presupuesto)).toBeCloseTo(0, 10);
    expect(p.presupuesto.efectos!.empresas).toBe(1);
    expect(p.economia.preciosPendientes ?? 0).toBe(0);
    expect(p.presupuesto.efectos!.serie.gini).toHaveLength(25);
  });

  it('nada mejora solo: con más paro y las ayudas congeladas, hay más desigualdad', () => {
    const { efectos } = tras(36);
    expect(efectos.gini).toBeGreaterThan(efectos.base.gini);
  });
});

describe('los precios', () => {
  it('subir el IVA los empuja una vez: la inflación sube y a los tres años casi se ha pasado', () => {
    const [igual, conIva] = [tras(3), tras(3, subirIva(3))];
    expect(conIva.economia.inflacion).toBeGreaterThan(igual.economia.inflacion + 0.01);
    const [igual3, conIva3] = [tras(36), tras(36, subirIva(3))];
    const nivel = conIva3.economia.nivelPrecios / igual3.economia.nivelPrecios - 1;
    expect(nivel).toBeGreaterThan(0.008);
    expect(nivel).toBeLessThan(0.025);
    expect(conIva3.economia.inflacion - igual3.economia.inflacion).toBeLessThan(0.003);
  });

  it('bajarlo los baja, pero menos de lo que los sube la misma subida', () => {
    const nivel = (puntos: number) => tras(24, subirIva(puntos)).economia.nivelPrecios;
    const igual = nivel(0);
    const sube = nivel(3) - igual;
    const baja = igual - nivel(-3);
    expect(baja).toBeGreaterThan(0);
    expect(baja).toBeLessThan(sube);
  });

  it('el IRPF no los toca', () => {
    const p = paisCompleto(paises, 'ESP', 1, { jugador: true });
    const antes = pesoDeLosImpuestos(p.presupuesto.impuestos).precios;
    cambiarImpuesto(p.presupuesto.impuestos, 'irpf', [{ desde: 0.3, tipo: 40 }]);
    expect(pesoDeLosImpuestos(p.presupuesto.impuestos).precios).toBeCloseTo(antes, 10);
  });
});

describe('la desigualdad', () => {
  const gini = (cambiar?: (i: ImpuestosPais) => void) => tras(24, cambiar).efectos.gini;
  const igual = gini();

  it('sube si pagan más los que menos tienen: IVA, copagos o un IRPF plano', () => {
    expect(gini(subirIva(5))).toBeGreaterThan(igual + 0.2);
    expect(
      gini((i) => cambiarImpuesto(i, 'copagoSanitario', i.simples.copagoSanitario! * 3)),
    ).toBeGreaterThan(igual + 0.1);
    expect(gini((i) => cambiarImpuesto(i, 'irpf', [{ desde: 0.3, tipo: 20 }]))).toBeGreaterThan(
      igual + 0.5,
    );
  });

  it('baja si pagan más los que más tienen: patrimonio, o más tipo en los tramos altos', () => {
    expect(gini((i) => crearImpuesto(i, 'patrimonio', 2))).toBeLessThan(igual - 0.2);
    expect(
      gini((i) =>
        cambiarImpuesto(
          i,
          'irpf',
          i.irpf.map((t, n) => ({ ...t, tipo: t.tipo + (n >= 2 ? 10 : 0) })),
        ),
      ),
    ).toBeLessThan(igual - 0.1);
  });

  it('con más desigualdad hay más malestar, y con menos, menos', () => {
    const partida = crearPartida(
      { paisId: 'ESP', dificultad: 'realista', eventosHistoricos: true, semilla: 4 },
      { ESP: paises.paises.ESP! },
    );
    const estado = partida.paises.ESP as PaisConDatos;
    const efectos = estado.presupuesto.efectos!;
    const normal = malestar(estado);
    const protestas = probabilidadAlMes('manifestaciones', 'ESP', estado);
    efectos.gini = efectos.base.gini + 4;
    expect(malestar(estado)).toBeGreaterThan(normal + 0.2);
    expect(probabilidadAlMes('manifestaciones', 'ESP', estado)).toBeGreaterThan(protestas);
    efectos.gini = efectos.base.gini - 3;
    expect(malestar(estado)).toBeLessThan(normal);
  });
});

describe('las empresas', () => {
  it('con muchos más impuestos se van, con su capital y sus empleos (si se hace mal, empeora)', () => {
    const [igual, mal] = [tras(36), tras(36, subirSociedades(20))];
    expect(mal.efectos.empresas).toBeLessThan(0.97);
    expect(mal.economia.pib).toBeLessThan(igual.economia.pib * 0.99);
    expect(mal.economia.paro).toBeGreaterThan(igual.economia.paro + 0.003);
  });

  it('un poco más se aguanta, y cuanto más, más se van', () => {
    const quedan = (puntos: number) => {
      const p = paisCompleto(paises, 'ESP', 1, { jugador: true });
      subirSociedades(puntos)(p.presupuesto.impuestos);
      return empresasObjetivo(p.presupuesto);
    };
    expect(quedan(0.3)).toBe(1);
    expect(quedan(10)).toBeLessThan(1);
    expect(quedan(25)).toBeLessThan(quedan(10));
  });

  it('bajarlos trae empresas, pero menos y más despacio; y se recauda menos (nada es gratis)', () => {
    const [igual, sube, baja] = [
      tras(24),
      tras(24, subirSociedades(8)),
      tras(24, subirSociedades(-8)),
    ];
    expect(baja.efectos.empresas).toBeGreaterThan(1);
    expect(baja.efectos.empresas - 1).toBeLessThan(1 - sube.efectos.empresas);
    expect(baja.presupuesto.ingresos.rentaSociedades).toBeLessThan(
      igual.presupuesto.ingresos.rentaSociedades,
    );
  });

  it('si luego se vuelve a bajar, tardan más en volver de lo que tardaron en irse', () => {
    const p = tras(12, subirSociedades(20));
    const perdidas = 1 - p.efectos.empresas;
    subirSociedades(-20)(p.presupuesto.impuestos);
    p.avanzar(12);
    expect(p.efectos.empresas).toBeLessThan(1 - perdidas * 0.6);
  });

  it('quitar un impuesto y volver a ponerlo no regala nada', () => {
    const p = tras(1);
    const antes = structuredClone(p.presupuesto.impuestos);
    quitarImpuesto(p.presupuesto.impuestos, 'sociedades');
    p.avanzar(1);
    p.presupuesto.impuestos = antes;
    p.avanzar(24);
    const igual = tras(26);
    expect(p.economia.pib).toBeLessThan(igual.economia.pib * 1.002);
  });
});

describe('una gran empresa amenaza con irse', () => {
  const nueva = () =>
    crearPartida(
      { paisId: 'ESP', dificultad: 'realista', eventosHistoricos: true, semilla: 4 },
      { ESP: paises.paises.ESP!, PRT: paises.paises.PRT! },
    );
  const amenaza = (pais: string, intensidad = 3) => {
    const partida = nueva();
    const hecho = ocurrir(partida, {
      tipo: 'traslado',
      pais,
      fecha: '2010-02-10',
      lugar: 0.4,
      intensidad,
    })!;
    atender(partida, hecho, crearAzar(7));
    return { partida, hecho, estado: partida.paises[pais] as PaisConDatos };
  };

  it('pasa más cuanto más pagan las empresas, y llegan menos inversiones', () => {
    const estado = nueva().paises.ESP as PaisConDatos;
    const { presupuesto } = estado;
    expect(tentacion('traslado', presupuesto)).toBe(1);
    expect(tentacion('terremoto', presupuesto)).toBe(1);
    const antes = probabilidadAlMes('traslado', 'ESP', estado);
    const inversion = probabilidadAlMes('inversion', 'ESP', estado);
    subirSociedades(15)(presupuesto.impuestos);
    expect(probabilidadAlMes('traslado', 'ESP', estado)).toBeGreaterThan(antes * 2);
    expect(probabilidadAlMes('inversion', 'ESP', estado)).toBeLessThan(inversion);
  });

  it('el jugador elige: ayudar cuesta dinero; plantarse gusta, pero casi seguro que se va', () => {
    const { partida, hecho, estado } = amenaza('ESP');
    expect(estaAbierta(hecho)).toBe(true);
    expect(opcionesDe(hecho)).toEqual(['pactar', 'pagar', 'dejar', 'plantarse']);
    const de = (o: 'pactar' | 'pagar' | 'dejar' | 'plantarse') => preverOpcion(estado, hecho, o)!;
    expect(de('pagar').coste).toBeGreaterThan(de('pactar').coste);
    expect(de('plantarse').coste).toBeLessThan(0);
    expect(de('plantarse').popularidad).toBeGreaterThan(de('pactar').popularidad);
    expect(de('plantarse').riesgo).toBeGreaterThan(de('dejar').riesgo);
    expect(de('dejar').deriva).toBe('cierreEmpresas');
    const { tesoreria } = estado;
    expect(responder(partida, 'ESP', hecho.id, { opcion: 'pactar' }, crearAzar(1))).toBe(true);
    expect(estado.tesoreria).toBeLessThan(tesoreria);
    expect(estaAbierta(hecho)).toBe(false);
  });

  it('una opción de otro suceso no vale, y si el jugador no decide, la empresa hace lo que quiere', () => {
    const { partida, hecho } = amenaza('ESP');
    expect(responder(partida, 'ESP', hecho.id, { opcion: 'reprimir' }, crearAzar(1))).toBe(false);
    expect(partida.emergencias?.map((e) => e.hecho)).toContain(hecho.id);
  });

  it('la IA decide con las mismas reglas', () => {
    const { hecho } = amenaza('PRT');
    expect((hecho as Acontecimiento).emergencia?.opcion).toBeDefined();
    expect(estaAbierta(hecho)).toBe(false);
  });
});

describe('las partidas guardadas', () => {
  it('una de la v0.25 (formato 13) recibe los efectos sin que nada salte', () => {
    const partida = crearPartida(
      { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 9 },
      { ESP: paises.paises.ESP!, PRT: paises.paises.PRT! },
    );
    const antigua = structuredClone(partida);
    for (const { presupuesto } of Object.values(antigua.paises)) delete presupuesto!.efectos;
    const cargada = desempaquetar({
      juego: JUEGO,
      formato: 13,
      version: '0.25.0',
      partida: { ...antigua, formato: 13 },
    }).partida;
    expect(cargada.formato).toBe(FORMATO_PARTIDA);
    expect(faltanEfectos(cargada)).toBe(true);
    completarEfectos(cargada, paises.paises);
    expect(faltanEfectos(cargada)).toBe(false);
    expect(cargada.paises).toEqual(partida.paises);
    const { presupuesto, economia } = cargada.paises.ESP!;
    const pib = economia!.pib;
    avanzarEfectos(presupuesto!, economia!);
    expect(economia!.pib).toBe(pib);
  });

  it('sin los datos de los países, empieza con una desigualdad normal', () => {
    const partida = crearPartida(
      { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 9 },
      { ESP: paises.paises.ESP! },
    );
    delete partida.paises.ESP!.presupuesto!.efectos;
    completarEfectos(partida, {});
    expect(partida.paises.ESP!.presupuesto!.efectos!.gini).toBe(configEfectos.desigualdad.sinDato);
  });
});
