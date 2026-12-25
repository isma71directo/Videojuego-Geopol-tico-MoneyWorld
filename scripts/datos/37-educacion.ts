/**
 * La educación de cada país al empezar (tarea f41-t1): escolarización, nivel de los alumnos, estudios de los
 * adultos e investigadores.
 *
 * Fuente: Banco Mundial, World Development Indicators y Human Capital Index: escolarización en infantil
 *         (SE.PRE.ENRR), primaria (SE.PRM.NENR), secundaria (SE.SEC.NENR) y superior (SE.TER.ENRR); alumnos de
 *         formación profesional (SE.SEC.ENRL.VO.ZS); alumnos por profesor en primaria y secundaria
 *         (SE.PRM.ENRL.TC.ZS y SE.SEC.ENRL.TC.ZS); quienes terminan la secundaria obligatoria
 *         (SE.SEC.CMPT.LO.ZS); adultos con secundaria (SE.SEC.CUAT.UP.ZS) y con estudios superiores
 *         (SE.TER.CUAT.BA.ZS); investigadores por millón de habitantes (SP.POP.SCIE.RD.P6); años de enseñanza
 *         obligatoria (SE.COM.DURS), edad a la que empieza (SE.PRM.AGES) y nota media de los alumnos en los
 *         exámenes internacionales (HD.HCI.HLOS).
 * Años:   2002–2018; cuenta el más cercano a 2010. A los países sin datos se les pone la mediana de los de su
 *         renta y su región.
 *
 * Salida: src/sim/config/educacion-inicial.json
 * Uso:    node scripts/datos/37-educacion.ts
 */
import { descargarIndicadorBM, type IndicadorBM } from './lib/banco-mundial.ts';
import { escribirTexto, leerJson } from './lib/comun.ts';
import { codigosBM, leerPaises } from './lib/paises.ts';

const de = (codigo: string, descripcion: string, unidad: string): IndicadorBM => ({
  codigo,
  descripcion,
  unidad,
  anios: [2002, 2018],
});
const INDICADORES = {
  infantil: de('SE.PRE.ENRR', 'Escolarización infantil', '%'),
  primaria: de('SE.PRM.NENR', 'Escolarización primaria', '%'),
  secundaria: de('SE.SEC.NENR', 'Escolarización secundaria', '%'),
  superior: de('SE.TER.ENRR', 'Escolarización superior', '%'),
  profesional: de('SE.SEC.ENRL.VO.ZS', 'Alumnos de formación profesional', '% de la secundaria'),
  ratioPrimaria: de('SE.PRM.ENRL.TC.ZS', 'Alumnos por profesor en primaria', 'alumnos'),
  ratioSecundaria: de('SE.SEC.ENRL.TC.ZS', 'Alumnos por profesor en secundaria', 'alumnos'),
  terminan: de('SE.SEC.CMPT.LO.ZS', 'Terminan la secundaria obligatoria', '%'),
  medios: de('SE.SEC.CUAT.UP.ZS', 'Adultos con secundaria', '%'),
  superiores: de('SE.TER.CUAT.BA.ZS', 'Adultos con estudios superiores', '%'),
  investigadores: de('SP.POP.SCIE.RD.P6', 'Investigadores', 'por millón de hab.'),
  obligatoria: de('SE.COM.DURS', 'Años de enseñanza obligatoria', 'años'),
  empieza: de('SE.PRM.AGES', 'Edad a la que empieza la primaria', 'años'),
  nota: de('HD.HCI.HLOS', 'Nota media en los exámenes internacionales', 'puntos'),
};
type Clave = keyof typeof INDICADORES;

interface Pais {
  id: string;
  region: string | null;
  nivelRenta: string | null;
}
const paises = Object.values(
  leerJson<{ paises: Record<string, Pais> }>('public/data/paises-2010.json').paises,
);
const codigos = codigosBM(leerPaises());

const mediana = (l: number[]): number | undefined => {
  const orden = [...l].sort((a, b) => a - b);
  return orden[Math.floor(orden.length / 2)];
};
const datos = Object.fromEntries(
  (Object.keys(INDICADORES) as Clave[]).map((clave) => {
    const { valores } = descargarIndicadorBM(INDICADORES[clave], codigos);
    const tiene = new Map<string, number>();
    for (const { id } of paises) {
      const cercano = Object.entries(valores[id] ?? {}).sort(
        ([a], [b]) => Math.abs(Number(a) - 2010) - Math.abs(Number(b) - 2010),
      )[0];
      if (cercano) tiene.set(id, cercano[1]);
    }
    console.log(`${INDICADORES[clave].descripcion}: ${tiene.size} países con datos`);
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
    return [clave, (pais: Pais): number => tiene.get(pais.id) ?? falta(pais)];
  }),
) as Record<Clave, (pais: Pais) => number>;

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

const fila = (pais: Pais): number[] => {
  const v = (clave: Clave): number => datos[clave](pais);
  const primaria = entre(v('primaria'), 20, 99.5);
  const secundaria = entre(v('secundaria'), 5, 99);
  return [
    Math.round(entre(v('infantil'), 1, 100)),
    Number(primaria.toFixed(1)),
    Number(secundaria.toFixed(1)),
    Math.round(entre(v('profesional'), 0, 60)),
    // (Lo que se publica cuenta a todos los matriculados: terminan alrededor de la mitad.)
    Math.round(entre(v('superior') / 2, 0.5, 65)),
    // Dejan los estudios antes de acabar la secundaria.
    Math.round(entre(100 - (secundaria * Math.min(100, v('terminan'))) / 100, 4, 97)),
    Number(((v('ratioPrimaria') + v('ratioSecundaria')) / 2).toFixed(1)),
    Math.round(entre(v('nota'), 280, 600)),
    Math.round(entre(v('medios'), 1, 95)),
    Math.round(entre(v('superiores'), 0.5, 60)),
    Math.round(v('investigadores')),
    Math.round(entre(v('empieza') + v('obligatoria'), 10, 18)),
  ];
};
const filas = [...paises]
  .sort((a, b) => a.id.localeCompare(b.id))
  .map((pais) => `  ${JSON.stringify(pais.id)}: [${fila(pais).join(', ')}]`);
escribirTexto(
  'src/sim/config/educacion-inicial.json',
  `{\n  "$comentario": "La educación de 2010: % de niños en infantil, en primaria y en secundaria, % de la secundaria que es formación profesional, % de jóvenes que terminan estudios superiores, % que deja los estudios antes de acabar la secundaria, alumnos por profesor, nota de los alumnos, % de adultos con secundaria y con estudios superiores, investigadores por millón de habitantes y edad hasta la que es obligatorio estudiar. Lo genera scripts/datos/37-educacion.ts.",\n${filas.join(',\n')}\n}\n`,
);
