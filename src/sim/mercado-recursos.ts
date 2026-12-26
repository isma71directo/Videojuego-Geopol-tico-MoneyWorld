/**
 * El mercado mundial de los minerales (Fase 51, GDD 6.8): un precio para cada uno, que cambia con lo que sacan y lo que
 * gastan todos los países.
 *
 * - **Si se pide más de lo que se saca, sube;** si sobra, baja. Además, se mueve algo cada mes y, de vez en cuando, da
 *   un salto.
 * - **Las empresas responden despacio:** con buenos precios amplían las minas y buscan más; con malos, las dejan caer.
 * - **Quien vende gana y quien compra pierde** cuando algo se encarece: lo notan la economía, los precios, el Estado y,
 *   con el carbón y el uranio, la electricidad.
 *
 * El petróleo y el gas tienen el suyo (src/sim/combustibles.ts). Motor puro, sin interfaz; los parámetros, en
 * config/mercado-recursos.json.
 */
import type { Azar } from './azar';
import type { TipoCombustible } from './combustibles-2010';
import explotacion from './config/explotacion.json';
import config from './config/mercado-recursos.json';
import { golpear } from './economia';
import {
  animaDe,
  cubreLaReserva,
  explotablesDe,
  loQueAnaden,
  loQueQuita,
  seQueda,
  valorAlAnio,
} from './explotacion';
import type { Partida } from './partida';
import { conRecursos, type ConRecursos, type Empuje, type Precios } from './recursos';
import { MINERALES, valeEn2010, type Mineral } from './recursos-2010';

const P = config.precio;
const D = config.responden;
const E = config.efectos;
const F = explotacion.falta;

/** En qué se gastan los minerales. */
export type Actividad = 'centrales' | 'nucleares' | 'industria' | 'obras' | 'campo' | 'pais';
const USO = config.uso as Record<Mineral, Partial<Record<Actividad, number>>>;
const CRECE = config.crece as Partial<Record<Mineral, number>>;
const MAS = config.mas as Partial<Record<Mineral, Partial<Record<string, number>>>>;
const BAILA = P.bailaMas as Partial<Record<Mineral, number>>;

type PorMineral = Record<Mineral, number>;
export interface MercadoDeMinerales {
  /** El precio de cada mineral frente a 2010, y el que miran las empresas, que va más despacio. */
  precio: PorMineral;
  lento: PorMineral;
  baila: PorMineral;
  /** Lo que gasta cada actividad de cada mineral, por cada dólar (o TWh) de 2010. */
  gasta: Record<Mineral, Partial<Record<Actividad, number>>>;
  /** Lo que falta en el mundo de cada uno, de lo que se nota (0 a 1); sin decirlo, nada. */
  falta?: Partial<PorMineral>;
  /** La última vez que se avisó de cada uno. */
  aviso?: Partial<Record<Mineral, string>>;
  /** Los precios al empezar cada mes (en el orden de MINERALES), para los gráficos. */
  serie: number[][];
}

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const corto = (n: number, c = 5): number =>
  n === 0 || !Number.isFinite(n) ? 0 : Number(n.toPrecision(c));
const suma = (l: readonly number[]): number => l.reduce((t, n) => t + n, 0);
const porMineral = <V>(de: (que: Mineral) => V): Record<Mineral, V> =>
  Object.fromEntries(MINERALES.map((que) => [que, de(que)])) as Record<Mineral, V>;
const milesimas = (n: number): number => Math.round(1000 * n) / 1000;

// ── Lo que gasta cada país ──

function actividadDe({ economia, energia }: ConRecursos, de: Actividad): number {
  const { sectores: s } = economia;
  switch (de) {
    case 'centrales':
      return energia?.genera.carbon ?? 0;
    case 'nucleares':
      return energia?.genera.nuclear ?? 0;
    case 'industria':
      return s.manufactura.valor;
    case 'obras':
      return s.construccion.valor;
    case 'campo':
      return s.agricultura.valor;
    case 'pais':
      return economia.pib;
  }
}
const masDe = (que: Mineral, pais: string): number => MAS[que]?.[pais] ?? 1;
/** Lo que gastan las fábricas hechas mientras no se dejaba vender fuera. */
const fabricaDe = ({ recursos: r }: Pick<ConRecursos, 'recursos'>, que: Mineral): number =>
  r.explotacion?.fabrica?.[que] ?? 0;
/** Lo que gasta un país de un mineral al año, en su unidad. */
export function loQueGasta(
  estado: ConRecursos,
  pais: string,
  que: Mineral,
  mundo: MercadoDeMinerales,
): number {
  const base = suma(
    Object.entries(mundo.gasta[que]).map(([de, n]) => n * actividadDe(estado, de as Actividad)),
  );
  const anios = mundo.serie.length / 12;
  return (
    masDe(que, pais) *
      base *
      (1 + (CRECE[que] ?? 0) - config.ahorro) ** anios *
      mundo.precio[que] ** -D.baja +
    fabricaDe(estado, que)
  );
}

/** Empieza el mercado, si no lo hay: lo que se gasta es lo que se saca. */
export function ponerMinerales(partida: Pick<Partida, 'paises' | 'minerales'>): void {
  if (partida.minerales) return;
  const suyos = Object.entries(partida.paises).filter(
    (par): par is [string, (typeof par)[1] & ConRecursos] => conRecursos(par[1]),
  );
  if (suyos.length === 0) return;
  partida.minerales = {
    precio: porMineral(() => 1),
    lento: porMineral(() => 1),
    baila: porMineral(() => 0),
    gasta: porMineral((que) => {
      const saca = suma(suyos.map(([, e]) => e.recursos.minas[que]?.saca ?? 0));
      const usos = Object.entries(USO[que]) as [Actividad, number][];
      const hacen = usos.map(([de]) =>
        suma(suyos.map(([pais, e]) => masDe(que, pais) * actividadDe(e, de))),
      );
      // (Si nadie hace algo en esta partida, lo gastan los demás usos.)
      const partes = suma(usos.map(([, n], k) => (hacen[k]! > 0 ? n : 0)));
      return Object.fromEntries(
        usos.flatMap(([de, n], k) =>
          hacen[k]! > 0 ? [[de, corto((saca * n) / partes / hacen[k]!, 7)]] : [],
        ),
      );
    }),
    serie: [],
  };
}

// ── El precio ──

/** Si un país no deja vender fuera un mineral que le sobra. */
export const vetado = (
  { recursos: r }: Pick<ConRecursos, 'recursos'>,
  que: Mineral,
  gasta: number,
): boolean => !!r.veto?.[que] && (r.minas[que]?.saca ?? 0) > gasta;

export interface Balance {
  /** Lo que se gasta y lo que se saca en el mundo, sin contar a los que no dejan vender fuera. */
  gastan: number;
  sacan: number;
}
export function balanceDelMundo(
  paises: Partida['paises'],
  que: Mineral,
  mundo: MercadoDeMinerales,
): Balance {
  let gastan = 0;
  let sacan = 0;
  for (const [pais, estado] of Object.entries(paises)) {
    if (!conRecursos(estado)) continue;
    const usa = loQueGasta(estado, pais, que, mundo);
    // (Lo que gastan esas fábricas acaba fuera: lo compran los demás ya transformado.)
    const fabrica = fabricaDe(estado, que);
    const no = vetado(estado, que, usa);
    gastan += no ? 0 : usa - fabrica;
    sacan += no ? fabrica : (estado.recursos.minas[que]?.saca ?? 0);
  }
  return { gastan, sacan };
}

/** Cada mes, antes que los países: los precios. */
export function mesDelMercado(partida: Partida, azar: Azar): void {
  const { minerales: mundo, paises } = partida;
  if (!mundo) return;
  const [min, max] = P.limites as [number, number];
  for (const que of MINERALES) {
    const { gastan, sacan } = balanceDelMundo(paises, que, mundo);
    const mueve = P.baila * (BAILA[que] ?? 1) * (2 * azar.siguiente() - 1) * 1.7;
    mundo.baila[que] = corto(P.vuelve * mundo.baila[que] + mueve);
    if (azar.probabilidad(P.susto / 12)) {
      mundo.baila[que] = corto(
        mundo.baila[que] + (azar.probabilidad(0.5) ? 1 : -1) * P.salto * (0.6 + azar.siguiente()),
      );
    }
    // (Sin quien lo saque o sin quien lo gaste no hay mercado.)
    const pide = gastan > 0 && sacan > 0 ? (gastan / sacan) ** P.sensible : gastan > 0 ? max : 1;
    const meta = entre(pide * Math.exp(mundo.baila[que]), min, max);
    const hoy = mundo.precio[que];
    mundo.precio[que] = corto(entre(hoy * (meta / hoy) ** (1 / P.tarda), min, max));
    const falta = gastan > 0 ? entre(1 - sacan / gastan - F.margen, 0, F.maximo) : 0;
    if (falta > 0) (mundo.falta ??= {})[que] = milesimas(falta);
    else if (mundo.falta) delete mundo.falta[que];
    mundo.lento[que] = corto(
      mundo.lento[que] * (mundo.precio[que] / mundo.lento[que]) ** (1 / P.mira),
    );
  }
  mundo.serie.push(MINERALES.map((que) => milesimas(mundo.precio[que])));
}

// ── Lo que hacen las empresas ──

/** Lo que cambian al año las minas de un país, y lo que se saca como mucho donde no se deja vender fuera. */
export function empujeDe(
  estado: ConRecursos,
  pais: string,
  mundo: MercadoDeMinerales | undefined,
): Empuje {
  if (!mundo) return {};
  const [min, max] = D.limites as [number, number];
  const empuje: Required<Empuje> = { crece: {}, busca: {}, tope: {} };
  for (const que of MINERALES) {
    if (!estado.recursos.minas[que]) continue;
    const doble = Math.log2(mundo.lento[que]);
    empuje.crece[que] = entre(D.sube * doble + animaDe(estado, pais, que), min, max);
    empuje.busca[que] = 1 + D.busca * doble;
    const usa = loQueGasta(estado, pais, que, mundo);
    if (vetado(estado, que, usa)) empuje.tope[que] = usa;
  }
  return empuje;
}

// ── Lo que nota un país ──

export interface Comercio {
  que: Mineral;
  /** Lo que saca, lo que gasta y lo que vende fuera (negativo, lo que compra), al año. */
  saca: number;
  gasta: number;
  vende: number;
  /** Lo que vale lo que vende o compra fuera (dólares de 2010, al precio de hoy). */
  vale: number;
}
export function comercioDe(
  estado: ConRecursos,
  pais: string,
  mundo: MercadoDeMinerales,
): Comercio[] {
  return MINERALES.map((que) => {
    const saca = estado.recursos.minas[que]?.saca ?? 0;
    const gasta = loQueGasta(estado, pais, que, mundo);
    const vende = vetado(estado, que, gasta) ? 0 : saca - gasta;
    return { que, saca, gasta, vende, vale: valeEn2010(que, vende) * mundo.precio[que] };
  });
}
/** Lo que gana (o pierde) al año un país por lo que ha cambiado el precio de lo que vende y compra (dólares de 2010). */
export const loQueGana = (comercio: readonly Comercio[], precios: Precios): number =>
  suma(comercio.map(({ que, vende }) => valeEn2010(que, vende) * ((precios[que] ?? 1) - 1)));
/** Lo que cambia la producción de un país por sus recursos (parte): los precios, de quién son y lo que falta. */
export function rentaDe(
  estado: ConRecursos,
  pais: string,
  mundo: MercadoDeMinerales,
  combustibles: Partial<Record<TipoCombustible, number>> = {},
): number {
  const x = estado.recursos.explotacion;
  const pib = Math.max(1, estado.economia.pib);
  const comercio = comercioDe(estado, pais, mundo);
  let quita = 0;
  for (const c of comercio) {
    // (La reserva se vende a las empresas al precio de antes.)
    if (x?.guarda) c.vende += cubreLaReserva(estado, c.que, c.gasta, mundo) * c.gasta;
    if (mundo.falta) quita += loQueQuita(estado, c.que, c.gasta, mundo);
  }
  const queda = x?.de
    ? suma(
        explotablesDe(estado).map((que) =>
          seQueda(estado, pais, que, valorAlAnio(estado, que, mundo, combustibles)),
        ),
      )
    : 0;
  const [min, max] = E.limites as [number, number];
  return entre(
    (E.renta * (loQueGana(comercio, mundo.precio) + queda + loQueAnaden(estado))) / pib -
      quita -
      explotacion.enfado * (x?.enfado?.parte ?? 0),
    min,
    max,
  );
}

/** Pasa un mes: la economía, los precios y la electricidad. */
export function notarPrecios(
  estado: ConRecursos,
  pais: string,
  mundo: MercadoDeMinerales,
  combustibles?: Partial<Record<TipoCombustible, number>>,
): void {
  const { recursos: r, economia, energia } = estado;
  const pib = Math.max(1, economia.pib);
  const meta = rentaDe(estado, pais, mundo, combustibles);
  const antes = r.renta ?? 0;
  const ahora = Math.round(1e7 * (antes + (meta - antes) / E.meses)) / 1e7;
  if (Math.abs(ahora - antes) > 2e-6) {
    golpear(economia, { capital: 0, productividad: (1 + ahora) / (1 + antes) - 1, trabajo: 0 });
    r.renta = ahora;
  }
  // Los precios del país, según lo que se gasta de cada uno.
  const era = mundo.serie.at(-2);
  let empuje = 0;
  MINERALES.forEach((que, k) => {
    const cambia = Math.log(mundo.precio[que] / (era?.[k] ?? 1));
    const pesa = valeEn2010(que, loQueGasta(estado, pais, que, mundo)) / pib;
    empuje += E.precios * Math.min(0.05, pesa) * cambia;
  });
  if (Math.abs(empuje) > 1e-6) {
    economia.preciosPendientes = (economia.preciosPendientes ?? 0) + empuje;
  }
  if (energia) {
    energia.minerales = [
      milesimas(1 + E.luz.carbon * (mundo.precio.carbon - 1)),
      milesimas(1 + E.luz.nuclear * (mundo.precio.uranio - 1)),
    ];
  }
}

// ── Lo que se ve ──

/** Los países que más venden (o más compran) fuera de un mineral, con su parte de lo que se vende. */
export function quienVende(
  partida: Pick<Partida, 'paises' | 'minerales'>,
  que: Mineral,
  mirar: 'vende' | 'compra',
  cuantos = 5,
): { pais: string; parte: number }[] {
  const { minerales: mundo, paises } = partida;
  if (!mundo) return [];
  const signo = mirar === 'vende' ? 1 : -1;
  const lista = Object.entries(paises).flatMap(([pais, estado]) => {
    if (!conRecursos(estado)) return [];
    const usa = loQueGasta(estado, pais, que, mundo);
    if (vetado(estado, que, usa)) return [];
    const n = signo * ((estado.recursos.minas[que]?.saca ?? 0) - usa);
    return n > 0 ? [{ pais, n }] : [];
  });
  const total = suma(lista.map((x) => x.n));
  if (!(total > 0)) return [];
  return lista
    .sort((a, b) => b.n - a.n)
    .slice(0, cuantos)
    .map(({ pais, n }) => ({ pais, parte: n / total }));
}
