/**
 * El personal, las camas y lo que pagan las familias por la sanidad en cada país al empezar (tarea f39-t1).
 *
 * Fuente: Banco Mundial, World Development Indicators: médicos (SH.MED.PHYS.ZS) y enfermeros y matronas
 *         (SH.MED.NUMW.P3) por cada 1.000 habitantes, camas de hospital por cada 1.000 habitantes
 *         (SH.MED.BEDS.ZS) y parte del gasto sanitario que sale del bolsillo de las familias (SH.XPD.OOPC.CH.ZS).
 * Años:   2004–2014; cuenta el más cercano a 2010. A los países sin datos se les pone la mediana de los de su
 *         renta y su región.
 *
 * Salida: src/sim/config/sanidad-inicial.json, con [médicos, enfermeros, camas, bolsillo, privado] de cada país.
 * Uso:    node scripts/datos/36-sanidad.ts
 */
import { descargarIndicadorBM, type IndicadorBM } from './lib/banco-mundial.ts';
import { escribirTexto, leerJson } from './lib/comun.ts';
import { codigosBM, leerPaises } from './lib/paises.ts';

const de = (codigo: string, descripcion: string, unidad: string): IndicadorBM => ({
  codigo,
  descripcion,
  unidad,
  anios: [2004, 2014],
});
const INDICADORES: IndicadorBM[] = [
  de('SH.MED.PHYS.ZS', 'Médicos', 'por 1.000 hab.'),
  de('SH.MED.NUMW.P3', 'Enfermeros y matronas', 'por 1.000 hab.'),
  de('SH.MED.BEDS.ZS', 'Camas de hospital', 'por 1.000 hab.'),
  de('SH.XPD.OOPC.CH.ZS', 'Gasto sanitario de bolsillo', '% del gasto sanitario'),
];
/** Los decimales de cada uno. */
const DECIMALES = [2, 2, 2, 0];
/** Sin datos del gasto público, lo que se paga en privado de media (% del total). */
const PRIVADO = 45;

interface Pais {
  id: string;
  region: string | null;
  nivelRenta: string | null;
  datos: { gastoSanidadPib?: number | null; gastoSanidadPublicoPib?: number | null };
}
const paises = Object.values(
  leerJson<{ paises: Record<string, Pais> }>('public/data/paises-2010.json').paises,
);
const codigos = codigosBM(leerPaises());

const mediana = (l: number[]): number | undefined => {
  const orden = [...l].sort((a, b) => a - b);
  return orden[Math.floor(orden.length / 2)];
};
const columnas = INDICADORES.map((indicador, i) => {
  const { valores } = descargarIndicadorBM(indicador, codigos);
  const tiene = new Map<string, number>();
  for (const { id } of paises) {
    const cercano = Object.entries(valores[id] ?? {}).sort(
      ([a], [b]) => Math.abs(Number(a) - 2010) - Math.abs(Number(b) - 2010),
    )[0];
    if (cercano) tiene.set(id, cercano[1]);
  }
  const falta = (pais: Pais): number => {
    const parecidos = (igual: (otro: Pais) => boolean): number[] =>
      paises.filter((otro) => igual(otro) && tiene.has(otro.id)).map(({ id }) => tiene.get(id)!);
    const cerca = parecidos((o) => o.nivelRenta === pais.nivelRenta && o.region === pais.region);
    return (
      (cerca.length >= 3 ? mediana(cerca) : undefined) ??
      mediana(parecidos((o) => o.nivelRenta === pais.nivelRenta)) ??
      mediana([...tiene.values()])!
    );
  };
  console.log(`${indicador.descripcion}: ${tiene.size} países con datos`);
  return (pais: Pais): number => Number((tiene.get(pais.id) ?? falta(pais)).toFixed(DECIMALES[i]));
});

/** La parte del gasto sanitario que no paga el Estado (%). */
function privado({ datos }: Pais): number {
  const { gastoSanidadPib: total, gastoSanidadPublicoPib: publico } = datos;
  if (!total || !publico) return PRIVADO;
  return Math.round(100 * Math.min(0.92, Math.max(0.03, 1 - publico / total)));
}

const filas = [...paises]
  .sort((a, b) => a.id.localeCompare(b.id))
  .map(
    (pais) =>
      `  ${JSON.stringify(pais.id)}: [${[...columnas.map((c) => c(pais)), privado(pais)].join(', ')}]`,
  );
escribirTexto(
  'src/sim/config/sanidad-inicial.json',
  `{\n  "$comentario": "Médicos, enfermeros y camas por cada 1.000 habitantes, y las partes (%) del gasto sanitario que pagan las familias de su bolsillo y que no paga el Estado. Lo genera scripts/datos/36-sanidad.ts.",\n${filas.join(',\n')}\n}\n`,
);
