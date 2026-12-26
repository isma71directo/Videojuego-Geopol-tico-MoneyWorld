/**
 * El equipo de asesores del jugador (tarea f30-t1). Decisión del jugador (23/12/2026): cuatro
 * asesores contratados (economía, sociedad, política y mundo), que se eligen y se pagan. Vigilan el
 * país y, cuando ven un problema, lo cuentan con soluciones que se pueden aplicar. Los buenos lo ven
 * antes y sus medidas salen mejor; los malos avisan tarde, exageran o dan falsas alarmas.
 *
 * El equipo va en el Gobierno del jugador (`gabinete.asesores`); la IA no lo necesita. Avisan sin
 * interrumpir (la pantalla decide cómo se cuenta: src/sim/avisos.ts).
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/asesores.json.
 */
import {
  cambiarPopularidad,
  conDatos,
  malestar,
  riesgoDeProtestas,
  servicioDe,
  type PaisConDatos,
} from './acontecimientos';
import { crearAzar, type Azar } from './azar';
import { burbujaDe, estadoDe, solvencia, sumar } from './banca';
import { conComercio, sociosDe } from './comercio';
import config from './config/asesores.json';
import { dineroEn } from './contagio';
import {
  decidirComercio,
  mejoresDestinos,
  mejoresSectores,
  preverMision,
} from './decidir-comercio';
import { LEY, LEYES, notaDe, RECORTES, type TipoLey } from './decisiones-ia';
import { UMBRAL_CIERRE } from './deuda';
import { crecimientoInteranual, pibNominal, subidaDelParo } from './economia';
import { sumarMeses } from './efectos';
import type { ValorImpuesto } from './impuestos';
import { conInfraestructuras, INFRA, resumenDe, SIN_CENTRALES } from './infraestructuras';
import {
  aprietoDe,
  aprobarMedida,
  margenDelServicio,
  medidasPosibles,
  miraLasCuentas,
  nuevoId,
  pesoPorLasCuentas,
  preverMedida,
  proponenMucho,
  registrarImpuestos,
  vaMuyMal,
  viasDe,
  type PrevisionMedida,
} from './medidas';
import {
  candidatosPara,
  cohesionDe,
  competenciaDe,
  nombrar,
  pesoDe,
  sePuedeCambiar,
  vacante,
  type Gabinete,
  type Ministro,
} from './ministros';
import type { Sistema } from './motor';
import type { CambioImpuesto } from './parlamento';
import type { EstadoPais, Partida } from './partida';
import { numeroDe, personaDe } from './personas';
import { decidirBanca, preverExposicion } from './politica-bancaria';
import type { Rama } from './ramas';
import {
  campanaDesde,
  hacerCampana,
  ministeriosConMinistro,
  ponerPrioridades,
  preverCampana,
  prioridadesDesde,
} from './presidencia';
import {
  gastoMinisterio,
  MINISTERIOS,
  saldo,
  totalGastos,
  totalIngresos,
  type CambioPresupuesto,
  type Ministerio,
} from './presupuesto';
import { ajustar, impedimentoRegular, type ClaveRegulacion } from './regulacion';
import { horaAbsoluta, momentoDe } from './reloj';
import type { Via } from './sistema-politico';
import { programar } from './sucesos';

export const AREAS = ['economia', 'sociedad', 'politica', 'mundo'] as const;
export type Area = (typeof AREAS)[number];

export type PerfilAsesor = keyof typeof config.perfiles;
export const PERFILES_ASESOR = Object.keys(config.perfiles) as PerfilAsesor[];
interface DefinicionPerfil {
  acierto: [number, number];
  preparacion: [number, number];
  coste: [number, number];
  popularidad: number;
  lealtad?: number;
  aprende: number;
  /** La edad que tenía en 2010, si importa. */
  edad?: number[];
}
export const PERFIL_ASESOR = config.perfiles as unknown as Record<PerfilAsesor, DefinicionPerfil>;

export interface Asesor {
  /** De ella salen su nombre, su edad, su cara y sus ideas (personas.ts). */
  semilla: number;
  perfil: PerfilAsesor;
  /** De 0 a 100: ve antes los problemas y no da falsas alarmas. */
  acierto: number;
  /** De 0 a 100: sus medidas salen mejor. */
  preparacion: number;
  /** Lo que cuesta con su equipo, en veces la base (config, «costeBase»). */
  coste: number;
  desde: string;
}

export type Problema = keyof typeof config.problemas;
export const PROBLEMAS = Object.keys(config.problemas) as Problema[];
interface DefinicionProblema {
  area: Area;
  desde: number;
  por: number;
  medidas: TipoLey[];
  otras: string[];
  /** Cada cuántos meses se puede volver a contar, si no es lo normal. */
  repetir?: number;
}
const PROBLEMA = config.problemas as unknown as Record<Problema, DefinicionProblema>;

/** Lo que propone un asesor; todas se pueden aplicar con una orden. */
export type Solucion =
  | { tipo: 'medida'; ley: TipoLey }
  /** Subir el gasto de un ministerio, o bajar el de todos. */
  | { tipo: 'gasto'; ministerio: Ministerio }
  | { tipo: 'recorte' }
  /** Subir el IVA (lo vota el Parlamento). */
  | { tipo: 'iva' }
  | { tipo: 'campana'; ministerio: Ministerio }
  | { tipo: 'sustituir'; ministerio: Ministerio }
  | { tipo: 'prioridades'; ministerios: Ministerio[] }
  | { tipo: 'regular'; que: ClaveRegulacion; valor: number }
  /** Sacar de un país la mitad de lo que tienen allí los bancos. */
  | { tipo: 'sacar'; pais: string }
  | { tipo: 'recompra'; importe: number }
  /** Buscar clientes en otro país (Fase 56). */
  | { tipo: 'mision'; con: string; rama: Rama };

/** Un problema que ha visto un asesor. */
export interface AvisoAsesor {
  id: string;
  area: Area;
  problema: Problema;
  /** El dato que da (tanto por uno, puntos o dólares, según el problema). */
  valor: number;
  ministerio?: Ministerio;
  pais?: string;
  /** Lo cuenta como algo grave (puede exagerar). */
  grave: boolean;
  fecha: string;
  caduca: string;
  soluciones: Solucion[];
}

export interface Equipo {
  asesores: Partial<Record<Area, Asesor>>;
  avisos: AvisoAsesor[];
  /** De qué se ha avisado, cuándo y cómo de grave era (para no repetirse). */
  dados: Record<string, { fecha: string; gravedad: number }>;
}

const { relevo: R, avisos: A, soluciones: S } = config;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

type ConGobierno = PaisConDatos & { gabinete: Gabinete };
const conGobierno = (partida: Partida, pais: string): ConGobierno | null => {
  const estado = partida.paises[pais];
  return conDatos(estado) && estado.gabinete ? (estado as ConGobierno) : null;
};

// ── Quiénes son ──

const mesesEntre = (desde: string, hasta: string): number =>
  (Number(hasta.slice(0, 4)) - Number(desde.slice(0, 4))) * 12 +
  Number(hasta.slice(5, 7)) -
  Number(desde.slice(5, 7));

function crearAsesor(semilla: number, perfil: PerfilAsesor, desde: string): Asesor {
  const azar = crearAzar((semilla ^ 0x2f6e2b1) >>> 0);
  const d = PERFIL_ASESOR[perfil];
  const de = ([min, max]: [number, number]): number => min + (max - min) * azar.siguiente();
  return {
    semilla,
    perfil,
    acierto: Math.round(de(d.acierto)),
    preparacion: Math.round(de(d.preparacion)),
    coste: Math.round(100 * de(d.coste)) / 100,
    desde,
  };
}

const aprendido = ({ perfil, desde }: Asesor, fecha: string): number =>
  PERFIL_ASESOR[perfil].aprende * entre(mesesEntre(desde, fecha) / config.mesesAprender, 0, 1);
/** Lo que acierta y lo que prepara hoy: mejora con los años. */
export const aciertoDe = (asesor: Asesor, fecha: string): number =>
  Math.min(99, asesor.acierto + aprendido(asesor, fecha));
export const preparacionDe = (asesor: Asesor, fecha: string): number =>
  Math.min(99, asesor.preparacion + aprendido(asesor, fecha));
/** ¿Se está poniendo al día? (Aún no avisa.) */
export const recienLlegado = (asesor: Asesor, fecha: string): boolean =>
  mesesEntre(asesor.desde, fecha) < R.mesesLlegar;

/** Lo que cuestan al año un asesor y su equipo (dólares). */
export const costeAlAnio = (asesor: Pick<Asesor, 'coste'>, estado: PaisConDatos): number =>
  asesor.coste * config.costeBase * pibNominal(estado.economia);
/** Lo que cuesta todo el equipo al año (dólares). */
export const costeDelEquipo = (equipo: Equipo, estado: PaisConDatos): number =>
  AREAS.reduce((t, a) => t + (equipo.asesores[a] ? costeAlAnio(equipo.asesores[a], estado) : 0), 0);
/** ¿Cuesta demasiado para como está el país? (Se critica cada mes.) */
export const equipoCaro = (equipo: Equipo, estado: PaisConDatos): boolean =>
  AREAS.reduce((t, a) => t + (equipo.asesores[a]?.coste ?? 0), 0) > R.caroDesde && vaMuyMal(estado);

/** Una persona con una edad que encaje con el perfil. */
function semillaPara(azar: Azar, pais: string, perfil: PerfilAsesor): number {
  const { edad } = PERFIL_ASESOR[perfil];
  let semilla = azar.entero(1, 0x7fffffff);
  for (let i = 0; edad && i < 60; i++) {
    const suya = 2010 - personaDe(pais, semilla).nacimiento;
    if (suya >= edad[0]! && suya <= edad[1]!) break;
    semilla = azar.entero(1, 0x7fffffff);
  }
  return semilla;
}

/** El equipo con el que se empieza: siempre el mismo en cada país. */
export function equipoInicial(pais: string, fecha: string): Equipo {
  const azar = crearAzar(numeroDe(`asesores-${pais}`));
  const perfiles = azar.barajar(config.en2010 as PerfilAsesor[]);
  const asesores: Equipo['asesores'] = {};
  AREAS.forEach((area, i) => {
    asesores[area] = crearAsesor(
      semillaPara(azar, pais, perfiles[i]!),
      perfiles[i]!,
      sumarMeses(`${fecha.slice(0, 7)}-01`, -azar.entero(R.mesesLlegar + 4, 30)),
    );
  });
  return { asesores, avisos: [], dados: {} };
}

/** Pone los asesores del jugador si no los tiene (al empezar, o al cargar una partida anterior). */
export function ponerAsesores(partida: Partida): void {
  const gabinete = partida.paises[partida.jugador.paisId]?.gabinete;
  if (gabinete) gabinete.asesores ??= equipoInicial(partida.jugador.paisId, partida.fecha);
}

const trimestreDe = (fecha: string): string =>
  `${fecha.slice(0, 4)}-${Math.floor((Number(fecha.slice(5, 7)) - 1) / 3)}`;

/** Los candidatos para un área, uno de cada perfil: cambian cada trimestre. */
export function candidatosAsesor(partida: Partida, area: Area): Asesor[] {
  const { paisId } = partida.jugador;
  const azar = crearAzar(
    numeroDe(`${partida.id}-${paisId}-asesor-${area}-${trimestreDe(partida.fecha)}`),
  );
  const actual = partida.paises[paisId]?.gabinete?.asesores?.asesores[area]?.semilla;
  return PERFILES_ASESOR.map((perfil) =>
    crearAsesor(semillaPara(azar, paisId, perfil), perfil, partida.fecha),
  ).filter(({ semilla }) => semilla !== actual);
}

export interface PrevisionContrato {
  /** Lo que se paga hoy a quien se va, y lo que cambia el gasto al año (dólares). */
  indemnizacion: number;
  alAnio: number;
  popularidad: number;
  /** Lo que cambia la lealtad de los ministros. */
  lealtad: number;
}

/** Lo que pasaría al contratar a alguien en un área (null: dejarla sin asesor). */
export function preverContrato(
  partida: Partida,
  area: Area,
  nuevo: Asesor | null,
): PrevisionContrato | null {
  const estado = conGobierno(partida, partida.jugador.paisId);
  const equipo = estado?.gabinete.asesores;
  if (!estado || !equipo) return null;
  const sale = equipo.asesores[area];
  const lealtadDe = (a: Asesor | null | undefined): number =>
    (a && PERFIL_ASESOR[a.perfil].lealtad) ?? 0;
  const paga = sale ? costeAlAnio(sale, estado) : 0;
  return {
    indemnizacion: (paga * R.indemnizacion) / 12,
    alAnio: (nuevo ? costeAlAnio(nuevo, estado) : 0) - paga,
    popularidad: nuevo ? PERFIL_ASESOR[nuevo.perfil].popularidad : 0,
    lealtad: lealtadDe(nuevo) - lealtadDe(sale),
  };
}

function contratar(partida: Partida, area: Area, semilla: number | null): boolean {
  const pais = partida.jugador.paisId;
  const estado = conGobierno(partida, pais);
  const equipo = estado?.gabinete.asesores;
  if (!estado || !equipo || !AREAS.includes(area)) return false;
  const nuevo =
    semilla === null
      ? null
      : candidatosAsesor(partida, area).find((candidato) => candidato.semilla === semilla);
  if (nuevo === undefined || (nuevo === null && !equipo.asesores[area])) return false;
  const p = preverContrato(partida, area, nuevo)!;
  estado.tesoreria -= p.indemnizacion;
  cambiarPopularidad(estado, 'asesores', p.popularidad);
  for (const ministro of Object.values(estado.gabinete.ministros)) {
    ministro.lealtad = entre(Math.round((ministro.lealtad + p.lealtad) * 10) / 10, 1, 99);
  }
  if (nuevo) equipo.asesores[area] = nuevo;
  else delete equipo.asesores[area];
  // Lo que había contado quien se va, se lo lleva.
  equipo.avisos = equipo.avisos.filter((aviso) => aviso.area !== area);
  return true;
}

// ── Lo que ven ──

/** Quién vigila el servicio de un ministerio. */
export function areaDelMinisterio(ministerio: Ministerio): Area {
  const suya = Object.entries(config.servicios).find(([, lista]) => lista.includes(ministerio));
  return (suya?.[0] as Area | undefined) ?? 'sociedad';
}

interface Visto {
  problema: Problema;
  gravedad: number;
  valor: number;
  ministerio?: Ministerio;
  pais?: string;
}
const claveDe = ({ problema, ministerio, pais }: Pick<Visto, 'problema' | 'ministerio' | 'pais'>) =>
  [problema, ministerio, pais].filter(Boolean).join('-');

/** Todos los problemas del país, con lo graves que son (1, un problema; 2, uno grave). */
export function problemasDe(partida: Partida, pais: string): Visto[] {
  const estado = conGobierno(partida, pais);
  if (!estado) return [];
  const { economia, presupuesto, gabinete, banca } = estado;
  const { fecha } = partida;
  const vistos: Visto[] = [];
  /** `medida`: lo que se compara con el umbral; `valor`, lo que se cuenta. */
  const mirar = (
    problema: Problema,
    medida: number,
    valor: number,
    otro: Pick<Visto, 'ministerio' | 'pais'> = {},
  ): void => {
    const { desde, por } = PROBLEMA[problema];
    vistos.push({ problema, gravedad: (medida - desde) / por, valor, ...otro });
  };
  // Economía.
  // (Un paro que sube deprisa preocupa aunque aún no sea alto.)
  mirar('paro', economia.paro + Math.max(0, 1.5 * (subidaDelParo(economia) ?? 0)), economia.paro);
  const crece = crecimientoInteranual(economia);
  if (crece !== null) {
    if (crece < 0) mirar('recesion', -crece, -crece);
    else mirar('estancamiento', 0.014 - crece, crece);
  }
  mirar('inflacion', economia.inflacion, economia.inflacion);
  const ingresos = totalIngresos(presupuesto);
  const gastos = totalGastos(presupuesto);
  const deficit = -saldo(presupuesto);
  mirar('deficit', deficit / ingresos, deficit);
  mirar(
    'intereses',
    presupuesto.transversales.intereses / ingresos,
    presupuesto.transversales.intereses,
  );
  // El crédito que se acaba, y lo que ya no se paga (tarea f31-t3).
  const { mercado } = estado;
  if (mercado?.quiebra) {
    mirar('quiebra', (12 * mercado.quiebra.atrasos) / gastos, mercado.quiebra.atrasos);
  } else if (mercado && !mercado.programa) {
    mirar('credito', mercado.prima / UMBRAL_CIERRE, mercado.prima);
  }
  if (deficit <= 0 || estado.tesoreria > gastos / 3) {
    mirar('ahorro', (12 * estado.tesoreria) / gastos, estado.tesoreria);
  }
  if (banca && banca.bancos.length > 0) {
    const flojos = banca.bancos.filter((b) => ['debil', 'apuros'].includes(estadoDe(b, banca)));
    mirar('bancos', flojos.length / banca.bancos.length, flojos.length);
    const burbuja = burbujaDe(banca.vivienda);
    mirar('vivienda', burbuja, burbuja);
  }
  // Sociedad.
  mirar('protestas', malestar(estado), riesgoDeProtestas(pais, estado));
  const { efectos } = presupuesto;
  if (efectos) mirar('desigualdad', efectos.gini - efectos.base.gini, efectos.gini);
  // (Las listas de espera, frente a las de 2010: tarea f39-t1.)
  const { sanidad } = estado;
  if (sanidad) mirar('listas', sanidad.espera / sanidad.base.espera, sanidad.espera);
  // (Los edificios que más han envejecido, por ministerio: tarea f42-t3.)
  if (conInfraestructuras(estado)) {
    for (const tipo of SIN_CENTRALES) {
      const { estado: como } = resumenDe(estado, tipo);
      mirar('edificios', estado.infraestructuras.base[tipo].estado - como, como, {
        ministerio: INFRA[tipo].ministerio,
      });
    }
  }
  // (El abandono de los estudios, frente al de 2010: tarea f41-t1.)
  const { educacion } = estado;
  if (educacion) {
    mirar(
      'abandono',
      educacion.abandono / Math.max(0.05, educacion.base.abandono),
      100 * educacion.abandono,
    );
  }
  for (const m of MINISTERIOS) {
    const calidad = servicioDe(estado, m);
    mirar('servicio', -calidad, calidad, { ministerio: m });
  }
  // Política.
  mirar('popularidad', -estado.popularidad, estado.popularidad);
  for (const m of ministeriosConMinistro(gabinete)) {
    const ministro = gabinete.ministros[m];
    if (vacante(ministro)) continue;
    const competencia = competenciaDe(ministro, fecha);
    mirar('ministro', -competencia - 4 * (1 - pesoDe(m)), competencia, { ministerio: m });
  }
  const cohesion = cohesionDe(gabinete);
  mirar('desunion', -cohesion, cohesion);
  if (!gabinete.prioridades?.ministerios.length) mirar('prioridades', 1, 0);
  // Mundo.
  const compra = economia.demanda.importaciones - economia.demanda.exportaciones;
  mirar('comercio', compra, compra * pibNominal(economia));
  // (De cuánto se vende fuera a un solo país: tarea f56-t2.)
  const socios = sociosDe(partida, pais);
  const primero = socios?.lista.reduce((a, b) => (b.vende > a.vende ? b : a));
  if (socios && primero && socios.vende > 0) {
    const parte = primero.vende / socios.vende;
    mirar('clientes', parte, parte, { pais: primero.pais });
  }
  if (banca) {
    const capital = sumar(banca.bancos, (b) => b.capital);
    for (const [en, parte] of Object.entries(banca.exposicion)) {
      const otro = partida.paises[en];
      if (parte < 0.03 || !otro?.banca || capital <= 0) continue;
      const flojos = otro.banca.bancos.filter((b) => solvencia(b) < otro.banca!.exigido).length;
      const cerrado = otro.mercado?.cerrado ? 1 : 0;
      const riesgo = Math.max(cerrado, flojos / Math.max(1, otro.banca.bancos.length));
      const dinero = dineroEn(banca, en);
      // (Lo que se perdería, frente a lo que tienen los bancos para aguantarlo.)
      mirar('exposicion', (riesgo * dinero) / capital / 4, dinero * economia.nivelPrecios, {
        pais: en,
      });
    }
  }
  return vistos.filter(({ gravedad }) => Number.isFinite(gravedad) && gravedad > 0);
}

const areaDe = ({ problema, ministerio }: Pick<Visto, 'problema' | 'ministerio'>): Area =>
  problema === 'servicio' ? areaDelMinisterio(ministerio!) : PROBLEMA[problema].area;

// ── Lo que proponen ──

/** Las medidas de un problema: las suyas, o las del ministerio que funciona mal. */
const medidasDe = (
  partida: Partida,
  estado: ConGobierno,
  { problema, ministerio }: Pick<Visto, 'problema' | 'ministerio'>,
): TipoLey[] => {
  // (A un servicio que funciona mal no se le quita dinero.)
  if (problema === 'servicio') {
    return LEYES.filter((ley) => LEY[ley].ministerio === ministerio && !LEY[ley].recorte);
  }
  const { medidas } = PROBLEMA[problema];
  return SON_CUENTAS.includes(problema)
    ? [...medidas, ...recortesConMargen(partida, estado)]
    : medidas;
};

/** Los problemas que solo se arreglan gastando menos, o ingresando más, todos los años. */
const SON_CUENTAS: readonly Problema[] = ['deficit', 'intereses', 'credito', 'quiebra'];

/** Los recortes que más ahorran sin tocar los servicios que funcionan mal (tarea f30-a1). */
export function recortesConMargen(partida: Partida, estado: ConGobierno): TipoLey[] {
  const { ministerios } = estado.presupuesto;
  return RECORTES.map((ley) => {
    const { ministerio, recorte } = LEY[ley];
    const ahorra = ministerios[ministerio][recorte!.partida] * recorte!.parte;
    return { ley, nota: ahorra * margenDelServicio(estado, ministerio) ** 2 };
  })
    .filter(({ ley, nota }) => nota > 0 && sePuedeAplicar(partida, { tipo: 'medida', ley }))
    .sort((a, b) => b.nota - a.nota)
    .slice(0, S.recortes)
    .map(({ ley }) => ley);
}
/** Lo que cambia las cuentas todos los años, y no una sola vez. */
const deCadaAnio = (solucion: Solucion): boolean =>
  solucion.tipo === 'recorte' ||
  solucion.tipo === 'iva' ||
  (solucion.tipo === 'medida' && Boolean(LEY[solucion.ley].recorte));

/** El candidato que propondría para sustituir a un ministro: el más competente. */
export function sustitutoPara(partida: Partida, ministerio: Ministerio): Ministro | null {
  return (
    candidatosPara(partida, partida.jugador.paisId, ministerio).sort(
      (a, b) => b.competencia + 0.3 * b.imagen - (a.competencia + 0.3 * a.imagen),
    )[0] ?? null
  );
}

/** El cambio del presupuesto o de los impuestos que hace una solución, si es eso lo que hace. */
export function cambioDe(partida: Partida, solucion: Solucion): CambioPresupuesto | null {
  const estado = partida.paises[partida.jugador.paisId];
  if (solucion.tipo === 'gasto' || solucion.tipo === 'recorte') {
    return {
      tipo: 'partida',
      ministerio: solucion.tipo === 'gasto' ? solucion.ministerio : 'todos',
      partida: 'todas',
      factor: solucion.tipo === 'gasto' ? S.gasto : S.recorte,
      cuando: 'mes',
    };
  }
  if (solucion.tipo === 'recompra') return { tipo: 'recompra', importe: solucion.importe };
  if (solucion.tipo === 'iva' && estado?.presupuesto) {
    const { iva } = estado.presupuesto.impuestos;
    return { tipo: 'impuesto', impuesto: 'iva', valor: { ...iva, general: iva.general + S.iva } };
  }
  return null;
}

/** ¿Se puede aplicar ahora? */
export function sePuedeAplicar(partida: Partida, solucion: Solucion): boolean {
  const pais = partida.jugador.paisId;
  const estado = conGobierno(partida, pais);
  if (!estado) return false;
  const { gabinete, presupuesto, banca } = estado;
  switch (solucion.tipo) {
    case 'medida':
      return medidasPosibles(partida, pais, LEY[solucion.ley].ministerio).includes(solucion.ley);
    case 'gasto':
    case 'recorte':
      return true;
    case 'iva':
      return Boolean(presupuesto.impuestos.activos.iva && estado.camara);
    case 'campana':
      return (
        !vacante(gabinete.ministros[solucion.ministerio]) &&
        !campanaDesde(gabinete, solucion.ministerio, partida.fecha)
      );
    case 'sustituir':
      return (
        sePuedeCambiar(gabinete, solucion.ministerio) &&
        sustitutoPara(partida, solucion.ministerio) !== null
      );
    case 'prioridades':
      return (
        !prioridadesDesde(gabinete, partida.fecha) &&
        gabinete.prioridades?.ministerios.join() !== solucion.ministerios.join()
      );
    case 'regular':
      return Boolean(banca) && !impedimentoRegular(partida, pais, solucion);
    case 'sacar': {
      const previsto = preverExposicion(partida, pais, solucion.pais);
      return previsto !== null && !previsto.desde && previsto.saca > 0;
    }
    case 'recompra':
      return estado.tesoreria >= solucion.importe && presupuesto.deuda > 0;
    case 'mision': {
      const { no, coste } = preverMision(partida, pais, solucion);
      return no === null && estado.tesoreria >= coste;
    }
  }
}

/** Las soluciones que no son una medida, según el problema. */
function otrasDe(partida: Partida, estado: ConGobierno, visto: Visto): Solucion[] {
  const { gabinete, banca } = estado;
  const conMinistro = ministeriosConMinistro(gabinete);
  const peor = (de: (m: Ministerio) => number): Ministerio =>
    [...conMinistro].sort((a, b) => de(a) - de(b))[0]!;
  return PROBLEMA[visto.problema].otras.flatMap((otra): Solucion[] => {
    switch (otra) {
      case 'gasto':
        return [{ tipo: 'gasto', ministerio: visto.ministerio! }];
      case 'gastoTrabajo':
        return [{ tipo: 'gasto', ministerio: 'trabajo' }];
      case 'recorte':
        return [{ tipo: 'recorte' }];
      case 'iva':
        return [{ tipo: 'iva' }];
      case 'campana': {
        // De lo que mejor funciona.
        const mejor = peor((m) => -(preverCampana(estado, m)?.popularidad ?? -99));
        return (preverCampana(estado, mejor)?.popularidad ?? 0) > 0
          ? [{ tipo: 'campana', ministerio: mejor }]
          : [];
      }
      case 'sustituir':
        return [
          {
            tipo: 'sustituir',
            ministerio: visto.ministerio ?? peor((m) => gabinete.ministros[m].lealtad),
          },
        ];
      case 'prioridades': {
        // Los dos que peor funcionan de los que más se miran.
        const dos = [...conMinistro]
          .sort((a, b) => servicioDe(estado, a) / pesoDe(a) - servicioDe(estado, b) / pesoDe(b))
          .slice(0, 2);
        return [{ tipo: 'prioridades', ministerios: MINISTERIOS.filter((m) => dos.includes(m)) }];
      }
      case 'hipotecas':
      case 'capital': {
        if (!banca) return [];
        const cambio = otra === 'hipotecas' ? S.hipotecas : S.capital;
        return [
          { tipo: 'regular', que: otra, valor: ajustar(otra, banca.regulacion[otra] + cambio) },
        ];
      }
      case 'sacar':
        return [{ tipo: 'sacar', pais: visto.pais! }];
      case 'recompra':
        return [{ tipo: 'recompra', importe: Math.round(estado.tesoreria * S.recompra) }];
      case 'mision': {
        // A otro país que no sea del que ya se depende.
        const { paisId } = partida.jugador;
        if (!conComercio(estado)) return [];
        const [rama] = mejoresSectores(partida, paisId, estado, 1);
        const destinos = rama ? mejoresDestinos(partida, paisId, rama, 2) : [];
        const otro = destinos.find(({ con }) => con !== visto.pais);
        return rama && otro ? [{ tipo: 'mision', con: otro.con, rama }] : [];
      }
      default:
        return [];
    }
  });
}

/** Lo que propone un asesor ante un problema: lo que va con sus ideas y, si es bueno, lo que mejor sale. */
function proponer(
  partida: Partida,
  estado: ConGobierno,
  asesor: Asesor,
  visto: Visto,
  azar: Azar,
): Solucion[] {
  const acierto = aciertoDe(asesor, partida.fecha);
  const { ideologia } = personaDe(estado.gabinete.pais, asesor.semilla);
  // Los que aciertan miran las cuentas: con poco dinero, dejan lo que más cuesta.
  const mira = miraLasCuentas(acierto);
  const aprieto = aprietoDe(estado) * mira;
  const quedan = [
    ...medidasDe(partida, estado, visto).map((ley) => ({
      solucion: { tipo: 'medida', ley } as Solucion,
      peso:
        Math.exp(-Math.abs(LEY[ley].signo - ideologia) / S.porIdeas) *
        Math.exp((S.porAcierto * (notaDe(ley, estado) - 0.5) * acierto) / 100) *
        (LEY[ley].recorte ? 1 : pesoPorLasCuentas(estado, ley, mira)),
    })),
    ...otrasDe(partida, estado, visto).map((solucion) => ({
      solucion,
      peso: solucion.tipo === 'gasto' ? Math.exp(-aprieto) : 1,
    })),
  ].filter(({ solucion }) => sePuedeAplicar(partida, solucion));
  const cuantas = acierto >= S.muchasDesde ? S.muchas : S.pocas;
  const elegidas: Solucion[] = [];
  while (elegidas.length < cuantas && quedan.length > 0) {
    // (Con las cuentas mal, lo primero es algo que las arregle todos los años.)
    const primero = elegidas.length === 0 && SON_CUENTAS.includes(visto.problema);
    const suyas = primero ? quedan.filter(({ solucion }) => deCadaAnio(solucion)) : [];
    const lista = suyas.length > 0 ? suyas : quedan;
    let resto = azar.siguiente() * lista.reduce((t, { peso }) => t + peso, 0);
    const elegida = lista.find(({ peso }) => (resto -= peso) < 0) ?? lista.at(-1)!;
    quedan.splice(quedan.indexOf(elegida), 1);
    elegidas.push(elegida.solucion);
  }
  return elegidas;
}

/** Lo que un asesor cuenta este mes (null: nada). */
function mirarElPais(
  partida: Partida,
  estado: ConGobierno,
  area: Area,
  asesor: Asesor,
  problemas: readonly Visto[],
  fecha: string,
  azar: Azar,
): AvisoAsesor | null {
  const { dados } = estado.gabinete.asesores!;
  const acierto = aciertoDe(asesor, fecha);
  const umbral = 1 - (A.antes * (acierto - 50)) / 50;
  // (Uno del que ya se ha avisado no se repite, salvo que haya empeorado mucho.)
  const nuevos = problemas
    .filter((visto) => areaDe(visto) === area)
    .filter((visto) => {
      const dado = dados[claveDe(visto)];
      return (
        !dado ||
        sumarMeses(dado.fecha, PROBLEMA[visto.problema].repetir ?? A.repetir) <= fecha ||
        visto.gravedad > A.peor * Math.max(1, dado.gravedad)
      );
    })
    .sort((a, b) => b.gravedad - a.gravedad);
  const contar = (visto: Visto, grave: boolean): AvisoAsesor | null => {
    const soluciones = proponer({ ...partida, fecha }, estado, asesor, visto, azar);
    if (soluciones.length === 0) return null;
    dados[claveDe(visto)] = { fecha, gravedad: visto.gravedad };
    const { problema, valor, ministerio, pais } = visto;
    return {
      id: nuevoId(partida),
      area,
      problema,
      valor,
      ...(ministerio ? { ministerio } : {}),
      ...(pais ? { pais } : {}),
      grave,
      fecha,
      caduca: sumarMeses(fecha, A.meses),
      soluciones,
    };
  };
  // Una falsa alarma: algo pequeño, contado como si fuera grave (y lo grave de verdad, sin contar).
  if (azar.probabilidad(A.falsa * (1 - acierto / 100))) {
    const pequenos = nuevos.filter((v) => v.gravedad >= A.falsaDesde && v.gravedad < 1);
    if (pequenos.length > 0) return contar(azar.elegir(pequenos), true);
  }
  const ritmo = proponenMucho(partida, estado) ? 2 : 1;
  for (const visto of nuevos.filter(({ gravedad }) => gravedad >= umbral)) {
    const grave = visto.gravedad >= A.grave;
    const p = A.alMes * ritmo * (0.4 + acierto / 100) * (grave ? 2 : 1);
    if (!azar.probabilidad(Math.min(1, p))) return null;
    const aviso = contar(visto, grave);
    if (aviso) return aviso;
  }
  return null;
}

/** Un mes del equipo: cobra, retira lo que ya no pasa y cuenta lo que ve. */
export function mesDeLosAsesores(partida: Partida, fecha: string, azar: Azar): AvisoAsesor[] {
  ponerAsesores(partida);
  const pais = partida.jugador.paisId;
  const estado = conGobierno(partida, pais);
  const equipo = estado?.gabinete.asesores;
  if (!estado || !equipo) return [];
  estado.tesoreria -= costeDelEquipo(equipo, estado) / 12;
  if (equipoCaro(equipo, estado)) estado.popularidad = entre(estado.popularidad + R.caro, 0, 100);
  const problemas = problemasDe({ ...partida, fecha }, pais);
  // Lo que ha dejado de pasar, lo que caduca y lo que ya no tiene ninguna solución.
  equipo.avisos = equipo.avisos.filter((aviso) => {
    const ahora = problemas.find((visto) => claveDe(visto) === claveDe(aviso));
    if (!ahora || aviso.caduca <= fecha) return false;
    aviso.valor = ahora.valor;
    return (
      ahora.gravedad >= A.falsaDesde &&
      aviso.soluciones.some((solucion) => sePuedeAplicar({ ...partida, fecha }, solucion))
    );
  });
  const maximo = proponenMucho(partida, estado) ? A.pendientesMucho : A.pendientes;
  const nuevos: AvisoAsesor[] = [];
  for (const area of AREAS) {
    const asesor = equipo.asesores[area];
    if (!asesor || recienLlegado(asesor, fecha)) continue;
    if (equipo.avisos.filter((aviso) => aviso.area === area).length >= maximo) continue;
    const aviso = mirarElPais(partida, estado, area, asesor, problemas, fecha, azar);
    if (aviso) nuevos.push(aviso);
  }
  equipo.avisos = [...equipo.avisos, ...nuevos];
  return nuevos;
}

// ── Lo que decide el jugador ──

export type AccionAsesores =
  /** Contratar a un candidato en un área, o dejarla sin asesor (null). */
  | { tipo: 'contratar'; area: Area; semilla: number | null }
  /** Aplicar una de las soluciones de un aviso; las medidas, por una vía. */
  | { tipo: 'aplicarAviso'; aviso: string; solucion: number; via?: Via }
  | { tipo: 'descartarAviso'; aviso: string };

/** Lo que suma o resta a una medida quien la ha preparado. */
export const notaDelAsesor = (asesor: Asesor | undefined, fecha: string): number =>
  asesor ? (S.porPreparacion * (preparacionDe(asesor, fecha) - 50)) / 50 : 0;

/** Lo que se sabe de una medida que propone un asesor. */
export function preverMedidaDelAsesor(
  partida: Partida,
  area: Area,
  ley: TipoLey,
  via: Via,
): PrevisionMedida | null {
  const pais = partida.jugador.paisId;
  const asesor = partida.paises[pais]?.gabinete?.asesores?.asesores[area];
  return preverMedida(partida, pais, ley, via, notaDelAsesor(asesor, partida.fecha));
}

function aplicarSolucion(
  partida: Partida,
  estado: ConGobierno,
  aviso: AvisoAsesor,
  solucion: Solucion,
  via: Via | undefined,
  azar: Azar,
): boolean {
  const pais = partida.jugador.paisId;
  if (!sePuedeAplicar(partida, solucion)) return false;
  const cambio = cambioDe(partida, solucion);
  switch (solucion.tipo) {
    case 'medida': {
      const elegida = via ?? viasDe(estado.gabinete, solucion.ley)[0];
      const asesor = estado.gabinete.asesores?.asesores[aviso.area];
      const extra = notaDelAsesor(asesor, partida.fecha);
      return Boolean(elegida && aprobarMedida(partida, pais, solucion.ley, elegida, azar, extra));
    }
    case 'gasto':
    case 'recorte':
    case 'recompra':
      partida.cambiosPresupuesto = [...(partida.cambiosPresupuesto ?? []), cambio!];
      return true;
    case 'iva':
      return registrarImpuestos(partida, [cambio as CambioImpuesto], azar) !== null;
    case 'campana':
      return hacerCampana(partida, pais, { ministerio: solucion.ministerio });
    case 'sustituir': {
      const candidato = sustitutoPara(partida, solucion.ministerio)!.semilla;
      return (
        nombrar(partida, pais, [{ ministerio: solucion.ministerio, candidato }], azar) !== null
      );
    }
    case 'prioridades':
      return ponerPrioridades(partida, pais, solucion.ministerios);
    case 'regular':
      return decidirBanca(partida, pais, solucion);
    case 'sacar':
      return decidirBanca(partida, pais, { tipo: 'exposicion', pais: solucion.pais });
    case 'mision':
      return decidirComercio(partida, pais, { mision: solucion }) !== null;
  }
}

/** Aplica lo que decide el jugador sobre sus asesores; dice si se ha podido. */
export function decidirAsesores(partida: Partida, accion: AccionAsesores, azar: Azar): boolean {
  if (accion.tipo === 'contratar') return contratar(partida, accion.area, accion.semilla);
  const estado = conGobierno(partida, partida.jugador.paisId);
  const equipo = estado?.gabinete.asesores;
  const aviso = equipo?.avisos.find(({ id }) => id === accion.aviso);
  if (!estado || !equipo || !aviso) return false;
  if (accion.tipo === 'aplicarAviso') {
    const solucion = aviso.soluciones[accion.solucion];
    if (!solucion || !aplicarSolucion(partida, estado, aviso, solucion, accion.via, azar)) {
      return false;
    }
  }
  equipo.avisos = equipo.avisos.filter((x) => x !== aviso);
  return true;
}

/** Lo que cuesta (o ahorra) al año una solución del presupuesto, en dólares. */
export function dineroDe(estado: EstadoPais, solucion: Solucion): number {
  const { presupuesto } = estado;
  if (!presupuesto) return 0;
  if (solucion.tipo === 'gasto') {
    return (S.gasto - 1) * gastoMinisterio(presupuesto, solucion.ministerio);
  }
  if (solucion.tipo === 'recorte') {
    return MINISTERIOS.reduce((t, m) => t + (S.recorte - 1) * gastoMinisterio(presupuesto, m), 0);
  }
  return solucion.tipo === 'recompra' ? solucion.importe : 0;
}

/** El tipo de una subida, para enseñarla («+6 %», «+1 punto»). */
export const CUANTO = { gasto: S.gasto - 1, recorte: S.recorte - 1, iva: S.iva };
export type ValorIva = Extract<ValorImpuesto, { general: number }>;

/** Sistema de los asesores: cada mes, al final, cuando ya se sabe cómo ha ido. */
export const sistemaAsesores: Sistema = (pasos, partida, azar) => {
  for (const paso of pasos) {
    if (paso.ritmo !== 'mensual') continue;
    const nuevos = mesDeLosAsesores(partida, paso.fecha, azar);
    const { fecha, hora } = momentoDe(horaAbsoluta(partida) + 1);
    for (const aviso of nuevos) {
      partida.agenda = programar(partida.agenda, {
        id: aviso.id,
        titulo: '',
        texto: '',
        fecha,
        hora,
        importante: false,
        origen: 'politica',
        asesor: aviso,
      });
    }
  }
};
