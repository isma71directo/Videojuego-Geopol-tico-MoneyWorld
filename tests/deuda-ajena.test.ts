// @vitest-environment happy-dom
/** Comprar deuda de otros países (tarea f32-t3): intereses, impagos, su moneda y las peticiones. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import type { PaisConDatos } from '../src/sim/acontecimientos';
import { crearAzar, type Azar } from '../src/sim/azar';
import config from '../src/sim/config/tenedores.json';
import {
  carteraDeDeuda,
  comprarDeuda,
  deudaEnVenta,
  impedimentoPedir,
  paisesQueDeben,
  preverVentaDeDeuda,
  presionarA,
  probabilidadDeQueAcepte,
  sistemaDeudaAjena,
  tieneDe,
  venderDeudaAjena,
} from '../src/sim/deuda-ajena';
import { jugarConLaDeuda, type AccionDeuda } from '../src/sim/jugar-deuda';
import { crearPartida, type Partida } from '../src/sim/partida';
import type { Paso } from '../src/sim/reloj';
import {
  cuadrarTenedores,
  deLosPaises,
  parteDelPais,
  partesDe,
  revalorar,
  TENEDORES,
} from '../src/sim/tenedores';
import { escenaCumbre, MOMENTOS_CUMBRE } from '../src/av/escena-cumbre';
import { EFECTOS } from '../src/av/sonido';
import { barraDePartes } from '../src/ui/componentes/graficos';
import { panelAjena, borradorAjena } from '../src/ui/deuda-ajena-vista';
import { SONIDO_TIPO, titularDe } from '../src/ui/hechos-vista';

const paises = JSON.parse(
  readFileSync(resolve('public/data/paises-2010.json'), 'utf8'),
) as ConjuntoPaises;
const base = crearAzar(5);
const NUNCA: Azar = { ...base, normal: () => 0, probabilidad: () => false };
const SIEMPRE: Azar = { ...base, normal: () => 0, probabilidad: (p) => p > 0 };
const crear = (paisId = 'ESP'): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: 3 },
    paises.paises,
  );
const pais = (partida: Partida, id = 'ESP'): PaisConDatos => partida.paises[id] as PaisConDatos;
const mes = (fecha = '2010-02-01'): Paso[] => [{ ritmo: 'mensual', fecha } as Paso];
/** Lo que se le debe a todos suma la deuda. */
const cuadra = (partida: Partida, id: string): void => {
  const { presupuesto } = pais(partida, id);
  const partes = partesDe(presupuesto);
  expect(TENEDORES.reduce((n, g) => n + partes[g], 0)).toBeCloseTo(1, 6);
};

describe('comprar y vender', () => {
  let partida: Partida;
  beforeEach(() => {
    partida = crear();
  });

  it('se paga con la tesorería, y la deuda del otro país cambia de manos sin crecer', () => {
    const antes = pais(partida).tesoreria;
    const { deuda } = pais(partida, 'FRA').presupuesto;
    const de = deLosPaises(pais(partida, 'FRA').presupuesto.tenedores!);
    const prima = pais(partida, 'FRA').mercado!.recargo;
    expect(comprarDeuda(partida, 'ESP', 'FRA', 1e10)).toBe(true);
    expect(pais(partida).tesoreria).toBeCloseTo(antes - 1e10, 0);
    expect(pais(partida, 'FRA').presupuesto.deuda).toBe(deuda);
    expect(deLosPaises(pais(partida, 'FRA').presupuesto.tenedores!)).toBeGreaterThan(de);
    expect(pais(partida, 'FRA').mercado!.recargo).toBeLessThan(prima);
    cuadra(partida, 'FRA');
    const [posicion] = carteraDeDeuda(partida, 'ESP');
    expect(posicion!.pais).toBe('FRA');
    expect(posicion!.valor).toBeCloseTo(1e10, -3);
  });

  it('no se puede gastar más de lo que hay ni comprar la propia', () => {
    const { tesoreria } = pais(partida);
    comprarDeuda(partida, 'ESP', 'USA', 1e15);
    expect(pais(partida).tesoreria).toBeCloseTo(tesoreria * (1 - config.ajena.parteTesoreria), -3);
    expect(comprarDeuda(partida, 'ESP', 'ESP', 1e9)).toBe(false);
    pais(partida).tesoreria = 0;
    expect(comprarDeuda(partida, 'ESP', 'FRA', 1e9)).toBe(false);
  });

  it('cada mes da intereses, y lo que vence vuelve a la tesorería', () => {
    comprarDeuda(partida, 'ESP', 'FRA', 1e10);
    const francia = pais(partida, 'FRA').presupuesto;
    const tiene = tieneDe(partida, 'ESP', 'FRA');
    let antes = pais(partida).tesoreria;
    sistemaDeudaAjena(mes(), partida, NUNCA);
    expect(pais(partida).tesoreria - antes).toBeCloseTo((tiene * francia.tipoInteres) / 12, 0);
    // Vence una décima parte de la deuda y el Estado francés la renueva con otros.
    cuadrarTenedores(francia, 0.1);
    antes = pais(partida).tesoreria;
    sistemaDeudaAjena(mes(), partida, NUNCA);
    expect(pais(partida).tesoreria - antes).toBeGreaterThan(0.1 * tiene);
    expect(tieneDe(partida, 'ESP', 'FRA')).toBeCloseTo(0.9 * tiene, 0);
    expect(pais(partida).deudaAjena!.FRA!.pagado).toBeCloseTo(9e9, -4);
    cuadra(partida, 'FRA');
  });

  it('si se vende cuando el país está peor, se pierde dinero y sube su prima', () => {
    comprarDeuda(partida, 'ESP', 'GRC', 5e9);
    const grecia = pais(partida, 'GRC');
    grecia.presupuesto.tesoro.precioRecompra *= 0.7;
    const previsto = preverVentaDeDeuda(partida, 'ESP', 'GRC', 1)!;
    expect(previsto.gana).toBeLessThan(-1e9);
    expect(previsto.popularidad).toBeLessThanOrEqual(0);
    const prima = grecia.mercado!.recargo;
    const antes = pais(partida).tesoreria;
    expect(venderDeudaAjena(partida, 'ESP', 'GRC', 1)).toBe(true);
    expect(pais(partida).tesoreria - antes).toBeCloseTo(previsto.recibe, 0);
    expect(grecia.mercado!.recargo).toBeGreaterThan(prima);
    expect(carteraDeDeuda(partida, 'ESP')).toEqual([]);
    cuadra(partida, 'GRC');
  });

  it('un impago hace perder dinero y popularidad, y se avisa', () => {
    comprarDeuda(partida, 'ESP', 'GRC', 2e10);
    const grecia = pais(partida, 'GRC').presupuesto;
    const tiene = tieneDe(partida, 'ESP', 'GRC');
    grecia.deuda *= 0.5;
    revalorar(grecia, 0.5, true);
    const { popularidad } = pais(partida);
    sistemaDeudaAjena(mes(), partida, NUNCA);
    expect(tieneDe(partida, 'ESP', 'GRC')).toBeCloseTo(0.5 * tiene, 0);
    const hecho = partida.noticias!.at(-1)!;
    expect(hecho.popularidad).toBeLessThan(0);
    expect(pais(partida).popularidad).toBeCloseTo(popularidad + hecho.popularidad, 5);
    expect(hecho.tipo).toBe('deudaPerdida');
    expect(hecho.dinero).toBeCloseTo(0.5 * tiene, -3);
    expect(titularDe(hecho)).toContain('GRC');
    // Lo que pagó sigue apuntado: se ve la pérdida.
    const [posicion] = carteraDeDeuda(partida, 'ESP');
    expect(posicion!.valor).toBeLessThan(posicion!.pagado);
  });

  it('si cae la moneda del otro país, vale menos; entre países del euro, no cambia', () => {
    comprarDeuda(partida, 'ESP', 'IND', 5e9);
    comprarDeuda(partida, 'ESP', 'FRA', 5e9);
    const valor = (id: string): number =>
      carteraDeDeuda(partida, 'ESP').find((p) => p.pais === id)!.valor;
    const francia = valor('FRA');
    partida.monedas!.IND!.valor -= 0.2;
    expect(valor('IND')).toBeLessThan(4.2e9);
    expect(valor('FRA')).toBe(francia);
  });

  it('el interés alto no sale gratis: se descuentan su moneda y el riesgo de impago', () => {
    const [venezuela, alemania] = ['VEN', 'DEU'].map((id) => deudaEnVenta(partida, 'ESP', id)!);
    expect(venezuela!.rinde).toBeGreaterThan(alemania!.rinde + 0.1);
    expect(venezuela!.neto).toBeLessThan(venezuela!.rinde - 0.1);
    expect(alemania!.moneda).toBe(0);
    expect(alemania!.riesgo).toBeLessThan(venezuela!.riesgo);
  });
});

describe('presionar con la deuda de otro país', () => {
  /** El azar que da siempre el mismo número: bajo, acepta; alto, se niega. */
  const con = (n: number): Azar => ({ ...NUNCA, siguiente: () => n });

  it('hace falta tener bastante deuda suya, y comprar más da más influencia', () => {
    const partida = crear('CHN');
    expect(impedimentoPedir(partida, 'CHN', 'USA')).toBeNull();
    expect(paisesQueDeben(partida, 'CHN')[0]).toBe('USA');
    const antes = probabilidadDeQueAcepte(partida, 'CHN', 'USA');
    comprarDeuda(partida, 'CHN', 'USA', 8e10);
    expect(probabilidadDeQueAcepte(partida, 'CHN', 'USA')).toBeGreaterThan(antes);
    expect(impedimentoPedir(crear('PRT'), 'PRT', 'USA')).toBe('poca');
  });

  it('si acepta, gana quien pide y pierde el otro; no se puede repetir en un año', () => {
    const partida = crear('CHN');
    const antes = [pais(partida, 'CHN').tesoreria, pais(partida, 'USA').tesoreria] as const;
    const hecho = presionarA(partida, 'CHN', 'USA', 'interes', con(0))!;
    expect(hecho.resultado).toBe('bien');
    expect(pais(partida, 'CHN').tesoreria).toBeGreaterThan(antes[0]);
    expect(pais(partida, 'USA').tesoreria).toBeLessThan(antes[1]);
    expect(titularDe(hecho)).toContain('USA');
    expect(impedimentoPedir(partida, 'CHN', 'USA')).toBe('hacePoco');
    expect(presionarA(partida, 'CHN', 'USA', 'apoyo', con(0))).toBeNull();
  });

  it('el apoyo político sube la popularidad y un rechazo la baja', () => {
    const [bien, mal] = [0, 0.99].map((n) => {
      const partida = crear('CHN');
      const antes = pais(partida, 'CHN').popularidad;
      const suya = tieneDe(partida, 'CHN', 'USA');
      presionarA(partida, 'CHN', 'USA', 'apoyo', con(n));
      expect(tieneDe(partida, 'CHN', 'USA')).toBe(suya);
      return pais(partida, 'CHN').popularidad - antes;
    });
    expect(bien).toBeCloseTo(config.pedir.gana.popularidad, 5);
    expect(mal).toBeCloseTo(config.pedir.rechazo, 5);
  });
});

describe('la IA y la pantalla', () => {
  it('en enero, los países a los que les sobra dinero compran, y venden la de quien está en apuros', () => {
    const partida = crear('PRT');
    pais(partida, 'CHN').tesoreria = 5e12;
    sistemaDeudaAjena(mes('2011-01-01'), partida, SIEMPRE);
    const compradas = Object.keys(pais(partida, 'CHN').deudaAjena ?? {});
    expect(compradas.length).toBe(1);
    // El jugador no compra solo.
    expect(pais(partida, 'PRT').deudaAjena).toBeUndefined();
    const suya = compradas[0]!;
    pais(partida, suya).mercado!.prima = 20;
    pais(partida, 'CHN').tesoreria = 0;
    sistemaDeudaAjena(mes('2012-01-01'), partida, SIEMPRE);
    expect(tieneDe(partida, 'CHN', suya)).toBe(0);
  });

  it('las órdenes del jugador llegan al motor, y pedir necesita azar', () => {
    const partida = crear('CHN');
    const orden = (accion: AccionDeuda, azar?: Azar): boolean =>
      jugarConLaDeuda(partida, 'CHN', accion, azar);
    expect(orden({ tipo: 'comprarDeuda', pais: 'USA', importe: 1e10 })).toBe(true);
    expect(orden({ tipo: 'venderDeuda', pais: 'USA', parte: 0.5 })).toBe(true);
    expect(orden({ tipo: 'pedir', pais: 'USA', pide: 'mercado' })).toBe(false);
    expect(orden({ tipo: 'pedir', pais: 'USA', pide: 'mercado' }, NUNCA)).toBe(true);
    expect(parteDelPais(pais(partida, 'USA').presupuesto, 'CHN')).toBeGreaterThan(0.1);
  });

  it('la pantalla enseña lo que se tiene, deja comprar y pedir, y todo tiene texto', () => {
    const partida = crear('CHN');
    comprarDeuda(partida, 'CHN', 'USA', 1e10);
    const ordenes: AccionDeuda[] = [];
    const panel = panelAjena({
      partida,
      pais: 'CHN',
      estado: pais(partida, 'CHN'),
      borrador: borradorAjena(),
      decidir: (accion) => ordenes.push(accion),
      alMover: () => {},
      alElegir: () => {},
    });
    expect(panel.textContent).not.toMatch(/juego\.|undefined|NaN|\bPIB\b/);
    expect(panel.querySelector('.ajena__cartera [data-pais="USA"]')).not.toBeNull();
    panel.querySelector<HTMLButtonElement>('.ajena__acciones button')!.click();
    panel.querySelector<HTMLButtonElement>('.ajena__preparar .boton--principal')!.click();
    panel.querySelector<HTMLButtonElement>('[data-pide="apoyo"]')!.click();
    expect(ordenes.map((o) => o.tipo)).toEqual(['venderDeuda', 'comprarDeuda', 'pedir']);
  });
});

describe('lo que se ve y se oye (tarea f32-t4)', () => {
  it('la sala tiene las dos banderas y cambia según cómo acabe', () => {
    const escenas = MOMENTOS_CUMBRE.map((momento) => escenaCumbre('DEU', 'ESP', momento));
    for (const escena of escenas) {
      expect(escena.getAttribute('aria-hidden')).toBe('true');
      expect(escena.innerHTML).not.toMatch(/NaN|undefined/);
      const banderas = [...escena.querySelectorAll('image')].map((i) => i.getAttribute('href'));
      expect(banderas).toHaveLength(2);
      expect(new Set(banderas).size).toBe(2);
    }
    const [pide, acuerdo, ruptura] = escenas;
    // Con un acuerdo se dan la mano; si no, los acreedores se han ido.
    expect(acuerdo!.querySelectorAll('.escena-cumbre__acreedor')).toHaveLength(2);
    expect(pide!.querySelectorAll('.escena-cumbre__acreedor')).toHaveLength(1);
    expect(ruptura!.querySelector('.escena-cumbre__acreedor')).toBeNull();
  });

  it('cada momento de la deuda suena distinto, y tiene su nombre', () => {
    const textos = JSON.parse(readFileSync(resolve('src/i18n/es.json'), 'utf8')) as object;
    const nuevos = ['presionAcreedor', 'bonosVendidos', 'obraTerminada', 'deudaPerdida'] as const;
    const suenan = nuevos.map((tipo) => SONIDO_TIPO[tipo]!);
    expect(new Set(suenan).size).toBe(nuevos.length);
    for (const efecto of [...suenan, 'prestamoFirmado'] as const) {
      expect(EFECTOS[efecto].length, efecto).toBeGreaterThan(2);
      expect(JSON.stringify(textos)).toContain(`"${efecto}":`);
    }
  });

  it('el gráfico empieza en lo que había y pasa a lo de ahora', async () => {
    const figura = barraDePartes({
      titulo: 'Prueba',
      partes: [
        { etiqueta: 'A', valor: 60, antes: 80 },
        { etiqueta: 'B', valor: 40, antes: 20 },
      ],
    });
    const anchos = (): string[] =>
      [...figura.querySelectorAll<HTMLElement>('.partes__bloque')].map((b) => b.style.flexGrow);
    expect(anchos()).toEqual(['80', '20']);
    await new Promise((listo) => setTimeout(listo, 80));
    expect(anchos()).toEqual(['60', '40']);
  });
});
