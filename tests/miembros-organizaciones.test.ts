// @vitest-environment happy-dom
/** Entrar y salir de las organizaciones internacionales (Fase 61, tarea f61-t3). */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { Acontecimiento, PaisConDatos } from '../src/sim/acontecimientos';
import { crearAzar, type Azar } from '../src/sim/azar';
import { avisarDeLaSalida, miembrosCadaDia, quedarse } from '../src/sim/decidir-miembros';
import { sistemaOrganizaciones } from '../src/sim/decidir-organizaciones';
import {
  decidirOrganizaciones,
  presentar,
  preverPropuestaOrg,
  propuestasCadaDia,
  puedeVotar,
  votar,
} from '../src/sim/decidir-propuestas';
import { sumarMeses } from '../src/sim/efectos';
import { fechasSenaladas } from '../src/sim/fechas-senaladas';
import { archivoDe, aTexto, deTexto } from '../src/sim/guardado';
import {
  cuandoEntra,
  cuandoSale,
  cumpleParaEntrar,
  mesesParaEntrar,
  preverSalida,
  requisitosDe,
} from '../src/sim/miembros-organizaciones';
import {
  esMiembro,
  FICHAS_ORG,
  miembrosDe,
  ORGS,
  quienDirige,
  suspendido,
} from '../src/sim/organizaciones';
import { crearPartida, type Partida } from '../src/sim/partida';
import { relacionEntre } from '../src/sim/relaciones';
import { loQueHaHecho, razonesDelVoto, type PropuestaOrg } from '../src/sim/votos-organizaciones';
import { cerrarVentanas } from '../src/ui/componentes/ventana';
import type { OpcionesDiplomacia } from '../src/ui/diplomacia-vista';
import { entradasDe } from '../src/ui/entradas-agenda';
import { detalleDe, titularDe } from '../src/ui/hechos-vista';
import { mirarOrg } from '../src/ui/nombres-organizaciones';
import { vistaPertenencia } from '../src/ui/pertenencia-vista';
import { prepararPropuesta, vistaVotaciones } from '../src/ui/votaciones-vista';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
const hechas = new Map<string, Partida>();
const nueva = (paisId = 'ESP', eventosHistoricos = false): Partida => {
  const id = `${paisId}${eventosHistoricos}`;
  if (!hechas.has(id))
    hechas.set(
      id,
      crearPartida(
        { paisId, dificultad: 'normal', eventosHistoricos, semilla: 61 },
        conjunto.paises,
        gobiernos,
      ),
    );
  return structuredClone(hechas.get(id)!);
};
const fijo = (n: number): Azar => Object.assign(crearAzar(1), { siguiente: () => n });
const pais = (partida: Partida, id: string): PaisConDatos => partida.paises[id] as PaisConDatos;
const SUELTO = /\{|juego\.|PIB|undefined|NaN/;
/** Se vota algo con todos a favor (o en contra). */
function pasa(partida: Partida, de: string, q: Parameters<typeof presentar>[2], si = true): void {
  presentar(partida, de, q, partida.fecha);
  const p = partida.propuestasOrg!.find((x) => x.tipo === q.tipo && x.a === q.a)!;
  const otros = Object.fromEntries(Object.keys(partida.paises).map((id) => [id, si ? 999 : -999]));
  const con: PropuestaOrg = { ...p, otros };
  partida.propuestasOrg = partida.propuestasOrg!.map((x) => (x === p ? con : x));
  votar(partida, con, fijo(0.5));
}
const contado = (hecho: Acontecimiento | undefined): string =>
  hecho ? `${titularDe(hecho)} ${detalleDe(hecho)}` : 'undefined';
const ultimo = (partida: Partida, tipo: string): Acontecimiento | undefined =>
  pais(partida, partida.jugador.paisId).historial?.findLast((h) => h.tipo === tipo);

describe('entrar en una organización', () => {
  it('la entrada en la Unión Europea comprueba los requisitos y requiere unanimidad', () => {
    const partida = nueva('HRV');
    const q = { org: 'ue', tipo: 'entra', a: 'HRV' } as const;
    expect(FICHAS_ORG.ue.propone.entra).toBe('unanimidad');
    expect(preverPropuestaOrg(partida, 'HRV', q).no).toBeNull();
    // (Con muchas protestas o en otra parte del mundo, no se puede ni pedir.)
    pais(partida, 'HRV').economia.paro = 45;
    expect(
      requisitosDe(partida, 'ue', 'HRV')
        .filter((x) => !x.cumple)
        .map((x) => x.que),
    ).toEqual(['calma']);
    expect(cumpleParaEntrar(nueva('MAR'), 'ue', 'MAR')).toBe(false);
    expect(preverPropuestaOrg(nueva('MAR'), 'MAR', { org: 'ue', tipo: 'entra', a: 'MAR' }).no).toBe(
      'requisitos',
    );
  });

  it('un solo voto en contra la para, y si se aprueba tarda meses en valer', () => {
    const partida = nueva('HRV');
    const q = { org: 'ue', tipo: 'entra', a: 'HRV' } as const;
    presentar(partida, 'HRV', q, partida.fecha);
    const p = partida.propuestasOrg![0]!;
    const todos = Object.fromEntries(miembrosDe(partida, 'ue').map((id) => [id, 999]));
    const conUno = structuredClone(partida);
    votar(conUno, { ...p, otros: { ...todos, SVN: -999 } }, fijo(0.5));
    expect(cuandoEntra(conUno, 'ue', 'HRV')).toBeNull();
    votar(partida, { ...p, otros: todos }, fijo(0.5));
    const dia = cuandoEntra(partida, 'ue', 'HRV')!;
    expect(dia).toBe(sumarMeses(partida.fecha, mesesParaEntrar('ue')));
    expect(esMiembro(partida, 'ue', 'HRV')).toBe(false);
    expect(fechasSenaladas(partida).some((x) => x.clase === 'miembroOrg')).toBe(true);
    miembrosCadaDia(partida, dia);
    expect(esMiembro(partida, 'ue', 'HRV')).toBe(true);
    expect(cuandoEntra(partida, 'ue', 'HRV')).toBeNull();
    expect(contado(ultimo(partida, 'miembroOrg'))).not.toMatch(SUELTO);
  });

  it('si el día de la entrada ya no se cumplen los requisitos, se retrasa', () => {
    const partida = nueva('HRV');
    pasa(partida, 'HRV', { org: 'ue', tipo: 'entra', a: 'HRV' });
    const dia = cuandoEntra(partida, 'ue', 'HRV')!;
    // (El Estado gasta mucho más de lo que ingresa.)
    const ingresos = pais(partida, 'HRV').presupuesto.ingresos as Record<string, number>;
    for (const k of Object.keys(ingresos)) ingresos[k]! /= 2;
    expect(cumpleParaEntrar(partida, 'ue', 'HRV')).toBe(false);
    miembrosCadaDia(partida, dia);
    expect(esMiembro(partida, 'ue', 'HRV')).toBe(false);
    expect(cuandoEntra(partida, 'ue', 'HRV')! > dia).toBe(true);
    expect(contado(ultimo(partida, 'miembroOrg'))).toMatch(/retrasa/);
  });

  it('los pobres y los que tienen pocas libertades convencen menos', () => {
    const partida = nueva();
    const de = (a: string) =>
      razonesDelVoto(
        partida,
        { id: 'x', org: 'g8', tipo: 'entra', de: a, a, fecha: partida.fecha },
        'FRA',
      );
    const suma = (a: string): number => de(a).reduce((n, x) => n + x.puntos, 0);
    expect(suma('CHN')).toBeLessThan(suma('ESP'));
    expect(de('CHN').some((x) => x.motivo === 'pocasLibertades' && x.puntos < 0)).toBe(true);
  });
});

describe('salir de una organización', () => {
  it('se avisa, se puede dar marcha atrás, y las dos cosas se notan', () => {
    const partida = nueva();
    const antes = relacionEntre(partida, 'ESP', 'FRA');
    const popularidad = pais(partida, 'ESP').popularidad;
    const x = preverSalida(partida, 'otan', 'ESP');
    expect(x.popularidad).toBeLessThan(0);
    expect(x.imagen).toBeLessThan(0);
    const hecho = avisarDeLaSalida(partida, 'ESP', 'otan') as Acontecimiento;
    expect(contado(hecho)).toMatch(/OTAN/);
    expect(esMiembro(partida, 'otan', 'ESP')).toBe(true);
    expect(cuandoSale(partida, 'otan', 'ESP')).toBe(x.fecha);
    expect(relacionEntre(partida, 'ESP', 'FRA')).toBeLessThan(antes);
    expect(pais(partida, 'ESP').popularidad).toBeLessThanOrEqual(popularidad);
    // (No se puede avisar dos veces.)
    expect(avisarDeLaSalida(partida, 'ESP', 'otan')).toBe(false);
    expect(contado(quedarse(partida, 'ESP', 'otan') as Acontecimiento)).not.toMatch(SUELTO);
    expect(cuandoSale(partida, 'otan', 'ESP')).toBeNull();
    expect(quedarse(partida, 'ESP', 'otan')).toBe(false);
  });

  it('al llegar el día se deja de ser miembro, y se pierden el voto y los cargos', () => {
    const partida = nueva('CHL');
    expect(quienDirige(partida, 'oea').pais).toBe('CHL');
    decidirOrganizaciones(partida, 'CHL', { sale: 'oea' }, crearAzar(1));
    const dia = cuandoSale(partida, 'oea', 'CHL')!;
    presentar(partida, 'CHL', { org: 'oea', tipo: 'condena', a: 'CUB' }, sumarMeses(dia, 1));
    partida.fecha = dia;
    miembrosCadaDia(partida, dia);
    expect(esMiembro(partida, 'oea', 'CHL')).toBe(false);
    expect(partida.propuestasOrg ?? []).toHaveLength(0);
    expect(quienDirige(partida, 'oea').hasta < dia).toBe(true);
    expect(contado(ultimo(partida, 'miembroOrg'))).toMatch(/deja la OEA/);
    // (Y se puede volver a pedir.)
    expect(
      preverPropuestaOrg(partida, 'CHL', { org: 'oea', tipo: 'entra', a: 'CHL' }).votos.length,
    ).toBeGreaterThan(20);
  });

  it('no se sale de donde no se está ni de lo que no existe', () => {
    const partida = nueva();
    const antes = JSON.stringify(partida);
    for (const sale of ['opep', 'x', '', undefined] as never[]) {
      expect(decidirOrganizaciones(partida, 'ESP', { sale }, crearAzar(1))).toBeFalsy();
      expect(decidirOrganizaciones(partida, 'ESP', { seQueda: sale }, crearAzar(1))).toBeFalsy();
    }
    expect(JSON.stringify(partida)).toBe(antes);
  });
});

describe('suspender, volver y expulsar', () => {
  it('un suspendido no vota ni propone hasta que se vote su vuelta', () => {
    const partida = nueva();
    pasa(partida, 'FRA', { org: 'ue', tipo: 'suspende', a: 'ESP' });
    expect(suspendido(partida, 'ue', 'ESP')).toBe(true);
    expect(esMiembro(partida, 'ue', 'ESP')).toBe(true);
    const q = { org: 'ue', tipo: 'acuerdo', acuerdo: 'banca' } as const;
    expect(preverPropuestaOrg(partida, 'ESP', q).no).toBe('suspendido');
    presentar(partida, 'FRA', q, sumarMeses(partida.fecha, 1));
    expect(puedeVotar(partida, partida.propuestasOrg![0]!)).toBe(false);
    // (Sí puede pedir que se la quiten.)
    expect(
      preverPropuestaOrg(partida, 'ESP', { org: 'ue', tipo: 'readmite', a: 'ESP' }).no,
    ).toBeNull();
    pasa(partida, 'ESP', { org: 'ue', tipo: 'readmite', a: 'ESP' });
    expect(suspendido(partida, 'ue', 'ESP')).toBe(false);
  });

  it('expulsar saca de la organización y daña la imagen y la popularidad', () => {
    const partida = nueva('VEN');
    const antes = structuredClone(pais(partida, 'VEN'));
    pasa(partida, 'USA', { org: 'oea', tipo: 'expulsa', a: 'VEN' });
    expect(esMiembro(partida, 'oea', 'VEN')).toBe(false);
    expect(pais(partida, 'VEN').popularidad).toBeLessThan(antes.popularidad);
    expect(JSON.stringify(pais(partida, 'VEN').imagen)).not.toBe(JSON.stringify(antes.imagen));
  });

  it('sacar más petróleo del pactado se ve, y solo en la OPEP', () => {
    const partida = nueva('SAU');
    partida.opep = { ritmo: -1, desde: partida.fecha, trampa: ['IRN'] };
    const deTrampa = (org?: 'opep' | 'onu') =>
      loQueHaHecho(partida, 'IRN', 'SAU', org).some((x) => x.motivo === 'trampa');
    expect(deTrampa('opep')).toBe(true);
    expect(deTrampa('onu')).toBe(false);
  });
});

describe('los demás países', () => {
  it('con los sucesos históricos, la Unión Africana suspende a Níger en febrero de 2010', () => {
    const partida = nueva('ESP', true);
    const azar = crearAzar(5);
    for (let dia = 1; dia <= 18 && !partida.propuestasOrg?.some((p) => p.a === 'NER'); dia++) {
      partida.fecha = `2010-02-${String(dia).padStart(2, '0')}`;
      propuestasCadaDia(partida, partida.fecha, azar);
    }
    const suya = partida.propuestasOrg?.find((p) => p.a === 'NER' && p.tipo === 'suspende');
    expect(suya?.org).toBe('unionAfricana');
    votar(partida, suya!, azar);
    expect(suspendido(partida, 'unionAfricana', 'NER')).toBe(true);
  });

  it('en unos años alguno entra, y nadie está dos veces', () => {
    const partida = nueva('ESP', true);
    const azar = crearAzar(7);
    const antes = Object.fromEntries(ORGS.map((org) => [org, miembrosDe(partida, org).length]));
    for (let dia = partida.fecha; dia < '2013-12-31';) {
      dia = new Date(Date.parse(dia) + 86_400_000).toISOString().slice(0, 10);
      partida.fecha = dia;
      sistemaOrganizaciones(
        [
          { ritmo: 'diario', fecha: dia },
          ...(dia.endsWith('-01') ? [{ ritmo: 'mensual' as const, fecha: dia }] : []),
        ],
        partida,
        azar,
      );
    }
    expect(ORGS.some((org) => miembrosDe(partida, org).length > antes[org]!)).toBe(true);
    for (const org of ORGS) {
      const hoy = miembrosDe(partida, org);
      expect(new Set(hoy).size, org).toBe(hoy.length);
      expect(hoy.every((id) => esMiembro(partida, org, id))).toBe(true);
      expect(esMiembro(partida, org, quienDirige(partida, org).pais), org).toBe(true);
    }
    // (Uzbekistán deja la OTSC en 2012.)
    expect(esMiembro(partida, 'otsc', 'UZB')).toBe(false);
    const { partida: leida } = deTexto(aTexto(archivoDe(partida, '0.62.0', new Date())));
    expect(leida.organizaciones).toEqual(partida.organizaciones);
  });
});

describe('Organizaciones › Entrar y salir', () => {
  afterEach(() => cerrarVentanas());
  const abrir = (partida: Partida, vista = vistaPertenencia) => {
    const decidir = vi.fn(({ accion }: { accion: Parameters<typeof decidirOrganizaciones>[2] }) =>
      decidirOrganizaciones(partida, partida.jugador.paisId, accion, crearAzar(3)),
    );
    const { elemento } = vista({ partida, decidir } as unknown as OpcionesDiplomacia);
    document.body.replaceChildren(elemento);
    const parte = (que: string) => elemento.querySelector<HTMLElement>(`[data-parte="${que}"]`);
    const foco = (id: string) => elemento.querySelector<HTMLButtonElement>(`[data-foco="${id}"]`)!;
    return { elemento, decidir, parte, foco };
  };

  it('desde fuera se ven los requisitos y se pide la entrada', () => {
    const partida = nueva('HRV');
    mirarOrg(partida, 'ue');
    const { parte, foco } = abrir(partida);
    const requisitos = [...parte('entrar')!.querySelectorAll<HTMLElement>('[data-cumple]')];
    expect(requisitos.length).toBeGreaterThan(5);
    expect(requisitos.every((x) => x.dataset.cumple === 'true')).toBe(true);
    foco('pedir-entra').click();
    expect(partida.propuestasOrg).toMatchObject([{ org: 'ue', tipo: 'entra', de: 'HRV' }]);
    expect(parte('entrar')!.querySelector('[data-ir="organizaciones/votaciones"]')).toBeTruthy();
    // (Y donde no se cumplen, se dice qué falta y no se puede pedir.)
    mirarOrg(partida, 'opep');
    const otra = abrir(partida);
    expect(otra.foco('pedir-entra').disabled).toBe(true);
    expect(otra.parte('entrar')!.querySelector('[data-cumple="false"]')).toBeTruthy();
  });

  it('desde dentro se avisa de la salida y se da marcha atrás', () => {
    const partida = nueva();
    mirarOrg(partida, 'otan');
    const { parte, foco } = abrir(partida);
    foco('salir-org').click();
    expect(cuandoSale(partida, 'otan', 'ESP')).toBeTruthy();
    const [entrada] = entradasDe(partida).filter((x) => x.ir === 'organizaciones/entrar');
    expect(entrada!.texto).toMatch(/deja la OTAN/);
    expect(parte('salir')!.textContent).toMatch(/dejará de ser miembro/);
    foco('quedarse-org').click();
    expect(cuandoSale(partida, 'otan', 'ESP')).toBeNull();
  });

  it('ningún texto queda sin escribir, se esté dentro, fuera o suspendido', () => {
    const partida = nueva('ESP');
    pasa(partida, 'FRA', { org: 'ue', tipo: 'suspende', a: 'ESP' });
    pasa(partida, 'USA', { org: 'oea', tipo: 'expulsa', a: 'VEN' });
    pasa(partida, 'MKD', { org: 'otan', tipo: 'entra', a: 'MNE' });
    presentar(partida, 'RUS', { org: 'omc', tipo: 'entra', a: 'RUS' }, partida.fecha);
    avisarDeLaSalida(partida, 'GBR', 'ue');
    for (const org of ORGS) {
      mirarOrg(partida, org);
      expect(abrir(partida).elemento.textContent, org).not.toMatch(SUELTO);
      for (const tipo of ['entra', 'suspende', 'readmite', 'expulsa'] as const) {
        prepararPropuesta(partida, { org, tipo });
        expect(abrir(partida, vistaVotaciones).elemento.textContent, org).not.toMatch(SUELTO);
      }
    }
    mirarOrg(partida, 'ue');
    const { parte } = abrir(partida);
    expect(parte('volver')).toBeTruthy();
    expect(parte('demas')!.querySelector('[data-pais="GBR"]')!.textContent).toMatch(/Se va/);
  });
});
