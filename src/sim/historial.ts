/**
 * El historial de la economía de cada país (tarea f26-t3): un valor por mes de cada indicador,
 * desde el 1 de enero de 2010, para los gráficos de Economía › Indicadores y para comparar unos
 * países con otros. Sale de las series que ya guardan la economía, el presupuesto y los bancos
 * centrales; aquí solo se ponen en la misma medida. También da los datos al día de las capas del
 * mapa.
 */
import { conAgua, esfuerzoDelPais } from './agua';
import { bancoDelPais } from './banco-central';
import { habitantes } from './demografia';
import { pibNominal, type EconomiaPais } from './economia';
import { conInfraestructuras, estadoDeTodas } from './infraestructuras';
import { mediaDelPais } from './transporte';
import type { Partida } from './partida';
import { saldo } from './presupuesto';
import { conVivienda, pesoDelAlquiler } from './vivienda';

/**
 * El PIB nominal de cada uno de los últimos `meses` meses (dólares al año): el real de cada mes por
 * el nivel de precios de entonces, que se reconstruye hacia atrás con la inflación de cada mes.
 */
export function pibNominalPorMes(
  economia: Pick<EconomiaPais, 'serie' | 'serieInflacion' | 'nivelPrecios'>,
  meses: number,
): number[] {
  const { serie, serieInflacion } = economia;
  const resultado: number[] = new Array<number>(meses).fill(0);
  let precios = economia.nivelPrecios;
  for (let k = 0; k < meses; k++) {
    const i = Math.max(0, serie.length - 1 - k);
    resultado[meses - 1 - k] = (serie[i] ?? 0) * precios;
    precios /= Math.pow(1 + (serieInflacion[i] ?? 0), 1 / 12);
  }
  return resultado;
}

/** Los seis indicadores de la pantalla de Economía, en su orden. */
export const INDICADORES = ['pib', 'paro', 'inflacion', 'tipos', 'deuda', 'saldo'] as const;
export type Indicador = (typeof INDICADORES)[number];

/**
 * Cómo se mide cada uno: tal cual (dólares o tanto por ciento) o, para comparar países de distinto
 * tamaño, sin que cuente lo grandes que son: el PIB con enero de 2010 = 100 y la deuda y el saldo en
 * % de los ingresos del Estado.
 */
export type Medida = 'propia' | 'comparable';

export interface SerieMensual {
  /** Meses desde enero de 2010 del primer valor (0, salvo en partidas antiguas). */
  desde: number;
  valores: number[];
}

/** El historial de un indicador, o null si el país no lo tiene. */
export function historialDe(
  partida: Partida,
  pais: string,
  indicador: Indicador,
  medida: Medida = 'propia',
): SerieMensual | null {
  const estado = partida.paises[pais];
  const economia = estado?.economia;
  if (!economia) return null;
  // Todas las series acaban en el mes de ahora; las que se añadieron después empiezan más tarde.
  const acabar = (valores: number[]): SerieMensual | null =>
    valores.length > 0 ? { desde: economia.serie.length - valores.length, valores } : null;
  switch (indicador) {
    case 'pib': {
      const { serie } = economia;
      return acabar(
        medida === 'comparable' ? serie.map((pib) => (pib / serie[0]!) * 100) : [...serie],
      );
    }
    case 'paro':
      return acabar(economia.serieParo.map((paro) => paro * 100));
    case 'inflacion':
      return acabar(economia.serieInflacion.map((inflacion) => inflacion * 100));
    case 'tipos':
      return acabar([...(partida.bancos?.[bancoDelPais(pais, partida)]?.serie ?? [])]);
    case 'deuda':
    case 'saldo': {
      const presupuesto = estado.presupuesto;
      if (!presupuesto) return null;
      const { ingresos, gastos, deuda } = presupuesto.serie;
      const parte = indicador === 'deuda' ? deuda : ingresos.map((n, i) => n - gastos[i]!);
      if (medida === 'comparable') {
        return acabar(parte.map((n, i) => (ingresos[i]! > 0 ? (n / ingresos[i]!) * 100 : 0)));
      }
      const nominal = pibNominalPorMes(economia, parte.length);
      const valores = parte.map((n, i) => (n / 100) * nominal[i]!);
      // (La serie está redondeada; la cifra de ahora, exacta.)
      if (valores.length > 0) {
        valores[valores.length - 1] =
          indicador === 'deuda' ? presupuesto.deuda : saldo(presupuesto);
      }
      return acabar(valores);
    }
  }
}

/** Lo que ha cambiado un indicador en 12 meses (o desde el principio, si aún no los hay). */
export function cambioEnUnAnio(serie: SerieMensual): { antes: number; ahora: number } | null {
  const { valores } = serie;
  if (valores.length < 2) return null;
  return { antes: valores.at(-Math.min(13, valores.length))!, ahora: valores.at(-1)! };
}

/** Los datos de las capas del mapa que cambian con la partida. */
export const CAMPOS_VIVOS = [
  'crecimientoPib',
  'paro',
  'inflacion',
  'deudaPib',
  'tipoInteres',
  'pibPerCapita',
  'poblacion',
  'densidad',
  'cambioPoblacion',
  'contagios',
  'nivelAlumnos',
  'estadoEdificios',
  'conexionRegiones',
  'margenElectrico',
  'energiaComprada',
  'conexionInternet',
  'pesoDelAlquiler',
  'esfuerzoDelAgua',
] as const;
export type CampoVivo = (typeof CAMPOS_VIVOS)[number];
export const esCampoVivo = (campo: string): campo is CampoVivo =>
  (CAMPOS_VIVOS as readonly string[]).includes(campo);

/**
 * Un dato de un país a día de hoy (en %), o null si no se sabe. El crecimiento es el de los últimos
 * 12 meses; mientras no haya pasado un año, los que faltan cuentan con el de 2010. `de2010`: los datos
 * del país con los que se compara.
 */
export function datoVivo(
  partida: Partida,
  pais: string,
  campo: CampoVivo,
  de2010: Readonly<Record<string, number | null>> = {},
): number | null {
  const estado = partida.paises[pais];
  const economia = estado?.economia;
  if (!economia) return null;
  switch (campo) {
    case 'crecimientoPib': {
      const { serie } = economia;
      const meses = Math.min(12, serie.length - 1);
      const faltan = Math.pow(1 + (de2010.crecimientoPib ?? 0) / 100, (12 - meses) / 12);
      return ((serie.at(-1)! / serie.at(-1 - meses)!) * faltan - 1) * 100;
    }
    case 'paro':
      return economia.paro * 100;
    case 'inflacion':
      return economia.inflacion * 100;
    case 'deudaPib':
      return estado.presupuesto ? (estado.presupuesto.deuda / pibNominal(economia)) * 100 : null;
    case 'tipoInteres':
      return partida.bancos?.[bancoDelPais(pais, partida)]?.tipo ?? null;
    case 'pibPerCapita':
      return estado.demografia ? economia.pib / habitantes(estado.demografia) : null;
    case 'poblacion':
      return estado.demografia ? habitantes(estado.demografia) : null;
    case 'densidad':
      return estado.demografia && de2010.superficie
        ? habitantes(estado.demografia) / de2010.superficie
        : null;
    case 'cambioPoblacion':
      return estado.demografia && de2010.poblacion
        ? (habitantes(estado.demografia) / de2010.poblacion - 1) * 100
        : null;
    case 'estadoEdificios':
      return conInfraestructuras(estado) ? estadoDeTodas(estado) : null;
    case 'conexionRegiones':
      return conInfraestructuras(estado) && estado.infraestructuras.conexion
        ? mediaDelPais(estado, estado.infraestructuras.conexion.ahora)
        : null;
    case 'margenElectrico': {
      // (Lo que se puede producir frente a lo que se gasta; si falta, lo que llega.)
      const { energia } = estado;
      if (!energia) return null;
      const falta = energia.falta / Math.max(1e-6, energia.demanda);
      return 100 * (falta > 0.005 ? Math.min(energia.margen, 1 - falta) : energia.margen);
    }
    case 'conexionInternet':
      return estado.telecom?.nota ?? null;
    case 'pesoDelAlquiler':
      // (La parte de los ingresos que se va en el alquiler: Fase 49.)
      return conVivienda(estado) ? 100 * pesoDelAlquiler(estado) : null;
    case 'esfuerzoDelAgua':
      // (El agua que se gasta por cada cien que llegan: Fase 49.)
      return conAgua(estado) ? 100 * esfuerzoDelPais(estado, partida.fecha) : null;
    case 'energiaComprada': {
      // (El petróleo y el gas que se compran a otros países, de cada cien que se gastan.)
      const suyos = Object.values(estado.energia?.combustibles ?? {});
      const gasta = suyos.reduce((n, c) => n + c.gasta, 0);
      const compra = suyos.reduce((n, c) => n + Math.max(0, c.gasta - c.saca), 0);
      return gasta > 0 ? (100 * compra) / gasta : null;
    }
    case 'nivelAlumnos':
      return estado.educacion?.nota ?? null;
    case 'contagios':
      // (Por cada 100.000 habitantes, de todas las epidemias que se conocen.)
      return (partida.epidemias ?? []).reduce(
        (total, e) => total + (e.conocida ? 1e5 * (e.paises[pais]?.contagiados ?? 0) : 0),
        0,
      );
  }
}
