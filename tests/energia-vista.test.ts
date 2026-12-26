// @vitest-environment happy-dom
/** Política › Infraestructuras › Energía: el mix, el consumo y las centrales (Fase 45). */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { maquetaObra } from '../src/av/maqueta-obra';
import type { Acontecimiento } from '../src/sim/acontecimientos';
import { crearAzar } from '../src/sim/azar';
import type { EstadoConEnergia } from '../src/sim/energia';
import { CENTRALES, type TipoCentral } from '../src/sim/energia-2010';
import { decidirGobierno, type AccionGobierno } from '../src/sim/gobierno';
import { crearPartida, type EstadoPais, type Partida } from '../src/sim/partida';
import { mirarCentral, vistaEnergia } from '../src/ui/energia-vista';
import { cifrasDe, iconoDe, lineasDe, titularDe } from '../src/ui/hechos-vista';
import { barraDelMix, COLOR_CENTRAL, columnasDelMix, ORDEN_MIX } from '../src/ui/mix-electrico';
import { nombreInfra, potencia, teravatios } from '../src/ui/nombres-infraestructuras';

const { paises } = JSON.parse(
  readFileSync('public/data/paises-2010.json', 'utf8'),
) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
let semilla = 91;
const nueva = (paisId = 'ESP'): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: semilla++ },
    paises,
    gobiernos,
  );
const texto = (e: Element | null | undefined): string =>
  (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
const de = (partida: Partida): EstadoPais & EstadoConEnergia =>
  partida.paises[partida.jugador.paisId] as EstadoPais & EstadoConEnergia;

function montar(partida: Partida, extra: { enElMinisterio?: boolean } = {}) {
  const decidir = vi.fn((accion: AccionGobierno) => {
    decidirGobierno(partida, accion, crearAzar(3));
  });
  const lugares = { lugares: null, pedir: () => Promise.reject(new Error('sin mapa')) };
  const { elemento } = vistaEnergia({ partida, decidir, lugares: lugares as never, ...extra });
  document.body.append(elemento);
  return {
    elemento,
    decidir,
    foco: (cual: string) => elemento.querySelector<HTMLButtonElement>(`[data-foco="${cual}"]`),
    pulsar(nombre: string): void {
      [...elemento.querySelectorAll<HTMLButtonElement>('button')]
        .find((b) => texto(b) === nombre)!
        .click();
    },
  };
}

describe('Política › Infraestructuras › Energía', () => {
  beforeEach(() => document.body.replaceChildren());

  it('enseña con qué se produce, quién la gasta y lo que se prevé', () => {
    const { elemento } = montar(nueva('FRA'));
    const todo = texto(elemento);
    expect(todo).not.toContain('juego.');
    expect(todo).toMatch(/Consumo\s*5\d\d TWh al año/);
    expect(todo).toMatch(/Producción sin CO₂\s*(8|9)\d %/);
    // La barra: la nuclear, la mayor parte.
    const nuclear = [...elemento.querySelectorAll('.partes__bloque')].find((b) =>
      b.getAttribute('aria-label')!.startsWith('Nuclear'),
    )!;
    expect(nuclear.getAttribute('aria-label')).toMatch(/\((7|8)\d\s%\)/);
    // Una columna hoy y tres previstas.
    expect(elemento.querySelectorAll('.mix-anios li')).toHaveLength(4);
    expect(elemento.querySelectorAll('.mix-anios li[data-previsto]')).toHaveLength(3);
    expect(todo).toContain('Hogares');
  });

  it('cada tipo tiene su color, sus cifras y sus normas, y no falta ningún texto', () => {
    const partida = nueva();
    const { elemento, pulsar } = montar(partida);
    pulsar('Centrales');
    expect(new Set(Object.values(COLOR_CENTRAL)).size).toBe(CENTRALES.length);
    expect([...ORDEN_MIX].sort()).toEqual([...CENTRALES].sort());
    for (const tipo of CENTRALES) {
      pulsar(nombreInfra(tipo));
      const suya = elemento.querySelector(`[data-central="${tipo}"].energia__central`);
      expect(texto(suya), tipo).toContain('Normas para las empresas');
      expect(texto(suya), tipo).toMatch(/Potencia\s*[\d.,]+ [MG]W/);
      expect(texto(suya), tipo).not.toContain('juego.');
    }
  });

  it('probar una norma enseña lo que cuesta y lo que cambia; al aplicarla, se decide', () => {
    const partida = nueva();
    const { elemento, decidir, pulsar, foco } = montar(partida);
    pulsar('Centrales');
    pulsar('Carbón');
    expect(foco('energia-aplicar')).toBeNull();
    pulsar('En 5 años');
    expect(texto(elemento)).toContain('Compensación a sus dueños');
    const fila = elemento.querySelector('[data-medida="mw"]')!;
    expect(texto(fila)).toContain('0 MW');
    expect(de(partida).energia.politica.carbon).toBeUndefined();
    // Deshacer no cambia nada.
    foco('energia-deshacer')!.click();
    expect(foco('energia-aplicar')).toBeNull();
    pulsar('En 5 años');
    pulsar('Prohibidas');
    foco('energia-aplicar')!.click();
    expect(decidir).toHaveBeenCalledWith({
      tipo: 'energia',
      accion: { que: 'carbon', cambio: { cierre: 5, permiso: false } },
    });
    expect(de(partida).energia.politica.carbon).toMatchObject({ sinPermiso: true });
    expect(texto(elemento.querySelector('.energia__estado'))).toMatch(/Prohibidas.*Cierre/);
    expect(foco('energia-aplicar')).toBeNull();
  });

  it('el Estado construye en una región, sabiendo el viento que hace', () => {
    const partida = nueva();
    const { elemento, pulsar, foco } = montar(partida);
    mirarCentral(partida, 'solar', 'ESP-galicia');
    pulsar('Centrales');
    pulsar('Eólica');
    foco('obras-ESP-galicia')!.click();
    const detalle = (): string => texto(elemento.querySelector('.infra__detalle'));
    pulsar('Construir');
    expect(detalle()).toContain('Viento, frente a la media');
    expect(detalle()).toMatch(/(Dará|Costará) al Estado/);
    expect(detalle()).toContain('Coste de producirla');
    expect(detalle()).not.toContain('juego.');
    const antes = de(partida).infraestructuras.obras.length;
    foco('obra-empezar')!.click();
    expect(de(partida).infraestructuras.obras).toHaveLength(antes + 1);
    expect(texto(elemento.querySelector('.obras__obra h4'))).toMatch(/parque eólico/);
  });

  it('avisa si falta electricidad, y desde el ministerio no hace falta ir al ministerio', () => {
    const partida = nueva();
    const { energia } = de(partida);
    energia.falta = 0.1 * energia.demanda;
    const { elemento } = montar(partida);
    expect(texto(elemento.querySelector('.energia__falta'))).toContain('10 %');
    expect(
      elemento.querySelector('[data-ir="ministerio-energia/infraestructuras"]'),
    ).not.toBeNull();
    const enSuSitio = montar(partida, { enElMinisterio: true }).elemento;
    expect(enSuSitio.querySelector('[data-ir]')).toBeNull();
  });

  it('un país de una sola región también tiene su pantalla', () => {
    const { elemento, pulsar } = montar(nueva('MCO'));
    expect(texto(elemento)).not.toContain('juego.');
    pulsar('Red eléctrica');
    expect(texto(elemento)).toContain('toda la electricidad está en la misma red');
    expect(texto(elemento)).toMatch(/FRA206 km100 MW/);
    expect(texto(elemento)).not.toContain('juego.');
    pulsar('Centrales');
    expect(texto(elemento)).toContain('Centrales del Estado');
  });
});

describe('las noticias y los dibujos de la electricidad', () => {
  const hecho = (tipo: 'politicaEnergia' | 'faltaLuz', energia: object): Acontecimiento =>
    ({ id: 'x', tipo, pais: 'ESP', fecha: '2012-03-01', popularidad: -1, energia }) as never;

  it('cuentan lo que se ha decidido', () => {
    const titular = (energia: object): string => titularDe(hecho('politicaEnergia', energia));
    expect(titular({ que: 'carbon', permiso: false })).toContain(
      'prohíbe las centrales de carbón nuevas',
    );
    expect(titular({ que: 'eolica', permiso: false })).toContain(
      'prohíbe los parques eólicos nuevos',
    );
    expect(titular({ que: 'nuclear', permiso: true, ayuda: [0, 2] })).toContain(
      'permite construir centrales nucleares y sube las ayudas a las centrales nucleares',
    );
    expect(titular({ que: 'nuclear', cierre: '2022-01-01' })).toMatch(
      /cerrará las centrales nucleares antes de ene/,
    );
    expect(titular({ que: 'nuclear', cierre: '' })).toContain('anula el cierre');
    expect(titular({ que: 'solar', primas: 5, ayuda: [2, 0] })).toContain(
      'deja de pagar las ayudas prometidas a las plantas solares',
    );
    const falta = hecho('faltaLuz', { falta: 0.043 });
    expect(cifrasDe(falta).map((c) => c.valor)).toContain('4,3 %');
    expect(iconoDe(falta.tipo)).toBe('bombilla');
    expect(lineasDe(falta).join(' ')).not.toContain('juego.');
  });

  it('cada central tiene su maqueta, en obras y terminada', () => {
    for (const tipo of CENTRALES) {
      const [obras, acabada] = (['obras', 'terminada'] as const).map((momento) =>
        maquetaObra(tipo, 0.5, momento),
      );
      expect(obras!.querySelectorAll('path').length, tipo).toBeGreaterThan(3);
      expect(acabada!.innerHTML, tipo).not.toMatch(/NaN|undefined/);
      expect(obras!.innerHTML, tipo).not.toMatch(/NaN|undefined/);
    }
    expect(maquetaObra('eolica', 1, 'terminada').querySelectorAll('.maqueta__palas')).toHaveLength(
      3,
    );
  });

  it('las columnas del mix tienen un trozo por tipo que cuenta, y las cifras se leen bien', () => {
    const mix = Object.fromEntries(CENTRALES.map((x) => [x, x === 'gas' ? 60 : 0])) as Record<
      TipoCentral,
      number
    >;
    mix.solar = 40;
    const grafico = columnasDelMix([{ nombre: '2012', genera: mix }]);
    expect(grafico.querySelectorAll('[data-central]')).toHaveLength(2);
    expect(grafico.querySelector('[data-central="gas"]')!.getAttribute('title')).toBe(
      'Gas: 60 TWh (60 %)',
    );
    expect(texto(barraDelMix(mix, 10))).toContain('Comprada a otros países · 10 TWh');
    expect(potencia(7800)).toBe('7,8 GW');
    expect(potencia(450)).toBe('450 MW');
    expect(teravatios(4193.7)).toBe('4.194 TWh');
  });
});
