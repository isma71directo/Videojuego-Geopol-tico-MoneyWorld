/**
 * Cómo estaría un país dentro de unos meses si se aprueba una ley de población (migración o familias), con
 * las mismas reglas que la partida: su población, su economía y su presupuesto avanzan a la vez, en una
 * copia (Fase 35). Motor puro, sin interfaz.
 */
import type { PaisConDatos } from './acontecimientos';
import { durezaDe } from './economia';
import { mundoMigratorio, popularidadPorConvivencia } from './migracion';
import type { Partida } from './partida';
import { avanzarPoblacion } from './poblacion';
import { simular, type MesPrevisto } from './prevision';

/** Los dos años que se enseñan. */
export const MESES_POBLACION = 24;

export interface PoblacionPrevista<E extends PaisConDatos> {
  /** El país al cabo de esos meses. */
  copia: E;
  mes: MesPrevisto;
  /** Los puntos de popularidad que da o quita la convivencia en ese tiempo. */
  popularidad: number;
}

/** `aplicar`: lo que se aprueba el primer mes (null: no cambia nada). */
export function preverPoblacion<E extends PaisConDatos>(
  partida: Partida,
  pais: string,
  estado: E,
  aplicar: ((copia: E) => void) | null,
  meses = MESES_POBLACION,
): PoblacionPrevista<E> {
  const mundo = mundoMigratorio(partida);
  const copia = structuredClone({
    demografia: estado.demografia,
    migracion: estado.migracion,
    familias: estado.familias,
    acciones: estado.acciones,
  }) as E;
  let popularidad = 0;
  const { economia, presupuesto, mercado, tesoreria } = estado;
  const { meses: previstos } = simular(
    pais,
    { economia, presupuesto, mercado: mercado ?? null, tesoreria },
    {
      fecha: partida.fecha,
      meses,
      dureza: durezaDe(partida.opciones.dificultad),
      popularidad: estado.popularidad,
      cadaMes: (mes, suyo) => {
        copia.economia = suyo.economia;
        copia.presupuesto = suyo.presupuesto;
        if (mes === 0) aplicar?.(copia);
        avanzarPoblacion(copia, mundo);
        if (copia.migracion) {
          popularidad += popularidadPorConvivencia(copia.migracion.convivencia);
        }
        return undefined;
      },
    },
  );
  return { copia, mes: previstos.at(-1)!, popularidad };
}
