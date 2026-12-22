/**
 * El banco central (Fase 26; decisiones del jugador, 22/12/2026, GDD 6.1).
 *
 * - Cada país con moneda propia tiene su banco central. Los de una unión monetaria comparten uno (el
 *   BCE, los 16 del euro), y los que usan la moneda de otro siguen al suyo, sin voto.
 * - Se reúne el día 1 de cada mes. Si es independiente, sigue una regla (la inflación, el paro y el
 *   perfil de su gobernador). En una unión votan los miembros, cada uno según lo que le conviene.
 *   Si lo controla el Gobierno, decide el Gobierno: el jugador en su país y la IA en los demás.
 * - Los tipos reales por encima de los neutrales frenan los precios, la inversión y el consumo, con
 *   retraso (src/sim/economia.ts), y encarecen la deuda nueva (src/sim/deuda.ts).
 * - La credibilidad sube si la inflación cumple el objetivo y baja si no. Con ella, la inflación
 *   esperada vuelve al objetivo; sin ella, no. Nada de esto es gratis.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/banco-central.json.
 */
import { conDatos, servicioDe, type PaisConDatos } from './acontecimientos';
import { crearAzar, type Azar } from './azar';
import config from './config/banco-central.json';
import { paroCiclico, pibNominal, type EconomiaPais } from './economia';
import { sumarMeses } from './efectos';
import { institucionesDe2010 } from './instituciones';
import type { Sistema } from './motor';
import type { EstadoPais, Partida } from './partida';
import { totalGastos } from './presupuesto';

/** Cómo es un gobernador: qué le preocupa más. */
export type Perfil = keyof typeof config.perfiles;
export const PERFILES = Object.keys(config.perfiles) as Perfil[];

/** Las uniones monetarias, por su moneda. */
export type Union = keyof typeof config.uniones;
export const UNIONES = Object.keys(config.uniones) as Union[];

/** Lo que vota un miembro: subir (1), mantener (0) o bajar (−1). */
export type Sentido = -1 | 0 | 1;

/** Cómo fue la última reunión de una unión. */
export interface Reunion {
  fecha: string;
  /** Parte de los votos (tanto por uno) que quería cada cosa. */
  subir: number;
  mantener: number;
  bajar: number;
  /** Lo que votó cada miembro, y el comité ejecutivo. */
  votos: Record<string, Sentido>;
  ejecutivo: Sentido;
}

export interface BancoCentral {
  /** Tipo de interés oficial (%), y el del 1 de enero de 2010. */
  tipo: number;
  tipo2010: number;
  /** Objetivo de inflación (%). */
  objetivo: number;
  /** De 0 a 1. */
  credibilidad: number;
  independiente: boolean;
  gobernador: { perfil: Perfil; hasta: string };
  /** Lo que el tipo de 2010 se apartaba de la regla (puntos): se va apagando. */
  ajuste: number;
  /** Lo que un gobierno de la IA se aparta este año de lo que toca (puntos). */
  desvio: number;
  /** El último cambio de los tipos. */
  ultimo: { fecha: string; de: number } | null;
  /** El tipo de cada mes desde que empezó la partida (para los gráficos). */
  serie: number[];
  /** Dinero creado cada mes (tanto por uno del PIB), en los últimos doce. */
  creado: { fecha: string; parte: number }[];
  /** Última reunión de una unión, con sus votos. */
  reunion?: Reunion;
}

/** Los bancos centrales de la partida: por país o por unión («EUR»). */
export type Bancos = Record<string, BancoCentral>;

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const aPaso = (n: number): number => Math.round(n / config.paso) * config.paso;

// ── De quién es la moneda ──

const unionDe = new Map<string, Union>(
  UNIONES.flatMap((union) => config.uniones[union].miembros.map((id) => [id, union] as const)),
);
const sigueA = new Map<string, string>(
  Object.entries(config.siguen).flatMap(([banco, ids]) => ids.map((id) => [id, banco] as const)),
);

/** La unión monetaria a la que pertenece un país (con voto), o null. */
export const unionDelPais = (pais: string): Union | null => unionDe.get(pais) ?? null;

export const miembrosDe = (union: Union): readonly string[] => config.uniones[union].miembros;

export const esUnion = (banco: string): banco is Union => banco in config.uniones;

/** Qué papel tiene un país en su política monetaria. */
export type Papel = 'propio' | 'union' | 'sigue';

/** El banco central que fija los tipos de un país («ESP» → «EUR»). */
export const bancoDelPais = (pais: string): string => unionDe.get(pais) ?? sigueA.get(pais) ?? pais;

export const papelDe = (pais: string): Papel =>
  unionDe.has(pais) ? 'union' : sigueA.has(pais) ? 'sigue' : 'propio';

// ── Al empezar ──

const norma = (economia: EconomiaPais): number => config.norma[economia.nivelRenta];

/** El objetivo de inflación de 2010 (%). */
export function objetivoDe2010(pais: string, economia: EconomiaPais): number {
  const sabido = (config.objetivos as Record<string, number>)[pais];
  if (sabido !== undefined) return sabido;
  const inflacion = economia.inflacion * 100;
  const base = norma(economia);
  return Math.round((base + config.objetivoExceso * Math.max(0, inflacion - base)) * 2) / 2;
}

/** El tipo oficial de 2010 (%). */
export function tipoDe2010(pais: string, economia: EconomiaPais): number {
  const sabido = (config.tipos as Record<string, number>)[pais];
  if (sabido !== undefined) return sabido;
  const inflacion = Math.max(0, economia.inflacion * 100);
  return aPaso(
    entre(
      config.neutral[economia.nivelRenta] + config.parteInflacion * inflacion,
      config.paso,
      config.tipoInicialMaximo,
    ),
  );
}

function credibilidadDe2010(pais: string, estado: EstadoPais, independiente: boolean): number {
  const c = config.credibilidad;
  const inflacion = Math.abs(estado.economia!.inflacion * 100);
  return entre(
    c.base +
      c.instituciones * institucionesDe2010(pais, estado.mercado) +
      (independiente ? c.independencia : -c.independencia) -
      c.porPunto * Math.max(0, inflacion - c.inflacionSana),
    c.minimo,
    c.maximo,
  );
}

/** Algo siempre igual para cada país (sin gastar el azar de la partida): de 0 a 1. */
const suerteDe = (texto: string): number =>
  crearAzar(
    [...texto].reduce((n, letra) => (n * 31 + letra.charCodeAt(0)) % 2 ** 31, 7),
  ).siguiente();

/** Un perfil cualquiera, según lo que pesa cada uno. */
export function perfilAlAzar(suerte: number): Perfil {
  const total = PERFILES.reduce((suma, p) => suma + config.perfiles[p].peso, 0);
  let resto = suerte * total;
  for (const perfil of PERFILES) {
    resto -= config.perfiles[perfil].peso;
    if (resto < 0) return perfil;
  }
  return PERFILES.at(-1)!;
}

const nuevo = (
  tipo: number,
  objetivo: number,
  datos: Pick<BancoCentral, 'credibilidad' | 'independiente' | 'gobernador'>,
): BancoCentral => ({
  tipo,
  tipo2010: tipo,
  objetivo,
  ...datos,
  ajuste: 0,
  desvio: 0,
  ultimo: null,
  serie: [tipo],
  creado: [],
});

/** Los países de la partida que tienen un banco, con su economía. */
const conEconomia = (partida: Partida): [string, PaisConDatos][] =>
  Object.entries(partida.paises).filter((par): par is [string, PaisConDatos] => conDatos(par[1]));

/**
 * Pone los bancos centrales de una partida (nueva o guardada antes de la v0.27.0): los tipos de 2010
 * y, en cada economía, su política monetaria.
 */
export function ponerBancos(
  partida: Partida,
  regimenes: Readonly<Record<string, { regimen: string | null } | undefined>> = {},
): void {
  const bancos: Bancos = {};
  for (const union of UNIONES) {
    const u = config.uniones[union];
    bancos[union] = nuevo(u.tipo, u.objetivo, {
      credibilidad: u.credibilidad,
      independiente: true,
      gobernador: { perfil: u.perfil as Perfil, hasta: u.mandato },
    });
  }
  for (const [pais, estado] of conEconomia(partida)) {
    if (papelDe(pais) !== 'propio') continue;
    const independiente =
      !config.sinIndependencia.includes(pais) &&
      !config.regimenesSinIndependencia.includes(regimenes[pais]?.regimen ?? '');
    const mandato = Math.floor(suerteDe(`${pais}-mandato`) * config.mandatoAnios * 12);
    bancos[pais] = nuevo(tipoDe2010(pais, estado.economia), objetivoDe2010(pais, estado.economia), {
      credibilidad: credibilidadDe2010(pais, estado, independiente),
      independiente,
      gobernador: {
        perfil: perfilAlAzar(suerteDe(`${pais}-perfil`)),
        hasta: sumarMeses('2010-07-01', mandato),
      },
    });
  }
  partida.bancos = bancos;
  for (const [pais, estado] of conEconomia(partida)) {
    const banco = bancos[bancoDelPais(pais)];
    if (!banco) continue;
    const { economia } = estado;
    const neutral = config.neutral[economia.nivelRenta];
    economia.monetaria = {
      tipo: banco.tipo,
      tipo2010: banco.tipo,
      neutral,
      // (Con «+ 0», para que no quede un −0, que no se guarda igual.)
      base:
        config.yaNotado[economia.nivelRenta] *
          (banco.tipo - economia.inflacionEsperada * 100 - neutral) +
        0,
      efecto: 0,
      objetivo: banco.objetivo,
      credibilidad: banco.credibilidad,
    };
  }
  // Los bancos que siguen la regla empiezan en su tipo de 2010 y se acercan a ella poco a poco.
  for (const [id, banco] of Object.entries(bancos)) {
    const situacion = situacionDe(partida, id);
    if (situacion) banco.ajuste = banco.tipo - tipoDeLaRegla(banco, situacion);
  }
}

export const faltanBancos = (partida: Partida): boolean => !partida.bancos;

// ── Lo que pide la regla ──

/** Lo que mira un banco central (en %). */
export interface Situacion {
  esperada: number;
  inflacion: number;
  /** Paro por encima del estructural (puntos). */
  paro: number;
  neutral: number;
}

const situacionDelPais = (economia: EconomiaPais): Situacion => ({
  esperada: economia.inflacionEsperada * 100,
  inflacion: economia.inflacion * 100,
  paro: paroCiclico(economia) * 100,
  neutral: config.neutral[economia.nivelRenta],
});

/** Lo que pesa cada miembro de una unión: su economía (tanto por uno, sin el comité ejecutivo). */
export function pesosDe(partida: Partida, union: Union): Record<string, number> {
  const pares = miembrosDe(union).flatMap((id) => {
    const economia = partida.paises[id]?.economia;
    return economia ? [[id, pibNominal(economia)] as const] : [];
  });
  const total = pares.reduce((suma, [, pib]) => suma + pib, 0);
  return Object.fromEntries(pares.map(([id, pib]) => [id, total > 0 ? pib / total : 0]));
}

/** La situación que mira un banco: la de su país o la media de su unión. Null, si no hay datos. */
export function situacionDe(partida: Partida, banco: string): Situacion | null {
  if (!esUnion(banco)) {
    const economia = partida.paises[banco]?.economia;
    return economia ? situacionDelPais(economia) : null;
  }
  const pesos = Object.entries(pesosDe(partida, banco));
  if (pesos.length === 0) return null;
  const media: Situacion = { esperada: 0, inflacion: 0, paro: 0, neutral: 0 };
  for (const [id, peso] of pesos) {
    const s = situacionDelPais(partida.paises[id]!.economia!);
    for (const k of Object.keys(media) as (keyof Situacion)[]) media[k] += peso * s[k];
  }
  return media;
}

/** El tipo (%) que pide la regla en una situación, según el objetivo y el perfil del gobernador. */
export function tipoDeLaRegla(
  banco: Pick<BancoCentral, 'objetivo' | 'gobernador' | 'ajuste'>,
  s: Situacion,
): number {
  const perfil = config.perfiles[banco.gobernador.perfil];
  const inflacion = (s.inflacion + s.esperada) / 2;
  return (
    s.neutral +
    s.esperada +
    perfil.inflacion * (inflacion - banco.objetivo) -
    perfil.paro * s.paro +
    perfil.sesgo +
    banco.ajuste
  );
}

/** Cuánto se mueven los tipos en una reunión para acercarse a los deseados (puntos). */
export function movimiento(
  banco: Pick<BancoCentral, 'tipo' | 'ultimo'>,
  deseado: number,
  fecha: string,
): number {
  const distancia = entre(deseado, config.minimo, config.maximo) - banco.tipo;
  if (Math.abs(distancia) < config.margen) return 0;
  const reciente =
    banco.ultimo !== null && fecha < sumarMeses(banco.ultimo.fecha, config.mesesEntreCambios);
  if (reciente && Math.abs(distancia) < config.distanciaDoble) return 0;
  const tope = Math.max(
    config.paso * (Math.abs(distancia) > config.distanciaDoble ? 2 : 1),
    aPaso(config.parteDelTipo * banco.tipo),
  );
  const cambio = Math.max(config.paso, aPaso(Math.min(Math.abs(distancia), tope)));
  return Math.sign(distancia) * cambio;
}

/** Pone un tipo nuevo (dentro de sus límites) y lo anota. */
export function ponerTipo(banco: BancoCentral, tipo: number, fecha: string): void {
  const nuevoTipo = entre(Math.round(tipo * 100) / 100, config.minimo, config.maximo);
  if (nuevoTipo === banco.tipo) return;
  banco.ultimo = { fecha, de: banco.tipo };
  banco.tipo = nuevoTipo;
}

// ── Las uniones: cada miembro vota lo suyo ──

/** Lo que le conviene a un miembro de una unión (puntos que cambiaría los tipos). */
export function deseoDelMiembro(partida: Partida, union: Union, pais: string): number {
  const banco = partida.bancos?.[union];
  const economia = partida.paises[pais]?.economia;
  if (!banco || !economia) return 0;
  return tipoDeLaRegla(banco, situacionDelPais(economia)) - banco.tipo;
}

const sentidoDe = (deseo: number, tipo: number): Sentido => {
  if (deseo >= config.margen) return 1;
  // (Con los tipos en el mínimo, no se puede pedir una bajada.)
  return deseo <= -config.margen && tipo > config.minimo ? -1 : 0;
};

/** Cómo votaría hoy una unión; «posturas»: lo que votan algunos en lugar de lo que les conviene. */
export function votarTipos(
  partida: Partida,
  union: Union,
  posturas: Readonly<Record<string, Sentido>> = {},
): Omit<Reunion, 'fecha'> {
  const banco = partida.bancos![union]!;
  const { ejecutivo: parte } = config.uniones[union];
  const situacion = situacionDe(partida, union)!;
  const ejecutivo = sentidoDe(tipoDeLaRegla(banco, situacion) - banco.tipo, banco.tipo);
  const votos: Record<string, Sentido> = {};
  const suma = { subir: 0, mantener: 0, bajar: 0 };
  const cual = { [1]: 'subir', [0]: 'mantener', [-1]: 'bajar' } as const;
  for (const [id, peso] of Object.entries(pesosDe(partida, union))) {
    const voto = posturas[id] ?? sentidoDe(deseoDelMiembro(partida, union, id), banco.tipo);
    votos[id] = voto;
    suma[cual[voto]] += peso * (1 - parte);
  }
  suma[cual[ejecutivo]] += parte;
  return { ...suma, votos, ejecutivo };
}

/** Lo que sale de una votación: para mover los tipos hace falta más de la mitad de los votos. */
export const resultadoDeLaVotacion = (votos: Pick<Reunion, 'subir' | 'bajar'>): Sentido =>
  votos.subir > 0.5 ? 1 : votos.bajar > 0.5 ? -1 : 0;

/** La reunión de una unión: se vota y se mueven los tipos (o no). */
export function reunirUnion(
  partida: Partida,
  union: Union,
  fecha: string,
  posturas: Readonly<Record<string, Sentido>> = {},
): Reunion | null {
  const banco = partida.bancos?.[union];
  const situacion = situacionDe(partida, union);
  if (!banco || !situacion) return null;
  const votacion = votarTipos(partida, union, posturas);
  const sentido = resultadoDeLaVotacion(votacion);
  const reunion: Reunion = { fecha, ...votacion };
  banco.reunion = reunion;
  if (sentido !== 0) {
    // Más deprisa, si lo que pide la regla para el conjunto queda lejos en ese sentido.
    const distancia = (tipoDeLaRegla(banco, situacion) - banco.tipo) * sentido;
    const pasos = distancia > config.distanciaDoble ? 2 : 1;
    ponerTipo(banco, banco.tipo + sentido * pasos * config.paso, fecha);
  }
  return reunion;
}

// ── La credibilidad y el dinero nuevo ──

/** Un mes de la credibilidad: sube si la inflación cumple el objetivo y baja si no. */
export function avanzarCredibilidad(banco: BancoCentral, inflacion: number): void {
  const c = config.credibilidad;
  const desvio = inflacion - banco.objetivo;
  const falta =
    desvio > 0
      ? c.porDesvio * Math.max(0, desvio - c.margen)
      : c.porDefecto * Math.max(0, -desvio - c.margen);
  const meta = Math.max(
    c.minimo,
    (banco.independiente ? c.topeIndependiente : c.topeGobierno) - falta,
  );
  banco.credibilidad += (meta - banco.credibilidad) * (1 - Math.pow(0.5, 1 / c.meses));
}

/** Cambia la credibilidad de golpe (puntos de 0 a 1). */
export function cambiarCredibilidad(banco: BancoCentral, cambio: number): void {
  const { minimo, maximo } = config.credibilidad;
  banco.credibilidad = entre(banco.credibilidad + cambio, minimo, maximo);
}

/** Lo creado en los últimos doce meses (tanto por uno del PIB). */
export const creadoEnUnAnio = (banco: BancoCentral, fecha: string): number =>
  banco.creado.reduce(
    (total, { fecha: de, parte }) => total + (de > sumarMeses(fecha, -12) ? parte : 0),
    0,
  );

/** Lo que subirían los precios (tanto por uno) al crear una parte del PIB en dinero. */
export function preciosDelDinero(banco: BancoCentral, parte: number, fecha: string): number {
  const d = config.dinero;
  const repetido = 1 + d.repetir * creadoEnUnAnio(banco, fecha);
  return parte * (d.precios + d.sinCredibilidad * (1 - banco.credibilidad)) * repetido;
}

/** Lo más que se puede crear en un mes (dólares), contando lo que ya se ha creado en él. */
export function dineroPosible(banco: BancoCentral, economia: EconomiaPais, fecha: string): number {
  const mes = fecha.slice(0, 7);
  const usado = banco.creado
    .filter((c) => c.fecha.slice(0, 7) === mes)
    .reduce((total, c) => total + c.parte, 0);
  return Math.max(0, config.dinero.maximoAlMes - usado) * pibNominal(economia);
}

/**
 * Crear dinero: llega ya a la tesorería y, después, a los precios. Resta credibilidad. Devuelve lo
 * creado (dólares).
 */
export function crearDinero(
  estado: EstadoPais,
  banco: BancoCentral,
  importe: number,
  fecha: string,
): number {
  const { economia } = estado;
  if (!economia || banco.independiente || !(importe > 0)) return 0;
  const creado = Math.min(importe, dineroPosible(banco, economia, fecha));
  const pib = pibNominal(economia);
  if (creado <= 0 || pib <= 0) return 0;
  const parte = creado / pib;
  const precios = preciosDelDinero(banco, parte, fecha);
  const { enseguida, credibilidad } = config.dinero;
  economia.inflacionEsperada += precios * enseguida;
  economia.preciosPendientes = (economia.preciosPendientes ?? 0) + precios * (1 - enseguida);
  cambiarCredibilidad(banco, -credibilidad * parte);
  banco.creado = [
    ...banco.creado.filter((c) => c.fecha > sumarMeses(fecha, -12)),
    { fecha, parte },
  ];
  estado.tesoreria += creado;
  return creado;
}

// ── La IA ──

/** Cada enero, un gobierno de la IA puede dejar los tipos por debajo de lo que toca. */
export function desvioDeLaIa(estado: EstadoPais, azar: Azar): number {
  const { ia } = config;
  const malo =
    Math.max(ia.maloMinimo, ia.malo - (ia.maloPorServicio * servicioDe(estado, 'economia')) / 100) +
    (estado.popularidad < ia.impopular ? ia.maloImpopular : 0);
  if (!azar.probabilidad(malo)) return 0;
  const [min, max] = ia.desvio as [number, number];
  const inflacion = Math.max(0, (estado.economia?.inflacion ?? 0) * 100);
  return -(min + azar.siguiente() * (max - min + ia.desvioPorInflacion * inflacion));
}

/** Sin dinero y sin quien le preste, un gobierno de la IA crea dinero para pagar. */
function dineroDeLaIa(estado: PaisConDatos, banco: BancoCentral, fecha: string, azar: Azar): void {
  const { ia } = config;
  const apurado =
    estado.mercado?.cerrado ||
    (estado.tesoreria < (ia.mesesTesoreria * totalGastos(estado.presupuesto)) / 12 &&
      (estado.mercado?.prima ?? 0) >= ia.primaMinima);
  if (!apurado || estado.mercado?.programa?.tipo === 'fmi' || !azar.probabilidad(ia.crear)) return;
  const [min, max] = ia.crearParte as [number, number];
  const parte = min + azar.siguiente() * (max - min);
  crearDinero(estado, banco, parte * pibNominal(estado.economia), fecha);
}

// ── Cada mes ──

/** Un mes de un banco central de un país: decide (si le toca a él o a la IA). */
export function reunirBanco(
  banco: BancoCentral,
  situacion: Situacion,
  fecha: string,
  decide: boolean,
): void {
  if (!decide) return;
  const deseado = tipoDeLaRegla(banco, situacion) + (banco.independiente ? 0 : banco.desvio);
  ponerTipo(banco, banco.tipo + movimiento(banco, deseado, fecha), fecha);
}

/** Lleva los tipos de su banco a la economía de un país. */
export function llevarTipos(economia: EconomiaPais, banco: BancoCentral, enUnion: boolean): void {
  const m = economia.monetaria;
  if (!m) return;
  m.tipo = banco.tipo;
  m.objetivo = banco.objetivo;
  m.credibilidad = banco.credibilidad * (enUnion ? config.anclaUnion : 1);
}

/**
 * Un mes del banco de un país en una previsión, sin azar: si es independiente, decide; si no, deja
 * los tipos como están. (En una unión, también: depende de los demás.)
 */
export function preverMes(
  pais: string,
  banco: BancoCentral,
  economia: EconomiaPais,
  fecha: string,
): void {
  const propio = papelDe(pais) === 'propio';
  if (propio) {
    reunirBanco(banco, situacionDelPais(economia), fecha, banco.independiente);
    avanzarCredibilidad(banco, economia.inflacion * 100);
  }
  llevarTipos(economia, banco, !propio);
}

/** Sistema del banco central: cada mes, antes de la economía. */
export const sistemaBancoCentral: Sistema = (pasos, partida, azar) => {
  for (const paso of pasos) {
    if (paso.ritmo !== 'mensual' || !partida.bancos) continue;
    const { fecha } = paso;
    for (const [id, banco] of Object.entries(partida.bancos)) {
      const situacion = situacionDe(partida, id);
      if (!situacion) continue;
      banco.ajuste *= Math.pow(0.5, 1 / config.mesesAjuste);
      // Al acabar el mandato, otro gobernador.
      if (fecha >= banco.gobernador.hasta) {
        banco.gobernador = {
          perfil: perfilAlAzar(azar.siguiente()),
          hasta: sumarMeses(banco.gobernador.hasta, 12 * config.mandatoAnios),
        };
      }
      if (esUnion(id)) reunirUnion(partida, id, fecha);
      else {
        const estado = partida.paises[id];
        const delJugador = id === partida.jugador.paisId;
        if (!banco.independiente && !delJugador && conDatos(estado)) {
          if (fecha.slice(5, 7) === '01') banco.desvio = desvioDeLaIa(estado, azar);
          dineroDeLaIa(estado, banco, fecha, azar);
        }
        reunirBanco(banco, situacion, fecha, banco.independiente || !delJugador);
      }
      avanzarCredibilidad(banco, situacion.inflacion);
      banco.serie.push(banco.tipo);
    }
    for (const [pais, estado] of conEconomia(partida)) {
      const banco = partida.bancos[bancoDelPais(pais)];
      if (banco) llevarTipos(estado.economia, banco, papelDe(pais) !== 'propio');
    }
  }
};
