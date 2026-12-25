/**
 * El petróleo y el gas con los que empieza la partida (tarea f47-t1): lo que gasta y lo que saca cada país, sus
 * reservas, a quién se los compra, las plantas que descargan gas de los barcos y lo que guarda para emergencias.
 *
 * Fuentes:
 *  - Our World in Data (fuentes/datos/owid-energia.json y owid-emisiones.json): consumo y producción de 2010. Donde
 *    no se sabe el consumo, el que corresponde a su CO₂.
 *  - public/data/paises-2010.json: las reservas.
 *  - scripts/datos/manual/combustibles.json: a quién compraban los países mayores; los demás, a los que más venden
 *    y están más cerca.
 *
 * Salida: src/sim/config/combustibles-2010.json
 * Uso:    node scripts/datos/41-combustibles.ts   (después de 39-energia.ts)
 */
import type { Topology } from 'topojson-specification';
import { escribirTexto, leerJson } from './lib/comun.ts';
import { RADIO_TIERRA_KM } from './lib/geometria.ts';
import { crearLocalizadorRegiones } from './lib/localizar.ts';

type Compras = Record<string, Record<string, number>>;
interface Manual {
  tubo: Compras;
  barco: Compras;
  crudo: Compras;
  gnl: Record<string, [number, number, number][]>;
  dias: Record<string, [number, number]>;
  licua: Record<string, number>;
}
const manual = leerJson<Manual>('scripts/datos/manual/combustibles.json');
type Serie = { valores: Record<string, Record<string, number>> };
const energia = leerJson<{ indicadores: Record<string, Serie> }>(
  'fuentes/datos/owid-energia.json',
).indicadores;
const emisiones = leerJson<{ indicadores: Record<string, Serie> }>(
  'fuentes/datos/owid-emisiones.json',
).indicadores;
const paises = leerJson<{
  paises: Record<
    string,
    { capital: string; nivelRenta: string; datos: Record<string, number | null> }
  >;
}>('public/data/paises-2010.json').paises;
const luz = leerJson<{ paises: Record<string, { d: number }> }>(
  'src/sim/config/energia-2010.json',
).paises;
const regiones = leerJson<{ paises: Record<string, [string, ...unknown[]][]> }>(
  'src/sim/config/regiones-iniciales.json',
).paises;
const nudos = leerJson<Record<string, [number, number]>>('public/data/nudos-2010.json');
const localizador = crearLocalizadorRegiones(leerJson<Topology>('public/data/regiones-2010.json'));

const suma = (l: readonly number[]): number => l.reduce((t, n) => t + n, 0);
const cifras = (n: number, c = 3): number => (Math.abs(n) < 1e-6 ? 0 : Number(n.toPrecision(c)));
/** Un millón de barriles y mil millones de metros cúbicos de gas, en TWh. */
const BARRILES = 1.587;
const BCM = 10;
/** Millones de toneladas de CO₂ por TWh. */
const CO2 = { petroleo: 0.265, gas: 0.2 };
/** Los países a los que compra uno del que no se sabe, y lo que pesa la distancia (km). */
const VENDEDORES = 5;
const CERCA = 700;

const ultimo = (serie: Serie | undefined, pais: string): number | null => {
  const v = serie?.valores[pais];
  return v ? (v['2010'] ?? v['2009'] ?? v['2008'] ?? null) : null;
};
const dato = (pais: string, campo: string): number => paises[pais]?.datos[campo] ?? 0;

// ── Lo que gasta y lo que saca cada uno ──

type Trio = [gasta: number, saca: number, reservas: number];
const petroleo: Record<string, Trio> = {};
const gas: Record<string, Trio> = {};
for (const pais of Object.keys(luz)) {
  const gente = dato(pais, 'poblacion');
  const renta = dato(pais, 'pib') / Math.max(1, gente);
  const crudo =
    ultimo(energia.consumoPetroleo, pais) ??
    (ultimo(emisiones.co2Petroleo, pais) ?? gente * renta * 1.4e-10) / CO2.petroleo;
  const quemaCrudo = dato(pais, 'elecPetroleo') / 0.36;
  petroleo[pais] = [
    Math.max(crudo, 1.05 * quemaCrudo, 0.01),
    dato(pais, 'produccionPetroleo'),
    dato(pais, 'reservasPetroleo') * BARRILES,
  ];
  const suyo = ultimo(energia.consumoGas, pais) ?? (ultimo(emisiones.co2Gas, pais) ?? 0) / CO2.gas;
  gas[pais] = [
    Math.max(suyo, 1.05 * (dato(pais, 'elecGas') / 0.48)),
    dato(pais, 'produccionGas'),
    dato(pais, 'reservasGas') * BCM,
  ];
}

// ── A quién se lo compran ──

const sitio = (pais: string): [number, number] => {
  const suyos = Object.entries(nudos).filter(([id]) => id === pais || id.startsWith(`${pais}-`));
  const n = Math.max(1, suyos.length);
  return [suma(suyos.map(([, p]) => p[0])) / n, suma(suyos.map(([, p]) => p[1])) / n];
};
const SITIOS = Object.fromEntries(Object.keys(luz).map((pais) => [pais, sitio(pais)]));
const distancia = (a: string, b: string): number => entreDos(SITIOS[a]!, SITIOS[b]!);
function entreDos([lon1, lat1]: [number, number], [lon2, lat2]: [number, number]): number {
  const r = Math.PI / 180;
  const h =
    Math.sin(((lat2 - lat1) * r) / 2) ** 2 +
    Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return 2 * RADIO_TIERRA_KM * Math.asin(Math.sqrt(h));
}
const sobra = (trio: Trio): number => trio[1] - trio[0];
const venden = Object.keys(petroleo).filter((p) => sobra(petroleo[p]!) > 150);
/** Las partes (de 0 a 1) que compra a cada uno, de más a menos. */
const partes = (suyas: Record<string, number>, total: number): Record<string, number> =>
  Object.fromEntries(
    Object.entries(suyas)
      .map(([pais, n]): [string, number] => [pais, cifras(n / total, 2)])
      .filter(([pais, n]) => n >= 0.01 && luz[pais])
      .sort((a, b) => b[1] - a[1]),
  );
function crudoDe(pais: string): Record<string, number> {
  if (!(sobra(petroleo[pais]!) < 0)) return {};
  if (manual.crudo[pais]) return partes(manual.crudo[pais], 100);
  const pesos = venden
    .filter((v) => v !== pais)
    .map((v): [string, number] => [
      v,
      sobra(petroleo[v]!) ** 0.8 / (distancia(pais, v) + CERCA) ** 1.6,
    ])
    .sort((a, b) => b[1] - a[1])
    .slice(0, VENDEDORES);
  // (Una décima parte, en el mercado.)
  return partes(Object.fromEntries(pesos), suma(pesos.map(([, n]) => n)) / 0.9);
}

/** Lo más lejos que llega un gasoducto nuevo (km), y a cuántos países. */
const GASODUCTO = 2600;
const vendenGas = Object.keys(gas).filter((p) => sobra(gas[p]!) > 60);
const ciudades = (pais: string): [number, [number, number]][] => {
  const suyas = regiones[pais] ?? [];
  return suyas.length > 1
    ? suyas.flatMap((r, k): [number, [number, number]][] => {
        const p = nudos[`${pais}-${r[0]}`];
        return p ? [[k, p]] : [];
      })
    : [[0, SITIOS[pais]!]];
};
/** (Por una región con muy poca gente, solo si queda mucho más cerca.) */
const aparte = (pais: string, k: number): number => {
  const gente = (regiones[pais] ?? []).map((r) => Number(r[2]));
  return gente.length > 1 && gente[k]! < 0.01 * suma(gente) ? 500 : 0;
};
function gasoductosDe(pais: string): Record<string, [number, number]> {
  const mias = ciudades(pais);
  return Object.fromEntries(
    vendenGas
      .filter((v) => v !== pais)
      .map((v): [string, [number, number]] => {
        const [k, km] = mias
          .flatMap(([k, p]) => ciudades(v).map(([, q]) => [k, entreDos(p, q)] as const))
          .reduce((a, b) => (b[1] + aparte(pais, b[0]) < a[1] + aparte(pais, a[0]) ? b : a));
        return [v, [k, Math.max(100, Math.round(km))]];
      })
      .filter(([v, [, km]]) => km <= GASODUCTO || manual.tubo[pais]?.[v])
      .sort((a, b) => a[1][1] - b[1][1])
      .slice(0, 6),
  );
}

interface Salida {
  p: Trio;
  g: Trio;
  /** De quién viene el petróleo y el gas (por tubo y en barco), en partes de lo que compra. */
  c?: Record<string, number>;
  t?: Record<string, number>;
  b?: Record<string, number>;
  /** Lo que se puede descargar de los barcos en cada región (TWh al año). */
  r?: number[];
  /** Lo que se puede vender en barcos (TWh al año). */
  l?: number;
  /** Los países que venden gas a los que puede llegar un gasoducto nuevo: la región por la que entra y los km. */
  x?: Record<string, [region: number, km: number]>;
  d: [number, number];
}
const OCDE = new Set(
  'AUS AUT BEL CAN CHE CHL CZE DEU DNK ESP EST FIN FRA GBR GRC HUN IRL ISL ISR ITA JPN KOR LUX NLD NZL NOR POL PRT SVK SVN SWE TUR USA'.split(
    ' ',
  ),
);
const salida: Record<string, Salida> = {};
for (const pais of Object.keys(luz)) {
  const falta = -sobra(gas[pais]!);
  const [tubo, barco] = [manual.tubo[pais] ?? {}, manual.barco[pais] ?? {}];
  const compra = BCM * suma([...Object.values(tubo), ...Object.values(barco)]);
  const total = Math.max(falta, compra) / BCM;
  const [t, b] = falta > 0.5 ? [partes(tubo, total), partes(barco, total)] : [{}, {}];
  const c = crudoDe(pais);
  const plantas = manual.gnl[pais];
  const suyas = regiones[pais] ?? [];
  const r = suyas.length > 1 ? suyas.map(() => 0) : [0];
  for (const [lon, lat, bcm] of plantas ?? []) {
    const id = suyas.length > 1 ? localizador.regionDe(pais, lon, lat, 120) : null;
    const k = id ? suyas.findIndex((x) => `${pais}-${x[0]}` === id) : 0;
    if (k < 0 || (suyas.length > 1 && !id)) throw new Error(`${pais}: ${lon}, ${lat} sin región`);
    r[k] = cifras(r[k]! + BCM * bcm);
  }
  salida[pais] = {
    p: petroleo[pais]!.map((n) => cifras(n)) as Trio,
    g: gas[pais]!.map((n) => cifras(n)) as Trio,
    ...(Object.keys(c).length > 0 ? { c } : {}),
    ...(Object.keys(t).length > 0 ? { t } : {}),
    ...(Object.keys(b).length > 0 ? { b } : {}),
    ...(plantas ? { r } : {}),
    ...(manual.licua[pais] ? { l: BCM * manual.licua[pais] } : {}),
    ...(falta > 0.5 && Object.keys(gasoductosDe(pais)).length > 0 ? { x: gasoductosDe(pais) } : {}),
    d: manual.dias[pais] ?? manual.dias[OCDE.has(pais) ? '$ocde' : '$otros']!,
  };
}
const COMENTARIO =
  'El petróleo y el gas de 2010 (scripts/datos/41-combustibles.ts), en TWh. «p» y «g»: lo que se gasta y se saca al año de cada uno, y las reservas. «c»: a quién se compra el petróleo; «t», el gas por gasoducto; «b», el gas en barcos (partes de lo que se compra; lo que falta, en el mercado). «r»: lo que se puede descargar de los barcos al año en cada región, en el orden de regiones-iniciales.json. «l»: lo que se puede vender en barcos. «x»: los países que venden gas a los que puede llegar un gasoducto nuevo [región por la que entra, km]. «d»: los días de consumo guardados [petróleo, gas].';
escribirTexto(
  'src/sim/config/combustibles-2010.json',
  `{\n  "$comentario": ${JSON.stringify(COMENTARIO)},\n  "paises": {\n${Object.entries(salida)
    .map(([pais, s]) => `    ${JSON.stringify(pais)}: ${JSON.stringify(s)}`)
    .join(',\n')}\n  }\n}\n`,
);
for (const pais of ['ESP', 'DEU', 'MLI', 'SAU', 'RUS', 'AND']) {
  console.log(pais, JSON.stringify(salida[pais]));
}
for (const [nombre, todos] of [
  ['petróleo', petroleo],
  ['gas', gas],
] as const) {
  const l = Object.values(todos);
  const mas = l.map(sobra);
  console.log(
    nombre,
    'gastan',
    Math.round(suma(l.map((x) => x[0]))),
    'sacan',
    Math.round(suma(l.map((x) => x[1]))),
    'compran',
    Math.round(-suma(mas.filter((n) => n < 0))),
    'venden',
    Math.round(suma(mas.filter((n) => n > 0))),
  );
}
const pedido = new Map<string, number>();
for (const [, s] of Object.entries(salida)) {
  const n = Math.max(0, s.g[0] - s.g[1]);
  for (const [v, x] of [...Object.entries(s.t ?? {}), ...Object.entries(s.b ?? {})]) {
    pedido.set(v, (pedido.get(v) ?? 0) + n * x);
  }
}
console.log(
  'Gas pedido y lo que sobra:',
  [...pedido].map(([v, n]) => `${v} ${Math.round(n)}/${Math.round(sobra(gas[v]!))}`).join(' '),
);
