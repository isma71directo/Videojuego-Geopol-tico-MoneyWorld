/**
 * Lo que se hace desde Presidencia (tarea f29-t3; decisión del jugador, 22/12/2026: si el sistema del
 * país lo permite). Ninguna es gratis:
 *
 * - **Prioridades:** uno o dos ministerios rinden más, y todos los demás, un poco menos.
 * - **Unir ministerios:** uno pasa a depender de otro, con el mismo ministro. Se ahorra personal, pero
 *   los dos funcionan peor el primer año. Por decreto o con una ley, según el país; en Suiza, no.
 * - **Campañas:** explicar lo que hace un ministerio da popularidad si funciona bien y se vuelve en
 *   contra si funciona mal; explicar una ley suma apoyos en su votación. Repetirlas cansa.
 * - **Remodelar el Gobierno** (ministros.ts): cambiar a muchos ministros a la vez da un impulso.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/presidencia.json.
 */
import { cambiarPopularidad, conDatos, servicioDe, type PaisConDatos } from './acontecimientos';
import type { Azar } from './azar';
import config from './config/presidencia.json';
import { anotarDecision } from './decisiones-ia';
import { pibNominal } from './economia';
import { sumarMeses } from './efectos';
import { aplicarCambio } from './hacienda';
import type { Tramite } from './medidas';
import {
  crearInterino,
  pesoDe,
  ponerRendimientos,
  sistemaPolitico,
  vacante,
  type Gabinete,
} from './ministros';
import { contarVotos, preverLey, recordar, type PrevisionVoto } from './parlamento';
import type { EstadoPais, Partida } from './partida';
import { MINISTERIOS, saldo, sueldoMedio, type Ministerio } from './presupuesto';
import { esfuerzoDe } from './servicios';

const { prioridades: P, fusiones: F, campanas: K, ia: IA } = config;
const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const redondo = (n: number): number => Math.round(n * 10) / 10 || 0;

type ConGobierno = PaisConDatos & { gabinete: Gabinete };
const conGobierno = (partida: Partida, pais: string): ConGobierno | null => {
  const estado = partida.paises[pais];
  return conDatos(estado) && estado.gabinete ? (estado as ConGobierno) : null;
};
const mover = (gabinete: Gabinete, m: Ministerio, puntos: number): void => {
  const ministro = gabinete.ministros[m];
  ministro.lealtad = entre(redondo(ministro.lealtad + puntos), 1, 99);
};

// ── Los ministerios que hay ──

/** ¿De qué ministerio depende este? (null: es independiente.) */
export const dependeDe = (gabinete: Gabinete, m: Ministerio): Ministerio | null =>
  gabinete.dependen?.[m]?.de ?? null;
/** Los que dependen de un ministerio. */
export const dependientes = (gabinete: Gabinete, m: Ministerio): Ministerio[] =>
  MINISTERIOS.filter((x) => gabinete.dependen?.[x]?.de === m);
/** Los que tienen su propio ministro. */
export const ministeriosConMinistro = (gabinete: Gabinete): Ministerio[] =>
  gabinete.dependen ? MINISTERIOS.filter((m) => !gabinete.dependen![m]) : [...MINISTERIOS];

/** El ministro de uno es también el de los que dependen de él. */
export function sincronizar(gabinete: Gabinete): void {
  for (const [m, { de }] of Object.entries(gabinete.dependen ?? {})) {
    gabinete.ministros[m as Ministerio] = gabinete.ministros[de];
  }
}

const mesesDesde = (desde: string, hasta: string): number =>
  (Number(hasta.slice(0, 4)) - Number(desde.slice(0, 4))) * 12 +
  Number(hasta.slice(5, 7)) -
  Number(desde.slice(5, 7));

/** Lo que cambia el rendimiento de un ministerio con lo decidido en Presidencia (1: nada). */
export function factorDePresidencia(gabinete: Gabinete, m: Ministerio, fecha: string): number {
  const prioritarios = gabinete.prioridades?.ministerios ?? [];
  const prioridad = prioritarios.includes(m) ? P.rinde : -P.resto * prioritarios.length;
  let union = 0;
  for (const [x, { de, desde }] of Object.entries(gabinete.dependen ?? {})) {
    if (x !== m && de !== m) continue;
    const queda = Math.max(0, 1 - mesesDesde(desde, fecha) / F.meses);
    union = Math.max(union, F.siempre + (F.alEmpezar - F.siempre) * queda);
  }
  return (1 + prioridad) * (1 - union);
}

/** Lo que cuenta en la popularidad lo que sale bien o mal en un ministerio. */
export const loQueCuenta = (gabinete: Gabinete | undefined, m: Ministerio): number =>
  gabinete?.prioridades?.ministerios.includes(m) ? P.cuenta : 1;

// ── Prioridades ──

/** Desde cuándo se pueden cambiar las prioridades (null: ya). */
export function prioridadesDesde(gabinete: Gabinete, fecha: string): string | null {
  const { desde } = gabinete.prioridades ?? {};
  const cuando = desde ? sumarMeses(desde, P.meses) : null;
  return cuando && cuando > fecha ? cuando : null;
}

export function ponerPrioridades(
  partida: Partida,
  pais: string,
  elegidos: readonly Ministerio[],
  fecha = partida.fecha,
): boolean {
  const estado = conGobierno(partida, pais);
  if (!estado) return false;
  const { gabinete } = estado;
  const ministerios = MINISTERIOS.filter((m) => elegidos.includes(m));
  const antes = gabinete.prioridades?.ministerios ?? [];
  if (ministerios.length > P.maximo || prioridadesDesde(gabinete, fecha)) return false;
  if (ministerios.join() === antes.join()) return false;
  gabinete.prioridades = { ministerios, desde: fecha };
  for (const m of ministeriosConMinistro(gabinete)) {
    const era = antes.includes(m);
    const es = ministerios.includes(m);
    if (es && !era) mover(gabinete, m, P.lealtad);
    // (Al que deja de serlo le sienta mal del todo.)
    else if (era && !es) mover(gabinete, m, -P.lealtad);
    else if (!es && ministerios.length > 0) mover(gabinete, m, P.lealtadResto);
  }
  ponerRendimientos(estado, fecha);
  return true;
}

// ── Unir y separar ministerios ──

/** Con qué ministerios se puede unir este hoy. */
export function sePuedeUnirA(gabinete: Gabinete, m: Ministerio, fecha: string): Ministerio[] {
  if (!sistemaPolitico(gabinete).fusionar) return [];
  if (gabinete.sinFusionesHasta && gabinete.sinFusionesHasta > fecha) return [];
  if (Object.keys(gabinete.dependen ?? {}).length >= F.maximo) return [];
  if (dependeDe(gabinete, m) || dependientes(gabinete, m).length > 0) return [];
  const con = (F.con as Partial<Record<Ministerio, string[]>>)[m] ?? [];
  return (con as Ministerio[]).filter((x) => !dependeDe(gabinete, x));
}

export interface PrevisionFusion {
  /** Lo que se ahorra al año (dólares) y los puestos que sobran. */
  ahorro: number;
  puestos: number;
  popularidad: number;
  /** Lo que rinden menos los dos, el primer mes y cuando se acostumbran (tanto por uno). */
  alEmpezar: number;
  siempre: number;
  /** La votación, donde hace falta una ley. */
  voto: PrevisionVoto | null;
}

export function preverFusion(
  estado: EstadoPais,
  m: Ministerio,
  a: Ministerio,
  fecha: string,
): PrevisionFusion | null {
  if (!conDatos(estado) || !estado.gabinete) return null;
  if (!sePuedeUnirA(estado.gabinete, m, fecha).includes(a)) return null;
  const { presupuesto } = estado;
  const puestos = Math.round(F.personal * presupuesto.empleados[m]);
  const conLey = sistemaPolitico(estado.gabinete).fusionar === 'ley' && estado.camara?.vota;
  return {
    ahorro: puestos * sueldoMedio(presupuesto, m),
    puestos,
    popularidad: redondo(F.popularidad * pesoDe(m)),
    alEmpezar: F.alEmpezar,
    siempre: F.siempre,
    voto: conLey ? preverLey(estado, [{ factor: 'medida', valor: F.voto }], 0) : null,
  };
}

/** Un ministerio pasa a depender de otro. */
export function unirMinisterios(
  partida: Partida,
  pais: string,
  m: Ministerio,
  a: Ministerio,
  azar: Azar,
  fecha = partida.fecha,
): boolean {
  const estado = conGobierno(partida, pais);
  const prevision = estado && preverFusion(estado, m, a, fecha);
  if (!estado || !prevision) return false;
  const { gabinete, camara, economia, presupuesto } = estado;
  let votacion;
  if (prevision.voto && camara) {
    const votos = contarVotos(prevision.voto, azar);
    recordar(camara, 0, votos.aprobada);
    votacion = {
      escanos: camara.escanos,
      ...votos,
      cambios: [],
      dinero: 0,
      ley: 'fusionMinisterios' as const,
    };
    if (!votos.aprobada) {
      gabinete.sinFusionesHasta = sumarMeses(fecha, F.espera);
      anotarDecision(partida, pais, 'fusionRechazada', {
        fecha,
        intensidad: 2,
        popularidad: -1,
        votacion,
        ministros: [{ ministerio: m }, { ministerio: a }],
      });
      return true;
    }
  }
  const sale = gabinete.ministros[m];
  // Sobra una parte de la plantilla, sin que el servicio tenga menos medios.
  const { servicios } = presupuesto;
  const esfuerzo = (): number =>
    servicios ? esfuerzoDe(presupuesto, economia, m, servicios.sueldo) : 1;
  const antes = esfuerzo();
  aplicarCambio(presupuesto, economia, estado, {
    tipo: 'puestos',
    ministerio: m,
    cantidad: -prevision.puestos,
  });
  if (servicios && antes > 0) servicios.esfuerzo[m] *= esfuerzo() / antes;
  gabinete.dependen = { ...gabinete.dependen, [m]: { de: a, desde: fecha } };
  if (gabinete.prioridades?.ministerios.includes(m)) {
    gabinete.prioridades.ministerios = gabinete.prioridades.ministerios.filter((x) => x !== m);
  }
  sincronizar(gabinete);
  for (const x of ministeriosConMinistro(gabinete)) mover(gabinete, x, F.lealtad);
  ponerRendimientos(estado, fecha);
  anotarDecision(partida, pais, 'ministeriosUnidos', {
    fecha,
    intensidad: 2,
    popularidad: prevision.popularidad,
    ministros: [
      { ministerio: m, ...(vacante(sale) ? {} : { sale: sale.semilla }) },
      { ministerio: a, entra: gabinete.ministros[a].semilla },
    ],
    ...(votacion ? { votacion } : {}),
  });
  return true;
}

/** Desde cuándo se puede separar (null: ya). */
export function separarDesde(gabinete: Gabinete, m: Ministerio, fecha: string): string | null {
  const union = gabinete.dependen?.[m];
  const cuando = union && sumarMeses(union.desde, F.separar);
  return cuando && cuando > fecha ? cuando : null;
}

/** Vuelve a ser un ministerio: hay que contratar otra vez y nombrar a alguien. */
export function separarMinisterio(
  partida: Partida,
  pais: string,
  m: Ministerio,
  fecha = partida.fecha,
): boolean {
  const estado = conGobierno(partida, pais);
  if (!estado?.gabinete.dependen?.[m] || separarDesde(estado.gabinete, m, fecha)) return false;
  const { gabinete, presupuesto, economia } = estado;
  const { [m]: union, ...quedan } = gabinete.dependen!;
  gabinete.dependen = quedan;
  gabinete.ministros[m] = crearInterino(pais, m, fecha);
  const { servicios } = presupuesto;
  const esfuerzo = (): number =>
    servicios ? esfuerzoDe(presupuesto, economia, m, servicios.sueldo) : 1;
  const antes = esfuerzo();
  aplicarCambio(presupuesto, economia, estado, {
    tipo: 'puestos',
    ministerio: m,
    cantidad: Math.round((presupuesto.empleados[m] * F.personal) / (1 - F.personal)),
  });
  if (servicios && antes > 0) servicios.esfuerzo[m] *= esfuerzo() / antes;
  ponerRendimientos(estado, fecha);
  anotarDecision(partida, pais, 'ministerioSeparado', {
    fecha,
    intensidad: 2,
    popularidad: F.alSeparar,
    ministros: [{ ministerio: m }, { ministerio: union!.de }],
  });
  return true;
}

// ── Campañas ──

export interface PrevisionCampana {
  coste: number;
  /** Puntos de popularidad y de imagen del ministro. */
  popularidad: number;
  imagen: number;
  /** Lo que suma en la votación, en la de una ley (tanto por uno). */
  apoyo: number;
  /** Lo que se pierde por las campañas recientes (tanto por uno). */
  cansancio: number;
}

const cansancioDe = (gabinete: Gabinete): number =>
  Math.min(0.9, gabinete.campanas?.cansancio ?? 0);

/** Lo que daría una campaña sobre un ministerio. */
export function preverCampana(estado: EstadoPais, m: Ministerio): PrevisionCampana | null {
  if (!conDatos(estado) || !estado.gabinete) return null;
  const { gabinete } = estado;
  const cansancio = cansancioDe(gabinete);
  const fuerza = entre(
    (servicioDe(estado, m) - K.calidad) / K.porCalidad +
      (gabinete.ministros[m].imagen - 50) / K.porImagen,
    K.limites[0]!,
    K.limites[1]!,
  );
  // Cansa lo que gusta, no lo que molesta.
  const queda = fuerza > 0 ? 1 - cansancio : 1 + cansancio / 2;
  const altavoz = sistemaPolitico(gabinete).cerrado && fuerza > 0 ? K.cerrado : 1;
  return {
    coste: K.coste * pibNominal(estado.economia),
    popularidad: redondo(K.popularidad * fuerza * queda * altavoz),
    imagen: redondo(K.imagen * fuerza * queda),
    apoyo: 0,
    cansancio,
  };
}

/** Lo que daría una campaña sobre una ley que se va a votar. */
export function preverCampanaDeLey(estado: EstadoPais): PrevisionCampana | null {
  if (!conDatos(estado) || !estado.gabinete) return null;
  const cansancio = cansancioDe(estado.gabinete);
  return {
    coste: K.coste * pibNominal(estado.economia),
    popularidad: 0,
    imagen: 0,
    apoyo: Math.round(1000 * K.apoyo * (1 - cansancio)) / 1000,
    cansancio,
  };
}

/** Desde cuándo se puede volver a hacer campaña sobre un ministerio (null: ya). */
export function campanaDesde(gabinete: Gabinete, m: Ministerio, fecha: string): string | null {
  const ultima = gabinete.campanas?.ultimas[m];
  const cuando = ultima && sumarMeses(ultima, K.espera);
  return cuando && cuando > fecha ? cuando : null;
}

const gastarEnCampana = (estado: ConGobierno, coste: number): void => {
  estado.tesoreria -= coste;
  estado.gabinete.campanas ??= { cansancio: 0, ultimas: {} };
  estado.gabinete.campanas.cansancio += K.desgaste * (1 - estado.gabinete.campanas.cansancio);
};

/** Hace una campaña sobre un ministerio, o sobre una ley en trámite. */
export function hacerCampana(
  partida: Partida,
  pais: string,
  sobre: { ministerio: Ministerio } | { tramite: string },
  fecha = partida.fecha,
): boolean {
  const estado = conGobierno(partida, pais);
  if (!estado) return false;
  const { gabinete } = estado;
  if ('tramite' in sobre) {
    const tramite = gabinete.mesa?.tramites.find(({ id }) => id === sobre.tramite);
    const prevision = preverCampanaDeLey(estado);
    if (!tramite || !prevision || !sePuedeExplicar(tramite)) return false;
    tramite.campana = prevision.apoyo;
    gastarEnCampana(estado, prevision.coste);
    return true;
  }
  const m = sobre.ministerio;
  const prevision = preverCampana(estado, m);
  if (!prevision || vacante(gabinete.ministros[m]) || campanaDesde(gabinete, m, fecha))
    return false;
  gastarEnCampana(estado, prevision.coste);
  gabinete.campanas!.ultimas[m] = fecha;
  const ministro = gabinete.ministros[m];
  ministro.imagen = entre(redondo(ministro.imagen + prevision.imagen), 1, 99);
  if (pais === partida.jugador.paisId) {
    anotarDecision(partida, pais, prevision.popularidad >= 0 ? 'campana' : 'campanaFallida', {
      fecha,
      intensidad: 1,
      coste: prevision.coste,
      popularidad: prevision.popularidad,
      ministros: [{ ministerio: m, entra: ministro.semilla }],
    });
  } else cambiarPopularidad(estado, 'campana', prevision.popularidad);
  return true;
}

/** ¿Se puede hacer campaña por esta ley? (Una vez, y solo si se va a votar.) */
export const sePuedeExplicar = (tramite: Tramite): boolean =>
  tramite.via !== 'orden' && tramite.campana === undefined;

// ── Cada mes ──

/** Lo que cambia cada mes, y lo que decide un gobierno de la IA. */
export function mesDePresidencia(
  partida: Partida,
  pais: string,
  estado: PaisConDatos,
  fecha: string,
  azar: Azar,
): void {
  const gabinete = estado.gabinete!;
  if (gabinete.campanas) {
    gabinete.campanas.cansancio *= 1 - K.olvido;
    if (gabinete.campanas.cansancio < 0.01) gabinete.campanas.cansancio = 0;
  }
  if (pais === partida.jugador.paisId) return;
  if (fecha.slice(5, 7) === '01' && azar.probabilidad(IA.prioridades)) {
    // Lo que peor está de lo que más se mira, y a veces otra cosa.
    const peores = ministeriosConMinistro(gabinete).sort(
      (a, b) => servicioDe(estado, a) - 25 * pesoDe(a) - (servicioDe(estado, b) - 25 * pesoDe(b)),
    );
    const cuantos = azar.entero(1, P.maximo);
    ponerPrioridades(
      partida,
      pais,
      Array.from({ length: cuantos }, () => peores[azar.entero(0, 5)]!),
      fecha,
    );
  }
  if (estado.popularidad < IA.impopular && azar.probabilidad(IA.campana)) {
    // (De lo que mejor funciona.)
    const mejor = ministeriosConMinistro(gabinete).reduce((a, b) =>
      servicioDe(estado, b) > servicioDe(estado, a) ? b : a,
    );
    hacerCampana(partida, pais, { ministerio: mejor }, fecha);
  }
  const falta = -saldo(estado.presupuesto) / pibNominal(estado.economia);
  if (falta > IA.deficit && azar.probabilidad(IA.fusiona)) {
    const m = azar.elegir(MINISTERIOS);
    const [a] = sePuedeUnirA(gabinete, m, fecha);
    if (a) unirMinisterios(partida, pais, m, a, azar, fecha);
  }
}
