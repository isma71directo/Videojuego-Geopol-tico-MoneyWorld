// @vitest-environment happy-dom
/** Las elecciones de las organizaciones internacionales (Fase 61, tarea f61-t3). */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { Acontecimiento, PaisConDatos } from '../src/sim/acontecimientos';
import { crearAzar } from '../src/sim/azar';
import { sistemaOrganizaciones } from '../src/sim/decidir-organizaciones';
import { decidirOrganizaciones, type AccionOrg } from '../src/sim/decidir-propuestas';
import {
  costeDeLaCampana,
  eleccionesCadaDia,
  grupoOnuDe,
  mesDeLosCargos,
  porQueNoCandidato,
  preferidoDe,
  preverEleccion,
  preverPedirVoto,
  type EleccionOrg,
} from '../src/sim/elecciones-organizaciones';
import { fechasSenaladas } from '../src/sim/fechas-senaladas';
import { consejoDe, elegidosDe, FIJOS, ORGS, quienDirige } from '../src/sim/organizaciones';
import { crearPartida, type Partida } from '../src/sim/partida';
import { relacionEntre } from '../src/sim/relaciones';
import { mirarEleccion, vistaCargos } from '../src/ui/cargos-vista';
import { cerrarVentanas } from '../src/ui/componentes/ventana';
import type { OpcionesDiplomacia } from '../src/ui/diplomacia-vista';
import { entradasDe } from '../src/ui/entradas-agenda';
import { detalleDe, titularDe } from '../src/ui/hechos-vista';
import { mirarOrg } from '../src/ui/nombres-organizaciones';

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
const pais = (partida: Partida, id = partida.jugador.paisId): PaisConDatos =>
  partida.paises[id] as PaisConDatos;
const hacer = (partida: Partida, accion: AccionOrg, semilla = 3) =>
  decidirOrganizaciones(partida, partida.jugador.paisId, accion, crearAzar(semilla));
/** Se llega a un día en el que hay elecciones abiertas. */
function hasta(partida: Partida, dia: string, semilla = 5): void {
  partida.fecha = dia;
  eleccionesCadaDia(partida, dia, crearAzar(semilla));
}
const elecciones = (partida: Partida): EleccionOrg[] => partida.eleccionesOrg ?? [];
const suyaDelConsejo = (partida: Partida): EleccionOrg =>
  elecciones(partida).find(
    (e) => e.que === 'consejo' && e.grupo === grupoOnuDe(partida.jugador.paisId),
  )!;
const SUELTO = /\{|juego\.|PIB|undefined|NaN/;
const contado = (hecho: Acontecimiento | undefined): string =>
  hecho ? `${titularDe(hecho)} ${detalleDe(hecho)}` : 'undefined';
const ultimo = (partida: Partida): Acontecimiento | undefined =>
  pais(partida).historial?.findLast((h) => h.tipo === 'eleccionOrg');

describe('el Consejo de Seguridad', () => {
  it('en 2010 salen los que salieron de verdad, y entran el 1 de enero', () => {
    const partida = nueva('JPN', true);
    hasta(partida, '2010-06-01');
    expect(elecciones(partida)).toHaveLength(4);
    hasta(partida, '2010-10-12');
    expect([...(partida.electos ?? [])].sort()).toEqual(['COL', 'DEU', 'IND', 'PRT', 'ZAF']);
    hasta(partida, '2011-01-01');
    expect(partida.electos).toBeUndefined();
    expect(consejoDe(partida)).toHaveLength(15);
    expect(elegidosDe(partida).DEU).toBe('2012-12-31');
    // (Los que acababan en 2010 ya no están.)
    expect(elegidosDe(partida).JPN).toBeUndefined();
  });

  it('cada año se renueva la mitad y siempre hay quince', () => {
    const partida = nueva('ESP');
    const azar = crearAzar(9);
    for (let dia = partida.fecha; dia < '2015-01-05';) {
      dia = new Date(Date.parse(dia) + 86_400_000).toISOString().slice(0, 10);
      partida.fecha = dia;
      sistemaOrganizaciones([{ ritmo: 'diario', fecha: dia }], partida, azar);
      if (!dia.endsWith('-01-02')) continue;
      const elegidos = Object.values(elegidosDe(partida));
      expect(elegidos, dia).toHaveLength(10);
      expect(elegidos.filter((x) => x.startsWith(dia.slice(0, 4)))).toHaveLength(5);
      expect(new Set(consejoDe(partida)).size).toBe(15);
    }
    // (Y las organizaciones que votan a quien las dirige tienen a alguien.)
    for (const org of ORGS)
      expect(quienDirige(partida, org).hasta >= partida.fecha, org).toBe(true);
  });

  it('no se puede presentar quien ya está, quien está siempre ni quien es de otra zona', () => {
    const consejo = { org: 'onu', que: 'consejo', grupo: 'occidente' } as const;
    expect(porQueNoCandidato(nueva('ESP'), consejo, 'ESP')).toBeNull();
    expect(porQueNoCandidato(nueva('FRA'), consejo, 'FRA')).toBe('permanente');
    expect(porQueNoCandidato(nueva('AUT'), consejo, 'AUT')).toBe('yaEsta');
    expect(porQueNoCandidato(nueva('MEX'), { ...consejo, grupo: 'este' }, 'POL')).toBeNull();
    expect(porQueNoCandidato(nueva('ESP'), { ...consejo, grupo: 'africa' }, 'ESP')).toBe(
      'otraZona',
    );
    for (const id of FIJOS)
      expect(porQueNoCandidato(nueva('ESP'), { org: 'onu', que: 'dirige' }, id)).toBe('costumbre');
    expect(porQueNoCandidato(nueva('ESP'), { org: 'opep', que: 'dirige' }, 'ESP')).toBe(
      'noMiembro',
    );
  });
});

describe('ser candidato', () => {
  const candidato = (id = 'ESP'): { partida: Partida; e: () => EleccionOrg } => {
    const partida = nueva(id, true);
    hasta(partida, '2010-06-01');
    hacer(partida, { candidato: { eleccion: suyaDelConsejo(partida).id, si: true } });
    return { partida, e: () => suyaDelConsejo(partida) };
  };

  it('la campaña cuesta, no se devuelve y sube la probabilidad', () => {
    const { partida, e } = candidato();
    const gana = () => preverEleccion(partida, e()).candidatos.find((x) => x.pais === 'ESP')!.gana;
    const sin = gana();
    pais(partida).tesoreria = 1e9;
    const coste = costeDeLaCampana(partida, e(), 2);
    expect(coste).toBeGreaterThan(1e6);
    expect(hacer(partida, { campana: { eleccion: e().id, nivel: 2 } })).toBeTruthy();
    expect(pais(partida).tesoreria).toBeCloseTo(1e9 - coste, -1);
    expect(gana()).toBeGreaterThan(sin);
    // (No se baja de nivel, y subir solo cuesta la diferencia.)
    expect(hacer(partida, { campana: { eleccion: e().id, nivel: 1 } })).toBeFalsy();
    expect(costeDeLaCampana(partida, e(), 3)).toBeLessThan(
      costeDeLaCampana(partida, { ...e(), gastado: 0 }, 3),
    );
    const { popularidad } = pais(partida);
    hacer(partida, { candidato: { eleccion: e().id, si: false } });
    expect(pais(partida).popularidad).toBeLessThan(popularidad);
    expect(pais(partida).tesoreria).toBeCloseTo(1e9 - coste, -1);
  });

  it('sin dinero no hay campaña', () => {
    const { partida, e } = candidato();
    pais(partida).tesoreria = 0;
    expect(hacer(partida, { campana: { eleccion: e().id, nivel: 1 } })).toBeFalsy();
    expect(e().campana).toBeUndefined();
  });

  it('perder baja la popularidad y obliga a esperar; ganar la sube y da el puesto', () => {
    const { partida, e } = candidato();
    const { fecha } = e();
    const pierde = structuredClone(partida);
    pierde.eleccionesOrg = elecciones(pierde).map((x) =>
      x.que === 'consejo' && x.grupo === 'occidente' ? { ...x, apoyados: ['DEU', 'PRT'] } : x,
    );
    const antes = pais(pierde).popularidad;
    hasta(pierde, fecha);
    expect(pierde.electos).not.toContain('ESP');
    expect(pais(pierde).popularidad).toBeLessThan(antes);
    expect(
      porQueNoCandidato(pierde, { org: 'onu', que: 'consejo', grupo: 'occidente' }, 'ESP'),
    ).toBe('pronto');
    expect(contado(ultimo(pierde))).toMatch(/se queda fuera/);
    // (Si queda casi solo, gana.)
    partida.eleccionesOrg = elecciones(partida).map((x) =>
      x.id === e().id ? { ...x, candidatos: ['ESP', 'CAN'] } : x,
    );
    hasta(partida, fecha);
    expect(partida.electos).toContain('ESP');
    expect(pais(partida).popularidad).toBeGreaterThan(antes);
    expect(contado(ultimo(partida))).not.toMatch(SUELTO);
    hasta(partida, '2011-01-01');
    expect(consejoDe(partida)).toContain('ESP');
    const { nota } = pais(partida).imagen!;
    mesDeLosCargos(partida);
    expect(JSON.stringify(pais(partida).imagen)).not.toBe(JSON.stringify({ nota }));
  });

  it('se piden votos con dinero, con un favor o con presiones, y cada cosa tiene su precio', () => {
    const { partida, e } = candidato();
    pais(partida).tesoreria = 1e10;
    const id = (a: string, medio: 'dinero' | 'favor' | 'presion') =>
      hacer(partida, { pideVoto: { eleccion: e().id, pais: a, medio } });
    const antes = pais(partida).tesoreria;
    const { coste } = preverPedirVoto(partida, e(), 'MLI', 'dinero');
    id('MLI', 'dinero');
    expect(antes - pais(partida).tesoreria).toBeCloseTo(coste, 0);
    id('SEN', 'favor');
    expect((partida.favores?.SEN ?? '') > partida.fecha).toBe(true);
    const relacion = relacionEntre(partida, 'ESP', 'TCD');
    id('TCD', 'presion');
    expect(relacionEntre(partida, 'ESP', 'TCD')).toBeLessThan(relacion);
    expect(Object.keys(e().convencidos ?? {}).sort()).toEqual(['MLI', 'SEN', 'TCD']);
    // (Ni dos veces al mismo, ni a otro candidato, ni al propio país.)
    for (const a of ['MLI', 'DEU', 'ESP']) expect(id(a, 'favor'), a).toBeFalsy();
  });
});

describe('votar a otro', () => {
  it('mejora la relación con él y la empeora con los que se dejan fuera', () => {
    const partida = nueva('ESP', true);
    hasta(partida, '2010-06-01');
    const e = suyaDelConsejo(partida);
    expect(hacer(partida, { apoya: { eleccion: e.id, a: 'PRT' } })).toBeTruthy();
    expect(hacer(partida, { apoya: { eleccion: e.id, a: 'PRT' } })).toBeFalsy();
    expect(hacer(partida, { apoya: { eleccion: e.id, a: 'FRA' } })).toBeFalsy();
    const relacion = (a: string): number => relacionEntre(partida, 'ESP', a);
    const [prt, can] = [relacion('PRT'), relacion('CAN')];
    hasta(partida, e.fecha);
    expect(relacion('PRT')).toBeGreaterThan(prt);
    expect(relacion('CAN')).toBeLessThan(can);
    expect(contado(ultimo(partida))).toMatch(/Consejo de Seguridad/);
  });
  it('las acciones sin sentido no cambian nada', () => {
    const partida = nueva('ESP', true);
    hasta(partida, '2010-06-01');
    const { id } = suyaDelConsejo(partida);
    const antes = JSON.stringify(partida);
    for (const accion of [
      { candidato: { eleccion: 'x', si: true } },
      { candidato: { eleccion: id, si: 'si' } },
      { candidato: { eleccion: id, si: false } },
      { campana: { eleccion: id, nivel: 2 } },
      { campana: { eleccion: id, nivel: Number.NaN } },
      { apoya: { eleccion: id, a: 'x' } },
      { pideVoto: { eleccion: id, pais: 'FRA', medio: 'favor' } },
      { pideVoto: { eleccion: id, pais: 'FRA', medio: 'x' } },
    ] as never[])
      expect(hacer(partida, accion), JSON.stringify(accion)).toBeFalsy();
    expect(JSON.stringify(partida)).toBe(antes);
  });
});

describe('quien dirige', () => {
  it('se abre la elección antes de que acabe el mandato, y manda quien gana', () => {
    const partida = nueva('MEX');
    const { hasta: acaba } = quienDirige(partida, 'onu');
    hasta(partida, '2011-10-20');
    const e = elecciones(partida).find((x) => x.org === 'onu' && x.que === 'dirige')!;
    expect(e.candidatos.length).toBeGreaterThan(1);
    expect(e.candidatos.some((id) => FIJOS.includes(id))).toBe(false);
    hasta(partida, e.fecha);
    const sigue = partida.organizaciones?.onu?.sigue;
    expect(e.candidatos).toContain(sigue);
    const azar = crearAzar(2);
    for (const dia of [acaba, '2012-01-01']) {
      partida.fecha = dia;
      sistemaOrganizaciones([{ ritmo: 'diario', fecha: dia }], partida, azar);
    }
    expect(quienDirige(partida, 'onu').pais).toBe(sigue);
  });
});

describe('Organizaciones › Cargos', () => {
  afterEach(() => cerrarVentanas());
  const abrir = (partida: Partida) => {
    const decidir = vi.fn(({ accion }: { accion: AccionOrg }) => hacer(partida, accion));
    const { elemento } = vistaCargos({ partida, decidir } as unknown as OpcionesDiplomacia);
    document.body.replaceChildren(elemento);
    const parte = (que: string) => elemento.querySelector<HTMLElement>(`[data-parte="${que}"]`);
    const foco = (id: string) => elemento.querySelector<HTMLButtonElement>(`[data-foco="${id}"]`)!;
    return { elemento, parte, foco };
  };

  it('se presenta la candidatura, se hace campaña y se piden votos', () => {
    const partida = nueva('ESP', true);
    pais(partida).tesoreria = 1e10;
    hasta(partida, '2010-06-01');
    mirarOrg(partida, 'onu');
    const { parte, foco } = abrir(partida);
    const e = () => suyaDelConsejo(partida);
    expect(parte('eleccion')!.dataset.id).toBe(e().id);
    expect(parte('campana')).toBeNull();
    foco('candidato').click();
    expect(e().candidatos).toContain('ESP');
    foco('campana-2').click();
    expect(e().campana).toBe(2);
    const votante = parte('votante')!.dataset.pais!;
    expect(preferidoDe(partida, e(), votante)!.pais).not.toBe('ESP');
    foco('pide-favor').click();
    expect(Object.keys(e().convencidos!)).toEqual([votante]);
    expect(parte('votantes')!.textContent).not.toMatch(SUELTO);
  });

  it('si no se es candidato, se escoge a quién se vota; y sale en la agenda', () => {
    const partida = nueva('ESP', true);
    hasta(partida, '2010-06-01');
    const e = suyaDelConsejo(partida);
    mirarEleccion(partida, 'onu', e.id);
    const { foco } = abrir(partida);
    foco('apoya-PRT').click();
    expect(suyaDelConsejo(partida).voto).toBe('PRT');
    expect(fechasSenaladas(partida).filter((x) => x.clase === 'eleccionOrg')).toHaveLength(1);
    const entrada = entradasDe(partida).find((x) => x.ir === 'organizaciones/cargos')!;
    expect(entrada.texto).toMatch(/Europa occidental/);
  });

  it('ningún texto queda sin escribir', () => {
    const partida = nueva('SAU');
    for (const dia of ['2010-06-01', '2012-06-10', '2012-09-20']) {
      hasta(partida, dia);
      for (const org of ORGS) {
        mirarEleccion(partida, org);
        expect(abrir(partida).elemento.textContent, `${org} ${dia}`).not.toMatch(SUELTO);
      }
    }
    expect(contado(ultimo(partida))).not.toMatch(SUELTO);
    const e = elecciones(partida).find((x) => x.que === 'dirige');
    expect(e).toBeTruthy();
  });

  it('una partida de antes, sin elecciones ni cargos, sigue funcionando', () => {
    const partida = nueva('ESP');
    delete partida.eleccionesOrg;
    delete partida.electos;
    hasta(partida, '2011-01-01');
    expect(consejoDe(partida)).toHaveLength(15);
  });
});
