/**
 * Previsión del presupuesto (tarea f19-t3): qué pasaría en los próximos meses con un presupuesto
 * (o sin cambiar nada), si no cambia nada más. Usa las mismas reglas que la partida (economía,
 * presupuesto, mercado de la deuda y Hacienda, por ese orden, con su banco central) sobre una copia del país, sin el
 * contagio de los demás. Motor puro.
 */
import { conDatos, riesgoDeProtestas } from './acontecimientos';
import { preverMes, type BancoCentral } from './banco-central';
import { mesDeLaBanca, riesgoDeEstallido, solvencia, type Banca } from './banca';
import { creditoDelPais } from './banca-publica';
import { avanzarMercado, gestionarCrisis, type MercadoDeuda, type Rating } from './deuda';
import {
  avanzarMes,
  durezaDe,
  pibNominal,
  SECTORES,
  type EconomiaPais,
  type Sector,
} from './economia';
import {
  avanzarEfectos,
  fotoDeLosImpuestos,
  recaudacionPorGrupo,
  type FotoImpuestos,
} from './efectos-impuestos';
import { haciendaDelMes, type PresupuestoDecidido } from './hacienda';
import { cambioPara, preverMoneda, type CambioPrevisto, type Moneda } from './moneda';
import type { EstadoPais, Partida } from './partida';
import {
  avanzarPresupuesto,
  saldo,
  totalGastos,
  totalIngresos,
  type CambioPresupuesto,
  type PresupuestoPais,
} from './presupuesto';

/** Lo que se necesita del país para prever. */
export interface PaisParaPrever {
  economia: EconomiaPais;
  presupuesto: PresupuestoPais;
  mercado: MercadoDeuda | null;
  tesoreria: number;
}

/** Cómo acaba la previsión (dinero al año, deuda en dinero, prima en puntos). */
export interface Prevision {
  ingresos: number;
  gastos: number;
  saldo: number;
  deuda: number;
  pibNominal: number;
  prima: number | null;
  rating: Rating | null;
  /** ¿Se cerrarían los mercados por el camino? */
  cerrado: boolean;
}

/** Un mes de la previsión (tarea f25-t2): lo que se vería ese día 1. */
export interface MesPrevisto extends FotoImpuestos {
  fecha: string;
  /** Dinero al año, y la deuda. */
  saldo: number;
  deuda: number;
  /** La economía sin contar la subida de los precios (dólares al año). */
  pib: number;
  /** Inflación y paro (tanto por uno); tipo oficial y tipo que pide el mercado (%). */
  inflacion: number;
  paro: number;
  tipo: number | null;
  tipoMercado: number | null;
  empresas: number;
  /** Lo que se vende y se compra fuera (dólares de 2010 al año). */
  exportaciones: number;
  importaciones: number;
  /** Su moneda, si es solo suya (Fase 27). */
  moneda: Pick<Moneda, 'regimen' | 'reservas' | 'valor'> | null;
  /** El crédito de sus bancos (dólares de 2010), el precio de la vivienda (2010 = 100) y el riesgo de
   * que estalle una burbuja en un año (tanto por uno); sin bancos, null. */
  credito: number | null;
  /** Lo que ha costado al Estado su banca pública desde que abrió (dólares). */
  bancaPublica: number;
  vivienda: number | null;
  estallido: number | null;
  /** El capital de cada banco por cada 100 prestados. */
  capital: Record<number, number>;
  /** Lo que han costado los acuerdos de crédito en vigor (dólares). */
  acuerdos: number;
  /** Lo que producen al año los bancos de fuera instalados aquí, y lo que han costado (dólares). */
  centro: number;
  costeCentro: number;
  /** Lo que produce cada sector (dólares al año, sin la subida de los precios). */
  sectores: Record<Sector, number>;
  /** De qué impuestos sale lo que se recauda (dinero al año). */
  grupos: Record<string, number>;
  /** La probabilidad de una protesta en un año, con lo que hay ese mes (sin los datos, null). */
  protestas: number | null;
}

/** Lo que se prevé: cómo acaba y cada mes, desde hoy (el primero) hasta el último. */
export interface Simulacion {
  final: Prevision;
  meses: MesPrevisto[];
}

/** Los meses que se prevén. */
export const MESES_PREVISION = 12;

/** El día 1 de los `meses` meses siguientes a `fecha` («AAAA-MM-DD»). */
export function diasUnoSiguientes(fecha: string, meses: number): string[] {
  let anio = Number(fecha.slice(0, 4));
  let mes = Number(fecha.slice(5, 7));
  const dias: string[] = [];
  for (let k = 0; k < meses; k++) {
    mes += 1;
    if (mes > 12) {
      mes = 1;
      anio += 1;
    }
    dias.push(`${anio}-${String(mes).padStart(2, '0')}-01`);
  }
  return dias;
}

export interface OpcionesPrevision {
  fecha: string;
  decidido?: PresupuestoDecidido;
  /** Cambios de los ministerios ordenados hoy (ajuste f19-a1), cada uno cuando le toca. */
  cambios?: readonly CambioPresupuesto[];
  meses?: number;
  dureza?: number;
  /** La popularidad de hoy (para el riesgo de protestas). */
  popularidad?: number;
  /** Su banco central (Fase 26); sin él, los tipos de interés no se mueven. */
  banco?: BancoCentral;
  /** Sus bancos (Fase 28); sin ellos, el crédito sigue como está. */
  banca?: Banca;
  /** Su moneda (Fase 27); sin ella, el comercio no cambia. */
  cambio?: CambioPrevisto;
  /**
   * Lo que pasa al empezar cada mes (0, el primero): puede cambiar el país y darle otro banco u otra
   * moneda (salir de una unión, tarea f27-t3).
   */
  cadaMes?: (
    mes: number,
    pais: Pick<PaisParaPrever, 'economia' | 'presupuesto' | 'mercado'>,
    usa: { banco: BancoCentral | null; cambio: CambioPrevisto | null },
  ) => { banco: BancoCentral; cambio: CambioPrevisto } | undefined;
}

/**
 * Prevé `meses` meses de un país (el del jugador) desde `fecha`: con `decidido`, como si se
 * aprobara hoy (vale desde el día 1 del mes siguiente); sin él, sin cambiar nada.
 */
export const prever = (id: string, pais: PaisParaPrever, opciones: OpcionesPrevision): Prevision =>
  simular(id, pais, opciones).final;

/** Lo mismo que `prever`, mes a mes (tarea f25-t2: el simulador de impuestos). */
export function simular(id: string, pais: PaisParaPrever, opciones: OpcionesPrevision): Simulacion {
  const economia = structuredClone(pais.economia);
  const presupuesto = structuredClone(pais.presupuesto);
  const mercado = pais.mercado ? structuredClone(pais.mercado) : null;
  const estado = { tesoreria: pais.tesoreria };
  let banco = opciones.banco ? structuredClone(opciones.banco) : null;
  let cambio = opciones.cambio ? structuredClone(opciones.cambio) : null;
  const banca = opciones.banca ? structuredClone(opciones.banca) : null;
  let cerrado = mercado?.cerrado ?? false;
  const dias = diasUnoSiguientes(opciones.fecha, opciones.meses ?? MESES_PREVISION);
  const foto = (fecha: string): MesPrevisto => {
    const estado = { economia, presupuesto, popularidad: opciones.popularidad ?? 50 } as never;
    return {
      fecha,
      ...fotoDeLosImpuestos(presupuesto, economia),
      saldo: saldo(presupuesto),
      deuda: presupuesto.deuda,
      pib: economia.pib,
      inflacion: economia.inflacion,
      paro: economia.paro,
      tipo: economia.monetaria?.tipo ?? null,
      tipoMercado: mercado?.tipoMercado ?? null,
      empresas: presupuesto.efectos?.empresas ?? 1,
      exportaciones: economia.pib * economia.demanda.exportaciones,
      importaciones: economia.pib * economia.demanda.importaciones,
      moneda: cambio?.propia
        ? {
            regimen: cambio.moneda.regimen,
            reservas: cambio.moneda.reservas,
            valor: cambio.moneda.valor,
          }
        : null,
      credito: banca ? creditoDelPais(banca) : null,
      bancaPublica: (banca?.publica?.coste ?? 0) * economia.nivelPrecios,
      capital: Object.fromEntries((banca?.bancos ?? []).map((b) => [b.id, solvencia(b)])),
      acuerdos: (banca?.acuerdos ?? []).reduce((t, a) => t + a.coste, 0) * economia.nivelPrecios,
      centro: (banca?.centro?.tamano ?? 0) * economia.pib,
      costeCentro: (banca?.centro?.coste ?? 0) * economia.nivelPrecios,
      sectores: Object.fromEntries(SECTORES.map((s) => [s, economia.sectores[s].valor])) as Record<
        Sector,
        number
      >,
      vivienda: banca ? 100 * banca.vivienda.precio : null,
      estallido: banca ? riesgoDeEstallido(banca, economia) : null,
      grupos: recaudacionPorGrupo(presupuesto, economia),
      protestas: conDatos(estado) ? riesgoDeProtestas(id, estado) : null,
    };
  };
  const meses = [foto(opciones.fecha)];
  dias.forEach((dia, k) => {
    const nuevo = opciones.cadaMes?.(k, { economia, presupuesto, mercado }, { banco, cambio });
    if (nuevo) ({ banco, cambio } = nuevo);
    if (banco) preverMes(id, banco, economia, dia);
    if (cambio) preverMoneda({ economia, presupuesto, mercado } as EstadoPais, cambio);
    if (banca) estado.tesoreria += mesDeLaBanca(banca, economia) * economia.nivelPrecios;
    avanzarMes(economia);
    avanzarPresupuesto(presupuesto, economia, estado);
    if (mercado) {
      avanzarMercado(id, mercado, economia, presupuesto, 0, opciones.dureza ?? 1);
      gestionarCrisis(mercado, economia, presupuesto, {
        esJugador: true,
        dureza: opciones.dureza,
      });
      cerrado ||= mercado.cerrado;
    }
    haciendaDelMes(presupuesto, economia, mercado, {
      esJugador: true,
      fecha: dia,
      decidido: k === 0 ? opciones.decidido : undefined,
      cambios: k === 0 ? opciones.cambios : undefined,
      estado,
    });
    avanzarEfectos(presupuesto, economia);
    meses.push(foto(dia));
  });
  const final: Prevision = {
    ingresos: totalIngresos(presupuesto),
    gastos: totalGastos(presupuesto),
    saldo: saldo(presupuesto),
    deuda: presupuesto.deuda,
    pibNominal: pibNominal(economia),
    prima: mercado?.prima ?? null,
    rating: mercado?.rating ?? null,
    cerrado,
  };
  return { final, meses };
}

/** Los meses que se recuerdan de lo previsto al aprobar unos impuestos, para compararlo después. */
export const MESES_RECORDADOS = 24;

/**
 * Al aprobar unos impuestos, guarda lo que se prevé con ellos (tarea f25-t2): el simulador lo
 * compara cada mes con lo que pasa de verdad.
 */
export function recordarPrevision(partida: Partida): void {
  const { paisId } = partida.jugador;
  const estado = partida.paises[paisId];
  if (!estado?.presupuesto?.efectos || !estado.economia) return;
  const { economia, presupuesto, mercado, tesoreria } = estado;
  const { meses } = simular(
    paisId,
    { economia, presupuesto, mercado: mercado ?? null, tesoreria },
    {
      fecha: partida.fecha,
      cambios: partida.cambiosPresupuesto,
      cambio: cambioPara(partida, paisId),
      banca: estado.banca,
      meses: MESES_RECORDADOS,
      dureza: durezaDe(partida.opciones.dificultad),
    },
  );
  estado.presupuesto.efectos.prevista = {
    fecha: partida.fecha,
    previsto: meses.map(({ recaudacion, precios, paro, gini }) => ({
      recaudacion,
      precios,
      paro,
      gini,
    })),
    real: [fotoDeLosImpuestos(presupuesto, economia)],
  };
}
