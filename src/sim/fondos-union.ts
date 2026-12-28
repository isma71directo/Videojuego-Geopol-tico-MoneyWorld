/**
 * Los fondos de la Unión Europea (Fase 62, tarea f62-t1): cada miembro paga su parte y le toca otra, que se reparte entre el campo,
 * las regiones con menos renta, las obras y la formación. Para usarlos hay que poner también dinero propio; con más dinero propio se
 * usan más. Lo que se nota se mide frente a 2010: lo que ya había entonces está en las cuentas de cada país. El límite de gasto
 * está en limite-gasto.ts. Motor puro, sin interfaz; parámetros en config/fondos-union.json.
 */
import {
  avisar,
  cambiarPopularidad,
  conDatos,
  type Acontecimiento,
  type PaisConDatos,
} from './acontecimientos';
import type { Azar } from './azar';
import config from './config/fondos-union.json';
import {
  cambiarEmpleo,
  golpear,
  moverSectores,
  pibNominal,
  produccion,
  SECTORES,
} from './economia';
import { sumarDias, sumarMeses } from './efectos';
import { pesoEnElMundo } from './imagen';
import type { ExpedienteGasto } from './limite-gasto';
import { losQueMasPesan } from './miembros-organizaciones';
import { corrupcionDe } from './obras-publicas';
import { esMiembro, miembrosDe } from './organizaciones';
import type { EstadoPais, Partida } from './partida';
import { habitantesDe } from './presupuesto';
import { conTerritorio } from './regiones';
import { apuntarEntre, relacionEntre } from './relaciones';
import relaciones from './config/relaciones.json';
import { anotarDiplomacia, enLaImagen } from './visitas';

export const PROGRAMAS_UE = ['campo', 'regiones', 'obras', 'formacion'] as const;
export type ProgramaUe = (typeof PROGRAMAS_UE)[number];
export type RepartoUe = Record<ProgramaUe, number>;
/** Cuánto dinero propio se pone: lo justo, lo normal o todo lo que haga falta. */
export type NivelPropia = 0 | 1 | 2;
export const NIVELES_PROPIA: readonly NivelPropia[] = [0, 1, 2];
export const SALIDAS_MAL_USO = ['devuelve', 'recurre'] as const;
export type SalidaMalUso = (typeof SALIDAS_MAL_USO)[number];
export const TRATOS_UE = ['recibe', 'aporta'] as const;
export type TratoUe = (typeof TRATOS_UE)[number];

const { propia: N, reparto: R, efectos: E, mal: M, trato: T, reglas: G } = config;
const TOCABA = config.recibe2010 as Readonly<Record<string, number>>;
export const REPARTO_2010 = R.de2010 as Readonly<RepartoUe>;
export const LIMITES_REPARTO = R.limites as unknown as Readonly<
  Record<ProgramaUe, readonly [number, number]>
>;
export const PASO_REPARTO = R.paso;

/** Lo que un país tiene con la Unión. (Se guarda también al salir: lo que se pierde se nota poco a poco.) */
export interface FondosUe {
  /** El reparto entre los programas (%). */
  reparto: RepartoUe;
  propia: NivelPropia;
  /** Hasta cuándo no se puede volver a repartir. */
  hasta?: string;
  /** Lo que se gastaba en 2010 en cada programa y lo que costaba (partes de lo que produce). */
  base: RepartoUe & { cuesta: number };
  /** Lo que ya se nota de cada programa, frente a 2010 (partes de lo que produce, al año). */
  va: RepartoUe;
  /** Lo que se retiene: qué parte y hasta cuándo. */
  retiene?: { parte: number; hasta: string };
  /** Dinero mal usado: lo que se reclama (dólares) y hasta cuándo se puede decidir. */
  mal?: { dinero: number; hasta: string };
  /** Lo que se ha conseguido para el próximo reparto (o para el de ahora), o lo que se ha pedido y no se ha dado. */
  trato?: { que: TratoUe; si: boolean; desde: string };
  /** El límite de gasto (limite-gasto.ts). */
  gasto?: ExpedienteGasto;
}
type ConFondos = PaisConDatos & { fondos: FondosUe };
export const conFondos = (estado: EstadoPais | undefined): estado is ConFondos =>
  conDatos(estado) && estado.fondos !== undefined;

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const NADA = (): RepartoUe => ({ campo: 0, regiones: 0, obras: 0, formacion: 0 });
const cada = (f: (x: ProgramaUe) => number): RepartoUe =>
  Object.fromEntries(PROGRAMAS_UE.map((x) => [x, f(x)])) as RepartoUe;
const VECES = relaciones.partes.recuerdos.veces;

// ── Lo que se paga y lo que toca ──

const DIAS_REPARTO = Object.keys(config.repartos).sort();
/** El próximo reparto entre los países. */
export const proximoReparto = (fecha: string): string | null =>
  DIAS_REPARTO.find((x) => x > fecha) ?? null;
/** Cuánto cuentan ya las reglas (y no lo que había en 2010). */
const cuentanLasReglas = (fecha: string): number =>
  config.repartos[DIAS_REPARTO.findLast((x) => x <= fecha) as keyof typeof config.repartos] ?? 0;
const porHabitante = (estado: PaisConDatos): number =>
  pibNominal(estado.economia) / Math.max(1, habitantesDe(estado));
const pesaElCampo = ({ economia }: PaisConDatos): number =>
  produccion(economia.sectores.agricultura) /
  Math.max(
    1,
    SECTORES.reduce((t, s) => t + produccion(economia.sectores[s]), 0),
  );

/** Lo que toca a cada miembro si lo usa todo (partes de lo que produce), en un reparto (y con otro más, si se pide). */
export function repartoEntrePaises(
  partida: Partida,
  fecha = partida.fecha,
  con: readonly string[] = [],
): Record<string, number> {
  const suyos = [...miembrosDe(partida, 'ue'), ...con].flatMap((id) => {
    const estado = partida.paises[id];
    return conDatos(estado) ? [[id, estado] as const] : [];
  });
  const cuentan = cuentanLasReglas(fecha);
  const pib = suyos.reduce((t, [, x]) => t + pibNominal(x.economia), 0);
  const media =
    pib /
    Math.max(
      1,
      suyos.reduce((t, [, x]) => t + habitantesDe(x), 0),
    );
  const reglas = suyos.map(([, x]) => {
    const rica = porHabitante(x) / media;
    return entre(
      G.fijo +
        G.campo * (pesaElCampo(x) / G.media) ** G.campoCurva +
        G.pobre * Math.max(0, G.techo / Math.max(0.05, rica) - 1),
      0,
      G.maximo,
    );
  });
  // (Entre todos no se puede recibir más de lo que se paga.)
  const total = suyos.reduce((t, [, x], i) => t + reglas[i]! * pibNominal(x.economia), 0);
  const ajuste = (config.aporta * pib) / Math.max(1, total);
  return Object.fromEntries(
    suyos.map(([id], i) => {
      const antes = TOCABA[id];
      const porReglas = reglas[i]! * ajuste;
      return [
        id,
        (antes === undefined ? porReglas : cuentan * porReglas + (1 - cuentan) * antes) / N.usa[1]!,
      ];
    }),
  );
}

export interface CuentasUe {
  /** Dólares al año: lo que se paga, lo que toca, lo que se recibe, lo propio que hay que poner y lo que queda. */
  aporta: number;
  toca: number;
  recibe: number;
  propio: number;
  neto: number;
  /** Lo que se gasta en cada programa, con lo propio. */
  gasta: RepartoUe;
}
type Decide = Partial<Pick<FondosUe, 'reparto' | 'propia'>>;
const retenido = ({ retiene }: Pick<FondosUe, 'retiene'>): number => retiene?.parte ?? 0;
const vale = ({ trato }: FondosUe, que: TratoUe, fecha: string): number =>
  trato?.si && trato.que === que && trato.desde <= fecha ? T[que] : 0;
/** Las cuentas con la Unión de un país, con lo que hay decidido (o con otra cosa). */
export function cuentasDe(
  partida: Partida,
  pais: string,
  otra: Decide = {},
  reparto = repartoEntrePaises(partida),
): CuentasUe {
  const estado = partida.paises[pais];
  const nada = { aporta: 0, toca: 0, recibe: 0, propio: 0, neto: 0, gasta: NADA() };
  if (!conFondos(estado) || !esMiembro(partida, 'ue', pais)) return nada;
  const { fondos } = estado;
  const pib = pibNominal(estado.economia);
  const { reparto: suyo, propia } = { ...fondos, ...otra };
  const aporta = pib * config.aporta * (1 - vale(fondos, 'aporta', partida.fecha));
  const toca = pib * (reparto[pais] ?? 0) * (1 + vale(fondos, 'recibe', partida.fecha));
  const recibe = toca * N.usa[propia]! * (1 - retenido(fondos));
  const propio = recibe * N.pone[propia]!;
  return {
    ...{ aporta, toca, recibe, propio },
    neto: recibe - aporta,
    gasta: cada((x) => ((recibe + propio) * suyo[x]) / 100),
  };
}

/** Lo que pagaría y recibiría al año uno que aún no es miembro (dólares). */
export function siEntrara(partida: Partida, pais: string): { aporta: number; recibe: number } {
  const estado = partida.paises[pais];
  if (!conDatos(estado)) return { aporta: 0, recibe: 0 };
  const pib = pibNominal(estado.economia);
  const toca = repartoEntrePaises(partida, partida.fecha, [pais])[pais] ?? 0;
  return { aporta: pib * config.aporta, recibe: pib * toca * N.usa[1]! };
}

/** Pone al día a los países de la Unión: al empezar, al cargar una partida anterior y al entrar uno nuevo. */
export function ponerFondos(partida: Partida): void {
  let reparto: Record<string, number> | undefined;
  for (const id of miembrosDe(partida, 'ue')) {
    const estado = partida.paises[id];
    if (!conDatos(estado) || estado.fondos) continue;
    estado.fondos = {
      ...{ reparto: { ...REPARTO_2010 }, propia: 1, va: NADA() },
      base: { ...NADA(), cuesta: 0 },
    };
    // (Quien estaba en 2010 ya tenía este dinero: no es nada nuevo.)
    if (partida.organizaciones?.ue?.entran?.[id]) continue;
    reparto ??= repartoEntrePaises(partida);
    const pib = pibNominal(estado.economia);
    const c = cuentasDe(partida, id, {}, reparto);
    estado.fondos.base = { ...cada((x) => c.gasta[x] / pib), cuesta: (c.aporta + c.propio) / pib };
  }
}

// ── Lo que se nota ──

/** Lo que cada programa gasta de más frente a 2010 (partes de lo que produce): a donde va lo que se nota. */
const haciaDonde = ({ economia, fondos }: ConFondos, gasta: RepartoUe): RepartoUe => {
  const pib = pibNominal(economia);
  return cada((x) => gasta[x] / pib - fondos.base[x]);
};
export interface EfectosUe {
  /** Lo que crece la economía y la agricultura (tanto por uno), lo que baja el paro (puntos, tanto por uno). */
  produccion: number;
  campo: number;
  paro: number;
  /** Lo que se acercan al año las regiones con menos renta (tanto por uno de lo que les falta). */
  brecha: number;
}
export const efectosDe = (estado: PaisConDatos, x: RepartoUe): EfectosUe => {
  const agro = Math.max(0.004, pesaElCampo(estado));
  const campo = entre((E.campo * x.campo) / agro, -0.3, 0.3);
  return {
    produccion:
      E.obras * x.obras + E.regiones * x.regiones + E.formacion * x.formacion + campo * agro,
    campo,
    paro: E.paro * x.formacion,
    brecha: E.brecha * x.regiones,
  };
};
/** Un mes en un país: se paga, y lo que se gasta se va notando. */
function mesDe(partida: Partida, pais: string, estado: ConFondos, c: CuentasUe): void {
  const { fondos, economia } = estado;
  const pib = pibNominal(economia);
  estado.tesoreria -= (c.aporta + c.propio - fondos.base.cuesta * pib) / 12;
  const meta = haciaDonde(estado, c.gasta);
  const cambia = cada((x) => (meta[x] - fondos.va[x]) / E.tarda);
  if (PROGRAMAS_UE.some((x) => Math.abs(cambia[x]) > 1e-9)) {
    const era = efectosDe(estado, fondos.va);
    fondos.va = cada((x) => fondos.va[x] + cambia[x]);
    const es = efectosDe(estado, fondos.va);
    const general =
      E.obras * cambia.obras + E.regiones * cambia.regiones + E.formacion * cambia.formacion;
    golpear(economia, { capital: 0, productividad: general, trabajo: 0 });
    const agro = (1 + es.campo) / (1 + era.campo);
    moverSectores(economia, (s) => (s === 'agricultura' ? agro : 1));
    cambiarEmpleo(economia, es.paro - era.paro);
  }
  // Las regiones con menos renta se acercan a la media (o se quedan más atrás).
  const acerca = (E.brecha * fondos.va.regiones) / 12;
  if (Math.abs(acerca) > 1e-7 && conTerritorio(estado))
    for (const r of Object.values(estado.territorio.regiones))
      if (r.renta < 1) r.renta *= 1 + acerca * (1 - r.renta);
  // Quien ya no está, cuando ya no nota nada, se olvida de ellos.
  if (!esMiembro(partida, 'ue', pais) && !fondos.gasto && !fondos.base.cuesta)
    if (PROGRAMAS_UE.every((x) => Math.abs(fondos.va[x]) < 1e-6))
      delete (estado as EstadoPais).fondos;
}

// ── Lo que se decide ──

export interface PideFondos {
  reparto: RepartoUe;
  propia: NivelPropia;
}
export type NoFondos = 'noMiembro' | 'espera' | 'igual' | 'reparto';
export interface PrevisionFondos {
  no: NoFondos | null;
  antes: CuentasUe;
  despues: CuentasUe;
  /** Lo que se notará con los años, frente a dejarlo como está. */
  efectos: EfectosUe;
  popularidad: number;
  /** Lo que cambia el dinero que pone el Estado (dólares al año). */
  cuesta: number;
}
const repartoValido = (x: Partial<RepartoUe> | undefined): x is RepartoUe =>
  Boolean(x) &&
  PROGRAMAS_UE.every((k) => {
    const n = x![k];
    const [min, max] = LIMITES_REPARTO[k];
    return typeof n === 'number' && n >= min && n <= max && n % R.paso === 0;
  }) &&
  PROGRAMAS_UE.reduce((t, k) => t + x![k]!, 0) === 100;
export function preverFondos(partida: Partida, pais: string, pide: PideFondos): PrevisionFondos {
  const estado = partida.paises[pais];
  const antes = cuentasDe(partida, pais);
  const nada = { campo: 0, produccion: 0, paro: 0, brecha: 0 };
  if (!conFondos(estado) || !esMiembro(partida, 'ue', pais))
    return { no: 'noMiembro', antes, despues: antes, efectos: nada, popularidad: 0, cuesta: 0 };
  const { fondos } = estado;
  const despues = cuentasDe(partida, pais, pide);
  const cambiaReparto = PROGRAMAS_UE.some((x) => pide.reparto[x] !== fondos.reparto[x]);
  const no: NoFondos | null = !repartoValido(pide.reparto)
    ? 'reparto'
    : !cambiaReparto && pide.propia === fondos.propia
      ? 'igual'
      : cambiaReparto && (fondos.hasta ?? '') > partida.fecha
        ? 'espera'
        : null;
  const [era, es] = [haciaDonde(estado, antes.gasta), haciaDonde(estado, despues.gasta)];
  const [a, b] = [efectosDe(estado, era), efectosDe(estado, es)];
  const { maximo, ...gusta } = config.gusta;
  const popularidad = entre(
    PROGRAMAS_UE.reduce((t, x) => t + gusta[x] * 100 * (es[x] - era[x]), 0),
    -maximo,
    maximo,
  );
  return {
    ...{ no, antes, despues },
    efectos: {
      produccion: b.produccion - a.produccion,
      campo: b.campo - a.campo,
      paro: b.paro - a.paro,
      brecha: b.brecha - a.brecha,
    },
    popularidad: Math.round(10 * popularidad) / 10,
    cuesta: despues.aporta + despues.propio - antes.aporta - antes.propio,
  };
}

/** Lo que cuesta cada salida cuando se ha usado mal el dinero, y la probabilidad de ganar si se recurre. */
export interface PrevisionMalUso {
  devuelve: number;
  recurre: number;
  probabilidad: number;
}
export function preverMalUso(partida: Partida, pais: string): PrevisionMalUso | null {
  const estado = partida.paises[pais];
  if (!conFondos(estado) || !estado.fondos.mal) return null;
  const { dinero } = estado.fondos.mal;
  const justicia = estado.presupuesto.servicios?.calidad.justicia ?? 50;
  return {
    devuelve: dinero,
    recurre: dinero * M.recurre.paga,
    probabilidad: entre(
      M.recurre.base + M.recurre.justicia * (justicia - 50),
      0.05,
      M.recurre.maximo,
    ),
  };
}

export type NoTrato = 'noMiembro' | 'pronto' | 'hecho';
export interface PrevisionTrato {
  no: NoTrato | null;
  /** Desde cuándo valdría, y desde cuándo se puede pedir. */
  desde: string;
  abre: string;
  probabilidad: number;
  /** Lo que se ganaría al año (dólares). */
  dinero: number;
}
/** Lo que se puede negociar antes de un reparto nuevo. */
export function preverTrato(partida: Partida, pais: string, que: TratoUe): PrevisionTrato | null {
  const estado = partida.paises[pais];
  const desde = proximoReparto(partida.fecha);
  if (!desde || !conFondos(estado)) return null;
  const { fondos } = estado;
  const grandes = losQueMasPesan(partida, 'ue', pais).slice(0, 8);
  const media =
    grandes.reduce((t, id) => t + relacionEntre(partida, pais, id), 0) /
    Math.max(1, grandes.length);
  const abre = sumarMeses(desde, -12);
  const c = cuentasDe(partida, pais, {}, repartoEntrePaises(partida, desde));
  return {
    no: !esMiembro(partida, 'ue', pais)
      ? 'noMiembro'
      : partida.fecha < abre
        ? 'pronto'
        : fondos.trato?.desde === desde
          ? 'hecho'
          : null,
    ...{ desde, abre },
    probabilidad: entre(
      T.base +
        T.relacion * media +
        T.peso * pesoEnElMundo(partida, pais) +
        (fondos.gasto?.hasta ? T.gasto : 0),
      T.limites[0]!,
      T.limites[1]!,
    ),
    dinero: que === 'recibe' ? c.recibe * T.recibe : c.aporta * T.aporta,
  };
}

/** Lo que cuenta la noticia. */
export type PasoFondos =
  'cambia' | 'mal' | 'devuelve' | 'gana' | 'pierde' | 'nada' | 'reparto' | 'tratoSi' | 'tratoNo';
export interface HechoFondos {
  paso: PasoFondos;
  /** Dólares: lo que se reclama, se paga o se gana. */
  dinero?: number;
  hasta?: string;
  que?: TratoUe;
}
const anotar = (
  partida: Partida,
  pais: string,
  fondos: HechoFondos,
  popularidad: number,
  coste = 0,
): Acontecimiento =>
  anotarDiplomacia(partida, pais, 'fondosUnion', { fondos }, { intensidad: 2, popularidad, coste });

export type AccionFondos = { fondos: PideFondos } | { malUso: SalidaMalUso } | { trato: TratoUe };
export function decidirFondos(
  partida: Partida,
  pais: string,
  accion: AccionFondos,
  azar: Azar,
): Acontecimiento | boolean {
  const estado = partida.paises[pais];
  if (!conFondos(estado)) return false;
  const { fondos } = estado;
  if ('fondos' in accion) {
    const pide = accion.fondos;
    if (!pide || !NIVELES_PROPIA.includes(pide.propia) || !repartoValido(pide.reparto))
      return false;
    const p = preverFondos(partida, pais, pide);
    if (p.no) return false;
    const reparte = PROGRAMAS_UE.some((x) => pide.reparto[x] !== fondos.reparto[x]);
    fondos.reparto = cada((x) => pide.reparto[x]);
    fondos.propia = pide.propia;
    if (reparte) fondos.hasta = sumarMeses(partida.fecha, R.meses);
    cambiarPopularidad(estado, `fondos-${partida.fecha}`, p.popularidad);
    return true;
  }
  if ('malUso' in accion) return resolverMalUso(partida, pais, accion.malUso, azar);
  if (!TRATOS_UE.includes(accion.trato)) return false;
  const p = preverTrato(partida, pais, accion.trato);
  if (!p || p.no) return false;
  const si = azar.probabilidad(p.probabilidad);
  fondos.trato = { que: accion.trato, si, desde: p.desde };
  // (Lo que consigue uno lo pagan los demás, y los que más pagan se acuerdan.)
  if (si)
    for (const id of losQueMasPesan(partida, 'ue', pais).slice(0, 5))
      apuntarEntre(partida, pais, id, {
        tipo: 'tratoUe',
        puntos: T.enfada / VECES,
        meses: T.meses,
      });
  return anotar(
    partida,
    pais,
    { paso: si ? 'tratoSi' : 'tratoNo', que: accion.trato, dinero: p.dinero, hasta: p.desde },
    0,
  );
}
function resolverMalUso(
  partida: Partida,
  pais: string,
  salida: SalidaMalUso | 'nada',
  azar: Azar,
): Acontecimiento | false {
  const estado = partida.paises[pais];
  const p = preverMalUso(partida, pais);
  if (!p || !conFondos(estado)) return false;
  const { fondos } = estado;
  if (salida !== 'nada' && !SALIDAS_MAL_USO.includes(salida)) return false;
  delete fondos.mal;
  const paso =
    salida === 'recurre' ? (azar.probabilidad(p.probabilidad) ? 'gana' : 'pierde') : salida;
  const dinero = paso === 'devuelve' ? p.devuelve : paso === 'pierde' ? p.recurre : 0;
  estado.tesoreria -= dinero;
  if (paso === 'nada')
    fondos.retiene = { parte: M.retiene, hasta: sumarMeses(partida.fecha, M.castigo) };
  else delete fondos.retiene;
  if (paso !== 'gana') enLaImagen(partida, pais, M.imagen[paso], 24, 'corrupcion');
  return anotar(
    partida,
    pais,
    {
      paso,
      dinero: dinero || p.devuelve,
      ...(fondos.retiene ? { hasta: fondos.retiene.hasta } : {}),
    },
    M.popularidad[paso],
    dinero,
  );
}

// ── Cada mes ──

export function mesDeLosFondos(partida: Partida, azar: Azar): void {
  ponerFondos(partida);
  const { fecha } = partida;
  const yo = partida.jugador.paisId;
  const reparto = repartoEntrePaises(partida);
  for (const [id, estado] of Object.entries(partida.paises)) {
    if (!conFondos(estado)) continue;
    const { fondos } = estado;
    const dentro = esMiembro(partida, 'ue', id);
    if (!dentro) for (const k of ['mal', 'retiene', 'trato', 'gasto'] as const) delete fondos[k];
    if (fondos.mal && fondos.mal.hasta <= fecha) {
      const hecho = resolverMalUso(partida, id, 'nada', azar);
      if (hecho) avisar(partida, hecho, true);
    }
    if (fondos.retiene && !fondos.mal && fondos.retiene.hasta <= fecha) delete fondos.retiene;
    mesDe(partida, id, estado, cuentasDe(partida, id, {}, reparto));
    if (!dentro) continue;
    if (id !== yo) {
      comoIa(partida, id, estado, azar);
      continue;
    }
    if (DIAS_REPARTO.some((x) => x.slice(0, 7) === fecha.slice(0, 7)))
      avisar(
        partida,
        anotar(
          partida,
          id,
          { paso: 'reparto', dinero: cuentasDe(partida, id, {}, reparto).neto },
          0,
        ),
        false,
      );
    if (fondos.mal || fondos.retiene) continue;
    if (azar.probabilidad(riesgoDeMalUso(estado))) seHaUsadoMal(partida, id, estado, azar);
  }
}
/** La probabilidad al mes de que se descubra dinero mal usado. */
export const riesgoDeMalUso = (estado: ConFondos, propia = estado.fondos.propia): number =>
  M.probabilidad * M.niveles[propia]! * corrupcionDe(estado);
function seHaUsadoMal(partida: Partida, pais: string, estado: ConFondos, azar: Azar): void {
  const { recibe } = cuentasDe(partida, pais);
  const [min, max] = M.parte as [number, number];
  const dinero = Math.round(recibe * (min + (max - min) * azar.siguiente()));
  const hasta = sumarMeses(partida.fecha, M.meses);
  estado.fondos.mal = { dinero, hasta };
  estado.fondos.retiene = { parte: M.retiene, hasta: sumarDias(hasta, 1) };
  avisar(partida, anotar(partida, pais, { paso: 'mal', dinero, hasta }, -0.4), true);
}
/** Los demás países: en enero, si van bien de dinero ponen más de lo propio; si van mal, menos. */
function comoIa(partida: Partida, pais: string, estado: ConFondos, azar: Azar): void {
  if (partida.fecha.slice(5, 7) !== '01' || !azar.probabilidad(0.35)) return;
  const { fondos } = estado;
  const apurado = Boolean(fondos.gasto?.hasta) || (estado.mercado?.prima ?? 0) > 0.05;
  const propia = entre(fondos.propia + (apurado ? -1 : 1), 0, 2) as NivelPropia;
  if (propia !== fondos.propia)
    decidirFondos(partida, pais, { fondos: { reparto: fondos.reparto, propia } }, azar);
}
