/** Las rutas por mar: canales y estrechos que se cortan, y lo que se decide (mejora del comercio, 0.58.3). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { Azar } from '../src/sim/azar';
import type { ConComercio } from '../src/sim/comercio';
import {
  decidirRutas,
  esperaDelPeaje,
  pasosDe,
  preverAyuda,
  sistemaRutas,
} from '../src/sim/decidir-rutas';
import { sumarDias, sumarMeses } from '../src/sim/efectos';
import { decidirGobierno } from '../src/sim/gobierno';
import { archivoDe, aTexto, deTexto } from '../src/sim/guardado';
import { crearPartida, type Partida } from '../src/sim/partida';
import { relacionEntre } from '../src/sim/relaciones';
import {
  caminoEntre,
  corteDe,
  dineroDeRutas,
  estadoDe,
  loQueRetiene,
  losQueMasPasan,
  mesDeCanales,
  moverPeligro,
  notarRutas,
  PASOS,
  peligroDe,
  ponerRutas,
  porDondePasa,
  preverPaso,
  preverPeajes,
  puertosDe,
  puntoDe,
  rumboDe,
  type CausaDeCorte,
  type Paso,
} from '../src/sim/rutas';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
const hechas: Record<string, Partida> = {};
const nueva = (paisId = 'ESP'): Partida =>
  structuredClone(
    (hechas[paisId] ??= crearPartida(
      { paisId, dificultad: 'normal', eventosHistoricos: false, semilla: 583 },
      conjunto.paises,
      gobiernos,
    )),
  );
const de = (partida: Partida, id = partida.jugador.paisId): ConComercio =>
  partida.paises[id] as ConComercio;
const quieto = (dado = 0.5, si = false): Azar =>
  ({
    siguiente: () => dado,
    entero: (min: number) => min,
    probabilidad: () => si,
    elegir: <T>(lista: readonly T[]) => lista[0]!,
    barajar: <T>(lista: readonly T[]) => [...lista],
    normal: (media = 0) => media,
    estado: () => 1,
  }) as unknown as Azar;
const corta = (
  partida: Partida,
  paso: Paso,
  dias = 90,
  por: CausaDeCorte = 'accidente',
  cuanto = 1,
): void => {
  partida.rutas!.cortes.push({
    ...{ paso, por, cuanto },
    desde: sumarMeses(partida.fecha, -1),
    hasta: sumarDias(partida.fecha, dias),
  });
};
/** Un mes: el día 1 del siguiente, sin sorpresas. */
const mes = (partida: Partida, azar = quieto()): void => {
  partida.fecha = sumarMeses(partida.fecha, 1);
  sistemaRutas([{ ritmo: 'mensual', fecha: partida.fecha }], partida, azar);
};
const historial = (partida: Partida, id = partida.jugador.paisId) =>
  (partida.paises[id]!.historial ?? []).map(({ tipo }) => tipo);

describe('los caminos por mar', () => {
  it('todos los países con comercio tienen por dónde salir', () => {
    const partida = nueva();
    const sin = Object.keys(partida.paises).filter(
      (x) => partida.paises[x]!.comercio && !puertosDe(x).length,
    );
    expect(sin).toEqual([]);
    for (const x of Object.keys(partida.paises))
      for (const p of puertosDe(x)) expect(puntoDe(p), `${x} ${p}`).toHaveLength(2);
  });
  it('de Europa a China se va por Suez, y sin Suez el viaje es bastante más largo', () => {
    const va = caminoEntre('NLD', 'CHN')!;
    const sin = caminoEntre('NLD', 'CHN', 'suez')!;
    expect(va.puntos).toContain('suez');
    expect(va.puntos).toContain('malaca');
    expect(sin.puntos).not.toContain('suez');
    expect(va.km).toBeGreaterThan(17_000);
    expect(va.km).toBeLessThan(22_000);
    expect(sin.km / va.km).toBeGreaterThan(1.2);
    expect(sin.km / va.km).toBeLessThan(1.6);
  });
  it('del golfo Pérsico solo se sale por Ormuz, y del mar Negro por el Bósforo', () => {
    expect(caminoEntre('KWT', 'JPN', 'ormuz')).toBeNull();
    expect(caminoEntre('UKR', 'EGY', 'bosforo')).toBeNull();
    expect(porDondePasa('KWT').ormuz!.vende).toBeGreaterThan(0.4);
    expect(porDondePasa('CHL').ormuz?.sinSalida ?? 1).toBe(1);
    expect(porDondePasa('CHL').panama!.vende).toBeGreaterThan(0.2);
  });
  it('nadie pasa por un sitio más de lo que comercia', () => {
    for (const id of Object.keys(nueva().paises)) {
      for (const [paso, x] of Object.entries(porDondePasa(id))) {
        expect(x.vende, `${id} ${paso}`).toBeLessThanOrEqual(1.0001);
        expect(x.compra, `${id} ${paso}`).toBeLessThanOrEqual(1.0001);
        expect(x.sinSalida).toBeLessThanOrEqual(1.0001);
      }
    }
  });
});

describe('un paso cortado', () => {
  it('quita ventas y sube los precios; al abrirse, se recupera', () => {
    const partida = nueva('ESP');
    mes(partida);
    const antes = de(partida).comercio.rutas?.vende ?? 0;
    corta(partida, 'suez', 80);
    de(partida).comercio.rutas = { rumbo: { suez: 'seguir' } };
    mes(partida);
    const { vende = 0, cesta = 0 } = de(partida).comercio.rutas!;
    expect(vende).toBeLessThan(antes - 0.005);
    expect(cesta).toBeGreaterThan(0);
    for (let i = 0; i < 14; i++) mes(partida);
    expect(corteDe(partida, 'suez')).toBeUndefined();
    expect(de(partida).comercio.rutas?.vende ?? 0).toBeGreaterThan(vende / 4);
  });
  it('esperar en un corte largo es peor que dar el rodeo, y en uno corto las empresas esperan', () => {
    const una = (rumbo: 'seguir' | 'rodeo'): number => {
      const partida = nueva('ESP');
      corta(partida, 'suez', 150);
      expect(decidirRutas(partida, 'ESP', { rumbo: { paso: 'suez', va: rumbo } })).toBe(true);
      mes(partida);
      return de(partida).comercio.rutas!.vende!;
    };
    expect(una('seguir')).toBeLessThan(una('rodeo'));
    const largo = nueva('ESP');
    corta(largo, 'suez', 150);
    expect(rumboDe(largo, 'ESP', 'suez')).toBe('rodeo');
    const corto = nueva('ESP');
    corta(corto, 'gibraltar', 6);
    expect(rumboDe(corto, 'ESP', 'gibraltar')).toBe('seguir');
  });
  it('Ormuz cerrado deja dentro el petróleo del Golfo', () => {
    const partida = nueva('ESP');
    corta(partida, 'ormuz', 60, 'tension', 0.6);
    partida.fecha = sumarMeses(partida.fecha, 1);
    notarRutas(partida);
    const { crudo = {}, atrapados = {} } = partida.rutas!;
    expect(crudo.KWT).toBeGreaterThan(crudo.SAU!);
    expect(crudo.SAU).toBeGreaterThan(0.2);
    expect(crudo.USA).toBeUndefined();
    expect(atrapados.KWT).toBeGreaterThan(0.1);
    // (Al abrirse no queda nada guardado.)
    partida.rutas!.cortes = [];
    partida.fecha = sumarMeses(partida.fecha, 2);
    notarRutas(partida);
    expect(partida.rutas!.crudo).toBeUndefined();
    expect(partida.rutas!.atrapados).toBeUndefined();
  });
  it('lo de un contrato que se queda parado llega tarde', () => {
    const partida = nueva('ESP');
    expect(loQueRetiene(partida, { vende: 'CHN', compra: 'ESP' })).toBeNull();
    corta(partida, 'suez', 10);
    partida.fecha = sumarDias(partida.fecha, 1);
    const x = loQueRetiene(partida, { vende: 'CHN', compra: 'ESP' });
    expect(x?.paso).toBe('suez');
    expect(x!.falta).toBeGreaterThan(0.01);
    expect(loQueRetiene(partida, { vende: 'FRA', compra: 'ESP' })).toBeNull();
  });
  it('se avisa si por ahí va una parte del comercio, y si no solo es una noticia de su dueño', () => {
    const dia = (partida: Partida, paso: Paso): void => {
      corta(partida, paso, 60);
      const c = partida.rutas!.cortes.at(-1)!;
      c.desde = partida.fecha;
      sistemaRutas([{ ritmo: 'diario', fecha: partida.fecha }], partida, quieto());
    };
    const esp = nueva('ESP');
    dia(esp, 'suez');
    expect(historial(esp)).toContain('rutaCorta');
    const otra = nueva('ESP');
    dia(otra, 'panama');
    expect(historial(otra)).not.toContain('rutaCorta');
    expect(historial(otra, 'PAN')).toContain('rutaCorta');
  });
});

describe('lo que se decide', () => {
  it('proteger baja el peligro y cuesta dinero; si nadie lo hace, sube', () => {
    const partida = nueva('ESP');
    const { peligroCon, protege } = preverPaso(partida, 'ESP', 'mandeb')!;
    expect(protege).toBe(true);
    expect(peligroCon).toBeGreaterThan(peligroDe(partida, 'mandeb'));
    const cuesta = dineroDeRutas(partida, 'ESP');
    expect(cuesta).toBeLessThan(0);
    expect(decidirRutas(partida, 'ESP', { protege: { paso: 'mandeb', si: true } })).toBeNull();
    expect(decidirRutas(partida, 'ESP', { protege: { paso: 'mandeb', si: false } })).toBeTruthy();
    expect(dineroDeRutas(partida, 'ESP')).toBeGreaterThan(cuesta);
    const sola = nueva('ESP');
    sola.rutas!.protegen = {};
    const con = nueva('ESP');
    for (let i = 0; i < 8; i++) {
      for (const p of [sola, con]) {
        p.fecha = sumarMeses(p.fecha, 1);
        moverPeligro(p, quieto());
      }
    }
    expect(peligroDe(sola, 'mandeb')).toBeGreaterThan(peligroDe(con, 'mandeb') + 0.2);
    // (Donde no hay peligro no hay nada que proteger.)
    expect(decidirRutas(partida, 'ESP', { protege: { paso: 'suez', si: true } })).toBeNull();
  });
  it('ayudar a abrir un paso cuesta dinero, lo abre antes y su país lo recuerda; una sola vez', () => {
    const partida = nueva('ESP');
    expect(preverAyuda(partida, 'ESP', 'suez').no).toBe('abierto');
    corta(partida, 'suez', 40);
    const antes = relacionEntre(partida, 'ESP', 'EGY')!;
    const { cuesta, dias } = preverAyuda(partida, 'ESP', 'suez');
    const { tesoreria } = de(partida);
    const { hasta } = partida.rutas!.cortes[0]!;
    expect(decidirRutas(partida, 'ESP', { ayuda: 'suez' })).toBeTruthy();
    expect(de(partida).tesoreria).toBeCloseTo(tesoreria - cuesta, 0);
    expect(partida.rutas!.cortes[0]!.hasta).toBe(sumarDias(hasta, -dias));
    expect(relacionEntre(partida, 'ESP', 'EGY')).toBeGreaterThan(antes);
    expect(decidirRutas(partida, 'ESP', { ayuda: 'suez' })).toBeNull();
  });
  it('un peaje muy alto espanta a los barcos y enfada a los que pasan; uno bajo atrae', () => {
    const [bajo, normal, alto, muyAlto] = preverPeajes(nueva('EGY'), 'suez');
    expect(bajo!.pasan).toBeGreaterThan(normal!.pasan);
    expect(alto!.cobra).toBeGreaterThan(normal!.cobra);
    expect(muyAlto!.pasan).toBeLessThan(alto!.pasan);
    expect(muyAlto!.cobra).toBeLessThan(alto!.cobra);
    const partida = nueva('EGY');
    const mira = losQueMasPasan(partida, 'suez', 3).find((x) => x !== 'EGY')!;
    const antes = relacionEntre(partida, 'EGY', mira)!;
    expect(decidirRutas(partida, 'EGY', { peaje: 2 })).toBeTruthy();
    expect(relacionEntre(partida, 'EGY', mira)).toBeLessThan(antes);
    // (Y no se puede cambiar cada mes.)
    expect(esperaDelPeaje(partida, 'suez')).toBeTruthy();
    expect(decidirRutas(partida, 'EGY', { peaje: 0 })).toBeNull();
    for (let i = 0; i < 24; i++) mesDeCanales(partida);
    expect(partida.rutas!.canales.suez.pasan).toBeLessThan(0.85);
  });
  it('las obras de un canal cuestan mientras duran y al acabar caben más barcos', () => {
    const partida = nueva('EGY');
    const antes = dineroDeRutas(partida, 'EGY');
    expect(decidirRutas(partida, 'EGY', { obra: true })).toBeTruthy();
    expect(dineroDeRutas(partida, 'EGY')).toBeLessThan(antes - 1e8);
    expect(decidirRutas(partida, 'EGY', { obra: true })).toBeNull();
    partida.fecha = partida.rutas!.canales.suez.obra!.hasta;
    expect(mesDeCanales(partida)).toEqual(['suez']);
    expect(partida.rutas!.canales.suez.ancho).toBeGreaterThan(0);
    expect(partida.rutas!.canales.suez.obra).toBeUndefined();
    // (Quien no tiene canal no decide sobre ninguno.)
    expect(decidirRutas(nueva('ESP'), 'ESP', { peaje: 1 })).toBeNull();
    expect(decidirRutas(nueva('ESP'), 'ESP', { obra: true })).toBeNull();
  });
  it('las órdenes raras no hacen nada', () => {
    const partida = nueva('ESP');
    for (const accion of [
      { rumbo: { paso: 'x', va: 'rodeo' } },
      { rumbo: { paso: 'suez', va: 'x' } },
      { protege: { paso: 'x', si: true } },
      { ayuda: 'x' },
      { peaje: 9 },
    ])
      expect(decidirRutas(partida, 'ESP', accion as never)).toBeNull();
    expect(partida.rutas).toEqual(nueva('ESP').rutas);
  });
});

describe('en la partida', () => {
  it('se guarda y se carga, y las partidas de antes las reciben', () => {
    const partida = nueva('ESP');
    corta(partida, 'suez', 40);
    decidirGobierno(
      partida,
      { tipo: 'rutas', accion: { rumbo: { paso: 'suez', va: 'rodeo' } } },
      quieto(),
    );
    expect(de(partida).comercio.rutas?.rumbo).toEqual({ suez: 'rodeo' });
    const vuelta = deTexto(aTexto(archivoDe(partida, '0.58.3', new Date(0)))).partida;
    expect(vuelta.rutas).toEqual(partida.rutas);
    const vieja = nueva('ESP');
    delete vieja.rutas;
    ponerRutas(vieja);
    expect(vieja.rutas!.peligro.mandeb).toBeGreaterThan(0.2);
    expect(vieja.rutas!.protegen.mandeb).toContain('ESP');
  });
  it('el país del jugador ve primero los pasos que más usa', () => {
    const partida = nueva('ESP');
    expect(pasosDe(partida, 'ESP')).toContain('suez');
    expect(pasosDe(nueva('PAN'), 'PAN')).toContain('panama');
    for (const paso of PASOS) expect(estadoDe(partida, paso)).not.toBe('cortado');
    expect(estadoDe(partida, 'mandeb')).toBe('peligroso');
  });
});
