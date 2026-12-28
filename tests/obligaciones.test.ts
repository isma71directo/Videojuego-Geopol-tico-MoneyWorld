// @vitest-environment happy-dom
/** Lo que da y lo que pide cada organización: la defensa común y los préstamos (Fase 62, tarea f62-t2). */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { Acontecimiento, PaisConDatos } from '../src/sim/acontecimientos';
import { ofertasDeAyuda } from '../src/sim/acreedores';
import { gruposDe, yaAliados } from '../src/sim/alianzas';
import { crearAzar, type Azar } from '../src/sim/azar';
import {
  DESTINOS_CREDITO,
  mesDelBancoMundial,
  pedirCredito,
  preverCredito,
  type TamanoCredito,
} from '../src/sim/banco-mundial';
import banco from '../src/sim/config/banco-mundial.json';
import defensa from '../src/sim/config/defensa-comun.json';
import { cambiarOrg, miembrosCadaDia } from '../src/sim/decidir-miembros';
import {
  decidirOrganizaciones,
  loQueCuestaLaMision,
  propuestasCadaMes,
} from '../src/sim/decidir-propuestas';
import { aportaDe, mesDeLaDefensa, preverPromesa, protegeA } from '../src/sim/defensa-comun';
import { presionariaEnUnAno, quienesPresionarian } from '../src/sim/decidir-tension';
import { pibNominal } from '../src/sim/economia';
import { sumarMeses } from '../src/sim/efectos';
import { fechasSenaladas } from '../src/sim/fechas-senaladas';
import { archivoDe, aTexto, deTexto } from '../src/sim/guardado';
import { nivelDeAntes, soldadosDeLaMision } from '../src/sim/mision-2010';
import { obligacionesDe } from '../src/sim/obligaciones';
import { ORGS, type Org } from '../src/sim/organizaciones';
import { seDefienden } from '../src/sim/pactos-paises';
import { crearPartida, type Partida } from '../src/sim/partida';
import { PARTIDAS } from '../src/sim/presupuesto';
import { partesDeLaRelacion, relacionEntre } from '../src/sim/relaciones';
import { cerrarVentanas } from '../src/ui/componentes/ventana';
import type { OpcionesDiplomacia } from '../src/ui/diplomacia-vista';
import { entradasDe } from '../src/ui/entradas-agenda';
import { detalleDe, titularDe } from '../src/ui/hechos-vista';
import { mirarOrg } from '../src/ui/nombres-organizaciones';
import { vistaObligaciones } from '../src/ui/obligaciones-vista';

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
const de = (partida: Partida, id: string): PaisConDatos => partida.paises[id] as PaisConDatos;
const SUELTO = /\{|juego\.|PIB|undefined|NaN/;
const contado = (hecho: Acontecimiento | undefined): string =>
  hecho ? `${titularDe(hecho)} ${detalleDe(hecho)}` : 'undefined';
const ultimo = (partida: Partida, tipo: string): Acontecimiento | undefined =>
  de(partida, partida.jugador.paisId).historial?.findLast((h) => h.tipo === tipo);
const sale = (partida: Partida, org: Org, id: string): void => {
  cambiarOrg(partida, org, { van: { [id]: partida.fecha } });
  miembrosCadaDia(partida, partida.fecha);
};
/** Multiplica el gasto en defensa. */
const defiende = (partida: Partida, id: string, veces: number): void => {
  const { ministerios } = de(partida, id).presupuesto;
  for (const x of PARTIDAS) ministerios.defensa[x] *= veces;
};

describe('las alianzas siguen a los miembros', () => {
  it('quien sale de la OTAN deja de ser aliado, y la relación baja', () => {
    const partida = nueva();
    const [antes, enRusia] = [
      partesDeLaRelacion(partida, 'ESP', 'USA').find((x) => x.motivo === 'alianzas')!.puntos,
      relacionEntre(partida, 'DEU', 'FRA'),
    ];
    expect(yaAliados(partida, 'ESP', 'USA')).toBe(true);
    sale(partida, 'otan', 'ESP');
    expect(yaAliados(partida, 'ESP', 'USA')).toBe(false);
    expect(seDefienden(partida, 'ESP', 'USA')).toBe(false);
    expect(gruposDe(partida, 'ESP')).not.toContain('OTAN');
    const hoy = partesDeLaRelacion(partida, 'ESP', 'USA').find((x) => x.motivo === 'alianzas');
    expect(hoy?.puntos ?? 0).toBeLessThan(antes);
    expect(relacionEntre(partida, 'DEU', 'FRA')).toBe(enRusia);
  });
});

describe('la defensa común', () => {
  it('protege más a quien más cumple', () => {
    const partida = nueva();
    const poco = protegeA(partida, 'otan', 'ESP');
    expect(aportaDe(partida, 'otan', 'ESP').cumple).toBeLessThan(1);
    defiende(partida, 'ESP', 2);
    expect(protegeA(partida, 'otan', 'ESP')).toBeGreaterThan(poco);
    expect(protegeA(partida, 'otan', 'RUS')).toBe(0);
    // (Con protección, otro país se atreve menos.)
    const usa = nueva('USA');
    const [rival] = quienesPresionarian(usa, 'USA');
    const dentro = presionariaEnUnAno(usa, rival!, 'USA');
    sale(usa, 'otan', 'USA');
    expect(presionariaEnUnAno(usa, rival!, 'USA')).toBeGreaterThan(dentro);
  });
  it('sin llegar al mínimo, cada junio empeora la relación con los aliados; cumpliendo, mejora', () => {
    const [mal, bien] = [nueva(), nueva()];
    defiende(mal, 'ESP', 0.5);
    defiende(bien, 'ESP', 2);
    const antes = relacionEntre(mal, 'ESP', 'USA');
    for (const x of [mal, bien]) {
      x.fecha = '2010-06-01';
      mesDeLaDefensa(x);
    }
    expect(relacionEntre(mal, 'ESP', 'USA')).toBeLessThan(antes);
    expect(relacionEntre(bien, 'ESP', 'USA')).toBeGreaterThan(antes);
    expect(contado(ultimo(mal, 'defensaComun'))).toMatch(/más gasto en defensa/);
    expect(ultimo(bien, 'defensaComun')).toBeUndefined();
  });
  it.each([
    ['cumplir la promesa', 2, 'cumple'],
    ['no cumplirla', 1, 'falla'],
  ] as const)('prometer y %s', (_, veces, paso) => {
    const partida = nueva();
    const hecho = decidirOrganizaciones(partida, 'ESP', { promete: 'otan' }, fijo(0.5));
    expect(contado(hecho as Acontecimiento)).not.toMatch(SUELTO);
    expect(preverPromesa(partida, 'ESP', 'otan').no).toBe('ya');
    expect(decidirOrganizaciones(partida, 'ESP', { promete: 'otan' }, fijo(0.5))).toBe(false);
    expect(fechasSenaladas(partida).some((x) => x.clase === 'promesaDefensa')).toBe(true);
    expect(JSON.stringify(entradasDe(partida))).not.toMatch(/juego\./);
    defiende(partida, 'ESP', veces);
    const protege = protegeA(partida, 'otan', 'ESP');
    partida.fecha = sumarMeses(partida.fecha, defensa.promete.meses);
    mesDeLaDefensa(partida);
    expect(ultimo(partida, 'defensaComun')?.diplomacia?.defensa?.paso).toBe(paso);
    expect(contado(ultimo(partida, 'defensaComun'))).not.toMatch(SUELTO);
    if (paso === 'cumple') return;
    expect(protegeA(partida, 'otan', 'ESP')).toBeCloseTo(protege / 2, 5);
    expect(preverPromesa(partida, 'ESP', 'otan').no).toBe('noSeFian');
  });
});

describe('la misión de la OTAN de 2010', () => {
  const mision = (partida: Partida) => partida.misionesPaz!.find((m) => m.tenia !== undefined)!;
  it('cada país tiene allí sus soldados, y no cambia las cuentas mientras no se toque', () => {
    const partida = nueva();
    const m = mision(partida);
    expect(soldadosDeLaMision(m)[nivelDeAntes(m)]).toBe(1500);
    const caja = de(partida, 'ESP').tesoreria;
    propuestasCadaMes(partida, fijo(0.99));
    expect(de(partida, 'ESP').tesoreria).toBe(caja);
    expect(mision(nueva('MEX')).soldados).toBe(0);
  });
  it('retirarlos ahorra y gusta dentro, pero molesta a los aliados y se cumple menos', () => {
    const partida = nueva();
    const m = mision(partida);
    const [caja, relacion, cumple] = [
      de(partida, 'ESP').tesoreria,
      relacionEntre(partida, 'ESP', 'USA'),
      aportaDe(partida, 'otan', 'ESP').cumple,
    ];
    const cuesta = loQueCuestaLaMision(partida, m, 'ESP');
    expect(
      decidirOrganizaciones(partida, 'ESP', { soldados: { mision: m.id, nivel: 0 } }, fijo(0.5)),
    ).toBe(true);
    propuestasCadaMes(partida, fijo(0.99));
    expect(de(partida, 'ESP').tesoreria - caja).toBeCloseTo(cuesta, -2);
    expect(relacionEntre(partida, 'ESP', 'USA')).toBeLessThan(relacion);
    expect(aportaDe(partida, 'otan', 'ESP').cumple).toBeLessThan(cumple);
  });
});

describe('el FMI y el Banco Mundial', () => {
  it('el FMI solo presta a sus miembros', () => {
    const partida = nueva();
    const { fecha } = partida;
    const fmi = (socio: boolean): boolean =>
      ofertasDeAyuda('ESP', partida.paises, fecha, socio).some((x) => x.fuente === 'fmi');
    expect([fmi(true), fmi(false)]).toEqual([true, false]);
  });
  it('un país con poca renta pide un préstamo: llega poco a poco, hay que devolverlo y se nota', () => {
    const [con, sin] = [nueva('IND'), nueva('IND')];
    const pide = { para: 'obras', cuanto: 2 as TamanoCredito } as const;
    const p = preverCredito(con, 'IND', pide)!;
    expect(p.no).toBeNull();
    expect(p.tipo).toBeLessThan(p.mercado);
    const deuda = de(con, 'IND').presupuesto.deuda;
    const hecho = decidirOrganizaciones(con, 'IND', { credito: pide }, fijo(0)) as Acontecimiento;
    expect(contado(hecho)).not.toMatch(SUELTO);
    expect(preverCredito(con, 'IND', pide)!.no).toBe('espera');
    for (let i = 0; i < banco.entrega; i++) {
      con.fecha = sin.fecha = sumarMeses(con.fecha, 1);
      mesDelBancoMundial(con, fijo(0.99));
      mesDelBancoMundial(sin, fijo(0.99));
    }
    expect(de(con, 'IND').presupuesto.deuda - deuda).toBeCloseTo(p.importe, -4);
    expect(de(con, 'IND').tesoreria).toBeCloseTo(de(sin, 'IND').tesoreria, -4);
    const crece = pibNominal(de(con, 'IND').economia) / pibNominal(de(sin, 'IND').economia) - 1;
    expect(crece / p.produccion).toBeGreaterThan(0.85);
    expect(crece / p.produccion).toBeLessThan(1.15);
    expect(contado(ultimo(con, 'creditoMundial'))).toMatch(/acaba lo que pagó/);
  });
  it('lo pueden negar, y a un país rico no se le presta', () => {
    const partida = nueva('IND');
    const no = pedirCredito(partida, 'IND', { para: 'salud', cuanto: 0 }, fijo(0.999));
    expect(contado(no as Acontecimiento)).toMatch(/no presta/);
    expect(de(partida, 'IND').bancoMundial!.creditos).toEqual([]);
    expect(preverCredito(nueva(), 'ESP', { para: 'obras', cuanto: 0 })!.no).toBe('rico');
    expect(DESTINOS_CREDITO).toHaveLength(4);
  });
  it('se guarda y se carga', () => {
    const partida = nueva('IND');
    pedirCredito(partida, 'IND', { para: 'campo', cuanto: 1 }, fijo(0));
    const { partida: leida } = deTexto(aTexto(archivoDe(partida, '0.63.0', new Date())));
    expect(leida.paises.IND!.bancoMundial).toEqual(partida.paises.IND!.bancoMundial);
    expect(leida.misionesPaz).toEqual(partida.misionesPaz);
  });
});

describe('la pestaña «Obligaciones»', () => {
  afterEach(cerrarVentanas);
  const abrir = (partida: Partida, org: Org) => {
    const decidir = vi.fn((accion: Parameters<OpcionesDiplomacia['decidir']>[0]) => {
      if (accion.tipo === 'organizaciones')
        decidirOrganizaciones(partida, partida.jugador.paisId, accion.accion, fijo(0));
    });
    mirarOrg(partida, org);
    const { elemento } = vistaObligaciones({ partida, decidir } as unknown as OpcionesDiplomacia);
    document.body.replaceChildren(elemento);
    const partes = [...elemento.querySelectorAll<HTMLElement>('[data-parte]')];
    return { elemento, decidir, partes: partes.map((x) => x.dataset.parte) };
  };
  it('cada organización dice lo que da y lo que pide, dentro y fuera', () => {
    for (const pais of ['ESP', 'SAU', 'BRA', 'RUS', 'KEN']) {
      const partida = nueva(pais);
      for (const org of ORGS) {
        const { da, pide } = obligacionesDe(partida, org, pais);
        expect(da.length, org).toBeGreaterThan(0);
        const { elemento } = abrir(partida, org);
        expect(elemento.textContent, org).not.toMatch(SUELTO);
        expect(elemento.querySelectorAll('[data-que]')).toHaveLength(da.length + pide.length);
      }
    }
  });
  it('se promete el gasto en defensa', () => {
    const partida = nueva();
    const { elemento, partes } = abrir(partida, 'otan');
    expect(partes).toEqual(['puntos', 'defensa']);
    elemento.querySelector<HTMLButtonElement>('[data-foco="promete-defensa"]')!.click();
    expect(de(partida, 'ESP').defensaComun?.promete?.org).toBe('otan');
    expect(elemento.textContent).toMatch(/esperan que se llegue/);
    expect(elemento.textContent).not.toMatch(SUELTO);
  });
  it('se pide un préstamo y se ve lo que queda', () => {
    const partida = nueva('IND');
    const { elemento } = abrir(partida, 'bancoMundial');
    const pulsar = (foco: string): void =>
      elemento.querySelector<HTMLButtonElement>(`[data-foco="${foco}"]`)!.click();
    pulsar('credito-escuelas');
    pulsar('credito-1');
    expect(elemento.textContent).toMatch(/baja el paro/);
    pulsar('pedir-credito');
    expect(de(partida, 'IND').bancoMundial!.creditos).toMatchObject([{ para: 'escuelas' }]);
    expect(elemento.textContent).toMatch(/Faltan 36 meses/);
    expect(elemento.textContent).not.toMatch(SUELTO);
    expect(abrir(nueva(), 'bancoMundial').elemento.textContent).toMatch(/demasiado por habitante/);
  });
});
