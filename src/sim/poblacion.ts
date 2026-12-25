/**
 * La población de los países de la partida (Fase 35): pone la de 2010, la hace avanzar cada mes y lleva
 * lo que cambia a la economía y al presupuesto:
 *
 * - **Los trabajadores que hay:** con más personas en edad de trabajar, el país puede producir más.
 * - **Los pensionistas:** cuantas más personas de 65 años o más, más cuestan las pensiones.
 * - **Los usuarios de los servicios:** con más mayores, el mismo dinero da peor sanidad; con más niños,
 *   peor educación.
 * - **Los que llegan y se van,** según la migración del mundo y la política de cada país.
 *
 * Las cuentas de la población están en src/sim/demografia.ts, y las de la migración, en migracion.ts. Motor puro, sin interfaz.
 */
import type { DemografiaPais } from '../datos/paises';
import {
  apuntar,
  crecimientos,
  demografiaInicial,
  habitantes,
  migracionDelMes,
  pasarMeses,
  usuarios,
  type Demografia,
  type Entorno,
} from './demografia';
import { sumarMeses } from './efectos';
import { familiasIniciales, medidasDe, mesDeFamilias } from './familias';
import { familiasComoIa } from './ley-familias';
import { migracionComoIa } from './ley-migracion';
import {
  llegan,
  mesDeMigracion,
  migracionInicial,
  mundoMigratorio,
  notarElParo,
  popularidadPorConvivencia,
  trabajoPorLaMigracion,
  type MundoMigratorio,
} from './migracion';
import type { Sistema } from './motor';
import type { EstadoPais, Partida } from './partida';
import { trabajoDelMes } from './pensiones';
import { habitantesDe } from './presupuesto';
import {
  conMigracionYDatos,
  costeDeAcoger,
  huidasDelMes,
  mesDeRefugiados,
  salir,
} from './refugiados';

type EstadoConPoblacion = Pick<
  EstadoPais,
  | 'economia'
  | 'presupuesto'
  | 'demografia'
  | 'migracion'
  | 'acciones'
  | 'familias'
  | 'reuniones'
  | 'pensiones'
>;

/** Lo que hace nacer y morir más o menos en un país ahora mismo. */
export function entornoDe(estado: EstadoConPoblacion): Entorno {
  const { economia, presupuesto, familias } = estado;
  return {
    ...(economia ? { paro: economia.paro } : {}),
    ...(presupuesto?.servicios ? { sanidad: presupuesto.servicios.calidad.sanidad } : {}),
    ...(familias ? { medidas: medidasDe(estado) } : {}),
  };
}

/** Lleva a la economía y al presupuesto lo que ha cambiado la población en un mes. */
function llevar(
  estado: EstadoConPoblacion,
  antes: Demografia,
  despues: Demografia,
  ahora: Demografia,
  /** Lo que crecen los trabajadores al año por las medidas de población. */
  porMedidas = 0,
): void {
  const [trabajadores, pensionistas] = crecimientos(antes, despues);
  if (estado.economia) {
    estado.economia.crecimientoTrabajo = trabajadores + trabajoPorLaMigracion(estado) + porMedidas;
  }
  if (estado.presupuesto) {
    estado.presupuesto.crecimientoMayores = pensionistas;
    estado.presupuesto.usuarios = {
      sanidad: usuarios(ahora, 'sanidad'),
      educacion: usuarios(ahora, 'educacion'),
      todos: usuarios(ahora, 'todos'),
    };
  }
}

/** Un mes de la población de un país. Sin el mundo, llegan y se van los de 2010. */
export function avanzarPoblacion(
  estado: EstadoConPoblacion,
  mundo?: MundoMigratorio,
  /** Los refugiados que vuelven a su país. */
  alVolver?: (de: string, personas: number) => void,
): void {
  const { demografia, migracion } = estado;
  if (!demografia) return;
  // (Antes de mirar cuántos hay: lo que trabajan se cuenta aparte.)
  const porRefugiados = mesDeRefugiados(estado, alVolver);
  const antes = { ...demografia, h: [...demografia.h], m: [...demografia.m] };
  const movimiento =
    mundo && migracion
      ? mesDeMigracion(estado, mundo, costeDeAcoger(estado as EstadoPais))
      : migracionDelMes(demografia);
  const porMedidas =
    mesDeFamilias(estado) + porRefugiados + trabajoDelMes(estado.pensiones, demografia);
  if (mundo && migracion) notarElParo(estado, movimiento, porMedidas);
  pasarMeses(demografia, entornoDe(estado), movimiento);
  llevar(estado, antes, demografia, demografia, porMedidas);
}

/** Pone la población de un país: la de 2010 o, en una partida ya empezada, la que tenga ahora. */
export function estrenarPoblacion(
  estado: EstadoConPoblacion,
  datos: DemografiaPais,
  poblacion?: number | null,
): void {
  const { economia, presupuesto } = estado;
  const total = Math.round(
    poblacion ?? (economia && presupuesto ? habitantesDe({ economia, presupuesto }) : 0),
  );
  if (!(total > 0)) return;
  estado.demografia = demografiaInicial(datos, total, {
    paro: economia?.paro ?? 0,
    activos: presupuesto?.activos ?? 0,
  });
  // (Un mes de prueba, para saber a qué ritmo cambia.)
  llevar(estado, estado.demografia, alMesSiguiente(estado.demografia, estado), estado.demografia);
}

/** Cómo será una población dentro de un mes. */
function alMesSiguiente(d: Demografia, estado: EstadoConPoblacion): Demografia {
  const prueba = structuredClone(d);
  pasarMeses(prueba, entornoDe(estado), migracionDelMes(prueba));
  return prueba;
}

export const faltaPoblacion = (partida: Partida): boolean =>
  Object.values(partida.paises).some(
    (estado) => estado.economia && (!estado.demografia || !estado.migracion || !estado.familias),
  );

type DatosDePoblacion = Readonly<Record<string, { demografia?: DemografiaPais } | undefined>>;

/** Pone lo que llega y se va de cada país y sus medidas de población (al empezar, o al cargar una partida que no las tiene). */
export function estrenarMigracion(
  partida: Pick<Partida, 'paises'>,
  paises: DatosDePoblacion,
): void {
  const estados = Object.entries(partida.paises).filter(
    ([, { economia, demografia }]) => economia && demografia,
  );
  const personas = estados.reduce((t, [, x]) => t + habitantes(x.demografia!), 0);
  const renta = estados.reduce((t, [, x]) => t + x.economia!.pib, 0) / Math.max(1, personas);
  // Los nacionales de cada país que viven en otros.
  const fuera: Record<string, number> = {};
  for (const [id, { demografia }] of estados) {
    const datos = paises[id]?.demografia;
    if (!datos) continue;
    const extranjeros = (datos.inmigrantes / 100) * habitantes(demografia!);
    for (const [origen, parte] of datos.origenes) {
      fuera[origen] = (fuera[origen] ?? 0) + parte * extranjeros;
    }
  }
  for (const [id, estado] of estados) {
    const datos = paises[id]?.demografia;
    if (!datos) continue;
    estado.familias ??= familiasIniciales(
      id,
      estado.economia!.nivelRenta,
      estado.demografia!,
      fuera[id] ?? 0,
    );
    if (estado.migracion) {
      estado.migracion.base.origenes ??= datos.origenes;
      continue;
    }
    const migracion = migracionInicial(id, datos, estado.demografia!, estado.economia!, renta);
    estado.migracion = migracion;
    // (Todos los que llegan y todos los que se van, y no solo la diferencia.)
    const { alAnio } = estado.demografia!;
    const llegadas = llegan(migracion.alAnio);
    alAnio.salidas += llegadas - alAnio.llegadas;
    alAnio.llegadas = llegadas;
  }
}

/** Pone la población a los países que no la tienen (partidas guardadas antes de la v0.36.0). */
export function ponerPoblacion(partida: Partida, paises: DatosDePoblacion): void {
  for (const [id, estado] of Object.entries(partida.paises)) {
    const datos = paises[id]?.demografia;
    if (datos && estado.economia && !estado.demografia) estrenarPoblacion(estado, datos);
  }
  estrenarMigracion(partida, paises);
}

/** Sistema del motor: cada mes, la población de cada país. Va antes que la economía. */
export const sistemaPoblacion: Sistema = (pasos, partida, azar) => {
  for (const paso of pasos) {
    if (paso.ritmo !== 'mensual') continue;
    const suyo = partida.paises[partida.jugador.paisId];
    const mes = suyo?.economia?.meses ?? 0;
    if (suyo?.demografia && !suyo.demografia.serie) apuntar(suyo.demografia, mes);
    const mundo = mundoMigratorio(partida);
    const volver = (de: string, personas: number): void => {
      const origen = partida.paises[de];
      if (conMigracionYDatos(origen)) salir(origen, -personas);
    };
    for (const [id, estado] of Object.entries(partida.paises)) {
      avanzarPoblacion(estado, mundo, volver);
      if (!estado.migracion) continue;
      const puntos = popularidadPorConvivencia(estado.migracion.convivencia);
      estado.popularidad = Math.min(100, Math.max(0, estado.popularidad + puntos));
      if (id === partida.jugador.paisId) continue;
      migracionComoIa(partida, id, paso.fecha, azar);
      familiasComoIa(partida, id, paso.fecha, azar);
    }
    huidasDelMes(partida, sumarMeses(paso.fecha, -1), azar);
    if (suyo?.demografia) apuntar(suyo.demografia, mes + 1);
  }
};
