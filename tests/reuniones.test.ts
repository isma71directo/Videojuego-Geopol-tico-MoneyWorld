/** Las reuniones: conversación, mesa, promesas, amenazas y acuerdos (tarea f34-t2). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { malestar, probabilidadAlMes, type PaisConDatos } from '../src/sim/acontecimientos';
import type { Azar } from '../src/sim/azar';
import { crearAzar } from '../src/sim/azar';
import config from '../src/sim/config/reuniones.json';
import { preverTono, temasPosibles, TURNOS } from '../src/sim/conversacion';
import { sumarMeses } from '../src/sim/efectos';
import { firmar } from '../src/sim/acuerdos';
import { cambiarImpuesto } from '../src/sim/impuestos';
import { crearMotor } from '../src/sim/motor';
import {
  contraoferta,
  dineroMaximo,
  escalaDe,
  impedimentoPeticion,
  peticionesPara,
  preverPropuesta,
  propuestaValida,
  riesgoDePublicarse,
  type Propuesta,
} from '../src/sim/negociacion';
import { preverLey } from '../src/sim/parlamento';
import { crearPartida, type Partida } from '../src/sim/partida';
import {
  DEL_PAIS,
  idDelLider,
  idDelMinistro,
  opinionDe,
  personajeDe,
  type IdPersonaje,
} from '../src/sim/personajes';
import { MINISTERIOS } from '../src/sim/presupuesto';
import { comprobar, promesasPara, type PromesaPedida } from '../src/sim/promesas';
import {
  amenazaPendiente,
  decidirReunion,
  enVigor,
  reunidoCon,
  sistemaReuniones,
  type AccionReunion,
} from '../src/sim/reuniones';
import { calidadObjetivo } from '../src/sim/servicios';
import { reunirYa } from './ayudas/reunir';

const leer = (ruta: string) => JSON.parse(readFileSync(resolve(ruta), 'utf8'));
const { paises } = leer('public/data/paises-2010.json') as ConjuntoPaises;
const gobiernos = leer('public/data/gobiernos-2010.json').paises;
const originales: Record<string, Partida> = {};
const nueva = (paisId = 'ESP'): Partida =>
  structuredClone(
    (originales[paisId] ??= crearPartida(
      { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: 3 },
      paises,
      gobiernos,
    )),
  );
const de = (partida: Partida) => partida.paises[partida.jugador.paisId] as PaisConDatos;
const reuniones = (partida: Partida) => de(partida).reuniones!;
const opinion = (partida: Partida, id: IdPersonaje): number =>
  opinionDe(partida, personajeDe(partida, id)!);

/** Un azar en el que siempre sale bien (o mal). */
const suerte = (valor: number): Azar => ({
  ...crearAzar(1),
  siguiente: () => valor,
  probabilidad: (p) => valor < p,
  entero: (min) => min,
});
const BIEN = suerte(0);
const MAL = suerte(0.999);
const orden = (partida: Partida, accion: AccionReunion, azar: Azar = BIEN): boolean =>
  decidirReunion(partida, accion, azar);
const acordar = (partida: Partida, con: IdPersonaje, propuesta: Propuesta, azar = BIEN): void => {
  expect(reunirYa(partida, con, BIEN)).toBe(true);
  expect(orden(partida, { tipo: 'proponer', propuesta }, azar)).toBe(true);
  orden(partida, { tipo: 'terminar' });
};
/** Pasan los meses (solo para las reuniones). */
const pasar = (partida: Partida, meses: number): void => {
  for (let i = 0; i < meses; i++) {
    const [ano, mes] = partida.fecha.split('-').map(Number) as [number, number];
    partida.fecha =
      mes === 12 ? `${ano + 1}-01-01` : `${ano}-${String(mes + 1).padStart(2, '0')}-01`;
    sistemaReuniones([{ ritmo: 'mensual', fecha: partida.fecha }], partida, crearAzar(1));
  }
};

describe('la conversación', () => {
  it('tiene tres temas y cambia su actitud, para bien o para mal', () => {
    for (const [azar, signo] of [
      [BIEN, 1],
      [MAL, -1],
    ] as const) {
      const partida = nueva();
      reunirYa(partida, 'sindicatos', BIEN);
      const { mesa } = reuniones(partida);
      expect(mesa!.temas).toHaveLength(TURNOS);
      for (const tono of ['escuchar', 'datos', 'firmeza'] as const) {
        expect(orden(partida, { tipo: 'hablar', tono }, azar)).toBe(true);
      }
      expect(Math.sign(mesa!.actitud)).toBe(signo);
      // Ya se ha hablado de todo: se pasa a la mesa.
      expect(mesa!.enLaMesa).toBe(true);
      expect(orden(partida, { tipo: 'hablar', tono: 'datos' }, azar)).toBe(false);
    }
  });

  it('los datos convencen si el país va bien y se vuelven en contra si va mal', () => {
    const partida = nueva();
    const personaje = personajeDe(partida, 'sindicatos')!;
    const con = (paro: number): number => {
      de(partida).economia.paro = reuniones(partida).en2010.paro + paro;
      const tema = temasPosibles(partida, personaje).find((t) => t.asunto === 'paro')!;
      return preverTono(partida, personaje, tema, 'datos', []).probabilidad;
    };
    expect(con(-0.03)).toBeGreaterThan(con(0) + 0.15);
    expect(con(0.03)).toBeLessThan(con(0) - 0.15);
  });

  it('repetir siempre lo mismo convence cada vez menos', () => {
    const partida = nueva();
    const personaje = personajeDe(partida, 'prensa')!;
    const [tema] = temasPosibles(partida, personaje);
    const p = (veces: number): number =>
      preverTono(partida, personaje, tema!, 'escuchar', Array(veces).fill({ tono: 'escuchar' }))
        .probabilidad;
    expect(p(1)).toBeLessThan(p(0));
    expect(p(2)).toBeLessThan(p(1));
  });

  it('todos tienen de qué hablar', () => {
    const partida = nueva('NGA');
    const todos: IdPersonaje[] = [
      ...DEL_PAIS,
      ...MINISTERIOS.map(idDelMinistro),
      idDelLider('USA'),
      idDelLider('GHA'),
    ];
    for (const id of todos) {
      const personaje = personajeDe(partida, id);
      if (!personaje) continue;
      expect(temasPosibles(partida, personaje).length, id).toBeGreaterThanOrEqual(TURNOS);
      expect(peticionesPara(personaje).length, id).toBeGreaterThanOrEqual(3);
      expect(promesasPara(partida, personaje).length, id).toBeGreaterThan(0);
    }
  });
});

describe('la mesa', () => {
  it('la probabilidad es la suma de sus partes, y dar algo a cambio la sube', () => {
    const partida = nueva();
    const personaje = personajeDe(partida, 'sindicatos')!;
    const p = (cambios: Partial<Propuesta>, actitud = 0) =>
      preverPropuesta(partida, personaje, { pide: 'pazSocial', dinero: 0, ...cambios }, actitud);
    const nada = p({});
    expect(nada.probabilidad).toBeCloseTo(
      nada.factores.reduce((t, f) => t + f.valor, 0),
      6,
    );
    const dinero = escalaDe(partida, personaje);
    const [promesa] = promesasPara(partida, personaje);
    expect(p({ dinero }).probabilidad).toBeGreaterThan(nada.probabilidad);
    expect(p({ dinero: 2 * dinero }).probabilidad).toBeGreaterThan(p({ dinero }).probabilidad);
    expect(p({ promesa: promesa! }).probabilidad).toBeGreaterThan(nada.probabilidad);
    expect(p({}, 20).probabilidad).toBeCloseTo(nada.probabilidad + 0.2, 5);
    // Sin palabra, prometer no sirve.
    reuniones(partida).palabra = 0;
    expect(p({ promesa: promesa! }).probabilidad).toBe(nada.probabilidad);
  });

  it('un acuerdo con los sindicatos frena las huelgas mientras dura, y cuesta lo que se paga', () => {
    const partida = nueva();
    const estado = de(partida);
    const antes = probabilidadAlMes('huelga', 'ESP', estado);
    const { tesoreria } = estado;
    acordar(partida, 'sindicatos', { pide: 'pazSocial', dinero: 5e8 });
    expect(estado.tesoreria).toBeCloseTo(tesoreria - 5e8, 0);
    expect(probabilidadAlMes('huelga', 'ESP', estado)).toBeLessThan(antes * 0.5);
    pasar(partida, 13);
    expect(enVigor(reuniones(partida), partida.fecha)).toHaveLength(0);
    expect(probabilidadAlMes('huelga', 'ESP', estado)).toBeGreaterThan(antes * 0.5);
  });

  it('acordar un recorte con los sindicatos hace que se proteste menos por él', () => {
    const partida = nueva();
    const estado = de(partida);
    const { servicios } = estado.presupuesto;
    servicios!.calidad.sanidad += 12;
    const sin = malestar(estado);
    acordar(partida, 'sindicatos', { pide: 'apoyoRecorte', dinero: 5e8 });
    expect(malestar(estado)).toBeLessThan(sin);
  });

  it('la oposición da votos, y un ministro mejora su servicio', () => {
    const partida = nueva();
    const estado = de(partida);
    const votos = preverLey(estado, [], 0)!.apoyo;
    acordar(partida, 'oposicion', { pide: 'votos', dinero: 5e8 });
    expect(preverLey(estado, [], 0)!.apoyo).toBeGreaterThan(votos + 0.069);
    const { servicios } = estado.presupuesto;
    const calidad = calidadObjetivo(servicios!, estado.presupuesto, estado.economia, 'sanidad');
    acordar(partida, idDelMinistro('sanidad'), { pide: 'rendirMas', dinero: 0 });
    expect(
      calidadObjetivo(servicios!, estado.presupuesto, estado.economia, 'sanidad'),
    ).toBeGreaterThan(calidad + 1);
  });

  it('un líder presta dinero, que se le debe a su país', () => {
    const partida = nueva();
    const estado = de(partida);
    const { deuda } = estado.presupuesto;
    const { tesoreria } = estado;
    const suya = partida.paises.DEU!.tesoreria;
    acordar(partida, idDelLider('DEU'), { pide: 'prestamo', dinero: 0 });
    const prestado = estado.presupuesto.deuda - deuda;
    expect(prestado).toBeGreaterThan(1e9);
    expect(estado.tesoreria).toBeCloseTo(tesoreria + prestado, -3);
    expect(partida.paises.DEU!.tesoreria).toBeCloseTo(suya - prestado, -3);
  });

  it('hablar de comercio con otro líder abre la negociación de un tratado', () => {
    const partida = nueva();
    // (Con un país de la Unión no hay aranceles, y los tratados los negocia ella.)
    expect(impedimentoPeticion(partida, personajeDe(partida, idDelLider('FRA'))!, 'comercio')).toBe(
      'union',
    );
    const otra = nueva('NZL');
    const lider = personajeDe(otra, idDelLider('ARG'))!;
    expect(impedimentoPeticion(otra, lider, 'comercio')).toBeNull();
    firmar(otra, lider, { pide: 'comercio', dinero: 0 }, BIEN);
    expect(otra.negociaciones).toMatchObject([{ entre: ['NZL', 'MERCOSUR'], ronda: 0 }]);
    expect(impedimentoPeticion(otra, lider, 'comercio')).toBe('negociando');
  });

  it('si le falta poco, dice lo que quiere, y aceptarlo es seguro', () => {
    const partida = nueva();
    reunirYa(partida, 'empresarios', BIEN);
    for (const tono of ['escuchar', 'datos', 'elogio'] as const) {
      orden(partida, { tipo: 'hablar', tono });
    }
    const { mesa } = reuniones(partida);
    const personaje = reunidoCon(partida)!;
    const propuesta: Propuesta = { pide: 'mantenerEmpleo', dinero: 0 };
    const { probabilidad } = preverPropuesta(partida, personaje, propuesta, mesa!.actitud);
    expect(contraoferta(partida, personaje, propuesta, mesa!.actitud)).not.toBeNull();
    orden(partida, { tipo: 'proponer', propuesta }, suerte(probabilidad + 0.05));
    expect(mesa!.contra).toBeDefined();
    expect(mesa!.fin).toBeUndefined();
    expect(orden(partida, { tipo: 'aceptar' }, MAL)).toBe(true);
    expect(mesa!.fin).toBe('acuerdo');
    expect(enVigor(reuniones(partida), partida.fecha)[0]!.pide).toBe('mantenerEmpleo');
  });

  it('a la tercera negativa se levanta, y pedir lo mismo otra vez cuesta más', () => {
    const partida = nueva();
    reunirYa(partida, 'prensa', BIEN);
    const { mesa } = reuniones(partida);
    const propuesta: Propuesta = { pide: 'discrecion', dinero: 0 };
    for (let i = 0; i < 3; i++) {
      expect(orden(partida, { tipo: 'proponer', propuesta }, MAL)).toBe(true);
    }
    expect(mesa!.fin).toBe('levantada');
    expect(orden(partida, { tipo: 'proponer', propuesta }, BIEN)).toBe(false);
    orden(partida, { tipo: 'terminar' });
    expect(reuniones(partida).mesa).toBeUndefined();
    expect(reuniones(partida).recuerdos.prensa!.some((r) => r.tipo === 'sinAcuerdo')).toBe(true);
  });

  it('conseguir lo mismo muchas veces hace cada vez menos', () => {
    const partida = nueva();
    const personaje = personajeDe(partida, 'prensa')!;
    const ver = () => preverPropuesta(partida, personaje, { pide: 'buenTrato', dinero: 0 });
    const antes = ver();
    acordar(partida, 'prensa', { pide: 'buenTrato', dinero: 1e8 });
    pasar(partida, 7);
    const luego = ver();
    expect(luego.mientras.alMes).toBeLessThan(antes.mientras.alMes!);
    expect(luego.factores.find((f) => f.factor === 'repetida')!.valor).toBeLessThan(0);
  });

  it('no se admite lo que no se puede: pedir lo de otro, dinero de más o promesas sin sentido', () => {
    const partida = nueva();
    const personaje = personajeDe(partida, 'sindicatos')!;
    const valida = (p: Propuesta) => propuestaValida(partida, personaje, p);
    expect(valida({ pide: 'votos', dinero: 0 })).toBeNull();
    expect(valida({ pide: null, dinero: 0 })).toBeNull();
    expect(valida({ pide: 'pazSocial', dinero: Number.NaN })!.dinero).toBe(0);
    expect(valida({ pide: 'pazSocial', dinero: 1e15 })!.dinero).toBeLessThanOrEqual(
      dineroMaximo(partida, personaje) + 1,
    );
    expect(
      valida({ pide: 'pazSocial', dinero: 0, promesa: { tipo: 'seguir', ministerio: 'sanidad' } }),
    ).toBeNull();
    // (Sin estar en apuros no se pide ayuda.)
    const lider = personajeDe(partida, idDelLider('DEU'))!;
    expect(propuestaValida(partida, lider, { pide: 'ayuda', dinero: 0 })).toBeNull();
  });
});

describe('nada es gratis', () => {
  it('ceder sin recibir nada se recuerda; recibir algo, también', () => {
    const favor = nueva();
    const antes = opinion(favor, 'empresarios');
    acordar(favor, 'empresarios', { pide: 'mantenerEmpleo', dinero: 0 });
    expect(opinion(favor, 'empresarios')).toBeLessThan(antes);
    const pagado = nueva();
    acordar(pagado, 'empresarios', { pide: 'mantenerEmpleo', dinero: 8e8 });
    expect(opinion(pagado, 'empresarios')).toBeGreaterThan(antes);
  });

  it('pagar a la prensa se puede publicar, y entonces cuesta popularidad y palabra', () => {
    const partida = nueva();
    const personaje = personajeDe(partida, 'prensa')!;
    const dinero = 2 * escalaDe(partida, personaje);
    const riesgo = riesgoDePublicarse(partida, personaje, dinero);
    expect(riesgo).toBeGreaterThan(0.2);
    // (Con un gobierno regional es un gasto normal.)
    expect(riesgoDePublicarse(partida, personajeDe(partida, 'regiones')!, 1e9)).toBe(0);
    acordar(partida, 'prensa', { pide: 'discrecion', dinero });
    const { palabra } = reuniones(partida);
    const { popularidad } = de(partida);
    pasar(partida, 2);
    expect(de(partida).historial!.some((h) => h.tipo === 'pagoPublicado')).toBe(true);
    expect(reuniones(partida).palabra).toBeLessThan(palabra);
    expect(de(partida).popularidad).toBeLessThan(popularidad);
  });

  it('pedir moderación en los salarios baja los precios, pero cuesta popularidad', () => {
    const partida = nueva();
    const { popularidad } = de(partida);
    acordar(partida, 'sindicatos', { pide: 'moderarSalarios', dinero: 5e8 });
    expect(de(partida).economia.preciosPendientes).toBeLessThan(0);
    expect(de(partida).popularidad).toBeLessThan(popularidad);
  });
});

describe('las promesas', () => {
  const promesa: PromesaPedida = { tipo: 'noRecortar', ministerio: 'sanidad' };
  const prometer = (partida: Partida, p = promesa, con: IdPersonaje = 'sindicatos'): void =>
    acordar(partida, con, {
      pide: con === 'sindicatos' ? 'pazSocial' : 'mantenerEmpleo',
      dinero: 0,
      promesa: p,
    });

  it('una promesa rota se recuerda y perjudica: opinión, palabra, popularidad y represalias', () => {
    const partida = nueva();
    const estado = de(partida);
    prometer(partida);
    const antes = {
      opinion: opinion(partida, 'sindicatos'),
      prensa: opinion(partida, 'prensa'),
      palabra: reuniones(partida).palabra,
      popularidad: estado.popularidad,
      huelga: probabilidadAlMes('huelga', 'ESP', de(nueva())),
    };
    estado.presupuesto.ministerios.sanidad.personal *= 0.9;
    pasar(partida, 1);
    expect(reuniones(partida).promesas).toHaveLength(0);
    expect(estado.historial!.some((h) => h.tipo === 'promesaRota')).toBe(true);
    expect(opinion(partida, 'sindicatos')).toBeLessThan(antes.opinion - 15);
    expect(opinion(partida, 'prensa')).toBeLessThan(antes.prensa);
    expect(reuniones(partida).palabra).toBe(antes.palabra + config.palabra.rota);
    expect(estado.popularidad).toBeLessThan(antes.popularidad);
    // El acuerdo se acaba y llegan las represalias.
    const siguen = enVigor(reuniones(partida), partida.fecha).map((a) => a.pide);
    expect(siguen).toEqual(['represalia']);
    expect(probabilidadAlMes('huelga', 'ESP', estado)).toBeGreaterThan(antes.huelga);
  });

  it('una cumplida ayuda: mejor opinión y más palabra, y la próxima promesa vale más', () => {
    const partida = nueva();
    prometer(partida);
    const antes = opinion(partida, 'sindicatos');
    pasar(partida, 12);
    const { palabra, promesas, recuerdos } = reuniones(partida);
    expect(promesas).toHaveLength(0);
    expect(de(partida).historial!.some((h) => h.tipo === 'promesaCumplida')).toBe(true);
    expect(palabra).toBe(config.palabra.inicial + config.palabra.cumplida);
    expect(recuerdos.sindicatos!.some((r) => r.tipo === 'promesaCumplida')).toBe(true);
    expect(opinion(partida, 'sindicatos')).toBeGreaterThan(antes);
  });

  it('las de hacer algo se cumplen al hacerlo y se rompen si llega el plazo', () => {
    const bajar: PromesaPedida = { tipo: 'bajarImpuesto', impuesto: 'sociedades' };
    const cumple = nueva();
    prometer(cumple, bajar, 'empresarios');
    const { impuestos } = de(cumple).presupuesto;
    cambiarImpuesto(impuestos, 'sociedades', { general: 20, pymes: 17 });
    expect(comprobar(cumple, reuniones(cumple).promesas![0]!)).toBe('cumplida');
    pasar(cumple, 1);
    expect(de(cumple).historial!.some((h) => h.tipo === 'promesaCumplida')).toBe(true);
    const falla = nueva();
    prometer(falla, bajar, 'empresarios');
    pasar(falla, 11);
    expect(reuniones(falla).promesas).toHaveLength(1);
    pasar(falla, 1);
    expect(de(falla).historial!.some((h) => h.tipo === 'promesaRota')).toBe(true);
  });

  it('no se promete dos veces lo mismo, y las pendientes pesan en la mesa', () => {
    const partida = nueva();
    prometer(partida);
    const personaje = personajeDe(partida, 'sindicatos')!;
    expect(
      promesasPara(partida, personaje).some(
        (p) => p.tipo === 'noRecortar' && p.ministerio === 'sanidad',
      ),
    ).toBe(false);
    const { factores } = preverPropuesta(partida, personaje, {
      pide: 'moderarSalarios',
      dinero: 0,
    });
    expect(factores.find((f) => f.factor === 'pendientes')!.valor).toBeLessThan(0);
  });

  it('cesar a un ministro al que se le prometió seguir es romper la promesa', () => {
    const partida = nueva();
    const id = idDelMinistro('sanidad');
    acordar(partida, id, {
      pide: 'rendirMas',
      dinero: 0,
      promesa: { tipo: 'seguir', ministerio: 'sanidad' },
    });
    const { ministros } = de(partida).gabinete!;
    ministros.sanidad = { ...ministros.sanidad, semilla: ministros.sanidad.semilla + 1 };
    pasar(partida, 1);
    expect(de(partida).historial!.some((h) => h.tipo === 'promesaRota')).toBe(true);
    // Lo acordado con quien se ha ido, también se acaba.
    expect(enVigor(reuniones(partida), partida.fecha)).toHaveLength(0);
  });
});

describe('las amenazas', () => {
  const amenazar = (partida: Partida, con: IdPersonaje, azar: Azar): void => {
    reunirYa(partida, con, BIEN);
    const personaje = personajeDe(partida, con)!;
    const pide = peticionesPara(personaje).find(
      (x) => !impedimentoPeticion(partida, personaje, x),
    )!;
    for (let i = 0; i < 3; i++) {
      orden(partida, { tipo: 'proponer', propuesta: { pide, dinero: 0, amenaza: true } }, azar);
    }
  };

  it('si no hay acuerdo hay que cumplirla o retirarla, y las dos cosas cuestan', () => {
    const cumple = nueva();
    const antes = opinion(cumple, 'sindicatos');
    amenazar(cumple, 'sindicatos', MAL);
    expect(amenazaPendiente(reuniones(cumple).mesa)).toBe(true);
    const { popularidad } = de(cumple);
    expect(orden(cumple, { tipo: 'amenaza', cumplir: true })).toBe(true);
    orden(cumple, { tipo: 'terminar' });
    expect(de(cumple).popularidad).toBeLessThan(popularidad);
    expect(opinion(cumple, 'sindicatos')).toBeLessThan(antes - 10);
    expect(reuniones(cumple).palabra).toBeGreaterThan(config.palabra.inicial);

    const farol = nueva();
    amenazar(farol, 'sindicatos', MAL);
    // (Levantarse sin decidir es retirarla.)
    orden(farol, { tipo: 'terminar' });
    expect(reuniones(farol).palabra).toBe(config.palabra.inicial + config.palabra.farol);
  });

  it('aunque salga bien, se recuerda', () => {
    const partida = nueva();
    amenazar(partida, 'sindicatos', BIEN);
    orden(partida, { tipo: 'terminar' });
    const tipos = reuniones(partida).recuerdos.sindicatos!.map((r) => r.tipo);
    expect(tipos).toContain('amenaza');
    expect(reuniones(partida).palabra).toBe(config.palabra.inicial);
  });

  it('cumplirla con un líder hace daño a los dos países', () => {
    const partida = nueva();
    amenazar(partida, idDelLider('FRA'), MAL);
    orden(partida, { tipo: 'amenaza', cumplir: true });
    const suma = (id: string): number =>
      (partida.paises[id]!.enCurso ?? []).reduce((t, x) => t + x.productividad * x.meses, 0);
    expect(suma('ESP')).toBeLessThan(0);
    expect(suma('FRA')).toBeLessThan(0);
  });

  it('a un ministro, cumplirla es cesarlo', () => {
    const partida = nueva();
    const id = idDelMinistro('sanidad');
    amenazar(partida, id, MAL);
    orden(partida, { tipo: 'amenaza', cumplir: true });
    expect(personajeDe(partida, id)).toBeNull();
    orden(partida, { tipo: 'terminar' });
    expect(reuniones(partida).mesa).toBeUndefined();
  });
});

describe('en el motor', () => {
  it('convocar una reunión para el tiempo y manda lo que ha cambiado', () => {
    const motor = crearMotor();
    motor.atender({ tipo: 'empezar', partida: nueva() });
    motor.atender({ tipo: 'velocidad', velocidad: 2 });
    const mensajes = motor.atender({
      tipo: 'reunion',
      accion: { tipo: 'convocar', con: 'sindicatos' },
    });
    expect(mensajes.find((m) => m.tipo === 'estado')).toMatchObject({ velocidad: 0 });
    const gobierno = mensajes.find((m) => m.tipo === 'gobierno');
    expect(gobierno?.tipo === 'gobierno' && gobierno.propio.reuniones?.mesa?.con).toBe(
      'sindicatos',
    );
    // (No se puede estar en dos a la vez.)
    expect(motor.atender({ tipo: 'reunion', accion: { tipo: 'convocar', con: 'prensa' } })).toEqual(
      [],
    );
  });

  it('se guarda y se carga con todo lo hablado', () => {
    const partida = nueva();
    acordar(partida, 'sindicatos', {
      pide: 'pazSocial',
      dinero: 1e8,
      promesa: { tipo: 'noSubirImpuestos' },
    });
    const copia = JSON.parse(JSON.stringify(partida)) as Partida;
    expect(copia).toEqual(partida);
    pasar(copia, 12);
    expect(de(copia).historial!.some((h) => h.tipo === 'promesaCumplida')).toBe(true);
  });

  it('si pasa el día, la reunión se acaba sola', () => {
    const partida = nueva();
    reunirYa(partida, 'sindicatos', BIEN);
    const fecha = sumarMeses(partida.fecha, 1);
    partida.fecha = fecha;
    sistemaReuniones([{ ritmo: 'diario', fecha }], partida, crearAzar(1));
    expect(reuniones(partida).mesa).toBeUndefined();
  });
});
