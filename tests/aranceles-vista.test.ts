// @vitest-environment happy-dom
/** Economía › Comercio › Política comercial (Fase 57): la pestaña, las noticias y la agenda. */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import textos from '../src/i18n/es.json';
import { CUPOS, GRUPOS } from '../src/sim/aranceles';
import { crearAzar } from '../src/sim/azar';
import type { Queja } from '../src/sim/decidir-aranceles';
import type { Acontecimiento } from '../src/sim/acontecimientos';
import { sumarMeses } from '../src/sim/efectos';
import { decidirGobierno, type AccionGobierno } from '../src/sim/gobierno';
import { crearPartida, type Partida } from '../src/sim/partida';
import { mirarAranceles, vistaAranceles } from '../src/ui/aranceles-vista';
import { entradasDe } from '../src/ui/entradas-agenda';
import { cifrasDe, detalleDe, lineasDe, titularDe } from '../src/ui/hechos-vista';
import { ICONO_GRUPO, nombreAduana, nombreGrupo } from '../src/ui/nombres-aranceles';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
const crear = (paisId: string): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: 5859 },
    conjunto.paises,
    gobiernos,
  );
const base = { USA: crear('USA'), ESP: crear('ESP') };
let n = 0;
const nueva = (pais: keyof typeof base = 'USA'): Partida => ({
  ...structuredClone(base[pais]),
  id: `p-aranceles-${n++}`,
});
const texto = (e: Element | null | undefined): string =>
  (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
function abrir(partida: Partida) {
  const decidir = vi.fn((accion: AccionGobierno) => {
    decidirGobierno(partida, accion, crearAzar(3));
  });
  const vista = vistaAranceles({ partida, decidir } as unknown as Parameters<
    typeof vistaAranceles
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

describe('la pestaña', () => {
  it('enseña lo que paga cada grupo, sin hablar del PIB ni dejar textos sin poner', () => {
    for (const pais of ['USA', 'ESP'] as const) {
      const { elemento } = abrir(nueva(pais));
      expect(elemento.querySelectorAll('.aranceles__grupo')).toHaveLength(GRUPOS.length);
      expect(texto(elemento)).not.toMatch(/PIB|juego\.|undefined|NaN|\{/);
    }
    for (const g of GRUPOS) {
      expect(nombreGrupo(g)).not.toContain('juego.');
      expect(ICONO_GRUPO[g]).toBeTruthy();
    }
  });
  it('se elige un país, un grupo y un arancel, se ve lo que se espera y se aprueba', () => {
    const partida = nueva();
    mirarAranceles(partida, { medio: 'contra', con: 'CHN', grupo: 'maquinas' });
    const { ver, mover, pulsar, decidir } = abrir(partida);
    mover('[data-foco="arancel-valor"]', 25);
    const previsto = ver('.aranceles__previsto');
    expect(texto(previsto)).toMatch(/Recaudación al año/);
    expect(texto(previsto)).toMatch(/Sectores que ganan/);
    expect(previsto.querySelector('[data-responde]')).not.toBeNull();
    pulsar('.aranceles__previsto [data-foco="aplicar"]');
    expect(decidir).toHaveBeenCalledWith({
      tipo: 'aranceles',
      accion: { cambia: { contra: 'CHN', grupo: 'maquinas', valor: 25 } },
    });
    expect(partida.aduanas!.USA!.contra!.CHN!.maquinas!.valor).toBe(25);
  });
  it('las cuotas y las ayudas a la exportación también', () => {
    const partida = nueva();
    mirarAranceles(partida, { medio: 'cupo', grupo: 'textil' });
    const { pulsar, decidir } = abrir(partida);
    pulsar(`[data-foco="cupo-${CUPOS[2]}"]`);
    pulsar('.aranceles__previsto [data-foco="aplicar"]');
    expect(decidir).toHaveBeenLastCalledWith({
      tipo: 'aranceles',
      accion: { cambia: { cupo: 'textil', parte: CUPOS[2] } },
    });
    pulsar('[data-foco="medio-prima"]');
    pulsar('[data-foco="prima-2"]');
    pulsar('.aranceles__previsto [data-foco="aplicar"]');
    expect(decidir).toHaveBeenLastCalledWith({
      tipo: 'aranceles',
      accion: { prima: 'textil', nivel: 2 },
    });
  });
  it('en una unión se pide y se ve lo probable que es; y se vota lo que piden otros', () => {
    const partida = nueva('ESP');
    mirarAranceles(partida, { medio: 'contra', con: 'CHN', grupo: 'textil' });
    const { ver, mover, pulsar } = abrir(partida);
    expect(texto(ver('[data-parte="ahora"]'))).toContain('Unión Europea');
    mover('[data-foco="arancel-valor"]', 10);
    expect(texto(ver('.aranceles__voto'))).toMatch(/de 27 países.*\d+\s*%/);
    pulsar('.aranceles__previsto [data-foco="aplicar"]');
    expect(partida.votaciones).toHaveLength(1);
    expect(texto(ver('[data-parte="votacion"]'))).toContain('El voto del país ya cuenta a favor');
    const otra = nueva('ESP');
    otra.votaciones = [
      {
        id: 'v9',
        union: 'UE',
        pide: 'FRA',
        cambio: { contra: 'CHN', grupo: 'textil', valor: 10 },
        fecha: sumarMeses(otra.fecha, 2),
      },
    ];
    const vota = abrir(otra);
    vota.pulsar('[data-foco="voto-v9-false"]');
    expect(otra.votaciones[0]!.voto).toBe(false);
    expect(vota.ver('[data-foco="voto-v9-false"]').getAttribute('aria-pressed')).toBe('true');
  });
  it('las barreras de los demás: se responde o se denuncia; y un fallo perdido se cumple o no', () => {
    const partida = nueva();
    partida.aduanas = {
      CHN: { contra: { USA: { alimentos: { valor: 30, desde: partida.fecha } } } },
    };
    const { ver, pulsar } = abrir(partida);
    expect(texto(ver('[data-parte="barreras"]'))).toContain('30 %');
    pulsar('[data-foco^="denunciar"]');
    expect(partida.quejas).toHaveLength(1);
    expect(texto(ver('[data-parte="omc"]'))).toContain('Denuncia contra');
    const otra = nueva();
    otra.aduanas = {
      USA: { contra: { CHN: { textil: { valor: 30, desde: otra.fecha } } } },
    };
    const queja: Queja = {
      id: 'q1',
      de: 'CHN',
      contra: 'USA',
      medida: { clase: 'contra', grupo: 'textil', contra: 'CHN' },
      fecha: otra.fecha,
      hasta: sumarMeses(otra.fecha, 3),
    };
    otra.quejas = [queja];
    abrir(otra).pulsar('[data-foco="fallo-q1-true"]');
    expect(otra.quejas).toBeUndefined();
    expect(otra.aduanas?.USA?.contra).toBeUndefined();
  });
});

describe('noticias y agenda', () => {
  const comercio = {
    con: 'CHN',
    grupo: 'textil',
    antes: 7,
    ahora: 20,
    medida: 'contra',
    fecha: '2010-09-01',
    denuncia: 'CHN',
    gana: true,
    union: 'UE',
    pide: 'FRA',
    votos: [15, 27],
    gente: 0.7,
    ventas: 1e9,
  };
  const TIPOS = [
    'arancelCambia',
    'arancelRecibe',
    'arancelFuera',
    'primaExportar',
    'unionPide',
    'unionPropone',
    'unionVoto',
    'unionVota',
    'omcDenuncia',
    'omcFallo',
    'omcCumple',
  ] as const;
  it('todas tienen su titular y sus cifras, sin huecos', () => {
    for (const tipo of TIPOS) {
      const tieneNombre = tipo in textos.juego.hechos.tipos;
      expect(tieneNombre, tipo).toBe(true);
      for (const cambios of [
        {},
        { ahora: 0, gana: false, denuncia: 'ESP', medida: 'general' },
        { medida: 'cupo', antes: 1, ahora: 0.5, fecha: undefined },
        { medida: 'prima', ahora: 0.07, antes: 0 },
      ]) {
        const hecho = {
          tipo,
          pais: 'ESP',
          fecha: '2010-05-01',
          comercio: { ...comercio, ...cambios },
        } as unknown as Acontecimiento;
        for (const linea of [titularDe(hecho), detalleDe(hecho), ...lineasDe(hecho)]) {
          expect(linea, `${tipo} ${JSON.stringify(cambios)}`).not.toMatch(
            /juego\.|\{|undefined|NaN/,
          );
        }
        for (const c of cifrasDe(hecho)) {
          expect(JSON.stringify(c)).not.toMatch(/juego\.|undefined|NaN/);
        }
      }
    }
  });
  it('la votación y el fallo de la OMC están en la agenda', () => {
    const partida = nueva('ESP');
    const fecha = sumarMeses(partida.fecha, 2);
    partida.votaciones = [
      {
        id: 'v1',
        union: 'UE',
        pide: 'FRA',
        cambio: { contra: 'CHN', grupo: 'textil', valor: 10 },
        fecha,
      },
    ];
    partida.quejas = [
      {
        id: 'q1',
        de: 'UE',
        contra: 'CHN',
        medida: { clase: 'contra', grupo: 'textil', contra: 'UE' },
        fecha,
      },
    ];
    const suyas = JSON.stringify(entradasDe(partida));
    expect(suyas).toContain('Votación en');
    expect(suyas).toContain('Fallo de la OMC');
    expect(suyas).not.toMatch(/juego\./);
    expect(nombreAduana('UE')).toBe('la Unión Europea');
  });
});
