/**
 * Lo que se decide sobre la vivienda (Fase 49): el límite al alquiler, las ayudas a los inquilinos, los pisos
 * turísticos, los permisos para construir, las personas sin hogar y la venta de vivienda pública. Con lo que se prevé,
 * lo que hacen los demás países y el sistema que lo mueve cada mes. Construir vivienda pública es una obra más
 * (src/sim/obras-publicas.ts). Las cuentas están en src/sim/vivienda.ts. Motor puro, sin interfaz.
 */
import type { Acontecimiento } from './acontecimientos';
import type { Azar } from './azar';
import config from './config/vivienda.json';
import { anotarDecision, tutelado } from './decisiones-ia';
import { pibNominal } from './economia';
import { sumarMeses } from './efectos';
import { zonasDe } from './infraestructuras';
import type { Sistema } from './motor';
import { decidirObra } from './obras-publicas';
import type { EstadoPais, Partida } from './partida';
import { totalGastos, totalIngresos } from './presupuesto';
import { media, partesDe } from './telecom';
import {
  apuntarGastoVivienda,
  condicionesDeVenta,
  conVivienda,
  datosDe2010,
  disponibles,
  enLaCalle,
  gastoDeVivienda,
  hogaresDe,
  maximoDeViviendas,
  mesDeVivienda,
  pagaDeMas,
  pesoDelAlquiler,
  popularidadPorVivienda,
  porLasNormas,
  TECHOS,
  type ConVivienda,
  type NivelVivienda,
  type Techo,
  type Vivienda,
} from './vivienda';

const I = config.ia;

/** Las normas que se pueden cambiar; lo que no se dice, sigue igual. */
export interface CambioVivienda {
  limite?: NivelVivienda;
  ayuda?: NivelVivienda;
  turismo?: NivelVivienda;
  suelo?: NivelVivienda;
  techo?: Techo;
}
export type AccionVivienda =
  { cambio: CambioVivienda } | { vende: { region: string; parte: number } };

/** Lo que se cuenta de una decisión sobre la vivienda. */
export interface HechoVivienda {
  limite?: [antes: NivelVivienda, ahora: NivelVivienda];
  ayuda?: [antes: NivelVivienda, ahora: NivelVivienda];
  turismo?: [antes: NivelVivienda, ahora: NivelVivienda];
  suelo?: [antes: NivelVivienda, ahora: NivelVivienda];
  techo?: [antes: Techo, ahora: Techo];
  /** Las viviendas públicas que se venden y en qué región. */
  vende?: number;
  region?: string;
}

type EstadoV = EstadoPais & ConVivienda;
const completo = (estado: EstadoPais | undefined): estado is EstadoV => conVivienda(estado);
const decimas = (n: number): number => Math.round(10 * n) / 10 || 0;

// ── Las normas ──

const NIVELES = {
  limite: config.limite.baja.length,
  ayuda: config.ayuda.paga.length,
  turismo: config.turisticas.crecen.length,
  suelo: config.suelo.construye.length,
} as const;
export type NormaVivienda = keyof typeof NIVELES;
export const NORMAS_VIVIENDA = Object.keys(NIVELES) as NormaVivienda[];
/** Los niveles que tiene cada norma. */
export const nivelesDe = (norma: NormaVivienda): NivelVivienda[] =>
  Array.from({ length: NIVELES[norma] }, (_, n) => n as NivelVivienda);

/** Lo que de verdad cambia, o null si nada. */
export function cambioDeVivienda(
  { vivienda: v }: Pick<ConVivienda, 'vivienda'>,
  cambio: CambioVivienda,
): CambioVivienda | null {
  const valido: CambioVivienda = {};
  for (const k of NORMAS_VIVIENDA) {
    const n = cambio[k];
    if (n === undefined || !Number.isInteger(n) || n < 0 || n >= NIVELES[k]) continue;
    if (n !== (v[k] ?? 0)) valido[k] = n;
  }
  if (cambio.techo && TECHOS.includes(cambio.techo) && cambio.techo !== v.techo) {
    valido.techo = cambio.techo;
  }
  return Object.keys(valido).length > 0 ? valido : null;
}
/** Pone un cambio, sin anotarlo. Lo que baja o sube el alquiler por ley se nota enseguida. */
function ponerCambio(v: Vivienda, cambio: CambioVivienda): void {
  const antes = porLasNormas(v);
  for (const k of NORMAS_VIVIENDA) {
    if (cambio[k]) v[k] = cambio[k];
    else if (cambio[k] === 0) delete v[k];
  }
  if (cambio.techo) v.techo = cambio.techo;
  // (Un tercio, ya; el resto, según se renuevan los contratos.)
  const veces = 1 + (porLasNormas(v) / antes - 1) / 3;
  if (veces !== 1) v.alquiler = v.alquiler.map((n) => Math.round(1e5 * n * veces) / 1e5);
}
const gastoAlAnio = (estado: ConVivienda): number =>
  Object.values(gastoDeVivienda(estado)).reduce((n, x) => n + x, 0);

export interface CondicionesVivienda {
  /** Lo que cambia el gasto al año (dólares de hoy). */
  alAnio: number;
  popularidad: number;
  confianza: number;
}
export function condicionesDeVivienda(
  estado: ConVivienda,
  cambio: CambioVivienda,
): CondicionesVivienda {
  const { vivienda: v } = estado;
  /** Lo que da pasar de un nivel a otro; quitarlo cuesta algo más de lo que dio. */
  const pasa = (lista: readonly number[], a: number | undefined, b: number | undefined): number => {
    if (b === undefined) return 0;
    const cambia = lista[b]! - lista[a ?? 0]!;
    return b < (a ?? 0) ? 1.2 * cambia : cambia;
  };
  let popularidad =
    pasa(config.limite.popularidad, v.limite, cambio.limite) +
    pasa(config.ayuda.popularidad, v.ayuda, cambio.ayuda) +
    pasa(config.turisticas.popularidad, v.turismo, cambio.turismo) +
    pasa(config.suelo.popularidad, v.suelo, cambio.suelo);
  if (cambio.techo) {
    const { niveles } = config.techo;
    const cambia = niveles[cambio.techo].popularidad - niveles[v.techo].popularidad;
    popularidad += cambia < 0 ? 1.2 * cambia : cambia;
  }
  const con = { ...estado, vivienda: structuredClone(v) };
  ponerCambio(con.vivienda, cambio);
  const [antes, ahora] = [v.limite ?? 0, cambio.limite ?? v.limite ?? 0];
  // (La confianza que se pierde al limitar el alquiler vuelve solo a medias al quitarlo.)
  const confianza = config.limite.confianza[ahora]! - config.limite.confianza[antes]!;
  return {
    alAnio: Math.round(gastoAlAnio(con) - gastoAlAnio(estado)),
    popularidad: decimas(popularidad),
    confianza: decimas(confianza > 0 ? confianza / 2 : confianza),
  };
}
function cambiarNormas(
  partida: Partida,
  pais: string,
  estado: EstadoV,
  pedido: CambioVivienda,
  fecha: string,
): Acontecimiento | null {
  const cambio = cambioDeVivienda(estado, pedido);
  if (!cambio) return null;
  const c = condicionesDeVivienda(estado, cambio);
  const { vivienda: v, economia } = estado;
  const antes = { ...v };
  ponerCambio(v, cambio);
  if (c.confianza) {
    economia.confianzaEmpresas = Math.min(
      100,
      Math.max(10, economia.confianzaEmpresas + c.confianza),
    );
  }
  apuntarGastoVivienda(estado);
  const hecho: HechoVivienda = {};
  for (const k of NORMAS_VIVIENDA) {
    if (cambio[k] !== undefined) hecho[k] = [antes[k] ?? 0, v[k] ?? 0];
  }
  if (cambio.techo) hecho.techo = [antes.techo, v.techo];
  return anotarDecision(partida, pais, 'vivienda', {
    fecha,
    popularidad: c.popularidad,
    vivienda: hecho,
  });
}

// ── Vender vivienda pública ──

function vender(
  partida: Partida,
  pais: string,
  estado: EstadoV,
  { region, parte }: { region: string; parte: number },
  fecha: string,
): Acontecimiento | null {
  const k = zonasDe(estado).indexOf(region);
  if (k < 0 || !Number.isFinite(parte) || parte <= 0) return null;
  const c = condicionesDeVenta(estado, region, parte);
  if (c.cuantas < 1) return null;
  const { vivienda: v, infraestructuras: i } = estado;
  const red = i.redes.viviendas;
  red.cap[k] = Math.max(0, Math.round(red.cap[k]! - c.cuantas));
  red.propias ??= red.cap.map(() => 0);
  red.propias[k] = Math.round(red.propias[k]! - c.cuantas);
  // (Quien la compra vive en ella: pasa a ser de un particular, ocupada.)
  v.casas[k] = Math.round(v.casas[k]! + c.cuantas);
  estado.tesoreria += c.ingreso;
  apuntarGastoVivienda(estado);
  return anotarDecision(partida, pais, 'ventaViviendas', {
    fecha,
    coste: -c.ingreso,
    popularidad: c.popularidad,
    vivienda: { vende: c.cuantas, ...(region ? { region } : {}) },
    ...(region ? { territorio: { region } } : {}),
  });
}

/** Decide sobre la vivienda en un país; null si no cambia nada. */
export function decidirVivienda(
  partida: Partida,
  pais: string,
  accion: AccionVivienda,
  fecha = partida.fecha,
): Acontecimiento | null {
  const estado = partida.paises[pais];
  if (!completo(estado)) return null;
  if ('cambio' in accion) return cambiarNormas(partida, pais, estado, accion.cambio, fecha);
  return vender(partida, pais, estado, accion.vende, fecha);
}

// ── Lo que se prevé ──

export interface PrevisionVivienda {
  /** La parte de los ingresos que se va en el alquiler, con las ayudas. */
  alquiler: number;
  /** Hogares menos viviendas en las que se puede vivir. */
  faltan: number;
  publicas: number;
  sinHogar: number;
  calle: number;
  construyen: number;
  gasto: number;
  popularidad: number;
  /** Lo que cambian los pisos turísticos lo que venden los comercios y la hostelería (tanto por uno). */
  comercio: number;
}
export function fotoDeVivienda(estado: ConVivienda): PrevisionVivienda {
  const { vivienda: v, infraestructuras: i } = estado;
  const sumar = (l: readonly number[]): number => l.reduce((n, x) => n + x, 0);
  return {
    alquiler: pesoDelAlquiler(estado),
    faltan: Math.round(sumar(hogaresDe(estado)) - sumar(disponibles(estado))),
    publicas: Math.round(sumar(i.redes.viviendas.cap)),
    sinHogar: v.sinHogar,
    calle: enLaCalle(v),
    construyen: v.construyen,
    gasto: Math.round(gastoAlAnio(estado)),
    popularidad: 12 * popularidadPorVivienda(estado),
    comercio: v.puesto[1],
  };
}
/** Cómo estará dentro de unos años si se cambia algo y lo demás sigue igual. */
export function preverVivienda(
  estado: ConVivienda,
  cambio: CambioVivienda | null,
  anios: readonly number[],
  fecha: string,
): PrevisionVivienda[] {
  const copia = structuredClone({
    economia: estado.economia,
    presupuesto: estado.presupuesto,
    demografia: estado.demografia,
    territorio: estado.territorio,
    infraestructuras: estado.infraestructuras,
    banca: estado.banca,
    vivienda: estado.vivienda,
  }) as unknown as ConVivienda;
  const valido = cambio && cambioDeVivienda(copia, cambio);
  if (valido) ponerCambio(copia.vivienda, valido);
  const { nacimientos, muertes, llegadas, salidas } = copia.demografia.alAnio;
  const total = copia.demografia.h.concat(copia.demografia.m).reduce((n, x) => n + x, 0);
  const crece = (1 + (nacimientos - muertes + llegadas - salidas) / Math.max(1, total)) ** (1 / 12);
  const salida: PrevisionVivienda[] = [];
  let hoy = fecha;
  let mes = 0;
  for (const anio of anios) {
    for (; mes < 12 * anio; mes++) {
      hoy = sumarMeses(hoy, 1);
      const { demografia: d, infraestructuras: i } = copia;
      d.h = d.h.map((n) => n * crece);
      d.m = d.m.map((n) => n * crece);
      // (Las viviendas públicas que se están haciendo.)
      for (const o of i.obras) {
        if (o.tipo !== 'viviendas' || o.quedan <= 0) continue;
        o.quedan -= 1;
        const k = zonasDe(copia).indexOf(o.region);
        if (o.quedan <= 0 && k >= 0) i.redes.viviendas.cap[k]! += o.plazas ?? 0;
      }
      // (Una burbuja se deshincha poco a poco.)
      const b = copia.banca?.vivienda;
      if (b) b.precio += (b.justo - b.precio) / 60;
      mesDeVivienda(copia, hoy);
    }
    salida.push(fotoDeVivienda(copia));
  }
  return salida;
}

// ── Cada mes ──

/** Sistema del motor: cada mes, la vivienda de cada país. Va después de las obras y de los bancos. */
export const sistemaVivienda: Sistema = (pasos, partida, azar) => {
  for (const { ritmo, fecha } of pasos) {
    if (ritmo !== 'mensual') continue;
    for (const [id, estado] of Object.entries(partida.paises)) {
      if (!completo(estado)) continue;
      mesDeVivienda(estado, fecha);
      const { viviendas } = estado.infraestructuras.redes;
      estado.infraestructuras.usan.viviendas = Math.round(
        0.97 * viviendas.cap.reduce((n, x) => n + x, 0),
      );
      estado.popularidad = Math.min(
        100,
        Math.max(0, estado.popularidad + popularidadPorVivienda(estado)),
      );
      if (id !== partida.jugador.paisId) comoIa(partida, id, estado, fecha, azar);
    }
  }
};

// ── Qué hacen los demás países ──

function comoIa(partida: Partida, pais: string, estado: EstadoV, fecha: string, azar: Azar): void {
  const { vivienda: v, economia, presupuesto, mercado, popularidad } = estado;
  const saldo =
    (totalIngresos(presupuesto) - totalGastos(presupuesto)) / Math.max(1, pibNominal(economia));
  const pobre = saldo < -0.06 || !!mercado?.quiebra || tutelado(mercado);
  const deMas = pagaDeMas(estado) / Math.max(0.05, v.base.alquiler);
  if (deMas > I.mal && azar.probabilidad(I.hace)) {
    // (Con poco apoyo, lo que gusta enseguida; con dinero, construir; y, si no, dejar construir.)
    const que = azar.siguiente();
    if (!pobre && que < 0.45) {
      construirAlgunas(partida, pais, estado, fecha);
      return;
    }
    const cambio: CambioVivienda =
      popularidad < 42 && (v.limite ?? 0) < 2
        ? { limite: ((v.limite ?? 0) + 1) as NivelVivienda }
        : que < 0.65 && (v.suelo ?? 0) < 1
          ? { suelo: 1 }
          : que < 0.8 && (v.turismo ?? 0) < 2 && v.turisticas > 0.006
            ? { turismo: ((v.turismo ?? 0) + 1) as NivelVivienda }
            : !pobre && (v.ayuda ?? 0) < 2
              ? { ayuda: ((v.ayuda ?? 0) + 1) as NivelVivienda }
              : {};
    cambiarNormas(partida, pais, estado, cambio, fecha);
    return;
  }
  const normales = datosDe2010(estado).sinHogar * sumaDe(estado);
  if (!pobre && v.techo === 'nada' && v.sinHogar > I.calle * normales) {
    if (azar.probabilidad(I.techo)) {
      const rico = economia.nivelRenta === 'alto';
      cambiarNormas(
        partida,
        pais,
        estado,
        { techo: rico && azar.probabilidad(0.4) ? 'vivienda' : 'albergues' },
        fecha,
      );
    }
    return;
  }
  if ((pobre || deMas < 0) && azar.probabilidad(I.afloja)) {
    if (v.ayuda) cambiarNormas(partida, pais, estado, { ayuda: 0 }, fecha);
    else if (v.limite && deMas < 0) cambiarNormas(partida, pais, estado, { limite: 0 }, fecha);
  }
}
const sumaDe = ({ demografia: d }: ConVivienda): number =>
  d.h.reduce((n, x) => n + x, 0) + d.m.reduce((n, x) => n + x, 0);
/** Un país construye vivienda pública donde más pesa el alquiler. */
function construirAlgunas(partida: Partida, pais: string, estado: EstadoV, fecha: string): void {
  const partes = partesDe(estado);
  const { alquiler } = estado.vivienda;
  const pais2010 = media(partes, alquiler);
  const donde = zonasDe(estado)
    .map((region, k) => ({ region, vale: partes[k]! * (alquiler[k]! / pais2010) ** 3 }))
    .sort((a, b) => b.vale - a.vale)[0];
  if (!donde) return;
  decidirObra(
    partida,
    pais,
    {
      tipo: 'construir',
      que: 'viviendas',
      region: donde.region,
      edificios: Math.max(1, Math.round(maximoDeViviendas(estado, donde.region) / 2)),
      ritmo: 'normal',
    },
    fecha,
  );
}
