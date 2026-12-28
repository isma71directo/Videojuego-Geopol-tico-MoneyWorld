/**
 * El reparto de la industria, el turismo y las exportaciones de informática de cada país (tarea f52-t1), del Banco
 * Mundial (industria: datos de la ONUDI).
 *
 * Salida: fuentes/datos/bm-industria.json
 * Uso:    node scripts/datos/48-bm-industria.ts
 */
import { descargarIndicadorBM, URL_BASE_BM } from './lib/banco-mundial.ts';
import { escribirJsonCompacto } from './lib/comun.ts';
import { codigosBM, hoy, leerPaises } from './lib/paises.ts';

const codigos = codigosBM(leerPaises());
const ANIOS: [number, number] = [2005, 2015];
const INDICADORES = {
  alimentacion: ['NV.MNF.FBTO.ZS.UN', 'Alimentos, bebidas y tabaco', '% de la industria'],
  textil: ['NV.MNF.TXTL.ZS.UN', 'Textil y confección', '% de la industria'],
  quimica: ['NV.MNF.CHEM.ZS.UN', 'Química', '% de la industria'],
  maquinaria: ['NV.MNF.MTRN.ZS.UN', 'Maquinaria y material de transporte', '% de la industria'],
  turismo: ['ST.INT.RCPT.CD', 'Ingresos por turismo internacional', 'US$ corrientes'],
  informatica: ['BX.GSR.CCIS.CD', 'Exportación de servicios informáticos', 'US$ corrientes'],
} as const;
escribirJsonCompacto(
  'fuentes/datos/bm-industria.json',
  {
    fuente: 'Banco Mundial, World Development Indicators',
    url: URL_BASE_BM,
    licencia: 'CC BY 4.0',
    descargado: hoy(),
    indicadores: Object.fromEntries(
      Object.entries(INDICADORES).map(([clave, [codigo, descripcion, unidad]]) => [
        clave,
        {
          codigo,
          descripcion,
          unidad,
          valores: descargarIndicadorBM({ codigo, descripcion, unidad, anios: ANIOS }, codigos)
            .valores,
        },
      ]),
    ),
  },
  5,
);
