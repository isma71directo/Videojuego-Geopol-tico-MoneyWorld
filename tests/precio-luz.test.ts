/** El precio de la electricidad, los cortes y los apagones (Fase 46). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ocurrir, probabilidadAlMes } from '../src/sim/acontecimientos';
import { crearAzar, type Azar } from '../src/sim/azar';
import { preverEnergia, sistemaEnergia } from '../src/sim/decidir-energia';
import { condicionesDePrecio, precioTras, type CambioPrecio } from '../src/sim/decidir-precio';
import { sistemaInfraestructuras } from '../src/sim/decidir-infraestructuras';
import {
  conEnergia,
  loQueInteresa,
  mirarEnergia,
  ponerEnergia,
  producirCon,
  type EstadoConEnergia,
} from '../src/sim/energia';
import { decidirGobierno } from '../src/sim/gobierno';
import { zonasDe } from '../src/sim/infraestructuras';
import { crearPartida, type EstadoPais, type Partida } from '../src/sim/partida';
import { dondeSeVa, pagaDeMas, REGIMENES, type PrecioLuz } from '../src/sim/precio-luz';
import { lineasDeHoy } from '../src/sim/red-electrica';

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
const precio = (partida: Partida, id?: string): PrecioLuz => de(partida, id).energia.precio!;
const siempre = (n: number): Azar => ({
  ...crearAzar(1),
  siguiente: () => n,
  probabilidad: (p) => n < p,
});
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
const decidir = (partida: Partida, cambio: CambioPrecio): boolean =>
  decidirGobierno(partida, { tipo: 'energia', accion: { precio: cambio } }, siempre(0.5));
/** Encarece la electricidad: se queda sin lo más barato. */
function encarecer(estado: Estado): void {
  for (const tipo of ['nuclear', 'carbon', 'hidraulica'] as const) {
    estado.infraestructuras.redes[tipo].cap.fill(0);
  }
  mirarEnergia(estado);
}

describe('el precio de 2010 (tarea f46-t2)', () => {
  it('cada país paga lo suyo, y donde es muy barata ya la pagaba el Estado', () => {
    const partida = nueva();
    let regulan = 0;
    for (const [id, estado] of Object.entries(partida.paises)) {
      if (!conEnergia(estado)) continue;
      const { precio: p, coste } = estado.energia;
      expect(p!.hogares, id).toBeGreaterThan(0);
      expect(p!.mayor, id).toBeCloseTo(coste, 0);
      expect(p!.hogares, id).toBeCloseTo(p!.base.hogares, 0);
      // (Nada nuevo que pagar al empezar.)
      expect(Math.abs(pagaDeMas(estado.energia)), id).toBeLessThan(
        0.001 * estado.economia.pib + 1e5,
      );
      if (p!.regimen === 'regulada') regulan++;
    }
    expect(regulan).toBeGreaterThan(100);
    expect(precio(partida, 'DEU').regimen).toBe('mercado');
    expect(precio(partida, 'DEU').hogares).toBeGreaterThan(precio(partida, 'FRA').hogares);
    expect(precio(partida, 'SAU').base.estado / de(partida, 'SAU').economia.pib).toBeGreaterThan(
      0.02,
    );
    expect(precio(partida, 'ESP').estado).toBe(0);
  });

  it('una partida anterior recibe los suyos', () => {
    const partida = nueva();
    const antes = structuredClone(precio(partida));
    delete de(partida).energia.precio;
    ponerEnergia(partida);
    expect(precio(partida)).toEqual(antes);
  });
});

describe('quién paga si se encarece', () => {
  it('con tarifa, el Estado; con el mercado, los hogares; con un máximo, las centrales', () => {
    const partidas = REGIMENES.map((regimen) => {
      const partida = nueva();
      if (regimen !== 'regulada') decidir(partida, { regimen });
      encarecer(de(partida));
      return partida;
    });
    const [mercado, regulada, maximo] = partidas as [Partida, Partida, Partida];
    const era = precio(nueva());
    expect(precio(mercado).hogares).toBeGreaterThan(era.hogares + 10);
    expect(pagaDeMas(de(mercado).energia)).toBe(0);
    expect(precio(regulada).hogares).toBe(era.hogares);
    expect(pagaDeMas(de(regulada).energia)).toBeGreaterThan(2e9);
    expect(de(regulada).presupuesto.transversales.energia).toBeGreaterThan(2e9);
    expect(precio(maximo).hogares).toBeCloseTo(era.hogares, 0);
    expect(pagaDeMas(de(maximo).energia)).toBe(0);
    // (Y con el máximo, a las empresas les interesa menos construir.)
    expect(loQueInteresa(de(maximo), 'gas')).toBeLessThan(loQueInteresa(de(mercado), 'gas'));
  });

  it('con un precio máximo muy bajo, en unos años hay menos centrales que con el mercado', () => {
    const estado = de(nueva('DEU'));
    const con = (cambio: CambioPrecio | null) =>
      preverEnergia(estado, cambio && { precio: cambio }, [10], '2010-01-01')[0]!;
    const libre = con(null);
    const tapada = con({ regimen: 'maximo', tope: 0.5 });
    expect(tapada.hogares).toBeLessThan(libre.hogares);
    expect(tapada.margen).toBeLessThan(libre.margen - 0.05);
    // Una tarifa muy baja no lo hace, pero se paga con dinero público.
    const barata = con({ regimen: 'regulada', tarifas: [0.6, 0.6] });
    expect(barata.paga).toBeGreaterThan(1e10);
    expect(barata.demanda).toBeGreaterThan(libre.demanda);
  });

  it('bajar la tarifa gusta y cuesta; subirla, disgusta más de lo que gustó bajarla', () => {
    const partida = nueva();
    const estado = de(partida);
    const baja = condicionesDePrecio(estado, { tarifas: [0.8, 0.8] })!;
    expect(baja.popularidad).toBeGreaterThan(0.5);
    expect(baja.estado).toBeGreaterThan(1e9);
    expect(baja.precios).toBeLessThan(0);
    const antes = estado.popularidad;
    expect(decidir(partida, { tarifas: [0.8, 0.8] })).toBe(true);
    expect(estado.popularidad).toBeCloseTo(antes + baja.popularidad, 5);
    const sube = condicionesDePrecio(estado, { tarifas: [1, 1] })!;
    expect(sube.popularidad).toBeLessThan(-1.5 * baja.popularidad);
    expect(partida.noticias!.at(-1)).toMatchObject({ tipo: 'precioLuz' });
    // Lo mismo otra vez no cambia nada, y lo que no vale se recorta o no se hace.
    expect(decidir(partida, { tarifas: [0.8, 0.8] })).toBe(false);
    expect(decidir(partida, {})).toBe(false);
    expect(decidir(partida, { regimen: 'otro' as never })).toBe(false);
    expect(precioTras(estado.energia, { tarifas: [0, 9] })!.tarifas![0]).toBeGreaterThan(5);
  });

  it('dejar al mercado un precio pagado por el Estado ahorra mucho y enfada mucho', () => {
    const c = condicionesDePrecio(de(nueva('EGY')), { regimen: 'mercado' })!;
    expect(c.estado).toBeLessThan(-1e9);
    expect(c.popularidad).toBeLessThan(-5);
    expect(c.precios).toBeGreaterThan(0.02);
  });

  it('si con el mercado sube mucho, es noticia, sube la inflación y se produce menos', () => {
    const partida = nueva('DEU');
    const estado = de(partida);
    estado.economia.preciosPendientes = 0;
    encarecer(estado);
    // (Como si hubiera pasado a la vez que el mes.)
    precio(partida).visto = precio(partida).base.hogares;
    precio(partida).hogares = precio(partida).base.hogares;
    precio(partida).industria = precio(partida).base.industria;
    const antes = estado.popularidad;
    pasar(partida, 1);
    expect(partida.noticias!.some((h) => h.tipo === 'subeLuz')).toBe(true);
    expect(estado.popularidad).toBeLessThan(antes - 0.8);
    expect(estado.economia.preciosPendientes).toBeGreaterThan(0.002);
    pasar(partida, 10);
    expect(estado.energia.puesto[0]).toBeLessThan(-0.002);
  });
});

describe('a quién se corta antes', () => {
  it('a la industria: se produce menos; a los hogares: disgusta más', () => {
    const con = (cortes: 'turnos' | 'industria' | 'hogares') => {
      const partida = nueva();
      const estado = de(partida);
      if (cortes !== 'turnos') decidir(partida, { cortes });
      const { popularidad } = estado;
      for (const tipo of ['gas', 'carbon', 'nuclear', 'hidraulica', 'petroleo'] as const) {
        const { cap } = estado.infraestructuras.redes[tipo];
        cap.forEach((n, k) => (cap[k] = 0.45 * n));
      }
      pasar(partida, 4);
      return { produccion: estado.energia.puesto[1], pierde: popularidad - estado.popularidad };
    };
    const [turnos, industria, hogares] = [con('turnos'), con('industria'), con('hogares')];
    expect(turnos.produccion).toBeLessThan(-0.01);
    expect(industria.produccion).toBeLessThan(1.3 * turnos.produccion);
    expect(hogares.produccion).toBeGreaterThan(0.6 * turnos.produccion);
    expect(hogares.pierde).toBeGreaterThan(turnos.pierde + 0.5);
    expect(industria.pierde).toBeLessThan(turnos.pierde - 0.5);
  });
});

describe('los apagones', () => {
  it('con las líneas viejas o llenas hay más riesgo; bien conservadas, menos', () => {
    const estado = de(nueva());
    const riesgo = (): number => probabilidadAlMes('apagon', 'ESP', estado as never);
    const hoy = riesgo();
    const { lineas } = estado.infraestructuras.redes;
    lineas.estado = lineas.estado.map(() => 95);
    const bien = riesgo();
    expect(bien).toBeLessThan(0.5 * hoy);
    lineas.estado = lineas.estado.map(() => 25);
    expect(riesgo()).toBeGreaterThan(3 * hoy);
    lineas.estado = lineas.estado.map(() => 95);
    estado.energia.red.atasco = 0.05 * estado.energia.demanda;
    estado.energia.margen = 1;
    expect(riesgo()).toBeGreaterThan(4 * bien);
  });

  it('cerrar centrales sin reponerlas encarece la electricidad y trae apagones', () => {
    const partida = nueva();
    decidir(partida, { regimen: 'mercado' });
    const estado = de(partida);
    const antes = {
      hogares: precio(partida).hogares,
      riesgo: probabilidadAlMes('apagon', 'ESP', estado as never),
    };
    for (const tipo of ['nuclear', 'carbon', 'gas'] as const) {
      const { cap } = estado.infraestructuras.redes[tipo];
      cap.forEach((n, k) => (cap[k] = 0.2 * n));
    }
    mirarEnergia(estado);
    expect(estado.energia.margen).toBeLessThan(1);
    expect(precio(partida).hogares).toBeGreaterThan(antes.hogares + 10);
    expect(probabilidadAlMes('apagon', 'ESP', estado as never)).toBeGreaterThan(2 * antes.riesgo);
  });

  it('empieza donde peor están las líneas y dura unos días', () => {
    const partida = nueva();
    const estado = de(partida);
    const zonas = zonasDe(estado);
    const { lineas } = estado.infraestructuras.redes;
    lineas.estado[zonas.indexOf('ESP-galicia')] = 5;
    const previsto = { tipo: 'apagon', pais: 'ESP', fecha: '2010-01-05', lugar: 0 } as const;
    const uno = ocurrir(partida, { ...previsto, intensidad: 1 })!;
    expect(uno.energia!.apagon).toEqual({ regiones: ['ESP-galicia'], dias: 1 });
    expect(estado.energia.apagon).toEqual({ regiones: ['ESP-galicia'], hasta: '2010-01-06' });
    const todo = ocurrir(partida, { ...previsto, intensidad: 5 })!;
    expect(todo.energia!.apagon!.regiones).toHaveLength(zonas.length);
    expect(todo.popularidad).toBeLessThan(uno.popularidad);
    pasar(partida, 1);
    expect(estado.energia.apagon).toBeUndefined();
  });

  it('va por las líneas, de cada región a las que están unidas, y a las islas no llega', () => {
    const partida = nueva();
    const estado = de(partida);
    const zonas = zonasDe(estado);
    const { lineas } = estado.infraestructuras.redes;
    lineas.estado[zonas.indexOf('ESP-galicia')] = 5;
    lineas.estado[zonas.indexOf('ESP-canarias')] = 6;
    const { regiones } = dondeSeVa(estado, 4, 0);
    expect(regiones[0]).toBe('ESP-galicia');
    expect(regiones.length).toBeGreaterThan(6);
    expect(regiones).not.toContain('ESP-canarias');
    const unidas = lineasDeHoy(estado, producirCon(estado).red!.reparto).filter((l) => l.mw > 0);
    regiones.slice(1).forEach((id, i) => {
      const antes = regiones.slice(0, i + 1);
      expect(
        unidas.some(
          ({ a, b }) => (a === id && antes.includes(b)) || (b === id && antes.includes(a)),
        ),
        id,
      ).toBe(true);
    });
  });
});
