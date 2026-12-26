// @vitest-environment happy-dom
/** Economía › Recursos: minas, búsquedas, bosques y pesca (Fase 50). */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { capaPorId, COLOR_SIN_RESERVAS } from '../src/map/capas';
import { crearAzar } from '../src/sim/azar';
import { decidirGobierno, type AccionGobierno } from '../src/sim/gobierno';
import { CAMPOS_AL_DECIDIR, crearMotor } from '../src/sim/motor';
import { crearPartida, type Partida } from '../src/sim/partida';
import type { ConRecursos } from '../src/sim/recursos';
import type { Mineral } from '../src/sim/recursos-2010';
import {
  cuantoTiene,
  minasPorRegion,
  mineros,
  quienTieneMas,
  repartoPorRegion,
  resumenDeRecursos,
} from '../src/sim/resumen-recursos';
import { mirarCampo, vistaCampo, type VerCampo } from '../src/ui/campo-vista';
import { SONIDO_TIPO } from '../src/ui/hechos-vista';
import { mirarMinas, vistaMinas } from '../src/ui/minas-vista';
import {
  colorDeRegion,
  crearRecursosMapa,
  elegirRecurso,
  mirarEnElMapa,
  parteDelRecurso,
  unidadDelMapa,
} from '../src/ui/recursos-mapa';

const { paises } = JSON.parse(
  readFileSync('public/data/paises-2010.json', 'utf8'),
) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
let semilla = 700;
const nueva = (paisId = 'ESP'): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: semilla++ },
    paises,
    gobiernos,
  );
type Estado = Parameters<typeof cuantoTiene>[0] & ConRecursos;
const de = (partida: Partida): Estado => partida.paises[partida.jugador.paisId] as Estado;
const texto = (e: Element | null | undefined): string =>
  (e?.textContent ?? '').replace(/\s+/g, ' ').trim();

const ids = ['ESP-andalucia', 'ESP-asturias', 'ESP-galicia', 'ESP-castilla-y-leon'];
function preparar(partida: Partida) {
  const decidir = vi.fn((accion: AccionGobierno) => {
    decidirGobierno(partida, accion, crearAzar(3));
  });
  const lugares = {
    lugares: {
      regiones: ids.map((id) => ({ id, punto: [1, 1], camino: 'M0 0h1v1z' })),
      ciudades: [],
      vista: [0, 0, 10, 10],
    },
    pedir: () => Promise.reject(new Error('sin mapa')),
  };
  return { decidir, lugares: lugares as never };
}
function enPantalla(elemento: HTMLElement) {
  document.body.replaceChildren(elemento);
  const pulsar = (nombre: string, dentro: ParentNode = elemento): void => {
    const b = [...dentro.querySelectorAll<HTMLButtonElement>('button')].find(
      (x) => texto(x) === nombre,
    );
    expect(b, nombre).toBeDefined();
    b!.click();
  };
  const foco = (id: string): HTMLElement | null =>
    elemento.querySelector<HTMLElement>(`[data-foco="${id}"]`);
  return { elemento, pulsar, foco };
}
function minas(partida: Partida, que?: Mineral, region?: string) {
  const { decidir, lugares } = preparar(partida);
  const irARecurso = vi.fn();
  mirarMinas(partida, que, region);
  const { elemento } = vistaMinas({ partida, decidir, lugares, irARecurso });
  return { ...enPantalla(elemento), decidir, irARecurso };
}
function campo(partida: Partida, ver?: VerCampo) {
  const { decidir, lugares } = preparar(partida);
  mirarCampo(partida, ver);
  const { elemento } = vistaCampo({ partida, decidir, lugares });
  return { ...enPantalla(elemento), decidir };
}
beforeEach(() => document.body.replaceChildren());

describe('el resumen de los recursos (tarea f50-t4)', () => {
  it('están los que tiene cada país, con su parte del mundo y lo que durarán', () => {
    const chile = resumenDeRecursos(nueva('CHL'), 'CHL');
    const cobre = chile.find((f) => f.que === 'cobre')!;
    expect(cobre.mundo).toBeGreaterThan(0.25);
    expect(cobre.anios).toBeGreaterThan(15);
    expect(cobre.vale).toBeGreaterThan(2e10);
    // Los bosques y el agua se recuperan: no se cuenta lo que duran.
    for (const que of ['madera', 'pesca', 'cultivo', 'agua']) {
      expect(chile.find((f) => f.que === que)!.anios, que).toBe(Infinity);
    }
    // Un país sin minas no las tiene en la lista.
    expect(resumenDeRecursos(nueva('LUX'), 'LUX').some((f) => f.que === 'cobre')).toBe(false);
  });

  it('se sabe quién más tiene y quién más saca', () => {
    const partida = nueva();
    expect(quienTieneMas(partida, 'tierrasRaras', 'saca', 1)[0]!.pais).toBe('CHN');
    expect(quienTieneMas(partida, 'petroleo', 'queda', 3)).toHaveLength(3);
    const suma = quienTieneMas(partida, 'cobre', 'saca', 500).reduce((n, x) => n + x.parte, 0);
    expect(suma).toBeCloseTo(1, 5);
  });

  it('en un país, unas regiones durarán más que otras, y la suma es la del país', () => {
    const estado = de(nueva('CHL'));
    const suyas = minasPorRegion(estado, 'cobre');
    const [saca, queda] = cuantoTiene(estado, 'cobre', '2010-01-01');
    expect(suyas.reduce((n, z) => n + z.saca, 0) / saca).toBeCloseTo(1, 2);
    expect(suyas.reduce((n, z) => n + z.queda, 0) / queda).toBeCloseTo(1, 5);
    const duran = suyas.map((z) => z.anios);
    expect(Math.max(...duran) / Math.min(...duran)).toBeGreaterThan(1.3);
    expect(mineros(estado)).toBeGreaterThan(20000);
  });
});

describe('la pestaña «Minas» (tarea f50-t4)', () => {
  it('sirve para países muy distintos, sin que falte ningún texto', () => {
    for (const id of ['ESP', 'USA', 'CHL', 'COD', 'SAU', 'LUX', 'NRU', 'CHN']) {
      const { elemento } = minas(nueva(id));
      expect(texto(elemento), id).not.toMatch(/juego\.|NaN|undefined|Infinity/);
    }
  });

  it('se elige un mineral, y los demás recursos llevan a su pantalla', () => {
    const { elemento, foco, irARecurso } = minas(nueva());
    foco('recurso-carbon')!.click();
    expect(elemento.querySelector('.recursos__mineral')!.getAttribute('data-que')).toBe('carbon');
    foco('ver-petroleo')!.click();
    expect(irARecurso).toHaveBeenCalledWith('petroleo');
    expect(elemento.querySelector('.recursos__mineral')!.getAttribute('data-que')).toBe('carbon');
  });

  it('el ritmo: se ve lo que pasará antes de aplicarlo, y se puede deshacer', () => {
    const partida = nueva('CHL');
    const { elemento, pulsar, foco, decidir } = minas(partida, 'cobre');
    pulsar('Reducir');
    expect(foco('ritmo-aplicar')).not.toBeNull();
    foco('ritmo-deshacer')!.click();
    expect(foco('ritmo-aplicar')).toBeNull();
    pulsar('Reducir');
    foco('ritmo-aplicar')!.click();
    expect(decidir).toHaveBeenCalledTimes(1);
    expect(de(partida).recursos.minas.cobre!.ritmo).toBe(1);
    expect(texto(elemento.querySelector('[data-recurso="cobre"]'))).toContain(
      'Producción reducida',
    );
  });

  it('en una región se abre una mina, se busca o se cierra lo que hay', () => {
    const partida = nueva('CHL');
    const [zona] = minasPorRegion(de(partida), 'cobre');
    const { elemento, pulsar, foco } = minas(partida, 'cobre', zona!.region);
    expect(texto(elemento.querySelector('.obras__pedido'))).toContain('Inversión de las empresas');
    foco('mina-abrir')!.click();
    expect(de(partida).recursos.obras).toHaveLength(1);
    expect(texto(elemento.querySelector('.internet__marcha'))).toContain('Mina de cobre en');
    expect(texto(elemento.querySelector('.obras__pedido'))).toContain('Ya se está abriendo');
    pulsar('Buscar yacimientos');
    foco('busca-empezar')!.click();
    expect(de(partida).recursos.buscan).toHaveLength(1);
    pulsar('Cancelar la mina');
    expect(de(partida).recursos.obras ?? []).toHaveLength(0);
    pulsar('Cerrar las minas');
    const antes = cuantoTiene(de(partida), 'cobre', partida.fecha)[0];
    foco('mina-cerrar')!.click();
    expect(cuantoTiene(de(partida), 'cobre', partida.fecha)[0]).toBeLessThan(antes);
  });

  it('en una región sin nada conocido solo se puede buscar', () => {
    const partida = nueva();
    const { elemento, foco } = minas(partida, 'cobre', 'ESP-castilla-y-leon');
    expect(elemento.querySelector('[data-hacer]')!.getAttribute('data-hacer')).toBe('buscar');
    expect(foco('busca-empezar')).not.toBeNull();
  });
});

describe('la pestaña «Bosques y pesca» (tarea f50-t4)', () => {
  it('sirve para países muy distintos, sin que falte ningún texto', () => {
    for (const id of ['ESP', 'BRA', 'SAU', 'LUX', 'NOR', 'MNG']) {
      for (const ver of ['bosques', 'mar', 'cultivos'] as const) {
        const { elemento } = campo(nueva(id), ver);
        expect(texto(elemento), `${id} ${ver}`).not.toMatch(/juego\.|NaN|undefined|Infinity/);
      }
    }
  });

  it('un país sin mar no decide sobre la pesca del mar', () => {
    expect(campo(nueva('LUX')).elemento.querySelector('[data-norma="pesca"]')).toBeNull();
    expect(campo(nueva('ESP')).elemento.querySelector('[data-norma="pesca"]')).not.toBeNull();
  });

  it('proteger la pesca: menos ahora y más peces después; se aplica y se nota', () => {
    const partida = nueva();
    const { elemento, pulsar, foco } = campo(partida, 'mar');
    pulsar('Proteger', elemento.querySelector('[data-norma="pesca"]')!);
    expect(texto(elemento)).toContain('Previsión con los cambios');
    foco('campo-aplicar')!.click();
    expect(de(partida).recursos.pesca.norma).toBe(0);
    expect(foco('campo-aplicar')).toBeNull();
  });
});

describe('la capa «Recursos naturales» del mapa (tarea f50-t3)', () => {
  const mapa = {
    enlacesDeRegiones: (de: string) =>
      de.startsWith('CHL') || de.startsWith('ESP')
        ? [
            [
              [10, 10],
              [10, 10],
            ] as const,
          ]
        : [],
  };
  it('la parte del mundo de cada país y de cada región cuadra', () => {
    const partida = nueva('CHL');
    mirarEnElMapa('cobre');
    expect(parteDelRecurso(partida, 'CHL')).toBeGreaterThan(15);
    expect(parteDelRecurso(partida, 'LUX')).toBe(0);
    const suma = Object.keys(partida.paises).reduce(
      (n, pais) => n + (parteDelRecurso(partida, pais) ?? 0),
      0,
    );
    expect(suma).toBeCloseTo(100, 3);
    for (const que of ['cobre', 'petroleo', 'madera', 'pesca', 'cultivo'] as const) {
      const reparto = repartoPorRegion(partida.paises.CHL, que, 'saca');
      expect(
        reparto.reduce((n, [, x]) => n + x, 0),
        que,
      ).toBeCloseTo(1, 5);
    }
    const capa = capaPorId('recursos')!;
    const color = colorDeRegion(partida, capa);
    const [grande] = [...repartoPorRegion(partida.paises.CHL, 'cobre', 'queda')].sort(
      (a, b) => b[1] - a[1],
    );
    expect(capa.colores).toContain(color(grande![0]));
    expect(color('CHL-no-existe')).toBe(COLOR_SIN_RESERVAS);
  });

  it('en la leyenda se elige el recurso, y si son reservas o producción', () => {
    mirarEnElMapa('cobre');
    const cambia = vi.fn();
    let leyenda = elegirRecurso(cambia);
    expect(leyenda.querySelectorAll('option')).toHaveLength(17);
    expect(unidadDelMapa()).toContain('reservas');
    [...leyenda.querySelectorAll('button')].find((b) => texto(b) === 'Producción')!.click();
    expect(unidadDelMapa()).toContain('producción');
    const lista = leyenda.querySelector('select')!;
    lista.value = 'pesca';
    lista.dispatchEvent(new Event('change'));
    expect(cambia).toHaveBeenCalledTimes(2);
    leyenda = elegirRecurso(cambia);
    // De la pesca no hay reservas.
    expect(leyenda.querySelectorAll('button')).toHaveLength(0);
    expect(unidadDelMapa()).toContain('pesca');
  });

  it('con la capa se ven los yacimientos; las minas en marcha, siempre', () => {
    const partida = nueva('CHL');
    mirarEnElMapa('cobre');
    let puesta = true;
    const abrir = vi.fn();
    const vista = crearRecursosMapa(mapa as never, partida, () => puesta, abrir);
    vista.refrescar();
    const vistos = (): number =>
      [...vista.elemento.querySelectorAll<HTMLElement>('.yacimientos__uno')].filter(
        (x) => !x.hidden,
      ).length;
    expect(vistos()).toBeGreaterThan(3);
    puesta = false;
    const [zona] = minasPorRegion(de(partida), 'cobre');
    decidirGobierno(
      partida,
      { tipo: 'recursos', accion: { mina: { que: 'cobre', region: zona!.region, tamano: 0 } } },
      crearAzar(3),
    );
    vista.refrescar();
    expect(vistos()).toBe(0);
    const marca = vista.elemento.querySelector<HTMLElement>('.recursos-mapa__marca')!;
    expect(marca.title).toContain('Mina de cobre en');
    marca.click();
    expect(abrir).toHaveBeenCalledWith(zona!.region, 'cobre');
  });

  it('cada hecho suena según lo que cuenta', () => {
    expect(SONIDO_TIPO.minaLista).toBe('minaAbierta');
    expect(SONIDO_TIPO.busquedaNada).toBe('sondeoVacio');
  });
});

describe('en pausa, lo que se decide se ve al momento', () => {
  it('el motor devuelve el estado de todos los sistemas que se deciden', () => {
    const motor = crearMotor({ sistemas: [] });
    const partida = nueva('CHL');
    motor.atender({ tipo: 'empezar', partida });
    const [gobierno] = motor.atender({
      tipo: 'gobierno',
      accion: { tipo: 'recursos', accion: { cambio: { ritmo: { cobre: 3 } } } },
    });
    if (gobierno?.tipo !== 'gobierno') throw new Error('falta el Gobierno');
    expect(gobierno.propio.recursos!.minas.cobre!.ritmo).toBe(3);
    for (const campo of ['energia', 'telecom', 'vivienda', 'agua', 'recursos'] as const) {
      expect(CAMPOS_AL_DECIDIR).toContain(campo);
      expect(gobierno.propio[campo], campo).toBeDefined();
    }
  });
});
