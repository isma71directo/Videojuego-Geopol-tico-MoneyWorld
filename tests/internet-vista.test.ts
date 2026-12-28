// @vitest-environment happy-dom
/** Política › Infraestructuras › Internet, su capa y la red que llega a las regiones en el mapa (Fase 48). */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { ocurrir } from '../src/sim/acontecimientos';
import { crearAzar } from '../src/sim/azar';
import { decidirTelecom } from '../src/sim/decidir-telecom';
import { decidirGobierno, type AccionGobierno } from '../src/sim/gobierno';
import { datoVivo } from '../src/sim/historial';
import { crearPartida, type EstadoPais, type Partida } from '../src/sim/partida';
import { mesDeTelecom, type ConTelecom } from '../src/sim/telecom';
import { crearCoberturaMapa } from '../src/ui/cobertura-mapa';
import { SONIDO_TIPO, titularDe } from '../src/ui/hechos-vista';
import {
  loQueEsperaInternet,
  mirarInternet,
  vistaInternet,
  type ParteInternet,
} from '../src/ui/internet-vista';

const { paises } = JSON.parse(
  readFileSync('public/data/paises-2010.json', 'utf8'),
) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
let semilla = 480;
const nueva = (paisId = 'ESP', fecha?: string): Partida => {
  const partida = crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: semilla++ },
    paises,
    gobiernos,
  );
  if (fecha) partida.fecha = fecha;
  return partida;
};
type Estado = EstadoPais & ConTelecom;
const de = (partida: Partida): Estado => partida.paises[partida.jugador.paisId] as Estado;
const texto = (e: Element | null | undefined): string =>
  (e?.textContent ?? '').replace(/\s+/g, ' ').trim();

function montar(partida: Partida, parte: ParteInternet, enElMinisterio = false) {
  const decidir = vi.fn((accion: AccionGobierno) => {
    decidirGobierno(partida, accion, crearAzar(3));
  });
  const verEnElMapa = vi.fn();
  const lugares = { lugares: null, pedir: () => Promise.reject(new Error('sin mapa')) };
  mirarInternet(partida, parte);
  const { elemento } = vistaInternet({
    partida,
    decidir,
    lugares: lugares as never,
    ...(enElMinisterio ? { enElMinisterio } : { verEnElMapa }),
  });
  document.body.replaceChildren(elemento);
  return {
    elemento,
    decidir,
    verEnElMapa,
    foco: (cual: string) => elemento.querySelector<HTMLElement>(`[data-foco="${cual}"]`)!,
    panel: (nombre: string) =>
      elemento.querySelector<HTMLElement>(`section[aria-label="${nombre}"]`),
    pulsar(nombre: string): void {
      const b = [...elemento.querySelectorAll<HTMLButtonElement>('button')].find(
        (x) => texto(x) === nombre,
      );
      expect(b, nombre).toBeDefined();
      b!.click();
    },
  };
}
const atacar = (partida: Partida) =>
  ocurrir(partida, {
    tipo: 'ciberataque',
    pais: partida.jugador.paisId,
    fecha: partida.fecha,
    lugar: 0.3,
    intensidad: 4,
  })!;
beforeEach(() => document.body.replaceChildren());

describe('la pantalla «Internet» (tarea f48-t4)', () => {
  it('enseña las cuatro partes en países muy distintos, sin que falte ningún texto', () => {
    for (const id of ['ESP', 'USA', 'CHN', 'PRK', 'LUX', 'TCD']) {
      const partida = nueva(id, '2012-01-01');
      for (const parte of ['cobertura', 'empresas', 'control', 'centros'] as const) {
        const { elemento } = montar(partida, parte);
        expect(texto(elemento), `${id} ${parte}`).not.toMatch(/juego\.|NaN|undefined|Infinity/);
        expect(elemento.querySelectorAll('[aria-pressed="true"]').length).toBeGreaterThan(0);
      }
    }
  });

  it('se elige una región y el Estado le lleva la fibra: se ve lo que cuesta y lo que cambia', () => {
    const partida = nueva();
    const vista = montar(partida, 'cobertura');
    expect(vista.elemento.querySelectorAll('tr[data-region]').length).toBeGreaterThan(15);
    vista.foco('despliega-ESP-extremadura').click();
    const pedido = (): HTMLElement => vista.panel('Red pública en Extremadura')!;
    const coste = (): string => texto(pedido().querySelectorAll('.gob__cifras li')[4]);
    expect(texto(pedido())).toMatch(
      /Cobertura actual.*Hogares nuevos.*Conexión de la región\d+ → \d+/,
    );
    const antes = coste();
    vista.pulsar('100 %');
    expect(coste()).not.toBe(antes);
    vista.foco('despliega-empezar').click();
    expect(vista.decidir).toHaveBeenCalledWith({
      tipo: 'telecom',
      accion: { despliega: { region: 'ESP-extremadura', que: 'fibra', meta: 1 } },
    });
    expect(texto(vista.panel('Despliegues en marcha'))).toMatch(
      /Fibra en Extremadura, hasta el 100 %.*Faltan \d+ meses/,
    );
    expect(texto(pedido())).toContain('Ya hay un despliegue de esta red en la región.');
    vista.pulsar('Cancelar');
    expect(vista.panel('Despliegues en marcha')).toBeNull();
    vista.pulsar('Ver en el mapa del mundo');
    expect(vista.verEnElMapa).toHaveBeenCalled();
  });

  it('se prueba un cambio, se ve lo que hace y se aplica o se deshace', () => {
    const partida = nueva();
    const vista = montar(partida, 'empresas');
    const celda = (k: string): string =>
      texto(vista.elemento.querySelector(`tr[data-medida="${k}"] td:last-child`));
    const antes = celda('precio');
    vista.pulsar('Una sola empresa');
    expect(celda('precio')).not.toBe(antes);
    expect(
      vista.elemento.querySelector<HTMLElement>('tr[data-medida="precio"] td:last-child')!.dataset
        .tono,
    ).toBe('mal');
    vista.foco('internet-deshacer').click();
    expect(celda('precio')).toBe(antes);
    vista.pulsar('Empresa pública');
    expect(texto(vista.elemento)).toMatch(/Coste inmediato.*M\$/);
    expect(vista.elemento.querySelector('[aria-label="Ayudas a la red"]')).toBeNull();
    vista.foco('internet-aplicar').click();
    expect(de(partida).telecom.dueno).toBe('publica');
    expect(texto(vista.elemento)).toContain('Se podrá cambiar otra vez dentro de 24 meses.');
    expect(texto(vista.elemento)).not.toContain('Varias empresas');
  });

  it('la red móvil nueva avisa y se reparte de tres formas', () => {
    const partida = nueva('ESP', '2011-08-01');
    const vista = montar(partida, 'cobertura');
    expect(texto(vista.elemento)).toContain('La red 4G ya se puede instalar.');
    vista.foco('internet-empresas').click();
    const panel = (): HTMLElement => vista.panel('Red móvil 4G')!;
    const ingresa = (): string => texto(panel().querySelector('.gob__cifras li strong'));
    const medias = ingresa();
    vista.pulsar('Con cobertura obligatoria');
    expect(ingresa()).not.toBe(medias);
    expect(texto(panel())).toMatch(/95 % de la población/);
    vista.pulsar('Repartir las frecuencias');
    expect(de(partida).telecom).toMatchObject({ gen: 4, subasta: 'cobertura' });
    expect(vista.panel('Red móvil 4G')).toBeNull();
    // (Si la red es pública, no hay nada que repartir.)
    const otra = nueva('ESP', '2011-08-01');
    de(otra).telecom.dueno = 'publica';
    const suya = montar(otra, 'empresas');
    expect(texto(suya.panel('Red móvil 4G'))).not.toContain('A la mejor oferta');
    suya.pulsar('Instalar la red 4G');
    expect(de(otra).telecom.gen).toBe(4);
  });

  it('el control y la ciberseguridad enseñan lo que ganan y lo que quitan', () => {
    const partida = nueva();
    const vista = montar(partida, 'control');
    vista.pulsar('Censurado');
    const control = texto(vista.panel('Control de internet'));
    expect(control).toMatch(/Protestas−35.%/);
    expect(control).toMatch(/Producción−0,7.%/);
    expect(control).toContain('la justicia puede anular');
    vista.pulsar('Muy alta');
    expect(texto(vista.panel('Ciberseguridad'))).toMatch(/42 → 82 de 100.*Uno cada \d+ años → Uno/);
    vista.foco('internet-aplicar').click();
    expect(de(partida).telecom).toMatchObject({ control: 'censurada', ciber: 3 });
  });

  it('un ciberataque se resuelve desde la pantalla', () => {
    const partida = nueva('ESP', '2012-03-01');
    const hecho = atacar(partida);
    expect(loQueEsperaInternet(partida, hecho)).toBe('control');
    expect(SONIDO_TIPO.ciberataque).toBe('ciberataque');
    const vista = montar(partida, 'centros');
    expect(texto(vista.elemento)).toContain('Ciberataque sin resolver');
    vista.foco('internet-control').click();
    expect(texto(vista.panel('Ciberataque sin resolver'))).toMatch(
      /piden un rescate.*Pagar el rescate.*Recuperar los datos/,
    );
    vista.foco('ataque-recuperar').click();
    expect(de(partida).telecom.ataque).toBeUndefined();
    expect(vista.panel('Ciberataque sin resolver')).toBeNull();
    expect(texto(vista.elemento)).toContain('servicios afectados hasta');
    expect(loQueEsperaInternet(partida, hecho)).toBeNull();
    // (Los de otros países no se deciden.)
    expect(loQueEsperaInternet(partida, { ...hecho, pais: 'FRA' })).toBeNull();
  });

  it('las ayudas a los centros de datos y lo que los atrae; en el ministerio, lo mismo sin el enlace', () => {
    const partida = nueva();
    const vista = montar(partida, 'centros', true);
    expect(vista.elemento.querySelectorAll('.internet__factores li')).toHaveLength(4);
    expect(vista.elemento.querySelector('[data-ir]')).toBeNull();
    vista.pulsar('Grandes');
    expect(texto(vista.elemento)).toMatch(/Capacidad de atraerlos\+150.%/);
    vista.foco('internet-aplicar').click();
    expect(de(partida).telecom.ayudaCentros).toBe(2);
    expect(montar(partida, 'centros').elemento.querySelector('[data-ir]')).not.toBeNull();
  });
});

describe('internet en el mapa (tarea f48-t3)', () => {
  it('la capa compara a los países', () => {
    const partida = nueva();
    const dato = (id: string): number => datoVivo(partida, id, 'conexionInternet')!;
    expect(dato('KOR')).toBeGreaterThan(dato('ESP'));
    expect(dato('TCD')).toBeLessThan(15);
  });

  it('una antena con ondas en cada región a la que se lleva la red; al llegar, un destello', () => {
    const partida = nueva();
    const estado = de(partida);
    let ahora = 0;
    const abrir = vi.fn();
    const mapa = { enlacesDeRegiones: () => [[[100, 50] as const, [100, 50] as const]] };
    const capa = crearCoberturaMapa(mapa as never, partida, abrir, () => ahora);
    const marcas = () => capa.elemento.querySelectorAll<HTMLElement>('.cobertura-mapa__marca');
    expect(capa.refrescar()).toEqual([]);
    expect(marcas()).toHaveLength(0);
    const region = 'ESP-extremadura';
    for (const que of ['fibra', 'movil'] as const) {
      decidirTelecom(partida, 'ESP', { despliega: { region, que, meta: 1 } });
    }
    capa.refrescar();
    // (Las dos de la misma región, una a cada lado.)
    expect([...marcas()].map((m) => m.style.transform)).toEqual([
      'translate(124px, 50px)',
      'translate(76px, 50px)',
    ]);
    expect(marcas()[0]!.title).toBe('Fibra en Extremadura, hasta el 100 %');
    marcas()[0]!.click();
    expect(abrir).toHaveBeenCalledWith(region);
    const antenas = estado.telecom.despliegues![1]!;
    let llegan: string[] = [];
    for (let k = 0; k < antenas.meses; k++) {
      mesDeTelecom(estado, `2010-${String((k % 12) + 1).padStart(2, '0')}-01`, null);
      llegan = capa.refrescar();
    }
    expect(llegan).toEqual([region]);
    expect(marcas()[1]!.dataset.lista).toBe('');
    expect(marcas()[0]!.style.getPropertyValue('--parte')).not.toBe('0');
    ahora = 5000;
    capa.refrescar();
    expect(marcas()).toHaveLength(1);
    // Si se cancela, desaparece sin destello.
    decidirTelecom(partida, 'ESP', { cancela: estado.telecom.despliegues![0]!.id });
    expect(capa.refrescar()).toEqual([]);
    expect(marcas()).toHaveLength(0);
  });

  it('la llegada a una región tiene su noticia y su sonido', () => {
    expect(SONIDO_TIPO.internetRegion).toBe('redNueva');
    expect(
      titularDe({
        id: 'h1',
        tipo: 'internetRegion',
        pais: 'ESP',
        fecha: '2012-01-01',
        telecom: { region: 'ESP-galicia', que: 'movil', meta: 1 },
        territorio: { region: 'ESP-galicia' },
      } as never),
    ).toBe('La cobertura móvil llega a Galicia');
  });
});
