/**
 * Las centrales eléctricas con las que empieza la partida (tarea f45-t1): la potencia de cada tipo en cada región,
 * lo que producen, el sol, el viento y los ríos que hay en ella, y en qué se usa la electricidad.
 *
 * Fuentes:
 *  - Global Power Plant Database v1.3 (World Resources Institute, CC BY 4.0): dónde están las centrales. Se guardan
 *    juntas las del mismo tipo que están a menos de unos kilómetros, sin las que se abrieron después de 2010.
 *  - Our World in Data (public/data/paises-2010.json): la electricidad producida en 2010 con cada tipo.
 *  - scripts/datos/manual/energia.json: la potencia de 2010 de los países mayores y las centrales nucleares cerradas.
 *
 * Salida: src/sim/config/energia-2010.json (el motor) y public/data/centrales-2010.json (las mayores, para el mapa)
 * Uso:    node scripts/datos/39-energia.ts   (después de 35-regiones-motor.ts)
 */
import { existsSync } from 'node:fs';
import type { Topology } from 'topojson-specification';
import {
  descargarTexto,
  escribirJsonCompacto,
  escribirTexto,
  leerCsv,
  leerJson,
  numero,
  ruta,
} from './lib/comun.ts';
import { crearLocalizadorRegiones } from './lib/localizar.ts';
import { hoy } from './lib/paises.ts';

const CENTRALES = 'fuentes/datos/centrales.json';
const URL_CENTRALES =
  'https://raw.githubusercontent.com/wri/global-power-plant-database/master/output_database/global_power_plant_database.csv';

const TIPOS = [
  'carbon',
  'gas',
  'petroleo',
  'nuclear',
  'hidraulica',
  'eolica',
  'solar',
  'biomasa',
] as const;
type Tipo = (typeof TIPOS)[number];
const LETRA: Record<Tipo, string> = {
  carbon: 'C',
  gas: 'G',
  petroleo: 'P',
  nuclear: 'N',
  hidraulica: 'H',
  eolica: 'W',
  solar: 'S',
  biomasa: 'B',
};
const DE_LA_BASE: Record<string, Tipo | undefined> = {
  Coal: 'carbon',
  Gas: 'gas',
  Cogeneration: 'gas',
  Oil: 'petroleo',
  Petcoke: 'petroleo',
  Nuclear: 'nuclear',
  Hydro: 'hidraulica',
  Wind: 'eolica',
  Solar: 'solar',
  Biomass: 'biomasa',
  Waste: 'biomasa',
  Geothermal: 'biomasa',
  'Wave and Tidal': 'biomasa',
};
/** La parte del año que trabaja cada tipo, si no se sabe la potencia. */
const CARGA: Record<Tipo, number> = {
  carbon: 0.58,
  gas: 0.42,
  petroleo: 0.3,
  nuclear: 0.8,
  hidraulica: 0.38,
  eolica: 0.23,
  solar: 0.13,
  biomasa: 0.55,
};
const LIMITES: Record<Tipo, [number, number]> = {
  carbon: [0.25, 0.82],
  gas: [0.15, 0.82],
  petroleo: [0.05, 0.78],
  nuclear: [0.5, 0.92],
  hidraulica: [0.14, 0.65],
  eolica: [0.14, 0.4],
  solar: [0.07, 0.24],
  biomasa: [0.3, 0.85],
};

type Fila = [tipo: number, lon: number, lat: number, mw: number, nombre?: string];
interface Fuente {
  fuente: string;
  url: string;
  descargado: string;
  licencia: string;
  paises: Record<string, Fila[]>;
}
interface Manual {
  soloEstas: string[];
  nuclear: Record<string, [number, number, number][]>;
  gw: Record<string, Partial<Record<Tipo, number>>>;
  hidro: Record<string, number>;
  estado: Record<string, number>;
  estadoPorRenta: Record<string, number>;
  usos: Record<string, number[]>;
}
const manual = leerJson<Manual>('scripts/datos/manual/energia.json');

if (!existsSync(ruta(CENTRALES))) {
  const filas = leerCsv(await descargarTexto(URL_CENTRALES));
  const juntas = new Map<string, Map<string, { fila: Fila; mayor: number }>>();
  for (const f of filas) {
    const tipo = DE_LA_BASE[f.primary_fuel ?? ''];
    const anio = numero(f.commissioning_year);
    const mw = numero(f.capacity_mw) ?? 0;
    const lon = numero(f.longitude);
    const lat = numero(f.latitude);
    if (!tipo || lon === null || lat === null || mw < 1 || (anio !== null && anio >= 2011))
      continue;
    const pais = f.country!;
    if (!juntas.has(pais)) juntas.set(pais, new Map());
    const suyas = juntas.get(pais)!;
    // (Las pequeñas, juntas por cuadros mayores: solo cuenta en qué región están.)
    const cuadro = mw >= 100 ? 20 : 4;
    const clave = `${tipo} ${Math.round(lon * cuadro)} ${Math.round(lat * cuadro)} ${cuadro}`;
    const ya = suyas.get(clave);
    if (ya) {
      ya.fila[3] += mw;
      if (mw > ya.mayor) {
        ya.mayor = mw;
        [ya.fila[1], ya.fila[2], ya.fila[4]] = [lon, lat, f.name];
      }
    } else suyas.set(clave, { fila: [TIPOS.indexOf(tipo), lon, lat, mw, f.name], mayor: mw });
  }
  const paises = Object.fromEntries(
    [...juntas]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([pais, suyas]) => [
        pais,
        [...suyas.values()].map(({ fila: [tipo, lon, lat, mw, nombre] }): Fila => {
          const corta: [number, number, number, number] = [
            tipo,
            Math.round(lon * 100) / 100,
            Math.round(lat * 100) / 100,
            Math.round(mw),
          ];
          return mw >= 300 && nombre ? [...corta, nombre] : corta;
        }),
      ]),
  );
  const salida: Fuente = {
    fuente: 'Global Power Plant Database v1.3 (World Resources Institute)',
    url: URL_CENTRALES,
    descargado: hoy(),
    licencia: 'CC BY 4.0',
    paises,
  };
  escribirJsonCompacto(CENTRALES, salida, 2);
}
const { paises: centrales } = leerJson<Fuente>(CENTRALES);

interface Propiedades {
  id: string;
  pais: string;
  etiqueta: [number, number];
}
const topo = leerJson<Topology>('public/data/regiones-2010.json');
const geometrias = (
  topo.objects.regiones as unknown as { geometries: { arcs?: unknown; properties: Propiedades }[] }
).geometries;
const localizador = crearLocalizadorRegiones(topo);
const economia = leerJson<{ regiones: Record<string, { superficie: number | null }> }>(
  'public/data/regiones-2010-economia.json',
).regiones;
const iniciales = leerJson<{ paises: Record<string, [string, string, number, number, number][]> }>(
  'src/sim/config/regiones-iniciales.json',
).paises;
const paises = leerJson<{
  paises: Record<string, { datos: Record<string, number | null>; nivelRenta?: string }>;
}>('public/data/paises-2010.json').paises;

// (Tienen costa las regiones con un borde que no comparten con nadie.)
const deArco = new Map<number, Set<string>>();
const recorrer = (arcos: unknown, id: string): void => {
  if (typeof arcos === 'number') {
    const n = arcos < 0 ? ~arcos : arcos;
    if (!deArco.has(n)) deArco.set(n, new Set());
    deArco.get(n)!.add(id);
  } else if (Array.isArray(arcos)) for (const a of arcos) recorrer(a, id);
};
for (const { arcs, properties } of geometrias) recorrer(arcs, properties.id);
const costa = new Set([...deArco.values()].filter((s) => s.size === 1).flatMap((s) => [...s]));
const etiqueta = new Map(geometrias.map((g) => [g.properties.id, g.properties.etiqueta]));

const entre = (n: number, a: number, b: number): number => Math.min(b, Math.max(a, n));
const suma = (l: readonly number[]): number => l.reduce((t, n) => t + n, 0);
const propio = (id: string): number => {
  let h = 2166136261;
  for (const letra of id) h = Math.imul(h ^ letra.charCodeAt(0), 16777619);
  return ((h >>> 0) % 1000) / 1000;
};
/** Reparte un total según unos pesos, en megavatios enteros. */
const repartir = (total: number, pesos: readonly number[]): number[] => {
  const todos = suma(pesos);
  const f = total < 20 ? 100 : total < 300 ? 10 : 1;
  return pesos.map((p) => (todos > 0 ? Math.round((f * total * p) / todos) / f : 0));
};
const dos = (n: number): number => Math.round(n * 100) / 100;
const cifras = (n: number): number =>
  n >= 10 ? Math.round(10 * n) / 10 : Math.round(1000 * n) / 1000;

interface Energia2010 {
  /** Megavatios de cada tipo por regiones. */
  [letra: string]: number[] | number;
}
const salida: Record<string, Energia2010> = {};
const mapa: [string, number, number, number, number, string][] = [];
const resumen: string[] = [];
const todos = [
  ...new Set([...geometrias.map((g) => g.properties.pais), ...Object.keys(paises)]),
].sort();
for (const pais of todos) {
  const { datos, nivelRenta = 'medio-bajo' } = paises[pais] ?? {};
  if (!datos) continue;
  const zonas = iniciales[pais]?.map(([id]) => `${pais}-${id}`) ?? [''];
  const gente = iniciales[pais]?.map((f) => f[2]) ?? [1];
  const area = zonas.map((id) => Math.max(1, economia[id]?.superficie ?? 1000));
  const punto = (k: number): [number, number] =>
    etiqueta.get(zonas[k]!) ??
    geometrias.find((g) => g.properties.pais === pais)?.properties.etiqueta ?? [0, 0];
  const produce: Record<Tipo, number> = {
    carbon: datos.elecCarbon ?? 0,
    gas: datos.elecGas ?? 0,
    petroleo: datos.elecPetroleo ?? 0,
    nuclear: datos.elecNuclear ?? 0,
    hidraulica: datos.elecHidraulica ?? 0,
    eolica: datos.elecEolica ?? 0,
    solar: datos.elecSolar ?? 0,
    biomasa: (datos.elecBiomasa ?? 0) + (datos.elecOtrasRenovables ?? 0),
  };
  const total = Math.max(0.005, datos.generacionElectrica ?? 0);
  const conTipo = suma(Object.values(produce));
  // (Lo que no se sabe con qué se produce, con petróleo.)
  if (conTipo < 0.98 * total) produce.petroleo += total - conTipo;

  // Las centrales de cada región.
  const conocidas: Fila[] = (centrales[pais] ?? []).filter(
    ([t]) => TIPOS[t] !== 'nuclear' || !manual.soloEstas.includes(pais),
  );
  const extra = (manual.nuclear[pais] ?? []).map(([lon, lat, mw]): Fila => [3, lon, lat, mw]);
  const deRegion = TIPOS.map(() => zonas.map(() => 0));
  for (const [t, lon, lat, mw, nombre] of [...conocidas, ...extra]) {
    if (mw >= 700 && produce[TIPOS[t]!] > 0) mapa.push([pais, t, lon, lat, mw, nombre ?? '']);
    const region = zonas.length > 1 ? localizador.regionDe(pais, lon, lat, 60, true) : zonas[0]!;
    const k = region === null ? -1 : zonas.indexOf(region);
    if (k >= 0) deRegion[t]![k]! += mw;
  }
  const e: Energia2010 = {};
  const viento = zonas.map((id, k) => {
    const lat = Math.abs(punto(k)[1]);
    const mar = costa.has(id) || id === '';
    return dos(
      entre(
        0.17 +
          (mar ? 0.05 : 0) +
          entre((lat - 25) / 250, 0, 0.12) +
          0.05 * (propio(`${id}v`) - 0.4),
        0.14,
        0.36,
      ),
    );
  });
  const sol = zonas.map((id, k) => {
    const lat = Math.abs(punto(k)[1]);
    const seco = lat < 12 ? 0.165 : lat < 35 ? 0.2 : 0.2 - 0.0046 * (lat - 35);
    return Math.round(1000 * entre(seco + 0.012 * (propio(`${id}s`) - 0.5), 0.08, 0.215)) / 1000;
  });
  const cargas: number[] = [];
  const potencias: number[] = [];
  TIPOS.forEach((tipo, t) => {
    const twh = produce[tipo];
    if (twh < 0.0004 || (twh < 0.0005 * total && twh < 0.3)) {
      cargas.push(0);
      potencias.push(0);
      return;
    }
    const base = suma(deRegion[t]!) / 1000;
    const [min, max] = LIMITES[tipo];
    const sabida = manual.gw[pais]?.[tipo];
    const deLaBase = base > 0 ? twh / 8.76 / base : 0;
    const carga = sabida
      ? entre(twh / 8.76 / sabida, 0.02, 0.95)
      : deLaBase >= min && deLaBase <= max
        ? deLaBase
        : CARGA[tipo];
    const mw = (1000 * twh) / 8.76 / carga;
    cargas.push(Math.round(1000 * carga) / 1000);
    potencias.push(mw);
    let pesos = deRegion[t]!;
    if (!(suma(pesos) > 0)) {
      // (Sin centrales conocidas: donde hay más gente, más viento, más sol o más tierra.)
      pesos = zonas.map((id, k) =>
        tipo === 'eolica'
          ? area[k]! * viento[k]! ** 3
          : tipo === 'solar'
            ? area[k]! ** 0.5 * sol[k]! ** 2
            : tipo === 'hidraulica'
              ? area[k]! * (0.2 + propio(`${id}h`))
              : gente[k]! ** 1.1 * (0.4 + propio(`${id}${tipo}`)),
      );
      // (Unas pocas, no una en cada región.)
      const cuantas = Math.max(1, Math.ceil(mw / (tipo === 'nuclear' ? 1500 : 250)));
      const corte = [...pesos].sort((a, b) => b - a)[Math.min(cuantas, pesos.length) - 1]!;
      pesos = pesos.map((p) => (p >= corte ? p : 0));
    }
    e[LETRA[tipo]] = repartir(mw, pesos);
  });
  // Los ríos que quedan: donde ya hay presas y, si queda mucho, también por la superficie.
  const hay = (e.H as number[] | undefined) ?? zonas.map(() => 0);
  const queda = 1000 * (manual.hidro[pais] ?? (0.25 * suma(hay)) / 1000);
  if (queda >= 1) {
    const tierra = suma(area);
    const mio = suma(hay) || 1;
    e.u = repartir(
      queda,
      zonas.map(
        (id, k) => (0.6 * hay[k]!) / mio + ((0.4 * area[k]!) / tierra) * (0.3 + propio(`${id}u`)),
      ),
    );
  }
  e.w = viento;
  e.s = sol;
  e.f = cargas;
  e.d = cifras(datos.demandaElectrica ?? total);
  e.i = cifras(
    (datos.demandaElectrica ?? total) -
      suma(TIPOS.map((tipo, t) => (cargas[t]! > 0 ? produce[tipo] : 0))),
  );
  e.g = TIPOS.map((tipo, t) => (cargas[t]! > 0 ? cifras(produce[tipo]) : 0));
  e.x = Math.round(100 * (manual.estado[pais] ?? manual.estadoPorRenta[nivelRenta] ?? 0.6)) / 100;
  // En qué se usa.
  const pesan =
    manual.usos[pais] ??
    ((): number[] => {
      const manufactura = datos.vabManufactura ?? 10;
      const mineria = datos.vabMineriaEnergia ?? 3;
      const campo = datos.vabAgricultura ?? 5;
      const servicios = 100 - manufactura - mineria - campo - (datos.vabConstruccion ?? 6);
      const pocaRenta = nivelRenta === 'bajo' || nivelRenta === 'medio-bajo';
      const pesos = [
        2 * manufactura + 1.1 * mineria,
        (pocaRenta ? 0.28 : 0.42) * servicios,
        pocaRenta ? 34 : 29,
        1.2,
        0.45 * campo,
      ];
      const t = suma(pesos);
      return pesos.map((p) => Math.round((1000 * p) / t) / 10);
    })();
  e.q = pesan;
  salida[pais] = e;
  if (['ESP', 'FRA', 'POL', 'DEU', 'CHN', 'USA', 'NGA', 'MCO', 'ISL'].includes(pais)) {
    resumen.push(
      `${pais} ${cifras(total)} TWh: ${TIPOS.map((tipo, t) => `${tipo} ${(potencias[t]! / 1000).toFixed(1)} GW ×${cargas[t]}`).join(', ')}; usos ${pesan.join('/')}`,
    );
  }
}
const texto = Object.entries(salida)
  .map(([pais, e]) => `    ${JSON.stringify(pais)}: ${JSON.stringify(e)}`)
  .join(',\n');
const COMENTARIO =
  'Las centrales de 2010 (scripts/datos/39-energia.ts). Por regiones, los megavatios de cada tipo (C carbón, G gas, P petróleo, N nuclear, H hidráulica, W eólica, S solar, B biomasa y otras), los ríos que quedan (u, MW) y la parte del año que da de sí el viento (w) y el sol (s). Del país: la parte del año que trabaja cada tipo (f) y lo que produce (g, TWh), la demanda (d, TWh), lo que compra fuera (i; negativo, vende), la parte de empresas públicas (x) y en qué se usa (q: industria, servicios, hogares, transporte y campo, %).';
escribirTexto(
  'src/sim/config/energia-2010.json',
  `{\n  "$comentario": ${JSON.stringify(COMENTARIO)},\n  "paises": {\n${texto}\n  }\n}\n`,
);
mapa.sort((a, b) => b[4] - a[4]);
escribirTexto(
  'public/data/centrales-2010.json',
  `{\n  "$comentario": "Las mayores centrales de 2010 para el mapa: país, tipo (orden de src/sim/energia-2010.ts), longitud, latitud, megavatios y nombre.",\n  "centrales": [\n${mapa.map((f) => `    ${JSON.stringify(f)}`).join(',\n')}\n  ]\n}\n`,
);
console.log(resumen.join('\n'));
console.log(`${Object.keys(salida).length} países; ${mapa.length} centrales en el mapa.`);
