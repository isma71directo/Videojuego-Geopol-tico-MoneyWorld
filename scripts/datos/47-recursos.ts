/**
 * Los recursos naturales de cada país y de cada región para el motor (tarea f50-t1): doce minerales, los bosques, la
 * pesca y la tierra de cultivo. Lo que no se sabe se rellena con un valor creíble (regla 7 de CLAUDE.md).
 *
 * Entradas: public/data/paises-2010.json, public/data/regiones-2010-economia.json, fuentes/datos/bm-bosques.json,
 *           fuentes/datos/clima.json, src/sim/config/red-2010.json, src/sim/config/regiones-iniciales.json y
 *           scripts/datos/manual/recursos.json
 * Salida:   src/sim/config/recursos-2010.json
 * Uso:      node scripts/datos/47-recursos.ts   (después de 46-bosques-pesca.ts)
 */
import { writeFileSync } from 'node:fs';
import { leerJson } from './lib/comun.ts';

type PorPais = Record<string, number>;
const manual = leerJson<{
  produccion: Record<string, PorPais>;
  reservas: Record<string, PorPais>;
  anios: Record<string, number>;
  madera: PorPais;
  regiones: Record<string, Record<string, PorPais>>;
}>('scripts/datos/manual/recursos.json');
const conjunto = leerJson<{
  paises:
    | { id: string; nivelRenta: string; datos: Record<string, number | null> }[]
    | Record<string, { id: string; nivelRenta: string; datos: Record<string, number | null> }>;
}>('public/data/paises-2010.json').paises;
const paises = Array.isArray(conjunto) ? conjunto : Object.values(conjunto);
const economia = leerJson<{
  regiones: Record<
    string,
    { superficie?: number; sectores?: number[]; recursos?: [string, number, string[], string][] }
  >;
}>('public/data/regiones-2010-economia.json').regiones;
const clima = leerJson<{ regiones: Record<string, [number, number, number]> }>(
  'fuentes/datos/clima.json',
).regiones;
const bosques = leerJson<{
  indicadores: Record<string, { valores: Record<string, Record<string, number>> }>;
}>('fuentes/datos/bm-bosques.json').indicadores;
const redes = leerJson<{ paises: Record<string, { p?: number[] }> }>(
  'src/sim/config/red-2010.json',
).paises;
const iniciales = leerJson<{ paises: Record<string, [string, string, number, number, number][]> }>(
  'src/sim/config/regiones-iniciales.json',
).paises;

/** Cada mineral: su nombre en los datos del país y en los de las regiones, y lo que se divide para su unidad. */
const MINERALES: Record<string, { dato: string; region: string; entre: number }> = {
  // (El carbón se guarda en TWh: seis por cada millón de toneladas.)
  carbon: { dato: 'Carbon', region: 'carbon', entre: 6 },
  uranio: { dato: 'Uranio', region: 'uranio', entre: 1 },
  hierro: { dato: 'Hierro', region: 'hierro', entre: 1e6 },
  cobre: { dato: 'Cobre', region: 'cobre', entre: 1e3 },
  bauxita: { dato: 'Bauxita', region: 'bauxita', entre: 1e6 },
  niquel: { dato: 'Niquel', region: 'niquel', entre: 1e3 },
  litio: { dato: 'Litio', region: 'litio', entre: 1 },
  cobalto: { dato: 'Cobalto', region: 'cobalto', entre: 1 },
  tierrasRaras: { dato: 'TierrasRaras', region: 'tierras-raras', entre: 1e3 },
  oro: { dato: 'Oro', region: 'oro', entre: 1 },
  plata: { dato: 'Plata', region: 'plata', entre: 1 },
  fosfatos: { dato: 'Fosfatos', region: 'fosfatos', entre: 1e6 },
};
/** Con qué otro mineral suele estar, si no se sabe en qué regiones está. */
const JUNTO: Record<string, string[]> = {
  plata: ['cobre', 'plomo', 'zinc', 'oro'],
  oro: ['cobre', 'plata'],
  cobalto: ['niquel', 'cobre'],
  uranio: ['fosfatos', 'cobre'],
  cobre: ['zinc', 'plomo', 'oro'],
  bauxita: ['hierro'],
  niquel: ['cobalto', 'hierro'],
  hierro: ['manganeso', 'cobre'],
  fosfatos: ['potasa'],
};
const MAXIMO = 8;

const cifras = (n: number, c = 3): number => (n > 0 ? Number(n.toPrecision(c)) : 0);
/** Un número entre 0 y 1, siempre el mismo para un nombre. */
function fijo(nombre: string): number {
  let h = 2166136261;
  for (const c of nombre) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}
const milesimas = (l: number[]): number[] => {
  const total = l.reduce((n, x) => n + x, 0);
  return l.map((n) => Math.round((1000 * (total > 0 ? n : 1)) / (total > 0 ? total : l.length)));
};
/** El dato de 2010 o el más cercano. */
function dato(cual: string, pais: string): number | null {
  const suyos = Object.entries(bosques[cual]!.valores[pais] ?? {});
  suyos.sort((a, b) => Math.abs(Number(a[0]) - 2010) - Math.abs(Number(b[0]) - 2010));
  return suyos[0]?.[1] ?? null;
}

const mundo = Object.fromEntries(
  Object.entries(MINERALES).map(([que, { dato: d, entre }]) => [
    que,
    manual.produccion[que]
      ? Object.values(manual.produccion[que]).reduce((n, x) => n + x, 0)
      : paises.reduce((n, p) => n + (p.datos[`produccion${d}`] ?? 0), 0) / entre,
  ]),
);

const filas = paises
  .filter(({ id }) => iniciales[id])
  .map(({ id, nivelRenta, datos }) => {
    const zonas = iniciales[id]!.map(([region]) => `${id}-${region}`);
    const km2 = zonas.map((z) => economia[z]?.superficie ?? 1000);
    const pib = iniciales[id]!.map(([, , hab, renta]) => hab * renta);
    const total = iniciales[id]!.reduce((n, [, , hab]) => n + hab, 0);
    const tienen = (region: string, k: number): number =>
      manual.regiones[region]?.[id]?.[zonas[k]!.slice(4)] ??
      (manual.regiones[region]?.[id]
        ? 0
        : (economia[zonas[k]!]?.recursos ?? [])
            .filter(([q]) => q === region)
            .reduce((n, [, cuantos]) => n + cuantos, 0));
    /** Las regiones de un mineral, con la parte de lo que hay en cada una (en milésimas). */
    const reparto = (que: string, region: string, hayQue: boolean): [number, number][] => {
      let pesos = zonas.map((_, k) => tienen(region, k) ** 0.7);
      for (const otro of hayQue ? (JUNTO[que] ?? []) : []) {
        if (pesos.some((n) => n > 0)) break;
        pesos = zonas.map((_, k) => tienen(otro, k) ** 0.7);
      }
      if (hayQue && !pesos.some((n) => n > 0)) {
        // (Ni idea: en las dos regiones grandes con más industria para lo que producen.)
        const mina = zonas.map(
          (z, k) => Math.sqrt(km2[k]!) * (0.1 + (economia[z]?.sectores?.[1] ?? 0.2)),
        );
        const orden = [...mina].sort((a, b) => b - a);
        pesos = mina.map((n) => (n >= orden[Math.min(1, orden.length - 1)]! ? n : 0));
      }
      const mejores = pesos
        .map((n, k): [number, number] => [k, n])
        .filter(([, n]) => n > 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, MAXIMO);
      const partes = milesimas(mejores.map(([, n]) => n));
      return mejores.map(([k], j) => [k, partes[j]!]);
    };

    const m: Record<string, [number, number, [number, number][]]> = {};
    for (const [que, { dato: d, region, entre }] of Object.entries(MINERALES)) {
      const saca = manual.produccion[que]
        ? (manual.produccion[que][id] ?? 0)
        : (datos[`produccion${d}`] ?? 0) / entre;
      const hay =
        manual.reservas[que]?.[id] ?? (datos[`reservas${d}`] ?? 0) / (que === 'carbon' ? 1 : entre);
      const azar = fijo(id + que);
      const aqui = zonas.reduce((n, _, k) => n + tienen(region, k), 0);
      // Lo que falta: unos años de lo que se saca o, si nadie lo saca, algo de lo que se conoce.
      const tipico = manual.anios[que]! * (0.5 + azar);
      const reservas =
        saca > 0
          ? hay > 8 * saca
            ? hay
            : saca * tipico
          : hay > 0
            ? hay
            : Math.min(6, aqui) * mundo[que]! * 0.03 * (0.4 + azar);
      if (!(reservas > 0) || (saca > 0 && saca < 2e-5 * mundo[que]!)) continue;
      const donde = reparto(que, region, true);
      if (donde.length === 0) continue;
      m[que] = [cifras(saca), cifras(reservas), donde];
    }
    const f = Object.fromEntries(
      ['petroleo', 'gas']
        .map((que) => {
          const hay =
            (datos[que === 'gas' ? 'reservasGas' : 'reservasPetroleo'] ?? 0) > 0 ||
            (datos[que === 'gas' ? 'produccionGas' : 'produccionPetroleo'] ?? 0) > 0;
          return [que, hay ? reparto(que, que, true) : []] as const;
        })
        .filter(([, l]) => l.length > 0),
    );

    // Los bosques: donde llueve y vive poca gente.
    const bosque = dato('bosque', id) ?? 0;
    const antes = bosques.bosque!.valores[id]?.['2000'] ?? bosque;
    const cambia = antes > 0 && bosque > 0 ? 100 * ((bosque / antes) ** (1 / 10) - 1) : 0;
    const crecen = zonas.map((z, k) => {
      const lluvia = clima[z]?.[0] ?? 700;
      const densidad = iniciales[id]![k]![2] / Math.max(1, km2[k]!);
      return (km2[k]! * Math.min(1, Math.max(0.02, (lluvia - 250) / 900))) / (1 + densidad / 120);
    });
    const pobre = nivelRenta === 'bajo' ? 0.7 : nivelRenta === 'medio-bajo' ? 0.35 : 0.05;
    const madera =
      manual.madera[id] ?? Math.min(bosque * 2.5e-4, bosque * 6e-5 + (total * pobre) / 1e6);
    // La pesca: en las regiones con puertos o, si no hay mar, en los ríos y lagos.
    const puertos = redes[id]?.p ?? [];
    const conMar = zonas.map((_, k) => Math.sqrt(Math.max(0, puertos[k] ?? 0)));
    const captura = (dato('captura', id) ?? 0) / 1e3;
    const cria = (dato('cria', id) ?? 0) / 1e3;
    return [
      id,
      {
        m,
        ...(Object.keys(f).length > 0 ? { f } : {}),
        b: [cifras(bosque), Math.round(100 * cambia) / 100, cifras(madera), milesimas(crecen)],
        p: [
          cifras(captura),
          cifras(cria),
          Math.round(28 + 30 * fijo(`${id}peces`)),
          milesimas(conMar.some((n) => n > 0) ? conMar : km2),
        ],
        t: [
          cifras((dato('cultivo', id) ?? 0) / 1e6),
          milesimas(zonas.map((z, k) => pib[k]! * (economia[z]?.sectores?.[0] ?? 0.08))),
        ],
      },
    ] as const;
  })
  .sort(([a], [b]) => a.localeCompare(b));

const comentario =
  'Los recursos naturales de cada país en 2010. m, cada mineral: lo que se saca al año, las reservas y las regiones con la parte de cada una en milésimas (en la unidad de config/recursos.json); f, las regiones del petróleo y del gas; b, los bosques: km², lo que cambian al año (%), la madera (millones de m³) y las milésimas de cada región; p, la pesca: miles de toneladas que se capturan y que se crían, los peces que quedan (%) y las milésimas de cada región; t, la tierra de cultivo: millones de hectáreas y las milésimas de cada región. Lo genera scripts/datos/47-recursos.ts.';
writeFileSync(
  'src/sim/config/recursos-2010.json',
  [
    '{',
    `  "$comentario": ${JSON.stringify(comentario)},`,
    '  "paises": {',
    filas.map(([id, fila]) => `    "${id}": ${JSON.stringify(fila)}`).join(',\n'),
    '  }',
    '}',
    '',
  ].join('\n'),
);
console.log(`Recursos de ${filas.length} países.`);
for (const que of Object.keys(MINERALES)) {
  const con = filas.filter(([, x]) => x.m[que]);
  const suma = (k: 0 | 1): number => con.reduce((n, [, x]) => n + (x.m[que]![k] as number), 0);
  const orden = con
    .slice()
    .sort((a, b) => b[1].m[que]![1] - a[1].m[que]![1])
    .slice(0, 5)
    .map(([id]) => id);
  console.log(
    que,
    con.length,
    'países; saca',
    cifras(suma(0)),
    'reservas',
    cifras(suma(1)),
    orden.join(' '),
  );
}
console.log('madera', cifras(filas.reduce((n, [, x]) => n + (x.b[2] as number), 0)));
