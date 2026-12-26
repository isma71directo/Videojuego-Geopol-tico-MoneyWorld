// @vitest-environment happy-dom
/** Economía › Comercio › Contratos (Fase 57): la pestaña, las noticias y la agenda. */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import textos from '../src/i18n/es.json';
import { crearAzar } from '../src/sim/azar';
import { BIENES, precioDeHoy } from '../src/sim/bienes';
import type { ConComercio } from '../src/sim/comercio';
import type { Contrato, OfertaDeContrato } from '../src/sim/contratos';
import { sistemaContratos } from '../src/sim/decidir-contratos';
import { sumarDias, sumarMeses } from '../src/sim/efectos';
import { decidirGobierno, type AccionGobierno } from '../src/sim/gobierno';
import { crearPartida, type Partida } from '../src/sim/partida';
import { mirarContrato, vistaContratos } from '../src/ui/contratos-vista';
import { entradasDe } from '../src/ui/entradas-agenda';
import { cifrasDe, titularDe } from '../src/ui/hechos-vista';
import { cantidadDeBien, iconoBien, nombreBien, precioDeBien } from '../src/ui/nombres-bienes';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
const deEsp = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 5791 },
  conjunto.paises,
  gobiernos,
);
let n = 0;
const nueva = (): Partida => ({ ...structuredClone(deEsp), id: `p-contratos-${n++}` });
const de = (partida: Partida, id = 'ESP'): ConComercio => partida.paises[id] as ConComercio;
const texto = (e: Element | null | undefined): string =>
  (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
const contrato = (partida: Partida, cambios: Partial<Contrato> = {}): Contrato => ({
  id: `c${n++}`,
  bien: 'coches',
  vende: 'ESP',
  compra: 'FRA',
  cantidad: 300_000,
  precio: 0.9 * precioDeHoy(partida, 'coches'),
  firma: sumarMeses(partida.fecha, -6),
  hasta: sumarMeses(partida.fecha, 30),
  ...cambios,
});
const oferta = (partida: Partida, cambios: Partial<OfertaDeContrato> = {}): OfertaDeContrato => ({
  id: 'o1',
  con: 'DEU',
  bien: 'alimentos',
  papel: 'vende',
  cantidad: 1_500_000,
  precio: 1.05 * precioDeHoy(partida, 'alimentos'),
  anios: 5,
  hasta: sumarDias(partida.fecha, 40),
  ...cambios,
});
function abrir(partida: Partida) {
  const decidir = vi.fn((accion: AccionGobierno) => {
    decidirGobierno(partida, accion, crearAzar(3));
  });
  const vista = vistaContratos({ partida, decidir } as unknown as Parameters<
    typeof vistaContratos
  >[0]);
  const { elemento } = vista;
  document.body.replaceChildren(elemento);
  const ver = (sel: string): HTMLElement => {
    const e = elemento.querySelector<HTMLElement>(sel);
    if (!e) throw new Error(`Falta ${sel}`);
    return e;
  };
  const mover = (sel: string, valor: number): void => {
    const control = ver(sel) as HTMLInputElement;
    control.value = String(valor);
    control.dispatchEvent(new Event('input', { bubbles: true }));
  };
  return { elemento, ver, mover, decidir, pulsar: (sel: string) => ver(sel).click() };
}
beforeEach(() => document.body.replaceChildren());

describe('Un contrato nuevo', () => {
  it('propone lo que sobra y a quién venderlo, con lo que contestará y por qué', () => {
    const { ver, elemento, pulsar } = abrir(nueva());
    const nuevo = ver('[data-parte="nuevo"]');
    expect(texto(nuevo)).toContain('Lo que sobra');
    expect(elemento.querySelectorAll('[data-foco^="bien-"]').length).toBeGreaterThan(3);
    expect(elemento.querySelectorAll('[data-foco^="con-"]').length).toBeGreaterThan(3);
    pulsar('[data-foco="bien-coches"]');
    expect(texto(ver('.industria__previsto'))).toMatch(/coches al año durante 3 años/);
    expect(texto(ver('.contratos__respuesta'))).toMatch(/Respuesta prevista/);
    expect(elemento.querySelectorAll('[data-razon]').length).toBeGreaterThan(1);
    expect(texto(ver('.contratos__leyenda'))).toMatch(/Sobra .*Se gasta en el país/);
    // Comprar: lo que se trae de fuera.
    pulsar('[data-foco="papel-compra"]');
    expect(texto(ver('[data-parte="nuevo"]'))).toContain('Lo que se compra fuera');
    pulsar('[data-foco="bien-petroleo"]');
    expect(texto(ver('.industria__previsto'))).toMatch(/barriles.*Parte del consumo asegurada/);
  });

  it('al mover el precio cambia la respuesta, y vender de más avisa', () => {
    const { ver, mover, pulsar } = abrir(nueva());
    pulsar('[data-foco="bien-coches"]');
    const responde = (): string | undefined => ver('.contratos__respuesta').dataset.responde;
    mover('[data-foco="contrato-precio"]', -20);
    expect(responde()).toBe('si');
    mover('[data-foco="contrato-precio"]', 30);
    expect(responde()).toBe('no');
    expect(texto(ver('.industria__previsto'))).toContain('Ganancia al año por el precio');
    mover('[data-foco="contrato-cantidad"]', 200);
    expect(texto(ver('.contratos__aviso'))).toMatch(/subirán los precios|habrá que comprarlo/);
  });

  it('se propone, queda acordado y su firma sale en la agenda', () => {
    const partida = nueva();
    const { ver, mover, pulsar, decidir } = abrir(partida);
    pulsar('[data-foco="bien-coches"]');
    mover('[data-foco="contrato-precio"]', -15);
    pulsar('[data-foco="contrato-proponer"]');
    expect(decidir).toHaveBeenCalledWith(
      expect.objectContaining({
        tipo: 'contratos',
        accion: { propone: expect.objectContaining({ bien: 'coches', papel: 'vende' }) },
      }),
    );
    expect(partida.contratos).toHaveLength(1);
    expect(texto(ver('[data-parte="marcha"]'))).toMatch(/Se firma el/);
    const cita = entradasDe(partida).find((e) => /Firma de un contrato con/.test(e.texto))!;
    expect(cita).toMatchObject({ desde: partida.contratos![0]!.firma, ir: 'comercio/contratos' });
    expect(texto(ver('.industria__previsto'))).toContain('El contrato está acordado');
  });

  it('desde un socio se abre con ese país elegido', () => {
    const partida = nueva();
    mirarContrato(partida, { con: 'PRT' });
    const { ver } = abrir(partida);
    expect(ver('option[value="PRT"]').hasAttribute('selected')).toBe(true);
  });
});

describe('Los que hay', () => {
  it('se abre uno para ver el precio, decidir qué hacer si falta y romperlo', async () => {
    const partida = nueva();
    const c = contrato(partida, { llega: 0.7, malos: 2 });
    partida.contratos = [c];
    const { ver, elemento, pulsar } = abrir(partida);
    expect(texto(ver(`[data-contrato="${c.id}"]`))).toMatch(/Venta a FRA: coches.*Llega el 70 %/);
    pulsar(`[data-foco="abre-${c.id}"]`);
    const uno = (): string => texto(ver(`[data-contrato="${c.id}"]`));
    expect(uno()).toMatch(/−10 %/);
    expect(uno()).toMatch(/romperá el contrato dentro de 4 meses/);
    pulsar(`[data-foco="falta-${c.id}-true"]`);
    expect(partida.contratos[0]!.siFalta).toBe('comprar');
    expect(uno()).toContain('el Estado compra fuera lo que falta');
    pulsar(`[data-foco="rompe-${c.id}"]`);
    const si = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Romperlo')!;
    si.click();
    await vi.waitFor(() => expect(partida.contratos).toBeUndefined());
    expect(texto(elemento)).toContain('No hay ningún contrato en marcha.');
    expect(texto(ver('[data-parte="marcha"]'))).toMatch(/Confianza en los contratos del país75 %/);
  });

  it('una oferta se acepta, se rechaza o se cambia', () => {
    const partida = nueva();
    de(partida).comercio.ofertas = [oferta(partida)];
    const { ver, elemento, pulsar } = abrir(partida);
    expect(texto(ver('[data-oferta="o1"]'))).toMatch(
      /DEU quiere comprar: alimentos elaborados.*\+5 %/,
    );
    expect(entradasDe(partida).some((e) => /contestar a la oferta de DEU/.test(e.texto))).toBe(
      true,
    );
    pulsar('[data-foco="cambia-o1"]');
    expect(texto(ver('.industria__previsto'))).toMatch(/DEU · 1,5 millones de t/);
    pulsar('[data-foco="acepta-o1"]');
    expect(partida.contratos).toHaveLength(1);
    expect(elemento.querySelector('[data-parte="ofertas"]')).toBeNull();
    const otra = nueva();
    de(otra).comercio.ofertas = [oferta(otra)];
    const vista = abrir(otra);
    vista.pulsar('[data-foco="rechaza-o1"]');
    expect(vista.elemento.querySelector('[data-parte="ofertas"]')).toBeNull();
    expect(otra.contratos).toBeUndefined();
  });

  it('no habla del PIB ni de dónde salen los datos', () => {
    const partida = nueva();
    partida.contratos = [contrato(partida)];
    de(partida).comercio.ofertas = [oferta(partida)];
    const todo = JSON.stringify(textos.juego.contratos) + texto(abrir(partida).elemento);
    expect(todo).not.toMatch(/\bPIB\b|juego\.|undefined|NaN/);
  });
});

describe('Las noticias', () => {
  it('cada una se cuenta con el producto, el país y lo que vale', () => {
    const partida = nueva();
    const azar = { ...crearAzar(2), probabilidad: () => false };
    partida.contratos = [
      contrato(partida, { cantidad: 9e6, malos: undefined }),
      contrato(partida, { bien: 'alimentos', compra: 'ITA', hasta: sumarDias(partida.fecha, 20) }),
    ];
    for (let i = 0; i < 260; i++) {
      partida.fecha = sumarDias(partida.fecha, 1);
      const ritmos = partida.fecha.endsWith('-01') ? ['diario', 'mensual'] : ['diario'];
      for (const ritmo of ritmos) {
        sistemaContratos([{ ritmo, fecha: partida.fecha } as never], partida, azar);
      }
    }
    const suyas = de(partida).historial!.filter((h) => h.tipo.startsWith('contrato'));
    expect(suyas.map((h) => h.tipo)).toEqual(
      expect.arrayContaining(['contratoFalla', 'contratoRoto', 'contratoAcaba']),
    );
    for (const h of suyas) {
      expect(titularDe(h), h.tipo).not.toMatch(/\{|juego\./);
      expect(cifrasDe(h).map((c) => c.id)).toContain('contratoVale');
    }
    expect(suyas.map(titularDe).join(' ')).toContain('FRA rompe un contrato con ESP');
  });

  it('cada producto tiene nombre, icono, cantidad y precio', () => {
    for (const bien of BIENES) {
      expect(nombreBien(bien)).not.toContain('juego.');
      expect(iconoBien(bien)).toBeTruthy();
      expect(cantidadDeBien(bien, 1_234_567)).not.toContain('juego.');
      expect(precioDeBien(bien, precioDeHoy(deEsp, bien))).toMatch(/ \$ por /);
    }
    expect(cantidadDeBien('petroleo', 146_000_000)).toBe('146 millones de barriles');
    expect(cantidadDeBien('gas', 9_000_000)).toBe('9.000 millones de m³');
    expect(cantidadDeBien('coches', 300_000)).toBe('300.000 coches');
    expect(precioDeBien('coches', 16_543)).toBe('16.543 $ por coche');
  });
});
