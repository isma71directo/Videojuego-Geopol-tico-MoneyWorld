/**
 * El comercio entre cada par de países en 2010 (tarea f56-t1). Las mercancías son las de CEPII (BACI, dentro de su base
 * Gravity); los servicios y lo que falta se reparten por el tamaño y la distancia de cada país (regla 7 de CLAUDE.md).
 * Al final se ajusta para que lo que vende y lo que compra cada uno cuadre con su comercio de 2010.
 *
 * Entradas: la base de CEPII (se descarga: 200 MB; o en CEPII_ZIP), public/data/paises-2010.json,
 *           public/data/mapa-2010-mundo.json y src/sim/config/vecinos.json
 * Salidas:  fuentes/datos/cepii-comercio.json y src/sim/config/comercio-2010.json
 * Uso:      node scripts/datos/50-comercio.ts [--descargar]
 * Requiere: la orden «unzip» del sistema (solo al descargar).
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import type { GeometryCollection, Topology } from 'topojson-specification';
import { descargar, escribirJsonCompacto, leerJson, ruta } from './lib/comun.ts';
import { hoy } from './lib/paises.ts';

const URL_CEPII = 'https://www.cepii.fr/DATA_DOWNLOAD/gravity/data/Gravity_csv_V202211.zip';
const CSV = 'Gravity_V202211.csv';
const FUENTE = 'fuentes/datos/cepii-comercio.json';
/** Cuántos socios se guardan de cada país, al vender y al comprar, y desde qué parte del total. */
const CLIENTES = 40;
const PROVEEDORES = 12;
const MINIMO = { clientes: 0.0025, proveedores: 0.006 };
/** Cuánto pesa lo que se reparte por tamaño y distancia (los servicios). */
const SERVICIOS = 0.2;

type Tabla = Record<string, Record<string, number>>;
interface Fuente {
  /** Mercancías vendidas (millones de dólares). */
  mercancias: Tabla;
  /** Los que hablan el mismo idioma. */
  idioma: Record<string, string[]>;
}
const { paises } = leerJson<{
  paises: Record<
    string,
    { datos: { pib?: number; exportacionesPib?: number; importacionesPib?: number } }
  >;
}>('public/data/paises-2010.json');
const IDS = Object.keys(paises);

async function traer(): Promise<Fuente> {
  const temporal = mkdtempSync(join(tmpdir(), 'comercio-'));
  try {
    let zip = process.env.CEPII_ZIP;
    if (!zip) {
      zip = join(temporal, 'gravity.zip');
      writeFileSync(zip, Buffer.from(await (await descargar(URL_CEPII)).arrayBuffer()));
    }
    const { stdout } = spawn('unzip', ['-p', zip, CSV]);
    const mercancias: Tabla = {};
    const idioma: Record<string, string[]> = {};
    let campos: string[] = [];
    for await (const linea of createInterface({ input: stdout })) {
      if (!campos.length) campos = linea.replaceAll('"', '').split(',');
      if (!linea.startsWith('2010,')) continue;
      const v = linea.replaceAll('"', '').split(',');
      const dato = (campo: string): string => v[campos.indexOf(campo)] ?? '';
      const [de, a] = [dato('iso3_o'), dato('iso3_d')];
      if (de === a || !paises[de] || !paises[a]) continue;
      const vale = Number(dato('tradeflow_baci')) / 1000;
      if (vale > 0.05) {
        const suyo = (mercancias[de] ??= {});
        suyo[a] = (suyo[a] ?? 0) + vale;
      }
      if (dato('comlang_off') === '1') (idioma[de] ??= []).push(a);
    }
    for (const suyo of Object.values(mercancias)) {
      for (const a of Object.keys(suyo)) suyo[a] = Number(suyo[a]!.toPrecision(4));
    }
    return { mercancias, idioma };
  } finally {
    rmSync(temporal, { recursive: true, force: true });
  }
}
if (process.argv.includes('--descargar') || !existsSync(ruta(FUENTE))) {
  escribirJsonCompacto(
    FUENTE,
    {
      fuente: 'CEPII, base Gravity (comercio de mercancías: BACI)',
      url: 'https://www.cepii.fr/CEPII/en/bdd_modele/bdd_modele_item.asp?id=8',
      licencia: 'Etalab 2.0',
      descargado: hoy(),
      ...(await traer()),
    },
    2,
  );
}
const { mercancias, idioma } = leerJson<Fuente>(FUENTE);

// ── Dónde está cada uno, y lo que comerciarían por su tamaño y su distancia ──
type Mapa = Topology<{ paises: GeometryCollection<{ etiqueta: [lon: number, lat: number] }> }>;
const sitio = Object.fromEntries(
  leerJson<Mapa>('public/data/mapa-2010-mundo.json').objects.paises.geometries.map(
    ({ id, properties }) => [
      String(id),
      (properties as { etiqueta: [number, number] }).etiqueta.map(Math.round) as [number, number],
    ],
  ),
);
const vecinos = leerJson<Record<string, string[]>>('src/sim/config/vecinos.json');
const pib = (id: string): number => Math.max(3e7, paises[id]!.datos.pib ?? 0);
function kilometros(a: string, b: string): number {
  const [p, q] = [sitio[a], sitio[b]];
  if (!p || !q) return 6000;
  const rad = Math.PI / 180;
  const h =
    Math.sin(((q[1] - p[1]) * rad) / 2) ** 2 +
    Math.cos(p[1] * rad) * Math.cos(q[1] * rad) * Math.sin(((q[0] - p[0]) * rad) / 2) ** 2;
  return Math.max(250, 12742 * Math.asin(Math.sqrt(h)));
}
const porTamano = (de: string, a: string): number =>
  (pib(a) ** 0.9 / kilometros(de, a) ** 1.05) *
  (vecinos[de]?.includes(a) ? 1.8 : 1) *
  (idioma[de]?.includes(a) ? 1.6 : 1);

// ── La tabla: la parte de lo que vende cada uno que va a cada país ──
const suma = (lista: readonly number[]): number => lista.reduce((a, b) => a + b, 0);
const tabla = IDS.map((de) => {
  const otros = IDS.map((a) => (a === de ? 0 : porTamano(de, a)));
  const norma = suma(otros);
  const suyas = mercancias[de];
  const total = suyas ? suma(Object.values(suyas)) : 0;
  // (Con lo que se vende a quien no sale en los datos, lo que tocaría por tamaño.)
  return IDS.map((a, j) => {
    const toca = otros[j]! / norma;
    if (total < 20 || !Object.values(mercancias).some((m) => m[a])) return toca;
    return (1 - SERVICIOS) * ((suyas![a] ?? 0) / total) + SERVICIOS * toca;
  });
});
const vende = IDS.map((id) => (pib(id) * (paises[id]!.datos.exportacionesPib ?? 30)) / 100);
const compraria = IDS.map((id) => (pib(id) * (paises[id]!.datos.importacionesPib ?? 35)) / 100);
const cuadra = suma(vende) / suma(compraria);
const compra = compraria.map((n) => n * cuadra);
const flujo = tabla.map((fila, i) => {
  const total = suma(fila);
  return fila.map((n) => (n / total) * vende[i]!);
});
// Se ajusta por filas y por columnas hasta que cuadran las dos.
for (let vuelta = 0; vuelta < 60; vuelta++) {
  IDS.forEach((_, j) => {
    const k = compra[j]! / Math.max(1, suma(flujo.map((f) => f[j]!)));
    for (const f of flujo) f[j]! *= k;
  });
  flujo.forEach((f, i) => {
    const k = vende[i]! / Math.max(1, suma(f));
    f.forEach((n, j) => (f[j] = n * k));
  });
}
const grandes = (lista: readonly number[], cuantos: number, minimo: number): Set<number> => {
  const total = suma(lista);
  return new Set(
    lista
      .map((n, i) => [n, i] as const)
      .sort((a, b) => b[0] - a[0])
      .slice(0, cuantos)
      .filter(([n]) => n >= minimo * total)
      .map(([, i]) => i),
  );
};
const alComprar = IDS.map((_, j) =>
  grandes(
    flujo.map((f) => f[j]!),
    PROVEEDORES,
    MINIMO.proveedores,
  ),
);
const partes: Tabla = {};
flujo.forEach((f, i) => {
  const suyos = grandes(f, CLIENTES, MINIMO.clientes);
  partes[IDS[i]!] = Object.fromEntries(
    f
      .map((n, j) => [IDS[j]!, n / vende[i]!, suyos.has(j) || alComprar[j]!.has(i)] as const)
      .filter(([, n, entra]) => entra && n > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([id, n]) => [id, Number((100 * n).toPrecision(n < 0.01 ? 2 : 3))]),
  );
});
const otros = Object.fromEntries(
  IDS.map((id, j) => {
    const visto = suma(flujo.map((f, i) => (partes[IDS[i]!]![id] === undefined ? 0 : f[j]!)));
    return [id, Number((100 * (1 - visto / suma(flujo.map((f) => f[j]!)))).toFixed(1))];
  }),
);
escribirJsonCompacto(
  'src/sim/config/comercio-2010.json',
  {
    $comentario:
      'A quién vende cada país en 2010: el % de todo lo que vende fuera que va a cada uno (los mayores; lo demás va a otros). «otros»: el % de lo que compra cada uno a países que no salen en la tabla. «vendia»: lo que vendía fuera (millones de dólares). «sitio»: longitud y latitud. Lo genera scripts/datos/50-comercio.ts.',
    vende: partes,
    otros,
    vendia: Object.fromEntries(IDS.map((id, i) => [id, Math.round(vende[i]! / 1e6)])),
    sitio: Object.fromEntries(IDS.map((id) => [id, sitio[id] ?? [0, 0]])),
  },
  2,
);
const lista = Object.values(partes).map((x) => Object.keys(x).length);
console.log(`${suma(lista)} pares; entre ${Math.min(...lista)} y ${Math.max(...lista)} por país`);
