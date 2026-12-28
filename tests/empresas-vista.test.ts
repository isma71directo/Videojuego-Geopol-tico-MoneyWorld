// @vitest-environment happy-dom
/** Economía › Sectores y empresas › Empresas (Fase 54): la pantalla, los nombres, los emblemas y las noticias. */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import textos from '../src/i18n/es.json';
import { crearAzar } from '../src/sim/azar';
import { decidirEmpresas, sistemaEmpresas } from '../src/sim/decidir-empresas';
import { sumarMeses } from '../src/sim/efectos';
import {
  FORMAS,
  mandaEnElla,
  RAMAS_CON_EMPRESA,
  type ConEmpresas,
  type Empresa,
} from '../src/sim/empresas';
import { decidirGobierno, type AccionGobierno } from '../src/sim/gobierno';
import { empresasEnTramite } from '../src/sim/medidas';
import { crearPartida, type Partida } from '../src/sim/partida';
import { mirarEmpresa, vistaGrandesEmpresas, type OtraEmpresa } from '../src/ui/empresas-vista';
import { entradasDe } from '../src/ui/entradas-agenda';
import { cifrasDe, titularDe } from '../src/ui/hechos-vista';
import { crearLugares } from '../src/ui/lugares-accion';
import { emblemaDe, nombreEmpresa } from '../src/ui/nombres-empresas';
import { mirarSectores, vistaSectores } from '../src/ui/sectores-vista';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
let semilla = 5490;
const nueva = (paisId = 'ESP'): Partida => {
  const partida = crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: semilla++ },
    conjunto.paises,
    gobiernos,
  );
  partida.paises = { [paisId]: partida.paises[paisId]! };
  return partida;
};
const de = (partida: Partida): ConEmpresas => partida.paises[partida.jugador.paisId] as ConEmpresas;
const texto = (e: Element | null | undefined): string =>
  (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
function abrir(partida: Partida, irAOtra?: (cual: OtraEmpresa) => void) {
  const decidir = vi.fn((accion: AccionGobierno) => {
    decidirGobierno(partida, accion, crearAzar(3));
  });
  const vista = vistaGrandesEmpresas({
    partida,
    decidir,
    lugares: { lugares: null, pedir: () => new Promise(() => undefined) } as unknown as ReturnType<
      typeof crearLugares
    >,
    ...(irAOtra ? { irAOtra } : {}),
  });
  const { elemento } = vista;
  document.body.replaceChildren(elemento);
  const ver = (sel: string): HTMLElement => {
    const e = elemento.querySelector<HTMLElement>(sel);
    if (!e) throw new Error(`no está ${sel}`);
    return e;
  };
  return { decidir, vista, elemento, ver, hay: (sel: string) => !!elemento.querySelector(sel) };
}
const lista = (partida: Partida): Empresa[] => de(partida).empresas.lista;
const privada = (partida: Partida): Empresa =>
  lista(partida)
    .filter((e) => !e.estado)
    .sort((a, b) => a.parte - b.parte)[0]!;
const publica = (partida: Partida): Empresa => lista(partida).find(mandaEnElla)!;
beforeEach(() => document.body.replaceChildren());

describe('Los nombres y los emblemas', () => {
  it('hay nombres para las empresas de todos los sectores', () => {
    for (const rama of RAMAS_CON_EMPRESA) {
      const suyos = textos.juego.empresas.nombres[
        rama as keyof typeof textos.juego.empresas.nombres
      ] as Record<string, string>;
      for (let i = 0; i < FORMAS; i++) expect(suyos[String(i)]).toContain('{a}');
      expect(suyos.nacional).toBeTruthy();
    }
  });
  it('en un país no hay dos empresas con el mismo nombre', () => {
    for (const pais of ['ESP', 'FRA', 'CHN', 'USA', 'IND']) {
      const nombres = lista(nueva(pais)).map(nombreEmpresa);
      expect(new Set(nombres).size, pais).toBe(nombres.length);
    }
  });
  it('el emblema es siempre el mismo, y su anillo dice la parte del Estado', () => {
    const e = { ...privada(nueva()), estado: 0 };
    expect(emblemaDe(e).outerHTML).toBe(emblemaDe(e).outerHTML);
    expect(emblemaDe(e).querySelector('.emblema__estado')).toBeNull();
    const suyo = (parte: number): number =>
      Number(
        emblemaDe({ ...e, estado: parte })
          .querySelector('.emblema__estado')!
          .getAttribute('stroke-dasharray')!
          .split(' ')[0],
      );
    expect(suyo(1)).toBeGreaterThan(suyo(0.51));
    expect(suyo(0.51)).toBeGreaterThan(suyo(0.25));
  });
});

describe('La lista de empresas', () => {
  it('salen todas, con lo que ganan y cómo están; al pulsar una se abre su ficha', () => {
    const partida = nueva();
    const { elemento, ver, hay } = abrir(partida);
    expect(elemento.querySelectorAll('[data-empresa]')).toHaveLength(lista(partida).length);
    expect(hay('[data-parte="ficha"]')).toBe(false);
    const e = privada(partida);
    ver(`[data-foco="empresa-${e.id}"]`).click();
    expect(texto(ver('[data-parte="ficha"]'))).toContain('Vende al año');
    expect(elemento.querySelectorAll('.empresas__factores li').length).toBeGreaterThan(1);
    // (En una privada no manda el Gobierno: no hay órdenes.)
    expect(hay('[data-parte="orden"]')).toBe(false);
    ver(`[data-foco="empresa-${e.id}"]`).click();
    expect(hay('[data-parte="ficha"]')).toBe(false);
  });
  it('en la pantalla no se habla del PIB', () => {
    const partida = nueva();
    mirarEmpresa(partida, publica(partida).id);
    expect(texto(abrir(partida).elemento)).not.toMatch(/PIB/);
  });
});

describe('Comprar, vender y pasar al Estado sin pagar', () => {
  it('antes de comprar se ve lo que cuesta y lo que se cobraría; sin pagar, lo que empeora', () => {
    const partida = nueva();
    const e = privada(partida);
    const { ver, hay } = abrir(partida);
    ver(`[data-foco="empresa-${e.id}"]`).click();
    expect(hay('[data-foco="empresa-pedir"]')).toBe(false);
    ver('[data-parte="propiedad"] [data-foco="obra-0.51"]').click();
    expect(texto(ver('[data-parte="propiedad"]'))).toMatch(/Cuesta en total.*Se paga en.*24 meses/);
    ver('[data-parte="propiedad"] [data-foco="obra-no"]').click();
    const sinPagar = texto(ver('[data-parte="propiedad"]'));
    expect(sinPagar).not.toContain('Cuesta en total');
    expect(sinPagar).toMatch(/Interés de la deuda.*Confianza de las empresas/);
  });
  it('una operación pequeña la decide el Gobierno; una grande va al Parlamento con su fecha', () => {
    const partida = nueva();
    const e = privada(partida);
    e.parte /= 50;
    const { ver, decidir } = abrir(partida);
    ver(`[data-foco="empresa-${e.id}"]`).click();
    ver('[data-parte="propiedad"] [data-foco="obra-0.51"]').click();
    ver('[data-foco="empresa-pedir"]').click();
    expect(decidir).toHaveBeenCalledOnce();
    expect(e.estado).toBe(0.51);
    expect(texto(ver(`[data-empresa="${e.id}"] .empresas__dueno`))).toMatch(/51 % del Estado/);
    const otra = privada(partida);
    ver(`[data-foco="empresa-${otra.id}"]`).click();
    ver('[data-parte="propiedad"] [data-foco="obra-1"]').click();
    ver('[data-parte="propiedad"] [data-foco="obra-no"]').click();
    expect(texto(ver('[data-foco="empresa-pedir"]'))).toMatch(/Presentar al Parlamento/);
    ver('[data-foco="empresa-pedir"]').click();
    expect(otra.estado ?? 0).toBe(0);
    expect(empresasEnTramite(de(partida).gabinete)).toBeTruthy();
    expect(texto(ver('[data-parte="tramite"]'))).toContain(nombreEmpresa(otra));
  });
});

describe('Las órdenes a una empresa del Estado', () => {
  it('se ve lo que cambia antes de darla, y después no se puede cambiar hasta pasados seis meses', () => {
    const partida = nueva();
    const e = publica(partida);
    const { ver, hay, decidir } = abrir(partida);
    ver(`[data-foco="empresa-${e.id}"]`).click();
    expect(hay('[data-foco="ordenar"]')).toBe(false);
    ver('[data-parte="orden"] [data-foco="obra-empleo"]').click();
    expect(texto(ver('[data-parte="orden"]'))).toMatch(/Empleos\+/);
    ver('[data-foco="ordenar"]').click();
    expect(decidir).toHaveBeenCalledOnce();
    expect(e.orden).toBe('empleo');
    ver('[data-parte="orden"] [data-foco="obra-precios"]').click();
    expect(hay('[data-foco="ordenar"]')).toBe(false);
    expect(texto(ver('[data-parte="orden"]'))).toContain('La orden se puede cambiar desde');
  });
});

describe('Una empresa sin dinero', () => {
  function enCrisis(): [Partida, Empresa] {
    const partida = nueva();
    const e = privada(partida);
    de(partida).empresas.crisis = {
      id: e.id,
      desde: partida.fecha,
      hasta: sumarMeses(partida.fecha, 2),
    };
    return [partida, e];
  }
  it('sale arriba, con cuatro salidas; al elegir una, se cierra el asunto', () => {
    const [partida, e] = enCrisis();
    const { ver, hay, elemento } = abrir(partida);
    expect(texto(ver('[data-parte="crisis"]'))).toContain(nombreEmpresa(e));
    expect(elemento.querySelectorAll('[data-salida]')).toHaveLength(4);
    ver('[data-foco="salida-entrar"]').click();
    expect(hay('[data-parte="crisis"]')).toBe(false);
    expect(e.estado).toBe(0.51);
  });
  it('el último día para decidir sale en la agenda', () => {
    const [partida, e] = enCrisis();
    const suya = entradasDe(partida).find((x) => x.ir === 'sectores/empresas');
    expect(suya?.texto).toContain(nombreEmpresa(e));
    expect(suya?.desde).toBe(sumarMeses(partida.fecha, 2));
  });
});

describe('Crear una empresa pública', () => {
  it('se elige sector, región y tamaño; se ve cómo puede salir y queda entre las que se están creando', () => {
    const partida = nueva();
    mirarEmpresa(partida);
    const { ver, hay, elemento, decidir } = abrir(partida);
    ver('[data-foco="crear-abrir"]').click();
    expect(hay('[data-parte="lista"]')).toBe(false);
    expect(texto(ver('.industria__previsto'))).toMatch(/Bien: \d+ %/);
    const coste = texto(ver('.industria__previsto .gob__cifras'));
    ver('[data-parte="crear"] [data-foco="obra-pequeno"]').click();
    expect(texto(ver('.industria__previsto .gob__cifras'))).not.toBe(coste);
    ver('[data-foco="empresa-pedir"]').click();
    expect(decidir).toHaveBeenCalledOnce();
    expect(de(partida).empresas.obras).toHaveLength(1);
    expect(elemento.querySelectorAll('[data-parte="obras"] li')).toHaveLength(1);
    expect(hay('[data-parte="lista"]')).toBe(true);
  });
});

describe('Desde otras pantallas', () => {
  it('se llega a las empresas de petróleo, electricidad, bancos e internet', () => {
    const ir = vi.fn();
    const { ver } = abrir(nueva(), ir);
    ver('[data-foco="otra-bancos"]').click();
    expect(ir).toHaveBeenCalledWith('bancos');
  });
  it('en cada sector salen sus grandes empresas', () => {
    const partida = nueva();
    const e = lista(partida)[0]!;
    mirarSectores(partida, 'ESP', e.rama);
    const verEmpresa = vi.fn();
    const { elemento } = vistaSectores({ partida, decidir: vi.fn(), verEmpresa });
    elemento.querySelector<HTMLElement>(`[data-foco="sector-empresa-${e.id}"]`)!.click();
    expect(verEmpresa).toHaveBeenCalledWith(e.id);
  });
});

describe('En las noticias', () => {
  it('los titulares llevan el nombre de la empresa y no dejan nada sin rellenar', () => {
    const partida = nueva();
    const e = privada(partida);
    e.parte /= 50;
    const azar = crearAzar(5);
    const pedir = (parte: number, paga = true): void => {
      decidirEmpresas(partida, 'ESP', { pide: { hace: 'parte', id: e.id, parte, paga } }, azar);
      delete e.cambio;
    };
    pedir(0.51);
    decidirEmpresas(partida, 'ESP', { orden: { id: e.id, orden: 'precios' } }, azar);
    pedir(0);
    pedir(1, false);
    const crea = { hace: 'crea', rama: 'textil', region: e.region, tamano: 'pequeno' } as const;
    decidirEmpresas(partida, 'ESP', { pide: crea }, azar);
    e.solidez = 5;
    delete e.estado;
    e.margen = -0.2;
    e.racha = -0.2;
    for (let i = 0; i < 12 && !de(partida).empresas.crisis; i++) {
      partida.fecha = sumarMeses(partida.fecha, 1);
      sistemaEmpresas([{ ritmo: 'mensual', fecha: partida.fecha }], partida, azar);
    }
    decidirEmpresas(partida, 'ESP', { crisis: 'caer' }, azar);
    const hechos = de(partida).historial!.filter((h) => h.empresa);
    const tipos = hechos.map((h) => h.tipo);
    expect(tipos).toEqual(
      expect.arrayContaining([
        'empresaComprada',
        'ordenEmpresa',
        'empresaVendida',
        'empresaQuitada',
        'empresaCreada',
        'empresaEnCrisis',
        'empresaCierra',
      ]),
    );
    for (const h of hechos) {
      const titular = titularDe(h);
      expect(titular, h.tipo).not.toMatch(/[{}]|juego\./);
      if (h.empresa?.nombre) expect(titular).toContain(nombreEmpresa(h.empresa as Empresa));
      for (const c of cifrasDe(h)) expect(c.valor).not.toMatch(/NaN|undefined/);
    }
  });
});
