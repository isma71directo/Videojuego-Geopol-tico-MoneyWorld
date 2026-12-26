/**
 * La sanidad (Fase 39): el personal, las camas, las listas de espera y quién tiene sanidad pública.
 *
 * Cada país empieza con la suya de 2010 y solo cuenta lo que cambia:
 *
 * - **Las listas de espera** se notan en meses: suben si baja la calidad de los hospitales, si faltan médicos o
 *   si hay menos camas; bajan con centros concertados, con un copago o con un plan de choque.
 * - **La esperanza de vida** se nota en años: depende de la calidad de la sanidad (src/sim/demografia.ts).
 * - **El personal** se jubila, emigra si su sueldo pierde valor y tarda seis años en formarse. Los puestos que
 *   paga el Ministerio y no se cubren quedan vacantes.
 * - **El modelo:** cuántos habitantes tienen sanidad pública y qué parte la dan centros privados.
 *
 * Lo que se gasta se decide en el Ministerio de Sanidad; la ley está en ley-sanidad.ts. Motor puro; parámetros en
 * src/sim/config/sanidad.json.
 */
import { enMarcha } from './acciones-datos';
import epidemias from './config/epidemias.json';
import config from './config/sanidad.json';
import iniciales from './config/sanidad-inicial.json';
import { habitantes, type Demografia } from './demografia';
import type { EconomiaPais } from './economia';
import { tipoDelCopago } from './impuestos';
import { camasPorMil, conInfraestructuras } from './infraestructuras';
import type { EstadoPais, Partida } from './partida';
import { gastoMinisterio, sueldoMedio, type PresupuestoPais } from './presupuesto';
import { calidadObjetivo } from './servicios';

const {
  inicio,
  limites,
  personalLimites,
  ritmo: R,
  personal: P,
  espera: W,
  servicio: Q,
  gasto: G,
  efectos: F,
} = config;

/** El modelo sanitario: lo que se cambia con una ley. */
export interface ModeloSanitario {
  /** La parte de los habitantes con sanidad pública (tanto por uno). */
  cobertura: number;
  /** La parte de la atención pública que dan centros privados, con un concierto (tanto por uno). */
  concertada: number;
}
export type MedidaSanidad = keyof ModeloSanitario;
export const MEDIDAS_SANIDAD = Object.keys(limites) as MedidaSanidad[];
export type CambioSanidad = Partial<ModeloSanitario>;

/** Lo que se decide sobre los médicos y enfermeros. */
export interface PoliticaPersonal {
  /** Las plazas para estudiar, frente a las de 2010 (veces). */
  plazas: number;
  /** Lo que se paga de más al personal sanitario para que no se vaya (tanto por uno de su sueldo). */
  incentivo: number;
  /** Cuánto se contrata en otros países (0: nada; 1: todo lo que se puede). */
  fuera: number;
}
export type MedidaPersonal = keyof PoliticaPersonal;
export const MEDIDAS_PERSONAL = Object.keys(personalLimites) as MedidaPersonal[];
export type CambioPersonal = Partial<PoliticaPersonal>;

export interface Sanidad {
  modelo: ModeloSanitario;
  /** Lo que ya funciona del modelo: se cambia poco a poco. */
  hoy: ModeloSanitario;
  politica: PoliticaPersonal;
  /** Los médicos y enfermeros que hay, y los que se están formando en cada año de la carrera (personas). */
  personal: number;
  aulas: number[];
  /** La parte de los puestos que no se cubre por falta de personal (tanto por uno). */
  vacantes: number;
  /** Camas de hospital por cada 1.000 habitantes. */
  camas: number;
  /** Los días de media que se espera una operación. */
  espera: number;
  /** Desde cuándo están el último modelo y las últimas medidas para el personal. */
  desde?: string;
  personalDesde?: string;
  /** Las listas de espera de cada mes (solo el país del jugador). */
  serie?: number[];
  /** Lo de 2010. */
  base: ModeloSanitario & {
    personal: number;
    /** Qué parte del personal son médicos. */
    medicos: number;
    camas: number;
    espera: number;
    calidad: number;
    empleados: number;
    /** Los que usaban la sanidad (en trabajadores de 2010: src/sim/demografia.ts). */
    usuarios: number;
    /** El sueldo de quien trabaja en la sanidad pública, y la inversión y el mantenimiento por habitante (dólares de 2010). */
    sueldo: number;
    medios: number;
    copago: number;
    /** Lo que gastaban las familias en sanidad por habitante al año (dólares de 2010). */
    privado: number;
  };
}

export type EstadoConSanidad = Pick<EstadoPais, 'economia' | 'presupuesto' | 'demografia'> & {
  sanidad?: Sanidad;
  acciones?: EstadoPais['acciones'];
  alerta?: EstadoPais['alerta'];
  infraestructuras?: EstadoPais['infraestructuras'];
  territorio?: EstadoPais['territorio'];
};
interface Completo {
  sanidad: Sanidad;
  economia: EconomiaPais;
  presupuesto: PresupuestoPais;
  demografia: Demografia;
}
const completo = (estado: EstadoConSanidad): estado is EstadoConSanidad & Completo =>
  !!(estado.sanidad && estado.economia && estado.presupuesto && estado.demografia);

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const redondo = (n: number, decimales = 6): number =>
  Math.round(n * 10 ** decimales) / 10 ** decimales || 0;
/** Se acerca a lo decidido, como mucho un paso. */
const hacia = (ahora: number, meta: number, paso: number): number =>
  redondo(ahora + entre(meta - ahora, -paso, paso));
const suma = (l: readonly number[]): number => l.reduce((t, n) => t + n, 0);

// ── Cómo se empieza ──

type Fila = [medicos: number, enfermeros: number, camas: number, bolsillo: number, privado: number];
const DE_2010 = iniciales as unknown as Record<string, Fila | undefined>;
const MEDIA: Fila = [1.5, 3, 2.5, 35, 45];

/** Lo que se gasta en inversión y mantenimiento de los hospitales por habitante, sin los precios. */
const mediosDe = ({ economia, presupuesto, demografia }: Omit<Completo, 'sanidad'>): number => {
  const { inversion, mantenimiento } = presupuesto.ministerios.sanidad;
  return Math.max(0, inversion + mantenimiento) / economia.nivelPrecios / habitantes(demografia);
};

const usuariosDe = ({ usuarios, activos }: PresupuestoPais): number => usuarios?.sanidad ?? activos;

/** Pone la sanidad a los países que no la tienen (al empezar o al cargar una partida anterior). */
export function ponerSanidad(partida: Pick<Partida, 'paises'>): void {
  const propios = inicio.propios as Record<
    string,
    Partial<ModeloSanitario & { espera: number }> | undefined
  >;
  for (const [id, estado] of Object.entries(partida.paises)) {
    const { economia, presupuesto, demografia } = estado;
    if (!economia || !presupuesto || !demografia || estado.sanidad) continue;
    const [medicos, enfermeros, camas, bolsillo, privado] = DE_2010[id] ?? MEDIA;
    const suyo = propios[id] ?? {};
    const llega = Math.min(1, (medicos + enfermeros) / inicio.personal);
    const cobertura =
      suyo.cobertura ??
      redondo(
        entre((inicio.sinBolsillo - (inicio.porBolsillo * bolsillo) / 100) * llega, 0.02, 1),
        2,
      );
    const concertada = suyo.concertada ?? inicio.concertada[economia.nivelRenta];
    const espera = suyo.espera ?? inicio.espera[economia.nivelRenta];
    const gente = habitantes(demografia);
    const personal = Math.round(((medicos + enfermeros) / 1000) * gente);
    const parte = Math.min(0.92, privado / 100);
    estado.sanidad = {
      modelo: { cobertura, concertada },
      hoy: { cobertura, concertada },
      politica: { plazas: 1, incentivo: 0, fuera: 0 },
      personal,
      aulas: Array.from({ length: P.carrera }, () => Math.round(plazasDe2010(personal))),
      vacantes: 0,
      camas,
      espera,
      base: {
        cobertura,
        concertada,
        personal,
        medicos: redondo(medicos / Math.max(0.01, medicos + enfermeros), 3),
        camas,
        espera,
        calidad: presupuesto.servicios?.calidad.sanidad ?? 50,
        empleados: presupuesto.empleados.sanidad,
        usuarios: usuariosDe(presupuesto),
        sueldo: redondo(sueldoMedio(presupuesto, 'sanidad') / economia.nivelPrecios, 2),
        medios: redondo(mediosDe({ economia, presupuesto, demografia }), 4),
        copago: tipoDelCopago(presupuesto.impuestos),
        privado: redondo(
          ((gastoMinisterio(presupuesto, 'sanidad') / economia.nivelPrecios) * parte) /
            (1 - parte) /
            gente,
          2,
        ),
      },
    };
  }
}

// ── El personal ──

/** Los que terminaban la carrera cada año en 2010. */
const plazasDe2010 = (personal: number): number => personal * (P.jubilan + P.crece);

/** El sueldo real del personal sanitario, frente al de 2010 (1: igual), con lo que se le paga de más. */
export function sueldoSanitario(estado: EstadoConSanidad): number {
  if (!completo(estado) || !(estado.sanidad.base.sueldo > 0)) return 1;
  const { sanidad, presupuesto, economia } = estado;
  const real = sueldoMedio(presupuesto, 'sanidad') / economia.nivelPrecios;
  return (real / sanidad.base.sueldo) * (1 + sanidad.politica.incentivo);
}

/** El personal que hace falta para cubrir los puestos que hay. */
export function personalNecesario({ base, hoy }: Sanidad, presupuesto: PresupuestoPais): number {
  const puestos = base.empleados > 0 ? presupuesto.empleados.sanidad / base.empleados : 1;
  const asume = 1 + P.cobertura * Math.max(-0.5, hoy.cobertura - base.cobertura);
  return base.personal * puestos * asume;
}

/** El personal que hay de más para los puestos y para los enfermos que hay (tanto por uno). */
export function holgura(s: Sanidad, presupuesto: PresupuestoPais): number {
  const enfermos = s.base.personal * (usuariosDe(presupuesto) / Math.max(1, s.base.usuarios));
  const hace = Math.max(personalNecesario(s, presupuesto), enfermos);
  return entre(s.personal / Math.max(1, hace) - 1, 0, Q.holguraMaxima);
}

/** Lo que cambia el personal en un año: los que se jubilan, terminan la carrera, se van y llegan. */
export interface MovimientoPersonal {
  jubilan: number;
  terminan: number;
  seVan: number;
  vuelven: number;
  llegan: number;
}
export function movimientoDelPersonal(estado: EstadoConSanidad): MovimientoPersonal {
  const nada = { jubilan: 0, terminan: 0, seVan: 0, vuelven: 0, llegan: 0 };
  if (!completo(estado)) return nada;
  const { sanidad: s, presupuesto } = estado;
  const sobran = Math.max(0, s.personal - personalNecesario(s, presupuesto));
  const pierde = Math.max(0, 1 - sueldoSanitario(estado));
  return {
    jubilan: Math.round(s.personal * P.jubilan),
    terminan: Math.round(s.aulas.at(-1) ?? 0),
    seVan: Math.round(s.personal * Math.min(P.fugaMaxima, P.fuga * pierde) + sobran * P.sobran),
    vuelven: Math.round(s.personal * P.vuelven * s.politica.incentivo),
    llegan: Math.round(s.personal * P.fuera * s.politica.fuera),
  };
}

// ── Lo que cuesta ──

/** Lo que cuesta el modelo de ahora al Estado, frente al de 2010 (dólares al año; negativo, lo que ahorra). */
export function costeDelModelo(
  { sanidad, presupuesto, economia, demografia }: Completo,
  modelo: ModeloSanitario = sanidad.hoy,
): number {
  const { base } = sanidad;
  const publico = gastoMinisterio(presupuesto, 'sanidad');
  const familias = base.privado * economia.nivelPrecios * habitantes(demografia);
  const cambia = modelo.cobertura - base.cobertura;
  const cobertura =
    cambia > 0
      ? (cambia / Math.max(0.01, 1 - base.cobertura)) * G.asume * familias
      : (cambia / Math.max(0.01, base.cobertura)) * G.deja * publico;
  const concierto = (x: number): number => G.concertada * x + G.sobrecoste * x * x;
  return Math.round(
    cobertura + (concierto(modelo.concertada) - concierto(base.concertada)) * publico,
  );
}

/** Lo que cuestan las medidas para el personal (dólares al año; negativo, si se quitan plazas). */
export function costeDelPersonal(
  { sanidad: s, presupuesto, economia, demografia }: Completo,
  politica: PoliticaPersonal = s.politica,
): number {
  const renta = (economia.pib * economia.nivelPrecios) / habitantes(demografia);
  const estudian = plazasDe2010(s.base.personal) * P.carrera;
  const sueldo = sueldoMedio(presupuesto, 'sanidad');
  return Math.round(
    (politica.plazas - 1) * estudian * G.plaza * renta +
      politica.incentivo * presupuesto.ministerios.sanidad.personal +
      politica.fuera * P.fuera * s.personal * G.fuera * sueldo,
  );
}

// ── Lo que se nota ──

/** ¿Está en marcha el plan de choque contra las listas de espera? */
const conPlan = ({ acciones }: EstadoConSanidad): boolean =>
  (acciones ?? []).some((a) => a.tipo === 'listasDeEspera' && enMarcha(a));

/** Los puntos que suma o quita a la calidad de la sanidad (0 a 100). */
export function puntosDeCalidad(s: Sanidad, presupuesto: PresupuestoPais): number {
  const { hoy, base, vacantes } = s;
  const pasa = (x: number): number => Math.max(0, x - Q.desde);
  const [min, max] = Q.limites as [number, number];
  return redondo(
    entre(
      Q.vacantes * vacantes +
        Q.holgura * holgura(s, presupuesto) +
        Q.cobertura * (hoy.cobertura - base.cobertura) +
        Q.concertada * (pasa(hoy.concertada) - pasa(base.concertada)),
      min,
      max,
    ),
    2,
  );
}

/** Lo que alarga o acorta las listas de espera, frente a las de 2010 (veces; 1: nada). */
export const CAUSAS_ESPERA = [
  'calidad',
  'vacantes',
  'holgura',
  'camas',
  'cobertura',
  'concertada',
  'copago',
  'epidemia',
  'plan',
] as const;
export type CausaEspera = (typeof CAUSAS_ESPERA)[number];
export function causasDeLaEspera(estado: EstadoConSanidad): Partial<Record<CausaEspera, number>> {
  if (!completo(estado)) return {};
  const { sanidad: s, presupuesto, economia } = estado;
  const { base, hoy } = s;
  const { servicios } = presupuesto;
  const calidad = servicios
    ? calidadObjetivo(servicios, presupuesto, economia, 'sanidad')
    : base.calidad;
  return {
    calidad: (base.calidad / Math.max(5, calidad)) ** W.calidad,
    vacantes: 1 + W.vacantes * s.vacantes,
    holgura: 1 - W.holgura * holgura(s, presupuesto),
    camas: (base.camas / Math.max(0.05, s.camas)) ** W.camas,
    cobertura: 1 + W.cobertura * (hoy.cobertura - base.cobertura),
    concertada: 1 - W.concertada * (hoy.concertada - base.concertada),
    copago: 1 - (W.copago * (tipoDelCopago(presupuesto.impuestos) - base.copago)) / 100,
    // (Una epidemia llena las camas y retrasa lo demás: Fase 40.)
    epidemia: 1 + epidemias.hospital.espera * Math.min(2, estado.alerta?.ocupacion ?? 0),
    plan: conPlan(estado) ? 1 - W.plan : 1,
  };
}
/** Los días de espera a los que se va con lo que hay. */
export function esperaObjetivo(estado: EstadoConSanidad): number {
  if (!estado.sanidad) return 0;
  const veces = Object.values(causasDeLaEspera(estado)).reduce((t, n) => t * n, 1);
  const [min, max] = W.limites as [number, number];
  return estado.sanidad.base.espera * entre(veces, min, max);
}

/** Los puntos de popularidad que dan o quitan las listas de espera en un mes. */
export function popularidadPorEspera({ espera, base }: Sanidad): number {
  const dobla = Math.log2(espera / base.espera);
  return F.popularidad * (dobla > 0 ? Math.min(2, dobla) : dobla * F.alivio);
}

/** Muertes de menores de un año por cada 1.000 nacidos. */
export function mortalidadInfantil({ demografia, sanidad }: EstadoConSanidad): number | null {
  if (!demografia) return null;
  const de2010 = 1000 * (1 - Math.exp(-5 * demografia.base.infantil));
  const cobertura = sanidad ? sanidad.hoy.cobertura - sanidad.base.cobertura : 0;
  return de2010 * demografia.mortalidad ** F.infantil * (1 - F.infantilCobertura * cobertura);
}
/** Médicos y enfermeros por cada 1.000 habitantes. */
export function sanitariosPorMil(
  s: Sanidad,
  d: Pick<Demografia, 'h' | 'm'>,
): { medicos: number; enfermeros: number } {
  const total = (1000 * s.personal) / Math.max(1, habitantes(d));
  return { medicos: total * s.base.medicos, enfermeros: total * (1 - s.base.medicos) };
}
/** Lo que gastan las familias en sanidad por habitante al año (dólares), con un modelo. */
export function gastoDeLasFamilias(
  estado: EstadoConSanidad,
  modelo: ModeloSanitario | undefined = estado.sanidad?.hoy,
): number {
  if (!completo(estado) || !modelo) return 0;
  const { sanidad, economia, demografia, presupuesto } = estado;
  const { base } = sanidad;
  const cambia = modelo.cobertura - base.cobertura;
  const deAntes = base.privado * economia.nivelPrecios;
  if (cambia >= 0) return deAntes * (1 - (G.asume * cambia) / Math.max(0.01, 1 - base.cobertura));
  const deja = (-cambia / Math.max(0.01, base.cobertura)) * G.deja;
  return deAntes + (deja * gastoMinisterio(presupuesto, 'sanidad')) / habitantes(demografia);
}

/** Qué sistema es, por su nombre. */
export type NombreModelo = 'publico' | 'mixto' | 'privado';
export const nombreDelModelo = ({ cobertura, concertada }: ModeloSanitario): NombreModelo =>
  cobertura < 0.5 ? 'privado' : cobertura >= 0.85 && concertada < 0.4 ? 'publico' : 'mixto';

/** Pasa un mes. */
export function mesDeSanidad(estado: EstadoConSanidad): void {
  if (!completo(estado)) return;
  const { sanidad: s, presupuesto, economia, demografia } = estado;
  const { base, hoy, modelo } = s;
  hoy.cobertura = hacia(hoy.cobertura, modelo.cobertura, R.cobertura / 12);
  hoy.concertada = hacia(hoy.concertada, modelo.concertada, R.concertada / 12);
  // El personal: unos terminan la carrera, otros se jubilan o se van.
  const m = movimientoDelPersonal(estado);
  s.personal = Math.max(
    0,
    Math.round(s.personal + (m.terminan + m.vuelven + m.llegan - m.jubilan - m.seVan) / 12),
  );
  const nuevos = plazasDe2010(base.personal) * s.politica.plazas;
  s.aulas = s.aulas.map((n, i) =>
    Math.round(n + ((i === 0 ? nuevos : s.aulas[i - 1]!) - n) * (1 / 12)),
  );
  s.vacantes = redondo(
    entre(1 - s.personal / Math.max(1, personalNecesario(s, presupuesto)), 0, 0.7),
    4,
  );
  // Las camas: las de los hospitales de cada región (Fase 42) o, sin ellas, con lo que se invierte y se mantiene.
  const medios = mediosDe({ economia, presupuesto, demografia });
  const meta =
    base.medios > 0
      ? base.camas * entre(medios / base.medios, 0.05, 4) ** config.camas
      : base.camas;
  s.camas = redondo(
    conInfraestructuras(estado) ? camasPorMil(estado) : s.camas + ((meta - s.camas) * R.camas) / 12,
    4,
  );
  if (presupuesto.servicios) {
    const puntos = puntosDeCalidad(s, presupuesto);
    const { sistema = {} } = presupuesto.servicios;
    if (puntos) presupuesto.servicios.sistema = { ...sistema, sanidad: puntos };
    else delete sistema.sanidad;
  }
  s.espera = redondo(s.espera + (esperaObjetivo(estado) - s.espera) * R.espera, 2);
  const coste = costeDelModelo(estado) + costeDelPersonal(estado);
  if (coste) presupuesto.transversales.sanidad = coste;
  else delete presupuesto.transversales.sanidad;
  if (presupuesto.efectos) {
    const gini = redondo(F.gini * (hoy.cobertura - base.cobertura), 3);
    if (gini) presupuesto.efectos.sanidad = gini;
    else delete presupuesto.efectos.sanidad;
  }
}

/** Todos los que se están formando. */
export const enFormacion = ({ aulas }: Pick<Sanidad, 'aulas'>): number => suma(aulas);

// ── Lo que se decide ──

export const LIMITES_SANIDAD = limites as unknown as Record<MedidaSanidad, [number, number]>;
export const LIMITES_PERSONAL = personalLimites as unknown as Record<
  MedidaPersonal,
  [number, number]
>;
const PASO = { cobertura: 0.01, concertada: 0.01, plazas: 0.05, incentivo: 0.01, fuera: 0.05 };
export const pasoDeSanidad = (k: MedidaSanidad | MedidaPersonal): number => PASO[k];

/** Lo que de verdad cambia de unas medidas, dentro de sus límites. Null si no cambia nada. */
function validar<K extends MedidaSanidad | MedidaPersonal>(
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
export const cambioDeSanidad = (
  { sanidad }: Pick<EstadoPais, 'sanidad'>,
  cambio: CambioSanidad,
): CambioSanidad | null => (sanidad ? validar(sanidad.modelo, cambio, LIMITES_SANIDAD) : null);
export const cambioDePersonal = (
  { sanidad }: Pick<EstadoPais, 'sanidad'>,
  cambio: CambioPersonal,
): CambioPersonal | null => (sanidad ? validar(sanidad.politica, cambio, LIMITES_PERSONAL) : null);
