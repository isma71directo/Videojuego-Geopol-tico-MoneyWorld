/**
 * Los bosques, la pesca y la tierra de cultivo de cada país (tarea f50-t1), del Banco Mundial (datos de la FAO).
 *
 * Salida: fuentes/datos/bm-bosques.json
 * Uso:    node scripts/datos/46-bosques-pesca.ts
 */
import { descargarIndicadorBM, URL_BASE_BM } from './lib/banco-mundial.ts';
import { escribirJsonCompacto } from './lib/comun.ts';
import { codigosBM, hoy, leerPaises } from './lib/paises.ts';

const codigos = codigosBM(leerPaises());
const ANIOS: [number, number] = [2000, 2012];
const INDICADORES = {
  bosque: ['AG.LND.FRST.K2', 'Superficie de bosque', 'km²'],
  captura: ['ER.FSH.CAPT.MT', 'Pesca que se captura', 'toneladas'],
  cria: ['ER.FSH.AQUA.MT', 'Pescado de criadero', 'toneladas'],
  cultivo: ['AG.LND.ARBL.HA', 'Tierra de cultivo', 'hectáreas'],
} as const;
escribirJsonCompacto(
  'fuentes/datos/bm-bosques.json',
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
