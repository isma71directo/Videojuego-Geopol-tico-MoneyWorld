// @vitest-environment happy-dom
/** Los pactos entre países (Fase 59, tarea f59-t2): lo que dan, a lo que obligan y lo que pasa al romperlos. */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { Acontecimiento } from '../src/sim/acontecimientos';
import { crearAzar, type Azar } from '../src/sim/azar';
import config from '../src/sim/config/pactos-paises.json';
import {
  decidirDiplomacia,
  ponerLoQueVenden,
  sistemaDiplomacia,
  type AccionDiplomacia,
  type HechoDiplomacia,
} from '../src/sim/decidir-diplomacia';
import {
  loQueAprende,
  ponerPacto,
  preverPacto,
  quienPidePacto,
  recuperaAlAno,
} from '../src/sim/decidir-pactos';
import { sumarDias, sumarMeses } from '../src/sim/efectos';
import { fechasSenaladas } from '../src/sim/fechas-senaladas';
import { archivoDe, aTexto, deTexto } from '../src/sim/guardado';
import {
  aceptaria,
  aprendeDe,
  impidePacto,
  pactoEntre,
  pactosDe,
  seDefienden,
  TIPOS_PACTO,
  type TipoPacto,
} from '../src/sim/pactos-paises';
import { crearPartida, type EstadoPais, type Partida } from '../src/sim/partida';
import { apuntarEntre, partesDeLaRelacion, relacionEntre } from '../src/sim/relaciones';
import type { Invitacion } from '../src/sim/viajes';
import { mirarRelacion } from '../src/ui/diplomacia-vista';
import { entradasDe } from '../src/ui/entradas-agenda';
import { detalleDe, titularDe } from '../src/ui/hechos-vista';
import { vistaPactos, vistaPactosEnVigor } from '../src/ui/pactos-paises-vista';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
const base = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 60 },
  conjunto.paises,
  gobiernos,
);
let n = 0;
const nueva = (): Partida => ({ ...structuredClone(base), id: `p${++n}` });
const pais = (partida: Partida, id = 'ESP'): EstadoPais => partida.paises[id]!;
const suya = (partida: Partida) => pais(partida).diplomacia!;
const fijo = (x: number): Azar => Object.assign(crearAzar(1), { siguiente: () => x });
const hacer = (partida: Partida, accion: AccionDiplomacia, azar: Azar = fijo(0)) =>
  decidirDiplomacia(partida, 'ESP', accion, azar);
const dia = (partida: Partida, fecha: string, azar: Azar): void => {
  partida.fecha = fecha;
  sistemaDiplomacia([{ ritmo: 'diario', fecha }], partida, azar);
};
const mes = (partida: Partida, azar: Azar): void => {
  partida.fecha = sumarMeses(partida.fecha, 1);
  sistemaDiplomacia([{ ritmo: 'mensual', fecha: partida.fecha }], partida, azar);
};
/** Se propone, acepta y se firma. */
function pactar(partida: Partida, con: string, tipo: TipoPacto): void {
  expect(hacer(partida, { pacto: { con, tipo, ofrece: 0 } })).toBe(true);
  const [trato] = suya(partida).tratos!;
  dia(partida, trato!.contesta, fijo(0));
  dia(partida, suya(partida).tratos![0]!.firma!, fijo(0));
}
const SUELTO = /juego\.|\{\w+\}|undefined|NaN|\bPIB\b/;

describe('proponer un pacto', () => {
  it('cuanto mejor la relación, y con dinero por medio, más fácil es que acepte', () => {
    expect(aceptaria(60, 'defensa')).toBeGreaterThan(aceptaria(20, 'defensa'));
    const partida = nueva();
    const p = (ofrece: 0 | 1 | 2) => preverPacto(partida, 'ESP', 'DZA', 'energia', ofrece);
    expect(p(1).acepta).toBeGreaterThan(p(0).acepta);
    expect(p(2).acepta).toBeGreaterThan(p(1).acepta);
    expect(p(2).coste).toBeGreaterThan(p(1).coste);
    // Haber hablado de seguridad en una visita también cuenta.
    suya(partida).facilita = { DZA: { puntos: 14, hasta: sumarMeses(partida.fecha, 6) } };
    expect(p(0).acepta).toBeGreaterThan(preverPacto(base, 'ESP', 'DZA', 'energia').acepta);
  });

  it('hay casos en los que no se puede o no hace falta', () => {
    const no = (con: string, tipo: TipoPacto) => preverPacto(base, 'ESP', con, tipo).no;
    expect(no('FRA', 'defensa')).toBe('aliados');
    expect(no('FRA', 'extradicion')).toBe('union');
    expect(no('CHE', 'defensa')).toBe('neutral');
    expect(no('BRA', 'energia')).toBe('sinEnergia');
    expect(no('XKX', 'tecnologia')).toBe('noReconocido');
    expect(no('AND', 'noAgresion')).toBe('sobra');
    expect(impidePacto(base, 'USA', 'IRN', 'tecnologia')).toBe('sinRelaciones');
    expect(impidePacto(base, 'USA', 'IRN', 'noAgresion')).toBeNull();
  });

  it('contesta en unas semanas; después se vota y se firma, con sus días en la agenda', () => {
    const partida = nueva();
    const antes = relacionEntre(partida, 'ESP', 'MAR');
    expect(hacer(partida, { pacto: { con: 'MAR', tipo: 'extradicion', ofrece: 1 } })).toBe(true);
    expect(hacer(partida, { pacto: { con: 'MAR', tipo: 'extradicion', ofrece: 1 } })).toBe(false);
    const { contesta, coste } = suya(partida).tratos![0]!;
    const agenda = () => fechasSenaladas(partida).find((x) => x.clase === 'pacto')!;
    expect(agenda()).toMatchObject({ dia: contesta, que: 'contesta' });
    expect(entradasDe(partida).find((x) => x.ir === 'pactos/pactos')!.texto).not.toMatch(SUELTO);
    dia(partida, contesta, fijo(0));
    expect(agenda().que).toBe('vota');
    expect(entradasDe(partida).find((x) => x.ir === 'pactos/pactos')!.texto).not.toMatch(SUELTO);
    expect(pactoEntre(partida, 'ESP', 'MAR', 'extradicion')).toBeUndefined();
    const caja = pais(partida).tesoreria!;
    dia(partida, agenda().dia, fijo(0));
    expect(pactoEntre(partida, 'ESP', 'MAR', 'extradicion')).toBeDefined();
    expect(caja - pais(partida).tesoreria!).toBeCloseTo(coste, 0);
    expect(relacionEntre(partida, 'ESP', 'MAR')).toBeGreaterThan(antes);
    const firmado = pais(partida).historial!.find((x) => x.tipo === 'pactoFirmado')!;
    expect(firmado.votacion).toMatchObject({ aprobada: true, ley: 'pacto' });
    expect(titularDe(firmado)).not.toMatch(SUELTO);
  });

  it('si no acepta, hay que esperar meses', () => {
    const partida = nueva();
    hacer(partida, { pacto: { con: 'RUS', tipo: 'energia', ofrece: 0 } });
    dia(partida, suya(partida).tratos![0]!.contesta, fijo(0.9999));
    expect(suya(partida).tratos).toBeUndefined();
    const p = preverPacto(partida, 'ESP', 'RUS', 'energia');
    expect(p.no).toBe('pronto');
    partida.fecha = p.desde!;
    expect(preverPacto(partida, 'ESP', 'RUS', 'energia').no).toBeNull();
  });

  it('se negocian tres a la vez, y se puede dejar', () => {
    const partida = nueva();
    for (const con of ['MAR', 'BRA', 'JPN'])
      expect(hacer(partida, { pacto: { con, tipo: 'tecnologia', ofrece: 0 } })).toBe(true);
    expect(preverPacto(partida, 'ESP', 'USA', 'tecnologia').no).toBe('muchos');
    expect(hacer(partida, { dejaTrato: suya(partida).tratos![0]!.id })).toBe(true);
    expect(preverPacto(partida, 'ESP', 'USA', 'tecnologia').no).toBeNull();
    expect(preverPacto(partida, 'ESP', 'MAR', 'tecnologia').no).toBe('pronto');
  });
});

describe('lo que da y lo que obliga cada uno', () => {
  it('el de no agresión baja la tensión de un conflicto', () => {
    const partida = nueva();
    const antes = relacionEntre(partida, 'IND', 'PAK');
    ponerPacto(partida, 'IND', 'PAK', 'noAgresion');
    expect(relacionEntre(partida, 'IND', 'PAK')).toBeGreaterThan(antes + 6);
  });

  it('el de tecnología hace crecer, cuesta todos los meses y tiene un tope', () => {
    const partida = nueva();
    expect(aprendeDe(partida, 'MAR', 'USA')).toBeGreaterThan(aprendeDe(partida, 'USA', 'MAR'));
    const sin = structuredClone(partida);
    pactar(partida, 'USA', 'tecnologia');
    sin.fecha = partida.fecha;
    const [caja, cajaSin] = [pais(partida).tesoreria!, pais(sin).tesoreria!];
    for (let i = 0; i < 12; i++) {
      mes(partida, fijo(0.9999));
      mes(sin, fijo(0.9999));
    }
    expect(pais(partida).economia!.pib).toBeGreaterThan(pais(sin).economia!.pib);
    expect(pais(partida).tesoreria! - caja).toBeLessThan(pais(sin).tesoreria! - cajaSin);
    for (const con of ['JPN', 'CHE', 'NOR', 'CAN', 'AUS', 'KOR', 'BRA', 'CHN'])
      ponerPacto(partida, 'ESP', con, 'tecnologia');
    expect(loQueAprende(partida, 'ESP')).toBeLessThanOrEqual(config.tecnologia.tope);
  });

  it('el de energía ahorra a quien compra y hace vender más a quien vende; al romperlo, se pierde', () => {
    const partida = nueva();
    const pib = pais(partida).economia!.pib;
    ponerPacto(partida, 'ESP', 'DZA', 'energia');
    for (let i = 0; i < 14; i++) mes(partida, fijo(0.9999));
    const [pacto] = pactosDe(partida, 'ESP');
    expect(pacto!.ahorra!.ESP).toBeGreaterThan(0);
    expect(pais(partida).economia!.pib).toBeGreaterThan(pib);
    ponerLoQueVenden(partida, 'DZA');
    expect(pais(partida, 'DZA').comercio!.cerca!.ESP).toBeGreaterThan(0);
    const conPacto = pais(partida).economia!.pib;
    hacer(partida, { rompePacto: pacto!.id });
    expect(pais(partida).economia!.pib).toBeLessThan(conPacto);
  });

  it('el de extradición recupera dinero, más donde se esconde', () => {
    const partida = nueva();
    ponerPacto(partida, 'ESP', 'BRA', 'extradicion');
    const poco = recuperaAlAno(partida, 'ESP');
    ponerPacto(partida, 'ESP', 'CHE', 'extradicion');
    expect(recuperaAlAno(partida, 'ESP')).toBeGreaterThan(4 * poco);
  });

  it('el de defensa molesta a los rivales del aliado', () => {
    const partida = nueva();
    const p = preverPacto(partida, 'ESP', 'ISR', 'defensa');
    expect(p.molesta).toContain('IRN');
    const antes = relacionEntre(partida, 'ESP', 'IRN');
    ponerPacto(partida, 'ESP', 'ISR', 'defensa');
    expect(seDefienden(partida, 'ESP', 'ISR')).toBe(true);
    expect(relacionEntre(partida, 'ESP', 'IRN')).toBeLessThan(antes);
  });
});

describe('cumplir o romper', () => {
  it('si se rompe, empeoran la relación, la imagen y la popularidad', () => {
    const partida = nueva();
    pactar(partida, 'BRA', 'tecnologia');
    const antes = relacionEntre(partida, 'ESP', 'BRA');
    const gusta = pais(partida).popularidad!;
    const hecho = hacer(partida, {
      rompePacto: pactosDe(partida, 'ESP')[0]!.id,
    }) as Acontecimiento;
    expect(titularDe(hecho)).not.toMatch(SUELTO);
    expect(partida.pactos).toBeUndefined();
    expect(relacionEntre(partida, 'ESP', 'BRA')).toBeLessThan(antes - 10);
    expect(pais(partida).popularidad!).toBeLessThan(gusta);
    expect(pais(partida).imagen!.hechos!.some((x) => x.puntos < 0)).toBe(true);
    expect(preverPacto(partida, 'ESP', 'BRA', 'tecnologia').no).toBe('pronto');
  });

  it('con sanciones por medio (también las de su unión), el otro lo rompe', () => {
    const partida = nueva();
    ponerPacto(partida, 'ESP', 'DZA', 'energia');
    partida.sanciones = [{ id: 's1', de: 'UE', a: 'DZA', nivel: 1, desde: partida.fecha }];
    mes(partida, fijo(0.9999));
    expect(pactoEntre(partida, 'ESP', 'DZA', 'energia')).toBeUndefined();
  });

  it('si la relación empeora mucho, el otro también lo puede romper', () => {
    const partida = nueva();
    ponerPacto(partida, 'ESP', 'BRA', 'tecnologia');
    apuntarEntre(partida, 'ESP', 'BRA', { tipo: 'aranceles', puntos: -45, meses: 60 });
    mes(partida, fijo(0.9999));
    expect(pactosDe(partida, 'ESP')).toHaveLength(1);
    mes(partida, fijo(0));
    expect(pactoEntre(partida, 'ESP', 'BRA', 'tecnologia')).toBeUndefined();
  });

  const pedir = (partida: Partida, x: Partial<Invitacion>): void => {
    suya(partida).invitacion = {
      ...{ id: 'i1', de: 'BRA', desde: partida.fecha, hasta: sumarDias(partida.fecha, 20) },
      ...x,
    } as Invitacion;
  };
  it('un aliado en apuros pide ayuda: darla cuesta dinero; negarla se recuerda y puede romper el pacto', () => {
    const [si, no] = [nueva(), nueva()];
    for (const partida of [si, no]) {
      ponerPacto(partida, 'ESP', 'BRA', 'defensa');
      pedir(partida, { clase: 'apoyo', hecho: 'terremoto' });
    }
    const antes = relacionEntre(si, 'ESP', 'BRA');
    const caja = pais(si).tesoreria!;
    hacer(si, { responde: { id: 'i1', si: true } });
    expect(pais(si).tesoreria!).toBeLessThan(caja);
    expect(relacionEntre(si, 'ESP', 'BRA')).toBeGreaterThan(antes);
    hacer(no, { responde: { id: 'i1', si: false } }, fijo(0));
    expect(relacionEntre(no, 'ESP', 'BRA')).toBeLessThan(antes);
    expect(pactoEntre(no, 'ESP', 'BRA', 'defensa')).toBeUndefined();
  });

  it('un país con extradición reclama a alguien, y entregarlo tiene su precio', () => {
    const partida = nueva();
    ponerPacto(partida, 'ESP', 'CHN', 'extradicion');
    const pide = quienPidePacto(partida, fijo(0))!;
    expect(pide).toMatchObject({ clase: 'extradita', de: 'CHN' });
    suya(partida).invitacion = pide;
    const imagen = pais(partida).imagen!.hechos?.length ?? 0;
    const gusta = pais(partida).popularidad!;
    hacer(partida, { responde: { id: pide.id, si: true } });
    expect(pais(partida).popularidad!).toBeLessThan(gusta);
    expect(pais(partida).imagen!.hechos!.length).toBeGreaterThan(imagen);
  });

  it('otros países proponen pactos', () => {
    const partida = nueva();
    const pide = quienPidePacto(partida, fijo(0))!;
    expect(pide.clase).toBe('pacto');
    suya(partida).invitacion = pide;
    hacer(partida, { responde: { id: pide.id, si: true } });
    dia(partida, suya(partida).tratos![0]!.firma!, fijo(0));
    expect(pactosDe(partida, 'ESP')).toHaveLength(1);
  });

  it('se guarda y se carga', () => {
    const partida = nueva();
    ponerPacto(partida, 'ESP', 'BRA', 'tecnologia');
    hacer(partida, { pacto: { con: 'JPN', tipo: 'tecnologia', ofrece: 1 } });
    const vuelta = deTexto(aTexto(archivoDe(partida, '0.60.0', new Date(0)))).partida;
    expect(vuelta.pactos).toEqual(partida.pactos);
    expect(suya(vuelta).tratos).toEqual(suya(partida).tratos);
    expect(partesDeLaRelacion(vuelta, 'ESP', 'BRA').some((x) => x.motivo === 'pactos')).toBe(true);
  });
});

describe('la pestaña «Pactos»', () => {
  function abrir(partida: Partida, vista = vistaPactos) {
    const decidir = vi.fn(({ accion }: { accion: AccionDiplomacia }) => {
      hacer(partida, accion);
      return Promise.resolve(true);
    });
    const { elemento } = vista({ partida, decidir } as unknown as Parameters<
      typeof vistaPactos
    >[0]);
    document.body.replaceChildren(elemento);
    return {
      elemento,
      decidir,
      foco: (que: string) => elemento.querySelector<HTMLButtonElement>(`[data-foco="${que}"]`)!,
      parte: (que: string) => elemento.querySelector<HTMLElement>(`[data-parte="${que}"]`)!,
    };
  }
  it('enseña lo que da y lo que obliga cada uno, y se propone', () => {
    const partida = nueva();
    for (const con of ['DZA', 'FRA', 'CHE', 'XKX', 'CHN']) {
      mirarRelacion(partida, con);
      const { elemento, foco } = abrir(partida);
      for (const tipo of TIPOS_PACTO) {
        foco(`pacto-${tipo}`).click();
        expect(elemento.textContent, `${con} ${tipo}`).not.toMatch(SUELTO);
      }
    }
    mirarRelacion(partida, 'DZA');
    const { elemento, foco, parte, decidir } = abrir(partida);
    foco('pacto-energia').click();
    expect(parte('proponer').textContent).toMatch(/al año/);
    foco('ofrece-1').click();
    foco('proponer-pacto').click();
    expect(decidir.mock.calls[0]![0].accion).toEqual({
      pacto: { con: 'DZA', tipo: 'energia', ofrece: 1 },
    });
    expect(parte('tratos').querySelectorAll('li')).toHaveLength(1);
    ponerPacto(partida, 'ESP', 'BRA', 'tecnologia');
    foco('pacto-defensa').click();
    // (En un país, los suyos; en «En vigor», los de todos.)
    expect(parte('pactos').querySelectorAll('li')).toHaveLength(0);
    const todos = abrir(partida, vistaPactosEnVigor);
    expect(todos.parte('pactos').querySelectorAll('li')).toHaveLength(1);
    expect(todos.parte('tratos').querySelectorAll('li')).toHaveLength(1);
    expect(todos.elemento.textContent).not.toMatch(SUELTO);
    expect(elemento.textContent).not.toMatch(SUELTO);
  });

  it.each<Partial<Invitacion>>([
    { clase: 'pacto', pacto: 'energia' },
    { clase: 'apoyo', hecho: 'terremoto' },
    { clase: 'extradita', de: 'CHN' },
  ])('se contesta a lo que piden: %o', (x) => {
    const partida = nueva();
    suya(partida).invitacion = {
      ...{ id: 'i1', de: 'BRA', desde: partida.fecha, hasta: sumarDias(partida.fecha, 20) },
      ...x,
    } as Invitacion;
    mirarRelacion(partida, 'ARG');
    expect(abrir(partida).parte('invitacion')).toBeNull();
    mirarRelacion(partida, suya(partida).invitacion!.de);
    const { foco, parte } = abrir(partida);
    expect(parte('invitacion').textContent).not.toMatch(SUELTO);
    foco('invitacion-no').click();
    expect(suya(partida).invitacion).toBeUndefined();
  });

  const hasta = '2010-05-01';
  it.each<[string, HechoDiplomacia]>([
    ['pactoRespuesta', { con: 'BRA', pacto: 'energia', como: 'bien', hasta }],
    ['pactoRespuesta', { con: 'BRA', pacto: 'defensa', como: 'mal' }],
    ['pactoFirmado', { con: 'BRA', pacto: 'extradicion' }],
    ['pactoRechazado', { con: 'BRA', pacto: 'noAgresion' }],
    ['pactoRoto', { con: 'BRA', pacto: 'tecnologia', ajena: true }],
    ['pactoPide', { con: 'BRA', pide: 'pacto', pacto: 'energia', hasta }],
    ['pactoPide', { con: 'BRA', pide: 'apoyo', hecho: 'terremoto', hasta }],
    ['pactoPide', { con: 'BRA', pide: 'extradita', hasta }],
    ['pactoApoyo', { con: 'BRA', pacto: 'defensa', como: 'bien' }],
    ['pactoExtradita', { con: 'BRA', pacto: 'extradicion', como: 'mal' }],
  ])('la noticia de %s se cuenta bien: %o', (tipo, diplomacia) => {
    const hecho = {
      ...{ id: 'h1', tipo, pais: 'ESP', fecha: '2010-02-01', intensidad: 2 },
      ...{ coste: 0, diplomacia },
    } as unknown as Acontecimiento;
    expect(`${titularDe(hecho)} ${detalleDe(hecho)}`).not.toMatch(SUELTO);
  });
});
