/**
 * Las regiones con las que empieza la partida (tarea f36-t1): habitantes, renta frente a la media del país
 * y parte que vive en ciudades. Donde el reparto entre regiones era poco fiable (la misma cifra en muchas
 * regiones) se rehace con sus ciudades y su superficie; donde no hay producción por regiones, se inventa
 * una creíble: más en las capitales y en las regiones con más ciudades.
 *
 * Fuente: Banco Mundial, World Development Indicators, población urbana de 2010 (SP.URB.TOTL.IN.ZS), más
 * los datos por regiones que ya tiene el juego.
 *
 * Salida: public/data/regiones-2010-datos.json (corregido) y src/sim/config/regiones-iniciales.json
 * Uso:    node scripts/datos/35-regiones-motor.ts   (después de 15-regiones-datos.ts)
 */
import { existsSync } from 'node:fs';
import { descargarIndicadorBM, URL_BASE_BM } from './lib/banco-mundial.ts';
import { escribirJsonCompacto, escribirTexto, leerJson, ruta } from './lib/comun.ts';
import { codigosBM, hoy, leerPaises } from './lib/paises.ts';
import type { ArchivoFuente } from './lib/tipos.ts';

const URBANA = 'fuentes/datos/bm-urbana.json';
const DATOS = 'public/data/regiones-2010-datos.json';
/** Habitantes puestos a mano: lo que publicaron sus censos de esos años, aproximado. */
const A_MANO: Record<string, number> = {
  'NPL-zona-de-karnali': 390_000,
  'NPL-zona-de-bagmati': 3_900_000,
  'NPL-zona-de-narayani': 2_980_000,
  'NPL-zona-de-janakpur': 2_850_000,
  'NPL-zona-de-lumbini': 2_880_000,
  'NPL-zona-de-kosi': 2_340_000,
  'NPL-zona-de-koshi': 2_340_000,
  'NPL-zona-de-sagarmatha': 2_120_000,
  'NPL-zona-de-bheri': 1_720_000,
  'NPL-zona-de-seti': 1_580_000,
  'NPL-zona-de-gandaki': 1_570_000,
  'NPL-zona-de-mechi': 1_420_000,
  'NPL-zona-de-rapti': 1_460_000,
  'NPL-zona-de-mahakali': 950_000,
  'NPL-zona-de-dhawalagiri': 510_000,
  'FJI-division-central': 372_000,
  'FJI-division-oeste': 347_000,
  'FJI-division-norte': 148_000,
  'FJI-division-este': 41_400,
  'FJI-rotuma': 2_000,
  'GIN-conakri': 1_620_000,
  'SOM-jubbada-hoose': 390_000,
  'TUN-kebili': 150_000,
  'XKX-prizren': 178_000,
  'XKX-kosovska-mitrovica': 81_000,
  'XKX-kosovska-kamenica': 36_000,
  'COG-kouilou': 815_000,
};

/** Población urbana puesta a mano: en Nepal, la fuente cuenta como ciudades municipios casi rurales. */
const URBANA_A_MANO: Record<string, number> = { NPL: 0.17 };

interface Region {
  poblacion: number | null;
  origenPoblacion: string | null;
  pib: number | null;
  origenPib: string | null;
}
interface Economia {
  superficie: number | null;
  ciudades: [string, number | null, string][];
}

// ── Población urbana de cada país ──
if (!existsSync(ruta(URBANA))) {
  const { valores, actualizadoFuente } = descargarIndicadorBM(
    {
      codigo: 'SP.URB.TOTL.IN.ZS',
      descripcion: 'Población urbana',
      unidad: '% de la población',
      anios: [2010, 2010],
    },
    codigosBM(leerPaises()),
  );
  const salida: ArchivoFuente = {
    fuente: 'Banco Mundial (World Development Indicators)',
    url: URL_BASE_BM,
    descargado: hoy(),
    indicadores: {
      urbana: {
        codigo: 'SP.URB.TOTL.IN.ZS',
        descripcion: 'Población urbana',
        unidad: '% de la población',
        actualizadoFuente,
        valores,
      },
    },
  };
  escribirJsonCompacto(URBANA, salida, 4);
}
const urbana = leerJson<ArchivoFuente>(URBANA).indicadores.urbana!.valores as Record<
  string,
  Record<string, number> | { valor: number } | undefined
>;
const paises = leerJson<{
  paises: Record<string, { datos: Record<string, number | null> }>;
}>('public/data/paises-2010.json').paises;
const conjunto = leerJson<{ metodos: Record<string, string>; regiones: Record<string, Region> }>(
  DATOS,
);
const economia = leerJson<{ regiones: Record<string, Economia> }>(
  'public/data/regiones-2010-economia.json',
).regiones;
const nombres = new Map(
  leerJson<{
    objects: { regiones: { geometries: { properties: { id: string; nombre: string } }[] } };
  }>('public/data/regiones-2010.json').objects.regiones.geometries.map(({ properties }) => [
    properties.id,
    properties.nombre,
  ]),
);

const entre = (n: number, a: number, b: number): number => Math.min(b, Math.max(a, n));
/** Un número de 0 a 1 que siempre es el mismo para la misma región. */
const propio = (id: string): number => {
  let h = 2166136261;
  for (const letra of id) h = Math.imul(h ^ letra.charCodeAt(0), 16777619);
  return ((h >>> 0) % 1000) / 1000;
};
const parteUrbana = (pais: string): number => {
  if (URBANA_A_MANO[pais]) return URBANA_A_MANO[pais];
  const suyo = urbana[pais];
  const valor = suyo ? Object.values(suyo).find((v) => typeof v === 'number') : undefined;
  // (Sin dato, según su renta.)
  const renta = paises[pais]?.datos.pibPerCapita ?? 5000;
  return entre(valor ? valor / 100 : 0.2 + 0.13 * Math.log10(renta / 100) * 1.6, 0.08, 1);
};

const porPais = new Map<string, string[]>();
for (const id of Object.keys(conjunto.regiones)) {
  const pais = id.slice(0, 3);
  porPais.set(pais, [...(porPais.get(pais) ?? []), id]);
}

const iniciales: Record<string, [string, string, number, number, number][]> = {};
let rehechas = 0;
for (const [pais, ids] of porPais) {
  const total = ids.reduce((t, id) => t + (conjunto.regiones[id]!.poblacion ?? 0), 0);
  if (ids.length < 2 || !(total > 0)) continue;
  const U = parteUrbana(pais);
  const enCiudades = (id: string): number =>
    economia[id]?.ciudades.reduce((t, [, n]) => t + (n ?? 0), 0) ?? 0;

  // 1. Los habitantes: a mano, los de la fuente o, si eran inventados, por ciudades y superficie.
  const habitantes = new Map(ids.map((id) => [id, conjunto.regiones[id]!.poblacion ?? 0]));
  const inventadas = ids.filter((id) =>
    ['EST:superficie', 'EST:ciudades'].includes(conjunto.regiones[id]!.origenPoblacion ?? ''),
  );
  const manual = ids.filter((id) => A_MANO[id] !== undefined);
  for (const id of manual) {
    habitantes.set(id, A_MANO[id]!);
    conjunto.regiones[id]!.origenPoblacion = 'EST:manual';
  }
  const porRepartir = inventadas.filter((id) => A_MANO[id] === undefined);
  const deLasDemas = ids
    .filter((id) => !porRepartir.includes(id))
    .reduce((t, id) => t + habitantes.get(id)!, 0);
  const queda = Math.max(total - deLasDemas, 0.02 * total);
  if (porRepartir.length > 0) {
    const ciudades = porRepartir.map((id) => 1.15 * enCiudades(id));
    const enTotal = ciudades.reduce((a, b) => a + b, 0);
    // (Las ciudades, como mucho, algo más de lo que dice la población urbana del país.)
    const caben = Math.min(1, (entre(U + 0.1, 0.1, 0.9) * queda) / Math.max(1, enTotal));
    const resto = queda - caben * enTotal;
    const campo = porRepartir.map(
      (id) => Math.pow(Math.max(1, economia[id]?.superficie ?? 100), 0.6) * (0.75 + propio(id) / 2),
    );
    const campoTotal = campo.reduce((a, b) => a + b, 0);
    porRepartir.forEach((id, i) => {
      habitantes.set(id, caben * ciudades[i]! + (resto * campo[i]!) / campoTotal);
      conjunto.regiones[id]!.origenPoblacion = 'EST:ciudades';
      rehechas++;
    });
  }
  const suman = [...habitantes.values()].reduce((a, b) => a + b, 0);
  if (porRepartir.length + manual.length > 0) {
    for (const [id, n] of habitantes) {
      const redondo = Math.max(1, Math.round((n * total) / suman));
      habitantes.set(id, redondo);
      conjunto.regiones[id]!.poblacion = redondo;
    }
  }

  // 2. La parte que vive en ciudades: la de sus ciudades, ajustada para que cuadre con la del país.
  const logit = ids.map((id) => {
    // (Con una cifra puesta a mano, las ciudades de la fuente no siempre valen.)
    const dudosa = A_MANO[id] !== undefined && enCiudades(id) > 1.3 * habitantes.get(id)!;
    if (dudosa) return 0.7 * Math.log(U / (1 - Math.min(U, 0.97)));
    const suya = entre((1.1 * enCiudades(id)) / Math.max(1, habitantes.get(id)!), 0.05, 0.97);
    return 0.7 * Math.log(suya / (1 - suya));
  });
  const con = (c: number): number[] => logit.map((x) => 1 / (1 + Math.exp(-(x + c))));
  let [abajo, arriba] = [-12, 12];
  for (let i = 0; i < 50; i++) {
    const medio = (abajo + arriba) / 2;
    const urbanos = con(medio).reduce((t, u, k) => t + u * habitantes.get(ids[k]!)!, 0);
    if (urbanos / total < U) abajo = medio;
    else arriba = medio;
  }
  const urbanas = con(arriba);

  // 3. La renta: la que hay o, si era la misma en todas, una creíble.
  const pibPais = ids.reduce((t, id) => t + (conjunto.regiones[id]!.pib ?? 0), 0);
  const iguales = ids.every((id) =>
    ['EST:poblacion', 'EST:ciudades'].includes(conjunto.regiones[id]!.origenPib ?? 'EST:poblacion'),
  );
  if (iguales && pibPais > 0) {
    const pobre = (paises[pais]?.datos.pibPerCapita ?? 5000) < 4000;
    const bruta = ids.map(
      (id, i) =>
        (0.5 + (pobre ? 1.1 : 0.7) * urbanas[i]!) *
        (economia[id]?.ciudades.some(([, , marca]) => marca === 'pais') ? 1.3 : 1) *
        (0.88 + 0.24 * propio(`${id}·`)),
    );
    const media = bruta.reduce((t, r, i) => t + r * habitantes.get(ids[i]!)!, 0) / total;
    ids.forEach((id, i) => {
      conjunto.regiones[id]!.pib = Math.round(
        (pibPais / total) * habitantes.get(id)! * (bruta[i]! / media),
      );
      conjunto.regiones[id]!.origenPib = 'EST:ciudades';
    });
  }
  const media = ids.reduce((t, id) => t + (conjunto.regiones[id]!.pib ?? 0), 0) / total;
  iniciales[pais] = ids
    .map((id, i): [string, string, number, number, number] => {
      const n = habitantes.get(id)!;
      const renta = media > 0 && n > 0 ? (conjunto.regiones[id]!.pib ?? media * n) / n / media : 1;
      return [
        id.slice(4),
        nombres.get(id) ?? id,
        n,
        Math.round(1000 * entre(renta, 0.15, 6)) / 1000,
        Math.round(1000 * urbanas[i]!) / 1000,
      ];
    })
    .sort((a, b) => b[2] - a[2]);
}
conjunto.metodos['EST:ciudades'] =
  'Inventado: según sus ciudades, su superficie y si tiene la capital.';
escribirJsonCompacto(DATOS, conjunto, 2);
escribirTexto(
  'src/sim/config/regiones-iniciales.json',
  `${JSON.stringify({
    $comentario:
      'Las regiones de cada país el 1 de enero de 2010: id, nombre, habitantes, renta por habitante frente a la media del país (1 = la media) y parte que vive en ciudades. Lo genera scripts/datos/35-regiones-motor.ts.',
    paises: iniciales,
  })}\n`,
);
console.log(
  `${Object.keys(iniciales).length} países con regiones; ${rehechas} regiones repartidas otra vez`,
);
