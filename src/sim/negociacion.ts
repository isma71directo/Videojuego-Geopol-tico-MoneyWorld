/**
 * La mesa de una reunión (tarea f34-t2): qué se pide y qué se da a cambio (dinero, una promesa, una
 * amenaza), la probabilidad de que acepte, sumada por partes, y la contraoferta que haría. Aquí solo se
 * calcula; lo que pasa al firmar, en acuerdos.ts.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/reuniones.json.
 */
import { claseDe, type PaisConDatos, type TipoAcontecimiento } from './acontecimientos';
import { dineroDisponible } from './acciones';
import { parteQueViene, tieneSentido, trabajadoresQueEnviaria } from './acuerdos-migratorios';
import config from './config/reuniones.json';
import { tutelado } from './decisiones-ia';
import { pibNominal } from './economia';
import { sumarMeses } from './efectos';
import { AGENTES, type Agente } from './laboral';
import { impideAbrir, negociaLaUnion } from './negociar-tratados';
import { borradorDe, ganasDePactar, type LeyPactable } from './pactos';
import { sePuedeCambiar } from './ministros';
import type { Partida } from './partida';
import { CARACTER, opinionDe, type ClasePersonaje, type Personaje } from './personajes';
import { gastoMinisterio, totalIngresos, type Ministerio } from './presupuesto';
import {
  PROMESA,
  promesasPara,
  sePuedePrometer,
  type PromesaPedida,
  type TipoPromesa,
} from './promesas';
import { aduanaDe } from './tratados';

const { mesa: M, dinero: D, palabra: P } = config;

export type TipoPeticion = keyof typeof config.peticiones;
export const PETICIONES = Object.keys(config.peticiones) as TipoPeticion[];

/** Lo que cambia mientras dura un acuerdo, una represalia o una amenaza cumplida. */
export interface EfectosDuraderos {
  sucesos?: Partial<Record<TipoAcontecimiento, number>>;
  votos?: number;
  alMes?: number;
  /** Cuánto molestan los recortes (veces lo normal). */
  recortes?: number;
  servicios?: Partial<Record<Ministerio, number>>;
  /** Los que entran sin permiso, de menos (tanto por uno), y los trabajadores que llegan al año. */
  irregulares?: number;
  trabajadores?: number;
}

/** Lo que cambia de una vez. */
export interface EfectosInmediatos {
  popularidad?: number;
  precios?: number;
  paro?: number;
  confianza?: number;
  lealtad?: number;
  /** Lo que cambia el gasto de su ministerio (tanto por uno). */
  gasto?: number;
  /** Tanto por uno de la economía, a lo largo de un año; la del otro país, igual. */
  produccion?: number;
  produccionOtro?: number;
  /** Tanto por uno del PIB que ingresa el Estado. */
  ingresos?: number;
}

interface Definicion extends EfectosInmediatos, Omit<EfectosDuraderos, 'servicios'> {
  meses: number;
  /** Puntos en el servicio de su ministerio (las regiones, en Administraciones). */
  servicio?: number;
  servicios?: Partial<Record<Ministerio, number>>;
}
export interface DefinicionPeticion extends Definicion {
  clase: ClasePersonaje;
  base: number;
  exige?: 'vota' | 'apuros' | 'procedencia' | 'trabajadores' | 'borrador';
  /** La ley que se pacta (con «borrador»). */
  ley?: LeyPactable;
  /** Un préstamo o una ayuda: tanto por uno de los ingresos propios y de los del otro. */
  prestamo?: number;
  prestamoOtro?: number;
  tipo?: number;
  plazo?: number;
  ayuda?: number;
  ayudaOtro?: number;
}
/** Lo que se firma otro día, unas semanas después de acordarlo. */
export const SE_FIRMAN: ReadonlySet<string> = new Set(['frenarSalidas', 'trabajadores']);
export const PETICION = config.peticiones as unknown as Record<TipoPeticion, DefinicionPeticion>;
export interface DefinicionAmenaza extends Definicion {
  vale: number;
  /** Si se cumple, el ministro deja su puesto. */
  cesa?: boolean;
}
export const POR_CLASE = config.clases as unknown as Record<
  ClasePersonaje,
  { promesas: TipoPromesa[]; represalia: Definicion; amenaza: DefinicionAmenaza }
>;

/** Lo que se pone sobre la mesa. */
export interface Propuesta {
  /** Null: no se pide nada (es un gesto). */
  pide: TipoPeticion | null;
  /** Dólares. */
  dinero: number;
  promesa?: PromesaPedida;
  amenaza?: boolean;
}

export type FactorMesa =
  | 'base'
  | 'opinion'
  | 'actitud'
  | 'dinero'
  | 'promesa'
  | 'amenaza'
  | 'situacion'
  | 'ley'
  | 'repetida'
  | 'pendientes'
  | 'reciente'
  | 'gesto';

/** La ley que se pacta con una petición, si es un pacto. */
export const leyQuePacta = (pide: TipoPeticion | null): LeyPactable | null =>
  (pide && PETICION[pide].ley) || null;
const esAgente = (clase: ClasePersonaje): clase is Agente =>
  (AGENTES as readonly string[]).includes(clase);

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const propio = (partida: Partida): PaisConDatos =>
  partida.paises[partida.jugador.paisId] as PaisConDatos;

/** El ministerio al que tocan sus peticiones y sus amenazas. */
export const ministerioDe = (personaje: Personaje): Ministerio =>
  personaje.ministerio ?? 'territorial';

// ── El dinero ──

/** Lo que es una cantidad de dinero razonable para alguien (dólares). */
export function escalaDe(partida: Partida, personaje: Personaje): number {
  const { presupuesto } = propio(partida);
  const { clase } = personaje;
  const parte = D.escala[clase];
  if (clase === 'ministro') return parte * gastoMinisterio(presupuesto, personaje.ministerio!);
  if (clase === 'lider') {
    const otro = partida.paises[personaje.pais] as PaisConDatos;
    return parte * Math.sqrt(totalIngresos(otro.presupuesto) * totalIngresos(presupuesto));
  }
  return parte * totalIngresos(presupuesto);
}

/** Lo más que se le puede ofrecer hoy. */
export const dineroMaximo = (partida: Partida, personaje: Personaje): number =>
  Math.max(0, Math.min(D.maximo * escalaDe(partida, personaje), dineroDisponible(propio(partida))));

const convence = (dinero: number, escala: number): number =>
  dinero > 0 && escala > 0 ? D.valor * (1 - Math.exp(-dinero / escala)) : 0;

/** La probabilidad de que se acabe publicando un pago (0 a 1). */
export const riesgoDePublicarse = (
  partida: Partida,
  personaje: Personaje,
  dinero: number,
): number =>
  dinero > 0
    ? entre(D.riesgo[personaje.clase] * (dinero / escalaDe(partida, personaje)), 0, 0.6)
    : 0;

// ── Lo que se puede pedir ──

/** Está en apuros: vigilado desde fuera, sin crédito o con una catástrofe grave reciente. */
export function enApuros(
  { paises, fecha }: Pick<Partida, 'paises' | 'fecha'>,
  id: string,
): boolean {
  const estado = paises[id];
  if (!estado?.presupuesto || !estado.mercado) return false;
  const desde = sumarMeses(fecha, -6);
  return (
    estado.mercado.cerrado ||
    tutelado(estado.mercado) ||
    (estado.historial ?? []).some(
      (h) => h.fecha >= desde && h.intensidad >= 4 && claseDe(h.tipo) === 'catastrofe',
    )
  );
}

export type Impedimento =
  | 'vota'
  | 'apuros'
  | 'procedencia'
  | 'trabajadores'
  | 'borrador'
  | 'enVigor'
  | 'porFirmar'
  // Un tratado de libre comercio (Fase 57).
  | 'union'
  | 'tratado'
  | 'negociando'
  | 'muchas'
  | 'sancion';
/** Por qué no se puede abrir la negociación de un tratado hablando con un líder. */
function impideTratado(partida: Partida, pais: string): Impedimento | null {
  const yo = partida.jugador.paisId;
  if (negociaLaUnion(partida, yo) || aduanaDe(partida, yo) === aduanaDe(partida, pais))
    return 'union';
  const no = impideAbrir(partida, yo, aduanaDe(partida, pais));
  // (Aunque haga poco que se intentó: hablarlo en persona permite volver a empezar.)
  if (!no || no === 'pronto') return null;
  return no === 'ya' ? 'negociando' : no === 'mismo' || no === 'depende' ? 'union' : no;
}

/** Por qué no se puede pedir algo hoy, o null si se puede. */
export function impedimentoPeticion(
  partida: Partida,
  personaje: Personaje,
  pide: TipoPeticion,
): Impedimento | null {
  const { exige } = PETICION[pide];
  const estado = propio(partida);
  if (exige === 'vota' && !estado.camara?.vota) return 'vota';
  if (exige === 'apuros' && !enApuros(partida, partida.jugador.paisId)) return 'apuros';
  if (exige === 'procedencia' && !tieneSentido(partida, personaje.pais, 'frenarSalidas')) {
    return 'procedencia';
  }
  if (exige === 'trabajadores' && !tieneSentido(partida, personaje.pais, 'trabajadores')) {
    return 'trabajadores';
  }
  if (pide === 'comercio') return impideTratado(partida, personaje.pais);
  // (Para pactar una ley hay que llevarla preparada: Fase 37.)
  const ley = leyQuePacta(pide);
  if (ley && !borradorDe(estado, ley)) return 'borrador';
  if (
    estado.reuniones?.acuerdos?.some(
      (a) => a.con === personaje.id && a.pide === pide && a.hasta > partida.fecha,
    )
  ) {
    return 'enVigor';
  }
  if (estado.reuniones?.firmas?.some((x) => x.con === personaje.id && x.propuesta.pide === pide)) {
    return 'porFirmar';
  }
  return null;
}

export const peticionesPara = (personaje: Personaje): TipoPeticion[] =>
  PETICIONES.filter((pide) => PETICION[pide].clase === personaje.clase);

/** Las veces que se ha conseguido lo mismo de alguien últimamente. */
export function vecesConseguida(partida: Partida, con: string, pide: TipoPeticion): number {
  const desde = sumarMeses(partida.fecha, -M.mesesRepetida);
  return (propio(partida).reuniones?.acuerdos ?? []).filter(
    (a) => a.con === con && a.pide === pide && a.desde >= desde,
  ).length;
}

/** La fuerza que tendría un acuerdo: lo repetido hace menos, y los migratorios dependen de cuántas personas vienen de allí. */
export function fuerzaDe(partida: Partida, personaje: Personaje, pide: TipoPeticion): number {
  const veces = config.fuerza ** vecesConseguida(partida, personaje.id, pide);
  if (pide === 'frenarSalidas') return veces * parteQueViene(partida, personaje.pais);
  if (pide === 'trabajadores') return veces * trabajadoresQueEnviaria(partida, personaje.pais);
  return veces;
}

const porFuerza = (factor: number, f: number): number => factor ** f;

/** Lo que cambia mientras dura, con su fuerza. */
export function duraderos(d: Definicion, personaje: Personaje, fuerza = 1): EfectosDuraderos {
  const servicios: Partial<Record<Ministerio, number>> = {};
  for (const [m, puntos] of Object.entries(d.servicios ?? {})) {
    servicios[m as Ministerio] = puntos * fuerza;
  }
  if (d.servicio) {
    const m = ministerioDe(personaje);
    servicios[m] = (servicios[m] ?? 0) + d.servicio * fuerza;
  }
  return {
    ...(d.sucesos
      ? {
          sucesos: Object.fromEntries(
            Object.entries(d.sucesos).map(([tipo, x]) => [tipo, porFuerza(x, fuerza)]),
          ),
        }
      : {}),
    ...(d.votos ? { votos: d.votos * fuerza } : {}),
    ...(d.alMes ? { alMes: d.alMes * fuerza } : {}),
    ...(d.recortes ? { recortes: porFuerza(d.recortes, fuerza) } : {}),
    ...(Object.keys(servicios).length > 0 ? { servicios } : {}),
    ...(d.irregulares ? { irregulares: d.irregulares * fuerza } : {}),
    ...(d.trabajadores ? { trabajadores: Math.round(d.trabajadores * fuerza) } : {}),
  };
}

const DE_UNA_VEZ = [
  'popularidad',
  'precios',
  'paro',
  'confianza',
  'lealtad',
  'gasto',
  'produccion',
  'produccionOtro',
  'ingresos',
] as const satisfies readonly (keyof EfectosInmediatos)[];
export const inmediatos = (d: Definicion, fuerza = 1): EfectosInmediatos =>
  Object.fromEntries(DE_UNA_VEZ.filter((k) => d[k]).map((k) => [k, d[k]! * fuerza]));

/** El dinero que presta o da un líder si acepta (dólares). */
export function dineroQueDa(partida: Partida, personaje: Personaje, pide: TipoPeticion): number {
  const d = PETICION[pide];
  if (!d.prestamo && !d.ayuda) return 0;
  const suyo = totalIngresos((partida.paises[personaje.pais] as PaisConDatos).presupuesto);
  const nuestro = totalIngresos(propio(partida).presupuesto);
  return d.prestamo
    ? Math.min(d.prestamo * nuestro, d.prestamoOtro! * suyo)
    : Math.min(d.ayuda! * nuestro, d.ayudaOtro! * suyo);
}

// ── La probabilidad ──

/** ¿Hay con qué amenazarle? (A un ministro, solo donde se le puede cesar.) */
export function sePuedeAmenazar(partida: Partida, personaje: Personaje): boolean {
  const { gabinete } = propio(partida);
  if (!POR_CLASE[personaje.clase].amenaza.cesa) return true;
  return Boolean(gabinete && sePuedeCambiar(gabinete, personaje.ministerio!));
}

/** Lo que vale la palabra del Gobierno, frente a lo normal. */
export const factorPalabra = (palabra: number): number => entre(palabra / P.normal, 0, P.maximo);

export interface PrevisionMesa {
  /** Lo que suma o quita cada cosa (tanto por uno). */
  factores: { factor: FactorMesa; valor: number }[];
  probabilidad: number;
  /** Lo que se paga, y el riesgo de que se publique. */
  dinero: number;
  riesgo: number;
  /** Lo que cambia si acepta. */
  deUnaVez: EfectosInmediatos;
  mientras: EfectosDuraderos;
  meses: number;
  /** El dinero que da o presta (un líder). */
  recibe: number;
}

/** Lo que pasaría al proponer algo hoy, con la actitud que tiene. */
export function preverPropuesta(
  partida: Partida,
  personaje: Personaje,
  propuesta: Propuesta,
  actitud = 0,
): PrevisionMesa {
  const estado = propio(partida);
  const { reuniones, popularidad } = estado;
  const { clase, id } = personaje;
  const caracter = CARACTER[personaje.caracter];
  const palabra = factorPalabra(reuniones?.palabra ?? P.inicial);
  const { pide, promesa } = propuesta;
  const dinero = entre(propuesta.dinero || 0, 0, dineroMaximo(partida, personaje));
  const factores: PrevisionMesa['factores'] = [];
  const sumar = (factor: FactorMesa, valor: number): void => {
    const n = Math.round(valor * 1000) / 1000;
    if (n !== 0) factores.push({ factor, valor: n });
  };
  if (pide === null) sumar('gesto', 1);
  else {
    sumar('base', PETICION[pide].base + caracter.base);
    sumar('opinion', M.porOpinion * (opinionDe(partida, personaje) - 50));
    sumar('actitud', M.porActitud * actitud);
    sumar('dinero', caracter.dinero * convence(dinero, escalaDe(partida, personaje)));
    if (promesa) sumar('promesa', caracter.promesa * PROMESA[promesa.tipo].vale * palabra);
    if (propuesta.amenaza) {
      sumar('amenaza', caracter.amenaza * POR_CLASE[clase].amenaza.vale * palabra);
    }
    const ley = leyQuePacta(pide);
    if (ley && esAgente(clase)) sumar('ley', ganasDePactar(estado, ley, clase));
    if (clase === 'oposicion') {
      // (A un Gobierno popular cuesta más decirle que no.)
      sumar('situacion', M.porPopularidad * (popularidad - M.popularidadNormal));
    } else if (clase === 'lider') {
      const otro = partida.paises[personaje.pais] as PaisConDatos;
      const razon = pibNominal(estado.economia) / Math.max(1, pibNominal(otro.economia));
      sumar(
        'situacion',
        entre(M.porTamano * Math.log(Math.max(1e-6, razon)), -M.tamanoMaximo, M.tamanoMaximo),
      );
    }
    sumar('repetida', M.repetida * vecesConseguida(partida, id, pide));
    sumar(
      'pendientes',
      M.pendiente * (reuniones?.promesas ?? []).filter((p) => p.con === id).length,
    );
    const ultima = reuniones?.ultimas?.[id];
    if (ultima && Date.parse(partida.fecha) - Date.parse(ultima) < M.diasReciente * 86_400_000) {
      sumar('reciente', M.reciente);
    }
  }
  const [minimo, maximo] = M.limites as [number, number];
  const d = pide ? PETICION[pide] : null;
  const fuerza = pide ? fuerzaDe(partida, personaje, pide) : 1;
  return {
    factores,
    probabilidad:
      pide === null
        ? 1
        : entre(
            factores.reduce((t, { valor }) => t + valor, 0),
            minimo,
            maximo,
          ),
    dinero,
    riesgo: riesgoDePublicarse(partida, personaje, dinero),
    deUnaVez: d ? inmediatos(d, fuerza) : {},
    mientras: d ? duraderos(d, personaje, fuerza) : {},
    meses: d?.meses ?? 0,
    recibe: pide ? dineroQueDa(partida, personaje, pide) : 0,
  };
}

/** Deja una propuesta en lo que se puede proponer hoy; null si no queda nada. */
export function propuestaValida(
  partida: Partida,
  personaje: Personaje,
  p: Propuesta,
): Propuesta | null {
  const pide = p.pide;
  if (pide !== null) {
    if (PETICION[pide]?.clase !== personaje.clase) return null;
    if (impedimentoPeticion(partida, personaje, pide)) return null;
  }
  const maximo = dineroMaximo(partida, personaje);
  const dinero = Number.isFinite(p.dinero) ? Math.round(entre(p.dinero, 0, maximo)) : 0;
  const promesa =
    p.promesa &&
    promesasPara(partida, personaje).some(
      (x) =>
        x.tipo === p.promesa!.tipo &&
        x.ministerio === p.promesa!.ministerio &&
        x.impuesto === p.promesa!.impuesto,
    )
      ? p.promesa
      : undefined;
  if (p.promesa && !promesa) return null;
  const amenaza = pide !== null && p.amenaza === true && sePuedeAmenazar(partida, personaje);
  if (pide === null && dinero <= 0 && !promesa) return null;
  return { pide, dinero, ...(promesa ? { promesa } : {}), ...(amenaza ? { amenaza } : {}) };
}

/** Lo que pediría a cambio para decir que sí (sin amenazas), o null si no hay forma. */
export function contraoferta(
  partida: Partida,
  personaje: Personaje,
  propuesta: Propuesta,
  actitud: number,
): Propuesta | null {
  const escala = escalaDe(partida, personaje);
  const maximo = dineroMaximo(partida, personaje);
  const { pide } = propuesta;
  if (pide === null) return null;
  const convencen = (p: Propuesta): boolean =>
    preverPropuesta(partida, personaje, p, actitud).probabilidad >= M.contraDesde;
  const suyas = promesasPara(partida, personaje).filter((p) =>
    sePuedePrometer(partida, personaje.id, p),
  );
  // (Lo primero que pide es lo que más le importa.)
  const promesas = propuesta.promesa ? [propuesta.promesa] : suyas.slice(0, 3);
  const cantidades = [0, 0.4, 0.8, 1.3, 2, 3]
    .map((x) => Math.round(Math.min(maximo, propuesta.dinero + x * escala)))
    .filter((x, i, todas) => todas.indexOf(x) === i);
  const conDinero = cantidades.map((dinero): Propuesta => ({
    pide,
    dinero,
    ...(propuesta.promesa ? { promesa: propuesta.promesa } : {}),
  }));
  const conPromesa = promesas.flatMap((promesa) =>
    cantidades.map((dinero): Propuesta => ({ pide, dinero, promesa })),
  );
  const { dinero, promesa } = CARACTER[personaje.caracter];
  const orden = dinero > promesa ? [...conDinero, ...conPromesa] : [...conPromesa, ...conDinero];
  return orden.find(convencen) ?? null;
}
