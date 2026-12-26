// @vitest-environment happy-dom
/** La vivienda: lo que cuesta el alquiler en cada región, lo que se decide y lo que nota el país (Fase 49). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar, type Azar } from '../src/sim/azar';
import {
  cambioDeVivienda,
  condicionesDeVivienda,
  decidirVivienda,
  fotoDeVivienda,
  preverVivienda,
  sistemaVivienda,
  type CambioVivienda,
} from '../src/sim/decidir-vivienda';
import { decidirGobierno } from '../src/sim/gobierno';
import { INFRA, zonasDe } from '../src/sim/infraestructuras';
import { condicionesDeObra, decidirObra } from '../src/sim/obras-publicas';
import { crearPartida, type EstadoPais, type Partida } from '../src/sim/partida';
import { media, partesDe } from '../src/sim/telecom';
import {
  condicionesDeVenta,
  disponibles,
  enLaCalle,
  hogaresDe,
  maximoDeViviendas,
  mesDeVivienda,
  pesoDelAlquiler,
  ponerVivienda,
  popularidadPorVivienda,
  viviendaPorRegiones,
  viviendasDeUna,
  type ConVivienda,
} from '../src/sim/vivienda';
import { cifrasDe, titularDe } from '../src/ui/hechos-vista';

const { paises } = JSON.parse(
  readFileSync('public/data/paises-2010.json', 'utf8'),
) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
let semilla = 4900;
const nueva = (paisId = 'GBR'): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: semilla++ },
    paises,
    gobiernos,
  );
type Estado = EstadoPais & ConVivienda;
const de = (partida: Partida, id = partida.jugador.paisId): Estado => partida.paises[id] as Estado;
const mes = (n: number): string =>
  `${2010 + Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}-01`;
/** Pasan unos meses solo para la vivienda de un país. */
const pasar = (partida: Partida, hasta: number, desde = 0): void => {
  for (let k = desde + 1; k <= hasta; k++) mesDeVivienda(de(partida), mes(k));
};
const cambiar = (partida: Partida, cambio: CambioVivienda) =>
  decidirVivienda(partida, partida.jugador.paisId, { cambio });
const suma = (l: readonly number[]): number => l.reduce((n, x) => n + x, 0);
const siempre = { ...crearAzar(1), probabilidad: () => true, siguiente: () => 0.1 } as Azar;
const MADRID = 'ESP-comunidad-de-madrid';

describe('la vivienda en 2010 (tarea f49-t1)', () => {
  it('todos los países tienen viviendas, y nada ha cambiado todavía', () => {
    const partida = nueva();
    for (const [id, estado] of Object.entries(partida.paises)) {
      const { vivienda: v } = estado;
      expect(v, id).toBeDefined();
      expect(v!.alquiler, id).toHaveLength(zonasDe(estado as Estado).length);
      expect(v!.base.alquiler, id).toBeGreaterThan(0.03);
      expect(v!.base.alquiler, id).toBeLessThan(0.45);
      expect(Math.min(...v!.casas), id).toBeGreaterThan(0);
      expect(v!.sinHogar, id).toBeGreaterThanOrEqual(0);
      expect(v!.gasto, id).toBeUndefined();
      expect(Math.abs(popularidadPorVivienda(estado as Estado)), id).toBeLessThan(0.002);
    }
  });

  it('en Madrid cuesta más que en Extremadura, y la media es la del país', () => {
    const estado = de(nueva('ESP'));
    const zonas = viviendaPorRegiones(estado);
    const madrid = zonas.find((z) => z.region === MADRID)!;
    const extremadura = zonas.find((z) => z.region === 'ESP-extremadura')!;
    expect(madrid.alquiler).toBeGreaterThan(extremadura.alquiler);
    expect(madrid.compra).toBeGreaterThan(1.2 * extremadura.compra);
    expect(suma(zonas.map((z) => z.parte * z.alquiler))).toBeCloseTo(
      estado.vivienda.base.alquiler,
      3,
    );
  });

  it('una partida de antes la recibe al cargarse, y lo que ya está no se toca', () => {
    const partida = nueva();
    const antes = structuredClone(de(partida).vivienda);
    ponerVivienda(partida);
    expect(de(partida).vivienda).toEqual(antes);
    for (const estado of Object.values(partida.paises)) delete estado.vivienda;
    ponerVivienda(partida);
    expect(de(partida).vivienda).toEqual(antes);
  });
});

describe('el alquiler sube donde faltan viviendas', () => {
  it('si llega mucha gente, sube, y se nota en todo', () => {
    const [normal, llena] = [nueva(), nueva()];
    const { demografia: d } = de(llena);
    for (const quienes of [d.h, d.m]) quienes.forEach((n, k) => (quienes[k] = 1.12 * n));
    for (const p of [normal, llena]) pasar(p, 36);
    expect(pesoDelAlquiler(de(llena))).toBeGreaterThan(1.1 * pesoDelAlquiler(de(normal)));
    expect(popularidadPorVivienda(de(llena))).toBeLessThan(popularidadPorVivienda(de(normal)));
    const { vivienda: v, presupuesto } = de(llena);
    expect(v.hijos).toBeLessThan(1);
    expect(v.malestar).toBeGreaterThan(0);
    expect(presupuesto.efectos!.vivienda).toBeGreaterThan(0);
    expect(presupuesto.servicios!.casas!.vivienda).toBeLessThan(0);
    expect(v.sinHogar).toBeGreaterThan(de(normal).vivienda.sinHogar);
    // (Y las empresas construyen más, pero no llegan a tiempo.)
    expect(v.construyen).toBeGreaterThan(1.2 * de(normal).vivienda.construyen);
  });

  it('la gente deja las regiones donde más sube', () => {
    const partida = nueva('ESP');
    const estado = de(partida);
    const k = zonasDe(estado).indexOf(MADRID);
    estado.vivienda.casas[k] = Math.round(0.85 * estado.vivienda.casas[k]!);
    pasar(partida, 24);
    const { casas } = estado.territorio!;
    expect(casas![MADRID]).toBeLessThan(-0.02);
    expect(Math.max(...Object.values(casas!))).toBeGreaterThan(0);
  });
});

describe('lo que se decide', () => {
  it('limitar mucho el alquiler lo baja enseguida, y con los años deja menos viviendas', () => {
    const [nada, duro] = [nueva(), nueva()];
    expect(cambiar(duro, { limite: 3 })).not.toBeNull();
    const peso = (p: Partida): number => pesoDelAlquiler(de(p));
    for (const p of [nada, duro]) pasar(p, 12);
    const alPrincipio = peso(duro) - peso(nada);
    expect(alPrincipio).toBeLessThan(-0.02);
    for (const p of [nada, duro]) pasar(p, 180, 12);
    expect(suma(disponibles(de(duro)))).toBeLessThan(0.97 * suma(disponibles(de(nada))));
    expect(peso(duro) - peso(nada)).toBeGreaterThan(alPrincipio + 0.02);
  });

  it('las ayudas alivian a los inquilinos, cuestan cada año y suben el alquiler', () => {
    const [nada, con] = [nueva(), nueva()];
    cambiar(con, { ayuda: 3 });
    for (const p of [nada, con]) pasar(p, 36);
    expect(pesoDelAlquiler(de(con))).toBeLessThan(pesoDelAlquiler(de(nada)));
    const alquiler = (p: Partida): number => media(partesDe(de(p)), de(p).vivienda.alquiler);
    expect(alquiler(con)).toBeGreaterThan(alquiler(nada));
    expect(de(con).presupuesto.transversales.vivienda).toBeGreaterThan(0);
    expect(de(nada).presupuesto.transversales.vivienda).toBeUndefined();
  });

  it('limitar los pisos turísticos da viviendas y quita ventas a los comercios', () => {
    const [nada, con] = [nueva('ESP'), nueva('ESP')];
    cambiar(con, { turismo: 3 });
    for (const p of [nada, con]) pasar(p, 120);
    expect(suma(disponibles(de(con)))).toBeGreaterThan(suma(disponibles(de(nada))));
    expect(fotoDeVivienda(de(con)).comercio).toBeLessThan(-0.003);
    expect(fotoDeVivienda(de(nada)).comercio).toBeCloseTo(0, 3);
  });

  it('dejar construir más baja el alquiler y daña el medio ambiente', () => {
    const [nada, con] = [nueva(), nueva()];
    cambiar(con, { suelo: 2 });
    for (const p of [nada, con]) pasar(p, 96);
    expect(pesoDelAlquiler(de(con))).toBeLessThan(pesoDelAlquiler(de(nada)));
    expect(de(con).presupuesto.servicios!.casas!.medioambiente).toBeLessThan(0);
  });

  it('un albergue quita de la calle; una vivienda, además, saca de no tener hogar, y cuesta más', () => {
    const [nada, albergues, casas] = [nueva(), nueva(), nueva()];
    cambiar(albergues, { techo: 'albergues' });
    cambiar(casas, { techo: 'vivienda' });
    for (const p of [nada, albergues, casas]) pasar(p, 36);
    const v = (p: Partida) => de(p).vivienda;
    expect(enLaCalle(v(albergues))).toBeLessThan(0.5 * enLaCalle(v(nada)));
    expect(v(casas).sinHogar).toBeLessThan(0.75 * v(albergues).sinHogar);
    expect(v(casas).gasto).toBeGreaterThan(v(albergues).gasto!);
  });

  it('las condiciones dicen lo que cuesta, y quitar una ayuda gusta menos de lo que gustó', () => {
    const partida = nueva();
    const pone = condicionesDeVivienda(de(partida), { ayuda: 2 });
    expect(pone.alAnio).toBeGreaterThan(0);
    expect(pone.popularidad).toBeGreaterThan(0);
    cambiar(partida, { ayuda: 2 });
    const quita = condicionesDeVivienda(de(partida), { ayuda: 0 });
    expect(quita.alAnio).toBeLessThan(0);
    expect(quita.popularidad).toBeLessThan(-pone.popularidad);
    expect(cambioDeVivienda(de(partida), { ayuda: 2 })).toBeNull();
    expect(cambioDeVivienda(de(partida), { ayuda: 9 as 3 })).toBeNull();
    // (Limitar el alquiler asusta a quien invierte.)
    expect(condicionesDeVivienda(de(partida), { limite: 3 }).confianza).toBeLessThan(-3);
  });

  it('la previsión no toca la partida y dice lo mismo que pasa después', () => {
    const partida = nueva();
    const antes = structuredClone(de(partida).vivienda);
    const [cinco] = preverVivienda(de(partida), { suelo: 1 }, [5], partida.fecha);
    expect(de(partida).vivienda).toEqual(antes);
    cambiar(partida, { suelo: 1 });
    pasar(partida, 60);
    expect(Math.abs(pesoDelAlquiler(de(partida)) - cinco!.alquiler)).toBeLessThan(0.02);
  });
});

describe('la vivienda pública', () => {
  it('se construye como las demás obras, cuesta dinero y baja el alquiler de su región', () => {
    const [nada, con] = [nueva('ESP'), nueva('ESP')];
    expect(INFRA.viviendas.ministerio).toBe('vivienda');
    const maximo = maximoDeViviendas(de(con), MADRID);
    const pedido = {
      que: 'viviendas',
      region: MADRID,
      edificios: maximo,
      ritmo: 'normal',
    } as const;
    const c = condicionesDeObra(de(con), 'construir', pedido);
    expect(c.coste).toBeGreaterThan(1e8);
    expect(c.plazas).toBe(maximo * viviendasDeUna(de(con)));
    expect(decidirObra(con, 'ESP', { tipo: 'construir', ...pedido })).not.toBeNull();
    // (Al acabar, son viviendas en las que se puede vivir.)
    const k = zonasDe(de(con)).indexOf(MADRID);
    de(con).infraestructuras.redes.viviendas.cap[k]! += c.plazas;
    for (const p of [nada, con]) pasar(p, 36);
    expect(de(con).vivienda.alquiler[k]).toBeLessThan(0.97 * de(nada).vivienda.alquiler[k]!);
  });

  it('venderla da dinero una vez, y la región se queda sin ella', () => {
    const partida = nueva('ESP');
    const estado = de(partida);
    const k = zonasDe(estado).indexOf(MADRID);
    const c = condicionesDeVenta(estado, MADRID, 0.3);
    const [tesoreria, publicas] = [
      estado.tesoreria,
      estado.infraestructuras.redes.viviendas.cap[k]!,
    ];
    const hecho = decidirVivienda(partida, 'ESP', { vende: { region: MADRID, parte: 0.3 } })!;
    expect(hecho.vivienda).toEqual({ vende: c.cuantas, region: MADRID });
    expect(estado.tesoreria).toBe(tesoreria + c.ingreso);
    expect(estado.infraestructuras.redes.viviendas.cap[k]).toBe(publicas - c.cuantas);
    // (Sin sus alquileres, el Estado ingresa menos cada año.)
    expect(estado.presupuesto.transversales.vivienda).toBeGreaterThan(0);
    expect(titularDe(hecho)).toContain('Madrid');
    expect(cifrasDe(hecho).map((x) => x.id)).toContain('viviendasVendidas');
    expect(decidirVivienda(partida, 'ESP', { vende: { region: 'otra', parte: 0.3 } })).toBeNull();
    expect(decidirVivienda(partida, 'ESP', { vende: { region: MADRID, parte: -1 } })).toBeNull();
  });
});

describe('cada mes', () => {
  it('el Gobierno decide, y se cuenta en las noticias', () => {
    const partida = nueva('ESP');
    const accion = { tipo: 'vivienda', accion: { cambio: { limite: 2 } } } as const;
    expect(decidirGobierno(partida, accion, crearAzar(1))).toBe(true);
    expect(decidirGobierno(partida, accion, crearAzar(1))).toBe(false);
    const hecho = de(partida).historial!.at(-1)!;
    expect(hecho.vivienda).toEqual({ limite: [0, 2] });
    expect(titularDe(hecho)).toBe('ESP limita más el precio del alquiler');
  });

  it('los demás países hacen algo si el alquiler sube mucho', () => {
    const partida = nueva('ESP');
    const estado = de(partida, 'GBR');
    estado.vivienda.alquiler = estado.vivienda.alquiler.map((n) => 1.5 * n);
    const antes = estado.infraestructuras.obras.length;
    sistemaVivienda([{ ritmo: 'mensual', fecha: '2010-02-01' }] as never, partida, siempre);
    const { limite, suelo, turismo, ayuda } = estado.vivienda;
    const obras = estado.infraestructuras.obras.length - antes;
    expect(obras + suma([limite ?? 0, suelo ?? 0, turismo ?? 0, ayuda ?? 0])).toBeGreaterThan(0);
  });

  it('las cuentas cuadran después de diez años en todos los países', () => {
    const partida = nueva('ESP');
    const azar = crearAzar(3);
    for (let k = 1; k <= 120; k++) {
      partida.fecha = mes(k);
      sistemaVivienda([{ ritmo: 'mensual', fecha: mes(k) }] as never, partida, azar);
    }
    for (const [id, estado] of Object.entries(partida.paises)) {
      const e = estado as Estado;
      const { vivienda: v } = e;
      expect(
        v.alquiler.every((n) => n > 0.01 && n < 0.9),
        id,
      ).toBe(true);
      expect(
        v.casas.every((n) => Number.isFinite(n) && n >= 0),
        id,
      ).toBe(true);
      expect(v.sinHogar, id).toBeGreaterThanOrEqual(0);
      expect(suma(hogaresDe(e)) / suma(disponibles(e)), id).toBeLessThan(1.6);
    }
  });
});
