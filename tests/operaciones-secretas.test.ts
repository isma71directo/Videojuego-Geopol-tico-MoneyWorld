// @vitest-environment happy-dom
/** Las operaciones del servicio secreto (Fase 60, tarea f60-t2): probabilidades, lo que se gana, los escándalos y las respuestas. */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { riesgoDeProtestas, type PaisConDatos } from '../src/sim/acontecimientos';
import { crearAzar, type Azar } from '../src/sim/azar';
import operaciones from '../src/sim/config/operaciones-secretas.json';
import { descubrir, sistemaOperaciones, terminarOperacion } from '../src/sim/decidir-operaciones';
import { preverContrato } from '../src/sim/decidir-contratos';
import { sumarDias, sumarMeses } from '../src/sim/efectos';
import { fechasSenaladas } from '../src/sim/fechas-senaladas';
import { decidirGobierno, type AccionGobierno } from '../src/sim/gobierno';
import { archivoDe, aTexto, deTexto } from '../src/sim/guardado';
import {
  COMO_OPERACION,
  cuantoCaeria,
  DENTRO,
  FUERA,
  OPERACIONES,
  preverOperacion,
  preverRespuesta,
  probabilidades,
  RESPUESTAS_CASO,
  type TipoOperacion,
} from '../src/sim/operaciones-secretas';
import { preverLey } from '../src/sim/parlamento';
import { crearPartida, ponerElMundo, type Partida } from '../src/sim/partida';
import { idDelLider, personajeDe } from '../src/sim/personajes';
import { relacionEntre } from '../src/sim/relaciones';
import { agentesFuera, agentesLibres, contactosEn, ventajaSecreta } from '../src/sim/secretos';
import { nivelDeTension } from '../src/sim/tension';
import { cerrarVentanas } from '../src/ui/componentes/ventana';
import { mirarRelacion } from '../src/ui/diplomacia-vista';
import { detalleDe, titularDe } from '../src/ui/hechos-vista';
import {
  mirarDentro,
  mirarOperacion,
  vistaEnMarcha,
  vistaOperaciones,
} from '../src/ui/operaciones-vista';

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
/** Con muchos agentes y contactos en unos cuantos países. */
function nueva(contactos = 80, donde = ['VEN', 'MAR', 'FRA']): Partida {
  const partida = structuredClone(base);
  const s = partida.paises.ESP!.secretos!;
  s.agentes = 90;
  for (const x of donde)
    s.redes = { ...s.redes, [x]: { agentes: 8, contactos, desde: partida.fecha } };
  return partida;
}
const suyo = (partida: Partida) => partida.paises[partida.jugador.paisId]!.secretos!;
const fijo = (n: number): Azar => Object.assign(crearAzar(1), { siguiente: () => n });
const decidir = (
  partida: Partida,
  accion: Extract<AccionGobierno, { tipo: 'secretos' }>['accion'],
  azar = fijo(0.5),
) => decidirGobierno(partida, { tipo: 'secretos', accion }, azar);
const empezar = (partida: Partida, tipo: TipoOperacion, a: string) => {
  expect(decidir(partida, { operacion: { tipo, a, como: 'normal' } }), `${tipo} ${a}`).toBe(true);
  return suyo(partida).operaciones!.at(-1)!;
};
/** Termina: bien o mal, y sin que se descubra (salvo que se pida). */
function acabar(partida: Partida, tipo: TipoOperacion, a: string, sale: boolean): void {
  const o = empezar(partida, tipo, a);
  partida.fecha = o.hasta;
  let primera = true;
  const azar = Object.assign(crearAzar(1), {
    probabilidad: () => {
      const n = primera && sale;
      primera = false;
      return n;
    },
  });
  terminarOperacion(partida, 'ESP', o, azar);
}
const tipos = (partida: Partida) => (partida.paises.ESP!.historial ?? []).map((x) => x.tipo);

afterEach(() => cerrarVentanas());

describe('antes de decidir', () => {
  it('se ve la probabilidad de que salga y la de que se descubra, y hacerlo con cuidado cuesta más', () => {
    const partida = nueva();
    for (const tipo of OPERACIONES) {
      const a = DENTRO.includes(tipo) ? 'ESP' : 'VEN';
      const [rapida, normal, cuidado] = COMO_OPERACION.map((como) =>
        preverOperacion(partida, 'ESP', { tipo, a, como }),
      );
      expect(normal!.no, tipo).toBeNull();
      for (const p of [rapida!, normal!, cuidado!]) {
        expect(p.sale).toBeGreaterThan(0);
        expect(p.sale).toBeLessThan(0.9);
        expect(p.descubre).toBeGreaterThan(0);
        expect(p.descubre).toBeLessThan(0.9);
      }
      expect(rapida!.descubre, tipo).toBeGreaterThan(normal!.descubre);
      expect(cuidado!.descubre, tipo).toBeLessThan(normal!.descubre);
      expect(cuidado!.coste).toBeGreaterThan(normal!.coste);
      expect(cuidado!.meses).toBeGreaterThan(rapida!.meses);
      // Todas tienen algo que ganar y algo que perder.
      expect(Object.keys(normal!.gana).length, tipo).toBeGreaterThan(0);
      expect(normal!.dano.popularidad).toBeLessThan(0);
    }
  });

  it('con más contactos sale mejor; en un país con mejor servicio, peor y se descubre más', () => {
    const uno = (contactos: number, a = 'VEN') =>
      probabilidades(nueva(contactos), 'ESP', 'desacreditar', a, 'normal');
    expect(uno(90).sale).toBeGreaterThan(uno(35).sale);
    expect(uno(90).descubre).toBeLessThan(uno(35).descubre);
    expect(uno(60, 'FRA').sale).toBeLessThan(uno(60, 'VEN').sale);
    expect(uno(60, 'FRA').descubre).toBeGreaterThan(uno(60, 'VEN').descubre);
    // Si sale mal, es más fácil que se descubra.
    expect(uno(60).siFalla).toBeGreaterThan(uno(60).siSale);
    // En el propio país, cuanta más libertad, más fácil es que se sepa.
    const dentro = (id: string) => {
      const partida = crear(id);
      partida.paises[id]!.secretos!.nivel = 60;
      return probabilidades(partida, id, 'vigilarOposicion', id, 'normal').descubre;
    };
    expect(dentro('ESP')).toBeGreaterThan(1.5 * dentro('CHN'));
  });

  it('faltan contactos, agentes o dinero; no más de tres a la vez, ni repetir enseguida', () => {
    const no = (partida: Partida, tipo: TipoOperacion, a = 'VEN') =>
      preverOperacion(partida, 'ESP', { tipo, a, como: 'normal' }).no;
    expect(no(nueva(20), 'sobornar')).toBe('contactos');
    expect(no(nueva(20), 'ciberatacar')).toBeNull();
    const pocos = nueva();
    suyo(pocos).casa = suyo(pocos).agentes - agentesFuera(suyo(pocos)) - 2;
    expect(no(pocos, 'financiarOposicion')).toBe('agentes');
    const pobre = nueva();
    pobre.paises.ESP!.tesoreria = 1000;
    expect(no(pobre, 'sobornar')).toBe('dinero');
    const partida = nueva();
    expect(no(partida, 'sobornar', 'ESP')).toBe('suyo');
    expect(no(partida, 'callarPrensa', 'VEN')).toBe('suyo');
    empezar(partida, 'sobornar', 'VEN');
    expect(no(partida, 'sobornar')).toBe('yaHay');
    empezar(partida, 'sobornar', 'MAR');
    empezar(partida, 'desacreditar', 'VEN');
    expect(no(partida, 'sabotear')).toBe('muchas');
    const otra = nueva();
    acabar(otra, 'sobornar', 'VEN', true);
    expect(no(otra, 'sobornar')).toBe('descanso');
    expect(no(otra, 'sobornar', 'MAR')).toBeNull();
  });

  it('empezarla cuesta dinero y ocupa agentes; dejarla los devuelve, pero no el dinero', () => {
    const partida = nueva();
    const caja = partida.paises.ESP!.tesoreria;
    const libres = agentesLibres(suyo(partida));
    const p = preverOperacion(partida, 'ESP', { tipo: 'sabotear', a: 'VEN', como: 'normal' });
    const o = empezar(partida, 'sabotear', 'VEN');
    expect(caja - partida.paises.ESP!.tesoreria).toBeCloseTo(p.coste, 0);
    expect(agentesLibres(suyo(partida))).toBe(libres - p.agentes);
    expect(o.hasta).toBe(sumarMeses(partida.fecha, p.meses));
    expect(fechasSenaladas(partida).some((x) => x.clase === 'secreta')).toBe(true);
    expect(decidir(partida, { dejar: o.id })).toBe(true);
    expect(agentesLibres(suyo(partida))).toBe(libres);
    expect(partida.paises.ESP!.tesoreria).toBeCloseTo(caja - p.coste, 0);
    expect(decidir(partida, { dejar: o.id })).toBe(false);
  });
});

describe('si sale bien', () => {
  it('sobornar ayuda a negociar un año', () => {
    const partida = nueva(30);
    const pide = {
      ...{ con: 'MAR', bien: 'cereales', papel: 'vende', cantidad: 1e4, precio: 300, anios: 3 },
    } as Parameters<typeof preverContrato>[2];
    const antes = ventajaSecreta(partida, 'ESP', 'MAR');
    acabar(partida, 'sobornar', 'MAR', true);
    expect(ventajaSecreta(partida, 'ESP', 'MAR')).toBeCloseTo(
      antes + operaciones.gana.sobornar.ventaja,
    );
    expect(preverContrato(partida, 'ESP', pide)?.por.secretos).toBeGreaterThan(0);
    partida.fecha = sumarMeses(partida.fecha, 13);
    sistemaOperaciones([{ ritmo: 'mensual', fecha: partida.fecha }], partida, fijo(0.99));
    expect(ventajaSecreta(partida, 'ESP', 'MAR')).toBeCloseTo(antes);
    expect(suyo(partida).efectos).toBeUndefined();
  });

  it('desacreditar a un Gobierno le quita popularidad', () => {
    const partida = nueva();
    const antes = partida.paises.VEN!.popularidad;
    acabar(partida, 'desacreditar', 'VEN', true);
    expect(partida.paises.VEN!.popularidad).toBeLessThanOrEqual(antes - 4);
    // Si sale mal, no pasa nada: ni bueno ni malo para el otro.
    const otra = nueva();
    acabar(otra, 'desacreditar', 'VEN', false);
    expect(otra.paises.VEN!.popularidad).toBe(antes);
    expect(suyo(otra).efectos).toBeUndefined();
    expect(tipos(otra)).toEqual(['operacionHecha']);
  });

  it('financiar a la oposición puede cambiar el Gobierno, más si es poco popular', () => {
    const partida = nueva();
    partida.paises.VEN!.popularidad = 12;
    expect(cuantoCaeria(partida, 'VEN')).toBeGreaterThan(cuantoCaeria(base, 'VEN'));
    const antes = relacionEntre(partida, 'ESP', 'VEN');
    const lider = personajeDe(partida, idDelLider('VEN'))!.semilla;
    const o = empezar(partida, 'financiarOposicion', 'VEN');
    partida.fecha = o.hasta;
    // (Sale bien, cae el Gobierno y no se descubre.)
    const suerte = [true, true, false];
    const azar = Object.assign(crearAzar(3), { probabilidad: () => suerte.shift() ?? false });
    terminarOperacion(partida, 'ESP', o, azar);
    expect(tipos(partida)).toContain('gobiernoCae');
    expect(relacionEntre(partida, 'ESP', 'VEN')).toBeGreaterThan(antes + 10);
    expect(partida.paises.VEN!.popularidad).toBeGreaterThan(40);
    expect(personajeDe(partida, idDelLider('VEN'))!.semilla).not.toBe(lider);
    expect(partida.paises.VEN!.historial!.some((x) => x.tipo === 'manifestaciones')).toBe(true);
  });

  it('copiar tecnología hace producir más; sabotear quita clientes; un ciberataque da contactos', () => {
    const partida = nueva();
    const pib = partida.paises.ESP!.economia!.pib;
    acabar(partida, 'robarTecnologia', 'FRA', true);
    expect(partida.paises.ESP!.economia!.pib).toBeGreaterThan(pib);
    const suma = () =>
      Object.values(partida.paises.ESP!.comercio!.lazos ?? {}).reduce((t, n) => t + n, 0);
    const antes = suma();
    acabar(partida, 'sabotear', 'VEN', true);
    expect(suma()).toBeGreaterThan(antes);
    expect(
      partida.paises.VEN!.historial!.some(
        (x) => x.tipo === 'accidenteIndustrial' || x.tipo === 'apagon',
      ),
    ).toBe(true);
    expect(contactosEn(partida, 'ESP', 'DEU')).toBe(0);
    acabar(partida, 'ciberatacar', 'DEU', true);
    expect(contactosEn(partida, 'ESP', 'DEU')).toBe(operaciones.gana.ciberatacar.contactos);
  });

  it('en el propio país: votos, menos protestas, popularidad y noticias', () => {
    const partida = nueva();
    const estado = () => partida.paises.ESP as PaisConDatos;
    const votos = () => preverLey(estado(), [], 1)!.apoyo;
    const [antes, protestas] = [votos(), riesgoDeProtestas('ESP', estado())];
    acabar(partida, 'vigilarOposicion', 'ESP', true);
    expect(votos() - antes).toBeCloseTo(operaciones.gana.vigilarOposicion.votos, 3);
    expect(riesgoDeProtestas('ESP', estado())).toBeLessThan(protestas);
    const popularidad = estado().popularidad;
    acabar(partida, 'desacreditarOposicion', 'ESP', true);
    expect(estado().popularidad - popularidad).toBeCloseTo(4);
  });
});

describe('si se descubre', () => {
  const caso = (tipo: TipoOperacion, a: string) => {
    const partida = nueva();
    const c = descubrir(partida, 'ESP', { tipo, a, agentes: 4 }, true);
    return { partida, c };
  };
  it('detienen a agentes y hay que contestar con un plazo', () => {
    const { partida, c } = caso('desacreditar', 'VEN');
    expect(c.agentes).toBe(2);
    expect(suyo(partida).agentes).toBe(88);
    expect(partida.avisos?.length ?? partida.noticias!.length).toBeGreaterThan(0);
    expect(fechasSenaladas(partida).some((x) => x.clase === 'caso')).toBe(true);
    for (const que of RESPUESTAS_CASO) {
      const p = preverRespuesta(partida, 'ESP', c, que);
      expect(p.dano.relacion).toBeLessThan(0);
      if (p.siNo) expect(p.siNo.relacion).toBeLessThan(p.dano.relacion);
    }
  });

  it('negarlo sale bien o mal; reconocerlo devuelve a los agentes; cesar al jefe para el servicio', () => {
    const relacion = (que: 'negar' | 'reconocer' | 'jefe', suerte: number) => {
      const { partida, c } = caso('desacreditar', 'VEN');
      const antes = relacionEntre(partida, 'ESP', 'VEN');
      expect(decidir(partida, { caso: { id: c.id, que } }, fijo(suerte))).toBe(true);
      expect(suyo(partida).casos).toBeUndefined();
      expect(tipos(partida)).toContain('casoCerrado');
      return { partida, cambia: relacionEntre(partida, 'ESP', 'VEN') - antes };
    };
    const [creen, no] = [relacion('negar', 0), relacion('negar', 0.9999)];
    expect(creen.cambia).toBeGreaterThan(no.cambia);
    expect(no.cambia).toBeLessThan(-8);
    expect(suyo(relacion('reconocer', 0.9999).partida).agentes).toBe(90);
    const jefe = relacion('jefe', 0.9999).partida;
    expect(suyo(jefe).nivel).toBeLessThan(suyo(base).nivel);
    expect(preverOperacion(jefe, 'ESP', { tipo: 'sobornar', a: 'VEN', como: 'normal' }).no).toBe(
      'parada',
    );
  });

  it('sin respuesta es peor, y el otro país puede subir la presión', () => {
    const { partida, c } = caso('sabotear', 'VEN');
    const antes = partida.paises.ESP!.popularidad;
    partida.fecha = sumarDias(c.hasta, 1);
    sistemaOperaciones([{ ritmo: 'diario', fecha: partida.fecha }], partida, fijo(0));
    expect(suyo(partida).casos).toBeUndefined();
    expect(partida.paises.ESP!.popularidad).toBeLessThan(antes);
    expect(nivelDeTension(partida, 'VEN', 'ESP')).toBe(2);
    expect(tipos(partida)).toContain('espionajeResponde');
  });

  it('dentro del país es un escándalo: se pierde mucha popularidad y la oposición se enfada', () => {
    const { partida, c } = caso('vigilarOposicion', 'ESP');
    expect(c.agentes).toBe(0);
    const antes = partida.paises.ESP!.popularidad;
    decidir(partida, { caso: { id: c.id, que: 'reconocer' } }, fijo(0.99));
    expect(partida.paises.ESP!.popularidad).toBeLessThan(antes - 5);
    expect(partida.paises.ESP!.reuniones!.recuerdos.oposicion!.at(-1)!.puntos).toBeLessThan(-10);
  });

  it('abusar de ellas sale mal: con muchas operaciones, la popularidad y la imagen bajan', () => {
    const partida = nueva();
    const azar = crearAzar(7);
    const antes = partida.paises.ESP!.popularidad;
    for (let i = 0; i < 30; i++) {
      for (const tipo of DENTRO)
        decidirGobierno(
          partida,
          { tipo: 'secretos', accion: { operacion: { tipo, a: 'ESP', como: 'rapida' } } },
          azar,
        );
      partida.fecha = sumarMeses(partida.fecha, 1);
      const pasos = [
        { ritmo: 'diario' as const, fecha: partida.fecha },
        { ritmo: 'mensual' as const, fecha: partida.fecha },
      ];
      sistemaOperaciones(pasos, partida, azar);
    }
    expect(tipos(partida)).toContain('operacionDescubierta');
    expect(partida.paises.ESP!.popularidad).toBeLessThan(antes);
  });

  it('se guarda y se carga', () => {
    const { partida, c } = caso('robarTecnologia', 'FRA');
    empezar(partida, 'sobornar', 'VEN');
    const leida = deTexto(aTexto(archivoDe(partida, '0.61.0', new Date('2026-12-27')))).partida;
    ponerElMundo(leida);
    expect(suyo(leida).casos).toEqual([c]);
    expect(suyo(leida).operaciones).toHaveLength(1);
  });
});

describe('la pantalla y las noticias', () => {
  const ver = (partida: Partida, orden = vi.fn(), cual = vistaOperaciones) => {
    const vista = cual({
      partida,
      decidir: orden,
    } as unknown as Parameters<typeof vistaOperaciones>[0]);
    document.body.replaceChildren(vista.elemento);
    return { vista: vista.elemento, orden };
  };
  it('se escoge el sitio, la operación y cómo, y se ven las dos probabilidades', () => {
    const partida = nueva();
    mirarRelacion(partida, 'VEN');
    const { vista, orden } = ver(partida);
    expect(vista.querySelectorAll('.secretos__operacion')).toHaveLength(FUERA.length);
    vista.querySelector<HTMLElement>('[data-foco="operacion-desacreditar"]')!.click();
    vista.querySelector<HTMLElement>('[data-foco="como-cuidado"]')!.click();
    const p = preverOperacion(partida, 'ESP', { tipo: 'desacreditar', a: 'VEN', como: 'cuidado' });
    const texto = vista.querySelector('[data-parte="prevision"]')!.textContent!;
    expect(texto).toMatch(new RegExp(`${Math.round(100 * p.sale)}\\s%`));
    expect(texto).toMatch(new RegExp(`${Math.round(100 * p.descubre)}\\s%`));
    expect(texto).not.toContain('PIB');
    vista.querySelector<HTMLElement>('[data-foco="empezar"]')!.click();
    expect(orden).toHaveBeenCalledWith({
      tipo: 'secretos',
      accion: { operacion: { tipo: 'desacreditar', a: 'VEN', como: 'cuidado' } },
    });
    mirarDentro(true);
    const propio = ver(partida).vista;
    expect(propio.querySelectorAll('.secretos__operacion')).toHaveLength(DENTRO.length);
    mirarDentro(false);
  });
  it('un caso descubierto sale arriba, con sus tres respuestas', () => {
    const partida = nueva();
    const c = descubrir(partida, 'ESP', { tipo: 'sobornar', a: 'VEN', agentes: 2 }, true);
    empezar(partida, 'desacreditar', 'MAR');
    // En el país donde ha sido, y en «En marcha» con las demás.
    mirarRelacion(partida, 'MAR');
    const deMar = ver(partida).vista;
    expect(deMar.querySelector('[data-parte="caso"]')).toBeNull();
    expect(deMar.querySelectorAll('[data-parte="marcha"] li')).toHaveLength(1);
    mirarRelacion(partida, 'VEN');
    expect(ver(partida).vista.querySelector('[data-parte="caso"]')).not.toBeNull();
    const { vista, orden } = ver(partida, vi.fn(), vistaEnMarcha);
    expect(vista.querySelector('section')!.dataset.parte).toBe('caso');
    expect(vista.querySelectorAll('[data-parte="caso"] .tiendas__salida')).toHaveLength(3);
    expect(vista.querySelector('[data-parte="marcha"] li')).not.toBeNull();
    vista.querySelector<HTMLElement>(`[data-foco="caso-${c.id}-jefe"]`)!.click();
    expect(orden).toHaveBeenCalledWith({
      tipo: 'secretos',
      accion: { caso: { id: c.id, que: 'jefe' } },
    });
  });
  it('todas las noticias tienen sus textos', () => {
    for (const tipo of OPERACIONES)
      for (const sale of [true, false]) {
        const partida = nueva();
        const a = DENTRO.includes(tipo) ? 'ESP' : 'VEN';
        mirarOperacion(tipo);
        acabar(partida, tipo, a, sale);
        const c = descubrir(partida, 'ESP', { tipo, a, agentes: 3 }, sale);
        decidir(partida, { caso: { id: c.id, que: 'negar' } }, fijo(0));
        for (const h of partida.paises.ESP!.historial!) {
          for (const texto of [titularDe(h), detalleDe(h)]) {
            expect(texto, `${tipo} ${h.tipo} ${texto}`).not.toMatch(/\{|juego\.|undefined/);
            expect(texto.length).toBeGreaterThan(8);
          }
        }
        expect(ver(partida).vista.textContent).not.toMatch(/\{|juego\./);
      }
  });
});
