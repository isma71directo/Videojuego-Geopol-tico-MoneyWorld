/** Los aranceles, las cuotas, las ayudas a la exportación, las uniones aduaneras y la OMC (Fase 57): el motor. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import {
  arancelesDe,
  arancelesDe2010,
  arancelMedio,
  GRUPOS,
  grupoDe,
  igualarAranceles,
  loQueVendePorGrupos,
  medir,
  mesDeAranceles,
  politicaDe,
  type Grupo,
} from '../src/sim/aranceles';
import { crearAzar, type Azar } from '../src/sim/azar';
import { empujeDeBarreras } from '../src/sim/barreras';
import { conComercio, mirarElMundo, sociosDe, type ConComercio } from '../src/sim/comercio';
import config from '../src/sim/config/aranceles.json';
import {
  barrerasEntre,
  decidirAranceles,
  gusta,
  preverArancel,
  preverPrima,
  probabilidadDeResponder,
  sePuedeDenunciar,
  sistemaAranceles,
  type AccionAranceles,
  type CambioArancel,
} from '../src/sim/decidir-aranceles';
import { sistemaComercio } from '../src/sim/decidir-comercio';
import { sumarDias, sumarMeses } from '../src/sim/efectos';
import { fechasSenaladas } from '../src/sim/fechas-senaladas';
import { decidirGobierno } from '../src/sim/gobierno';
import { archivoDe, aTexto, deTexto } from '../src/sim/guardado';
import { DECIDIDOS_APARTE, multiplicarTipos, tiposDeLosImpuestos } from '../src/sim/impuestos';
import { cambiosValidos } from '../src/sim/parlamento';
import { crearPartida, type Partida } from '../src/sim/partida';
import { idDelLider, opinionDe, personajeDe } from '../src/sim/personajes';
import { FICHAS, RAMAS } from '../src/sim/ramas';
import {
  aduanaDe,
  decidePorSuCuenta,
  estaEnLaOmc,
  paisesDeLaAduana,
  sinAranceles,
  teniaTratado,
  UNIONES_ADUANERAS,
} from '../src/sim/tratados';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
const crear = (paisId: string): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: 5858 },
    conjunto.paises,
    gobiernos,
  );
const base = { USA: crear('USA'), ESP: crear('ESP') };
const nueva = (pais: keyof typeof base = 'USA'): Partida => structuredClone(base[pais]);
const de = (partida: Partida, id: string): ConComercio => partida.paises[id] as ConComercio;
/** Un azar que siempre saca lo mismo; `suerte`: si sale lo que es probable. */
const dado = (suerte: (p: number) => boolean = () => false, n = 0.5): Azar => ({
  ...crearAzar(1),
  siguiente: () => n,
  probabilidad: suerte,
  normal: (media = 0) => media,
});
const pasar = (partida: Partida, meses: number, azar: Azar = dado()): void => {
  const fin = sumarMeses(partida.fecha, meses);
  while (partida.fecha < fin) {
    partida.fecha = sumarDias(partida.fecha, 1);
    const { fecha } = partida;
    sistemaAranceles([{ ritmo: 'diario', fecha } as never], partida, azar);
    if (fecha.endsWith('-01')) {
      sistemaAranceles([{ ritmo: 'mensual', fecha } as never], partida, azar);
      sistemaComercio([{ ritmo: 'mensual', fecha } as never], partida, azar);
    }
  }
};
const aChina = (valor = 40, grupo: Grupo = 'maquinas'): CambioArancel => ({
  contra: 'CHN',
  grupo,
  valor,
});
const cambia = (partida: Partida, pais: string, cambio: CambioArancel) =>
  decidirAranceles(partida, pais, { cambia: cambio });
const hechos = (partida: Partida, tipo: string) =>
  (partida.paises[partida.jugador.paisId]!.historial ?? []).filter((h) => h.tipo === tipo);

describe('los aranceles de 2010', () => {
  it('cada grupo paga lo suyo y la media es la del impuesto', () => {
    const usa = de(nueva(), 'USA');
    const suyos = arancelesDe(usa);
    const media = GRUPOS.reduce((n, g) => n + config.grupos[g].pesa * suyos[g], 0);
    expect(media).toBeCloseTo(arancelMedio(usa), 5);
    expect(suyos.alimentos).toBeGreaterThan(suyos.maquinas);
    expect(suyos).toEqual(arancelesDe2010('USA', usa));
  });
  it('cada sector que paga está en un solo grupo; la energía y los servicios, en ninguno', () => {
    const todos = GRUPOS.flatMap((g) => config.grupos[g].ramas);
    expect(new Set(todos).size).toBe(todos.length);
    expect(todos.every((r) => (RAMAS as readonly string[]).includes(r))).toBe(true);
    for (const r of ['petroleoGas', 'electricidad', 'turismo'] as const) {
      expect(grupoDe(r)).toBeNull();
    }
  });
  it('dentro de una unión y con un tratado no se pagan', () => {
    const P = {};
    expect(aduanaDe(P, 'ESP')).toBe('UE');
    expect(aduanaDe(P, 'USA')).toBe('USA');
    expect(paisesDeLaAduana(P, 'UE')).toHaveLength(27);
    expect(sinAranceles(P, 'ESP', 'DEU')).toBe(true);
    expect(sinAranceles(P, 'USA', 'MEX')).toBe(true);
    expect(teniaTratado('USA', 'CHN')).toBe(false);
    expect(sinAranceles(P, 'USA', 'PRI')).toBe(true);
    expect(decidePorSuCuenta('PRI')).toBe(false);
    expect(estaEnLaOmc('CHN')).toBe(true);
    expect(estaEnLaOmc('RUS')).toBe(false);
    for (const u of UNIONES_ADUANERAS) {
      for (const id of paisesDeLaAduana(P, u))
        expect(conjunto.paises[id], `${u} ${id}`).toBeDefined();
    }
  });
  it('una unión cobra lo mismo en todos sus países, también en las partidas de antes', () => {
    const partida = nueva();
    const medio = (id: string): number => arancelMedio(de(partida, id));
    for (const u of UNIONES_ADUANERAS) {
      const [uno, ...otros] = paisesDeLaAduana(partida, u).map(medio);
      for (const n of otros) expect(n, u).toBe(uno);
    }
    // Una partida anterior: cada país con el suyo.
    const i = de(partida, 'ROU').presupuesto!.impuestos;
    const recauda = tiposDeLosImpuestos(i).aranceles;
    i.simples.aranceles = 7;
    igualarAranceles(partida);
    expect(medio('ROU')).toBe(medio('ESP'));
    expect(tiposDeLosImpuestos(i).aranceles).toBeGreaterThan(0.5 * recauda);
    // Y lo que se haya cambiado, no se toca.
    i.simples.aranceles = 6;
    igualarAranceles(partida);
    expect(medio('ROU')).toBe(6);
  });
  it('sin tocar nada, nada cambia', () => {
    const partida = nueva();
    const antes = structuredClone(partida);
    mesDeAranceles(partida);
    expect(partida.aduanas).toEqual(antes.aduanas);
    for (const [id, e] of Object.entries(partida.paises)) {
      const deAntes = antes.paises[id]!;
      expect((e as ConComercio).comercio, id).toEqual((deAntes as ConComercio).comercio);
      expect(e.economia, id).toEqual(deAntes.economia);
    }
  });
});

describe('subir un arancel', () => {
  it('un arancel a China reduce lo que vende China y lo ocupan otros', () => {
    const partida = nueva();
    const vende = (id: string): number =>
      sociosDe(partida, 'USA')!.lista.find((s) => s.pais === id)!.compra;
    const antes = [vende('CHN'), vende('JPN'), vende('DEU')];
    expect(cambia(partida, 'USA', aChina())).not.toBeNull();
    pasar(partida, 1);
    expect(de(partida, 'CHN').comercio.frenos!.USA).toBeLessThan(-0.1);
    expect(vende('CHN')).toBeLessThan(0.9 * antes[0]!);
    expect(vende('JPN')).toBeGreaterThan(antes[1]!);
    expect(vende('DEU')).toBeGreaterThan(antes[2]!);
    // Y en total se compra menos fuera.
    expect(de(partida, 'USA').economia.compras).toBeLessThan(0);
    expect(mirarElMundo(partida).llenan.USA).toBeLessThan(0);
  });
  it('sube los precios, da ingresos y protege, pero perjudica a quien usa esos productos', () => {
    const partida = nueva();
    const usa = de(partida, 'USA');
    const pendientes = usa.economia.preciosPendientes ?? 0;
    cambia(partida, 'USA', { ...aChina(), grupo: 'materias' });
    mesDeAranceles(partida);
    expect(usa.economia.preciosPendientes).toBeGreaterThan(pendientes);
    expect(usa.comercio.recauda).toBeGreaterThan(0);
    expect(empujeDeBarreras('metalurgia', FICHAS.metalurgia, usa.comercio)).toBeGreaterThan(0);
    expect(empujeDeBarreras('automocion', FICHAS.automocion, usa.comercio)).toBeLessThan(0);
    expect(empujeDeBarreras('finanzas', FICHAS.finanzas, usa.comercio)).toBe(0);
  });
  it('cambiar el general cambia el impuesto; volver a lo de antes lo deja como estaba', () => {
    const partida = nueva();
    const usa = de(partida, 'USA');
    const [medio, antes] = [arancelMedio(usa), arancelesDe(usa)];
    cambia(partida, 'USA', { general: 'vehiculos', valor: 30 });
    expect(arancelesDe(usa).vehiculos).toBeCloseTo(30, 0);
    expect(arancelesDe(usa).textil).toBeCloseTo(antes.textil, 1);
    expect(arancelMedio(usa)).toBeGreaterThan(medio + 2);
    cambia(partida, 'USA', { general: 'vehiculos', valor: antes.vehiculos });
    expect(arancelMedio(usa)).toBeCloseTo(medio, 1);
    pasar(partida, 1);
    expect(de(partida, 'JPN').comercio.frenos?.USA ?? 0).toBeCloseTo(0, 2);
  });
  it('si se hace mal, empeora: cerrarse a todo frena la economía con los años', () => {
    const [abierto, cerrado] = [nueva(), nueva()];
    for (const g of GRUPOS) cambia(cerrado, 'USA', { general: g, valor: 60 });
    pasar(abierto, 36);
    pasar(cerrado, 36);
    const pib = (p: Partida): number => de(p, 'USA').economia.pibPotencial;
    expect(pib(cerrado)).toBeLessThan(0.995 * pib(abierto));
    expect(de(cerrado, 'USA').comercio.lastre).toBeGreaterThan(0.004);
    // Y se recupera al quitarlos.
    const antes = arancelesDe2010('USA', de(cerrado, 'USA'));
    for (const g of GRUPOS) cambia(cerrado, 'USA', { general: g, valor: antes[g] });
    pasar(cerrado, 120);
    expect(pib(cerrado)).toBeGreaterThan(0.998 * pib(abierto));
  });
  it('un tratado libra del general, no de uno especial', () => {
    const partida = nueva();
    const vende = loQueVendePorGrupos(partida);
    const usa = de(partida, 'USA');
    const mide = (c: CambioArancel) => {
      const otra = structuredClone(partida);
      cambia(otra, 'USA', c);
      return medir('USA', de(otra, 'USA'), politicaDe(otra, 'USA', de(otra, 'USA')), vende).frenos;
    };
    expect(usa.comercio.frenos).toBeUndefined();
    expect(mide({ general: 'vehiculos', valor: 60 }).MEX).toBeUndefined();
    expect(mide({ general: 'vehiculos', valor: 60 }).JPN).toBeLessThan(0);
    expect(mide({ contra: 'MEX', grupo: 'vehiculos', valor: 60 }).MEX).toBeLessThan(0);
  });
  it('una cuota protege más que un arancel parecido, pero no da ingresos', () => {
    const partida = nueva();
    const p = preverArancel(partida, 'USA', { cupo: 'textil', parte: 0.5 });
    expect(p.recauda).toBeLessThanOrEqual(0);
    expect(p.precios).toBeGreaterThan(0);
    expect(p.sectores.find((s) => s.rama === 'textil')!.cambio).toBeGreaterThan(0.02);
    expect(preverArancel(partida, 'USA', { cupo: 'textil', parte: 0.4 }).no).toBe('sinDatos');
  });
  it('lo previsto se parece a lo que pasa', () => {
    const partida = nueva();
    const p = preverArancel(partida, 'USA', aChina());
    expect(p.danados.map((d) => d.aduana)).toEqual(['CHN']);
    cambia(partida, 'USA', aChina());
    mesDeAranceles(partida);
    const usa = de(partida, 'USA');
    expect(Math.exp(usa.economia.compras!) - 1).toBeCloseTo(p.compras, 4);
    for (const { rama, cambio } of p.sectores) {
      const hoy = Math.exp(empujeDeBarreras(rama, FICHAS[rama], usa.comercio)) - 1;
      expect(hoy, rama).toBeCloseTo(cambio, 3);
    }
  });
  it('los datos que no valen no hacen nada', () => {
    const partida = nueva();
    const antes = JSON.stringify(partida);
    const malas: AccionAranceles[] = [
      { cambia: { general: 'naves' as Grupo, valor: 10 } },
      { cambia: { general: 'textil', valor: NaN } },
      { cambia: { contra: 'USA', grupo: 'textil', valor: 10 } },
      { cambia: { contra: 'XXX', grupo: 'textil', valor: 10 } },
      { cambia: { cupo: 'textil', parte: 1 } },
      { prima: 'textil', nivel: 9 },
      { prima: 'textil', nivel: 0 },
      { denuncia: 'CHN', medida: { clase: 'contra', grupo: 'textil', contra: 'USA' } },
      { fallo: 'nada', cumple: true },
      { vota: 'nada', favor: true },
    ];
    for (const accion of malas) expect(decidirAranceles(partida, 'USA', accion)).toBeNull();
    expect(JSON.stringify(partida)).toBe(antes);
  });
});

describe('lo que responden los demás', () => {
  it('un país responde con su arancel, y eso reduce lo que se le vende: sancionar daña a los dos', () => {
    const partida = nueva();
    const aLosChinos = (): number =>
      sociosDe(partida, 'USA')!.lista.find((s) => s.pais === 'CHN')!.vende;
    const antes = aLosChinos();
    cambia(partida, 'USA', aChina());
    // (Sale lo probable; a la OMC, no.)
    pasar(
      partida,
      6,
      dado((p) => p > 0.45),
    );
    const { ajenas } = barrerasEntre(partida, 'USA');
    expect(ajenas).toHaveLength(1);
    expect(ajenas[0]).toMatchObject({ de: 'CHN', a: 'USA', responde: true });
    expect(aLosChinos()).toBeLessThan(antes);
    expect(hechos(partida, 'arancelRecibe')).toHaveLength(1);
    // Si se retira el primero, China retira el suyo.
    cambia(partida, 'USA', aChina(0));
    pasar(partida, 3);
    expect(barrerasEntre(partida, 'USA').ajenas).toHaveLength(0);
    expect(hechos(partida, 'arancelFuera')).toHaveLength(1);
    expect(partida.aduanas).toBeUndefined();
  });
  it('a más daño, más probable; y sienta mal a su líder', () => {
    const partida = nueva();
    const p = (dano: number): number => probabilidadDeResponder(partida, 'CHN', 'USA', dano);
    expect(p(0.0001)).toBe(0);
    expect(p(0.02)).toBeGreaterThan(p(0.004));
    const opinion = (): number => opinionDe(partida, personajeDe(partida, idDelLider('CHN'))!);
    const antes = opinion();
    cambia(partida, 'USA', aChina());
    expect(opinion()).toBeLessThan(antes);
  });
  it('ante la OMC: se denuncia, hay fallo con fecha y se cumple o se mantiene', () => {
    const partida = nueva();
    cambia(partida, 'USA', aChina());
    pasar(
      partida,
      5,
      dado((p) => p >= config.responde.omc && p !== 0.03),
    );
    const [queja] = partida.quejas!;
    expect(queja).toMatchObject({ de: 'CHN', contra: 'USA' });
    expect(fechasSenaladas(partida).filter((f) => f.clase === 'omc')).toHaveLength(1);
    for (let n = 0; n < 16 && !partida.quejas![0]!.hasta; n++) {
      pasar(
        partida,
        1,
        dado((p) => p === config.omc.pierde.contra),
      );
    }
    const perdida = partida.quejas![0]!;
    expect(perdida.hasta).toBeDefined();
    const otra = structuredClone(partida);
    // Cumplir: se quita el arancel y no hay respuesta.
    expect(decidirAranceles(partida, 'USA', { fallo: perdida.id, cumple: true })).not.toBeNull();
    expect(partida.quejas).toBeUndefined();
    expect(barrerasEntre(partida, 'USA')).toEqual({ propias: [], ajenas: [] });
    // Mantenerlo (o callar): China pone uno mayor.
    pasar(otra, 4);
    expect(otra.quejas).toBeUndefined();
    expect(barrerasEntre(otra, 'USA').ajenas[0]!.valor).toBeGreaterThan(40);
  });
  it('el jugador también denuncia; si el otro no cumple, puede castigarlo sin respuesta', () => {
    const partida = nueva();
    partida.aduanas = {
      CHN: { contra: { USA: { alimentos: { valor: 30, desde: partida.fecha } } } },
    };
    const medida = { clase: 'contra', grupo: 'alimentos', contra: 'USA' } as const;
    expect(sePuedeDenunciar(partida, 'USA', 'CHN', medida)).toBe(true);
    expect(decidirAranceles(partida, 'USA', { denuncia: 'CHN', medida })).not.toBeNull();
    expect(sePuedeDenunciar(partida, 'USA', 'CHN', medida)).toBe(false);
    // (Gana, y China no cumple.)
    pasar(
      partida,
      14,
      dado((p) => p > 0.8),
    );
    expect(hechos(partida, 'omcFallo')).toHaveLength(1);
    expect(hechos(partida, 'omcCumple')[0]!.comercio!.gana).toBe(false);
    expect(partida.aduanas!.USA!.permiso!.CHN).toBeDefined();
    cambia(partida, 'USA', aChina(50));
    pasar(
      partida,
      6,
      dado((p) => p > 0.1),
    );
    expect(barrerasEntre(partida, 'USA').ajenas.filter((x) => x.responde)).toHaveLength(0);
  });
  it('los demás también suben los suyos, y con el tiempo los bajan', () => {
    const partida = nueva();
    const azar = crearAzar(77);
    pasar(partida, 36, azar);
    const suben = Object.values(partida.aduanas ?? {}).filter((a) => a.sube).length;
    expect(suben).toBeGreaterThan(3);
    expect(suben).toBeLessThan(45);
    // (Al jugador solo se le avisa de lo que le toca.)
    expect(hechos(partida, 'arancelRecibe').length).toBeLessThan(6);
  });
});

describe('las ayudas a la exportación', () => {
  it('cuestan dinero cada año y dan ventas al sector', () => {
    const partida = nueva();
    const p = preverPrima(partida, 'USA', 'alimentos', 2);
    expect(p.coste).toBeGreaterThan(1e8);
    expect(p.sectores.find((s) => s.rama === 'agricultura')!.cambio).toBeGreaterThan(0.01);
    decidirAranceles(partida, 'USA', { prima: 'alimentos', nivel: 2 });
    pasar(partida, 1);
    const usa = de(partida, 'USA');
    expect(usa.presupuesto!.transversales.comercio).toBeGreaterThan(1e8);
    decidirAranceles(partida, 'USA', { prima: 'alimentos', nivel: 0 });
    pasar(partida, 1);
    expect(usa.comercio.ayuda).toBeUndefined();
    expect(usa.presupuesto!.transversales.comercio ?? 0).toBe(0);
  });
  it('quien vende lo mismo puede responder, y lo mantiene mientras siga la ayuda', () => {
    const partida = nueva();
    decidirAranceles(partida, 'USA', { prima: 'alimentos', nivel: 3 });
    pasar(
      partida,
      6,
      dado((p) => p > 0.4),
    );
    const { ajenas } = barrerasEntre(partida, 'USA');
    expect(ajenas.length).toBeGreaterThan(0);
    expect(ajenas.every((x) => x.grupo === 'alimentos')).toBe(true);
    decidirAranceles(partida, 'USA', { prima: 'alimentos', nivel: 0 });
    pasar(partida, 4);
    expect(barrerasEntre(partida, 'USA').ajenas).toHaveLength(0);
  });
});

describe('en una unión aduanera', () => {
  it('un país solo puede pedirlo: se vota en unos meses, y sale o no', () => {
    const partida = nueva('ESP');
    const antes = JSON.stringify(partida.aduanas);
    const pide = aChina(5, 'textil');
    const { voto } = preverArancel(partida, 'ESP', pide);
    expect(voto).toMatchObject({ union: 'UE', paises: 27 });
    expect(voto!.probable).toBeGreaterThan(0.05);
    expect(cambia(partida, 'ESP', pide)!.tipo).toBe('unionPide');
    expect(JSON.stringify(partida.aduanas)).toBe(antes);
    expect(partida.votaciones).toHaveLength(1);
    expect(preverArancel(partida, 'ESP', aChina(9)).no).toBe('vota');
    expect(fechasSenaladas(partida).filter((f) => f.clase === 'union')).toHaveLength(1);
    // (Con todos convencidos sale.)
    pasar(partida, 4, { ...dado(), normal: () => 9 });
    expect(hechos(partida, 'unionVota')[0]!.comercio).toMatchObject({
      gana: true,
      votos: [27, 27],
    });
    expect(partida.aduanas!.UE!.contra!.CHN!.textil!.valor).toBe(5);
    expect(de(partida, 'CHN').comercio.frenos!.DEU).toBeLessThan(0);
    // Y no se puede volver a pedir nada en unos meses.
    expect(preverArancel(partida, 'ESP', aChina(9)).no).toBe('descanso');
  });
  it('un cambio general cambia el de todos sus países', () => {
    const partida = nueva('ESP');
    const antes = arancelesDe(de(partida, 'FRA')).vehiculos;
    cambia(partida, 'ESP', { general: 'vehiculos', valor: antes + 6 });
    pasar(partida, 4, { ...dado(), normal: () => 9 });
    for (const id of ['ESP', 'FRA', 'DEU']) {
      expect(arancelesDe(de(partida, id)).vehiculos, id).toBeCloseTo(antes + 6, 0);
    }
  });
  it('lo que se pasa de la raya gusta menos, y a quien vende allí tampoco', () => {
    const partida = nueva('ESP');
    const apoyo = (id: string, valor: number): number => gusta(partida, id, 'UE', aChina(valor));
    expect(apoyo('ITA', 5)).toBeGreaterThan(apoyo('ITA', 60));
    const media = (v: number): number =>
      paisesDeLaAduana(partida, 'UE').reduce((n, id) => n + apoyo(id, v), 0) / 27;
    expect(media(5)).toBeGreaterThan(media(30));
  });
  it('si lo pide otro, el voto del jugador cuenta', () => {
    const partida = nueva('ESP');
    partida.votaciones = [
      {
        id: 'v1',
        union: 'UE',
        pide: 'FRA',
        cambio: aChina(10),
        fecha: sumarMeses(partida.fecha, 2),
      },
    ];
    const no = structuredClone(partida);
    expect(decidirAranceles(partida, 'ESP', { vota: 'v1', favor: true })).not.toBeNull();
    pasar(partida, 3);
    pasar(no, 3);
    const votos = (p: Partida): number => hechos(p, 'unionVota')[0]!.comercio!.votos![0];
    expect(votos(partida)).toBe(votos(no) + 1);
  });
});

describe('dentro del juego', () => {
  it('se decide desde el Gobierno y se guarda y se carga igual', () => {
    const partida = nueva();
    expect(
      decidirGobierno(partida, { tipo: 'aranceles', accion: { cambia: aChina() } }, dado()),
    ).toBe(true);
    pasar(
      partida,
      5,
      dado((p) => p > 0.3),
    );
    const otra = deTexto(aTexto(archivoDe(partida, '0.58.0', new Date(0))));
    expect('partida' in otra && otra.partida.aduanas).toEqual(partida.aduanas);
    const cargada = (otra as unknown as { partida: Partida }).partida;
    expect(conComercio(cargada.paises.USA)).toBe(true);
    pasar(partida, 2);
    pasar(cargada, 2);
    expect(cargada.aduanas).toEqual(partida.aduanas);
  });
  it('los aranceles no se cambian desde los impuestos', () => {
    const { impuestos } = de(nueva(), 'USA').presupuesto!;
    expect(DECIDIDOS_APARTE.has('aranceles')).toBe(true);
    expect(
      cambiosValidos([{ tipo: 'impuesto', impuesto: 'aranceles', valor: 40 }], impuestos),
    ).toEqual([]);
    const antes = impuestos.simples.aranceles;
    multiplicarTipos(impuestos, 1.3);
    expect(impuestos.simples.aranceles).toBe(antes);
  });
});
