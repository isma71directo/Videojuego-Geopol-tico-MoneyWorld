// @vitest-environment happy-dom
/** Las organizaciones internacionales (Fase 61, tarea f61-t1): sus miembros de 2010, quién las dirige, sus reuniones y sus cuotas. */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar } from '../src/sim/azar';
import relaciones from '../src/sim/config/relaciones-2010.json';
import { loQuePagaEnCuotas, sistemaOrganizaciones } from '../src/sim/decidir-organizaciones';
import { presentar } from '../src/sim/decidir-propuestas';
import {
  consejoDe,
  cuotaDe,
  enElConsejo,
  esMiembro,
  FICHAS_ORG,
  FIJOS,
  miembrosDe,
  ORGS,
  orgsDe,
  proximaReunionDe,
  quienDirige,
  reunionesDe,
  suspendido,
  votantesDe,
  type Org,
} from '../src/sim/organizaciones';
import { crearPartida, type Partida } from '../src/sim/partida';
import { cerrarVentanas } from '../src/ui/componentes/ventana';
import { desplegableDe, lineasDe, quitarDesplegables } from '../src/ui/desplegables';
import { ponerDesplegables } from '../src/ui/desplegables-partida';
import { mirarOrg } from '../src/ui/nombres-organizaciones';
import { orgsDeLaFicha, vistaMiembros, vistaOrganizacion } from '../src/ui/organizaciones-vista';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
const crear = (paisId = 'ESP'): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: false, semilla: 61 },
    conjunto.paises,
    gobiernos,
  );
const base = crear();
afterEach(() => cerrarVentanas());

describe('los miembros de 2010', () => {
  it('son los que eran', () => {
    const cuantos = Object.fromEntries(ORGS.map((org) => [org, FICHAS_ORG[org].miembros.length]));
    // (En la OMC, 153 con la propia Unión Europea; en el G20, 19 países y la Unión.)
    expect(cuantos).toEqual({
      ...{ onu: 192, ue: 27, otan: 28, otsc: 7, unionAfricana: 53, asean: 10, mercosur: 4 },
      ...{ oea: 35, ligaArabe: 22, opep: 12, ocs: 6, g8: 8, g20: 19, bric: 4 },
      ...{ fmi: 187, bancoMundial: 187, omc: 152 },
    });
    for (const org of ORGS)
      for (const id of FICHAS_ORG[org].miembros) expect(conjunto.paises[id], id).toBeDefined();
  });
  it('coinciden con las alianzas de las relaciones', () => {
    const grupos = relaciones.grupos as unknown as Record<string, [number, string]>;
    for (const [org, grupo] of [
      ...[['otan', 'OTAN'] as const, ['ue', 'UE'] as const, ['otsc', 'OTSC'] as const],
      ...[
        ['asean', 'ASEAN'] as const,
        ['ocs', 'OCS'] as const,
        ['ligaArabe', 'ligaArabe'] as const,
      ],
    ])
      expect(grupos[grupo]![1].split(' ').sort(), org).toEqual(FICHAS_ORG[org].miembros);
  });
  it('están los que faltaban en cada una', () => {
    const fuera = (org: Org, ids: string): void => {
      for (const id of ids.split(' ')) expect(esMiembro(base, org, id), `${org} ${id}`).toBe(false);
    };
    fuera('onu', 'VAT XKX TWN PSE GRL');
    fuera('fmi', 'CUB PRK CHI');
    fuera('omc', 'RUS IRN DZA');
    fuera('unionAfricana', 'MAR');
    expect(suspendido(base, 'oea', 'HND')).toBe(true);
    expect(votantesDe(base, 'oea')).toHaveLength(33);
    expect(orgsDe(base, 'ESP')).toEqual(['onu', 'ue', 'otan', 'fmi', 'bancoMundial', 'omc']);
  });
  it('el Consejo de Seguridad: cinco fijos y diez elegidos', () => {
    expect(consejoDe(base)).toHaveLength(15);
    expect(consejoDe(base).slice(0, 5)).toEqual([...FIJOS]);
    for (const id of ['BRA', 'TUR', 'LBN', 'JPN']) expect(enElConsejo(base, id)).toBe(true);
    expect(enElConsejo(base, 'ESP')).toBe(false);
    expect(new Set(consejoDe(base)).size).toBe(15);
  });
});

describe('las reuniones, quién dirige y las cuotas', () => {
  it('cada una se reúne al menos una vez al año; las de fecha propia sustituyen a las demás', () => {
    for (const org of ORGS)
      for (const ano of [2010, 2011, 2024]) {
        const suyas = reunionesDe(org, ano);
        expect(suyas.length, `${org} ${ano}`).toBeGreaterThan(0);
        expect(suyas.length).toBeLessThan(6);
      }
    expect(reunionesDe('g20', 2010)).toEqual(['2010-06-26', '2010-11-11']);
    expect(proximaReunionDe('otan', '2010-06-01')).toBe('2010-11-19');
    expect(proximaReunionDe('onu', '2010-12-10', 20)).toBe('2011-03-21');
  });
  it('donde se turnan, le toca al siguiente; en las demás, se elige a uno de sus miembros', () => {
    const partida = structuredClone(base);
    const azar = crearAzar(3);
    partida.fecha = '2010-07-01';
    sistemaOrganizaciones([{ ritmo: 'diario', fecha: partida.fecha }], partida, azar);
    expect(quienDirige(partida, 'mercosur')).toEqual({ pais: 'BRA', hasta: '2010-12-30' });
    expect(partida.organizaciones).not.toHaveProperty('onu');
    for (const fecha of ['2012-01-01', '2015-06-01', '2020-01-02']) {
      partida.fecha = fecha;
      for (let i = 0; i < 20; i++)
        sistemaOrganizaciones([{ ritmo: 'diario', fecha }], partida, azar);
      for (const org of ORGS) {
        const { pais, hasta } = quienDirige(partida, org);
        expect(miembrosDe(partida, org), org).toContain(pais);
        expect(hasta >= fecha, `${org} ${hasta}`).toBe(true);
      }
    }
  });
  it('cada mes se pagan las cuotas: más, los países más ricos', () => {
    const partida = structuredClone(base);
    const antes = partida.paises.ESP!.tesoreria;
    const debe = loQuePagaEnCuotas(partida, 'ESP');
    sistemaOrganizaciones([{ ritmo: 'mensual', fecha: '2010-02-01' }], partida, crearAzar(1));
    expect(antes - partida.paises.ESP!.tesoreria).toBeCloseTo(debe, 0);
    expect(debe).toBeGreaterThan(5e6);
    expect(debe).toBeLessThan(40e6);
    expect(cuotaDe(partida, 'onu', 'USA')).toBeGreaterThan(8 * cuotaDe(partida, 'onu', 'ESP'));
    expect(cuotaDe(partida, 'opep', 'ESP')).toBe(0);
  });
});

describe('la pantalla', () => {
  const ver = (partida: Partida, vista = vistaOrganizacion): HTMLElement => {
    const { elemento } = vista({
      partida,
      decidir: () => undefined,
    } as unknown as Parameters<typeof vistaOrganizacion>[0]);
    document.body.replaceChildren(elemento);
    return elemento;
  };
  it('en la lista están las del país y, recogidas, las demás; al escoger una se ve lo suyo', () => {
    const partida = structuredClone(base);
    ponerDesplegables(partida);
    const d = desplegableDe('organizaciones')!;
    const [suyas, demas] = d.grupos();
    expect(suyas!.lineas.map((x) => x.nombre)).toEqual([
      ...['ONU', 'UE', 'OTAN', 'FMI', 'Banco Mundial', 'OMC'],
    ]);
    expect(demas).toMatchObject({ cerrado: true });
    expect(demas!.lineas).toHaveLength(11);
    expect(ver(partida).querySelectorAll('[data-parte="consejo"] li')).toHaveLength(15);
    d.elegir('otan');
    expect(d.elegida()).toBe('otan');
    expect(ver(partida, vistaMiembros).querySelectorAll('[data-parte="miembros"] li')).toHaveLength(
      28,
    );
    expect(ver(partida).querySelector('[data-parte="consejo"]')).toBeNull();
    quitarDesplegables();
  });
  it('se marca la que espera el voto del país', () => {
    const partida = structuredClone(base);
    presentar(partida, 'DEU', { org: 'ue', tipo: 'acuerdo', acuerdo: 'paraisos' });
    ponerDesplegables(partida);
    const avisan = () =>
      lineasDe(desplegableDe('organizaciones')!)
        .filter((x) => x.avisa)
        .map((x) => x.id);
    expect(avisan()).toEqual(['ue']);
    partida.propuestasOrg = partida.propuestasOrg!.map((p) => ({ ...p, voto: 'no' }));
    expect(avisan()).toEqual([]);
    quitarDesplegables();
  });
  it('todas tienen sus textos', () => {
    for (const org of ORGS) {
      mirarOrg(base, org);
      for (const vista of [vistaOrganizacion, vistaMiembros])
        expect(ver(base, vista).textContent, org).not.toMatch(/\{|juego\.|PIB|undefined/);
    }
  });
  it('en la ficha de un país salen las suyas, sin las de casi todos', () => {
    const [fila] = orgsDeLaFicha(base, 'FRA', () => undefined);
    expect([...fila!.querySelectorAll('button')].map((x) => x.textContent)).toEqual([
      ...['UE', 'OTAN', 'G8', 'G20'],
    ]);
    expect(orgsDeLaFicha(base, 'VAT', () => undefined)).toEqual([]);
  });
});
