// @vitest-environment happy-dom
/** La agenda de las reuniones: los días, quien pide hablar y lo prometido (tarea f34-t3). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { PaisConDatos } from '../src/sim/acontecimientos';
import {
  DIAS_AL_MES,
  diasDe,
  diasLibres,
  impedimentoReunion,
  quienTieneMotivo,
  solicitudDe,
} from '../src/sim/agenda-reuniones';
import { clasificar, MODELO_AVISOS, nivelDe } from '../src/sim/avisos';
import { crearAzar, type Azar } from '../src/sim/azar';
import config from '../src/sim/config/reuniones.json';
import { crearPartida, type Partida } from '../src/sim/partida';
import {
  DEL_PAIS,
  idDelLider,
  idDelMinistro,
  opinionDe,
  personajeDe,
  type IdPersonaje,
} from '../src/sim/personajes';
import { decidirReunion, sistemaReuniones, type AccionReunion } from '../src/sim/reuniones';
import { reunirseConSuLider, vistaAgenda } from '../src/ui/agenda-reuniones-vista';
import { traducirSuceso } from '../src/ui/alerta-economica';
import { botonReunirse, olvidarReunion, prepararReuniones } from '../src/ui/reunion-vista';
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

describe('los días de la agenda', () => {
  it('cada reunión ocupa los suyos, y un líder extranjero más', () => {
    const partida = nueva();
    const dias = (id: IdPersonaje): number => diasDe(partida, personajeDe(partida, id)!);
    expect(dias(idDelMinistro('sanidad'))).toBeLessThan(dias('sindicatos'));
    expect(dias('sindicatos')).toBeLessThan(dias(idDelLider('FRA')));
    expect(diasLibres(partida)).toBe(DIAS_AL_MES);
    expect(verse(partida, 'sindicatos')).toBe(true);
    expect(diasLibres(partida)).toBe(DIAS_AL_MES - dias('sindicatos'));
  });

  it('no se puede hablar con todos en un mes, ni dos veces con el mismo', () => {
    const partida = nueva();
    expect(verse(partida, 'sindicatos')).toBe(true);
    expect(impedimentoReunion(partida, personajeDe(partida, 'sindicatos')!)).toBe('yaVisto');
    expect(verse(partida, 'sindicatos')).toBe(false);
    const vistos = DEL_PAIS.filter((id) => id !== 'sindicatos' && verse(partida, id));
    expect(vistos.length).toBeLessThan(DEL_PAIS.length - 1);
    expect(impedimentoReunion(partida, personajeDe(partida, idDelLider('FRA'))!)).toBe('dias');
    // El mes que viene hay días otra vez.
    mes(partida, crearAzar(2));
    expect(diasLibres(partida)).toBe(DIAS_AL_MES);
    expect(verse(partida, 'sindicatos')).toBe(true);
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
    expect(orden(partida, { tipo: 'convocar', con: solicitud.con })).toBe(true);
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
    const recuerda = (partida: Partida, con: IdPersonaje, tipo: string): number =>
      reuniones(partida).recuerdos[con]?.find((r) => r.tipo === tipo)?.puntos ?? 0;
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
    document.body.replaceChildren();
  });

  it('enseña los días, quien pide hablar, las promesas y los acuerdos', () => {
    const partida = conMotivo();
    mes(partida);
    const elemento = abrir(partida);
    const usados = () => elemento.querySelectorAll('.agenda__tira [data-usado="true"]').length;
    expect(usados()).toBe(0);
    expect(elemento.querySelector('.agenda__peticion')).not.toBeNull();
    limpio(elemento);
    elemento.querySelector<HTMLButtonElement>('.agenda__peticion [data-que="reunirse"]')!.click();
    expect(usados()).toBeGreaterThan(0);
    expect(elemento.querySelector('.agenda__enMarcha')).not.toBeNull();
    limpio(elemento);
    orden(partida, { tipo: 'aceptar' });
    orden(partida, { tipo: 'terminar' });
    refrescarResumenes();
    expect(elemento.querySelectorAll('.agenda__lista')).toHaveLength(2);
    limpio(elemento);
  });

  it('rechazar una petición la quita', () => {
    const partida = conMotivo();
    mes(partida);
    const elemento = abrir(partida);
    elemento.querySelector<HTMLButtonElement>('[data-que="rechazar"]')!.click();
    expect(elemento.querySelector('.agenda__peticion')).toBeNull();
  });

  it('el botón dice los días que ocupa y por qué no se puede', () => {
    const partida = nueva();
    abrir(partida);
    const boton = () => botonReunirse('sindicatos') as HTMLButtonElement;
    expect(boton().textContent).toContain('3 días');
    expect(boton().disabled).toBe(false);
    verse(partida, 'sindicatos');
    expect(boton().disabled).toBe(true);
    expect(boton().title).toContain('este mes');
    const lider = reunirseConSuLider(partida, 'FRA')!;
    limpio(lider);
    expect(lider.querySelector('button')!.textContent).toContain('5 días');
    expect(reunirseConSuLider(partida, 'ESP')).toBeNull();
  });
});
