/**
 * La población de cada país por edad y sexo, cuántos hijos nacen, cuántas personas mueren y emigran, y
 * de dónde vienen quienes han llegado (tarea f35-t1).
 *
 * Fuente: ONU, División de Población: World Population Prospects 2024 (población por grupos de cinco
 *         años e indicadores) e International Migrant Stock 2020 (de dónde procede cada inmigrante).
 * Años:   2010 (la migración neta, la media de 2009 y 2010). De 2020 se guardan los totales, solo para
 *         comprobar en los tests que la simulación no se aleja de lo que pasó.
 *
 * Salida: fuentes/datos/onu-demografia.json
 * Uso:    node scripts/datos/33-demografia.ts [carpeta con los tres archivos ya descargados]
 * Requiere: la orden «unzip» del sistema.
 */
import { execFileSync } from 'node:child_process';
import { createReadStream, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';
import { descargar, escribirJsonCompacto } from './lib/comun.ts';
import { hoy, leerPaises } from './lib/paises.ts';
import type { ArchivoDemografia, DemografiaFuente } from './lib/tipos.ts';

const WPP = 'https://population.un.org/wpp/assets/Excel%20Files/1_Indicator%20(Standard)/CSV_FILES';
const ARCHIVOS = {
  'edades.csv.gz': `${WPP}/WPP2024_PopulationByAge5GroupSex_Medium.csv.gz`,
  'indic.csv.gz': `${WPP}/WPP2024_Demographic_Indicators_Medium.csv.gz`,
  'origen.xlsx':
    'https://www.un.org/development/desa/pd/sites/www.un.org.development.desa.pd/files/undesa_pd_2020_ims_stock_by_sex_destination_and_origin.xlsx',
};
/** Territorios sin datos propios: se parecen a otro. */
const COMO: Record<string, string[]> = {
  ABK: ['GEO'],
  SOS: ['GEO'],
  PMR: ['MDA'],
  CYN: ['CYP'],
  SOL: ['SOM'],
  CHI: ['JEY', 'GGY'],
  ANT: ['CUW', 'SXM', 'BES'],
};
/** Grupos de cinco años: 0–4, 5–9… 75–79 y 80 o más. */
const GRUPOS = 17;
/** Cuántos países de origen se guardan, y lo mínimo que pesa cada uno. */
const ORIGENES = 8;
const PESO_MINIMO = 0.01;

const carpeta = process.argv[2] ?? mkdtempSync(join(tmpdir(), 'demografia-'));
if (!process.argv[2]) {
  for (const [nombre, url] of Object.entries(ARCHIVOS)) {
    const respuesta = await descargar(url, { tiempoMaximoMs: 180_000 });
    writeFileSync(join(carpeta, nombre), Buffer.from(await respuesta.arrayBuffer()));
  }
}

/** Las filas de un CSV comprimido, de una en una (son archivos muy grandes). */
async function* filas(nombre: string): AsyncGenerator<Record<string, string>> {
  const lineas = createInterface({
    input: createReadStream(join(carpeta, nombre)).pipe(createGunzip()),
  });
  let columnas: string[] | null = null;
  for await (const linea of lineas) {
    // (Los nombres con comas van entre comillas.)
    const celdas = [...linea.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map(
      (m) => m[1] ?? m[2] ?? '',
    );
    if (!columnas) columnas = celdas.map((c) => c.replace(/^\uFEFF/, ''));
    else yield Object.fromEntries(columnas.map((c, i) => [c, celdas[i] ?? '']));
  }
}

interface Bruto {
  h: number[];
  m: number[];
  /** Por año: los indicadores que se usan. */
  anios: Record<string, Record<string, number>>;
}
const brutos = new Map<string, Bruto>();
const de = (iso: string): Bruto => {
  let b = brutos.get(iso);
  if (!b) {
    b = { h: Array(GRUPOS).fill(0), m: Array(GRUPOS).fill(0), anios: {} };
    brutos.set(iso, b);
  }
  return b;
};
/** Código M49 de la ONU → ISO3. */
const porM49 = new Map<string, string>();

const MAYORES: Record<string, number> = {};
for await (const f of filas('edades.csv.gz')) {
  if (!f.ISO3_code || (f.Time !== '2010' && f.Time !== '2020')) continue;
  const edad = Number(f.AgeGrpStart);
  if (f.Time === '2020') {
    if (edad >= 65) MAYORES[f.ISO3_code] = (MAYORES[f.ISO3_code] ?? 0) + Number(f.PopTotal);
    continue;
  }
  const g = Math.min(GRUPOS - 1, Math.floor(edad / 5));
  const b = de(f.ISO3_code);
  b.h[g]! += Number(f.PopMale) * 1000;
  b.m[g]! += Number(f.PopFemale) * 1000;
}
const INDICADORES = {
  poblacion: 'TPopulation1July',
  nacimientos: 'CBR',
  muertes: 'CDR',
  hijos: 'TFR',
  edadMadre: 'MAC',
  infantil: 'Q5',
  esperanza: 'LEx',
  migracion: 'CNMR',
};
for await (const f of filas('indic.csv.gz')) {
  if (!f.ISO3_code) continue;
  porM49.set(f.LocID!, f.ISO3_code);
  if (!['2009', '2010', '2020'].includes(f.Time!)) continue;
  de(f.ISO3_code).anios[f.Time!] = Object.fromEntries(
    Object.entries(INDICADORES).map(([clave, columna]) => [clave, Number(f[columna])]),
  );
}

/** De cada país de destino, cuántas personas nacidas en otro (2010). */
const llegados = new Map<string, Map<string, number>>();
const hoja = execFileSync(
  'unzip',
  ['-p', join(carpeta, 'origen.xlsx'), 'xl/worksheets/sheet2.xml'],
  { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 },
);
for (const [, fila] of hoja.matchAll(/<row [^>]*>(.*?)<\/row>/gs)) {
  // D: destino; G: origen; L: total de 2010 (códigos M49).
  const celda = (columna: string): string | undefined =>
    new RegExp(`<c r="${columna}\\d+"(?! [^>]*t="s")[^>]*><v>([^<]*)</v>`).exec(fila!)?.[1];
  const destino = porM49.get(celda('D') ?? '');
  const origen = porM49.get(celda('G') ?? '');
  const personas = Number(celda('L') ?? 0);
  if (!destino || !origen || !(personas > 0)) continue;
  const suyos = llegados.get(destino) ?? new Map<string, number>();
  suyos.set(origen, personas);
  llegados.set(destino, suyos);
}

const paises = leerPaises();
/** Los códigos de la ONU que forman cada país del juego. */
const partesDe = new Map(
  paises.map((p) => [p.id, COMO[p.id] ?? p.componentes ?? [p.codigos.bm ?? p.id]]),
);
/** Y al revés: el país del juego de cada código (los que se parecen a otro no cuentan). */
const juegoDe = new Map<string, string>();
for (const [id, partes] of partesDe) {
  if (!(id in COMO) || id === 'CHI' || id === 'ANT') for (const p of partes) juegoDe.set(p, id);
}

const redondear = (n: number, d: number): number => Number(n.toFixed(d));
const salida: Record<string, DemografiaFuente> = {};
for (const { id } of paises) {
  const partes = partesDe.get(id)!.filter((p) => brutos.get(p)?.anios['2010']);
  if (partes.length === 0) {
    console.warn(`Sin datos de población: ${id}`);
    continue;
  }
  const suma = (valor: (b: Bruto) => number): number =>
    partes.reduce((t, p) => t + valor(brutos.get(p)!), 0);
  const habitantes = suma((b) => b.anios['2010']!.poblacion!);
  /** Media según la población de cada parte. */
  const media = (clave: string, anio = '2010'): number =>
    suma((b) => (b.anios[anio]?.[clave] ?? 0) * b.anios['2010']!.poblacion!) / habitantes;
  const total = suma((b) => b.h.reduce((x, y) => x + y, 0) + b.m.reduce((x, y) => x + y, 0));
  const edades = (sexo: 'h' | 'm'): number[] =>
    Array.from({ length: GRUPOS }, (_, g) =>
      redondear((1e5 * suma((b) => b[sexo][g]!)) / total, 1),
    );
  const origenes = new Map<string, number>();
  for (const parte of partes) {
    for (const [otro, n] of llegados.get(parte) ?? []) {
      const pais = juegoDe.get(otro);
      if (pais && pais !== id) origenes.set(pais, (origenes.get(pais) ?? 0) + n);
    }
  }
  const inmigrantes = [...origenes.values()].reduce((t, n) => t + n, 0);
  salida[id] = {
    h: edades('h'),
    m: edades('m'),
    hijos: redondear(media('hijos'), 3),
    edadMadre: redondear(media('edadMadre'), 1),
    nacimientos: redondear(media('nacimientos'), 2),
    muertes: redondear(media('muertes'), 2),
    infantil: redondear(media('infantil'), 2),
    esperanza: redondear(media('esperanza'), 1),
    migracion: redondear((media('migracion', '2009') + media('migracion')) / 2, 2),
    // (En algún país pequeño del Golfo, las dos fuentes no cuentan los mismos habitantes.)
    inmigrantes: Math.min(88, redondear((100 * inmigrantes) / (habitantes * 1000), 2)),
    origenes: [...origenes]
      .map(([pais, n]): [string, number] => [pais, redondear(n / inmigrantes, 3)])
      .filter(([, peso]) => peso >= PESO_MINIMO)
      .sort((a, b) => b[1] - a[1])
      .slice(0, ORIGENES),
    en2020: {
      poblacion: Math.round(suma((b) => b.anios['2020']!.poblacion!) * 1000),
      mayores: redondear(
        (100 * partes.reduce((t, p) => t + (MAYORES[p] ?? 0), 0)) /
          suma((b) => b.anios['2020']!.poblacion!),
        2,
      ),
      hijos: redondear(media('hijos', '2020'), 2),
    },
  };
}
const archivo: ArchivoDemografia = {
  fuente:
    'ONU, División de Población (World Population Prospects 2024 e International Migrant Stock 2020)',
  url: 'https://population.un.org/wpp/',
  descargado: hoy(),
  paises: salida,
};
escribirJsonCompacto('fuentes/datos/onu-demografia.json', archivo, 2);
if (!process.argv[2]) rmSync(carpeta, { recursive: true });
console.log(`Población por edades de ${Object.keys(salida).length} países`);
