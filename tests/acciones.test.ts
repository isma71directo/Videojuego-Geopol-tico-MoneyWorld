/** Las acciones de cada ministerio: el catálogo y lo que hacen (tarea f33-t1). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import es from '../src/i18n/es.json';
import {
  avanzarEnCurso,
  ocurrir,
  probabilidadAlMes,
  TIPOS,
  type PaisConDatos,
} from '../src/sim/acontecimientos';
import {
  cambiarAccion,
  costeDe,
  decidirAccion,
  dineroDisponible,
  efectosSegun,
  impedimentoAccion,
  ordenarAccion,
  preverAccion,
  retirarAccion,
  sistemaAcciones,
  type PedidoAccion,
} from '../src/sim/acciones';
import {
  ACCION,
  ACCIONES,
  accionesDe,
  enMarcha,
  type EfectosAccion,
  type LugarAccion,
  type TipoAccion,
} from '../src/sim/acciones-datos';
import { crearAzar, type Azar } from '../src/sim/azar';
import { sumarDias, sumarMeses } from '../src/sim/efectos';
import { presupuestoEnVigor } from '../src/sim/hacienda';
import { crearMotor } from '../src/sim/motor';
import { crearPartida, type Partida } from '../src/sim/partida';
import { opinionDelMinistro } from '../src/sim/opinion-ministro';
import { personaDe } from '../src/sim/personas';
import { MINISTERIOS, type Ministerio } from '../src/sim/presupuesto';
import { calidadObjetivo } from '../src/sim/servicios';

const paises = JSON.parse(
  readFileSync(resolve('public/data/paises-2010.json'), 'utf8'),
) as ConjuntoPaises;

let partida: Partida;
let pais: PaisConDatos;
beforeEach(() => {
  partida = crearPartida(
    { paisId: 'ESP', dificultad: 'realista', eventosHistoricos: true, semilla: 5 },
    paises.paises,
  );
  pais = partida.paises.ESP as PaisConDatos;
});

/** Con la suerte que se diga. */
const suerte = (normal: number): Azar => ({
  ...crearAzar(3),
  normal: () => normal,
  probabilidad: () => true,
});
const pedir = (accion: TipoAccion, cambios: Partial<PedidoAccion> = {}): PedidoAccion => ({
  accion,
  tamano: 1,
  dura: NaN,
  ...cambios,
});
const ordenar = (accion: TipoAccion, cambios?: Partial<PedidoAccion>) =>
  ordenarAccion(partida, 'ESP', pedir(accion, cambios))!;
/** Pasan los días (y los meses) hasta una fecha, solo con lo de las acciones. */
function pasar(hasta: string, azar: Azar): void {
  while (partida.fecha < hasta) {
    partida.fecha = sumarDias(partida.fecha, 1);
    const { fecha } = partida;
    if (fecha.endsWith('-01')) {
      avanzarEnCurso(pais);
      sistemaAcciones([{ ritmo: 'mensual', fecha }], partida, azar);
    }
    sistemaAcciones([{ ritmo: 'diario', fecha }], partida, azar);
  }
}
const servicio = (m: 'sanidad' | 'energia' | 'interior'): number =>
  calidadObjetivo(pais.presupuesto.servicios!, pais.presupuesto, pais.economia, m);
const region = (cambios: Partial<LugarAccion> = {}): LugarAccion => ({
  id: 'ESP-andalucia',
  nombre: 'Andalucía',
  parte: 0.18,
  renta: 1,
  ...cambios,
});
/** ¿Empeora algo? (Más paro o más precios también es peor.) */
const empeora = (e: EfectosAccion): boolean =>
  [e.popularidad, e.servicio, e.confianza, e.produccion, e.ingresos].some((x) => (x ?? 0) < 0) ||
  (e.paro ?? 0) > 0 ||
  (e.precios ?? 0) > 0;

describe('el catálogo', () => {
  it('cada ministerio tiene varias acciones de cada clase, con su nombre y su explicación', () => {
    const textos = es.juego.acciones.tipos as Record<string, { nombre: string; que: string }>;
    for (const m of MINISTERIOS) {
      const clases = accionesDe(m).map((a) => ACCION[a].clase);
      expect(clases.length, m).toBeGreaterThanOrEqual(5);
      expect(new Set(clases).size, m).toBe(4);
    }
    expect(Object.keys(textos).sort()).toEqual([...ACCIONES].sort());
    for (const a of ACCIONES) {
      expect(textos[a]!.nombre && textos[a]!.que, a).toBeTruthy();
      for (const suceso of [
        ...Object.keys(ACCION[a].previene ?? {}),
        ...(ACCION[a].cuando ?? []),
        ...(ACCION[a].deriva ? [ACCION[a].deriva!] : []),
      ]) {
        expect(TIPOS, a).toContain(suceso);
      }
      expect(
        Object.keys(ACCION[a].da.otros ?? {}).every((m) => MINISTERIOS.includes(m as never)),
      ).toBe(true);
    }
    expect(new Set(Object.values(textos).map((x) => x.nombre)).size).toBe(ACCIONES.length);
  });

  it('nada es gratis: todas cuestan dinero y, si salen mal o duran demasiado, empeoran algo', () => {
    for (const a of ACCIONES) {
      const d = ACCION[a];
      expect(costeDe(pais, pedir(a, { dura: 30 })), a).toBeGreaterThan(0);
      if (d.clase === 'intervencion') expect(empeora(d.desgasta!) || empeora(d.da), a).toBe(true);
      else expect(empeora(efectosSegun(a, 'mal')), a).toBe(true);
    }
  });
});

describe('antes de ordenar', () => {
  it('se ve lo que cuesta, cómo puede salir y lo que cambia', () => {
    const p = preverAccion(partida, 'ESP', pedir('vacunacion'))!;
    expect(p.coste).toBeGreaterThan(1e8);
    expect(p.alAnio).toBe(0);
    expect(p.sale!.bien + p.sale!.regular + p.sale!.mal).toBeCloseTo(1);
    expect(p.efectos.bien.popularidad!).toBeGreaterThan(p.efectos.regular.popularidad!);
    expect(p.efectos.mal.popularidad!).toBeLessThan(0);
    expect(p.previene.epidemia!).toBeLessThan(1);
    expect(p.acaba).toBe(sumarDias(partida.fecha, 60));
    const programa = preverAccion(partida, 'ESP', pedir('contratarMedicos'))!;
    expect(programa.coste).toBe(0);
    expect(programa.alAnio).toBeGreaterThan(1e9);
    expect(programa.porElDinero).toBeGreaterThan(0);
  });

  it('más grande cuesta más de lo que da y arriesga más; más deprisa, también', () => {
    const prever = (cambios: Partial<PedidoAccion>) =>
      preverAccion(partida, 'ESP', pedir('vacunacion', cambios))!;
    const normal = prever({});
    const doble = prever({ tamano: 2 });
    expect(doble.coste / normal.coste).toBeGreaterThan(2);
    const gana = doble.efectos.bien.servicio! / normal.efectos.bien.servicio!;
    expect(gana).toBeGreaterThan(1.5);
    expect(gana).toBeLessThan(2);
    expect(doble.sale!.mal).toBeGreaterThan(normal.sale!.mal);
    const deprisa = prever({ dura: 20 });
    expect(deprisa.sale!.mal).toBeGreaterThan(normal.sale!.mal);
    expect(deprisa.coste).toBeLessThan(normal.coste);
  });

  it('en una región cuesta su parte; si es pobre se nota más y si es rica gana más la economía', () => {
    const prever = (lugar?: LugarAccion) =>
      preverAccion(partida, 'ESP', pedir('cohesion', lugar ? { lugar } : {}))!;
    const pais = prever();
    const media = prever(region());
    expect(media.alAnio / pais.alAnio).toBeCloseTo(0.19, 1);
    expect(media.efectos.bien.servicio! / pais.efectos.bien.servicio!).toBeCloseTo(0.18, 2);
    const pobre = prever(region({ renta: 0.6 }));
    const rica = prever(region({ renta: 1.6 }));
    expect(pobre.alAnio).toBeLessThan(rica.alAnio);
    expect(pobre.efectos.bien.servicio!).toBeGreaterThan(rica.efectos.bien.servicio!);
    expect(pobre.efectos.bien.produccion!).toBeLessThan(rica.efectos.bien.produccion!);
    // (Y una cosa puede hacerse a la vez en dos regiones, pero no dos veces en la misma.)
    ordenar('cohesion', { lugar: region() });
    const otra = pedir('cohesion', { lugar: region({ id: 'ESP-galicia', nombre: 'Galicia' }) });
    expect(impedimentoAccion(partida, 'ESP', otra)).toBeNull();
    for (const p of [pedir('cohesion', { lugar: region() }), pedir('cohesion')])
      expect(impedimentoAccion(partida, 'ESP', p)).toBe('enMarcha');
  });

  it('el único límite es el dinero', () => {
    const suyo = pais.presupuesto.tesoro;
    expect(impedimentoAccion(partida, 'ESP', pedir('contratarMedicos'))).toBeNull();
    pais.tesoreria = 0;
    suyo.abierto = false;
    expect(dineroDisponible(pais)).toBe(0);
    expect(impedimentoAccion(partida, 'ESP', pedir('contratarMedicos'))).toBe('dinero');
    expect(ordenarAccion(partida, 'ESP', pedir('contratarMedicos'))).toBeNull();
    // (Mientras los mercados presten, se puede pagar con deuda.)
    suyo.abierto = true;
    expect(ordenarAccion(partida, 'ESP', pedir('contratarMedicos'))).not.toBeNull();
  });
});

describe('una operación', () => {
  it('se paga al ordenarla y al acabar se ve cómo ha salido', () => {
    const { tesoreria, popularidad } = pais;
    const { coste } = preverAccion(partida, 'ESP', pedir('vacunacion'))!;
    const antes = pais.presupuesto.servicios!.calidad.sanidad;
    const accion = ordenar('vacunacion');
    expect(pais.tesoreria).toBeCloseTo(tesoreria - coste, -3);
    expect(pais.historial!.at(-1)).toMatchObject({ tipo: 'accionOrdenada', accion: 'vacunacion' });
    pasar(accion.hasta!, suerte(3));
    expect(accion).toMatchObject({ resultado: 'bien', termina: accion.hasta });
    expect(pais.popularidad).toBeGreaterThan(popularidad);
    expect(pais.presupuesto.servicios!.calidad.sanidad).toBeGreaterThan(antes);
    expect(pais.historial!.at(-1)).toMatchObject({ tipo: 'accionTerminada', resultado: 'bien' });
  });

  it('si sale mal, enfada, empeora el servicio y puede provocar algo peor', () => {
    const { popularidad } = pais;
    const antes = pais.presupuesto.servicios!.calidad.interior;
    const accion = ordenar('redada');
    pasar(accion.hasta!, suerte(-3));
    expect(accion.resultado).toBe('mal');
    expect(pais.popularidad).toBeLessThan(popularidad);
    expect(pais.presupuesto.servicios!.calidad.interior).toBeLessThan(antes);
    expect(partida.previstos!.some((p) => p.tipo === 'disturbios' && p.pais === 'ESP')).toBe(true);
  });

  it('protege durante un año de lo que trata de evitar', () => {
    const riesgo = () => probabilidadAlMes('epidemia', 'ESP', pais);
    const antes = riesgo();
    const accion = ordenar('vacunacion');
    expect(riesgo()).toBeLessThan(antes);
    pasar(sumarMeses(accion.hasta!, 6), suerte(3));
    expect(riesgo()).toBeLessThan(0.8 * antes);
    pasar(sumarMeses(accion.hasta!, 13), suerte(3));
    expect(pais.prevencion?.epidemia).toBeUndefined();
  });

  it('repetir hace menos, y la gente se acostumbra a los anuncios', () => {
    const primera = preverAccion(partida, 'ESP', pedir('listasDeEspera'))!.efectos.bien;
    const otra = preverAccion(partida, 'ESP', pedir('repararColegios'))!.efectos.bien;
    const accion = ordenar('listasDeEspera');
    pasar(accion.hasta!, suerte(3));
    const segunda = preverAccion(partida, 'ESP', pedir('listasDeEspera'))!.efectos.bien;
    expect(segunda.servicio!).toBeLessThan(0.7 * primera.servicio!);
    const despues = preverAccion(partida, 'ESP', pedir('repararColegios'))!.efectos.bien;
    expect(despues.servicio).toBeCloseTo(otra.servicio!);
    expect(despues.popularidad!).toBeLessThan(0.9 * otra.popularidad!);
    // Ordenarlo todo no da popularidad sin fin.
    pais.tesoreria = 1e12;
    for (const a of ACCIONES) if (ACCION[a].clase === 'operacion') ordenar(a);
    const { popularidad } = pais;
    pasar(sumarDias(partida.fecha, 240), suerte(3));
    expect(pais.popularidad - popularidad).toBeLessThan(15);
  });
});

describe('un programa', () => {
  it('se paga cada mes con el presupuesto de su ministerio y mejora su servicio', () => {
    const { programas } = pais.presupuesto.ministerios.sanidad;
    const antes = servicio('sanidad');
    const decidido = (partida.presupuestoDecidido = presupuestoEnVigor(pais.presupuesto));
    const preparado = decidido.ministerios.sanidad.programas;
    const accion = ordenar('contratarMedicos');
    expect(pais.presupuesto.ministerios.sanidad.programas).toBeCloseTo(programas + accion.alAnio);
    // (Y en el presupuesto que ya estaba preparado para el año que viene.)
    expect(decidido.ministerios.sanidad.programas).toBeCloseTo(preparado + accion.alAnio);
    expect(servicio('sanidad')).toBeGreaterThan(antes + 1);
    pasar(sumarMeses(partida.fecha, 9), suerte(3));
    expect(accion.resultado).toBe('bien');
    expect(accion.gastado).toBeCloseTo((accion.alAnio * 9) / 12, -6);
    expect(servicio('sanidad')).toBeGreaterThan(antes + 4);
    expect(enMarcha(accion)).toBe(true);
  });

  it('se amplía, se reduce y se cancela; cancelarlo enfada y devuelve el gasto', () => {
    const { programas } = pais.presupuesto.ministerios.sanidad;
    const accion = ordenar('contratarMedicos');
    const { alAnio } = accion;
    expect(cambiarAccion(partida, 'ESP', accion.id, 1.5)).toBe(true);
    expect(accion.alAnio).toBeGreaterThan(1.5 * alAnio);
    expect(pais.presupuesto.ministerios.sanidad.programas).toBeCloseTo(programas + accion.alAnio);
    const { popularidad } = pais;
    expect(cambiarAccion(partida, 'ESP', accion.id, 0.5)).toBe(true);
    expect(pais.popularidad).toBeLessThan(popularidad);
    const antes = pais.popularidad;
    expect(retirarAccion(partida, 'ESP', accion.id)).toBe(true);
    expect(pais.popularidad).toBeLessThan(antes);
    expect(pais.presupuesto.ministerios.sanidad.programas).toBeCloseTo(programas);
    expect(accion).toMatchObject({ retirada: true, termina: partida.fecha });
    expect(retirarAccion(partida, 'ESP', accion.id)).toBe(false);
  });

  it('si sale mal, cuesta lo mismo y la economía pierde', () => {
    const { pib } = pais.economia;
    const accion = ordenar('renovarMaquinaria');
    pasar(sumarMeses(partida.fecha, 30), suerte(-3));
    expect(accion.resultado).toBe('mal');
    expect(pais.economia.pib).toBeLessThan(pib);
    expect(accion.gastado).toBeGreaterThan(2 * accion.alAnio);
  });
});

describe('una intervención', () => {
  it('gusta al principio, desgasta mientras dura y, al retirarla, los precios rebotan', () => {
    const { popularidad } = pais;
    const { pib } = pais.economia;
    const red = servicio('energia');
    const accion = ordenar('toparLuz', { dura: 0 });
    expect(accion.hasta).toBeUndefined();
    expect(pais.popularidad).toBeGreaterThan(popularidad + 1);
    expect(pais.economia.preciosPendientes!).toBeLessThan(0);
    pasar(sumarMeses(partida.fecha, 24), suerte(0));
    expect(enMarcha(accion)).toBe(true);
    expect(pais.economia.pib).toBeLessThan(0.998 * pib);
    pais.presupuesto.ministerios.energia.programas -= accion.alAnio;
    expect(servicio('energia')).toBeLessThan(red - 5);
    pais.presupuesto.ministerios.energia.programas += accion.alAnio;
    expect(pais.prevencion!.apagon!).toBeGreaterThan(1.2);
    const antes = pais.popularidad;
    pais.economia.preciosPendientes = 0;
    expect(retirarAccion(partida, 'ESP', accion.id)).toBe(true);
    expect(pais.popularidad).toBeLessThan(antes - 1);
    expect(pais.economia.preciosPendientes).toBeGreaterThan(0);
    expect(pais.prevencion).toBeUndefined();
  });
});

describe('una emergencia', () => {
  const inundar = (intensidad = 4) =>
    ocurrir(partida, {
      tipo: 'inundacion',
      pais: 'ESP',
      fecha: partida.fecha,
      lugar: 0.4,
      intensidad,
    })!;

  it('solo se puede ordenar cuando ha pasado algo, y una vez', () => {
    expect(impedimentoAccion(partida, 'ESP', pedir('ejercitoAyuda'))).toBe('sinMotivo');
    const hecho = inundar();
    const accion = ordenar('ejercitoAyuda');
    expect(accion.hecho).toBe(hecho.id);
    pasar(sumarDias(accion.hasta!, 1), suerte(3));
    expect(impedimentoAccion(partida, 'ESP', pedir('ejercitoAyuda'))).toBe('yaHecha');
    pasar(sumarDias(hecho.fecha, 60), suerte(3));
    expect(impedimentoAccion(partida, 'ESP', pedir('ejercitoAyuda'))).toBe('sinMotivo');
  });

  it('si sale bien, se recupera antes lo perdido; si sale mal, no', () => {
    const conSuerte = (normal: number): number => {
      partida = crearPartida(
        { paisId: 'ESP', dificultad: 'realista', eventosHistoricos: true, semilla: 5 },
        paises.paises,
      );
      pais = partida.paises.ESP as PaisConDatos;
      inundar();
      const accion = ordenar('ejercitoAyuda');
      const { pib } = pais.economia;
      sistemaAcciones([{ ritmo: 'diario', fecha: accion.hasta! }], partida, suerte(normal));
      return pais.economia.pib / pib;
    };
    expect(conSuerte(3)).toBeGreaterThan(1.0001);
    expect(conSuerte(-3)).toBeCloseTo(1, 6);
  });

  it('parar el país tiene un precio mientras dura, y luego vuelve', () => {
    ocurrir(partida, {
      tipo: 'epidemia',
      pais: 'ESP',
      fecha: partida.fecha,
      lugar: 0.2,
      intensidad: 3,
    });
    const { pib } = pais.economia;
    const accion = ordenar('cuarentena');
    expect(pais.economia.pib).toBeLessThan(0.997 * pib);
    sistemaAcciones([{ ritmo: 'diario', fecha: accion.hasta! }], partida, suerte(-3));
    expect(pais.economia.pib).toBeCloseTo(pib, -3);
  });
});

describe('lo que opina el ministro', () => {
  const opina = (accion: TipoAccion, cambios?: Partial<PedidoAccion>) =>
    opinionDelMinistro(partida, 'ESP', preverAccion(partida, 'ESP', pedir(accion, cambios))!)!;
  /** Un ministro con esas ideas (de −2, izquierda, a 2, derecha) y esa competencia. */
  const nombrar = (m: Ministerio, ideas: number, competencia: number): void => {
    const semilla = Array.from({ length: 500 }, (_, i) => i).find(
      (n) => personaDe('ESP', n).ideologia === ideas,
    )!;
    Object.assign(pais.gabinete!.ministros[m], { semilla, competencia, desde: '2009-01-01' });
  };

  it('según sus ideas, sus cuentas y lo que hace falta; pero siempre obedece', () => {
    nombrar('trabajo', 2, 80);
    expect(opina('prohibirDespidos')).toMatchObject({ acuerdo: 'contra' });
    expect(opina('prohibirDespidos').motivos).toContain('otrasIdeas');
    expect(ordenar('prohibirDespidos')).not.toBeNull();
    nombrar('trabajo', -2, 40);
    expect(opina('prohibirDespidos').acuerdo).toBe('favor');
    // (Uno competente avisa de lo que desgasta, aunque le guste.)
    nombrar('trabajo', -2, 80);
    expect(opina('prohibirDespidos').motivos).toContain('desgaste');
    ocurrir(partida, {
      tipo: 'huelga',
      pais: 'ESP',
      fecha: partida.fecha,
      lugar: 0,
      intensidad: 3,
    });
    expect(opina('mediacionLaboral').motivos).toContain('haceFalta');
  });

  it('en todos los ministerios tiene algo que decir', () => {
    for (const a of ACCIONES) expect(opina(a).motivos.length, a).toBeLessThanOrEqual(2);
    const veces = new Set(ACCIONES.map((a) => opina(a).acuerdo));
    expect([...veces].sort()).toEqual(['contra', 'dudas', 'favor']);
  });
});

describe('las órdenes', () => {
  it('llegan al motor, que devuelve cómo queda el país', () => {
    const motor = crearMotor({ sistemas: [sistemaAcciones] });
    motor.atender({ tipo: 'empezar', partida });
    const orden = { tipo: 'ordenar' as const, pedido: pedir('discursoNacion') };
    const respuesta = motor.atender({ tipo: 'accion', orden });
    expect(respuesta.find((m) => m.tipo === 'gobierno')).toBeDefined();
    expect(motor.partida!.paises.ESP!.acciones).toHaveLength(1);
    expect(motor.atender({ tipo: 'accion', orden })).toEqual([]);
  });

  it('un pedido imposible se ajusta a los límites, y uno que no existe se rechaza', () => {
    const accion = ordenar('vacunacion', { tamano: 99, dura: 9999 });
    expect(accion.tamano).toBe(2);
    expect(accion.hasta).toBe(sumarDias(partida.fecha, 120));
    expect(ordenarAccion(partida, 'ESP', pedir('nada' as TipoAccion))).toBeNull();
    expect(decidirAccion(partida, { tipo: 'retirar', id: accion.id })).toBe(false);
    expect(decidirAccion(partida, { tipo: 'cambiar', id: 'x', tamano: 1 })).toBe(false);
  });
});
