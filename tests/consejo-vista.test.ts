/** El Consejo de Ministros en pantalla: orden del día, ministros y Presidencia (tarea f29-t4). */
// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar } from '../src/sim/azar';
import { decidirGobierno, type AccionGobierno } from '../src/sim/gobierno';
import { mesaVacia, type Mesa } from '../src/sim/medidas';
import type { Gabinete } from '../src/sim/ministros';
import { crearPartida, type Partida } from '../src/sim/partida';
import { olvidarConsejo, ordenDelDia, panelDelConsejo } from '../src/ui/consejo-vista';
import { ponerContexto } from '../src/ui/hechos-vista';
import { mirarMinisterio, olvidarNombramientos, vistaMinistros } from '../src/ui/ministros-vista';
import { ponerPaises } from '../src/ui/nombres-gobierno';
import { olvidarPresidencia, vistaPresidencia } from '../src/ui/presidencia-vista';
import { consejoMinistros, resumenMinisterio } from '../src/ui/resumen-ministerio';
import { pendientesDelConsejo } from '../src/ui/tramites-vista';
import { refrescarResumenes, type VistaRefrescable } from '../src/ui/vista-refrescable';

const leer = (ruta: string) => JSON.parse(readFileSync(resolve(ruta), 'utf8'));
const paises = leer('public/data/paises-2010.json') as ConjuntoPaises;
const gobiernos = leer('public/data/gobiernos-2010.json').paises;
const originales: Record<string, Partida> = {};
function nueva(paisId: string): Partida {
  originales[paisId] ??= crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: 3 },
    paises.paises,
    gobiernos,
  );
  return structuredClone(originales[paisId]);
}
const gabineteDe = (partida: Partida): Gabinete =>
  partida.paises[partida.jugador.paisId]!.gabinete!;
const mesaDe = (partida: Partida): Mesa => (gabineteDe(partida).mesa ??= mesaVacia());

/** Una pantalla del Gobierno con el motor detrás: lo que se decide se aplica y se vuelve a pintar. */
function abrir(
  paisId: string,
  vista: (opciones: {
    partida: Partida;
    decidir: (accion: AccionGobierno) => void;
  }) => VistaRefrescable,
  preparar?: (partida: Partida) => void,
) {
  const partida = nueva(paisId);
  preparar?.(partida);
  const decidir = vi.fn((accion: AccionGobierno) => {
    decidirGobierno(partida, accion, crearAzar(5));
    refrescarResumenes();
  });
  const { elemento } = vista({ partida, decidir });
  document.body.replaceChildren(elemento);
  const pulsar = (selector: string): void => {
    const boton = elemento.querySelector<HTMLButtonElement>(selector);
    if (!boton) throw new Error(`No hay «${selector}»`);
    boton.click();
  };
  return { partida, elemento, decidir, pulsar, texto: () => elemento.textContent! };
}
const conPropuesta =
  (
    ley: 'planCiencia' | 'renovables' | 'aplazarObrasAmbientales' | 'luchaFraude',
    ministerio: 'ciencia' | 'energia' | 'medioambiente' | 'economia',
  ) =>
  (partida: Partida): void => {
    mesaDe(partida).propuestas.push({
      id: `p-${ley}`,
      ministerio,
      ley,
      fecha: partida.fecha,
      caduca: '2010-03-01',
    });
  };
/** El texto de los motivos de que algo no se pueda traducir: una clave sin su texto. */
const SIN_TEXTO = /juego\.[a-z]/;

beforeEach(() => {
  document.body.replaceChildren();
  olvidarConsejo();
  olvidarNombramientos();
  olvidarPresidencia();
  ponerContexto({
    nombreDe: (id) => paises.paises[id]!.nombre,
    ciudades: () => [],
    capitalDe: (id) => paises.paises[id]!.capital ?? undefined,
  });
  ponerPaises((id) => ({
    region: paises.paises[id]?.region ?? '',
    regimen: originales[id]?.paises[id]?.gabinete?.regimen ?? null,
  }));
});

describe('el orden del día', () => {
  it('dice lo que puede hacer cada Gobierno según su sistema', () => {
    const poderes = (id: string): string =>
      abrir(id, ordenDelDia).elemento.querySelector('.gob__poderes')!.textContent!;
    expect(poderes('ESP')).toContain('Decreto ley · 30 días');
    expect(poderes('ESP')).toContain('Une ministerios por decreto');
    expect(poderes('USA')).toContain('Orden ejecutiva');
    expect(poderes('USA')).toContain('El Senado confirma');
    expect(poderes('CHE')).toContain('No puede cesar ministros');
    for (const id of ['ESP', 'USA', 'CHN', 'FRA', 'DEU', 'CHE', 'SAU'])
      expect(abrir(id, ordenDelDia).texto()).not.toMatch(SIN_TEXTO);
  });

  it('una propuesta enseña su coste, sus resultados y se puede aprobar', () => {
    const { elemento, pulsar, partida, texto } = abrir(
      'ESP',
      ordenDelDia,
      conPropuesta('planCiencia', 'ciencia'),
    );
    expect(elemento.querySelectorAll('.gob__barra span')).toHaveLength(3);
    expect(texto()).toContain('No necesita una ley');
    const antes = partida.paises.ESP!.leyes?.length ?? 0;
    pulsar('[data-propuesta] .boton--principal');
    expect(partida.paises.ESP!.leyes!.length).toBe(antes + 1);
    expect(elemento.querySelector('[data-propuesta]')).toBeNull();
    expect(texto()).toContain('Ningún ministro ha presentado propuestas');
  });

  it('dice cómo quedan las cuentas: lo que cuesta, lo que trae una vez o lo que ahorra', () => {
    const cuentas = (...x: Parameters<typeof conPropuesta>): string =>
      abrir('ESP', ordenDelDia, conPropuesta(...x)).elemento.querySelector('[data-propuesta]')!
        .textContent!;
    const gasto = cuentas('planCiencia', 'ciencia');
    expect(gasto).toContain('Coste (una sola vez)');
    expect(gasto).toMatch(/El Estado gasta .+ al año más de lo que ingresa\. Esta medida añade/);
    expect(cuentas('luchaFraude', 'economia')).toContain(
      'no reduce el gasto de los años siguientes',
    );
    const recorte = cuentas('aplazarObrasAmbientales', 'medioambiente');
    expect(recorte).toContain('Ahorro cada año');
    expect(recorte).toContain('Servicio, por el recorte−');
    expect(recorte).toMatch(/Este recorte cubre el [\d,]+ % de esa diferencia/);
    // Y quién lo propone: su competencia dice cuánto se puede confiar en él.
    expect(recorte).toMatch(/Competencia: \d+ de 100/);
    for (const texto of [gasto, recorte]) expect(texto).not.toMatch(/juego\.|\{|NaN|undefined/);
  });

  it('con dinero de sobra, un recorte no es urgente', () => {
    const { texto } = abrir('ESP', ordenDelDia, (partida) => {
      const { ingresos } = partida.paises.ESP!.presupuesto!;
      for (const k of Object.keys(ingresos) as (keyof typeof ingresos)[]) ingresos[k] *= 2;
      conPropuesta('aplazarObrasAmbientales', 'medioambiente')(partida);
    });
    expect(texto()).toContain('el recorte no es urgente');
  });

  it('se puede pedir un recorte desde el orden del día y desde el ministerio', () => {
    const { pulsar, decidir, texto } = abrir('ESP', ordenDelDia);
    pulsar('[data-foco="pedir-recorte"]');
    expect(decidir).toHaveBeenLastCalledWith({
      tipo: 'pedir',
      ministerio: 'presidencia',
      recorte: true,
    });
    expect(texto()).toContain('Recortes pedidos a: Presidencia');
  });

  it('una ley se puede llevar por dos vías, con sus fechas y su votación', () => {
    const { elemento, pulsar, partida, decidir, texto } = abrir(
      'ESP',
      ordenDelDia,
      conPropuesta('renovables', 'energia'),
    );
    const vias = [...elemento.querySelectorAll<HTMLElement>('.gob__via')].map((b) => b.dataset.via);
    expect(vias).toEqual(['decretoLey', 'proyecto']);
    pulsar('[data-via="proyecto"]');
    expect(elemento.querySelector('[data-via="proyecto"]')!.getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(texto()).toMatch(/\d+ a favor/);
    pulsar('[data-propuesta] .boton--principal');
    expect(decidir).toHaveBeenLastCalledWith({
      tipo: 'propuesta',
      id: 'p-renovables',
      via: 'proyecto',
    });
    expect(elemento.querySelectorAll('.gob__tramite')).toHaveLength(1);
    expect(pendientesDelConsejo(partida)).toHaveLength(1);
    // Una campaña para explicarla suma votos y cuesta dinero.
    const { tesoreria } = partida.paises.ESP!;
    pulsar(`[data-foco="campana-${mesaDe(partida).tramites[0]!.id}"]`);
    expect(partida.paises.ESP!.tesoreria).toBeLessThan(tesoreria!);
    expect(mesaDe(partida).tramites[0]!.campana).toBeGreaterThan(0);
  });

  it('rechazar molesta al ministro', () => {
    const { pulsar, partida } = abrir('ESP', ordenDelDia, conPropuesta('planCiencia', 'ciencia'));
    const { lealtad } = gabineteDe(partida).ministros.ciencia;
    pulsar('[data-foco="no-p-planCiencia"]');
    expect(gabineteDe(partida).ministros.ciencia.lealtad).toBeLessThan(lealtad);
  });

  it('dos ministros en desacuerdo: se da la razón a uno y el otro pierde lealtad', () => {
    const { pulsar, partida, elemento } = abrir('ESP', ordenDelDia, (p) => {
      mesaDe(p).choques.push({
        id: 'c1',
        tema: 'gasto',
        a: 'economia',
        b: 'sanidad',
        fecha: p.fecha,
        caduca: '2010-02-20',
      });
    });
    const antes = gabineteDe(partida).ministros.sanidad.lealtad;
    pulsar('[data-foco="choque-c1-a"]');
    expect(gabineteDe(partida).ministros.sanidad.lealtad).toBeLessThan(antes);
    expect(elemento.querySelector('[data-choque]')).toBeNull();
  });

  it('las propuestas se pliegan y el lateral abre la suya', () => {
    const { elemento, partida } = abrir('ESP', ordenDelDia, (p) => {
      conPropuesta('planCiencia', 'ciencia')(p);
      conPropuesta('renovables', 'energia')(p);
    });
    const abierta = (): string | undefined =>
      elemento.querySelector('[aria-expanded="true"]')?.closest<HTMLElement>('[data-propuesta]')
        ?.dataset.propuesta;
    expect(abierta()).toBe('p-planCiencia');
    const lateral = panelDelConsejo(partida)!;
    const botones = lateral.querySelectorAll<HTMLButtonElement>('button');
    expect(botones).toHaveLength(2);
    botones[1]!.click();
    refrescarResumenes();
    expect(abierta()).toBe('p-renovables');
    elemento.querySelector<HTMLButtonElement>('[aria-expanded="true"]')!.click();
    expect(abierta()).toBeUndefined();
    expect(panelDelConsejo(nueva('ESP'))).toBeNull();
  });
});

describe('los ministros', () => {
  it('se cesa a uno y se nombra a otro entre ocho, viendo antes lo que pasaría', () => {
    const { elemento, pulsar, partida, texto } = abrir('ESP', vistaMinistros);
    expect(elemento.querySelectorAll('.gob__lista button')).toHaveLength(20);
    pulsar('[data-ministerio="sanidad"]');
    const candidatos = elemento.querySelectorAll<HTMLButtonElement>('.gob__candidatos button');
    expect(candidatos).toHaveLength(8);
    expect(elemento.querySelector('.gob__prevision')).toBeNull();
    const semilla = Number(candidatos[2]!.dataset.candidato);
    candidatos[2]!.click();
    expect(elemento.querySelector('.gob__prevision')!.textContent).toMatch(/Popularidad.*puntos/);
    // Preparar no cambia nada.
    expect(gabineteDe(partida).ministros.sanidad.semilla).not.toBe(semilla);
    pulsar('[data-foco="nombrar"]');
    expect(gabineteDe(partida).ministros.sanidad.semilla).toBe(semilla);
    expect(elemento.querySelector('.gob__prevision')).toBeNull();
    expect(texto()).toContain('Recién llegado');
    expect(texto()).not.toMatch(SIN_TEXTO);
  });

  it('se preparan varios y se conservan al pasar el mes; se pueden quitar', () => {
    const { elemento, pulsar, decidir } = abrir('ESP', vistaMinistros);
    for (const m of ['sanidad', 'defensa', 'interior', 'justicia']) {
      pulsar(`[data-ministerio="${m}"]`);
      pulsar('.gob__candidatos button');
    }
    refrescarResumenes();
    expect(elemento.querySelectorAll('.gob__rinden li')).toHaveLength(4);
    expect(elemento.querySelector('.gob__porque')!.textContent).toContain('remodelación');
    pulsar('.gob__quitar');
    expect(elemento.querySelectorAll('.gob__rinden li')).toHaveLength(3);
    pulsar('[data-foco="nombrar"]');
    expect(decidir.mock.calls[0]![0]).toMatchObject({ tipo: 'nombrar' });
    expect((decidir.mock.calls[0]![0] as { cambios: unknown[] }).cambios).toHaveLength(3);
  });

  it('en Suiza no se puede cesar a nadie', () => {
    const { elemento, texto } = abrir('CHE', vistaMinistros);
    expect(elemento.querySelector('.gob__candidatos')).toBeNull();
    expect(texto()).toContain('no permiten cesar a los ministros');
  });

  it('desde un ministerio se abre con el suyo', () => {
    mirarMinisterio('defensa');
    const { elemento } = abrir('ESP', vistaMinistros);
    expect(elemento.querySelector<HTMLElement>('[aria-pressed="true"]')!.dataset.ministerio).toBe(
      'defensa',
    );
  });
});

describe('Presidencia', () => {
  it('se fijan como mucho dos prioridades y no se cambian en seis meses', () => {
    const { pulsar, partida, elemento, texto } = abrir('ESP', vistaPresidencia);
    for (const m of ['sanidad', 'educacion', 'defensa']) pulsar(`[data-foco="prioridad-${m}"]`);
    pulsar('[data-foco="prioridades"]');
    expect(gabineteDe(partida).prioridades!.ministerios).toEqual(['defensa', 'educacion']);
    expect(texto()).toContain('Se podrán cambiar desde el');
    expect(
      elemento.querySelector<HTMLButtonElement>('[data-foco="prioridad-sanidad"]')!.disabled,
    ).toBe(true);
  });

  it('una campaña cuesta dinero y no se repite enseguida', () => {
    const { pulsar, partida, elemento } = abrir('ESP', vistaPresidencia);
    const { tesoreria } = partida.paises.ESP!;
    pulsar('[data-foco="campana-sanidad"]');
    pulsar('[data-foco="hacer-campana"]');
    expect(partida.paises.ESP!.tesoreria).toBeLessThan(tesoreria!);
    expect(
      elemento.querySelector<HTMLButtonElement>('[data-foco="campana-sanidad"]')!.disabled,
    ).toBe(true);
  });

  it('unir ministerios: por decreto en España, con una ley en Estados Unidos, nunca en Suiza', () => {
    const espana = abrir('ESP', vistaPresidencia);
    espana.pulsar('[data-foco="unir-cultura"]');
    expect(espana.texto()).toContain('Ahorro al año');
    espana.pulsar('[data-foco="unir"]');
    expect(gabineteDe(espana.partida).dependen!.cultura).toBeDefined();
    expect(espana.texto()).toContain('Depende de');

    const usa = abrir('USA', vistaPresidencia);
    usa.pulsar('[data-foco="unir-cultura"]');
    expect(usa.elemento.querySelector('[data-foco="unir"]')!.textContent).toBe(
      'Presentar en el Parlamento',
    );
    expect(usa.texto()).not.toMatch(SIN_TEXTO);
    expect(abrir('CHE', vistaPresidencia).texto()).toContain('no se pueden unir ni separar');
  });
});

describe('cada ministerio', () => {
  it('su resumen enseña al ministro y sus propuestas; la tabla, el nombre', () => {
    const partida = nueva('ESP');
    conPropuesta('planCiencia', 'ciencia')(partida);
    const estado = partida.paises.ESP!;
    const fuente = () => ({
      presupuesto: estado.presupuesto!,
      economia: estado.economia!,
      fecha: partida.fecha,
    });
    const { elemento } = resumenMinisterio('ciencia', fuente, { partida, decidir: vi.fn() });
    expect(elemento.querySelector('.gob__ficha .gob__medidores')).not.toBeNull();
    expect(elemento.querySelector('[data-propuesta="p-planCiencia"]')).not.toBeNull();
    const tabla = consejoMinistros(fuente, () => estado as never).elemento;
    expect(tabla.querySelectorAll('.consejo__ministro')).toHaveLength(20);
    expect(`${elemento.textContent}${tabla.textContent}`).not.toMatch(SIN_TEXTO);
  });
});
