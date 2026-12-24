// @vitest-environment happy-dom
/** La agenda de las reuniones: los días, quien pide hablar y lo prometido (tarea f34-t3). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { PaisConDatos } from '../src/sim/acontecimientos';
import { quienTieneMotivo, solicitudDe } from '../src/sim/agenda-reuniones';
import { clasificar, MODELO_AVISOS, nivelDe } from '../src/sim/avisos';
import { crearAzar, type Azar } from '../src/sim/azar';
import {
  antelacionDe,
  citaCon,
  citaEn,
  citasPendientes,
  diasDe,
  finDe,
  impedimentoFecha,
  impedimentoReunion,
  primerDia,
} from '../src/sim/citas';
import config from '../src/sim/config/reuniones.json';
import { sumarDias } from '../src/sim/efectos';
import { crearMotor } from '../src/sim/motor';
import { crearPartida, type Partida } from '../src/sim/partida';
import {
  DEL_PAIS,
  idDelLider,
  idDelMinistro,
  opinionDe,
  personajeDe,
  type IdPersonaje,
} from '../src/sim/personajes';
import {
  celebrarCita,
  decidirReunion,
  sistemaReuniones,
  type AccionReunion,
} from '../src/sim/reuniones';
import { olvidarAgenda, reunirseConSuLider, vistaAgenda } from '../src/ui/agenda-reuniones-vista';
import { traducirSuceso } from '../src/ui/alerta-economica';
import { semanasDelMes } from '../src/ui/componentes/calendario';
import { botonReunirse, olvidarCitar, prepararReuniones, textoTramo } from '../src/ui/citar-vista';
import { vistaCompromisos } from '../src/ui/compromisos-vista';
import { olvidarReunion } from '../src/ui/reunion-vista';
import { refrescarResumenes } from '../src/ui/vista-refrescable';

const leer = (ruta: string) => JSON.parse(readFileSync(resolve(ruta), 'utf8'));
const { paises } = leer('public/data/paises-2010.json') as ConjuntoPaises;
const gobiernos = leer('public/data/gobiernos-2010.json').paises;
const original = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 3 },
  paises,
  gobiernos,
);
const nueva = (): Partida => structuredClone(original);
const de = (partida: Partida) => partida.paises.ESP as PaisConDatos;
const reuniones = (partida: Partida) => de(partida).reuniones!;
const BIEN: Azar = {
  ...crearAzar(1),
  siguiente: () => 0,
  probabilidad: () => true,
  entero: (min) => min,
};
const orden = (partida: Partida, accion: AccionReunion): boolean =>
  decidirReunion(partida, accion, BIEN);
const verse = (partida: Partida, con: IdPersonaje): boolean =>
  orden(partida, { tipo: 'convocar', con }) && orden(partida, { tipo: 'terminar' });
/** Un mes nuevo (solo para las reuniones). */
const mes = (partida: Partida, azar: Azar = BIEN): void => {
  const [ano, m] = partida.fecha.split('-').map(Number) as [number, number];
  partida.fecha = m === 12 ? `${ano + 1}-01-01` : `${ano}-${String(m + 1).padStart(2, '0')}-01`;
  sistemaReuniones([{ ritmo: 'mensual', fecha: partida.fecha }], partida, azar);
};
/** Un país en el que los sindicatos tienen de qué quejarse. */
const conMotivo = (): Partida => {
  const partida = nueva();
  de(partida).economia.paro += 0.05;
  return partida;
};

const quien = (partida: Partida, id: IdPersonaje) => personajeDe(partida, id)!;
const FRANCIA = idDelLider('FRA');
const SANIDAD = idDelMinistro('sanidad');
/** Lo que recuerda alguien de un tipo, en puntos. */
const recuerda = (partida: Partida, con: IdPersonaje, tipo: string): number =>
  reuniones(partida).recuerdos[con]?.find((r) => r.tipo === tipo)?.puntos ?? 0;

describe('las citas de la agenda (tarea f34-a1)', () => {
  it('se programan en cualquier día, y cada una ocupa los suyos', () => {
    const partida = nueva();
    const dias = (id: IdPersonaje): number => diasDe(partida, quien(partida, id));
    expect(dias(SANIDAD)).toBeLessThan(dias('sindicatos'));
    expect(dias('sindicatos')).toBeLessThan(dias(FRANCIA));
    expect(orden(partida, { tipo: 'convocar', con: 'sindicatos', fecha: '2010-02-17' })).toBe(true);
    const cita = citaCon(partida, 'sindicatos')!;
    expect(cita).toMatchObject({ desde: '2010-02-17', dias: dias('sindicatos') });
    // (No empieza ninguna reunión hasta entonces.)
    expect(reuniones(partida).mesa).toBeUndefined();
    expect(partida.agenda.filter((s) => s.cita)).toMatchObject([{ fecha: '2010-02-17' }]);
    expect(citaEn(partida, '2010-02-16')).toBeNull();
    expect(citaEn(partida, sumarDias(finDe(cita), -1))).toBe(cita);
    expect(citaEn(partida, finDe(cita))).toBeNull();
  });

  it('no puede haber dos a la vez ni dos con el mismo en un mes', () => {
    const partida = nueva();
    const impide = (id: IdPersonaje, fecha: string) =>
      impedimentoFecha(partida, quien(partida, id), fecha);
    orden(partida, { tipo: 'convocar', con: 'sindicatos', fecha: '2010-02-17' });
    // (Ni encima, ni si no da tiempo a acabar antes.)
    expect(impide('prensa', '2010-02-18')).toBe('ocupado');
    expect(impide('prensa', '2010-02-15')).toBe('ocupado');
    expect(impide('prensa', '2010-02-14')).toBeNull();
    expect(orden(partida, { tipo: 'convocar', con: 'prensa', fecha: '2010-02-18' })).toBe(false);
    expect(impide('sindicatos', '2010-02-03')).toBe('yaVisto');
    expect(impide('prensa', '2009-12-31')).toBe('pasado');
    expect(impide('prensa', '2011-01-10')).toBe('lejos');
    expect(impedimentoReunion(partida, quien(partida, 'sindicatos'))).toBe('citado');
  });

  it('un líder de otro país necesita unos días de antelación', () => {
    const partida = nueva();
    const francia = quien(partida, FRANCIA);
    expect(antelacionDe(francia)).toBeGreaterThan(0);
    expect(impedimentoFecha(partida, francia, partida.fecha)).toBe('antelacion');
    expect(primerDia(partida, francia)).toBe(sumarDias(partida.fecha, antelacionDe(francia)));
    expect(primerDia(partida, quien(partida, 'prensa'))).toBe(partida.fecha);
    expect(orden(partida, { tipo: 'convocar', con: FRANCIA })).toBe(false);
  });

  it('la de hoy empieza ahora mismo y ocupa sus días', () => {
    const partida = nueva();
    expect(verse(partida, 'sindicatos')).toBe(true);
    expect(impedimentoFecha(partida, quien(partida, 'prensa'), partida.fecha)).toBe('ocupado');
    expect(primerDia(partida, quien(partida, 'prensa'))).toBe(
      sumarDias(partida.fecha, diasDe(partida, quien(partida, 'sindicatos'))),
    );
    expect(verse(partida, 'sindicatos')).toBe(false);
    mes(partida, crearAzar(2));
    expect(verse(partida, 'sindicatos')).toBe(true);
  });

  it('ese día la partida se para y empieza la reunión', () => {
    const motor = crearMotor({ sistemas: [sistemaReuniones] });
    motor.atender({ tipo: 'empezar', partida: nueva(), pausaAutomatica: false });
    motor.atender({
      tipo: 'reunion',
      accion: { tipo: 'convocar', con: 'prensa', fecha: '2010-01-20' },
    });
    motor.atender({ tipo: 'velocidad', velocidad: 3 });
    const mensajes = Array.from({ length: 400 }, () => motor.avanzar(100)).flat();
    expect(motor.partida!.fecha).toBe('2010-01-20');
    expect(motor.partida!.hora).toBe(config.agenda.hora);
    expect(mensajes.find((m) => m.tipo === 'suceso')).toMatchObject({ pausado: true });
    expect(mensajes.at(-1)).toMatchObject({ tipo: 'estado', velocidad: 0 });
    expect(reuniones(motor.partida!).mesa!.con).toBe('prensa');
    // Al volver a pasar el tiempo, se acaba.
    motor.atender({ tipo: 'velocidad', velocidad: 3 });
    expect(reuniones(motor.partida!).mesa).toBeUndefined();
    expect(citasPendientes(motor.partida!)).toEqual([]);
  });

  it('cancelar o cambiar de día a última hora sienta mal; con tiempo, casi nada', () => {
    const con = (fecha: string, accion: (id: string) => AccionReunion): Partida => {
      const partida = nueva();
      orden(partida, { tipo: 'convocar', con: 'sindicatos', fecha });
      expect(orden(partida, accion(citaCon(partida, 'sindicatos')!.id))).toBe(true);
      return partida;
    };
    const cancelar = (cita: string): AccionReunion => ({ tipo: 'cancelar', cita });
    const tarde = con('2010-01-04', cancelar);
    const pronto = con('2010-02-20', cancelar);
    expect(citasPendientes(tarde)).toEqual([]);
    expect(tarde.agenda.some((s) => s.cita)).toBe(false);
    expect(recuerda(tarde, 'sindicatos', 'cancelada')).toBeLessThan(
      recuerda(pronto, 'sindicatos', 'cancelada'),
    );
    expect(opinionDe(tarde, quien(tarde, 'sindicatos'))).toBeLessThan(
      opinionDe(nueva(), quien(nueva(), 'sindicatos')),
    );
    const mover = (cita: string): AccionReunion => ({ tipo: 'mover', cita, fecha: '2010-03-02' });
    expect(recuerda(con('2010-01-04', mover), 'sindicatos', 'aplazada')).toBeLessThan(0);
    const movida = con('2010-02-20', mover);
    expect(recuerda(movida, 'sindicatos', 'aplazada')).toBe(0);
    expect(citaCon(movida, 'sindicatos')!.desde).toBe('2010-03-02');
    expect(movida.agenda.filter((s) => s.cita)).toMatchObject([{ fecha: '2010-03-02' }]);
  });
});

describe('quien pide una reunión', () => {
  it('sin motivos no la pide nadie; con ellos, como mucho uno al mes', () => {
    const tranquila = nueva();
    de(tranquila).popularidad = 60;
    for (const m of Object.values(de(tranquila).gabinete!.ministros)) m.lealtad = 80;
    const delPais = quienTieneMotivo(tranquila).filter(({ personaje }) =>
      (DEL_PAIS as readonly string[]).includes(personaje.id),
    );
    for (const { personaje } of delPais) {
      expect(opinionDe(tranquila, personaje)).toBeLessThan(config.agenda.opinion);
    }
    const partida = conMotivo();
    expect(quienTieneMotivo(partida).some(({ personaje }) => personaje.id === 'sindicatos')).toBe(
      true,
    );
    mes(partida);
    const { solicitud } = reuniones(partida);
    expect(solicitud).toBeDefined();
    expect(partida.agenda.filter((s) => s.solicitud)).toHaveLength(1);
  });

  it('avisa sin parar la partida', () => {
    const partida = conMotivo();
    mes(partida);
    const suceso = partida.agenda.find((s) => s.solicitud)!;
    const { tipo, grave } = clasificar(suceso, 'ESP');
    expect(tipo).toBe('reuniones');
    expect(nivelDe(MODELO_AVISOS.importante, tipo, grave)).toBe('tarjeta');
    const { titulo, texto } = traducirSuceso(suceso);
    expect(`${titulo} ${texto}`).not.toMatch(/juego\.|\{\w+\}|undefined/);
    expect(titulo).toContain('pide una reunión');
  });

  it('llega con una propuesta que se puede aceptar, y ocupa un día menos', () => {
    const partida = conMotivo();
    mes(partida);
    const solicitud = solicitudDe(partida)!;
    const personaje = personajeDe(partida, solicitud.con)!;
    const normales = diasDe(nueva(), personaje);
    expect(diasDe(partida, personaje)).toBe(normales - 1);
    // (Con día puesto, ya está atendido: no se molesta. Y sigue ocupando un día menos.)
    const fecha = sumarDias(partida.fecha, 9);
    expect(orden(partida, { tipo: 'convocar', con: solicitud.con, fecha })).toBe(true);
    expect(reuniones(partida).solicitud).toBeUndefined();
    expect(citaCon(partida, solicitud.con)!.dias).toBe(normales - 1);
    partida.fecha = fecha;
    expect(celebrarCita(partida, citaCon(partida, solicitud.con)!.id, BIEN)).not.toBeNull();
    const { mesa } = reuniones(partida);
    expect(mesa!.contra).toEqual(solicitud.propuesta);
    expect(mesa!.actitud).toBe(config.agenda.actitud);
    expect(mesa!.temas[0]!.asunto).toBe(solicitud.tema.asunto);
    expect(reuniones(partida).solicitud).toBeUndefined();
    expect(orden(partida, { tipo: 'aceptar' })).toBe(true);
    expect(reuniones(partida).promesas).toHaveLength(1);
    expect(reuniones(partida).acuerdos).toHaveLength(1);
  });

  it('si no se le atiende, se molesta; rechazarlo molesta menos', () => {
    const olvidada = conMotivo();
    mes(olvidada);
    const { con } = solicitudDe(olvidada)!;
    mes(olvidada, crearAzar(5));
    const sinAtender = recuerda(olvidada, con, 'sinAtender');
    expect(sinAtender).toBeLessThan(0);
    const rechazada = conMotivo();
    mes(rechazada);
    expect(orden(rechazada, { tipo: 'rechazar' })).toBe(true);
    expect(solicitudDe(rechazada)).toBeNull();
    const suya = recuerda(rechazada, con, 'rechazada');
    expect(suya).toBeLessThan(0);
    expect(suya).toBeGreaterThan(sinAtender);
  });

  it('el mismo no insiste cada mes', () => {
    const partida = conMotivo();
    const quienes: string[] = [];
    for (let i = 0; i < 6; i++) {
      mes(partida);
      const solicitud = solicitudDe(partida);
      if (solicitud) quienes.push(solicitud.con);
    }
    expect(new Set(quienes).size).toBe(quienes.length);
  });
});

describe('la pestaña «Agenda»', () => {
  const abrir = (partida: Partida) => {
    const opciones = {
      partida,
      decidir: (accion: AccionReunion) => {
        orden(partida, accion);
        refrescarResumenes();
      },
    };
    prepararReuniones(opciones);
    const { elemento } = vistaAgenda(opciones);
    document.body.append(elemento);
    return elemento;
  };
  const limpio = (elemento: HTMLElement): void =>
    expect(elemento.textContent).not.toMatch(/juego\.|\{\w+\}|undefined|NaN/);
  afterEach(() => {
    olvidarReunion();
    olvidarCitar();
    olvidarAgenda();
    document.body.replaceChildren();
  });
  const marcas = (raiz: ParentNode) => raiz.querySelectorAll('.calendario__marca').length;
  const dia = (raiz: ParentNode, fecha: string) =>
    raiz.querySelector<HTMLButtonElement>(`[data-fecha="${fecha}"]`)!;

  it('el calendario enseña semanas enteras', () => {
    expect(semanasDelMes('2010-02')).toHaveLength(4);
    const enero = semanasDelMes('2010-01');
    expect(enero[0]![0]).toBe('2009-12-28');
    expect(enero.at(-1)!.at(-1)).toBe('2010-01-31');
    expect(textoTramo('2010-01-14', 3)).toBe('Del 14 al 16 de enero de 2010');
    expect(textoTramo('2010-01-30', 3)).toBe('Del 30 de enero al 1 de febrero de 2010');
    expect(textoTramo('2010-01-30', 1)).toBe('30 de enero de 2010');
  });

  it('un día y un personaje: la cita queda en el calendario, y se puede cancelar', () => {
    const partida = nueva();
    const elemento = abrir(partida);
    limpio(elemento);
    expect(marcas(elemento)).toBe(0);
    dia(elemento, '2010-01-20').click();
    elemento.querySelector<HTMLButtonElement>('.agenda__convocar [data-que="reunirse"]')!.click();
    expect(citaCon(partida, 'sindicatos')!.desde).toBe('2010-01-20');
    expect(marcas(elemento)).toBe(3);
    expect(dia(elemento, '2010-01-21').getAttribute('aria-label')).toContain('sindicatos');
    // (La primera de las próximas fechas: las demás son del país.)
    expect(elemento.querySelector('.agenda__proximas li')!.textContent).toContain('sindicatos');
    limpio(elemento);
    elemento.querySelector<HTMLButtonElement>('[data-que="cancelar"]')!.click();
    expect(marcas(elemento)).toBe(0);
  });

  it('en la lista están los ministros y los líderes que pueden ese día', () => {
    const partida = nueva();
    const elemento = abrir(partida);
    const lista = () => elemento.querySelector<HTMLSelectElement>('.agenda__otros select')!;
    const valores = () => [...lista().querySelectorAll('option')].map((o) => o.value);
    expect(valores()).toContain(SANIDAD);
    expect(valores()).not.toContain(FRANCIA);
    dia(elemento, '2010-01-20').click();
    expect(valores()).toContain(FRANCIA);
    lista().value = FRANCIA;
    lista().dispatchEvent(new Event('change'));
    elemento.querySelector<HTMLButtonElement>('.agenda__otros [data-que="reunirse"]')!.click();
    expect(citaCon(partida, FRANCIA)!.desde).toBe('2010-01-20');
  });

  it('el botón «Reunirse» abre el calendario con el primer día disponible', () => {
    const partida = nueva();
    abrir(partida);
    document.body.append(botonReunirse(FRANCIA)!);
    const boton = () => document.body.querySelector<HTMLButtonElement>('body > button')!;
    boton().click();
    const ventana = document.querySelector<HTMLElement>('.citar')!;
    limpio(ventana);
    expect(ventana.textContent).toContain('antelación');
    expect(dia(ventana, '2010-01-03').getAttribute('aria-disabled')).toBe('true');
    dia(ventana, '2010-01-03').click();
    expect(dia(ventana, '2010-01-08').dataset.elegido).toBe('primero');
    dia(ventana, '2010-01-20').click();
    limpio(ventana);
    ventana.querySelector<HTMLButtonElement>('[data-que="fijar"]')!.click();
    expect(citaCon(partida, FRANCIA)!.desde).toBe('2010-01-20');
    // Y desde entonces, el botón dice cuándo es.
    expect(botonReunirse(FRANCIA)!.textContent).toBe('Cita: 20 de enero');
  });

  it('enseña quien pide hablar; al rechazar la petición, se quita', () => {
    const partida = conMotivo();
    mes(partida);
    const elemento = abrir(partida);
    expect(elemento.querySelector('.agenda__peticion')).not.toBeNull();
    limpio(elemento);
    elemento.querySelector<HTMLButtonElement>('[data-que="rechazar"]')!.click();
    expect(elemento.querySelector('.agenda__peticion')).toBeNull();
  });

  it('«Compromisos» enseña las promesas y los acuerdos', () => {
    const partida = conMotivo();
    mes(partida);
    orden(partida, { tipo: 'convocar', con: solicitudDe(partida)!.con });
    limpio(abrir(partida));
    expect(document.querySelector('.agenda__enMarcha')).not.toBeNull();
    orden(partida, { tipo: 'aceptar' });
    orden(partida, { tipo: 'terminar' });
    const { elemento } = vistaCompromisos(partida);
    expect(elemento.querySelectorAll('.agenda__lista')).toHaveLength(2);
    limpio(elemento);
  });

  it('el botón dice los días que ocupa y por qué no se puede', () => {
    const partida = nueva();
    abrir(partida);
    const boton = () => botonReunirse('sindicatos', { fecha: partida.fecha }) as HTMLButtonElement;
    expect(boton().textContent).toContain('3 días');
    expect(boton().disabled).toBe(false);
    verse(partida, 'sindicatos');
    expect(boton().disabled).toBe(true);
    expect(boton().title).toContain('ese mes');
    const lider = reunirseConSuLider(partida, 'FRA')!;
    limpio(lider);
    expect(lider.querySelector('button')!.textContent).toContain('5 días');
    expect(reunirseConSuLider(partida, 'ESP')).toBeNull();
  });
});
