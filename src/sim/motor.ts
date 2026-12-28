/**
 * Motor de la partida (tarea f12-t1): guarda la partida y el reloj, y atiende las órdenes de la
 * pantalla. Es puro y síncrono: no sabe de hilos, de mensajes ni de temporizadores (de eso se
 * ocupan bucle.ts y el Web Worker de trabajador.ts), así que se prueba sin navegador.
 *
 * - `atender(orden)`: empezar una partida, cambiar la velocidad o terminar. Devuelve los mensajes
 *   para la pantalla (el estado nuevo).
 * - `avanzar(ms)`: han pasado `ms` milisegundos reales; avanza las horas que tocan (con el tope de
 *   cada fotograma del reloj: si un paso tarda en calcularse, el tiempo del juego va más despacio
 *   en lugar de dar saltos) y da los pasos de la simulación a los sistemas.
 * - Guardar (tarea f14-t2): con la orden «instantanea» manda una copia de la partida, y al empezar
 *   cada mes (el día 1 a las 00:00 en punto) manda otra para el guardado automático.
 */
import { cerrarMes } from './informe';
import { MODELO_AVISOS, nivelDe, paraLaPartida, type PreferenciasAvisos } from './avisos';
import type { Acontecimiento } from './acontecimientos';
import { crearAzar, type Azar } from './azar';
import { bancoDelPais, type BancoCentral } from './banco-central';
import {
  crearEfecto,
  revisarEfectos,
  sumarMeses,
  type DefinicionEfecto,
  type Efecto,
} from './efectos';
import { negociar, type AccionNegociacion } from './acreedores';
import { registrarImpuestos } from './medidas';
import type { Camara } from './parlamento';
import { ES_QUIEBRA, ayudar, hechoDe, responder, type Respuesta } from './respuestas';
import { tomarMedida, type FinDePartida, type MedidaQuiebra } from './quiebra';
import type { PresupuestoDecidido } from './hacienda';
import type { CambioPresupuesto } from './presupuesto';
import { avanzarPartida, type EstadoPais, type Partida } from './partida';
import {
  decidirBanco,
  politicaDe,
  type AccionBanco,
  type PoliticaMonetariaPropia,
} from './politica-monetaria';
import type { Banca } from './banca';
import { decidirAccion, type OrdenAccion } from './acciones';
import { firmasDe } from './firmas';
import { personajeDe } from './personajes';
import {
  celebrarCita,
  decidirReunion,
  reunidoCon,
  type AccionReunion,
  elDiaDeLaFirma,
} from './reuniones';
import { jugarConLaDeuda, type AccionDeuda } from './jugar-deuda';
import { decidirGobierno, type AccionGobierno } from './gobierno';
import type { Monedas } from './moneda';
import { decidirBanca, type AccionBanca } from './politica-bancaria';
import { decidirSalida, type AccionUnion, type Salidas } from './salida-union';
import type { MonedasPropias } from './uniones';
import { decidirMoneda, type AccionMoneda } from './politica-cambiaria';
import { recordarPrevision } from './prevision';
import {
  horaAbsoluta,
  horasQueTocan,
  msPorHora,
  VELOCIDADES,
  type Paso,
  type Velocidad,
} from './reloj';
import { horasHastaSiguiente, programar, type Suceso } from './sucesos';

/** Órdenes que la pantalla manda al motor. */
export type OrdenMotor =
  | {
      tipo: 'empezar';
      partida: Partida;
      /**
       * Solo para pruebas en desarrollo: milisegundos de cálculo inútil en cada paso diario, para
       * comprobar que la pantalla no se bloquea aunque el motor vaya cargado.
       */
      cargaPruebaMs?: number;
      /** Pausa automática ante sucesos importantes (tarea f13-t3); activada por defecto. */
      pausaAutomatica?: boolean;
      /** Qué se hace con cada tipo de aviso (tarea f30-t2); «lo importante», por defecto. */
      avisos?: PreferenciasAvisos;
    }
  | { tipo: 'velocidad'; velocidad: Velocidad }
  /** Añade un efecto (tarea f13-t1): lo usarán leyes, tecnologías, eventos y edificios. */
  | { tipo: 'efecto'; definicion: DefinicionEfecto }
  /** Programa un suceso en la agenda (tarea f13-t3). */
  | { tipo: 'programar'; suceso: Omit<Suceso, 'id'> }
  /** Cambia la pausa automática, o qué avisos paran, a mitad de partida. */
  | { tipo: 'ajustes'; pausaAutomatica: boolean; avisos?: PreferenciasAvisos }
  /** Pide una copia de la partida para guardarla (tarea f14-t2); `peticion` vuelve con ella. */
  | { tipo: 'instantanea'; peticion: number }
  /** Lo que decide el jugador ante un suceso (p. ej. una crisis de deuda, tarea f18-t3). */
  | { tipo: 'decidir'; clave: string; opcion: string }
  /** El presupuesto que aprueba el jugador (Fase 19): vale desde el mes siguiente. */
  | { tipo: 'presupuesto'; presupuesto: PresupuestoDecidido }
  /** Cambios del presupuesto de los ministerios (ajuste f19-a1): cada uno vale cuando le toca. */
  | { tipo: 'cambiosPresupuesto'; cambios: CambioPresupuesto[] }
  /** Llevar unos impuestos al Parlamento (tarea f24-t3): se vota al momento. */
  | { tipo: 'votarImpuestos'; cambios: CambioPresupuesto[] }
  /** Negociar con los acreedores (tarea f20-t3): se responde al momento. */
  | { tipo: 'negociar'; accion: AccionNegociacion }
  /** Tomar una medida contra la quiebra (tarea f31-t2), al momento. */
  | { tipo: 'quiebra'; medida: MedidaQuiebra }
  /** Lo que decide para jugar con la deuda (Fase 32), al momento. */
  | { tipo: 'deuda'; accion: AccionDeuda }
  /** Lo que decide sobre su banco central y los tipos de interés (tarea f26-t2). */
  | { tipo: 'bancoCentral'; accion: AccionBanco }
  /** Lo que decide sobre su moneda (tarea f27-t2), al momento. */
  | { tipo: 'moneda'; accion: AccionMoneda | AccionUnion }
  /** Lo que decide sobre los bancos del país (Fase 28), al momento. */
  | { tipo: 'banca'; accion: AccionBanca }
  /** Lo que decide sobre sus ministros y en el Consejo de Ministros (Fase 29), al momento. */
  | { tipo: 'gobierno'; accion: AccionGobierno }
  /** Lo que ordena a sus ministerios (Fase 33), al momento. */
  | { tipo: 'accion'; orden: OrdenAccion }
  /** Lo que decide en una reunión (Fase 34), al momento; al empezar una, se para el tiempo. */
  | { tipo: 'reunion'; accion: AccionReunion }
  /** Responder a una emergencia o a una protesta propias (tarea f23-t3), al momento. */
  | { tipo: 'responder'; hecho: string; respuesta: Respuesta }
  /** Mandar ayuda a la emergencia de otro país (tarea f23-t3), al momento. */
  | { tipo: 'ayudar'; pais: string; hecho: string; dinero: number; efectivos: number }
  | { tipo: 'terminar' };

/** El estado de la partida que necesita la pantalla. */
export interface EstadoMotor {
  tipo: 'estado';
  fecha: string;
  hora: number;
  /** Parte de la hora en curso que ya ha pasado (0 a 1), para mover el reloj sin saltos. */
  fraccion: number;
  velocidad: Velocidad;
  /** Efectos en curso o por empezar (tarea f13-t1). */
  efectos: Efecto[];
}

/** Ha llegado un suceso; `pausado` si el motor ha parado el tiempo por él (tarea f13-t3). */
export interface SucesoMotor {
  tipo: 'suceso';
  suceso: Suceso;
  pausado: boolean;
}

/**
 * Una copia de la partida (tarea f14-t2): la pedida con «instantanea» o la de cada mes, el día 1
 * a las 00:00, para el guardado automático.
 */
export interface PartidaMotor {
  tipo: 'partida';
  partida: Partida;
  motivo: 'peticion' | 'mes';
  peticion?: number;
}

/** Lo que acaba de pasar en el mundo (Fase 23), por orden. */
export interface NoticiasMotor {
  tipo: 'noticias';
  /** Los nuevos y los que han cambiado (con el mismo identificador). */
  hechos: Acontecimiento[];
  /** La tesorería, la popularidad y el Parlamento del jugador después de ellos. */
  propio: { tesoreria: number; popularidad: number; camara?: Camara };
}

/** Cómo queda el banco central del jugador después de decidir algo sobre él (tarea f26-t2). */
export interface BancoMotor {
  tipo: 'banco';
  politica: PoliticaMonetariaPropia;
  id: string;
  banco: BancoCentral;
  /** Las monedas, que también cambian con lo que se decide (Fase 27). */
  monedas?: Monedas;
  /** Quién ha dejado de compartir la suya y quién lo prepara (tarea f27-t3). */
  monedasPropias?: MonedasPropias;
  salidas?: Salidas;
  propio: Pick<EstadoPais, 'tesoreria' | 'popularidad' | 'economia' | 'mercado'>;
}

/** Cómo quedan los bancos del país del jugador después de decidir algo sobre ellos (Fase 28). */
export interface BancaMotor {
  tipo: 'banca';
  banca: Banca;
  propio: Pick<
    EstadoPais,
    'tesoreria' | 'popularidad' | 'economia' | 'prestamos' | 'bolsa' | 'cartera'
  >;
  /** El otro país al que afecta (al sacar dinero de él, prestárselo o invertir en su bolsa). */
  otro?: { pais: string } & Pick<EstadoPais, 'banca' | 'bolsa'>;
}

/**
 * Lo que cambia (o no) al decidir algo sobre el Gobierno. Están todos los campos del país: si se añade un sistema y no
 * se dice aquí, el programa no compila (en pausa, lo decidido no se vería hasta el mes siguiente).
 */
const CAMBIA_AL_DECIDIR = {
  popularidad: true,
  tesoreria: true,
  economia: true,
  presupuesto: true,
  mercado: true,
  demografia: true,
  migracion: true,
  familias: true,
  territorio: true,
  laboral: true,
  huelgas: true,
  pensiones: true,
  sanidad: true,
  educacion: true,
  infraestructuras: true,
  energia: true,
  telecom: true,
  vivienda: true,
  agua: true,
  recursos: true,
  ramas: true,
  empresas: true,
  inversores: true,
  comercio: true,
  imagen: true,
  diplomacia: true,
  secretos: true,
  orgs: false,
  fondos: true,
  grupos: true,
  opinion: true,
  defensaComun: true,
  bancoMundial: true,
  tiendas: true,
  alerta: true,
  deudaAjena: true,
  pedido: true,
  leyes: true,
  acciones: true,
  prevencion: true,
  camara: true,
  gabinete: true,
  reuniones: true,
  enCurso: true,
  // (Los bancos tienen su propio mensaje, y lo demás no se decide.)
  banca: false,
  ayudadoPor: false,
  prestamos: false,
  bolsa: false,
  cartera: false,
  postura: false,
  cierres: false,
  historial: false,
} as const satisfies Record<keyof EstadoPais, boolean>;
export const CAMPOS_AL_DECIDIR = (
  Object.keys(CAMBIA_AL_DECIDIR) as (keyof typeof CAMBIA_AL_DECIDIR)[]
).filter((campo) => CAMBIA_AL_DECIDIR[campo]);

/**
 * Lo que la pantalla copia del motor al empezar cada mes. También están todos los campos de la partida: si se añade uno
 * y no se dice aquí, el programa no compila (el precio del petróleo se quedaba en el de la primera vez).
 */
const LLEGA_CADA_MES = {
  paises: true,
  bancos: true,
  monedas: true,
  monedasPropias: true,
  salidas: true,
  politicaMonetaria: true,
  combustibles: true,
  minerales: true,
  mercado: true,
  rutas: true,
  ramas: true,
  contratos: true,
  aduanas: true,
  quejas: true,
  votaciones: true,
  // (Lo que van a responder los demás no se sabe hasta que lo hacen.)
  responden: false,
  tratados: true,
  rotos: true,
  negociaciones: true,
  propuestas: true,
  sinTrato: true,
  relaciones: true,
  embajadas: true,
  pactos: true,
  tension: true,
  reconocen: true,
  restablecidas: true,
  sanciones: true,
  organizaciones: true,
  consejo: true,
  eleccionesOrg: true,
  electos: true,
  propuestasOrg: true,
  votadas: true,
  castigos: true,
  misionesPaz: true,
  convenios: true,
  opep: true,
  ceden: true,
  favores: true,
  pedidas: false,
  // Su fecha es la del mes nuevo (el estado con la hora llega justo después).
  fecha: true,
  // Llegan en cuanto cambian, con su propio mensaje.
  hora: false,
  efectos: false,
  noticias: false,
  emergencias: false,
  epidemias: false,
  epidemiasPasadas: false,
  fin: false,
  // Los lleva la pantalla.
  avisos: false,
  informeVisto: false,
  // No cambian, o son cosas del motor que no se ven.
  formato: false,
  id: false,
  semilla: false,
  huso: false,
  jugador: false,
  opciones: false,
  agenda: false,
  previstos: false,
  contadorEpidemias: false,
  contadorHechos: false,
  decisiones: false,
  presupuestoDecidido: false,
  cambiosPresupuesto: false,
} as const satisfies Record<keyof Partida, boolean>;
/** Pone al día la partida de la pantalla con la copia del mes nuevo. */
export function ponerElMes(partida: Partida, copia: Partida): void {
  for (const campo of Object.keys(LLEGA_CADA_MES) as (keyof typeof LLEGA_CADA_MES)[]) {
    if (LLEGA_CADA_MES[campo]) Object.assign(partida, { [campo]: copia[campo] });
  }
}

/** Cómo queda el Gobierno del jugador después de decidir algo sobre él (Fase 29). */
export interface GobiernoMotor {
  tipo: 'gobierno';
  propio: Partial<EstadoPais>;
  /** Los contratos entre países, los aranceles, las denuncias y lo que se vota en las uniones aduaneras (Fase 57). */
  exterior?: Pick<
    Partida,
    | 'contratos'
    | 'rutas'
    | 'aduanas'
    | 'quejas'
    | 'votaciones'
    | 'tratados'
    | 'rotos'
    | 'negociaciones'
    | 'propuestas'
    | 'sinTrato'
    | 'relaciones'
    | 'sanciones'
    | 'embajadas'
    | 'pactos'
    | 'tension'
    | 'reconocen'
    | 'restablecidas'
    | 'organizaciones'
    | 'consejo'
    | 'eleccionesOrg'
    | 'electos'
    | 'propuestasOrg'
    | 'votadas'
    | 'castigos'
    | 'misionesPaz'
    | 'convenios'
    | 'opep'
    | 'ceden'
    | 'favores'
  >;
  /** El otro país al que afecta (al comprar o vender su deuda, o al presionarlo). */
  otro?: { pais: string; estado: Pick<EstadoPais, 'popularidad' | 'presupuesto' | 'mercado'> };
}

/** Una semana de epidemias (Fase 40): cómo van en el mundo y cómo está el país del jugador. */
export interface EpidemiasMotor {
  tipo: 'epidemias';
  epidemias: Partida['epidemias'];
  pasadas: Partida['epidemiasPasadas'];
  propio: Pick<EstadoPais, 'alerta' | 'popularidad'>;
}

/** Lo que se va a votar en las organizaciones y lo que hay en vigor, el día que cambia (Fase 61). */
export interface OrganizacionesMotor {
  tipo: 'organizaciones';
  mundo: Pick<Partida, (typeof DE_LAS_ORGANIZACIONES)[number]>;
}
const DE_LAS_ORGANIZACIONES = [
  ...(['organizaciones', 'consejo', 'eleccionesOrg', 'electos'] as const),
  ...(['propuestasOrg', 'votadas', 'castigos', 'misionesPaz'] as const),
  ...(['convenios', 'opep', 'ceden', 'favores'] as const),
] as const;

/** La partida ha acabado (tarea f31-t2): el tiempo ya no avanza. */
export interface FinMotor {
  tipo: 'fin';
  fin: FinDePartida;
}

/** Lo que el motor cuenta a la pantalla. */
export type MensajeMotor =
  | EstadoMotor
  | SucesoMotor
  | PartidaMotor
  | NoticiasMotor
  | BancoMotor
  | BancaMotor
  | GobiernoMotor
  | EpidemiasMotor
  | OrganizacionesMotor
  | FinMotor;

/** Horas que faltan para que empiece el mes siguiente (el día 1 a las 00:00). */
export function horasHastaElMesSiguiente(partida: Pick<Partida, 'fecha' | 'hora'>): number {
  const siguiente = sumarMeses(`${partida.fecha.slice(0, 7)}-01`, 1);
  return horaAbsoluta({ fecha: siguiente, hora: 0 }) - horaAbsoluta(partida);
}

/**
 * Un sistema de la simulación: recibe los pasos de cada avance y el azar de la partida (tarea
 * f12-t2), y cambia la partida.
 */
export type Sistema = (pasos: readonly Paso[], partida: Partida, azar: Azar) => void;

export interface Motor {
  readonly partida: Partida | null;
  readonly velocidad: Velocidad;
  atender(orden: OrdenMotor): MensajeMotor[];
  avanzar(ms: number): MensajeMotor[];
}

export interface OpcionesMotor {
  /** Sistemas que atienden los pasos (llegan con las próximas fases). */
  sistemas?: Sistema[];
  /** Reloj para la carga de prueba (por defecto, Date.now). */
  ahora?: () => number;
}

/** Tope de la carga de prueba por paso diario (milisegundos). */
export const CARGA_PRUEBA_MAXIMA = 500;

export function crearMotor(opciones: OpcionesMotor = {}): Motor {
  const ahora = opciones.ahora ?? (() => Date.now());
  let partida: Partida | null = null;
  let velocidad: Velocidad = 0;
  let fraccion = 0;
  let cargaPruebaMs = 0;
  let pausaAutomatica = true;
  let avisos: PreferenciasAvisos = MODELO_AVISOS.importante;
  let contadorSucesos = 0;
  /**
   * Azar de la partida (tarea f12-t2): se siembra con la semilla de la partida, distinta en cada
   * una. Al cargar una partida guardada (Fase 14) se sembrará con una semilla nueva.
   */
  let azar: Azar | null = null;

  /** Para dar a cada efecto un identificador propio. */
  let contadorEfectos = 0;

  const estado = (): EstadoMotor[] =>
    partida
      ? [
          {
            tipo: 'estado',
            fecha: partida.fecha,
            hora: partida.hora,
            fraccion,
            velocidad,
            efectos: partida.efectos,
          },
        ]
      : [];

  /** Lo que ha pasado desde la última vez, para la pantalla. */
  const noticias = (): NoticiasMotor[] => {
    if (!partida?.noticias?.length) return [];
    // (Cada uno, una vez: como ha quedado.)
    const hechos = structuredClone([
      ...new Map(partida.noticias.map((hecho) => [hecho.id, hecho])).values(),
    ]);
    delete partida.noticias;
    const { tesoreria, popularidad, camara } = partida.paises[partida.jugador.paisId]!;
    const propio = { tesoreria, popularidad, ...(camara ? { camara: { ...camara } } : {}) };
    return [{ tipo: 'noticias', hechos, propio }];
  };

  /** El banco central del jugador, para la pantalla. */
  const banco = (): BancoMotor[] => {
    if (!partida?.bancos) return [];
    const id = bancoDelPais(partida.jugador.paisId, partida);
    const { tesoreria, popularidad, economia, mercado } = partida.paises[partida.jugador.paisId]!;
    return structuredClone([
      {
        tipo: 'banco' as const,
        politica: politicaDe(partida),
        id,
        banco: partida.bancos[id]!,
        monedas: partida.monedas,
        monedasPropias: partida.monedasPropias,
        salidas: partida.salidas,
        propio: { tesoreria, popularidad, economia, mercado },
      },
    ]);
  };

  /** Las epidemias, si ha pasado una semana desde la última vez que se contaron. */
  let semanaContada = '';
  const epidemias = (): EpidemiasMotor[] => {
    if (!partida) return [];
    const semana = (partida.epidemias ?? []).map((e) => `${e.id}:${e.semanas}`).join();
    if (semana === semanaContada) return [];
    semanaContada = semana;
    const { alerta, popularidad } = partida.paises[partida.jugador.paisId]!;
    return structuredClone([
      {
        tipo: 'epidemias' as const,
        epidemias: partida.epidemias,
        pasadas: partida.epidemiasPasadas,
        propio: { alerta, popularidad },
      },
    ]);
  };

  /** Las organizaciones, si se ha propuesto o votado algo desde la última vez que se contaron. */
  let votacionesContadas = '';
  const organizaciones = (): OrganizacionesMotor[] => {
    if (!partida) return [];
    const ids = [
      ...[...(partida.propuestasOrg ?? []), ...(partida.eleccionesOrg ?? [])].map((p) => p.id),
      JSON.stringify(partida.organizaciones),
    ].join();
    if (ids === votacionesContadas) return [];
    votacionesContadas = ids;
    const mundo = Object.fromEntries(DE_LAS_ORGANIZACIONES.map((c) => [c, partida![c]]));
    return structuredClone([{ tipo: 'organizaciones' as const, mundo }]);
  };

  /** Los bancos del país del jugador, para la pantalla. */
  const banca = (otro?: string): BancaMotor[] => {
    const propio = partida?.paises[partida.jugador.paisId];
    if (!propio?.banca) return [];
    const { tesoreria, popularidad, economia, prestamos, bolsa, cartera } = propio;
    const { banca: suya, bolsa: suBolsa } = partida!.paises[otro ?? ''] ?? {};
    return structuredClone([
      {
        tipo: 'banca' as const,
        banca: propio.banca,
        propio: { tesoreria, popularidad, economia, prestamos, bolsa, cartera },
        ...(otro ? { otro: { pais: otro, banca: suya, bolsa: suBolsa } } : {}),
      },
    ]);
  };

  /** El Gobierno del jugador, para la pantalla. */
  const gobierno = (otro?: string): GobiernoMotor[] => {
    const propio = partida?.paises[partida.jugador.paisId];
    if (!propio?.gabinete) return [];
    const suyo = otro ? partida!.paises[otro] : undefined;
    return structuredClone([
      {
        tipo: 'gobierno' as const,
        propio: Object.fromEntries(
          CAMPOS_AL_DECIDIR.map((campo) => [campo, propio[campo]]),
        ) as Partial<EstadoPais>,
        exterior: {
          contratos: partida!.contratos,
          rutas: partida!.rutas,
          aduanas: partida!.aduanas,
          quejas: partida!.quejas,
          votaciones: partida!.votaciones,
          tratados: partida!.tratados,
          rotos: partida!.rotos,
          negociaciones: partida!.negociaciones,
          propuestas: partida!.propuestas,
          sinTrato: partida!.sinTrato,
          relaciones: partida!.relaciones,
          embajadas: partida!.embajadas,
          pactos: partida!.pactos,
          tension: partida!.tension,
          reconocen: partida!.reconocen,
          restablecidas: partida!.restablecidas,
          sanciones: partida!.sanciones,
          organizaciones: partida!.organizaciones,
          consejo: partida!.consejo,
          eleccionesOrg: partida!.eleccionesOrg,
          electos: partida!.electos,
          propuestasOrg: partida!.propuestasOrg,
          votadas: partida!.votadas,
          castigos: partida!.castigos,
          misionesPaz: partida!.misionesPaz,
          convenios: partida!.convenios,
          opep: partida!.opep,
          ceden: partida!.ceden,
          favores: partida!.favores,
        },
        ...(suyo
          ? {
              otro: {
                pais: otro!,
                estado: {
                  popularidad: suyo.popularidad,
                  presupuesto: suyo.presupuesto,
                  mercado: suyo.mercado,
                },
              },
            }
          : {}),
      },
    ]);
  };

  /** Avanza la partida unas horas y atiende los pasos de la simulación. */
  const avanzarTramo = (horas: number): void => {
    if (!partida || horas <= 0) return;
    const { partida: nueva, pasos } = avanzarPartida(partida, horas);
    partida = nueva;
    // Cada día, los efectos que han terminado se quitan (tarea f13-t1).
    for (const paso of pasos) {
      if (paso.ritmo !== 'diario') continue;
      const { quedan } = revisarEfectos(partida.efectos, paso.fecha);
      if (quedan.length !== partida.efectos.length) partida = { ...partida, efectos: quedan };
    }
    for (const sistema of opciones.sistemas ?? []) sistema(pasos, partida, azar!);
    if (cargaPruebaMs > 0) {
      for (const paso of pasos) if (paso.ritmo === 'diario') ocupar(cargaPruebaMs);
    }
  };

  /** Cálculo inútil que ocupa el hilo (solo con la carga de prueba). */
  const ocupar = (ms: number): void => {
    const fin = ahora() + ms;
    while (ahora() < fin) {
      // Nada: solo pasa el tiempo.
    }
  };

  return {
    get partida() {
      return partida;
    },
    get velocidad() {
      return velocidad;
    },
    atender(orden) {
      if (orden.tipo === 'empezar') {
        partida = orden.partida;
        // (Con qué comparar el primer informe del mes: tarea f30-t3.)
        if (!partida.paises[partida.jugador.paisId]?.cierres) cerrarMes(partida, partida.fecha);
        azar = crearAzar(orden.partida.semilla);
        velocidad = 0;
        fraccion = 0;
        cargaPruebaMs = Math.min(CARGA_PRUEBA_MAXIMA, Math.max(0, orden.cargaPruebaMs ?? 0));
        pausaAutomatica = orden.pausaAutomatica ?? true;
        avisos = orden.avisos ?? MODELO_AVISOS.importante;
        return estado();
      }
      if (orden.tipo === 'ajustes') {
        pausaAutomatica = orden.pausaAutomatica;
        avisos = orden.avisos ?? avisos;
        return [];
      }
      if (orden.tipo === 'instantanea') {
        if (!partida) return [];
        return [
          {
            tipo: 'partida',
            partida: structuredClone(partida),
            motivo: 'peticion',
            peticion: orden.peticion,
          },
        ];
      }
      if (orden.tipo === 'decidir') {
        if (!partida) return [];
        // Los sistemas la leen en el siguiente paso (y la quitan al usarla).
        partida = {
          ...partida,
          decisiones: { ...partida.decisiones, [orden.clave]: orden.opcion },
        };
        return [];
      }
      if (orden.tipo === 'presupuesto') {
        if (!partida) return [];
        // Lo aplica Hacienda en el paso del mes siguiente (src/sim/hacienda.ts).
        partida = { ...partida, presupuestoDecidido: structuredClone(orden.presupuesto) };
        return [];
      }
      if (orden.tipo === 'cambiosPresupuesto') {
        if (!partida) return [];
        // Los programa Hacienda en el paso del mes siguiente, cada uno con su día.
        partida = {
          ...partida,
          cambiosPresupuesto: [
            ...(partida.cambiosPresupuesto ?? []),
            ...structuredClone(orden.cambios),
          ],
        };
        return [];
      }
      if (orden.tipo === 'votarImpuestos') {
        if (!partida || !azar) return [];
        const que = registrarImpuestos(partida, structuredClone(orden.cambios), azar);
        if (que?.hecho?.votacion?.aprobada) recordarPrevision(partida);
        return [...(que?.tramite ? gobierno() : []), ...noticias()];
      }
      if (orden.tipo === 'negociar') {
        if (!partida) return [];
        const pais = partida.paises[partida.jugador.paisId];
        if (pais?.mercado && pais.presupuesto) {
          negociar(pais.mercado, pais.presupuesto, structuredClone(orden.accion), partida.fecha);
        }
        return [];
      }
      if (orden.tipo === 'quiebra') {
        if (!partida || !azar || partida.fin) return [];
        if (!tomarMedida(partida, partida.jugador.paisId, orden.medida, azar)) return [];
        return [...gobierno(), ...(orden.medida === 'imprimir' ? banco() : []), ...noticias()];
      }
      if (orden.tipo === 'deuda') {
        if (!partida || !azar || partida.fin) return [];
        const { accion } = orden;
        if (!jugarConLaDeuda(partida, partida.jugador.paisId, accion, azar)) return [];
        return [...gobierno('pais' in accion ? accion.pais : undefined), ...noticias()];
      }
      if (orden.tipo === 'accion') {
        if (!partida || partida.fin || !decidirAccion(partida, orden.orden)) return [];
        return [...gobierno(), ...noticias()];
      }
      if (orden.tipo === 'reunion') {
        if (!partida || !azar || partida.fin) return [];
        const antes = reunidoCon(partida);
        if (!decidirReunion(partida, structuredClone(orden.accion), azar)) return [];
        const con = reunidoCon(partida) ?? antes;
        // (Si empieza ahora, el tiempo se para; si es para otro día, no.)
        if (!antes && reunidoCon(partida)) {
          velocidad = 0;
          fraccion = 0;
        }
        return [
          ...gobierno(con?.clase === 'lider' ? con.pais : undefined),
          ...noticias(),
          ...estado(),
        ];
      }
      if (orden.tipo === 'bancoCentral') {
        if (!partida || !azar || !decidirBanco(partida, orden.accion, azar)) return [];
        return [...banco(), ...noticias()];
      }
      if (orden.tipo === 'moneda') {
        if (!partida) return [];
        const { paisId } = partida.jugador;
        const { accion } = orden;
        const hecho =
          accion.tipo === 'salir' || accion.tipo === 'quedarse'
            ? decidirSalida(partida, paisId, accion)
            : decidirMoneda(partida, paisId, accion);
        if (!hecho) return [];
        return [...banco(), ...noticias()];
      }
      if (orden.tipo === 'banca') {
        if (!partida || !decidirBanca(partida, partida.jugador.paisId, orden.accion)) return [];
        return [...banca('pais' in orden.accion ? orden.accion.pais : undefined), ...noticias()];
      }
      if (orden.tipo === 'gobierno') {
        if (!partida || !azar || !decidirGobierno(partida, structuredClone(orden.accion), azar)) {
          return [];
        }
        // (La solución de un asesor puede tocar también los bancos.)
        const conBancos = orden.accion.tipo === 'aplicarAviso';
        return [...gobierno(), ...(conBancos ? banca() : []), ...noticias()];
      }
      if (orden.tipo === 'responder') {
        if (!partida || !azar) return [];
        const { paisId } = partida.jugador;
        responder(partida, paisId, orden.hecho, orden.respuesta, azar);
        // (Una crisis de divisas cambia también la moneda y los tipos; la de un banco, los bancos.)
        const tipo = hechoDe(partida, paisId, orden.hecho)?.tipo;
        return [
          ...(tipo === 'crisisMoneda' ? banco() : []),
          ...(tipo === 'crisisBancaria' || tipo === 'desplomeBolsa' ? banca() : []),
          // (Una medida contra la quiebra cambia el presupuesto, la deuda y quizá el dinero creado.)
          ...(tipo && (ES_QUIEBRA.has(tipo) || tipo === 'presionAcreedor')
            ? [...gobierno(), ...banco()]
            : []),
          // (Acoger a refugiados cambia la población y las cuentas.)
          ...(tipo === 'llegadaRefugiados' ? gobierno() : []),
          ...noticias(),
        ];
      }
      if (orden.tipo === 'ayudar') {
        if (!partida) return [];
        const { pais, hecho, dinero, efectivos } = orden;
        ayudar(partida, partida.jugador.paisId, { pais, hecho, dinero, efectivos });
        return noticias();
      }
      if (orden.tipo === 'programar') {
        if (!partida) return [];
        const suceso: Suceso = { ...orden.suceso, id: `s${++contadorSucesos}` };
        // Uno que ya ha pasado no se programa.
        if (horaAbsoluta(suceso) <= horaAbsoluta(partida)) return [];
        partida = { ...partida, agenda: programar(partida.agenda, suceso) };
        return [];
      }
      if (orden.tipo === 'velocidad') {
        if (!VELOCIDADES.includes(orden.velocidad)) return [];
        // (Una partida acabada ya no avanza.)
        velocidad = partida?.fin ? 0 : orden.velocidad;
        // (Al volver a pasar el tiempo, la reunión que hubiera en marcha se acaba.)
        if (velocidad > 0 && partida && azar) {
          if (decidirReunion(partida, { tipo: 'terminar' }, azar)) {
            return [...gobierno(), ...estado()];
          }
        }
        return estado();
      }
      if (orden.tipo === 'efecto') {
        if (!partida) return [];
        const efecto = crearEfecto(orden.definicion, partida.fecha, `e${++contadorEfectos}`);
        partida = { ...partida, efectos: [...partida.efectos, efecto] };
        return estado();
      }
      partida = null;
      azar = null;
      velocidad = 0;
      return [];
    },
    avanzar(ms) {
      if (!partida || velocidad === 0) return [];
      const porHora = msPorHora(velocidad);
      const { horas, restoMs } = horasQueTocan(velocidad, ms, fraccion * porHora);
      fraccion = restoMs / porHora;
      if (horas === 0) return [];
      const mensajes: MensajeMotor[] = [];
      let quedan = horas;
      while (quedan > 0 && partida) {
        // Hasta el siguiente suceso, si llega antes de acabar estas horas (tarea f13-t3), o hasta
        // que empiece el mes, para guardarlo justo a las 00:00 del día 1 (tarea f14-t2).
        const hastaSuceso = horasHastaSiguiente(partida.agenda, horaAbsoluta(partida));
        const hastaMes = horasHastaElMesSiguiente(partida);
        let tramo = hastaSuceso !== null && hastaSuceso <= quedan ? hastaSuceso : quedan;
        if (hastaMes <= tramo) tramo = hastaMes;
        avanzarTramo(tramo);
        quedan -= tramo;
        const nuevas = noticias();
        // (Si cambia la moneda del jugador, la pantalla la necesita para contarlo.)
        const cambiaLaMoneda = nuevas.some(({ hechos }) =>
          hechos.some((h) => h.moneda && h.pais === partida!.jugador.paisId),
        );
        // (Y su Gobierno, si pasa algo en él: una votación, una filtración, una dimisión…)
        const cambiaElGobierno = nuevas.some(({ hechos }) =>
          hechos.some(
            (h) =>
              (h.ley || h.ministros || h.accion || h.votacion) &&
              h.pais === partida!.jugador.paisId,
          ),
        );
        mensajes.push(
          ...(cambiaLaMoneda ? banco() : []),
          ...epidemias(),
          ...organizaciones(),
          ...(cambiaElGobierno ? gobierno() : []),
          ...nuevas,
        );
        // (Lo que se espera de unos impuestos nuevos, para compararlo después.)
        if (
          nuevas.some(({ hechos }) =>
            hechos.some(
              ({ votacion: v, pais }) =>
                v?.aprobada && v.cambios.length > 0 && pais === partida!.jugador.paisId,
            ),
          )
        ) {
          recordarPrevision(partida);
        }
        // Una votación propia que llega en su fecha para el tiempo, como los sucesos importantes.
        const vota = nuevas.some(({ hechos }) =>
          hechos.some((h) => h.votacion && h.pais === partida!.jugador.paisId),
        );
        // (Si el jugador no ha pedido otra cosa: tarea f30-t2.)
        if (nivelDe(avisos, 'parlamento', true) === 'para' && vota && pausaAutomatica) {
          velocidad = 0;
          fraccion = 0;
          quedan = 0;
        }
        if (partida.fin) {
          // Ha caído el Gobierno: el tiempo se para para siempre (tarea f31-t2).
          velocidad = 0;
          fraccion = 0;
          mensajes.push(
            { tipo: 'partida', partida: structuredClone(partida), motivo: 'mes' },
            ...estado(),
            { tipo: 'fin', fin: { ...partida.fin } },
          );
          break;
        }
        if (tramo === hastaMes) {
          mensajes.push({ tipo: 'partida', partida: structuredClone(partida), motivo: 'mes' });
        }
        if (tramo === hastaSuceso) {
          const [suceso, ...resto] = partida.agenda;
          partida = { ...partida, agenda: resto };
          // El día de una cita: la partida se para y empieza la reunión (tarea f34-a1).
          if (suceso!.cita) {
            const personaje = celebrarCita(partida, suceso!.cita, azar!);
            if (!personaje) continue;
            velocidad = 0;
            fraccion = 0;
            quedan = 0;
            mensajes.push(
              ...gobierno(personaje.clase === 'lider' ? personaje.pais : undefined),
              ...estado(),
              { tipo: 'suceso', suceso: suceso!, pausado: true },
            );
            continue;
          }
          // El de una firma no para: lo que ha pasado llega después, en su aviso (tarea f34-a3).
          if (suceso!.firma) {
            const con = firmasDe(partida).find(({ id }) => id === suceso!.firma)?.con;
            elDiaDeLaFirma(partida, suceso!.firma, azar!);
            const pais = con && personajeDe(partida, con)?.pais;
            mensajes.push(...gobierno(pais), ...noticias(), ...estado());
            continue;
          }
          // Los que piden una decisión del jugador paran siempre (tarea f18-t3).
          // De los demás, los que haya elegido el jugador (tarea f30-t2).
          const pausado =
            Boolean(suceso!.decision) ||
            (pausaAutomatica && paraLaPartida(suceso!, avisos, partida.jugador.paisId));
          if (pausado) {
            // Se para justo a la hora del suceso: lo que sobra de este avance no cuenta.
            velocidad = 0;
            fraccion = 0;
            quedan = 0;
          }
          mensajes.push(...estado(), { tipo: 'suceso', suceso: suceso!, pausado });
        }
      }
      if (!mensajes.some((m) => m.tipo === 'fin') && mensajes.at(-1)?.tipo !== 'estado') {
        mensajes.push(...estado());
      }
      return mensajes;
    },
  };
}
