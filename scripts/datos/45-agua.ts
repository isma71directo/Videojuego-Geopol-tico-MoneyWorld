/**
 * El agua con la que empieza la partida (tarea f49-t2): la que hay en los ríos de cada país y la que se gasta en el
 * campo, la industria y los hogares, sus embalses y desaladoras, y cómo se reparte todo entre sus regiones.
 *
 * Fuentes:
 *  - fuentes/datos/bm-agua.json: el agua renovable y la que se gasta (Banco Mundial).
 *  - fuentes/datos/clima.json: la lluvia y la temperatura de cada región (NASA POWER).
 *  - public/data/regiones-2010-*.json: los habitantes, la producción y la superficie de cada región.
 *  - scripts/datos/manual/agua.json: embalses, desaladoras, depuración y regadío.
 *
 * El agua de los ríos de una región sale de lo que llueve en ella (fórmula de Turc) y de la que gasta: los ríos la
 * traen de otras partes, y la gente vive donde la hay.
 *
 * Salida: src/sim/config/agua-2010.json
 * Uso:    node scripts/datos/45-agua.ts   (después de 43-clima.ts)
 */
import { escribirTexto, leerJson } from './lib/comun.ts';

type PorPais = Record<string, number>;
interface Manual {
  embalses: PorPais;
  desalan: PorPais;
  depuran: PorPais & { resto: number[] };
  reutilizan: PorPais & { resto: number[] };
  regadio: PorPais;
  veces: number[];
}
const manual = leerJson<Manual>('scripts/datos/manual/agua.json');
const { indicadores } = leerJson<{
  indicadores: Record<string, { valores: Record<string, Record<string, number>> }>;
}>('fuentes/datos/bm-agua.json');
const clima = leerJson<{ regiones: Record<string, [number, number, number]> }>(
  'fuentes/datos/clima.json',
).regiones;
const { paises } = leerJson<{
  paises: Record<string, { nivelRenta: string; datos: Record<string, number | null> }>;
}>('public/data/paises-2010.json');
const datos = leerJson<{ regiones: Record<string, { poblacion?: number; pib?: number }> }>(
  'public/data/regiones-2010-datos.json',
).regiones;
const economia = leerJson<{
  regiones: Record<string, { superficie?: number; sectores?: [number, number, number] }>;
}>('public/data/regiones-2010-economia.json').regiones;
const iniciales = leerJson<
  Record<string, [string, string, number, number, number][]> & {
    paises?: Record<string, [string, string, number, number, number][]>;
  }
>('src/sim/config/regiones-iniciales.json');
const deCadaPais = iniciales.paises ?? iniciales;

const NIVELES = ['alto', 'medio-alto', 'medio-bajo', 'bajo'];
const redondo = (n: number, cifras = 3): number => Number(n.toPrecision(cifras));
/** El dato de 2010 o el más cercano. */
function dato(cual: string, pais: string): number | null {
  const suyos = Object.entries(indicadores[cual]!.valores[pais] ?? {});
  suyos.sort((a, b) => Math.abs(Number(a[0]) - 2010) - Math.abs(Number(b[0]) - 2010));
  return suyos[0]?.[1] ?? null;
}
/** Lo que corre por los ríos de lo que llueve (mm al año), y lo que se podría evaporar. */
function escorrentia(lluvia: number, grados: number): [corre: number, evapora: number] {
  const t = Math.max(-5, grados);
  const l = Math.max(100, 300 + 25 * t + 0.05 * t ** 3);
  const x = lluvia / l;
  const sube = x > 0.316 ? lluvia / Math.sqrt(0.9 + x * x) : lluvia;
  return [Math.max(0.03 * lluvia, lluvia - sube), l];
}
const partes = (l: number[]): number[] => {
  const total = l.reduce((n, x) => n + x, 0);
  return l.map((n) => (total > 0 ? n / total : 1 / l.length));
};

const filas = Object.entries(paises)
  .map(([id, { nivelRenta, datos: suyos }]) => {
    const nivel = Math.max(0, NIVELES.indexOf(nivelRenta));
    const habitantes = suyos.poblacion ?? 1e5;
    const zonas = (deCadaPais[id] ?? []).map(([region]) => `${id}-${region}`);
    const lista = zonas.length > 0 ? zonas : [id];
    const tiempo = lista.map((z): [number, number, number] => clima[z] ?? [800, 0.12, 20]);
    const km2 = lista.map((z) => economia[z]?.superficie ?? 1000);
    // Lo que se gasta (hm³ al año): si no hay dato, lo de un país parecido.
    const gasta = 1000 * (dato('gasta', id) ?? (habitantes / 1e9) * [450, 500, 450, 150][nivel]!);
    const reparto = partes([
      dato('campo', id) ?? [35, 60, 75, 80][nivel]!,
      dato('industria', id) ?? [40, 18, 8, 5][nivel]!,
      dato('hogares', id) ?? [25, 22, 17, 15][nivel]!,
    ]);
    const usos = reparto.map((p) => p * gasta);
    // Lo que hay en los ríos después de dejar lo que necesitan: el país usa «estres» % de ella.
    const estres = dato('estres', id);
    const corren = tiempo.map(([p, , t], k) => (escorrentia(p, t)[0] * km2[k]!) / 1000);
    const hay = estres
      ? gasta / (estres / 100)
      : Math.max(
          gasta,
          corren.reduce((n, x) => n + x, 0),
        );
    // El reparto entre regiones.
    const gente = partes(lista.map((z) => datos[z]?.poblacion ?? 1));
    const pib = lista.map((z, k) => datos[z]?.pib ?? gente[k]!);
    const seco = tiempo.map(([p, , t]) => {
      const [, l] = escorrentia(p, t);
      return Math.max(0, 1 - p / l);
    });
    const campo = partes(
      lista.map((z, k) => pib[k]! * (economia[z]?.sectores?.[0] ?? 0.1) * (0.15 + 2 * seco[k]!)),
    );
    const industria = partes(lista.map((z, k) => pib[k]! * (economia[z]?.sectores?.[1] ?? 0.3)));
    const usan = partes(
      lista.map((_, k) => campo[k]! * usos[0]! + industria[k]! * usos[1]! + gente[k]! * usos[2]!),
    );
    const llueve = partes(corren);
    const rios = lista.map((_, k) => 0.55 * llueve[k]! + 0.45 * usan[k]!);
    const lluvia = tiempo.reduce((n, [p], k) => n + p * partes(km2)[k]!, 0);
    const regadio = manual.regadio[id] ?? (lluvia < 300 ? 50 : lluvia < 700 ? 25 : 8);
    const fila = {
      h: redondo(hay),
      u: usos.map((n) => redondo(n)),
      e: redondo(1000 * (manual.embalses[id] ?? (manual.veces[nivel]! * gasta) / 1000)),
      s: manual.desalan[id] ?? 0,
      d: manual.depuran[id] ?? manual.depuran.resto[nivel]!,
      r: manual.reutilizan[id] ?? manual.reutilizan.resto[nivel]!,
      g: regadio,
      // Cada región: partes por mil de los ríos y del agua del campo, y lo que llueve (mm al año).
      z: lista.map((_, k) => [
        redondo(1000 * rios[k]!),
        redondo(1000 * campo[k]!),
        redondo(1000 * industria[k]!),
        Math.round(tiempo[k]![0]),
      ]),
    };
    return [id, fila] as const;
  })
  .sort(([a], [b]) => a.localeCompare(b));

const comentario =
  'El agua de cada país en 2010 (hm³ al año): h, la que hay en los ríos; u, la que gastan el campo, la industria y los hogares; e, lo que cabe en los embalses (hm³); s, la que desalan; d y r, la parte de la usada que se depura y se reutiliza (%); g, la parte de la agricultura que es de regadío (%); z, cada región: partes por mil de los ríos, del campo y de la industria, y la lluvia (mm al año).';
const texto = [
  '{',
  `  "$comentario": ${JSON.stringify(comentario)},`,
  '  "paises": {',
  filas.map(([id, f]) => `    ${JSON.stringify(id)}: ${JSON.stringify(f)}`).join(',\n'),
  '  }',
  '}',
  '',
].join('\n');
escribirTexto('src/sim/config/agua-2010.json', texto);
const media = filas.reduce((n, [, f]) => n + f.h, 0) / 1e6;
console.log(`${filas.length} países; ${redondo(media)} millones de hm³ en los ríos.`);
