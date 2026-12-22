/**
 * Desigualdad de cada país (tarea f25-t1).
 *
 * Fuente: Banco Mundial, World Development Indicators, índice de Gini (SI.POV.GINI).
 * Años:   1995–2023: se mide pocas veces, así que se usa el año más cercano a 2010.
 *
 * Salida: fuentes/datos/bm-desigualdad.json
 * Uso:    node scripts/datos/30-desigualdad.ts
 */
import { descargarIndicadorBM, URL_BASE_BM, type IndicadorBM } from './lib/banco-mundial.ts';
import { escribirJsonCompacto } from './lib/comun.ts';
import { codigosBM, hoy, leerPaises } from './lib/paises.ts';
import type { ArchivoFuente } from './lib/tipos.ts';

const indicador: IndicadorBM = {
  codigo: 'SI.POV.GINI',
  descripcion: 'Índice de Gini',
  unidad: 'de 0 (todos igual) a 100',
  anios: [1995, 2023],
};
const { valores, actualizadoFuente } = descargarIndicadorBM(indicador, codigosBM(leerPaises()));
const salida: ArchivoFuente = {
  fuente: 'Banco Mundial (World Development Indicators)',
  url: URL_BASE_BM,
  descargado: hoy(),
  indicadores: {
    gini: {
      codigo: indicador.codigo,
      descripcion: indicador.descripcion,
      unidad: indicador.unidad,
      actualizadoFuente,
      valores,
    },
  },
};
console.log(`Índice de Gini: ${Object.keys(valores).length} países`);
escribirJsonCompacto('fuentes/datos/bm-desigualdad.json', salida, 4);
