/**
 * Internet y las telecomunicaciones con las que empieza la partida (tarea f48-t1): la gente que usa internet, la
 * fibra, la cobertura del móvil, de quién es la red, el control de internet y los centros de datos de cada país.
 *
 * Fuentes:
 *  - public/data/paises-2010.json: la gente que usaba internet en 2010.
 *  - scripts/datos/manual/telecom.json: lo demás, donde no era lo normal.
 *
 * Salida: src/sim/config/telecom-2010.json
 * Uso:    node scripts/datos/42-telecom.ts   (después de 10-construir.ts)
 */
import { escribirTexto, leerJson } from './lib/comun.ts';

interface Manual {
  resto: number;
  fibra: Record<string, number>;
  dueno: Record<'publica' | 'privada', string[]>;
  control: Record<'vigilada' | 'censurada' | 'cortada', string[]>;
  centros: Record<string, number>;
}
const manual = leerJson<Manual>('scripts/datos/manual/telecom.json');
const { paises } = leerJson<{
  paises: Record<string, { datos: Record<string, number | null> }>;
}>('public/data/paises-2010.json');

const dos = (n: number): number => Number(n.toFixed(3));
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const cual = <K extends string>(listas: Record<K, string[]>, id: string): K | undefined =>
  (Object.keys(listas) as K[]).find((k) => listas[k].includes(id));

const filas = Object.entries(paises)
  .map(([id, { datos }]) => {
    const usan = entre((datos.usuariosInternet ?? 20) / 100, 0.001, 0.97);
    const fila = {
      u: dos(usan),
      f: dos(manual.fibra[id] ?? manual.resto * usan ** 2),
      // (El móvil llega antes que internet.)
      m: dos(entre(0.05 + 1.15 * usan, 0.03, 0.99)),
      ...(cual(manual.dueno, id) ? { d: cual(manual.dueno, id) } : {}),
      ...(cual(manual.control, id) ? { c: cual(manual.control, id) } : {}),
      ...(manual.centros[id] ? { x: manual.centros[id] } : {}),
    };
    return `    ${JSON.stringify(id)}: ${JSON.stringify(fila)}`;
  })
  .sort();

escribirTexto(
  'src/sim/config/telecom-2010.json',
  `{
  "$comentario": "Internet en 2010 (scripts/datos/42-telecom.ts), en tanto por uno. «u»: la gente que lo usa. «f»: los hogares con fibra. «m»: la gente con cobertura 3G. «d»: de quién es la red (si no se dice, de varias empresas). «c»: el control de internet (si no se dice, libre). «x»: los centros de datos frente a lo normal.",
  "paises": {
${filas.join(',\n')}
  }
}
`,
);
console.log(`Internet de ${filas.length} países.`);
