/**
 * La red eléctrica con la que empieza la partida (tarea f46-t1): los kilómetros de líneas de alta tensión de cada
 * región, las líneas submarinas entre las que no se tocan y lo que une a cada país con sus vecinos, con lo que se
 * compraban y vendían en 2010.
 *
 * Lo que cabe entre dos países, de las cifras de 2010 de los operadores de red (scripts/datos/manual/red-electrica.json);
 * donde no se sabe, una parte de lo que gasta el menor. Lo que pasa por cada frontera se calcula para que cada país
 * compre o venda en total lo de 2010 (energia-2010.json), repartido por donde más cabe.
 *
 * Salida: src/sim/config/red-electrica-2010.json
 * Uso:    node scripts/datos/40-red-electrica.ts   (después de 38-transporte.ts y 39-energia.ts)
 */
import { escribirTexto, leerJson } from './lib/comun.ts';
import { RADIO_TIERRA_KM } from './lib/geometria.ts';

interface Manual {
  fuera: Record<string, number | null>;
  por: Record<string, [string, string]>;
  mar: Record<string, [string, string, number][]>;
  kilometros: Record<string, number>;
}
const manual = leerJson<Manual>('scripts/datos/manual/red-electrica.json');
type Region = [id: string, nombre: string, hab: number, renta: number, urb: number];
const regiones = leerJson<{ paises: Record<string, Region[]> }>(
  'src/sim/config/regiones-iniciales.json',
).paises;
interface RedPais {
  k: number[];
  e: [number, number, number, string][];
  x?: [number, string, number, string][];
}
const redes = leerJson<{ paises: Record<string, RedPais> }>('src/sim/config/red-2010.json').paises;
const luz = leerJson<{ paises: Record<string, { d: number; i: number }> }>(
  'src/sim/config/energia-2010.json',
).paises;
const nudos = leerJson<Record<string, [number, number]>>('public/data/nudos-2010.json');
const paises = leerJson<{ paises: Record<string, { datos: { superficie?: number } }> }>(
  'public/data/paises-2010.json',
).paises;

const suma = (l: readonly number[]): number => l.reduce((t, n) => t + n, 0);
const cifras = (n: number): number => (n === 0 ? 0 : Number(n.toPrecision(3)));
/** Un megavatio todo el año, en TWh. */
const TWH = 8.76 / 1000;
/** Lo más que pasa de media por una línea entre países, y la parte de lo que gasta el menor que cabe si no se sabe. */
const LLENA = 0.85;
const SIN_DATO = 0.03;
/** Lo más lejos que se puede llevar un cable submarino entre dos regiones (km). */
const CABLE = 500;

const idDe = (pais: string, k: number): string => `${pais}-${regiones[pais]![k]![0]}`;
function distancia([lon1, lat1]: [number, number], [lon2, lat2]: [number, number]): number {
  const r = Math.PI / 180;
  const h =
    Math.sin(((lat2 - lat1) * r) / 2) ** 2 +
    Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return Math.round(2 * RADIO_TIERRA_KM * Math.asin(Math.sqrt(h)));
}

// ── Las líneas submarinas de cada país ──

function lineasPorMar(pais: string): [number, number, number, number][] {
  const suyas = regiones[pais] ?? [];
  if (suyas.length < 2) return [];
  const grupo = suyas.map((_, k) => k);
  const raiz = (k: number): number => (grupo[k] === k ? k : (grupo[k] = raiz(grupo[k]!)));
  for (const [a, b] of redes[pais]!.e) grupo[raiz(a)] = raiz(b);
  const salida: [number, number, number, number][] = [];
  const lejos = (a: number, b: number): number => {
    const [p, q] = [nudos[idDe(pais, a)], nudos[idDe(pais, b)]];
    return p && q ? Math.max(5, distancia(p, q)) : Infinity;
  };
  for (const [una, otra, mw] of manual.mar[pais] ?? []) {
    const [a, b] = [una, otra].map((id) => suyas.findIndex((r) => r[0] === id)) as [number, number];
    if (a < 0 || b < 0) throw new Error(`${pais}: no están ${una} u ${otra}`);
    salida.push([a, b, lejos(a, b), mw]);
    grupo[raiz(a)] = raiz(b);
  }
  // (Las que siguen sueltas, con la más cercana: no hay cable, pero se puede hacer.)
  for (;;) {
    let mejor: [number, number, number] | null = null;
    for (let a = 0; a < suyas.length; a++) {
      for (let b = a + 1; b < suyas.length; b++) {
        if (raiz(a) === raiz(b)) continue;
        const km = lejos(a, b);
        if (km <= CABLE && (!mejor || km < mejor[2])) mejor = [a, b, km];
      }
    }
    if (!mejor) break;
    salida.push([...mejor, 0]);
    grupo[raiz(mejor[0])] = raiz(mejor[1]);
  }
  return salida;
}

// ── Entre países ──

interface Frontera {
  a: string;
  b: string;
  ka: number;
  kb: number;
  km: number;
  mw: number;
  sabida: boolean;
  /** Lo que «a» compra a «b» al año (TWh; negativo, le vende). */
  twh: number;
}
const fronteras: Frontera[] = [];
const vistas = new Set<string>();
const loQueCabe = (a: string, b: string): number | null | undefined =>
  manual.fuera[`${a}-${b}`] !== undefined ? manual.fuera[`${a}-${b}`] : manual.fuera[`${b}-${a}`];
const paisDe = (region: string): string => region.slice(0, 3);
const masa = (pais: string, k: number): number => regiones[pais]?.[k]?.[2] ?? 1;
/** Por dónde se unen dos países: donde hay más gente cerca. */
function porDonde(a: string, b: string): [number, number, number] | null {
  const [una, otra] = manual.por[`${a}-${b}`] ?? [...(manual.por[`${b}-${a}`] ?? [])].reverse();
  if (una !== undefined) {
    const [ka, kb] = [a, b].map((pais, n) =>
      Math.max(
        0,
        (regiones[pais] ?? []).findIndex((r) => r[0] === [una, otra][n]),
      ),
    ) as [number, number];
    const [p, q] = [nudos[idDe(a, ka)], nudos[idDe(b, kb)]];
    return [ka, kb, p && q ? distancia(p, q) : 100];
  }
  const pasos = (redes[a]?.x ?? []).filter(([, otra]) => paisDe(otra) === b);
  const opciones: [number, number, number][] = pasos.map(([k, otra, km]) => [
    k,
    Math.max(
      0,
      (regiones[b] ?? []).findIndex((r) => `${b}-${r[0]}` === otra),
    ),
    km,
  ]);
  if (opciones.length === 0) {
    for (let ka = 0; ka < (regiones[a]?.length ?? 0); ka++) {
      for (let kb = 0; kb < (regiones[b]?.length ?? 0); kb++) {
        const [p, q] = [nudos[idDe(a, ka)], nudos[idDe(b, kb)]];
        if (p && q) opciones.push([ka, kb, distancia(p, q)]);
      }
    }
    // (Por mar, lo más corto.)
    return opciones.sort((x, y) => x[2] - y[2])[0] ?? [0, 0, 50];
  }
  const vale = ([ka, kb, km]: [number, number, number]): number =>
    Math.sqrt(masa(a, ka) * masa(b, kb)) / Math.max(40, km) ** 2;
  return opciones.sort((x, y) => vale(y) - vale(x))[0]!;
}
function anadir(a: string, b: string): void {
  const clave = [a, b].sort().join('-');
  const sabido = loQueCabe(a, b);
  if (a === b || vistas.has(clave) || !luz[a] || !luz[b] || sabido === null) return;
  vistas.add(clave);
  const donde = porDonde(a, b);
  if (!donde) return;
  const menor = Math.min(luz[a].d, luz[b].d) / TWH;
  const mw = sabido ?? cifras(Math.round(SIN_DATO * menor));
  fronteras.push({
    a,
    b,
    ka: donde[0],
    kb: donde[1],
    km: donde[2],
    mw,
    sabida: sabido !== undefined,
    twh: 0,
  });
}
for (const [pais, red] of Object.entries(redes)) {
  for (const [, otra] of red.x ?? []) anadir(pais, paisDe(otra));
}
for (const par of Object.keys(manual.fuera)) anadir(par.slice(0, 3), par.slice(4));

/** Resuelve un sistema de ecuaciones por eliminación (las que no dicen nada quedan a 0). */
function resolver(m: number[][], v: number[]): number[] {
  const n = v.length;
  const f = m.map((fila, k) => [...fila, v[k]!]);
  const columna: number[] = [];
  let r = 0;
  for (let c = 0; c < n && r < n; c++) {
    let p = r;
    for (let k = r + 1; k < n; k++) if (Math.abs(f[k]![c]!) > Math.abs(f[p]![c]!)) p = k;
    if (Math.abs(f[p]![c]!) < 1e-9) continue;
    [f[r], f[p]] = [f[p]!, f[r]!];
    for (let k = 0; k < n; k++) {
      if (k === r) continue;
      const q = f[k]![c]! / f[r]![c]!;
      if (q !== 0) for (let j = c; j <= n; j++) f[k]![j]! -= q * f[r]![j]!;
    }
    columna[r++] = c;
  }
  const x = v.map(() => 0);
  columna.forEach((c, k) => (x[c] = f[k]![n]! / f[k]![c]!));
  return x;
}
const ids = Object.keys(luz);
const donde = new Map(ids.map((id, k) => [id, k]));
const falta = ids.map((id) => luz[id]!.i);
const fijas = new Set<Frontera>();
for (let vuelta = 0; vuelta < 25; vuelta++) {
  const vivas = fronteras.filter((f) => f.mw > 0 && !fijas.has(f));
  // (Lo que no cuadra en un grupo de países se queda como está: se reparte según lo que gastan.)
  const grupo = ids.map((_, k) => k);
  const raiz = (k: number): number => (grupo[k] === k ? k : (grupo[k] = raiz(grupo[k]!)));
  for (const f of vivas) grupo[raiz(donde.get(f.a)!)] = raiz(donde.get(f.b)!);
  const queda = [...falta];
  for (const f of fijas) {
    queda[donde.get(f.a)!]! -= f.twh;
    queda[donde.get(f.b)!]! += f.twh;
  }
  const [sobra, gasta] = [ids.map(() => 0), ids.map(() => 0)];
  ids.forEach((id, k) => {
    sobra[raiz(k)]! += queda[k]!;
    gasta[raiz(k)]! += luz[id]!.d;
  });
  const pide = queda.map((n, k) => n - (sobra[raiz(k)]! * luz[ids[k]!]!.d) / gasta[raiz(k)]!);
  const m = ids.map(() => ids.map(() => 0));
  for (const f of vivas) {
    const [i, j] = [donde.get(f.a)!, donde.get(f.b)!];
    m[i]![i]! += f.mw;
    m[j]![j]! += f.mw;
    m[i]![j]! -= f.mw;
    m[j]![i]! -= f.mw;
  }
  const x = resolver(m, pide);
  let peor: Frontera | null = null;
  let cuanto = 1.001;
  for (const f of vivas) {
    f.twh = f.mw * (x[donde.get(f.a)!]! - x[donde.get(f.b)!]!);
    const lleno = Math.abs(f.twh) / (f.mw * TWH * LLENA);
    if (lleno > cuanto) [peor, cuanto] = [f, lleno];
  }
  if (!peor) break;
  if (!peor.sabida) peor.mw = cifras(peor.mw * Math.min(3, cuanto * 1.15));
  else {
    peor.twh = Math.sign(peor.twh) * peor.mw * TWH * LLENA;
    fijas.add(peor);
  }
}

// ── La salida ──

interface Salida {
  k: number[];
  m?: [number, number, number, number][];
  x?: [string, number, number, number, number][];
}
const salida: Record<string, Salida> = {};
for (const [pais, { d }] of Object.entries(luz)) {
  const { k: carreteras } = redes[pais]!;
  const superficie = paises[pais]?.datos.superficie ?? 1000;
  const km =
    manual.kilometros[pais] ?? 40 * Math.max(1, superficie) ** 0.3 * Math.max(0.001, d) ** 0.5;
  const total = suma(carreteras) || 1;
  const mar = lineasPorMar(pais);
  const suyas = fronteras
    .filter((f) => f.a === pais || f.b === pais)
    .map((f): [string, number, number, number, number] =>
      f.a === pais
        ? [f.b, f.ka, f.km, f.mw, cifras(f.twh)]
        : [f.a, f.kb, f.km, f.mw, cifras(-f.twh)],
    )
    .sort((x, y) => y[3] - x[3] || x[0].localeCompare(y[0]));
  salida[pais] = {
    k: carreteras.map((n) => Math.max(1, cifras((km * n) / total))),
    ...(mar.length > 0 ? { m: mar } : {}),
    ...(suyas.length > 0 ? { x: suyas } : {}),
  };
}
const COMENTARIO =
  'La red eléctrica de 2010 (scripts/datos/40-red-electrica.ts). «k»: los km de líneas de alta tensión de cada región, en el orden de regiones-iniciales.json. «m»: las líneas submarinas entre regiones [una, otra, km, MW]; con 0 MW no hay, pero se pueden hacer. «x»: lo que une al país con otros [país, región por la que pasa, km, MW, TWh al año que le compra (negativo, le vende)]. Las líneas entre regiones vecinas están en red-2010.json y lo que cabe en ellas se calcula al empezar.';
escribirTexto(
  'src/sim/config/red-electrica-2010.json',
  `{\n  "$comentario": ${JSON.stringify(COMENTARIO)},\n  "paises": {\n${Object.entries(salida)
    .map(([pais, s]) => `    ${JSON.stringify(pais)}: ${JSON.stringify(s)}`)
    .join(',\n')}\n  }\n}\n`,
);
for (const pais of ['ESP', 'FRA', 'DEU', 'ITA', 'BRA', 'ZAF']) {
  const suyas = salida[pais]!.x ?? [];
  console.log(
    pais,
    luz[pais]!.i,
    '→',
    suma(suyas.map((x) => x[4])).toFixed(1),
    suyas
      .map(([otro, k, , mw, twh]) => `${otro}(${regiones[pais]![k]![0]}) ${mw} MW ${twh}`)
      .join(', '),
  );
}
const peor = Object.entries(luz)
  .map(([id, { d, i }]) => [id, (i - suma((salida[id]!.x ?? []).map((x) => x[4]))) / d] as const)
  .filter(([, n]) => Math.abs(n) > 0.05);
console.log(
  'No cuadran (más del 5 % de lo que gastan):',
  peor.map(([id, n]) => `${id} ${n.toFixed(2)}`).join(' '),
);
console.log(fronteras.length, 'fronteras;', fronteras.filter((f) => f.mw > 0).length, 'con línea');
