/** Qué se hace con cada aviso, y el centro de notificaciones (tarea f30-t2). */
// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { Acontecimiento } from '../src/sim/acontecimientos';
import type { AvisoAsesor } from '../src/sim/asesores';
import {
  clasificar,
  completarPreferencias,
  guardarAviso,
  MODELO_AVISOS,
  modeloDe,
  MODELOS_AVISOS,
  NIVELES_AVISO,
  nivelDe,
  sinLeer,
  TIPOS_AVISO,
  tipoDelHecho,
  type AvisoGuardado,
  type PreferenciasAvisos,
} from '../src/sim/avisos';
import config from '../src/sim/config/avisos.json';
import { archivoDe, aTexto, deTexto } from '../src/sim/guardado';
import { crearMotor } from '../src/sim/motor';
import { crearPartida, type Partida } from '../src/sim/partida';
import type { Suceso } from '../src/sim/sucesos';
import { alCambiarAjuste, guardarAjuste } from '../src/ui/ajustes';
import { crearBarraPartida } from '../src/ui/barra-partida';
import {
  configuracionAvisos,
  preferenciasAvisos,
  vistaNotificaciones,
} from '../src/ui/notificaciones';

const leer = (ruta: string) => JSON.parse(readFileSync(resolve(ruta), 'utf8'));
const { paises } = leer('public/data/paises-2010.json') as ConjuntoPaises;
const original = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 3 },
  paises,
);
const nueva = (): Partida => ({ ...original, agenda: [], avisos: [] });
const hecho = (tipo: string, resto: Partial<Acontecimiento> = {}): Acontecimiento =>
  ({ id: 'h1', tipo, pais: 'ESP', fecha: '2010-02-01', intensidad: 3, ...resto }) as Acontecimiento;
const suceso = (resto: Partial<Suceso>): Suceso => ({
  id: 's1',
  titulo: '',
  texto: '',
  fecha: '2010-01-01',
  hora: 3,
  importante: false,
  origen: 'evento',
  ...resto,
});
const aviso = (id: string, resto: Partial<AvisoGuardado> = {}): AvisoGuardado => ({
  id,
  tipo: 'economia',
  grave: false,
  fecha: '2010-02-01',
  titulo: `Título ${id}`,
  texto: 'Texto',
  ...resto,
});

describe('qué se hace con cada uno', () => {
  it('cada cosa que pasa es de un tipo', () => {
    const tipo = (cual: string, resto?: Partial<Acontecimiento>) =>
      tipoDelHecho(hecho(cual, resto), 'ESP');
    expect(tipo('terremoto')).toBe('catastrofes');
    expect(tipo('apagon')).toBe('catastrofes');
    expect(tipo('huelga')).toBe('protestas');
    expect(tipo('cosecha')).toBe('oportunidades');
    expect(tipo('crisisBancaria')).toBe('bancos');
    expect(tipo('crisisMoneda')).toBe('moneda');
    expect(tipo('cierreEmpresas')).toBe('economia');
    expect(tipo('propuesta', { ley: 'becas' })).toBe('ministros');
    expect(tipo('becas')).toBe('parlamento');
    expect(tipo('terremoto', { pais: 'CHL' })).toBe('paises');
    expect(clasificar(suceso({ alerta: { tipo: 'paro', valor: 0.2 } }), 'ESP').tipo).toBe(
      'economia',
    );
    const asesor = { grave: true } as AvisoAsesor;
    expect(clasificar(suceso({ asesor }), 'ESP')).toEqual({ tipo: 'asesores', grave: true });
    expect(clasificar(suceso({ importante: true }), 'ESP').tipo).toBeNull();
  });

  it('los tres modelos están completos, y cada uno avisa menos que el anterior', () => {
    const cuanto = (p: PreferenciasAvisos): number =>
      TIPOS_AVISO.flatMap((tipo) => [p[tipo].graves ?? p[tipo].leves, p[tipo].leves])
        .map((nivel) => NIVELES_AVISO.length - NIVELES_AVISO.indexOf(nivel))
        .reduce((a, b) => a + b, 0);
    const [todo, importante, minimo] = MODELOS_AVISOS.map((id) => cuanto(MODELO_AVISOS[id]));
    expect(todo!).toBeGreaterThan(importante!);
    expect(importante!).toBeGreaterThan(minimo!);
    for (const id of MODELOS_AVISOS) expect(modeloDe(MODELO_AVISOS[id])).toBe(id);
  });

  it('unas preferencias incompletas o mal escritas se completan con «lo importante»', () => {
    expect(completarPreferencias(undefined)).toEqual(MODELO_AVISOS.importante);
    const mias = completarPreferencias({
      protestas: { graves: 'nada', leves: 'otra cosa' },
      paises: { graves: 'para', leves: 'guarda' },
    });
    expect(mias.protestas).toEqual({ graves: 'nada', leves: 'tarjeta' });
    expect(mias.paises).toEqual({ leves: 'guarda' });
    expect(modeloDe(mias)).toBeNull();
    expect(nivelDe(mias, 'paises', true)).toBe('guarda');
  });
});

describe('el motor', () => {
  /** ¿Se para con un suceso, con estas preferencias? */
  const separa = (
    s: Partial<Suceso>,
    avisos?: PreferenciasAvisos,
    pausaAutomatica = true,
  ): boolean => {
    const partida = nueva();
    partida.agenda = [suceso(s)];
    const motor = crearMotor();
    motor.atender({ tipo: 'empezar', partida, pausaAutomatica });
    if (avisos) motor.atender({ tipo: 'ajustes', pausaAutomatica, avisos });
    motor.atender({ tipo: 'velocidad', velocidad: 3 });
    for (let i = 0; i < 50; i++) {
      const mensaje = motor.avanzar(200).find((m) => m.tipo === 'suceso');
      if (mensaje?.tipo === 'suceso') {
        expect(motor.velocidad === 0).toBe(mensaje.pausado);
        return mensaje.pausado;
      }
    }
    throw new Error('No ha llegado');
  };

  it('para con lo grave, salvo que se haya elegido otra cosa', () => {
    const grave = { importante: true, hecho: hecho('huelga') };
    expect(separa(grave)).toBe(true);
    expect(separa(grave, MODELO_AVISOS.minimo)).toBe(false);
    expect(separa(grave, MODELO_AVISOS.todo, false)).toBe(false);
    const leve = { hecho: hecho('huelga', { intensidad: 1 }) };
    expect(separa(leve)).toBe(false);
    const todas = { ...MODELO_AVISOS.todo, protestas: { graves: 'para', leves: 'para' } } as const;
    expect(separa(leve, todas)).toBe(true);
  });

  it('una decisión para siempre', () => {
    const nada = completarPreferencias({ economia: { graves: 'nada', leves: 'nada' } });
    const decide = {
      importante: true,
      alerta: { tipo: 'crisisDeuda', valor: 900 } as const,
      decision: { clave: 'x', opciones: ['a', 'b'] },
    };
    expect(separa(decide, nada, false)).toBe(true);
  });
});

describe('el centro de notificaciones', () => {
  beforeEach(() => {
    localStorage.clear();
    document.body.replaceChildren();
  });

  it('guarda los últimos y no repite el mismo', () => {
    let avisos: AvisoGuardado[] | undefined;
    for (let i = 0; i < config.maximo + 5; i++) avisos = guardarAviso(avisos, aviso(`a${i}`));
    expect(avisos).toHaveLength(config.maximo);
    expect(avisos!.at(-1)!.id).toBe(`a${config.maximo + 4}`);
    avisos = guardarAviso(avisos, aviso('a9', { titulo: 'Otro' }));
    expect(avisos.filter(({ id }) => id === 'a9')).toHaveLength(1);
    expect(sinLeer(avisos)).toBe(config.maximo);
  });

  it('va con la partida guardada', () => {
    const partida = { ...nueva(), avisos: [aviso('a1', { leido: true }), aviso('a2')] };
    const texto = aTexto(archivoDe(partida, '0.31.0', new Date()));
    expect(deTexto(texto).partida.avisos).toEqual(partida.avisos);
  });

  it('lo último sale primero, se filtra por tipo y, al verlo, queda leído', () => {
    const partida = nueva();
    partida.avisos = [
      aviso('a1', { leido: true }),
      aviso('a2', { tipo: 'ministros', ir: 'consejo/orden' }),
    ];
    const abrir = vi.fn();
    const alLeer = vi.fn();
    const { elemento } = vistaNotificaciones({
      partida,
      abrir,
      alLeer,
      sePuedeAbrir: ({ ir }) => Boolean(ir),
    });
    document.body.append(elemento);
    const filas = () => [...elemento.querySelectorAll<HTMLElement>('.notificacion')];
    expect(filas().map((x) => x.dataset.aviso)).toEqual(['a2', 'a1']);
    expect(filas()[0]!.textContent).toContain('Nueva');
    expect(filas()[1]!.textContent).not.toContain('Nueva');
    expect(sinLeer(partida.avisos)).toBe(0);
    expect(alLeer).toHaveBeenCalledOnce();
    filas()[0]!.click();
    expect(abrir).toHaveBeenCalledWith(expect.objectContaining({ id: 'a2' }));
    expect(filas()[1]!.tagName).toBe('DIV');
    elemento.querySelector<HTMLButtonElement>('[data-foco="filtro-economia"]')!.click();
    expect(filas().map((x) => x.dataset.aviso)).toEqual(['a1']);
  });

  it('se elige un modelo o qué hacer con cada tipo, y la partida se entera', () => {
    const cambios = vi.fn();
    const dejar = alCambiarAjuste(cambios);
    const elemento = configuracionAvisos();
    document.body.append(elemento);
    const pulsado = () =>
      elemento.querySelector<HTMLElement>('[data-modelo][aria-pressed="true"]')?.dataset.modelo;
    expect(pulsado()).toBe('importante');
    elemento.querySelector<HTMLButtonElement>('[data-modelo="minimo"]')!.click();
    expect(pulsado()).toBe('minimo');
    expect(preferenciasAvisos()).toEqual(MODELO_AVISOS.minimo);
    const lista = elemento.querySelector<HTMLSelectElement>('[data-foco="protestas-graves"]')!;
    expect(lista.value).toBe('tarjeta');
    lista.value = 'nada';
    lista.dispatchEvent(new Event('change'));
    expect(preferenciasAvisos().protestas.graves).toBe('nada');
    expect(pulsado()).toBeUndefined();
    expect(elemento.textContent).toContain('Configuración personalizada');
    expect(cambios).toHaveBeenCalledTimes(2);
    dejar();
    guardarAjuste('pausaSucesos', false);
    expect(elemento.textContent).toContain('está desactivada en Ajustes');
  });

  it('la campana dice cuántos quedan sin leer', () => {
    const partida = { ...nueva(), avisos: [aviso('a1'), aviso('a2')] };
    const alAbrirAvisos = vi.fn();
    const barra = crearBarraPartida({ partida, alIrAlPais: () => {}, alAbrirAvisos });
    const campana = barra.elemento.querySelector<HTMLButtonElement>('.partida-barra__campana')!;
    expect(campana.textContent!.trim()).toBe('2');
    expect(campana.title).toContain('2 sin leer');
    campana.click();
    expect(alAbrirAvisos).toHaveBeenCalledOnce();
    barra.ponerAvisos(0);
    expect(campana.querySelector<HTMLElement>('.partida-barra__cuenta')!.hidden).toBe(true);
    barra.destruir();
  });
});
