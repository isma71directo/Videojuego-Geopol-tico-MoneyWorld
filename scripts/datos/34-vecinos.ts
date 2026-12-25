/**
 * Genera src/sim/config/vecinos.json: con qué países comparte frontera cada uno, según el mapa del juego
 * (dos países son vecinos si comparten una línea). A los que no tienen ninguno por tierra se les ponen
 * los más cercanos por mar. No usa la red.
 *
 * Uso: node scripts/datos/34-vecinos.ts
 */
import { neighbors } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import { escribirTexto, leerJson } from './lib/comun.ts';

type Mapa = Topology<{ paises: GeometryCollection<{ etiqueta: [lon: number, lat: number] }> }>;
/** Los que se ponen a una isla, y lo más lejos que pueden estar (km). */
const POR_MAR = { cuantos: 3, lejos: 1800 };

const { paises } = leerJson<Mapa>('public/data/mapa-2010-detalle.json').objects;
const poblacion = Object.fromEntries(
  Object.values(
    leerJson<{ paises: Record<string, { id: string; datos: { poblacion?: number } }> }>(
      'public/data/paises-2010.json',
    ).paises,
  ).map(({ id, datos }) => [id, datos.poblacion ?? 0]),
);

const lista = paises.geometries.map(({ id, properties }) => ({
  id: String(id),
  donde: (properties as { etiqueta: [number, number] }).etiqueta,
}));
const distancia = ([lon1, lat1]: [number, number], [lon2, lat2]: [number, number]): number => {
  const rad = Math.PI / 180;
  const a =
    Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
};

const vecinos: Record<string, Set<string>> = {};
neighbors(paises.geometries).forEach((suyos, i) => {
  vecinos[lista[i]!.id] = new Set(suyos.map((j) => lista[j]!.id));
});
for (const { id, donde } of lista) {
  if (vecinos[id]!.size > 0) continue;
  const cerca = lista
    .filter((otro) => otro.id !== id && (poblacion[otro.id] ?? 0) > 100_000)
    .map((otro) => ({ id: otro.id, km: distancia(donde, otro.donde) }))
    .sort((a, b) => a.km - b.km)
    .filter(({ km }, i) => i === 0 || km <= POR_MAR.lejos)
    .slice(0, POR_MAR.cuantos);
  for (const otro of cerca) {
    vecinos[id]!.add(otro.id);
    vecinos[otro.id]!.add(id);
  }
}

const datos = {
  $comentario:
    'Con qué países comparte frontera cada uno, según el mapa del juego; las islas, con los más cercanos. Lo genera scripts/datos/34-vecinos.ts.',
  ...Object.fromEntries(
    Object.entries(vecinos)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([id, suyos]) => [id, [...suyos].sort().join(' ')]),
  ),
};
escribirTexto('src/sim/config/vecinos.json', `${JSON.stringify(datos, null, 2)}\n`);
console.log(`Vecinos de ${Object.keys(vecinos).length} países.`);
