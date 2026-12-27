// @vitest-environment happy-dom
/** Los grandes encargos de otros países (0.60.2, ajuste f59-a3): presentarse, ganarlos, cumplirlos o dejarlos a medias. */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar, type Azar } from '../src/sim/azar';
import type { ConComercio } from '../src/sim/comercio';
import { consejosDeComercio } from '../src/sim/consejos-comercio';
import { mesDeContratos } from '../src/sim/contratos';
import {
  decidirEncargos,
  mesDeObras,
  nuevoEncargo,
  preverDejar,
  preverSalida,
  sistemaEncargos,
  type AccionEncargos,
} from '../src/sim/decidir-encargos';
import { sumarMeses } from '../src/sim/efectos';
import { conEmpresas } from '../src/sim/empresas';
import {
  FICHAS_ENCARGO,
  loQueSabe,
  loQueVendenLasObras,
  preverEncargo,
  puntosDe,
  quienGanaria,
  sePuedePresentar,
  SIN_APOYO,
  TIPOS_ENCARGO,
  TODA_LA_AYUDA,
  type Apoyo,
  type Encargo,
  type ObraFuera,
} from '../src/sim/encargos';
import { fechasSenaladas } from '../src/sim/fechas-senaladas';
import { archivoDe, aTexto, deTexto } from '../src/sim/guardado';
import { crearPartida, type Partida } from '../src/sim/partida';
import { relacionEntre } from '../src/sim/relaciones';
import { cerrarVentanas } from '../src/ui/componentes/ventana';
import { mirarEncargo, vistaEncargos } from '../src/ui/encargos-vista';
import { detalleDe, titularDe } from '../src/ui/hechos-vista';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
const crear = (paisId: string): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: 61 },
    conjunto.paises,
    gobiernos,
  );
const base = crear('ESP');
const nueva = (): Partida => structuredClone(base);
const esp = (partida: Partida): ConComercio => partida.paises.ESP as ConComercio;
const suyos = (partida: Partida) => esp(partida).comercio.encargos!;
/** Un azar que siempre da lo mismo. */
const fijo = (n: number): Azar =>
  Object.assign(crearAzar(1), {
    siguiente: () => n,
    probabilidad: (p: number) => n < p,
    entero: (min: number, max: number) => Math.min(max, min + Math.floor(n * (max - min + 1))),
    elegir: <T>(lista: readonly T[]): T => lista[Math.floor(n * lista.length)]!,
  });
const hacer = (partida: Partida, accion: AccionEncargos, azar = fijo(0)) =>
  decidirEncargos(partida, 'ESP', accion, azar);
/** Marruecos pide un tren, y se presentan franceses y chinos. */
function abierto(partida: Partida, mas: Partial<Encargo> = {}): Encargo {
  const encargo: Encargo = {
    ...{ id: 'g1', tipo: 'tren', de: 'MAR', vale: 4e9, anios: 4, hasta: '2010-08-15' },
    rivales: [
      { pais: 'FRA', ayuda: 5 },
      { pais: 'CHN', ayuda: 8 },
    ],
    ...mas,
  };
  esp(partida).comercio.encargos = {
    ...esp(partida).comercio.encargos,
    abiertos: [...(esp(partida).comercio.encargos?.abiertos ?? []), encargo],
  };
  return encargo;
}
const dia = (partida: Partida, fecha: string, azar = fijo(0.999)): void => {
  partida.fecha = fecha;
  sistemaEncargos([{ ritmo: 'diario', fecha }], partida, azar);
};
const meses = (partida: Partida, cuantos: number, azar = fijo(0.999)): void => {
  for (let i = 0; i < cuantos; i++) {
    partida.fecha = sumarMeses(partida.fecha, 1);
    mesDeObras(partida, 'ESP', azar);
  }
};
/** Se gana, con la ayuda que se diga. */
function ganada(partida: Partida, apoyo: Apoyo = SIN_APOYO, mas: Partial<Encargo> = {}): ObraFuera {
  // (Sin nadie enfrente, se gana seguro.)
  const e = abierto(partida, { rivales: [], ...mas });
  expect(hacer(partida, { presenta: e.id, apoyo })).not.toBeNull();
  dia(partida, e.hasta);
  return suyos(partida).obras!.at(-1)!;
}
const problema = { que: 'coste', hasta: '2011-06-01', cuesta: 2e8, meses: 6 } as const;
const tipos = (partida: Partida): string[] =>
  (partida.paises.ESP!.historial ?? []).map((h) => h.tipo);

describe('quién sabe hacer cada cosa', () => {
  it('cada encargo tiene quien lo haga y quien lo pida, y son países del juego', () => {
    for (const tipo of TIPOS_ENCARGO) {
      const { saben, piden, vale } = FICHAS_ENCARGO[tipo];
      for (const pais of [...Object.keys(saben), ...piden])
        expect(base.paises[pais], `${tipo} ${pais}`).toBeDefined();
      for (const nota of Object.values(saben)) expect(nota).toBeLessThanOrEqual(10);
      expect(vale[0]!).toBeLessThan(vale[1]!);
    }
  });
  it('España sabe hacer trenes y desaladoras; Paraguay, todavía no', () => {
    expect(sePuedePresentar(base, 'ESP', 'tren')).toBe(true);
    expect(loQueSabe(base, 'ESP', 'desaladora')).toBeGreaterThan(80 / 10);
    expect(TIPOS_ENCARGO.some((tipo) => sePuedePresentar(base, 'PRY', tipo))).toBe(false);
    expect(loQueSabe(base, 'ESP', 'nuclear')).toBe(0);
  });
  it('si el sector mengua, se sabe hacer peor', () => {
    const partida = nueva();
    const antes = loQueSabe(partida, 'ESP', 'tren');
    esp(partida).economia.sectores.manufactura.valor *= 0.6;
    expect(loQueSabe(partida, 'ESP', 'tren')).toBeLessThan(antes);
  });
});

describe('presentarse', () => {
  it('cada ayuda sube la probabilidad, y todas cuestan', () => {
    const partida = nueva();
    const e = abierto(partida);
    const con = (apoyo: Partial<Apoyo>) =>
      preverEncargo(partida, 'ESP', e, { ...SIN_APOYO, ...apoyo });
    const nada = con({});
    expect(nada.gana).toBe(nada.sinAyuda);
    expect(con({ rebaja: 0.1 }).gana).toBeGreaterThan(nada.gana);
    expect(con({ rebaja: 0.1 }).rebaja).toBeGreaterThan(0);
    expect(con({ credito: 0.5 }).gana).toBeGreaterThan(nada.gana);
    expect(con({ credito: 0.5 }).presta).toBeCloseTo(2e9 * esp(partida).economia.nivelPrecios, -3);
    expect(con({ credito: 0.5 }).riesgo).toBeGreaterThan(0);
    expect(con({ tecnologia: true }).gana).toBeGreaterThan(nada.gana);
    expect(con({ delegacion: true }).delegacion).toBeGreaterThan(0);
    expect(con(TODA_LA_AYUDA).gana).toBeLessThan(0.99);
    const total = quienGanaria(partida, 'ESP', e).reduce((n, x) => n + x.gana, 0);
    expect(total).toBeCloseTo(1, 6);
  });
  it('cuenta llevarse bien y la fama', () => {
    const partida = nueva();
    const e = abierto(partida);
    const antes = preverEncargo(partida, 'ESP', e).gana;
    suyos(partida).fama = -0.5;
    expect(preverEncargo(partida, 'ESP', e).gana).toBeLessThan(antes);
    expect(puntosDe(partida, 'ESP', e).relacion).toBeCloseTo(
      0.14 * relacionEntre(partida, 'ESP', 'MAR'),
      5,
    );
  });
  it('se paga el viaje una sola vez, se puede cambiar y retirar', () => {
    const partida = nueva();
    const e = abierto(partida);
    const antes = esp(partida).tesoreria;
    hacer(partida, { presenta: 'g1', apoyo: { ...SIN_APOYO, delegacion: true } });
    const pagado = antes - esp(partida).tesoreria;
    expect(pagado).toBeGreaterThan(1e6);
    hacer(partida, { presenta: 'g1', apoyo: { rebaja: 0.05, credito: 0 } });
    expect(antes - esp(partida).tesoreria).toBe(pagado);
    expect(e.apoyo).toEqual({ rebaja: 0.05, credito: 0, delegacion: true });
    expect(hacer(partida, { retira: 'g1' })).toBe(e);
    expect(e.apoyo).toBeUndefined();
    expect(hacer(partida, { presenta: 'g1', apoyo: { rebaja: 0.5, credito: 0 } })).toBeNull();
    expect(hacer(partida, { presenta: 'otro', apoyo: SIN_APOYO })).toBeNull();
  });
  it('sin saber hacerlo o con un embargo, no se puede', () => {
    const partida = nueva();
    const nuclear = abierto(partida, { id: 'g2', tipo: 'nuclear' });
    expect(preverEncargo(partida, 'ESP', nuclear).no).toBe('imposible');
    const tren = abierto(partida);
    partida.sanciones = [
      ...(partida.sanciones ?? []),
      { id: 's', de: 'MAR', a: 'ESP', nivel: 3, desde: '2010-01-01' },
    ];
    expect(preverEncargo(partida, 'ESP', tren).no).toBe('embargo');
  });
});

describe('el día en que se decide', () => {
  it('si se gana, empieza la obra; si no, la hace otro', () => {
    const gana = nueva();
    const obra = ganada(gana);
    expect(obra).toMatchObject({
      tipo: 'tren',
      de: 'MAR',
      desde: '2010-08-15',
      acaba: '2014-08-15',
    });
    expect(tipos(gana)).toContain('encargoGana');
    expect(suyos(gana).abiertos ?? []).toHaveLength(0);

    const pierde = nueva();
    abierto(pierde);
    hacer(pierde, { presenta: 'g1', apoyo: SIN_APOYO });
    const [primero] = quienGanaria(pierde, 'ESP', suyos(pierde).abiertos![0]!);
    // (Con el dado a cero gana el primero.)
    expect(primero!.pais).not.toBe('ESP');
    dia(pierde, '2010-08-15', fijo(0));
    expect(tipos(pierde)).toContain('encargoPierde');
    const otro = pierde.paises[primero!.pais] as ConComercio;
    expect(otro.comercio.encargos!.obras).toHaveLength(1);
  });
  it('sin presentarse, no se dice nada y nunca se gana', () => {
    const partida = nueva();
    abierto(partida);
    dia(partida, '2010-08-15');
    expect(tipos(partida).filter((x) => x.startsWith('encargo'))).toHaveLength(0);
    expect(esp(partida).comercio.encargos?.obras).toBeUndefined();
  });
  it('una obra vende más a ese país y da trabajo a su sector; la rebaja la paga el Estado', () => {
    const partida = nueva();
    ganada(partida, { rebaja: 0.1, credito: 0 });
    expect(loQueVendenLasObras(esp(partida))).toEqual([
      { a: 'MAR', rama: 'maquinaria', vale: (0.7 * 4e9) / 4 },
    ]);
    mesDeContratos(partida);
    const { tratos, pedidos, cuesta } = esp(partida).comercio;
    expect(tratos!.MAR).toBeGreaterThan(0.05);
    expect(pedidos!.maquinaria).toBeGreaterThan(0.005);
    expect(cuesta).toBe(1e8);
  });
});

describe('la obra', () => {
  it('el Estado presta mientras dura y después le devuelven más', () => {
    const partida = nueva();
    const obra = ganada(partida, { rebaja: 0, credito: 0.5 });
    const empieza = esp(partida).tesoreria;
    meses(partida, 48);
    const prestado = empieza - esp(partida).tesoreria;
    expect(prestado).toBeGreaterThan(1.8e9);
    expect(obra.hecho).toBeDefined();
    expect(obra.debe).toBeGreaterThan(prestado);
    meses(partida, 98);
    expect(obra.debe).toBeUndefined();
    expect(esp(partida).tesoreria).toBeGreaterThan(empieza);
  });
  it('acabarla a tiempo da fama y buena relación, y mejora a la empresa', () => {
    const partida = nueva();
    const antes = relacionEntre(partida, 'ESP', 'MAR');
    const obra = ganada(partida);
    const { empresas } = partida.paises.ESP!;
    const quien = () => empresas!.lista.find((e) => e.id === obra.empresa)!;
    const solidez = quien().solidez;
    meses(partida, 48);
    expect(obra.hecho).toBeDefined();
    expect(suyos(partida).fama).toBeGreaterThan(0.15);
    expect(relacionEntre(partida, 'ESP', 'MAR')).toBeGreaterThan(antes);
    expect(quien().solidez).toBeGreaterThanOrEqual(Math.min(97, solidez));
    expect(tipos(partida)).toContain('encargoAcaba');
    // Después se cobra unos años por mantenerla, y se deja de contar.
    expect(loQueVendenLasObras(esp(partida))[0]!.vale).toBeCloseTo(8e7, 0);
    meses(partida, 97);
    expect(suyos(partida).obras).toBeUndefined();
  });
  it('un problema se paga, lo asume la empresa o se negocia, y cada salida tiene su precio', () => {
    const con = (): [Partida, ObraFuera] => {
      const partida = nueva();
      const obra = ganada(partida);
      obra.problema = { ...problema };
      return [partida, obra];
    };
    const [a, obraA] = con();
    const tesoro = esp(a).tesoreria;
    hacer(a, { obra: 'g1', salida: 'pagar' });
    expect(esp(a).tesoreria).toBeLessThan(tesoro - 1.9e8);
    expect(obraA).toMatchObject({ acaba: '2014-08-15' });
    expect(obraA.problema).toBeUndefined();

    const [b, obraB] = con();
    const estado = b.paises.ESP!;
    if (!conEmpresas(estado)) throw new Error('sin empresas');
    const empresa = estado.empresas.lista.find((e) => e.id === obraB.empresa)!;
    const solidez = empresa.solidez;
    hacer(b, { obra: 'g1', salida: 'empresa' });
    expect(empresa.solidez).toBeLessThan(solidez);
    expect(obraB).toMatchObject({ retraso: 3, acaba: '2014-11-15' });
    expect(suyos(b).fama).toBeLessThan(0);

    const [c, obraC] = con();
    const p = preverSalida(c, 'ESP', obraC, 'negociar')!;
    expect(p.probabilidad).toBeGreaterThan(0.05);
    hacer(c, { obra: 'g1', salida: 'negociar' }, fijo(0));
    expect(obraC.retraso).toBeUndefined();

    const [d, obraD] = con();
    hacer(d, { obra: 'g1', salida: 'negociar' }, fijo(0.99));
    expect(obraD.retraso).toBe(6);
    expect(suyos(d).fama).toBeCloseTo(p.siFalla!.fama, 3);
  });
  it('si no se decide nada a tiempo, sale peor que pagarlo', () => {
    const partida = nueva();
    const obra = ganada(partida);
    obra.problema = { ...problema };
    dia(partida, '2011-06-01');
    expect(obra.problema).toBeUndefined();
    expect(obra.retraso).toBe(6);
    expect(suyos(partida).fama).toBeLessThan(0);
    expect(tipos(partida)).toContain('encargoSalida');
  });
  it('cuanto peor se sabe hacer, más problemas surgen', () => {
    const partida = nueva();
    const e = abierto(partida);
    const antes = preverEncargo(partida, 'ESP', e).problemas;
    esp(partida).economia.sectores.manufactura.valor *= 0.5;
    expect(preverEncargo(partida, 'ESP', e).problemas).toBeGreaterThan(antes);
    // Y con mala suerte, surge uno al mes siguiente.
    const obra = ganada(partida, SIN_APOYO, { id: 'g9' });
    meses(partida, 1, fijo(0));
    expect(obra.problema).toBeDefined();
    expect(tipos(partida)).toContain('encargoProblema');
  });
  it('dejarla a medias cuesta dinero, fama, relación e imagen', () => {
    const partida = nueva();
    const obra = ganada(partida, { rebaja: 0, credito: 0.85 });
    meses(partida, 12);
    const relacion = relacionEntre(partida, 'ESP', 'MAR');
    const { multa, pierde } = preverDejar(partida, 'ESP', obra);
    expect(multa).toBeGreaterThan(3e8);
    expect(pierde).toBeGreaterThan(3e8);
    const tesoro = esp(partida).tesoreria;
    const imagen = partida.paises.ESP!.imagen!.hechos?.length ?? 0;
    expect(hacer(partida, { deja: 'g1' })).not.toBeNull();
    expect(esp(partida).tesoreria).toBeLessThan(tesoro);
    expect(suyos(partida).fama).toBeLessThan(-0.4);
    expect(suyos(partida).obras).toBeUndefined();
    expect(relacionEntre(partida, 'ESP', 'MAR')).toBeLessThan(relacion);
    expect(partida.paises.ESP!.imagen!.hechos!.length).toBeGreaterThan(imagen);
  });
  it('un embargo la para, y quien va mal de dinero puede dejar de pagar', () => {
    const partida = nueva();
    ganada(partida, { rebaja: 0, credito: 0.5 });
    meses(partida, 6);
    meses(partida, 1, fijo(0));
    expect(tipos(partida)).toContain('encargoImpago');
    partida.sanciones = [
      ...(partida.sanciones ?? []),
      { id: 's', de: 'ESP', a: 'MAR', nivel: 3, desde: partida.fecha },
    ];
    meses(partida, 1);
    expect(suyos(partida).obras).toBeUndefined();
    expect(tipos(partida)).toContain('encargoDeja');
  });
  it('enseñar cómo se hace crea un rival', () => {
    const partida = nueva();
    ganada(partida, { rebaja: 0, credito: 0, tecnologia: true });
    expect(sePuedePresentar(partida, 'MAR', 'tren')).toBe(false);
    meses(partida, 48);
    expect(sePuedePresentar(partida, 'MAR', 'tren')).toBe(true);
    expect(loQueSabe(partida, 'MAR', 'tren')).toBeLessThan(loQueSabe(partida, 'ESP', 'tren'));
  });
});

describe('los que se abren', () => {
  it('solo de lo que se sabe hacer, a países que lo pueden pagar, y pocos a la vez', () => {
    const partida = nueva();
    const azar = crearAzar(5);
    for (let i = 0; i < 30; i++) nuevoEncargo(partida, 'ESP', azar);
    const { abiertos } = suyos(partida);
    expect(abiertos!.length).toBe(3);
    for (const e of abiertos!) {
      expect(sePuedePresentar(partida, 'ESP', e.tipo)).toBe(true);
      expect(e.vale).toBeLessThanOrEqual(0.0601 * partida.paises[e.de]!.economia!.pib);
      expect(e.rivales.length).toBeGreaterThan(0);
      expect(e.rivales.map((r) => r.pais)).not.toContain('ESP');
      expect(e.rivales.map((r) => r.pais)).not.toContain(e.de);
      expect(e.hasta > partida.fecha).toBe(true);
    }
    expect(nuevoEncargo(crear('PRY'), 'PRY', azar)).toBeNull();
  });
  it('salen algunos de la época, si se juega con ellos', () => {
    const partida = nueva();
    dia(partida, '2010-03-08', crearAzar(2));
    expect(suyos(partida).abiertos![0]).toMatchObject({ tipo: 'tren', de: 'SAU', vale: 9.4e9 });
    const sin = nueva();
    sin.opciones.eventosHistoricos = false;
    dia(sin, '2010-03-08', crearAzar(2));
    expect(esp(sin).comercio.encargos).toBeUndefined();
  });
  it('están en la agenda y en lo que conviene mirar', () => {
    const partida = nueva();
    ganada(partida);
    suyos(partida).obras![0]!.problema = { ...problema };
    abierto(partida, { id: 'g5', hasta: '2011-01-10' });
    const clases = fechasSenaladas(partida).map((f) => f.clase);
    expect(clases).toEqual(expect.arrayContaining(['encargo', 'problemaObra', 'finObra']));
    const consejos = consejosDeComercio(partida, 'ESP').map((x) => x.que);
    expect(consejos).toEqual(expect.arrayContaining(['obra', 'encargo']));
  });
  it('se guardan con la partida', () => {
    const partida = nueva();
    ganada(partida);
    const vuelta = deTexto(aTexto(archivoDe(partida, '0.60.2', new Date('2026-12-27')))).partida;
    expect((vuelta.paises.ESP as ConComercio).comercio.encargos).toEqual(suyos(partida));
  });
});

describe('Comercio › Encargos', () => {
  afterEach(() => {
    cerrarVentanas();
    document.body.replaceChildren();
  });
  const abrir = (partida: Partida) => {
    const decidir = vi.fn(({ accion }: { accion: AccionEncargos }) => hacer(partida, accion));
    const { elemento } = vistaEncargos({ partida, decidir } as unknown as Parameters<
      typeof vistaEncargos
    >[0]);
    document.body.append(elemento);
    const pulsar = (foco: string) =>
      elemento.querySelector<HTMLButtonElement>(`[data-foco="${foco}"]`)!.click();
    const limpio = () =>
      expect(elemento.textContent).not.toMatch(/juego\.|\{\w+\}|undefined|NaN|\bPIB\b/);
    return { elemento, decidir, pulsar, limpio };
  };
  it('sin encargos, dice lo que saben hacer las empresas', () => {
    const { elemento, limpio } = abrir(nueva());
    limpio();
    expect(elemento.querySelectorAll('.encargos__saben li')).toHaveLength(TIPOS_ENCARGO.length);
    expect(elemento.querySelector('[data-tipo="nuclear"]')!.hasAttribute('data-puede')).toBe(false);
  });
  it('se prepara la oferta, se ve lo que cambia y se envía', () => {
    const partida = nueva();
    abierto(partida);
    abierto(partida, { id: 'g2', tipo: 'metro', de: 'PER' });
    mirarEncargo(partida, 'g1');
    const { elemento, decidir, pulsar, limpio } = abrir(partida);
    limpio();
    const propia = () =>
      elemento.querySelector('.encargos__rivales [data-propio] strong')!.textContent;
    const antes = propia();
    pulsar('encargo-credito-85');
    pulsar('encargo-tecnologia');
    expect(propia()).not.toBe(antes);
    expect(elemento.textContent).toContain('Riesgo de no cobrar');
    limpio();
    pulsar('encargo-presentar');
    expect(decidir).toHaveBeenCalledWith({
      tipo: 'encargos',
      accion: { presenta: 'g1', apoyo: { rebaja: 0, credito: 0.85, tecnologia: true } },
    });
    expect(elemento.textContent).toContain('La oferta está enviada');
    expect(
      elemento.querySelector<HTMLButtonElement>('[data-foco="encargo-presentar"]')!.disabled,
    ).toBe(true);
    pulsar('encargo-retirar');
    expect(suyos(partida).abiertos![0]!.apoyo).toBeUndefined();
    pulsar('encargo-g2');
    expect(elemento.querySelector('.encargos__cabecera strong')!.textContent).toBe('Metro');
    limpio();
  });
  it('un problema va delante, con lo que pasa en cada salida, y se puede dejar la obra', async () => {
    const partida = nueva();
    ganada(partida, { rebaja: 0, credito: 0.5 });
    meses(partida, 3);
    suyos(partida).obras![0]!.problema = { ...problema };
    const { elemento, pulsar, limpio } = abrir(partida);
    limpio();
    expect(elemento.querySelector('section')!.dataset.parte).toBe('obras');
    expect(elemento.querySelectorAll('.encargos__salida')).toHaveLength(3);
    pulsar('salida-pagar');
    expect(suyos(partida).obras![0]!.problema).toBeUndefined();
    limpio();
    pulsar('dejar-g1');
    const boton = await vi.waitFor(() => {
      const b = [...document.querySelectorAll('button')].find(
        (x) => x.textContent === 'Dejar la obra' && !elemento.contains(x),
      );
      expect(b).toBeDefined();
      return b!;
    });
    boton.click();
    await vi.waitFor(() => expect(suyos(partida).obras).toBeUndefined());
    limpio();
  });
  it('las noticias se leen enteras', () => {
    const partida = nueva();
    const azar = fijo(0);
    abierto(partida);
    hacer(partida, { presenta: 'g1', apoyo: SIN_APOYO });
    dia(partida, '2010-08-15', azar);
    ganada(
      partida,
      { rebaja: 0, credito: 0.5, tecnologia: true },
      { id: 'g3', hasta: '2010-09-01' },
    );
    meses(partida, 1, azar);
    for (const salida of ['negociar', 'empresa', 'pagar'] as const) {
      const obra = suyos(partida).obras![0]!;
      obra.problema = { ...problema };
      hacer(partida, { obra: obra.id, salida }, fijo(0.99));
    }
    meses(partida, 60);
    ganada(partida, SIN_APOYO, { id: 'g4', hasta: '2016-01-01' });
    hacer(partida, { deja: 'g4' });
    nuevoEncargo(partida, 'ESP', crearAzar(4));
    const suyas = partida.paises.ESP!.historial!.filter((h) => h.tipo.startsWith('encargo'));
    expect(new Set(suyas.map((h) => h.tipo)).size).toBe(8);
    for (const hecho of suyas) {
      const texto = `${titularDe(hecho)} ${detalleDe(hecho)}`;
      expect(texto, hecho.tipo).not.toMatch(/juego\.|\{\w+\}|undefined|NaN/);
    }
  });
});
