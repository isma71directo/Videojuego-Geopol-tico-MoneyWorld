/** Las obras: construir, ampliar y cerrar, la cola de cada ministerio y lo que sale mal (Fase 43). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { crearAzar, type Azar } from '../src/sim/azar';
import config from '../src/sim/config/obras-publicas.json';
import {
  decidirInfraestructuras,
  sistemaInfraestructuras,
  type AccionInfra,
  type EstadoInfra,
} from '../src/sim/decidir-infraestructuras';
import { sumarMeses } from '../src/sim/efectos';
import {
  fondosParaObras,
  impedimentoObra,
  mesDeInfraestructuras,
  mesesQueFaltan,
  notarEnLasRegiones,
  obrasEnMarcha,
  porRegiones,
  type ObraInfra,
} from '../src/sim/infraestructuras';
import {
  condicionesDeCierre,
  condicionesDeObra,
  corrupcionDe,
  fallosDe,
  loQueConstruiria,
  maximoDeCierre,
  maximoDeObra,
  mesesDeRetraso,
  riesgosDe,
  trasLaObra,
  type PedidoObra,
} from '../src/sim/obras-publicas';
import { crearPartida, type Partida } from '../src/sim/partida';
import { movimientos, paroPorRegion, type EstadoConTerritorio } from '../src/sim/regiones';

const { paises } = JSON.parse(
  readFileSync('public/data/paises-2010.json', 'utf8'),
) as ConjuntoPaises;
const gobiernos = (
  JSON.parse(readFileSync('public/data/gobiernos-2010.json', 'utf8')) as {
    paises: Parameters<typeof crearPartida>[2];
  }
).paises;
/** (Sin las obras de alta velocidad que España ya tenía en marcha.) */
const nueva = (paisId = 'ESP'): Partida => {
  const partida = crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: 5 },
    paises,
    gobiernos,
  );
  partida.paises[paisId]!.infraestructuras!.obras = [];
  return partida;
};
const de = (partida: Partida): EstadoInfra & EstadoConTerritorio =>
  partida.paises[partida.jugador.paisId] as EstadoInfra & EstadoConTerritorio;
/** Un azar que da siempre lo mismo: 0, todo sale mal; 0,999, nada. */
const siempre = (n: number): Azar => ({
  ...crearAzar(1),
  siguiente: () => n,
  probabilidad: (p) => n < p,
});
const REGION = 'ESP-extremadura';
const PEDIDO: PedidoObra = { que: 'hospitales', region: REGION, edificios: 2, ritmo: 'normal' };
const pedir = (partida: Partida, mas: Partial<PedidoObra> = {}): ObraInfra => {
  expect(
    decidirInfraestructuras(partida, partida.jugador.paisId, {
      tipo: 'construir',
      ...PEDIDO,
      ...mas,
    }),
  ).not.toBeNull();
  return de(partida).infraestructuras.obras.at(-1)!;
};
const pasar = (partida: Partida, meses: number, azar = siempre(0.999)): void => {
  for (let i = 0; i < meses; i++) {
    partida.fecha = sumarMeses(partida.fecha, 1);
    // (Solo el país del jugador, para que sea rápido.)
    const suya = { ...partida, paises: { [partida.jugador.paisId]: de(partida) } } as Partida;
    sistemaInfraestructuras(
      [{ ritmo: 'mensual', fecha: partida.fecha, hora: 0 } as never],
      suya,
      azar,
    );
  }
};
const suyos = (partida: Partida, region = REGION) =>
  porRegiones(de(partida), 'hospitales').find((r) => r.region === region)!;
const ordenar = (partida: Partida, id: string, orden: 'primera' | 'parada' | 'rapida') =>
  decidirInfraestructuras(partida, 'ESP', { tipo: 'obra', id, orden });

describe('construir y ampliar (tarea f43-t1)', () => {
  it('una obra se pide y empieza ya: cuesta, tarda y, al inaugurarse, deja plazas', () => {
    const partida = nueva();
    const esp = de(partida);
    const antes = suyos(partida);
    const previsto = condicionesDeObra(esp, 'construir', PEDIDO);
    const como = trasLaObra(esp, 'construir', 'hospitales', REGION, previsto.plazas);
    const obra = pedir(partida);
    expect(obra).toMatchObject({ clase: 'construir', coste: previsto.coste, edificios: 2 });
    expect(esp.historial!.at(-1)).toMatchObject({ tipo: 'obraNueva', coste: previsto.coste });
    // Se paga desde el primer mes.
    expect(esp.presupuesto.transversales.infraestructuras).toBeGreaterThan(0);
    pasar(partida, 1);
    expect(obra.gastado).toBeGreaterThan(0);
    expect(suyos(partida).cap).toBeLessThan(antes.cap * 1.01);
    pasar(partida, previsto.meses + 2);
    expect(esp.infraestructuras.obras).toHaveLength(0);
    const hecho = esp.historial!.findLast(({ tipo }) => tipo === 'inauguracion')!;
    expect(hecho.popularidad).toBeGreaterThan(0);
    expect(hecho.infraestructuras).toMatchObject({ que: 'hospitales', plazas: previsto.plazas });
    const ahora = suyos(partida);
    expect(ahora.cap).toBeGreaterThan(antes.cap + 0.9 * previsto.plazas);
    expect(ahora.llenas).toBeLessThan(antes.llenas);
    expect(Math.abs(ahora.llenas - como.region.llenas)).toBeLessThan(0.05);
    // Y sigue costando cada año.
    expect(esp.presupuesto.transversales.infraestructuras).toBeGreaterThan(0.8 * previsto.mantener);
    // Lo construido se queda, aunque sobre sitio.
    const cap = ahora.cap;
    for (let i = 0; i < 120; i++) mesDeInfraestructuras(esp);
    expect(suyos(partida).cap).toBeGreaterThan(0.93 * cap);
  });

  it('ampliar es más barato y rápido que construir; acelerar cuesta más y falla más', () => {
    const esp = de(nueva());
    const construir = condicionesDeObra(esp, 'construir', PEDIDO);
    const ampliar = condicionesDeObra(esp, 'ampliar', PEDIDO);
    const rapida = condicionesDeObra(esp, 'construir', { ...PEDIDO, ritmo: 'rapida' });
    expect(ampliar.coste).toBeLessThan(construir.coste);
    expect(ampliar.meses).toBeLessThan(construir.meses);
    expect(rapida.coste).toBeCloseTo(1.2 * construir.coste, -3);
    const normal = riesgosDe(esp, { tipo: 'hospitales' }, '2010-01-01');
    const deprisa = riesgosDe(esp, { tipo: 'hospitales', ritmo: 'rapida' }, '2010-01-01');
    expect(deprisa.retraso).toBeGreaterThan(normal.retraso);
    const queda = (ritmo: 'normal' | 'rapida'): number =>
      trasLaObra(esp, 'construir', 'hospitales', REGION, 2000, ritmo).region.estado;
    expect(queda('rapida')).toBeLessThan(queda('normal'));
  });

  it('una petición imposible no hace nada', () => {
    const partida = nueva();
    const prueba = (accion: unknown) =>
      decidirInfraestructuras(partida, 'ESP', accion as AccionInfra);
    const antes = JSON.stringify(partida);
    expect(prueba({ tipo: 'construir', ...PEDIDO, region: 'FRA-bretana' })).toBeNull();
    expect(prueba({ tipo: 'construir', ...PEDIDO, que: 'castillos' })).toBeNull();
    expect(prueba({ tipo: 'construir', ...PEDIDO, edificios: Number.NaN })).toBeNull();
    expect(prueba({ tipo: 'construir', ...PEDIDO, ritmo: 'parada' })).toBeNull();
    expect(prueba({ tipo: 'cerrar', que: 'hospitales', region: REGION, edificios: 0 })).toBeNull();
    expect(prueba({ tipo: 'obra', id: 'o99', orden: 'primera' })).toBeNull();
    expect(JSON.stringify(partida)).toBe(antes);
    // Como mucho, lo que cabe de una vez, y una por tipo y región.
    expect(pedir(partida, { edificios: 999 }).edificios).toBe(
      maximoDeObra(de(partida), 'construir', 'hospitales', REGION),
    );
    expect(impedimentoObra(de(partida), 'hospitales', REGION)).toBe('enObras');
    expect(prueba({ tipo: 'construir', ...PEDIDO })).toBeNull();
  });

  it('cerrar ahorra dinero, llena los demás y disgusta', () => {
    const partida = nueva();
    const esp = de(partida);
    const antes = suyos(partida);
    const region = REGION;
    const c = condicionesDeCierre(esp, 'hospitales', region, 4);
    expect(c.ahorra).toBeGreaterThan(0);
    decidirInfraestructuras(partida, 'ESP', {
      tipo: 'cerrar',
      que: 'hospitales',
      region,
      edificios: 4,
    });
    expect(esp.historial!.at(-1)).toMatchObject({ tipo: 'cierreDecidido' });
    expect(esp.historial!.at(-1)!.popularidad).toBeLessThan(0);
    expect(esp.presupuesto.transversales.infraestructuras).toBeLessThan(0);
    expect(suyos(partida).llenas).toBeGreaterThan(antes.llenas + 0.1);
    // No vuelven a abrirse solos.
    const { cap } = suyos(partida);
    for (let i = 0; i < 60; i++) mesDeInfraestructuras(esp);
    expect(suyos(partida).cap).toBeLessThan(1.05 * cap);
    expect(maximoDeCierre(esp, 'hospitales', region)).toBeLessThan(antes.edificios / 2);
  });
});

describe('la cola y los retrasos (tarea f43-t1)', () => {
  it('cada ministerio hace cinco a la vez, por orden, y el orden se cambia', () => {
    const partida = nueva();
    const esp = de(partida);
    const ids = Object.keys(esp.territorio.regiones).slice(0, 7);
    const obras = ids.map((region) => pedir(partida, { region, edificios: 1 }));
    const { infraestructuras: i } = esp;
    expect(obrasEnMarcha(i).size).toBe(config.cola.aLaVez);
    const ultima = obras.at(-1)!;
    expect(mesesQueFaltan(esp, ultima)).toBeNull();
    pasar(partida, 1);
    expect(ultima.gastado).toBe(0);
    expect(ordenar(partida, ultima.id, 'primera')).toBe(true);
    expect(ordenar(partida, ultima.id, 'primera')).toBeNull();
    pasar(partida, 1);
    expect(ultima.gastado).toBeGreaterThan(0);
    // Una parada deja su sitio a la siguiente y no cuesta.
    const parada = obras[0]!;
    const { gastado } = parada;
    ordenar(partida, parada.id, 'parada');
    pasar(partida, 3);
    expect(parada.gastado).toBe(gastado);
    expect(obrasEnMarcha(i).size).toBe(config.cola.aLaVez);
  });

  it('si el ministerio invierte menos, o el país está en quiebra, van más despacio', () => {
    const partida = nueva();
    const esp = de(partida);
    const obra = pedir(partida);
    const antes = mesesQueFaltan(esp, obra)!;
    expect(fondosParaObras(esp, 'hospitales')).toBeCloseTo(1, 1);
    esp.presupuesto.ministerios.sanidad.inversion *= 0.4;
    expect(mesesQueFaltan(esp, obra)!).toBeGreaterThan(1.5 * antes);
    esp.mercado!.quiebra = { fase: 'proveedores' } as never;
    expect(mesesQueFaltan(esp, obra)!).toBeGreaterThan(5 * antes);
  });

  it('un mal ministro tiene más problemas, y una justicia peor, más corrupción', () => {
    const partida = nueva();
    const esp = de(partida);
    const ministro = esp.gabinete!.ministros.sanidad;
    ministro.competencia = 20;
    const mal = fallosDe(esp, 'hospitales', partida.fecha);
    ministro.competencia = 90;
    expect(fallosDe(esp, 'hospitales', partida.fecha)).toBeLessThan(0.6 * mal);
    const antes = corrupcionDe(esp);
    esp.presupuesto.servicios!.calidad.justicia -= 25;
    expect(corrupcionDe(esp)).toBeGreaterThan(antes);
  });

  it('los problemas alargan y encarecen la obra, y se inaugura tarde', () => {
    const partida = nueva();
    const esp = de(partida);
    const obra = pedir(partida);
    const { coste, meses } = obra;
    pasar(partida, 1, siempre(0));
    expect(obra.problemas).toEqual([expect.objectContaining({ tipo: 'retraso' })]);
    expect(obra.meses).toBeGreaterThan(meses);
    const { retraso, sobrecoste } = riesgosDe(esp, obra, partida.fecha);
    pasar(partida, 1, siempre(retraso + sobrecoste / 2));
    expect(obra.problemas).toHaveLength(2);
    expect(obra.coste).toBeGreaterThan(coste);
    expect(esp.historial!.map(({ tipo }) => tipo)).toEqual(
      expect.arrayContaining(['obraRetrasada', 'obraEncarecida']),
    );
    pasar(partida, 80);
    const hecho = esp.historial!.findLast(({ tipo }) => tipo === 'inauguracion')!;
    expect(hecho.infraestructuras!.meses).toBeGreaterThan(0);
    expect(hecho.coste).toBe(obra.coste);
    expect(mesesDeRetraso('2012-11-01', '2013-02-01')).toBe(3);
  });
});

describe('un caso de corrupción para la obra (decisión del jugador)', () => {
  const conCaso = () => {
    const partida = nueva();
    const obra = pedir(partida);
    pasar(partida, 6);
    const { retraso, sobrecoste, corrupcion } = riesgosDe(de(partida), obra, partida.fecha);
    pasar(partida, 1, siempre(retraso + sobrecoste + corrupcion / 2));
    expect(obra.caso).toBe(partida.fecha);
    return { partida, obra, esp: de(partida) };
  };

  it('la obra se queda parada, y seguir con la misma empresa cuesta popularidad', () => {
    const { partida, obra, esp } = conCaso();
    expect(esp.historial!.at(-1)).toMatchObject({ tipo: 'obraCorrupta' });
    const { gastado, coste } = obra;
    pasar(partida, 2);
    expect(obra.gastado).toBe(gastado);
    decidirInfraestructuras(partida, 'ESP', { tipo: 'obra', id: obra.id, orden: 'seguir' });
    expect(obra.caso).toBeUndefined();
    expect(obra.coste).toBe(coste);
    expect(esp.historial!.at(-1)!.popularidad).toBeLessThan(0);
    pasar(partida, 1);
    expect(obra.gastado).toBeGreaterThan(gastado);
  });

  it('contratar otra empresa recupera dinero, pero retrasa', () => {
    const { partida, obra, esp } = conCaso();
    const { gastado, coste } = obra;
    decidirInfraestructuras(partida, 'ESP', { tipo: 'obra', id: obra.id, orden: 'cambiar' });
    expect(obra.coste).toBeLessThan(coste);
    expect(esp.historial!.at(-1)!.popularidad).toBeGreaterThan(0);
    pasar(partida, config.corrupcion.tramite);
    expect(obra.gastado).toBe(gastado);
    pasar(partida, 1);
    expect(obra.gastado).toBeGreaterThan(gastado);
  });

  it('sin decidir, sigue sola a los cuatro meses; cancelar pierde lo gastado', () => {
    const { partida, obra, esp } = conCaso();
    pasar(partida, config.corrupcion.espera + 1);
    expect(obra.caso).toBeUndefined();
    decidirInfraestructuras(partida, 'ESP', { tipo: 'obra', id: obra.id, orden: 'cancelar' });
    expect(esp.infraestructuras.obras).toHaveLength(0);
    expect(esp.historial!.at(-1)).toMatchObject({ tipo: 'obraCancelada', coste: obra.gastado });
    expect(esp.historial!.at(-1)!.popularidad).toBeLessThan(0);
  });
});

describe('lo que nota la región (Fase 43)', () => {
  it('las obras dan empleo mientras duran y suben la renta de su región', () => {
    const partida = nueva();
    const esp = de(partida);
    const paro = paroPorRegion(esp)[REGION]!;
    const estructural = esp.economia.paroEstructural;
    const renta = esp.territorio.regiones[REGION]!.renta;
    pedir(partida, { edificios: 5 });
    pasar(partida, 1);
    expect(esp.economia.paroEstructural).toBeLessThan(estructural);
    expect(paroPorRegion(esp)[REGION]!).toBeLessThan(paro);
    expect(esp.territorio.regiones[REGION]!.renta).toBeGreaterThan(renta);
    pasar(partida, 70);
    expect(esp.infraestructuras.empleo).toBeUndefined();
    expect(esp.territorio.obras).toBeUndefined();
    expect(esp.economia.paroEstructural).toBeCloseTo(estructural, 5);
  });

  it('una región con mejores servicios que en 2010 atrae a más gente', () => {
    const esp = de(nueva());
    notarEnLasRegiones(esp);
    expect(esp.territorio.servicios).toBeUndefined();
    const antes = movimientos(esp)[REGION]!;
    const k = Object.keys(esp.territorio.regiones).indexOf(REGION);
    for (const red of Object.values(esp.infraestructuras.redes)) {
      red.estado[k] = 95;
      red.cap[k]! *= 1.3;
    }
    notarEnLasRegiones(esp);
    expect(esp.territorio.servicios![REGION]).toBeGreaterThan(0.1);
    expect(movimientos(esp)[REGION]!).toBeGreaterThan(antes);
  });

  it('la IA construye donde no caben', () => {
    const partida = nueva('NGA');
    const accion = loQueConstruiria(de(partida), ['colegios', 'prisiones']);
    expect(accion).toMatchObject({ tipo: 'construir', ritmo: 'normal' });
    expect(loQueConstruiria(de(nueva('DEU')), ['hospitales'])).toBeNull();
  });
});
