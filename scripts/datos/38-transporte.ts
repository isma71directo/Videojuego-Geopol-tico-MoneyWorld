/**
 * Las redes de transporte con las que empieza la partida (tarea f44-t1): los enlaces entre regiones vecinas
 * (con autopista, tren o alta velocidad) y, en cada región, los kilómetros de carretera, autopista, vía, alta
 * velocidad y metro, y lo que cabe en sus puertos y aeropuertos.
 *
 * Las regiones vecinas salen del mapa (las que comparten una frontera) y las que tienen costa, de los bordes que
 * no comparten con nadie. Los totales de cada país, del Banco Mundial (kilómetros de vía) y de las cifras de 2010
 * de scripts/datos/manual/transporte.json; dónde está cada cosa se reparte según la gente, la renta y la distancia.
 *
 * Fuente: Banco Mundial, World Development Indicators, 2010 (IS.RRS.TOTL.KM).
 * Salida: src/sim/config/red-2010.json (el motor) y public/data/nudos-2010.json (dónde se dibujan)
 * Uso:    node scripts/datos/38-transporte.ts   (después de 35-regiones-motor.ts)
 */
import { existsSync } from 'node:fs';
import { descargarIndicadorBM, URL_BASE_BM } from './lib/banco-mundial.ts';
import { escribirJsonCompacto, escribirTexto, leerJson, ruta } from './lib/comun.ts';
import { RADIO_TIERRA_KM } from './lib/geometria.ts';
import { codigosBM, hoy, leerPaises } from './lib/paises.ts';
import type { ArchivoFuente } from './lib/tipos.ts';

const VIAS = 'fuentes/datos/bm-vias.json';
interface Manual {
  autopistas: Record<string, number>;
  viajeros: Record<string, number>;
  puertos: Record<string, number>;
  metro: Record<string, Record<string, number>>;
  altaVelocidad: Record<string, string[]>;
  enObras: Record<string, [string, number][]>;
  fronteras: Record<string, string>;
  enlaces: string[];
}
const manual = leerJson<Manual>('scripts/datos/manual/transporte.json');

if (!existsSync(ruta(VIAS))) {
  const indicador = {
    codigo: 'IS.RRS.TOTL.KM',
    descripcion: 'Vías de tren',
    unidad: 'km',
    anios: [2005, 2012] as [number, number],
  };
  const { valores, actualizadoFuente } = descargarIndicadorBM(indicador, codigosBM(leerPaises()));
  const salida: ArchivoFuente = {
    fuente: 'Banco Mundial (World Development Indicators)',
    url: URL_BASE_BM,
    descargado: hoy(),
    indicadores: {
      vias: {
        codigo: indicador.codigo,
        descripcion: indicador.descripcion,
        unidad: indicador.unidad,
        actualizadoFuente,
        valores,
      },
    },
  };
  escribirJsonCompacto(VIAS, salida, 4);
}
const vias = leerJson<ArchivoFuente>(VIAS).indicadores.vias!.valores as Record<
  string,
  Record<string, number> | undefined
>;
/** El dato de 2010 o, si no hay, el del año más cercano. */
const viasDe = (pais: string): number | null => {
  const [cerca] = Object.entries(vias[pais] ?? {}).sort(
    ([a], [b]) => Math.abs(Number(a) - 2010) - Math.abs(Number(b) - 2010),
  );
  return cerca ? cerca[1] : null;
};

type Punto = [number, number];
interface Geometria {
  arcs?: unknown;
  properties: { id: string; pais: string; nombre: string; etiqueta: Punto };
}
const topo = leerJson<{ objects: { regiones: { geometries: Geometria[] } } }>(
  'public/data/regiones-2010.json',
);
const economia = leerJson<{
  regiones: Record<
    string,
    {
      superficie: number | null;
      capital: string | null;
      ciudades: [string, number | null, string][];
    }
  >;
}>('public/data/regiones-2010-economia.json').regiones;
const ciudades = leerJson<{
  ciudades: { nombre: string; pais: string; lon: number; lat: number; capital: boolean }[];
}>('public/data/ciudades-2010.json').ciudades;
const iniciales = leerJson<{ paises: Record<string, [string, string, number, number, number][]> }>(
  'src/sim/config/regiones-iniciales.json',
).paises;
const paises = leerJson<{
  paises: Record<string, { datos: Record<string, number | null>; nivelRenta?: string }>;
}>('public/data/paises-2010.json').paises;

// ── Quién es vecino de quién, y quién tiene costa ──
const geometrias = topo.objects.regiones.geometries;
const deArco = new Map<number, Set<string>>();
const etiqueta = new Map<string, Punto>();
const recorrer = (arcos: unknown, id: string): void => {
  if (typeof arcos === 'number') {
    const n = arcos < 0 ? ~arcos : arcos;
    if (!deArco.has(n)) deArco.set(n, new Set());
    deArco.get(n)!.add(id);
  } else if (Array.isArray(arcos)) for (const a of arcos) recorrer(a, id);
};
for (const { arcs, properties } of geometrias) {
  recorrer(arcs, properties.id);
  etiqueta.set(properties.id, properties.etiqueta);
}
const vecinas = new Set<string>();
const costa = new Set<string>();
for (const suyos of deArco.values()) {
  const ids = [...suyos].sort();
  if (ids.length === 1) costa.add(ids[0]!);
  for (let a = 0; a < ids.length; a++) {
    for (let b = a + 1; b < ids.length; b++) vecinas.add(`${ids[a]}>${ids[b]}`);
  }
}
for (const enlace of [...manual.enlaces, ...Object.keys(manual.fronteras)]) {
  vecinas.add(enlace.split('>').sort().join('>'));
}

// ── Dónde está el nudo de cada región: su capital, su ciudad mayor o su rótulo ──
const porNombre = new Map(ciudades.map((c) => [`${c.pais}|${c.nombre}`, c]));
const nudoDe = (id: string): Punto => {
  const suya = economia[id];
  const nombres = [suya?.capital, ...(suya?.ciudades ?? []).map(([nombre]) => nombre)];
  for (const nombre of nombres) {
    const c = nombre ? porNombre.get(`${id.slice(0, 3)}|${nombre}`) : undefined;
    if (c) return [c.lon, c.lat];
  }
  return etiqueta.get(id)!;
};
const nudos = new Map(geometrias.map(({ properties: { id } }) => [id, nudoDe(id)]));
const km = (a: string, b: string): number => {
  const [[x0, y0], [x1, y1]] = [nudos.get(a)!, nudos.get(b)!];
  const r = Math.PI / 180;
  const h =
    Math.sin(((y1 - y0) * r) / 2) ** 2 +
    Math.cos(y0 * r) * Math.cos(y1 * r) * Math.sin(((x1 - x0) * r) / 2) ** 2;
  return Math.max(8, Math.round(1.2 * 2 * RADIO_TIERRA_KM * Math.asin(Math.sqrt(h))));
};

// ── La red de cada país ──
const entre = (n: number, a: number, b: number): number => Math.min(b, Math.max(a, n));
const suma = (l: readonly number[]): number => l.reduce((t, n) => t + n, 0);
/** Un número de 0 a 1 que siempre es el mismo para la misma región. */
const propio = (id: string): number => {
  let h = 2166136261;
  for (const letra of id) h = Math.imul(h ^ letra.charCodeAt(0), 16777619);
  return ((h >>> 0) % 1000) / 1000;
};
const repartir = (total: number, pesos: readonly number[], decimales: number): number[] => {
  const todos = suma(pesos);
  const f = 10 ** decimales;
  return pesos.map((p) => (todos > 0 ? Math.round((f * total * p) / todos) / f : 0));
};
interface Enlace {
  a: number;
  b: number;
  km: number;
  hay: string;
}
interface Red {
  r: number;
  k: number[];
  a: number[];
  t: number[];
  h: number[];
  m: number[];
  p: number[];
  v: number[];
  e: [number, number, number, string][];
  x?: [number, string, number, string][];
  o?: [number, number, number][];
}
const NIVELES: Record<string, [autopista: number, viajeros: number, puertos: number]> = {
  // Kilómetros de autopista por cada 1.000 M$, viajeros por habitante y toneladas por cada 1.000 $.
  alto: [3, 3.4, 0.32],
  'medio-alto': [2.5, 0.7, 0.4],
  'medio-bajo': [0.6, 0.16, 0.42],
  bajo: [0, 0.05, 0.35],
};
const redes: Record<string, Red> = {};
const sinEncontrar: string[] = [];
const fronterizos: { a: string; b: string; km: number; hay: string }[] = [];
const autopistaEn = new Map<string, boolean>();

const todosLosPaises = [...new Set(geometrias.map((g) => g.properties.pais))].sort();
for (const pais of todosLosPaises) {
  const { datos = {}, nivelRenta } = paises[pais] ?? {};
  const gente = datos?.poblacion ?? 1e5;
  const pib = datos?.pib ?? gente * 4000;
  const renta = pib / gente;
  const nivel =
    NIVELES[nivelRenta ?? ''] ??
    NIVELES[
      renta > 12000 ? 'alto' : renta > 4000 ? 'medio-alto' : renta > 1000 ? 'medio-bajo' : 'bajo'
    ]!;
  const suyas = iniciales[pais];
  const ids = suyas
    ? suyas.map(([id]) => `${pais}-${id}`)
    : geometrias.filter((g) => g.properties.pais === pais).map((g) => g.properties.id);
  const filas = ids.map((id, i) => ({
    id,
    hab: suyas?.[i]![2] ?? gente / ids.length,
    renta: suyas?.[i]![3] ?? 1,
    urb: suyas?.[i]![4] ?? 0.6,
    km2: economia[id]?.superficie ?? 1000,
  }));
  const produce = filas.map((f) => f.hab * f.renta);
  const capital = ciudades.find((c) => c.pais === pais && c.capital)?.nombre;
  const esCapital = filas.map((f) =>
    (economia[f.id]?.ciudades ?? []).some(([nombre]) => nombre === capital),
  );
  const km2 = suma(filas.map((f) => f.km2));

  // Los enlaces: los que más gente unen a menos distancia tienen antes autopista y tren.
  const enlaces: Enlace[] = [];
  ids.forEach((a, i) =>
    ids.forEach((b, j) => {
      if (j <= i || !vecinas.has([a, b].sort().join('>'))) return;
      enlaces.push({ a: i, b: j, km: km(a, b), hay: '' });
    }),
  );
  const tira = ({ a, b, km: n }: Enlace): number => Math.sqrt(produce[a]! * produce[b]!) / n ** 1.2;
  const orden = [...enlaces].sort((x, y) => tira(y) - tira(x));
  const poner = (letra: string, hasta: number): number => {
    let van = 0;
    for (const e of orden) {
      if (van + 0.5 * e.km > hasta) continue;
      e.hay += letra;
      van += e.km;
    }
    return van;
  };
  const autopistas = manual.autopistas[pais] ?? Math.round((nivel[0] * pib) / 1e9);
  const deTren = viasDe(pais) ?? (renta > 25000 || ids.length < 3 ? 0 : 0.0016 * km2 ** 0.9);
  const conAutopista = poner('a', autopistas);
  // (Las líneas principales son algo más de la mitad de las vías.)
  const conTren = poner('t', 0.6 * deTren);
  for (const par of manual.altaVelocidad[pais] ?? []) {
    const [a, b] = par.split('>').map((id) => ids.indexOf(`${pais}-${id}`)) as [number, number];
    const suyo = enlaces.find((e) => (e.a === a && e.b === b) || (e.a === b && e.b === a));
    if (suyo) suyo.hay += 'h';
    else sinEncontrar.push(`${pais} ${par}`);
  }
  const deEnlaces = (letra: string): number[] =>
    ids.map((_, i) =>
      suma(
        enlaces
          .filter((e) => e.hay.includes(letra) && (e.a === i || e.b === i))
          .map((e) => e.km / 2),
      ),
    );
  /** Los kilómetros de cada región: los de sus enlaces y, si el país tiene más, el resto por su gente. */
  const kilometros = (letra: string, total: number, unen: number): number[] => {
    const suyos = deEnlaces(letra);
    const resto = repartir(
      Math.max(0, total - unen),
      filas.map((f, i) => (produce[i]! * f.urb) ** 0.8 * (suyos[i]! > 0 || unen === 0 ? 1 : 0.15)),
      0,
    );
    return suyos.map((n, i) => Math.round(n + resto[i]!));
  };
  const metro = ids.map(() => 0);
  for (const [ciudad, largo] of Object.entries(manual.metro[pais] ?? {})) {
    const k =
      ciudad === '*'
        ? 0
        : ids.findIndex((id) => (economia[id]?.ciudades ?? []).some(([n]) => n === ciudad));
    if (k < 0) sinEncontrar.push(`${pais} metro de ${ciudad}`);
    else metro[k]! += largo;
  }
  const aislada = ids.map((_, i) => !enlaces.some((e) => e.a === i || e.b === i));
  const viajeros = manual.viajeros[pais] ?? (nivel[1] * gente) / 1e6;
  const toneladas = manual.puertos[pais] ?? (nivel[2] * pib) / 1e9;
  const carreteras =
    3.1 *
    (gente / 1000) *
    entre(renta / 25000, 0.12, 1.3) ** 0.35 *
    entre(km2 / gente / 0.011, 0.2, 12) ** 0.35;
  redes[pais] = {
    r: Math.round(renta / 100) / 10,
    k: repartir(
      carreteras,
      filas.map((f, i) => produce[i]! ** 0.55 * f.km2 ** 0.45),
      0,
    ),
    a: kilometros('a', autopistas, conAutopista),
    t: kilometros('t', deTren, conTren),
    h: deEnlaces('h').map(Math.round),
    m: metro,
    p: repartir(
      toneladas,
      filas.map((f, i) =>
        costa.has(f.id) ? produce[i]! ** 0.7 * (0.4 + 1.2 * propio(`${f.id}p`)) : 0,
      ),
      1,
    ),
    v: repartir(
      viajeros,
      filas.map(
        (_, i) =>
          produce[i]! ** 1.05 * (esCapital[i] ? 2.2 : 1) * (aislada[i] && ids.length > 1 ? 6 : 1),
      ),
      2,
    ),
    e: enlaces.map((e) => [e.a, e.b, e.km, e.hay]),
  };
  const enObras = (manual.enObras[pais] ?? []).flatMap(([par, meses]) => {
    const [a, b] = par.split('>').map((id) => ids.indexOf(`${pais}-${id}`)) as [number, number];
    const hay = enlaces.some((e) => (e.a === a && e.b === b) || (e.a === b && e.b === a));
    if (!hay) sinEncontrar.push(`${pais} obras ${par}`);
    return hay ? [[a, b, meses] as [number, number, number]] : [];
  });
  if (enObras.length > 0) redes[pais].o = enObras;
  ids.forEach((id, i) => autopistaEn.set(id, redes[pais]!.a[i]! > 0));
}

// ── Los pasos de frontera: los que más gente unen, entre regiones con autopista o tren a los dos lados ──
const produceDe = new Map<string, number>();
for (const [pais, filas] of Object.entries(iniciales)) {
  const renta = (paises[pais]?.datos.pib ?? 1e9) / (paises[pais]?.datos.poblacion ?? 1e6);
  for (const [id, , hab, suya] of filas) produceDe.set(`${pais}-${id}`, hab * suya * renta);
}
const deFrontera = new Map<string, { a: string; b: string; km: number }[]>();
for (const par of vecinas) {
  const [a, b] = par.split('>') as [string, string];
  if (a.slice(0, 3) === b.slice(0, 3) || !nudos.has(a) || !nudos.has(b)) continue;
  const clave = `${a.slice(0, 3)}${b.slice(0, 3)}`;
  deFrontera.set(clave, [...(deFrontera.get(clave) ?? []), { a, b, km: km(a, b) }]);
}
const tiene = (id: string, letra: 'a' | 't'): boolean => {
  const pais = id.slice(0, 3);
  const k = iniciales[pais]?.findIndex(([r]) => `${pais}-${r}` === id) ?? 0;
  return (redes[pais]?.[letra][Math.max(0, k)] ?? 0) > 0;
};
const CERRADAS = ['KORPRK', 'ISRLBN', 'ISRSYR', 'ARMAZE', 'ARMTUR', 'DZAMAR', 'CUBUSA'];
for (const [clave, pasos] of deFrontera) {
  const tira = ({ a, b, km: n }: { a: string; b: string; km: number }): number =>
    Math.sqrt((produceDe.get(a) ?? 1e8) * (produceDe.get(b) ?? 1e8)) / n ** 1.2;
  pasos.sort((x, y) => tira(y) - tira(x));
  pasos.slice(0, 1 + Math.round(pasos.length / 3)).forEach((p) => {
    const aMano = manual.fronteras[`${p.a}>${p.b}`] ?? manual.fronteras[`${p.b}>${p.a}`] ?? '';
    const cerrada = CERRADAS.includes(clave);
    let hay = '';
    if (!cerrada && tiene(p.a, 'a') && tiene(p.b, 'a')) hay += 'a';
    if (!cerrada && tiene(p.a, 't') && tiene(p.b, 't')) hay += 't';
    hay = [...new Set([...hay, ...aMano])].join('');
    fronterizos.push({ ...p, hay });
  });
}
for (const { a, b, km: n, hay } of fronterizos) {
  for (const [suya, otra] of [
    [a, b],
    [b, a],
  ] as const) {
    const pais = suya.slice(0, 3);
    const k = iniciales[pais]?.findIndex(([r]) => `${pais}-${r}` === suya) ?? 0;
    if (k >= 0 && redes[pais]) (redes[pais].x ??= []).push([k, otra, n, hay]);
  }
}

// ── Escribir ──
const COMENTARIO =
  'Las redes de transporte del 1 de enero de 2010, con una cifra por región en el orden de regiones-iniciales.json. «r»: la renta por habitante del país, en miles de dólares. Km de carretera (k), autopista (a), vía (t), alta velocidad (h) y metro (m), millones de toneladas de los puertos (p) y millones de viajeros de los aeropuertos (v). «e»: los enlaces entre regiones vecinas [una, otra, km, lo que hay]; «x»: los que cruzan la frontera [región, la del otro país, km, lo que hay]; «o»: los de alta velocidad en obras [una, otra, meses que faltan]. Lo genera scripts/datos/38-transporte.ts.';
escribirTexto(
  'src/sim/config/red-2010.json',
  `{\n  "$comentario": ${JSON.stringify(COMENTARIO)},\n  "paises": {\n${Object.entries(redes)
    .map(([pais, red]) => `    "${pais}": ${JSON.stringify(red)}`)
    .join(',\n')}\n  }\n}\n`,
);
escribirTexto(
  'public/data/nudos-2010.json',
  `{\n${[...nudos]
    .map(
      ([id, [x, y]]) => `  "${id}": [${Math.round(100 * x) / 100}, ${Math.round(100 * y) / 100}]`,
    )
    .join(',\n')}\n}\n`,
);
if (sinEncontrar.length > 0) console.warn('Sin encontrar:', sinEncontrar.join('; '));
const total = (letra: 'k' | 'a' | 't' | 'h' | 'm' | 'p' | 'v', pais: string): number =>
  Math.round(suma(redes[pais]![letra]));
for (const pais of ['ESP', 'FRA', 'PRT', 'USA', 'CHN', 'IND', 'NGA', 'CUB']) {
  console.log(
    pais,
    Object.fromEntries(
      (['k', 'a', 't', 'h', 'm', 'p', 'v'] as const).map((l) => [l, total(l, pais)]),
    ),
    `${redes[pais]!.e.length} enlaces`,
  );
}
console.log(
  `${Object.keys(redes).length} países, ${suma(Object.values(redes).map((r) => r.e.length))} enlaces, ${fronterizos.length} pasos de frontera`,
);
