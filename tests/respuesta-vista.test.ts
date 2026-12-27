// @vitest-environment happy-dom
/** La ventana para responder a lo que pasa (tarea f23-t3). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { t } from '../src/i18n';
import { ocurrir, type PaisConDatos, type TipoAcontecimiento } from '../src/sim/acontecimientos';
import { crearAzar } from '../src/sim/azar';
import { empezarCrisis, SALIDAS_CRISIS } from '../src/sim/crisis-divisas';
import type { OrdenMotor } from '../src/sim/motor';
import { crearPartida, type Partida } from '../src/sim/partida';
import {
  abrirEmergencia,
  cerrarEmergencia,
  cerrarVencidas,
  OPCIONES,
  responder,
} from '../src/sim/respuestas';
import { salirDeLaUnion } from '../src/sim/salida-union';
import { cerrarAlertasEconomicas, mostrarAlertaEconomica } from '../src/ui/alerta-economica';
import { mostrarAvisoSuceso } from '../src/ui/aviso-suceso';
import { cerrarVentanas } from '../src/ui/componentes/ventana';
import { ponerContexto, titularDe } from '../src/ui/hechos-vista';
import { mesDeLasBolsas } from '../src/sim/bolsa';
import { empezarCrisisBancarias, SALIDAS_BANCO } from '../src/sim/crisis-bancaria';
import {
  abrirRespuesta,
  accionPosible,
  panelEmergencias,
  prepararRespuestas,
  refrescarRespuesta,
} from '../src/ui/respuesta-vista';

const paises = JSON.parse(
  readFileSync(resolve('public/data/paises-2010.json'), 'utf8'),
) as ConjuntoPaises;
const pocos = Object.fromEntries(
  ['ESP', 'FRA', 'DEU', 'USA', 'HTI'].map((id) => [id, paises.paises[id]!]),
);

let partida: Partida;
let ordenes: OrdenMotor[];
let contagios: string[] = [];
const pasa = (tipo: TipoAcontecimiento, pais = 'ESP', intensidad = 4) => {
  const hecho = ocurrir(partida, { tipo, pais, fecha: '2010-01-01', lugar: 0, intensidad })!;
  abrirEmergencia(partida.paises[pais]! as PaisConDatos, hecho);
  return hecho;
};
const mover = (control: HTMLInputElement, valor: number): void => {
  control.value = String(valor);
  control.dispatchEvent(new Event('input', { bubbles: true }));
};
const deslizadores = (caja: HTMLElement) => [
  ...caja.querySelectorAll<HTMLInputElement>('input[type="range"]'),
];
const previsto = (caja: HTMLElement): string =>
  caja.querySelector('.respuesta__previsto')!.textContent;

beforeEach(() => {
  partida = crearPartida(
    { paisId: 'ESP', dificultad: 'realista', eventosHistoricos: true, semilla: 5 },
    pocos,
  );
  ordenes = [];
  ponerContexto({ nombreDe: (id) => pocos[id]?.nombre ?? id, ciudades: () => [] });
  contagios = [];
  prepararRespuestas({
    partida,
    enviar: (orden) => ordenes.push(orden),
    verContagio: ({ id }) => contagios.push(id),
  });
});
afterEach(() => {
  cerrarVentanas();
  cerrarAlertasEconomicas();
  prepararRespuestas(null);
  document.body.replaceChildren();
});

describe('responder en la pantalla (tarea f23-t3)', () => {
  it('una noticia con su propia pantalla lleva a ella (tarea f60-t4)', () => {
    let visto = '';
    prepararRespuestas({
      partida,
      enviar: (orden) => ordenes.push(orden),
      verMas: ({ id }) => ({ texto: 'Ver', alPulsar: () => (visto = id) }),
    });
    const hecho = pasa('terremoto');
    const { cuerpo } = abrirRespuesta('ESP', hecho.id)!;
    cuerpo.querySelector<HTMLElement>('.respuesta__mas')!.click();
    expect(visto).toBe(hecho.id);
    expect(document.querySelector('.respuesta')).toBeNull();
  });

  it('en una catástrofe propia se ve lo que se consigue antes de aprobar el gasto', () => {
    const hecho = pasa('terremoto');
    const { cuerpo } = abrirRespuesta('ESP', hecho.id)!;
    expect(cuerpo.textContent).toContain('Gravedad: muy grave');
    expect(cuerpo.textContent).toContain('quedan 30 días');
    const [dinero] = deslizadores(cuerpo);
    const aprobar = cuerpo.querySelector<HTMLButtonElement>('.boton--principal')!;
    expect(aprobar.disabled).toBe(true);
    const antes = previsto(cuerpo);
    mover(dinero!, 50);
    expect(previsto(cuerpo)).not.toBe(antes);
    expect(aprobar.disabled).toBe(false);
    aprobar.click();
    expect(ordenes).toEqual([
      {
        tipo: 'responder',
        hecho: hecho.id,
        respuesta: { extra: expect.closeTo(hecho.emergencia!.necesidad / 2, -2) as number },
      },
    ]);
  });

  it('se pide ayuda; al llegar, la ventana dice de quién, y al cerrarse, el balance', () => {
    const hecho = pasa('terremoto', 'ESP', 5);
    const { cuerpo } = abrirRespuesta('ESP', hecho.id)!;
    const pedir = [...cuerpo.querySelectorAll('button')].find(
      (b) => b.textContent === t('juego.respuesta.pedir.boton'),
    )!;
    pedir.click();
    expect(ordenes[0]).toMatchObject({ respuesta: { pedirAyuda: true } });
    responder(partida, 'ESP', hecho.id, { pedirAyuda: true }, crearAzar(1));
    refrescarRespuesta([{ id: 'otro' }]);
    expect(cuerpo.querySelector('.respuesta__ayudas')).toBeNull();
    refrescarRespuesta([hecho]);
    expect(cuerpo.querySelectorAll('.respuesta__ayudas li').length).toBeGreaterThan(1);
    cerrarEmergencia(partida, hecho, crearAzar(1));
    refrescarRespuesta([hecho]);
    expect(cuerpo.textContent).toContain(t('juego.respuesta.cerrada.titulo'));
    expect(cuerpo.querySelector('input')).toBeNull();
  });

  it('ante una protesta, cada opción dice qué cuesta y qué riesgo tiene', () => {
    const hecho = pasa('huelga', 'ESP', 3);
    const { cuerpo } = abrirRespuesta('ESP', hecho.id)!;
    const botones = [...cuerpo.querySelectorAll<HTMLButtonElement>('[data-opcion]')];
    expect(botones.map((b) => b.dataset.opcion)).toEqual([...OPCIONES.huelga]);
    expect(botones[1]!.textContent).toContain('Coste: ');
    expect(botones[3]!.textContent).toContain('35 % de probabilidad de disturbios');
    botones[0]!.click();
    expect(ordenes).toEqual([
      { tipo: 'responder', hecho: hecho.id, respuesta: { opcion: 'negociar' } },
    ]);
  });

  it('en una crisis de divisas, cada salida dice lo que trae y el riesgo de que no baste', () => {
    // (España, ya con su propia moneda, atada al euro y casi sin reservas.)
    salirDeLaUnion(partida, 'ESP', 'pactada', partida.fecha);
    const moneda = partida.monedas!.ESP!;
    Object.assign(moneda, { regimen: 'fija', ancla: 'EUR', controles: 2, reservas: 5e9 });
    moneda.mercado = moneda.valor - 0.2;
    empezarCrisis(partida, 'ESP', partida.fecha, crearAzar(1));
    const hecho = partida.paises.ESP!.historial!.find((h) => h.tipo === 'crisisMoneda')!;
    const { cuerpo } = abrirRespuesta('ESP', hecho.id)!;
    expect(cuerpo.textContent).toContain('un 22 % más cara');
    const botones = [...cuerpo.querySelectorAll<HTMLButtonElement>('[data-opcion]')];
    expect(botones.map((b) => b.dataset.opcion)).toEqual([...SALIDAS_CRISIS]);
    expect(botones[0]!.textContent).toMatch(/tipos al [\d,]+ % · reservas \+/);
    expect(botones[1]!.textContent).toContain('pierde un 20 % de su valor');
    for (const b of botones.filter((x) => !x.disabled)) {
      expect(b.textContent).toMatch(/riesgo de hundirse: \d+ %/);
    }
    // (Con un corralito no se puede limitar más.)
    expect(botones[3]!.disabled).toBe(true);
    expect(botones[3]!.textContent).toContain('Ya hay un corralito');
    botones[1]!.click();
    expect(ordenes).toEqual([
      { tipo: 'responder', hecho: hecho.id, respuesta: { opcion: 'devaluar' } },
    ]);
    cerrarVencidas(partida, hecho.emergencia!.limite, crearAzar(1));
    refrescarRespuesta([hecho]);
    expect(cuerpo.textContent).toContain('sin una decisión');
    expect(cuerpo.textContent).toContain('se ha hundido');
  });

  it('en la crisis de un banco, cada salida enseña lo que cuesta en las mismas cinco cifras', () => {
    const { banca } = partida.paises.ESP!;
    banca!.bancos[1]!.capital *= 0.2;
    empezarCrisisBancarias(partida, 'ESP', partida.fecha, crearAzar(1));
    const hecho = partida.paises.ESP!.historial!.find((h) => h.tipo === 'crisisBancaria')!;
    expect(titularDe(hecho)).toBe('Banca Gredos se queda sin capital (España)');
    const { cuerpo } = abrirRespuesta('ESP', hecho.id)!;
    const botones = [...cuerpo.querySelectorAll<HTMLButtonElement>('[data-opcion]')];
    expect(botones.map((b) => b.dataset.opcion).sort()).toEqual([...SALIDAS_BANCO].sort());
    for (const b of botones) {
      expect([...b.querySelectorAll('small')].map((x) => x.textContent)).toEqual([
        'Dinero',
        'Deuda',
        'Empleos',
        'Popularidad',
        'Riesgo de pánico',
      ]);
    }
    expect(cuerpo.textContent).not.toMatch(/juego\.|NaN|undefined|\{/);
    botones.at(-1)!.click();
    expect(ordenes).toEqual([
      { tipo: 'responder', hecho: hecho.id, respuesta: { opcion: 'caer' } },
    ]);
    responder(partida, 'ESP', hecho.id, { opcion: 'caer' }, crearAzar(1));
    refrescarRespuesta([hecho]);
    expect(cuerpo.textContent).toContain('El Gobierno ha dejado que caiga');
    expect(cuerpo.textContent).toContain('Pérdidas de los bancos de otros países');
    // Con el emblema del banco, roto; y el contagio se ve en el mapa, sin la ventana delante.
    expect(cuerpo.querySelector('.emblema-banco[data-roto]')).not.toBeNull();
    const boton = [...cuerpo.querySelectorAll('button')].find(
      (b) => b.textContent!.trim() === 'Ver el contagio en el mapa',
    )!;
    boton.click();
    expect(contagios).toEqual([hecho.id]);
    expect(document.contains(cuerpo)).toBe(false);
  });

  it('en un desplome de la bolsa se comparan las cuatro medidas', () => {
    const { bolsa } = partida.paises.ESP!;
    Object.assign(bolsa!, { indice: 0.7, serie: [1000, 700] });
    mesDeLasBolsas(partida, '2010-02-01', crearAzar(1));
    const hecho = partida.paises.ESP!.historial!.find((h) => h.tipo === 'desplomeBolsa')!;
    expect(titularDe(hecho)).toBe('Se desploma la bolsa de España');
    const { cuerpo } = abrirRespuesta('ESP', hecho.id)!;
    expect(cuerpo.querySelectorAll('[data-opcion]')).toHaveLength(4);
    expect(cuerpo.textContent).toMatch(/han perdido un \d+ % de su valor/);
    expect(cuerpo.textContent).toMatch(/Caerá aún−\d+ %/);
    expect(cuerpo.textContent).not.toMatch(/juego\.|NaN|undefined|\{/);
    cuerpo.querySelector<HTMLButtonElement>('[data-opcion="suspender"]')!.click();
    expect(ordenes).toEqual([
      { tipo: 'responder', hecho: hecho.id, respuesta: { opcion: 'suspender' } },
    ]);
    responder(partida, 'ESP', hecho.id, { opcion: 'suspender' }, crearAzar(1));
    refrescarRespuesta([hecho]);
    expect(cuerpo.textContent).toContain('El Gobierno ha suspendido la sesión');
    expect(cuerpo.textContent).toMatch(/La medida (no )?ha calmado/);
  });

  it('a otro país se le mandan dinero y efectivos; a sus protestas, no', () => {
    const hecho = pasa('terremoto', 'HTI', 5);
    expect(accionPosible(hecho)).toBe('ayudar');
    expect(accionPosible(pasa('huelga', 'FRA', 4))).toBeNull();
    const { cuerpo } = abrirRespuesta('HTI', hecho.id)!;
    expect(cuerpo.textContent).toContain('Enviar ayuda a Haití');
    const [dinero, efectivos] = deslizadores(cuerpo);
    mover(dinero!, 10);
    mover(efectivos!, 500);
    expect(previsto(cuerpo)).toContain('más');
    cuerpo.querySelector<HTMLButtonElement>('.boton--principal')!.click();
    const [orden] = ordenes as [Extract<OrdenMotor, { tipo: 'ayudar' }>];
    expect(orden).toMatchObject({ tipo: 'ayudar', pais: 'HTI', hecho: hecho.id });
    expect(orden.dinero).toBeGreaterThan(1e6);
    expect(orden.efectivos).toBeGreaterThan(300);
  });

  it('el lateral del despacho enseña lo que falta por atender', () => {
    expect(panelEmergencias()).toBeNull();
    const hecho = pasa('inundacion');
    const panel = panelEmergencias()!;
    expect(panel.querySelectorAll('li')).toHaveLength(1);
    panel.querySelector('button')!.click();
    expect(document.querySelector(`[data-hecho="${hecho.id}"]`)).not.toBeNull();
  });

  it('del aviso y de la tarjeta se pasa a responder', () => {
    const alPulsar = vi.fn();
    const suceso = {
      id: 'x',
      titulo: 'Terremoto',
      texto: '',
      fecha: '2010-01-01',
      hora: 1,
      importante: true,
      origen: 'evento' as const,
    };
    const accion = { texto: 'Responder', alPulsar };
    const seguir = vi.fn();
    const aviso = mostrarAvisoSuceso({ suceso, alSeguir: seguir, accion });
    aviso.elemento.querySelector<HTMLButtonElement>('.aviso-suceso__accion')!.click();
    mostrarAlertaEconomica(suceso, accion)
      .querySelector<HTMLButtonElement>('.alerta-economica__accion')!
      .click();
    expect(alPulsar).toHaveBeenCalledTimes(2);
    expect(seguir).not.toHaveBeenCalled();
  });
});
