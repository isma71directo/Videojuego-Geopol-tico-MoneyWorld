/**
 * Hacienda (Fase 19; decisiones del jugador): el presupuesto se decide en dinero y no cambia hasta
 * que se decide otro.
 *
 * - Es anual, con cambios a mitad de año que valen desde el mes siguiente. Si llega enero sin
 *   presupuesto nuevo, se prorroga el anterior (preparado para cuando exista el parlamento).
 * - Se deciden el gasto de cada ministerio por partidas, la subida de las pensiones de cada enero
 *   (por defecto, el IPC) y la prestación de cada parado.
 * - Los gobiernos de la IA aprueban el suyo cada enero, según su situación.
 *
 * El jugador manda su presupuesto con la orden «presupuesto» del motor; este sistema lo aplica en
 * el paso del mes siguiente. Va después del presupuesto y del mercado de la deuda. Motor puro.
 *
 * Con el ajuste f19-a1 (decisiones del jugador), cada ministerio decide el suyo con cambios
 * concretos (orden «cambiosPresupuesto»), y cada uno vale cuando le toca: una subida anual, el 1 de
 * enero; una extraordinaria, el mes siguiente; los puestos nuevos, cuando acaba la oposición (y
 * sacan gente del paro); los despidos, el mes siguiente (vuelven al paro, con indemnización).
 */
import configIa from './config/decisiones-ia.json';
import config from './config/presupuesto.json';
import { cambiarPopularidad } from './acontecimientos';
import type { Azar } from './azar';
import {
  aplicarAcuerdo,
  avanzarAyuda,
  ayudaActiva,
  ofertasDeAyuda,
  pedirAyuda,
  type OfertaAyuda,
} from './acreedores';
import { ALERTAS_GRAVES } from './alertas';
import { empezarSalida, UMBRAL_CIERRE, type MercadoDeuda } from './deuda';
import { anotarDecision, type Postura, type TipoDecision } from './decisiones-ia';
import {
  cambiarImpuesto,
  crearImpuesto,
  DEFINICIONES,
  IMPUESTOS,
  impuestosDeLaIa,
  MESES_CREAR,
  quitarImpuesto,
  tiposDeLosImpuestos,
  type ImpuestosPais,
} from './impuestos';
import { impuestoNuevoDeLaIa, olvidar, votarSubidaIa, type VotoIa } from './parlamento';
import { esMiembro } from './organizaciones';
import type { EstadoPais, Partida as PartidaDelJuego } from './partida';
import { horaAbsoluta, momentoDe } from './reloj';
import { programar } from './sucesos';
import { crecimientoPotencial, pibNominal, type EconomiaPais, type NivelRenta } from './economia';
import type { Sistema } from './motor';
import {
  INGRESOS,
  MINISTERIOS,
  PARTIDAS,
  basesDeIngresos,
  emitirDeuda,
  recomprarDeuda,
  repartoValido,
  saldo,
  sueldoMedio,
  totalGastos,
  type CambioPresupuesto,
  type CambioProgramado,
  type Ministerio,
  type Partida,
  type PresupuestoPais,
} from './presupuesto';

/** Lo que se decide de un presupuesto (todo en dólares al año, salvo la subida de las pensiones). */
export interface PresupuestoDecidido {
  ministerios: Record<Ministerio, Record<Partida, number>>;
  /** Subida de las pensiones cada enero (tanto por uno); null: el IPC. */
  revalorizacion: number | null;
  /** Prestación media al año de cada parado. */
  prestacionParado: number;
}

const h = config.hacienda;

/** Límites de la subida de las pensiones que se puede decidir (tanto por uno). */
export const LIMITES_REVALORIZACION = [-0.2, 0.2] as const;

/** El presupuesto en vigor como decisión (para empezar a cambiarlo). */
export function presupuestoEnVigor(presupuesto: PresupuestoPais): PresupuestoDecidido {
  return {
    ministerios: structuredClone(presupuesto.ministerios),
    revalorizacion: presupuesto.revalorizacion,
    prestacionParado: presupuesto.prestacionParado,
  };
}

/** Un número de dinero válido (finito y no negativo), o el que había. */
const dinero = (valor: unknown, siNo: number): number =>
  typeof valor === 'number' && Number.isFinite(valor) && valor >= 0 ? valor : siNo;

/**
 * Aprueba un presupuesto (del jugador o de la IA) en `anio`. Lo que no sea válido se queda como
 * estaba; la subida de las pensiones, entre sus límites.
 */
export function aprobarPresupuesto(
  presupuesto: PresupuestoPais,
  decidido: PresupuestoDecidido,
  anio: number,
): void {
  for (const m of MINISTERIOS) {
    for (const p of PARTIDAS) {
      presupuesto.ministerios[m][p] = dinero(
        decidido.ministerios?.[m]?.[p],
        presupuesto.ministerios[m][p],
      );
    }
  }
  const subida = decidido.revalorizacion;
  presupuesto.revalorizacion =
    typeof subida === 'number' && Number.isFinite(subida)
      ? Math.min(LIMITES_REVALORIZACION[1], Math.max(LIMITES_REVALORIZACION[0], subida))
      : null;
  presupuesto.prestacionParado = dinero(decidido.prestacionParado, presupuesto.prestacionParado);
  presupuesto.aprobado = { anio, prorrogado: false };
}

/**
 * El presupuesto que aprueba la IA cada enero, según su situación:
 * - con la prima cerca del cierre de los mercados, recorta y congela las pensiones;
 * - con un déficit alto, congela el gasto;
 * - con un déficit moderado, lo sube con la inflación;
 * - con margen, lo sube con la economía (inflación y crecimiento: mantiene su peso);
 * - con superávit, con la economía y algo más.
 *
 * Todo eso, si es prudente; uno electoralista gasta más de lo que crece y uno laxo deja pasar el
 * déficit (la postura de cada año, en src/sim/decisiones-ia.ts).
 */
export function presupuestoDeLaIa(
  presupuesto: PresupuestoPais,
  economia: EconomiaPais,
  mercado: MercadoDeuda | null,
  postura: Postura = 'prudente',
): PresupuestoDecidido {
  const pib = pibNominal(economia);
  const deficit = pib > 0 ? -saldo(presupuesto) / pib : 0;
  const inflacion = Math.max(0, economia.inflacion);
  const conLaEconomia = (1 + inflacion) * (1 + Math.max(0, crecimientoPotencial(economia)));
  let factor = conLaEconomia;
  let revalorizacion: number | null = null;
  // (Congela las pensiones un año; si ya lo hizo el anterior, suben la mitad que los precios.)
  const congeladas = presupuesto.revalorizacion === 0 ? inflacion / 2 : 0;
  // (Con una ayuda que pide bajar el déficit, la IA recorta hasta cumplirlo: tarea f20-t3.)
  const objetivo = ayudaActiva(mercado?.ayuda) ? mercado!.ayuda!.objetivoDeficit : null;
  if (
    (mercado && mercado.prima >= h.ia.cercaDelCierre * UMBRAL_CIERRE) ||
    (objetivo !== null && deficit > objetivo)
  ) {
    factor = 1 - h.ia.recorte;
    revalorizacion = congeladas;
  } else if (postura === 'derroche') {
    // Derrocha: gasta más de lo que crece la economía, tenga el déficit que tenga.
    factor = conLaEconomia + configIa.presupuesto.extra;
  } else if (postura === 'laxo' && deficit >= h.ia.deficitMargen) {
    // Lo deja pasar: el gasto sube con los precios y ya se verá.
    factor = 1 + inflacion;
  } else if (deficit >= h.ia.deficitMuyAlto) {
    // Congelar no basta: las pensiones, el paro y los intereses siguen subiendo y, sin inflación,
    // el gasto no pierde peso (ajuste f20-a2). Recorta hasta que, descontados los precios, el gasto
    // baje «recorteReal»; con una inflación mayor, congelar ya recorta de sobra.
    factor = Math.min(1, 1 + inflacion - h.ia.recorteReal);
    if (factor < 1) revalorizacion = congeladas;
  } else if (deficit >= h.ia.deficitAlto) {
    factor = 1;
  } else if (deficit >= h.ia.deficitMargen) {
    factor = 1 + inflacion;
  } else if (deficit < 0) {
    factor = conLaEconomia + h.ia.extraSuperavit;
  }
  const decidido = presupuestoEnVigor(presupuesto);
  for (const m of MINISTERIOS) {
    for (const p of PARTIDAS) decidido.ministerios[m][p] *= factor;
  }
  decidido.revalorizacion = revalorizacion;
  // La prestación por parado no baja: si sube el gasto, sube con él.
  decidido.prestacionParado *= Math.max(1, factor);
  return decidido;
}

/** Cada enero, las pensiones suben lo decidido; por defecto, el IPC (y no bajan por ley). */
export function revalorizarPensiones(presupuesto: PresupuestoPais, economia: EconomiaPais): void {
  const subida = presupuesto.revalorizacion ?? Math.max(0, economia.inflacion);
  presupuesto.transversales.pensiones *= 1 + subida;
}

/** El día 1 del mes que sigue a `fecha` («AAAA-MM-DD»). */
export function diaUnoSiguiente(fecha: string): string {
  const anio = Number(fecha.slice(0, 4));
  const mes = Number(fecha.slice(5, 7));
  return mes === 12 ? `${anio + 1}-01-01` : `${anio}-${String(mes + 1).padStart(2, '0')}-01`;
}

/** `dia` (el 1 de un mes) más `meses` meses. */
function sumarMesesA(dia: string, meses: number): string {
  const total = Number(dia.slice(0, 4)) * 12 + Number(dia.slice(5, 7)) - 1 + meses;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}-01`;
}

/** El 1 de enero que toca desde `base` (él mismo, si ya lo es). */
const proximoEnero = (base: string): string =>
  base.slice(5, 7) === '01' ? base : `${Number(base.slice(0, 4)) + 1}-01-01`;

/**
 * El día en que empieza a valer un cambio cuyo primer mes posible es `base` (el 1 del mes
 * siguiente a la orden): una subida anual, el siguiente 1 de enero; los puestos nuevos, cuando
 * acaba la oposición; lo demás, ese mismo día.
 */
export function desdeCuando(cambio: CambioPresupuesto, base: string, nivel: NivelRenta): string {
  if ((cambio.tipo === 'partida' || cambio.tipo === 'sueldos') && cambio.cuando === 'anio') {
    return proximoEnero(base);
  }
  if (cambio.tipo === 'puestos' && cambio.cantidad > 0) {
    return sumarMesesA(base, h.mesesOposicion[nivel]);
  }
  // Los impuestos (tarea f21-t2): el IVA y los especiales, el mes siguiente; la renta, sociedades y
  // patrimonio, en enero; uno nuevo tarda unos meses en ponerse en marcha.
  if (cambio.tipo === 'crearImpuesto') return sumarMesesA(base, MESES_CREAR);
  if (cambio.tipo === 'impuesto' || cambio.tipo === 'quitarImpuesto') {
    return DEFINICIONES[cambio.impuesto]?.cuando === 'enero' ? proximoEnero(base) : base;
  }
  return base;
}

/** El día en que valdrá un cambio que se ordena hoy (`fecha`), para enseñarlo. */
export function fechaDeAplicacion(
  cambio: CambioPresupuesto,
  fecha: string,
  nivel: NivelRenta,
): string {
  return desdeCuando(cambio, diaUnoSiguiente(fecha), nivel);
}

/** Los ministerios a los que toca un cambio. */
const ministeriosDe = (ministerio: Ministerio | 'todos'): readonly Ministerio[] =>
  ministerio === 'todos' ? MINISTERIOS : [ministerio];

/** Un número entre sus límites, o null si no es un número. */
const cifra = (valor: unknown, [minimo, maximo]: readonly [number, number]): number | null =>
  typeof valor === 'number' && Number.isFinite(valor)
    ? Math.min(maximo, Math.max(minimo, valor))
    : null;

/**
 * Aplica un cambio que ya vale (ajuste f19-a1). Los puestos nuevos sacan del paro a los parados
 * que los ocupan; los despidos vuelven al paro y su indemnización sale de la tesorería.
 */
export function aplicarCambio(
  presupuesto: PresupuestoPais,
  economia: EconomiaPais,
  estado: { tesoreria: number } | null,
  cambio: CambioPresupuesto,
): void {
  if (cambio.tipo === 'partida') {
    const factor = cifra(cambio.factor, [0, h.limiteFactor]);
    if (factor === null) return;
    const partidas = cambio.partida === 'todas' ? PARTIDAS : [cambio.partida];
    for (const m of ministeriosDe(cambio.ministerio)) {
      for (const p of partidas) presupuesto.ministerios[m][p] *= factor;
    }
    return;
  }
  if (cambio.tipo === 'sueldos') {
    const subida = cifra(cambio.subida, [-h.limiteSubidaSueldos, h.limiteSubidaSueldos]);
    if (subida === null) return;
    for (const m of ministeriosDe(cambio.ministerio)) {
      presupuesto.ministerios[m].personal *= 1 + subida;
    }
    return;
  }
  if (cambio.tipo === 'puestos') {
    const m = cambio.ministerio;
    const empleados = presupuesto.empleados[m] ?? 0;
    const cantidad = cifra(Math.round(cambio.cantidad), [-empleados, Math.max(empleados, 1e6)]);
    if (cantidad === null || cantidad === 0 || !(presupuesto.activos > 0)) return;
    const sueldo = sueldoMedio(presupuesto, m);
    presupuesto.empleados[m] = empleados + cantidad;
    presupuesto.ministerios[m].personal = Math.max(
      0,
      presupuesto.ministerios[m].personal + cantidad * sueldo,
    );
    // Contratados: salen del paro los parados que ocupan los puestos. Despedidos: vuelven todos.
    const alParo = (cantidad > 0 ? -h.parteParados * cantidad : -cantidad) / presupuesto.activos;
    economia.paro = Math.max(0, economia.paro + alParo);
    economia.paroEstructural = Math.max(0, economia.paroEstructural + alParo);
    if (cantidad < 0 && estado) estado.tesoreria -= -cantidad * sueldo * h.indemnizacion;
    return;
  }
  if (cambio.tipo === 'pensiones') {
    presupuesto.revalorizacion =
      cambio.revalorizacion === null ? null : cifra(cambio.revalorizacion, LIMITES_REVALORIZACION);
    return;
  }
  if (cambio.tipo === 'impuesto' || cambio.tipo === 'crearImpuesto') {
    if (!IMPUESTOS.includes(cambio.impuesto)) return;
    const aplicar = cambio.tipo === 'impuesto' ? cambiarImpuesto : crearImpuesto;
    aplicar(presupuesto.impuestos, cambio.impuesto, cambio.valor);
    return;
  }
  if (cambio.tipo === 'quitarImpuesto') {
    if (IMPUESTOS.includes(cambio.impuesto)) quitarImpuesto(presupuesto.impuestos, cambio.impuesto);
    return;
  }
  if (cambio.tipo === 'prestacion') {
    const prestacion = cifra(cambio.prestacionParado, [0, Number.MAX_VALUE]);
    if (prestacion !== null) presupuesto.prestacionParado = prestacion;
    return;
  }
  // El Tesoro (tarea f20-t1): emitir solo si los mercados prestan; recomprar con la tesorería.
  const importe = cifra((cambio as { importe?: unknown }).importe, [0, Number.MAX_VALUE]);
  if (cambio.tipo === 'emision') {
    if (importe && estado && presupuesto.tesoro.abierto) {
      const reparto = cambio.reparto ? repartoValido(cambio.reparto) : presupuesto.tesoro.reparto;
      emitirDeuda(presupuesto, estado, importe, reparto);
    }
    return;
  }
  if (cambio.tipo === 'recompra') {
    if (importe && estado) recomprarDeuda(presupuesto, estado, importe);
    return;
  }
  if (cambio.tipo === 'tesoro') {
    presupuesto.tesoro.automatico = cambio.automatico !== false;
    if (cambio.reparto) presupuesto.tesoro.reparto = repartoValido(cambio.reparto);
  }
  // (Los acuerdos con los acreedores y la ayuda necesitan el mercado: en haciendaDelMes.)
}

/** Lo que ha pasado en el Tesoro este mes (para avisar al jugador). */
export interface AvisoTesoro {
  /** Se ha acabado la tesorería y el país ha dejado de pagar. */
  impago: boolean;
  /** Con el Tesoro automático apagado, queda menos de un mes de gasto. */
  tesoreriaBaja: boolean;
  /** Se ha retirado la ayuda por no cumplir el objetivo de déficit (tarea f20-t3). */
  ayudaRetirada: boolean;
  /** Si la IA ha aprobado un presupuesto de recortes o electoralista. */
  decision?: TipoDecision | null;
  /** La votación de los impuestos de la IA (tarea f24-t3). */
  votado?: VotoIa;
}

/**
 * Un mes de Hacienda de un país (el día 1, con su `fecha`): aplica lo que haya decidido el
 * jugador (el presupuesto entero o los cambios de sus ministerios, cada uno cuando le toca) y, en
 * enero, el presupuesto del año (la IA aprueba el suyo; el del jugador se prorroga
 * si no ha aprobado otro este año) y la subida de las pensiones. En una crisis de deuda, la IA no
 * aprueba presupuesto (manda el rescate o el impago) y las pensiones se congelan.
 */
export function haciendaDelMes(
  presupuesto: PresupuestoPais,
  economia: EconomiaPais,
  mercado: MercadoDeuda | null,
  opciones: {
    esJugador: boolean;
    fecha: string;
    decidido?: PresupuestoDecidido;
    /** Los cambios que ha ordenado el jugador el mes pasado (ajuste f19-a1). */
    cambios?: readonly CambioPresupuesto[];
    /** Su tesorería (de ella salen las indemnizaciones). */
    estado?: { tesoreria: number };
    /** Lo que le ofrecen hoy para pedir ayuda (tarea f20-t3; si la ha pedido). */
    ofertas?: readonly OfertaAyuda[];
    /** Cómo hace la IA el presupuesto este año (Fase 23). */
    postura?: Postura;
    /** Con qué vota la IA sus impuestos (tarea f24-t3); sin ello, salen siempre. */
    votar?: { estado: EstadoPais; azar: Azar };
  },
): AvisoTesoro {
  const aviso: AvisoTesoro = { impago: false, tesoreriaBaja: false, ayudaRetirada: false };
  const { fecha } = opciones;
  const anio = Number(fecha.slice(0, 4));
  if (opciones.decidido) aprobarPresupuesto(presupuesto, opciones.decidido, anio);
  // Los cambios nuevos, con su día; y los que ya valen, aplicados (por orden).
  for (const cambio of opciones.cambios ?? []) {
    presupuesto.pendientes.push({
      cambio: structuredClone(cambio),
      desde: desdeCuando(cambio, fecha, economia.nivelRenta),
    });
  }
  const ahora = presupuesto.pendientes.filter((p) => p.desde <= fecha);
  presupuesto.pendientes = presupuesto.pendientes.filter((p) => p.desde > fecha);
  for (const { cambio } of ahora) {
    if (cambio.tipo === 'acuerdo') {
      if (mercado) aplicarAcuerdo(cambio.propuesta, mercado, economia, presupuesto);
    } else if (cambio.tipo === 'ayuda') {
      // La ayuda pedida, con lo que ofrezca hoy quien presta (si aún la ofrece).
      const oferta = opciones.ofertas?.find(
        (o) => o.fuente === cambio.fuente && o.prestamista === (cambio.prestamista ?? null),
      );
      if (mercado && oferta) pedirAyuda(oferta, mercado, economia, presupuesto, fecha);
    } else {
      aplicarCambio(presupuesto, economia, opciones.estado ?? null, cambio);
    }
  }
  // Enero: el presupuesto del año.
  if (fecha.slice(5, 7) === '01') {
    aviso.decision = presupuestoDeEnero(
      presupuesto,
      economia,
      mercado,
      opciones.esJugador,
      opciones.postura ?? 'prudente',
      ahora,
      anio,
      opciones.votar ? (votado) => (aviso.votado = votado) : undefined,
      opciones.votar,
    );
  }
  const estado = opciones.estado;
  // Llega el tramo de la ayuda (y, en enero, con el presupuesto del año ya aprobado, se mira si
  // se cumple su objetivo de déficit: tarea f20-t3).
  if (mercado && estado) {
    aviso.ayudaRetirada = avanzarAyuda(mercado, economia, presupuesto, estado, fecha);
  }
  // Si la tesorería se ha acabado (con el Tesoro apagado, o sin poder emitir), el país deja de
  // pagar (tarea f20-t1). Con poco dinero y el Tesoro apagado, un aviso.
  if (estado && mercado && !mercado.programa) {
    if (estado.tesoreria < 0) {
      empezarSalida('impago', mercado, economia, presupuesto);
      aviso.impago = true;
    } else {
      const baja =
        !presupuesto.tesoro.automatico && estado.tesoreria < totalGastos(presupuesto) / 12;
      aviso.tesoreriaBaja = baja && !presupuesto.tesoro.bajo;
      presupuesto.tesoro.bajo = baja;
    }
  }
  return aviso;
}

/**
 * Los impuestos de la IA este año (tarea f24-t3): una subida se lleva al Parlamento y, si se pierde,
 * se queda como estaba. A veces, en lugar de subirlos todos, crea uno nuevo.
 */
function impuestosDeLaIaVotados(
  presupuesto: PresupuestoPais,
  economia: EconomiaPais,
  deficit: number,
  postura: Postura,
  votar: { estado: EstadoPais; azar: Azar } | undefined,
  alVotar?: (votado: VotoIa) => void,
): void {
  const { impuestos } = presupuesto;
  if (!votar || postura !== 'prudente' || deficit < 0) {
    impuestosDeLaIa(impuestos, deficit, postura);
    return;
  }
  const { estado, azar } = votar;
  const bases = basesDeIngresos(economia);
  const recauda = (i: ImpuestosPais): number => {
    const tipos = tiposDeLosImpuestos(i);
    return INGRESOS.reduce((total, k) => total + tipos[k] * bases[k], 0);
  };
  const nuevo = impuestoNuevoDeLaIa(impuestos, deficit, azar);
  const despues = structuredClone(impuestos);
  if (nuevo && 'valor' in nuevo) crearImpuesto(despues, nuevo.impuesto, nuevo.valor);
  else impuestosDeLaIa(despues, deficit, postura);
  const dinero = recauda(despues) - recauda(impuestos);
  if (!nuevo && dinero <= 0) return;
  const votado = votarSubidaIa(estado, dinero, nuevo ? [nuevo] : [], azar);
  if (votado.votacion.aprobada) Object.assign(impuestos, despues);
  alVotar?.(votado);
}

/** Enero: el presupuesto del año (la IA aprueba el suyo; el del jugador, o se prorroga). */
function presupuestoDeEnero(
  presupuesto: PresupuestoPais,
  economia: EconomiaPais,
  mercado: MercadoDeuda | null,
  esJugador: boolean,
  postura: Postura,
  ahora: readonly CambioProgramado[],
  anio: number,
  alVotar?: (votado: VotoIa) => void,
  votar?: { estado: EstadoPais; azar: Azar },
): TipoDecision | null {
  const enCrisis = Boolean(mercado?.programa);
  let decision: TipoDecision | null = null;
  // Las subidas anuales que valen hoy son el presupuesto del año.
  const anual = ahora.some(
    ({ cambio }) =>
      (cambio.tipo === 'partida' || cambio.tipo === 'sueldos') && cambio.cuando === 'anio',
  );
  if (!esJugador && !enCrisis) {
    const pib = pibNominal(economia);
    const deficit = pib > 0 ? -saldo(presupuesto) / pib : 0;
    impuestosDeLaIaVotados(presupuesto, economia, deficit, postura, votar, alVotar);
    const nuevo = presupuestoDeLaIa(presupuesto, economia, mercado, postura);
    const gasto = nuevo.ministerios.sanidad.personal / presupuesto.ministerios.sanidad.personal;
    if (gasto <= 1) decision = 'austeridad';
    else if (postura === 'derroche') decision = 'electoralista';
    aprobarPresupuesto(presupuesto, nuevo, anio);
  } else if (anual) {
    presupuesto.aprobado = { anio, prorrogado: false };
  } else if (presupuesto.aprobado.anio < anio) {
    presupuesto.aprobado.prorrogado = true;
  }
  if (!enCrisis) revalorizarPensiones(presupuesto, economia);
  return decision;
}

/** ¿Pide ayuda este mes? (Un cambio «ayuda» que vale hoy, ya pendiente o recién ordenado.) */
function pideAyuda(
  presupuesto: PresupuestoPais,
  cambios: readonly CambioPresupuesto[] | undefined,
  fecha: string,
): boolean {
  return (
    presupuesto.pendientes.some((p) => p.cambio.tipo === 'ayuda' && p.desde <= fecha) ||
    (cambios ?? []).some((c) => c.tipo === 'ayuda' && desdeCuando(c, fecha, 'alto') <= fecha)
  );
}

/** La fecha del paso mensual de una economía que lleva `meses` meses desde enero de 2010. */
export function fechaDelMes(meses: number): string {
  const anio = 2010 + Math.floor(meses / 12);
  const mes = (meses % 12) + 1;
  return `${anio}-${String(mes).padStart(2, '0')}-01`;
}

/** Lo que se cuenta de los impuestos de la IA: una derrota y un impuesto nuevo. */
function anotarVotoIa(
  partida: PartidaDelJuego,
  pais: string,
  { votacion, popularidad }: VotoIa,
  fecha: string,
): void {
  if (!votacion.aprobada || votacion.cambios.length > 0) {
    const tipo = votacion.aprobada ? 'impuestoNuevo' : 'impuestosRechazados';
    anotarDecision(partida, pais, tipo, { fecha, popularidad, votacion });
    return;
  }
  // (Una subida general aprobada no es noticia, pero se nota.)
  cambiarPopularidad(partida.paises[pais]!, `i${fecha}`, popularidad);
}

/**
 * Sistema de Hacienda (Fase 19): cada mes, después del presupuesto y del mercado de la deuda, en
 * todos los países. El presupuesto que ha mandado el jugador se aplica a su país y se quita.
 */
export const sistemaHacienda: Sistema = (pasos, partida, azar) => {
  for (const paso of pasos) {
    if (paso.ritmo !== 'mensual') continue;
    const decidido = partida.presupuestoDecidido;
    if (decidido) delete partida.presupuestoDecidido;
    const cambios = partida.cambiosPresupuesto;
    if (cambios) delete partida.cambiosPresupuesto;
    for (const [id, estado] of Object.entries(partida.paises)) {
      const { presupuesto, economia } = estado;
      if (estado.camara) olvidar(estado.camara);
      if (!presupuesto || !economia) continue;
      const esJugador = id === partida.jugador.paisId;
      const aviso = haciendaDelMes(presupuesto, economia, estado.mercado ?? null, {
        esJugador,
        fecha: paso.fecha,
        decidido: esJugador ? decidido : undefined,
        cambios: esJugador ? cambios : undefined,
        estado,
        postura: estado.postura,
        votar: estado.camara && azar ? { estado, azar } : undefined,
        // (Solo si pide ayuda este mes: lo que le ofrecen hoy.)
        ofertas: pideAyuda(presupuesto, esJugador ? cambios : undefined, paso.fecha)
          ? ofertasDeAyuda(id, partida.paises, paso.fecha, esMiembro(partida, 'fmi', id))
          : undefined,
      });
      if (aviso.votado) anotarVotoIa(partida, id, aviso.votado, paso.fecha);
      if (aviso.decision) {
        anotarDecision(partida, id, aviso.decision, {
          fecha: paso.fecha,
          popularidad:
            configIa.presupuesto.popularidad[
              aviso.decision as keyof typeof configIa.presupuesto.popularidad
            ],
        });
      }
      // Al jugador se le avisa (tareas f20-t1 y f20-t3): sin tesorería (grave), con poca o si le
      // retiran la ayuda.
      if (!esJugador || !(aviso.impago || aviso.tesoreriaBaja || aviso.ayudaRetirada)) continue;
      const { fecha, hora } = momentoDe(horaAbsoluta(partida) + 1);
      const tipo = aviso.impago
        ? 'sinTesoreria'
        : aviso.ayudaRetirada
          ? 'ayudaRetirada'
          : 'tesoreriaBaja';
      partida.agenda = programar(partida.agenda, {
        id: `t${partida.fecha}-${tipo}`,
        titulo: '',
        texto: '',
        fecha,
        hora,
        importante: ALERTAS_GRAVES.has(tipo),
        origen: 'economia',
        alerta: {
          tipo,
          valor:
            tipo === 'ayudaRetirada' ? (estado.mercado?.ayuda?.entregado ?? 0) : estado.tesoreria,
        },
      });
    }
  }
};
