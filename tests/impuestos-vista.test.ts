// @vitest-environment happy-dom
/** La ventana Gobierno › Impuestos (tareas f21-t3 y f21-t4). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NOMBRES_ICONOS } from '../src/av/iconos';
import type { ConjuntoPaises } from '../src/datos/paises';
import { t } from '../src/i18n';
import { IMPUESTOS, tiposDeLosImpuestos } from '../src/sim/impuestos';
import { basesDeIngresos, totalIngresos, type CambioPresupuesto } from '../src/sim/presupuesto';
import { sonidosDeComponentes } from '../src/ui/componentes/sonidos';
import { ICONO_IMPUESTO, recaudacionCon, vistaImpuestos } from '../src/ui/impuestos-vista';
import { pestanasDe } from '../src/ui/secciones';
import { paisCompleto } from './ayudas/pais-completo';

const paises = JSON.parse(
  readFileSync(resolve('public/data/paises-2010.json'), 'utf8'),
) as ConjuntoPaises;

/** La ventana de un país, lo que ordena y sus mandos. */
function ventana(id = 'ESP', fecha = '2010-05-15') {
  const pais = paisCompleto(paises, id, 1, { jugador: true });
  const ordenados: CambioPresupuesto[][] = [];
  const vista = vistaImpuestos({
    fuente: () => ({ presupuesto: pais.presupuesto, economia: pais.economia, fecha }),
    ordenar: (cambios) => ordenados.push(cambios),
  });
  document.body.replaceChildren(vista.elemento);
  const raiz = vista.elemento;
  const impuesto = (k: string) => raiz.querySelector<HTMLDetailsElement>(`[data-impuesto="${k}"]`)!;
  const abrir = (k: string) => {
    impuesto(k).open = true;
    impuesto(k).dispatchEvent(new Event('toggle'));
    return impuesto(k);
  };
  const mover = (k: string, n: number, valor: number) => {
    const control = impuesto(k).querySelectorAll<HTMLInputElement>('input[type=range]')[n]!;
    control.value = String(valor);
    control.dispatchEvent(new Event('input', { bubbles: true }));
    control.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const boton = (texto: string, en: Element = raiz) =>
    [...en.querySelectorAll('button')].find((b) => b.textContent!.trim() === texto)!;
  return { pais, vista, raiz, ordenados, impuesto, abrir, mover, boton };
}

describe('la ventana Gobierno › Impuestos (tarea f21-t3)', () => {
  it('cada impuesto, con lo que recauda en dinero y en % del total, y sus tipos', () => {
    const { raiz, impuesto, pais } = ventana();
    expect(pestanasDe('impuestos')[0]).toEqual({ id: 'impuestos', fase: 21 });
    expect(impuesto('iva').textContent).toMatch(/IVA16 % · 7 % · 4 %[\d.]+ M\$ · \d+,\d %/);
    expect(impuesto('irpf').textContent).toContain('de 19,5 % a 43 %');
    expect(raiz.textContent).toMatch(/Recaudas en impuestos[\d.]+ M\$ · 9\d,\d %/);
    expect(raiz.textContent).toContain('Economía sumergida13,0 %');
    // Lo que suman es lo que entra en el presupuesto.
    const bases = basesDeIngresos(pais.economia);
    const tipos = tiposDeLosImpuestos(pais.presupuesto.impuestos);
    const total = Object.entries(bases).reduce((s, [k, b]) => s + b * tipos[k as never], 0);
    expect(total).toBeCloseTo(totalIngresos(pais.presupuesto), -4);
  });

  it('subir el IVA: lo que recaudaría, desde cuándo, y se aprueba', () => {
    const { raiz, ordenados, abrir, mover, boton } = ventana();
    expect(boton('Aprobar los cambios').disabled).toBe(true);
    const iva = abrir('iva');
    mover('iva', 0, 21);
    expect(iva.textContent).toMatch(/\+[\d.]+ M\$ al año\. Vale desde el 1 de junio de 2010/);
    expect(raiz.textContent).toMatch(/Con estos cambios: \+[\d.]+ M\$ al año/);
    boton('Aprobar los cambios').click();
    expect(ordenados[0]).toEqual([
      {
        tipo: 'impuesto',
        impuesto: 'iva',
        valor: { general: 21, reducido: 7, superreducido: 4 },
      },
    ]);
    expect(raiz.querySelector('.cambios-pendientes')!.textContent).toContain(
      'IVA: 21 % · 7 % · 4 %',
    );
    expect(raiz.textContent).toContain('Sin cambios preparados');
  });

  it('avisa cuando subirlo más ya no compensa', () => {
    const { abrir, mover, impuesto } = ventana();
    abrir('sociedades');
    const consejo = () => impuesto('sociedades').querySelector<HTMLElement>('.impuestos__consejo')!;
    expect(consejo().hidden).toBe(true);
    mover('sociedades', 0, 38);
    expect(consejo().textContent).toContain('cerca de su máximo');
    mover('sociedades', 0, 60);
    expect(consejo().textContent).toContain('se recauda menos');
  });

  it('IRPF: todos los tramos a la vez, añadir y quitar tramos, y el sueldo desde el que se aplican', () => {
    const { abrir, mover, boton, ordenados, impuesto } = ventana();
    abrir('irpf');
    expect(impuesto('irpf').querySelectorAll('.impuestos__tramo')).toHaveLength(5);
    mover('irpf', 0, 10);
    expect(impuesto('irpf').textContent).toContain('de 21,5 % a 47,3 %');
    boton('Añadir un tramo', impuesto('irpf')).click();
    expect(impuesto('irpf').querySelectorAll('.impuestos__tramo')).toHaveLength(6);
    expect(boton('Añadir un tramo', impuesto('irpf')).disabled).toBe(true);
    const desde = impuesto('irpf').querySelector<HTMLInputElement>('.impuestos__desde')!;
    desde.value = '20000';
    desde.dispatchEvent(new Event('change'));
    expect(impuesto('irpf').textContent).toContain('Los primeros 20.000 $ de cada sueldo no pagan');
    boton('Aprobar los cambios').click();
    const [cambio] = ordenados[0]!;
    expect(cambio).toMatchObject({ tipo: 'impuesto', impuesto: 'irpf' });
    expect((cambio as { valor: unknown[] }).valor).toHaveLength(6);
    // Vale en enero.
    expect(document.querySelector('.cambios-pendientes')!.textContent).toContain(
      '1 de enero de 2011',
    );
  });

  it('crear uno que no existe y quitar uno que sí', () => {
    const { abrir, boton, ordenados, impuesto, raiz } = ventana();
    boton('Tasa de carbono').click();
    expect(impuesto('carbono').textContent).toMatch(
      /20 \$\/t.*Vale desde el 1 de diciembre de 2010/,
    );
    abrir('alcohol');
    boton('Quitar este impuesto', impuesto('alcohol')).click();
    expect(impuesto('alcohol').textContent).toContain('Se quita');
    boton('Aprobar los cambios').click();
    expect(ordenados[0]).toEqual([
      { tipo: 'crearImpuesto', impuesto: 'carbono', valor: 20 },
      { tipo: 'quitarImpuesto', impuesto: 'alcohol' },
    ]);
    const pendientes = raiz.querySelector('.cambios-pendientes')!.textContent!;
    expect(pendientes).toContain('Impuesto nuevo, Tasa de carbono: 20 $/t');
    expect(pendientes).toContain('Se quita: Alcohol');
    // Ya pedido, no se ofrece otra vez.
    expect(boton('Tasa de carbono')).toBeUndefined();
  });

  it('lo que dice que recaudaría es lo que recauda al aplicarlo', () => {
    const { pais } = ventana();
    const valor = { general: 21, reducido: 10, superreducido: 4 };
    const bases = basesDeIngresos(pais.economia);
    const previsto = recaudacionCon('iva', valor, pais.presupuesto.impuestos, bases);
    const antes = tiposDeLosImpuestos(pais.presupuesto.impuestos).consumo * bases.consumo;
    const deAntes = recaudacionCon(
      'iva',
      pais.presupuesto.impuestos.iva,
      pais.presupuesto.impuestos,
      bases,
    );
    pais.presupuesto.impuestos.iva = valor;
    const despues = tiposDeLosImpuestos(pais.presupuesto.impuestos).consumo * bases.consumo;
    expect(despues - antes).toBeCloseTo(previsto - deAntes, -2);
  });

  it('todos los impuestos tienen icono, nombre y explicación, y suenan al cambiarlos (tarea f21-t4)', () => {
    for (const k of IMPUESTOS) {
      expect(NOMBRES_ICONOS, k).toContain(ICONO_IMPUESTO[k]);
      expect(t(`juego.impuestos.nombres.${k}`)).not.toContain('juego.');
      expect(t(`juego.impuestos.ayudas.${k}`)).not.toContain('juego.');
    }
    expect(new Set(Object.values(ICONO_IMPUESTO)).size).toBeGreaterThan(IMPUESTOS.length / 2);
    const sonidos: string[] = [];
    sonidosDeComponentes((efecto) => sonidos.push(efecto));
    try {
      const { abrir, mover, boton } = ventana();
      abrir('iva');
      mover('iva', 0, 21);
      mover('iva', 0, 10);
      boton('Aprobar los cambios').click();
      expect(sonidos).toEqual(
        expect.arrayContaining(['impuestoSube', 'impuestoBaja', 'impuestoAprobado']),
      );
    } finally {
      sonidosDeComponentes(null);
    }
  });
});
