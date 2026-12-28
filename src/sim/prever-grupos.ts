/**
 * Quién gana y quién pierde (tarea f63-t3): antes de decidir unos impuestos, un presupuesto o una ley, lo que
 * cambiaría la opinión de cada grupo social en los meses siguientes, si todo lo demás sigue igual.
 *
 * Se prueba el cambio en una copia del país, ya notado del todo, y se comparan las notas de los temas que le
 * importan a cada grupo (src/sim/temas-sociales.ts). Lo de la partida no se toca.
 *
 * Motor puro, sin interfaz.
 */
import type { PaisConDatos } from './acontecimientos';
import { durezaDe } from './economia';
import { costeDeLaPolitica, puntosDeEducacion, type Educacion } from './educacion';
import { conCambios, consecuenciasDe, recaudacionDeImpuestos } from './efectos-impuestos';
import type { Familias } from './familias';
import { GRUPOS_SOCIALES, haciaDonde, pesosDe, puntosDeGestos, type Grupo } from './grupos';
import { aplicarCambio } from './hacienda';
import { aplicarLaboral, paroPorLaLey, type Laboral } from './laboral';
import { costeDeLaLeyEducativa, type EstadoEducacion } from './ley-educacion';
import { costeDelCambio, type EstadoConFamilias } from './ley-familias';
import { preverMigracion } from './ley-migracion';
import { costeDeReforma, type EstadoPensiones } from './ley-pensiones';
import { preverSanidad, type EstadoSanidad } from './ley-sanidad';
import { ponerPolitica } from './migracion';
import type { Partida } from './partida';
import { animoObjetivo, aplicarPensiones, type Pensiones } from './pensiones';
import { MINISTERIOS, type CambioPresupuesto } from './presupuesto';
import { calidadObjetivo } from './servicios';
import { notasDeLosTemas } from './temas-sociales';

export const LEYES_CON_GRUPOS = [
  'laboral',
  'pensiones',
  'familias',
  'migracion',
  'sanidad',
  'educacion',
  'personalSanitario',
  'politicaEducativa',
] as const;
export type LeyConGrupos = (typeof LEYES_CON_GRUPOS)[number];
/** Lo que se está pensando: unos cambios del presupuesto y los impuestos, o una ley. */
export type LoQueSePrueba =
  { cambios: readonly CambioPresupuesto[] } | { ley: LeyConGrupos; cambio: object };

/** Lo que sube o baja la opinión de un grupo, en puntos (de 0 a 100). */
export interface CambioDeGrupo {
  grupo: Grupo;
  puntos: number;
}
export interface QuienGana {
  /** De quien más gana a quien más pierde; sin los que se quedan igual. */
  grupos: CambioDeGrupo[];
  /** Lo que cambia la opinión media, contando cada grupo según su peso. */
  media: number;
}

/** Desde cuántos puntos se tiene en cuenta a un grupo. */
const DESDE = 0.1;
/** Los años en los que se mira cómo queda la sanidad: el personal y las listas de espera van despacio. */
const ANIOS_SANIDAD = 5;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const redondo = (n: number): number => Math.round(n * 10) / 10 + 0;

const DE_IMPUESTOS = ['impuesto', 'crearImpuesto', 'quitarImpuesto'];

/** Los cambios del presupuesto y de los impuestos, ya en marcha. */
function conPresupuesto(copia: PaisConDatos, cambios: readonly CambioPresupuesto[]): void {
  const { presupuesto, economia } = copia;
  const deImpuestos = cambios.filter((c) => DE_IMPUESTOS.includes(c.tipo));
  if (deImpuestos.length > 0) {
    const antes = recaudacionDeImpuestos(presupuesto, economia);
    const { desigualdad } = consecuenciasDe(presupuesto, economia, deImpuestos);
    if (presupuesto.efectos) presupuesto.efectos.gini += desigualdad;
    presupuesto.impuestos = conCambios(presupuesto.impuestos, deImpuestos);
    // (Para las cuentas solo importa el total: da igual en qué ingreso se apunte.)
    presupuesto.ingresos.otrosIngresos += recaudacionDeImpuestos(presupuesto, economia) - antes;
  }
  const subida = (): number => presupuesto.revalorizacion ?? Math.max(0, economia.inflacion);
  const era = subida();
  for (const c of cambios) {
    if (!DE_IMPUESTOS.includes(c.tipo)) aplicarCambio(presupuesto, economia, null, c);
  }
  // Las pensiones: lo que se nota en un año con la nueva subida.
  presupuesto.transversales.pensiones *= (1 + subida()) / (1 + era);
}

/** Una ley, ya en marcha del todo. */
function conLey(
  copia: PaisConDatos,
  estado: PaisConDatos,
  ley: LeyConGrupos,
  cambio: object,
  { partida, pais }: { partida: Partida; pais: string },
): void {
  const { presupuesto, economia } = copia;
  const { transversales } = presupuesto;
  const sistema = (m: 'sanidad' | 'educacion', puntos: number): void => {
    if (presupuesto.servicios) {
      presupuesto.servicios.sistema = { ...presupuesto.servicios.sistema, [m]: puntos };
    }
  };
  if (ley === 'laboral') {
    const suyo = copia as PaisConDatos & { laboral: Laboral };
    const era = paroPorLaLey(suyo.laboral, economia.nivelRenta);
    aplicarLaboral(suyo as Parameters<typeof aplicarLaboral>[0], cambio, partida.fecha);
    economia.paro = entre(
      economia.paro + paroPorLaLey(suyo.laboral, economia.nivelRenta) - era,
      0,
      1,
    );
  } else if (ley === 'pensiones') {
    transversales.pensiones += costeDeReforma(estado as EstadoPensiones, cambio);
    const p = copia.pensiones as Pensiones;
    aplicarPensiones(p, cambio, partida.fecha);
    p.hoy.edad = p.politica.edad;
  } else if (ley === 'familias') {
    const f = copia.familias as Familias;
    transversales.familias =
      (transversales.familias ?? 0) + costeDelCambio(estado as EstadoConFamilias, cambio);
    Object.assign(f.politica, cambio);
    f.hoy.guarderias += f.politica.guarderias - estado.familias!.politica.guarderias;
    f.hoy.planificacion += f.politica.planificacion - estado.familias!.politica.planificacion;
  } else if (ley === 'migracion') {
    const [sin, con] = [null, cambio].map((c) => preverMigracion(partida, pais, c));
    ponerPolitica(copia, cambio);
    copia.migracion!.convivencia += (con?.convivencia ?? 0) - (sin?.convivencia ?? 0);
  } else if (ley === 'sanidad') {
    compararSanidad(copia, estado, { modelo: cambio });
  } else if (ley === 'personalSanitario') {
    compararSanidad(copia, estado, { politica: cambio });
  } else {
    const e = copia.educacion as Educacion;
    const suyo = estado as EstadoEducacion;
    const era = puntosDeEducacion(e);
    if (ley === 'educacion') {
      transversales.educacion =
        (transversales.educacion ?? 0) + costeDeLaLeyEducativa(suyo, cambio);
      Object.assign(e.modelo, cambio);
      for (const k of ['obligatoria', 'concertada'] as const) {
        e.hoy[k] += e.modelo[k] - suyo.educacion.modelo[k];
      }
    } else {
      const politica = { ...e.politica, ...cambio };
      transversales.educacion =
        (transversales.educacion ?? 0) +
        costeDeLaPolitica(suyo, politica) -
        costeDeLaPolitica(suyo);
      e.sueldo += politica.sueldo - e.politica.sueldo;
      e.politica = politica;
    }
    const ya = presupuesto.servicios?.sistema?.educacion ?? 0;
    sistema('educacion', ya + puntosDeEducacion(e) - era);
  }
}

/** Lo que cambia la calidad de la sanidad en unos años (ya cuenta con el personal, las camas y las listas). */
function compararSanidad(
  copia: PaisConDatos,
  estado: PaisConDatos,
  prueba: Parameters<typeof preverSanidad>[1],
): void {
  const { servicios } = copia.presupuesto;
  if (!servicios) return;
  const [sin, con] = [{}, prueba].map((x) =>
    preverSanidad(estado as EstadoSanidad, x, ANIOS_SANIDAD),
  );
  const ya = servicios.sistema?.sanidad ?? 0;
  servicios.sistema = { ...servicios.sistema, sanidad: ya + con!.calidad - sin!.calidad };
  copia.presupuesto.transversales.sanidad =
    (estado.presupuesto.transversales.sanidad ?? 0) + con!.coste - sin!.coste;
}

/** Quién gana y quién pierde con lo que se está pensando. Null si el país no tiene grupos sociales. */
export function preverGrupos(
  partida: Partida,
  pais: string,
  prueba: LoQueSePrueba,
): QuienGana | null {
  const estado = partida.paises[pais] as PaisConDatos | undefined;
  if (!estado?.presupuesto || !estado.economia || !estado.grupos) return null;
  const { grupos } = estado;
  const copia = {
    ...estado,
    ...structuredClone({
      presupuesto: estado.presupuesto,
      economia: estado.economia,
      laboral: estado.laboral,
      pensiones: estado.pensiones,
      familias: estado.familias,
      migracion: estado.migracion,
      educacion: estado.educacion,
    }),
  } as PaisConDatos;
  if ('cambios' in prueba) conPresupuesto(copia, prueba.cambios);
  else conLey(copia, estado, prueba.ley, prueba.cambio, { partida, pais });
  // La calidad de los servicios a la que lleva, y la satisfacción de los mayores.
  const [antes, despues] = [estado.presupuesto, copia.presupuesto];
  if (antes.servicios && despues.servicios) {
    for (const m of MINISTERIOS) {
      const cambio =
        calidadObjetivo(despues.servicios, despues, copia.economia, m) -
        calidadObjetivo(antes.servicios, antes, estado.economia, m);
      despues.servicios.calidad[m] = entre(antes.servicios.calidad[m] + cambio, 0, 100);
    }
  }
  if (copia.pensiones && copia.demografia) {
    copia.pensiones.animo += animoObjetivo(copia) - animoObjetivo(estado);
  }
  const dureza = durezaDe(partida.opciones.dificultad);
  const [eran, seran] = [estado, copia].map((x) => {
    const notas = notasDeLosTemas(x, grupos.base, pais, partida.fecha);
    return GRUPOS_SOCIALES.map((g) => {
      const gestos = puntosDeGestos(grupos, g, partida.fecha);
      return haciaDonde(g, notas, grupos.normal, dureza, gestos, estado.opinion?.pesan);
    });
  });
  const pesos = pesosDe(estado, pais);
  const cambios = GRUPOS_SOCIALES.map((grupo, i) => ({ grupo, puntos: seran![i]! - eran![i]! }));
  return {
    grupos: cambios
      .map(({ grupo, puntos }) => ({ grupo, puntos: redondo(puntos) }))
      .filter(({ puntos }) => Math.abs(puntos) >= DESDE)
      .sort((a, b) => b.puntos - a.puntos),
    media: redondo(cambios.reduce((t, { grupo, puntos }) => t + puntos * pesos[grupo], 0)),
  };
}
