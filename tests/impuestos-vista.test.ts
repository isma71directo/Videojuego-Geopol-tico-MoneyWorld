// @vitest-environment happy-dom
/** La ventana Gobierno › Impuestos (tareas f21-t3 y f21-t4). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NOMBRES_ICONOS } from '../src/av/iconos';
import type { ConjuntoPaises } from '../src/datos/paises';
import { t } from '../src/i18n';
import {
  DEFINICIONES,
  delMinisterio,
  IMPUESTOS,
  tiposDeLosImpuestos,
  propuestaDe,
  recaudacionCon,
} from '../src/sim/impuestos';
import { mesaVacia } from '../src/sim/medidas';
import type { Gabinete } from '../src/sim/ministros';
import type { CambioImpuesto } from '../src/sim/parlamento';
import {
  basesDeIngresos,
  MINISTERIOS,
  recaudaMinisterio,
  totalIngresos,
  type CambioPresupuesto,
  type Ministerio,
} from '../src/sim/presupuesto';
import { sonidosDeComponentes } from '../src/ui/componentes/sonidos';
import { ICONO_IMPUESTO, impuestosPresentados, vistaImpuestos } from '../src/ui/impuestos-vista';
import { anotarOrdenados } from '../src/ui/presupuesto-editable';
import { pestanasDe } from '../src/ui/secciones';
import { paisCompleto } from './ayudas/pais-completo';

const paises = JSON.parse(
  readFileSync(resolve('public/data/paises-2010.json'), 'utf8'),
) as ConjuntoPaises;

/** La ventana de un país, lo que ordena y sus mandos. */
function ventana(
  id = 'ESP',
  fecha = '2010-05-15',
  ministerio?: Ministerio,
  { vota = true, registra }: { vota?: boolean; registra?: string } = {},
) {
  const camara = { escanos: 350, mayoria: 0, vota, cansancio: 0 };
  const mesa = mesaVacia();
  const pais = paisCompleto(paises, id, 1, { jugador: true });
  const ordenados: CambioPresupuesto[][] = [];
  const vista = vistaImpuestos({
    fuente: () => ({
      presupuesto: pais.presupuesto,
      economia: pais.economia,
      fecha,
      popularidad: 45,
      camara,
      ...(mesa.tramites.length > 0 ? { gabinete: { mesa } as Gabinete } : {}),
    }),
    // (Como la pantalla cuando el motor responde: aprobado, o registrado para votarse un día.)
    ordenar: (cambios) => {
      ordenados.push(cambios);
      const suyos = cambios as CambioImpuesto[];
      if (registra) {
        mesa.tramites = [{ id: 't1', via: 'impuestos', cambios: suyos, fecha, vota: registra }];
      } else anotarOrdenados(fecha, pais.economia.nivelRenta, cambios);
      impuestosPresentados({ cambios: suyos, ...(registra ? { vota: registra } : {}) });
    },
    ministerio,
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
    expect(impuesto('iva').textContent).toMatch(/IVA16 % · 7 % · 4 %todos[\d.]+ M\$ · \d+,\d %/);
    expect(impuesto('irpf').textContent).toContain('de 19,5 % a 43 %');
    expect(raiz.textContent).toMatch(/Recaudación por impuestos[\d.]+ M\$ · 9\d,\d %/);
    expect(raiz.textContent).toContain('Economía sumergida13,0 %');
    // Lo que suman es lo que entra en el presupuesto.
    const bases = basesDeIngresos(pais.economia);
    const tipos = tiposDeLosImpuestos(pais.presupuesto.impuestos);
    const total = Object.entries(bases).reduce((s, [k, b]) => s + b * tipos[k as never], 0);
    expect(total).toBeCloseTo(totalIngresos(pais.presupuesto), -4);
  });

  it('subir el IVA: lo que recaudaría, desde cuándo, y se aprueba', () => {
    const { raiz, ordenados, abrir, mover, boton } = ventana();
    expect(boton('Registrar la ley').disabled).toBe(true);
    const iva = abrir('iva');
    mover('iva', 0, 21);
    expect(iva.textContent).toMatch(/\+[\d.]+ M\$ al año\. Entra en vigor el 1 de junio de 2010/);
    expect(raiz.textContent).toMatch(/Con estos cambios: \+[\d.]+ M\$ al año/);
    boton('Registrar la ley').click();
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

  it('antes de votar se ve cómo irían los votos, y cuanto más sube, menos (tarea f24-t3)', () => {
    const { raiz, abrir, mover } = ventana();
    const votos = () => raiz.querySelector('.votos')?.textContent ?? '';
    expect(votos()).toBe('');
    abrir('iva');
    mover('iva', 0, 17);
    expect(votos()).toMatch(/\d+ a favor · \d+ en contra · \d+ indecisosProbabilidad: 100 %/);
    expect(votos()).toMatch(
      /Si se aprueba: −[\d,]+ puntos de popularidad\. Si se rechaza: −[\d,]+ puntos/,
    );
    mover('iva', 0, 28);
    expect(votos()).toContain('Probabilidad: 0 %');
  });

  it('al registrarla se dice cuándo se vota, y mientras tanto no se puede tocar (tarea f34-a2)', () => {
    const { raiz, abrir, impuesto, mover, boton, ordenados } = ventana(
      'ESP',
      '2010-07-15',
      undefined,
      { registra: '2010-08-16' },
    );
    abrir('iva');
    mover('iva', 0, 28);
    expect(raiz.textContent).toContain('Se votará el 16 de agosto de 2010');
    boton('Registrar la ley').click();
    expect(ordenados).toHaveLength(1);
    // Aún no vale nada.
    expect(raiz.querySelector('.cambios-pendientes')).toBeNull();
    expect(raiz.textContent).toContain('Ley registrada: se vota el 16 de agosto de 2010');
    expect(raiz.textContent).toContain('Sin cambios preparados');
    expect(impuesto('iva').textContent).toContain('En trámite: se vota el 16 de agosto de 2010');
    expect(impuesto('iva').querySelector('input')).toBeNull();
    expect(abrir('tabaco').querySelector('input')).not.toBeNull();
  });

  it('donde no se vota, se aprueba por decreto', () => {
    const { raiz, abrir, mover, boton } = ventana('ESP', '2010-08-15', undefined, { vota: false });
    abrir('iva');
    mover('iva', 0, 21);
    expect(raiz.querySelector('.votos')!.textContent).toContain('Por decreto, sin votación: −');
    expect(boton('Aprobar por decreto').disabled).toBe(false);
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
    expect(impuesto('irpf').textContent).toContain(
      'Los primeros 20.000 $ de cada sueldo están exentos',
    );
    boton('Registrar la ley').click();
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
      /20 \$\/t.*Entra en vigor el 1 de diciembre de 2010/,
    );
    abrir('alcohol');
    boton('Suprimir este impuesto', impuesto('alcohol')).click();
    expect(impuesto('alcohol').textContent).toContain('Se suprime');
    boton('Registrar la ley').click();
    expect(ordenados[0]).toEqual([
      { tipo: 'crearImpuesto', impuesto: 'carbono', valor: 20 },
      { tipo: 'quitarImpuesto', impuesto: 'alcohol' },
    ]);
    const pendientes = raiz.querySelector('.cambios-pendientes')!.textContent!;
    expect(pendientes).toContain('Nuevo impuesto, Tasa de carbono: 20 $/t');
    expect(pendientes).toContain('Supresión del impuesto: Alcohol');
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
    expect(new Set(Object.values(ICONO_IMPUESTO)).size).toBe(IMPUESTOS.length);
    const sonidos: string[] = [];
    sonidosDeComponentes((efecto) => sonidos.push(efecto));
    try {
      const { abrir, mover, boton } = ventana();
      abrir('iva');
      mover('iva', 0, 21);
      mover('iva', 0, 10);
      boton('Registrar la ley').click();
      expect(sonidos).toEqual(
        expect.arrayContaining(['impuestoSube', 'impuestoBaja', 'impuestoAprobado']),
      );
    } finally {
      sonidosDeComponentes(null);
    }
  });
});

describe('los impuestos de cada ministerio y los filtros (tarea f24-t2)', () => {
  const vistos = (raiz: Element) =>
    [...raiz.querySelectorAll<HTMLElement>('[data-impuesto]')].map((d) => d.dataset.impuesto!);
  const filtrar = (raiz: Element, n: number, valor: string) => {
    const control = raiz.querySelectorAll<HTMLSelectElement>('.impuestos__elegir')[n]!;
    control.value = valor;
    control.dispatchEvent(new Event('change', { bubbles: true }));
  };

  it('cada ministerio tiene su pestaña, solo con los suyos, y cambia lo mismo que Hacienda', () => {
    for (const m of MINISTERIOS) {
      if (m === 'presidencia') continue;
      expect(pestanasDe(`ministerio-${m}`).map((p) => p.id)).toContain('impuestos');
    }
    const { raiz, abrir, mover, boton, ordenados, pais, impuesto } = ventana(
      'ESP',
      '2010-05-15',
      'sanidad',
    );
    expect(vistos(raiz).sort()).toEqual(['alcohol', 'copagoSanitario', 'tabaco']);
    expect(raiz.querySelector('.impuestos__filtros')).toBeNull();
    expect(raiz.textContent).toContain('Recaudación de este ministerio');
    expect(boton('Bebidas azucaradas')).toBeDefined();
    expect(boton('Peajes')).toBeUndefined();
    abrir('copagoSanitario');
    const servicio = () => impuesto('copagoSanitario').querySelector('.impuestos__servicio')!;
    expect(servicio().textContent).toBe('Aumentarlo empeora el servicio de Sanidad.');
    mover('copagoSanitario', 0, 40);
    // Se avisa antes de aprobarlo de lo que le hace al servicio.
    expect(servicio().textContent).toMatch(/Servicio de Sanidad: −\d,\d puntos/);
    boton('Registrar la ley').click();
    expect(ordenados[0]).toEqual([{ tipo: 'impuesto', impuesto: 'copagoSanitario', valor: 40 }]);
    // Y también se ve en Hacienda, pero no en otro ministerio.
    const enCamino = (ministerio?: Ministerio) => {
      const vista = vistaImpuestos({
        fuente: () => ({
          presupuesto: pais.presupuesto,
          economia: pais.economia,
          fecha: '2010-05-15',
        }),
        ordenar: () => undefined,
        ministerio,
      });
      return vista.elemento.querySelector('.cambios-pendientes')?.textContent ?? '';
    };
    expect(enCamino()).toContain('Copago sanitario');
    expect(enCamino('economia')).toContain('Copago sanitario');
    expect(enCamino('interior')).toBe('');
  });

  it('lo que recaudan todos los ministerios es lo que recaudan todos los impuestos', () => {
    const { pais } = ventana();
    const { impuestos } = pais.presupuesto;
    const bases = basesDeIngresos(pais.economia);
    const tipos = tiposDeLosImpuestos(impuestos);
    const total = Object.entries(bases).reduce(
      (s, [k, b]) => s + b * (tipos[k as never] - impuestos.resto[k as never]),
      0,
    );
    const suma = MINISTERIOS.reduce(
      (s, m) => s + recaudaMinisterio(pais.presupuesto, pais.economia, m),
      0,
    );
    expect(suma / total).toBeCloseTo(1, 10);
    expect(MINISTERIOS.flatMap(delMinisterio)).toHaveLength(IMPUESTOS.length);
  });

  it('se filtran por nombre (sin mirar las tildes), ministerio, clase, quién paga y los que se tienen', () => {
    const { raiz, vista, boton } = ventana();
    const todos = vistos(raiz).length;
    expect(todos).toBeGreaterThan(35);
    const buscar = raiz.querySelector<HTMLInputElement>('.impuestos__buscar')!;
    const escribir = (texto: string) => {
      buscar.value = texto;
      buscar.dispatchEvent(new Event('input', { bubbles: true }));
    };
    escribir('MATRICULACION');
    expect(vistos(raiz)).toEqual(['matriculacion']);
    // Al ponerse al día cada mes, el filtro y lo escrito siguen ahí.
    vista.actualizar();
    expect(raiz.querySelector('.impuestos__buscar')).toBe(buscar);
    expect(vistos(raiz)).toEqual(['matriculacion']);
    escribir('zzz');
    expect(raiz.textContent).toContain('Ningún impuesto coincide con la búsqueda.');
    escribir('');
    filtrar(raiz, 0, 'transportes');
    expect(
      vistos(raiz).every((k) => DEFINICIONES[k as never]['ministerio'] === 'transportes'),
    ).toBe(true);
    filtrar(raiz, 0, '');
    filtrar(raiz, 1, 'multa');
    expect(vistos(raiz)).toEqual(['multasTrafico']);
    expect(boton('Sanciones a grandes empresas')).toBeDefined();
    filtrar(raiz, 1, '');
    filtrar(raiz, 2, 'conductores');
    expect(vistos(raiz)).toEqual(expect.arrayContaining(['carburantes', 'peajes']));
    filtrar(raiz, 2, '');
    filtrar(raiz, 3, 'crear');
    expect(vistos(raiz)).toEqual([]);
    boton('Envases de plástico').click();
    expect(vistos(raiz)).toEqual(['plasticos']);
    filtrar(raiz, 3, 'tengo');
    expect(raiz.textContent).not.toContain('Impuestos que no existen en el país');
  });

  it('lo que se propone al crear uno es un tipo razonable', () => {
    for (const k of IMPUESTOS) {
      expect(propuestaDe(k), k).toBeGreaterThan(0);
      expect(propuestaDe(k), k).toBeLessThan(DEFINICIONES[k].pico / 2);
    }
  });
});
