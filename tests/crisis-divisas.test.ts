/** Las crisis de divisas (tarea f27-t3): cuándo empiezan, qué se puede hacer y qué cuesta. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar, type Azar } from '../src/sim/azar';
import {
  empezarCrisis,
  hayCrisis,
  preverDivisas,
  SALIDAS_CRISIS,
  type SalidaDivisas,
} from '../src/sim/crisis-divisas';
import { crearMotor } from '../src/sim/motor';
import { importacionesAlMes } from '../src/sim/moneda';
import { crearPartida, type Partida } from '../src/sim/partida';
import { cerrarVencidas, opcionesDe, responder } from '../src/sim/respuestas';
import { sistemaMoneda } from '../src/sim/sistema-moneda';

const leer = (ruta: string) => JSON.parse(readFileSync(resolve(ruta), 'utf8'));
const paises = leer('public/data/paises-2010.json') as ConjuntoPaises;
const gobiernos = leer('public/data/gobiernos-2010.json').paises;
const original = crearPartida(
  { paisId: 'EGY', dificultad: 'normal', eventosHistoricos: true, semilla: 3 },
  paises.paises,
  gobiernos,
);

/** Un azar que siempre sale bien (o mal) en las probabilidades. */
const suerte = (sale: boolean): Azar => ({ ...crearAzar(1), probabilidad: () => sale });

/** Egipto, con la moneda un 22 % más cara que el mercado y reservas para poco más de un mes. */
function enApuros(meses = 1.2): Partida {
  const partida = structuredClone(original);
  const moneda = partida.monedas!.EGY!;
  moneda.mercado = moneda.valor - 0.2;
  moneda.equilibrio = -0.2;
  moneda.reservas = meses * importacionesAlMes(partida, 'EGY');
  moneda.flujo = -1e9;
  return partida;
}
/** La crisis abierta y su suceso. */
function enCrisis() {
  const partida = enApuros();
  empezarCrisis(partida, 'EGY', partida.fecha, crearAzar(1));
  const hecho = partida.paises.EGY!.historial!.find((h) => h.tipo === 'crisisMoneda')!;
  const elegir = (opcion: SalidaDivisas, seHunde: boolean): boolean =>
    responder(partida, 'EGY', hecho.id, { opcion }, suerte(seHunde));
  return { partida, hecho, elegir, moneda: partida.monedas!.EGY!, banco: partida.bancos!.EGY! };
}

describe('cuándo empieza', () => {
  it('cuando a una moneda fija y cara se le acaban las reservas, y no antes', () => {
    expect(hayCrisis(enApuros(), 'EGY', '2010-02-01')).toBe(true);
    const tranquila = enApuros(8);
    tranquila.monedas!.EGY!.flujo = -1e8;
    expect(hayCrisis(tranquila, 'EGY', '2010-02-01')).toBe(false);
    // Muchas reservas que se van muy deprisa también lo son.
    tranquila.monedas!.EGY!.flujo = -tranquila.monedas!.EGY!.reservas / 3;
    expect(hayCrisis(tranquila, 'EGY', '2010-02-01')).toBe(true);
    const flotante = enApuros();
    Object.assign(flotante.monedas!.EGY!, { regimen: 'flotante', ancla: null });
    expect(hayCrisis(flotante, 'EGY', '2010-02-01')).toBe(false);
  });

  it('para la partida del jugador, con un plazo y cinco salidas', () => {
    const { partida, hecho, moneda } = enCrisis();
    expect(moneda.crisis).toBe(hecho.id);
    expect(hecho.emergencia!.limite > partida.fecha).toBe(true);
    expect(opcionesDe(hecho)).toEqual(SALIDAS_CRISIS);
    expect(partida.agenda.some((s) => s.hecho?.id === hecho.id && s.importante)).toBe(true);
    // Mientras está abierta, no empieza otra ni se hunde sola.
    expect(hayCrisis(partida, 'EGY', '2010-02-01')).toBe(false);
    moneda.reservas = 1;
    sistemaMoneda([{ ritmo: 'mensual', fecha: '2010-02-01' }], partida, suerte(false));
    expect(moneda.regimen).toBe('fija');
  });
});

describe('las salidas', () => {
  it('ninguna es gratis: todas tienen un coste o un riesgo', () => {
    const partida = enApuros();
    for (const salida of SALIDAS_CRISIS) {
      const previsto = preverDivisas(partida, 'EGY', salida)!;
      expect(previsto, salida).not.toBeNull();
      expect(previsto.riesgo, salida).toBeGreaterThan(0);
      const cuesta =
        previsto.popularidad < 0 || previsto.confianza < 0 || (previsto.reservas ?? 0) < 0;
      expect(cuesta, salida).toBe(true);
    }
  });

  it('cuanto más cara es la moneda, más fácil es que se hunda', () => {
    const poco = enApuros();
    const mucho = enApuros();
    mucho.monedas!.EGY!.mercado -= 0.2;
    for (const salida of ['subirTipos', 'aguantar', 'limitar', 'fmi'] as const) {
      const de = (p: Partida): number => preverDivisas(p, 'EGY', salida)!.riesgo;
      expect(de(mucho), salida).toBeGreaterThan(de(poco));
    }
  });

  it('subir los tipos: suben de verdad, con su coste', () => {
    const { elegir, banco, moneda, partida } = enCrisis();
    const { tipo } = banco;
    const { popularidad } = partida.paises.EGY!;
    expect(elegir('subirTipos', false)).toBe(true);
    expect(banco.tipo).toBeGreaterThanOrEqual(tipo + 3);
    expect(partida.paises.EGY!.popularidad).toBeLessThan(popularidad);
    expect(moneda).toMatchObject({ regimen: 'fija' });
    expect(moneda.crisis).toBeUndefined();
  });

  it('devaluar: queda en su precio de mercado aunque se haya devaluado hace poco', () => {
    const { elegir, moneda } = enCrisis();
    moneda.desde.mover = '2011-01-01';
    elegir('devaluar', false);
    expect(moneda.valor - moneda.mercado).toBeLessThan(0.01);
    expect(moneda.regimen).toBe('fija');
  });

  it('limitar la salida de dinero: primero el límite y después el corralito', () => {
    const { elegir, moneda, partida } = enCrisis();
    elegir('limitar', false);
    expect(moneda.controles).toBe(1);
    expect(preverDivisas(partida, 'EGY', 'limitar')!.nivel).toBe(2);
    moneda.controles = 2;
    expect(preverDivisas(partida, 'EGY', 'limitar')).toBeNull();
  });

  it('el FMI: presta reservas, que se deben, y exige reducir el déficit', () => {
    const { elegir, moneda, partida } = enCrisis();
    const estado = partida.paises.EGY!;
    const { reservas } = moneda;
    const { deuda } = estado.presupuesto!;
    elegir('fmi', false);
    expect(moneda.reservas).toBeGreaterThan(reservas * 2);
    expect(estado.presupuesto!.deuda).toBeGreaterThan(deuda);
    expect(estado.mercado!.ayuda).toMatchObject({ fuente: 'fmi' });
    expect(estado.mercado!.ayuda!.objetivoDeficit).not.toBeNull();
    // No presta dos veces a la vez.
    expect(preverDivisas(partida, 'EGY', 'fmi')).toBeNull();
  });

  it('aguantar gasta reservas y puede salir mal', () => {
    const bien = enCrisis();
    const { reservas } = bien.moneda;
    bien.elegir('aguantar', false);
    expect(bien.moneda.regimen).toBe('fija');
    expect(bien.moneda.reservas).toBeLessThan(reservas);
    expect(bien.hecho.emergencia).toMatchObject({ cerrada: true, hundida: false });
    const mal = enCrisis();
    mal.elegir('aguantar', true);
    expect(mal.moneda.regimen).toBe('flotante');
    expect(mal.moneda.valor).toBeLessThan(bien.moneda.valor - 0.15);
    expect(mal.hecho.emergencia).toMatchObject({ cerrada: true, hundida: true });
  });

  it('sin decisión, decide el mercado: la moneda se hunde al acabar el plazo', () => {
    const { partida, hecho, moneda } = enCrisis();
    cerrarVencidas(partida, hecho.emergencia!.limite, suerte(false));
    expect(moneda.regimen).toBe('flotante');
    expect(partida.paises.EGY!.historial!.at(-1)!.tipo).toBe('monedaHundida');
    // Si mientras tanto se ha devaluado en Economía › Moneda, ya no hay nada que hundir.
    const otra = enCrisis();
    otra.moneda.valor = otra.moneda.mercado;
    cerrarVencidas(otra.partida, otra.hecho.emergencia!.limite, suerte(false));
    expect(otra.moneda.regimen).toBe('fija');
  });

  it('después de una crisis hay unos meses de tregua', () => {
    const { elegir, partida, moneda } = enCrisis();
    elegir('aguantar', false);
    moneda.flujo = -1e9;
    expect(hayCrisis(partida, 'EGY', '2010-03-01')).toBe(false);
    expect(hayCrisis(partida, 'EGY', '2010-08-01')).toBe(true);
  });
});

describe('la IA y el motor', () => {
  it('la IA elige al momento, con las mismas reglas', () => {
    const salidas = new Set<string>();
    for (let semilla = 1; semilla <= 40; semilla++) {
      const partida = enApuros();
      partida.jugador = { ...partida.jugador, paisId: 'ESP' };
      empezarCrisis(partida, 'EGY', partida.fecha, crearAzar(semilla));
      const hecho = partida.paises.EGY!.historial!.find((h) => h.tipo === 'crisisMoneda')!;
      expect(hecho.emergencia!.cerrada).toBe(true);
      expect(partida.monedas!.EGY!.crisis).toBeUndefined();
      salidas.add(hecho.emergencia!.opcion!);
    }
    expect(salidas.size).toBeGreaterThanOrEqual(4);
  });

  it('la respuesta del jugador vuelve con su moneda y su banco central', () => {
    const { partida, hecho } = enCrisis();
    delete partida.noticias;
    const motor = crearMotor({ sistemas: [sistemaMoneda] });
    motor.atender({ tipo: 'empezar', partida });
    const mensajes = motor.atender({
      tipo: 'responder',
      hecho: hecho.id,
      respuesta: { opcion: 'devaluar' },
    });
    expect(mensajes.map((m) => m.tipo)).toEqual(['banco', 'noticias']);
  });
});
