// @vitest-environment happy-dom
/** Economía › Comercio › Tratados y sanciones (Fase 57): la pestaña, las noticias, la agenda y de quién se depende. */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import textos from '../src/i18n/es.json';
import type { Acontecimiento } from '../src/sim/acontecimientos';
import { crearAzar, type Azar } from '../src/sim/azar';
import type { HechoComercio } from '../src/sim/decidir-comercio';
import { sumarMeses } from '../src/sim/efectos';
import { decidirGobierno, type AccionGobierno } from '../src/sim/gobierno';
import { CAPITULOS, todosA } from '../src/sim/libre-comercio';
import { crearPartida, type Partida } from '../src/sim/partida';
import { vistaSocios } from '../src/ui/comercio-vista';
import { entradasDe } from '../src/ui/entradas-agenda';
import { esDeFirma, mostrarFirma } from '../src/ui/firma-vista';
import { cifrasDe, detalleDe, lineasDe, titularDe } from '../src/ui/hechos-vista';
import { describirCapitulos, ICONO_CAPITULO, nombreCapitulo } from '../src/ui/nombres-tratados';
import { listaDeTramites } from '../src/ui/tramites-vista';
import { mirarTratados, vistaTratados } from '../src/ui/tratados-vista';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
const crear = (paisId: string): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: 5761 },
    conjunto.paises,
    gobiernos,
  );
const base = { USA: crear('USA'), ESP: crear('ESP') };
let n = 0;
const nueva = (pais: keyof typeof base = 'USA'): Partida => ({
  ...structuredClone(base[pais]),
  id: `p-tratados-${n++}`,
});
const SIEMPRE: Azar = { ...crearAzar(1), probabilidad: (p) => p >= 0.3 };
const SIN_PONER = /PIB|juego\.|undefined|NaN|\{/;
const texto = (e: Element | null | undefined): string =>
  (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
function abrir(partida: Partida) {
  const decidir = vi.fn((accion: AccionGobierno) => {
    decidirGobierno(partida, accion, SIEMPRE);
  });
  const { elemento } = vistaTratados({ partida, decidir } as unknown as Parameters<
    typeof vistaTratados
  >[0]);
  document.body.replaceChildren(elemento);
  const ver = (sel: string): HTMLElement => {
    const e = elemento.querySelector<HTMLElement>(sel);
    if (!e) throw new Error(`Falta ${sel}`);
    return e;
  };
  return { elemento, ver, decidir, pulsar: (sel: string) => ver(sel).click() };
}
const foco = (f: string): string => `[data-foco="${f}"]`;
beforeEach(() => document.body.replaceChildren());

describe('la pestaña', () => {
  it('se ve con quién hay libre comercio y lo que pasaría al romperlo', () => {
    for (const pais of ['USA', 'ESP'] as const) {
      const { elemento } = abrir(nueva(pais));
      expect(texto(elemento)).not.toMatch(SIN_PONER);
      expect(elemento.querySelectorAll('[data-parte]').length).toBeGreaterThanOrEqual(3);
    }
    const { ver, pulsar, elemento } = abrir(nueva());
    pulsar(foco('tratado-MEX'));
    expect(texto(ver('[data-parte="vigor"]'))).toMatch(/Si se rompe.*−/);
    expect(texto(elemento)).not.toMatch(SIN_PONER);
    pulsar(foco('romper'));
    expect(elemento.querySelector(foco('tratado-MEX'))).toBeNull();
  });
  it('se abre una negociación, se cambia lo que se pide y se cierra por capítulos', () => {
    const partida = nueva();
    const { ver, pulsar, elemento, decidir } = abrir(partida);
    pulsar(foco('abre-JPN'));
    expect(texto(ver('[data-parte="abrir"]'))).toMatch(/Probabilidad de que .* acepte negociar/);
    pulsar(foco('abrir'));
    expect(decidir).toHaveBeenCalledWith({ tipo: 'tratados', accion: { abre: 'JPN' } });
    const { id, pide } = partida.negociaciones![0]!;
    const mesa = ver('[data-parte="mesa"]');
    expect(mesa.querySelectorAll('[data-capitulo]')).toHaveLength(CAPITULOS.length);
    expect(texto(mesa)).toMatch(/Interés en seguir ?\d+ %/);
    const otra = pide.servicios === 2 ? 1 : 2;
    pulsar(foco(`pide-${id}-servicios-${otra}`));
    expect(partida.negociaciones![0]!.pide.servicios).toBe(otra);
    expect(ver(foco(`pide-${id}-servicios-${otra}`)).getAttribute('aria-pressed')).toBe('true');
    pulsar(foco(`acepta-${id}`));
    expect(elemento.querySelectorAll('[data-cerrado]')).toHaveLength(CAPITULOS.length);
    pulsar(foco(`firma-${id}`));
    expect(texto(ver('[data-parte="mesa"]'))).toMatch(/Firmado: el Parlamento lo vota el/);
    expect(texto(elemento)).not.toMatch(SIN_PONER);
    // En el Parlamento se ve qué ley es y lo que abre.
    const tramites = listaDeTramites({ partida, decidir })!.lista;
    expect(texto(tramites)).toContain('Tratado de libre comercio con JPN');
    expect(texto(tramites)).not.toMatch(SIN_PONER);
  });
  it('se sanciona a un país viendo antes lo que cuesta, y se puede retirar', () => {
    const partida = nueva();
    mirarTratados(partida, { sancion: 'CHN' });
    const { ver, pulsar, elemento } = abrir(partida);
    pulsar(foco('nivel-3'));
    const suya = () => texto(ver('[data-parte="sanciones"]'));
    expect(suya()).toMatch(/CHN dejaría de vender el \d+ % de lo que vende fuera/);
    expect(suya()).toMatch(/No hay un motivo reciente/);
    pulsar(foco('nivel-1'));
    pulsar(foco('sancionar'));
    expect(partida.sanciones).toMatchObject([{ de: 'USA', a: 'CHN', nivel: 1 }]);
    expect(suya()).toContain('Sanciones limitadas a CHN');
    pulsar(foco('revisar-CHN'));
    expect((ver(foco('sancionar')) as HTMLButtonElement).disabled).toBe(true);
    expect(suya()).toMatch(/Hay que esperar al/);
    partida.fecha = sumarMeses(partida.fecha, 4);
    pulsar(foco('nivel-0'));
    pulsar(foco('sancionar'));
    expect(partida.sanciones).toBeUndefined();
    expect(texto(elemento)).not.toMatch(SIN_PONER);
  });
  it('en la Unión se pide y se vota', () => {
    const partida = nueva('ESP');
    const { ver, pulsar, elemento } = abrir(partida);
    pulsar(foco('abre-USA'));
    expect(texto(ver('[data-parte="abrir"]'))).toMatch(/estarían a favor unos \d+ de 27 países/);
    pulsar(foco('abrir'));
    expect(texto(ver('[data-parte="propuesta"]'))).toMatch(
      /ESP pide negociar un tratado de libre comercio con USA/,
    );
    partida.propuestas![0]!.pide = 'DEU';
    delete partida.propuestas![0]!.voto;
    const otra = abrir(partida);
    otra.pulsar(foco(`propuesta-${partida.propuestas![0]!.id}-false`));
    expect(partida.propuestas![0]!.voto).toBe(false);
    expect(texto(elemento)).not.toMatch(SIN_PONER);
  });
});

describe('lo que se cuenta', () => {
  const hecho = (tipo: string, comercio: HechoComercio): Acontecimiento =>
    ({
      id: 'h1',
      tipo,
      pais: 'ESP',
      fecha: '2010-05-01',
      intensidad: 2,
      poblacion: 0,
      coste: 0,
      popularidad: 0,
      comercio,
    }) as unknown as Acontecimiento;
  it('las noticias tienen todos sus textos', () => {
    const con = { con: 'KOR', tratado: true, fecha: '2010-08-01' } as const;
    const sancion = { de: 'UE', a: 'IRN', nivel: 2 } as const;
    const todos = [
      ...[
        'Abre',
        'No',
        'Oferta',
        'Listo',
        'Dejado',
        'Fracasa',
        'Firmado',
        'Rechazado',
        'SinVotos',
        'Roto',
      ].map((x) => hecho(`tratado${x}`, con)),
      hecho('tratadoPide', { ...con, capitulos: ['normas'] }),
      hecho('tratadoRonda', { ...con, ronda: 2, capitulos: ['normas', 'inversion'] }),
      hecho('tratadoRonda', { ...con, ronda: 3, capitulos: [] }),
      hecho('tratadoRonda', { con: 'KOR', tratado: true, capitulos: ['normas'] }),
      ...(['abrir', 'firmar', 'romper'] as const).map((hace) =>
        hecho('propuestaPide', { ...con, union: 'UE', hace, pide: 'DEU' }),
      ),
      hecho('propuestaVoto', { ...con, union: 'UE', hace: 'abrir', gana: false }),
      hecho('propuestaVota', {
        ...con,
        con: 'IRN',
        union: 'UE',
        hace: 'sancionar',
        sancion,
        gana: true,
        votos: [20, 27],
        parte: 0.7,
      }),
      hecho('sancionPuesta', { con: 'IRN', sancion: { ...sancion, motivo: 'represion' } }),
      hecho('sancionQuitada', { con: 'IRN', sancion }),
      hecho('sancionRecibe', { con: 'UE', sancion: { ...sancion, a: 'ESP' } }),
      hecho('sancionFuera', { con: 'UE', sancion: { ...sancion, a: 'ESP' } }),
      hecho('sancionCorta', { con: 'RUS', tratado: true, parte: 0.3 }),
      hecho('sancionCede', { con: 'IRN', sancion, motivo: 'represion' }),
    ];
    const tipos = textos.juego.hechos.tipos as Record<string, unknown>;
    for (const h of todos) {
      expect(tipos[h.tipo], h.tipo).toBeDefined();
      const todo = [
        titularDe(h),
        detalleDe(h),
        ...lineasDe(h),
        ...cifrasDe(h).flat().map(String),
      ].join(' ');
      expect(todo, h.tipo).not.toMatch(SIN_PONER);
    }
    expect(titularDe(todos.at(-1)!)).toMatch(/IRN cede y permite las protestas/);
    expect(titularDe(todos.find((h) => h.tipo === 'sancionPuesta')!)).toBe(
      'La Unión Europea impone sanciones amplias a IRN',
    );
  });
  it('al entrar en vigor se ve la firma, con los capítulos y los votos', () => {
    const partida = nueva();
    partida.tratados = [{ entre: ['USA', 'KOR'], abre: todosA(2), desde: '2010-05-01' }];
    const votado = {
      ...hecho('tratadoFirmado', { con: 'KOR', tratado: true }),
      pais: 'USA',
      votacion: {
        escanos: 435,
        aFavor: 250,
        enContra: 170,
        abstenciones: 15,
        aprobada: true,
        cambios: [],
      },
    } as unknown as Acontecimiento;
    expect(esDeFirma(votado)).toBe(true);
    mostrarFirma(partida, votado);
    const ventana = () => document.querySelector('.firma')!;
    expect(ventana().querySelectorAll('.escena-firma__trazo')).toHaveLength(2);
    expect(texto(ventana())).toMatch(/Alimentos ?Del todo.*Votos a favor ?250 de 435/);
    // De una unión, su bandera.
    mostrarFirma(partida, hecho('tratadoFirmado', { con: 'KOR', tratado: true, union: 'UE' }));
    expect(ventana().querySelector('image')!.getAttribute('href')).toContain('uniones/UE.svg');
    expect(texto(ventana())).not.toMatch(SIN_PONER);
  });
  it('las rondas, los plazos y las votaciones están en la agenda', () => {
    const partida = nueva();
    const { pulsar } = abrir(partida);
    pulsar(foco('abre-JPN'));
    pulsar(foco('abrir'));
    const deTratados = () =>
      entradasDe(partida).filter((x) => x.ir === 'politicaComercial/tratados');
    expect(deTratados().map((x) => x.texto)).toEqual(['Ronda del tratado con JPN']);
    partida.negociaciones![0]!.espera = '2010-03-01';
    expect(deTratados()[0]).toMatchObject({ tono: 'plazo' });
    expect(deTratados()[0]!.texto).toMatch(/responder a JPN/);
  });
  it('cada capítulo tiene su nombre y su icono', () => {
    for (const c of CAPITULOS) {
      expect(nombreCapitulo(c)).not.toContain('juego.');
      expect(ICONO_CAPITULO[c]).toBeTruthy();
    }
    expect(describirCapitulos(todosA(1))).toMatch(/Alimentos: en parte · Industria: en parte/);
  });
});

describe('de quién se depende', () => {
  it('se ve en Socios, y al pulsar se abre la ficha de ese país', () => {
    const partida = nueva('ESP');
    const { elemento } = vistaSocios({ partida, decidir: vi.fn() } as unknown as Parameters<
      typeof vistaSocios
    >[0]);
    document.body.replaceChildren(elemento);
    const panel = () => elemento.querySelector('[data-parte="depende"]')!;
    expect(panel().querySelectorAll('li')).toHaveLength(8);
    expect(texto(panel())).toMatch(/Gas ?DZA/);
    expect(texto(panel())).not.toMatch(SIN_PONER);
    panel().querySelector<HTMLButtonElement>(foco('depende-gas'))!.click();
    expect(texto(elemento)).toMatch(/DZA/);
  });
});
