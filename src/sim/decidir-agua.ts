/**
 * Lo que se decide sobre el agua (Fase 49): a quién se le corta primero, el regadío, los pozos y los trasvases entre
 * regiones vecinas. Con lo que se prevé, lo que hacen los demás países y el sistema que lo mueve cada mes. Los
 * embalses, las desaladoras y las depuradoras son obras (src/sim/obras-publicas.ts). Las cuentas están en
 * src/sim/agua.ts. Motor puro, sin interfaz.
 */
import { avisar, type Acontecimiento } from './acontecimientos';
import { USOS_AGUA, type UsoAgua } from './agua-2010';
import {
  aguantan,
  aguaEn2010,
  apuntarGastoAgua,
  balancePorRegiones,
  conAgua,
  CORTES_AGUA,
  costeDelRiego,
  faltaEnElPais,
  llenos,
  mesDeAgua,
  parteDepurada,
  popularidadPorAgua,
  type Agua,
  type ConAgua,
  type CorteAgua,
  type NivelPozos,
  type NivelRiego,
  type NivelTierra,
  type ObraDeAgua,
  type Trasvase,
} from './agua';
import { crearAzar, type Azar } from './azar';
import config from './config/agua.json';
import { anotarDecision, tutelado } from './decisiones-ia';
import { pibNominal } from './economia';
import { sumarMeses } from './efectos';
import { paisDe, rentaPorHabitante, semilla, zonasDe } from './infraestructuras';
import type { Sistema } from './motor';
import { decidirObra, impedimentoNueva, maximoDeObra } from './obras-publicas';
import type { EstadoPais, Partida } from './partida';
import { totalGastos, totalIngresos } from './presupuesto';
import { vecindadesDe } from './red';
import { partesDe } from './telecom';

const V = config.trasvases;
const W = config.aviso;
const I = config.ia;

/** Las normas que se pueden cambiar; lo que no se dice, sigue igual. */
export interface CambioAgua {
  corta?: CorteAgua;
  riego?: NivelRiego;
  tierra?: NivelTierra;
  pozos?: NivelPozos;
}
export type AccionAgua =
  | { cambio: CambioAgua }
  | { trasvase: { de: string; a: string; parte: number } }
  | { cierra: string };

/** Lo que se cuenta de una decisión sobre el agua, o de lo que pasa con ella. */
export interface HechoAgua {
  corta?: [antes: CorteAgua, ahora: CorteAgua];
  riego?: [antes: NivelRiego, ahora: NivelRiego];
  tierra?: [antes: NivelTierra, ahora: NivelTierra];
  pozos?: [antes: NivelPozos, ahora: NivelPozos];
  /** Un trasvase: de dónde, a dónde y cuánto (hm³ al año). */
  de?: string;
  a?: string;
  hm3?: number;
  meses?: number;
  /** La región a la que le falta agua, y la parte que le falta a cada uno. */
  region?: string;
  falta?: Record<UsoAgua, number>;
}

type EstadoA = EstadoPais & ConAgua;
const completo = (estado: EstadoPais | undefined): estado is EstadoA => conAgua(estado);
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const decimas = (n: number): number => Math.round(10 * n) / 10 || 0;
const suma = (l: readonly number[]): number => l.reduce((n, x) => n + x, 0);

// ── Las normas ──

const NIVELES = {
  riego: config.riego.ahorra.length,
  tierra: config.tierra.veces.length,
  pozos: config.pozos.mas.length,
} as const;
export type NormaAgua = keyof typeof NIVELES;
export const NORMAS_AGUA = Object.keys(NIVELES) as NormaAgua[];
export const nivelesDeAgua = (norma: NormaAgua): number[] =>
  Array.from({ length: NIVELES[norma] }, (_, n) => n);
/** Lo que hay si no se ha decidido nada: la tierra de 2010 es el nivel 1. */
const DE_SIEMPRE: Record<NormaAgua, number> = { riego: 0, tierra: 1, pozos: 0 };
export const nivelHoy = (a: Agua, norma: NormaAgua): number => a[norma] ?? DE_SIEMPRE[norma];

/** Lo que de verdad cambia, o null si nada. */
export function cambioDeAgua(
  { agua: a }: Pick<ConAgua, 'agua'>,
  cambio: CambioAgua,
): CambioAgua | null {
  const valido: Record<string, unknown> = {};
  for (const k of NORMAS_AGUA) {
    const n = cambio[k];
    if (n === undefined || !Number.isInteger(n) || n < 0 || n >= NIVELES[k]) continue;
    if (n !== nivelHoy(a, k)) valido[k] = n;
  }
  if (cambio.corta && CORTES_AGUA.includes(cambio.corta) && cambio.corta !== a.corta) {
    valido.corta = cambio.corta;
  }
  return Object.keys(valido).length > 0 ? valido : null;
}
function ponerCambio(a: Agua, cambio: CambioAgua): void {
  const con = a as unknown as Record<NormaAgua, number | undefined>;
  for (const k of NORMAS_AGUA) {
    const n = cambio[k];
    if (n === undefined) continue;
    if (n === DE_SIEMPRE[k]) delete con[k];
    else con[k] = n;
  }
  if (cambio.corta) a.corta = cambio.corta;
}

export interface CondicionesAgua {
  /** Lo que cambia el gasto al año (dólares de hoy). */
  alAnio: number;
  popularidad: number;
}
export function condicionesDeAgua(estado: ConAgua, cambio: CambioAgua): CondicionesAgua {
  const { agua: a } = estado;
  /** Lo que da pasar de un nivel a otro; volver atrás cuesta algo más de lo que dio. */
  const pasa = (lista: readonly number[], antes: number, ahora: number | undefined): number => {
    if (ahora === undefined) return 0;
    const cambia = lista[ahora]! - lista[antes]!;
    return cambia < 0 ? 1.2 * cambia : cambia;
  };
  const { popularidad: gusta } = config.corta;
  const popularidad =
    pasa(config.riego.popularidad, nivelHoy(a, 'riego'), cambio.riego) +
    pasa(config.tierra.popularidad, nivelHoy(a, 'tierra'), cambio.tierra) +
    pasa(config.pozos.popularidad, nivelHoy(a, 'pozos'), cambio.pozos) +
    (cambio.corta ? gusta[cambio.corta] - gusta[a.corta] / 2 : 0);
  return {
    alAnio:
      cambio.riego === undefined
        ? 0
        : costeDelRiego(estado, cambio.riego) - costeDelRiego(estado, nivelHoy(a, 'riego')),
    popularidad: decimas(popularidad),
  };
}
function cambiarNormas(
  partida: Partida,
  pais: string,
  estado: EstadoA,
  pedido: CambioAgua,
  fecha: string,
): Acontecimiento | null {
  const cambio = cambioDeAgua(estado, pedido);
  if (!cambio) return null;
  const c = condicionesDeAgua(estado, cambio);
  const { agua: a } = estado;
  const antes = structuredClone({
    corta: a.corta,
    ...Object.fromEntries(NORMAS_AGUA.map((k) => [k, nivelHoy(a, k)])),
  }) as Required<CambioAgua>;
  ponerCambio(a, cambio);
  apuntarGastoAgua(estado);
  const hecho = Object.fromEntries(
    (Object.keys(cambio) as (keyof CambioAgua)[]).map((k) => [k, [antes[k], cambio[k]]]),
  ) as HechoAgua;
  return anotarDecision(partida, pais, 'agua', {
    fecha,
    popularidad: c.popularidad,
    agua: hecho,
  });
}

// ── Los trasvases ──

export type ImpedimentoTrasvase = 'lejos' | 'yaHay' | 'demasiados' | 'seca' | 'poca';
/** Las regiones vecinas de otra. */
export const vecinasDe = (estado: ConAgua, region: string): string[] => {
  const zonas = zonasDe(estado);
  return vecindadesDe(paisDe(estado, zonas), zonas).flatMap(({ a, b }) =>
    a === region ? [b] : b === region ? [a] : [],
  );
};
/** Lo más que puede dar una región al año (hm³), sin lo que ya da. */
export function puedeDar(estado: ConAgua, region: string): number {
  const k = zonasDe(estado).indexOf(region);
  const rios = aguaEn2010(estado)[k]?.rios ?? 0;
  const da = suma((estado.agua.trasvases ?? []).filter((t) => t.de === region).map((t) => t.hm3));
  return Math.max(0, V.maximo * rios - da);
}
/** Por qué no se puede llevar agua de una región a otra; null si se puede. */
export function impedimentoTrasvase(
  estado: ConAgua,
  de: string,
  a: string,
): ImpedimentoTrasvase | null {
  const hechos = estado.agua.trasvases ?? [];
  const zonas = zonasDe(estado);
  if (de === a || !zonas.includes(de) || !vecinasDe(estado, de).includes(a)) return 'lejos';
  if (hechos.some((t) => t.de === a && t.a === de)) return 'yaHay';
  if (hechos.length >= V.cuantos) return 'demasiados';
  if ((llenos(estado)[zonas.indexOf(de)] ?? 0) < V.abre) return 'seca';
  return puedeDar(estado, de) < 0.05 ? 'poca' : null;
}
export interface CondicionesTrasvase {
  hm3: number;
  coste: number;
  meses: number;
  popularidad: number;
  /** Lo que recibirá, frente a lo que gasta la región que la recibe, y lo que da la otra frente a sus ríos. */
  parteDeA: number;
  parteDeDe: number;
}
export function condicionesDeTrasvase(
  estado: ConAgua,
  de: string,
  a: string,
  parte: number,
  fecha: string,
): CondicionesTrasvase {
  const zonas = zonasDe(estado);
  const [i, j] = [zonas.indexOf(de), zonas.indexOf(a)];
  const partes = partesDe(estado);
  const quiere = entre(Number.isFinite(parte) ? parte : 0, 0, 1);
  const hm3 = Math.round(10 * puedeDar(estado, de) * quiere) / 10;
  const usan = balancePorRegiones(estado, fecha)[j]?.usan;
  const gasta = usan ? suma(USOS_AGUA.map((u) => usan[u])) : 1;
  const rios = aguaEn2010(estado)[i]?.rios ?? 1;
  const [min, max] = V.meses as [number, number];
  const grande = entre(Math.log10(Math.max(1, hm3)) / 3, 0, 1);
  const falta = 1.4 - (llenos(estado)[j] ?? 0.5);
  const popularidad =
    V.gusta * Math.sqrt(partes[j] ?? 0) * falta * entre(Math.sqrt((4 * hm3) / gasta), 0, 1) -
    V.enfada * Math.sqrt(partes[i] ?? 0) * entre(hm3 / rios / V.maximo, 0, 1);
  return {
    hm3,
    coste: Math.round(hm3 * V.coste * rentaPorHabitante(estado)),
    meses: Math.round(min + (max - min) * grande),
    popularidad: decimas(popularidad),
    parteDeA: hm3 / Math.max(0.1, gasta),
    parteDeDe: hm3 / Math.max(0.1, rios),
  };
}
function trasvasar(
  partida: Partida,
  pais: string,
  estado: EstadoA,
  { de, a, parte }: { de: string; a: string; parte: number },
  fecha: string,
): Acontecimiento | null {
  if (impedimentoTrasvase(estado, de, a)) return null;
  const c = condicionesDeTrasvase(estado, de, a, parte, fecha);
  if (!(c.hm3 > 0)) return null;
  const { agua } = estado;
  agua.contador = (agua.contador ?? 0) + 1;
  (agua.trasvases ??= []).push({
    id: `t${agua.contador}`,
    de,
    a,
    hm3: c.hm3,
    desde: fecha,
    meses: c.meses,
    quedan: c.meses,
    coste: c.coste,
  });
  apuntarGastoAgua(estado);
  return anotarDecision(partida, pais, 'trasvase', {
    fecha,
    popularidad: c.popularidad,
    coste: c.coste,
    agua: { de, a, hm3: c.hm3, meses: c.meses },
    territorio: { region: a },
  });
}
/** Lo que gusta cerrar un trasvase: a quien da el agua, sí; a quien la recibe, no. */
export function gustoDeCerrar(estado: ConAgua, t: Trasvase): number {
  const zonas = zonasDe(estado);
  const partes = partesDe(estado);
  const raiz = (r: string): number => Math.sqrt(partes[zonas.indexOf(r)] ?? 0);
  const hecho = t.quedan <= 0 ? 1.5 : 0.8;
  return decimas(0.4 * V.enfada * raiz(t.de) - hecho * V.gusta * raiz(t.a));
}
function cerrar(
  partida: Partida,
  pais: string,
  estado: EstadoA,
  id: string,
  fecha: string,
): Acontecimiento | null {
  const { agua } = estado;
  const t = agua.trasvases?.find((x) => x.id === id);
  if (!t) return null;
  const popularidad = gustoDeCerrar(estado, t);
  agua.trasvases = agua.trasvases!.filter((x) => x !== t);
  if (agua.trasvases.length === 0) delete agua.trasvases;
  apuntarGastoAgua(estado);
  return anotarDecision(partida, pais, 'trasvaseCerrado', {
    fecha,
    popularidad,
    agua: { de: t.de, a: t.a, hm3: t.hm3 },
    territorio: { region: t.a },
  });
}

/** Decide sobre el agua en un país; null si no cambia nada. */
export function decidirAgua(
  partida: Partida,
  pais: string,
  accion: AccionAgua,
  fecha = partida.fecha,
): Acontecimiento | null {
  const estado = partida.paises[pais];
  if (!completo(estado)) return null;
  if ('cambio' in accion) return cambiarNormas(partida, pais, estado, accion.cambio, fecha);
  if ('trasvase' in accion) return trasvasar(partida, pais, estado, accion.trasvase, fecha);
  return cerrar(partida, pais, estado, accion.cierra, fecha);
}

// ── Lo que se prevé ──

export interface PrevisionAgua {
  /** Lo llenos que están los embalses y los acuíferos (de 0 a 1), según lo que gasta cada región. */
  llenos: number;
  acuifero: number;
  /** El agua que se gasta al año (hm³), y la parte que falta a cada uno. */
  gasta: number;
  falta: Record<UsoAgua, number>;
  /** Los meses que aguantaría la región que menos aguanta si lloviera la mitad, y cuál es. */
  aguanta: number;
  peor: string;
  depurada: number;
  /** Lo que ha cambiado la agricultura (tanto por uno). */
  campo: number;
  gasto: number;
  popularidad: number;
}
export function fotoDeAgua(estado: ConAgua, fecha: string): PrevisionAgua {
  const { agua: a, infraestructuras: i } = estado;
  const balance = balancePorRegiones(estado, fecha);
  const usan = balance.map((b) => suma(USOS_AGUA.map((u) => b.usan[u])));
  const total = Math.max(1e-6, suma(usan));
  const media = (l: readonly number[]): number => suma(l.map((n, k) => n * usan[k]!)) / total;
  const meses = aguantan(estado, fecha);
  const peor = meses.indexOf(Math.min(...meses));
  return {
    llenos: suma(a.guarda) / Math.max(1e-6, suma(i.redes.embalses.cap)),
    acuifero: media(a.acuifero),
    gasta: total,
    falta: faltaEnElPais(estado),
    aguanta: meses[peor] ?? 60,
    peor: zonasDe(estado)[peor] ?? '',
    depurada: parteDepurada(estado),
    campo: a.puesto[0],
    gasto: a.gasto ?? 0,
    popularidad: 12 * popularidadPorAgua(estado),
  };
}
/** Cómo estará dentro de unos años si se cambia algo, lo demás sigue igual y llueve lo normal. */
export function preverAgua(
  estado: ConAgua,
  cambio: CambioAgua | null,
  anios: readonly number[],
  fecha: string,
): PrevisionAgua[] {
  const copia = structuredClone({
    economia: estado.economia,
    presupuesto: estado.presupuesto,
    demografia: estado.demografia,
    territorio: estado.territorio,
    infraestructuras: estado.infraestructuras,
    energia: estado.energia,
    agua: estado.agua,
  }) as unknown as ConAgua;
  const valido = cambio && cambioDeAgua(copia, cambio);
  if (valido) ponerCambio(copia.agua, valido);
  const { nacimientos, muertes, llegadas, salidas } = copia.demografia.alAnio;
  const total = suma(copia.demografia.h) + suma(copia.demografia.m);
  const crece = (1 + (nacimientos - muertes + llegadas - salidas) / Math.max(1, total)) ** (1 / 12);
  const salida: PrevisionAgua[] = [];
  let hoy = fecha;
  let mes = 0;
  for (const anio of anios) {
    for (; mes < 12 * anio; mes++) {
      hoy = sumarMeses(hoy, 1);
      const { demografia: d, infraestructuras: i } = copia;
      d.h = d.h.map((n) => n * crece);
      d.m = d.m.map((n) => n * crece);
      // (Las obras de agua que ya están en marcha.)
      for (const o of i.obras) {
        if (o.quedan <= 0 || !['embalses', 'desaladoras', 'depuradoras'].includes(o.tipo)) continue;
        o.quedan -= 1;
        const k = zonasDe(copia).indexOf(o.region);
        if (o.quedan <= 0 && k >= 0) i.redes[o.tipo].cap[k]! += o.plazas ?? 0;
      }
      mesDeAgua(copia, hoy, null);
    }
    salida.push(fotoDeAgua(copia, hoy));
  }
  return salida;
}

// ── Cada mes ──

/** El tiempo de cada país y de cada mes: siempre el mismo en una partida, pase lo que pase en lo demás. */
const tiempoDe = (partida: Partida, pais: string, fecha: string): Azar =>
  crearAzar(semilla(`agua${pais}${fecha.slice(0, 7)}`) + partida.semilla);

/** Sistema del motor: cada mes, el agua de cada país. Va después de las obras y antes que la electricidad. */
export const sistemaAgua: Sistema = (pasos, partida, azar) => {
  for (const { ritmo, fecha } of pasos) {
    if (ritmo !== 'mensual') continue;
    for (const [id, estado] of Object.entries(partida.paises)) {
      if (!completo(estado)) continue;
      const esDelJugador = id === partida.jugador.paisId;
      const listos = mesDeAgua(estado, fecha, tiempoDe(partida, id, fecha));
      const puntos = popularidadPorAgua(estado);
      if (puntos) estado.popularidad = entre(estado.popularidad + puntos, 0, 100);
      for (const t of listos) {
        const hecho = anotarDecision(partida, id, 'trasvaseListo', {
          fecha,
          popularidad: decimas(
            0.8 * V.gusta * Math.sqrt(partesDe(estado)[zonasDe(estado).indexOf(t.a)] ?? 0),
          ),
          agua: { de: t.de, a: t.a, hm3: t.hm3 },
          territorio: { region: t.a },
        });
        if (esDelJugador) avisar(partida, hecho, false);
      }
      avisarDeLaFalta(partida, id, estado, fecha, esDelJugador);
      if (!esDelJugador) comoIa(partida, id, estado, fecha, azar);
    }
  }
};
/** Falta agua en una región, o deja de faltar: se avisa. (De los demás países, solo si es en casi todo el país.) */
function avisarDeLaFalta(
  partida: Partida,
  pais: string,
  estado: EstadoA,
  fecha: string,
  esDelJugador: boolean,
): void {
  const { agua: a } = estado;
  const zonas = zonasDe(estado);
  const usan = aguaEn2010(estado);
  const partes = partesDe(estado);
  const mal = zonas.map((_, k) =>
    Math.max(a.falta.hogares[k]!, usan[k]!.usa.campo > 0 ? 0.6 * a.falta.campo[k]! : 0),
  );
  if (a.aviso && !a.aviso.fin) {
    const k = zonas.indexOf(a.aviso.region);
    if ((mal[k] ?? 0) <= W.hasta && Math.max(...mal) <= W.desde) {
      a.aviso = { ...a.aviso, fecha, fin: true };
      if (!esDelJugador) return;
      const hecho = anotarDecision(partida, pais, 'vuelveAgua', {
        fecha,
        popularidad: 0.4,
        agua: { region: zonas[k] ?? '' },
        ...(zonas[k] ? { territorio: { region: zonas[k] } } : {}),
      });
      avisar(partida, hecho, false);
    }
    return;
  }
  if (a.aviso && fecha < sumarMeses(a.aviso.fecha, W.meses)) return;
  const total = suma(mal.map((n, k) => n * partes[k]!));
  if (!esDelJugador && total < 1.5 * W.desde) return;
  // (La región donde más gente lo nota.)
  const pesan = mal.map((n, k) => (n >= W.desde ? n * Math.sqrt(partes[k]!) : 0));
  const k = pesan.indexOf(Math.max(...pesan));
  if (!(pesan[k]! > 0)) return;
  a.aviso = { region: zonas[k]!, fecha };
  const milesimas = (n: number): number => Math.round(1000 * n) / 1000;
  const hecho = anotarDecision(partida, pais, 'faltaAgua', {
    fecha,
    popularidad: -decimas(entre(0.3 + 4 * total, 0.3, 2.5)),
    intensidad: mal[k]! > 0.25 ? 3 : 2,
    agua: {
      region: zonas[k]!,
      falta: {
        campo: milesimas(a.falta.campo[k]!),
        industria: milesimas(a.falta.industria[k]!),
        hogares: milesimas(a.falta.hogares[k]!),
      },
    },
    ...(zonas[k] ? { territorio: { region: zonas[k] } } : {}),
  });
  if (esDelJugador) avisar(partida, hecho, true);
}

// ── Qué hacen los demás países ──

function comoIa(partida: Partida, pais: string, estado: EstadoA, fecha: string, azar: Azar): void {
  const { agua: a, economia, presupuesto, mercado } = estado;
  const saldo =
    (totalIngresos(presupuesto) - totalGastos(presupuesto)) / Math.max(1, pibNominal(economia));
  const pobre = saldo < -0.06 || !!mercado?.quiebra || tutelado(mercado);
  const zonas = zonasDe(estado);
  const hay = llenos(estado);
  const partes = partesDe(estado);
  const malas = zonas
    .map((region, k) => ({
      region,
      pesa:
        partes[k]! *
        ((hay[k]! < I.mal.llenos ? 1 + a.falta.hogares[k]! * 5 : 0) +
          (a.acuifero[k]! < I.mal.acuifero ? 0.8 : 0)),
    }))
    .filter((r) => r.pesa > 0.004)
    .sort((x, y) => y.pesa - x.pesa);
  const peor = malas[0];
  const obra = (que: ObraDeAgua, region: string): boolean => {
    if (impedimentoNueva(estado, que, region)) return false;
    const edificios = Math.max(1, Math.round(maximoDeObra(estado, 'construir', que, region) / 2));
    const pedido = { tipo: 'construir', que, region, edificios, ritmo: 'normal' } as const;
    return decidirObra(partida, pais, pedido, fecha) !== null;
  };
  if (!peor) {
    // (Todo va bien: algunos limpian más agua.)
    if (!pobre && parteDepurada(estado) < 0.8 && azar.probabilidad(I.depura)) {
      obra('depuradoras', azar.elegir(zonas));
    }
    return;
  }
  if (!azar.probabilidad(I.hace)) return;
  const que = azar.siguiente();
  if (!pobre && que < 0.35 && obra('desaladoras', peor.region)) return;
  if (!pobre && que < 0.55 && obra('embalses', peor.region)) return;
  if (!pobre && que < 0.75 && nivelHoy(a, 'riego') < 3) {
    const riego = (nivelHoy(a, 'riego') + 1) as NivelRiego;
    cambiarNormas(partida, pais, estado, { riego }, fecha);
    return;
  }
  if (!pobre && que < 0.85) {
    // (La vecina a la que más le sobra.)
    const de = vecinasDe(estado, peor.region)
      .filter((r) => !impedimentoTrasvase(estado, r, peor.region))
      .sort((x, y) => hay[zonas.indexOf(y)]! - hay[zonas.indexOf(x)]!)[0];
    if (de && hay[zonas.indexOf(de)]! > 0.55) {
      trasvasar(partida, pais, estado, { de, a: peor.region, parte: 0.5 }, fecha);
      return;
    }
  }
  if (a.acuifero[zonas.indexOf(peor.region)]! < 0.4 && nivelHoy(a, 'pozos') < 1) {
    cambiarNormas(partida, pais, estado, { pozos: 1 }, fecha);
  } else if (que > 0.95 && nivelHoy(a, 'tierra') > 0) {
    cambiarNormas(partida, pais, estado, { tierra: 0 }, fecha);
  }
}
