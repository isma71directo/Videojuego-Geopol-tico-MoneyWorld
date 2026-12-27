// @vitest-environment happy-dom
/** Las aduanas (0.60.3, ajuste f59-a6): contrabando, espera, alijos y sobornos. */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import {
  esperaDelControl,
  loQuePasa,
  mesDeAduanas,
  preverAduanas,
  preverSalidaAduana,
  riesgosDeAduana,
  type ConAduanas,
  type PlanAduanas,
} from '../src/sim/aduanas';
import { crearAzar, type Azar } from '../src/sim/azar';
import { mesDeComercio, mirarElMundo } from '../src/sim/comercio';
import { consejosDeComercio } from '../src/sim/consejos-comercio';
import {
  decidirAduanas,
  llegaUnSuceso,
  sistemaAduanas,
  type AccionAduanas,
} from '../src/sim/decidir-aduanas';
import { sumarMeses } from '../src/sim/efectos';
import { fechasSenaladas } from '../src/sim/fechas-senaladas';
import { archivoDe, aTexto, deTexto } from '../src/sim/guardado';
import { crearPartida, ponerElMundo, type Partida } from '../src/sim/partida';
import { vistaAduanas } from '../src/ui/aduanas-vista';
import { cerrarVentanas } from '../src/ui/componentes/ventana';
import { detalleDe, titularDe } from '../src/ui/hechos-vista';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
const crear = (paisId: string): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: 65 },
    conjunto.paises,
    gobiernos,
  );
const base = crear('ESP');
const nueva = (): Partida => structuredClone(base);
const de = (partida: Partida, pais = partida.jugador.paisId): ConAduanas =>
  partida.paises[pais] as ConAduanas;
const suyas = (partida: Partida) => de(partida).comercio.aduanas;
const hechosDe = (partida: Partida) => de(partida).historial ?? [];
/** Un azar que siempre da lo mismo. */
const fijo = (n: number): Azar =>
  Object.assign(crearAzar(1), {
    siguiente: () => n,
    probabilidad: (p: number) => n < p,
    entero: (min: number, max: number) => Math.min(max, min + Math.floor(n * (max - min + 1))),
    elegir: <T>(lista: readonly T[]): T => lista[Math.floor(n * lista.length)]!,
  });
const hacer = (partida: Partida, accion: AccionAduanas, azar = fijo(0)) =>
  decidirAduanas(partida, partida.jugador.paisId, accion, azar);
const pasan = (partida: Partida, meses: number): void => {
  for (let i = 0; i < meses; i++) {
    partida.fecha = sumarMeses(partida.fecha, 1);
    mesDeAduanas(partida, partida.jugador.paisId, de(partida), partida.fecha);
  }
};
const prever = (partida: Partida, plan: PlanAduanas, modernas?: true) =>
  preverAduanas(partida, partida.jugador.paisId, plan, modernas ? { modernas } : {})!;

describe('Lo que pasa por la aduana', () => {
  it('lo de la unión no pasa por ella; en un país sin unión, casi todo', () => {
    const partida = nueva();
    expect(loQuePasa(partida, 'ESP')).toBeGreaterThan(0.2);
    expect(loQuePasa(partida, 'ESP')).toBeLessThan(0.7);
    expect(loQuePasa(partida, 'JPN')).toBeGreaterThan(0.95);
  });

  it('si no se decide nada, no cambia nada: ni mejora ni empeora', () => {
    const partida = nueva();
    const { contrabando, espera } = { ...suyas(partida) };
    expect(contrabando).toBeGreaterThan(0.5);
    expect(espera).toBeGreaterThan(2);
    pasan(partida, 24);
    const x = suyas(partida);
    expect(x.contrabando).toBeCloseTo(contrabando, 1);
    expect(x.espera).toBeCloseTo(espera, 1);
    for (const que of ['vende', 'precios', 'paga', 'nota', 'sectores'] as const)
      expect(x[que], que).toBeUndefined();
  });

  it('en un país con peores servicios de Interior hay más contrabando', () => {
    const [lejos, cerca] = [crear('NGA'), crear('DNK')];
    expect(suyas(lejos).contrabando).toBeGreaterThan(suyas(cerca).contrabando);
  });

  it('subir los aranceles hace crecer el contrabando', () => {
    const partida = crear('MAR');
    const antes = suyas(partida).contrabando;
    de(partida).presupuesto!.impuestos!.simples.aranceles! += 15;
    pasan(partida, 24);
    expect(suyas(partida).contrabando).toBeGreaterThan(1.5 * antes);
    // (Y si se hace mal, empeora: hay más inseguridad y las fábricas venden menos.)
    expect(suyas(partida).nota).toBeLessThan(0);
    expect(suyas(partida).sectores!.textil).toBeLessThan(0);
  });

  it('una partida de antes recibe las aduanas al cargarla, y lo decidido se guarda', () => {
    const partida = nueva();
    delete partida.paises.ESP!.comercio!.aduanas;
    ponerElMundo(partida);
    expect(suyas(partida).nivel).toBe(1);
    hacer(partida, { plan: { nivel: 2, foco: 'copias', rapida: true } });
    const vuelta = deTexto(aTexto(archivoDe(partida, '0.60.3', new Date('2010-01-01')))).partida;
    expect(suyas(vuelta)).toEqual(suyas(partida));
  });
});

describe('Cuánto se controla', () => {
  it('con más control entra menos contrabando, pero se espera más, cuesta más y se vende menos', () => {
    const partida = nueva();
    const [poco, normal, mucho] = ([0, 1, 3] as const).map((nivel) => prever(partida, { nivel }));
    expect(mucho!.contrabando).toBeLessThan(normal!.contrabando);
    expect(mucho!.espera).toBeGreaterThan(2 * normal!.espera);
    expect(mucho!.cuesta).toBeGreaterThan(0);
    expect(mucho!.vende).toBeLessThan(0);
    expect(mucho!.popularidad).toBeGreaterThan(0);
    // (Quitar controles ahorra y se vende más, a cambio de más contrabando e inseguridad.)
    expect(poco!.cuesta).toBeLessThan(0);
    expect(poco!.vende).toBeGreaterThan(0);
    expect(poco!.pierde).toBeGreaterThan(normal!.pierde);
    expect(poco!.popularidad).toBeLessThan(0);
  });

  it('cada cosa que se busca más evita un daño y agrava los otros', () => {
    const partida = nueva();
    const nada = prever(partida, { nivel: 1 });
    const [drogas, tabaco, copias] = (['drogas', 'tabaco', 'copias'] as const).map((foco) =>
      prever(partida, { nivel: 1, foco }),
    );
    expect(drogas!.popularidad).toBeGreaterThan(nada.popularidad);
    expect(drogas!.pierde).toBeGreaterThan(nada.pierde);
    expect(tabaco!.pierde).toBeLessThan(nada.pierde);
    expect(tabaco!.popularidad).toBeLessThan(nada.popularidad);
    expect(copias!.sectores.textil).toBeGreaterThan(0);
    expect(copias!.popularidad).toBeLessThan(nada.popularidad);
  });

  it('se nota poco a poco en las ventas y en el presupuesto, y no se cambia cada mes', () => {
    const partida = nueva();
    expect(hacer(partida, { plan: { nivel: 3 } })).not.toBeNull();
    expect(esperaDelControl(de(partida), partida.fecha)).toBe(sumarMeses(partida.fecha, 3));
    expect(hacer(partida, { plan: { nivel: 1 } })).toBeNull();
    pasan(partida, 12);
    const x = suyas(partida);
    expect(x.vende).toBeLessThan(-0.005);
    expect(x.paga).toBeGreaterThan(1e7);
    const estado = de(partida);
    const antes = structuredClone(estado);
    delete antes.comercio.aduanas.vende;
    const mundo = mirarElMundo(partida);
    mesDeComercio('ESP', estado, mundo);
    mesDeComercio('ESP', antes, mundo);
    expect(estado.economia.clientes ?? 0).toBeLessThan(antes.economia.clientes ?? 0);
  });

  it('los escáneres cuestan dinero, tardan y después mejoran las dos cosas', () => {
    const partida = nueva();
    const [sin, con] = [prever(partida, { nivel: 1 }), prever(partida, { nivel: 1 }, true)];
    expect(con.contrabando).toBeLessThan(sin.contrabando);
    expect(con.espera).toBeLessThan(sin.espera);
    expect(con.cuesta).toBeGreaterThan(sin.cuesta);
    hacer(partida, { modernizar: true });
    expect(hacer(partida, { modernizar: true })).toBeNull();
    const { hasta } = suyas(partida).modernas!;
    expect(suyas(partida).paga).toBeGreaterThan(1e8);
    pasan(partida, 6);
    expect(suyas(partida).espera).toBeCloseTo(sin.espera, 1);
    partida.fecha = hasta;
    sistemaAduanas([{ ritmo: 'diario', fecha: hasta }], partida, fijo(0.99));
    expect(suyas(partida).modernas!.lista).toBe(true);
    expect(hechosDe(partida).at(-1)!.tipo).toBe('aduanaLista');
    pasan(partida, 24);
    expect(suyas(partida).espera).toBeLessThan(sin.espera);
  });

  it('revisarlo todo en un país con malos servicios acaba en grandes esperas y molesta', () => {
    const partida = crear('NGA');
    hacer(partida, { plan: { nivel: 3 } });
    pasan(partida, 4);
    const paso = { ritmo: 'mensual' as const, fecha: sumarMeses(partida.fecha, 1) };
    partida.fecha = paso.fecha;
    sistemaAduanas([paso], partida, fijo(0.99));
    const colas = hechosDe(partida).filter((h) => h.tipo === 'aduanaColas');
    expect(colas).toHaveLength(1);
    expect(colas[0]!.popularidad).toBeLessThan(0);
    // (No se repite cada mes.)
    sistemaAduanas([paso], partida, fijo(0.99));
    expect(hechosDe(partida).filter((h) => h.tipo === 'aduanaColas')).toHaveLength(1);
  });
});

describe('Alijos y sobornos', () => {
  const llega = (partida: Partida, que: 'alijo' | 'soborno', azar = fijo(0)) =>
    llegaUnSuceso(partida, partida.jugador.paisId, que, azar);

  it('un alijo se cuenta a la prensa o se sigue la pista, que puede perderse', () => {
    const partida = nueva();
    llega(partida, 'alijo');
    expect(suyas(partida).suceso?.de).toBe('drogas');
    expect(fechasSenaladas(partida).some((f) => f.clase === 'aduana')).toBe(true);
    expect(consejosDeComercio(partida, 'ESP').some((c) => c.que === 'aduana')).toBe(true);
    expect(hacer(partida, { salida: 'callar' })).toBeNull();
    const [bien, mal] = [structuredClone(partida), structuredClone(partida)];
    hacer(bien, { salida: 'pista' }, fijo(0));
    hacer(mal, { salida: 'pista' }, fijo(0.99));
    expect(suyas(bien).cambia).toHaveLength(1);
    expect(suyas(mal).cambia).toBeUndefined();
    expect(hechosDe(mal).at(-1)!.popularidad).toBeLessThan(0);
    pasan(bien, 8);
    pasan(mal, 8);
    expect(suyas(bien).contrabando).toBeLessThan(suyas(mal).contrabando);
    // (Y se acaba.)
    pasan(bien, 30);
    expect(suyas(bien).cambia).toBeUndefined();
    expect(suyas(bien).contrabando).toBeCloseTo(suyas(mal).contrabando, 1);
  });

  it('callar unos sobornos puede salir mucho peor que investigarlos', () => {
    const partida = nueva();
    llega(partida, 'soborno');
    const [x, y] = [structuredClone(partida), structuredClone(partida)];
    hacer(x, { salida: 'callar' }, fijo(0.99));
    hacer(y, { salida: 'investigar' });
    expect(hechosDe(x).at(-1)!.popularidad).toBeLessThan(hechosDe(y).at(-1)!.popularidad! - 2);
    pasan(x, 6);
    pasan(y, 6);
    expect(suyas(x).contrabando).toBeGreaterThan(suyas(y).contrabando);
    const relevar = preverSalidaAduana(suyas(partida), 'relevar');
    expect(relevar.espera!.cambia).toBeGreaterThan(0);
    expect(relevar.contrabando!.cambia).toBeLessThan(0);
  });

  it('sin respuesta se resuelve solo, y no llega otro enseguida', () => {
    const partida = nueva();
    llega(partida, 'soborno');
    const { hasta } = suyas(partida).suceso!;
    partida.fecha = hasta;
    sistemaAduanas([{ ritmo: 'diario', fecha: hasta }], partida, fijo(0));
    expect(suyas(partida).suceso).toBeUndefined();
    expect(hechosDe(partida).at(-1)!.comercio?.aduanas?.salida).toBe('callar');
    sistemaAduanas([{ ritmo: 'mensual', fecha: hasta }], partida, fijo(0));
    expect(suyas(partida).suceso).toBeUndefined();
  });

  it('con más control hay más alijos, y con escáneres, menos sobornos', () => {
    const partida = nueva();
    const antes = riesgosDeAduana(de(partida));
    suyas(partida).nivel = 3;
    expect(riesgosDeAduana(de(partida)).alijo).toBeGreaterThan(antes.alijo);
    suyas(partida).nivel = 1;
    suyas(partida).modernas = { hasta: partida.fecha, lista: true };
    expect(riesgosDeAduana(de(partida)).soborno).toBeLessThan(antes.soborno);
  });
});

describe('La pestaña «Aduanas»', () => {
  afterEach(() => cerrarVentanas());
  const abrir = (partida: Partida) => {
    const decidir = vi.fn();
    const vista = vistaAduanas({ partida, decidir } as never);
    document.body.replaceChildren(vista.elemento);
    return { decidir, sitio: vista.elemento };
  };
  const pulsar = (sitio: HTMLElement, foco: string): void =>
    sitio.querySelector<HTMLButtonElement>(`[data-foco="${foco}"]`)!.click();

  it('muestra cómo está la frontera y lo que cambiaría, sin hablar del PIB', () => {
    const { decidir, sitio } = abrir(nueva());
    expect(sitio.textContent).toMatch(/Entra de contrabando/);
    expect(sitio.querySelector('[data-foco="aduana-aprobar"]')).toBeNull();
    pulsar(sitio, 'control-2');
    pulsar(sitio, 'busca-copias');
    pulsar(sitio, 'rapida-si');
    const plan = sitio.querySelector('[data-parte="plan"]')!.textContent!;
    expect(plan).toMatch(/Lo que cambiará/);
    expect(plan).toMatch(/→/);
    expect(sitio.textContent).not.toMatch(/PIB|juego\.|\{\w+\}/);
    pulsar(sitio, 'aduana-aprobar');
    expect(decidir).toHaveBeenCalledWith({
      tipo: 'aduanas',
      accion: { plan: { nivel: 2, foco: 'copias', rapida: true } },
    });
  });

  it('se compran los escáneres y se responde a un alijo o a unos sobornos', () => {
    const partida = nueva();
    llegaUnSuceso(partida, 'ESP', 'soborno', fijo(0));
    const { decidir, sitio } = abrir(partida);
    pulsar(sitio, 'aduana-modernizar');
    expect(decidir).toHaveBeenCalledWith({ tipo: 'aduanas', accion: { modernizar: true } });
    const suceso = sitio.querySelector('[data-parte="suceso"]')!;
    expect(suceso.querySelectorAll('.tiendas__salida')).toHaveLength(3);
    expect(suceso.textContent).toMatch(/Riesgo de que se sepa: 45/);
    expect(suceso.textContent).not.toMatch(/juego\.|\{\w+\}/);
    pulsar(sitio, 'aduana-relevar');
    expect(decidir).toHaveBeenCalledWith({ tipo: 'aduanas', accion: { salida: 'relevar' } });
  });

  it('las noticias se entienden', () => {
    const partida = nueva();
    hacer(partida, { plan: { nivel: 0, foco: 'tabaco', rapida: true } });
    hacer(partida, { modernizar: true });
    for (const [que, salida, n] of [
      ['alijo', 'prensa', 0],
      ['alijo', 'pista', 0],
      ['alijo', 'pista', 0.99],
      ['soborno', 'investigar', 0],
      ['soborno', 'relevar', 0],
      ['soborno', 'callar', 0],
      ['soborno', 'callar', 0.99],
    ] as const) {
      llegaUnSuceso(partida, 'ESP', que, fijo(0));
      hacer(partida, { salida }, fijo(n));
    }
    const hechos = hechosDe(partida).filter((h) => h.comercio?.aduanas);
    expect(hechos.length).toBeGreaterThanOrEqual(12);
    for (const h of hechos) {
      const texto = `${titularDe(h)} ${detalleDe(h) ?? ''}`;
      expect(texto, h.tipo).not.toMatch(/juego\.|\{\w+\}|undefined/);
    }
  });
});
