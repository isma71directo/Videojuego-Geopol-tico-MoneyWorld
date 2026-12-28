/**
 * La calidad de los servicios de cada ministerio (tarea f22-t2), de 0 a 100: hospitales, colegios,
 * bomberos, juzgados, carreteras… Con ella se responde a las catástrofes (Fase 23).
 *
 * - Empieza en la que dan las instituciones del país en 2010.
 * - Va hacia la que da lo que se gasta: puestos, mantenimiento, programas e inversión, por
 *   habitante y descontando los precios. Recortar se nota antes que gastar más.
 * - Que empeore quita popularidad y crecimiento (src/sim/peso-servicios.ts).
 * - Lo que hoy es bueno, mañana es normal: sin gastar algo más cada año, empeora poco a poco.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/servicios.json.
 */
import { crearAzar } from './azar';
import config from './config/servicios.json';
import { institucionesDe2010 } from './instituciones';
import { durezaDe, type EconomiaPais } from './economia';
import type { Sistema } from './motor';
import type { EstadoPais, Partida } from './partida';
import { efectoEnServicio } from './impuestos';
import { notarLosServicios } from './peso-servicios';
import { MINISTERIOS, salarioMedio, type Ministerio, type PresupuestoPais } from './presupuesto';

export interface ServiciosPais {
  /** La calidad de ahora, de 0 a 100. */
  calidad: Record<Ministerio, number>;
  /** La de 2010 (o la de cuando se empezó a contar) y el esfuerzo que la daba. */
  base: Record<Ministerio, number>;
  esfuerzo: Record<Ministerio, number>;
  /** El sueldo medio real y la renta por trabajador de entonces. */
  sueldo: number;
  renta: number;
  /** Lo que rinde el dinero de cada ministerio con su ministro, frente al del principio (Fase 29). */
  rendimiento?: Record<Ministerio, number>;
  /** Los puntos que suman o restan las acciones en marcha (src/sim/acciones.ts). */
  acciones?: Partial<Record<Ministerio, number>>;
  /** Y los acuerdos con los personajes (src/sim/reuniones.ts). */
  acuerdos?: Partial<Record<Ministerio, number>>;
  /** Y lo propio de cada sistema: en la sanidad, el modelo y el personal que falta (src/sim/sanidad.ts). */
  sistema?: Partial<Record<Ministerio, number>>;
  /** Los puntos que suman o quitan la conexión a internet y los ciberataques (Fase 48). */
  internet?: Partial<Record<Ministerio, number>>;
  /** Y los que suma o quita lo que cuesta el alquiler, y los permisos para construir (Fase 49). */
  casas?: Partial<Record<Ministerio, number>>;
  /** Y la falta de agua y los ríos sucios (Fase 49). */
  agua?: Partial<Record<Ministerio, number>>;
  /** Y las minas, los bosques y los peces (Fase 50). */
  recursos?: Partial<Record<Ministerio, number>>;
  /** Y lo contentos que están los funcionarios, los policías y los militares (Fase 63). */
  grupos?: Partial<Record<Ministerio, number>>;
  /** Y sus edificios: su estado y si caben los que los usan (src/sim/infraestructuras.ts). */
  edificios?: Partial<Record<Ministerio, number>>;
  /** La popularidad que han quitado (o dado) hasta ahora, en puntos (src/sim/peso-servicios.ts). */
  notada?: number;
}

export type NivelServicio = 'muyBuena' | 'buena' | 'regular' | 'mala' | 'muyMala';

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const acotar = (n: number): number => entre(n, config.minimo, config.maximo);

export function nivelServicio(calidad: number): NivelServicio {
  const { niveles } = config;
  if (calidad >= niveles.muyBuena) return 'muyBuena';
  if (calidad >= niveles.buena) return 'buena';
  if (calidad >= niveles.regular) return 'regular';
  return calidad >= niveles.mala ? 'mala' : 'muyMala';
}

type EconomiaParaServicios = Pick<EconomiaPais, 'nivelPrecios' | 'pib' | 'paro'>;
type PresupuestoParaServicios = Pick<PresupuestoPais, 'ministerios' | 'empleados' | 'activos'> &
  Partial<Pick<PresupuestoPais, 'impuestos' | 'usuarios'>>;

/** Entre cuántos se reparte lo de un ministerio: los que lo usan (Fase 35) o, sin saberlo, los activos. */
function entreCuantos(presupuesto: PresupuestoParaServicios, ministerio: Ministerio): number {
  const { usuarios, activos } = presupuesto;
  if (!usuarios) return activos;
  return ministerio === 'sanidad' || ministerio === 'educacion'
    ? usuarios[ministerio]
    : usuarios.todos;
}

/** Lo que se gasta de verdad en un ministerio por cada uno que lo usa, sin los precios. */
export function esfuerzoDe(
  presupuesto: PresupuestoParaServicios,
  economia: EconomiaParaServicios,
  ministerio: Ministerio,
  sueldo: number,
): number {
  const gasto = presupuesto.ministerios[ministerio];
  const { partidas, puestos } = config;
  const cuantos = entreCuantos(presupuesto, ministerio);
  const real = (dinero: number): number => Math.max(0, dinero) / economia.nivelPrecios / cuantos;
  // Los puestos cuentan más que lo que cobra cada uno.
  const plantilla = (Math.max(0, presupuesto.empleados[ministerio]) * sueldo) / cuantos;
  const personal = Math.pow(plantilla, puestos) * Math.pow(real(gasto.personal), 1 - puestos);
  return (
    partidas.personal * personal +
    partidas.mantenimiento * real(gasto.mantenimiento) +
    partidas.programas * real(gasto.programas) +
    partidas.inversion * real(gasto.inversion)
  );
}

const rentaDe = (
  presupuesto: Pick<PresupuestoPais, 'activos'>,
  economia: EconomiaParaServicios,
): number => economia.pib / presupuesto.activos;

/** Los servicios de un país al empezar: los que dan sus instituciones (de 0 a 1). */
export function serviciosIniciales(
  id: string,
  instituciones: number,
  presupuesto: PresupuestoParaServicios,
  economia: EconomiaParaServicios,
): ServiciosPais {
  const sueldo = salarioMedio(presupuesto, economia as EconomiaPais) / economia.nivelPrecios;
  // Cada ministerio, algo mejor o peor que los demás; siempre igual en el mismo país.
  const azar = crearAzar([...id].reduce((n, letra) => n * 31 + letra.charCodeAt(0), 7));
  const base = {} as Record<Ministerio, number>;
  const esfuerzo = {} as Record<Ministerio, number>;
  for (const m of MINISTERIOS) {
    const nota = config.base + config.instituciones * instituciones;
    base[m] = acotar(nota + (azar.siguiente() * 2 - 1) * config.variedad);
    esfuerzo[m] = esfuerzoDe(presupuesto, economia, m, sueldo);
  }
  return {
    calidad: { ...base },
    base,
    esfuerzo,
    sueldo,
    renta: rentaDe(presupuesto, economia),
  };
}

/** La calidad a la que lleva lo que se gasta ahora en un ministerio. */
export function calidadObjetivo(
  servicios: ServiciosPais,
  presupuesto: PresupuestoParaServicios,
  economia: EconomiaParaServicios,
  ministerio: Ministerio,
): number {
  const antes = servicios.esfuerzo[ministerio];
  // Lo que cambian sus tasas y copagos (tarea f24-t1).
  // Y lo que hacen los programas y las intervenciones en marcha (tarea f33-t1).
  const tasas =
    (presupuesto.impuestos ? efectoEnServicio(presupuesto.impuestos, ministerio) : 0) +
    (servicios.acciones?.[ministerio] ?? 0) +
    (servicios.acuerdos?.[ministerio] ?? 0) +
    (servicios.sistema?.[ministerio] ?? 0) +
    (servicios.edificios?.[ministerio] ?? 0) +
    (servicios.internet?.[ministerio] ?? 0) +
    (servicios.casas?.[ministerio] ?? 0) +
    (servicios.agua?.[ministerio] ?? 0) +
    (servicios.recursos?.[ministerio] ?? 0) +
    (servicios.grupos?.[ministerio] ?? 0);
  if (antes <= 0) return acotar(servicios.base[ministerio] + tasas);
  const exigencia = Math.pow(
    Math.max(1, rentaDe(presupuesto, economia) / servicios.renta),
    config.exigencia,
  );
  const ahora =
    (esfuerzoDe(presupuesto, economia, ministerio, servicios.sueldo) / exigencia) *
    (servicios.rendimiento?.[ministerio] ?? 1);
  const base = servicios.base[ministerio];
  const parte = Math.pow(ahora / antes, config.respuesta);
  // Con menos, se queda en una parte de lo que era; con más, se acerca a 100 (cada vez cuesta más).
  return acotar((parte < 1 ? base * parte : 100 - (100 - base) / parte) + tasas);
}

/** Un mes: cada servicio se acerca a la calidad que da su gasto. */
export function avanzarServicios(
  servicios: ServiciosPais,
  presupuesto: PresupuestoParaServicios,
  economia: EconomiaParaServicios,
): void {
  for (const m of MINISTERIOS) {
    const objetivo = calidadObjetivo(servicios, presupuesto, economia, m);
    const falta = objetivo - servicios.calidad[m];
    servicios.calidad[m] = acotar(
      servicios.calidad[m] + falta * (falta < 0 ? config.desgaste : config.mejora),
    );
  }
}

/** Da a un país los servicios que le corresponden, si puede tenerlos. */
export function estrenarServicios(id: string, estado: EstadoPais): void {
  const { presupuesto, economia, mercado } = estado;
  if (!presupuesto || !economia) return;
  presupuesto.servicios = serviciosIniciales(
    id,
    institucionesDe2010(id, mercado),
    presupuesto,
    economia,
  );
}

/** Da los servicios a los países de una partida guardada antes de la v0.23 (al cargarla). */
export function completarServicios(partida: Pick<Partida, 'paises'>): void {
  for (const [id, estado] of Object.entries(partida.paises)) {
    if (!estado.presupuesto?.servicios) estrenarServicios(id, estado);
  }
}

/** Sistema de los servicios: cada mes, después de Hacienda. */
export const sistemaServicios: Sistema = (pasos, partida) => {
  for (const paso of pasos) {
    if (paso.ritmo !== 'mensual') continue;
    const dureza = durezaDe(partida.opciones.dificultad);
    for (const [id, estado] of Object.entries(partida.paises)) {
      if (!estado.presupuesto || !estado.economia) continue;
      // (Si a una partida antigua le faltaban, desde este mes.)
      if (!estado.presupuesto.servicios) estrenarServicios(id, estado);
      else {
        const { servicios } = estado.presupuesto;
        avanzarServicios(servicios, estado.presupuesto, estado.economia);
        // Lo que se nota que mejoren o empeoren (ajuste f33-a1).
        const cambio = notarLosServicios(servicios, estado.economia, dureza);
        estado.popularidad = Math.min(100, Math.max(0, estado.popularidad + cambio));
      }
    }
  }
};
