/**
 * La población de los países de la partida (Fase 35): pone la de 2010, la hace avanzar cada mes y lleva
 * lo que cambia a la economía y al presupuesto:
 *
 * - **Los trabajadores que hay:** con más personas en edad de trabajar, el país puede producir más.
 * - **Los pensionistas:** cuantas más personas de 65 años o más, más cuestan las pensiones.
 * - **Los usuarios de los servicios:** con más mayores, el mismo dinero da peor sanidad; con más niños,
 *   peor educación.
 *
 * Las cuentas de la población están en src/sim/demografia.ts. Motor puro, sin interfaz.
 */
import type { DemografiaPais } from '../datos/paises';
import {
  apuntar,
  crecimientos,
  demografiaInicial,
  migracionDelMes,
  pasarMeses,
  usuarios,
  type Demografia,
  type Entorno,
} from './demografia';
import type { Sistema } from './motor';
import type { EstadoPais, Partida } from './partida';
import { habitantesDe } from './presupuesto';

type EstadoConPoblacion = Pick<EstadoPais, 'economia' | 'presupuesto' | 'demografia'>;

/** Lo que hace nacer y morir más o menos en un país ahora mismo. */
export function entornoDe({ economia, presupuesto }: EstadoConPoblacion): Entorno {
  return {
    ...(economia ? { paro: economia.paro } : {}),
    ...(presupuesto?.servicios ? { sanidad: presupuesto.servicios.calidad.sanidad } : {}),
  };
}

/** Lleva a la economía y al presupuesto lo que ha cambiado la población en un mes. */
function llevar(
  estado: EstadoConPoblacion,
  antes: Demografia,
  despues: Demografia,
  ahora: Demografia,
): void {
  const [trabajadores, pensionistas] = crecimientos(antes, despues);
  if (estado.economia) estado.economia.crecimientoTrabajo = trabajadores;
  if (estado.presupuesto) {
    estado.presupuesto.crecimientoMayores = pensionistas;
    estado.presupuesto.usuarios = {
      sanidad: usuarios(ahora, 'sanidad'),
      educacion: usuarios(ahora, 'educacion'),
      todos: usuarios(ahora, 'todos'),
    };
  }
}

/** Un mes de la población de un país. */
export function avanzarPoblacion(estado: EstadoConPoblacion): void {
  const { demografia } = estado;
  if (!demografia) return;
  const antes = { ...demografia, h: [...demografia.h], m: [...demografia.m] };
  pasarMeses(demografia, entornoDe(estado), migracionDelMes(demografia));
  llevar(estado, antes, demografia, demografia);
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
  Object.values(partida.paises).some((estado) => estado.economia && !estado.demografia);

/** Pone la población a los países que no la tienen (partidas guardadas antes de la v0.36.0). */
export function ponerPoblacion(
  partida: Partida,
  paises: Readonly<Record<string, { demografia?: DemografiaPais } | undefined>>,
): void {
  for (const [id, estado] of Object.entries(partida.paises)) {
    const datos = paises[id]?.demografia;
    if (datos && estado.economia && !estado.demografia) estrenarPoblacion(estado, datos);
  }
}

/** Sistema del motor: cada mes, la población de cada país. Va antes que la economía. */
export const sistemaPoblacion: Sistema = (pasos, partida) => {
  for (const paso of pasos) {
    if (paso.ritmo !== 'mensual') continue;
    const suyo = partida.paises[partida.jugador.paisId];
    const mes = suyo?.economia?.meses ?? 0;
    if (suyo?.demografia && !suyo.demografia.serie) apuntar(suyo.demografia, mes);
    for (const estado of Object.values(partida.paises)) avanzarPoblacion(estado);
    if (suyo?.demografia) apuntar(suyo.demografia, mes + 1);
  }
};
