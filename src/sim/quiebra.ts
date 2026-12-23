/**
 * La quiebra por fases (tarea f31-t2; decisión del jugador, 23/12/2026, GDD 6.2). Un país que ha
 * dejado de pagar su deuda, o al que nadie presta, solo puede gastar lo que recauda. Lo que falta
 * cada mes se queda sin pagar y se acumula: primero no cobran los proveedores, luego los empleados
 * públicos y los pensionistas, y después llegan las huelgas y los disturbios. En cada fase hay
 * medidas para salvar al país, cada una con su precio; cuadrar las cuentas también vale. Si no se
 * logra, cae el Gobierno (y, si es el del jugador, acaba la partida, salvo que se haya desactivado
 * al crearla). La IA sigue las mismas reglas.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/quiebra.json.
 */
import {
  avisar,
  cambiarPopularidad,
  conDatos,
  ocurrir,
  servicioDe,
  type Acontecimiento,
  type PaisConDatos,
} from './acontecimientos';
import type { Azar } from './azar';
import { crearDinero, dineroPosible } from './banco-central';
import configDeuda from './config/deuda.json';
import config from './config/quiebra.json';
import { anotarDecision } from './decisiones-ia';
import { subirImpuestos, type MercadoDeuda } from './deuda';
import { durezaDe, golpear, pibNominal } from './economia';
import { sumarMeses } from './efectos';
import type { Sistema } from './motor';
import type { Partida } from './partida';
import {
  amortizarDeuda,
  gastoMinisterio,
  MINISTERIOS,
  PARTIDAS,
  ponerTiposDelTesoro,
  saldo,
  totalGastos,
  totalIngresos,
  type Ministerio,
  type PresupuestoPais,
} from './presupuesto';
import { atender } from './respuestas';
import { bancoDelPais } from './uniones';

/** Lo que pasa al entrar en cada fase (los tipos de acontecimiento). */
export const FASES_QUIEBRA = ['impagoProveedores', 'impagoSueldos', 'estallidoSocial'] as const;
export type FaseQuiebra = 1 | 2 | 3;

/** Entre qué se elige en cada fase (la tercera es la de no hacer nada). */
export const MEDIDAS_DE_FASE = {
  impagoProveedores: ['recortes', 'impuestosUrgentes', 'esperar', 'vender', 'quita'],
  impagoSueldos: ['mediaPaga', 'rescate', 'esperar', 'vender', 'imprimir'],
  estallidoSocial: ['pacto', 'rescate', 'esperar', 'policia', 'mediaPaga'],
} as const;

/** Todo lo que se puede hacer durante una quiebra, desde cualquier fase. */
export const MEDIDAS_QUIEBRA = [
  'recortes',
  'impuestosUrgentes',
  'vender',
  'quita',
  'imprimir',
  'mediaPaga',
  'rescate',
  'pacto',
  'policia',
] as const;
export type MedidaQuiebra = (typeof MEDIDAS_QUIEBRA)[number] | 'esperar';

export interface Quiebra {
  desde: string;
  fase: FaseQuiebra;
  /** Los meses que lleva en esta fase. */
  meses: number;
  /** Lo que se debe a proveedores, empleados y pensionistas (dólares; ya cuenta como deuda). */
  atrasos: number;
  /** Lo que ha crecido la protesta sin que cuadren las cuentas (un mes entero, si falta mucho). */
  aguante: number;
  /** Los meses de tregua que quedan (por un pacto o por la policía). */
  tregua: number;
  /** Los meses en los que el Gobierno aún no puede caer (uno nuevo, al empezar). */
  protegido?: number;
  /** Cuándo se tomó cada medida. */
  hechas: Partial<Record<MedidaQuiebra, string>>;
  /** La popularidad que se ha ido con el desgaste (puntos): parte vuelve al salir. */
  perdida: number;
}

/** Por qué ha acabado una partida. */
export interface FinDePartida {
  motivo: 'quiebra';
  fecha: string;
  /** El suceso con el que acaba. */
  hecho: string;
}

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

interface EfectoMedida {
  gasto?: number;
  sueldos?: number;
  pensiones?: number;
  impuestos?: number;
  produccion?: number;
  popularidad: number;
  paga?: number;
  quita?: number;
  servicio?: Partial<Record<Ministerio, number>>;
  tregua?: number;
  riesgo?: number;
  porPopularidad?: number;
  fallaPopularidad?: number;
  fallaAguante?: number;
  espera: number;
}
const MEDIDAS = config.medidas as Record<MedidaQuiebra, EfectoMedida>;

/** ¿Se ha quedado sin quien le preste? (Con un rescate, presta el FMI.) */
export const sinCredito = (mercado: Pick<MercadoDeuda, 'programa'>): boolean =>
  mercado.programa?.tipo === 'impago' || mercado.programa?.tipo === 'decidiendo';

/** Lo que falta cada mes para pagarlo todo (dólares; negativo, lo que sobra). */
export const faltaAlMes = (presupuesto: PresupuestoPais): number => -saldo(presupuesto) / 12;

const gastoAlMes = (presupuesto: PresupuestoPais): number =>
  Math.max(1, totalGastos(presupuesto) / 12);

/** Los atrasos, en meses de gasto. */
export const atrasosEnMeses = (quiebra: Quiebra, presupuesto: PresupuestoPais): number =>
  quiebra.atrasos / gastoAlMes(presupuesto);

export type PasoQuiebra = 'sigue' | 'sube' | 'baja' | 'cae' | 'acaba';

/**
 * Un mes de la quiebra: los atrasos crecen con lo que falta, o se van pagando si las cuentas
 * cuadran; y con ellos se sube o se baja de fase. Cambia `quiebra` y dice qué ha pasado.
 */
export function pasoDeQuiebra(quiebra: Quiebra, falta: number, gastoMes: number): PasoQuiebra {
  const cuadra = falta <= config.margen * gastoMes;
  quiebra.atrasos = Math.max(
    0,
    quiebra.atrasos + (cuadra ? -Math.max(-falta, config.pago * gastoMes) : falta),
  );
  quiebra.meses += 1;
  if (quiebra.protegido) quiebra.protegido -= 1;
  const meses = quiebra.atrasos / gastoMes;
  if (cuadra && meses <= config.fin) return 'acaba';
  if (quiebra.fase === 3 && !cuadra) {
    if (quiebra.tregua > 0) quiebra.tregua -= 1;
    else {
      // (Cuanto menos falta para pagar a todos, más despacio se agota.)
      const { por, minimo } = config.presion;
      quiebra.aguante += entre(falta / (por * gastoMes), minimo, 1);
      const agotado = quiebra.aguante >= config.aguante || meses >= config.caida;
      if (agotado && !quiebra.protegido) return 'cae';
    }
  }
  if (quiebra.meses < config.mesesMinimos) return 'sigue';
  if (quiebra.fase < 3 && !cuadra && meses >= config.umbrales[quiebra.fase]!) {
    quiebra.fase = (quiebra.fase + 1) as FaseQuiebra;
    quiebra.meses = 0;
    return 'sube';
  }
  if (quiebra.fase > 1 && meses < config.umbrales[quiebra.fase - 1]! * config.bajar) {
    quiebra.fase = (quiebra.fase - 1) as FaseQuiebra;
    quiebra.meses = 0;
    quiebra.aguante = 0;
    return 'baja';
  }
  return 'sigue';
}

/** Lo que falta para cada cosa si todo sigue igual (meses; null, no pasa en cinco años). */
export interface RumboQuiebra {
  /** Para la fase siguiente. */
  siguiente: number | null;
  /** Para que caiga el Gobierno. */
  caida: number | null;
  /** Para salir. */
  salida: number | null;
}
export function rumboDe(quiebra: Quiebra, falta: number, gastoMes: number): RumboQuiebra {
  const q = structuredClone(quiebra);
  const rumbo: RumboQuiebra = { siguiente: null, caida: null, salida: null };
  for (let mes = 1; mes <= 60; mes++) {
    const paso = pasoDeQuiebra(q, falta, gastoMes);
    if (paso === 'sube') rumbo.siguiente ??= mes;
    if (paso === 'cae') return { ...rumbo, caida: mes };
    if (paso === 'acaba') return { ...rumbo, salida: mes };
  }
  return rumbo;
}

// ── Las medidas ──

/** Lo que trae una medida, para enseñarlo antes de elegir. */
export interface PrevisionMedida {
  /** Lo que se gasta de menos y lo que se recauda de más (dólares al año). */
  ahorro: number;
  recauda: number;
  /** Los atrasos que se pagan de una vez, o que se dejan de deber (dólares). */
  paga: number;
  popularidad: number;
  /** Lo que cambia la producción (tanto por uno). */
  produccion: number;
  servicio: Partial<Record<Ministerio, number>>;
  /** Los meses de tregua. */
  tregua: number;
  /** De que no salga bien (tanto por uno). */
  riesgo: number;
  /** Cómo quedaría la quiebra. Null: se acaba (con el rescate del FMI). */
  rumbo: RumboQuiebra | null;
}

const sueldosDe = (presupuesto: PresupuestoPais): number =>
  MINISTERIOS.reduce((total, m) => total + presupuesto.ministerios[m].personal, 0);
const ministeriosDe = (presupuesto: PresupuestoPais): number =>
  MINISTERIOS.reduce((total, m) => total + gastoMinisterio(presupuesto, m), 0);

/** Lo que se puede crear este mes para pagar atrasos (0 si la moneda o el banco no son suyos). */
function dineroQueSePuedeCrear(partida: Partida, pais: string): number {
  const estado = partida.paises[pais];
  const banco = partida.bancos?.[bancoDelPais(pais, partida)];
  if (!conDatos(estado) || !banco || banco.independiente) return 0;
  if (bancoDelPais(pais, partida) !== pais) return 0;
  return dineroPosible(banco, estado.economia, partida.fecha);
}

/** Lo que haría una medida, o null si no se puede tomar (ahora, o en este país). */
export function preverMedida(
  partida: Partida,
  pais: string,
  medida: MedidaQuiebra,
): PrevisionMedida | null {
  const estado = partida.paises[pais];
  const quiebra = estado?.mercado?.quiebra;
  if (!conDatos(estado) || !quiebra) return null;
  const { presupuesto, economia } = estado;
  const m = MEDIDAS[medida];
  const hecha = quiebra.hechas[medida];
  if (hecha && m.espera > 0 && partida.fecha < sumarMeses(hecha, m.espera)) return null;
  if ((medida === 'pacto' || medida === 'policia') && quiebra.fase < 3) return null;
  // (El FMI solo rescata a quien ya ha dejado de pagar: antes, se elige en la crisis de deuda.)
  if (medida === 'rescate' && estado.mercado!.programa?.tipo !== 'impago') return null;
  let paga = (m.paga ?? 0) * pibNominal(economia);
  if (medida === 'imprimir') paga = dineroQueSePuedeCrear(partida, pais);
  if (medida === 'quita') paga = m.quita! * quiebra.atrasos;
  if (medida === 'vender' || medida === 'imprimir' || medida === 'quita') {
    paga = Math.min(paga, quiebra.atrasos);
    if (paga <= 0) return null;
  }
  const ahorro =
    (m.gasto ?? 0) * ministeriosDe(presupuesto) +
    (m.sueldos ?? 0) * sueldosDe(presupuesto) +
    (m.pensiones ?? 0) * presupuesto.transversales.pensiones;
  const recauda = (m.impuestos ?? 0) * totalIngresos(presupuesto);
  const riesgo = m.riesgo
    ? entre(m.riesgo - (m.porPopularidad ?? 0) * estado.popularidad, config.riesgoMinimo, 0.95)
    : 0;
  const despues: Quiebra = {
    ...quiebra,
    atrasos: quiebra.atrasos - paga,
    tregua: Math.max(quiebra.tregua, m.tregua ?? 0),
  };
  const falta = faltaAlMes(presupuesto) - (ahorro + recauda) / 12;
  return {
    ahorro,
    recauda,
    paga,
    popularidad: m.popularidad,
    produccion: m.produccion ?? 0,
    servicio: m.servicio ?? {},
    tregua: m.tregua ?? 0,
    riesgo,
    rumbo:
      medida === 'rescate' ? null : rumboDe(despues, falta, gastoAlMes(presupuesto) - ahorro / 12),
  };
}

/** Deja de gastar una parte en todos los ministerios. */
function recortar(presupuesto: PresupuestoPais, parte: number): void {
  for (const m of MINISTERIOS) {
    for (const p of PARTIDAS) presupuesto.ministerios[m][p] *= 1 - parte;
  }
}

/** Paga atrasos con dinero que acaba de entrar en la tesorería (son parte de la deuda). */
function pagarAtrasos(estado: PaisConDatos, importe: number): void {
  const quiebra = estado.mercado!.quiebra!;
  const paga = Math.min(importe, quiebra.atrasos);
  quiebra.atrasos -= paga;
  amortizarDeuda(estado.presupuesto, estado, paga);
}

/** Deja de deber una parte de los atrasos (sin que salga dinero de la tesorería). */
function perdonarAtrasos(estado: PaisConDatos, importe: number): void {
  estado.mercado!.quiebra!.atrasos -= importe;
  amortizarDeuda(estado.presupuesto, { tesoreria: 0 }, importe);
}

/**
 * El Gobierno toma una medida contra la quiebra. Devuelve null si no se puede y, si se puede, si ha
 * salido bien.
 */
export function tomarMedida(
  partida: Partida,
  pais: string,
  medida: MedidaQuiebra,
  azar: Azar,
  /** El suceso al que responde (si no, queda anotada como decisión). */
  hecho?: Acontecimiento,
): { bien: boolean } | null {
  const estado = partida.paises[pais];
  const previsto = preverMedida(partida, pais, medida);
  if (!previsto || !conDatos(estado)) return null;
  const { presupuesto, economia } = estado;
  const mercado = estado.mercado!;
  const quiebra = mercado.quiebra!;
  const m = MEDIDAS[medida];
  const bien = previsto.riesgo <= 0 || !azar.probabilidad(previsto.riesgo);
  quiebra.hechas[medida] = partida.fecha;
  const popularidad = bien ? previsto.popularidad : (m.fallaPopularidad ?? 0);
  if (bien) {
    if (m.gasto) recortar(presupuesto, m.gasto);
    if (m.sueldos) {
      for (const mi of MINISTERIOS) presupuesto.ministerios[mi].personal *= 1 - m.sueldos;
    }
    if (m.pensiones) presupuesto.transversales.pensiones *= 1 - m.pensiones;
    if (previsto.recauda > 0) subirImpuestos(presupuesto, previsto.recauda);
    if (m.produccion) golpear(economia, { capital: 0, trabajo: 0, productividad: m.produccion });
    quiebra.tregua = previsto.tregua || quiebra.tregua;
    for (const [mi, puntos] of Object.entries(previsto.servicio)) {
      cambiarServicio(presupuesto, mi as Ministerio, puntos);
    }
    if (medida === 'vender') {
      estado.tesoreria += previsto.paga;
      pagarAtrasos(estado, previsto.paga);
    }
    if (medida === 'quita') perdonarAtrasos(estado, previsto.paga);
    if (medida === 'imprimir') {
      const banco = partida.bancos![bancoDelPais(pais, partida)]!;
      pagarAtrasos(estado, crearDinero(estado, banco, previsto.paga, partida.fecha));
    }
    if (medida === 'rescate') rescatar(estado);
  } else quiebra.aguante += m.fallaAguante ?? 0;
  if (hecho) {
    cambiarPopularidad(estado, hecho.id, popularidad);
    hecho.popularidad += popularidad;
    if (!bien) hecho.emergencia!.falla = true;
  } else if (medida !== 'esperar') {
    const nota = anotarDecision(partida, pais, 'medidaQuiebra', {
      fecha: partida.fecha,
      popularidad,
    });
    nota.medida = medida;
    if (!bien) nota.fallida = true;
  }
  return { bien };
}

const cambiarServicio = (presupuesto: PresupuestoPais, m: Ministerio, puntos: number): void => {
  const { servicios } = presupuesto;
  if (servicios) servicios.calidad[m] = entre(servicios.calidad[m] + puntos, 3, 98);
};

/** Llega el FMI: presta para pagar los atrasos y lo que venza, y se vuelve a pagar la deuda. */
function rescatar(estado: PaisConDatos): void {
  const mercado = estado.mercado!;
  const { presupuesto } = estado;
  presupuesto.tipoInteres = mercado.programa?.tipoInteres ?? mercado.tipoMercado / 100;
  mercado.programa = { tipo: 'fmi', meses: configDeuda.crisis.mesesFmi };
  mercado.rating = 'C';
  ponerTiposDelTesoro(mercado, presupuesto);
  salir(estado);
}

// ── Mes a mes ──

/** Se acaba la quiebra: parte de la popularidad perdida va volviendo. */
function salir(estado: PaisConDatos): void {
  const { perdida } = estado.mercado!.quiebra!;
  delete estado.mercado!.quiebra;
  if (perdida <= 0) return;
  estado.enCurso = [
    ...(estado.enCurso ?? []),
    {
      de: 'quiebra',
      meses: config.mesesRecuperar,
      productividad: 0,
      capital: 0,
      popularidad: (perdida * config.recupera) / config.mesesRecuperar,
    },
  ];
}

/** Lo que desgasta un mes sin pagar a todos. */
function desgastar(estado: PaisConDatos, dureza: number): void {
  const quiebra = estado.mercado!.quiebra!;
  const i = quiebra.fase - 1;
  const d = config.desgaste;
  const puntos = Math.min(estado.popularidad, d.popularidad[i]! * dureza);
  estado.popularidad -= puntos;
  quiebra.perdida += puntos;
  golpear(estado.economia, {
    capital: 0,
    trabajo: 0,
    productividad: -d.produccion[i]! * dureza,
  });
  for (const m of MINISTERIOS) {
    cambiarServicio(estado.presupuesto, m, -d.servicios[i]! * dureza);
  }
}

/** Se entra en una fase: se cuenta y se pregunta qué hacer (la IA decide). */
function entrarEnFase(partida: Partida, pais: string, fase: FaseQuiebra, azar: Azar): void {
  const tipo = FASES_QUIEBRA[fase - 1]!;
  const hecho = ocurrir(partida, {
    tipo,
    pais,
    fecha: partida.fecha,
    lugar: 0,
    intensidad: fase === 3 ? 4 : 3,
  });
  if (!hecho) return;
  atender(partida, hecho, azar);
  if (pais === partida.jugador.paisId) avisar(partida, hecho, true);
}

/** Cae el Gobierno: para el jugador acaba la partida; si sigue, llega otro y empieza de nuevo. */
function caer(partida: Partida, pais: string, estado: PaisConDatos): void {
  const hecho = ocurrir(partida, {
    tipo: 'caidaGobierno',
    pais,
    fecha: partida.fecha,
    lugar: 0,
    intensidad: 5,
  })!;
  if (pais === partida.jugador.paisId) {
    if (partida.opciones.finPorQuiebra !== false) {
      partida.fin = { motivo: 'quiebra', fecha: partida.fecha, hecho: hecho.id };
      return;
    }
    avisar(partida, hecho, true);
  }
  const nuevo = config.nuevoGobierno;
  const quiebra = estado.mercado!.quiebra!;
  perdonarAtrasos(estado, quiebra.atrasos * nuevo.quita);
  recortar(estado.presupuesto, nuevo.gasto);
  Object.assign(quiebra, { fase: 1, meses: 0, aguante: 0, tregua: 0, perdida: 0, hechas: {} });
  quiebra.protegido = nuevo.protegido;
  estado.popularidad = Math.max(estado.popularidad, nuevo.popularidad);
}

/** Un mes de un país sin crédito. */
export function avanzarQuiebra(partida: Partida, pais: string, azar: Azar): void {
  const estado = partida.paises[pais];
  const mercado = estado?.mercado;
  if (!mercado || !conDatos(estado)) return;
  const { presupuesto } = estado;
  const falta = faltaAlMes(presupuesto);
  const gastoMes = gastoAlMes(presupuesto);
  if (!mercado.quiebra) {
    if (!sinCredito(mercado) || falta <= config.margen * gastoMes) return;
    mercado.quiebra = {
      desde: partida.fecha,
      fase: 1,
      meses: 0,
      atrasos: falta,
      aguante: 0,
      tregua: 0,
      hechas: {},
      perdida: 0,
    };
    entrarEnFase(partida, pais, 1, azar);
    return;
  }
  // (Con el rescate, o al volver a prestarle los mercados, se paga lo que se debía.)
  if (!sinCredito(mercado)) return salir(estado);
  const cuadra = falta <= config.margen * gastoMes;
  const paso = pasoDeQuiebra(mercado.quiebra, falta, gastoMes);
  // (El superávit paga los atrasos, que son parte de la deuda.)
  if (falta < 0) amortizarDeuda(presupuesto, estado, Math.min(-falta, estado.tesoreria));
  if (!cuadra) desgastar(estado, durezaDe(partida.opciones.dificultad));
  if (paso === 'acaba') salir(estado);
  else if (paso === 'cae') caer(partida, pais, estado);
  else if (paso === 'sube') entrarEnFase(partida, pais, mercado.quiebra.fase, azar);
}

/**
 * La medida que recomienda el Ministerio de Economía: la que más aleja la caída del Gobierno por lo
 * que cuesta en popularidad. (El rescate y no hacer nada los tiene que elegir quien gobierna, salvo que
 * ninguna otra sirva.)
 */
export function medidaRecomendada(partida: Partida, pais: string): MedidaQuiebra | null {
  const { base, porRiesgo, porPunto, rescate } = config.recomendar;
  let mejor: { medida: MedidaQuiebra; nota: number } | null = null;
  for (const medida of MEDIDAS_QUIEBRA) {
    const p = preverMedida(partida, pais, medida);
    if (!p) continue;
    const meses = !p.rumbo
      ? rescate
      : p.rumbo.salida !== null
        ? base + (60 - p.rumbo.salida)
        : (p.rumbo.caida ?? base);
    const nota = meses * (1 - porRiesgo * p.riesgo) + porPunto * p.popularidad;
    if (!mejor || nota > mejor.nota) mejor = { medida, nota };
  }
  return mejor?.medida ?? null;
}

/** Lo que elige la IA en una fase. */
export function medidaDeLaIaAnteLaQuiebra(
  partida: Partida,
  hecho: Acontecimiento,
  azar: Azar,
): MedidaQuiebra {
  const estado = partida.paises[hecho.pais] as PaisConDatos;
  const servicio = servicioDe(estado, 'economia') / 100;
  const opciones = MEDIDAS_DE_FASE[hecho.tipo as keyof typeof MEDIDAS_DE_FASE];
  const pesos = opciones.map((medida) => {
    const [base, porServicio] = config.ia[medida] as [number, number];
    return preverMedida(partida, hecho.pais, medida)
      ? Math.max(0, base + porServicio * servicio)
      : 0;
  });
  let resto = azar.siguiente() * pesos.reduce((a, b) => a + b, 0);
  return opciones.find((_, i) => (resto -= pesos[i]!) < 0) ?? 'esperar';
}

/** Sistema de la quiebra: cada mes, después del mercado de la deuda. */
export const sistemaQuiebra: Sistema = (pasos, partida, azar) => {
  if (!pasos.some((paso) => paso.ritmo === 'mensual')) return;
  for (const pais of Object.keys(partida.paises)) {
    if (partida.fin) return;
    avanzarQuiebra(partida, pais, azar);
  }
};
