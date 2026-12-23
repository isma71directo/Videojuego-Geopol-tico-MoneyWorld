/** Los asesores en pantalla: lo que avisan, sus soluciones y el equipo (tarea f30-t1). */
// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { PROBLEMAS, type AvisoAsesor, type Equipo, type Solucion } from '../src/sim/asesores';
import { crearAzar } from '../src/sim/azar';
import { decidirGobierno, type AccionGobierno } from '../src/sim/gobierno';
import { crearPartida, type Partida } from '../src/sim/partida';
import type { Suceso } from '../src/sim/sucesos';
import { mostrarAlertaEconomica, traducirSuceso } from '../src/ui/alerta-economica';
import {
  abrirAvisoDeAsesor,
  olvidarAsesores,
  panelDeAsesores,
  textoDelAviso,
  tituloDelAviso,
  vistaAsesores,
} from '../src/ui/asesores-vista';
import { ponerContexto } from '../src/ui/hechos-vista';
import { ponerPaises } from '../src/ui/nombres-gobierno';
import { refrescarResumenes } from '../src/ui/vista-refrescable';

const leer = (ruta: string) => JSON.parse(readFileSync(resolve(ruta), 'utf8'));
const paises = leer('public/data/paises-2010.json') as ConjuntoPaises;
const gobiernos = leer('public/data/gobiernos-2010.json').paises;
const original = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 3 },
  paises.paises,
  gobiernos,
);
const equipo = (partida: Partida): Equipo => partida.paises.ESP!.gabinete!.asesores!;
const aviso = (id: string, resto: Partial<AvisoAsesor> = {}): AvisoAsesor => ({
  id,
  area: 'economia',
  problema: 'paro',
  valor: 0.201,
  grave: false,
  fecha: '2010-01-01',
  caduca: '2010-06-01',
  soluciones: [
    { tipo: 'medida', ley: 'reformaLaboral' },
    { tipo: 'gasto', ministerio: 'trabajo' },
  ],
  ...resto,
});

/** La pestaña con el motor detrás: lo que se decide se aplica y se vuelve a pintar. */
function abrir(avisos: AvisoAsesor[] = []) {
  const partida = structuredClone(original);
  equipo(partida).avisos = avisos;
  const decidir = vi.fn((accion: AccionGobierno) => {
    decidirGobierno(partida, accion, crearAzar(5));
    refrescarResumenes();
  });
  const { elemento } = vistaAsesores({ partida, decidir });
  document.body.replaceChildren(elemento);
  const pulsar = (selector: string): void => {
    const boton = elemento.querySelector<HTMLButtonElement>(selector);
    if (!boton) throw new Error(`No hay «${selector}»`);
    boton.click();
  };
  return { partida, elemento, decidir, pulsar, texto: () => elemento.textContent! };
}

beforeEach(() => {
  olvidarAsesores();
  ponerContexto({
    nombreDe: (id) => paises.paises[id]?.nombre ?? id,
    ciudades: () => [],
  });
  ponerPaises(() => ({ region: 'Europa', regimen: null }));
});

describe('los avisos', () => {
  it('cada problema tiene su título y su texto, sin huecos', () => {
    for (const problema of PROBLEMAS) {
      const uno = aviso('a1', { problema, valor: 0.3, ministerio: 'sanidad', pais: 'IRL' });
      for (const texto of [tituloDelAviso(uno), textoDelAviso(uno)]) {
        expect(texto, problema).not.toMatch(/juego\.|\{|undefined|NaN/);
      }
    }
    expect(tituloDelAviso(aviso('a1'))).toMatch(/20,1\s%/);
  });

  it('se ve lo grave primero, con sus soluciones, y se aplica la elegida', () => {
    const { partida, elemento, decidir, pulsar, texto } = abrir([
      aviso('a1'),
      aviso('a2', {
        problema: 'deficit',
        valor: 9e10,
        grave: true,
        soluciones: [{ tipo: 'recorte' }],
      }),
    ]);
    const tarjetas = [...elemento.querySelectorAll<HTMLElement>('[data-aviso]')];
    expect(tarjetas.map((x) => x.dataset.aviso)).toEqual(['a2', 'a1']);
    expect(texto()).toContain('Reducir un 3 % el gasto de todos los ministerios');
    // Se abre el otro: una ley, con sus vías y cómo saldría, o más gasto.
    pulsar('[data-aviso="a1"] > button');
    expect(elemento.querySelectorAll('[data-aviso="a1"] [data-via]').length).toBeGreaterThan(1);
    pulsar('[data-foco="solucion-a1-1"]');
    expect(elemento.querySelector('[data-aviso="a1"] [data-via]')).toBeNull();
    pulsar('[data-foco="si-a1"]');
    expect(decidir).toHaveBeenCalledWith({ tipo: 'aplicarAviso', aviso: 'a1', solucion: 1 });
    expect(equipo(partida).avisos.map((x) => x.id)).toEqual(['a2']);
    pulsar('[data-foco="no-a2"]');
    expect(equipo(partida).avisos).toHaveLength(0);
    expect(texto()).toContain('no han detectado ningún problema nuevo');
  });

  it('una ley se aprueba por la vía elegida', () => {
    const { decidir, pulsar } = abrir([aviso('a1')]);
    pulsar('[data-aviso="a1"] [data-via="proyecto"]');
    pulsar('[data-foco="si-a1-0"]');
    expect(decidir).toHaveBeenCalledWith({
      tipo: 'aplicarAviso',
      aviso: 'a1',
      solucion: 0,
      via: 'proyecto',
    });
  });

  it('todas las soluciones se explican, sin huecos', () => {
    const soluciones: Solucion[] = [
      { tipo: 'gasto', ministerio: 'sanidad' },
      { tipo: 'recorte' },
      { tipo: 'iva' },
      { tipo: 'campana', ministerio: 'cultura' },
      { tipo: 'sustituir', ministerio: 'economia' },
      { tipo: 'prioridades', ministerios: ['sanidad', 'educacion'] },
      { tipo: 'regular', que: 'capital', valor: 11 },
      { tipo: 'regular', que: 'hipotecas', valor: 75 },
      { tipo: 'sacar', pais: 'IRL' },
      { tipo: 'recompra', importe: 1e9 },
    ];
    const { elemento, texto } = abrir([aviso('a1', { soluciones })]);
    for (let i = 0; i < soluciones.length; i++) {
      elemento.querySelector<HTMLButtonElement>(`[data-foco="solucion-a1-${i}"]`)!.click();
      expect(texto(), soluciones[i]!.tipo).not.toMatch(/juego\.|\{|undefined|NaN/);
    }
  });
});

describe('el equipo', () => {
  it('se ven los cuatro, se compara a los candidatos y se contrata a uno', () => {
    const { partida, elemento, decidir, pulsar, texto } = abrir();
    expect(elemento.querySelectorAll('.asesores__puestos button')).toHaveLength(4);
    pulsar('[data-area="mundo"]');
    const antes = equipo(partida).asesores.mundo!.semilla;
    const candidatos = elemento.querySelectorAll<HTMLButtonElement>('[data-asesor]');
    expect(candidatos).toHaveLength(5);
    const semilla = Number(candidatos[1]!.dataset.asesor);
    candidatos[1]!.click();
    expect(texto()).toContain('Indemnización');
    pulsar('[data-foco="contratar"]');
    expect(decidir).toHaveBeenCalledWith({ tipo: 'contratar', area: 'mundo', semilla });
    expect(equipo(partida).asesores.mundo!.semilla).not.toBe(antes);
    expect(texto()).toContain('Se está poniendo al día');
    pulsar('[data-foco="vaciar"]');
    expect(equipo(partida).asesores.mundo).toBeUndefined();
    expect(texto()).toContain('Nadie vigila esta área');
  });
});

describe('fuera de la pestaña', () => {
  it('en el lateral, los avisos pendientes; al pulsar uno, se abre ese', () => {
    const partida = structuredClone(original);
    expect(panelDeAsesores(partida)).toBeNull();
    equipo(partida).avisos = ['a1', 'a2', 'a3', 'a4'].map((id) => aviso(id));
    const panel = panelDeAsesores(partida)!;
    const botones = [...panel.querySelectorAll<HTMLButtonElement>('[data-ir]')];
    expect(botones).toHaveLength(3);
    expect(botones[0]!.dataset.ir).toBe('consejo/asesores');
    expect(panel.textContent).toContain('Y 1 más');
    abrirAvisoDeAsesor('a3');
    const { elemento } = abrir(['a1', 'a2', 'a3'].map((id) => aviso(id)));
    expect(
      elemento.querySelector('[data-aviso="a3"] > button')!.getAttribute('aria-expanded'),
    ).toBe('true');
  });

  it('un aviso grave sale en una tarjeta con su título', () => {
    const suceso = {
      id: 's1',
      titulo: '',
      texto: '',
      fecha: '2010-02-01',
      hora: 9,
      importante: false,
      origen: 'asesores',
      asesor: aviso('a1', { grave: true }),
    } as unknown as Suceso;
    expect(traducirSuceso(suceso).titulo).toMatch(/^El paro es del 20,1/);
    const tarjeta = mostrarAlertaEconomica(suceso, { texto: 'Ver', alPulsar: () => {} });
    expect(tarjeta.textContent).toContain('Asesoría de economía');
    expect(tarjeta.dataset.grave).toBe('true');
  });
});
