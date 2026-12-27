// @vitest-environment happy-dom
/** El comercio interior (0.60.3, ajuste f59-a5): dónde se compra, las leyes, la ayuda y las cadenas de fuera. */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar, type Azar } from '../src/sim/azar';
import {
  decidirTiendas,
  loQueCambia,
  preverAyudaTiendas,
  preverCadena,
  preverTiendas,
  riesgoDeCierre,
  sistemaTiendas,
  tiendasDesde,
  votarTiendas,
} from '../src/sim/decidir-tiendas';
import { sumarDias, sumarMeses } from '../src/sim/efectos';
import { fechasSenaladas } from '../src/sim/fechas-senaladas';
import { decidirGobierno } from '../src/sim/gobierno';
import { archivoDe, aTexto, deTexto } from '../src/sim/guardado';
import { tiendasEnTramite } from '../src/sim/medidas';
import { crearPartida, ponerElMundo, type Partida } from '../src/sim/partida';
import {
  dondeSeCompraEn,
  loQueCuestaLaAyuda,
  loQueDaLaTasa,
  mesDeTiendas,
  sinTiendaCerca,
  tiendasDe2010,
  type CambioTiendas,
  type ConTiendas,
} from '../src/sim/tiendas';
import { cerrarVentanas } from '../src/ui/componentes/ventana';
import { detalleDe, titularDe } from '../src/ui/hechos-vista';
import { describirTiendas } from '../src/ui/nombres-tiendas';
import { vistaTiendas } from '../src/ui/tiendas-vista';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
const crear = (paisId: string): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: 63 },
    conjunto.paises,
    gobiernos,
  );
const base = crear('ESP');
const nueva = (): Partida => structuredClone(base);
const de = (partida: Partida, pais = 'ESP'): ConTiendas => partida.paises[pais] as ConTiendas;
const hechosDe = (partida: Partida, pais = 'ESP') => partida.paises[pais]!.historial ?? [];
/** Un azar que siempre da lo mismo. */
const fijo = (n: number): Azar =>
  Object.assign(crearAzar(1), {
    siguiente: () => n,
    probabilidad: (p: number) => n < p,
    entero: (min: number, max: number) => Math.min(max, min + Math.floor(n * (max - min + 1))),
    elegir: <T>(lista: readonly T[]): T => lista[Math.floor(n * lista.length)]!,
  });
/** Pasan los meses solo para las tiendas. */
const pasan = (partida: Partida, meses: number, pais = 'ESP'): void => {
  for (let i = 0; i < meses; i++) {
    partida.fecha = sumarMeses(partida.fecha, 1);
    mesDeTiendas(pais, de(partida, pais), partida.fecha);
  }
};
const llega = (partida: Partida) => {
  sistemaTiendas([{ ritmo: 'mensual', fecha: partida.fecha }], partida, fijo(0));
  return de(partida).tiendas.cadena!;
};
const suma = (hay: { barrio: number; grandes: number; internet: number }): number =>
  hay.barrio + hay.grandes + hay.internet;

describe('Dónde se compra', () => {
  it('empieza como en 2010 y solo lo lleva el país del jugador', () => {
    const partida = nueva();
    expect(de(partida).tiendas.hay).toEqual(tiendasDe2010('ESP', partida.paises.ESP));
    expect(Object.values(partida.paises).filter((p) => p.tiendas)).toHaveLength(1);
    for (const pais of Object.keys(partida.paises)) {
      const hay = dondeSeCompraEn(partida, pais);
      expect(suma(hay), pais).toBeCloseTo(100, 3);
      expect(Math.min(hay.barrio, hay.grandes, hay.internet), pais).toBeGreaterThanOrEqual(0);
    }
    // (En un país rico hay más grandes superficies que en uno pobre.)
    expect(dondeSeCompraEn(partida, 'USA').grandes).toBeGreaterThan(
      dondeSeCompraEn(partida, 'MAR').grandes,
    );
  });

  it('si no se hace nada, internet crece y quita clientes a las tiendas, sin efectos regalados', () => {
    const partida = nueva();
    const { barrio, internet } = { ...de(partida).tiendas.hay };
    pasan(partida, 96);
    const { hay, nota, paga } = de(partida).tiendas;
    expect(hay.internet).toBeGreaterThan(internet + 5);
    expect(hay.barrio).toBeLessThan(barrio);
    expect(suma(hay)).toBeCloseTo(100, 1);
    // (Ni bueno ni malo: es lo que habría pasado de todos modos.)
    expect(nota).toBeUndefined();
    expect(paga).toBeUndefined();
  });

  it('una partida de antes recibe las tiendas al cargarla, y lo decidido se guarda', () => {
    const partida = nueva();
    delete partida.paises.ESP!.tiendas;
    ponerElMundo(partida);
    expect(de(partida).tiendas.hay.barrio).toBeGreaterThan(10);
    decidirTiendas(partida, 'ESP', { ayuda: 2 }, fijo(0));
    const vuelta = deTexto(aTexto(archivoDe(partida, '0.60.3', new Date('2010-01-01')))).partida;
    expect(de(vuelta).tiendas).toEqual(de(partida).tiendas);
  });
});

describe('Las leyes del comercio', () => {
  it('abrirlo todo baja los precios y hace crecer el sector, pero cierran tiendas de barrio', () => {
    const p = preverTiendas(nueva(), 'ESP', { horario: 3, grandes: 2 })!;
    expect(p.efecto.precios).toBeLessThan(0);
    expect(p.efecto.sector).toBeGreaterThan(1);
    expect(p.hay.barrio).toBeLessThan(p.sigue.barrio - 5);
    expect(p.efecto.lejos).toBeGreaterThan(1);
    expect(p.gusta.clientes).toBeGreaterThan(0);
    expect(p.gusta.tenderos).toBeLessThan(0);
    expect(p.cierre).toBeGreaterThan(0.3);
  });

  it('proteger a las de barrio las conserva, pero suben los precios y se vende menos', () => {
    const p = preverTiendas(nueva(), 'ESP', { horario: 0, grandes: 0 })!;
    expect(p.hay.barrio).toBeGreaterThan(p.sigue.barrio);
    expect(p.efecto.precios).toBeGreaterThan(0);
    expect(p.efecto.sector).toBeLessThan(0);
    expect(p.efecto.lejos).toBeLessThan(0);
    expect(p.cierre).toBe(0);
  });

  it('la tasa a los repartos da dinero, y las compras por internet crecen más despacio', () => {
    const partida = nueva();
    const p = preverTiendas(partida, 'ESP', { internet: 2 })!;
    expect(p.tasa).toBeGreaterThan(1e7);
    expect(p.hay.internet).toBeLessThan(p.sigue.internet);
    expect(p.efecto.precios).toBeGreaterThan(0);
    votarTiendas(partida, 'ESP', { internet: 2 }, fijo(0));
    if (de(partida).tiendas.leyes.internet !== 2) de(partida).tiendas.leyes.internet = 2;
    expect(loQueDaLaTasa(de(partida))).toBeGreaterThan(0);
    pasan(partida, 1);
    expect(de(partida).presupuesto.transversales.tiendas).toBeLessThan(0);
  });

  it('se lleva al Parlamento, se vota en su día y no se puede cambiar cada mes', () => {
    const partida = nueva();
    const azar = fijo(0.99);
    const cambio: CambioTiendas = { horario: 2 };
    expect(decidirGobierno(partida, { tipo: 'tiendas', accion: { cambio } }, azar)).toBe(true);
    const tramite = tiendasEnTramite(partida.paises.ESP!.gabinete);
    expect(tramite?.cambio).toEqual(cambio);
    expect(de(partida).tiendas.leyes.horario).toBe(1);
    // (Con una en trámite no se presenta otra.)
    expect(
      decidirGobierno(partida, { tipo: 'tiendas', accion: { cambio: { grandes: 2 } } }, azar),
    ).toBe(false);
    const hecho = votarTiendas(partida, 'ESP', cambio, fijo(0.5))!;
    expect(hecho.votacion?.ley).toBe('tiendas');
    if (hecho.tipo === 'leyTiendas') {
      expect(de(partida).tiendas.leyes.horario).toBe(2);
      expect(tiendasDesde(de(partida), partida.fecha)).toBe(sumarMeses(partida.fecha, 12));
    } else expect(de(partida).tiendas.leyes.horario).toBe(1);
  });

  it('sin cambiar nada no hay ley, y un nivel que no existe no vale', () => {
    const { tiendas } = de(nueva());
    expect(loQueCambia(tiendas, { horario: tiendas.leyes.horario })).toEqual({});
    expect(loQueCambia(tiendas, { grandes: 7 as never })).toEqual({});
    expect(votarTiendas(nueva(), 'ESP', { horario: 1 }, fijo(0))).toBeNull();
    expect(riesgoDeCierre(tiendas, {})).toBe(0);
  });

  it('una ley que quita clientes a las tiendas puede acabar en protesta', () => {
    const partida = crear('CUB');
    const x = de(partida, 'CUB').tiendas;
    x.leyes = { horario: 0, grandes: 0, internet: 0 };
    // (Aquí no se vota: la ley sale siempre, y la protesta depende solo del riesgo.)
    expect(partida.paises.CUB!.camara?.vota ?? false).toBe(false);
    let hechos = 0;
    for (const n of [0.01, 0.99]) {
      const otra = structuredClone(partida);
      votarTiendas(otra, 'CUB', { horario: 3, grandes: 2 }, fijo(n));
      hechos += hechosDe(otra, 'CUB').filter((h) => h.tipo === 'tiendasCierran').length;
    }
    expect(hechos).toBe(1);
  });

  it('si se hace mal, empeora: con todo abierto quedan más personas sin tienda cerca y baja la popularidad', () => {
    const partida = nueva();
    const x = de(partida).tiendas;
    const lejos = sinTiendaCerca(x.hay);
    x.leyes = { ...x.leyes, horario: 3, grandes: 2 };
    pasan(partida, 60);
    expect(sinTiendaCerca(x.hay)).toBeGreaterThan(lejos + 4);
    expect(x.nota!.lejos).toBeGreaterThan(3);
    expect(x.nota!.precios).toBeLessThan(0);
    const molestias = partida.paises.ESP!.enCurso?.filter((e) => e.de === 'tiendas') ?? [];
    expect(molestias.length).toBeGreaterThan(0);
    // (A saltos: nunca una entrada cada mes.)
    expect(molestias.length).toBeLessThan(20);
  });
});

describe('Las ayudas y las cadenas de otros países', () => {
  it('la ayuda se paga cada año y conserva tiendas; quitarla las molesta', () => {
    const partida = nueva();
    const p = preverAyudaTiendas(partida, 'ESP', 3)!;
    expect(p.cuesta).toBeGreaterThan(1e8);
    expect(p.efecto.lejos).toBeLessThan(0);
    decidirTiendas(partida, 'ESP', { ayuda: 3 }, fijo(0));
    expect(de(partida).presupuesto.transversales.tiendas).toBeGreaterThan(1e8);
    expect(loQueCuestaLaAyuda(de(partida), 1)).toBeLessThan(loQueCuestaLaAyuda(de(partida), 3));
    pasan(partida, 48);
    expect(de(partida).tiendas.hay.barrio).toBeGreaterThan(de(partida).tiendas.normal.barrio);
    expect(preverAyudaTiendas(partida, 'ESP', 0)!.popularidad).toBeLessThan(0);
    decidirTiendas(partida, 'ESP', { ayuda: 0 }, fijo(0));
    expect(de(partida).presupuesto.transversales.tiendas).toBeUndefined();
  });

  it('una cadena quiere abrir: avisa, sale en la agenda y, sin respuesta, se va', () => {
    const partida = nueva();
    const cadena = llega(partida);
    expect(cadena.empleos).toBeGreaterThan(300);
    expect(cadena.de).not.toBe('ESP');
    expect(hechosDe(partida).at(-1)!.tipo).toBe('cadenaPide');
    expect(fechasSenaladas(partida).some((f) => f.clase === 'cadena')).toBe(true);
    const luego = sumarDias(cadena.hasta, 1);
    sistemaTiendas([{ ritmo: 'diario', fecha: luego }], partida, fijo(0));
    expect(de(partida).tiendas.cadena).toBeUndefined();
    // (No llega otra enseguida.)
    sistemaTiendas([{ ritmo: 'mensual', fecha: luego }], partida, fijo(0));
    expect(de(partida).tiendas.cadena).toBeUndefined();
  });

  it('permitirlo da empleo y quita clientes a las de barrio; con condiciones, menos', () => {
    const partida = nueva();
    const cadena = llega(partida);
    const [si, con, no] = (['si', 'condiciones', 'no'] as const).map((s) =>
      preverCadena(cadena, s),
    );
    expect(si!.barrio).toBeLessThan(con!.barrio);
    expect(con!.acepta).toBeLessThan(1);
    expect(no!.empleos).toBe(0);
    const otra = structuredClone(partida);
    decidirTiendas(partida, 'ESP', { cadena: 'si' }, fijo(0));
    decidirTiendas(otra, 'ESP', { cadena: 'condiciones' }, fijo(0));
    pasan(partida, 36);
    pasan(otra, 36);
    const [a, b] = [de(partida).tiendas, de(otra).tiendas];
    expect(a.hay.barrio).toBeLessThan(b.hay.barrio);
    expect(b.hay.barrio).toBeLessThan(b.normal.barrio);
  });

  it('con condiciones puede irse, y decir que no molesta al otro país', () => {
    const partida = nueva();
    const cadena = llega(partida);
    const otra = structuredClone(partida);
    decidirTiendas(otra, 'ESP', { cadena: 'condiciones' }, fijo(0.99));
    expect(de(otra).tiendas.abren).toBeUndefined();
    expect(hechosDe(otra).at(-1)!.tiendas?.acepta).toBe(false);
    decidirTiendas(partida, 'ESP', { cadena: 'no' }, fijo(0));
    const recuerdos = JSON.stringify(partida.paises.ESP!.reuniones ?? {});
    expect(recuerdos).toContain('"cadena"');
    expect(cadena.de).toBeTruthy();
    expect(decidirTiendas(partida, 'ESP', { cadena: 'si' }, fijo(0))).toBeNull();
  });
});

describe('La pantalla «Comercio interior»', () => {
  afterEach(() => cerrarVentanas());
  const abrir = (partida: Partida) => {
    const decidir = vi.fn();
    const vista = vistaTiendas({ partida, decidir } as never);
    document.body.replaceChildren(vista.elemento);
    return { decidir, sitio: vista.elemento };
  };
  const pulsar = (sitio: HTMLElement, foco: string): void =>
    sitio.querySelector<HTMLButtonElement>(`[data-foco="${foco}"]`)!.click();

  it('muestra dónde se compra aquí y en otros países, sin hablar del PIB', () => {
    const { sitio } = abrir(nueva());
    expect(sitio.querySelectorAll('[data-parte="donde"] tbody tr')).toHaveLength(6);
    expect(sitio.textContent).toMatch(/Tiendas de barrio/);
    expect(sitio.textContent).toMatch(/48\s%/);
    expect(sitio.textContent).not.toMatch(/PIB/);
    expect(sitio.textContent).not.toMatch(/juego\.|\{\w+\}/);
  });

  it('al escoger un nivel se ve lo que cambia y se lleva al Parlamento', () => {
    const partida = nueva();
    const { decidir, sitio } = abrir(partida);
    expect(sitio.querySelector('[data-foco="ley-presentar"]')).toBeNull();
    pulsar(sitio, 'ley-horario-3');
    const leyes = sitio.querySelector('[data-parte="leyes"]')!.textContent!;
    expect(leyes).toMatch(/Dentro de cinco años/);
    expect(leyes).toMatch(/Riesgo de protesta/);
    expect(leyes).not.toMatch(/PIB|juego\.|\{\w+\}/);
    pulsar(sitio, 'ley-presentar');
    expect(decidir).toHaveBeenCalledWith({ tipo: 'tiendas', accion: { cambio: { horario: 3 } } });
  });

  it('se aprueba la ayuda y se contesta a una cadena', () => {
    const partida = nueva();
    llega(partida);
    const { decidir, sitio } = abrir(partida);
    pulsar(sitio, 'ayuda-2');
    pulsar(sitio, 'ayuda-aprobar');
    expect(decidir).toHaveBeenCalledWith({ tipo: 'tiendas', accion: { ayuda: 2 } });
    expect(sitio.querySelector('[data-parte="cadena"]')!.textContent).not.toMatch(
      /juego\.|\{\w+\}/,
    );
    pulsar(sitio, 'cadena-condiciones');
    expect(decidir).toHaveBeenCalledWith({
      tipo: 'tiendas',
      accion: { cadena: 'condiciones' },
    });
  });

  it('las noticias se entienden y nombran la ley', () => {
    const partida = nueva();
    votarTiendas(partida, 'ESP', { horario: 3, grandes: 2 }, fijo(0));
    decidirTiendas(partida, 'ESP', { ayuda: 1 }, fijo(0));
    llega(partida);
    decidirTiendas(partida, 'ESP', { cadena: 'condiciones' }, fijo(0));
    const hechos = hechosDe(partida).filter((h) => h.tiendas);
    expect(hechos.length).toBeGreaterThanOrEqual(4);
    for (const h of hechos) {
      const texto = `${titularDe(h)} ${detalleDe(h) ?? ''}`;
      expect(texto, h.tipo).not.toMatch(/juego\.|\{\w+\}|undefined/);
    }
    expect(describirTiendas({ horario: 3 })).toEqual(['Horarios: libertad de horarios']);
  });
});
