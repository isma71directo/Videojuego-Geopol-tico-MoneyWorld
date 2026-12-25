/**
 * Las obras (Fase 43; decisiones del jugador, 25/12/2026): construir o ampliar infraestructuras en una región,
 * cerrar las que sobran, ordenar la cola de cada ministerio y lo que sale mal (retrasos, sobrecostes y casos de
 * corrupción). El avance de cada mes y la cola están en src/sim/infraestructuras.ts; los parámetros, en
 * config/obras-publicas.json. Motor puro, sin interfaz.
 */
import { avisar, type Acontecimiento } from './acontecimientos';
import type { Azar } from './azar';
import config from './config/obras-publicas.json';
import type { EstadoInfra, HechoInfra } from './decidir-infraestructuras';
import { anotarDecision, type TipoDecision } from './decisiones-ia';
import { sumarMeses } from './efectos';
import {
  conInfraestructuras,
  costeDeConstruir,
  impedimentoObra,
  INFRA,
  mesesQueFaltan,
  notarLasInfraestructuras,
  obrasEnMarcha,
  parteHecha,
  ponerLoNuevo,
  porRegiones,
  puntosDeEdificios,
  resumenDe,
  zonasDe,
  type ImpedimentoObra,
  type InfraCompleta,
  type InfraRegional,
  type ObraInfra,
  type ProblemaObra,
  type RitmoObra,
  type TipoInfra,
  type TipoProblema,
} from './infraestructuras';
import { competenciaDe } from './ministros';
import type { EstadoPais, Partida } from './partida';

const P = config.problemas;
const K = config.corrupcion;
const G = config.gusta;

export type ClaseNueva = keyof typeof config.clases;
export const CLASES_NUEVAS = Object.keys(config.clases) as ClaseNueva[];

/** Una obra nueva: qué se hace, dónde y a qué ritmo. */
export interface PedidoObra {
  que: TipoInfra;
  region: string;
  /** Cuántos edificios se construyen, o cuánto se amplían los que hay (en edificios normales). */
  edificios: number;
  ritmo: 'normal' | 'rapida';
}
/** Lo que se ordena sobre una obra: su sitio en la cola, su ritmo, o qué hacer con un caso de corrupción. */
export const ORDENES_OBRA = [
  'primera',
  'normal',
  'rapida',
  'parada',
  'cancelar',
  'seguir',
  'cambiar',
] as const;
export type OrdenObra = (typeof ORDENES_OBRA)[number];

export type AccionObra =
  | ({ tipo: ClaseNueva } & PedidoObra)
  | { tipo: 'cerrar'; que: TipoInfra; region: string; edificios: number }
  | { tipo: 'obra'; id: string; orden: OrdenObra };

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const decimas = (n: number): number => Math.round(10 * n) / 10 || 0;

const deRegion = (
  estado: InfraCompleta,
  tipo: TipoInfra,
  region: string,
): InfraRegional | undefined => porRegiones(estado, tipo).find((r) => r.region === region);

// ── Lo que se puede y lo que cuesta ──

/** Las plazas de un edificio normal (en un país muy pequeño, uno a su medida). */
export function plazasDeUno({ infraestructuras: i }: InfraCompleta, tipo: TipoInfra): number {
  const total = i.redes[tipo].cap.reduce((t, n) => t + n, 0);
  return Math.max(1, Math.round(Math.min(INFRA[tipo].tamano, 0.6 * total)));
}
/** Lo más que se puede construir o ampliar de una vez en una región (en edificios). */
export function maximoDeObra(
  estado: InfraCompleta,
  clase: ClaseNueva,
  tipo: TipoInfra,
  region: string,
): number {
  const suya = deRegion(estado, tipo, region);
  if (!suya) return 0;
  const caben = (config.clases[clase].maximo * suya.cap) / plazasDeUno(estado, tipo);
  return Math.max(1, Math.round(caben));
}
/** Cuántos edificios se pueden cerrar en una región. */
export function maximoDeCierre(estado: InfraCompleta, tipo: TipoInfra, region: string): number {
  const suya = deRegion(estado, tipo, region);
  return suya && !suya.obra ? Math.floor(config.cerrar.maximo * suya.edificios) : 0;
}

export interface CondicionesObra {
  plazas: number;
  edificios: number;
  coste: number;
  /** Los meses de obra, al ritmo normal. */
  meses: number;
  /** Lo que cuesta al año el servicio, cuando esté. */
  mantener: number;
  /** Los puntos de popularidad al empezar y al inaugurarla. */
  popularidad: [number, number];
}
/** Lo que costará una obra, lo que tardará y lo que gustará. */
export function condicionesDeObra(
  estado: InfraCompleta,
  clase: ClaseNueva,
  { que, region, edificios: pide, ritmo }: PedidoObra,
): CondicionesObra {
  const edificios = entre(Math.round(pide), 1, maximoDeObra(estado, clase, que, region));
  const plazas = edificios * plazasDeUno(estado, que);
  const C = config.clases[clase];
  const nuevo = costeDeConstruir(estado, que, plazas);
  return {
    plazas,
    edificios,
    coste: Math.round(nuevo * C.coste * config.ritmos[ritmo].coste),
    meses: Math.max(
      3,
      Math.round(INFRA[que].meses * C.meses * (1 + config.varios * Math.log2(edificios))),
    ),
    mantener: Math.round(nuevo * (INFRA[que].mantiene + config.mantener)),
    popularidad: gustoDeLaObra(estado, que, region, plazas),
  };
}
/** Los puntos de popularidad de una obra: más, cuanta más gente la nota y más falta hacía. */
export function gustoDeLaObra(
  estado: InfraCompleta,
  tipo: TipoInfra,
  region: string,
  plazas: number,
): [number, number] {
  const suya = deRegion(estado, tipo, region);
  if (!suya) return [0, 0];
  const [min, max] = G.limites as [number, number];
  const [poca, mucha] = G.falta as [number, number];
  const tamano = entre(plazas / Math.max(1, suya.cap) / G.plazas, min, max);
  const cuenta =
    (0.2 + 0.8 * suya.gente ** 0.5) * tamano * entre(1 + 2.5 * (suya.llenas - 0.95), poca, mucha);
  return [decimas(G.puntos[0]! * cuenta), decimas(G.puntos[1]! * cuenta)];
}

/** Por qué no se puede empezar una obra; null si se puede. */
export const impedimentoNueva = (
  estado: InfraCompleta,
  tipo: TipoInfra,
  region: string,
): ImpedimentoObra | null =>
  zonasDe(estado).includes(region) ? impedimentoObra(estado, tipo, region) : 'bien';

/** Cómo quedarían las de una región y las del país con una obra terminada, o con un cierre (plazas negativas). */
export interface TrasLaObra {
  region: InfraRegional;
  llenas: number;
  /** Lo que cambia la calidad del ministerio (puntos). */
  servicio: number;
}
export function trasLaObra(
  estado: InfraCompleta,
  clase: ClaseNueva | 'cerrar',
  tipo: TipoInfra,
  region: string,
  plazas: number,
  ritmo: RitmoObra = 'normal',
): TrasLaObra {
  const copia = { ...estado, infraestructuras: structuredClone(estado.infraestructuras) };
  if (clase === 'cerrar') quitarPlazas(copia, tipo, region, plazas);
  else ponerLoNuevo(copia, { tipo, region, clase, plazas, ritmo } as ObraInfra);
  const { ministerio } = INFRA[tipo];
  return {
    region: deRegion(copia, tipo, region)!,
    llenas: resumenDe(copia, tipo).llenas,
    servicio: decimas(puntosDeEdificios(copia, ministerio) - puntosDeEdificios(estado, ministerio)),
  };
}
function quitarPlazas(
  { infraestructuras: i, territorio }: Pick<InfraCompleta, 'infraestructuras' | 'territorio'>,
  tipo: TipoInfra,
  region: string,
  plazas: number,
): void {
  const zonas = zonasDe({ territorio });
  const k = zonas.indexOf(region);
  const red = i.redes[tipo];
  const quita = Math.min(plazas, red.cap[k]!);
  red.cap[k] = Math.round(100 * (red.cap[k]! - quita)) / 100;
  red.propias ??= zonas.map(() => 0);
  red.propias[k] = Math.round(100 * (red.propias[k]! - quita)) / 100;
}
/** Lo que se ahorra al año y lo que disgusta cerrar unos edificios. */
export function condicionesDeCierre(
  estado: InfraCompleta,
  tipo: TipoInfra,
  region: string,
  pide: number,
): { edificios: number; plazas: number; ahorra: number; popularidad: number } {
  const suya = deRegion(estado, tipo, region)!;
  const edificios = entre(Math.round(pide), 0, maximoDeCierre(estado, tipo, region));
  const plazas = (suya.cap * edificios) / Math.max(1, suya.edificios);
  const parte = plazas / Math.max(1, suya.cap);
  // (Disgusta más si los demás se quedan llenos.)
  const quedan = suya.llenas / Math.max(0.2, 1 - parte);
  return {
    edificios,
    plazas,
    ahorra: Math.round(
      costeDeConstruir(estado, tipo, plazas) *
        (INFRA[tipo].mantiene * estado.infraestructuras.conserva[tipo] + config.mantener),
    ),
    popularidad: -decimas(
      config.cerrar.popularidad *
        (parte / 0.1) ** 0.7 *
        (0.2 + 0.8 * suya.gente ** 0.5) *
        entre(1 + 2 * (quedan - 0.9), 0.6, 2.5),
    ),
  };
}

// ── Decidir ──

const datosDe = (obra: ObraInfra): HechoInfra => ({
  que: obra.tipo,
  ...(obra.region ? { region: obra.region } : {}),
  clase: obra.clase,
  obra: obra.id,
  ...(obra.edificios ? { edificios: obra.edificios } : {}),
});

/** Decide sobre las obras de un país; null si no se puede. */
export function decidirObra(
  partida: Partida,
  pais: string,
  accion: AccionObra,
  fecha = partida.fecha,
): Acontecimiento | true | null {
  const estado = partida.paises[pais];
  if (!conInfraestructuras<EstadoPais>(estado)) return null;
  if (accion.tipo === 'obra') return ordenar(partida, pais, estado, accion, fecha);
  const { que, region, edificios } = accion;
  if (!(que in INFRA) || !Number.isFinite(edificios) || !zonasDe(estado).includes(region)) {
    return null;
  }
  const { infraestructuras: i } = estado;
  if (accion.tipo === 'cerrar') {
    const c = condicionesDeCierre(estado, que, region, edificios);
    if (c.edificios < 1) return null;
    quitarPlazas(estado, que, region, c.plazas);
    notarLasInfraestructuras(estado);
    return anotarDecision(partida, pais, 'cierreDecidido', {
      fecha,
      coste: -c.ahorra,
      popularidad: c.popularidad,
      infraestructuras: {
        que,
        ...(region ? { region } : {}),
        edificios: c.edificios,
        plazas: Math.round(c.plazas),
      },
    });
  }
  const { tipo: clase, ritmo } = accion;
  if (ritmo !== 'normal' && ritmo !== 'rapida') return null;
  if (impedimentoNueva(estado, que, region)) return null;
  const c = condicionesDeObra(estado, clase, accion);
  i.contador = (i.contador ?? 0) + 1;
  const obra: ObraInfra = {
    id: `o${i.contador}`,
    tipo: que,
    region,
    clase,
    desde: fecha,
    meses: c.meses,
    quedan: c.meses,
    coste: c.coste,
    gastado: 0,
    antes: Math.round(deRegion(estado, que, region)!.estado),
    plazas: c.plazas,
    edificios: c.edificios,
    ritmo,
  };
  i.obras.push(obra);
  obra.prevista = sumarMeses(
    fecha,
    mesesQueFaltan(estado, obra) ?? Math.ceil(c.meses / config.ritmos[ritmo].avanza),
  );
  notarLasInfraestructuras(estado);
  return anotarDecision(partida, pais, 'obraNueva', {
    fecha,
    coste: c.coste,
    popularidad: c.popularidad[0],
    infraestructuras: {
      ...datosDe(obra),
      plazas: c.plazas,
      meses: Math.ceil(c.meses / config.ritmos[ritmo].avanza),
    },
  });
}

/** Lo que se pierde de popularidad al dejar una obra a medias. */
export const disgustoDeCancelar = (estado: InfraCompleta, obra: ObraInfra): number =>
  -decimas(
    config.cancelar *
      parteHecha(obra) ** 0.5 *
      (0.2 + 0.8 * (deRegion(estado, obra.tipo, obra.region)?.gente ?? 0) ** 0.5),
  );

/** Una orden sobre una obra en marcha o en cola. */
function ordenar(
  partida: Partida,
  pais: string,
  estado: EstadoInfra,
  { id, orden }: { id: string; orden: OrdenObra },
  fecha: string,
): Acontecimiento | true | null {
  const { infraestructuras: i } = estado;
  const obra = i.obras.find((o) => o.id === id);
  if (!obra) return null;
  if (orden === 'cancelar') {
    i.obras = i.obras.filter((o) => o !== obra);
    const hecho = anotarDecision(partida, pais, 'obraCancelada', {
      fecha,
      coste: obra.gastado,
      popularidad: disgustoDeCancelar(estado, obra),
      infraestructuras: datosDe(obra),
    });
    notarLasInfraestructuras(estado);
    return hecho;
  }
  if (orden === 'seguir' || orden === 'cambiar') {
    if (!obra.caso) return null;
    return resolverCaso(partida, pais, estado, obra, orden, fecha);
  }
  if (orden === 'primera') {
    if (i.obras.find((o) => INFRA[o.tipo].ministerio === INFRA[obra.tipo].ministerio) === obra) {
      return null;
    }
    i.obras = [obra, ...i.obras.filter((o) => o !== obra)];
  } else {
    const antes = obra.ritmo ?? 'normal';
    if (antes === orden) return null;
    // (Lo que falta cuesta más, o menos, a otro ritmo.)
    const factor = config.ritmos[orden].coste / config.ritmos[antes].coste;
    obra.coste = Math.round(obra.gastado + (obra.coste - obra.gastado) * factor);
    obra.ritmo = orden;
  }
  notarLasInfraestructuras(estado);
  return true;
}

function resolverCaso(
  partida: Partida,
  pais: string,
  estado: EstadoInfra,
  obra: ObraInfra,
  orden: 'seguir' | 'cambiar',
  fecha: string,
): Acontecimiento {
  delete obra.caso;
  const [, seguir, cambiar] = K.popularidad as [number, number, number];
  const caso = obra.problemas?.findLast((x) => x.tipo === 'corrupcion');
  let devuelven = 0;
  if (orden === 'cambiar') {
    devuelven = Math.round(K.recupera * (caso?.coste ?? 0));
    obra.coste = Math.max(obra.gastado, obra.coste - devuelven);
    obra.tramite = K.tramite;
    if (caso) caso.meses = (caso.meses ?? 0) + K.tramite;
  }
  notarLasInfraestructuras(estado);
  const hecho = anotarDecision(partida, pais, 'obraCaso', {
    fecha,
    ...(devuelven ? { coste: -devuelven } : {}),
    popularidad: (orden === 'seguir' ? seguir : cambiar) * peso(estado, obra),
    infraestructuras: { ...datosDe(obra), decision: orden },
  });
  return hecho;
}
/** Lo que importa una obra en todo el país: según la gente de su región. */
const peso = (estado: InfraCompleta, obra: ObraInfra): number =>
  decimas(0.3 + 0.7 * (deRegion(estado, obra.tipo, obra.region)?.gente ?? 0) ** 0.5);

// ── Cada mes ──

/** Lo que falla un ministerio con las obras (1, lo normal). */
export function fallosDe(estado: EstadoPais, tipo: TipoInfra, fecha: string): number {
  const ministro = estado.gabinete?.ministros[INFRA[tipo].ministerio];
  const competencia = ministro ? competenciaDe(ministro, fecha) : P.neutra;
  return entre(1 - P.porCompetencia * (competencia - P.neutra), 0.3, 2.2);
}
/** Cuánta corrupción hay en las obras de un país (1, con una justicia normal). */
export const corrupcionDe = ({ presupuesto }: Pick<EstadoPais, 'presupuesto'>): number =>
  entre((P.justicia - (presupuesto?.servicios?.calidad.justicia ?? 50)) / 20, 0.15, 3);

/** La probabilidad al mes de cada problema en una obra. */
export function riesgosDe(
  estado: EstadoPais,
  { tipo, ritmo = 'normal' }: Pick<ObraInfra, 'tipo' | 'ritmo'>,
  fecha: string,
): Record<TipoProblema, number> {
  const total = Object.values(P.peso).reduce((a, b) => a + b, 0);
  const base = P.alMes * config.ritmos[ritmo].riesgo;
  const falla = fallosDe(estado, tipo, fecha);
  return {
    retraso: (base * falla * P.peso.retraso) / total,
    sobrecoste: (base * falla * P.peso.sobrecoste) / total,
    corrupcion: (base * P.peso.corrupcion * corrupcionDe(estado)) / total,
  };
}

/** Lo que sale mal este mes en las obras del país. */
export function problemasDelMes(
  partida: Partida,
  pais: string,
  estado: EstadoInfra,
  fecha: string,
  azar: Azar,
): void {
  const { infraestructuras: i } = estado;
  const esDelJugador = pais === partida.jugador.paisId;
  for (const obra of i.obras) {
    // Un caso que nadie resuelve: la obra sigue sola.
    if (obra.caso && fecha >= sumarMeses(obra.caso, K.espera)) {
      if (esDelJugador) resolverCaso(partida, pais, estado, obra, 'seguir', fecha);
      else delete obra.caso;
    }
  }
  for (const obra of obrasEnMarcha(i)) {
    if (obra.clase === 'reparar' || (obra.tramite ?? 0) > 0) continue;
    if ((obra.problemas?.length ?? 0) >= P.maximo) continue;
    const riesgos = riesgosDe(estado, obra, fecha);
    let suerte = azar.siguiente();
    const tipo = (Object.keys(riesgos) as TipoProblema[]).find((x) => (suerte -= riesgos[x]) < 0);
    if (!tipo) continue;
    const [min, max] = P.mas[tipo] as [number, number];
    const mas = min + (max - min) * azar.siguiente();
    const problema: ProblemaObra = { tipo, fecha };
    if (tipo === 'retraso') {
      problema.meses = Math.max(1, Math.round(mas * obra.meses));
      obra.meses += problema.meses;
      obra.quedan += problema.meses;
    } else {
      problema.coste = Math.round(mas * obra.coste);
      obra.coste += problema.coste;
    }
    (obra.problemas ??= []).push(problema);
    // (De los demás países no se cuenta.)
    if (!esDelJugador) continue;
    if (tipo === 'corrupcion') obra.caso = fecha;
    const TIPO = {
      retraso: 'obraRetrasada',
      sobrecoste: 'obraEncarecida',
      corrupcion: 'obraCorrupta',
    } as const satisfies Record<TipoProblema, TipoDecision>;
    const hecho = anotarDecision(partida, pais, TIPO[tipo], {
      fecha,
      ...(problema.coste ? { coste: problema.coste } : {}),
      popularidad: tipo === 'corrupcion' ? decimas(K.popularidad[0]! * peso(estado, obra)) : 0,
      intensidad: tipo === 'corrupcion' ? 3 : 1,
      infraestructuras: {
        ...datosDe(obra),
        ...(problema.meses ? { meses: problema.meses } : {}),
      },
    });
    // (Un retraso o un sobrecoste se ven en la obra: solo se avisa de un caso de corrupción.)
    if (tipo === 'corrupcion') avisar(partida, hecho, false);
  }
}

/** Se inaugura una obra nueva. */
export function inaugurar(partida: Partida, pais: string, obra: ObraInfra, fecha: string): void {
  const estado = partida.paises[pais] as EstadoInfra;
  const { plazas = 0, tipo, region, prevista } = obra;
  const [, alAcabar] = gustoDeLaObra(estado, tipo, region, plazas);
  // (Con mucho retraso se celebra menos.)
  const tarde = prevista ? mesesDeRetraso(prevista, fecha) : 0;
  const hecho = anotarDecision(partida, pais, 'inauguracion', {
    fecha,
    coste: obra.gastado,
    popularidad: decimas(alAcabar * entre(1 - tarde / 40, 0.4, 1)),
    infraestructuras: {
      ...datosDe(obra),
      plazas,
      ...(tarde > 0 ? { meses: tarde } : {}),
    },
  });
  if (pais === partida.jugador.paisId) avisar(partida, hecho, false);
}
/** Los meses que se ha pasado de la fecha prevista. */
export const mesesDeRetraso = (prevista: string, fecha: string): number =>
  Math.max(
    0,
    12 * (Number(fecha.slice(0, 4)) - Number(prevista.slice(0, 4))) +
      Number(fecha.slice(5, 7)) -
      Number(prevista.slice(5, 7)),
  );

/** Lo que construiría un Gobierno de la IA con dinero: donde más falta hacen plazas. */
export function loQueConstruiria(
  estado: InfraCompleta,
  tipos: readonly TipoInfra[],
): AccionObra | null {
  const peor = tipos
    .flatMap((que) => porRegiones(estado, que).map((r) => ({ ...r, que })))
    .filter((r) => r.llenas > config.ia.llenas && !impedimentoNueva(estado, r.que, r.region))
    .sort((a, b) => b.gente * (b.llenas - 1) - a.gente * (a.llenas - 1))[0];
  if (!peor) return null;
  const { que, region, llenas, cap } = peor;
  return {
    tipo: 'construir',
    que,
    region,
    edificios: Math.max(1, Math.round(((llenas - 1) * cap) / plazasDeUno(estado, que))),
    ritmo: 'normal',
  };
}
