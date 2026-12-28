/** La red eléctrica: las líneas entre regiones, los cables y lo que se compran los países (Fase 46). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { crearAzar, type Azar } from '../src/sim/azar';
import { sistemaEnergia } from '../src/sim/decidir-energia';
import { sistemaInfraestructuras } from '../src/sim/decidir-infraestructuras';
import {
  conEnergia,
  intercambiar,
  mirarEnergia,
  ponerEnergia,
  producirCon,
  type EstadoConEnergia,
} from '../src/sim/energia';
import { decidirGobierno } from '../src/sim/gobierno';
import { zonasDe } from '../src/sim/infraestructuras';
import {
  condicionesDeLinea,
  impedimentoLinea,
  laLineaQueFalta,
  mwDeUno,
  sitioDe,
} from '../src/sim/obras-red';
import { crearPartida, type EstadoPais, type Partida } from '../src/sim/partida';
import { fronterasDeHoy, lineasDeHoy, type LineaDeHoy } from '../src/sim/red-electrica';
import { fronterasDe } from '../src/sim/red-electrica-2010';

const leer = <T>(archivo: string): T =>
  JSON.parse(readFileSync(new URL(`../public/data/${archivo}`, import.meta.url), 'utf8')) as T;
const { paises } = leer<{ paises: Parameters<typeof crearPartida>[1] }>('paises-2010.json');
const { paises: gobiernos } = leer<{ paises: Parameters<typeof crearPartida>[2] }>(
  'gobiernos-2010.json',
);
const nueva = (paisId = 'ESP'): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: false, semilla: 7 },
    paises,
    gobiernos,
  );
type Estado = EstadoPais & EstadoConEnergia;
const de = (partida: Partida, id = partida.jugador.paisId): Estado => partida.paises[id] as Estado;
const siempre = (n: number): Azar => ({
  ...crearAzar(1),
  siguiente: () => n,
  probabilidad: (p) => n < p,
});
/** Pasan meses (solo en el país del jugador, para que sea rápido). */
function pasar(partida: Partida, meses: number, azar: Azar = siempre(0.9999)): void {
  const { paises: todos } = partida;
  const { paisId } = partida.jugador;
  partida.paises = { [paisId]: todos[paisId]! };
  for (let i = 0; i < meses; i++) {
    const [a, m] = partida.fecha.split('-').map(Number) as [number, number];
    partida.fecha = `${m === 12 ? a + 1 : a}-${String((m % 12) + 1).padStart(2, '0')}-01`;
    const pasos = [{ ritmo: 'mensual', fecha: partida.fecha }] as const;
    sistemaInfraestructuras(pasos as never, partida, azar);
    sistemaEnergia(pasos as never, partida, azar);
  }
  partida.paises = todos;
}
const lineas = (estado: Estado): LineaDeHoy[] =>
  lineasDeHoy(estado, producirCon(estado).red?.reparto ?? null);
const suma = (l: readonly number[]): number => l.reduce((t, n) => t + n, 0);
/** Pone unos megavatios de un tipo en una región, como si ya estuvieran hechos. */
function poner(estado: Estado, tipo: 'solar' | 'gas', region: string, mw: number): void {
  const k = zonasDe(estado).indexOf(region);
  estado.infraestructuras.redes[tipo].cap[k]! += mw;
  estado.infraestructuras.redes[tipo].estado[k] = 95;
}
/** Cierra todas las centrales de una región. */
function apagar(estado: Estado, region: string): void {
  const k = zonasDe(estado).indexOf(region);
  for (const red of [
    'carbon',
    'gas',
    'petroleo',
    'nuclear',
    'hidraulica',
    'eolica',
    'solar',
    'biomasa',
  ] as const) {
    estado.infraestructuras.redes[red].cap[k] = 0;
  }
}
const pedir = (partida: Partida, region: string, hasta: string, edificios = 1): boolean =>
  decidirGobierno(
    partida,
    {
      tipo: 'infraestructuras',
      accion: { tipo: 'construir', que: 'lineas', region, hasta, edificios, ritmo: 'normal' },
    },
    siempre(0.5),
  );

describe('la red de 2010 (tarea f46-t1)', () => {
  it('por cada línea pasa menos de lo que cabe y a casi ninguna región le falta', () => {
    const partida = nueva();
    let llenas = 0;
    let todas = 0;
    let sinLuz = 0;
    for (const estado of Object.values(partida.paises)) {
      if (!conEnergia(estado)) continue;
      const suyas = lineas(estado as Estado).filter((l) => l.mw > 0);
      todas += suyas.length;
      llenas += suyas.filter((l) => l.llena > 0.97).length;
      if (suma(estado.energia.red.falta ?? []) > 0.01 * estado.energia.demanda) sinLuz++;
    }
    expect(todas).toBeGreaterThan(4500);
    expect(llenas).toBeLessThan(0.01 * todas);
    expect(sinLuz).toBeLessThan(4);
  });

  it('lo que un país compra a otro es lo que el otro le vende', () => {
    const { paises: todos } = nueva();
    for (const [id, estado] of Object.entries(todos)) {
      if (!conEnergia(estado)) continue;
      fronterasDe(id).forEach(({ otro, espejo }, i) => {
        const suyo = todos[otro]?.energia?.red.flujos[espejo];
        if (suyo === undefined) return;
        expect(estado.energia.red.flujos[i]! + suyo, `${id} ${otro}`).toBeCloseTo(0, 6);
      });
    }
    const esp = fronterasDeHoy(de(nueva()));
    expect(esp.find((f) => f.otro === 'FRA')!.mw).toBe(1400);
    // (Marruecos compraba a España.)
    expect(esp.find((f) => f.otro === 'MAR')!.twh).toBeLessThan(-3);
  });

  it('Canarias y Baleares no están unidas a la península', () => {
    const esp = de(nueva());
    const mar = lineas(esp).filter((l) => l.mar);
    expect(mar.some((l) => [l.a, l.b].includes('ESP-islas-baleares'))).toBe(true);
    expect(mar.every((l) => l.mw === 0)).toBe(true);
    expect(lineas(esp).some((l) => [l.a, l.b].includes('ESP-canarias'))).toBe(false);
  });

  it('una partida anterior recibe la suya', () => {
    const partida = nueva();
    const { red } = de(partida).energia;
    delete (de(partida).energia as { red?: unknown }).red;
    ponerEnergia(partida);
    expect(de(partida).energia.red.flujos).toEqual(red.flujos);
  });
});

describe('lo que cambia si se hace bien o mal', () => {
  it('sin centrales, una región recibe más por sus líneas; una isla se queda sin luz', () => {
    const partida = nueva();
    const esp = de(partida);
    const llega = (estado: Estado, region: string): number =>
      suma(lineas(estado).map((l) => (l.b === region ? l.pasa : l.a === region ? -l.pasa : 0)));
    const antes = llega(esp, 'ESP-cataluna');
    apagar(esp, 'ESP-cataluna');
    expect(llega(esp, 'ESP-cataluna')).toBeGreaterThan(antes + 1000);
    apagar(esp, 'ESP-islas-baleares');
    mirarEnergia(esp);
    const k = zonasDe(esp).indexOf('ESP-islas-baleares');
    expect(esp.energia.red.falta![k]).toBeGreaterThan(1);
    expect(esp.energia.falta).toBeGreaterThan(0);
  });

  it('un cable a la isla lo arregla', () => {
    const partida = nueva();
    const esp = de(partida);
    apagar(esp, 'ESP-islas-baleares');
    mirarEnergia(esp);
    const falta = esp.energia.falta;
    const cable = lineas(esp).find((l) => l.mar && [l.a, l.b].includes('ESP-islas-baleares'))!;
    const c = condicionesDeLinea(esp, { region: cable.a, hasta: cable.b, circuitos: 2 }, 'normal')!;
    expect(c.tras[1].falta).toBeLessThan(0.2 * falta);
    // (Por mar cuesta varias veces más que por tierra.)
    const tierra = condicionesDeLinea(
      esp,
      { region: 'ESP-aragon', hasta: 'ESP-cataluna', circuitos: 2 },
      'normal',
    )!;
    expect(c.coste / c.km).toBeGreaterThan(3 * (tierra.coste / tierra.km));
    expect(pedir(partida, cable.a, cable.b, 2)).toBe(true);
    expect(pedir(partida, cable.a, cable.b, 2)).toBe(false);
    pasar(partida, c.meses + 14);
    expect(esp.infraestructuras.obras.some((o) => o.tipo === 'lineas')).toBe(false);
    expect(lineas(esp).find((l) => l.id === cable.id)!.mw).toBeGreaterThan(1.5 * mwDeUno(esp));
    expect(esp.energia.falta).toBeLessThan(0.3 * falta);
  });

  it('mucha solar donde no hay líneas se pierde, y con una línea nueva se pierde menos', () => {
    const esp = de(nueva());
    poner(esp, 'solar', 'ESP-extremadura', 40000);
    const hoy = producirCon(esp);
    expect(hoy.red!.pierde).toBeGreaterThan(5);
    const llenas = lineas(esp).filter((l) => l.llena > 0.97);
    expect(llenas.some((l) => [l.a, l.b].includes('ESP-extremadura'))).toBe(true);
    const pedido = laLineaQueFalta(esp)!;
    const c = condicionesDeLinea(esp, { ...pedido, circuitos: 3 }, 'normal')!;
    expect(c.tras[1].red!.pierde).toBeLessThan(hoy.red!.pierde - 1);
    expect(c.llena[0]).toBeGreaterThan(0.97);
  });

  it('las líneas llenas se refuerzan poco a poco si se invierte; sin dinero, no', () => {
    const [bien, mal] = [nueva(), nueva()];
    for (const partida of [bien, mal]) poner(de(partida), 'solar', 'ESP-extremadura', 40000);
    de(mal).presupuesto.ministerios.energia.inversion = 0;
    pasar(bien, 24);
    pasar(mal, 24);
    const mas = (p: Partida): number => suma(Object.values(de(p).energia.red.lineas ?? {}));
    expect(mas(bien)).toBeGreaterThan(100);
    expect(mas(mal)).toBe(0);
    expect(de(bien).energia.red.pierde).toBeLessThan(de(mal).energia.red.pierde);
  });
});

describe('comprar y vender a los vecinos', () => {
  it('si a un país le escasea, sus vecinos le venden más, hasta donde cabe', () => {
    const partida = nueva();
    const esp = de(partida);
    const compra = (): number => suma(esp.energia.red.flujos);
    const antes = compra();
    esp.energia.margen = 0.95;
    esp.energia.coste *= 1.5;
    for (let i = 0; i < 12; i++) {
      intercambiar(partida.paises);
      esp.energia.compra = compra();
    }
    expect(compra()).toBeGreaterThan(antes + 8);
    for (const f of fronterasDeHoy(esp)) expect(f.llena).toBeLessThanOrEqual(1.001);
    // Lo mismo, visto desde Francia.
    const fra = fronterasDeHoy(de(partida, 'FRA')).find((f) => f.otro === 'ESP')!;
    expect(fra.twh).toBeLessThan(-5);
  });

  it('una línea con Francia cuesta la mitad y cabe más en los dos países', () => {
    const partida = nueva();
    const esp = de(partida);
    const pedido = { region: 'ESP-cataluna', hasta: 'FRA', circuitos: 1 };
    const c = condicionesDeLinea(esp, pedido, 'normal')!;
    expect(c.coste).toBeGreaterThan(5e7);
    expect(impedimentoLinea(esp, pedido, de(partida, 'FRA'))).toBeNull();
    expect(impedimentoLinea(esp, { region: 'ESP-galicia', hasta: 'FRA' })).toBe('sinVecina');
    expect(pedir(partida, 'ESP-cataluna', 'FRA')).toBe(true);
    const { paises: todos } = partida;
    partida.paises = { ESP: todos.ESP!, FRA: todos.FRA! };
    const azar = siempre(0.9999);
    for (let i = 0; i < c.meses + 14; i++) {
      const [a, m] = partida.fecha.split('-').map(Number) as [number, number];
      partida.fecha = `${m === 12 ? a + 1 : a}-${String((m % 12) + 1).padStart(2, '0')}-01`;
      const pasos = [{ ritmo: 'mensual', fecha: partida.fecha }] as never;
      sistemaInfraestructuras(pasos, partida, azar);
      sistemaEnergia(pasos, partida, azar);
    }
    partida.paises = todos;
    const sitio = sitioDe(esp, { region: 'ESP-cataluna', hasta: 'FRA' })!;
    expect(sitio.mw).toBe(1400 + c.mw);
    expect(fronterasDeHoy(de(partida, 'FRA')).find((f) => f.otro === 'ESP')!.mw).toBe(sitio.mw);
  });
});
