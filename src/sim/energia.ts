/**
 * La electricidad de cada país (Fase 45, GDD 6.6): lo que se gasta, con qué centrales se produce y lo que cuesta.
 * Cada mes:
 *
 * - **La demanda** de la industria, los servicios, los hogares, el transporte y el campo sigue a lo que producen y a
 *   la renta de la gente.
 * - **Las centrales** producen lo que dan de sí: primero el agua, el viento, el sol, la biomasa y las nucleares, y
 *   lo que falta, el carbón, el gas y el petróleo. Si no llega, se compra fuera; y si tampoco, falta electricidad.
 * - **Las empresas** construyen lo que hace falta si les sale a cuenta (la electricidad escasea o hay ayudas) y si el
 *   Gobierno lo permite. Las viejas cierran.
 *
 * Una electricidad cara o que falta baja lo que produce el país. La potencia y el estado de las centrales de cada
 * región están en src/sim/infraestructuras.ts; lo que se decide, en decidir-energia.ts. Motor puro, sin interfaz; los
 * parámetros, en config/energia.json.
 */
import config from './config/energia.json';
import precios from './config/precio-luz.json';
import { aguaEnLasPresas } from './agua';
import { habitantes } from './demografia';
import {
  gastoEnResiduos,
  nuclearesQueTrabajan,
  riesgoPorResiduos,
  type Residuos,
} from './residuos';
import { combustibleQueLlega, encareceLaCentral, hayPara, type Combustibles } from './combustibles';
import { golpear, produccion, type EconomiaPais, type Sector } from './economia';
import {
  CENTRALES,
  centralesDe2010,
  energiaDe2010,
  recursoDe,
  USOS_ENERGIA,
  type Energia2010,
  type TipoCentral,
  type UsoEnergia,
} from './energia-2010';
import {
  conInfraestructuras,
  INFRA,
  inversionEn,
  paisDe,
  parteAbierta,
  zonasDe,
  type EstadoConInfra,
  type InfraCompleta,
  type TipoInfra,
} from './infraestructuras';
import type { Partida } from './partida';
import {
  corteDe,
  encarecida,
  loQueCobran,
  mirarPrecio,
  pagaDeMas,
  ponerPrecio,
  type PrecioLuz,
} from './precio-luz';
import {
  llevar,
  mesDeIntercambios,
  mirarLoQuePuede,
  porLasFronteras,
  redDe2010,
  reforzar,
  restoDe,
  TWH,
  type RedElectrica,
  type RepartoRed,
} from './red-electrica';

const T = config.tipos;
const C = config.cuesta;
const D = config.demanda;
const X = config.empresas;
const R = config.retiro;
const E = config.efectos;

/** Las que queman algo: trabajan más o menos según lo que falta. */
export const TERMICAS = ['carbon', 'gas', 'petroleo'] as const satisfies TipoCentral[];
const esTermica = (tipo: TipoCentral): boolean => (TERMICAS as readonly string[]).includes(tipo);

export type NivelAyuda = 0 | 1 | 2 | 3;
/** Lo que decide el Gobierno para las empresas con un tipo de central. */
export interface PoliticaCentral {
  /** No se dejan construir. */
  sinPermiso?: true;
  /** Cuándo tienen que estar todas cerradas. */
  cierre?: string;
  ayuda?: NivelAyuda;
}
type PorTipo<V> = Partial<Record<TipoCentral, V>>;

export interface Energia {
  /** Lo que había en 2010: lo que mueve cada uso, la carga de cada tipo y lo que costaba. */
  base: {
    industria: number;
    servicios: number;
    campo: number;
    pib: number;
    gente: number;
    /** La parte del año que trabaja lo que se puede usar de cada tipo. */
    carga: Record<TipoCentral, number>;
    coste: number;
    margen: number;
    /** Lo que cuesta construir aquí, frente a un país rico. */
    local: number;
  };
  /** La demanda y sus usos (TWh al año). */
  demanda: number;
  usos: Record<UsoEnergia, number>;
  /** Lo que produce cada tipo, lo que se compra fuera (negativo, se vende) y lo que falta (TWh al año). */
  genera: Record<TipoCentral, number>;
  compra: number;
  falta: number;
  /** Lo que cuesta de media ($ por MWh, de 2010). */
  coste: number;
  /** Lo que se puede producir, frente a lo que se gasta. */
  margen: number;
  /** Los megavatios que están construyendo las empresas. */
  hacen: PorTipo<number>;
  politica: PorTipo<PoliticaCentral>;
  /** Los megavatios que ha construido el Estado desde 2010. */
  estatales: PorTipo<number>;
  /** Lo que se paga al año en ayudas a las centrales ya hechas ($ de 2010). */
  primas: PorTipo<number>;
  /** Lo que cuesta construir hoy, frente a 2010 (solar y eólica), y lo que costaron las que hay. */
  tecnica?: Partial<Record<TipoInfra, number>>;
  pagado?: PorTipo<number>;
  /** Lo que ha cambiado la producción del país por lo que cuesta y por lo que falta. */
  puesto: [coste: number, falta: number];
  /** Las líneas y lo que se compra a cada vecino (Fase 46). */
  red: RedElectrica;
  /** Lo que se paga y quién lo decide (Fase 46). */
  precio?: PrecioLuz;
  /** Un apagón en marcha: dónde y hasta cuándo. */
  apagon?: { regiones: string[]; hasta: string };
  /** El petróleo y el gas (Fase 47), lo que cambian la producción del país y lo que cuestan al Estado al año. */
  combustibles?: Combustibles;
  puestoCombustibles?: number;
  /** Lo que gastan de más que en 2010 los centros de datos (TWh al año, Fase 48), y los megavatios de entonces. */
  centros?: [demas: number, de2010: number];
  gastoCombustibles?: number;
  /** Lo que cuesta quemar carbón y uranio, frente a 2010 (Fase 51). */
  minerales?: [carbon: number, nuclear: number];
  /** Los residuos nucleares (Fase 47). */
  residuos?: Residuos;
  /** La última vez que se avisó de que falta. */
  aviso?: string;
  /** Lo que ha producido cada tipo al empezar cada año (en el país del jugador, para el gráfico). */
  serie?: number[][];
}

export type EstadoConEnergia = InfraCompleta & { energia: Energia };
export const conEnergia = <E2 extends EstadoConInfra>(
  estado: E2 | undefined,
): estado is E2 & EstadoConEnergia => conInfraestructuras(estado) && !!estado.energia;

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const cifras = (n: number): number => Math.round(n * 1e4) / 1e4 || 0;
function suma(l: readonly number[]): number {
  let total = 0;
  for (const n of l) total += n;
  return total;
}
const porTipo = <V>(de: (tipo: TipoCentral) => V): Record<TipoCentral, V> =>
  Object.fromEntries(CENTRALES.map((tipo) => [tipo, de(tipo)])) as Record<TipoCentral, V>;

// ── Lo que da de sí cada región ──

/** Los megavatios de ríos que quedan por usar en cada región. */
export function riosLibres(estado: InfraCompleta): number[] {
  const zonas = zonasDe(estado);
  const pais = paisDe(estado, zonas);
  const { cap } = estado.infraestructuras.redes.hidraulica;
  const de2010 = centralesDe2010(pais, 'hidraulica');
  const rios = energiaDe2010(pais)?.rios ?? [];
  return cap.map((n, k) => Math.max(0, (rios[k] ?? 0) - Math.max(0, n - (de2010?.[k] ?? 0))));
}

/** Los megavatios que se pueden usar de cada tipo, con el estado que tienen y el viento y el sol que hace. */
export function utilesPorRegion(estado: InfraCompleta): Record<TipoCentral, number[]> {
  const pais = paisDe(estado, zonasDe(estado));
  const { redes } = estado.infraestructuras;
  return porTipo((tipo) => {
    const { cap, estado: estados } = redes[tipo];
    const recurso = recursoDe(pais, tipo);
    // (Las presas dan menos si los ríos bajan con poca agua: src/sim/agua.ts.)
    const agua = tipo === 'hidraulica' ? cap.map((_, k) => aguaEnLasPresas(estado, k)) : null;
    return cap.map((n, k) =>
      n > 0 ? n * parteAbierta(estados[k]!) * (recurso?.[k] ?? 1) * (agua?.[k] ?? 1) : 0,
    );
  });
}
export function utiles(estado: InfraCompleta): Record<TipoCentral, number> {
  const suyos = utilesPorRegion(estado);
  return porTipo((tipo) => suma(suyos[tipo]));
}
const potenciaDe = (estado: InfraCompleta, tipo: TipoCentral): number =>
  suma(estado.infraestructuras.redes[tipo].cap);

// ── Producir ──

export interface Produccion {
  genera: Record<TipoCentral, number>;
  compra: number;
  falta: number;
  coste: number;
  margen: number;
  /** Cómo la llevan las líneas de unas regiones a otras, y lo que no cabe por ellas (Fase 46). */
  red?: {
    /** Lo que se produce en otro sitio, más caro, y lo que se podría producir y no cabe (TWh al año). */
    atasco: number;
    pierde: number;
    /** Lo que no llega a cada región (TWh al año), si a alguna le falta. */
    falta?: number[];
    reparto: RepartoRed;
    /** Lo que produce cada región (MW de media). */
    da: number[];
  };
}
const maximoDe = (tipo: TipoCentral, carga: number): number => Math.max(T[tipo].maximo, carga);
/** Con lo que se produce una demanda (TWh), lo que se compra, lo que falta y lo que cuesta. */
export function producir(
  luz: Pick<Energia, 'base' | 'pagado' | 'red' | 'combustibles' | 'minerales'>,
  de2010: Energia2010,
  resto2010: number,
  potencia: Readonly<Record<TipoCentral, number>>,
  util: Readonly<Record<TipoCentral, number>>,
  demanda: number,
): Produccion {
  const { base, red } = luz;
  const genera = porTipo((tipo) => util[tipo] * base.carga[tipo] * TWH);
  let fijas = 0;
  let normal = 0;
  let mucho = 0;
  for (const tipo of CENTRALES) {
    if (esTermica(tipo)) {
      normal += genera[tipo];
      mucho += util[tipo] * maximoDe(tipo, base.carga[tipo]) * TWH;
    } else fijas += genera[tipo];
  }
  let compra = suma(red.flujos) + resto2010;
  const [comprarian, venderian] = red.puede;
  let falta = 0;
  const resto = demanda - compra - fijas;
  if (resto < 0) {
    // Sobra: se vende lo que quieran los vecinos, y lo demás no se produce.
    const vende = Math.min(-resto, venderian);
    compra -= vende;
    const queda = fijas > 0 ? entre((fijas + resto + vende) / fijas, 0, 1) : 1;
    for (const tipo of CENTRALES) genera[tipo] *= esTermica(tipo) ? 0 : queda;
  } else if (resto <= normal) {
    for (const tipo of TERMICAS) genera[tipo] *= resto / normal;
  } else {
    const mas = mucho > normal ? Math.min(1, (resto - normal) / (mucho - normal)) : 0;
    for (const tipo of TERMICAS) {
      genera[tipo] +=
        mas * util[tipo] * (maximoDe(tipo, base.carga[tipo]) - base.carga[tipo]) * TWH;
    }
    const queda = Math.max(0, resto - Math.max(normal, mucho));
    compra += Math.min(queda, comprarian);
    falta = Math.max(0, queda - comprarian);
  }
  return {
    genera,
    compra,
    falta,
    coste: loQueCuesta(luz, potencia, genera, compra, demanda - falta),
    margen: (fijas + mucho + Math.max(0, de2010.compra)) / Math.max(1e-6, demanda),
  };
}
/** Lo que cuesta que funcione una central ($ de 2010 por MWh): sobre todo, lo que quema. */
const loQueQuema = (luz: Pick<Energia, 'combustibles' | 'minerales'>, tipo: TipoCentral): number =>
  T[tipo].variable * encareceLaCentral(luz, tipo);
/** Lo que cuesta de media cada MWh que llega. */
function loQueCuesta(
  luz: Pick<Energia, 'base' | 'pagado' | 'combustibles' | 'minerales'>,
  potencia: Readonly<Record<TipoCentral, number>>,
  genera: Readonly<Record<TipoCentral, number>>,
  compra: number,
  servida: number,
): number {
  const { base, pagado } = luz;
  let paga = compra * (compra > 0 ? C.compra : C.vende);
  for (const tipo of CENTRALES) {
    const anual = INFRA[tipo].dolares! * base.local * C.anual * C.pagadas * (pagado?.[tipo] ?? 1);
    paga += genera[tipo] * loQueQuema(luz, tipo) + (potencia[tipo] * anual) / 1e6;
  }
  // (Quien vende mucho fuera la tiene casi regalada.)
  return Math.max(C.minimo, paga / Math.max(1e-6, servida));
}

/** La electricidad se lleva por las líneas: lo que no cabe se produce en otro sitio o no llega. */
function porLasLineas(
  estado: EstadoConEnergia,
  hoy: Produccion,
  util: Readonly<Record<TipoCentral, readonly number[]>>,
  potencia: Readonly<Record<TipoCentral, number>>,
  demanda: number,
): Produccion {
  const entra = porLasFronteras(estado, hoy.compra);
  if (entra.length < 2) return hoy;
  const da = [...entra];
  const { base } = estado.energia;
  const total = porTipo((tipo) => suma(util[tipo]));
  /** Lo que da cada región con cada tipo (MW de media). */
  const suyo = porTipo((tipo) =>
    util[tipo].map((n) => (total[tipo] > 0 ? (hoy.genera[tipo] * n) / total[tipo] / TWH : 0)),
  );
  for (const tipo of CENTRALES) suyo[tipo].forEach((n, k) => (da[k]! += n));
  const reparto = llevar(estado, da);
  if (!reparto) return hoy;
  const genera = { ...hoy.genera };
  const falta = da.map(() => 0);
  const tiene = da.map((n, k) => n - entra[k]!);
  let atasco = 0;
  let pierde = 0;
  reparto.sube.forEach((mueve, k) => {
    if (Math.abs(mueve) < 1e-6) return;
    // Al subir, primero lo que estaba parado y no quema nada; al bajar, primero lo que quema algo.
    let queda = Math.abs(mueve);
    for (const queman of mueve > 0 ? [false, true] : [true, false]) {
      const suyas = CENTRALES.filter((tipo) => esTermica(tipo) === queman);
      const puede = suyas.map((tipo) => {
        const carga = queman ? maximoDe(tipo, base.carga[tipo]) : base.carga[tipo];
        return mueve > 0 ? Math.max(0, util[tipo][k]! * carga - suyo[tipo][k]!) : suyo[tipo][k]!;
      });
      const cabe = suma(puede);
      const mueven = Math.min(cabe, queda);
      if (!(mueven > 0)) continue;
      suyas.forEach(
        (tipo, i) => (genera[tipo] += (Math.sign(mueve) * TWH * puede[i]! * mueven) / cabe),
      );
      queda -= mueven;
      if (mueve > 0 && queman) atasco += mueven * TWH;
      if (mueve < 0 && !queman) pierde += mueven * TWH;
    }
    if (mueve > 0) falta[k] = queda * TWH;
    tiene[k]! += Math.sign(mueve) * (Math.abs(mueve) - queda);
  });
  const noLlega = suma(falta);
  for (const tipo of CENTRALES) genera[tipo] = Math.max(0, genera[tipo]);
  const sinLuz = Math.min(0.95 * demanda, hoy.falta + noLlega);
  return {
    ...hoy,
    genera,
    falta: sinLuz,
    coste: loQueCuesta(estado.energia, potencia, genera, hoy.compra, demanda - sinLuz),
    red: {
      atasco,
      pierde,
      ...(noLlega > 1e-4 * demanda ? { falta } : {}),
      reparto,
      da: tiene,
    },
  };
}
/** Lo que se produce hoy, o lo que se produciría con otra potencia o con otra demanda. */
export function producirCon(
  estado: EstadoConEnergia,
  { mas, demanda }: { mas?: PorTipo<number>; demanda?: number } = {},
): Produccion {
  const { energia } = estado;
  const zonas = zonasDe(estado);
  const pais = paisDe(estado, zonas);
  const util = utilesPorRegion(estado);
  // (Si falta gas o petróleo, sus centrales paran.)
  for (const tipo of ['gas', 'petroleo'] as const) {
    const llega = combustibleQueLlega(energia, tipo);
    if (llega < 1) util[tipo] = util[tipo].map((n) => n * llega);
  }
  // (Y las nucleares, si no les caben más residuos o si se revisan tras un accidente.)
  const trabajan = nuclearesQueTrabajan(energia);
  if (trabajan < 1) util.nuclear = util.nuclear.map((n) => n * trabajan);
  const potencia = porTipo((tipo) => potenciaDe(estado, tipo));
  for (const [tipo, mw] of Object.entries(mas ?? {}) as [TipoCentral, number][]) {
    const era = potencia[tipo];
    potencia[tipo] = Math.max(0, era + mw);
    // (Donde ya hay; si no hay ninguna, en todas las regiones por igual.)
    util[tipo] = util[tipo].map((n) =>
      era > 0 ? (n * potencia[tipo]) / era : n + mw / zonas.length,
    );
  }
  const pide = demanda ?? energia.demanda;
  const hoy = producir(
    energia,
    energiaDe2010(pais)!,
    restoDe(pais),
    potencia,
    porTipo((tipo) => suma(util[tipo])),
    pide,
  );
  return porLasLineas(estado, hoy, util, potencia, pide);
}
/** Lo que pesa el riesgo de un accidente nuclear: según las centrales que hay y cómo están. */
export function riesgoNuclear(estado: EstadoConInfra, riesgo: number): number {
  if (!conInfraestructuras(estado)) return riesgo;
  const { cap, estado: estados } = estado.infraestructuras.redes.nuclear;
  const hoy = suma(cap);
  if (hoy < 1) return 0;
  const era = suma(centralesDe2010(paisDe(estado, zonasDe(estado)), 'nuclear') ?? []);
  const media = suma(cap.map((n, k) => n * estados[k]!)) / hoy;
  const como = entre(1 + (estado.infraestructuras.base.nuclear.estado - media) / 25, 0.4, 3);
  const residuos = conEnergia(estado) ? riesgoPorResiduos(estado) : 1;
  return Math.max(1, riesgo) * entre(hoy / (era > 0 ? era : 4000), 0.1, 4) ** 0.7 * como * residuos;
}
/** Las toneladas de CO2 al año (millones). */
export const co2De = (genera: Readonly<Record<TipoCentral, number>>): number =>
  suma(CENTRALES.map((tipo) => genera[tipo] * T[tipo].co2));
/** La parte de lo que se produce que no emite CO2. */
export function parteLimpia(genera: Readonly<Record<TipoCentral, number>>): number {
  const total = suma(CENTRALES.map((tipo) => genera[tipo]));
  return total > 0 ? suma(CENTRALES.map((t) => (T[t].co2 < 0.1 ? genera[t] : 0))) / total : 0;
}

// ── La demanda ──

const INDUSTRIA: Sector[] = ['mineriaEnergia', 'manufactura', 'construccion'];
const SERVICIOS: Sector[] = ['comercio', 'otrosServicios'];
const lasQueMueven = (
  economia: EconomiaPais,
  gente: number,
): Pick<Energia['base'], 'industria' | 'servicios' | 'campo' | 'pib' | 'gente'> => {
  const de = (l: readonly Sector[]): number =>
    Math.max(1, suma(l.map((s) => produccion(economia.sectores[s]))));
  return {
    industria: de(INDUSTRIA),
    servicios: de(SERVICIOS),
    campo: de(['agricultura']),
    pib: Math.max(1, economia.pib),
    gente: Math.max(1, gente),
  };
};
/** Lo que se gastaría con la economía y la gente de hoy (TWh al año). */
export function demandaDeHoy(estado: EstadoConEnergia): Record<UsoEnergia, number> {
  const { energia, economia, demografia } = estado;
  const { base } = energia;
  const hoy = lasQueMueven(economia, habitantes(demografia));
  const { usos } = energiaDe2010(paisDe(estado, zonasDe(estado)))!;
  const [casas, resto] = encarecida(energia).map((n) => entre(n, 0.2, 5) ** -D.precio) as [
    number,
    number,
  ];
  const renta = hoy.pib / hoy.gente / (base.pib / base.gente);
  const veces: Record<UsoEnergia, number> = {
    industria: (hoy.industria / base.industria) ** D.industria,
    servicios: (hoy.servicios / base.servicios) ** D.servicios,
    hogares: (hoy.gente / base.gente) * renta ** D.renta,
    transporte: (hoy.pib / base.pib) ** D.transporte,
    campo: (hoy.campo / base.campo) ** D.campo,
  };
  // (Los centros de datos, con los servicios.)
  const centros = energia.centros?.[0] ?? 0;
  return Object.fromEntries(
    USOS_ENERGIA.map((uso) => [
      uso,
      usos[uso] * veces[uso] * (uso === 'hogares' ? casas : resto) +
        (uso === 'servicios' ? Math.max(-0.1 * usos.servicios, centros) : 0),
    ]),
  ) as Record<UsoEnergia, number>;
}

// ── Empezar ──

/** Pone la electricidad de 2010 a los países que no la tienen (al empezar o al cargar una partida anterior). */
export function ponerEnergia({ paises }: Pick<Partida, 'paises'>): void {
  for (const [pais, estado] of Object.entries(paises)) {
    // (Guardada antes de la v0.47.0: sin la red.)
    if (estado.energia) {
      estado.energia.red ??= redDe2010(pais);
      ponerPrecio(estado.energia, pais);
    }
    if (!conInfraestructuras(estado) || estado.energia) continue;
    const de2010 = energiaDe2010(pais);
    if (!de2010) continue;
    const { economia, demografia } = estado;
    const gente = habitantes(demografia);
    const util = utiles(estado);
    const politica: Energia['politica'] = {};
    const { ayudas, sinPermiso, cierre } = config.de2010 as unknown as {
      ayudas: Record<string, PorTipo<NivelAyuda> | undefined>;
      sinPermiso: PorTipo<string[]>;
      cierre: Record<string, PorTipo<string> | undefined>;
    };
    for (const tipo of CENTRALES) {
      const suya: PoliticaCentral = {
        ...(sinPermiso[tipo]?.includes(pais) ? { sinPermiso: true } : {}),
        ...(cierre[pais]?.[tipo] ? { cierre: cierre[pais][tipo] } : {}),
        ...(ayudas[pais]?.[tipo] ? { ayuda: ayudas[pais][tipo] } : {}),
      };
      if (Object.keys(suya).length > 0) politica[tipo] = suya;
    }
    const energia: Energia = {
      base: {
        ...lasQueMueven(economia, gente),
        carga: porTipo((tipo) =>
          util[tipo] > 0 && de2010.genera[tipo] > 0
            ? cifras(de2010.genera[tipo] / TWH / util[tipo])
            : T[tipo].carga,
        ),
        coste: 0,
        margen: 0,
        local: cifras(Math.min(1.3, economia.pib / Math.max(1, gente) / C.renta) ** C.local),
      },
      demanda: de2010.demanda,
      usos: { ...de2010.usos },
      genera: { ...de2010.genera },
      compra: de2010.compra,
      falta: 0,
      coste: 0,
      margen: 0,
      hacen: {},
      politica,
      estatales: {},
      primas: {},
      puesto: [0, 0],
      red: redDe2010(pais),
    };
    estado.energia = energia;
    const hoy = producirCon(estado as EstadoConEnergia);
    energia.coste = energia.base.coste = cifras(hoy.coste);
    energia.margen = energia.base.margen = cifras(hoy.margen);
    apuntarRed(energia, hoy);
    ponerPrecio(energia, pais);
    // (Lo que ya estaban construyendo las empresas.)
    for (const tipo of CENTRALES) {
      const nivel = politica[tipo]?.ayuda ?? 0;
      const mw = (1.5 * 12 * X.conAyuda[nivel]! * de2010.demanda) / (T[tipo].carga * TWH);
      if (nivel > 0 && mw > 0.01) energia.hacen[tipo] = cifras(mw);
    }
  }
  const luces = lucesDe(paises);
  for (const [pais, una] of Object.entries(luces)) mirarLoQuePuede(luces, pais, una);
}
/** Lo que se apunta de cómo va la red. */
function apuntarRed(energia: Energia, { red }: Produccion): void {
  energia.red.atasco = cifras(red?.atasco ?? 0);
  energia.red.pierde = cifras(red?.pierde ?? 0);
  if (red?.falta) energia.red.falta = red.falta.map(cifras);
  else delete energia.red.falta;
}
const lucesDe = (paises: Partida['paises']): Record<string, Energia> =>
  Object.fromEntries(
    Object.entries(paises).flatMap(([pais, { energia }]) => (energia ? [[pais, energia]] : [])),
  );
/** Cada mes, antes que los países: lo que se compran y se venden unos a otros. */
export const intercambiar = (paises: Partida['paises']): void => mesDeIntercambios(lucesDe(paises));

// ── Las empresas ──

/** Lo que cuesta producir con una central nueva ($ de 2010 por MWh): construirla y que funcione. */
export function costeDeNueva(
  { energia }: Pick<EstadoConEnergia, 'energia'>,
  tipo: TipoCentral,
  recurso = 1,
): number {
  const carga = energia.genera[tipo] > 0 ? energia.base.carga[tipo] : T[tipo].carga;
  // (Las que queman algo se hacen para trabajar lo normal, aunque las de hoy estén paradas.)
  const horas = 8760 * recurso * (esTermica(tipo) ? Math.max(carga, T[tipo].carga) : carga);
  const caro = INFRA[tipo].dolares! * energia.base.local * (energia.tecnica?.[tipo] ?? 1);
  return (caro * C.anual) / horas + loQueQuema(energia, tipo);
}
/** Lo que les interesa un tipo (0 a 1), con las ayudas que hay. */
export function loQueInteresa(
  estado: Pick<EstadoConEnergia, 'energia'>,
  tipo: TipoCentral,
  ayuda: NivelAyuda = estado.energia.politica[tipo]?.ayuda ?? 0,
): number {
  // (Si no llega bastante combustible, nadie construye más.)
  if (!hayPara(estado.energia, tipo)) return 0;
  const { coste, margen } = estado.energia;
  const [desde, mucho] = X.escasez as [number, number];
  const escasea = 1 + (mucho - 1) * entre((desde - margen) / 0.25, 0, 1);
  // (Con un precio máximo, no cobran más.)
  const { precio } = estado.energia;
  const tope = precio?.regimen === 'maximo' ? (precio.tope ?? Infinity) : Infinity;
  const cobra = Math.min(coste * escasea, tope) + config.ayudas.niveles[ayuda]!;
  return entre((cobra / costeDeNueva(estado, tipo) - X.desde) / X.hasta, 0, 1);
}

/** El agua, el viento o el sol salen más baratos que el combustible que se quema hoy: se construyen solos. */
export function ahorranCombustible(
  { energia }: Pick<EstadoConEnergia, 'energia'>,
  tipo: TipoCentral,
): boolean {
  if (tipo !== 'hidraulica' && tipo !== 'eolica' && tipo !== 'solar') return false;
  const queman = suma(TERMICAS.map((t) => energia.genera[t]));
  if (queman < 0.08 * energia.demanda) return false;
  const cuesta = suma(TERMICAS.map((t) => energia.genera[t] * loQueQuema(energia, t))) / queman;
  return costeDeNueva({ energia }, tipo) < cuesta;
}

/** Cuánto le toca a cada región de lo que construyen las empresas. */
const REPARTO = new Map<string, PorTipo<readonly number[]>>();
function dondeConstruyen(
  estado: InfraCompleta,
  pais: string,
  tipo: TipoCentral,
): readonly number[] {
  if (tipo === 'hidraulica') return riosLibres(estado);
  let suyos = REPARTO.get(pais);
  if (!suyos) REPARTO.set(pais, (suyos = {}));
  const hecho = suyos[tipo];
  if (hecho) return hecho;
  const hay = centralesDe2010(pais, tipo);
  const n = estado.infraestructuras.redes[tipo].cap.length;
  const gente = estado.territorio
    ? Object.values(estado.territorio.regiones).map((r) => r.hab)
    : [1];
  const total = suma(gente) || 1;
  const habia = suma(hay ?? []) || 1;
  const recurso = recursoDe(pais, tipo);
  return (suyos[tipo] = Array.from({ length: n }, (_, k) => {
    const suya = (hay?.[k] ?? 0) / habia;
    if (tipo === 'nuclear' && hay) return suya;
    const viven = (gente[k] ?? 0) / total;
    return recurso
      ? (0.5 * suya + 0.5 * Math.sqrt(viven / n)) * (recurso[k] ?? 1) ** 3
      : 0.5 * suya + 0.5 * viven;
  }));
}

/** Y si a unas regiones no les llega, la mitad van a ellas (salvo las que necesitan un río). */
function dondeHaceFalta(
  estado: EstadoConEnergia,
  pais: string,
  tipo: TipoCentral,
): readonly number[] {
  const van = dondeConstruyen(estado, pais, tipo);
  const { falta } = estado.energia.red;
  if (!falta || tipo === 'hidraulica' || tipo === 'nuclear') return van;
  const [total, sin] = [suma(van) || 1, suma(falta) || 1];
  return van.map((n, k) => n / total + falta[k]! / sin);
}

/** Pone o quita megavatios de un tipo, repartidos por regiones. */
function ponerMegavatios(
  estado: InfraCompleta,
  tipo: TipoCentral,
  mw: number,
  donde: readonly number[],
): void {
  const red = estado.infraestructuras.redes[tipo];
  const total = suma(donde);
  if (!(total > 0) || !(mw > 0)) return;
  for (let k = 0; k < red.cap.length; k++) {
    const suyos = (mw * (donde[k] ?? 0)) / total;
    if (suyos < 0.005) continue;
    const antes = red.cap[k]!;
    red.cap[k] = Math.round(100 * (antes + suyos)) / 100;
    red.estado[k] =
      Math.round((100 * (red.estado[k]! * antes + 97 * suyos)) / (antes + suyos)) / 100;
  }
}

/** Los años que pasan entre dos fechas. */
const aniosEntre = (desde: string, hasta: string): number =>
  Number(hasta.slice(0, 4)) -
  Number(desde.slice(0, 4)) +
  (Number(hasta.slice(5, 7)) - Number(desde.slice(5, 7))) / 12;

/** La parte de las centrales de un tipo que cierra al año por vieja. */
export function lasQueCierran(estado: InfraCompleta, tipo: TipoCentral, fecha: string): number {
  const { vida, gracia } = T[tipo];
  if (!vida) return 0;
  const llega = entre((aniosEntre('2010-01-01', fecha) - gracia) / R.rampa, 0, 1);
  if (llega === 0) return 0;
  const { cap, estado: estados } = estado.infraestructuras.redes[tipo];
  const total = suma(cap);
  if (!(total > 0)) return 0;
  const media = suma(cap.map((n, k) => n * estados[k]!)) / total;
  const [min, max] = R.limites as [number, number];
  return (llega / vida) * entre((R.estado - media) / R.entre, min, max);
}

/** Lo que construyen y cierran las empresas en un mes. */
function mesDeEmpresas(
  estado: EstadoConEnergia,
  pais: string,
  de2010: Energia2010,
  fecha: string,
  crece: number,
): void {
  const { energia, infraestructuras: i } = estado;
  const { hacen, politica, base, estatales } = energia;
  // Acaban las que estaban haciendo.
  for (const tipo of CENTRALES) {
    const mw = hacen[tipo] ?? 0;
    if (!(mw > 0)) continue;
    const acaban = mw < 0.05 ? mw : mw / INFRA[tipo].meses;
    hacen[tipo] = cifras(mw - acaban);
    if (!(hacen[tipo]! > 0)) delete hacen[tipo];
    const hay = potenciaDe(estado, tipo);
    ponerMegavatios(estado, tipo, acaban, dondeHaceFalta(estado, pais, tipo));
    const tecnica = energia.tecnica?.[tipo];
    if (tecnica !== undefined) {
      const pagado = (energia.pagado ??= {});
      pagado[tipo] = cifras(((pagado[tipo] ?? 1) * hay + tecnica * acaban) / (hay + acaban));
    }
    // (Las ayudas se pagan por lo que producen las nuevas.)
    const nivel = politica[tipo]?.ayuda ?? 0;
    if (nivel > 0) {
      energia.primas[tipo] = Math.round(
        (energia.primas[tipo] ?? 0) +
          acaban * base.carga[tipo] * 8760 * config.ayudas.niveles[nivel]!,
      );
    }
  }
  // Cierran las viejas, y las que tienen fecha. (Si no cubren lo que cuestan, antes.)
  const pierden = Math.max(0, 1 - loQueCobran(energia) / Math.max(1, energia.coste));
  const prisa = 1 + precios.efectos.cierran * pierden;
  for (const tipo of CENTRALES) {
    const { cap } = i.redes[tipo];
    if (!cap.some((n) => n > 0)) continue;
    const { cierre } = politica[tipo] ?? {};
    const quedan = cierre ? Math.max(0, aniosEntre(fecha, cierre)) : Infinity;
    const cierra = Math.min(
      1,
      (lasQueCierran(estado, tipo, fecha) * prisa) / 12 +
        (cierre ? 1 / Math.max(1, 12 * quedan) : 0),
    );
    if (!(cierra > 0)) continue;
    for (let k = 0; k < cap.length; k++) {
      cap[k] = cierra === 1 ? 0 : Math.round(100 * cap[k]! * (1 - cierra)) / 100;
    }
    if (estatales[tipo]) estatales[tipo] = cifras(estatales[tipo] * (1 - cierra));
    if (energia.primas[tipo])
      energia.primas[tipo] = Math.round(energia.primas[tipo] * (1 - cierra));
  }
  // Empiezan otras: las que hacen falta y las que tienen ayudas.
  const [poco, mucho] = X.sobra as [number, number];
  const objetivo = entre(base.margen, poco, mucho);
  let vienen = 0;
  for (const tipo of CENTRALES) {
    if (hacen[tipo]) vienen += hacen[tipo] * maximoDeUna(energia, tipo) * TWH;
  }
  for (const o of i.obras) {
    if (o.plazas && (CENTRALES as readonly string[]).includes(o.tipo)) {
      vienen += o.plazas * maximoDeUna(energia, o.tipo as TipoCentral) * TWH;
    }
  }
  const pide = energia.demanda * (1 + X.mira * entre(crece, -0.02, 0.1)) * objetivo;
  // (Y donde no llega por las líneas, aunque en el país sobre.)
  const noLlega = energia.red.falta ? 1.3 * suma(energia.red.falta) : 0;
  const falta = Math.max(noLlega, pide - energia.margen * energia.demanda) - vienen;
  const alMes = Math.min(Math.max(0, falta) / X.reparte, X.alMes * energia.demanda);
  const total = Math.max(1e-6, suma(CENTRALES.map((tipo) => de2010.genera[tipo])));
  const pesos = porTipo((tipo) => {
    const p = politica[tipo];
    if (p?.sinPermiso || p?.cierre) return 0;
    if (tipo === 'nuclear' && !de2010.genera.nuclear && !p?.ayuda) return 0;
    if (tipo === 'hidraulica' && !(riosQueQuedan(estado) > 0)) return 0;
    const habia = de2010.genera[tipo] / total;
    const cerca = tipo === 'carbon' && habia < 0.01 ? 0.3 : 1;
    return loQueInteresa(estado, tipo) * (cerca * T[tipo].facil + X.yaHay * habia);
  });
  const todos = suma(Object.values(pesos));
  for (const tipo of CENTRALES) {
    if (!(pesos[tipo] > 0)) continue;
    const nivel = politica[tipo]?.ayuda ?? 0;
    const twh =
      (todos > 0 ? (alMes * pesos[tipo]) / todos : 0) +
      X.conAyuda[Math.max(nivel, ahorranCombustible(estado, tipo) ? 1 : 0)]! *
        loQueInteresa(estado, tipo) *
        energia.demanda;
    let mw = twh / (maximoDeUna(energia, tipo) * TWH);
    if (tipo === 'hidraulica') mw = Math.min(mw, riosQueQuedan(estado));
    if (mw > 1e-4) hacen[tipo] = cifras((hacen[tipo] ?? 0) + mw);
  }
}
const riosQueQuedan = (estado: EstadoConEnergia): number =>
  Math.max(0, suma(riosLibres(estado)) - (estado.energia.hacen.hidraulica ?? 0));
/** Lo más que trabaja una nueva: las que queman algo, casi siempre; las demás, lo que dan de sí. */
const maximoDeUna = ({ base }: Pick<Energia, 'base'>, tipo: TipoCentral): number =>
  esTermica(tipo) ? maximoDe(tipo, base.carga[tipo]) : base.carga[tipo];

// ── Cada mes ──

/** Lo que le da al Estado lo que ha construido ($ de hoy al año): lo que vende menos lo que cuesta producirlo. */
export function loQueGanaElEstado({
  energia,
  infraestructuras: i,
  economia,
}: EstadoConEnergia): number {
  let gana = 0;
  for (const [tipo, mw] of Object.entries(energia.estatales) as [TipoCentral, number][]) {
    const hay = suma(i.redes[tipo].cap);
    if (!(hay > 0)) continue;
    const da = (energia.genera[tipo] * Math.min(mw, hay)) / hay;
    gana += 1e6 * da * (C.venta * loQueCobran(energia) - loQueQuema(energia, tipo));
  }
  return gana * economia.nivelPrecios;
}
/** Lo que ganaría al año el Estado con unos megavatios nuevos ($ de hoy; negativo, lo que pierde). */
export const loQueGanaria = (
  { energia, economia }: Pick<EstadoConEnergia, 'energia' | 'economia'>,
  tipo: TipoCentral,
  mw: number,
): number =>
  mw *
  energia.base.carga[tipo] *
  8760 *
  (C.venta * loQueCobran(energia) - loQueQuema(energia, tipo)) *
  economia.nivelPrecios;
/** Los megavatios que hacen falta de media para lo que se gasta. */
export const mediaDe = ({ energia }: Pick<EstadoConEnergia, 'energia'>): number =>
  energia.demanda / TWH;
/** Lo que cuestan al año las ayudas ($ de hoy). */
export const costeDeLasAyudas = ({ energia, economia }: EstadoConEnergia): number =>
  suma(Object.values(energia.primas)) * economia.nivelPrecios;

/** Pone lo que se produce hoy en el país, y lo que cuesta. */
export function mirarEnergia(estado: EstadoConEnergia, unMes = false): void {
  const { energia, infraestructuras: i, presupuesto } = estado;
  const hoy = producirCon(estado);
  for (const tipo of CENTRALES) {
    energia.genera[tipo] = cifras(hoy.genera[tipo]);
    i.usan[tipo] = Math.round((10 * hoy.genera[tipo]) / TWH) / 10;
  }
  energia.compra = cifras(hoy.compra);
  energia.falta = cifras(hoy.falta);
  energia.coste = cifras(hoy.coste);
  energia.margen = cifras(hoy.margen);
  apuntarRed(energia, hoy);
  mirarPrecio(energia);
  if (hoy.red && unMes) reforzar(estado, hoy.red.reparto, inversionEn(estado, 'lineas'));
  const gasto = Math.round(
    costeDeLasAyudas(estado) -
      loQueGanaElEstado(estado) +
      pagaDeMas(energia) * estado.economia.nivelPrecios +
      (energia.gastoCombustibles ?? 0) +
      gastoEnResiduos(energia),
  );
  if (gasto) presupuesto.transversales.energia = gasto;
  else delete presupuesto.transversales.energia;
}

/** Pasa un mes. `crece`: lo que crece al año la demanda que esperan las empresas. */
export function mesDeEnergia(estado: EstadoConEnergia, fecha: string, crece: number): void {
  const { energia, economia } = estado;
  const zonas = zonasDe(estado);
  const pais = paisDe(estado, zonas);
  const de2010 = energiaDe2010(pais);
  if (!de2010) return;
  // La demanda.
  const meta = demandaDeHoy(estado);
  for (const uso of USOS_ENERGIA) {
    energia.usos[uso] = cifras(energia.usos[uso] + (meta[uso] - energia.usos[uso]) / D.meses);
  }
  energia.demanda = cifras(suma(Object.values(energia.usos)));
  // (Las ayudas duran unos años.)
  for (const [tipo, pagan] of Object.entries(energia.primas) as [TipoCentral, number][]) {
    const queda = Math.round(pagan * (1 - 1 / (12 * config.ayudas.anios)));
    if (queda > 0) energia.primas[tipo] = queda;
    else delete energia.primas[tipo];
  }
  mesDeEmpresas(estado, pais, de2010, fecha, crece);
  mirarEnergia(estado, true);
  // Lo que nota la economía.
  const [min, max] = E.limites as [number, number];
  const metas = [
    -E.coste * Math.log2(entre(encarecida(energia)[1], 0.3, 6)),
    (-E.falta * corteDe(energia).produccion * energia.falta) / Math.max(1e-6, energia.demanda),
  ] as const;
  const antes = energia.puesto;
  const ahora = antes.map((n, k) => {
    const va = entre(metas[k]!, min, max);
    return Math.round(1e7 * (n + (va - n) / E.meses[k]!)) / 1e7;
  }) as [number, number];
  const era = 1 + antes[0] + antes[1];
  const es = 1 + ahora[0] + ahora[1];
  if (Math.abs(es - era) > 2e-6) {
    golpear(economia, { capital: 0, productividad: es / era - 1, trabajo: 0 });
    energia.puesto = ahora;
  }
}

/** Lo que cuesta construir la solar y la eólica, según la que hay en el mundo frente a la de 2010. */
export function avanzarLaTecnica(paises: Partida['paises']): void {
  const suyos = Object.entries(paises).filter(
    (par): par is [string, EstadoConEnergia & (typeof par)[1]] => conEnergia(par[1]),
  );
  for (const [tipo, { aprende, minimo }] of Object.entries(config.tecnica) as [
    'solar' | 'eolica',
    { aprende: number; minimo: number },
  ][]) {
    let hoy = 0;
    let era = 0;
    for (const [pais, estado] of suyos) {
      hoy += potenciaDe(estado, tipo);
      era += suma(centralesDe2010(pais, tipo) ?? []);
    }
    const cuesta = cifras(entre((hoy / Math.max(1, era)) ** -aprende, minimo, 1));
    for (const [, { energia }] of suyos) (energia.tecnica ??= {})[tipo] = cuesta;
  }
}
