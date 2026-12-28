/**
 * La vivienda con la que empieza la partida (tarea f49-t1): la que es del Estado, los hogares que viven de alquiler,
 * lo que pagan, las personas sin hogar, las viviendas que faltan, las vacías y los pisos turísticos de cada país.
 *
 * Fuentes:
 *  - scripts/datos/manual/vivienda.json: lo que no era lo normal de cada nivel de renta.
 *  - public/data/paises-2010.json: el nivel de renta y los habitantes.
 *
 * Salida: src/sim/config/vivienda-2010.json
 * Uso:    node scripts/datos/44-vivienda.ts   (después de 10-construir.ts)
 */
import { escribirTexto, leerJson } from './lib/comun.ts';

const CAMPOS = {
  p: 'publica',
  q: 'alquilan',
  s: 'sinHogar',
  h: 'hogar',
  a: 'alquiler',
  f: 'faltan',
  v: 'vacias',
  t: 'turisticas',
} as const;
type Campo = (typeof CAMPOS)[keyof typeof CAMPOS];
type Manual = Record<Campo, Record<string, number>> & {
  resto: Record<Campo, [alto: number, medioAlto: number, medioBajo: number, bajo: number]>;
};
const manual = leerJson<Manual>('scripts/datos/manual/vivienda.json');
const { paises } = leerJson<{
  paises: Record<string, { nivelRenta: string; datos: Record<string, number | null> }>;
}>('public/data/paises-2010.json');
const NIVELES = ['alto', 'medio-alto', 'medio-bajo', 'bajo'];

const filas = Object.entries(paises)
  .map(([id, { nivelRenta, datos }]) => {
    const nivel = Math.max(0, NIVELES.indexOf(nivelRenta));
    const fila = Object.fromEntries(
      Object.entries(CAMPOS).map(([letra, campo]) => [
        letra,
        manual[campo][id] ?? manual.resto[campo][nivel]!,
      ]),
    );
    return `    ${JSON.stringify(id)}: ${JSON.stringify({ ...fila, g: Math.round(datos.poblacion ?? 1e5) })}`;
  })
  .sort();

escribirTexto(
  'src/sim/config/vivienda-2010.json',
  `{
  "$comentario": "La vivienda en 2010 (scripts/datos/44-vivienda.ts). «p»: parte de las viviendas que son del Estado (%). «q»: hogares que viven de alquiler (%). «s»: personas sin hogar por cada 100.000. «h»: personas por hogar. «a»: parte de los ingresos que se va en el alquiler (%). «f»: hogares por cada 100 viviendas disponibles. «v»: viviendas vacías (%). «t»: pisos turísticos (por mil). «g»: habitantes.",
  "paises": {
${filas.join(',\n')}
  }
}
`,
);
console.log(`Vivienda de ${filas.length} países.`);
