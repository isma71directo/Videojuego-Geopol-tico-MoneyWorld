// @vitest-environment happy-dom
/** Los fondos de la Unión Europea y su límite de gasto (Fase 62, tarea f62-t1). */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { Acontecimiento, PaisConDatos } from '../src/sim/acontecimientos';
import { crearAzar, type Azar } from '../src/sim/azar';
import config from '../src/sim/config/fondos-union.json';
import { cambiarOrg, miembrosCadaDia } from '../src/sim/decidir-miembros';
import { decidirOrganizaciones } from '../src/sim/decidir-propuestas';
import { pibNominal, produccion } from '../src/sim/economia';
import { sumarMeses } from '../src/sim/efectos';
import { fechasSenaladas } from '../src/sim/fechas-senaladas';
import {
  cuentasDe,
  mesDeLosFondos,
  preverFondos,
  preverMalUso,
  preverTrato,
  PROGRAMAS_UE,
  proximoReparto,
  repartoEntrePaises,
  REPARTO_2010,
  riesgoDeMalUso,
  siEntrara,
  type FondosUe,
} from '../src/sim/fondos-union';
import { archivoDe, aTexto, deTexto } from '../src/sim/guardado';
import {
  excesoDe,
  LIMITE_GASTO,
  mejoraDe,
  mesDelLimite,
  preverMasTiempo,
} from '../src/sim/limite-gasto';
import { miembrosDe } from '../src/sim/organizaciones';
import { crearPartida, ponerElMundo, type Partida } from '../src/sim/partida';
import { INGRESOS, totalGastos, totalIngresos } from '../src/sim/presupuesto';
import { relacionEntre } from '../src/sim/relaciones';
import { cerrarVentanas } from '../src/ui/componentes/ventana';
import type { OpcionesDiplomacia } from '../src/ui/diplomacia-vista';
import { entradasDe } from '../src/ui/entradas-agenda';
import { detalleDe, titularDe } from '../src/ui/hechos-vista';
import { mirarOrg } from '../src/ui/nombres-organizaciones';
import { vistaObligaciones } from '../src/ui/obligaciones-vista';
import { vistaPertenencia } from '../src/ui/pertenencia-vista';

const leer = <T>(cual: string): T =>
  JSON.parse(readFileSync(`public/data/${cual}.json`, 'utf8')) as T;
const { paises } = leer<ConjuntoPaises>('paises-2010');
const gobiernos = leer<{ paises: Parameters<typeof crearPartida>[2] }>('gobiernos-2010').paises;
const hechas = new Map<string, Partida>();
const nueva = (paisId = 'ESP'): Partida => {
  if (!hechas.has(paisId))
    hechas.set(
      paisId,
      crearPartida(
        { paisId, dificultad: 'normal', eventosHistoricos: false, semilla: 62 },
        paises,
        gobiernos,
      ),
    );
  return structuredClone(hechas.get(paisId)!);
};
const fijo = (n: number): Azar => Object.assign(crearAzar(1), { siguiente: () => n });
const de = (partida: Partida, id: string): PaisConDatos & { fondos: FondosUe } =>
  partida.paises[id] as PaisConDatos & { fondos: FondosUe };
const SUELTO = /\{|juego\.|PIB|undefined|NaN/;
const contado = (hecho: Acontecimiento | undefined): string =>
  hecho ? `${titularDe(hecho)} ${detalleDe(hecho)}` : 'undefined';
const ultimo = (partida: Partida, tipo: string): Acontecimiento | undefined =>
  de(partida, partida.jugador.paisId).historial?.findLast((h) => h.tipo === tipo);
/** Pasan los meses (sin que se descubra nada mal usado, si no se pide). */
const pasan = (partida: Partida, meses: number, azar = fijo(0.999)): void => {
  for (let i = 0; i < meses; i++) {
    partida.fecha = sumarMeses(partida.fecha, 1);
    mesDeLosFondos(partida, azar);
    mesDelLimite(partida, azar);
  }
};
/** Deja el gasto un tanto por uno por encima de lo que se ingresa. */
const conExceso = (partida: Partida, id: string, exceso: number): void => {
  const { presupuesto } = de(partida, id);
  const veces = totalGastos(presupuesto) / ((1 + exceso) * totalIngresos(presupuesto));
  for (const x of INGRESOS) presupuesto.ingresos[x] *= veces;
};
const pide = (partida: Partida, reparto: Partial<FondosUe['reparto']>, propia: 0 | 1 | 2 = 1) => ({
  fondos: {
    reparto: { ...de(partida, partida.jugador.paisId).fondos.reparto, ...reparto },
    propia,
  },
});

describe('las cuentas de los fondos', () => {
  it('en 2010 no cambian nada: ya estaban en las cuentas del país', () => {
    const partida = nueva();
    const estado = de(partida, 'ESP');
    const [caja, produce] = [estado.tesoreria, pibNominal(estado.economia)];
    pasan(partida, 6);
    expect(estado.tesoreria).toBeCloseTo(caja, -3);
    expect(pibNominal(estado.economia)).toBeCloseTo(produce, -3);
    expect(de(partida, 'USA').fondos).toBeUndefined();
  });
  it('los países con menos renta reciben más de lo que pagan, y no se reparte más de lo que hay', () => {
    const partida = nueva();
    expect(cuentasDe(partida, 'DEU').neto).toBeLessThan(0);
    expect(cuentasDe(partida, 'POL').neto).toBeGreaterThan(0);
    for (const fecha of ['2010-01-01', '2014-01-01', '2021-01-01', '2028-01-01']) {
      const reparto = repartoEntrePaises(partida, fecha);
      const suma = (f: (id: string) => number): number =>
        miembrosDe(partida, 'ue').reduce(
          (n, id) => n + f(id) * pibNominal(de(partida, id).economia),
          0,
        );
      const paga = suma(() => config.aporta);
      const recibe = suma((id) => reparto[id]! * config.propia.usa[1]!);
      expect(recibe / paga).toBeGreaterThan(0.9);
      expect(recibe / paga).toBeLessThan(1.05);
    }
  });
  it('quien mejora recibe menos en el reparto siguiente', () => {
    const partida = nueva('POL');
    const antes = repartoEntrePaises(partida, '2021-01-01').POL!;
    de(partida, 'POL').economia.pib *= 1.5;
    expect(repartoEntrePaises(partida, '2021-01-01').POL!).toBeLessThan(antes);
  });
});

describe('en qué se gastan', () => {
  it('con más dinero propio se usan más fondos: cuesta, y con los años la economía crece más', () => {
    const [con, sin] = [nueva('POL'), nueva('POL')];
    const p = preverFondos(con, 'POL', pide(con, {}, 2).fondos);
    expect(p.despues.recibe).toBeGreaterThan(p.antes.recibe);
    expect(p.cuesta).toBeGreaterThan(0);
    expect(p.efectos.produccion).toBeGreaterThan(0);
    expect(decidirOrganizaciones(con, 'POL', pide(con, {}, 2), fijo(0.5))).toBe(true);
    pasan(con, 60);
    pasan(sin, 60);
    expect(de(con, 'POL').tesoreria).toBeLessThan(de(sin, 'POL').tesoreria);
    expect(pibNominal(de(con, 'POL').economia)).toBeGreaterThan(
      1.004 * pibNominal(de(sin, 'POL').economia),
    );
  });
  it('con menos dinero propio se pierden fondos y la economía lo nota (si se hace mal, empeora)', () => {
    const [con, sin] = [nueva('POL'), nueva('POL')];
    decidirOrganizaciones(con, 'POL', pide(con, {}, 0), fijo(0.5));
    pasan(con, 48);
    pasan(sin, 48);
    expect(pibNominal(de(con, 'POL').economia)).toBeLessThan(pibNominal(de(sin, 'POL').economia));
    expect(de(con, 'POL').economia.paro).toBeGreaterThan(de(sin, 'POL').economia.paro);
  });
  it('quitar al campo para dárselo a las obras baja la agricultura y se puede deshacer', () => {
    const [con, sin] = [nueva('POL'), nueva('POL')];
    const agro = (p: Partida): number => produccion(de(p, 'POL').economia.sectores.agricultura);
    const obras = { campo: 15, obras: 50 };
    expect(preverFondos(con, 'POL', pide(con, obras).fondos).popularidad).toBeLessThan(0);
    decidirOrganizaciones(con, 'POL', pide(con, obras), fijo(0.5));
    // (Una vez al año.)
    expect(decidirOrganizaciones(con, 'POL', pide(con, REPARTO_2010), fijo(0.5))).toBe(false);
    pasan(con, 24);
    pasan(sin, 24);
    expect(agro(con)).toBeLessThan(0.97 * agro(sin));
    decidirOrganizaciones(con, 'POL', pide(con, REPARTO_2010), fijo(0.5));
    pasan(con, 240);
    pasan(sin, 240);
    for (const x of PROGRAMAS_UE)
      expect(de(con, 'POL').fondos.va[x]).toBeCloseTo(de(sin, 'POL').fondos.va[x], 3);
    expect(agro(con) / agro(sin)).toBeCloseTo(1, 2);
  });
  it('no se acepta un reparto que no sume 100 o que se salga de los límites', () => {
    const partida = nueva();
    for (const mal of [{ campo: 50 }, { campo: 0, obras: 65 }, { campo: 44, obras: 21 }])
      expect(decidirOrganizaciones(partida, 'ESP', pide(partida, mal), fijo(0.5))).toBe(false);
    expect(decidirOrganizaciones(partida, 'ESP', pide(partida, {}), fijo(0.5))).toBe(false);
  });
});

describe('el dinero mal usado', () => {
  const conMalUso = (): Partida => {
    const partida = nueva();
    pasan(partida, 1, fijo(0));
    return partida;
  };
  it('se retiene una parte y se avisa, con su día en la agenda', () => {
    const partida = conMalUso();
    const { fondos } = de(partida, 'ESP');
    expect(fondos.mal!.dinero).toBeGreaterThan(0);
    expect(cuentasDe(partida, 'ESP').recibe).toBeLessThan(cuentasDe(nueva(), 'ESP').recibe);
    expect(contado(ultimo(partida, 'fondosUnion'))).not.toMatch(SUELTO);
    expect(fechasSenaladas(partida).some((x) => x.clase === 'malUsoUnion')).toBe(true);
    expect(JSON.stringify(entradasDe(partida))).not.toMatch(/juego\./);
  });
  it.each([
    ['devuelve', 0.5, 'devuelve'],
    ['recurre', 0, 'gana'],
    ['recurre', 0.99, 'pierde'],
  ] as const)('%s con %d: %s', (malUso, n, paso) => {
    const partida = conMalUso();
    const p = preverMalUso(partida, 'ESP')!;
    const caja = de(partida, 'ESP').tesoreria;
    const hecho = decidirOrganizaciones(partida, 'ESP', { malUso }, fijo(n)) as Acontecimiento;
    expect(hecho.diplomacia?.fondos?.paso).toBe(paso);
    expect(contado(hecho)).not.toMatch(SUELTO);
    expect(caja - de(partida, 'ESP').tesoreria).toBeCloseTo(
      { devuelve: p.devuelve, gana: 0, pierde: p.recurre }[paso],
      -2,
    );
    expect(de(partida, 'ESP').fondos.retiene).toBeUndefined();
  });
  it('si no se responde, los fondos quedan retenidos un año', () => {
    const partida = conMalUso();
    pasan(partida, 3);
    expect(ultimo(partida, 'fondosUnion')?.diplomacia?.fondos?.paso).toBe('nada');
    expect(de(partida, 'ESP').fondos.retiene?.parte).toBe(config.mal.retiene);
    pasan(partida, 13);
    expect(de(partida, 'ESP').fondos.retiene).toBeUndefined();
  });
  it('mover más dinero y tener más corrupción lo hacen más probable', () => {
    const estado = de(nueva(), 'ESP');
    expect(riesgoDeMalUso(estado, 2)).toBeGreaterThan(riesgoDeMalUso(estado, 0));
  });
});

describe('el reparto siguiente', () => {
  it('se negocia el año antes: si sale bien, los que más pagan se molestan', () => {
    const partida = nueva();
    expect(preverTrato(partida, 'ESP', 'recibe')!.no).toBe('pronto');
    expect(decidirOrganizaciones(partida, 'ESP', { trato: 'recibe' }, fijo(0))).toBe(false);
    partida.fecha = '2013-03-01';
    expect(proximoReparto(partida.fecha)).toBe('2014-01-01');
    const antes = relacionEntre(partida, 'ESP', 'DEU');
    const hecho = decidirOrganizaciones(partida, 'ESP', { trato: 'recibe' }, fijo(0));
    expect(contado(hecho as Acontecimiento)).not.toMatch(SUELTO);
    expect(relacionEntre(partida, 'ESP', 'DEU')).toBeLessThan(antes);
    expect(decidirOrganizaciones(partida, 'ESP', { trato: 'aporta' }, fijo(0))).toBe(false);
    const sin = structuredClone(partida);
    delete de(sin, 'ESP').fondos.trato;
    partida.fecha = sin.fecha = '2014-02-01';
    expect(cuentasDe(partida, 'ESP').recibe / cuentasDe(sin, 'ESP').recibe).toBeCloseTo(
      1 + config.trato.recibe,
      5,
    );
  });
});

describe('el límite de gasto', () => {
  it('quien se pasa un año entero recibe un plazo, y si no mejora paga una multa', () => {
    const partida = nueva('EST');
    conExceso(partida, 'EST', 0.4);
    expect(excesoDe(de(partida, 'EST'))).toBeCloseTo(0.4, 5);
    pasan(partida, 13);
    const { gasto } = de(partida, 'EST').fondos;
    expect(gasto?.hasta).toBeDefined();
    expect(contado(ultimo(partida, 'gastoUnion'))).toMatch(/40 % más/);
    expect(fechasSenaladas(partida).some((x) => x.clase === 'gastoUnion')).toBe(true);
    const caja = de(partida, 'EST').tesoreria;
    partida.fecha = gasto!.hasta!;
    pasan(partida, 1);
    expect(ultimo(partida, 'gastoUnion')?.diplomacia?.gasto?.paso).toBe('multa');
    expect(contado(ultimo(partida, 'gastoUnion'))).not.toMatch(SUELTO);
    expect(de(partida, 'EST').tesoreria).toBeLessThan(caja);
    expect(de(partida, 'EST').fondos.retiene?.parte).toBeGreaterThan(0);
  });
  it('quien mejora bastante evita la multa, y quien cumple medio año sale de la lista', () => {
    const partida = nueva('ESP');
    pasan(partida, 1);
    const { fondos } = de(partida, 'ESP');
    expect(fondos.gasto?.hasta).toBe('2013-12-31');
    fondos.gasto = { ...fondos.gasto, de: 0.6 };
    conExceso(partida, 'ESP', 0.2);
    expect(mejoraDe(0.2, 0.6)).toBeGreaterThan(0.6);
    partida.fecha = '2013-12-15';
    pasan(partida, 1);
    expect(ultimo(partida, 'gastoUnion')?.diplomacia?.gasto?.paso).toBe('perdona');
    conExceso(partida, 'ESP', LIMITE_GASTO / 2);
    pasan(partida, 7);
    expect(ultimo(partida, 'gastoUnion')?.diplomacia?.gasto?.paso).toBe('cumple');
    expect(de(partida, 'ESP').fondos.gasto?.hasta).toBeUndefined();
  });
  it('se puede pedir otro año cuando se acerca el final, una vez por plazo', () => {
    const partida = nueva('ESP');
    pasan(partida, 1);
    expect(preverMasTiempo(partida, 'ESP')!.no).toBe('pronto');
    partida.fecha = '2013-06-01';
    const no = structuredClone(partida);
    expect(preverMasTiempo(partida, 'ESP')!.no).toBeNull();
    expect(
      contado(decidirOrganizaciones(no, 'ESP', { masTiempo: true }, fijo(0.99)) as Acontecimiento),
    ).toMatch(/no da más tiempo/);
    expect(preverMasTiempo(no, 'ESP')!.no).toBe('negado');
    decidirOrganizaciones(partida, 'ESP', { masTiempo: true }, fijo(0));
    expect(de(partida, 'ESP').fondos.gasto).toMatchObject({ hasta: '2014-12-31', veces: 1 });
  });
});

describe('al entrar y al salir', () => {
  it('quien entra empieza a pagar y a recibir; quien sale deja de hacerlo', () => {
    const partida = nueva('HRV');
    expect(siEntrara(partida, 'HRV').recibe).toBeGreaterThan(siEntrara(partida, 'HRV').aporta);
    cambiarOrg(partida, 'ue', { vienen: { HRV: partida.fecha } });
    miembrosCadaDia(partida, partida.fecha);
    const caja = de(partida, 'HRV').tesoreria;
    pasan(partida, 12);
    const c = cuentasDe(partida, 'HRV');
    expect(c.neto).toBeGreaterThan(0);
    expect(de(partida, 'HRV').tesoreria).toBeLessThan(caja);
    expect(de(partida, 'HRV').fondos.va.obras).toBeGreaterThan(0);
    cambiarOrg(partida, 'ue', { van: { HRV: partida.fecha } });
    miembrosCadaDia(partida, partida.fecha);
    expect(cuentasDe(partida, 'HRV').recibe).toBe(0);
    pasan(partida, 900);
    expect(partida.paises.HRV!.fondos).toBeUndefined();
  });
  it('se guarda y se carga, y una partida anterior se completa', () => {
    const partida = nueva();
    decidirOrganizaciones(partida, 'ESP', pide(partida, {}, 2), fijo(0.5));
    const vuelta = deTexto(aTexto(archivoDe(partida, '0.63.0', new Date())));
    expect(de(vuelta.partida, 'ESP').fondos).toEqual(de(partida, 'ESP').fondos);
    for (const x of Object.values(partida.paises)) delete x.fondos;
    const anterior = deTexto(aTexto(archivoDe(partida, '0.63.0', new Date()))).partida;
    ponerElMundo(anterior);
    expect(de(anterior, 'ESP').fondos.propia).toBe(1);
  });
});

describe('la pestaña «Obligaciones»', () => {
  afterEach(cerrarVentanas);
  const abrir = (partida: Partida, vista = vistaObligaciones) => {
    const decidir = vi.fn((accion: Parameters<OpcionesDiplomacia['decidir']>[0]) => {
      if (accion.tipo === 'organizaciones')
        decidirOrganizaciones(partida, partida.jugador.paisId, accion.accion, fijo(0.5));
    });
    mirarOrg(partida, 'ue');
    const { elemento } = vista({
      partida,
      decidir,
    } as unknown as OpcionesDiplomacia);
    document.body.replaceChildren(elemento);
    return { elemento, decidir };
  };
  const pulsar = (e: Element, foco: string): void =>
    e.querySelector<HTMLButtonElement>(`[data-foco="${foco}"]`)!.click();
  it('se ven las cuentas y se prepara y se aplica un reparto', () => {
    const partida = nueva();
    pasan(partida, 1);
    const { elemento, decidir } = abrir(partida);
    expect(
      [...elemento.querySelectorAll('[data-parte]')].map((x) => x.getAttribute('data-parte')),
    ).toEqual(['puntos', 'cuentas', 'reparto', 'limite', 'trato']);
    expect(elemento.textContent).not.toMatch(SUELTO);
    pulsar(elemento, 'campo-1');
    expect(elemento.textContent).toMatch(/Falta por repartir un 5 %/);
    expect(
      elemento.querySelector<HTMLButtonElement>('[data-foco="aplicar-fondos"]')!.disabled,
    ).toBe(true);
    pulsar(elemento, 'obras1');
    expect(elemento.textContent).toMatch(/Agricultura/);
    pulsar(elemento, 'aplicar-fondos');
    expect(decidir).toHaveBeenCalledOnce();
    expect(de(partida, 'ESP').fondos.reparto).toMatchObject({ campo: 40, obras: 25 });
    expect(elemento.textContent).toMatch(/se podrá volver a cambiar/);
    expect(elemento.textContent).not.toMatch(SUELTO);
  });
  it('con dinero mal usado, se ven las salidas; y fuera de la Unión, que no obliga', () => {
    const partida = nueva();
    pasan(partida, 1, fijo(0));
    const { elemento } = abrir(partida);
    expect(elemento.querySelectorAll('[data-parte="mal"] .tiendas__salida')).toHaveLength(2);
    pulsar(elemento, 'mal-devuelve');
    expect(elemento.querySelector('[data-parte="mal"]')).toBeNull();
    const { elemento: fuera } = abrir(nueva('USA'));
    expect(fuera.textContent).toMatch(/no pertenece/);
  });
  it('en «Entrar y salir» se ve lo que cambian el comercio y los fondos', () => {
    const { elemento } = abrir(nueva('HRV'), vistaPertenencia);
    expect(elemento.textContent).toMatch(/Fondos europeos al año/);
    expect(elemento.textContent).not.toMatch(SUELTO);
    const { elemento: dentro } = abrir(nueva(), vistaPertenencia);
    expect(dentro.textContent).toMatch(/Ventas al exterior/);
    expect(dentro.textContent).not.toMatch(SUELTO);
  });
});
