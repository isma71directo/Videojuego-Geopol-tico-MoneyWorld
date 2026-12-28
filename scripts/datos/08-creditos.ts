/**
 * Genera docs/creditos.md: procedencia y licencia de los datos y del material audiovisual
 * de terceros (GDD, sección 7.1 y regla 19). No usa la red: lee lo que guardaron los
 * scripts de descarga.
 *
 * Uso: node scripts/datos/08-creditos.ts
 */
import { escribirTexto, leerJson } from './lib/comun.ts';
import { leerPaises } from './lib/paises.ts';

interface CreditosBanderas {
  descargado: string;
  flagIcons: {
    proyecto: string;
    version: string;
    url: string;
    licencia: string;
    autor: string;
    banderas: number;
  };
  commons: Record<
    string,
    { archivo: string; motivo: string; url: string; licencia: string; autor: string }
  >;
  sinBanderaPropia?: Record<string, { iso2: string; motivo: string }>;
  diferenciasConocidas: string[];
}

const banderas = leerJson<CreditosBanderas>('public/av/banderas/creditos.json');
const nombres = new Map(leerPaises().map((pais) => [pais.id, pais.nombre]));
const fecha = (iso: string): string => iso.split('-').reverse().join('/');
const celda = (texto: string): string => texto.replace(/\|/g, '\\|');

const filasCommons = Object.entries(banderas.commons)
  .sort(([a], [b]) => (nombres.get(a) ?? a).localeCompare(nombres.get(b) ?? b, 'es'))
  .map(
    ([id, c]) =>
      `| ${nombres.get(id) ?? id} | [${celda(c.archivo)}](${c.url}) | ${celda(c.licencia)} | ${celda(c.autor)} | ${c.motivo} |`,
  );

/** Versión del paquete de la tipografía Inter (tarea f7-t1), leída de su package.json. */
const versionInter = leerJson<{ version: string }>(
  'node_modules/@fontsource-variable/inter/package.json',
).version;

const texto = `# Créditos

> Generado por \`npm run datos:construir\`. No se edita a mano.

Procedencia y licencia de todo el material de terceros que usa el juego. Lo que no figura aquí
(iconos, emblemas de las organizaciones, retratos ilustrados de los líderes, sonidos y música sintetizados, interfaz, código) está hecho
para el proyecto. Los retratos se dibujan con código: son interpretaciones, nunca fotografías.

## Datos

| Fuente | Qué aporta | Condiciones |
| --- | --- | --- |
| [Banco Mundial, World Development Indicators](https://data.worldbank.org) | Población, PIB, paro, inflación, gasto público, composición de los ingresos y del gasto públicos (a partir de las estadísticas de finanzas públicas del FMI), sociedad | CC BY 4.0 |
| [OCDE, Financial market (tipos de interés a largo plazo)](https://data-explorer.oecd.org) | Tipo de interés del bono público a 10 años de 2008–2010 (40 países) | CC BY 4.0 |
| [OCDE, Corporate income tax rates](https://data-explorer.oecd.org) | Tipo del impuesto de sociedades de 2010 (146 países) | CC BY 4.0 |
| [Eurostat, cuentas de las administraciones públicas (gov_10a_main)](https://ec.europa.eu/eurostat/databrowser/view/gov_10a_main/default/table) | Gasto público extraordinario de 2010: rescates bancarios y otras operaciones de una sola vez (24 países) | CC BY 4.0 |
| [Banco Mundial, World Development Indicators: agua (FAO, AQUASTAT)](https://data.worldbank.org/indicator/ER.H2O.INTR.K3) | Agua de los ríos y agua que gastan el campo, la industria y los hogares de cada país | CC BY 4.0 |
| [Banco Mundial, World Development Indicators: bosques, pesca y tierra de cultivo (FAO)](https://data.worldbank.org/indicator/AG.LND.FRST.K2) | Superficie de bosque, pesca, criaderos y tierra de cultivo de cada país | CC BY 4.0 |
| [Banco Mundial, World Development Indicators: industria (ONUDI) y servicios (OMT y FMI)](https://data.worldbank.org/indicator/NV.MNF.FBTO.ZS.UN) | Qué parte de la industria de cada país es alimentación, textil, química y maquinaria; ingresos por turismo y ventas de servicios informáticos | CC BY 4.0 |
| [CEPII, Gravity (V202211)](https://www.cepii.fr/CEPII/en/bdd_modele/bdd_modele_item.asp?id=8), de Conte, Cotterlaz y Mayer | Lo que vendía cada país a cada uno de los demás en 2010, la distancia entre ellos, qué países tenían un tratado de libre comercio y lo que coincidían al votar en las Naciones Unidas | Licencia Abierta Etalab 2.0 |
| [FAOSTAT, producción forestal](https://www.fao.org/faostat/es/#data/FO) | Madera que se corta al año en los principales países | CC BY 4.0 |
| [NASA POWER](https://power.larc.nasa.gov) | Lluvia y temperatura normales de cada región | Dominio público |
| [Banco Mundial, Human Capital Index](https://www.worldbank.org/en/publication/human-capital) | Nota media de los alumnos en los exámenes internacionales | CC BY 4.0 |
| [Banco Mundial, Worldwide Governance Indicators](https://www.worldbank.org/en/publication/worldwide-governance-indicators) | Estabilidad política y ausencia de violencia de 2008–2010 | CC BY 4.0 |
| [FMI, Perspectivas de la economía mundial (WEO) y Monitor Fiscal](https://www.imf.org/external/datamapper) | Deuda, saldo fiscal, cuenta corriente, ingresos y gasto públicos y datos de respaldo | Reutilización con atribución, según las condiciones del FMI |
| [ONU, División de Estadística: National Accounts – Analysis of Main Aggregates](https://unstats.un.org/unsd/snaama/) y [códigos M49](https://unstats.un.org/unsd/methodology/m49/overview/) | Valor añadido de las siete ramas de actividad y reparto de la demanda (consumo, inversión, exportaciones e importaciones) | Uso libre citando la fuente, según las condiciones de UNdata |
| [ONU, División de Población: World Population Prospects 2024](https://population.un.org/wpp/) | Población por edad y sexo, nacimientos, muertes, esperanza de vida y migración de cada país | CC BY 3.0 IGO |
| [ONU, División de Población: International Migrant Stock 2020](https://www.un.org/development/desa/pd/content/international-migrant-stock) | De qué país procede la población nacida fuera de cada país en 2010 | CC BY 3.0 IGO |
| [Our World in Data](https://ourworldindata.org) | Energía, emisiones, recursos y superficie terrestre (datos de Ember, Energy Institute, EIA, Global Carbon Project, USGS, BGS y FAO vía Banco Mundial) | CC BY 4.0 para lo elaborado por OWID; los datos de terceros, según las condiciones de cada productor |
| [Wikidata](https://www.wikidata.org) | Capitales de 2010 (nombre y, si no están en Natural Earth, posición), capitales de provincia de 2010 (nombre y posición), población de las ciudades y de las regiones (la de 2010 o la más cercana), población de territorios sin datos oficiales, superficie de las provincias, capitales de las regiones de varias provincias, campos de petróleo y gas y minas de carbón activos en 2010, y jefes de Estado y de Gobierno el 1 de enero de 2010 (con correcciones a mano anotadas en \`scripts/datos/manual/gobiernos-2010.json\`) | CC0 |
| [DOSE](https://zenodo.org/records/20035157), de Wenz y otros | PIB, población y peso de cada sector (agricultura, industria y servicios) de 2010 por regiones (V2.14) | CC BY 4.0 |
| [Global Power Plant Database](https://datasets.wri.org/datasets/global-power-plant-database), del World Resources Institute | Centrales eléctricas de cada tipo, con su potencia y su posición (v1.3), para las de cada región | CC BY 4.0 |
| [USGS, «Major Mineral Deposits of the World»](https://mrdata.usgs.gov/major-deposits/) (Open-File Report 2005-1294) | Grandes yacimientos minerales con su ubicación, para los recursos de cada región | Dominio público |
| [USGS, Mineral Commodity Summaries](https://www.usgs.gov/centers/national-minerals-information-center/mineral-commodity-summaries) | Producción de hierro, níquel y tierras raras de 2010 y precios de los minerales | Dominio público |
| [NEA y OIEA, «Uranium 2011: Resources, Production and Demand»](https://www.oecd-nea.org/jcms/pl_14716) | Reservas de uranio de cada país | Cifras citadas de una publicación oficial |
| [Base de datos IANA de husos horarios (tzdata)](https://www.iana.org/time-zones) | Huso horario de cada país el 1 de enero de 2010, para la hora de la capital del jugador | Dominio público |
| [CLDR](https://cldr.unicode.org) | Nombres de los países en español | Licencia Unicode |
| [Natural Earth](https://www.naturalearthdata.com) | Fronteras, regiones y ciudades (1:10m), tierra firme, ríos, lagos, relieve sombreado con fondo oceánico y colores del terreno de Natural Earth II (1:50m) | Dominio público |

El detalle de cada dato (fuente y año) está en \`public/data/paises-2010.json\` y en el
[informe de cobertura](datos-cobertura.md).

## Tipografía

- **Inter**, de The Inter Project Authors (https://github.com/rsms/inter), en su versión variable,
  incluida en el juego con el paquete \`@fontsource-variable/inter\` ${versionInter}. Licencia
  [SIL Open Font License 1.1](https://openfontlicense.org): se puede usar, incluir y redistribuir
  con el juego.

## Banderas

Descargadas el ${fecha(banderas.descargado)} con \`scripts/datos/07-banderas.ts\`.

- **${banderas.flagIcons.banderas} banderas** de [${banderas.flagIcons.proyecto}](${banderas.flagIcons.url}) ${banderas.flagIcons.version}, de ${banderas.flagIcons.autor}. Licencia ${banderas.flagIcons.licencia}.
- **${filasCommons.length} banderas** de Wikimedia Commons: las que han cambiado desde 2010 y las de los territorios sin código ISO.
- La de la **Unión Europea** está dibujada con código.

| País o territorio | Archivo | Licencia | Autor según Commons | Motivo |
| --- | --- | --- | --- | --- |
${filasCommons.join('\n')}

${Object.entries(banderas.sinBanderaPropia ?? {})
  .map(([id, c]) => `- **${nombres.get(id) ?? id}:** ${c.motivo}.`)
  .join('\n')}

**Diferencias conocidas con 2010**

${banderas.diferenciasConocidas.map((linea) => `- ${linea}`).join('\n')}
`;

escribirTexto('docs/creditos.md', texto);
console.log(`Créditos: ${banderas.flagIcons.banderas + filasCommons.length} banderas acreditadas.`);
