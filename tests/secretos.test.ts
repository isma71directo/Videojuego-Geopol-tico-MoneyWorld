// @vitest-environment happy-dom
/** Los servicios secretos (Fase 60, tarea f60-t1): medios, agentes en otros países y lo que se sabe de ellos. */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar, type Azar } from '../src/sim/azar';
import {
  anotarSecreto,
  cuantosALaVez,
  decidirSecretos,
  preverAgentes,
  preverRed,
  sistemaSecretos,
  type AccionSecretos,
} from '../src/sim/decidir-secretos';
import { preverContrato } from '../src/sim/decidir-contratos';
import { preverPacto } from '../src/sim/decidir-pactos';
import { sumarMeses } from '../src/sim/efectos';
import { archivoDe, aTexto, deTexto } from '../src/sim/guardado';
import { informeSecreto } from '../src/sim/informe-secreto';
import { crearPartida, ponerElMundo, type Partida } from '../src/sim/partida';
import { relacionEntre } from '../src/sim/relaciones';
import {
  agentesDe2010,
  agentesFuera,
  agentesLibres,
  contactosPara,
  dondeInteresa,
  hastaDonde,
  loQueCuestaElServicio,
  nivelDe2010,
  QUE_SE_SABE,
  riesgoDeDetencion,
  ventajaSecreta,
} from '../src/sim/secretos';
import { cerrarVentanas } from '../src/ui/componentes/ventana';
import { mirarRelacion } from '../src/ui/diplomacia-vista';
import { detalleDe, titularDe } from '../src/ui/hechos-vista';
import { vistaDonde, vistaRedes, vistaServicio } from '../src/ui/secretos-vista';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
const crear = (paisId = 'ESP'): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: 60 },
    conjunto.paises,
    gobiernos,
  );
const base = crear();
const nueva = (): Partida => structuredClone(base);
const suyo = (partida: Partida) => partida.paises[partida.jugador.paisId]!.secretos!;
const hacer = (partida: Partida, accion: AccionSecretos) =>
  decidirSecretos(partida, partida.jugador.paisId, accion);
const fijo = (n: number): Azar => Object.assign(crearAzar(1), { siguiente: () => n });
/** Pasan los meses sin que detengan a nadie (o deteniéndolos siempre). */
function meses(partida: Partida, cuantos: number, azar = fijo(0.9999)): void {
  for (let i = 0; i < cuantos; i++) {
    partida.fecha = sumarMeses(partida.fecha, 1);
    sistemaSecretos([{ ritmo: 'mensual', fecha: partida.fecha }], partida, azar);
  }
}

describe('el servicio de cada país', () => {
  it('los grandes y los conocidos son mejores; todos tienen agentes y una nota posible', () => {
    const nivel = (id: string) => nivelDe2010(base, id);
    expect(nivel('USA')).toBeGreaterThan(nivel('ESP'));
    expect(nivel('ISR')).toBeGreaterThan(nivel('PRT'));
    expect(nivel('ESP')).toBeGreaterThan(nivel('TCD'));
    for (const id of Object.keys(base.paises)) {
      expect(nivel(id), id).toBeGreaterThanOrEqual(10);
      expect(nivel(id), id).toBeLessThanOrEqual(100);
      expect(agentesDe2010(base, id), id).toBeGreaterThan(0);
    }
    expect(agentesDe2010(base, 'USA')).toBeGreaterThan(3 * agentesDe2010(base, 'ESP'));
  });

  it('empieza con agentes donde más interesa, y sin costar más que en 2010', () => {
    const s = suyo(base);
    expect(Object.keys(s.redes)).toContain('MAR');
    expect(dondeInteresa(base, 'USA', 6)).toEqual(expect.arrayContaining(['IRN', 'CHN']));
    expect(agentesLibres(s)).toBeGreaterThan(0);
    expect(agentesFuera(s) + s.casa + agentesLibres(s)).toBe(s.agentes);
    expect(loQueCuestaElServicio(base, 'ESP')).toBe(0);
    // Los países pequeños también se pueden jugar.
    for (const id of ['AND', 'TCD', 'LUX']) {
      const partida = crear(id);
      expect(suyo(partida).agentes, id).toBeGreaterThan(1);
      meses(partida, 3);
    }
  });

  it('solo lo tiene el país del jugador, se guarda, y las partidas de antes lo reciben al cargarse', () => {
    expect(Object.values(base.paises).filter((x) => x.secretos)).toHaveLength(1);
    const vuelta = deTexto(aTexto(archivoDe(base, '0.61.0', new Date(0)))).partida;
    expect(suyo(vuelta)).toEqual(suyo(base));
    const vieja = nueva();
    delete vieja.paises.ESP!.secretos;
    ponerElMundo(vieja);
    expect(suyo(vieja)).toEqual(suyo(base));
  });
});

describe('medios y agentes', () => {
  it('con más medios mejora poco a poco y cuesta dinero; con menos, empeora', () => {
    const [mas, igual, menos] = [nueva(), nueva(), nueva()];
    expect(hacer(mas, { medios: 4 })).toBe(true);
    expect(hacer(menos, { medios: 0 })).toBe(true);
    expect(hacer(igual, { medios: 2 })).toBe(false);
    expect(loQueCuestaElServicio(mas, 'ESP')).toBeGreaterThan(1e7);
    expect(loQueCuestaElServicio(menos, 'ESP')).toBeLessThan(0);
    for (const x of [mas, igual, menos]) meses(x, 12);
    expect(suyo(mas).nivel).toBeGreaterThan(suyo(igual).nivel + 4);
    expect(suyo(menos).nivel).toBeLessThan(suyo(igual).nivel - 4);
    // (No mejora solo.)
    expect(suyo(igual).nivel).toBe(suyo(base).nivel);
    const caja = (x: Partida) => x.paises.ESP!.tesoreria;
    expect(caja(mas)).toBeLessThan(caja(igual));
    expect(caja(menos)).toBeGreaterThan(caja(igual));
  });

  it('un agente nuevo tarda en llegar y cuesta; despedir ahorra, pero se pierde experiencia', () => {
    const partida = nueva();
    const antes = suyo(partida).agentes;
    const muchos = cuantosALaVez(suyo(partida));
    expect(preverAgentes(partida, 'ESP', muchos + 1).no).toBe('muchos');
    expect(hacer(partida, { agentes: muchos })).toBe(true);
    expect(suyo(partida).agentes).toBe(antes);
    expect(preverAgentes(partida, 'ESP', 1).no).toBe('yaHay');
    meses(partida, 7);
    expect(suyo(partida).agentes).toBe(antes + muchos);
    expect(loQueCuestaElServicio(partida, 'ESP')).toBeGreaterThan(0);
    const nivel = suyo(partida).nivel;
    expect(hacer(partida, { agentes: -muchos })).toBe(true);
    expect(suyo(partida).nivel).toBeLessThan(nivel);
    expect(preverAgentes(partida, 'ESP', -(agentesLibres(suyo(partida)) + 1)).no).toBe('ocupados');
    partida.paises.ESP!.tesoreria = 0;
    expect(preverAgentes(partida, 'ESP', 2).no).toBe('dinero');
  });

  it('no se pueden repartir más agentes de los que hay, ni en un país propio', () => {
    const partida = nueva();
    const libres = agentesLibres(suyo(partida));
    expect(hacer(partida, { red: { en: 'DZA', agentes: libres + 1 } })).toBe(false);
    expect(hacer(partida, { red: { en: 'DZA', agentes: 0.5 } })).toBe(false);
    expect(hacer(partida, { red: { en: 'ESP', agentes: 2 } })).toBe(false);
    expect(preverRed(partida, 'ESP', 'GIB', 1).no).toBe('territorio');
    expect(hacer(partida, { casa: suyo(partida).casa + libres + 1 })).toBe(false);
    expect(hacer(partida, { red: { en: 'DZA', agentes: libres } })).toBe(true);
    expect(agentesLibres(suyo(partida))).toBe(0);
    expect(hacer(partida, { red: { en: 'DZA', agentes: 0 } })).toBe(true);
    expect(agentesLibres(suyo(partida))).toBe(libres);
    expect(suyo(partida).redes.DZA).toBeUndefined();
  });
});

describe('agentes en otro país', () => {
  it('consiguen contactos poco a poco, y se pierden al retirarlos', () => {
    const partida = nueva();
    hacer(partida, { red: { en: 'DZA', agentes: 8 } });
    expect(suyo(partida).redes.DZA!.contactos).toBe(0);
    meses(partida, 4);
    const pronto = suyo(partida).redes.DZA!.contactos;
    meses(partida, 14);
    const tarde = suyo(partida).redes.DZA!.contactos;
    expect(pronto).toBeGreaterThan(10);
    expect(tarde).toBeGreaterThan(pronto + 10);
    expect(tarde).toBeLessThanOrEqual(hastaDonde(partida, 'ESP', 'DZA', 8) + 0.1);
    hacer(partida, { red: { en: 'DZA', agentes: 1 } });
    meses(partida, 6);
    expect(suyo(partida).redes.DZA!.contactos).toBeLessThan(tarde - 10);
  });

  it('en un país grande cuesta más, y con más agentes hay más riesgo', () => {
    expect(hastaDonde(base, 'ESP', 'USA', 6)).toBeLessThan(hastaDonde(base, 'ESP', 'MAR', 6) - 20);
    const riesgo = (en: string, agentes: number) =>
      riesgoDeDetencion(base, 'ESP', en, { agentes, contactos: 40 });
    expect(riesgo('RUS', 10)).toBeGreaterThan(riesgo('RUS', 2));
    expect(riesgo('RUS', 5)).toBeGreaterThan(riesgo('GIN', 5));
    expect(riesgo('RUS', 0)).toBe(0);
    expect(preverRed(base, 'ESP', 'RUS', 10).riesgo).toBeLessThan(0.6);
  });

  it('si los detienen, se pierden agentes y contactos, y empeora la relación', () => {
    const partida = nueva();
    const [agentes, red] = [suyo(partida).agentes, suyo(partida).redes.MAR!];
    const antes = relacionEntre(partida, 'ESP', 'MAR');
    meses(partida, 1, fijo(0));
    expect(suyo(partida).agentes).toBeLessThan(agentes);
    expect(suyo(partida).redes.MAR?.agentes ?? 0).toBeLessThan(red.agentes);
    expect(relacionEntre(partida, 'ESP', 'MAR')).toBeLessThan(antes);
    const hecho = partida.noticias!.find((x) => x.tipo === 'agentesDetenidos')!;
    expect(`${titularDe(hecho)} ${detalleDe(hecho)}`).not.toMatch(/juego\.|\{\w+\}|undefined/);
  });
});

describe('lo que se sabe', () => {
  const con = (contactos: number, en = 'MAR'): Partida => {
    const partida = nueva();
    suyo(partida).redes = { [en]: { agentes: 5, contactos, desde: partida.fecha } };
    return partida;
  };
  it('con más contactos se saben más cosas', () => {
    expect(informeSecreto(con(5), 'ESP', 'MAR')).toEqual({});
    const cuantas = [15, 30, 40, 55, 80].map(
      (n) => Object.keys(informeSecreto(con(n), 'ESP', 'MAR')).length,
    );
    expect(cuantas).toEqual([1, 2, 3, 4, 5]);
    expect(QUE_SE_SABE.map(contactosPara)).toEqual(
      [...QUE_SE_SABE.map(contactosPara)].sort((a, b) => a - b),
    );
    const { dinero, gobierno } = informeSecreto(con(30), 'ESP', 'MAR');
    expect(dinero!.caja).toBe(base.paises.MAR!.tesoreria);
    expect(gobierno!.popularidad).toBe(base.paises.MAR!.popularidad);
  });

  it('ayuda a negociar contratos y pactos; sin contactos, no', () => {
    expect(ventajaSecreta(con(20), 'ESP', 'MAR')).toBe(0);
    expect(ventajaSecreta(con(90), 'ESP', 'MAR')).toBeGreaterThan(
      ventajaSecreta(con(40), 'ESP', 'MAR'),
    );
    const pacto = (n: number) => preverPacto(con(n), 'ESP', 'MAR', 'tecnologia', 0);
    expect(pacto(90).secretos).toBeGreaterThan(5);
    expect(pacto(90).acepta).toBeGreaterThan(pacto(0).acepta);
    const contrato = (n: number) =>
      preverContrato(con(n), 'ESP', {
        ...{ con: 'MAR', bien: 'cereales', papel: 'vende', cantidad: 1e4, precio: 300, anios: 3 },
      } as Parameters<typeof preverContrato>[2]);
    expect(contrato(90).por.secretos).toBeGreaterThanOrEqual(contrato(0).por.secretos);
  });
});

describe('las pantallas', () => {
  beforeEach(() => {
    cerrarVentanas();
    document.body.replaceChildren();
  });
  const abrir = (vista: typeof vistaServicio, partida: Partida) => {
    const decidir = vi.fn((accion: { tipo: string; accion: AccionSecretos }) => {
      hacer(partida, accion.accion);
    });
    const { elemento } = vista({ partida, decidir } as unknown as Parameters<typeof vista>[0]);
    document.body.append(elemento);
    return { elemento, decidir };
  };
  const pulsar = (sitio: Element, foco: string) =>
    sitio.querySelector<HTMLButtonElement>(`[data-foco="${foco}"]`)!.click();

  it('«El servicio»: los medios, los agentes y dónde están', () => {
    const partida = nueva();
    const { elemento, decidir } = abrir(vistaServicio, partida);
    expect(elemento.textContent).not.toMatch(/juego\.|\{\w+\}|undefined|NaN|\bPIB\b/);
    pulsar(elemento, 'medios-3');
    expect(decidir).toHaveBeenLastCalledWith({ tipo: 'secretos', accion: { medios: 3 } });
    expect(elemento.querySelector('[data-foco="medios-3"]')!.getAttribute('aria-pressed')).toBe(
      'true',
    );
    const casa = suyo(partida).casa;
    pulsar(elemento, 'casa+1');
    expect(suyo(partida).casa).toBe(casa + 1);
    expect(elemento.textContent).not.toMatch(/juego\.|\{\w+\}|undefined|NaN/);
  });

  it('«En otros países»: se envían agentes y se ve lo que se sabe', () => {
    const partida = nueva();
    mirarRelacion(partida, 'DZA');
    const { elemento } = abrir(vistaRedes, partida);
    expect(elemento.querySelectorAll('[data-sabe="false"]')).toHaveLength(5);
    pulsar(elemento, 'agentes+5');
    expect(suyo(partida).redes.DZA!.agentes).toBe(5);
    // (En «Dónde hay agentes» se pasa al de otro país.)
    pulsar(abrir(vistaDonde, partida).elemento, 'red-MAR');
    const otro = abrir(vistaRedes, partida).elemento;
    expect(otro.querySelectorAll('[data-sabe="true"]').length).toBeGreaterThan(1);
    suyo(partida).redes.MAR!.contactos = 90;
    const { elemento: lleno } = abrir(vistaRedes, partida);
    expect(lleno.querySelectorAll('[data-sabe="true"]')).toHaveLength(5);
    for (const x of [elemento, lleno])
      expect(x.textContent).not.toMatch(/juego\.|\{\w+\}|undefined|NaN|\bPIB\b/);
  });

  it('la noticia cuenta quién y cuántos', () => {
    const hecho = anotarSecreto(nueva(), 'ESP', 'agentesDetenidos', { con: 'RUS', agentes: 1 });
    expect(titularDe(hecho)).toContain('1 agente');
  });
});
