/** Las pensiones (tarea f38-t1): lo que hace cada medida, la reforma, el pacto y la IA. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar, type Azar } from '../src/sim/azar';
import { sistemaEconomia } from '../src/sim/economia';
import { sistemaEfectos } from '../src/sim/efectos-impuestos';
import { decidirGobierno } from '../src/sim/gobierno';
import {
  conPensiones,
  costeDeReforma,
  loQueHariaConLasPensiones,
  preverVotoPensiones,
  riesgoPorPensiones,
  sistemaPensiones,
  votarPensiones,
  type EstadoPensiones,
} from '../src/sim/ley-pensiones';
import { pensionesEnTramite } from '../src/sim/medidas';
import { pactar, pactosPara } from '../src/sim/pactos';
import { crearPartida, type Partida } from '../src/sim/partida';
import {
  ahorroAlAnio,
  animoObjetivo,
  cambioDePensiones,
  desdeEdad,
  gustoPensiones,
  LIMITES_PENSIONES,
  MEDIDAS_PENSIONES,
  pensionistas,
  pensionMedia,
  poblacionFutura,
  poderDeCompra,
  proyectarPensiones,
  type CambioPensiones,
} from '../src/sim/pensiones';
import { motivosDeOpinion, personajeDe } from '../src/sim/personajes';
import { sistemaPoblacion } from '../src/sim/poblacion';
import { sistemaPresupuesto, totalIngresos } from '../src/sim/presupuesto';
import type { Paso } from '../src/sim/reloj';

const leer = <T>(ruta: string): T => JSON.parse(readFileSync(ruta, 'utf8')) as T;
const { paises } = leer<ConjuntoPaises>('public/data/paises-2010.json');
const gobiernos = leer<{ paises: Parameters<typeof crearPartida>[2] }>(
  'public/data/gobiernos-2010.json',
).paises;
const nueva = (paisId = 'ESP'): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: 7 } as never,
    Object.fromEntries(
      ['ESP', 'FRA', 'DEU', 'USA', 'CHN', 'NGA', 'CHL', 'JPN'].map((id) => [id, paises[id]!]),
    ),
    gobiernos,
  );
const suyo = (partida: Partida, id = partida.jugador.paisId): EstadoPensiones =>
  partida.paises[id] as EstadoPensiones;
const siempre = (n: number): Azar =>
  ({ ...crearAzar(1), siguiente: () => n, probabilidad: (p: number) => n < p }) as Azar;
/** Unos meses de población, economía y presupuesto. */
function pasar(partida: Partida, meses: number): void {
  const azar = siempre(0.999);
  for (let m = 0; m < meses; m++) {
    const mes = String(1 + (m % 12)).padStart(2, '0');
    const paso = { ritmo: 'mensual', fecha: `${2010 + Math.floor(m / 12)}-${mes}-01` } as Paso;
    for (const sistema of [
      sistemaPoblacion,
      sistemaPensiones,
      sistemaEconomia,
      sistemaPresupuesto,
      sistemaEfectos,
    ]) {
      sistema([paso], partida, azar);
    }
  }
}
const aprobar = (partida: Partida, cambio: CambioPensiones): void => {
  const { camara } = suyo(partida);
  if (camara) camara.vota = false;
  votarPensiones(partida, partida.jugador.paisId, cambio, siempre(0));
};
const con = (cambio: CambioPensiones, meses = 72, paisId = 'ESP'): EstadoPensiones => {
  const partida = nueva(paisId);
  aprobar(partida, cambio);
  pasar(partida, meses);
  return suyo(partida);
};
const gasto = (e: EstadoPensiones): number => e.presupuesto.transversales.pensiones;

describe('Sin decisiones', () => {
  it('el sistema de 2010 no cambia el gasto ni los trabajadores', () => {
    const [una, otra] = [nueva(), nueva()];
    for (const estado of Object.values(otra.paises)) delete estado.pensiones;
    pasar(una, 24);
    pasar(otra, 24);
    for (const id of ['ESP', 'CHL', 'NGA']) {
      expect(una.paises[id]!.presupuesto!.transversales).toEqual(
        otra.paises[id]!.presupuesto!.transversales,
      );
      expect(una.paises[id]!.economia).toEqual(otra.paises[id]!.economia);
    }
  });

  it('todos los países empiezan con un sistema dentro de los límites', () => {
    const partida = crearPartida(
      { paisId: 'ESP', dificultad: 'normal', eventosHistoricos: true, semilla: 1 } as never,
      paises,
      gobiernos,
    );
    const todos = Object.values(partida.paises).filter(conPensiones);
    expect(todos.length).toBeGreaterThan(180);
    for (const e of todos) {
      for (const k of MEDIDAS_PENSIONES) {
        const [min, max] = LIMITES_PENSIONES[k];
        expect(e.pensiones.politica[k]).toBeGreaterThanOrEqual(min);
        expect(e.pensiones.politica[k]).toBeLessThanOrEqual(max);
      }
      expect(cambioDePensiones(e, e.pensiones.politica)).toBeNull();
      expect(e.pensiones.animo).toBe(50);
      expect(pensionMedia(e)).toBeGreaterThan(0);
      expect(poderDeCompra(e)).toBeCloseTo(1, 2);
    }
  });

  it('cuenta a los pensionistas por su edad', () => {
    const d = { h: Array<number>(17).fill(100), m: Array<number>(17).fill(100) };
    expect(desdeEdad(d, 65)).toBe(800);
    expect(desdeEdad(d, 62.5)).toBe(900);
    expect(desdeEdad(d, 0)).toBe(3400);
    const { demografia, pensiones } = suyo(nueva());
    expect(pensionistas(demografia, pensiones.hoy)).toBeGreaterThan(6e6);
  });
});

describe('La edad de jubilación', () => {
  it('subirla mejora el saldo de las pensiones y empeora la satisfacción de los mayores (test del GDD)', () => {
    const [antes, ahora] = [con({}), con({ edad: 67 })];
    expect(gasto(ahora)).toBeLessThan(0.95 * gasto(antes));
    expect(ahora.pensiones.animo).toBeLessThan(antes.pensiones.animo - 5);
    expect(ahora.popularidad).toBeLessThan(antes.popularidad);
    // Y hay más trabajadores: quienes siguen cotizando.
    expect(ahora.presupuesto.activos).toBeGreaterThan(1.005 * antes.presupuesto.activos);
    // (No todos encuentran trabajo, y aun así el país produce más.)
    expect(ahora.economia.pibPotencial).toBeGreaterThan(antes.economia.pibPotencial);
    const saldo = (e: EstadoPensiones): number => e.presupuesto.ingresos.cotizaciones - gasto(e);
    expect(saldo(ahora)).toBeGreaterThan(saldo(antes) + 5e9);
  });

  it('sube poco a poco: unos cuatro meses cada año', () => {
    const { pensiones } = con({ edad: 67 }, 12);
    expect(pensiones.hoy.edad).toBeGreaterThan(65.2);
    expect(pensiones.hoy.edad).toBeLessThan(65.5);
  });

  it('bajarla gusta y cuesta dinero', () => {
    const [antes, ahora] = [con({}), con({ edad: 62 })];
    expect(gasto(ahora)).toBeGreaterThan(1.05 * gasto(antes));
    expect(ahora.pensiones.animo).toBeGreaterThan(antes.pensiones.animo);
    expect(ahora.presupuesto.activos).toBeLessThan(antes.presupuesto.activos);
  });
});

describe('Las demás medidas', () => {
  it('bajar la pensión de quienes se jubilan ahorra despacio', () => {
    const veces = (meses: number): number =>
      gasto(con({ cuantia: 0.6 }, meses)) / gasto(con({}, meses));
    expect(veces(12)).toBeGreaterThan(0.98);
    expect(veces(72)).toBeLessThan(0.96);
  });

  it('las cuentas de los trabajadores cuestan ahora y ahorran después', () => {
    const estado = suyo(nueva());
    const futura = poblacionFutura(estado.demografia);
    const [sin, cuentas] = [null, { cuentas: 0.4 }].map((x) =>
      proyectarPensiones(estado, futura, x),
    );
    expect(cuentas![1]!.saldo).toBeLessThan(sin![1]!.saldo - 3e10);
    expect(cuentas![20]!.gasto).toBeLessThan(0.9 * sin![20]!.gasto);
    const ahora = con({ cuentas: 0.4 }, 12);
    expect(ahora.presupuesto.transversales.ahorro).toBeGreaterThan(2e10);
    // Con lo que ahorran los trabajadores, las empresas invierten algo más.
    expect(con({ cuentas: 0.8 }, 48).economia.pibPotencial).toBeGreaterThan(
      con({}, 48).economia.pibPotencial,
    );
  });

  it('cuando la pensión depende de la bolsa, un desplome la nota', () => {
    const estado = con({ cuentas: 0.8 }, 72);
    const antes = animoObjetivo(estado);
    const serie = Array.from({ length: 14 }, (_, i) => (i < 13 ? 1000 : 500));
    estado.bolsa = { ...estado.bolsa!, serie };
    expect(animoObjetivo(estado)).toBeLessThan(antes - 1);
  });

  it('se ahorra en el fondo de reserva y se saca hasta que se acaba', () => {
    const partida = nueva();
    const estado = suyo(partida);
    const fondo = estado.pensiones.fondo;
    aprobar(partida, { ahorro: 0.05 });
    expect(ahorroAlAnio(estado)).toBeCloseTo(0.05 * totalIngresos(estado.presupuesto), -3);
    pasar(partida, 24);
    expect(estado.pensiones.fondo).toBeGreaterThan(fondo + 4e10);
    expect(estado.presupuesto.transversales.ahorro).toBeGreaterThan(2e10);
    aprobar(partida, { ahorro: -0.1 });
    pasar(partida, 60);
    expect(estado.pensiones.fondo).toBe(0);
    expect(estado.presupuesto.transversales.ahorro ?? 0).toBe(0);
  });

  it('dar pensión a más mayores baja la desigualdad y se paga', () => {
    const [antes, ahora] = [con({}, 48, 'NGA'), con({ cobertura: 0.4 }, 48, 'NGA')];
    expect(gasto(ahora)).toBeGreaterThan(2 * gasto(antes));
    expect(ahora.presupuesto.efectos!.gini).toBeLessThan(antes.presupuesto.efectos!.gini);
    expect(ahora.pensiones.animo).toBeGreaterThan(antes.pensiones.animo + 5);
  });

  it('si las pensiones no suben con los precios, los mayores lo notan', () => {
    const estado = suyo(nueva());
    estado.presupuesto.transversales.pensiones *= 0.85;
    expect(animoObjetivo(estado)).toBeLessThan(35);
  });
});

describe('La reforma', () => {
  it('se presenta, se vota otro día y se puede pactar antes', () => {
    const partida = nueva();
    const estado = suyo(partida);
    const cambio = { edad: 67 };
    expect(riesgoPorPensiones(estado, cambio)).toBeGreaterThan(0.2);
    expect(riesgoPorPensiones(estado, cambio, ['sindicatos'])).toBe(0);
    expect(
      decidirGobierno(partida, { tipo: 'pensiones', cambio, borrador: true }, siempre(0)),
    ).toBe(true);
    pactar(estado, 'pensiones', 'sindicatos', partida.fecha);
    expect(pactosPara(estado, 'pensiones', cambio, partida.fecha).valen).toEqual(['sindicatos']);
    expect(pactosPara(estado, 'pensiones', { edad: 70 }, partida.fecha).rotos).toEqual([
      'sindicatos',
    ]);
    expect(preverVotoPensiones(estado, cambio, { pactos: ['sindicatos'] })!.apoyo).toBeGreaterThan(
      preverVotoPensiones(estado, cambio)!.apoyo + 0.05,
    );
    expect(decidirGobierno(partida, { tipo: 'pensiones', cambio }, siempre(0))).toBe(true);
    const tramite = pensionesEnTramite(estado.gabinete)!;
    expect(tramite.pactos).toEqual(['sindicatos']);
    expect(tramite.vota > partida.fecha).toBe(true);
    expect(estado.pensiones.politica.edad).toBe(65);
  });

  it('recortar quita más de lo que da mejorar, y ahorra dinero', () => {
    const estado = suyo(nueva());
    const { pensiones } = estado;
    expect(gustoPensiones(pensiones, { edad: 67 })).toBeLessThan(
      -gustoPensiones(pensiones, { edad: 63 }),
    );
    expect(costeDeReforma(estado, { edad: 67 })).toBeLessThan(-5e9);
    expect(costeDeReforma(estado, { cuantia: 0.9 })).toBeGreaterThan(2e9);
  });

  it('sindicatos y empresarios no piensan lo mismo mientras dura', () => {
    const partida = nueva();
    aprobar(partida, { edad: 68 });
    const puntos = (quien: 'sindicatos' | 'empresarios'): number =>
      motivosDeOpinion(partida, personajeDe(partida, quien)!).find((m) => m.motivo === 'pensiones')
        ?.puntos ?? 0;
    expect(puntos('sindicatos')).toBeLessThan(-8);
    expect(puntos('empresarios')).toBeGreaterThan(4);
  });

  it('la previsión se parece a lo que pasa', () => {
    const partida = nueva();
    const estado = suyo(partida);
    const [, , , , , cinco] = proyectarPensiones(estado, poblacionFutura(estado.demografia, 5), {
      edad: 67,
    });
    aprobar(partida, { edad: 67 });
    pasar(partida, 60);
    const real = gasto(estado);
    // (Aquí las pensiones no suben en enero: son dólares de hoy, como en la previsión.)
    expect(real / cinco!.gasto).toBeGreaterThan(0.97);
    expect(real / cinco!.gasto).toBeLessThan(1.03);
  });

  it('si nadie cobra pensión, se gasta casi nada y se puede volver a pagar (tarea f41-t1)', () => {
    const partida = nueva('NGA');
    const estado = suyo(partida, 'NGA');
    const antes = gasto(estado);
    estado.pensiones.politica.cobertura = 0;
    pasar(partida, 60);
    expect(gasto(estado)).toBeLessThan(antes / 100);
    estado.pensiones.politica.cobertura = estado.pensiones.base.cobertura;
    pasar(partida, 60);
    expect(gasto(estado) / antes).toBeGreaterThan(0.8);
  });

  it('la IA retrasa la jubilación si las cuentas no salen, y ahorra si le sobra', () => {
    const estado = suyo(nueva(), 'DEU');
    expect(loQueHariaConLasPensiones(estado)).toEqual({
      edad: estado.pensiones.politica.edad + 1,
    });
    for (const m of Object.values(estado.presupuesto.ministerios)) {
      m.programas = 0;
      m.inversion = 0;
      m.personal *= 0.1;
    }
    expect(loQueHariaConLasPensiones(estado)).toEqual({ ahorro: 0.01 });
  });
});
