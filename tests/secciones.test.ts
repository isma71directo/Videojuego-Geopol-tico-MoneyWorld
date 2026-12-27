// @vitest-environment happy-dom
/** Las secciones del gobierno y el despacho central (ajuste f7-a4 y Fase 22). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import roadmapJson from '../roadmap.json';
import { NOMBRES_ICONOS } from '../src/av/iconos';
import { t } from '../src/i18n';
import type { ConjuntoPaises } from '../src/datos/paises';
import {
  INDICADORES,
  indicadoresDe,
  panelAccesos,
  panelIndicadores,
  panelPendientes,
  tendenciaDe,
} from '../src/ui/cuadro-mando';
import {
  abrirElemento,
  cerrarDespacho,
  crearCarril,
  despachoAbierto,
  prepararDespacho,
} from '../src/ui/despacho';
import {
  APARTADOS,
  MINISTERIOS,
  NOMBRES_FASES,
  PREFIJO_MINISTERIO,
  SECCIONES,
  contenidoPestana,
  etiquetaConAtajo,
  iconoElemento,
  ministerioDe,
  nombreElemento,
  pestanasDe,
  ponerContenidoPestana,
  tituloElemento,
  tituloPestana,
  versionDeFase,
} from '../src/ui/secciones';
import { paisCompleto } from './ayudas/pais-completo';

const paises = JSON.parse(
  readFileSync(resolve('public/data/paises-2010.json'), 'utf8'),
) as ConjuntoPaises;

interface FaseRoadmap {
  id: string;
  nombre: string;
  version: string;
}
const roadmap = roadmapJson as unknown as { fases: FaseRoadmap[] };
const fase = (n: number): FaseRoadmap | undefined =>
  roadmap.fases.find((f) => f.id === `fase-${n}`);

/** Un texto existe si t() no devuelve la propia clave ni deja marcas sin sustituir. */
const existe = (texto: string, clave: string): boolean => texto !== clave && !/\{\w+\}/.test(texto);

function tecla(destino: EventTarget, key: string, extra: KeyboardEventInit = {}): KeyboardEvent {
  const evento = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...extra });
  destino.dispatchEvent(evento);
  return evento;
}

const todosLosElementos = (): string[] => APARTADOS.flatMap((a) => a.elementos);

describe('secciones: configuración (ajuste f7-a4)', () => {
  it('8 apartados sin «Más», cada uno con su tecla, que está en su nombre', () => {
    expect(APARTADOS.map((a) => a.id)).toEqual([
      'gobierno',
      'ministerios',
      'politica',
      'economia',
      'mundo',
      'ejercito',
      'investigacion',
      'informes',
    ]);
    const teclas = APARTADOS.map((a) => a.tecla);
    expect(new Set(teclas).size).toBe(teclas.length);
    // Teclas que ya usa el mapa: M (silencio), C (capas) y F (medidor).
    for (const ocupada of ['m', 'c', 'f']) expect(teclas).not.toContain(ocupada);
    for (const apartado of APARTADOS) {
      const nombre = t(`juego.secciones.apartados.${apartado.id}`);
      expect(nombre).not.toBe('Más');
      expect(nombre.toLowerCase(), apartado.id).toContain(apartado.tecla);
      expect(NOMBRES_ICONOS, apartado.id).toContain(apartado.icono);
    }
  });

  it('Gobierno y Ministerios van separados: 19 ministerios con su propia ventana', () => {
    const gobierno = APARTADOS.find((a) => a.id === 'gobierno')!;
    expect(gobierno.elementos).toEqual([
      'presidencia',
      'consejo',
      'reuniones',
      'presupuesto',
      'impuestos',
    ]);
    const ministerios = APARTADOS.find((a) => a.id === 'ministerios')!;
    expect(ministerios.elementos).toHaveLength(19);
    expect(MINISTERIOS.size).toBe(20);
    for (const elemento of ministerios.elementos) {
      expect(elemento.startsWith(PREFIJO_MINISTERIO), elemento).toBe(true);
      expect(ministerioDe(elemento), elemento).not.toBeNull();
    }
    // Cada elemento está en un solo apartado.
    const todos = todosLosElementos();
    expect(new Set(todos).size).toBe(todos.length);
  });

  it('cada elemento tiene icono, nombre, título y textos en todas sus pestañas', () => {
    for (const elemento of todosLosElementos()) {
      const icono = iconoElemento(elemento);
      expect(icono, elemento).not.toBeNull();
      expect(NOMBRES_ICONOS, elemento).toContain(icono);
      expect(existe(nombreElemento(elemento), elemento)).toBe(true);
      expect(existe(tituloElemento(elemento), elemento)).toBe(true);
      const pestanas = pestanasDe(elemento);
      expect(pestanas.length, elemento).toBeGreaterThan(0);
      for (const pestana of pestanas) {
        const texto = contenidoPestana(elemento, pestana).querySelector('.seccion__texto')!;
        expect(existe(texto.textContent!, pestana.id), `${elemento}.${pestana.id}`).toBe(true);
        expect(tituloPestana(elemento, pestana.id), elemento).not.toContain('juego.');
      }
    }
    expect(tituloElemento('ministerio-sanidad')).toBe('Ministerio de Sanidad');
  });

  it('cada ministerio: resumen, presupuesto, impuestos, leyes, acciones e infraestructuras si las tiene', () => {
    expect(pestanasDe('ministerio-sanidad').map((p) => p.id)).toEqual([
      'resumen',
      'presupuesto',
      'impuestos',
      'leyes',
      'acciones',
      'infraestructuras',
    ]);
    expect(pestanasDe('ministerio-trabajo').map((p) => p.id)).not.toContain('infraestructuras');
    // Las acciones de los ministerios llegan juntas (Fase 33), también las de Cultura y Deporte.
    for (const elemento of ['ministerio-sanidad', 'ministerio-cultura'] as const) {
      expect(pestanasDe(elemento).find((p) => p.id === 'acciones')!.fase).toBe(33);
    }
    // Si algo no tiene fase todavía, se dice así, sin inventar una.
    const sinFase = { id: 'acciones', fase: null };
    expect(contenidoPestana('ministerio-cultura', sinFase).textContent).toContain(
      'Todavía no tiene una fase asignada',
    );
  });

  it('la fase de cada pestaña existe en la hoja de ruta, con su nombre y su versión', () => {
    for (const elemento of todosLosElementos()) {
      for (const pestana of pestanasDe(elemento)) {
        if (pestana.fase === null) continue;
        const enRoadmap = fase(pestana.fase);
        expect(enRoadmap, `${elemento}.${pestana.id}`).toBeDefined();
        expect(NOMBRES_FASES[String(pestana.fase)]).toBe(enRoadmap!.nombre);
        expect(versionDeFase(pestana.fase)).toBe(enRoadmap!.version);
        expect(pestana.fase).toBeGreaterThan(7);
      }
    }
  });

  it('subraya la letra del atajo en el nombre', () => {
    const [antes, letra, despues] = etiquetaConAtajo('Ministerios', 'i');
    expect(antes).toBe('M');
    expect((letra as HTMLElement).outerHTML).toBe('<u>i</u>');
    expect(despues).toBe('nisterios');
    expect(etiquetaConAtajo('Sin letra', 'z')).toEqual(['Sin letra']);
  });
});

describe('el despacho central (tarea f22-t1)', () => {
  let carrilActual: ReturnType<typeof crearCarril> | null = null;
  afterEach(() => {
    carrilActual?.destruir();
    carrilActual = null;
    cerrarDespacho(true);
    prepararDespacho({});
    ponerContenidoPestana('ministerio-sanidad', 'presupuesto', null);
    document.body.replaceChildren();
  });

  function carril(): ReturnType<typeof crearCarril> {
    carrilActual = crearCarril();
    document.body.appendChild(carrilActual.elemento);
    return carrilActual;
  }
  const apartado = (id: string): HTMLButtonElement =>
    document.querySelector<HTMLButtonElement>(`[data-apartado="${id}"]`)!;
  const elementos = (): HTMLButtonElement[] => [
    ...document.querySelectorAll<HTMLButtonElement>('.despacho__elemento'),
  ];
  const elegir = (id: string): void =>
    elementos()
      .find((b) => b.dataset.elemento === id)!
      .click();

  it('un clic en un apartado abre el despacho con su lista; otro clic lo cierra', () => {
    carril();
    expect(document.querySelectorAll('.carril__apartado')).toHaveLength(8);
    expect(despachoAbierto()).toBeNull();
    apartado('ministerios').click();
    expect(despachoAbierto()!.actual).toBe('ministerio-economia');
    expect(apartado('ministerios').getAttribute('aria-pressed')).toBe('true');
    expect(elementos()).toHaveLength(19);
    expect(document.querySelector('.despacho__apartado')!.textContent).toBe('Ministerios');
    apartado('ministerios').click();
    expect(despachoAbierto()).toBeNull();
    expect(apartado('ministerios').getAttribute('aria-pressed')).toBe('false');
  });

  it('todo se abre en el mismo despacho y se llega a todo desde el carril y la lista', () => {
    carril();
    const vistos: string[] = [];
    for (const { id } of APARTADOS) {
      apartado(id).click();
      for (const elemento of elementos().map((b) => b.dataset.elemento!)) {
        elegir(elemento);
        expect(document.querySelectorAll('.despacho')).toHaveLength(1);
        expect(despachoAbierto()!.actual).toBe(elemento);
        expect(document.querySelector('.despacho__titulo')!.textContent).toBe(
          tituloElemento(elemento),
        );
        vistos.push(elemento);
      }
    }
    expect(vistos).toEqual(todosLosElementos());
    expect(abrirElemento('no-existe')).toBeNull();
  });

  it('se abre por la pestaña que ya tiene contenido y recuerda lo último que se miró', () => {
    ponerContenidoPestana('ministerio-sanidad', 'presupuesto', () => {
      const p = document.createElement('p');
      p.textContent = 'El presupuesto de verdad';
      return p;
    });
    carril();
    const despacho = abrirElemento('ministerio-sanidad')!;
    const pestana = (): string =>
      despacho.elemento.querySelector('[role="tab"][aria-selected="true"]')!.textContent!.trim();
    expect(pestana()).toBe('Presupuesto');
    expect(despacho.cuerpo.textContent).toContain('El presupuesto de verdad');
    // Las que aún no tienen nada, más apagadas.
    expect(despacho.elemento.querySelectorAll('.pestanas__pestana--vacia')).toHaveLength(5);
    [...despacho.elemento.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
      .find((b) => b.textContent!.includes('Leyes'))!
      .click();
    apartado('economia').click();
    apartado('ministerios').click();
    expect(despachoAbierto()!.actual).toBe('ministerio-sanidad');
    expect(pestana()).toBe('Leyes');
    // Y se puede ir a una pestaña concreta.
    abrirElemento('ministerio-sanidad', 'acciones');
    expect(pestana()).toBe('Acciones');
  });

  it('con el teclado: la letra abre el despacho, las flechas recorren la lista y Escape lo cierra', () => {
    const c = carril();
    apartado('gobierno').focus();
    expect(c.alTeclear(tecla(document.body, 'g'))).toBe(true);
    expect(despachoAbierto()!.actual).toBe('presidencia');
    expect(document.activeElement).toBe(elementos()[0]);
    tecla(document.activeElement!, 'ArrowDown');
    expect(document.activeElement).toBe(elementos()[1]);
    tecla(document.activeElement!, 'End');
    expect(document.activeElement).toBe(elementos()[4]);
    tecla(document.activeElement!, 'Escape');
    expect(despachoAbierto()).toBeNull();
    // Otra letra cambia de apartado; la misma lo cierra.
    c.alTeclear(tecla(document.body, 'j'));
    expect(despachoAbierto()!.actual).toBe('secretos');
    c.alTeclear(tecla(document.body, 'v'));
    expect(despachoAbierto()!.actual).toBe('investigacion');
    c.alTeclear(tecla(document.body, 'V'));
    expect(despachoAbierto()).toBeNull();
    // Con Ctrl, otra letra o escribiendo en un campo, no hace nada; con un deslizador, sí.
    expect(c.alTeclear(tecla(document.body, 'g', { ctrlKey: true }))).toBe(false);
    expect(c.alTeclear(tecla(document.body, 'x'))).toBe(false);
    const campo = document.createElement('input');
    document.body.appendChild(campo);
    expect(c.alTeclear(tecla(campo, 'g'))).toBe(false);
    campo.type = 'range';
    expect(c.alTeclear(tecla(campo, 'g'))).toBe(true);
  });

  it('avisa del mapa que tapa, enseña el lateral y sus accesos llevan a cada sitio', () => {
    const tapados: number[] = [];
    prepararDespacho({
      alCambiar: (tapado) => tapados.push(tapado),
      lateral: (elemento) => [panelAccesos(elemento)],
    });
    carril();
    abrirElemento('presupuesto');
    const accesos = (): string[] =>
      [...document.querySelectorAll<HTMLElement>('.mando__accesos button')].map(
        (b) => b.dataset.ir!,
      );
    expect(accesos()).toContain('impuestos');
    expect(accesos()).not.toContain('presupuesto');
    document.querySelector<HTMLButtonElement>('[data-ir="ministerio-economia/deuda"]')!.click();
    expect(despachoAbierto()!.actual).toBe('ministerio-economia');
    expect(
      document.querySelector('.despacho [role="tab"][aria-selected="true"]')!.textContent,
    ).toContain('Deuda y Tesoro');
    cerrarDespacho();
    expect(tapados.at(-1)).toBe(0);
  });

  it('el Consejo de Ministros lleva a cada ministerio', () => {
    abrirElemento('consejo', 'ministerios');
    const tarjetas = document.querySelectorAll<HTMLButtonElement>('.seccion__ministerios button');
    expect(tarjetas).toHaveLength(20);
    tarjetas[1]!.click();
    expect(despachoAbierto()!.actual).toBe('ministerio-economia');
    // Las secciones de una sola pestaña no llevan barra de pestañas.
    expect(abrirElemento('presupuesto')!.cuerpo.querySelector('[role="tablist"]')).toBeNull();
    expect(SECCIONES.has('presupuesto')).toBe(true);
  });
});

describe('las cifras del país (tareas f22-t1 y f22-t2)', () => {
  it('cada cifra dice cómo va y si eso es bueno o malo', () => {
    expect(tendenciaDe([0.2, 0.2, 0.2, 0.25], 0.001)).toBe('sube');
    expect(tendenciaDe([0.2], 0.001)).toBe('igual');
    const pais = paisCompleto(paises, 'ESP', 1, { jugador: true });
    pais.avanzar(12);
    const datos = { ...pais, tesoreria: 4e10, popularidad: 40 };
    const lista = indicadoresDe(datos);
    expect(lista.map((i) => i.id)).toEqual([...INDICADORES]);
    const paro = lista.find((i) => i.id === 'paro')!;
    expect(paro.valor).toMatch(/^\d+,\d %$/);
    if (paro.tendencia !== 'igual')
      expect(paro.tono).toBe(paro.tendencia === 'sube' ? 'mal' : 'bien');
    // España empieza con un déficit grande y su deuda crece.
    expect(lista.find((i) => i.id === 'saldo')!.valor).toMatch(/^−[\d.]+ M\$$/);
    expect(lista.find((i) => i.id === 'deuda')).toMatchObject({ tendencia: 'sube', tono: 'mal' });
    const panel = panelIndicadores(datos);
    expect(panel.querySelectorAll('.mando__fila')).toHaveLength(INDICADORES.length);
    expect(panel.textContent).not.toContain('PIB');
  });

  it('lo pendiente sale con su día, lo más próximo primero', () => {
    expect(panelPendientes([]).textContent).toContain('No hay decisiones pendientes');
    const panel = panelPendientes([
      { cambio: { tipo: 'quitarImpuesto', impuesto: 'alcohol' }, desde: '2010-06-01' },
      {
        cambio: { tipo: 'puestos', ministerio: 'sanidad', cantidad: 1000 },
        desde: '2010-03-01',
      },
    ]);
    const filas = [...panel.querySelectorAll('li')].map((li) => li.textContent!);
    expect(filas[0]).toContain('Sanidad');
    expect(filas[1]).toContain('Alcohol');
  });
});
