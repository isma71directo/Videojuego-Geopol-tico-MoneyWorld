/**
 * Los veintiocho sectores de cada país en 2010 (tarea f52-t1): qué parte es cada uno de su grupo, de los siete que da
 * la ONU. Lo que no se sabe se rellena con un valor creíble (regla 7 de CLAUDE.md).
 *
 * Entradas: public/data/paises-2010.json, fuentes/datos/bm-industria.json, src/sim/config/recursos-2010.json,
 *           src/sim/config/recursos.json y scripts/datos/manual/sectores.json
 * Salida:   src/sim/config/sectores-2010.json
 * Uso:      node scripts/datos/49-sectores.ts   (después de 48-bm-industria.ts)
 */
import { leerJson, escribirJsonCompacto } from './lib/comun.ts';

const CAMPO = {
  agricultura: 'vabAgricultura',
  mineriaEnergia: 'vabMineriaEnergia',
  manufactura: 'vabManufactura',
  construccion: 'vabConstruccion',
  comercio: 'vabComercio',
  transporte: 'vabTransporte',
  otrosServicios: 'vabOtrosServicios',
};
type Cuatro<T> = [T, T, T, T];
type PorPais<T> = Record<string, T>;
const manual = leerJson<{
  porRenta: {
    farma: Cuatro<number>;
    maquinaria: Cuatro<number[]>;
    industria: Cuatro<number[]>;
    ganado: Cuatro<number>;
    informatica: Cuatro<number>;
    finanzas: Cuatro<number>;
    inmobiliario: Cuatro<number>;
    ocio: Cuatro<number>;
    telecom: Cuatro<number>;
    agua: Cuatro<number>;
    hosteleria: Cuatro<number>;
  };
  farma: PorPais<number>;
  maquinaria: PorPais<number[]>;
  industria: PorPais<number[]>;
  ganado: PorPais<number>;
  turismo: PorPais<number>;
  informatica: PorPais<number>;
  finanzas: PorPais<number>;
}>('scripts/datos/manual/sectores.json');
const paises = leerJson<{
  paises: Record<string, { nivelRenta: string; datos: Record<string, number | null> }>;
}>('public/data/paises-2010.json').paises;
const bm = leerJson<{
  indicadores: Record<string, { valores: Record<string, Record<string, number>> }>;
}>('fuentes/datos/bm-industria.json').indicadores;
const recursos = leerJson<{
  paises: Record<string, { m?: Record<string, [number, number]>; b?: number[]; p?: number[] }>;
}>('src/sim/config/recursos-2010.json').paises;
const { minerales } = leerJson<{ minerales: Record<string, { precio: number }> }>(
  'src/sim/config/recursos.json',
);

/** El dato de 2010 o, si no lo hay, el del año más cercano. */
function cercano(indicador: string, pais: string): number | undefined {
  const [mejor] = Object.entries(bm[indicador]?.valores[pais] ?? {}).sort(
    (a, b) => Math.abs(Number(a[0]) - 2010) - Math.abs(Number(b[0]) - 2010),
  );
  return mejor?.[1];
}
const NIVELES = ['bajo', 'medio-bajo', 'medio-alto', 'alto'];
/** Reparte en diezmilésimas que suman justo 10.000. */
function repartir(partes: readonly number[]): number[] {
  const total = partes.reduce((n, x) => n + x, 0);
  // (Si el país no tiene nada de ese grupo, a partes iguales: dará igual.)
  const listas = partes.map((x) =>
    Math.max(0, Math.round(1e4 * (total > 0 ? x / total : 1 / partes.length))),
  );
  listas[listas.indexOf(Math.max(...listas))]! += 1e4 - listas.reduce((n, x) => n + x, 0);
  return listas;
}
/** Los primeros no pasan de «tope» del total; el último es lo que queda. */
function conResto(partes: readonly number[], total: number, tope: number): number[] {
  const suma = partes.reduce((n, x) => n + x, 0);
  const por = Math.min(1, (tope * total) / Math.max(1e-9, suma));
  return [...partes.map((x) => x * por), total - suma * por];
}

const salida: Record<string, number[]> = {};
for (const [id, { nivelRenta, datos }] of Object.entries(paises)) {
  const pib = datos.pib;
  if (!pib || !datos.vabOtrosServicios) continue;
  const n = Math.max(0, NIVELES.indexOf(nivelRenta));
  const de = manual.porRenta;
  /** En puntos del PIB. */
  const pesa = (dolares: number): number => (100 * dolares) / pib;
  const vab = (g: keyof typeof CAMPO): number => datos[CAMPO[g]] ?? 0;
  const suyo = recursos[id];

  // El campo: lo que valen los peces y la madera; lo demás, entre cultivos y ganado.
  const peces = pesa(((suyo?.p?.[0] ?? 0) + (suyo?.p?.[1] ?? 0)) * 1e3 * 1400 * 0.55);
  const madera = pesa((suyo?.b?.[2] ?? 0) * 1e6 * 32 * 0.7);
  const [pesca, bosque, campo] = conResto([peces, madera], vab('agricultura'), 0.6);
  const ganado = (manual.ganado[id] ?? de.ganado[n]!) / 100;
  // Minas, pozos, electricidad y agua.
  const minas =
    Object.entries(suyo?.m ?? {}).reduce(
      (t, [que, [saca]]) => t + pesa(saca * minerales[que]!.precio * 0.6),
      0,
    ) + 0.15;
  const pozos =
    pesa((datos.produccionPetroleo ?? 0) * 7.33e6 * 78 * 0.8) +
    pesa((datos.produccionGas ?? 0) * 1e6 * 17 * 0.8) +
    0.1;
  const luz = pesa((datos.generacionElectrica ?? 0) * 1e6 * 70);
  // La industria.
  const normal = manual.industria[id] ?? de.industria[n]!;
  const [comida, tela, quimica, maquinas] = ['alimentacion', 'textil', 'quimica', 'maquinaria'].map(
    (que, i) => (manual.industria[id] ? normal[i]! : (cercano(que, id) ?? normal[i]!)),
  ) as [number, number, number, number];
  const por = Math.min(1, 88 / (comida + tela + quimica + maquinas));
  const farma = (manual.farma[id] ?? de.farma[n]!) / 100;
  const [coches, aviones, armas, chips, maquinaria] = (
    manual.maquinaria[id] ?? de.maquinaria[n]!
  ).map((x) => (x / 100) * maquinas * por) as [number, number, number, number, number];
  const metal = 100 - por * (comida + tela + quimica + maquinas);
  // Los servicios.
  const viajes = manual.turismo[id] ?? (cercano('turismo', id) ?? 0) / 1e9;
  const [turismo, tiendas] = conResto(
    [de.hosteleria[n]! + 0.8 * pesa(viajes * 1e9)],
    vab('comercio'),
    0.78,
  );
  const [telecom, informatica, transporte] = conResto(
    [
      de.telecom[n]!,
      de.informatica[n]! +
        (manual.informatica[id] ?? 0) +
        0.7 * pesa(cercano('informatica', id) ?? 0),
    ],
    vab('transporte'),
    0.6,
  );
  const [finanzas, pisos, ocio, publicos] = conResto(
    [manual.finanzas[id] ?? de.finanzas[n]!, de.inmobiliario[n]!, de.ocio[n]!],
    vab('otrosServicios'),
    id === 'LUX' ? 0.82 : 0.62,
  );
  salida[id] = [
    ...repartir([campo! * (1 - ganado), campo! * ganado, pesca!, bosque!]),
    ...repartir([minas, pozos, luz, de.agua[n]!]),
    ...repartir([
      comida * por,
      tela * por,
      quimica * por * (1 - farma),
      quimica * por * farma,
      metal,
      coches,
      aviones,
      armas,
      chips,
      maquinaria,
    ]),
    1e4,
    ...repartir([tiendas!, turismo!]),
    ...repartir([transporte!, telecom!, informatica!]),
    ...repartir([finanzas!, pisos!, publicos!, ocio!]),
  ];
}
escribirJsonCompacto(
  'src/sim/config/sectores-2010.json',
  {
    $comentario:
      'Los veintiocho sectores de cada país en 2010: la parte de cada uno en su grupo (diezmilésimas; cada grupo suma 10.000), en el orden de src/sim/ramas.ts. Lo genera scripts/datos/49-sectores.ts.',
    paises: salida,
  },
  2,
);
