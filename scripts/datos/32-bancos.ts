/**
 * Los bancos y la bolsa de cada país (tarea f28-t1).
 *
 * Fuente: Banco Mundial, World Development Indicators: crédito al sector privado (FS.AST.PRVT.GD.ZS),
 *         capital de los bancos sobre sus activos (FB.BNK.CAPA.ZS), créditos que no se pagan
 *         (FB.AST.NPER.ZS) y valor de las empresas que cotizan en bolsa (CM.MKT.LCAP.GD.ZS).
 * Años:   2008–2011. Cuenta el cierre de 2009: con él empieza 2010.
 *
 * Salida: fuentes/datos/bm-bancos.json
 * Uso:    node scripts/datos/32-bancos.ts
 */
import { descargarIndicadorBM, URL_BASE_BM, type IndicadorBM } from './lib/banco-mundial.ts';
import { escribirJsonCompacto } from './lib/comun.ts';
import { codigosBM, hoy, leerPaises } from './lib/paises.ts';
import type { ArchivoFuente } from './lib/tipos.ts';

const INDICADORES: Record<string, IndicadorBM> = {
  creditoPrivadoPib: {
    codigo: 'FS.AST.PRVT.GD.ZS',
    descripcion: 'Crédito al sector privado',
    unidad: '% del PIB',
    anios: [2008, 2011],
  },
  capitalBancos: {
    codigo: 'FB.BNK.CAPA.ZS',
    descripcion: 'Capital de los bancos sobre sus activos',
    unidad: '%',
    anios: [2008, 2011],
  },
  morosidadBancos: {
    codigo: 'FB.AST.NPER.ZS',
    descripcion: 'Créditos que no se pagan',
    unidad: '% de los créditos',
    anios: [2008, 2011],
  },
  capitalizacionBolsaPib: {
    codigo: 'CM.MKT.LCAP.GD.ZS',
    descripcion: 'Valor en bolsa de las empresas del país',
    unidad: '% del PIB',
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
  // (El crédito de Siria está en otra unidad en la fuente: el juego pone uno creíble.)
  if (clave === 'creditoPrivadoPib') delete valores.SYR;
  salida.indicadores[clave] = {
    codigo: indicador.codigo,
    descripcion: indicador.descripcion,
    unidad: indicador.unidad,
    actualizadoFuente,
    valores,
  };
  console.log(`${indicador.descripcion}: ${Object.keys(valores).length} países`);
}
escribirJsonCompacto('fuentes/datos/bm-bancos.json', salida, 6);
