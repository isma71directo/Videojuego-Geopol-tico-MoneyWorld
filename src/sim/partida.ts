/**
 * Partida nueva (tarea f10-t1): el estado con el que empieza una partida el 1 de enero de 2010.
 * Motor puro, sin interfaz. Guarda lo que se elige en la pantalla «Nueva partida» y la tesorería
 * y la popularidad iniciales (provisionales, tarea f10-t2) de cada país jugable; el resto del
 * estado (sección 8 del GDD) se irá añadiendo en cada fase; se guarda desde la Fase 14, con
 * migraciones (src/sim/guardado.ts) cada vez que cambia el formato.
 */
import type { FinDePartida } from './quiebra';
import type { AvisoGuardado } from './avisos';
import type { CierreMes } from './informe';
import { ponerBancos, type Bancos } from './banco-central';
import type { PrestamoAPais } from './politica-bancaria';
import { ponerBanca, type Banca } from './banca';
import { ponerBolsas, type Bolsa } from './bolsa';
import type { Cartera } from './inversion';
import { ponerMonedas, type Monedas } from './moneda';
import type { PoliticaMonetariaPropia } from './politica-monetaria';
import type { Salidas } from './salida-union';
import type { MonedasPropias } from './uniones';
import type { Efecto } from './efectos';
import { economiaInicial, nivelDe, type EconomiaPais } from './economia';
import {
  habitantesDe,
  presupuestoInicial,
  type CambioPresupuesto,
  type PresupuestoPais,
} from './presupuesto';
import { mercadoInicial, type MercadoDeuda } from './deuda';
import { ponerAsesores } from './asesores';
import type { DemografiaPais } from '../datos/paises';
import type { Demografia } from './demografia';
import type { Familias } from './familias';
import { ponerLaboral, type Laboral } from './laboral';
import type { Huelgas } from './huelgas';
import type { Migracion } from './migracion';
import { ponerPensiones, type Pensiones } from './pensiones';
import { estrenarMigracion, estrenarPoblacion } from './poblacion';
import { ponerRegiones, type Territorio } from './regiones';
import { ponerEducacion, type Educacion } from './educacion';
import { ponerConexion } from './transporte';
import { ponerResiduos } from './residuos';
import { ponerTelecom, type Telecom } from './telecom';
import { ponerVivienda, type Vivienda } from './vivienda';
import { ponerAgua, type Agua } from './agua';
import { ponerMinerales, type MercadoDeMinerales } from './mercado-recursos';
import { ponerEmpresas, type Empresas } from './empresas';
import { ponerComercio, type ComercioPais } from './comercio';
import type { Aduana } from './aranceles';
import type { Contrato } from './contratos';
import { ponerMercado, type MercadoMundial } from './mercado-mundial';
import { ponerRutas, type Rutas } from './rutas';
import { ponerDiplomacia } from './decidir-diplomacia';
import type { Embajadas } from './embajadas';
import type { Pacto } from './pactos-paises';
import type { Tension } from './tension';
import type { ConElBancoMundial } from './banco-mundial';
import type { DefensaComun } from './defensa-comun';
import { ponerFondos, type FondosUe } from './fondos-union';
import { ponerGrupos, type GruposPais } from './grupos';
import { ponerOpinion, type OpinionPais } from './opinion';
import { misionDe2010 } from './mision-2010';
import { ponerImagen, type ImagenPais } from './imagen';
import { ponerPlazos } from './limite-gasto';
import { ponerAduanas } from './aduanas';
import { ponerTiendas, type Tiendas } from './tiendas';
import type { EleccionOrg } from './elecciones-organizaciones';
import type { EstadoOrg, Org } from './organizaciones';
import type { Convenio, MisionPaz, Votada } from './decidir-propuestas';
import type { Castigo, PropuestaOrg } from './votos-organizaciones';
import { ponerSecretos, type Secretos } from './secretos';
import type { DiplomaciaPais } from './viajes';
import { libertadesDe } from './relaciones';
import type { Queja, Respuesta, Votacion } from './decidir-aranceles';
import type { Sancion, Tratado, TratadoRoto } from './libre-comercio';
import type { Propuesta } from './decidir-tratados';
import type { Recuerdo } from './recuerdos';
import type { Negociacion } from './negociar-tratados';
import { ponerInversores, type Inversores } from './inversores';
import { ponerRamas, type MundoRamas, type Ramas } from './ramas';
import { ponerRecursos, type Recursos } from './recursos';
import { ponerCombustibles, type MercadoDelMundo } from './combustibles';
import { ponerEnergia, type Energia } from './energia';
import { ponerInfraestructuras, type Infraestructuras } from './infraestructuras';
import { ponerSanidad, type Sanidad } from './sanidad';
import type { AlertaSanitaria } from './alerta-sanitaria';
import type { Epidemia, EpidemiaPasada } from './epidemias';
import type { DeudaAjena, PeticionHecha } from './deuda-ajena';
import { ponerTenedores } from './quien-presta';
import { ponerGabinetes, type Gabinete } from './ministros';
import { ponerReuniones, type Reuniones } from './reuniones';
import { camaraInicial, type Camara } from './parlamento';
import type { Accion } from './acciones-datos';
import type { Acontecimiento, EnCurso, Previsto, TipoAcontecimiento } from './acontecimientos';
import { estrenarEfectos } from './efectos-impuestos';
import { estrenarServicios } from './servicios';
import type { LeyEnMarcha, Postura } from './decisiones-ia';
import type { PresupuestoDecidido } from './hacienda';
import type { Suceso } from './sucesos';
import { avanzarHoras, HUSO_UTC, type Huso, type Paso } from './reloj';
import {
  valoresIniciales,
  type DatosParaInicio,
  type GobiernoParaInicio,
  type ValoresIniciales,
} from './valores-iniciales';

/**
 * Versión del formato del estado de la partida. Cada vez que cambia, src/sim/guardado.ts lleva la
 * migración desde la anterior (regla 9 de CLAUDE.md):
 *  - 1: v0.11.0 a v0.13.x (sin efectos ni agenda).
 *  - 2: v0.14.0 y v0.15.x: efectos (f13-t1), agenda de sucesos (f13-t3) e identificador (f14-t1).
 *  - 3: v0.16.0: la economía de cada país (f15-t2).
 *  - 4: v0.16.1: los desequilibrios de 2010 en la economía (ajuste f15-a1).
 *  - 5: v0.17.0: el paro y la inflación en la economía (Fase 16).
 *  - 6: v0.18.0: el presupuesto de cada país (Fase 17).
 *  - 7: v0.19.0: el mercado de la deuda de cada país (Fase 18).
 *  - 8: v0.20.x: el presupuesto en dinero y fijo hasta que se decida (Fase 19).
 *  - 9: v0.21.x: la deuda por emisiones y el Tesoro (Fase 20).
 *  - 10: v0.22.0: los impuestos de cada país (Fase 21).
 *  - 11: v0.23.0: la calidad de los servicios de cada ministerio (Fase 22).
 *  - 12: v0.24.0: sucesos y decisiones, sin gestión fija (Fase 23).
 *  - 13: v0.25.0: las tasas de cada ministerio (Fase 24).
 *  - 14: v0.26.x: lo que los impuestos hacen a los precios, la desigualdad y las empresas (Fase 25).
 *  - 15: v0.27.0: los bancos centrales y los tipos de interés (Fase 26).
 *  - 16: v0.28.0: las monedas, las reservas y el comercio con ellas (Fase 27).
 *  - 17: v0.29.0 en adelante: los bancos, la vivienda y la bolsa (Fase 28).
 */
export const FORMATO_PARTIDA = 17;

export const FECHA_INICIO = '2010-01-01';
/** La partida empieza a medianoche (hora local de la capital del jugador, tarea f11-t1). */
export const HORA_INICIO = 0;

/** Dificultades del GDD (sección 13): sus efectos llegan en la Fase 111. */
export const DIFICULTADES = ['facil', 'normal', 'realista'] as const;
export type Dificultad = (typeof DIFICULTADES)[number];

export interface OpcionesPartida {
  paisId: string;
  dificultad: Dificultad;
  /** Eventos históricos opcionales (GDD, sección 3): activados por defecto. */
  eventosHistoricos: boolean;
  /** Si la partida acaba cuando la quiebra hace caer al Gobierno; sin decirlo, sí. */
  finPorQuiebra?: boolean;
  /**
   * Semilla del azar de esta partida: distinta en cada una y sin elegir (ajuste f11-a5, decisión
   * del jugador); se anota solo para poder reproducir un fallo.
   */
  semilla: number;
}

export interface Partida {
  formato: number;
  /**
   * Identifica la partida en sus guardados (el guardado de cada año es de una partida). No cambia
   * al cargarla, aunque el azar se vuelva a sembrar (tarea f14-t1).
   */
  id: string;
  semilla: number;
  /** Fecha de la partida (AAAA-MM-DD), en la hora local de la capital del jugador. */
  fecha: string;
  /** Hora en punto (0 a 23), local de la capital del jugador (el reloj corre por horas). */
  hora: number;
  /** Huso horario de la capital del jugador el 1 de enero de 2010 (tarea f11-t2). */
  huso: Huso;
  jugador: { paisId: string; rol: 'gobierno' };
  opciones: {
    dificultad: Dificultad;
    eventosHistoricos: boolean;
    /** Si la quiebra puede acabar con la partida (tarea f31-t2); sin decirlo, sí. */
    finPorQuiebra?: boolean;
  };
  /** Si la partida ha acabado, por qué. */
  fin?: FinDePartida;
  /** Estado de cada país jugable (por ahora, sus valores iniciales provisionales). */
  paises: Record<string, EstadoPais>;
  /** Los bancos centrales, por país o por unión monetaria (Fase 26); se ponen al empezar o cargar. */
  bancos?: Bancos;
  /** Las monedas, por el banco que las emite (Fase 27); se ponen al empezar o al cargar. */
  monedas?: Monedas;
  /** Los países que han dejado de compartir su moneda, y los que lo están preparando (f27-t3). */
  monedasPropias?: MonedasPropias;
  salidas?: Salidas;
  /** Lo que el jugador tiene decidido sobre los tipos de interés (tarea f26-t2). */
  politicaMonetaria?: PoliticaMonetariaPropia;
  /** Efectos en curso o por empezar (tarea f13-t1): cambian los datos de los países. */
  efectos: Efecto[];
  /** Sucesos programados, por orden (tarea f13-t3). */
  agenda: Suceso[];
  /** Lo que pasará este mes en el mundo, por orden (Fase 23). */
  previstos?: Previsto[];
  /** Lo que acaba de pasar y aún no se ha contado a la pantalla. */
  noticias?: Acontecimiento[];
  /** Los avisos que se han contado, para leerlos después (tarea f30-t2); los guarda la pantalla. */
  avisos?: AvisoGuardado[];
  /** El último informe del mes que se ha abierto («2010-03»); también lo lleva la pantalla. */
  informeVisto?: string;
  /** Lo que aún se puede atender, con su plazo. */
  emergencias?: { pais: string; hecho: string; limite: string }[];
  /** El mercado del petróleo y del gas (Fase 47). */
  combustibles?: MercadoDelMundo;
  /** El precio de cada mineral en el mundo (Fase 51). */
  minerales?: MercadoDeMinerales;
  /** Lo que hacen todos los países en cada sector, lo que falta y lo que cuesta (Fase 52). */
  ramas?: MundoRamas;
  /** El precio en el mundo de cada producto que hace un sector, y las cosechas que lo cambian. */
  mercado?: MercadoMundial;
  /** Los canales y estrechos por los que van los barcos: su peligro, los cortes y los peajes. */
  rutas?: Rutas;
  /** Los contratos para vender un producto entre dos países (Fase 57). */
  contratos?: Contrato[];
  /** La política comercial de cada país o unión aduanera que ha cambiado algo (Fase 57). */
  aduanas?: Record<string, Aduana>;
  /** Las denuncias ante la Organización Mundial del Comercio, lo que se vota en cada unión y lo que van a responder los demás. */
  quejas?: Queja[];
  votaciones?: Votacion[];
  responden?: Respuesta[];
  /** Los tratados de libre comercio nuevos, los rotos, los que se negocian y las sanciones. */
  tratados?: Tratado[];
  rotos?: TratadoRoto[];
  negociaciones?: Negociacion[];
  /** Lo que se vota en una unión sobre tratados y sanciones. */
  propuestas?: Propuesta[];
  /** Con quién no se puede volver a negociar un tratado, y hasta cuándo. */
  sinTrato?: Record<string, string>;
  sanciones?: Sancion[];
  /** Lo que recuerdan entre sí los demás países, por pares («FRA ITA»); lo del jugador, en sus reuniones (Fase 58). */
  relaciones?: Record<string, Recuerdo[]>;
  /** Las embajadas que han cambiado desde 2010 («ESP>FRA»): src/sim/embajadas.ts (Fase 59). */
  embajadas?: Embajadas;
  /** Los pactos entre países que hay en vigor: src/sim/pactos-paises.ts (Fase 59). */
  pactos?: Pacto[];
  /** Quién presiona a quién («FRA>IRN»), qué Estados en disputa reconoce cada uno desde 2010 («ESP>XKX») y qué relaciones rotas en 2010 se han recuperado («CUB USA»): src/sim/tension.ts. */
  tension?: Record<string, Tension>;
  reconocen?: Record<string, boolean>;
  restablecidas?: string[];
  /** Lo que ha cambiado en las organizaciones desde 2010 y los elegidos del Consejo de Seguridad: src/sim/organizaciones.ts (Fase 61). */
  organizaciones?: Partial<Record<Org, EstadoOrg>>;
  consejo?: Record<string, string>;
  /** Las elecciones que hay abiertas en las organizaciones, y los que entrarán en el Consejo el 1 de enero: src/sim/elecciones-organizaciones.ts. */
  eleccionesOrg?: EleccionOrg[];
  electos?: string[];
  /** Lo que se vota en las organizaciones y lo que hay en vigor: src/sim/decidir-propuestas.ts. */
  propuestasOrg?: PropuestaOrg[];
  votadas?: Votada[];
  castigos?: Castigo[];
  misionesPaz?: MisionPaz[];
  convenios?: Convenio[];
  /** Lo que ha decidido la OPEP y quién saca más de lo pactado. */
  opep?: { ritmo: -1 | 0 | 1; desde: string; trampa?: string[] };
  /** Los castigados que han hecho lo que se les pedía («IRN nuclear»), los favores que debe el jugador y hasta cuándo, y lo que no se vuelve a proponer todavía. */
  ceden?: Record<string, string>;
  favores?: Record<string, string>;
  pedidas?: Record<string, string>;
  /** Las epidemias que hay en el mundo y las que ya han acabado (Fase 40). */
  epidemias?: Epidemia[];
  epidemiasPasadas?: EpidemiaPasada[];
  contadorEpidemias?: number;
  /** Para dar a cada acontecimiento su identificador. */
  contadorHechos?: number;
  /** Lo que ha decidido el jugador y aún no ha usado ningún sistema (tarea f18-t3). */
  decisiones?: Record<string, string>;
  /** El presupuesto que ha mandado el jugador y aún no se ha aplicado (Fase 19). */
  presupuestoDecidido?: PresupuestoDecidido;
  /** Los cambios del presupuesto que ha ordenado el jugador y aún no se han programado (f19-a1). */
  cambiosPresupuesto?: CambioPresupuesto[];
}

/** Estado de un país en la partida; crece con cada fase (GDD, sección 8). */
export interface EstadoPais extends ValoresIniciales {
  /** Su economía (tarea f15-t2); null si no hay datos para crearla. */
  economia: EconomiaPais | null;
  /** Su presupuesto (Fase 17); null si no hay datos para crearlo. */
  presupuesto: PresupuestoPais | null;
  /** El mercado de su deuda: prima de riesgo y rating (Fase 18); null sin presupuesto. */
  mercado: MercadoDeuda | null;
  /** Su población por edades (Fase 35); las partidas anteriores a la v0.36 la reciben al cargar. */
  demografia?: Demografia;
  /** Quién llega y quién se va, y lo que decide su Gobierno sobre ello (tarea f35-t2). */
  migracion?: Migracion;
  /** Las medidas de población: ayudas por hijo, permisos, guarderías… (src/sim/familias.ts). */
  familias?: Familias;
  /** Sus regiones, a dónde va la inversión y los planes en marcha (Fase 36). */
  territorio?: Territorio;
  /** La ley laboral y lo que ya ha cambiado (Fase 37). */
  laboral?: Laboral;
  /** Las huelgas convocadas en el país del jugador (Fase 38). */
  huelgas?: Huelgas;
  /** Su sistema de pensiones y el fondo de reserva (Fase 38). */
  pensiones?: Pensiones;
  /** El personal, las listas de espera y el modelo de su sanidad (Fase 39). */
  sanidad?: Sanidad;
  /** Los alumnos, los profesores y lo que se nota con los años (Fase 41). */
  educacion?: Educacion;
  /** Sus hospitales, colegios, universidades, prisiones y comisarías, por regiones (Fase 42). */
  infraestructuras?: Infraestructuras;
  /** La electricidad: lo que se gasta, lo que se produce y lo que se decide para las centrales (Fase 45). */
  energia?: Energia;
  /** Internet y las telecomunicaciones (Fase 48). */
  telecom?: Telecom;
  /** Las viviendas, los alquileres y las personas sin hogar (Fase 49). */
  vivienda?: Vivienda;
  /** La lluvia, los embalses, los acuíferos y el agua que falta (Fase 49). */
  agua?: Agua;
  /** Las minas, los bosques, la pesca y la tierra de cultivo (Fase 50). */
  recursos?: Recursos;
  /** Sus veintiocho sectores (Fase 52). */
  ramas?: Ramas;
  /** Sus grandes empresas (Fase 54). */
  empresas?: Empresas;
  /** Lo que atrae a las empresas de otros países y lo que se decide sobre ellas (Fase 55). */
  inversores?: Inversores;
  /** A quién vende y a quién compra, y lo que hace para vender más fuera (Fase 56). */
  comercio?: ComercioPais;
  /** Cómo se le ve en el mundo, y lo que se decide sobre ello (Fase 58). */
  imagen?: ImagenPais;
  /** Sus diplomáticos, sus visitas y sus cumbres (Fase 59); solo el país del jugador. */
  diplomacia?: DiplomaciaPais;
  /** Dónde se compra y con qué leyes (0.60.3); solo el país del jugador. */
  tiendas?: Tiendas;
  /** El servicio secreto del país del jugador (Fase 60). */
  secretos?: Secretos;
  /** Lo que nota de las organizaciones (Fase 61): la calma de una misión de paz y las normas de los bancos. */
  orgs?: { calma?: number; bancos?: number };
  /** Los fondos de la Unión Europea y el límite de gasto (Fase 62); solo sus miembros. */
  fondos?: FondosUe;
  /** Los grupos sociales: lo contentos que están (src/sim/grupos.ts). */
  grupos?: GruposPais;
  /** Lo que preocupa a la población, la popularidad del líder y la de los ministros (Fase 64). */
  opinion?: OpinionPais;
  /** Lo que ha prometido a su alianza (solo el país del jugador) y sus préstamos del Banco Mundial (Fase 62). */
  defensaComun?: DefensaComun;
  bancoMundial?: ConElBancoMundial;
  /** Las medidas contra las epidemias y cómo están sus hospitales (Fase 40), mientras las hay. */
  alerta?: AlertaSanitaria;
  /** Sus bancos, su regulación y el precio de su vivienda (Fase 28). */
  banca?: Banca;
  /** Los países que le han ayudado, y cuántas veces. */
  ayudadoPor?: Record<string, number>;
  /** Lo que ha prestado a otros países para sus bancos (tarea f28-t2). */
  prestamos?: PrestamoAPais[];
  /** La deuda de otros países que ha comprado (tarea f32-t3), y hasta cuándo no les puede pedir nada. */
  deudaAjena?: Record<string, DeudaAjena>;
  pedido?: Record<string, PeticionHecha>;
  /** Su bolsa (no todos tienen) y las acciones que tiene el Estado, por país (tarea f28-t3). */
  bolsa?: Bolsa;
  cartera?: Cartera;
  /** Las leyes de la IA que aún no se sabe cómo han salido (Fase 23). */
  leyes?: LeyEnMarcha[];
  /** Las acciones de sus ministerios (Fase 33) y cuánto cambian la frecuencia de los sucesos. */
  acciones?: Accion[];
  prevencion?: Partial<Record<TipoAcontecimiento, number>>;
  /** Cómo hizo la IA su último presupuesto. */
  postura?: Postura;
  /** Su Parlamento (tarea f24-t3); las partidas anteriores a la v0.25 lo reciben al cargar. */
  camara?: Camara;
  /** Sus ministros (Fase 29); las partidas anteriores a la v0.30 lo reciben al cargar. */
  gabinete?: Gabinete;
  /** Cómo ha cerrado cada mes el país del jugador, para el informe (tarea f30-t3). */
  cierres?: CierreMes[];
  /** Las reuniones del Gobierno del jugador y lo que recuerda cada personaje (Fase 34). */
  reuniones?: Reuniones;
  /** Lo que le ha pasado, y lo que sigue haciendo efecto (Fase 23). */
  historial?: Acontecimiento[];
  enCurso?: EnCurso[];
}

/** Cómo empieza un país el 1 de enero de 2010: valores iniciales, economía y presupuesto. */
function estadoInicial(
  id: string,
  pais: PaisParaPartida,
  gobierno: Parameters<typeof valoresIniciales>[1],
): EstadoPais {
  const economia = economiaInicial(pais.datos, pais.nivelRenta, pais.demografia);
  const presupuesto = presupuestoInicial(pais.datos, nivelDe(pais.nivelRenta), economia, id);
  const estado: EstadoPais = {
    ...valoresIniciales(pais.datos, gobierno, FECHA_INICIO),
    economia,
    presupuesto,
    mercado:
      economia && presupuesto
        ? mercadoInicial(id, pais.datos, pais.region, economia, presupuesto)
        : null,
    camara: camaraInicial(
      id,
      economia && presupuesto ? habitantesDe({ economia, presupuesto }) : 0,
      gobierno?.regimen,
    ),
  };
  if (pais.demografia) estrenarPoblacion(estado, pais.demografia, pais.datos.poblacion);
  return estado;
}

/** Lo que el motor necesita saber de cada país para crear la partida. */
export interface PaisParaPartida {
  jugable: boolean;
  /** Datos de 2010 (paises-2010.json). */
  datos: DatosParaInicio;
  /** Su población por edades (Fase 35). */
  demografia?: DemografiaPais;
  /** Nivel de renta de 2010 (para el crecimiento de su economía). */
  nivelRenta?: string | null;
  /** Región del Banco Mundial (para el contagio de las crisis de deuda, Fase 18). */
  region?: string | null;
}

export const OPCIONES_POR_DEFECTO: Omit<OpcionesPartida, 'paisId' | 'semilla'> = {
  dificultad: 'normal',
  eventosHistoricos: true,
};

/** Identificador de una partida a partir de su primera semilla (al azar en cada partida). */
export function idDePartida(semilla: number): string {
  return `p${semilla.toString(36)}`;
}

/** Códigos de los países jugables, en el orden en que llegan. */
export function paisesJugables(paises: Record<string, PaisParaPartida>): string[] {
  return Object.entries(paises)
    .filter(([, pais]) => pais.jugable)
    .map(([id]) => id);
}

/** Huso de un país; sin el dato (si no se ha podido cargar), UTC. */
function husoDe(paisId: string, husos: Record<string, readonly [string, number]>): Huso {
  const huso = husos[paisId];
  return huso ? { zona: huso[0], minutos: huso[1] } : { ...HUSO_UTC };
}

/**
 * Crea la partida, o lanza un error si el país no existe o no es jugable. Sin los gobiernos
 * (si no se han podido cargar), la popularidad no tiene en cuenta el líder ni el régimen.
 */
export function crearPartida(
  opciones: OpcionesPartida,
  paises: Record<string, PaisParaPartida>,
  gobiernos: Record<string, GobiernoParaInicio> = {},
  husos: Record<string, readonly [string, number]> = {},
): Partida {
  const pais = paises[opciones.paisId];
  if (!pais) throw new Error(`No existe el país ${opciones.paisId}`);
  if (!pais.jugable) throw new Error(`${opciones.paisId} no es jugable`);
  if (!DIFICULTADES.includes(opciones.dificultad)) {
    throw new Error(`Dificultad desconocida: ${opciones.dificultad}`);
  }
  if (!Number.isSafeInteger(opciones.semilla) || opciones.semilla <= 0) {
    throw new Error(`Semilla no válida: ${opciones.semilla}`);
  }
  const estados = Object.fromEntries(
    paisesJugables(paises).map((id) => [id, estadoInicial(id, paises[id]!, gobiernos[id])]),
  );
  for (const [id, estado] of Object.entries(estados)) {
    estrenarServicios(id, estado);
    estrenarEfectos(estado, paises[id]!.datos.gini);
  }
  const partida: Partida = {
    formato: FORMATO_PARTIDA,
    id: idDePartida(opciones.semilla),
    semilla: opciones.semilla,
    fecha: FECHA_INICIO,
    hora: HORA_INICIO,
    huso: husoDe(opciones.paisId, husos),
    jugador: { paisId: opciones.paisId, rol: 'gobierno' },
    opciones: {
      dificultad: opciones.dificultad,
      eventosHistoricos: opciones.eventosHistoricos,
      finPorQuiebra: opciones.finPorQuiebra ?? true,
    },
    efectos: [],
    agenda: [],
    paises: estados,
  };
  estrenarMigracion(partida, paises);
  ponerRegiones(partida);
  ponerLaboral(partida);
  ponerPensiones(partida);
  ponerSanidad(partida);
  ponerEducacion(partida);
  ponerInfraestructuras(partida);
  ponerConexion(partida);
  ponerEnergia(partida);
  ponerCombustibles(partida);
  ponerResiduos(partida.paises);
  ponerTelecom(partida);
  ponerAgua(partida);
  ponerRecursos(partida);
  ponerMinerales(partida);
  ponerBancos(partida, gobiernos);
  ponerMonedas(partida, paises);
  ponerBanca(partida, paises);
  // (Con el precio de compra de cada país, que está en sus bancos.)
  ponerVivienda(partida);
  ponerBolsas(partida, paises);
  ponerTenedores(partida);
  ponerGabinetes(partida, gobiernos);
  ponerAsesores(partida);
  ponerReuniones(partida);
  ponerRamas(partida);
  ponerEmpresas(partida);
  ponerInversores(partida);
  partida.misionesPaz = [misionDe2010(partida)];
  ponerElMundo(partida);
  return partida;
}
/**
 * Lo que un país tiene con los demás: su comercio, los precios del mundo, las rutas por mar y su imagen. También completa las
 * partidas guardadas antes de que existiera cada cosa.
 */
export function ponerElMundo(partida: Partida): void {
  ponerComercio(partida);
  ponerMercado(partida);
  ponerRutas(partida);
  ponerImagen(partida, libertadesDe);
  ponerDiplomacia(partida);
  ponerSecretos(partida);
  ponerTiendas(partida);
  ponerAduanas(partida);
  ponerFondos(partida);
  ponerPlazos(partida);
  ponerGrupos(partida);
  ponerOpinion(partida);
}

/**
 * Avanza la partida `horas` horas (tarea f11-t1). Devuelve la partida con la fecha y la hora
 * nuevas y los pasos de la simulación que tocan (diarios, semanales, mensuales y anuales), que
 * los sistemas de las próximas fases irán atendiendo.
 */
export function avanzarPartida(
  partida: Partida,
  horas: number,
): { partida: Partida; pasos: Paso[] } {
  const { momento, pasos } = avanzarHoras({ fecha: partida.fecha, hora: partida.hora }, horas);
  return { partida: { ...partida, fecha: momento.fecha, hora: momento.hora }, pasos };
}
