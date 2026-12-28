/**
 * La educación (Fase 41): quién va a clase, quién la deja, qué se aprende y lo que se nota con los años.
 *
 * Cada país empieza con la suya de 2010 y solo cuenta lo que cambia:
 *
 * - **La calidad de los colegios** sale de lo que se gasta (src/sim/servicios.ts), de los profesores que hay y
 *   de lo que cobran.
 * - **Los alumnos** cambian en pocos años: el abandono, los que van a la universidad y su nota.
 * - **Los trabajadores** cambian en muchos: cada año entran unos jóvenes y se jubilan otros. Por eso la
 *   producción y el paro tardan décadas en notar del todo una reforma, buena o mala.
 *
 * Lo que se gasta se decide en el Ministerio de Educación; la ley está en ley-educacion.ts. Motor puro;
 * parámetros en src/sim/config/educacion.json.
 */
import { enMarcha } from './acciones-datos';
import config from './config/educacion.json';
import iniciales from './config/educacion-inicial.json';
import type { Demografia } from './demografia';
import { cambiarEmpleo, golpear, type EconomiaPais } from './economia';
import { tasaUniversitaria } from './impuestos';
import type { EstadoPais, Partida } from './partida';
import { gastoMinisterio, type PresupuestoPais } from './presupuesto';

const {
  inicio,
  limites,
  politicaLimites,
  ritmo: R,
  calidad: Q,
  alumnos: A,
  efectos: F,
  gasto: G,
} = config;

/** El sistema educativo: lo que se cambia con una ley. */
export interface SistemaEducativo {
  /** Hasta qué edad es obligatorio estudiar. */
  obligatoria: number;
  /** La parte de los alumnos en centros concertados o privados (tanto por uno). */
  concertada: number;
}
export type MedidaEducacion = keyof SistemaEducativo;
export const MEDIDAS_EDUCACION = Object.keys(limites) as MedidaEducacion[];
export type CambioEducacion = Partial<SistemaEducativo>;

/** Lo que se decide sin votar. */
export interface PoliticaEducativa {
  /** Los profesores de más (o de menos), además de los que paga el presupuesto (tanto por uno). */
  profesores: number;
  /** Lo que se les paga de más o de menos (tanto por uno). */
  sueldo: number;
  /** Las plazas de formación profesional y de universidad, frente a las de 2010 (veces). */
  fp: number;
  plazas: number;
}
export type MedidaEducativa = keyof PoliticaEducativa;
export const MEDIDAS_EDUCATIVAS = Object.keys(politicaLimites) as MedidaEducativa[];
export type CambioPoliticaEducativa = Partial<PoliticaEducativa>;

/** Lo de los alumnos (tantos por uno; la nota, en puntos: la media de los países ricos es 500). */
interface Alumnos {
  infantil: number;
  primaria: number;
  secundaria: number;
  /** Los que dejan los estudios antes de acabar la secundaria. */
  abandono: number;
  /** Los que terminan estudios superiores. */
  universidad: number;
  nota: number;
}

export interface Educacion extends Alumnos {
  modelo: SistemaEducativo;
  /** Lo que ya funciona de la ley: se cambia poco a poco. */
  hoy: SistemaEducativo;
  politica: PoliticaEducativa;
  /** Lo que ya se nota de lo que se paga a los profesores, y las plazas de formación profesional que ya hay. */
  sueldo: number;
  fp: number;
  /** Los adultos con secundaria y con estudios superiores (tantos por uno). */
  medios: number;
  superiores: number;
  /** Investigadores por cada millón de habitantes. */
  investigadores: number;
  /** Los años de estudio que tienen de más los trabajadores, frente a si nada hubiera cambiado. */
  ventaja: number;
  /** Los trabajadores jóvenes sin secundaria, de más o de menos (tanto por uno). */
  jovenes: number;
  /** Lo que ya se ha llevado a la economía. */
  puesto: { produccion: number; paro: number };
  /** Desde cuándo están la última ley y las últimas medidas. */
  desde?: string;
  politicaDesde?: string;
  /** El abandono (%) y la nota de cada año (solo el país del jugador). */
  serie?: [abandono: number, nota: number][];
  /** Lo de 2010. */
  base: Alumnos &
    SistemaEducativo & {
      /** La parte de la secundaria que es formación profesional, y los alumnos por profesor. */
      fp: number;
      ratio: number;
      investigadores: number;
      calidad: number;
      ciencia: number;
      empleados: number;
      usuarios: number;
      tasas: number;
      guarderias: number;
    };
}

export type EstadoConEducacion = Pick<EstadoPais, 'economia' | 'presupuesto' | 'demografia'> & {
  educacion?: Educacion;
  acciones?: EstadoPais['acciones'];
  familias?: EstadoPais['familias'];
};
interface Completo {
  educacion: Educacion;
  economia: EconomiaPais;
  presupuesto: PresupuestoPais;
  demografia: Demografia;
}
const completo = (estado: EstadoConEducacion): estado is EstadoConEducacion & Completo =>
  !!(estado.educacion && estado.economia && estado.presupuesto && estado.demografia);

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const redondo = (n: number, decimales = 5): number =>
  Math.round(n * 10 ** decimales) / 10 ** decimales || 0;
/** Se acerca a lo decidido, como mucho un paso. */
const hacia = (ahora: number, meta: number, paso: number): number =>
  redondo(ahora + entre(meta - ahora, -paso, paso));

// ── Cómo se empieza ──

type Fila = [
  infantil: number,
  primaria: number,
  secundaria: number,
  fp: number,
  universidad: number,
  abandono: number,
  ratio: number,
  nota: number,
  medios: number,
  superiores: number,
  investigadores: number,
  obligatoria: number,
];
const DE_2010 = iniciales as unknown as Record<string, Fila | undefined>;
const MEDIA: Fila = [60, 92, 70, 10, 15, 32, 18, 440, 45, 13, 700, 15];

const calidadDe = (presupuesto: PresupuestoPais, de: 'educacion' | 'ciencia'): number =>
  presupuesto.servicios?.calidad[de] ?? 50;
const alumnosDe = ({ usuarios: u, activos }: PresupuestoPais): number => u?.educacion ?? activos;

/** Pone la educación a los países que no la tienen (al empezar o al cargar una partida anterior). */
export function ponerEducacion(partida: Pick<Partida, 'paises'>): void {
  const abandonos = inicio.abandono as Record<string, number | undefined>;
  const propios = inicio.propios as Record<string, number | undefined>;
  for (const [id, estado] of Object.entries(partida.paises)) {
    const { economia, presupuesto, demografia, familias } = estado;
    if (!economia || !presupuesto || !demografia || estado.educacion) continue;
    const [infantil, primaria, secundaria, fp, universidad, deja, ratio, nota, ...resto] =
      DE_2010[id] ?? MEDIA;
    const [medios, superiores, investigadores, obligatoria] = resto;
    const alumnos: Alumnos = {
      infantil: infantil / 100,
      primaria: primaria / 100,
      secundaria: secundaria / 100,
      abandono: abandonos[id] ?? deja / 100,
      universidad: universidad / 100,
      nota,
    };
    const sistema = {
      obligatoria,
      concertada: propios[id] ?? inicio.concertada[economia.nivelRenta],
    };
    estado.educacion = {
      ...alumnos,
      modelo: { ...sistema },
      hoy: { ...sistema },
      politica: { profesores: 0, sueldo: 0, fp: 1, plazas: 1 },
      sueldo: 0,
      fp: 1,
      medios: medios / 100,
      superiores: superiores / 100,
      investigadores,
      ventaja: 0,
      jovenes: 0,
      puesto: { produccion: 0, paro: 0 },
      base: {
        ...alumnos,
        ...sistema,
        fp: fp / 100,
        ratio,
        investigadores,
        calidad: calidadDe(presupuesto, 'educacion'),
        ciencia: calidadDe(presupuesto, 'ciencia'),
        empleados: presupuesto.empleados.educacion,
        usuarios: alumnosDe(presupuesto),
        tasas: tasaUniversitaria(presupuesto.impuestos),
        guarderias: familias?.hoy.guarderias ?? 0,
      },
    };
  }
}

// ── Las aulas ──

/** Los alumnos que tiene hoy cada profesor. */
export function alumnosPorProfesor(
  { base, politica }: Educacion,
  presupuesto: PresupuestoPais,
): number {
  const alumnos = alumnosDe(presupuesto) / Math.max(1, base.usuarios);
  const profesores = base.empleados > 0 ? presupuesto.empleados.educacion / base.empleados : 1;
  return (base.ratio * alumnos) / Math.max(0.05, profesores * (1 + politica.profesores));
}

/** Los puntos que suma o quita a la calidad de la educación (0 a 100). */
export function puntosDeEducacion({ base, hoy, politica: p, sueldo, abandono }: Educacion): number {
  const pasa = (x: number, desde: number): number => Math.max(0, x - desde);
  const [min, max] = Q.limites as [number, number];
  return redondo(
    entre(
      Q.profesores * Math.log(1 + p.profesores) +
        Q.sueldo * sueldo +
        Q.concertada * (pasa(hoy.concertada, Q.desde) - pasa(base.concertada, Q.desde)) +
        // (Más años en clase con los mismos medios: más alumnos con dificultades en cada aula.)
        Q.obligatoria * Math.max(0, hoy.obligatoria - base.obligatoria) * (0.1 + abandono) +
        Q.plazas * pasa(p.plazas, Q.masa),
      min,
      max,
    ),
    2,
  );
}

/** ¿Está en marcha una acción del ministerio? */
const hay = ({ acciones }: EstadoConEducacion, tipo: string): boolean =>
  (acciones ?? []).some((a) => a.tipo === tipo && enMarcha(a));

/** Lo que sube o baja el abandono, frente al de 2010 (veces; 1: nada). */
export const CAUSAS_ABANDONO = ['calidad', 'obligatoria', 'fp', 'acciones'] as const;
export type CausaAbandono = (typeof CAUSAS_ABANDONO)[number];
export function causasDelAbandono(
  estado: EstadoConEducacion,
): Partial<Record<CausaAbandono, number>> {
  if (!completo(estado)) return {};
  const { educacion: e, presupuesto } = estado;
  const { base, hoy } = e;
  const X = A.abandono;
  return {
    calidad: Math.exp(-X.calidad * (calidadDe(presupuesto, 'educacion') - base.calidad)),
    obligatoria: Math.exp(-X.obligatoria * (hoy.obligatoria - base.obligatoria)),
    fp: e.fp ** -X.fp,
    acciones: Object.entries(X.acciones).reduce(
      (t, [tipo, quita]) => t * (hay(estado, tipo) ? 1 - quita : 1),
      1,
    ),
  };
}

/** A dónde van los alumnos con lo que hay ahora. */
export function alumnosObjetivo(estado: EstadoConEducacion & Completo): Alumnos {
  const { educacion: e, presupuesto, familias } = estado;
  const { base, hoy, politica } = e;
  const puntos = calidadDe(presupuesto, 'educacion') - base.calidad;
  const deMas = hoy.obligatoria - base.obligatoria;
  const [menos, mas] = A.abandono.limites as [number, number];
  const veces = Object.values(causasDelAbandono(estado)).reduce((t, n) => t * n, 1);
  /** Los que no van a clase bajan con la calidad, los años de obligatoria y los comedores. */
  const faltan =
    Math.exp(-A.escolar.calidad * puntos - A.escolar.obligatoria * deMas) *
    (hay(estado, 'comedoresGratuitos') ? 1 - A.escolar.comedoresGratuitos : 1);
  const infantil = entre(
    base.infantil +
      A.guarderias * ((familias?.hoy.guarderias ?? base.guarderias) - base.guarderias),
    0,
    1,
  );
  const U = A.universidad;
  const tasas = tasaUniversitaria(presupuesto.impuestos) - base.tasas;
  const [min, max] = A.notaLimites as [number, number];
  return {
    infantil,
    primaria: entre(1 - (1 - base.primaria) * faltan, 0.02, 0.999),
    secundaria: entre(1 - (1 - base.secundaria) * faltan, 0.01, 0.995),
    abandono: entre(base.abandono * veces, menos, mas),
    universidad: entre(
      base.universidad *
        politica.plazas ** U.plazas *
        ((1 - e.abandono) / (1 - base.abandono)) ** U.terminan *
        Math.max(0.2, 1 - (U.tasas * tasas) / 100) *
        (hay(estado, 'becas') ? 1 + U.becas : 1) *
        (hay(estado, 'congelarMatriculas') ? 1 + U.congelarMatriculas : 1),
      0.002,
      U.maximo,
    ),
    nota: entre(
      base.nota + A.nota * puntos + A.infantilNota * (e.infantil - base.infantil),
      min,
      max,
    ),
  };
}

/** Los jóvenes que estudian formación profesional (tanto por uno). */
export const estudianFp = ({ base, fp, secundaria }: Educacion): number =>
  entre(base.fp * secundaria * fp ** A.fp, 0, 0.75);

/** Las acciones del Ministerio que ayudan a no dejar los estudios, y si están en marcha. */
type AccionEducativa = keyof typeof A.abandono.acciones | 'congelarMatriculas';
export const programasEducativos = (
  estado: EstadoConEducacion,
): { tipo: AccionEducativa; enMarcha: boolean }[] =>
  [...Object.keys(A.abandono.acciones), 'congelarMatriculas'].map((tipo) => ({
    tipo: tipo as AccionEducativa,
    enMarcha: hay(estado, tipo),
  }));

/** Los años de estudio que lleva de media quien termina ahora. */
export function aniosDeEstudio(a: Alumnos): number {
  const n = F.anios;
  return (
    n.primaria * a.primaria +
    n.secundaria * a.secundaria * (1 - n.abandono * a.abandono) +
    n.universidad * a.universidad
  );
}

/** La parte de los trabajadores que se renueva en un año: los jóvenes que entran. */
export function renuevan({ h, m }: Pick<Demografia, 'h' | 'm'>): number {
  const suma = (desde: number, hasta: number): number => {
    let total = 0;
    for (let g = desde; g <= hasta; g++) total += h[g]! + m[g]!;
    return total;
  };
  return entre(suma(4, 4) / 5 / Math.max(1, suma(4, 12)), 0.012, 0.06);
}

// ── Lo que cuesta ──

/** Lo que cuesta al Estado la ley, frente a la de 2010 (dólares al año; negativo, lo que ahorra). */
export function costeDelSistema(
  { educacion, presupuesto }: Pick<Completo, 'educacion' | 'presupuesto'>,
  modelo: SistemaEducativo = educacion.hoy,
): number {
  const { base } = educacion;
  const gasto = gastoMinisterio(presupuesto, 'educacion');
  const deMas = modelo.obligatoria - base.obligatoria;
  const seIban = 0.1 + base.abandono;
  const concierto = (x: number): number => G.concertada * x + G.sobrecoste * x * x;
  return Math.round(
    gasto *
      (G.obligatoria * deMas * seIban * (deMas < 0 ? G.ahorro : 1) +
        concierto(modelo.concertada) -
        concierto(base.concertada)),
  );
}

/** Lo que cuestan las medidas sin votación (dólares al año; negativo, lo que ahorran). */
export function costeDeLaPolitica(
  { educacion, presupuesto }: Pick<Completo, 'educacion' | 'presupuesto'>,
  p: PoliticaEducativa = educacion.politica,
): number {
  const gasto = gastoMinisterio(presupuesto, 'educacion');
  const { personal } = presupuesto.ministerios.educacion;
  return Math.round(
    personal * (G.profesores * p.profesores + p.sueldo * (1 + p.profesores)) +
      gasto * ((p.fp - 1) * (G.fpMinimo + G.fp * educacion.base.fp) + (p.plazas - 1) * G.plazas),
  );
}

// ── Lo que se nota ──

/** Lo que cambia la producción por lo que han estudiado los trabajadores (tanto por uno). */
export const produccionPorEstudios = ({ ventaja }: Pick<Educacion, 'ventaja'>): number =>
  Math.expm1(F.productividad * ventaja);

/** Pasa un mes. */
export function mesDeEducacion(estado: EstadoConEducacion): void {
  if (!completo(estado)) return;
  const { educacion: e, presupuesto, economia, demografia } = estado;
  const { base, hoy, modelo, politica } = e;
  hoy.obligatoria = hacia(hoy.obligatoria, modelo.obligatoria, R.obligatoria / 12);
  hoy.concertada = hacia(hoy.concertada, modelo.concertada, R.concertada / 12);
  const acercar = (ahora: number, meta: number, ritmo: number, decimales = 6): number =>
    redondo(ahora + ((meta - ahora) * ritmo) / 12, decimales);
  e.sueldo = acercar(e.sueldo, politica.sueldo, R.sueldo);
  e.fp = acercar(e.fp, politica.fp, R.fp);
  const meta = alumnosObjetivo(estado);
  e.infantil = acercar(e.infantil, meta.infantil, R.infantil);
  e.primaria = acercar(e.primaria, meta.primaria, R.escolar);
  e.secundaria = acercar(e.secundaria, meta.secundaria, R.escolar);
  e.abandono = acercar(e.abandono, meta.abandono, R.abandono);
  e.universidad = acercar(e.universidad, meta.universidad, R.universidad);
  e.nota = acercar(e.nota, meta.nota, R.nota, 4);

  // Los trabajadores: entran unos jóvenes y se jubilan otros.
  const entran = renuevan(demografia);
  const aprenden = (aniosDeEstudio(e) * e.nota) / base.nota - aniosDeEstudio(base);
  e.ventaja = redondo(
    entre(e.ventaja + ((aprenden - e.ventaja) * entran) / 12, -F.maximo, F.maximo),
    6,
  );
  e.jovenes = acercar(e.jovenes, e.abandono - base.abandono - F.fp * Math.log(e.fp), 1 / F.jovenes);
  e.medios = acercar(e.medios, Math.max(0, e.secundaria * (1 - e.abandono)), entran);
  e.superiores = acercar(e.superiores, e.universidad, entran);
  const I = F.investigadores;
  const ciencia = calidadDe(presupuesto, 'ciencia') / Math.max(1, base.ciencia);
  e.investigadores = acercar(
    e.investigadores,
    base.investigadores *
      (e.universidad / Math.max(0.001, base.universidad)) ** I.universidad *
      ciencia ** I.calidad,
    R.investigadores,
    2,
  );

  // Y se lleva a la economía lo que ha cambiado.
  const produccion = redondo(produccionPorEstudios(e), 6);
  if (produccion !== e.puesto.produccion) {
    const factor = (1 + produccion) / (1 + e.puesto.produccion);
    golpear(economia, { capital: 0, productividad: factor - 1, trabajo: 0 });
    e.puesto.produccion = produccion;
  }
  const paro = redondo(F.paro * e.jovenes, 6);
  if (paro !== e.puesto.paro) {
    const antes = economia.paroEstructural;
    cambiarEmpleo(economia, e.puesto.paro - paro);
    // (Si ya no quedan parados que contratar, lo que falta se nota después.)
    e.puesto.paro = redondo(e.puesto.paro + economia.paroEstructural - antes, 6);
  }

  if (presupuesto.servicios) {
    const puntos = puntosDeEducacion(e);
    const deCiencia = redondo(
      F.ciencia * Math.log(Math.max(0.2, e.investigadores / Math.max(1, base.investigadores))),
      2,
    );
    const sistema = { ...presupuesto.servicios.sistema };
    if (puntos) sistema.educacion = puntos;
    else delete sistema.educacion;
    if (deCiencia) sistema.ciencia = deCiencia;
    else delete sistema.ciencia;
    if (Object.keys(sistema).length > 0) presupuesto.servicios.sistema = sistema;
    else delete presupuesto.servicios.sistema;
  }
  const coste = costeDelSistema(estado) + costeDeLaPolitica(estado);
  if (coste) presupuesto.transversales.educacion = coste;
  else delete presupuesto.transversales.educacion;
  if (presupuesto.efectos) {
    const pasa = (x: number): number => Math.max(0, x - Q.desde);
    const gini = redondo(
      F.gini * e.jovenes + F.giniConcertada * (pasa(hoy.concertada) - pasa(base.concertada)),
      3,
    );
    if (gini) presupuesto.efectos.educacion = gini;
    else delete presupuesto.efectos.educacion;
  }
}

// ── Lo que se decide ──

export const LIMITES_EDUCACION = limites as unknown as Record<MedidaEducacion, [number, number]>;
export const LIMITES_EDUCATIVOS = politicaLimites as unknown as Record<
  MedidaEducativa,
  [number, number]
>;
const PASO = {
  obligatoria: 1,
  concertada: 0.01,
  profesores: 0.01,
  sueldo: 0.01,
  fp: 0.05,
  plazas: 0.05,
};
export const pasoDeEducacion = (k: MedidaEducacion | MedidaEducativa): number => PASO[k];

/** Lo que de verdad cambia de unas medidas, dentro de sus límites. Null si no cambia nada. */
function validar<K extends MedidaEducacion | MedidaEducativa>(
  ahora: Record<K, number>,
  pide: Partial<Record<K, number>>,
  de: Record<K, [number, number]>,
): Partial<Record<K, number>> | null {
  const valido: Partial<Record<K, number>> = {};
  for (const k of Object.keys(de) as K[]) {
    const n = pide[k];
    if (typeof n !== 'number' || !Number.isFinite(n)) continue;
    const [min, max] = de[k];
    const nuevo = redondo(Math.round(entre(n, min, max) / PASO[k]) * PASO[k], 4);
    if (Math.abs(nuevo - ahora[k]) >= PASO[k] / 2) valido[k] = nuevo;
  }
  return Object.keys(valido).length > 0 ? valido : null;
}
export const cambioDeEducacion = (
  { educacion }: Pick<EstadoPais, 'educacion'>,
  cambio: CambioEducacion,
): CambioEducacion | null =>
  educacion ? validar(educacion.modelo, cambio, LIMITES_EDUCACION) : null;
export const cambioDePoliticaEducativa = (
  { educacion }: Pick<EstadoPais, 'educacion'>,
  cambio: CambioPoliticaEducativa,
): CambioPoliticaEducativa | null =>
  educacion ? validar(educacion.politica, cambio, LIMITES_EDUCATIVOS) : null;
