/**
 * Cómo vota cada país en una organización internacional (Fase 61, tarea f61-t2): suma puntos por motivos (cómo se lleva con el país
 * del que se habla y con quien lo propone, lo que ha hecho, lo que perdería…). Con bastantes vota a favor; con bastantes menos, en
 * contra; entre medias se abstiene. Lo que se decide, en decidir-propuestas.ts. Parámetros en config/votos-organizaciones.json.
 * Motor puro, sin interfaz.
 */
import { conDatos, malestar, type PaisConDatos } from './acontecimientos';
import { parteDe } from './comercio';
import deMiembros from './config/miembros-organizaciones.json';
import config from './config/votos-organizaciones.json';
import { ofensaDe } from './contraespionaje';
import { reprime } from './decidir-sanciones';
import { pibNominal } from './economia';
import { sumarMeses } from './efectos';
import { pesoEnElMundo } from './imagen';
import { puntosDeEntrar, type MotivoEntrar } from './miembros-organizaciones';
import {
  consejoDe,
  FICHAS_ORG,
  FIJOS,
  miembrosDe,
  quienDirige,
  votantesDe,
  type Org,
  type Regla,
  type TipoPropuesta,
} from './organizaciones';
import type { Partida } from './partida';
import { habitantesDe, totalGastos, totalIngresos } from './presupuesto';
import { libertadesDe, relacionEntre } from './relaciones';

const { puntos: P, motivos: M, ayuda: A, mision: Q, petroleo: O, acuerdos: E } = config;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

export const ACUERDOS_ORG = ['estimulo', 'banca', 'paraisos', 'comercio'] as const;
export type AcuerdoOrg = (typeof ACUERDOS_ORG)[number];
export const VOTOS = ['si', 'abs', 'no'] as const;
export type Voto = (typeof VOTOS)[number];
export const MEDIOS_CONVENCER = ['dinero', 'favor', 'presion'] as const;
export type MedioConvencer = (typeof MEDIOS_CONVENCER)[number];
export type NivelCastigo = 1 | 2;

/** Lo que se propone. */
export interface QueSePide {
  org: Org;
  tipo: TipoPropuesta;
  /** El país del que se habla. */
  a?: string;
  /** Un castigo de 1 o 2; una ayuda o una misión de 1 a 3; el petróleo, de −1 a 1. */
  nivel?: number;
  acuerdo?: AcuerdoOrg;
}
export interface PropuestaOrg extends QueSePide {
  id: string;
  /** Quién la propone y, en el Consejo de Seguridad, el país que la presenta por él. */
  de: string;
  presenta?: string;
  fecha: string;
  /** Lo que votará el país del jugador (sin decidir, se abstiene). */
  voto?: Voto;
  /** Los puntos que se han ganado (o perdido) con cada país. */
  convencidos?: Record<string, { medio: MedioConvencer; puntos: number }>;
  /** Los puntos de los que tenían su propia idea (en lo que pasó de verdad); «*», los de los demás. */
  otros?: Readonly<Record<string, number>>;
  /** Quien la propone pide que se le devuelva un favor. */
  favor?: true;
}
/** Un castigo en vigor: quién lo aplica, a quién y por qué. */
export interface Castigo {
  id: string;
  org: Org;
  a: string;
  nivel: NivelCastigo;
  desde: string;
  motivo?: MotivoGrave;
  quienes: string[];
}
export type MotivoGrave =
  'represion' | 'libertades' | 'presiona' | 'espionaje' | 'nuclear' | 'trampa';
export type MotivoVoto =
  | MotivoGrave
  | MotivoEntrar
  | 'con'
  | 'autor'
  | 'peso'
  | 'dirige'
  | 'vende'
  | 'soberania'
  | 'prudencia'
  | 'cansa'
  | 'aparte'
  | 'sinMotivo'
  | 'dura'
  | 'propio'
  | 'necesita'
  | 'cuesta'
  | 'rico'
  | 'malestar'
  | 'ella'
  | 'precio'
  | 'economia'
  | 'yaCede'
  | 'medio';
export interface ParteVoto {
  motivo: MotivoVoto;
  puntos: number;
}

// ── Lo que ha hecho o lo que necesita un país ──

const NUCLEARES = M.nucleares as Readonly<Record<string, number>>;
/** ¿Ha contestado por la fuerza a unas protestas hace poco? */
function disuelve(partida: Partida, a: string): boolean {
  const desde = sumarMeses(partida.fecha, -M.meses);
  return (partida.paises[a]?.historial ?? []).some(
    (h) => h.fecha >= desde && h.emergencia?.opcion === 'reprimir',
  );
}
/** Lo que se propone contra un país y lo que se propone para perdonarlo. */
const EN_CONTRA: readonly TipoPropuesta[] = ['condena', 'sancion', 'suspende', 'expulsa'];
const PERDONA: readonly TipoPropuesta[] = ['levanta', 'readmite'];
export const esContra = (tipo: TipoPropuesta): boolean => EN_CONTRA.includes(tipo);
/** Por qué se le puede condenar o castigar, y cuánto pesa cada cosa. `ante`: quien lo propone; `org`: dónde. */
export function loQueHaHecho(
  partida: Partida,
  a: string,
  ante?: string,
  org?: Org,
): { motivo: MotivoGrave; puntos: number }[] {
  const van: { motivo: MotivoGrave; puntos: number }[] = [];
  const cede = (motivo: MotivoGrave): boolean => partida.ceden?.[`${a} ${motivo}`] !== undefined;
  if ((reprime(partida, a, M.meses) || disuelve(partida, a)) && !cede('represion'))
    van.push({ motivo: 'represion', puntos: M.represion });
  const [desde, puntos] = M.libertades as [number, number];
  if (libertadesDe(a) < desde) van.push({ motivo: 'libertades', puntos });
  const hasta = NUCLEARES[a];
  if (hasta && partida.fecha < `${hasta}-01-01` && !cede('nuclear'))
    van.push({ motivo: 'nuclear', puntos: M.nuclear });
  const rotas = Object.entries(partida.tension ?? {}).filter(
    ([k, x]) => k.startsWith(`${a}>`) && x.nivel === 3 && x.motivo !== 'responde',
  );
  if (rotas.length)
    van.push({ motivo: 'presiona', puntos: Math.min(2, rotas.length) * M.presiona });
  if (ante && ofensaDe(partida, ante, a)) van.push({ motivo: 'espionaje', puntos: M.espionaje });
  if (org === 'opep' && partida.opep?.trampa?.includes(a))
    van.push({ motivo: 'trampa', puntos: deMiembros.trampa });
  return van;
}
const porHabitante = (estado: PaisConDatos): number =>
  pibNominal(estado.economia) / Math.max(1, habitantesDe(estado));
/** Cuánto necesita ayuda un país (puntos): por una catástrofe, porque no puede pagar o porque es pobre. */
export function necesidadDe(partida: Partida, a: string): number {
  const estado = partida.paises[a];
  if (!conDatos(estado)) return 0;
  const [por, tope, minimo] = A.catastrofe as [number, number, number];
  const desde = sumarMeses(partida.fecha, -6);
  const pib = pibNominal(estado.economia);
  const dano = (estado.historial ?? [])
    .filter((h) => h.fecha >= desde && h.danos > 0)
    .reduce((n, h) => n + h.danos / pib, 0);
  const [puntos, menosDe] = A.pobre as [number, number];
  return (
    (dano >= minimo ? Math.min(tope, por * dano) : 0) +
    (estado.mercado?.quiebra ? A.quiebra : 0) +
    puntos * entre(2 - porHabitante(estado) / menosDe, 0, 1)
  );
}
export const malestarDe = (partida: Partida, a: string): number => {
  const estado = partida.paises[a];
  return conDatos(estado) ? malestar(estado) : 1;
};
/** ¿Es demasiado rico para que lo ayude una organización de todo el mundo? */
export function esRico(partida: Partida, { org, a }: QueSePide): boolean {
  const estado = partida.paises[a!];
  const suya = FICHAS_ORG[org].clase === 'region' || org === 'fmi';
  return !suya && conDatos(estado) && porHabitante(estado) > A.rica;
}
/** ¿Paga la organización con su dinero? (Si no, los que voten a favor.) */
export const pagaConFondos = (org: Org): boolean => A.fondos.split(' ').includes(org);
/** Lo que se le daría a un país (dólares). */
export function importeDeLaAyuda(partida: Partida, { org, a, nivel = 1 }: QueSePide): number {
  const { presupuesto } = partida.paises[a!] ?? {};
  if (!presupuesto) return 0;
  const pib = miembrosDe(partida, org).reduce((n, id) => {
    const { economia } = partida.paises[id] ?? {};
    return n + (economia && id !== a ? pibNominal(economia) : 0);
  }, 0);
  return Math.min(A.parte[nivel - 1]! * totalIngresos(presupuesto), A.tope * nivel * pib);
}
/** Lo que pone cada país si la pagan todos los que votan (dólares): según lo que producen, y sin los más pobres. */
export const loQuePone = (partida: Partida, p: QueSePide, pais: string): number =>
  pagaConFondos(p.org) ? 0 : importeDeLaAyuda(partida, p) * parteQuePone(partida, p, pais);
/** La parte de la ayuda que sale de cada país (0 a 1). */
function parteQuePone(partida: Partida, p: QueSePide, pais: string): number {
  if (pais === p.a || !ponen(partida, pais)) return 0;
  const pesa = (id: string): number => (ponen(partida, id) ? pesoEnElMundo(partida, id) : 0);
  const total = miembrosDe(partida, p.org).reduce((n, id) => n + (id === p.a ? 0 : pesa(id)), 0);
  return pesa(pais) / Math.max(1e-9, total);
}
const ponen = (partida: Partida, pais: string): boolean => {
  const estado = partida.paises[pais];
  return conDatos(estado) && porHabitante(estado) > A.pobre[1]!;
};

// ── Los puntos de cada país ──

const { gusta: G } = E;
const CENTROS = new Set(G.centros.split(' '));
const PARAISOS = new Set(E.paraisos.quienes.split(' '));
export const esParaiso = (pais: string): boolean => PARAISOS.has(pais);
/** Lo que gana o pierde un país con un acuerdo económico (puntos). */
function gustaElAcuerdo(partida: Partida, pais: string, cual: AcuerdoOrg): number {
  const estado = partida.paises[pais];
  if (!conDatos(estado)) return 0;
  const { economia, presupuesto } = estado;
  switch (cual) {
    case 'estimulo':
      return entre(
        G.paro * (100 * economia.paro - E.estimulo.paro) +
          G.deuda *
            (E.estimulo.deuda - presupuesto.deuda / Math.max(1, totalIngresos(presupuesto))),
        -40,
        40,
      );
    case 'banca':
      return CENTROS.has(pais)
        ? G.centro
        : estado.banca?.bancos.some((b) => b.crisis)
          ? G.crisis
          : G.banca;
    case 'paraisos':
      return PARAISOS.has(pais) ? G.paraiso : G.paraisos;
    case 'comercio':
      return entre(G.compra * (economia.demandaBase.importaciones - G.abierto), -20, 30);
  }
}
/** Lo que quiere un país de la OPEP: con el petróleo barato, sacar menos; con él caro, más. */
function gustaElPetroleo(partida: Partida, pais: string, nivel: number): number {
  const precio = partida.combustibles?.lento.petroleo ?? 1;
  const { presupuesto } = partida.paises[pais] ?? {};
  // (A quien no le llega el dinero le hace falta un precio más alto.)
  const apuros = presupuesto
    ? entre(1 - totalIngresos(presupuesto) / Math.max(1, totalGastos(presupuesto)), -0.6, 0.6)
    : 0;
  const falta = entre(O.puntos * (O.precio + O.falta * apuros - precio), -O.maximo, O.maximo);
  return nivel === 0 ? O.igual - Math.abs(falta) : -nivel * falta - 4;
}
/** Lo que ha llevado a votar un país en el último año. */
export function propuestasDelAno(partida: Partida, de: string): number {
  const desde = sumarMeses(partida.fecha, -12);
  return (partida.votadas ?? []).filter((x) => x.de === de && x.fecha > desde).length;
}
/** Por qué votaría un país lo que votaría: los puntos de cada motivo. */
export function razonesDelVoto(partida: Partida, p: PropuestaOrg, pais: string): ParteVoto[] {
  const { tipo, a, de, nivel = 1 } = p;
  const van: ParteVoto[] = [];
  const sumar = (motivo: MotivoVoto, puntos: number): void => {
    const n = Math.round(10 * puntos) / 10;
    if (n) van.push({ motivo, puntos: n });
  };
  if (a === pais) {
    const malo = esContra(tipo);
    if (tipo === 'mision') sumar('ella', Q.ella);
    else sumar('propio', malo ? -P.propio : P.propio);
  } else if (a) {
    sumar('con', P.con[tipo as keyof typeof P.con] * relacionEntre(partida, pais, a));
  }
  if (pais === de) sumar('autor', P.propio);
  else {
    sumar('autor', P.autor * relacionEntre(partida, pais, de));
    const [por, tope] = P.peso as [number, number];
    sumar('peso', entre(por * Math.log10(1000 * pesoEnElMundo(partida, de) + 1e-9), 0, tope));
    if (quienDirige(partida, p.org).pais === de) sumar('dirige', P.dirige);
  }
  if (esContra(tipo) || PERDONA.includes(tipo)) {
    const veces = esContra(tipo) ? 1 : -1;
    const libres = libertadesDe(pais);
    const hechos = loQueHaHecho(partida, a!, de, p.org);
    for (const { motivo, puntos } of hechos) {
      // (Un país con pocas libertades no juzga a otro por no tenerlas.)
      const importa =
        motivo === 'represion' || motivo === 'libertades'
          ? libres / 85
          : motivo === 'nuclear' && tipo === 'condena'
            ? M.nuclearCondena
            : 1;
      sumar(motivo, veces * puntos * Math.min(1.1, importa));
    }
    if (hechos.some((h) => h.motivo === 'represion' || h.motivo === 'libertades') && libres < 45)
      sumar('soberania', veces * P.soberania * (1 - libres / 45));
    const nada = !hechos.length;
    if (nada || (hechos.length === 1 && hechos[0]!.motivo === 'libertades'))
      sumar(
        veces > 0 ? 'sinMotivo' : 'yaCede',
        veces * (nada || tipo !== 'condena' ? P.sinMotivo : P.soloLibertades),
      );
    if (veces > 0 && pais !== a && pais !== de)
      sumar('prudencia', -(P.prudencia[0]! + P.prudencia[1]! * (100 - libres)));
    if (tipo === 'expulsa') sumar('dura', P.dura);
    if (tipo === 'sancion' || tipo === 'levanta') {
      const [cada, tope] = P.vende as [number, number];
      sumar('vende', -veces * Math.min(tope, cada * parteDe(pais, a!)));
      if (nivel === 2) sumar('dura', veces * P.dura);
    }
  }
  if (tipo === 'ayuda' && a !== pais) {
    const falta = necesidadDe(partida, a!);
    if (falta >= 4) sumar('necesita', falta);
    else sumar('rico', A.nada);
    sumar('cuesta', A.cuesta * nivel * parteQuePone(partida, p, pais));
    if (pais !== de) sumar('prudencia', A.prudencia);
  }
  if (tipo === 'mision' && a !== pais) {
    const mas = malestarDe(partida, a!) - Q.malestar;
    sumar(
      mas > 0 ? 'malestar' : 'sinMotivo',
      mas > 0 ? Math.min(Q.maximo, 10 + Q.porPunto * mas) : Q.nada,
    );
    if (libertadesDe(pais) < 45) sumar('soberania', P.soberania * (1 - libertadesDe(pais) / 45));
  }
  if (tipo === 'entra' && a !== pais)
    for (const x of puntosDeEntrar(partida, p.org, pais, a!)) sumar(x.motivo, x.puntos);
  if (tipo === 'petroleo') sumar('precio', gustaElPetroleo(partida, pais, nivel));
  if (tipo === 'acuerdo') {
    sumar('economia', gustaElAcuerdo(partida, pais, p.acuerdo!));
    if (pais !== de) sumar('prudencia', G.base);
  }
  if (pais !== de) sumar('cansa', P.cansa * Math.max(0, propuestasDelAno(partida, de) - 1));
  sumar('aparte', p.otros?.[pais] ?? p.otros?.['*'] ?? 0);
  sumar('medio', p.convencidos?.[pais]?.puntos ?? 0);
  return van;
}
export const puntosDelVoto = (partida: Partida, p: PropuestaOrg, pais: string): number =>
  razonesDelVoto(partida, p, pais).reduce((n, x) => n + x.puntos, 0);

// ── Quién vota y qué hace falta ──

export const reglaDe = ({ org, tipo }: Pick<QueSePide, 'org' | 'tipo'>): Regla | undefined =>
  FICHAS_ORG[org].propone[tipo];
/** Los que votan una propuesta. (Donde hace falta que nadie se oponga, el país del que se habla no vota.) */
export function quienesVotan(partida: Partida, p: QueSePide): string[] {
  const regla = reglaDe(p);
  if (regla === 'consejo') return consejoDe(partida);
  return votantesDe(partida, p.org).filter((id) => regla !== 'unanimidad' || id !== p.a);
}
export const puedeVetar = (partida: Partida, p: QueSePide, pais: string): boolean => {
  const regla = reglaDe(p);
  return (
    quienesVotan(partida, p).includes(pais) &&
    (regla === 'unanimidad' || (regla === 'consejo' && FIJOS.includes(pais)))
  );
};
export interface VotoPrevisto {
  pais: string;
  puntos: number;
  /** La probabilidad de que vote a favor y en contra. */
  si: number;
  no: number;
  voto: Voto;
  fijo: boolean;
}
/** La probabilidad de que un país vote a favor y en contra con esos puntos. */
export function probabilidadesDelVoto(
  p: Pick<QueSePide, 'org' | 'tipo'>,
  pais: string,
  puntos: number,
): { si: number; no: number } {
  const Z = config.azar;
  return {
    si: entre((puntos + Z - config.umbral) / (2 * Z), 0, 1),
    no: entre((Z - limiteDelNo(reglaDe(p), pais) - puntos) / (2 * Z), 0, 1),
  };
}
/** Los puntos en contra con los que un país vota «no»: los permanentes prefieren abstenerse antes que vetar. */
const limiteDelNo = (regla: Regla | undefined, pais: string): number =>
  regla === 'consejo' && FIJOS.includes(pais) ? config.veto : config.umbral;
export const votoSegun = (puntos: number, limite: number): Voto =>
  puntos > config.umbral ? 'si' : puntos < -limite ? 'no' : 'abs';
/** Lo que haría cada uno, si se votara hoy. */
export function votosPrevistos(partida: Partida, p: PropuestaOrg): VotoPrevisto[] {
  const regla = reglaDe(p);
  const yo = partida.jugador.paisId;
  return quienesVotan(partida, p).map((pais) => {
    const fijo = regla === 'consejo' && FIJOS.includes(pais);
    if (pais === yo || pais === p.de || pais === p.presenta) {
      const voto = pais === yo && pais !== p.de ? (p.voto ?? 'abs') : 'si';
      return { pais, puntos: 0, si: Number(voto === 'si'), no: Number(voto === 'no'), voto, fijo };
    }
    const puntos = puntosDelVoto(partida, p, pais);
    return {
      ...{ pais, puntos, fijo, voto: votoSegun(puntos, limiteDelNo(regla, pais)) },
      ...probabilidadesDelVoto(p, pais, puntos),
    };
  });
}
export interface Recuento {
  si: string[];
  no: string[];
  abs: string[];
}
/** ¿Se aprueba con esos votos? */
export function seAprueba(partida: Partida, p: QueSePide, { si, no, abs }: Recuento): boolean {
  const pesan = (ids: readonly string[]): number =>
    ids.reduce((n, id) => n + pesoEnElMundo(partida, id), 0);
  switch (reglaDe(p)) {
    case 'consejo':
      return si.length >= 9 && !no.some((id) => FIJOS.includes(id));
    case 'tercios':
      return si.length > 0 && si.length >= 2 * no.length;
    case 'unanimidad':
      return no.length === 0 && 3 * si.length >= si.length + abs.length;
    case 'peso':
      return pesan(si) > pesan(no);
    default:
      return si.length > no.length;
  }
}
/** La probabilidad de que se apruebe, con lo que puede cambiar cada uno. */
export function probabilidadDeAprobar(
  partida: Partida,
  p: QueSePide,
  votos: readonly VotoPrevisto[],
): number {
  const regla = reglaDe(p);
  /** Lo que suma cada voto, y a partir de cuánto se aprueba. */
  const pesos = votos.map(({ pais }) =>
    regla === 'peso' ? Math.round(400 * pesoEnElMundo(partida, pais)) : 1,
  );
  const sinNo = regla === 'consejo' || regla === 'unanimidad';
  const resta = regla === 'tercios' ? 2 : 1;
  let sinVeto = 1;
  let hay = new Map<number, number>([[0, 1]]);
  votos.forEach((v, i) => {
    let { si, no } = v;
    if (regla === 'unanimidad' || v.fijo) {
      sinVeto *= 1 - no;
      si = no < 1 ? si / (1 - no) : 0;
      no = 0;
    }
    const nuevo = new Map<number, number>();
    const poner = (k: number, x: number): void => {
      if (x > 1e-12) nuevo.set(k, (nuevo.get(k) ?? 0) + x);
    };
    for (const [k, x] of hay) {
      poner(k + pesos[i]!, x * si);
      poner(sinNo ? k : k - resta * pesos[i]!, x * no);
      poner(k, x * (1 - si - no));
    }
    hay = nuevo;
  });
  const desde =
    regla === 'consejo'
      ? 9
      : regla === 'unanimidad'
        ? votos.length / 3
        : regla === 'tercios'
          ? 0
          : 0.5;
  let sale = 0;
  for (const [k, x] of hay) if (k >= desde) sale += x;
  return entre(sinVeto * sale, 0, 1);
}
