/** La migración entre países y la ley de migración (tarea f35-t2). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ConjuntoPaises } from '../src/datos/paises';
import { malestar } from '../src/sim/acontecimientos';
import { crearAzar, type Azar } from '../src/sim/azar';
import { habitantes } from '../src/sim/demografia';
import {
  gustoDe,
  loQueCambiariaLaIa,
  migracionComoIa,
  migracionDesde,
  preverMigracion,
  preverVotoMigracion,
  votarMigracion,
} from '../src/sim/ley-migracion';
import {
  migracionEnTramite,
  preverTramite,
  registrarMigracion,
  retirarTramite,
  sistemaMedidas,
} from '../src/sim/medidas';
import {
  cambioValido,
  convivenciaObjetivo,
  entradasCon,
  limitesDe,
  llegan,
  mundoMigratorio,
  popularidadPorConvivencia,
  salidasDe,
  type Migracion,
} from '../src/sim/migracion';
import { crearPartida, type EstadoPais, type Partida } from '../src/sim/partida';
import {
  avanzarPoblacion,
  faltaPoblacion,
  ponerPoblacion,
  sistemaPoblacion,
} from '../src/sim/poblacion';
import { totalGastos } from '../src/sim/presupuesto';

const leer = <T>(ruta: string): T => JSON.parse(readFileSync(ruta, 'utf8')) as T;
const { paises } = leer<ConjuntoPaises>('public/data/paises-2010.json');
const gobiernos = leer<{ paises: Parameters<typeof crearPartida>[2] }>(
  'public/data/gobiernos-2010.json',
).paises;

const nueva = (paisId = 'ESP'): Partida =>
  crearPartida(
    { paisId, dificultad: 'normal', eventosHistoricos: true, semilla: 7, finPorQuiebra: true },
    paises,
    gobiernos,
  );
type Completo = Parameters<typeof gustoDe>[0];
const de = (partida: Partida, id = partida.jugador.paisId): Completo =>
  partida.paises[id] as Completo;
const netaPorMil = (estado: EstadoPais): number => {
  const { alAnio } = estado.demografia!;
  return (1000 * (alAnio.llegadas - alAnio.salidas)) / habitantes(estado.demografia!);
};
/** Pasan unos meses de población en todo el mundo, con la economía quieta. */
function pasan(partida: Partida, meses: number): void {
  for (let i = 0; i < meses; i++) {
    const mundo = mundoMigratorio(partida);
    for (const estado of Object.values(partida.paises)) avanzarPoblacion(estado, mundo);
  }
}
/** Un azar que siempre saca lo mismo. */
const siempre = (n: number): Azar =>
  ({ ...crearAzar(1), siguiente: () => n, probabilidad: (p: number) => n < p }) as Azar;

/** Un azar con el que los que dudan votan todos lo mismo. */
function votan(aFavor: boolean): Azar {
  let ambiente = true;
  const siguiente = (): number => {
    const n = ambiente ? Number(aFavor) : 0.5;
    ambiente = false;
    return n;
  };
  return { ...crearAzar(1), siguiente } as Azar;
}

describe('migración entre países', () => {
  it('empieza con los que llegaban y se iban en 2010, y lo que llega a unos sale de otros', () => {
    const partida = nueva();
    pasan(partida, 1);
    let [entran, salen] = [0, 0];
    for (const [id, estado] of Object.entries(partida.paises)) {
      const { alAnio, base } = estado.demografia!;
      entran += alAnio.llegadas;
      salen += alAnio.salidas;
      if (habitantes(estado.demografia!) < 5e6) continue;
      expect(Math.abs(netaPorMil(estado) - base.neta), id).toBeLessThan(
        0.15 + 0.04 * Math.abs(base.neta),
      );
    }
    expect(entran).toBeGreaterThan(1e7);
    expect(Math.abs(entran - salen) / entran).toBeLessThan(0.001);
  });

  it('con más paro, menos renta o menos seguridad se va más gente y llega menos', () => {
    const [mundo, normal] = [nueva(), de(nueva())];
    const m = mundoMigratorio(mundo);
    const llegaban = llegan(entradasCon(normal, m));
    const seIban = salidasDe(normal, m, entradasCon(normal, m));
    for (const empeora of [
      (e: Completo) => (e.economia.paro += 0.06),
      (e: Completo) => (e.economia.pib *= 0.85),
      (e: Completo) => (e.presupuesto.servicios!.calidad.interior -= 25),
    ]) {
      const peor = de(nueva());
      empeora(peor);
      const entradas = entradasCon(peor, m);
      expect(llegan(entradas)).toBeLessThan(0.97 * llegaban);
      expect(salidasDe(peor, m, entradas)).toBeGreaterThan(1.1 * seIban);
    }
  });

  it('si un país grande cierra, entra más gente sin permiso y otra prueba en los demás', () => {
    const [antes, cierra] = [nueva(), nueva()];
    const suya = cierra.paises.USA!.migracion!;
    suya.politica.entradas *= 0.1;
    const [m0, m1] = [mundoMigratorio(antes), mundoMigratorio(cierra)];
    expect(m1.desvio).toBeGreaterThan(m0.desvio);
    const [a, b] = [entradasCon(de(antes, 'USA'), m0), entradasCon(de(cierra, 'USA'), m1)];
    expect(b.irregular).toBeGreaterThan(1.2 * a.irregular);
    expect(llegan(b)).toBeLessThan(0.8 * llegan(a));
    for (const id of ['CAN', 'ESP', 'DEU']) {
      expect(llegan(entradasCon(de(cierra, id), m1)), id).toBeGreaterThan(
        llegan(entradasCon(de(antes, id), m0)),
      );
    }
    // (Y, como hay menos sitio, se van menos de los demás.)
    expect(m1.seVan).toBeLessThan(m0.seVan);
  });

  it('en diez años tranquilos, el mundo sigue cuadrado y nadie se dispara', () => {
    const partida = nueva();
    pasan(partida, 120);
    for (const [id, estado] of Object.entries(partida.paises)) {
      const { migracion, demografia } = estado;
      if (paises[id]!.datos.poblacion! > 1e6) {
        expect(migracion!.convivencia, id).toBeGreaterThan(45);
      }
      expect(migracion!.irregulares, id).toBeLessThanOrEqual(migracion!.extranjeros);
      expect(migracion!.extranjeros, id).toBeLessThan(habitantes(demografia!));
      if (paises[id]!.datos.poblacion! < 4e7) continue;
      expect(Math.abs(netaPorMil(estado) - demografia!.base.neta), id).toBeLessThan(1.5);
    }
  });

  it('una partida anterior la recibe al cargar', () => {
    const partida = nueva();
    for (const estado of Object.values(partida.paises)) delete estado.migracion;
    expect(faltaPoblacion(partida)).toBe(true);
    ponerPoblacion(partida, paises);
    expect(faltaPoblacion(partida)).toBe(false);
    expect(partida.paises.ESP!.migracion!.extranjeros).toBeGreaterThan(5e6);
  });
});

describe('lo que cambia cada palanca', () => {
  const prever = (id: string, cambio: Parameters<typeof preverMigracion>[2]) =>
    preverMigracion(nueva(id), id, cambio)!;
  const politica = (id: string): Migracion['politica'] => de(nueva(), id).migracion.politica;

  it('abrir más da trabajadores e ingresos donde hay empleo, y paro donde no lo hay', () => {
    const doble = (id: string) => ({ entradas: 2 * politica(id).entradas });
    const [alemania, conMas] = [prever('DEU', null), prever('DEU', doble('DEU'))];
    expect(conMas.activos).toBeGreaterThan(1.003 * alemania.activos);
    expect(conMas.ingresos).toBeGreaterThan(alemania.ingresos);
    // (Pero los servicios son para más gente y la convivencia baja.)
    expect(conMas.sanidad).toBeLessThan(alemania.sanidad);
    expect(conMas.convivencia).toBeLessThan(alemania.convivencia - 2);
    const [espana, masParo] = [prever('ESP', null), prever('ESP', doble('ESP'))];
    expect(masParo.mes.paro - espana.mes.paro).toBeGreaterThan(0.002);
    expect(masParo.mes.saldo).toBeLessThan(espana.mes.saldo);
    expect(masParo.popularidad).toBeLessThan(-1);
  });

  it('cerrar la puerta gusta con mucho paro, pero deja menos trabajadores y más gente sin permiso', () => {
    const [antes, cerrado] = [prever('ESP', null), prever('ESP', { entradas: 0, asilo: 0 })];
    expect(cerrado.popularidad).toBeGreaterThan(antes.popularidad);
    expect(cerrado.mes.pib).toBeLessThan(antes.mes.pib);
    expect(cerrado.irregulares).toBeGreaterThan(1.05 * antes.irregulares);
    // (Donde falta gente para trabajar, además, se pierde dinero.)
    expect(prever('DEU', { entradas: 0 }).mes.saldo).toBeLessThan(prever('DEU', null).mes.saldo);
  });

  it('los visados de trabajo de más no sirven si las empresas no ofrecen esos empleos', () => {
    const partida = nueva();
    const mundo = mundoMigratorio(partida);
    const { politica: p } = de(partida).migracion;
    const con = (veces: number): number =>
      entradasCon(de(partida), mundo, { ...p, entradas: veces * p.entradas, trabajo: 0.9 }).trabajo;
    expect(con(2)).toBeLessThan(1.6 * con(1));
    expect(con(3) - con(2)).toBeLessThan(con(2) - con(1));
  });

  it('el asilo y la integración cuestan dinero; integrar mejora la convivencia y el empleo', () => {
    const [antes, asilo] = [prever('DEU', null), prever('DEU', { asilo: 0.9 })];
    expect(asilo.gasto).toBeGreaterThan(antes.gasto + 1e8);
    expect(asilo.llegadas).toBeGreaterThan(antes.llegadas);
    const integra = prever('DEU', { integracion: 3 });
    expect(integra.gasto).toBeGreaterThan(antes.gasto + 3e8);
    expect(integra.convivencia).toBeGreaterThan(antes.convivencia + 5);
    expect(integra.activos).toBeGreaterThan(antes.activos);
    // Quitar el dinero hace lo contrario, y no se ahorra nada: ya estaba en los presupuestos.
    const nada = prever('DEU', { integracion: 0 });
    expect(nada.convivencia).toBeLessThan(antes.convivencia - 3);
    expect(nada.activos).toBeLessThan(antes.activos);
  });

  it('regularizar da cotizaciones, pero atrae a más gente sin permiso; expulsar cuesta dinero', () => {
    const [antes, regular] = [prever('ESP', null), prever('ESP', { regularizar: 1 })];
    expect(regular.ingresos).toBeGreaterThan(antes.ingresos);
    expect(regular.llegadas).toBeGreaterThan(1.05 * antes.llegadas);
    expect(regular.popularidad).toBeLessThan(-1);
    const { expulsiones } = politica('ESP');
    const expulsa = prever('ESP', { expulsiones: 8 * expulsiones });
    expect(expulsa.irregulares).toBeLessThan(antes.irregulares);
    expect(expulsa.gasto).toBeGreaterThan(5e8);
    expect(expulsa.convivencia).toBeLessThan(antes.convivencia);
  });

  it('una mala convivencia quita popularidad cada mes y da motivos para protestar', () => {
    expect(popularidadPorConvivencia(30)).toBeLessThan(-0.1);
    expect(popularidadPorConvivencia(60)).toBe(0);
    expect(popularidadPorConvivencia(90)).toBeLessThan(-popularidadPorConvivencia(30));
    const estado = de(nueva());
    const tranquilo = malestar(estado);
    estado.migracion.convivencia = 25;
    expect(malestar(estado)).toBeGreaterThan(tranquilo + 0.1);
    // Muchos de golpe, sin trabajo y sin dinero para integrarlos.
    const malo = de(nueva());
    malo.migracion.politica.integracion = 0;
    malo.migracion.alAnio.familia *= 5;
    malo.economia.paro += 0.05;
    expect(convivenciaObjetivo(malo)).toBeLessThan(35);
  });

  it('el gasto nuevo sale en los presupuestos del Estado', () => {
    const partida = nueva();
    const estado = de(partida);
    const antes = totalGastos(estado.presupuesto);
    estado.migracion.politica.integracion = 4;
    avanzarPoblacion(estado, mundoMigratorio(partida));
    expect(estado.presupuesto.transversales.migracion).toBeGreaterThan(1e8);
    expect(totalGastos(estado.presupuesto)).toBeGreaterThan(antes + 1e8);
  });
});

describe('la ley de migración', () => {
  it('se vota en su fecha: si sale, vale desde ese día; si no, no cambia nada', () => {
    for (const sale of [true, false]) {
      const partida = nueva();
      const estado = de(partida);
      const { politica } = estado.migracion;
      const cambio = { entradas: politica.entradas / 2 };
      const { tramite } = registrarMigracion(partida, cambio, siempre(0.5))!;
      expect(tramite!.vota > partida.fecha).toBe(true);
      expect(preverTramite(estado, tramite!)!.probabilidad).toBeGreaterThan(0.4);
      expect(estado.migracion.politica).toEqual(politica);
      // (Mientras tanto no se puede presentar otra.)
      expect(registrarMigracion(partida, { asilo: 0.1 }, siempre(0.5))).toBeNull();
      const popularidad = estado.popularidad;
      const paso = { ritmo: 'diario', fecha: tramite!.vota } as const;
      sistemaMedidas([paso as never], partida, votan(sale));
      expect(migracionEnTramite(estado.gabinete)).toBeNull();
      const hecho = estado.historial!.at(-1)!;
      expect(hecho.migracion!.cambio).toEqual(cambio);
      expect(hecho.votacion!.ley).toBe('migracion');
      expect(hecho.votacion!.aprobada).toBe(sale);
      expect(hecho.tipo).toBe(sale ? 'migracionCerrada' : 'migracionRechazada');
      expect(estado.migracion.politica.entradas).toBe(sale ? cambio.entradas : politica.entradas);
      if (sale) expect(migracionDesde(estado, tramite!.vota)! > tramite!.vota).toBe(true);
      else expect(estado.popularidad).toBeLessThan(popularidad);
    }
  });

  it('donde no se vota, vale desde el primer día; y se puede retirar antes de votarla', () => {
    const china = nueva('CHN');
    const cambio = { entradas: 2 * de(china).migracion.politica.entradas };
    const { hecho } = registrarMigracion(china, cambio, siempre(0.5))!;
    expect(hecho!.votacion!.decreto).toBe(true);
    expect(de(china).migracion.politica.entradas).toBe(cambio.entradas);
    expect(registrarMigracion(china, { asilo: 0.9 }, siempre(0.5))).toBeNull();

    const partida = nueva();
    const { tramite } = registrarMigracion(partida, { asilo: 0.9 }, siempre(0.5))!;
    expect(retirarTramite(partida, 'ESP', tramite!.id)).toBe(true);
    expect(de(partida).migracion.politica.asilo).toBe(0.35);
  });

  it('abrir gusta menos cuanto más paro hay y peor es la convivencia', () => {
    const estado = de(nueva());
    const abre = { entradas: 2 * estado.migracion.politica.entradas };
    const conCrisis = gustoDe(estado, abre);
    const voto = preverVotoMigracion(estado, abre)!.apoyo;
    estado.economia.paro = 0.04;
    estado.migracion.convivencia = 72;
    expect(conCrisis).toBeLessThan(-0.8);
    expect(gustoDe(estado, abre)).toBeGreaterThan(0);
    expect(preverVotoMigracion(estado, abre)!.apoyo).toBeGreaterThan(voto);
    // (Y, entonces, cerrar la puerta es lo que molesta.)
    expect(gustoDe(estado, { entradas: 0 })).toBeLessThan(0);
  });

  it('solo se puede decidir lo que cabe en los límites, y lo que no cambia nada no es una ley', () => {
    const estado = de(nueva());
    const { politica, irregulares } = estado.migracion;
    expect(cambioValido(estado, { ...politica })).toBeNull();
    expect(cambioValido(estado, { entradas: NaN, regularizar: 0 })).toBeNull();
    const maximo = cambioValido(estado, { entradas: 1e12, asilo: 7, expulsiones: 1e12 })!;
    expect(maximo.entradas).toBe(limitesDe(estado).entradas[1]);
    expect(maximo.asilo).toBe(1);
    expect(maximo.expulsiones!).toBeLessThan(0.35 * irregulares);
  });
});

describe('la política migratoria de la IA', () => {
  it('cierra con una crisis, abre si le faltan trabajadores y si no, no toca nada', () => {
    const partida = nueva();
    const italia = de(partida, 'ITA');
    italia.economia.paro += 0.05;
    expect(loQueCambiariaLaIa(italia)!.entradas).toBeLessThan(italia.migracion.politica.entradas);
    const japon = de(partida, 'JPN');
    expect(loQueCambiariaLaIa(japon)!.entradas).toBeGreaterThan(japon.migracion.politica.entradas);
    expect(loQueCambiariaLaIa(de(partida, 'NGA'))).toBeNull();
  });

  it('una mala Presidencia a veces hace lo contrario, y ninguna cambia la ley a todas horas', () => {
    const partida = nueva();
    const italia = de(partida, 'ITA');
    italia.economia.paro += 0.05;
    italia.presupuesto.servicios!.calidad.presidencia = 0;
    const antes = italia.migracion.politica.entradas;
    migracionComoIa(partida, 'ITA', partida.fecha, siempre(0));
    expect(italia.migracion.politica.entradas).toBeGreaterThan(antes);
    const leyes = (): number => italia.historial!.filter((h) => h.migracion).length;
    expect(leyes()).toBe(1);
    migracionComoIa(partida, 'ITA', '2010-06-01', siempre(0));
    expect(leyes()).toBe(1);
  });

  it('en el país del jugador solo decide el jugador', () => {
    const partida = nueva();
    const { politica } = structuredClone(de(partida).migracion);
    de(partida).economia.paro += 0.05;
    for (let mes = 1; mes <= 6; mes++) {
      const paso = { ritmo: 'mensual', fecha: `2010-0${mes}-01` } as const;
      sistemaPoblacion([paso as never], partida, siempre(0));
    }
    expect(de(partida).migracion.politica).toEqual(politica);
    expect(votarMigracion(partida, 'ESP', {}, siempre(0))).toBeNull();
    // (Los demás sí han cambiado alguna.)
    const cambian = Object.values(partida.paises).filter((x) => x.migracion?.desde).length;
    expect(cambian).toBeGreaterThan(5);
  });
});
