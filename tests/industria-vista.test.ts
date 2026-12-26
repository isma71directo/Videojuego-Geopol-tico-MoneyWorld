// @vitest-environment happy-dom
/** Economía › Sectores y empresas › Planes industriales y Relaciones (Fase 53): las pantallas y las noticias. */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar } from '../src/sim/azar';
import { decidirIndustria } from '../src/sim/decidir-industria';
import { decidirGobierno, type AccionGobierno } from '../src/sim/gobierno';
import { enMarcha, mejorRegion, planDe, type PidePlan } from '../src/sim/industria';
import { industriaEnTramite } from '../src/sim/medidas';
import { crearPartida, type Partida } from '../src/sim/partida';
import { RAMAS, type ConRamas, type Rama } from '../src/sim/ramas';
import { lazosDeRamas } from '../src/sim/resumen-ramas';
import { cifrasDe, titularDe } from '../src/ui/hechos-vista';
import { pensarPlan, vistaIndustria } from '../src/ui/industria-vista';
import { crearLugares } from '../src/ui/lugares-accion';
import { vistaRed } from '../src/ui/red-sectores';
import { mirarSectores, vistaSectores } from '../src/ui/sectores-vista';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
let semilla = 5390;
const nueva = (paisId = 'ESP'): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: semilla++ },
    conjunto.paises,
    gobiernos,
  );
const de = (partida: Partida): ConRamas => partida.paises[partida.jugador.paisId] as ConRamas;
const texto = (e: Element | null | undefined): string =>
  (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
function montar(elemento: HTMLElement) {
  document.body.replaceChildren(elemento);
  const ver = (sel: string): HTMLElement => {
    const e = elemento.querySelector<HTMLElement>(sel);
    if (!e) throw new Error(`no está ${sel}`);
    return e;
  };
  return { elemento, ver, hay: (sel: string) => elemento.querySelector(sel) !== null };
}
function abrir(partida: Partida) {
  const decidir = vi.fn((accion: AccionGobierno) => {
    decidirGobierno(partida, accion, crearAzar(3));
  });
  const vista = vistaIndustria({
    partida,
    decidir,
    lugares: { lugares: null, pedir: () => new Promise(() => undefined) } as unknown as ReturnType<
      typeof crearLugares
    >,
  });
  return { decidir, vista, ...montar(vista.elemento) };
}
const aprobar = (partida: Partida, cambio: Partial<PidePlan> = {}): void => {
  const plan = { clase: 'moderniza', rama: 'automocion', tamano: 'mediano', ...cambio } as const;
  const region = mejorRegion(de(partida), plan.clase, plan.rama);
  decidirIndustria(partida, partida.jugador.paisId, { plan: { region, ...plan } }, crearAzar(4));
};
beforeEach(() => document.body.replaceChildren());

describe('Un plan nuevo', () => {
  it('se elige qué hacer, el sector, la región y el tamaño, y se ve lo que cuesta y cómo puede salir', () => {
    const { ver, elemento } = abrir(nueva());
    expect(elemento.querySelectorAll('.industria__clase')).toHaveLength(3);
    expect(elemento.querySelectorAll('.industria__candidato')).toHaveLength(5);
    const coste = texto(ver('.industria__previsto .gob__cifras'));
    ver('[data-foco="obra-grande"]').click();
    expect(texto(ver('.industria__previsto .gob__cifras'))).not.toBe(coste);
    expect(texto(ver('.industria__previsto'))).toMatch(/Bien: \d+ %/);
    expect(elemento.querySelectorAll('.industria__tabla tbody tr')).toHaveLength(3);
    expect(elemento.querySelectorAll('[data-factor]')).toHaveLength(3);
    ver('[data-foco="clase-crea"]').click();
    expect(ver('[data-foco="clase-crea"]').getAttribute('aria-pressed')).toBe('true');
    const sectores = [...elemento.querySelectorAll('[data-foco="plan-sector"] option')].map((o) =>
      texto(o),
    );
    expect(sectores.some((s) => s.startsWith('Turismo'))).toBe(false);
    expect(sectores.some((s) => s.startsWith('Aeroespacial'))).toBe(true);
  });

  it('al aprobarlo, sale entre los que están en marcha', () => {
    const partida = nueva();
    pensarPlan(partida, 'automocion');
    const { decidir, ver, elemento } = abrir(partida);
    expect(ver('.industria__candidatos').textContent).toBeTruthy();
    ver('[data-foco="plan-aprobar"]').click();
    expect(decidir).toHaveBeenCalledTimes(1);
    expect(planDe(de(partida), 'automocion')).not.toBeNull();
    expect(elemento.querySelectorAll('.industria__plan')).toHaveLength(1);
    expect(texto(ver('[data-plan="automocion"]'))).toContain('Todavía no se sabe cómo va');
  });

  it('desde un sector pequeño, se piensa en crearlo', () => {
    const partida = nueva('KEN');
    pensarPlan(partida, 'aeroespacial');
    const { ver } = abrir(partida);
    expect(ver('[data-foco="clase-crea"]').getAttribute('aria-pressed')).toBe('true');
  });

  it('uno grande se presenta al Parlamento, con lo que se prevé que voten', () => {
    const partida = nueva();
    pensarPlan(partida, 'automocion');
    const { ver, hay } = abrir(partida);
    ver('[data-foco="obra-grande"]').click();
    expect(texto(ver('[data-foco="plan-aprobar"]'))).toMatch(/^Presentar al Parlamento/);
    expect(hay('.votos')).toBe(true);
    ver('[data-foco="plan-aprobar"]').click();
    expect(industriaEnTramite(de(partida).gabinete)).not.toBeNull();
    expect(enMarcha(de(partida))).toHaveLength(0);
    expect(texto(ver('[data-parte="tramite"]'))).toContain('Modernizar la industria del automóvil');
  });

  it('dice por qué no se puede', () => {
    const partida = nueva();
    aprobar(partida);
    pensarPlan(partida, 'automocion');
    const { elemento, hay } = abrir(partida);
    expect(texto(elemento)).toContain('ya tiene un plan en marcha');
    expect(hay('[data-foco="plan-aprobar"]')).toBe(false);
  });
});

describe('Los planes en marcha', () => {
  it('se ve cómo van, lo gastado y lo conseguido, y se pueden reforzar', () => {
    const partida = nueva();
    aprobar(partida);
    const plan = planDe(de(partida), 'automocion')!;
    Object.assign(plan, { nota: 0.3, suerte: 0, gastado: 9e8, lleva: 0.03 });
    partida.fecha = '2011-06-01';
    const { ver, hay } = abrir(partida);
    const suyo = ver('[data-plan="automocion"]');
    expect(suyo.dataset.va).toBe('mal');
    expect(texto(suyo)).toContain('900 M$');
    expect(texto(suyo)).toMatch(/Empleos nuevos ?[\d.]+/);
    ver(`[data-foco="refuerza-${plan.id}"]`).click();
    expect(plan.refuerzo).toBe(true);
    expect(hay(`[data-foco="refuerza-${plan.id}"]`)).toBe(false);
  });

  it('cancelar pide confirmarlo', () => {
    const partida = nueva();
    aprobar(partida);
    const { id } = planDe(de(partida), 'automocion')!;
    const { ver, decidir, hay } = abrir(partida);
    ver(`[data-foco="cancela-${id}"]`).click();
    expect(decidir).not.toHaveBeenCalled();
    ver(`[data-foco="cancela-no-${id}"]`).click();
    ver(`[data-foco="cancela-${id}"]`).click();
    ver(`[data-foco="cancela-si-${id}"]`).click();
    expect(hay('.industria__plan')).toBe(false);
  });

  it('se ven los terminados y las fábricas que han cerrado', () => {
    const partida = nueva();
    aprobar(partida);
    Object.assign(planDe(de(partida), 'automocion')!, { resultado: 'mal', acabo: '2016-01-01' });
    de(partida).ramas.cierres = [
      { rama: 'textil', region: '', personas: 5400, fecha: '2015-04-01' },
    ];
    const { ver } = abrir(partida);
    expect(texto(ver('[data-parte="acabados"]'))).toContain('Fracasó');
    expect(texto(ver('[data-parte="cierres"]'))).toContain('5.400 empleos perdidos');
  });
});

describe('Las noticias', () => {
  it('cada hecho tiene su titular y sus cifras', () => {
    const partida = nueva();
    aprobar(partida, { clase: 'crea', rama: 'aeroespacial' });
    const { id } = planDe(de(partida), 'aeroespacial')!;
    const hecho = (de(partida).historial ?? []).at(-1)!;
    expect(titularDe(hecho)).toMatch(/aprueba un plan para crear casi desde cero/);
    expect(cifrasDe(hecho).map((c) => c.id)).toEqual(
      expect.arrayContaining(['planTamano', 'planAnios', 'planCoste']),
    );
    decidirIndustria(partida, 'ESP', { cancela: id }, crearAzar(1));
    expect(titularDe((de(partida).historial ?? []).at(-1)!)).toMatch(/cancela el plan/);
    const caida = { ...hecho, tipo: 'sectorCae' as const, industria: undefined };
    expect(
      cifrasDe({
        ...caida,
        ramas: { rama: 'textil', cambio: -0.2, cierra: { region: '', personas: 9000 } },
      }).map((c) => c.id),
    ).toContain('ramaCierra');
  });
});

describe('Las relaciones entre sectores', () => {
  const red = (partida: Partida) => {
    const verSector = vi.fn();
    const hacerPlan = vi.fn();
    const { elemento } = vistaRed({ partida, verSector, hacerPlan });
    return { verSector, hacerPlan, ...montar(elemento) };
  };
  it('los veintiocho sectores, con las líneas que más pesan', () => {
    const partida = nueva();
    const { elemento } = red(partida);
    expect(elemento.querySelectorAll('.red__nodo')).toHaveLength(RAMAS.length);
    const todas = lazosDeRamas(partida, 'ESP');
    const lineas = elemento.querySelectorAll('.red__linea').length;
    expect(lineas).toBeGreaterThan(20);
    expect(lineas).toBeLessThan(todas.length);
    expect(elemento.querySelectorAll('.red__punto').length).toBeGreaterThan(5);
  });

  it('al pulsar uno, solo las suyas, y se puede ir a verlo o hacerle un plan', () => {
    const partida = nueva();
    const { ver, elemento, verSector, hacerPlan } = red(partida);
    ver('[data-foco="nodo-automocion"]').click();
    const suyas = lazosDeRamas(partida, 'ESP').filter(
      (l) => l.de === 'automocion' || l.a === 'automocion',
    );
    expect(elemento.querySelectorAll('.red__linea')).toHaveLength(suyas.length);
    expect(texto(ver('[data-bloque="usa"]'))).toContain('Electrónica');
    ver('[data-foco="red-ver"]').click();
    ver('[data-foco="red-plan"]').click();
    expect([verSector, hacerPlan].map((f) => f.mock.calls[0]![0] as Rama)).toEqual([
      'automocion',
      'automocion',
    ]);
    ver('[data-foco="red-todos"]').click();
    expect(elemento.querySelectorAll('.red__linea').length).toBeGreaterThan(suyas.length);
  });

  it('donde algo no llega, la línea se corta y se dice a quién le falta', () => {
    const partida = nueva();
    partida.ramas!.falta[RAMAS.indexOf('electronica')] = 0.2;
    const { elemento, ver } = red(partida);
    expect(elemento.querySelectorAll('.red__linea[data-como="falta"]').length).toBeGreaterThan(0);
    expect(elemento.querySelector('.red__punto[data-como="falta"]')).toBeNull();
    expect(texto(ver('[data-parte="problemas"]'))).toContain('componentes electrónicos');
  });
});

describe('En la pantalla de los sectores', () => {
  it('lo que se crea casi desde cero se cuenta en veces, y se puede ir a hacer un plan', () => {
    const partida = nueva();
    aprobar(partida);
    de(partida).ramas.mejoras = { aeroespacial: { sube: 30 } };
    mirarSectores(partida, 'ESP', 'aeroespacial');
    const hacerPlan = vi.fn();
    const { ver } = montar(vistaSectores({ partida, decidir: vi.fn(), hacerPlan }).elemento);
    expect(texto(ver('[data-bloque="motivos"]'))).toMatch(/Los planes industriales ?×31/);
    ver('[data-foco="sector-plan"]').click();
    expect(hacerPlan).toHaveBeenCalledWith('aeroespacial');
  });
});
