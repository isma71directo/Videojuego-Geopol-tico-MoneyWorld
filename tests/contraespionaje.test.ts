// @vitest-environment happy-dom
/** El contraespionaje (Fase 60, tarea f60-t3): los agentes de otros países, sus ataques, los presos y lo que se hacen los demás. */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar, type Azar } from '../src/sim/azar';
import config from '../src/sim/config/contraespionaje.json';
import {
  apresar,
  ATAQUES,
  comoSeProtege,
  cuantasRedes,
  loQueIntentaria,
  ofensaDe,
  preverPresos,
  preverSalidaRed,
  probabilidadDeDescubrir,
  probabilidadDelAtaque,
  quienesEspiarian,
  type RedAjena,
} from '../src/sim/contraespionaje';
import {
  atacar,
  descubrirRed,
  llegaUnaRed,
  seEspian,
  sistemaContraespionaje,
} from '../src/sim/decidir-contraespionaje';
import { decidirTension, preverTension, tensionCadaMes } from '../src/sim/decidir-tension';
import { sumarDias, sumarMeses } from '../src/sim/efectos';
import { fechasSenaladas } from '../src/sim/fechas-senaladas';
import { decidirGobierno, type AccionGobierno } from '../src/sim/gobierno';
import { archivoDe, aTexto, deTexto } from '../src/sim/guardado';
import { crearPartida, ponerElMundo, type Partida } from '../src/sim/partida';
import { relacionEntre } from '../src/sim/relaciones';
import { agentesLibres, contactosEn } from '../src/sim/secretos';
import { cerrarVentanas } from '../src/ui/componentes/ventana';
import { vistaContraespionaje } from '../src/ui/contraespionaje-vista';
import { detalleDe, titularDe } from '../src/ui/hechos-vista';

const conjunto = JSON.parse(readFileSync('public/data/paises-2010.json', 'utf8')) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
const crear = (paisId = 'ESP', eventosHistoricos = false): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos, semilla: 60 },
    conjunto.paises,
    gobiernos,
  );
const base = crear();
const suyo = (partida: Partida) => partida.paises[partida.jugador.paisId]!.secretos!;
const fijo = (n: number): Azar => Object.assign(crearAzar(1), { siguiente: () => n });
/** Con una red de otro país, todavía sin descubrir. */
function conRed(de = 'RUS', partida = structuredClone(base)): { partida: Partida; red: RedAjena } {
  const red: RedAjena = { id: 's1', de, agentes: 4, desde: '2009-06-01' };
  suyo(partida).ajenas = [red];
  return { partida, red };
}
const decidir = (
  partida: Partida,
  accion: Extract<AccionGobierno, { tipo: 'secretos' }>['accion'],
  azar = fijo(0.9999),
) => decidirGobierno(partida, { tipo: 'secretos', accion }, azar);
const tipos = (partida: Partida, pais = partida.jugador.paisId) =>
  (partida.paises[pais]!.historial ?? []).map((x) => x.tipo);

afterEach(() => cerrarVentanas());

describe('quién espía', () => {
  it('sobre todo los que se llevan mal y tienen un buen servicio; más en un país grande', () => {
    const peso = (de: string) => quienesEspiarian(base, 'ESP').find((x) => x.de === de)?.peso ?? 0;
    expect(peso('RUS')).toBeGreaterThan(peso('ITA'));
    expect(peso('MAR')).toBeGreaterThan(0);
    expect(peso('TCD')).toBe(0);
    expect(cuantasRedes(base, 'USA')).toBeGreaterThan(cuantasRedes(base, 'TCD'));
    const partida = structuredClone(base);
    suyo(partida).prometen = { RUS: '2013-01-01' };
    expect(quienesEspiarian(partida, 'ESP').some((x) => x.de === 'RUS')).toBe(false);
  });

  it('al empezar ya hay algunos, sin que se diga nada', () => {
    const partida = structuredClone(base);
    partida.fecha = '2010-02-01';
    sistemaContraespionaje([{ ritmo: 'mensual', fecha: partida.fecha }], partida, fijo(0.9999));
    expect(suyo(partida).ajenas!.length).toBe(cuantasRedes(partida, 'ESP'));
    expect(tipos(partida)).toEqual([]);
    expect(llegaUnaRed(partida, 'ESP', crearAzar(4))).not.toBeNull();
  });

  it('con pocos agentes que protejan el país, se descubre menos y los ataques salen mejor', () => {
    const con = (casa: number) => {
      const { partida } = conRed();
      suyo(partida).agentes = 60;
      suyo(partida).casa = casa;
      return {
        descubre: probabilidadDeDescubrir(partida, 'ESP', 'RUS'),
        ...probabilidadDelAtaque(partida, 'ESP', 'RUS', 'ciberatacar'),
        ...comoSeProtege(partida, 'ESP'),
      };
    };
    const [nadie, muchos] = [con(0), con(40)];
    expect(muchos.descubre).toBeGreaterThan(4 * nadie.descubre);
    expect(muchos.sale).toBeLessThan(nadie.sale - 0.15);
    expect(muchos.autor).toBeGreaterThan(nadie.autor);
    expect(muchos.siFalla).toBeGreaterThan(muchos.autor);
    expect(muchos.descubrir).toBeGreaterThan(nadie.descubrir);
  });

  it('los amigos solo roban tecnología; los enemigos, de todo', () => {
    const veces = (de: string) => Object.fromEntries(loQueIntentaria(base, 'ESP', de));
    expect(veces('FRA').sabotear).toBe(0);
    expect(veces('FRA').robarTecnologia).toBeGreaterThan(0);
    const irn = Object.fromEntries(loQueIntentaria(crear('ISR'), 'ISR', 'IRN'));
    expect(irn.sabotear).toBeGreaterThan(0.5);
  });
});

describe('los ataques', () => {
  /** Uno de cada clase, que sale bien y del que no se sabe el autor. */
  const uno = (cual: string, seSabe = false) => {
    const { partida, red } = conRed('IRN');
    const lista = loQueIntentaria(partida, 'ESP', 'IRN');
    const todo = lista.reduce((t, [, n]) => t + n, 0);
    let hasta = 0;
    for (const [x, n] of lista) {
      if (x === cual) break;
      hasta += n;
    }
    const suertes = [true, seSabe];
    const azar = Object.assign(crearAzar(2), {
      siguiente: () => (hasta + 1e-6) / todo,
      probabilidad: () => suertes.shift() ?? false,
    });
    const antes = structuredClone(partida);
    atacar(partida, 'ESP', red, azar);
    return { partida, antes };
  };
  it('cada uno hace su daño', () => {
    for (const tipo of ATAQUES) {
      if (!loQueIntentaria(base, 'ESP', 'IRN').find(([x, n]) => x === tipo && n > 0)) continue;
      const { partida, antes } = uno(tipo);
      const [hoy, ayer] = [partida.paises.ESP!, antes.paises.ESP!];
      expect(tipos(partida), tipo).toContain('ataqueSecreto');
      expect(
        hoy.economia!.pib < ayer.economia!.pib || hoy.popularidad < ayer.popularidad,
        tipo,
      ).toBe(true);
      // Sin saber quién ha sido, no hay motivo para presionar a nadie.
      expect(partida.paises.ESP!.historial!.at(-1)!.secretos!.con).toBeUndefined();
      expect(ofensaDe(partida, 'ESP', 'IRN')).toBeUndefined();
    }
  });
  it('si se sabe quién ha sido, se descubre su red y hay motivo para presionarlo', () => {
    const { partida } = uno('ciberatacar', true);
    expect(suyo(partida).ajenas![0]!.hasta).toBeDefined();
    expect(ofensaDe(partida, 'ESP', 'IRN')).toBeDefined();
    const p = preverTension(partida, 'ESP', 'IRN', 1);
    expect(p.motivo).toBe('espionaje');
    expect(p.popularidad).toBeGreaterThan(0);
    // Si cede, retira a sus agentes y promete no volver.
    const presiona = { a: 'IRN', nivel: 1 as const };
    expect(decidirTension(partida, { presiona }, fijo(0.9999))).toBeTruthy();
    tensionCadaMes(partida, fijo(0));
    expect(suyo(partida).ajenas).toEqual([]);
    expect(suyo(partida).prometen!.IRN! > partida.fecha).toBe(true);
  });
  it('si sale mal, se evita y sube un poco la popularidad', () => {
    const { partida, red } = conRed('IRN');
    const antes = partida.paises.ESP!.popularidad;
    const suertes = [false, true];
    atacar(
      partida,
      'ESP',
      red,
      Object.assign(crearAzar(2), { probabilidad: () => suertes.shift() ?? false }),
    );
    expect(tipos(partida)).toEqual(['ataqueEvitado']);
    expect(partida.paises.ESP!.popularidad).toBeGreaterThan(antes);
  });
});

describe('qué hacer con los descubiertos', () => {
  const descubierta = (de = 'RUS') => {
    const x = conRed(de);
    descubrirRed(x.partida, 'ESP', x.red);
    return x.partida;
  };
  it('hay un plazo; si no se decide, se van', () => {
    const partida = descubierta();
    expect(fechasSenaladas(partida).some((x) => x.clase === 'ajena')).toBe(true);
    partida.fecha = sumarDias(partida.fecha, config.hallazgo.dias + 1);
    sistemaContraespionaje([{ ritmo: 'diario', fecha: partida.fecha }], partida, fijo(0.9999));
    expect(suyo(partida).ajenas).toEqual([]);
    expect(tipos(partida)).toContain('redEscapa');
  });
  it('lo que no se ha descubierto no se puede tocar', () => {
    const { partida } = conRed();
    expect(decidir(partida, { ajena: { id: 's1', salida: 'detener' } })).toBe(false);
  });
  it('detenerlos da popularidad y presos, pero empeora más la relación que expulsarlos', () => {
    const probar = (salida: 'expulsar' | 'detener') => {
      const partida = descubierta();
      suyo(partida).redes = { RUS: { agentes: 3, contactos: 40, desde: partida.fecha } };
      const antes = relacionEntre(partida, 'ESP', 'RUS');
      const popularidad = partida.paises.ESP!.popularidad;
      expect(decidir(partida, { ajena: { id: 's1', salida } })).toBe(true);
      expect(suyo(partida).ajenas).toEqual([]);
      return {
        partida,
        relacion: relacionEntre(partida, 'ESP', 'RUS') - antes,
        popularidad: partida.paises.ESP!.popularidad - popularidad,
      };
    };
    const [expulsar, detener] = [probar('expulsar'), probar('detener')];
    expect(detener.relacion).toBeLessThan(expulsar.relacion);
    expect(detener.popularidad).toBeGreaterThan(expulsar.popularidad);
    expect(suyo(detener.partida).presos!.RUS!.cuantos).toBe(4);
    expect(suyo(expulsar.partida).presos).toBeUndefined();
    expect(contactosEn(expulsar.partida, 'ESP', 'RUS')).toBeLessThan(40);
  });
  it('vigilarlos ocupa agentes y da contactos, y lo que intentan sale mal', () => {
    const partida = descubierta('VEN');
    const libres = agentesLibres(suyo(partida));
    expect(contactosEn(partida, 'ESP', 'VEN')).toBe(0);
    expect(decidir(partida, { ajena: { id: 's1', salida: 'vigilar' } })).toBe(true);
    expect(agentesLibres(suyo(partida))).toBe(libres - config.hallazgo.vigilar.agentes);
    expect(contactosEn(partida, 'ESP', 'VEN')).toBe(config.hallazgo.vigilar.contactos);
    const pib = partida.paises.ESP!.economia!.pib;
    atacar(partida, 'ESP', suyo(partida).ajenas![0]!, crearAzar(9));
    expect(tipos(partida)).toContain('ataqueEvitado');
    expect(partida.paises.ESP!.economia!.pib).toBe(pib);
    // Sin agentes libres no se puede; y con el tiempo, pueden darse cuenta.
    const sin = descubierta();
    suyo(sin).casa += agentesLibres(suyo(sin));
    expect(preverSalidaRed(sin, 'ESP', suyo(sin).ajenas![0]!, 'vigilar').no).toBe('agentes');
    partida.fecha = sumarMeses(partida.fecha, 1);
    sistemaContraespionaje([{ ritmo: 'mensual', fecha: partida.fecha }], partida, fijo(0));
    expect(suyo(partida).ajenas!.some((x) => x.vigilada)).toBe(false);
  });
});

describe('los presos', () => {
  it('se cambian unos por otros, se sueltan o se paga por los propios', () => {
    const partida = structuredClone(base);
    const s = suyo(partida);
    const agentes = s.agentes;
    apresar(s, 'presos', 'RUS', 3, partida.fecha);
    expect(preverPresos(partida, 'ESP', 'RUS', 'canje').no).toBe('nadie');
    apresar(s, 'detenidos', 'RUS', 2, partida.fecha);
    const antes = relacionEntre(partida, 'ESP', 'RUS');
    expect(decidir(partida, { presos: { con: 'RUS', que: 'canje' } })).toBe(true);
    expect(s.agentes).toBe(agentes + 2);
    expect([s.presos, s.detenidos]).toEqual([undefined, undefined]);
    expect(relacionEntre(partida, 'ESP', 'RUS')).toBeGreaterThan(antes);
    apresar(s, 'detenidos', 'FRA', 2, partida.fecha);
    const caja = partida.paises.ESP!.tesoreria;
    expect(decidir(partida, { presos: { con: 'FRA', que: 'traer' } })).toBe(true);
    expect(partida.paises.ESP!.tesoreria).toBeLessThan(caja);
    expect(s.agentes).toBe(agentes + 4);
    apresar(s, 'presos', 'VEN', 1, partida.fecha);
    const popularidad = partida.paises.ESP!.popularidad;
    expect(decidir(partida, { presos: { con: 'VEN', que: 'soltar' } })).toBe(true);
    expect(partida.paises.ESP!.popularidad).toBeLessThan(popularidad);
  });
});

describe('los demás y la historia', () => {
  it('también se espían entre ellos, y empeora su relación', () => {
    const partida = structuredClone(base);
    const azar = crearAzar(11);
    for (let i = 0; i < 12; i++) seEspian(partida, azar);
    const hechos = Object.keys(partida.paises).flatMap((id) => partida.paises[id]!.historial ?? []);
    const suyos = hechos.filter((h) => h.tipo === 'espiasAjenos' || h.tipo === 'ataqueAjeno');
    expect(suyos.length).toBe(12);
    for (const h of suyos) {
      expect(h.pais).not.toBe('ESP');
      expect(h.secretos!.con).not.toBe('ESP');
      expect(relacionEntre(partida, h.pais, h.secretos!.con!)).toBeLessThan(config.ia.desde);
      expect(titularDe(h) + detalleDe(h)).not.toMatch(/\{|juego\.|undefined/);
    }
  });
  it('en junio de 2010, Estados Unidos detiene a diez agentes de Rusia', () => {
    const dia = [{ ritmo: 'diario' as const, fecha: '2010-06-28' }];
    const partida = crear('ESP', true);
    partida.fecha = '2010-06-28';
    sistemaContraespionaje(dia, partida, fijo(0.9999));
    expect(tipos(partida, 'USA')).toContain('espiasAjenos');
    // Con Estados Unidos, lo decide el jugador.
    const mia = crear('USA', true);
    mia.fecha = '2010-06-28';
    sistemaContraespionaje(dia, mia, fijo(0.9999));
    expect(suyo(mia).ajenas!.at(-1)).toMatchObject({ de: 'RUS', agentes: 10 });
    expect(suyo(mia).ajenas!.at(-1)!.hasta).toBeDefined();
  });
  it('descuidar el contraespionaje sale mal; cuidarlo, bastante menos', () => {
    const jugar = (casa: number): number => {
      let malos = 0;
      for (const semilla of [1, 2, 3, 4]) {
        const partida = crear('USA');
        const s = suyo(partida);
        s.casa = casa;
        const azar = crearAzar(semilla);
        for (let i = 0; i < 84; i++) {
          partida.fecha = sumarMeses(partida.fecha, 1);
          const pasos = [
            { ritmo: 'diario' as const, fecha: partida.fecha },
            { ritmo: 'mensual' as const, fecha: partida.fecha },
          ];
          sistemaContraespionaje(pasos, partida, azar);
        }
        malos += (partida.noticias ?? []).filter((x) => x.tipo === 'ataqueSecreto').length;
      }
      return malos;
    };
    expect(jugar(0)).toBeGreaterThan(1.5 * jugar(100));
  });
  it('se guarda y se carga', () => {
    const { partida, red } = conRed();
    apresar(suyo(partida), 'presos', 'RUS', 3, partida.fecha);
    const leida = deTexto(aTexto(archivoDe(partida, '0.61.0', new Date('2026-12-27')))).partida;
    ponerElMundo(leida);
    expect(suyo(leida).ajenas).toEqual([red]);
    expect(suyo(leida).presos!.RUS!.cuantos).toBe(3);
  });
});

describe('la pantalla y las noticias', () => {
  const ver = (partida: Partida, orden = vi.fn()) => {
    const vista = vistaContraespionaje({
      partida,
      decidir: orden,
    } as unknown as Parameters<typeof vistaContraespionaje>[0]);
    document.body.replaceChildren(vista.elemento);
    return { vista: vista.elemento, orden };
  };
  it('una red sin descubrir no se ve; una descubierta sale arriba, con tres salidas', () => {
    const { partida, red } = conRed('MAR');
    expect(ver(partida).vista.textContent).not.toContain('MAR');
    expect(ver(partida).vista.querySelector('[data-parte="hallazgo"]')).toBeNull();
    descubrirRed(partida, 'ESP', red);
    const { vista, orden } = ver(partida);
    expect(vista.querySelector('section')!.dataset.parte).toBe('hallazgo');
    expect(vista.querySelectorAll('.tiendas__salida')).toHaveLength(3);
    vista.querySelector<HTMLElement>('[data-foco="ajena-s1-vigilar"]')!.click();
    expect(orden).toHaveBeenCalledWith({
      tipo: 'secretos',
      accion: { ajena: { id: 's1', salida: 'vigilar' } },
    });
    expect(vista.textContent).not.toMatch(/\{|juego\.|PIB/);
  });
  it('los presos se pueden cambiar', () => {
    const partida = structuredClone(base);
    apresar(suyo(partida), 'presos', 'RUS', 3, partida.fecha);
    apresar(suyo(partida), 'detenidos', 'RUS', 2, partida.fecha);
    apresar(suyo(partida), 'detenidos', 'FRA', 1, partida.fecha);
    const { vista, orden } = ver(partida);
    expect(vista.querySelectorAll('[data-parte="presos"] li')).toHaveLength(2);
    vista.querySelector<HTMLElement>('[data-foco="presos-RUS-canje"]')!.click();
    expect(orden).toHaveBeenCalledWith({
      tipo: 'secretos',
      accion: { presos: { con: 'RUS', que: 'canje' } },
    });
  });
  it('todas las noticias tienen sus textos', () => {
    for (const salida of ['expulsar', 'detener', 'vigilar'] as const) {
      const { partida, red } = conRed('IRN');
      descubrirRed(partida, 'ESP', red);
      for (let i = 0; i < 12; i++) atacar(partida, 'ESP', red, crearAzar(i));
      decidir(partida, { ajena: { id: 's1', salida } }, fijo(0));
      for (const que of ['canje', 'soltar', 'traer'] as const) {
        apresar(suyo(partida), 'presos', 'FRA', 1, partida.fecha);
        apresar(suyo(partida), 'detenidos', 'FRA', 2, partida.fecha);
        expect(decidir(partida, { presos: { con: 'FRA', que } })).toBe(true);
      }
      for (const h of partida.paises.ESP!.historial!)
        for (const texto of [titularDe(h), detalleDe(h)]) {
          expect(texto, `${h.tipo} ${texto}`).not.toMatch(/\{|juego\.|undefined/);
          expect(texto.length).toBeGreaterThan(8);
        }
      expect(ver(partida).vista.textContent).not.toMatch(/\{|juego\./);
    }
  });
});
