/**
 * Los ministros de cada país (tarea f29-t1; decisión del jugador, 22/12/2026: influyen, traen
 * propuestas y se nombran entre candidatos).
 *
 * - Cada ministerio tiene un ministro con su competencia, su lealtad, su imagen, su perfil y sus
 *   ideas. Con uno bueno, el mismo dinero rinde más y las leyes salen mejor; con uno malo, menos.
 * - Los años en el puesto enseñan, y los recién llegados rinden menos unos meses: cambiar mucho
 *   empeora las cosas.
 * - Uno poco leal filtra lo que se habla o dimite. Cualquiera puede verse en un escándalo. Donde el
 *   poder es cerrado, un Gobierno poco leal conspira.
 * - Cesar a un buen ministro cuesta popularidad y lealtad; al que se culpa de algo que ha ido mal, la
 *   recupera.
 * - Al empezar, cada ministerio rinde lo que rendía en 2010: a nadie le cambia el servicio por esto.
 * - La IA nombra y cesa igual: mejor cuanto mejor funciona su Presidencia.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/ministros.json.
 */
import {
  avisar,
  cambiarPopularidad,
  conDatos,
  DEFINICION,
  servicioDe,
  type Acontecimiento,
  type PaisConDatos,
  type TipoAcontecimiento,
} from './acontecimientos';
import { crearAzar, type Azar } from './azar';
import config from './config/ministros.json';
import { remodelar } from './config/presidencia.json';
import politicos from './config/sistemas-politicos.json';
import { anotarDecision, LEY, type TipoLey } from './decisiones-ia';
import { cambiarConfianza } from './economia';
import { sumarMeses } from './efectos';
import type { Equipo } from './asesores';
import type { Mesa } from './medidas';
import {
  dependeDe,
  factorDePresidencia,
  mesDePresidencia,
  ministeriosConMinistro,
  sincronizar,
} from './presidencia';
import type { Sistema } from './motor';
import type { EstadoPais, Partida } from './partida';
import { numeroDe, personaDe } from './personas';
import { MINISTERIOS, type Ministerio } from './presupuesto';
import { calidadObjetivo } from './servicios';
import { sistemaDe, type SistemaPolitico } from './sistema-politico';

export type Perfil = keyof typeof config.perfiles;
interface DefinicionPerfil {
  competencia: [number, number];
  lealtad: [number, number];
  imagen: [number, number];
  votos: number;
  escandalo: number;
}
export const PERFIL = config.perfiles as unknown as Record<Perfil, DefinicionPerfil>;
export const PERFILES = Object.keys(config.perfiles) as Perfil[];

export interface Ministro {
  /** De ella salen su nombre, su edad, su cara y sus ideas (personas.ts). */
  semilla: number;
  perfil: Perfil;
  /** De 0 a 100. */
  competencia: number;
  lealtad: number;
  imagen: number;
  /** Desde cuándo ocupa el puesto. */
  desde: string;
  /** Los meses que le quedan de escándalo. */
  escandalo?: number;
  /** Hasta cuándo se le culpa de algo que ha ido mal en su ministerio. */
  culpa?: string;
}

/** El Gobierno de un país. */
export interface Gabinete {
  pais: string;
  regimen: string | null;
  ministros: Record<Ministerio, Ministro>;
  /** Lo que rendía cada ministerio al empezar: la calidad de entonces ya lo cuenta. */
  referencia: Record<Ministerio, number>;
  /** Los votos que daban sus ministros al empezar. */
  votos: number;
  /** Los cambios de ministros de los últimos meses (se van olvidando). */
  cambios: number;
  /** Los candidatos que no se han confirmado. */
  vetados?: number[];
  // Lo decidido desde Presidencia (src/sim/presidencia.ts):
  /** Los ministerios que dependen de otro, y desde cuándo. */
  dependen?: Partial<Record<Ministerio, { de: Ministerio; desde: string }>>;
  /** Hasta cuándo no se puede volver a intentar unir ministerios (se perdió la votación). */
  sinFusionesHasta?: string;
  prioridades?: { ministerios: Ministerio[]; desde: string };
  /** Lo cansada que está la gente de campañas (0 a 1) y la última de cada ministerio. */
  campanas?: { cansancio: number; ultimas: Partial<Record<Ministerio, string>> };
  /** Cuándo fue la última remodelación grande. */
  remodelado?: string;
  /** Lo que tiene sobre la mesa el Gobierno del jugador (src/sim/medidas.ts). */
  mesa?: Mesa;
  /** Los asesores del jugador (src/sim/asesores.ts). */
  asesores?: Equipo;
}

/** Un cambio: quién entra en un ministerio (su semilla). */
export interface Nombramiento {
  ministerio: Ministerio;
  candidato: number;
}

/** Lo que se cuenta de los ministros en una noticia. */
export interface CambioDeMinistro {
  ministerio: Ministerio;
  sale?: number;
  entra?: number;
}

const { rendimiento: r, cesar: c, mes, riesgos, culpa: q, ia, votos: v } = config;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const nota = (n: number): number => Math.round(entre(n, 1, 99) * 10) / 10;

/** Los meses que pasan entre dos fechas. */
const mesesEntre = (desde: string, hasta: string): number =>
  Math.max(
    0,
    (Number(hasta.slice(0, 4)) - Number(desde.slice(0, 4))) * 12 +
      Number(hasta.slice(5, 7)) -
      Number(desde.slice(5, 7)),
  );

/** Cuánto se mira cada ministerio. */
export const pesoDe = (ministerio: Ministerio): number =>
  (config.peso as Partial<Record<Ministerio, number>>)[ministerio] ?? config.peso.resto;

export const sistemaPolitico = (gabinete: Pick<Gabinete, 'pais' | 'regimen'>): SistemaPolitico =>
  sistemaDe(gabinete.pais, gabinete.regimen);

/** El grupo del que salen los ministros en un régimen cerrado; null en los demás. */
export const grupoDe = (gabinete: Pick<Gabinete, 'regimen'>): Perfil | null =>
  ((config.grupos as Record<string, string>)[gabinete.regimen ?? ''] as Perfil | undefined) ?? null;

/** Alguien con un perfil: lo que vale sale siempre igual de su semilla. */
export function crearMinistro(semilla: number, perfil: Perfil, desde: string): Ministro {
  const azar = crearAzar((semilla ^ 0x5bd1e995) >>> 0);
  const d = PERFIL[perfil];
  const de = ([min, max]: [number, number]): number =>
    Math.round(min + (max - min) * azar.siguiente());
  return {
    semilla,
    perfil,
    competencia: de(d.competencia),
    lealtad: de(d.lealtad),
    imagen: de(d.imagen),
    desde,
  };
}

/** Lo que sabe hacer hoy: su competencia y lo aprendido en el puesto. */
export function competenciaDe(ministro: Ministro, fecha: string): number {
  const aprendido = Math.min(1, mesesEntre(ministro.desde, fecha) / r.mesesExperiencia);
  return Math.min(99, ministro.competencia + r.experiencia * aprendido);
}

/** Cuánto le falta a un recién llegado para hacerse con el ministerio (1 el primer mes, 0 después). */
export const novatada = (ministro: Ministro, fecha: string): number =>
  Math.max(0, 1 - mesesEntre(ministro.desde, fecha) / r.mesesNovato);

/** Lo que rinde el dinero de un ministerio con este ministro (1 = lo normal). */
export function rendimientoDe(ministro: Ministro, fecha: string): number {
  return (
    1 +
    (r.porCompetencia * (competenciaDe(ministro, fecha) - r.neutra)) / 40 -
    r.novato * novatada(ministro, fecha)
  );
}

/** Lo que mejora o empeora una ley por el ministro que la lleva (puntos de su nota). */
export function notaDelMinistro(
  estado: Pick<EstadoPais, 'gabinete'>,
  ministerio: Ministerio,
  fecha: string,
): number {
  const ministro = estado.gabinete?.ministros[ministerio];
  return ministro ? (config.porLey * (competenciaDe(ministro, fecha) - r.neutra)) / 40 : 0;
}

/** Lleva a los servicios lo que rinde cada ministerio, frente a lo que rendía al empezar. */
export function ponerRendimientos(estado: EstadoPais, fecha: string): void {
  const { gabinete, presupuesto } = estado;
  if (!gabinete || !presupuesto?.servicios) return;
  const rendimiento = {} as Record<Ministerio, number>;
  for (const m of MINISTERIOS) {
    rendimiento[m] =
      Math.round(
        (1000 *
          rendimientoDe(gabinete.ministros[m], fecha) *
          factorDePresidencia(gabinete, m, fecha)) /
          gabinete.referencia[m],
      ) / 1000;
  }
  presupuesto.servicios.rendimiento = rendimiento;
}

const sumaDeVotos = (gabinete: Pick<Gabinete, 'ministros'>): number =>
  MINISTERIOS.reduce((t, m) => t + PERFIL[gabinete.ministros[m].perfil].votos, 0);

/** Lo unido que está el Gobierno, de 0 a 100: la lealtad media, menos si piensan muy distinto. */
export function cohesionDe(gabinete: Pick<Gabinete, 'pais' | 'ministros'>): number {
  const todos = MINISTERIOS.map((m) => gabinete.ministros[m]);
  const lealtad = todos.reduce((t, x) => t + x.lealtad, 0) / todos.length;
  const ideas = todos.map((x) => personaDe(gabinete.pais, x.semilla).ideologia);
  const media = ideas.reduce((a, b) => a + b, 0) / ideas.length;
  const distancia = Math.sqrt(ideas.reduce((t, i) => t + (i - media) ** 2, 0) / ideas.length);
  return entre(lealtad - 5 * distancia, 0, 100);
}

/** Lo que suma (o resta) el Gobierno al apoyo en el Parlamento, por quienes lo forman. */
export function votosDelGobierno(gabinete: Gabinete): number {
  const dan = entre(sumaDeVotos(gabinete) - gabinete.votos, -v.maximo, v.maximo);
  const falta = Math.max(0, v.cohesionBaja - cohesionDe(gabinete));
  return Math.round((dan - v.porCohesion * falta) * 1000) / 1000 || 0;
}

/** El Gobierno de un país en `fecha`: siempre el mismo al empezar una partida. */
export function gabineteInicial(pais: string, regimen: string | null, fecha: string): Gabinete {
  const grupo = grupoDe({ regimen });
  const pesos = Object.entries(grupo ? config.en2010.cerrado : config.en2010.abierto);
  const total = pesos.reduce((t, [, p]) => t + p, 0);
  const ministros = {} as Record<Ministerio, Ministro>;
  const referencia = {} as Record<Ministerio, number>;
  for (const m of MINISTERIOS) {
    const azar = crearAzar(numeroDe(`${pais}-${m}`));
    let resto = azar.siguiente() * total;
    const elegido = pesos.find(([, p]) => (resto -= p) < 0)?.[0] ?? pesos[0]![0];
    const perfil = elegido === 'grupo' ? grupo! : (elegido as Perfil);
    ministros[m] = crearMinistro(
      azar.entero(1, 0x7fffffff),
      perfil,
      sumarMeses(`${fecha.slice(0, 7)}-01`, -azar.entero(8, 46)),
    );
    referencia[m] = Math.round(1000 * rendimientoDe(ministros[m], fecha)) / 1000;
  }
  return {
    pais,
    regimen,
    ministros,
    referencia,
    votos: Math.round(sumaDeVotos({ ministros }) * 1000) / 1000 || 0,
    cambios: 0,
  };
}

/** Pone el Gobierno a los países que no lo tienen (al empezar, o al cargar una partida anterior). */
export function ponerGabinetes(
  partida: Partida,
  regimenes: Readonly<Record<string, { regimen: string | null } | undefined>>,
): void {
  for (const [pais, estado] of Object.entries(partida.paises)) {
    if (estado.gabinete || !conDatos(estado)) continue;
    estado.gabinete = gabineteInicial(pais, regimenes[pais]?.regimen ?? null, partida.fecha);
    ponerRendimientos(estado, partida.fecha);
  }
}

export const faltanGabinetes = (partida: Partida): boolean =>
  Object.values(partida.paises).some((estado) => conDatos(estado) && !estado.gabinete);

const trimestreDe = (fecha: string): string =>
  `${fecha.slice(0, 4)}-${Math.floor((Number(fecha.slice(5, 7)) - 1) / 3)}`;

/**
 * Los ocho candidatos que hay para un ministerio: cambian cada trimestre, no por volver a mirar. Los
 * que ya están en el Gobierno o no se han confirmado, no salen.
 */
export function candidatosPara(
  partida: Pick<Partida, 'id' | 'fecha' | 'paises'>,
  pais: string,
  ministerio: Ministerio,
): Ministro[] {
  const gabinete = partida.paises[pais]?.gabinete;
  if (!gabinete) return [];
  const grupo = grupoDe(gabinete);
  const azar = crearAzar(
    numeroDe(`${partida.id}-${pais}-${ministerio}-${trimestreDe(partida.fecha)}`),
  );
  const fuera = new Set([
    ...MINISTERIOS.map((m) => gabinete.ministros[m].semilla),
    ...(gabinete.vetados ?? []),
  ]);
  return (grupo ? config.candidatos.cerrado : config.candidatos.abierto)
    .map((perfil) =>
      crearMinistro(
        azar.entero(1, 0x7fffffff),
        perfil === 'grupo' ? grupo! : (perfil as Perfil),
        partida.fecha,
      ),
    )
    .filter(({ semilla }) => !fuera.has(semilla));
}

/** ¿Está vacante el puesto? (Lo lleva un interino.) */
export const vacante = (ministro: Ministro): boolean => ministro.perfil === 'interino';

const seLeCulpa = (ministro: Ministro, fecha: string): boolean => (ministro.culpa ?? '') > fecha;

/** ¿Se puede cambiar hoy al ministro de un ministerio? */
export function sePuedeCambiar(gabinete: Gabinete, ministerio: Ministerio): boolean {
  if (dependeDe(gabinete, ministerio)) return false;
  return sistemaPolitico(gabinete).cesar || vacante(gabinete.ministros[ministerio]);
}

/** La probabilidad de que el Senado o el Parlamento confirmen a un candidato (1 donde no hace falta). */
export function probabilidadDeConfirmar(
  estado: Pick<EstadoPais, 'gabinete' | 'camara' | 'popularidad'>,
  perfil: Perfil,
): number {
  if (!estado.gabinete || !sistemaPolitico(estado.gabinete).confirma) return 1;
  const p = politicos.confirmar;
  return entre(
    p.base +
      p.porMayoria * (estado.camara?.mayoria ?? 0) +
      p.porPopularidad * (estado.popularidad - config.mes.popularidadNeutra) +
      ((p.perfiles as Partial<Record<Perfil, number>>)[perfil] ?? 0),
    p.limites[0]!,
    p.limites[1]!,
  );
}

/** Lo que pasaría al hacer unos cambios en el Gobierno. */
export interface PrevisionCambio {
  /** Puntos de popularidad, y por qué. */
  popularidad: number;
  porque: {
    imagen: number;
    culpa: number;
    escandalo: number;
    entra: number;
    inestabilidad: number;
    /** Una remodelación grande: un impulso, o desgobierno si es la segunda seguida. */
    remodelacion: number;
    /** El primer ministro, en un país semipresidencial. */
    primerMinistro: number;
  };
  /** Puntos de lealtad que pierden los demás ministros. */
  lealtad: number;
  /** Lo que cambia el apoyo en el Parlamento (tanto por uno). */
  votos: number;
  /** Lo que rinde el dinero de cada ministerio: ahora, al cambiar y cuando se haya hecho al puesto. */
  rinde: { ministerio: Ministerio; antes: number; alLlegar: number; despues: number }[];
  /** La probabilidad de que los confirmen a todos. */
  confirmar: number;
}

const redondo = (n: number): number => Math.round(n * 10) / 10 || 0;

/** ¿Hubo hace poco otra remodelación grande? */
export const remodelacionReciente = (gabinete: Gabinete, fecha: string): boolean =>
  Boolean(gabinete.remodelado) && sumarMeses(gabinete.remodelado!, remodelar.meses) > fecha;

export function preverCambios(
  partida: Partida,
  pais: string,
  cambios: readonly { ministerio: Ministerio; ministro: Ministro }[],
): PrevisionCambio | null {
  const estado = partida.paises[pais];
  const gabinete = estado?.gabinete;
  if (!gabinete || cambios.length === 0) return null;
  const { fecha } = partida;
  const porque = {
    imagen: 0,
    culpa: 0,
    escandalo: 0,
    entra: 0,
    inestabilidad: 0,
    remodelacion: 0,
    primerMinistro: 0,
  };
  let lealtad = 0;
  let confirmar = 1;
  const rinde: PrevisionCambio['rinde'] = [];
  const grupo = grupoDe(gabinete);
  cambios.forEach(({ ministerio, ministro }, i) => {
    const sale = gabinete.ministros[ministerio];
    const peso = pesoDe(ministerio);
    if (!vacante(sale)) {
      const motivo = seLeCulpa(sale, fecha) || Boolean(sale.escandalo);
      porque.imagen -= c.porImagen * (sale.imagen - 50) * peso;
      if (seLeCulpa(sale, fecha)) porque.culpa += c.culpa * peso;
      if (sale.escandalo) porque.escandalo += c.escandalo * peso;
      lealtad += motivo || sale.imagen < 45 ? c.lealtadConMotivo : c.lealtadSinMotivo;
      if (gabinete.cambios + i + 1 > c.cambiosNormales) porque.inestabilidad -= c.inestabilidad;
      if (grupo && sale.perfil === grupo && ministro.perfil !== grupo) {
        lealtad += c.lealtadDelGrupo / 4;
      }
    }
    porque.entra += c.alEntrar * (ministro.imagen - 50) * peso;
    confirmar *= probabilidadDeConfirmar(estado, ministro.perfil);
    rinde.push({
      ministerio,
      antes: rendimientoDe(sale, fecha),
      alLlegar: rendimientoDe({ ...ministro, desde: fecha }, fecha),
      despues: rendimientoDe({ ...ministro, desde: fecha }, sumarMeses(fecha, r.mesesNovato)),
    });
  });
  if (cambios.length >= remodelar.minimo) {
    porque.remodelacion = remodelacionReciente(gabinete, fecha)
      ? remodelar.repetida
      : remodelar.impulso;
    // (Una remodelación ya cuenta con que cambien muchos.)
    porque.inestabilidad /= 2;
  }
  const { primerMinistro } = remodelar;
  if (
    sistemaPolitico(gabinete).primerMinistro &&
    cambios.some(({ ministerio }) => ministerio === 'presidencia')
  ) {
    porque.primerMinistro = entre(
      primerMinistro.porPunto * (primerMinistro.desgastado - estado.popularidad),
      0,
      primerMinistro.maximo,
    );
    lealtad += primerMinistro.lealtad;
  }
  const nuevos = { ...gabinete.ministros };
  for (const { ministerio, ministro } of cambios) nuevos[ministerio] = ministro;
  return {
    popularidad: redondo(
      entre(
        Object.values(porque).reduce((a, b) => a + b, 0),
        -c.maximo,
        c.maximo,
      ),
    ),
    porque,
    lealtad: redondo(Math.min(12, lealtad)),
    votos: votosDelGobierno({ ...gabinete, ministros: nuevos }) - votosDelGobierno(gabinete),
    rinde,
    confirmar,
  };
}

/** Un interino para un puesto que se queda vacío. */
export const crearInterino = (pais: string, ministerio: Ministerio, fecha: string): Ministro =>
  crearMinistro(numeroDe(`${pais}-${ministerio}-${fecha}-interino`), 'interino', fecha);

/**
 * Hace unos cambios en el Gobierno, de una vez. Si hace falta que los confirmen, se vota cada uno: el
 * que no lo consigue deja su puesto en manos de un interino. Devuelve lo que se anota en el historial
 * (null si no se podía).
 */
export function nombrar(
  partida: Partida,
  pais: string,
  pedidos: readonly Nombramiento[],
  azar: Azar,
  fecha = partida.fecha,
): Acontecimiento | null {
  const estado = partida.paises[pais];
  if (!conDatos(estado) || !estado.gabinete) return null;
  const { gabinete } = estado;
  const vistos = new Set<Ministerio>();
  const cambios = pedidos.flatMap(({ ministerio, candidato }) => {
    if (vistos.has(ministerio) || !MINISTERIOS.includes(ministerio)) return [];
    if (!sePuedeCambiar(gabinete, ministerio)) return [];
    const ministro = candidatosPara(partida, pais, ministerio).find((x) => x.semilla === candidato);
    if (!ministro) return [];
    vistos.add(ministerio);
    return [{ ministerio, ministro: { ...ministro, desde: fecha } }];
  });
  const prevision = preverCambios({ ...partida, fecha }, pais, cambios);
  if (!prevision) return null;
  // Los que siguen, menos tranquilos; los aliados, más si se va uno de los suyos.
  const seVanAliados = cambios.some(
    ({ ministerio, ministro }) =>
      gabinete.ministros[ministerio].perfil === 'aliado' && ministro.perfil !== 'aliado',
  );
  for (const m of MINISTERIOS) {
    if (vistos.has(m) || dependeDe(gabinete, m)) continue;
    const x = gabinete.ministros[m];
    x.lealtad = nota(
      x.lealtad -
        prevision.lealtad -
        (seVanAliados && x.perfil === 'aliado' ? c.lealtadAliados : 0),
    );
  }
  const rechazados: CambioDeMinistro[] = [];
  const hechos: CambioDeMinistro[] = [];
  for (const { ministerio, ministro } of cambios) {
    const sale = gabinete.ministros[ministerio];
    if (!vacante(sale)) gabinete.cambios += 1;
    const salia = vacante(sale) ? {} : { sale: sale.semilla };
    const probabilidad = probabilidadDeConfirmar(estado, ministro.perfil);
    if (probabilidad >= 1 || azar.probabilidad(probabilidad)) {
      gabinete.ministros[ministerio] = ministro;
      hechos.push({ ministerio, ...salia, entra: ministro.semilla });
    } else {
      gabinete.ministros[ministerio] = crearInterino(pais, ministerio, fecha);
      gabinete.vetados = [...(gabinete.vetados ?? []), ministro.semilla].slice(-20);
      rechazados.push({ ministerio, ...salia, entra: ministro.semilla });
    }
  }
  if (cambios.length >= remodelar.minimo) gabinete.remodelado = fecha;
  sincronizar(gabinete);
  ponerRendimientos(estado, fecha);
  let hecho: Acontecimiento | null = null;
  if (rechazados.length > 0) {
    hecho = anotarDecision(partida, pais, 'nombramientoRechazado', {
      fecha,
      intensidad: 2,
      popularidad:
        politicos.confirmar.popularidad * rechazados.length +
        (hechos.length === 0 ? prevision.popularidad : 0),
      ministros: rechazados,
    });
  }
  if (hechos.length === 0) return hecho;
  // (De otros países solo se informa de los cambios importantes.)
  if (
    pais !== partida.jugador.paisId &&
    hechos.length === 1 &&
    pesoDe(hechos[0]!.ministerio) <= 1
  ) {
    cambiarPopularidad(estado, 'gobierno', prevision.popularidad);
    return hecho;
  }
  const tipo =
    hechos.length > 1
      ? 'remodelacion'
      : hechos[0]!.sale === undefined
        ? 'ministroNombrado'
        : 'ministroCesado';
  return anotarDecision(partida, pais, tipo, {
    fecha,
    intensidad: 2,
    popularidad: prevision.popularidad,
    ministros: hechos,
  });
}

/** Deja vacío un ministerio: lo lleva un interino hasta que se nombre a alguien. */
function dejarVacante(estado: PaisConDatos, pais: string, m: Ministerio, fecha: string): Ministro {
  const gabinete = estado.gabinete!;
  const sale = gabinete.ministros[m];
  gabinete.ministros[m] = crearInterino(pais, m, fecha);
  gabinete.cambios += 1;
  return sale;
}

/** El jugador cesa a un ministro sin tener sustituto (tarea f34-t2). Dice si se ha podido. */
export function cesarMinistro(partida: Partida, pais: string, m: Ministerio): boolean {
  const estado = partida.paises[pais];
  if (!conDatos(estado) || !estado.gabinete) return false;
  if (!sePuedeCambiar(estado.gabinete, m) || vacante(estado.gabinete.ministros[m])) return false;
  dejarVacante(estado, pais, m, partida.fecha);
  sincronizar(estado.gabinete);
  ponerRendimientos(estado, partida.fecha);
  return true;
}

const riesgoPorLealtad = (
  lealtad: number,
  d: { desde: number; maximo: number; exponente?: number },
): number =>
  lealtad >= d.desde ? 0 : d.maximo * Math.pow((d.desde - lealtad) / d.desde, d.exponente ?? 1);

/** El riesgo (0 a 1) de cada cosa en un año, con el Gobierno como está. */
export function riesgosDelGobierno(estado: EstadoPais): {
  filtracion: number;
  dimision: number;
  escandalo: number;
  conspiracion: number;
} {
  const { gabinete } = estado;
  if (!gabinete) return { filtracion: 0, dimision: 0, escandalo: 0, conspiracion: 0 };
  const alAnio = (al: (x: Ministro) => number): number =>
    1 - MINISTERIOS.reduce((p, m) => p * (1 - al(gabinete.ministros[m])), 1) ** 12;
  return {
    filtracion: alAnio((x) => riesgoPorLealtad(x.lealtad, riesgos.filtracion)),
    dimision: alAnio((x) => riesgoPorLealtad(x.lealtad, riesgos.dimision)),
    escandalo: alAnio((x) => riesgoDeEscandalo(estado, x)),
    conspiracion: 1 - (1 - riesgoDeConspiracion(gabinete)) ** 12,
  };
}

function riesgoDeEscandalo(estado: EstadoPais, ministro: Ministro): number {
  if (ministro.escandalo) return 0;
  const e = riesgos.escandalo;
  // (Donde la Justicia funciona mal hay más corrupción.)
  const justicia = Math.pow(e.justicia, (50 - servicioDe(estado, 'justicia')) / 25);
  return e.alMes * PERFIL[ministro.perfil].escandalo * justicia;
}

/** Solo donde el poder es cerrado: los ministros poco leales se juntan. */
function riesgoDeConspiracion(gabinete: Gabinete): number {
  if (!sistemaPolitico(gabinete).cerrado) return 0;
  const media =
    MINISTERIOS.reduce((t, m) => t + gabinete.ministros[m].lealtad, 0) / MINISTERIOS.length;
  return riesgoPorLealtad(media, riesgos.conspiracion);
}

/** Lo que ha pasado el último mes en cada ministerio: cambia la imagen de quien lo lleva. */
function repartirCulpas(estado: PaisConDatos, desde: string, fecha: string): void {
  const gabinete = estado.gabinete!;
  for (const hecho of estado.historial ?? []) {
    if (hecho.fecha < desde || hecho.fecha >= fecha) continue;
    const m = hecho.resultado
      ? LEY[hecho.tipo as TipoLey]?.ministerio
      : DEFINICION[hecho.tipo as TipoAcontecimiento]?.ministerio;
    if (!m) continue;
    const ministro = gabinete.ministros[m];
    if (hecho.resultado) {
      const puntos = { bien: q.leyBien, regular: 0, mal: q.leyMal }[hecho.resultado];
      ministro.imagen = nota(ministro.imagen + puntos);
      continue;
    }
    if (hecho.popularidad >= 0) continue;
    // Un buen ministro sale mejor parado de lo mismo.
    const parado = 1.6 - competenciaDe(ministro, fecha) / 100;
    ministro.imagen = nota(ministro.imagen - q.porIntensidad * hecho.intensidad * parado);
    if (hecho.intensidad >= q.desde) ministro.culpa = sumarMeses(fecha, q.meses);
  }
}

/** Un mes en la vida de los ministros de un país. */
function mesDeLosMinistros(
  partida: Partida,
  pais: string,
  estado: PaisConDatos,
  fecha: string,
  azar: Azar,
): void {
  const gabinete = estado.gabinete!;
  const { presupuesto, economia } = estado;
  const propio = pais === partida.jugador.paisId;
  const grupo = grupoDe(gabinete);
  // (Al cargar una partida, el ministro de dos ministerios es otra vez uno.)
  sincronizar(gabinete);
  gabinete.cambios = Math.max(0, gabinete.cambios * (1 - mes.olvidoCambios));
  if (gabinete.cambios < 0.05) gabinete.cambios = 0;
  repartirCulpas(estado, sumarMeses(fecha, -1), fecha);
  const fuera = grupo
    ? MINISTERIOS.filter((m) => gabinete.ministros[m].perfil !== grupo).length / MINISTERIOS.length
    : 0;
  const contar = (
    tipo: 'filtracion' | 'ministroDimite' | 'escandaloMinistro' | 'conspiracion',
    popularidad: number,
    ministros: CambioDeMinistro[],
  ): void => {
    if (!propio && (tipo === 'filtracion' || pesoDe(ministros[0]!.ministerio) < 1)) {
      cambiarPopularidad(estado, 'gobierno', popularidad);
      return;
    }
    const hecho = anotarDecision(partida, pais, tipo, {
      fecha,
      intensidad: tipo === 'filtracion' ? 1 : 2,
      popularidad,
      ministros,
    });
    if (propio) avisar(partida, hecho, tipo !== 'filtracion');
  };
  for (const m of ministeriosConMinistro(gabinete)) {
    const ministro = gabinete.ministros[m];
    if (vacante(ministro)) continue;
    const d = PERFIL[ministro.perfil];
    const { servicios } = presupuesto;
    const recorte = servicios
      ? Math.max(0, servicios.calidad[m] - calidadObjetivo(servicios, presupuesto, economia, m) - 2)
      : 0;
    const meta =
      (d.lealtad[0] + d.lealtad[1]) / 2 +
      mes.porPopularidad * (estado.popularidad - mes.popularidadNeutra) -
      mes.porRecorte * Math.min(20, recorte) -
      (ministro.perfil === grupo ? mes.fueraDelGrupo * 2 * fuera : 0);
    ministro.lealtad = nota(
      ministro.lealtad + mes.ritmoLealtad * (meta - ministro.lealtad) + mes.azar * azar.normal(),
    );
    const metaImagen =
      50 +
      mes.imagenPorCompetencia * (competenciaDe(ministro, fecha) - r.neutra) +
      (servicios ? mes.imagenPorServicio * (servicios.calidad[m] - servicios.base[m]) : 0);
    ministro.imagen = nota(
      ministro.imagen + mes.ritmoImagen * (metaImagen - ministro.imagen) + mes.azar * azar.normal(),
    );
    if (ministro.culpa && ministro.culpa <= fecha) delete ministro.culpa;
    const peso = pesoDe(m);
    const dato = { ministerio: m, sale: ministro.semilla };
    if (ministro.escandalo) {
      // Mientras siga en el puesto, desgasta.
      cambiarPopularidad(estado, `escandalo-${m}`, riesgos.escandalo.alMesPopularidad * peso);
      ministro.escandalo -= 1;
      if (ministro.escandalo <= 0) delete ministro.escandalo;
    } else if (azar.probabilidad(riesgoDeEscandalo(estado, ministro))) {
      ministro.escandalo = riesgos.escandalo.meses;
      ministro.imagen = nota(ministro.imagen + riesgos.escandalo.imagen);
      contar('escandaloMinistro', riesgos.escandalo.popularidad * peso, [dato]);
      continue;
    }
    if (azar.probabilidad(riesgoPorLealtad(ministro.lealtad, riesgos.dimision))) {
      dejarVacante(estado, pais, m, fecha);
      contar('ministroDimite', riesgos.dimision.popularidad * peso, [dato]);
    } else if (azar.probabilidad(riesgoPorLealtad(ministro.lealtad, riesgos.filtracion))) {
      contar('filtracion', riesgos.filtracion.popularidad * peso, [dato]);
    }
  }
  const { conspiracion } = riesgos;
  if (azar.probabilidad(riesgoDeConspiracion(gabinete))) {
    const conspiran = ministeriosConMinistro(gabinete)
      .filter((m) => !vacante(gabinete.ministros[m]))
      .sort((a, b) => gabinete.ministros[a].lealtad - gabinete.ministros[b].lealtad)
      .slice(0, conspiracion.seVan);
    const seVan = conspiran.map((ministerio) => ({
      ministerio,
      sale: dejarVacante(estado, pais, ministerio, fecha).semilla,
    }));
    cambiarConfianza(economia, conspiracion.confianza);
    // Desmontada, los que quedan se cuidan más.
    for (const m of ministeriosConMinistro(gabinete)) {
      const x = gabinete.ministros[m];
      if (!vacante(x)) x.lealtad = nota(x.lealtad + 10);
    }
    contar('conspiracion', conspiracion.popularidad, seVan);
    estado.enCurso = [
      ...(estado.enCurso ?? []),
      {
        de: `h${partida.contadorHechos}`,
        meses: conspiracion.meses,
        productividad: conspiracion.productividad / conspiracion.meses,
        capital: 0,
        popularidad: 0,
      },
    ];
  }
  ponerRendimientos(estado, fecha);
}

/** A quién elige la IA: cuanto mejor funciona su Presidencia, más por competencia que por lealtad. */
export function elegirComoIa(
  candidatos: readonly Ministro[],
  presidencia: number,
  azar: Azar,
): Ministro | null {
  let mejor: Ministro | null = null;
  let puntosMejor = -Infinity;
  const acierto = presidencia / 100;
  for (const x of candidatos) {
    const puntos =
      acierto * ia.porCompetencia * x.competencia +
      (1 - acierto) * x.lealtad +
      0.2 * x.imagen +
      ia.porVotos * PERFIL[x.perfil].votos +
      ia.suerte * azar.normal();
    if (puntos > puntosMejor) {
      mejor = x;
      puntosMejor = puntos;
    }
  }
  return mejor;
}

/** Los cambios de un gobierno de la IA este mes. */
function gobernarComoIa(
  partida: Partida,
  pais: string,
  estado: PaisConDatos,
  fecha: string,
  azar: Azar,
): void {
  const gabinete = estado.gabinete!;
  const seCambian = ministeriosConMinistro(gabinete).filter((m) => {
    const x = gabinete.ministros[m];
    if (vacante(x)) return true;
    if (!sePuedeCambiar(gabinete, m)) return false;
    return (
      (x.escandalo && azar.probabilidad(ia.cesaEscandalo)) ||
      (x.imagen < ia.imagenMinima && azar.probabilidad(ia.cesaImagen)) ||
      azar.probabilidad(ia.cambia)
    );
  });
  if (sistemaPolitico(gabinete).cesar && azar.probabilidad(ia.remodela)) {
    const [min, max] = ia.seCambian as [number, number];
    // (Los de peor imagen, primero.)
    const peores = ministeriosConMinistro(gabinete).sort(
      (a, b) => gabinete.ministros[a].imagen - gabinete.ministros[b].imagen,
    );
    for (const m of peores.slice(0, azar.entero(min, max))) {
      if (!seCambian.includes(m)) seCambian.push(m);
    }
  }
  if (seCambian.length === 0) return;
  const presidencia = servicioDe(estado, 'presidencia');
  const cambios = seCambian.flatMap((ministerio) => {
    const elegido = elegirComoIa(
      candidatosPara({ ...partida, fecha }, pais, ministerio),
      presidencia,
      azar,
    );
    return elegido ? [{ ministerio, candidato: elegido.semilla }] : [];
  });
  nombrar(partida, pais, cambios, azar, fecha);
}

/** Sistema de los ministros: cada mes, después de lo que pasa en el mundo. */
export const sistemaMinistros: Sistema = (pasos, partida, azar) => {
  for (const paso of pasos) {
    if (paso.ritmo !== 'mensual') continue;
    for (const [pais, estado] of Object.entries(partida.paises)) {
      if (!conDatos(estado) || !estado.gabinete) continue;
      mesDeLosMinistros(partida, pais, estado, paso.fecha, azar);
      mesDePresidencia(partida, pais, estado, paso.fecha, azar);
      if (pais !== partida.jugador.paisId) gobernarComoIa(partida, pais, estado, paso.fecha, azar);
    }
  }
};
