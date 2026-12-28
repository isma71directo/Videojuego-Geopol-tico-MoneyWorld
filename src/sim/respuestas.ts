/**
 * Responder a lo que pasa (tarea f23-t3; decisión del jugador, 22/12/2026): además de lo que ya hace
 * cada servicio con su presupuesto, un gobierno puede gastar más en una catástrofe, un accidente o
 * una crisis, pedir ayuda a otros países y mandársela. A las protestas se responde negociando,
 * cediendo, reprimiendo o sin hacer nada. La IA hace lo mismo con las mismas reglas.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/respuestas.json.
 */
import {
  cambiarPopularidad,
  claseDe,
  conDatos,
  DEFINICION,
  servicioDe,
  type Acontecimiento,
  type PaisConDatos,
  type TipoAcontecimiento,
} from './acontecimientos';
import type { Azar } from './azar';
import pactos from './config/pactos-paises.json';
import config from './config/respuestas.json';
import configHechos from './config/acontecimientos.json';
import {
  BANCO_GRANDE,
  salidaDeLaIaAnteUnBanco,
  salirDeLaCrisisBancaria,
  vencerCrisisBancaria,
  type SalidaBanco,
} from './crisis-bancaria';
import {
  salidaDeLaIaAnteLaCrisis,
  salirDeLaCrisis,
  vencerCrisis,
  type SalidaDivisas,
} from './crisis-divisas';
import { frenarDesplome, medidaDeLaIa, type MedidaBolsa } from './bolsa';
import { anotarDecision } from './decisiones-ia';
import { comprarParaElEstado } from './inversion';
import { cambiarConfianza, golpear, pibNominal } from './economia';
import { sumarDias, sumarMeses } from './efectos';
import { relacionEntre } from './relaciones';
import { pactoEntre } from './pactos-paises';
import type { Partida } from './partida';
import { perderHabitantes } from './demografia';
import { habitantesDe, saldo, sueldoMedio, type Ministerio } from './presupuesto';
import { responderAlAcreedor, type RespuestaAcreedor } from './quien-presta';
import { aplicarLaLey, decidirLlegada, type OpcionRefugiados } from './refugiados';
import { medidaDeLaIaAnteLaQuiebra, tomarMedida, type MedidaQuiebra } from './quiebra';

/** Lo que manda un país a otro. */
export interface AyudaExterior {
  de: string;
  dinero: number;
  efectivos: number;
}

/** Lo que no se arregla con dinero de más, sino eligiendo qué hacer: las protestas y quien amenaza. */
export const OPCIONES = {
  manifestaciones: ['negociar', 'ceder', 'nada', 'reprimir'],
  huelga: ['negociar', 'ceder', 'nada', 'reprimir'],
  disturbios: ['negociar', 'ceder', 'nada', 'reprimir'],
  corrupcion: ['investigar', 'destituir', 'nada', 'tapar'],
  // Una gran empresa amenaza con irse (tarea f25-t1).
  traslado: ['pactar', 'pagar', 'dejar', 'plantarse'],
  // A una moneda fija se le acaban las reservas (tarea f27-t3, src/sim/crisis-divisas.ts).
  crisisMoneda: ['subirTipos', 'devaluar', 'aguantar', 'limitar', 'fmi'],
  // Un banco se queda sin capital (tarea f28-t2, src/sim/crisis-bancaria.ts).
  crisisBancaria: ['inyectar', 'nacionalizar', 'caer', 'vender', 'accionistas'],
  // La bolsa se desploma (tarea f28-t3, src/sim/bolsa.ts).
  desplomeBolsa: ['prohibirCortos', 'comprarAcciones', 'esperar', 'suspender'],
  // No hay dinero para pagar (tarea f31-t2, src/sim/quiebra.ts).
  impagoProveedores: ['recortes', 'impuestosUrgentes', 'esperar', 'vender', 'quita'],
  impagoSueldos: ['mediaPaga', 'rescate', 'esperar', 'vender', 'imprimir'],
  estallidoSocial: ['pacto', 'rescate', 'esperar', 'policia', 'mediaPaga'],
  // Un país al que se le debe dinero pide algo (tarea f32-t2, src/sim/quien-presta.ts).
  presionAcreedor: ['negociar', 'ceder', 'nada', 'plantarse'],
  // Llegan muchos refugiados (tarea f35-t4, src/sim/refugiados.ts).
  llegadaRefugiados: ['acoger', 'fijarCupo', 'cerrarFrontera', 'pagarVecino'],
} as const;
export type Opcion = (typeof OPCIONES)[keyof typeof OPCIONES][number];

/** Lo que queda por decidir de algo que ha pasado. */
export interface Emergencia {
  /** Hasta cuándo se puede responder. */
  limite: string;
  /** El dinero que haría falta y cuánta gente sigue en peligro (0 en una protesta). */
  necesidad: number;
  enPeligro: number;
  /** Lo que ha puesto de más el gobierno, si ha pedido ayuda y lo que ha llegado. */
  extra: number;
  pedida: boolean;
  ayudas: AyudaExterior[];
  /** Lo que ha decidido ante una protesta. */
  opcion?: Opcion;
  /** Al cerrarse: a cuántos se ha salvado. */
  salvados?: number;
  cerrada?: boolean;
  /** En una crisis de divisas: si la moneda se ha hundido. */
  hundida?: boolean;
  /** En la crisis de un banco: si ha cundido el pánico en los demás. */
  panico?: boolean;
  /** En un desplome de la bolsa: si la medida no ha servido. */
  falla?: boolean;
  /** El país que lo ha salvado con un préstamo. */
  prestamo?: string;
}

/** Lo que decide un gobierno ante una emergencia o una protesta. */
export interface Respuesta {
  /** Dinero de más, en dólares. */
  extra?: number;
  pedirAyuda?: boolean;
  opcion?: Opcion;
  /** Al fijar un cupo de refugiados: la parte que se acoge (tanto por uno). */
  cupo?: number;
}

interface EfectoOpcion {
  coste?: number;
  popularidad: number;
  acorta?: number;
  servicio?: Partial<Record<Ministerio, number>>;
  riesgo?: number;
  deriva?: TipoAcontecimiento;
}

const entre = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const pesoDe = (hecho: Acontecimiento): number =>
  configHechos.intensidad.peso[hecho.intensidad - 1]!;

/** Las fases de una quiebra: se elige una medida. */
export const ES_QUIEBRA: ReadonlySet<string> = new Set([
  'impagoProveedores',
  'impagoSueldos',
  'estallidoSocial',
]);

/** Entre qué se puede elegir ante algo; nada, si lo que hace falta es dinero. */
export function opcionesDe(hecho: Pick<Acontecimiento, 'tipo'>): readonly Opcion[] {
  return OPCIONES[hecho.tipo as keyof typeof OPCIONES] ?? [];
}

export const seElige = (hecho: Pick<Acontecimiento, 'tipo'>): boolean =>
  opcionesDe(hecho).length > 0;

export function efectoOpcion(
  hecho: Pick<Acontecimiento, 'tipo'>,
  opcion: Opcion,
): EfectoOpcion | null {
  const deTipo = (config.opciones as Record<string, Record<string, unknown>>)[hecho.tipo];
  return (deTipo?.[opcion] as EfectoOpcion | undefined) ?? null;
}

/** Lo que cuesta una respuesta de las que se eligen, en dólares (negativo: se cobra). */
export function costeOpcion(
  estado: Pick<PaisConDatos, 'economia'>,
  hecho: Acontecimiento,
  opcion: Opcion,
): number {
  return (efectoOpcion(hecho, opcion)?.coste ?? 0) * pibNominal(estado.economia) * pesoDe(hecho);
}

/** El riesgo de que acabe en algo peor (si es una gran empresa que se quiere ir, según lo que gana con irse). */
const riesgoDe = (
  { empresa }: Pick<Acontecimiento, 'empresa'>,
  { riesgo = 0, deriva }: EfectoOpcion,
): number =>
  empresa && deriva !== 'traslado' ? entre(riesgo * (empresa.tienta ?? 1), 0, 0.97) : riesgo;
/** Se queda: lo ha prometido, durante unos años (más, si ha cobrado por ello). */
function prometer(estado: PaisConDatos, { empresa, fecha }: Acontecimiento, opcion: Opcion): void {
  const suya = estado.empresas?.lista.find((e) => e.id === empresa?.id);
  if (suya) suya.promete = sumarMeses(fecha, opcion === 'pagar' ? 60 : 36);
}

/** Lo que trae una respuesta (para enseñarlo antes de elegir). */
export function preverOpcion(
  estado: Pick<PaisConDatos, 'economia'>,
  hecho: Acontecimiento,
  opcion: Opcion,
): {
  coste: number;
  popularidad: number;
  riesgo: number;
  deriva: TipoAcontecimiento | null;
  servicio: Partial<Record<Ministerio, number>>;
} | null {
  const efecto = efectoOpcion(hecho, opcion);
  if (!efecto) return null;
  return {
    coste: costeOpcion(estado, hecho, opcion),
    popularidad: efecto.popularidad * Math.sqrt(pesoDe(hecho)),
    riesgo: riesgoDe(hecho, efecto),
    deriva: efecto.deriva ?? null,
    servicio: efecto.servicio ?? {},
  };
}

/** ¿Se puede responder todavía? */
export const estaAbierta = (hecho: Acontecimiento | undefined): boolean =>
  Boolean(hecho?.emergencia && !hecho.emergencia.cerrada);

/** Abre la emergencia de algo que acaba de pasar (si es para tanto). */
export function abrirEmergencia(estado: PaisConDatos, hecho: Acontecimiento): void {
  const clase = claseDe(hecho.tipo);
  if (hecho.intensidad < config.desde || clase === 'oportunidad' || clase === 'decision') return;
  const elegir = seElige(hecho);
  const { economia, presupuesto } = estado;
  const d = DEFINICION[hecho.tipo as TipoAcontecimiento];
  const parado = (-hecho.pib * pibNominal(economia) * (d.meses ?? 6)) / 24;
  const renta = pibNominal(economia) / presupuesto.activos;
  const necesidad = elegir
    ? 0
    : Math.max(hecho.danos, parado, hecho.fallecidos * config.porFallecido * renta);
  hecho.emergencia = {
    limite: sumarDias(hecho.fecha, elegir ? config.dias.elegir : config.dias.emergencia),
    necesidad: Math.round(necesidad),
    enPeligro: elegir ? 0 : Math.round(hecho.fallecidos * config.enPeligro),
    extra: 0,
    pedida: false,
    ayudas: [],
  };
}

/** Lo que cubre de la necesidad (de 0 a 1) el dinero propio y el que llega. */
export function parteCubierta(emergencia: Emergencia, extra = emergencia.extra): number {
  const dinero = extra + emergencia.ayudas.reduce((t, a) => t + a.dinero, 0);
  return emergencia.necesidad > 0 ? entre(dinero / emergencia.necesidad, 0, 1) : 0;
}

const eficaciaDe = (servicio: number): number =>
  config.eficacia.base + (config.eficacia.porServicio * servicio) / 100;

/** Lo que se conseguiría con `extra` dólares de más (para enseñárselo al jugador). */
export function preverRespuesta(
  estado: PaisConDatos,
  hecho: Acontecimiento,
  extra: number,
): { rehace: number; salva: number; popularidad: number } {
  const { emergencia } = hecho;
  if (!emergencia) return { rehace: 0, salva: 0, popularidad: 0 };
  const servicio = servicioDe(estado, DEFINICION[hecho.tipo as TipoAcontecimiento].ministerio);
  const cubierta = parteCubierta(emergencia, extra);
  const s = config.salvar;
  const efectivos = emergencia.ayudas.reduce((t, a) => t + a.efectivos, 0);
  const porPersona = efectivos / Math.max(1, emergencia.enPeligro);
  const salvar = Math.min(
    s.maximo,
    s.base +
      (s.porServicio * servicio) / 100 +
      s.porDinero * cubierta +
      (s.porEfectivos * porPersona) / (porPersona + s.mitad),
  );
  const p = config.popularidad;
  const juicio =
    cubierta < p.esperado
      ? p.porNada * (1 - cubierta / p.esperado)
      : (p.porTodo * (cubierta - p.esperado)) / (1 - p.esperado);
  return {
    rehace: cubierta * eficaciaDe(servicio),
    salva: Math.round(emergencia.enPeligro * salvar),
    popularidad: hecho.intensidad >= 3 ? juicio * pesoDe(hecho) : 0,
  };
}

/** Pone a trabajar un dinero: rehace lo destruido y la producción vuelve antes. */
function gastarEnRehacer(estado: PaisConDatos, hecho: Acontecimiento, dinero: number): void {
  const { emergencia } = hecho;
  if (!emergencia || emergencia.necesidad <= 0 || dinero <= 0) return;
  const { economia } = estado;
  const servicio = servicioDe(estado, DEFINICION[hecho.tipo as TipoAcontecimiento].ministerio);
  const parte = entre(dinero / emergencia.necesidad, 0, 1) * eficaciaDe(servicio);
  if (hecho.danos > 0) {
    const capital = Object.values(economia.sectores).reduce((t, s) => t + s.capital, 0);
    const destruido = hecho.danos / economia.nivelPrecios / capital;
    // (Una parte ya se rehace sola: entre todo, no más de lo que se destruyó.)
    const solo = configHechos.reparar + configHechos.porServicio;
    estado.enCurso = [
      ...(estado.enCurso ?? []),
      {
        de: hecho.id,
        meses: config.mesesObras,
        productividad: 0,
        capital: (destruido * parte * (1 - solo)) / config.mesesObras,
        popularidad: 0,
      },
    ];
  }
  acortar(estado, hecho.id, config.acorta * parte);
}

/** Lo que tarda en volver la producción, más corto (`parte`, de 0 a 1). */
function acortar(estado: PaisConDatos, id: string, parte: number): void {
  estado.enCurso = (estado.enCurso ?? []).map((e) => {
    if (e.de !== id || e.productividad <= 0) return e;
    const meses = Math.max(1, Math.round(e.meses * (1 - parte)));
    return { ...e, meses, productividad: (e.productividad * e.meses) / meses };
  });
}

/** El hecho de un país con ese identificador. */
export const hechoDe = (partida: Partida, pais: string, id: string): Acontecimiento | undefined =>
  partida.paises[pais]?.historial?.find((h) => h.id === id);

/** Cuenta a la pantalla que algo ha cambiado. */
const contar = (partida: Partida, hecho: Acontecimiento): void => {
  partida.noticias = [...(partida.noticias ?? []), hecho];
};

/**
 * Un gobierno responde: pone dinero de más, pide ayuda o elige qué hacer con una protesta. Se puede
 * poner más dinero mientras siga abierta. Devuelve si se ha hecho algo.
 */
export function responder(
  partida: Partida,
  pais: string,
  id: string,
  respuesta: Respuesta,
  azar: Azar,
): boolean {
  const estado = partida.paises[pais];
  const hecho = hechoDe(partida, pais, id);
  if (!conDatos(estado) || !hecho || !estaAbierta(hecho)) return false;
  const emergencia = hecho.emergencia!;
  if (seElige(hecho)) {
    if (!respuesta.opcion || !opcionesDe(hecho).includes(respuesta.opcion)) return false;
    if (hecho.tipo === 'crisisMoneda') {
      const salida = respuesta.opcion as SalidaDivisas;
      if (!salirDeLaCrisis(partida, hecho, salida, azar)) return false;
      emergencia.opcion = salida;
    } else if (hecho.tipo === 'crisisBancaria') {
      const salida = respuesta.opcion as SalidaBanco;
      if (!salirDeLaCrisisBancaria(partida, hecho, salida, azar)) return false;
      emergencia.opcion = salida;
    } else if (ES_QUIEBRA.has(hecho.tipo)) {
      const medida = respuesta.opcion as MedidaQuiebra;
      if (!tomarMedida(partida, pais, medida, azar, hecho)) return false;
      emergencia.opcion = medida;
      emergencia.cerrada = true;
    } else if (hecho.tipo === 'desplomeBolsa') {
      if (!medirElDesplome(partida, hecho, respuesta.opcion as MedidaBolsa, azar)) return false;
    } else if (hecho.tipo === 'presionAcreedor') {
      const opcion = respuesta.opcion as RespuestaAcreedor;
      if (!responderAlAcreedor(partida, hecho, opcion, azar)) return false;
    } else if (hecho.tipo === 'llegadaRefugiados') {
      const opcion = respuesta.opcion as OpcionRefugiados;
      if (!decidirLlegada(partida, hecho, opcion, azar, respuesta.cupo)) return false;
    } else elegirOpcion(partida, estado, hecho, respuesta.opcion, azar);
    contar(partida, hecho);
    return true;
  }
  const extra = entre(respuesta.extra ?? 0, 0, emergencia.necesidad - emergencia.extra);
  if (extra > 0) {
    emergencia.extra += extra;
    hecho.coste += Math.round(extra);
    estado.tesoreria -= extra;
    gastarEnRehacer(estado, hecho, extra);
    // El dinero devuelve parte de la confianza perdida.
    const d = DEFINICION[hecho.tipo as TipoAcontecimiento];
    cambiarConfianza(
      estado.economia,
      (-d.confianza * pesoDe(hecho) * 0.5 * extra) / Math.max(1, emergencia.necesidad),
    );
  }
  if (respuesta.pedirAyuda && !emergencia.pedida) pedirAyudaExterior(partida, pais, hecho, azar);
  contar(partida, hecho);
  return true;
}

function elegirOpcion(
  partida: Partida,
  estado: PaisConDatos,
  hecho: Acontecimiento,
  opcion: Opcion,
  azar: Azar,
): void {
  const emergencia = hecho.emergencia!;
  const efecto = efectoOpcion(hecho, opcion)!;
  const peso = pesoDe(hecho);
  const coste = costeOpcion(estado, hecho, opcion);
  estado.tesoreria -= coste;
  hecho.coste += Math.round(coste);
  cambiarPopularidad(estado, hecho.id, efecto.popularidad * Math.sqrt(peso));
  hecho.popularidad += efecto.popularidad * Math.sqrt(peso);
  if (efecto.acorta) acortar(estado, hecho.id, efecto.acorta);
  const { servicios } = estado.presupuesto;
  for (const [m, puntos] of Object.entries(efecto.servicio ?? {}) as [Ministerio, number][]) {
    if (servicios) servicios.calidad[m] = entre(servicios.calidad[m] + puntos, 3, 98);
  }
  emergencia.opcion = opcion;
  emergencia.cerrada = true;
  // Puede acabar en algo peor unos días después.
  const sale = !!efecto.deriva && azar.probabilidad(riesgoDe(hecho, efecto));
  const { empresa } = hecho;
  const seVa = sale && efecto.deriva !== 'traslado';
  if (empresa && !seVa && opcion !== 'dejar') prometer(estado, hecho, opcion);
  if (sale) {
    partida.previstos = [
      ...(partida.previstos ?? []),
      {
        tipo: efecto.deriva!,
        pais: hecho.pais,
        ...(empresa && seVa ? { empresa } : {}),
        fecha: sumarDias(hecho.fecha, config.dias.elegir + azar.entero(2, 20)),
        lugar: hecho.lugar,
        intensidad: entre(hecho.intensidad + azar.entero(-1, 1), 1, 5),
      },
    ].sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
  }
}

/** Llega ayuda a una emergencia: trabaja como el dinero propio, sin gastar el del país. */
function recibir(estado: PaisConDatos, hecho: Acontecimiento, ayuda: AyudaExterior): void {
  const emergencia = hecho.emergencia!;
  const ya = emergencia.ayudas.find((a) => a.de === ayuda.de);
  if (ya) {
    ya.dinero += ayuda.dinero;
    ya.efectivos += ayuda.efectivos;
  } else emergencia.ayudas.push({ ...ayuda });
  gastarEnRehacer(estado, hecho, ayuda.dinero);
  // Quien ayuda se lo gana: el país que la recibe se acuerda.
  estado.ayudadoPor = {
    ...estado.ayudadoPor,
    [ayuda.de]: (estado.ayudadoPor?.[ayuda.de] ?? 0) + 1,
  };
}

/** El país pide ayuda y unos cuantos se la dan (el jugador decide aparte si ayuda). */
export function pedirAyudaExterior(
  partida: Partida,
  pais: string,
  hecho: Acontecimiento,
  azar: Azar,
): void {
  const estado = partida.paises[pais];
  const { emergencia } = hecho;
  if (!conDatos(estado) || !emergencia) return;
  emergencia.pedida = true;
  const a = config.ayuda;
  const candidatos = Object.entries(partida.paises).flatMap(([id, otro]) => {
    if (id === pais || id === partida.jugador.paisId || !conDatos(otro)) return [];
    if (otro.mercado?.programa || otro.economia.nivelRenta === 'bajo') return [];
    const cerca = otro.mercado?.region === estado.mercado?.region ? a.region : 1;
    const gratitud = otro.ayudadoPor?.[pais] ? a.gratitud : 1;
    const relacion = relacionEntre(partida, id, pais);
    if (relacion < a.relacionMinima) return [];
    return [
      {
        id,
        otro,
        peso:
          Math.sqrt(pibNominal(otro.economia)) *
          cerca *
          gratitud *
          (1 + relacion / 100) *
          (pactoEntre(partida, id, pais, 'defensa') ? pactos.defensa.ayuda : 1),
        gratitud,
      },
    ];
  });
  let queda = a.tope * emergencia.necesidad;
  for (let i = 0; i < a.donantes + hecho.intensidad && candidatos.length > 0; i++) {
    let resto = azar.siguiente() * candidatos.reduce((t, c) => t + c.peso, 0);
    const indice = Math.max(
      0,
      candidatos.findIndex((c) => (resto -= c.peso) < 0),
    );
    const [{ id, otro, gratitud }] = candidatos.splice(indice, 1) as [(typeof candidatos)[0]];
    const animo = (0.5 + azar.siguiente()) * hecho.intensidad * Math.sqrt(gratitud);
    const dinero = Math.min(
      queda,
      a.topeDonante * emergencia.necesidad,
      a.porPib * pibNominal(otro.economia) * animo,
    );
    const efectivos = Math.round(
      Math.min(a.maximoEfectivos, otro.presupuesto.empleados.interior * a.efectivos * animo),
    );
    queda -= dinero;
    otro.tesoreria -= dinero;
    recibir(estado, hecho, { de: id, dinero: Math.round(dinero), efectivos });
  }
}

/** Los efectivos que puede mandar fuera un país, como mucho, y lo que cuesta cada uno. */
export function efectivosDisponibles(estado: Pick<PaisConDatos, 'presupuesto'>): {
  maximo: number;
  coste: number;
} {
  const { presupuesto } = estado;
  return {
    maximo: Math.floor(presupuesto.empleados.interior * config.enviar.maximoEfectivos),
    coste: (sueldoMedio(presupuesto, 'interior') / 12) * config.enviar.meses * config.enviar.plus,
  };
}

export interface AyudaPedida {
  pais: string;
  hecho: string;
  dinero: number;
  efectivos: number;
}

/** Lo que cuesta y lo que consigue mandar una ayuda (para enseñarlo antes); null si no se puede. */
export function preverAyuda(
  partida: Partida,
  de: string,
  a: AyudaPedida,
): {
  total: number;
  salva: number;
  rehace: number;
  popularidad: number;
  interior: number;
  /** Por qué enfada en lugar de gustar. */
  motivo: 'enCasa' | 'deficit' | null;
} | null {
  const propio = partida.paises[de];
  const otro = partida.paises[a.pais];
  const hecho = hechoDe(partida, a.pais, a.hecho);
  if (!conDatos(propio) || !conDatos(otro) || !hecho || de === a.pais) return null;
  if (!estaAbierta(hecho) || seElige(hecho)) return null;
  const emergencia = hecho.emergencia!;
  const { maximo, coste } = efectivosDisponibles(propio);
  const dinero = Math.max(0, a.dinero);
  const efectivos = entre(Math.round(a.efectivos), 0, maximo);
  const con: Acontecimiento = {
    ...hecho,
    emergencia: { ...emergencia, ayudas: [...emergencia.ayudas, { de, dinero, efectivos }] },
  };
  const antes = preverRespuesta(otro, hecho, emergencia.extra);
  const despues = preverRespuesta(otro, con, emergencia.extra);
  const e = config.enviar;
  const total = dinero + efectivos * coste;
  // Ayudar gusta, salvo que en casa haga falta el dinero. (Cuenta todo lo que se ha mandado: por
  // mandarlo en trozos no gusta más.)
  const deficit = -saldo(propio.presupuesto) / pibNominal(propio.economia);
  const enCasa = propio.historial?.some(
    (h) => estaAbierta(h) && h.emergencia!.necesidad > 0 && h.intensidad >= 3,
  );
  const motivo = enCasa ? 'enCasa' : deficit > e.deficit ? 'deficit' : null;
  const juicio = (d: number, n: number): number =>
    motivo
      ? e.enCasa * Math.min(1, (d + n * coste) / (e.enfado * pibNominal(propio.economia)))
      : e.popularidad *
        Math.min(
          1,
          (4 * d) / Math.max(1, emergencia.necesidad) +
            (0.4 * n) / Math.max(100, emergencia.enPeligro),
        );
  const mia = emergencia.ayudas.find((ayuda) => ayuda.de === de) ?? { dinero: 0, efectivos: 0 };
  return {
    total,
    motivo,
    salva: despues.salva - antes.salva,
    rehace: despues.rehace - antes.rehace,
    popularidad:
      juicio(mia.dinero + dinero, mia.efectivos + efectivos) - juicio(mia.dinero, mia.efectivos),
    interior:
      propio.presupuesto.empleados.interior > 0
        ? -(e.porServicio * 100 * efectivos) / propio.presupuesto.empleados.interior
        : 0,
  };
}

/**
 * El jugador (o cualquier país, `de`) manda ayuda a una emergencia de otro. Cuesta dinero, y los
 * efectivos que se van faltan en casa. Devuelve si se ha mandado algo.
 */
export function ayudar(partida: Partida, de: string, a: AyudaPedida): boolean {
  const previsto = preverAyuda(partida, de, a);
  if (!previsto || previsto.total <= 0) return false;
  const propio = partida.paises[de]! as PaisConDatos;
  const hecho = hechoDe(partida, a.pais, a.hecho)!;
  const efectivos = entre(Math.round(a.efectivos), 0, efectivosDisponibles(propio).maximo);
  propio.tesoreria -= previsto.total;
  recibir(partida.paises[a.pais]! as PaisConDatos, hecho, {
    de,
    dinero: Math.max(0, a.dinero),
    efectivos,
  });
  const { servicios } = propio.presupuesto;
  if (servicios) {
    servicios.calidad.interior = entre(servicios.calidad.interior + previsto.interior, 3, 98);
  }
  const nota = anotarDecision(partida, de, 'ayudaExterior', {
    fecha: partida.fecha,
    coste: previsto.total,
    popularidad: previsto.popularidad,
  });
  nota.para = { pais: a.pais, hecho: hecho.id, tipo: hecho.tipo };
  contar(partida, hecho);
  return true;
}

/** Se acaba el plazo: los que no se ha podido salvar mueren y la gente juzga la respuesta. */
export function cerrarEmergencia(partida: Partida, hecho: Acontecimiento, azar: Azar): void {
  const estado = partida.paises[hecho.pais];
  if (!conDatos(estado) || !estaAbierta(hecho)) return;
  const emergencia = hecho.emergencia!;
  if (hecho.tipo === 'crisisMoneda') {
    // Sin decisión, decide el mercado.
    vencerCrisis(partida, hecho);
    contar(partida, hecho);
    return;
  }
  if (hecho.tipo === 'crisisBancaria') {
    if (hecho.pais !== partida.jugador.paisId) return decidirComoIa(partida, hecho, azar);
    vencerCrisisBancaria(partida, hecho, azar);
    contar(partida, hecho);
    return;
  }
  if (ES_QUIEBRA.has(hecho.tipo)) {
    // Sin una medida, todo sigue igual (se pueden tomar después, en Deuda y Tesoro).
    emergencia.cerrada = true;
    contar(partida, hecho);
    return;
  }
  if (hecho.tipo === 'desplomeBolsa') {
    // Sin una medida, sigue cayendo.
    if (!medirElDesplome(partida, hecho, 'esperar', azar)) emergencia.cerrada = true;
    contar(partida, hecho);
    return;
  }
  if (hecho.tipo === 'presionAcreedor') {
    if (!responderAlAcreedor(partida, hecho, 'nada', azar)) emergencia.cerrada = true;
    contar(partida, hecho);
    return;
  }
  if (hecho.tipo === 'llegadaRefugiados') {
    // Sin decidir, se aplica la ley de migración.
    aplicarLaLey(partida, hecho);
    contar(partida, hecho);
    return;
  }
  if (seElige(hecho)) {
    // (Quien calla, otorga: la opción de no hacer nada es siempre la tercera.)
    elegirOpcion(partida, estado, hecho, opcionesDe(hecho)[2]!, azar);
    contar(partida, hecho);
    return;
  }
  const { salva, popularidad } = preverRespuesta(estado, hecho, emergencia.extra);
  emergencia.salvados = salva;
  emergencia.cerrada = true;
  const muertos = Math.max(0, emergencia.enPeligro - salva);
  if (muertos > 0) {
    const parte = Math.min(0.02, muertos / habitantesDe(estado));
    golpear(estado.economia, { capital: 0, productividad: 0, trabajo: -parte });
    estado.presupuesto.activos *= 1 - parte;
    if (estado.demografia) perderHabitantes(estado.demografia, muertos);
    hecho.fallecidos += muertos;
  }
  cambiarPopularidad(estado, hecho.id, popularidad);
  hecho.popularidad += popularidad;
  contar(partida, hecho);
}

/** Toma una medida en un desplome de la bolsa (las acciones que compre son del Estado). */
function medirElDesplome(
  partida: Partida,
  hecho: Acontecimiento,
  medida: MedidaBolsa,
  azar: Azar,
): boolean {
  const { pais } = hecho;
  const comprar = (dinero: number): void => comprarParaElEstado(partida, pais, pais, dinero);
  if (!frenarDesplome(partida, hecho, medida, azar, comprar)) return false;
  hecho.emergencia!.opcion = medida;
  return true;
}

/** La IA decide qué hacer con un banco en crisis. */
function decidirComoIa(partida: Partida, hecho: Acontecimiento, azar: Azar): void {
  const opcion = salidaDeLaIaAnteUnBanco(partida, hecho, azar);
  responder(partida, hecho.pais, hecho.id, { opcion }, azar);
}

/** Lo que hace la IA cuando le pasa algo: gasta según sus servicios y sus cuentas, o pide ayuda. */
export function responderIa(partida: Partida, hecho: Acontecimiento, azar: Azar): void {
  const estado = partida.paises[hecho.pais];
  if (!conDatos(estado) || !estaAbierta(hecho)) return;
  if (hecho.tipo === 'crisisMoneda') {
    const opcion = salidaDeLaIaAnteLaCrisis(partida, hecho.pais, azar);
    responder(partida, hecho.pais, hecho.id, { opcion }, azar);
    return;
  }
  if (ES_QUIEBRA.has(hecho.tipo)) {
    const opcion = medidaDeLaIaAnteLaQuiebra(partida, hecho, azar);
    responder(partida, hecho.pais, hecho.id, { opcion }, azar);
    return;
  }
  if (hecho.tipo === 'desplomeBolsa') {
    const estado = partida.paises[hecho.pais];
    if (conDatos(estado)) {
      responder(partida, hecho.pais, hecho.id, { opcion: medidaDeLaIa(estado, azar) }, azar);
    }
    return;
  }
  if (hecho.tipo === 'crisisBancaria') {
    // (La de un banco grande sigue abierta hasta su plazo: otro país puede prestarle el dinero.)
    if (hecho.intensidad < BANCO_GRANDE) decidirComoIa(partida, hecho, azar);
    return;
  }
  const servicio = servicioDe(estado, DEFINICION[hecho.tipo as TipoAcontecimiento].ministerio);
  if (seElige(hecho)) {
    // Con buenas instituciones negocia o investiga; con malas, reprime, tapa o no hace nada.
    const [buena, segunda, nada, mala] = opcionesDe(hecho) as [Opcion, Opcion, Opcion, Opcion];
    const suerte = azar.siguiente() + (servicio - 50) / 120;
    const opcion = suerte > 0.65 ? buena : suerte > 0.45 ? segunda : suerte > 0.25 ? nada : mala;
    responder(partida, hecho.pais, hecho.id, { opcion }, azar);
    return;
  }
  const { ia } = config;
  const deficit = -saldo(estado.presupuesto) / pibNominal(estado.economia);
  const apuros = Boolean(estado.mercado?.programa) || deficit > ia.deficit;
  const parte = ia.base * ((2 * servicio) / 100) * (0.5 + azar.siguiente()) * (apuros ? 0.25 : 1);
  const grave = hecho.intensidad >= config.ayuda.desde && hecho.emergencia!.enPeligro > 0;
  responder(
    partida,
    hecho.pais,
    hecho.id,
    { extra: parte * hecho.emergencia!.necesidad, pedirAyuda: grave },
    azar,
  );
  // Las que piden ayuda siguen abiertas unos días (el jugador puede ayudar); las demás se cierran.
  if (!grave) cerrarEmergencia(partida, hecho, azar);
}

/** Cierra las emergencias a las que se les acaba el plazo hoy. */
export function cerrarVencidas(partida: Partida, fecha: string, azar: Azar): void {
  if (!partida.emergencias?.length) return;
  const vencen = partida.emergencias.filter((e) => e.limite <= fecha);
  if (vencen.length === 0) return;
  partida.emergencias = partida.emergencias.filter((e) => e.limite > fecha);
  for (const { pais, hecho } of vencen) {
    const suyo = hechoDe(partida, pais, hecho);
    if (suyo) cerrarEmergencia(partida, suyo, azar);
  }
}

/** Algo acaba de pasar: se abre su emergencia y la IA responde (el jugador, cuando quiera). */
export function atender(partida: Partida, hecho: Acontecimiento, azar: Azar): void {
  const estado = partida.paises[hecho.pais];
  if (!conDatos(estado)) return;
  abrirEmergencia(estado, hecho);
  if (!hecho.emergencia) return;
  if (hecho.pais !== partida.jugador.paisId) responderIa(partida, hecho, azar);
  if (estaAbierta(hecho)) {
    partida.emergencias = [
      ...(partida.emergencias ?? []),
      { pais: hecho.pais, hecho: hecho.id, limite: hecho.emergencia.limite },
    ];
  }
}
