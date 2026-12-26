// @vitest-environment happy-dom
/** La inversión de otros países, los que se van y las fusiones (Fase 55): el motor. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { conDatos, ocurrir, probabilidadAlMes } from '../src/sim/acontecimientos';
import {
  atractivoDe,
  dineroQueLlega,
  FACTORES_ATRACTIVO,
  ordenDelMundo,
  porElEntorno,
  puntosDelAtractivo,
} from '../src/sim/atractivo';
import { crearAzar, type Azar } from '../src/sim/azar';
import config from '../src/sim/config/inversores.json';
import { decidirEmpresas, sistemaEmpresas } from '../src/sim/decidir-empresas';
import {
  conTodo,
  decidirInversores,
  empleosDelProyecto,
  lasDeLaOperacion,
  preverCampana,
  preverCierre,
  preverOfertas,
  preverOperacion,
  repartoDePaises,
  sistemaInversores,
  type AccionInversores,
  type ConTodo,
} from '../src/sim/decidir-inversores';
import { sistemaRamas } from '../src/sim/decidir-ramas';
import { sumarDias, sumarMeses } from '../src/sim/efectos';
import { cuentasDe, cuentasDeEmpresa, type Empresa } from '../src/sim/empresas';
import { empresasObjetivo } from '../src/sim/efectos-impuestos';
import { decidirGobierno } from '../src/sim/gobierno';
import { archivoDe, aTexto, deTexto } from '../src/sim/guardado';
import { esDeFuera, mirarElAtractivo, type Operacion, type Proyecto } from '../src/sim/inversores';
import { crearPartida, type Partida } from '../src/sim/partida';
import { abrirEmergencia, preverOpcion, responder } from '../src/sim/respuestas';
import { empezarFuera, ganasDeIrse, quienSeIria } from '../src/sim/traslados';

const { paises } = JSON.parse(
  readFileSync('public/data/paises-2010.json', 'utf8'),
) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
let semilla = 5550;
/** Unos cuantos países bastan: el del jugador y con quién comparar. */
const CUANTOS = ['ESP', 'DEU', 'POL', 'USA', 'MAR', 'SGP'];
function nueva(paisId = 'ESP', cuantos: string[] | null = CUANTOS): Partida {
  const partida = crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: semilla++ },
    paises,
    gobiernos,
  );
  if (cuantos)
    partida.paises = Object.fromEntries(
      [...new Set([paisId, ...cuantos])].map((id) => [id, partida.paises[id]!]),
    );
  return partida;
}
const de = (partida: Partida, id = partida.jugador.paisId): ConTodo => conTodo(partida, id)!;
/** Sin suerte ni para bien ni para mal; con `dado`, la suerte que se quiera. */
const quieto = (dado = 0.5, sale = false): Azar => ({
  ...crearAzar(1),
  siguiente: () => dado,
  probabilidad: () => sale,
  normal: (media = 0) => media,
});
const decidir = (partida: Partida, accion: AccionInversores, azar = quieto()) =>
  decidirInversores(partida, partida.jugador.paisId, accion, azar);
const pasar = (partida: Partida, meses: number, azar: Azar = quieto()): void => {
  for (let i = 0; i < meses; i++) {
    partida.fecha = sumarMeses(partida.fecha, 1);
    const { fecha } = partida;
    const pasos = [{ ritmo: 'diario', fecha } as never, { ritmo: 'mensual', fecha } as never];
    sistemaRamas(pasos, partida, azar);
    sistemaEmpresas(pasos, partida, azar);
    sistemaInversores(pasos, partida, azar);
  }
};
const proyecto = (partida: Partida, cambio: Partial<Proyecto> = {}): Proyecto =>
  (de(partida).inversores.proyecto = {
    de: 'DEU',
    nombre: 'Weber',
    forma: 0,
    rama: 'automocion',
    region: Object.keys(de(partida).territorio!.regiones)[0]!,
    desde: partida.fecha,
    hasta: sumarDias(partida.fecha, 75),
    produce: 1e9,
    invierte: 1.7e9,
    rivales: [
      ['POL', 60],
      ['MAR', 52],
    ],
    importa: 'suelo',
    ...cambio,
  });
const privada = (partida: Partida): Empresa =>
  de(partida).empresas.lista.find((e) => !e.estado && e.margen > 0.02)!;
const operacion = (partida: Partida, clase: Operacion['clase']): Operacion => {
  const e = privada(partida);
  const plazo = { desde: partida.fecha, hasta: sumarDias(partida.fecha, 60) };
  const quien = { nombre: 'Weber', forma: 1 };
  return (de(partida).inversores.operacion =
    clase === 'fusion'
      ? { clase, compra: e.id, vendida: '', ...quien, ...plazo }
      : { clase, vendida: e.id, de: 'DEU', ...quien, ...plazo });
};

describe('Lo que atrae un país a las empresas', () => {
  const mundo = nueva('ESP', null);
  it('va de 0 a 100, con un país normal en 50, y cada cosa dice lo que suma o resta', () => {
    const orden = ordenDelMundo(mundo);
    const medio = orden[Math.floor(orden.length / 2)]![1];
    expect(orden.length).toBeGreaterThan(200);
    expect(medio).toBeGreaterThan(44);
    expect(medio).toBeLessThan(56);
    for (const [id, nota] of orden) {
      expect(nota, id).toBeGreaterThanOrEqual(2);
      expect(nota, id).toBeLessThanOrEqual(98);
    }
    const puntos = puntosDelAtractivo(de(mundo));
    const suma = FACTORES_ATRACTIVO.reduce((n, f) => n + puntos[f], 50);
    expect(atractivoDe(de(mundo))).toBeCloseTo(suma, 0);
  });
  it('los países con buenas comunicaciones, orden y mercado atraen más que los pobres o en crisis', () => {
    const nota = (id: string): number => de(mundo, id).inversores.atractivo;
    expect(nota('SGP')).toBeGreaterThan(nota('ESP'));
    expect(nota('USA')).toBeGreaterThan(nota('VEN'));
    expect(nota('KOR')).toBeGreaterThan(nota('GRC'));
    expect(nota('ERI')).toBeLessThan(40);
    expect(dineroQueLlega(de(mundo, 'SGP'), 73) / de(mundo, 'SGP').economia.pib).toBeGreaterThan(
      dineroQueLlega(de(mundo, 'GRC'), 45) / de(mundo, 'GRC').economia.pib,
    );
  });
  it('sin cambiar nada, no mueve a ninguna empresa', () => {
    for (const id of ['ESP', 'NGA', 'JPN']) {
      const estado = de(mundo, id);
      const antes = empresasObjetivo(estado.presupuesto);
      mirarElAtractivo(estado, false);
      expect(estado.presupuesto.efectos?.entorno, id).toBeUndefined();
      expect(empresasObjetivo(estado.presupuesto), id).toBe(antes);
      expect(ganasDeIrse(estado), id).toBe(1);
    }
  });
});

describe('Por qué se van', () => {
  /** El atractivo tras dos años con algo cambiado. */
  const tras = (cambio: (estado: ConTodo) => void): ConTodo => {
    const partida = nueva('ESP', ['ESP']);
    const estado = de(partida);
    cambio(estado);
    for (let i = 0; i < 8; i++) mirarElAtractivo(estado, true);
    return estado;
  };
  it('con la energía el triple de cara, atrae menos, se van más y amenazan más con irse', () => {
    const cara = tras((e) => {
      e.energia!.precio!.industria *= 3;
    });
    expect(cara.inversores.atractivo).toBeLessThan(cara.inversores.base - 3);
    expect(cara.presupuesto.efectos!.entorno!).toBeLessThan(0);
    expect(empresasObjetivo(cara.presupuesto)).toBeLessThan(1);
    expect(ganasDeIrse(cara)).toBeGreaterThan(1.2);
  });
  it('con desorden, desconfianza y sueldos más caros por ley, también', () => {
    const revuelto = tras((e) => {
      e.popularidad = 8;
      e.presupuesto.servicios!.calidad.interior = 20;
      e.mercado!.prima += 9;
      e.economia.confianzaEmpresas = 50;
    });
    expect(revuelto.presupuesto.efectos!.entorno!).toBeLessThan(-0.004);
    const caro = tras((e) => {
      e.presupuesto.efectos!.costeLaboral = 5;
    });
    expect(caro.inversores.atractivo).toBeLessThan(caro.inversores.base);
  });
  it('quitar empresas a sus dueños sin pagar aleja a las demás', () => {
    const partida = nueva();
    const e = privada(partida);
    const antes = puntosDelAtractivo(de(partida)).trato;
    const pide = { hace: 'parte' as const, id: e.id, parte: 1, paga: false };
    decidirEmpresas(partida, 'ESP', { pide }, quieto());
    expect(puntosDelAtractivo(de(partida)).trato).toBeLessThan(antes);
  });
  it('y si mejora lo que atrae, llegan', () => {
    const mejor = tras((e) => {
      e.energia!.precio!.industria *= 0.4;
      e.educacion!.medios = Math.min(1, e.educacion!.medios + 0.25);
      e.popularidad = 85;
      e.mercado!.prima = 0;
      e.economia.confianzaEmpresas = 125;
    });
    expect(mejor.inversores.atractivo).toBeGreaterThan(mejor.inversores.base + 3);
    expect(mejor.presupuesto.efectos!.entorno!).toBeGreaterThan(0);
    expect(porElEntorno(50, 50)).toBe(0);
    expect(porElEntorno(0, 90)).toBe(config.entorno.maximo[0]);
  });
});

describe('Una gran empresa amenaza con irse', () => {
  const amenaza = () => {
    for (let i = 0; i < 40; i++) {
      const partida = nueva('ESP', ['ESP', 'SGP', 'USA', 'DEU', 'POL']);
      const estado = de(partida);
      estado.inversores.atractivo = 30;
      const hecho = ocurrir(partida, {
        tipo: 'traslado',
        pais: 'ESP',
        fecha: partida.fecha,
        lugar: i / 40,
        intensidad: 3,
      })!;
      if (hecho.empresa) {
        if (conDatos(estado)) abrirEmergencia(estado, hecho);
        return { partida, estado, hecho };
      }
    }
    throw new Error('Ninguna amenaza con irse');
  };
  it('es una del país, con el país al que se iría y el motivo', () => {
    const { estado, hecho } = amenaza();
    const { empresa } = hecho;
    expect(estado.empresas.lista.map((e) => e.id)).toContain(empresa!.id);
    expect(['SGP', 'USA', 'DEU', 'POL']).toContain(empresa!.a);
    expect(FACTORES_ATRACTIVO).toContain(empresa!.motivo);
    expect(empresa!.empleos).toBeGreaterThan(0);
  });
  it('si se va, cierra aquí, abre allí y su sector lo nota', () => {
    const { partida, estado, hecho } = amenaza();
    const { id, a, rama, nombre } = hecho.empresa!;
    expect(preverOpcion(estado as never, hecho, 'plantarse')!.riesgo).toBeGreaterThan(0.3);
    responder(partida, 'ESP', hecho.id, { opcion: 'plantarse' }, quieto(0.5, true));
    const [previsto] = partida.previstos!;
    expect(previsto!.empresa?.id).toBe(id);
    const seVa = ocurrir(partida, previsto!)!;
    expect(seVa.tipo).toBe('empresaSeVa');
    expect(seVa.popularidad).toBeLessThan(0);
    expect(estado.empresas.lista.some((e) => e.id === id)).toBe(false);
    expect(estado.empresas.huecos?.[rama]).toBeGreaterThan(0);
    const obra = de(partida, a!).empresas.obras!.find((o) => o.deFuera?.nombre === nombre)!;
    expect(obra.deFuera!.de).toBe('ESP');
    // Y al cabo de un par de años ya es una de las grandes de allí.
    pasar(partida, 27);
    const alli = de(partida, a!).empresas.lista.find((e) => e.nombre === nombre && e.de === 'ESP');
    expect(alli?.parte).toBeGreaterThan(0);
  });
  it('si se le da lo que pide, promete quedarse y no vuelve a pedirlo en años', () => {
    const { partida, estado, hecho } = amenaza();
    responder(partida, 'ESP', hecho.id, { opcion: 'pagar' }, quieto(0.5, false));
    const suya = estado.empresas.lista.find((e) => e.id === hecho.empresa!.id)!;
    expect(suya.promete! > sumarMeses(hecho.fecha, 48)).toBe(true);
    expect(hecho.coste).toBeGreaterThan(0);
    for (const e of estado.empresas.lista) e.promete = '2030-01-01';
    expect(quienSeIria(partida, 'ESP', 0.3, partida.fecha)).toBeNull();
  });
  it('pasa más si el país atrae menos que en 2010', () => {
    const partida = nueva();
    const estado = de(partida);
    if (!conDatos(estado)) throw new Error('Sin datos');
    const antes = probabilidadAlMes('traslado', 'ESP', estado);
    estado.inversores.sin = estado.inversores.baseSin - 12;
    expect(probabilidadAlMes('traslado', 'ESP', estado)).toBeCloseTo(3 * antes, 6);
  });
});

describe('Una empresa de fuera busca dónde abrir', () => {
  it('cada oferta sube la probabilidad, cuesta lo suyo y gusta menos a los demás', () => {
    const partida = nueva();
    proyecto(partida);
    const [nada, suelo, impuestos, dinero] = preverOfertas('ESP', de(partida));
    expect(suelo!.gana).toBeGreaterThan(nada!.gana);
    expect(dinero!.gana).toBeGreaterThan(suelo!.gana);
    expect(nada!.coste + nada!.alAnio).toBe(0);
    expect(dinero!.coste).toBeGreaterThan(suelo!.coste);
    expect(impuestos!.alAnio).toBeGreaterThan(0);
    expect(impuestos!.popularidad).toBeLessThan(0);
    const reparto = repartoDePaises('ESP', de(partida), 'suelo');
    expect(reparto.map(([id]) => id)).toEqual(['ESP', 'POL', 'MAR']);
    expect(reparto.reduce((n, [, p]) => n + p, 0)).toBeCloseTo(1, 9);
    expect(reparto[0]![1]).toBeCloseTo(suelo!.gana, 9);
  });
  it('vale más lo que más le importa', () => {
    const partida = nueva();
    proyecto(partida, { importa: 'suelo' });
    const suelo = preverOfertas('ESP', de(partida))[1]!.gana;
    proyecto(partida, { importa: 'dinero' });
    expect(preverOfertas('ESP', de(partida))[1]!.gana).toBeLessThan(suelo);
  });
  it('si elige el país, se paga lo prometido, construye y al abrir da empleo y produce más', () => {
    const partida = nueva();
    const estado = de(partida);
    const p = proyecto(partida, { rivales: [['MAR', 20]] });
    const promete = empleosDelProyecto('ESP', estado, p);
    expect(decidir(partida, { oferta: 'dinero' })?.tipo).toBe('proyectoOferta');
    expect(p.hasta).toBe(sumarDias(partida.fecha, 30));
    const antes = estado.tesoreria;
    partida.fecha = p.hasta;
    sistemaInversores([{ ritmo: 'diario', fecha: p.hasta } as never], partida, quieto(0.1));
    expect(estado.inversores.proyecto).toBeUndefined();
    expect(estado.tesoreria).toBeLessThan(antes);
    expect(estado.historial!.at(-1)!.tipo).toBe('proyectoGanado');
    pasar(partida, 27);
    const abre = estado.empresas.lista.find((e) => e.de === 'DEU' && e.nombre === 'Weber')!;
    expect(esDeFuera(abre)).toBe(true);
    const { empleos } = cuentasDeEmpresa(estado, abre, cuentasDe(estado, 'ESP'));
    expect(empleos).toBeGreaterThan(0.6 * promete);
    expect(empleos).toBeLessThan(1.5 * promete);
    expect(estado.ramas.mejoras!.automocion!.firmas!).toBeGreaterThan(0);
  });
  it('si elige otro, no se paga nada y abre allí', () => {
    const partida = nueva();
    const estado = de(partida);
    const p = proyecto(partida, { rivales: [['POL', 90]] });
    decidir(partida, { oferta: 'dinero' });
    const antes = estado.tesoreria;
    partida.fecha = p.hasta;
    sistemaInversores([{ ritmo: 'diario', fecha: p.hasta } as never], partida, quieto(0.9));
    expect(estado.tesoreria).toBe(antes);
    const hecho = estado.historial!.at(-1)!;
    expect(hecho.tipo).toBe('proyectoPerdido');
    expect(hecho.empresa!.a).toBe('POL');
    expect(de(partida, 'POL').empresas.obras!.some((o) => o.deFuera?.nombre === 'Weber')).toBe(
      true,
    );
  });
  it('la rebaja de impuestos cuesta cada año, y se acaba', () => {
    const partida = nueva();
    const estado = de(partida);
    const x = estado.empresas;
    const trato = { hasta: sumarMeses(partida.fecha, 30), anual: 4e8 };
    const datos = { nombre: 'Weber', forma: 0, rama: 'automocion' as const, de: 'DEU', trato };
    empezarFuera('ESP', estado, { ...datos, produce: 1e9 }, partida.fecha, quieto());
    x.obras![0]!.hasta = sumarMeses(partida.fecha, 1);
    pasar(partida, 3);
    const con = x.gasto ?? 0;
    pasar(partida, 30);
    expect(x.lista.find((e) => e.de)!.trato).toBeUndefined();
    expect(con - (x.gasto ?? 0)).toBeGreaterThan(2e8);
  });
  it('si ya tenía una fábrica en el país, crece la que había', () => {
    const partida = nueva();
    const estado = de(partida);
    const datos = { nombre: 'Weber', forma: 0, rama: 'automocion' as const, de: 'DEU' };
    for (let i = 0; i < 2; i++) {
      empezarFuera('ESP', estado, { ...datos, produce: 1e9 }, partida.fecha, quieto());
    }
    const [una] = estado.empresas.obras!;
    una!.hasta = sumarMeses(partida.fecha, 1);
    pasar(partida, 1);
    const suya = estado.empresas.lista.find((e) => e.de === 'DEU')!;
    const { parte } = suya;
    pasar(partida, 26);
    expect(estado.empresas.lista.filter((e) => e.de === 'DEU')).toHaveLength(1);
    expect(suya.parte).toBeGreaterThan(1.6 * parte);
  });
  it('rechazarla baja la confianza de las empresas', () => {
    const partida = nueva();
    proyecto(partida);
    const antes = de(partida).economia.confianzaEmpresas;
    expect(decidir(partida, { oferta: 'rechazar' })?.tipo).toBe('proyectoRechazado');
    expect(de(partida).inversores.proyecto).toBeUndefined();
    expect(de(partida).economia.confianzaEmpresas).toBeLessThan(antes);
  });
  it('sin pedir nada, llegan pocas: menos de dos al año, y más a quien más atrae', () => {
    const cuantas = (atractivo: number): number => {
      const partida = nueva('ESP', ['ESP', 'DEU', 'USA', 'POL', 'MAR']);
      const azar = crearAzar(77);
      let n = 0;
      for (let i = 0; i < 240; i++) {
        const estado = de(partida);
        estado.inversores.atractivo = atractivo;
        partida.fecha = sumarMeses('2010-01-01', i + 1);
        const antes = estado.inversores.proyecto;
        delete estado.inversores.operacion;
        const { fecha } = partida;
        const pasos = [{ ritmo: 'diario', fecha } as never, { ritmo: 'mensual', fecha } as never];
        sistemaInversores(pasos, partida, azar);
        if (estado.inversores.proyecto && estado.inversores.proyecto !== antes) n++;
        estado.empresas.obras = [];
      }
      return n;
    };
    const muchas = cuantas(68);
    const pocas = cuantas(32);
    expect(muchas).toBeLessThan(40);
    expect(pocas).toBeGreaterThan(0);
    expect(muchas).toBeGreaterThan(1.6 * pocas);
  });
});

describe('Salir a buscarlas', () => {
  it('cuesta dinero, dura un año y trae más donde el país encaja', () => {
    const partida = nueva();
    const estado = de(partida);
    const region = Object.keys(estado.territorio!.regiones)[0]!;
    const p = preverCampana('ESP', estado, { rama: 'automocion' }, partida.fecha);
    expect(p.no).toBeNull();
    expect(p.llega).toBeGreaterThan(0.2);
    expect(p.llega).toBeLessThan(0.95);
    const antes = estado.tesoreria;
    expect(decidir(partida, { campana: { rama: 'automocion', region } })).not.toBeNull();
    expect(antes - estado.tesoreria).toBeCloseTo(p.coste, 0);
    expect(preverCampana('ESP', estado, { rama: 'quimica' }, partida.fecha).no).toBe('ya');
    // La que llega es de ese sector y de esa región.
    pasar(partida, 1, { ...crearAzar(5), probabilidad: () => true });
    expect(estado.inversores.proyecto).toMatchObject({ rama: 'automocion', region, buscada: true });
    delete estado.inversores.proyecto;
    pasar(partida, 12);
    expect(estado.inversores.campana).toBeUndefined();
    expect(preverCampana('ESP', estado, { rama: 'quimica' }, partida.fecha).no).toBe('pronto');
    pasar(partida, 4);
    expect(preverCampana('ESP', estado, { rama: 'quimica' }, partida.fecha).no).toBeNull();
  });
  it('en un país que atrae poco, casi nadie viene', () => {
    const llega = (id: string): number => {
      const partida = nueva(id, [id]);
      return preverCampana(id, de(partida), { rama: 'automocion' }, partida.fecha).llega;
    };
    expect(llega('DEU')).toBeGreaterThan(2 * llega('ERI'));
  });
});

describe('Cerrar un sector a los de fuera', () => {
  it('gusta, sobre todo si es delicado, pero baja la confianza y el atractivo', () => {
    const partida = nueva();
    const estado = de(partida);
    const defensa = preverCierre(estado, 'defensa', true, partida.fecha);
    const textil = preverCierre(estado, 'textil', true, partida.fecha);
    expect(defensa.popularidad).toBeGreaterThan(textil.popularidad);
    expect(defensa.confianza).toBeLessThan(0);
    const antes = atractivoDe(estado);
    decidir(partida, { protege: { rama: 'defensa', cierra: true } });
    expect(atractivoDe(estado)).toBeLessThan(antes);
    expect(decidir(partida, { protege: { rama: 'defensa', cierra: false } })).toBeNull();
    partida.fecha = sumarMeses(partida.fecha, 13);
    expect(decidir(partida, { protege: { rama: 'defensa', cierra: false } })).not.toBeNull();
    expect(estado.inversores.protege).toBeUndefined();
  });
  it('echa a la que buscaba sitio en ese sector', () => {
    const partida = nueva();
    proyecto(partida, { rama: 'automocion' });
    decidir(partida, { protege: { rama: 'automocion', cierra: true } });
    expect(de(partida).inversores.proyecto).toBeUndefined();
  });
});

describe('Fusiones y compras', () => {
  it('autorizar una fusión da más beneficio, pero sobran empleos y suben los precios', () => {
    const partida = nueva();
    const estado = de(partida);
    const o = operacion(partida, 'fusion');
    const { compra } = lasDeLaOperacion(estado, o)!;
    const [autorizar, condiciones, bloquear] = preverOperacion('ESP', estado);
    expect(autorizar!.empleos).toBeLessThan(0);
    expect(autorizar!.precios).toBeGreaterThan(0);
    expect(autorizar!.popularidad).toBeLessThan(0);
    expect(condiciones!.empleos).toBe(0);
    expect(condiciones!.margen).toBeLessThan(autorizar!.margen);
    expect(bloquear!.confianza).toBeLessThan(0);
    const parte = compra!.parte;
    expect(decidir(partida, { operacion: 'autorizar' })!.tipo).toBe('fusionHecha');
    expect(compra!.parte).toBeGreaterThan(parte);
    expect(compra!.meta).toBeLessThan(0);
    estado.economia.preciosPendientes = 0;
    pasar(partida, 12);
    expect(compra!.plantilla).toBeLessThan(-0.05);
    expect(estado.economia.preciosPendientes).toBeGreaterThan(0);
  });
  it('con condiciones, a veces renuncian; si no, prometen no despedir ni irse', () => {
    const partida = nueva();
    const estado = de(partida);
    operacion(partida, 'deFuera');
    const no = decidir(partida, { operacion: 'condiciones' }, quieto(0.5, true));
    expect(no!.tipo).toBe('operacionRota');
    expect(estado.empresas.lista.some((e) => e.de)).toBe(false);
    const { vendida } = operacion(partida, 'deFuera');
    const si = decidir(partida, { operacion: 'condiciones' }, quieto(0.5, false));
    expect(si!.tipo).toBe('compraDeFuera');
    const e = estado.empresas.lista.find((x) => x.id === vendida)!;
    expect(e.de).toBe('DEU');
    expect(e.meta).toBeUndefined();
    expect(e.promete! > sumarMeses(partida.fecha, 40)).toBe(true);
  });
  it('impedirla deja a la empresa más débil, y las demás confían menos', () => {
    const partida = nueva();
    const estado = de(partida);
    const { vendida } = operacion(partida, 'deFuera');
    const antes = estado.economia.confianzaEmpresas;
    expect(decidir(partida, { operacion: 'bloquear' })!.tipo).toBe('compraBloqueada');
    const e = estado.empresas.lista.find((x) => x.id === vendida)!;
    expect(e.ajuste).toBeLessThan(0);
    expect(e.de).toBeUndefined();
    expect(estado.economia.confianzaEmpresas).toBeLessThan(antes);
  });
  it('sin decidir a tiempo, queda autorizada', () => {
    const partida = nueva();
    const o = operacion(partida, 'fusion');
    partida.fecha = o.hasta;
    sistemaInversores([{ ritmo: 'diario', fecha: o.hasta } as never], partida, quieto());
    expect(de(partida).historial!.at(-1)).toMatchObject({
      tipo: 'fusionHecha',
      empresa: { respuesta: 'autorizar' },
    });
  });
  it('dos del mismo sector se quedan en una', () => {
    const partida = nueva();
    const estado = de(partida);
    const e = privada(partida);
    const otra: Empresa = { ...e, id: 'e90', nombre: 'Otra', parte: 0.05 };
    estado.empresas.lista.push(otra);
    const plazo = { desde: partida.fecha, hasta: sumarDias(partida.fecha, 60) };
    estado.inversores.operacion = { clase: 'fusion', compra: e.id, vendida: 'e90', ...plazo };
    const parte = e.parte;
    decidir(partida, { operacion: 'autorizar' });
    expect(estado.empresas.lista.some((x) => x.id === 'e90')).toBe(false);
    expect(e.parte).toBeCloseTo(parte + 0.05, 3);
  });
});

describe('En la partida', () => {
  it('se decide desde el Gobierno, y lo imposible no hace nada', () => {
    const partida = nueva();
    const azar = quieto();
    const manda = (accion: AccionInversores): boolean =>
      decidirGobierno(partida, { tipo: 'inversores', accion }, azar);
    expect(manda({ oferta: 'dinero' })).toBe(false);
    expect(manda({ operacion: 'autorizar' })).toBe(false);
    expect(manda({ protege: { rama: 'educativo' as never, cierra: true } })).toBe(false);
    expect(manda({ protege: { rama: 'defensa', cierra: true } })).toBe(true);
  });
  it('los demás países reciben empresas y autorizan o impiden compras con las mismas reglas', () => {
    const partida = nueva('ESP', null);
    const azar = crearAzar(9);
    for (let i = 0; i < 6; i++) {
      partida.fecha = `${2011 + i}-09-01`;
      const pasos = [{ ritmo: 'mensual', fecha: partida.fecha } as never];
      sistemaInversores(pasos, partida, azar);
    }
    const tipos = new Set(
      Object.entries(partida.paises)
        .filter(([id]) => id !== 'ESP')
        .flatMap(([, e]) => (e.historial ?? []).map((h) => h.tipo)),
    );
    for (const tipo of ['proyectoGanado', 'compraDeFuera', 'fusionHecha']) {
      expect(tipos, tipo).toContain(tipo);
    }
    for (const [id, e] of Object.entries(partida.paises)) {
      if (id !== 'ESP') expect(e.inversores?.operacion, id).toBeUndefined();
    }
  });
  it('se guarda y se carga con lo que está pendiente', () => {
    const partida = nueva();
    proyecto(partida);
    operacion(partida, 'deFuera');
    decidir(partida, { protege: { rama: 'defensa', cierra: true } });
    const leida = deTexto(aTexto(archivoDe(partida, '0.56.0', new Date(0))));
    expect(leida.partida.paises.ESP!.inversores).toEqual(de(partida).inversores);
  });
});
