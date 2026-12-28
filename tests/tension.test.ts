// @vitest-environment happy-dom
/** Ayuda, presión, Estados en disputa y mediación (Fase 59, tarea f59-t3): lo que cambia cada cosa y lo que puede salir mal. */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { Acontecimiento } from '../src/sim/acontecimientos';
import { crearAzar, type Azar } from '../src/sim/azar';
import config from '../src/sim/config/tension.json';
import {
  decidirDiplomacia,
  ponerLoQueVenden,
  sistemaDiplomacia,
  type AccionDiplomacia,
  type HechoDiplomacia,
} from '../src/sim/decidir-diplomacia';
import {
  conflictosDelMundo,
  ponerTension,
  preverAyudaPais,
  preverMedia,
  preverPedirAyuda,
  preverPerdon,
  preverPideReconocer,
  preverReconoce,
  preverTension,
  preverVuelve,
} from '../src/sim/decidir-tension';
import { comprarDeuda, tieneDe } from '../src/sim/deuda-ajena';
import { sumarMeses } from '../src/sim/efectos';
import { embajadaDe, preverEmbajada } from '../src/sim/embajadas';
import { fechasSenaladas } from '../src/sim/fechas-senaladas';
import { archivoDe, aTexto, deTexto } from '../src/sim/guardado';
import { preverPacto } from '../src/sim/decidir-pactos';
import { crearPartida, type EstadoPais, type Partida } from '../src/sim/partida';
import { apuntarEntre, relacionEntre } from '../src/sim/relaciones';
import { nivelDeTension, reconoce, sinRelaciones, type Estado } from '../src/sim/tension';
import { preverVisita } from '../src/sim/visitas';
import { vistaPresion } from '../src/ui/ayuda-presion-vista';
import { vistaConflictos } from '../src/ui/conflictos-vista';
import { mirarRelacion, type OpcionesDiplomacia } from '../src/ui/diplomacia-vista';
import { entradasDe } from '../src/ui/entradas-agenda';
import { detalleDe, titularDe } from '../src/ui/hechos-vista';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
const crear = (paisId: string): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: 61 },
    conjunto.paises,
    gobiernos,
  );
const bases = new Map<string, Partida>();
let n = 0;
const nueva = (id = 'ESP'): Partida => {
  if (!bases.has(id)) bases.set(id, crear(id));
  return { ...structuredClone(bases.get(id)!), id: `t${++n}` };
};
const pais = (partida: Partida, id = partida.jugador.paisId): EstadoPais => partida.paises[id]!;
const fijo = (x: number): Azar => Object.assign(crearAzar(1), { siguiente: () => x });
const [siempre, nunca] = [fijo(0), fijo(0.9999)];
const hacer = (partida: Partida, accion: AccionDiplomacia, azar: Azar = siempre) =>
  decidirDiplomacia(partida, partida.jugador.paisId, accion, azar);
const mes = (partida: Partida, azar: Azar): void => {
  partida.fecha = sumarMeses(partida.fecha, 1);
  sistemaDiplomacia([{ ritmo: 'mensual', fecha: partida.fecha }], partida, azar);
};
const imagen = (partida: Partida): number =>
  (pais(partida).imagen!.hechos ?? []).reduce((t, x) => t + x.puntos, 0);
const SUELTO = /juego\.|\{\w+\}|undefined|NaN|\bPIB\b/;

describe('la ayuda', () => {
  it('mejora la relación, sobre todo con los pobres, pero cuesta dinero y popularidad', () => {
    const partida = nueva();
    const p = (a: string, nivel: 1 | 2 | 3) =>
      preverAyudaPais(partida, 'ESP', { a, que: 'dinero', nivel });
    expect(p('MLI', 1).puntos).toBeGreaterThan(p('CHN', 1).puntos);
    expect(p('MAR', 3).puntos).toBeGreaterThan(p('MAR', 1).puntos);
    expect(p('MAR', 3).popularidad).toBeLessThan(p('MAR', 1).popularidad);
    expect(p('USA', 1).no).toBe('rico');
    const [caja, suya] = [pais(partida).tesoreria!, pais(partida, 'MAR').tesoreria!];
    const [antes, gusta] = [relacionEntre(partida, 'ESP', 'MAR'), pais(partida).popularidad!];
    const { coste, puntos } = p('MAR', 2);
    hacer(partida, { ayuda: { a: 'MAR', que: 'dinero', nivel: 2 } }, nunca);
    expect(caja - pais(partida).tesoreria!).toBeCloseTo(coste, -1);
    expect(pais(partida, 'MAR').tesoreria! - suya).toBeCloseTo(coste, -1);
    expect(relacionEntre(partida, 'ESP', 'MAR') - antes).toBeCloseTo(puntos, 0);
    expect(pais(partida).popularidad!).toBeLessThan(gusta);
    expect(p('MAR', 1).no).toBe('pronto');
  });

  it('donde hay poco control, la mitad del dinero se puede perder; con alimentos, no', () => {
    const [partida, otra] = [nueva(), nueva()];
    const pide = { a: 'CUB', nivel: 2 as const };
    expect(preverAyudaPais(partida, 'ESP', { ...pide, que: 'dinero' }).pierde).toBeGreaterThan(0);
    expect(preverAyudaPais(partida, 'ESP', { ...pide, que: 'alimentos' }).pierde).toBe(0);
    const hecho = hacer(partida, { ayuda: { ...pide, que: 'dinero' } }, siempre) as Acontecimiento;
    expect(hecho.diplomacia!.como).toBe('mal');
    hacer(otra, { ayuda: { ...pide, que: 'dinero' } }, nunca);
    expect(relacionEntre(partida, 'ESP', 'CUB')).toBeLessThan(relacionEntre(otra, 'ESP', 'CUB'));
  });

  it('la piden los países con poco dinero, y pedir baja la imagen aunque digan que no', () => {
    expect(preverPedirAyuda(nueva(), 'ESP', 'USA').no).toBe('sobra');
    const [si, no] = [nueva('SEN'), nueva('SEN')];
    const p = preverPedirAyuda(si, 'SEN', 'FRA');
    expect(p.no).toBeNull();
    const caja = pais(si).tesoreria!;
    hacer(si, { pideAyuda: 'FRA' }, siempre);
    expect(pais(si).tesoreria! - caja).toBeCloseTo(p.da, -1);
    const cajaNo = pais(no).tesoreria!;
    hacer(no, { pideAyuda: 'FRA' }, nunca);
    expect(pais(no).tesoreria!).toBe(cajaNo);
    expect(imagen(no)).toBeLessThan(0);
    expect(preverPedirAyuda(no, 'SEN', 'USA').no).toBe('pronto');
  });

  it('perdonar una deuda: el otro debe menos y se deja de cobrar', () => {
    const partida = nueva();
    expect(preverPerdon(partida, 'ESP', 'MAR').no).toBe('nada');
    expect(comprarDeuda(partida, 'ESP', 'MAR', 5e8)).toBe(true);
    const { deuda } = pais(partida, 'MAR').presupuesto!;
    const tiene = tieneDe(partida, 'ESP', 'MAR');
    const antes = relacionEntre(partida, 'ESP', 'MAR');
    const p = preverPerdon(partida, 'ESP', 'MAR');
    expect(p.popularidad).toBeLessThan(0);
    hacer(partida, { perdona: 'MAR' });
    expect(deuda - pais(partida, 'MAR').presupuesto!.deuda).toBeCloseTo(tiene, -1);
    expect(tieneDe(partida, 'ESP', 'MAR')).toBe(0);
    expect(pais(partida).deudaAjena?.MAR).toBeUndefined();
    expect(relacionEntre(partida, 'ESP', 'MAR')).toBeGreaterThan(antes + 2);
  });
});

describe('la presión', () => {
  it('cada paso empeora más la relación y las ventas, y sin motivo empeora la imagen', () => {
    const partida = nueva();
    const p = ([1, 2, 3] as const).map((x) => preverTension(partida, 'ESP', 'MAR', x));
    expect(p[1]!.puntos).toBeLessThan(p[0]!.puntos);
    expect(p[2]!.puntos).toBeLessThan(p[1]!.puntos);
    expect(p[2]!.vende).toBeLessThan(p[1]!.vende);
    expect(p[2]!.responde).toBeGreaterThan(p[0]!.responde);
    expect(p.every((x) => x.imagen < 0 && x.cede === 0)).toBe(true);
    const antes = relacionEntre(partida, 'ESP', 'MAR');
    hacer(partida, { presiona: { a: 'MAR', nivel: 2 } }, siempre);
    expect(relacionEntre(partida, 'ESP', 'MAR') - antes).toBeCloseTo(p[1]!.puntos, 0);
    expect(nivelDeTension(partida, 'MAR', 'ESP')).toBe(2);
    ponerLoQueVenden(partida, 'ESP');
    expect(pais(partida).comercio!.cerca!.MAR).toBeLessThan(0);
    expect(imagen(partida)).toBeLessThan(0);
  });

  it('se da marcha atrás pasados unos meses, y el otro también', () => {
    const partida = nueva();
    hacer(partida, { presiona: { a: 'MAR', nivel: 1 } }, siempre);
    expect(hacer(partida, { presiona: { a: 'MAR', nivel: 0 } })).toBe(false);
    partida.fecha = preverTension(partida, 'ESP', 'MAR', 0).desde!;
    expect(hacer(partida, { presiona: { a: 'MAR', nivel: 0 } })).not.toBe(false);
    expect(partida.tension).toBeUndefined();
  });

  it('romper relaciones cierra las embajadas y no deja hacer visitas ni pactos; se pueden recuperar', () => {
    const partida = nueva();
    hacer(partida, { presiona: { a: 'MAR', nivel: 3 } }, siempre);
    expect(sinRelaciones(partida, 'ESP', 'MAR')).toBe(true);
    expect(embajadaDe(partida, 'ESP', 'MAR') + embajadaDe(partida, 'MAR', 'ESP')).toBe(0);
    expect(preverEmbajada(partida, 'ESP', 'MAR', 1).no).toBe('sinRelaciones');
    expect(preverPacto(partida, 'ESP', 'MAR', 'tecnologia').no).toBe('sinRelaciones');
    expect(
      preverVisita(partida, 'ESP', {
        ...{ con: 'MAR', sentido: 'va', motivo: 'comercio', dice: 'cordial' },
      }).no,
    ).toBe('sinRelaciones');
    expect(preverAyudaPais(partida, 'ESP', { a: 'MAR', que: 'dinero', nivel: 1 }).no).toBe(
      'sinRelaciones',
    );
    const p = preverVuelve(partida, 'ESP', 'MAR');
    expect(p.no).toBe('pronto');
    partida.fecha = p.desde!;
    hacer(partida, { restablece: 'MAR' }, nunca);
    expect(sinRelaciones(partida, 'ESP', 'MAR')).toBe(true);
    partida.fecha = preverVuelve(partida, 'ESP', 'MAR').desde!;
    hacer(partida, { restablece: 'MAR' }, siempre);
    expect(sinRelaciones(partida, 'ESP', 'MAR')).toBe(false);
    expect(embajadaDe(partida, 'ESP', 'MAR')).toBe(1);
  });

  it('también se pueden recuperar las que estaban rotas en 2010', () => {
    const partida = nueva('USA');
    expect(sinRelaciones(partida, 'USA', 'CUB')).toBe(true);
    const malo = preverVuelve(partida, 'USA', 'CUB').acepta;
    apuntarEntre(partida, 'USA', 'CUB', { tipo: 'visita', puntos: 15, meses: 60 });
    expect(preverVuelve(partida, 'USA', 'CUB').acepta).toBeGreaterThan(malo);
    hacer(partida, { restablece: 'CUB' }, siempre);
    expect(sinRelaciones(partida, 'USA', 'CUB')).toBe(false);
    expect(preverEmbajada(partida, 'USA', 'CUB', 2).no).not.toBe('sinRelaciones');
  });

  it('con un motivo, la imagen no empeora y el otro puede ceder', () => {
    const partida = nueva('USA');
    const aduanas = { CHN: { contra: { USA: { industria: 1 } } } };
    partida.aduanas = aduanas as unknown as NonNullable<Partida['aduanas']>;
    const p = preverTension(partida, 'USA', 'CHN', 2);
    expect(p).toMatchObject({ motivo: 'aranceles' });
    expect(p.imagen).toBeGreaterThan(0);
    hacer(partida, { presiona: { a: 'CHN', nivel: 2 } }, nunca);
    mes(partida, nunca);
    expect(nivelDeTension(partida, 'USA', 'CHN')).toBe(2);
    mes(partida, siempre);
    expect(nivelDeTension(partida, 'USA', 'CHN')).toBe(0);
    expect(JSON.stringify(partida.aduanas ?? {})).not.toContain('contra');
    expect(pais(partida).historial!.some((h) => h.tipo === 'tensionCede')).toBe(true);
  });

  it('los demás también se presionan, y contra el jugador si se llevan mal', () => {
    const partida = nueva('VEN');
    mes(partida, siempre);
    const contra = Object.keys(partida.tension ?? {});
    expect(contra.some((x) => x.endsWith('>VEN'))).toBe(true);
    expect(contra.some((x) => !x.includes('VEN'))).toBe(true);
  });
});

describe('los Estados en disputa', () => {
  it('reconocer a uno mejora la relación con él y sus amigos y molesta a quien lo considera suyo', () => {
    const partida = nueva();
    const con = (x: string): number => relacionEntre(partida, 'ESP', x);
    const antes = { PSE: con('PSE'), ISR: con('ISR'), DZA: con('DZA') };
    const p = preverReconoce(partida, 'ESP', 'PSE', true);
    expect(p).toMatchObject({ no: null, hoy: false, dueno: 'ISR', responde: 1 });
    hacer(partida, { reconoce: { estado: 'PSE', si: true } });
    expect(reconoce(partida, 'ESP', 'PSE')).toBe(true);
    expect(con('PSE')).toBeGreaterThan(antes.PSE + 15);
    expect(con('DZA')).toBeGreaterThan(antes.DZA);
    expect(con('ISR')).toBeLessThan(antes.ISR - 15);
    expect(nivelDeTension(partida, 'ISR', 'ESP')).toBe(1);
    expect(preverEmbajada(partida, 'ESP', 'PSE', 1).no).not.toBe('noReconocido');
    expect(preverReconoce(partida, 'ESP', 'PSE', false).no).toBe('pronto');
    partida.fecha = sumarMeses(partida.fecha, 12);
    hacer(partida, { reconoce: { estado: 'PSE', si: false } });
    expect(reconoce(partida, 'ESP', 'PSE')).toBe(false);
    expect(nivelDeTension(partida, 'ISR', 'ESP')).toBe(0);
    expect(con('PSE')).toBeLessThan(antes.PSE);
  });

  it('China rompe relaciones con quien reconoce a Taiwán, y no vuelve mientras siga así', () => {
    const partida = nueva();
    hacer(partida, { reconoce: { estado: 'TWN', si: true } });
    expect(sinRelaciones(partida, 'ESP', 'CHN')).toBe(true);
    expect(imagen(partida)).toBeLessThan(0);
    expect(preverVuelve(partida, 'ESP', 'CHN').no).toBe('taiwan');
    partida.fecha = sumarMeses(partida.fecha, 12);
    hacer(partida, { reconoce: { estado: 'TWN', si: false } });
    expect(sinRelaciones(partida, 'ESP', 'CHN')).toBe(false);
  });

  it('el dueño no lo puede reconocer, y un Estado en disputa pide a otros que lo reconozcan', () => {
    expect(preverReconoce(nueva('SRB'), 'SRB', 'XKX', true).no).toBe('suyo');
    const partida = nueva('XKX');
    expect(preverPideReconocer(partida, 'XKX', 'SRB').no).toBe('suyo');
    expect(preverPideReconocer(partida, 'XKX', 'USA').no).toBe('ya');
    const antes = relacionEntre(partida, 'XKX', 'EGY');
    hacer(partida, { pideReconocer: 'EGY' }, siempre);
    expect(reconoce(partida, 'EGY', 'XKX')).toBe(true);
    expect(relacionEntre(partida, 'XKX', 'EGY')).toBeGreaterThan(antes + 15);
    hacer(partida, { pideReconocer: 'MAR' }, nunca);
    expect(reconoce(partida, 'MAR', 'XKX')).toBe(false);
    expect(preverPideReconocer(partida, 'XKX', 'BRA').no).toBe('pronto');
  });

  it.each(Object.keys(config.estados) as Estado[])('%s: hay a quien le gusta y a quien no', (x) => {
    const partida = nueva();
    const { con, dueno } = preverReconoce(partida, 'ESP', x, true);
    expect(con.some((y) => y.puntos > 0)).toBe(true);
    expect(con.find((y) => y.pais === x)?.puntos ?? 1).toBeGreaterThan(0);
    expect(con.find((y) => y.pais === dueno)!.puntos).toBeLessThan(0);
    expect(con.every((y) => partida.paises[y.pais])).toBe(true);
  });
});

describe('mediar', () => {
  const par: [string, string] = ['ARG', 'GBR'];
  it('hace falta llevarse bien con los dos', () => {
    const partida = nueva();
    expect(conflictosDelMundo(partida, 'ESP').some((x) => x.entre.join() === par.join())).toBe(
      true,
    );
    expect(preverMedia(partida, 'ESP', ['IRN', 'USA'], 'hablar')).toMatchObject({
      ...{ no: 'noQuiere', quien: 'IRN' },
    });
    expect(preverMedia(partida, 'ESP', ['FRA', 'PRT'], 'hablar').no).toBe('nadie');
    const p = preverMedia(partida, 'ESP', par, 'hablar');
    expect(p.no).toBeNull();
    const conDinero = preverMedia(partida, 'ESP', par, 'dinero');
    expect(conDinero.suerte).toBeGreaterThan(p.suerte);
    expect(conDinero.coste).toBeGreaterThan(p.coste);
  });

  it.each([
    ['bien', siempre],
    ['mal', nunca],
  ] as const)('dura meses, está en la agenda y puede salir %s', (como, azar) => {
    const partida = nueva();
    const entreEllos = relacionEntre(partida, ...par);
    ponerTension(partida, 'ARG', 'GBR', 1, 'conflicto');
    hacer(partida, { media: { entre: par, modo: 'hablar' } });
    const fecha = fechasSenaladas(partida).find((x) => x.clase === 'mediacion')!;
    expect(fecha.dia).toBe(sumarMeses(partida.fecha, config.media.meses));
    expect(entradasDe(partida).find((x) => x.ir === 'pactos/conflictos')!.texto).not.toMatch(
      SUELTO,
    );
    expect(preverMedia(partida, 'ESP', ['USA', 'VEN'], 'hablar').no).toBe('yaHay');
    partida.fecha = fecha.dia;
    sistemaDiplomacia([{ ritmo: 'diario', fecha: fecha.dia }], partida, azar);
    const hecho = pais(partida).historial!.find((x) => x.tipo === 'mediaConflicto')!;
    expect(hecho.diplomacia!.como).toBe(como);
    expect(nivelDeTension(partida, 'ARG', 'GBR')).toBe(como === 'bien' ? 0 : 1);
    if (como === 'bien') expect(relacionEntre(partida, ...par)).toBeGreaterThan(entreEllos + 15);
    expect(Math.sign(imagen(partida))).toBe(como === 'bien' ? 1 : -1);
    expect(preverMedia(partida, 'ESP', par, 'hablar').no).toBe('pronto');
  });
});

it('se guarda y se carga, y no admite órdenes sin sentido', () => {
  const partida = nueva();
  hacer(partida, { presiona: { a: 'MAR', nivel: 1 } });
  hacer(partida, { reconoce: { estado: 'XKX', si: true } });
  const vuelta = deTexto(aTexto(archivoDe(partida, '0.60.0', new Date(0)))).partida;
  expect(vuelta.tension).toEqual(partida.tension);
  expect(vuelta.reconocen).toEqual(partida.reconocen);
  for (const mala of [
    { ayuda: { a: 'ZZZ', que: 'dinero', nivel: 1 } },
    { ayuda: { a: 'MAR', que: 'armas', nivel: 1 } },
    { ayuda: { a: 'MAR', que: 'dinero', nivel: 9 } },
    { presiona: { a: 'MAR', nivel: 4 } },
    { reconoce: { estado: 'FRA', si: true } },
    { media: { entre: ['ARG'], modo: 'hablar' } },
    { pideReconocer: 'FRA' },
  ])
    expect(hacer(partida, mala as never), JSON.stringify(mala)).toBe(false);
});

describe('las pantallas', () => {
  afterEach(() => document.body.replaceChildren());
  function abrir(partida: Partida, vista: typeof vistaPresion) {
    const decidir = vi.fn(({ accion }: { accion: AccionDiplomacia }) => {
      hacer(partida, accion);
      return Promise.resolve(true);
    });
    const { elemento } = vista({ partida, decidir } as unknown as OpcionesDiplomacia);
    document.body.append(elemento);
    const foco = (que: string) =>
      document.querySelector<HTMLButtonElement>(`[data-foco="${que}"]`)!;
    return { elemento, decidir, foco };
  }
  const parte = (que: string) => document.querySelector<HTMLElement>(`[data-parte="${que}"]`);
  const confirmar = async (): Promise<void> => {
    await vi.waitFor(() =>
      expect(document.querySelector('dialog, [role="alertdialog"]')).toBeTruthy(),
    );
    const botones = [
      ...document.querySelectorAll<HTMLButtonElement>('dialog button, [role="alertdialog"] button'),
    ];
    botones.at(-1)!.click();
  };

  it('«Ayuda y presión»: se manda ayuda y se ve lo que cambia cada paso', () => {
    const partida = nueva();
    for (const con of ['MAR', 'USA', 'XKX', 'AND', 'CHN']) {
      mirarRelacion(partida, con);
      expect(abrir(partida, vistaPresion).elemento.textContent, con).not.toMatch(SUELTO);
    }
    document.body.replaceChildren();
    mirarRelacion(partida, 'MAR');
    const { foco, decidir, elemento } = abrir(partida, vistaPresion);
    foco('ayuda-alimentos').click();
    foco('cuanto-2').click();
    foco('mandar-ayuda').click();
    expect(decidir.mock.calls[0]![0].accion).toEqual({
      ayuda: { a: 'MAR', que: 'alimentos', nivel: 2 },
    });
    expect(foco('mandar-ayuda').disabled).toBe(true);
    expect(foco('presion-0').disabled).toBe(true);
    expect(parte('tension')!.querySelectorAll('.contratos__tipo')).toHaveLength(4);
    expect(parte('vuelve')).toBeNull();
    expect(elemento.textContent).not.toMatch(SUELTO);
  });

  it('sin relaciones, se propone volver a tenerlas', () => {
    const partida = nueva();
    hacer(partida, { presiona: { a: 'MAR', nivel: 3 } }, siempre);
    mirarRelacion(partida, 'MAR');
    const { foco, elemento } = abrir(partida, vistaPresion);
    expect(elemento.textContent).not.toMatch(SUELTO);
    expect(foco('restablecer').disabled).toBe(true);
    expect(parte('ayuda')).toBeNull();
    expect(parte('tension')!.querySelector('[data-suya="3"]')).not.toBeNull();
  });

  it('«Conflictos»: Estados, mediación y la tensión del mundo', async () => {
    const partida = nueva();
    ponerTension(partida, 'COL', 'VEN', 3, 'conflicto');
    const { foco, decidir, elemento } = abrir(partida, vistaConflictos);
    for (const x of Object.keys(config.estados)) {
      foco(`estado-${x}`).click();
      expect(elemento.textContent, x).not.toMatch(SUELTO);
    }
    foco('estado-PSE').click();
    foco('reconocer').click();
    await confirmar();
    await vi.waitFor(() => expect(decidir).toHaveBeenCalled());
    expect(decidir.mock.calls[0]![0].accion).toEqual({ reconoce: { estado: 'PSE', si: true } });
    foco('conflicto-ARG-GBR').click();
    foco('modo-dinero').click();
    foco('mediar').click();
    expect(decidir.mock.calls[1]![0].accion).toEqual({
      media: { entre: ['ARG', 'GBR'], modo: 'dinero' },
    });
    expect(parte('en-marcha')).not.toBeNull();
    expect(parte('en-el-mundo')!.textContent).toMatch(/Ha roto las relaciones/);
    expect(elemento.textContent).not.toMatch(SUELTO);
  });

  it('un Estado en disputa ve a quién pedir que lo reconozca', () => {
    const partida = nueva('XKX');
    const { foco, decidir, elemento } = abrir(partida, vistaConflictos);
    foco('pide-reconocer').click();
    expect(decidir).toHaveBeenCalledOnce();
    expect(elemento.textContent).not.toMatch(SUELTO);
  });

  it.each<[string, HechoDiplomacia]>([
    ['ayudaPais', { con: 'MAR', ayuda: 'dinero', como: 'bien' }],
    ['ayudaPais', { con: 'MAR', ayuda: 'alimentos', como: 'mal' }],
    ['ayudaPedida', { con: 'FRA', como: 'bien', dinero: 3e8 }],
    ['ayudaPedida', { con: 'FRA', como: 'mal' }],
    ['deudaPerdonada', { con: 'MAR', dinero: 3e8 }],
    ['tension', { con: 'MAR', paso: 1, pasoAntes: 0, responde: true }],
    ['tension', { con: 'MAR', paso: 3, pasoAntes: 1, ajena: true }],
    ['tension', { con: 'MAR', paso: 1, pasoAntes: 2 }],
    ['tension', { con: 'MAR', paso: 0, pasoAntes: 2, ajena: true }],
    ['tensionCede', { con: 'MAR', porque: 'aranceles' }],
    ['tensionCede', { con: 'MAR', porque: 'represion' }],
    ['relacionesVuelven', { con: 'MAR', como: 'bien' }],
    ['relacionesVuelven', { con: 'MAR', como: 'mal' }],
    ['reconoceEstado', { con: 'PSE', y: 'ISR', si: true, paso: 1 }],
    ['reconoceEstado', { con: 'PSE', y: 'ISR', si: false }],
    ['reconoceEstado', { con: 'FRA', y: 'ISR', si: false, ajena: true }],
    ['mediaConflicto', { con: 'ARG', y: 'GBR', como: 'bien' }],
    ['mediaConflicto', { con: 'ARG', y: 'GBR', como: 'regular' }],
    ['mediaConflicto', { con: 'ARG', y: 'GBR', como: 'mal' }],
  ])('la noticia de %s se cuenta bien: %o', (tipo, diplomacia) => {
    const hecho = {
      ...{ id: 'h1', tipo, pais: 'ESP', fecha: '2010-02-01', intensidad: 2, coste: 0, diplomacia },
    } as unknown as Acontecimiento;
    expect(`${titularDe(hecho)} ${detalleDe(hecho)}`).not.toMatch(SUELTO);
  });
});
