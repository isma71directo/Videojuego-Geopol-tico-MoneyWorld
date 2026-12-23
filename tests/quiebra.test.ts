// @vitest-environment happy-dom
/** La quiebra por fases: medidas, caída del Gobierno y fin de la partida (tarea f31-t2). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { dolares } from '../src/compartido/formato';
import { EFECTOS } from '../src/av/sonido';
import { escenaQuiebra, MOMENTOS_QUIEBRA } from '../src/av/escena-quiebra';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { PaisConDatos } from '../src/sim/acontecimientos';
import { crearAzar } from '../src/sim/azar';
import config from '../src/sim/config/quiebra.json';
import { empezarSalida, gestionarCrisis, sistemaMercado } from '../src/sim/deuda';
import { crearMotor, type MensajeMotor } from '../src/sim/motor';
import { crearPartida, type Partida } from '../src/sim/partida';
import { MINISTERIOS, PARTIDAS, saldo, totalGastos } from '../src/sim/presupuesto';
import {
  atrasosEnMeses,
  avanzarQuiebra,
  faltaAlMes,
  FASES_QUIEBRA,
  medidaRecomendada,
  MEDIDAS_DE_FASE,
  MEDIDAS_QUIEBRA,
  preverMedida,
  rumboDe,
  sistemaQuiebra,
  tomarMedida,
} from '../src/sim/quiebra';
import { estaAbierta, opcionesDe, responder } from '../src/sim/respuestas';
import { cerrarFin, finAbierto, mostrarFin, tiempoEnElGobierno } from '../src/ui/fin-partida';
import { apartadoQuiebra, avisoDeLaQuiebra } from '../src/ui/quiebra-vista';
import { SONIDO_TIPO } from '../src/ui/hechos-vista';
import { abrirRespuesta, contenidoRespuesta, prepararRespuestas } from '../src/ui/respuesta-vista';

const paises = JSON.parse(
  readFileSync(resolve('public/data/paises-2010.json'), 'utf8'),
) as ConjuntoPaises;
const azar = crearAzar(5);
const siempre = { ...azar, probabilidad: () => true };
const nunca = { ...azar, probabilidad: () => false };

/** Una partida con un país que acaba de dejar de pagar su deuda. */
function enImpago(
  id = 'ESP',
  opciones: { jugador?: string; finPorQuiebra?: boolean } = {},
): { partida: Partida; pais: PaisConDatos } {
  const partida = crearPartida(
    {
      paisId: opciones.jugador ?? id,
      dificultad: 'normal',
      eventosHistoricos: true,
      semilla: 3,
      finPorQuiebra: opciones.finPorQuiebra,
    },
    paises.paises,
  );
  const pais = partida.paises[id] as PaisConDatos;
  empezarSalida('impago', pais.mercado!, pais.economia, pais.presupuesto);
  return { partida, pais };
}
const mes = (partida: Partida, id = 'ESP', n = 1): void => {
  for (let i = 0; i < n && !partida.fin; i++) avanzarQuiebra(partida, id, azar);
};
const tipos = (pais: PaisConDatos): string[] => (pais.historial ?? []).map((h) => h.tipo);

let partida: Partida;
let pais: PaisConDatos;
beforeEach(() => {
  ({ partida, pais } = enImpago());
});

describe('las fases', () => {
  it('empieza al no tener quien preste ni dinero para pagarlo todo', () => {
    mes(partida);
    const quiebra = pais.mercado!.quiebra!;
    expect(quiebra.fase).toBe(1);
    expect(quiebra.atrasos).toBeCloseTo(-saldo(pais.presupuesto) / 12, 0);
    expect(tipos(pais)).toEqual(['impagoProveedores']);
    // Se le pregunta qué hacer, y la partida se para.
    expect(partida.agenda.at(-1)).toMatchObject({ importante: true, origen: 'evento' });
  });

  it('no empieza con un rescate del FMI, ni si se recauda lo que se gasta', () => {
    pais.mercado!.programa = { tipo: 'fmi', meses: 36 };
    mes(partida);
    expect(pais.mercado!.quiebra).toBeUndefined();
    const otra = enImpago('ARG');
    mes(otra.partida, 'ARG');
    expect(saldo(otra.pais.presupuesto)).toBeGreaterThan(0);
    expect(otra.pais.mercado!.quiebra).toBeUndefined();
  });

  it('sin hacer nada: proveedores, sueldos, disturbios y cae el Gobierno', () => {
    const popularidad = pais.popularidad;
    mes(partida, 'ESP', 36);
    expect(tipos(pais)).toEqual([...FASES_QUIEBRA, 'caidaGobierno']);
    expect(pais.popularidad).toBeLessThan(popularidad - 15);
    expect(partida.fin).toMatchObject({ motivo: 'quiebra', fecha: partida.fecha });
    // Acabada, ya no pasa nada más.
    const antes = JSON.stringify(pais);
    sistemaQuiebra([{ ritmo: 'mensual', fecha: partida.fecha }], partida, azar);
    expect(JSON.stringify(pais)).toBe(antes);
  });

  it('cada fase es peor que la anterior', () => {
    const { popularidad, produccion, servicios } = config.desgaste;
    for (const cosa of [popularidad, produccion, servicios]) {
      expect(cosa[1]).toBeGreaterThan(cosa[0]!);
      expect(cosa[2]).toBeGreaterThan(cosa[1]!);
    }
    mes(partida, 'ESP', 6);
    const { calidad } = pais.presupuesto.servicios!;
    const otra = enImpago().pais.presupuesto.servicios!.calidad;
    expect(calidad.sanidad).toBeLessThan(otra.sanidad);
  });

  it('dice bien cuándo pasará cada cosa', () => {
    mes(partida, 'ESP', 2);
    const { quiebra } = pais.mercado!;
    const rumbo = rumboDe(
      quiebra!,
      faltaAlMes(pais.presupuesto),
      totalGastos(pais.presupuesto) / 12,
    );
    mes(partida, 'ESP', rumbo.siguiente! - 1);
    expect(pais.mercado!.quiebra!.fase).toBe(1);
    mes(partida);
    expect(pais.mercado!.quiebra!.fase).toBe(2);
    mes(partida, 'ESP', rumbo.caida! - rumbo.siguiente! - 1);
    expect(partida.fin).toBeUndefined();
    mes(partida);
    expect(partida.fin).toBeDefined();
  });

  it('si cuadran las cuentas, se paga lo que se debe, se sale y vuelve parte de la popularidad', () => {
    mes(partida, 'ESP', 5);
    const { perdida } = pais.mercado!.quiebra!;
    expect(perdida).toBeGreaterThan(0);
    for (const m of MINISTERIOS) {
      for (const p of PARTIDAS) pais.presupuesto.ministerios[m][p] *= 0.6;
    }
    expect(saldo(pais.presupuesto)).toBeGreaterThan(0);
    const deuda = pais.presupuesto.deuda;
    pais.tesoreria = 1e12;
    mes(partida, 'ESP', 24);
    expect(pais.mercado!.quiebra).toBeUndefined();
    expect(pais.presupuesto.deuda).toBeLessThan(deuda);
    expect(pais.enCurso!.some((e) => e.de === 'quiebra' && e.popularidad > 0)).toBe(true);
  });
});

describe('si cae el Gobierno y la partida sigue', () => {
  it('llega otro, que recorta, debe la mitad y tarda en poder caer', () => {
    const otra = enImpago('ESP', { finPorQuiebra: false });
    while (!tipos(otra.pais).includes('caidaGobierno')) mes(otra.partida);
    expect(otra.partida.fin).toBeUndefined();
    expect(otra.pais.mercado!.quiebra).toMatchObject({ fase: 1, aguante: 0 });
    expect(otra.pais.popularidad).toBeGreaterThanOrEqual(config.nuevoGobierno.popularidad);
    mes(otra.partida, 'ESP', config.nuevoGobierno.protegido - 2);
    expect(tipos(otra.pais).filter((x) => x === 'caidaGobierno')).toHaveLength(1);
  });

  it('un Gobierno de la IA también cae, sin acabar la partida', () => {
    const otra = enImpago('ESP', { jugador: 'CHE' });
    for (let i = 0; i < 60; i++) {
      // (Como si nunca eligiera nada útil.)
      avanzarQuiebra(otra.partida, 'ESP', { ...azar, siguiente: () => 0.9999 } as typeof azar);
    }
    expect(tipos(otra.pais)).toContain('caidaGobierno');
    expect(otra.partida.fin).toBeUndefined();
    // Y lo que elige queda decidido.
    expect(
      otra.pais.historial!.filter((h) => FASES_QUIEBRA.includes(h.tipo as never)).some(estaAbierta),
    ).toBe(false);
  });
});

describe('las medidas', () => {
  const tomar = (medida: Parameters<typeof tomarMedida>[2], suerte = nunca) =>
    tomarMedida(partida, 'ESP', medida, suerte as typeof azar);
  beforeEach(() => mes(partida, 'ESP', 3));

  it('en cada fase se puede elegir, y la tercera opción es no hacer nada', () => {
    for (const tipo of FASES_QUIEBRA) {
      const opciones = opcionesDe({ tipo });
      expect(opciones).toEqual(MEDIDAS_DE_FASE[tipo]);
      expect(opciones[2]).toBe('esperar');
    }
  });

  it('recortar y subir impuestos: mejora el saldo y baja la popularidad', () => {
    for (const medida of ['recortes', 'impuestosUrgentes', 'mediaPaga'] as const) {
      const previsto = preverMedida(partida, 'ESP', medida)!;
      const antes = { saldo: saldo(pais.presupuesto), popularidad: pais.popularidad };
      expect(tomar(medida)).toEqual({ bien: true });
      expect(saldo(pais.presupuesto) - antes.saldo).toBeCloseTo(
        previsto.ahorro + previsto.recauda,
        -3,
      );
      expect(previsto.ahorro + previsto.recauda).toBeGreaterThan(1e10);
      expect(pais.popularidad).toBeLessThan(antes.popularidad);
      // Hay que esperar para repetirla.
      expect(preverMedida(partida, 'ESP', medida)).toBeNull();
      expect(tomar(medida)).toBeNull();
    }
    expect(tipos(pais).filter((x) => x === 'medidaQuiebra')).toHaveLength(3);
  });

  it('vender y pactar una quita: se debe menos, y tienen su precio', () => {
    const antes = {
      atrasos: pais.mercado!.quiebra!.atrasos,
      deuda: pais.presupuesto.deuda,
      energia: pais.presupuesto.servicios!.calidad.energia,
      pib: pais.economia.pib,
      tesoreria: pais.tesoreria,
    };
    tomar('quita');
    expect(pais.mercado!.quiebra!.atrasos).toBeCloseTo(antes.atrasos / 2, 0);
    expect(pais.presupuesto.deuda).toBeCloseTo(antes.deuda - antes.atrasos / 2, -3);
    expect(pais.economia.pib).toBeLessThan(antes.pib);
    tomar('vender');
    expect(pais.mercado!.quiebra!.atrasos).toBeLessThan(antes.atrasos / 4);
    expect(pais.presupuesto.servicios!.calidad.energia).toBeLessThan(antes.energia);
    // (Lo que entra se va en pagar: la tesorería no cambia.)
    expect(pais.tesoreria).toBeCloseTo(antes.tesoreria, -3);
  });

  it('crear dinero solo si el banco central es del país y obedece al Gobierno', () => {
    expect(preverMedida(partida, 'ESP', 'imprimir')).toBeNull();
    const japon = enImpago('JPN');
    mes(japon.partida, 'JPN', 2);
    const banco = japon.partida.bancos!.JPN!;
    banco.independiente = true;
    expect(preverMedida(japon.partida, 'JPN', 'imprimir')).toBeNull();
    banco.independiente = false;
    const antes = japon.pais.mercado!.quiebra!.atrasos;
    const precios = japon.pais.economia.inflacionEsperada;
    expect(tomarMedida(japon.partida, 'JPN', 'imprimir', nunca as typeof azar)).toBeTruthy();
    expect(japon.pais.mercado!.quiebra!.atrasos).toBeLessThan(antes);
    expect(japon.pais.economia.inflacionEsperada).toBeGreaterThan(precios);
  });

  it('el rescate del FMI acaba con la quiebra, y se vuelven a pagar intereses', () => {
    expect(pais.presupuesto.tipoInteres).toBe(0);
    tomar('rescate');
    expect(pais.mercado!.quiebra).toBeUndefined();
    expect(pais.mercado!.programa?.tipo).toBe('fmi');
    expect(pais.presupuesto.tipoInteres).toBeGreaterThan(0.01);
  });

  it('el pacto y la policía, solo con disturbios; pueden fallar', () => {
    expect(preverMedida(partida, 'ESP', 'pacto')).toBeNull();
    while (pais.mercado!.quiebra!.fase < 3) mes(partida);
    const quiebra = pais.mercado!.quiebra!;
    const gasto = totalGastos(pais.presupuesto);
    expect(tomar('pacto', siempre)).toEqual({ bien: false });
    expect(totalGastos(pais.presupuesto)).toBe(gasto);
    expect(quiebra.tregua).toBe(0);
    expect(tomar('policia', nunca)).toEqual({ bien: true });
    expect(quiebra.tregua).toBe(config.medidas.policia.tregua);
    const { aguante } = quiebra;
    mes(partida, 'ESP', 2);
    expect(quiebra.aguante).toBe(aguante);
    // Con más popularidad, el pacto falla menos.
    quiebra.hechas = {};
    pais.popularidad = 60;
    const popular = preverMedida(partida, 'ESP', 'pacto')!.riesgo;
    pais.popularidad = 10;
    expect(preverMedida(partida, 'ESP', 'pacto')!.riesgo).toBeGreaterThan(popular);
  });

  it('con disturbios, cuanto menos dinero falta, más aguanta el Gobierno', () => {
    while (pais.mercado!.quiebra!.fase < 3) mes(partida);
    const nada = preverMedida(partida, 'ESP', 'esperar')!.rumbo!.caida!;
    const recortes = preverMedida(partida, 'ESP', 'recortes')!.rumbo!.caida!;
    expect(recortes).toBeGreaterThan(nada + 3);
  });

  it('lo que se ve antes de elegir es lo que pasa con el rumbo', () => {
    const previsto = preverMedida(partida, 'ESP', 'recortes')!;
    tomar('recortes');
    const ahora = rumboDe(
      pais.mercado!.quiebra!,
      faltaAlMes(pais.presupuesto),
      totalGastos(pais.presupuesto) / 12,
    );
    expect(ahora).toEqual(previsto.rumbo);
  });
});

describe('el jugador decide', () => {
  it('en un impago ya no se le recorta solo: la IA sí', () => {
    const gastar = (esJugador: boolean): number => {
      const { pais: p } = enImpago();
      const antes = totalGastos(p.presupuesto);
      gestionarCrisis(p.mercado!, p.economia, p.presupuesto, { esJugador });
      return totalGastos(p.presupuesto) / antes;
    };
    expect(gastar(true)).toBe(1);
    expect(gastar(false)).toBeLessThan(0.99);
  });

  it('dejar de pagar baja la popularidad', () => {
    const otra = crearPartida(
      { paisId: 'GRC', dificultad: 'normal', eventosHistoricos: true, semilla: 3 },
      paises.paises,
    );
    const grecia = otra.paises.GRC!;
    grecia.mercado!.programa = { tipo: 'decidiendo', meses: 0 };
    otra.decisiones = { crisisDeuda: 'impago' };
    const antes = grecia.popularidad;
    sistemaMercado([{ ritmo: 'mensual', fecha: otra.fecha }], otra, azar);
    expect(grecia.mercado!.programa?.tipo).toBe('impago');
    expect(grecia.popularidad).toBeLessThan(antes - 5);
  });

  it('responde al suceso de la fase, o toma otra medida cuando quiera; al caer, se para el tiempo', () => {
    const motor = crearMotor({ sistemas: [sistemaQuiebra] });
    motor.atender({ tipo: 'empezar', partida, pausaAutomatica: false });
    motor.atender({ tipo: 'velocidad', velocidad: 3 });
    const esp = (): PaisConDatos => motor.partida!.paises.ESP as PaisConDatos;
    while (!esp().mercado!.quiebra) motor.avanzar(400);
    const hecho = esp().historial!.at(-1)!;
    const mensajes = motor.atender({
      tipo: 'responder',
      hecho: hecho.id,
      respuesta: { opcion: 'recortes' },
    });
    expect(mensajes.map((m) => m.tipo)).toEqual(expect.arrayContaining(['gobierno', 'noticias']));
    expect(hecho.emergencia).toMatchObject({ cerrada: true, opcion: 'recortes' });
    expect(motor.atender({ tipo: 'quiebra', medida: 'recortes' })).toEqual([]);
    expect(motor.atender({ tipo: 'quiebra', medida: 'quita' }).length).toBeGreaterThan(0);
    const vistos: MensajeMotor[] = [];
    for (let i = 0; i < 3000 && !motor.partida!.fin; i++) {
      vistos.push(...motor.avanzar(400));
      if (motor.velocidad === 0) motor.atender({ tipo: 'velocidad', velocidad: 3 });
    }
    expect(vistos.at(-1)).toMatchObject({ tipo: 'fin', fin: { motivo: 'quiebra' } });
    expect(vistos.some((m) => m.tipo === 'partida' && m.partida.fin)).toBe(true);
    motor.atender({ tipo: 'velocidad', velocidad: 3 });
    expect(motor.velocidad).toBe(0);
    expect(motor.avanzar(4000)).toEqual([]);
  });
});

describe('la ventana de una fase', () => {
  it('enseña la fase, lo que se debe, lo que pasará y las medidas con sus cifras', () => {
    mes(partida, 'ESP');
    const ordenes: unknown[] = [];
    prepararRespuestas({ partida, enviar: (orden) => ordenes.push(orden) });
    const hecho = pais.historial!.at(-1)!;
    expect(abrirRespuesta('ESP', hecho.id)).not.toBeNull();
    const ventana = contenidoRespuesta(hecho);
    expect(ventana.querySelector('[aria-current="step"]')!.textContent).toBe(
      'Proveedores sin cobrar',
    );
    expect(ventana.textContent).toContain('El Gobierno caería en');
    const botones = [...ventana.querySelectorAll<HTMLButtonElement>('[data-opcion]')];
    // (No hacer nada, la última.)
    expect(botones.map((b) => b.dataset.opcion)).toEqual([
      'recortes',
      'impuestosUrgentes',
      'vender',
      'quita',
      'esperar',
    ]);
    expect(botones[0]!.textContent).toContain('Ahorro al año');
    expect(ventana.textContent).not.toMatch(/juego\.|\{|NaN|undefined/);
    botones[0]!.click();
    expect(ordenes).toEqual([
      { tipo: 'responder', hecho: hecho.id, respuesta: { opcion: 'recortes' } },
    ]);
    responder(partida, 'ESP', hecho.id, { opcion: 'recortes' }, azar);
    const cerrada = contenidoRespuesta(hecho).textContent!;
    expect(cerrada).toContain('recorte de urgencia');
    prepararRespuestas(null);
  });

  it('cada medida tiene sus textos', () => {
    const { medidas } = JSON.parse(readFileSync(resolve('src/i18n/es.json'), 'utf8')).juego.quiebra;
    for (const m of [...MEDIDAS_QUIEBRA, 'esperar'] as const) {
      for (const campo of ['nombre', 'texto', 'hecho']) expect(medidas[m][campo], m).toBeTruthy();
      if ('riesgo' in config.medidas[m]) expect(medidas[m].falla, m).toBeTruthy();
    }
    expect(atrasosEnMeses({ atrasos: 0 } as never, pais.presupuesto)).toBe(0);
  });
});

describe('la quiebra en Deuda y Tesoro (tarea f31-t3)', () => {
  it('sin quiebra no sale; con ella, su estado, todas las medidas y la que recomienda Economía', () => {
    expect(apartadoQuiebra(partida, 'ESP', () => {})).toBeNull();
    expect(avisoDeLaQuiebra(partida)).toEqual([]);
    mes(partida, 'ESP', 2);
    const decididas: string[] = [];
    const panel = apartadoQuiebra(partida, 'ESP', (m) => decididas.push(m))!;
    const medidas = [...panel.querySelectorAll<HTMLElement>('[data-opcion]')].map(
      (b) => b.dataset.opcion,
    );
    expect(medidas).toEqual([
      'recortes',
      'impuestosUrgentes',
      'vender',
      'quita',
      'mediaPaga',
      'rescate',
    ]);
    const consejos = panel.querySelectorAll('.quiebra__consejo');
    expect(consejos).toHaveLength(1);
    expect(consejos[0]!.closest<HTMLElement>('[data-opcion]')!.dataset.opcion).toBe(
      medidaRecomendada(partida, 'ESP'),
    );
    expect(consejos[0]!.textContent).toMatch(/Economía y Hacienda recomienda esta medida/);
    panel.querySelector<HTMLButtonElement>('[data-opcion="quita"]')!.click();
    expect(decididas).toEqual(['quita']);
    expect(panel.textContent).not.toMatch(/juego\.|\{|NaN|undefined/);
    // Y espera en el despacho.
    expect(avisoDeLaQuiebra(partida)[0]!.texto).toMatch(/quiebra.*El Gobierno caería en \d+ meses/);
  });

  it('seguir lo que recomienda Economía aguanta más que no hacer nada', () => {
    const hastaCaer = (aconsejado: boolean): number => {
      const otra = enImpago('PRT');
      let meses = 0;
      while (!otra.partida.fin && meses < 60) {
        const medida = aconsejado && medidaRecomendada(otra.partida, 'PRT');
        // (El rescate termina la quiebra: aquí, sin él.)
        if (medida && medida !== 'rescate') {
          tomarMedida(otra.partida, 'PRT', medida, nunca as typeof azar);
        }
        mes(otra.partida, 'PRT');
        meses += 1;
      }
      return meses;
    };
    expect(hastaCaer(true)).toBeGreaterThan(hastaCaer(false) + 6);
  });
});

describe('el fin de la partida (tarea f31-t3)', () => {
  it('no hay pantalla si no ha acabado', () => {
    expect(mostrarFin(partida, { alSalir: () => {} })).toBeNull();
    expect(finAbierto()).toBe(false);
  });

  it('cuenta lo que ha durado, cómo se llegó y cómo queda el país, y ofrece qué hacer', () => {
    tomarMedida(partida, 'ESP', 'recortes', nunca as typeof azar);
    mes(partida, 'ESP', 2);
    tomarMedida(partida, 'ESP', 'quita', nunca as typeof azar);
    mes(partida, 'ESP', 36);
    partida.fin!.fecha = '2011-08-01';
    const [alSalir, alCargar, alMirar] = [vi.fn(), vi.fn(), vi.fn()];
    const abrir = () => mostrarFin(partida, { alSalir, alCargar, alMirar })!;
    const pantalla = abrir();
    expect(pantalla.textContent).toContain('1 año y 7 meses en el Gobierno');
    const camino = [...pantalla.querySelectorAll('.fin-partida__camino li')].map(
      (li) => li.lastElementChild!.textContent,
    );
    expect(camino[0]).toBe('Impago a los proveedores');
    expect(camino).toContain('Quita a los proveedores');
    expect(camino.at(-1)).toBe('Caída del Gobierno');
    // (La deuda y los ingresos, en dinero: los de 2010 y los de ahora.)
    const dato = (id: string) =>
      [...pantalla.querySelectorAll(`[data-dato="${id}"] td`)].map((td) => td.textContent);
    for (const id of ['deuda', 'ingresos']) {
      for (const valor of dato(id)) expect(valor, id).toMatch(/^\d[\d.,]* (M\$|billones \$)$/);
    }
    const { economia, presupuesto } = enImpago().pais;
    expect(presupuesto.serie.deuda[0]).toBeGreaterThan(50);
    expect(dato('deuda')[0]).toBe(
      dolares((presupuesto.serie.deuda[0]! / 100) * economia.serie[0]!),
    );
    expect(pantalla.textContent).not.toMatch(/juego\.|\{|NaN|undefined/);
    const pulsar = (id: string) =>
      document.querySelector<HTMLButtonElement>(`[data-accion="${id}"]`)!.click();
    pulsar('mirar');
    expect(alMirar).toHaveBeenCalledOnce();
    expect(finAbierto()).toBe(false);
    abrir();
    pulsar('cargar');
    expect(alCargar).toHaveBeenCalledOnce();
    pulsar('salir');
    expect(alSalir).toHaveBeenCalledOnce();
    abrir();
    cerrarFin();
    expect(finAbierto()).toBe(false);
  });

  it('dice bien el tiempo en el Gobierno', () => {
    expect(tiempoEnElGobierno('2010-01-01', '2010-02-01')).toBe('1 mes');
    expect(tiempoEnElGobierno('2010-01-01', '2012-01-01')).toBe('2 años');
    expect(tiempoEnElGobierno('2010-01-01', '2011-04-01')).toBe('1 año y 3 meses');
  });
});

describe('lo que se ve y se oye (tarea f31-t4)', () => {
  it('cada momento tiene su ilustración, siempre con la misma ciudad', () => {
    const escenas = MOMENTOS_QUIEBRA.map((momento) => escenaQuiebra('ESP', momento));
    expect(new Set(escenas.map((e) => e.innerHTML)).size).toBe(4);
    const perfil = (e: SVGSVGElement) => e.querySelector('defs ~ path')!.getAttribute('d');
    expect(new Set(escenas.map(perfil)).size).toBe(1);
    expect(perfil(escenaQuiebra('USA', 1))).not.toBe(perfil(escenas[0]!));
    for (const escena of escenas) {
      expect(escena.outerHTML).not.toMatch(/NaN|undefined/);
      expect(escena.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('cada fase y el final suenan', () => {
    for (const tipo of [...FASES_QUIEBRA, 'caidaGobierno'] as const) {
      expect(EFECTOS[SONIDO_TIPO[tipo]!].length, tipo).toBeGreaterThan(3);
    }
  });
});
