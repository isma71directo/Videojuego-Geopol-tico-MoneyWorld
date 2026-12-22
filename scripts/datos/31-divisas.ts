/**
 * La moneda de cada país (tarea f27-t1).
 *
 * Fuente: Banco Mundial, World Development Indicators: tipo de cambio oficial (PA.NUS.FCRF), reservas
 *         de divisas y oro (FI.RES.TOTL.CD) y deuda exterior pública (DT.DOD.DPPG.CD).
 * Años:   2008–2011. De las reservas y la deuda cuenta el cierre de 2009: con ellas empieza 2010.
 *
 * Salida: fuentes/datos/bm-divisas.json
 * Uso:    node scripts/datos/31-divisas.ts
 */
import { descargarIndicadorBM, URL_BASE_BM, type IndicadorBM } from './lib/banco-mundial.ts';
import { escribirJsonCompacto } from './lib/comun.ts';
import { codigosBM, hoy, leerPaises } from './lib/paises.ts';
import type { ArchivoFuente } from './lib/tipos.ts';

const INDICADORES: Record<string, IndicadorBM> = {
  tipoCambio: {
    codigo: 'PA.NUS.FCRF',
    descripcion: 'Tipo de cambio oficial (media del año)',
    unidad: 'moneda local por dólar',
    anios: [2008, 2011],
  },
  reservasDivisas: {
    codigo: 'FI.RES.TOTL.CD',
    descripcion: 'Reservas de divisas y oro (cierre del año)',
    unidad: 'dólares',
    anios: [2008, 2011],
  },
  deudaExteriorPublica: {
    codigo: 'DT.DOD.DPPG.CD',
    descripcion: 'Deuda exterior pública o con garantía pública (cierre del año)',
    unidad: 'dólares',
    anios: [2008, 2011],
  },
};

const codigos = codigosBM(leerPaises());
const salida: ArchivoFuente = {
  fuente: 'Banco Mundial (World Development Indicators)',
  url: URL_BASE_BM,
  descargado: hoy(),
  indicadores: {},
};
for (const [clave, indicador] of Object.entries(INDICADORES)) {
  const { valores, actualizadoFuente } = descargarIndicadorBM(indicador, codigos);
  salida.indicadores[clave] = {
    codigo: indicador.codigo,
    descripcion: indicador.descripcion,
    unidad: indicador.unidad,
    actualizadoFuente,
    valores,
  };
  console.log(`${indicador.descripcion}: ${Object.keys(valores).length} países`);
}
escribirJsonCompacto('fuentes/datos/bm-divisas.json', salida, 6);
