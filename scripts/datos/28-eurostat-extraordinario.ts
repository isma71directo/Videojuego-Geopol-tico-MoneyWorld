/**
 * Gasto público extraordinario de 2010 (ajuste f20-a1): las transferencias de capital que no son
 * ayudas a la inversión, donde la contabilidad nacional apunta los rescates bancarios y otras
 * operaciones de una sola vez. Sirve para que el rescate de los bancos irlandeses de 2010 no se
 * repita cada año en el presupuesto del juego.
 *
 * Fuente: Eurostat, «Government revenue, expenditure and main aggregates» (gov_10a_main), partida
 *         D99PAY (otras transferencias de capital, a pagar), administraciones públicas (S13), en %
 *         del PIB. Solo hay datos de los países de la UE y algunos vecinos.
 *         https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/gov_10a_main
 * Años:   2008–2012 (el juego usa el de 2010; los demás, para ver que fue de una sola vez).
 *
 * Salida: fuentes/datos/eurostat-extraordinario.json
 * Uso:    node scripts/datos/28-eurostat-extraordinario.ts (después, 10-construir.ts)
 */
import { descargarJson, escribirJsonCompacto } from './lib/comun.ts';
import { hoy, leerPaises } from './lib/paises.ts';
import type { ArchivoFuente, SeriePorPais } from './lib/tipos.ts';

const PARTIDA = 'D99PAY';
const URL_BASE = 'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/gov_10a_main';
const CONSULTA = `unit=PC_GDP&sector=S13&na_item=${PARTIDA}&sinceTimePeriod=2008&untilTimePeriod=2012`;

/** Eurostat usa el código ISO de dos letras, salvo en Grecia y el Reino Unido. */
const ISO2: Readonly<Record<string, string>> = { EL: 'GR', UK: 'GB' };

/** Respuesta de Eurostat (JSON-stat 2.0): los valores, en una lista con el año al final. */
interface JsonStat {
  updated: string;
  value: Record<string, number>;
  dimension: Record<'geo' | 'time', { category: { index: Record<string, number> } }>;
}

const respuesta = await descargarJson<JsonStat>(`${URL_BASE}?${CONSULTA}`);
const anios = respuesta.dimension.time.category.index;
const totalAnios = Object.keys(anios).length;
const porIso2 = new Map(
  leerPaises()
    .filter((pais) => pais.iso2 && pais.codigos.bm)
    .map((pais) => [pais.iso2!.toUpperCase(), pais.codigos.bm!]),
);

const valores: SeriePorPais = {};
for (const [geo, i] of Object.entries(respuesta.dimension.geo.category.index)) {
  // (Los agregados —UE, zona del euro— no son países.)
  const codigo = porIso2.get(ISO2[geo] ?? geo);
  if (!codigo) continue;
  const serie = Object.fromEntries(
    Object.entries(anios)
      .map(([anio, j]) => [anio, respuesta.value[String(i * totalAnios + j)]] as const)
      .filter((par): par is readonly [string, number] => typeof par[1] === 'number'),
  );
  if (Object.keys(serie).length > 0) valores[codigo] = serie;
}

const salida: ArchivoFuente = {
  fuente: 'Eurostat, cuentas de las administraciones públicas (gov_10a_main)',
  url: URL_BASE,
  descargado: hoy(),
  indicadores: {
    gastoExtraordinarioPib: {
      codigo: PARTIDA,
      descripcion:
        'Otras transferencias de capital a pagar por las administraciones públicas (rescates bancarios y otras operaciones de una sola vez)',
      unidad: '% del PIB',
      actualizadoFuente: respuesta.updated.slice(0, 10),
      valores: Object.fromEntries(Object.entries(valores).sort(([a], [b]) => a.localeCompare(b))),
    },
  },
};
escribirJsonCompacto('fuentes/datos/eurostat-extraordinario.json', salida, 4);
console.log(
  `gastoExtraordinarioPib  Eurostat ${PARTIDA}      ${Object.keys(valores).length} países`,
);
