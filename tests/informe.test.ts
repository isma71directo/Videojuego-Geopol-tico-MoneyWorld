/** El informe del mes: los cierres, lo que cuenta y su pantalla (tarea f30-t3). */
// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { Acontecimiento } from '../src/sim/acontecimientos';
import type { AvisoAsesor } from '../src/sim/asesores';
import { crearAzar } from '../src/sim/azar';
import config from '../src/sim/config/informe.json';
import { sistemaEconomia } from '../src/sim/economia';
import { decidirGobierno, type AccionGobierno } from '../src/sim/gobierno';
import {
  cerrarMes,
  DATOS_INFORME,
  informeDe,
  mesesConInforme,
  sistemaInforme,
  SITUACIONES,
  type CierreMes,
} from '../src/sim/informe';
import { crearMotor } from '../src/sim/motor';
import { crearPartida, type EstadoPais, type Partida } from '../src/sim/partida';
import { sistemaPresupuesto } from '../src/sim/presupuesto';
import { escenaInforme } from '../src/av/escena-informe';
import { preferenciasAvisos } from '../src/ui/notificaciones';
import { ponerContexto } from '../src/ui/hechos-vista';
import {
  informeSinVer,
  mirarUltimoInforme,
  nombreDelMes,
  titularDelInforme,
  vistaInforme,
} from '../src/ui/informe-vista';
import { ponerPaises } from '../src/ui/nombres-gobierno';
import { refrescarResumenes } from '../src/ui/vista-refrescable';

const leer = (ruta: string) => JSON.parse(readFileSync(resolve(ruta), 'utf8'));
const { paises } = leer('public/data/paises-2010.json') as ConjuntoPaises;
const gobiernos = leer('public/data/gobiernos-2010.json').paises;
const original = crearPartida(
  { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 3 },
  paises,
  gobiernos,
);
/** Una copia en la que cambian los países que se tocan aquí. */
const nueva = (): Partida => ({
  ...original,
  agenda: [],
  paises: {
    ...original.paises,
    ESP: structuredClone(original.paises.ESP!),
    CHN: structuredClone(original.paises.CHN!),
  },
});
const de = (partida: Partida): EstadoPais => partida.paises.ESP!;
const cierre = (mes: string, resto: Partial<CierreMes> = {}): CierreMes => ({
  mes,
  popularidad: 45,
  crecimiento: 0.01,
  paro: 0.1,
  precios: 0.02,
  ingresos: 40e9,
  gastos: 45e9,
  tesoreria: 50e9,
  deuda: 900e9,
  ...resto,
});
const hecho = (id: string, tipo: string, resto: Partial<Acontecimiento> = {}): Acontecimiento => ({
  id,
  tipo: tipo as Acontecimiento['tipo'],
  pais: 'ESP',
  fecha: '2010-03-12',
  lugar: 0.5,
  intensidad: 1,
  fallecidos: 0,
  danos: 0,
  coste: 0,
  pib: 0,
  popularidad: 0,
  ...resto,
});
/** Una partida en abril de 2010, con los cierres de febrero y marzo. */
const enAbril = (marzo: Partial<CierreMes> = {}, historial: Acontecimiento[] = []): Partida => {
  const partida = nueva();
  partida.fecha = '2010-04-01';
  de(partida).cierres = [cierre('2010-02'), cierre('2010-03', marzo)];
  de(partida).historial = historial;
  return partida;
};

describe('los cierres', () => {
  it('se apunta uno cada mes, solo del país del jugador, y no cambia nada más', () => {
    const partida = nueva();
    const antes = JSON.stringify({ ...de(partida), cierres: undefined });
    sistemaInforme([{ ritmo: 'mensual', fecha: '2010-02-01' }], partida, crearAzar(1));
    expect(de(partida).cierres!.map(({ mes }) => mes)).toEqual(['2010-01']);
    expect(partida.paises.CHN!.cierres).toBeUndefined();
    expect(JSON.stringify({ ...de(partida), cierres: undefined })).toBe(antes);
    // Dos veces el mismo mes, uno solo; y se guardan los últimos.
    cerrarMes(partida, '2010-02-01');
    expect(de(partida).cierres).toHaveLength(1);
    for (let i = 2; i < 40; i++) {
      cerrarMes(
        partida,
        `${2010 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-01`,
      );
    }
    expect(de(partida).cierres).toHaveLength(config.meses);
  });

  it('en el motor, el primer mes ya tiene con qué compararse', () => {
    const partida = nueva();
    const motor = crearMotor({ sistemas: [sistemaEconomia, sistemaPresupuesto, sistemaInforme] });
    motor.atender({ tipo: 'empezar', partida });
    motor.atender({ tipo: 'velocidad', velocidad: 3 });
    let copia: Partida | null = null;
    for (let i = 0; i < 400 && !copia; i++) {
      for (const m of motor.avanzar(400)) if (m.tipo === 'partida') copia = m.partida;
    }
    expect(mesesConInforme(copia!)).toEqual(['2010-01']);
    const informe = informeDe(copia!, '2010-01')!;
    expect(informe.anterior!.mes).toBe('2009-12');
    expect(informe.haceUnAno).toBeNull();
  });
});

describe('lo que cuenta', () => {
  it('el cambio de popularidad se reparte entre lo ocurrido, lo decidido y lo demás', () => {
    const partida = enAbril({ popularidad: 47 }, [
      hecho('h1', 'huelga', { popularidad: -1.5 }),
      hecho('h2', 'becas', { popularidad: 2 }),
      hecho('h3', 'huelga', { popularidad: -9, fecha: '2010-02-20' }),
    ]);
    const { popularidad, hechos } = informeDe(partida, '2010-03')!;
    expect(hechos.map(({ id }) => id)).toEqual(['h2', 'h1']);
    expect(popularidad).toEqual({
      sucesos: -1.5,
      decisiones: 2,
      deuda: 0,
      servicios: 0,
      resto: 1.5,
    });
  });

  it('el titular lo da lo más importante del mes', () => {
    const clave = (marzo: Partial<CierreMes>, historial: Acontecimiento[] = []) =>
      informeDe(enAbril(marzo, historial), '2010-03')!.titular.clave;
    const terremoto = hecho('h1', 'terremoto', { intensidad: 4 });
    expect(clave({ popularidad: 30, crecimiento: -0.01 }, [terremoto])).toBe('suceso');
    expect(clave({ popularidad: 30, crecimiento: -0.01 })).toBe('recesion');
    expect(clave({ popularidad: 30 })).toBe('popularidadBaja');
    expect(clave({ popularidad: 48 })).toBe('popularidadSube');
    expect(clave({ paro: 0.11 })).toBe('paroSube');
    expect(clave({}, [hecho('h1', 'cosecha', { intensidad: 3 })])).toBe('oportunidad');
    expect(clave({}, [hecho('h1', 'huelga', { intensidad: 1 })])).toBe('tranquilo');
  });

  it('la situación empeora con lo que va mal', () => {
    const situacion = (marzo: Partial<CierreMes>, historial: Acontecimiento[] = []) =>
      informeDe(enAbril(marzo, historial), '2010-03')!.situacion;
    // (España empieza 2010 con mucho paro: aquí se mira un país que no va muy mal.)
    const orden = [
      situacion({ popularidad: 60, crecimiento: 0.03 }),
      situacion({}),
      situacion({ popularidad: 30, crecimiento: -0.01 }),
      situacion({ popularidad: 15, crecimiento: -0.04 }, [
        hecho('h1', 'terremoto', { intensidad: 5 }),
      ]),
    ];
    expect(orden).toEqual(['buena', 'estable', 'dificil', 'critica']);
  });
});

describe('en pantalla', () => {
  beforeEach(() => {
    localStorage.clear();
    document.body.replaceChildren();
    mirarUltimoInforme();
    ponerContexto({ nombreDe: (id) => paises[id]?.nombre ?? id, ciudades: () => [] });
    ponerPaises(() => ({ region: 'Europa', regimen: null }));
  });
  const abrir = (partida: Partida) => {
    const decidir = vi.fn((accion: AccionGobierno) => {
      decidirGobierno(partida, accion, crearAzar(5));
      refrescarResumenes();
    });
    const alVer = vi.fn();
    const alAbrir = vi.fn();
    const { elemento } = vistaInforme({ partida, decidir, abrir: alAbrir, alVer });
    document.body.replaceChildren(elemento);
    return { elemento, decidir, alVer, alAbrir };
  };

  it('dice las cifras con su cambio y lo que ha pasado, dentro y fuera', () => {
    const partida = enAbril({ popularidad: 42, paro: 0.095 }, [hecho('h1', 'huelga')]);
    partida.paises.CHN!.historial = [
      hecho('h2', 'terremoto', { pais: 'CHN', intensidad: 5 }),
      hecho('h3', 'terremoto', { pais: 'CHN', intensidad: 5, fecha: '2010-02-03' }),
    ];
    expect(informeSinVer(partida)).toBe(true);
    const { elemento, alVer, alAbrir } = abrir(partida);
    expect(alVer).toHaveBeenCalledOnce();
    expect(informeSinVer(partida)).toBe(false);
    expect(elemento.querySelectorAll('.informe__dato')).toHaveLength(DATOS_INFORME.length);
    const cambio = (id: string) =>
      elemento.querySelector<HTMLElement>(`[data-dato="${id}"] .informe__cambio`)!;
    expect(cambio('popularidad').textContent).toBe('−3 puntos');
    expect(cambio('popularidad').dataset.tono).toBe('mal');
    expect(cambio('paro').dataset.tono).toBe('bien');
    expect(cambio('deuda').textContent).toBe('Sin cambios');
    expect(elemento.textContent).not.toMatch(/juego\.|\{|undefined|NaN/);
    const hechos = [...elemento.querySelectorAll<HTMLButtonElement>('[data-hecho]')];
    expect(hechos.map((x) => x.dataset.hecho)).toEqual(['h1', 'h2']);
    hechos[1]!.click();
    expect(alAbrir).toHaveBeenCalledWith(expect.objectContaining({ id: 'h2' }));
  });

  it('se aplica la propuesta de un asesor sin salir del informe (prueba del GDD)', () => {
    const partida = enAbril();
    const aviso: AvisoAsesor = {
      id: 'a1',
      area: 'economia',
      problema: 'paro',
      valor: 0.2,
      grave: true,
      fecha: '2010-04-01',
      caduca: '2010-09-01',
      soluciones: [{ tipo: 'gasto', ministerio: 'trabajo' }],
    };
    de(partida).gabinete!.asesores!.avisos = [aviso];
    const { elemento, decidir } = abrir(partida);
    elemento.querySelector<HTMLButtonElement>('[data-foco="si-a1"]')!.click();
    expect(decidir).toHaveBeenCalledWith({ tipo: 'aplicarAviso', aviso: 'a1', solucion: 0 });
    expect(elemento.querySelector('[data-aviso]')).toBeNull();
  });

  it('la ilustración es la de su país y cambia con la situación', () => {
    const perfil = (escena: SVGSVGElement) =>
      escena.querySelector('.escena-informe__lejos')!.getAttribute('d');
    const [buena, critica] = [escenaInforme('ESP', 'buena'), escenaInforme('ESP', 'critica')];
    expect(perfil(critica)).toBe(perfil(buena));
    expect(perfil(escenaInforme('USA', 'buena'))).not.toBe(perfil(buena));
    expect(buena.querySelector('image')!.getAttribute('href')).toContain('ESP');
    expect(buena.querySelector('.escena-informe__sol')).not.toBeNull();
    expect(critica.querySelectorAll('.escena-informe__humo').length).toBeGreaterThan(0);
    for (const escena of SITUACIONES.map((x) => escenaInforme('BRA', x))) {
      expect(escena.outerHTML).not.toMatch(/NaN|undefined/);
    }
    // En el informe, y sin empezar de nuevo cada vez que se repinta.
    const { elemento } = abrir(enAbril());
    const escena = elemento.querySelector('.informe__portada .escena-informe')!;
    refrescarResumenes();
    expect(elemento.querySelector('.informe__portada .escena-informe')).toBe(escena);
  });

  it('se puede volver a los meses anteriores, sin lo que ya no se puede decidir', () => {
    const partida = enAbril({ popularidad: 48 });
    const { elemento } = abrir(partida);
    const boton = (clave: string) =>
      elemento.querySelector<HTMLButtonElement>(`[data-foco="ir-${clave}"]`)!;
    expect(elemento.textContent).toContain(nombreDelMes('2010-03'));
    expect(elemento.textContent).toContain('Lo que proponen los asesores');
    expect(boton('siguiente').disabled).toBe(true);
    boton('anterior').click();
    expect(elemento.textContent).toContain('febrero de 2010');
    expect(elemento.textContent).not.toContain('Lo que proponen los asesores');
    expect(boton('anterior').disabled).toBe(true);
    boton('siguiente').click();
    expect(elemento.textContent).toContain('marzo de 2010');
  });

  it('se puede pedir que se abra solo cada mes', () => {
    const { elemento } = abrir(enAbril());
    const casilla = elemento.querySelector<HTMLInputElement>('[data-foco="abrir-solo"]')!;
    expect(casilla.checked).toBe(false);
    casilla.click();
    expect(preferenciasAvisos().informe.leves).toBe('para');
  });

  it('todos los titulares están escritos, y sin informe se explica', () => {
    const partida = enAbril();
    const informe = informeDe(partida, '2010-03')!;
    for (const clave of ['popularidadSube', 'popularidadBaja', 'paroSube', 'paroBaja'] as const) {
      expect(titularDelInforme({ ...informe, titular: { clave, valor: 0.1 } })).not.toMatch(
        /juego\.|\{/,
      );
    }
    for (const situacion of ['buena', 'estable', 'dificil', 'critica'] as const) {
      const titular = { clave: 'tranquilo' } as const;
      expect(titularDelInforme({ ...informe, situacion, titular })).not.toContain('juego.');
    }
    de(partida).cierres = [];
    expect(abrir(partida).elemento.textContent).toContain('El primer informe llegará');
  });
});
