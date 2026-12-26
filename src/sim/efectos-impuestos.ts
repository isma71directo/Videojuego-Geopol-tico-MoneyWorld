/**
 * Lo que hacen los impuestos además de recaudar (tarea f25-t1; GDD 6.3, «Efectos»):
 *
 * - Precios: los que se pagan al comprar acaban en los precios. Subirlos los empuja una vez;
 *   bajarlos los baja, pero menos.
 * - Desigualdad: el índice de Gini sube si pagan más los que menos tienen (IVA, copagos), si hay más
 *   paro o si se gasta menos en ayudas; baja si pagan más los que más tienen.
 * - Empresas: si pagan mucho más que antes, se van a otro país, con su capital y sus empleos. Si
 *   pagan menos, llegan, pero más despacio.
 *
 * (Lo que frenan el consumo y la inversión está en `llevarALaEconomia`, en src/sim/presupuesto.ts.)
 * Todo, frente a como era al empezar: si nadie decide nada, los impuestos no cambian nada.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/efectos-impuestos.json.
 */
import config from './config/efectos-impuestos.json';
import { perderEmpresas, type EconomiaPais } from './economia';
import {
  cambiarImpuesto,
  crearImpuesto,
  DEFINICIONES,
  desigualdadTrasIrpf,
  IMPUESTOS,
  quienPaga,
  quitarImpuesto,
  rendimientoDe,
  tipoEfectivoDe,
  tipoMedio,
  type GrupoPagador,
  type Impuesto,
  type ImpuestosPais,
} from './impuestos';
import type { Sistema } from './motor';
import type { EstadoPais, Partida } from './partida';
import {
  basesDeIngresos,
  transferencias,
  type CambioPresupuesto,
  type PresupuestoPais,
} from './presupuesto';

/** Lo que pesan los impuestos de un país, en % de su PIB. */
interface PesoImpuestos {
  /** Lo que ponen en los precios. */
  precios: number;
  /** Lo que mueven la desigualdad (puntos de Gini). */
  reparto: number;
  /** Lo que pagan las empresas. */
  empresas: number;
}

/** Lo que se ve de los impuestos un día (tarea f25-t2). */
export interface FotoImpuestos {
  /** Lo que recaudan al año todos los impuestos (dólares). */
  recaudacion: number;
  /** El nivel de precios (1 al empezar la partida). */
  precios: number;
  /** El paro y el índice de Gini. */
  paro: number;
  gini: number;
}

/** Lo que se previó al aprobar unos impuestos y lo que ha pasado desde entonces, mes a mes. */
export interface PrevisionRecordada {
  fecha: string;
  previsto: FotoImpuestos[];
  real: FotoImpuestos[];
}

export interface EfectosImpuestos {
  /** Desigualdad: el índice de Gini, de 0 (todos igual) a 100. */
  gini: number;
  /** Las empresas que hay, frente a las del principio (1). */
  empresas: number;
  /** Lo que los impuestos ya han puesto en los precios (% del PIB). */
  precios: number;
  /** Cómo era todo al empezar a contar. */
  base: {
    gini: number;
    reparto: number;
    empresas: number;
    /** Lo que se gastaba en ayudas (% del PIB) y el paro (%). */
    ayudas: number;
    paro: number;
  };
  /** Cada mes desde que empezó (para los gráficos). */
  serie: { gini: number[]; empresas: number[] };
  /** Los puntos de Gini que pone o quita lo que se separan las rentas de las regiones (Fase 36). */
  territorio?: number;
  /** Los que pone o quita la ley laboral, y lo que pagan de más las empresas por ella (% del PIB; Fase 37). */
  laboral?: number;
  costeLaboral?: number;
  /** Las que llegan o se van por lo demás que atrae o aleja: sueldos, energía, orden… (tanto por uno; Fase 55). */
  entorno?: number;
  /** Los que pone o quita el sistema de pensiones (Fase 38). */
  pensiones?: number;
  /** Los que pone o quita la cobertura de la sanidad pública (Fase 39). */
  sanidad?: number;
  /** Y los que pone o quita la educación con los años (Fase 41). */
  educacion?: number;
  /** Y los que pone o quita lo que cuesta el alquiler (Fase 49). */
  vivienda?: number;
  /** Lo previsto con los últimos impuestos aprobados (tarea f25-t2; solo el jugador). */
  prevista?: PrevisionRecordada;
}

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

const traslado = config.precios.traslado as Record<string, number>;
const repartoDe = config.desigualdad.reparto as Record<GrupoPagador, number>;
/** Lo que un punto del PIB en cada impuesto mueve la desigualdad (el IRPF, por sus tramos). */
const REPARTO = Object.fromEntries(
  IMPUESTOS.map((k) => {
    const { afecta } = DEFINICIONES[k];
    return [
      k,
      k === 'irpf' ? 0 : afecta.reduce((total, g) => total + repartoDe[g], 0) / afecta.length,
    ];
  }),
) as Record<Impuesto, number>;

/** Lo que toca pagar por un impuesto (% del PIB), se acabe pagando o no. */
export const cargaDe = (k: Impuesto, i: ImpuestosPais): number =>
  i.activos[k]
    ? 100 *
      tipoMedio(k, i, i.desigualdad) *
      rendimientoDe(i, k) *
      i.pesos[DEFINICIONES[k].categoria]
    : 0;

export function pesoDeLosImpuestos(i: ImpuestosPais): PesoImpuestos {
  const peso = { precios: 0, reparto: 0, empresas: 0 };
  for (const k of IMPUESTOS) {
    const carga = cargaDe(k, i);
    if (carga === 0) continue;
    peso.precios += carga * traslado[DEFINICIONES[k].grupo]!;
    peso.reparto += carga * REPARTO[k];
    peso.empresas += carga * quienPaga(k).empresas;
  }
  peso.reparto += 100 * config.desigualdad.pesoSueldos * desigualdadTrasIrpf(i);
  return peso;
}

/** Lo que se gasta en pensiones, paro y programas, en % del PIB (con el paro del principio). */
function ayudasDe(presupuesto: PresupuestoPais, economia: EconomiaPais): number {
  const potencial = economia.pibPotencial * economia.nivelPrecios;
  return potencial > 0
    ? (100 * transferencias(presupuesto, presupuesto.referencia.paro)) / potencial
    : 0;
}

/** Los efectos al empezar a contar, con el Gini del país (sin él, uno normal). */
export function efectosIniciales(
  gini: number | null | undefined,
  presupuesto: PresupuestoPais,
  economia: EconomiaPais,
): EfectosImpuestos {
  const peso = pesoDeLosImpuestos(presupuesto.impuestos);
  const inicial = gini ?? config.desigualdad.sinDato;
  return {
    gini: inicial,
    empresas: 1,
    precios: peso.precios,
    base: {
      gini: inicial,
      reparto: peso.reparto,
      empresas: peso.empresas,
      ayudas: ayudasDe(presupuesto, economia),
      paro: economia.paro * 100,
    },
    serie: { gini: [inicial], empresas: [1] },
  };
}

/** Lo que pagan de más las empresas que al empezar (% del PIB; negativo, de menos). */
export function presionEmpresas(presupuesto: PresupuestoPais): number {
  const { efectos, impuestos } = presupuesto;
  return efectos
    ? pesoDeLosImpuestos(impuestos).empresas - efectos.base.empresas + (efectos.costeLaboral ?? 0)
    : 0;
}

/** El Gini al que lleva lo que hay ahora. */
export function giniObjetivo(presupuesto: PresupuestoPais, economia: EconomiaPais): number {
  const { efectos, impuestos } = presupuesto;
  const d = config.desigualdad;
  if (!efectos) return d.sinDato;
  const { base } = efectos;
  return entre(
    base.gini +
      (pesoDeLosImpuestos(impuestos).reparto - base.reparto) +
      d.porParo * (economia.paro * 100 - base.paro) +
      d.porAyudas * (ayudasDe(presupuesto, economia) - base.ayudas) +
      (efectos.territorio ?? 0) +
      (efectos.laboral ?? 0) +
      (efectos.pensiones ?? 0) +
      (efectos.sanidad ?? 0) +
      (efectos.educacion ?? 0) +
      (efectos.vivienda ?? 0),
    Math.min(d.minimo, base.gini),
    Math.max(d.maximo, base.gini),
  );
}

/** Las empresas que acabaría habiendo con lo que pagan ahora. */
export function empresasObjetivo(presupuesto: PresupuestoPais): number {
  const e = config.empresas;
  const deMas = presionEmpresas(presupuesto);
  return entre(
    (deMas > 0 ? 1 - e.salida * Math.max(0, deMas - e.tolerancia) : 1 - e.llegada * deMas) +
      (presupuesto.efectos?.entorno ?? 0),
    e.minimo,
    e.maximo,
  );
}

/** Los impuestos de un país con unos cambios ya hechos (sin tocar los de ahora). */
export function conCambios(
  impuestos: ImpuestosPais,
  cambios: readonly CambioPresupuesto[],
): ImpuestosPais {
  const despues = structuredClone(impuestos);
  for (const cambio of cambios) {
    if (cambio.tipo === 'impuesto') cambiarImpuesto(despues, cambio.impuesto, cambio.valor);
    else if (cambio.tipo === 'crearImpuesto') {
      crearImpuesto(despues, cambio.impuesto, cambio.valor);
      delete despues.estreno[cambio.impuesto];
    } else if (cambio.tipo === 'quitarImpuesto') quitarImpuesto(despues, cambio.impuesto);
  }
  return despues;
}

/** Lo que traen unos cambios en los impuestos cuando se han notado del todo, frente a no hacerlos. */
export interface Consecuencias {
  /** Lo que suben los precios (%). */
  precios: number;
  /** Puntos de Gini (positivo: más desigualdad). */
  desigualdad: number;
  /** Las empresas que llegan o (negativo) se van (%). */
  empresas: number;
}

export function consecuenciasDe(
  presupuesto: PresupuestoPais,
  economia: EconomiaPais,
  cambios: readonly CambioPresupuesto[],
): Consecuencias {
  const impuestos = conCambios(presupuesto.impuestos, cambios);
  const antes = pesoDeLosImpuestos(presupuesto.impuestos);
  const despues = pesoDeLosImpuestos(impuestos);
  return {
    precios: 100 * loQueSubenLosPrecios(despues.precios - antes.precios, economia),
    desigualdad: despues.reparto - antes.reparto,
    empresas:
      100 * (empresasObjetivo({ ...presupuesto, impuestos }) - empresasObjetivo(presupuesto)),
  };
}

/** Lo que cambian los precios (tanto por uno) si los impuestos ponen en ellos `puntos` del PIB más. */
export function loQueSubenLosPrecios(puntos: number, economia: EconomiaPais): number {
  const p = config.precios;
  const consumo = Math.max(p.consumoMinimo, economia.demandaBase.consumo);
  return (puntos / 100 / consumo) * (puntos < 0 ? p.bajada : 1);
}

const redondear = (n: number, decimales: number): number =>
  Math.round(n * 10 ** decimales) / 10 ** decimales;

/** Lo que recaudan al año los impuestos de un país, con los de hoy, por grupos. */
export function recaudacionPorGrupo(
  { impuestos }: Pick<PresupuestoPais, 'impuestos'>,
  economia: EconomiaPais,
): Record<string, number> {
  const bases = basesDeIngresos(economia);
  const grupos: Record<string, number> = {};
  for (const k of IMPUESTOS) {
    if (!impuestos.activos[k]) continue;
    const { grupo, categoria } = DEFINICIONES[k];
    grupos[grupo] = (grupos[grupo] ?? 0) + tipoEfectivoDe(k, impuestos) * bases[categoria];
  }
  return grupos;
}

/** Y en total. */
export const recaudacionDeImpuestos = (
  presupuesto: Pick<PresupuestoPais, 'impuestos'>,
  economia: EconomiaPais,
): number =>
  Object.values(recaudacionPorGrupo(presupuesto, economia)).reduce((total, n) => total + n, 0);

export const fotoDeLosImpuestos = (
  presupuesto: PresupuestoPais,
  economia: EconomiaPais,
): FotoImpuestos => ({
  recaudacion: Math.round(recaudacionDeImpuestos(presupuesto, economia)),
  precios: redondear(economia.nivelPrecios, 5),
  paro: redondear(economia.paro, 5),
  gini: redondear(presupuesto.efectos?.gini ?? config.desigualdad.sinDato, 2),
});

/** Un mes: los impuestos llegan a los precios, a la desigualdad y a las empresas. */
export function avanzarEfectos(presupuesto: PresupuestoPais, economia: EconomiaPais): void {
  const { efectos, impuestos } = presupuesto;
  if (!efectos) return;
  // Los precios: lo que ha cambiado este mes se irá notando (avanzarInflacion).
  const { precios } = pesoDeLosImpuestos(impuestos);
  const cambio = precios - efectos.precios;
  if (Math.abs(cambio) > 1e-9) {
    economia.preciosPendientes =
      (economia.preciosPendientes ?? 0) + loQueSubenLosPrecios(cambio, economia);
    efectos.precios = precios;
  }
  // La desigualdad se acerca a la que toca.
  efectos.gini += (giniObjetivo(presupuesto, economia) - efectos.gini) * config.desigualdad.ritmo;
  // Las empresas que se van se llevan su capital y sus empleos; las que llegan los traen.
  const e = config.empresas;
  const falta = empresasObjetivo(presupuesto) - efectos.empresas;
  if (Math.abs(falta) > 1e-6) {
    const antes = efectos.empresas;
    efectos.empresas += falta * (falta < 0 ? e.ritmoSalida : e.ritmoLlegada);
    perderEmpresas(economia, 1 - efectos.empresas / antes, e.empleos);
  }
  efectos.serie.gini.push(redondear(efectos.gini, 2));
  efectos.serie.empresas.push(redondear(efectos.empresas, 4));
  // Y lo que ha pasado de verdad, junto a lo que se previó.
  const { prevista } = efectos;
  if (prevista && prevista.real.length < prevista.previsto.length) {
    prevista.real.push(fotoDeLosImpuestos(presupuesto, economia));
  }
}

export type TipoTentado = keyof typeof config.tentacion;

/** Por cuánto se multiplica la probabilidad de algo que hacen las empresas, con lo que pagan. */
export function tentacion(tipo: string, presupuesto: PresupuestoPais): number {
  const suya = config.tentacion[tipo as TipoTentado];
  if (!suya) return 1;
  const [minimo, maximo] = suya.limites as [number, number];
  return entre(1 + suya.porPunto * presionEmpresas(presupuesto), minimo, maximo);
}

/** Da los efectos a los países de una partida guardada antes de la v0.26 (al cargarla). */
export function completarEfectos(
  partida: Pick<Partida, 'paises'>,
  paises: Record<string, { datos: Record<string, number | null | undefined> }>,
): void {
  for (const [id, estado] of Object.entries(partida.paises)) {
    if (!estado.presupuesto?.efectos) estrenarEfectos(estado, paises[id]?.datos.gini);
  }
}

/** ¿Le faltan a algún país? (Partidas anteriores a la v0.26.) */
export const faltanEfectos = (partida: Pick<Partida, 'paises'>): boolean =>
  Object.values(partida.paises).some(
    ({ presupuesto, economia }) => presupuesto && economia && !presupuesto.efectos,
  );

export function estrenarEfectos(estado: EstadoPais, gini: number | null | undefined): void {
  const { presupuesto, economia } = estado;
  if (presupuesto && economia) {
    presupuesto.efectos = efectosIniciales(gini, presupuesto, economia);
  }
}

/** Sistema de los efectos de los impuestos: cada mes, después de Hacienda. */
export const sistemaEfectos: Sistema = (pasos, partida) => {
  for (const paso of pasos) {
    if (paso.ritmo !== 'mensual') continue;
    for (const { presupuesto, economia } of Object.values(partida.paises)) {
      if (presupuesto && economia) avanzarEfectos(presupuesto, economia);
    }
  }
};
