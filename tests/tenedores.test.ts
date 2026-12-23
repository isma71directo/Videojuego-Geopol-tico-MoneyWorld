// @vitest-environment happy-dom
/** A quién se debe (tarea f32-t2): el reparto, los bonos, la deuda vendida a un país y las presiones. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { PaisConDatos } from '../src/sim/acontecimientos';
import { crearAzar, type Azar } from '../src/sim/azar';
import config from '../src/sim/config/tenedores.json';
import { sistemaMercado } from '../src/sim/deuda';
import { sistemaEconomia } from '../src/sim/economia';
import { jugarConLaDeuda, type AccionDeuda } from '../src/sim/jugar-deuda';
import type { Paso } from '../src/sim/reloj';
import { crearPartida, type Partida } from '../src/sim/partida';
import { ponerTiposDelTesoro, sistemaPresupuesto, totalIngresos } from '../src/sim/presupuesto';
import {
  comprarianBonos,
  impedimentoAcuerdo,
  impedimentoBonos,
  ofertasDePaises,
  PETICIONES,
  ponerTenedores,
  presionar,
  preverPresion,
  sistemaTenedores,
  venderDeuda,
} from '../src/sim/quien-presta';
import { cerrarEmergencia, responder } from '../src/sim/respuestas';
import {
  ajusteDelTipo,
  creditoQueFalta,
  deLosPaises,
  factorDeLosFondos,
  parteDelPais,
  partesDe,
  PREFERENCIAS,
  TENEDORES,
  type Preferencia,
} from '../src/sim/tenedores';
import { deudaTesoro } from '../src/ui/deuda-tesoro';
import { lineasDe, titularDe } from '../src/ui/hechos-vista';
import { presionPropia } from '../src/ui/presion-vista';

const paises = JSON.parse(
  readFileSync(resolve('public/data/paises-2010.json'), 'utf8'),
) as ConjuntoPaises;
const base = crearAzar(5);
const NUNCA: Azar = { ...base, normal: () => 0, probabilidad: () => false };
const SIEMPRE: Azar = { ...base, normal: () => 0, probabilidad: (p) => p > 0 };

const crear = (paisId = 'ESP'): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: 3 },
    paises.paises,
  );
/** Pasan los meses en los países que se digan (sin nada más que su economía y su deuda). */
function pasar(partida: Partida, meses: number, azar = NUNCA, ids = ['ESP']): void {
  const todos = partida.paises;
  for (let k = 0; k < meses; k++) {
    const total = Number(partida.fecha.slice(0, 4)) * 12 + Number(partida.fecha.slice(5, 7));
    partida.fecha = `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}-01`;
    const pasos = [{ ritmo: 'mensual', fecha: partida.fecha }] as unknown as Paso[];
    partida.paises = Object.fromEntries(ids.map((id) => [id, todos[id]!]));
    for (const sistema of [sistemaEconomia, sistemaPresupuesto, sistemaMercado])
      sistema(pasos, partida, azar);
    partida.paises = todos;
    const otros = Object.fromEntries(Object.entries(todos).filter(([id]) => !ids.includes(id)));
    // (Los demás países están, pero no hacen nada.)
    for (const e of Object.values(otros)) if (e.presupuesto) delete e.presupuesto.tenedores;
    sistemaTenedores(pasos, partida, azar);
  }
}

let partida: Partida;
let pais: PaisConDatos;
beforeEach(() => {
  partida = crear();
  pais = partida.paises.ESP as PaisConDatos;
});
const suma = (p: PaisConDatos): number =>
  TENEDORES.reduce((n, q) => n + partesDe(p.presupuesto)[q], 0);

describe('quién tiene la deuda', () => {
  it('en 2010, cada país la debe a quien le corresponde', () => {
    for (const [id, estado] of Object.entries(partida.paises)) {
      if (!estado.presupuesto || estado.presupuesto.deuda <= 0) continue;
      expect(suma(estado as PaisConDatos), id).toBeCloseTo(1, 6);
      expect(estado.presupuesto.tenedores!.paises[id]).toBeUndefined();
    }
    const mayores = (id: string): string[] =>
      Object.entries(partida.paises[id]!.presupuesto!.tenedores!.paises)
        .sort(([, a], [, b]) => b - a)
        .map(([otro]) => otro)
        .slice(0, 2);
    expect(mayores('USA')).toEqual(['CHN', 'JPN']);
    expect(mayores('ESP')).toEqual(['DEU', 'FRA']);
    expect(partesDe(partida.paises.JPN!.presupuesto!).bancos).toBeGreaterThan(0.7);
  });

  it('una partida guardada sin ello lo completa, sin tocar lo que ya tenía', () => {
    delete pais.presupuesto.tenedores;
    const { tenedores } = partida.paises.USA!.presupuesto!;
    ponerTenedores(partida);
    expect(suma(pais)).toBeCloseTo(1, 6);
    expect(partida.paises.USA!.presupuesto!.tenedores).toBe(tenedores);
  });

  it('sin decidir nada, el reparto no cambia, y siempre suma toda la deuda', () => {
    const antes = partesDe(pais.presupuesto);
    pasar(partida, 24);
    const ahora = partesDe(pais.presupuesto);
    for (const q of TENEDORES) expect(ahora[q], q).toBeCloseTo(antes[q], 3);
    expect(suma(pais)).toBeCloseTo(1, 6);
  });

  it('la deuda nueva va poco a poco a quien se prefiere', () => {
    const antes = partesDe(pais.presupuesto);
    jugarConLaDeuda(partida, 'ESP', { tipo: 'preferencia', preferencia: 'fondos' });
    pasar(partida, 12);
    const ahora = partesDe(pais.presupuesto);
    expect(ahora.fondos).toBeGreaterThan(antes.fondos + 0.05);
    expect(ahora.fondos).toBeLessThan(antes.fondos + 0.3);
    expect(ahora.bancos).toBeLessThan(antes.bancos);
    expect(suma(pais)).toBeCloseTo(1, 6);
  });

  it('cada preferencia tiene algo bueno y algo malo', () => {
    // Los fondos: baratos en calma y caros en una crisis.
    expect(ajusteDelTipo('fondos', 0.5)).toBeLessThan(0);
    expect(ajusteDelTipo('fondos', 6)).toBeGreaterThan(0.5);
    expect(ajusteDelTipo('paises', 6)).toBeLessThan(0);
    const tras = (preferencia: Preferencia): PaisConDatos => {
      const otra = crear();
      jugarConLaDeuda(otra, 'ESP', { tipo: 'preferencia', preferencia });
      pasar(otra, 24);
      return otra.paises.ESP as PaisConDatos;
    };
    const [igual, bancos, fondos, otros] = PREFERENCIAS.map(tras) as [
      PaisConDatos,
      PaisConDatos,
      PaisConDatos,
      PaisConDatos,
    ];
    expect(factorDeLosFondos(igual.presupuesto)).toBeCloseTo(1, 3);
    expect(factorDeLosFondos(fondos.presupuesto)).toBeGreaterThan(1.1);
    expect(factorDeLosFondos(bancos.presupuesto)).toBeLessThan(0.95);
    // Los bancos: menos crédito para las empresas.
    expect(creditoQueFalta(bancos.presupuesto, 2e12)).toBeGreaterThan(0.005);
    expect(bancos.economia.credito!.oferta).toBeLessThan(igual.economia.credito!.oferta);
    // Los países: ganan influencia.
    expect(parteDelPais(otros.presupuesto, 'DEU')).toBeGreaterThan(
      parteDelPais(igual.presupuesto, 'DEU') + 0.02,
    );
  });

  it('se nota en el interés de lo que se emite', () => {
    const { tesoro } = pais.presupuesto;
    const antes = tesoro.tipos.bonos10;
    jugarConLaDeuda(partida, 'ESP', { tipo: 'preferencia', preferencia: 'paises' });
    expect(tesoro.tipos.bonos10).toBeCloseTo(antes - 0.004, 6);
    expect(jugarConLaDeuda(partida, 'ESP', { tipo: 'preferencia', preferencia: 'paises' })).toBe(
      false,
    );
  });
});

describe('los bonos para la población', () => {
  const lanzar = (interes: 'bajo' | 'mercado' | 'alto', importe: number): boolean =>
    jugarConLaDeuda(partida, 'ESP', { tipo: 'bonos', interes, importe });

  it('un éxito trae dinero y popularidad', () => {
    const familias = partesDe(pais.presupuesto).poblacion;
    const importe = 0.6 * comprarianBonos(pais, 'mercado');
    expect(lanzar('mercado', importe)).toBe(true);
    expect(impedimentoBonos(pais, partida.fecha)).toBe('enMarcha');
    pasar(partida, 3);
    const { campania } = pais.presupuesto.tenedores!;
    expect(campania!.vendido).toBeCloseTo(importe, -3);
    expect(partesDe(pais.presupuesto).poblacion).toBeGreaterThan(familias);
    const hecho = pais.historial!.find((h) => h.tipo === 'bonosVendidos')!;
    expect(hecho).toMatchObject({ resultado: 'bien', parte: 100 });
    expect(hecho.popularidad).toBeGreaterThan(0);
    // Como mucho, una al año.
    expect(impedimentoBonos(pais, partida.fecha)).toBe('hacePoco');
    expect(lanzar('mercado', importe)).toBe(false);
    expect(titularDe(hecho)).toBe('ESP vende bonos a la población');
    expect(lineasDe(hecho).join(' ')).toContain('La campaña es un éxito');
  });

  it('pedir demasiado es un fracaso, y quita popularidad', () => {
    lanzar('bajo', 0.08 * totalIngresos(pais.presupuesto));
    pasar(partida, 3);
    const hecho = pais.historial!.find((h) => h.tipo === 'bonosVendidos')!;
    expect(hecho.resultado).toBe('mal');
    expect(hecho.popularidad).toBeLessThan(0);
  });

  it('compran más con más interés y popularidad, y menos si el país da miedo', () => {
    const antes = comprarianBonos(pais, 'mercado');
    expect(comprarianBonos(pais, 'alto')).toBeGreaterThan(antes);
    expect(comprarianBonos(pais, 'bajo')).toBeLessThan(antes);
    pais.popularidad = 70;
    expect(comprarianBonos(pais, 'mercado')).toBeGreaterThan(1.3 * antes);
    pais.mercado!.prima = 14;
    expect(comprarianBonos(pais, 'mercado')).toBeLessThan(0.7 * antes);
  });

  it('dejar de pagar sale más caro cuanto más se debe a las familias', () => {
    const tras = (parte: number): number => {
      const otra = crear();
      const e = otra.paises.ESP as PaisConDatos;
      const { manos } = e.presupuesto.tenedores!;
      const quita = parte * e.presupuesto.deuda;
      manos.poblacion += quita;
      manos.bancos -= quita;
      e.mercado!.programa = { tipo: 'impago', meses: 24, tipoInteres: 0.04 };
      const pasos = [{ ritmo: 'mensual', fecha: '2010-02-01' }] as unknown as Paso[];
      const antes = e.popularidad;
      sistemaTenedores(pasos, otra, NUNCA);
      const pierde = antes - e.popularidad;
      // (Solo el primer mes.)
      sistemaTenedores(pasos, otra, NUNCA);
      expect(antes - e.popularidad).toBeCloseTo(pierde, 6);
      return pierde;
    };
    expect(tras(0.2)).toBeGreaterThan(tras(0) + 5);
  });
});

describe('vender deuda a un país', () => {
  it('es más barato que el mercado y el país gana influencia', () => {
    const [oferta] = ofertasDePaises(partida, 'ESP');
    expect(oferta!.tipo).toBeLessThan(pais.presupuesto.tesoro.tipos.bonos10);
    const { deuda } = pais.presupuesto;
    const antes = parteDelPais(pais.presupuesto, oferta!.pais);
    const accion: AccionDeuda = { tipo: 'venderAPais', pais: oferta!.pais, importe: 1e15 };
    expect(jugarConLaDeuda(partida, 'ESP', accion)).toBe(true);
    expect(pais.presupuesto.deuda - deuda).toBeCloseTo(oferta!.maximo, -3);
    expect(parteDelPais(pais.presupuesto, oferta!.pais)).toBeGreaterThan(antes);
    expect(suma(pais)).toBeCloseTo(1, 6);
    expect(impedimentoAcuerdo(pais, partida.fecha)).toBe('hacePoco');
    expect(jugarConLaDeuda(partida, 'ESP', accion)).toBe(false);
  });

  it('con mucha prima, en un impago o si se ha enfadado, no compra nadie', () => {
    const [oferta] = ofertasDePaises(partida, 'ESP');
    pais.presupuesto.tenedores!.vetos = { [oferta!.pais]: '2012-01-01' };
    expect(ofertasDePaises(partida, 'ESP').map((o) => o.pais)).not.toContain(oferta!.pais);
    pais.mercado!.prima = 10;
    expect(impedimentoAcuerdo(pais, partida.fecha)).toBe('prima');
    pais.mercado!.programa = { tipo: 'impago', meses: 24, tipoInteres: 0.04 };
    expect(ofertasDePaises(partida, 'ESP')).toEqual([]);
  });
});

describe('las presiones de un acreedor', () => {
  const pedir = (pide: (typeof PETICIONES)[number] = 'mercado') =>
    presionar(partida, 'ESP', 'DEU', pide, NUNCA)!;

  it('ceder cuesta, pero lo deja contento', () => {
    const hecho = pedir('interes');
    const { coste } = preverPresion(partida, hecho, 'ceder')!;
    expect(coste).toBeGreaterThan(0);
    const { tesoreria } = pais;
    expect(responder(partida, 'ESP', hecho.id, { opcion: 'ceder' }, SIEMPRE)).toBe(true);
    expect(tesoreria - pais.tesoreria).toBeCloseTo(coste, 0);
    expect(pais.presupuesto.tenedores!.contentos!.DEU).toBe('2014-01-01');
    // Durante cuatro años no vuelve a pedir nada, y nadie más hasta pasado un tiempo.
    pasar(partida, 12, SIEMPRE);
    expect(pais.historial!.filter((h) => h.tipo === 'presionAcreedor')).toHaveLength(1);
  });

  it('abrir el mercado frena la economía; vender la empresa da dinero', () => {
    const { pib } = pais.economia;
    responder(partida, 'ESP', pedir('mercado').id, { opcion: 'ceder' }, NUNCA);
    expect(pais.economia.pib).toBeLessThan(pib);
    const { tesoreria } = pais;
    const hecho = pedir('empresa');
    responder(partida, 'ESP', hecho.id, { opcion: 'ceder' }, NUNCA);
    expect(pais.tesoreria).toBeGreaterThan(tesoreria);
    expect(hecho.popularidad).toBeLessThan(-2);
  });

  it('rechazarla gusta, pero vende la deuda: sube la prima y deja de prestar', () => {
    const hecho = pedir();
    const previsto = preverPresion(partida, hecho, 'plantarse')!;
    const antes = parteDelPais(pais.presupuesto, 'DEU');
    responder(partida, 'ESP', hecho.id, { opcion: 'plantarse' }, SIEMPRE);
    expect(hecho.popularidad).toBeGreaterThan(0);
    expect(parteDelPais(pais.presupuesto, 'DEU')).toBeCloseTo(0.2 * antes, 4);
    expect(pais.mercado!.recargo).toBeCloseTo(previsto.prima, 6);
    expect(suma(pais)).toBeCloseTo(1, 6);
    expect(ofertasDePaises(partida, 'ESP').map((o) => o.pais)).not.toContain('DEU');
    // Y su parte de la deuda nueva se la quedan los demás.
    pasar(partida, 6);
    expect(parteDelPais(pais.presupuesto, 'DEU')).toBeLessThan(0.2 * antes);
    expect(lineasDe(hecho).join(' ')).toMatch(/rechazó la petición.*ha vendido/);
  });

  it('negociar puede salir mal, y callar hace que venda una parte', () => {
    const uno = pedir('apoyo');
    responder(partida, 'ESP', uno.id, { opcion: 'negociar' }, SIEMPRE);
    expect(uno.emergencia).toMatchObject({ opcion: 'negociar', falla: true });
    expect(uno.dinero).toBeGreaterThan(0);
    const otro = pedir('apoyo');
    responder(partida, 'ESP', otro.id, { opcion: 'negociar' }, NUNCA);
    expect(otro.emergencia!.falla).toBeUndefined();
    expect(otro.popularidad).toBeLessThan(0);
    const callado = pedir('apoyo');
    cerrarEmergencia(partida, callado, SIEMPRE);
    expect(callado.emergencia).toMatchObject({ opcion: 'nada', cerrada: true });
    expect(callado.dinero).toBeGreaterThan(0);
  });

  it('presionan los que tienen mucha deuda, no el primer semestre ni todos los meses', () => {
    pasar(partida, 5, SIEMPRE);
    expect(pais.historial ?? []).not.toContainEqual(
      expect.objectContaining({ tipo: 'presionAcreedor' }),
    );
    pasar(partida, 12, SIEMPRE);
    const presiones = pais.historial!.filter((h) => h.tipo === 'presionAcreedor');
    expect(presiones).toHaveLength(1);
    expect(presiones[0]!.acreedor!.pais).toBe('DEU');
    expect(partida.agenda.find((s) => s.hecho?.id === presiones[0]!.id)?.importante).toBe(true);
  });

  it('un país de la IA responde solo', () => {
    const hecho = presionar(partida, 'ITA', 'DEU', 'interes', crearAzar(2))!;
    expect(hecho.emergencia).toMatchObject({ cerrada: true });
    expect(hecho.emergencia!.opcion).toBeDefined();
  });

  it('vender mucha deuda hace más daño', () => {
    const otra = crear();
    venderDeuda(partida, 'ESP', 'DEU', 0.2);
    venderDeuda(otra, 'ESP', 'DEU', 1);
    expect(otra.paises.ESP!.mercado!.recargo).toBeGreaterThan(3 * pais.mercado!.recargo);
    expect(deLosPaises(otra.paises.ESP!.presupuesto!.tenedores!)).toBeLessThan(
      deLosPaises(pais.presupuesto.tenedores!),
    );
  });
});

describe('la pantalla', () => {
  const abrir = () => {
    const decisiones: AccionDeuda[] = [];
    const vista = deudaTesoro({
      fuente: () => ({ ...pais, mercado: pais.mercado, fecha: partida.fecha }),
      ordenar: () => {},
      estado: () => pais,
      partida: () => partida,
      jugar: (accion) => {
        decisiones.push(accion);
        jugarConLaDeuda(partida, 'ESP', accion);
        vista.actualizar();
      },
    });
    document.body.replaceChildren(vista.elemento);
    vista.elemento.querySelector<HTMLElement>('[data-parte="acreedores"]')!.click();
    return { raiz: vista.elemento, decisiones };
  };
  const pulsar = (raiz: HTMLElement, selector: string): void =>
    raiz.querySelector<HTMLElement>(selector)!.click();

  it('enseña quién tiene la deuda y deja decidir', () => {
    const { raiz, decisiones } = abrir();
    expect(raiz.querySelectorAll('.tenedores__lista > li')).toHaveLength(4);
    expect(raiz.querySelector('[data-pais="DEU"]')!.textContent).toContain('Puede presionar');
    pulsar(raiz, '[data-preferencia="paises"]');
    expect(raiz.querySelector('[data-preferencia="paises"]')!.getAttribute('aria-pressed')).toBe(
      'true',
    );
    pulsar(raiz, '[data-interes="alto"]');
    pulsar(raiz, '[data-apartado="aLaPoblacion"] .prestamos__pie button');
    expect(raiz.textContent).toContain('Campaña en marcha');
    pulsar(raiz, '.tenedores__ofertas button');
    expect(decisiones.map((d) => d.tipo)).toEqual(['preferencia', 'bonos', 'venderAPais']);
    expect(raiz.querySelector('.tenedores__ofertas')).toBeNull();
    expect(raiz.textContent).toContain('Negociar con los acreedores');
    expect(raiz.textContent).not.toMatch(/juego\.|\{\w+\}|NaN|undefined/);
  });

  it('la ventana de una presión dice lo que trae cada respuesta', () => {
    for (const pide of PETICIONES) {
      const hecho = presionar(partida, 'ESP', 'DEU', pide, NUNCA)!;
      const elegidas: string[] = [];
      const raiz = document.createElement('div');
      raiz.append(...(presionPropia(partida, hecho, (o) => elegidas.push(o)) as Node[]));
      expect(raiz.querySelectorAll('[data-opcion]')).toHaveLength(4);
      raiz.querySelector<HTMLElement>('[data-opcion="ceder"]')!.click();
      expect(elegidas).toEqual(['ceder']);
      expect(raiz.querySelector('[data-opcion="plantarse"] [data-cifra="prima"]')).not.toBeNull();
      expect(`${raiz.textContent} ${lineasDe(hecho).join(' ')} ${titularDe(hecho)}`).not.toMatch(
        /juego\.|\{\w+\}|NaN|undefined/,
      );
    }
  });
});

it('los tipos del Tesoro con un rescate son los del FMI, se deba a quien se deba', () => {
  pais.presupuesto.tenedores!.preferencia = 'paises';
  pais.mercado!.programa = { tipo: 'fmi', meses: 36 };
  ponerTiposDelTesoro(pais.mercado!, pais.presupuesto);
  expect(new Set(Object.values(pais.presupuesto.tesoro.tipos)).size).toBe(1);
  // Y lo que se emite mientras dura se debe a los organismos.
  pasar(partida, 6);
  expect(partesDe(pais.presupuesto).organismos).toBeGreaterThan(0.02);
  expect(config.de2010.alto.organismos).toBe(0);
});
