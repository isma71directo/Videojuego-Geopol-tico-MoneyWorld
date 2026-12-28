/**
 * La lluvia y la temperatura de cada región, y el agua que hay y se gasta en cada país (tarea f49-t2).
 *
 * Fuentes:
 *  - NASA POWER, climatología de 2001 a 2020 en una cuadrícula de medio grado (https://power.larc.nasa.gov):
 *    lluvia (PRECTOTCORR) y temperatura a dos metros (T2M).
 *  - Banco Mundial, World Development Indicators: agua renovable del país y agua que se saca al año, y para qué.
 *
 * Salida: fuentes/datos/clima.json y fuentes/datos/bm-agua.json
 * Uso:    node scripts/datos/43-clima.ts   (después de 14-regiones.ts; tarda unos minutos)
 */
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import { descargarIndicadorBM, URL_BASE_BM } from './lib/banco-mundial.ts';
import { descargarJson, escribirJsonCompacto, leerJson } from './lib/comun.ts';
import { comoMultiPoligono, type Anillo, type MultiPoligono } from './lib/geometria.ts';
import { codigosBM, hoy, leerPaises } from './lib/paises.ts';

const LADO = 10;
const A_LA_VEZ = 4;
const API = 'https://power.larc.nasa.gov/api/temporal/climatology/regional';
type Punto = [x: number, y: number, lluvia: number, seca: number, temperatura: number];

// ── Las regiones ──
type Propiedades = { id: string; pais: string; etiqueta: [number, number] };
const mapa = leerJson<Topology<{ regiones: GeometryCollection<Propiedades> }>>(
  'public/data/regiones-2010.json',
);
const regiones = feature(mapa, mapa.objects.regiones).features.map((f) => {
  const formas: MultiPoligono = comoMultiPoligono(f.geometry as never);
  const xs = formas.flatMap((p) => p[0]!.map(([x]) => x));
  const ys = formas.flatMap((p) => p[0]!.map(([, y]) => y));
  return {
    id: f.properties.id,
    etiqueta: f.properties.etiqueta,
    formas,
    caja: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as const,
  };
});
const dentro = (anillo: Anillo, x: number, y: number): boolean => {
  let si = false;
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const [xi, yi] = anillo[i]!;
    const [xj, yj] = anillo[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) si = !si;
  }
  return si;
};

// ── La cuadrícula: solo los cuadros en los que hay alguna región ──
const cuadros: [number, number][] = [];
for (let x = -180; x < 180; x += LADO) {
  for (let y = -60; y < 80; y += LADO) {
    const hay = regiones.some(
      ({ caja: [a, b, c, d] }) => a < x + LADO && c > x && b < y + LADO && d > y,
    );
    if (hay) cuadros.push([x, y]);
  }
}
interface Respuesta {
  features: {
    geometry: { coordinates: [number, number] };
    properties: { parameter: Record<string, Record<string, number>> };
  }[];
}
const pedir = async (que: string, [x, y]: [number, number]): Promise<Respuesta['features']> =>
  (
    await descargarJson<Respuesta>(
      `${API}?parameters=${que}&community=AG&longitude-min=${x}&longitude-max=${x + LADO}` +
        `&latitude-min=${y}&latitude-max=${y + LADO}&format=JSON`,
    )
  ).features;

const puntos = new Map<string, Punto>();
let hechos = 0;
async function trabajar(cola: [number, number][]): Promise<void> {
  for (let c = cola.pop(); c; c = cola.pop()) {
    const [lluvias, calor] = [await pedir('PRECTOTCORR', c), await pedir('T2M', c)];
    const grados = new Map(
      calor.map((f) => [
        f.geometry.coordinates.slice(0, 2).join(),
        f.properties.parameter['T2M']!['ANN']!,
      ]),
    );
    for (const f of lluvias) {
      const [x, y] = f.geometry.coordinates;
      const { ANN, ...meses } = f.properties.parameter['PRECTOTCORR']!;
      const orden = Object.values(meses).sort((a, b) => a - b);
      // (Los milímetros al año y la parte que cae en los tres meses más secos.)
      const seca = (orden[0]! + orden[1]! + orden[2]!) / Math.max(0.01, 12 * ANN!);
      puntos.set(`${x},${y}`, [x, y, 365.25 * ANN!, seca, grados.get(`${x},${y}`) ?? 15]);
    }
    if (++hechos % 40 === 0) console.log(`${hechos} de ${cuadros.length} cuadros`);
  }
}
const cola = [...cuadros];
await Promise.all(Array.from({ length: A_LA_VEZ }, () => trabajar(cola)));

// ── La media de cada región ──
const lista = [...puntos.values()];
const de = regiones.map(({ id, formas, caja: [a, b, c, d], etiqueta }) => {
  let suyos = lista.filter(
    ([x, y]) =>
      x >= a &&
      x <= c &&
      y >= b &&
      y <= d &&
      formas.some((p) => dentro(p[0]!, x, y) && !p.slice(1).some((h) => dentro(h, x, y))),
  );
  if (suyos.length === 0) {
    // (Las regiones pequeñas: el punto más cercano.)
    const [ex, ey] = etiqueta;
    const lejos = ([x, y]: Punto): number => (x - ex) ** 2 + (y - ey) ** 2;
    suyos = [lista.reduce((m, p) => (lejos(p) < lejos(m) ? p : m))];
  }
  const media = (k: 2 | 3 | 4): number => suyos.reduce((n, p) => n + p[k], 0) / suyos.length;
  return [
    id,
    [Math.round(media(2)), Number(media(3).toFixed(3)), Number(media(4).toFixed(1))],
  ] as const;
});
escribirJsonCompacto(
  'fuentes/datos/clima.json',
  {
    fuente: 'NASA POWER, climatología 2001-2020 (PRECTOTCORR y T2M)',
    url: 'https://power.larc.nasa.gov',
    licencia: 'Datos abiertos de la NASA (dominio público)',
    descargado: hoy(),
    campos: 'lluvia (mm al año), parte que cae en los tres meses más secos, temperatura media (°C)',
    regiones: Object.fromEntries(de.sort(([a], [b]) => a.localeCompare(b))),
  },
  2,
);

// ── El agua de cada país ──
const codigos = codigosBM(leerPaises());
const ANIOS: [number, number] = [2005, 2015];
const INDICADORES = {
  renovable: ['ER.H2O.INTR.K3', 'Agua dulce renovable interna', 'km³ al año'],
  gasta: ['ER.H2O.FWTL.K3', 'Agua dulce que se saca', 'km³ al año'],
  campo: ['ER.H2O.FWAG.ZS', 'Agua para la agricultura', '% de la que se saca'],
  hogares: ['ER.H2O.FWDM.ZS', 'Agua para los hogares', '% de la que se saca'],
  industria: ['ER.H2O.FWIN.ZS', 'Agua para la industria', '% de la que se saca'],
  estres: ['ER.H2O.FWST.ZS', 'Agua que se saca frente a la disponible', '%'],
} as const;
escribirJsonCompacto(
  'fuentes/datos/bm-agua.json',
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
console.log(`Clima de ${de.length} regiones, con ${lista.length} puntos.`);
