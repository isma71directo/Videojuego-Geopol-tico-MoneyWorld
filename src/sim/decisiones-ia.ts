/**
 * Lo que deciden los gobiernos de la IA (tarea f23-t2; decisión del jugador, 22/12/2026: que a un
 * país le vaya mal por sus malas decisiones, no porque el juego lo diga).
 *
 * - Cada país aprueba leyes de sus ministerios. Unos meses después se ve cómo ha salido cada una:
 *   bien, a medias o mal. Depende del servicio de ese ministerio (que sube y baja con lo que se
 *   gasta), de lo arriesgada que sea y de la suerte. Nada está escrito: un país mal gobernado puede
 *   acertar, y uno bueno, equivocarse.
 * - Cada enero decide su postura ante el presupuesto: prudente, laxa o de derroche.
 * - Vigilado desde fuera (un rescate del FMI o una ayuda con condiciones), se equivoca menos.
 * - En el país del jugador decide el jugador.
 *
 * Motor puro, sin interfaz; parámetros en src/sim/config/decisiones-ia.json.
 */
import { ayudaActiva } from './acreedores';
import {
  anotar,
  avisar,
  conDatos,
  cambiarPopularidad,
  servicioDe,
  type Acontecimiento,
  type PaisConDatos,
  type Previsto,
} from './acontecimientos';
import type { Azar } from './azar';
import config from './config/decisiones-ia.json';
import type { MercadoDeuda } from './deuda';
import { pibNominal } from './economia';
import { sumarDias, sumarMeses } from './efectos';
import { convocar, type MotivoHuelga } from './huelgas';
import { medidaComoIa } from './medidas';
import { notaDelMinistro } from './ministros';
import { loQueCuenta } from './presidencia';
import type { Sistema } from './motor';
import type { Votacion } from './parlamento';
import type { EstadoPais, Partida } from './partida';
import type { HechoMoneda } from './moneda';
import type { HechoBanco } from './politica-monetaria';
import type { Ministerio, Partida as PartidaGasto } from './presupuesto';

/** Cómo hace la IA el presupuesto de un año. */
export type Postura = 'prudente' | 'laxo' | 'derroche';

export type TipoLey = keyof typeof config.leyes;
export const LEYES = Object.keys(config.leyes) as TipoLey[];
/** Lo que decide con su presupuesto, su deuda y los demás países. */
export const DECISIONES_HACIENDA = {
  austeridad: 'economia',
  electoralista: 'economia',
  rescate: 'economia',
  impago: 'economia',
  medidaQuiebra: 'economia',
  // Los préstamos con un fin (src/sim/proyectos.ts).
  prestamoConFin: 'economia',
  obraTerminada: 'economia',
  obraAbandonada: 'economia',
  ayudasAcabadas: 'economia',
  // A quién se debe (src/sim/quien-presta.ts).
  bonosVendidos: 'economia',
  deudaAPais: 'economia',
  // La deuda de otros países (src/sim/deuda-ajena.ts).
  deudaComprada: 'economia',
  deudaVendida: 'economia',
  deudaPerdida: 'economia',
  presionHecha: 'exteriores',
  ayudaExterior: 'exteriores',
  // Los impuestos en el Parlamento (src/sim/parlamento.ts).
  impuestosAprobados: 'economia',
  impuestosRechazados: 'economia',
  impuestosDecreto: 'economia',
  impuestoNuevo: 'economia',
  // Los tipos de interés y el banco central (src/sim/politica-monetaria.ts).
  tiposSuben: 'economia',
  tiposBajan: 'economia',
  peticionLograda: 'economia',
  peticionRechazada: 'economia',
  dineroNuevo: 'economia',
  gobernadorNuevo: 'economia',
  gobernadorSustituido: 'economia',
  bancoIntervenido: 'economia',
  bancoIndependiente: 'economia',
  leyBancoRechazada: 'economia',
  // La moneda (src/sim/moneda.ts y politica-cambiaria.ts).
  monedaHundida: 'economia',
  monedaDevaluada: 'economia',
  monedaRevaluada: 'economia',
  monedaFlota: 'economia',
  monedaFija: 'economia',
  controlesCapital: 'economia',
  corralito: 'economia',
  controlesFin: 'economia',
  // Dejar de compartir la moneda (src/sim/salida-union.ts).
  salidaAprobada: 'economia',
  salidaRechazada: 'economia',
  salidaCancelada: 'economia',
  salidaUnion: 'economia',
  // La regulación de los bancos (src/sim/regulacion.ts).
  creditoFrenado: 'economia',
  creditoLiberado: 'economia',
  // Las crisis de los bancos (src/sim/contagio.ts y politica-bancaria.ts).
  contagio: 'economia',
  exposicionReducida: 'economia',
  garantiaAhorros: 'economia',
  garantiaRetirada: 'economia',
  prestamoBancos: 'economia',
  prestamoPerdido: 'economia',
  // La banca pública y la bolsa (src/sim/banca-publica.ts e inversion.ts).
  bancaPublica: 'economia',
  bancaPublicaMenos: 'economia',
  accionesCompradas: 'economia',
  accionesVendidas: 'economia',
  bancoVendido: 'economia',
  // Los acuerdos de crédito (src/sim/credito-dirigido.ts).
  acuerdoCredito: 'economia',
  acuerdoTerminado: 'economia',
  // El Estado, socio de los bancos (src/sim/socio-bancos.ts).
  parteComprada: 'economia',
  parteVendida: 'economia',
  ordenBanco: 'economia',
  // El centro financiero (src/sim/centro-financiero.ts).
  centroFinanciero: 'economia',
  centroHuye: 'economia',
  // Los cambios en el Gobierno (src/sim/ministros.ts).
  ministroNombrado: 'presidencia',
  ministroCesado: 'presidencia',
  ministroDimite: 'presidencia',
  nombramientoRechazado: 'presidencia',
  remodelacion: 'presidencia',
  filtracion: 'presidencia',
  escandaloMinistro: 'presidencia',
  conspiracion: 'presidencia',
  // Lo que pasa con las medidas de los ministros (src/sim/medidas.ts).
  propuesta: 'presidencia',
  leyRechazada: 'presidencia',
  leyRetirada: 'presidencia',
  decretoConfirmado: 'presidencia',
  decretoAnulado: 'presidencia',
  ordenSuspendida: 'presidencia',
  choque: 'presidencia',
  choqueResuelto: 'presidencia',
  // Lo que se decide desde Presidencia (src/sim/presidencia.ts).
  ministeriosUnidos: 'presidencia',
  ministerioSeparado: 'presidencia',
  fusionRechazada: 'presidencia',
  campana: 'presidencia',
  campanaFallida: 'presidencia',
  // Las acciones de cada ministerio (src/sim/acciones.ts).
  accionOrdenada: 'presidencia',
  accionTerminada: 'presidencia',
  accionRetirada: 'presidencia',
  // Las reuniones con los personajes (src/sim/acuerdos.ts).
  acuerdoReunion: 'presidencia',
  firmaComercial: 'exteriores',
  firmaMigratoria: 'exteriores',
  firmaRechazada: 'exteriores',
  promesaCumplida: 'presidencia',
  promesaRota: 'presidencia',
  amenazaCumplida: 'presidencia',
  // La política migratoria (src/sim/ley-migracion.ts).
  migracionAbierta: 'interior',
  migracionCerrada: 'interior',
  migracionRechazada: 'interior',
  huidaRefugiados: 'interior',
  // Las medidas de población (src/sim/ley-familias.ts).
  familiasAprobada: 'igualdad',
  familiasRecortada: 'igualdad',
  familiasRechazada: 'igualdad',
  // La ley laboral (src/sim/ley-laboral.ts).
  laboralAprobada: 'trabajo',
  laboralRecortada: 'trabajo',
  laboralRechazada: 'trabajo',
  // La reforma de las pensiones (src/sim/ley-pensiones.ts).
  pensionesMejora: 'trabajo',
  pensionesReforma: 'trabajo',
  pensionesRechazada: 'trabajo',
  // El modelo sanitario y su personal (src/sim/ley-sanidad.ts).
  sanidadAmplia: 'sanidad',
  sanidadReforma: 'sanidad',
  sanidadRechazada: 'sanidad',
  personalSanitario: 'sanidad',
  // La educación (src/sim/ley-educacion.ts).
  leyEducacion: 'educacion',
  educacionRechazada: 'educacion',
  medidasEducacion: 'educacion',
  // Las infraestructuras (src/sim/decidir-infraestructuras.ts).
  conservacion: 'transportes',
  reparacion: 'transportes',
  reparacionAcaba: 'transportes',
  cierreEdificios: 'transportes',
  // Las obras (src/sim/obras-publicas.ts).
  obraNueva: 'transportes',
  inauguracion: 'transportes',
  obraRetrasada: 'transportes',
  obraEncarecida: 'transportes',
  obraCorrupta: 'transportes',
  obraCaso: 'transportes',
  obraCancelada: 'transportes',
  cierreDecidido: 'transportes',
  // Lo que hacen las empresas a cambio de peajes (src/sim/transporte.ts).
  empresaQuiebra: 'transportes',
  peajesDecididos: 'transportes',
  peajesFin: 'transportes',
  // La electricidad (src/sim/decidir-energia.ts).
  politicaEnergia: 'energia',
  faltaLuz: 'energia',
  precioLuz: 'energia',
  combustible: 'energia',
  cortaCombustible: 'energia',
  vuelveCombustible: 'energia',
  paroPozos: 'energia',
  busquedaAcaba: 'energia',
  residuos: 'energia',
  residuosCasi: 'energia',
  residuosLlenos: 'energia',
  faltaCombustible: 'energia',
  subeCombustible: 'energia',
  bajaCombustible: 'energia',
  subeLuz: 'energia',
  bajaLuz: 'energia',
  // Internet (src/sim/decidir-telecom.ts).
  telecom: 'telecomunicaciones',
  redMovil: 'telecomunicaciones',
  redMovilLista: 'telecomunicaciones',
  internetRegion: 'telecomunicaciones',
  tribunalInternet: 'telecomunicaciones',
  rescateDatos: 'telecomunicaciones',
  // La vivienda (src/sim/decidir-vivienda.ts).
  vivienda: 'vivienda',
  ventaViviendas: 'vivienda',
  // El agua (src/sim/decidir-agua.ts).
  agua: 'medioambiente',
  trasvase: 'medioambiente',
  trasvaseListo: 'medioambiente',
  trasvaseCerrado: 'medioambiente',
  faltaAgua: 'medioambiente',
  vuelveAgua: 'medioambiente',
  // Los recursos naturales (src/sim/decidir-recursos.ts).
  recursos: 'industria',
  mina: 'industria',
  minaLista: 'industria',
  minaCerrada: 'industria',
  minaAgotada: 'industria',
  protestaMina: 'industria',
  accidenteMina: 'industria',
  busqueda: 'industria',
  yacimientoNuevo: 'industria',
  busquedaNada: 'industria',
  // De quién son las empresas y lo que se vende fuera (src/sim/decidir-explotacion.ts).
  explotacion: 'industria',
  nacionaliza: 'industria',
  privatiza: 'industria',
  veto: 'industria',
  finVeto: 'industria',
  reservaMineral: 'industria',
  precioMineral: 'industria',
  faltaMineral: 'industria',
  // Los sectores de la economía (src/sim/decidir-ramas.ts).
  ayudaSector: 'industria',
  aceleraSector: 'industria',
  piezasSector: 'industria',
  paronSector: 'industria',
  faltanPiezas: 'industria',
  sectorCae: 'industria',
  sectorCrece: 'industria',
  // Los planes industriales (src/sim/decidir-industria.ts).
  planIndustrial: 'industria',
  planIndustrialRechazado: 'industria',
  planIndustrialAcaba: 'industria',
  planIndustrialMal: 'industria',
  planReforzado: 'industria',
  planCancelado: 'industria',
  // Las grandes empresas (src/sim/decidir-empresas.ts).
  empresaComprada: 'industria',
  empresaQuitada: 'industria',
  empresaVendida: 'industria',
  empresaRechazada: 'industria',
  ordenEmpresa: 'industria',
  empresaCreada: 'industria',
  empresaAbre: 'industria',
  empresaNace: 'industria',
  empresaEnCrisis: 'industria',
  empresaRescatada: 'industria',
  empresaConComprador: 'industria',
  empresaSinComprador: 'industria',
  empresaCierra: 'industria',
  // La inversión de otros países y las fusiones (src/sim/decidir-inversores.ts y traslados.ts).
  proyectoLlega: 'industria',
  proyectoOferta: 'industria',
  proyectoRechazado: 'industria',
  proyectoGanado: 'industria',
  proyectoPerdido: 'industria',
  inversionAbre: 'industria',
  campanaInversion: 'industria',
  sectorCerrado: 'industria',
  sectorAbierto: 'industria',
  fusionPedida: 'industria',
  compraPedida: 'industria',
  fusionHecha: 'industria',
  compraDeFuera: 'industria',
  fusionBloqueada: 'industria',
  compraBloqueada: 'industria',
  operacionRota: 'industria',
  empresaSeVa: 'industria',
  // El comercio con otros países (src/sim/decidir-comercio.ts).
  misionComercial: 'exteriores',
  misionLogra: 'exteriores',
  misionFalla: 'exteriores',
  seguroExportacion: 'exteriores',
  clienteCae: 'exteriores',
  rivalGana: 'exteriores',
  // Los contratos con otros países (src/sim/decidir-contratos.ts).
  contratoOferta: 'exteriores',
  contratoAcordado: 'exteriores',
  contratoNo: 'exteriores',
  contratoFirmado: 'exteriores',
  contratoFalla: 'exteriores',
  contratoRoto: 'exteriores',
  contratoImpago: 'exteriores',
  contratoAcaba: 'exteriores',
  contratoCambia: 'exteriores',
  // Los concursos (src/sim/concursos.ts).
  concursoLlegan: 'exteriores',
  concursoNadie: 'exteriores',
  concursoAjeno: 'exteriores',
  concursoGana: 'exteriores',
  concursoPierde: 'exteriores',
  // Las tiendas del país (src/sim/decidir-tiendas.ts).
  leyTiendas: 'industria',
  leyTiendasRechazada: 'industria',
  tiendasCierran: 'industria',
  ayudaTiendas: 'industria',
  cadenaPide: 'industria',
  cadenaRespuesta: 'industria',
  // Las aduanas (src/sim/decidir-aduanas.ts).
  aduanaPlan: 'interior',
  aduanaObras: 'interior',
  aduanaLista: 'interior',
  aduanaAlijo: 'interior',
  aduanaSoborno: 'interior',
  aduanaSalida: 'interior',
  aduanaColas: 'interior',
  // La fama de los productos (src/sim/marcas.ts).
  marcaPlan: 'industria',
  marcaEscandalo: 'industria',
  marcaSalida: 'industria',
  marcaAjena: 'exteriores',
  // Los grandes encargos de otros países (src/sim/decidir-encargos.ts).
  encargoAbre: 'exteriores',
  encargoGana: 'exteriores',
  encargoPierde: 'exteriores',
  encargoProblema: 'exteriores',
  encargoSalida: 'exteriores',
  encargoAcaba: 'exteriores',
  encargoDeja: 'exteriores',
  encargoImpago: 'exteriores',
  // Los límites a lo que se vende fuera (src/sim/limites.ts).
  limiteExportar: 'exteriores',
  limiteFuera: 'exteriores',
  limiteResponde: 'exteriores',
  rutaCorta: 'exteriores',
  rutaAbre: 'exteriores',
  rutaPeligro: 'exteriores',
  rutaProtege: 'exteriores',
  rutaAyuda: 'exteriores',
  canalPeaje: 'exteriores',
  canalObra: 'exteriores',
  canalAmplia: 'exteriores',
  // La imagen del país y sus relaciones (src/sim/decidir-imagen.ts).
  paisPrioritario: 'exteriores',
  pronunciamiento: 'exteriores',
  campanaImagen: 'exteriores',
  embajada: 'exteriores',
  visitaOficial: 'exteriores',
  visitaPedida: 'exteriores',
  cumbre: 'exteriores',
  cumbreInvitacion: 'exteriores',
  pactoRespuesta: 'exteriores',
  pactoFirmado: 'exteriores',
  pactoRechazado: 'exteriores',
  pactoRoto: 'exteriores',
  pactoPide: 'exteriores',
  pactoApoyo: 'exteriores',
  pactoExtradita: 'exteriores',
  ayudaPais: 'exteriores',
  ayudaPedida: 'exteriores',
  deudaPerdonada: 'exteriores',
  tension: 'exteriores',
  tensionCede: 'exteriores',
  relacionesVuelven: 'exteriores',
  reconoceEstado: 'exteriores',
  mediaConflicto: 'exteriores',
  // Los servicios secretos (src/sim/decidir-secretos.ts).
  agentesDetenidos: 'defensa',
  operacionHecha: 'defensa',
  operacionDescubierta: 'defensa',
  casoCerrado: 'defensa',
  gobiernoCae: 'defensa',
  espionajeResponde: 'exteriores',
  redDescubierta: 'defensa',
  redSalida: 'defensa',
  redEscapa: 'defensa',
  ataqueSecreto: 'defensa',
  ataqueEvitado: 'defensa',
  presosVuelven: 'exteriores',
  espiasAjenos: 'exteriores',
  propuestaOrg: 'exteriores',
  votacionOrg: 'exteriores',
  misionPaz: 'exteriores',
  cedeOrg: 'exteriores',
  miembroOrg: 'exteriores',
  eleccionOrg: 'exteriores',
  fondosUnion: 'economia',
  gastoUnion: 'economia',
  defensaComun: 'defensa',
  creditoMundial: 'economia',
  ataqueAjeno: 'exteriores',
  // Lo que se hace por un grupo social (src/sim/decidir-grupos.ts).
  gestoGrupo: 'igualdad',
  discursoTema: 'presidencia',
  criticaFuera: 'exteriores',
  imagenBaja: 'exteriores',
  imagenSube: 'exteriores',
  limiteAjeno: 'exteriores',
  // Las reservas de productos del Estado (src/sim/almacen.ts).
  reservaCompra: 'industria',
  reservaVende: 'industria',
  reservaSuelta: 'industria',
  // Los aranceles, las uniones aduaneras y la OMC (src/sim/decidir-aranceles.ts).
  arancelCambia: 'industria',
  arancelRecibe: 'exteriores',
  arancelFuera: 'exteriores',
  primaExportar: 'industria',
  unionPide: 'exteriores',
  unionPropone: 'exteriores',
  unionVoto: 'exteriores',
  unionVota: 'exteriores',
  omcDenuncia: 'exteriores',
  omcFallo: 'exteriores',
  omcCumple: 'exteriores',
  // Los tratados de libre comercio y las sanciones (src/sim/decidir-tratados.ts y decidir-sanciones.ts).
  tratadoAbre: 'exteriores',
  tratadoNo: 'exteriores',
  tratadoOferta: 'exteriores',
  tratadoPide: 'exteriores',
  tratadoRonda: 'exteriores',
  tratadoListo: 'exteriores',
  tratadoDejado: 'exteriores',
  tratadoFracasa: 'exteriores',
  tratadoFirmado: 'exteriores',
  tratadoRechazado: 'exteriores',
  tratadoSinVotos: 'exteriores',
  tratadoRoto: 'exteriores',
  propuestaPide: 'exteriores',
  propuestaVoto: 'exteriores',
  propuestaVota: 'exteriores',
  sancionPuesta: 'exteriores',
  sancionQuitada: 'exteriores',
  sancionRecibe: 'exteriores',
  sancionFuera: 'exteriores',
  sancionCorta: 'exteriores',
  sancionCede: 'exteriores',
  bosques: 'medioambiente',
  pesca: 'agricultura',
  pescaAgotada: 'agricultura',
  pescaVuelve: 'agricultura',
  // Las epidemias (src/sim/alerta-sanitaria.ts).
  epidemiaNueva: 'sanidad',
  epidemiaLlega: 'sanidad',
  epidemiaAcaba: 'sanidad',
  vacunaLista: 'sanidad',
  confinamiento: 'sanidad',
  // Las huelgas del país del jugador (src/sim/huelgas.ts).
  huelgaConvocada: 'trabajo',
  huelgaDesconvocada: 'trabajo',
  // Las regiones (src/sim/decidir-regiones.ts).
  repartoInversion: 'territorial',
  planRegional: 'territorial',
  planRetirado: 'territorial',
  planRegionalAcaba: 'territorial',
  pagoPublicado: 'presidencia',
} as const satisfies Record<string, Ministerio>;
export type TipoDecision = TipoLey | keyof typeof DECISIONES_HACIENDA;

export type ResultadoLey = 'bien' | 'regular' | 'mal';

interface DefinicionLey {
  ministerio: Ministerio;
  peso: number;
  riesgo: number;
  coste: number;
  popularidad: number;
  cuando?: 'paro' | 'inflacion' | 'malServicio';
  protesta?: number;
  /** ¿Necesita una ley o basta con un acuerdo del Gobierno? */
  rango: 'ley' | 'acuerdo';
  /** De −2 (izquierda) a 2 (derecha). */
  signo: number;
  /** Cuánto hace, frente a una reforma grande (1). */
  tamano?: number;
  /** Lo que baja, todos los años, una partida de su ministerio (tarea f30-a1). */
  recorte?: { partida: PartidaGasto; parte: number };
}
export const LEY = config.leyes as Record<TipoLey, DefinicionLey>;
/** Las que bajan el gasto de su ministerio todos los años (tarea f30-a1). */
export const RECORTES = LEYES.filter((ley) => LEY[ley].recorte);

/** Una ley aprobada de la que aún no se sabe el resultado. */
export interface LeyEnMarcha {
  id: string;
  tipo: TipoLey;
  /** Cuándo se aprobó y cuándo se sabrá cómo ha salido. */
  fecha: string;
  resuelve: string;
  /** Con menos alcance que una ley (1, si no se dice) y lo que suma la forma de aprobarla. */
  alcance?: number;
  extra?: number;
}

/** ¿Está vigilado desde fuera? (Un rescate del FMI o una ayuda con objetivo de déficit.) */
export function tutelado(mercado: Pick<MercadoDeuda, 'programa' | 'ayuda'> | null): boolean {
  if (!mercado) return false;
  if (mercado.programa?.tipo === 'fmi') return true;
  return ayudaActiva(mercado.ayuda) && mercado.ayuda!.objetivoDeficit !== null;
}

/** La nota que se espera de una ley en un país, sin la suerte ni quien la lleva. */
const notaEsperada = (tipo: TipoLey, servicio: number, vigilado: boolean): number =>
  config.nota.base +
  (config.nota.porServicio * servicio) / 100 +
  LEY[tipo].riesgo +
  (vigilado ? config.nota.tutela : 0);
export const notaDe = (tipo: TipoLey, estado: EstadoPais): number =>
  notaEsperada(tipo, servicioDe(estado, LEY[tipo].ministerio), tutelado(estado.mercado));

/** Cómo sale una ley, según el servicio de su ministerio, su riesgo, la tutela y la suerte. */
export function resultadoDe(
  tipo: TipoLey,
  servicio: number,
  vigilado: boolean,
  azar: Azar,
  /** Lo que suma o resta quien la lleva (src/sim/ministros.ts). */
  extra = 0,
): ResultadoLey {
  const { nota } = config;
  const puntos = notaEsperada(tipo, servicio, vigilado) + extra + nota.azar * azar.normal();
  if (puntos >= nota.bien) return 'bien';
  return puntos < nota.mal ? 'mal' : 'regular';
}

/** Una ley al azar: unas se eligen más si hay paro, inflación o malos servicios. */
export function elegirLey(estado: PaisConDatos, azar: Azar): TipoLey {
  const pesos = LEYES.map((tipo) => {
    const ley = LEY[tipo];
    if (ley.cuando === 'paro') {
      return ley.peso * (1 + config.porParo * Math.max(0, estado.economia.paro - 0.08) * 10);
    }
    if (ley.cuando === 'inflacion') {
      return (
        ley.peso * (0.3 + config.porInflacion * Math.max(0, estado.economia.inflacion - 0.05) * 10)
      );
    }
    if (ley.cuando === 'malServicio') {
      return ley.peso * Math.exp((50 - servicioDe(estado, ley.ministerio)) / config.malServicio);
    }
    return ley.peso;
  });
  let resto = azar.siguiente() * pesos.reduce((a, b) => a + b, 0);
  for (const [i, peso] of pesos.entries()) {
    resto -= peso;
    if (resto < 0) return LEYES[i]!;
  }
  return LEYES.at(-1)!;
}

/** Anota una decisión en el historial del país. */
export function anotarDecision(
  partida: Partida,
  pais: string,
  tipo: TipoDecision,
  datos: {
    fecha: string;
    coste?: number;
    popularidad?: number;
    resuelve?: string;
    votacion?: Votacion;
    /** El dinero creado (dólares). */
    dinero?: number;
    banco?: HechoBanco;
    moneda?: HechoMoneda;
    regulacion?: Acontecimiento['regulacion'];
    ministros?: Acontecimiento['ministros'];
    ley?: TipoLey;
    migracion?: Acontecimiento['migracion'];
    familias?: Acontecimiento['familias'];
    laboral?: Acontecimiento['laboral'];
    pensiones?: Acontecimiento['pensiones'];
    sanidad?: Acontecimiento['sanidad'];
    educacion?: Acontecimiento['educacion'];
    infraestructuras?: Acontecimiento['infraestructuras'];
    energia?: Acontecimiento['energia'];
    telecom?: Acontecimiento['telecom'];
    vivienda?: Acontecimiento['vivienda'];
    agua?: Acontecimiento['agua'];
    recursos?: Acontecimiento['recursos'];
    ramas?: Acontecimiento['ramas'];
    industria?: Acontecimiento['industria'];
    tiendas?: Acontecimiento['tiendas'];
    empresa?: Acontecimiento['empresa'];
    comercio?: Acontecimiento['comercio'];
    imagen?: Acontecimiento['imagen'];
    diplomacia?: Acontecimiento['diplomacia'];
    secretos?: Acontecimiento['secretos'];
    gesto?: Acontecimiento['gesto'];
    discurso?: Acontecimiento['discurso'];
    medidasEducacion?: Acontecimiento['medidasEducacion'];
    personalSanitario?: Acontecimiento['personalSanitario'];
    epidemia?: Acontecimiento['epidemia'];
    huelga?: Acontecimiento['huelga'];
    territorio?: Acontecimiento['territorio'];
    tema?: Acontecimiento['tema'];
    como?: Acontecimiento['como'];
    fin?: Acontecimiento['fin'];
    /** De 1 a 5 (sin decirlo, 3 en lo de Hacienda y 2 en las leyes). */
    intensidad?: number;
  },
): Acontecimiento {
  const estado = partida.paises[pais]!;
  const hecho: Acontecimiento = {
    id: `h${(partida.contadorHechos = (partida.contadorHechos ?? 0) + 1)}`,
    tipo,
    pais,
    fecha: datos.fecha,
    lugar: 0,
    intensidad: datos.intensidad ?? (tipo in DECISIONES_HACIENDA ? 3 : 2),
    fallecidos: 0,
    danos: 0,
    coste: Math.round(datos.coste ?? 0),
    pib: 0,
    popularidad: datos.popularidad ?? 0,
    ...(datos.resuelve ? { resuelve: datos.resuelve } : {}),
    ...(datos.votacion ? { votacion: datos.votacion } : {}),
    ...(datos.dinero ? { dinero: Math.round(datos.dinero) } : {}),
    ...(datos.banco ? { banco: datos.banco } : {}),
    ...(datos.moneda ? { moneda: datos.moneda } : {}),
    ...(datos.regulacion ? { regulacion: datos.regulacion } : {}),
    ...(datos.ministros ? { ministros: datos.ministros } : {}),
    ...(datos.ley ? { ley: datos.ley } : {}),
    ...(datos.migracion ? { migracion: datos.migracion } : {}),
    ...(datos.familias ? { familias: datos.familias } : {}),
    ...(datos.laboral ? { laboral: datos.laboral } : {}),
    ...(datos.pensiones ? { pensiones: datos.pensiones } : {}),
    ...(datos.sanidad ? { sanidad: datos.sanidad } : {}),
    ...(datos.educacion ? { educacion: datos.educacion } : {}),
    ...(datos.infraestructuras ? { infraestructuras: datos.infraestructuras } : {}),
    ...(datos.energia ? { energia: datos.energia } : {}),
    ...(datos.telecom ? { telecom: datos.telecom } : {}),
    ...(datos.vivienda ? { vivienda: datos.vivienda } : {}),
    ...(datos.agua ? { agua: datos.agua } : {}),
    ...(datos.recursos ? { recursos: datos.recursos } : {}),
    ...(datos.ramas ? { ramas: datos.ramas } : {}),
    ...(datos.industria ? { industria: datos.industria } : {}),
    ...(datos.tiendas ? { tiendas: datos.tiendas } : {}),
    ...(datos.empresa ? { empresa: datos.empresa } : {}),
    ...(datos.comercio ? { comercio: datos.comercio } : {}),
    ...(datos.imagen ? { imagen: datos.imagen } : {}),
    ...(datos.diplomacia ? { diplomacia: datos.diplomacia } : {}),
    ...(datos.secretos ? { secretos: datos.secretos } : {}),
    ...(datos.gesto ? { gesto: datos.gesto } : {}),
    ...(datos.discurso ? { discurso: datos.discurso } : {}),
    ...(datos.medidasEducacion ? { medidasEducacion: datos.medidasEducacion } : {}),
    ...(datos.personalSanitario ? { personalSanitario: datos.personalSanitario } : {}),
    ...(datos.epidemia ? { epidemia: datos.epidemia } : {}),
    ...(datos.huelga ? { huelga: datos.huelga } : {}),
    ...(datos.territorio ? { territorio: datos.territorio } : {}),
    ...(datos.tema ? { tema: datos.tema } : {}),
    ...(datos.como ? { como: datos.como } : {}),
    ...(datos.fin ? { fin: datos.fin } : {}),
  };
  cambiarPopularidad(estado, hecho.id, hecho.popularidad);
  anotar(partida, hecho);
  return hecho;
}

/** Aprueba una ley: cuesta dinero, gusta más o menos y se sabrá cómo sale en unos meses. Devuelve
 * el identificador con el que queda en el historial. */
export function aprobarLey(
  partida: Partida,
  pais: string,
  tipo: TipoLey,
  fecha: string,
  azar: Azar,
  opciones: {
    alcance?: number;
    extra?: number;
    popularidad?: number;
    votacion?: Votacion;
  } = {},
): string | null {
  const estado = partida.paises[pais];
  if (!conDatos(estado)) return null;
  const ley = LEY[tipo];
  const { alcance = 1, extra = 0, votacion } = opciones;
  const coste = ley.coste * alcance * pibNominal(estado.economia);
  estado.tesoreria -= coste;
  if (ley.recorte) {
    const { partida: cual, parte } = ley.recorte;
    estado.presupuesto.ministerios[ley.ministerio][cual] *= 1 - parte * alcance;
  }
  const [min, max] = config.mesesResultado as [number, number];
  const resuelve = sumarMeses(fecha, azar.entero(min, max));
  const { id } = anotarDecision(partida, pais, tipo, {
    fecha,
    coste,
    popularidad: opciones.popularidad ?? ley.popularidad,
    resuelve,
    ...(votacion ? { votacion } : {}),
  });
  estado.leyes = [
    ...(estado.leyes ?? []),
    {
      id,
      tipo,
      fecha,
      resuelve,
      ...(alcance === 1 ? {} : { alcance }),
      ...(extra === 0 ? {} : { extra }),
    },
  ];
  // Algunas acaban en una huelga unos días después.
  if (azar.probabilidad(ley.protesta ?? 0)) preverHuelga(partida, pais, fecha, azar);
  return id;
}

/** Unos días después de lo que se ha aprobado hay una huelga general. */
export function preverHuelga(
  partida: Partida,
  pais: string,
  fecha: string,
  azar: Azar,
  motivo: MotivoHuelga = 'medida',
): void {
  // (En el país del jugador se convoca, y hasta ese día se puede hacer algo: tarea f38-t2.)
  if (pais === partida.jugador.paisId) {
    convocar(partida, { motivo, alcance: 'general' }, azar, fecha);
    return;
  }
  const huelga: Previsto = {
    tipo: 'huelga',
    pais,
    fecha: sumarDias(fecha, azar.entero(5, 25)),
    lugar: 0,
    intensidad: azar.entero(2, 4),
  };
  partida.previstos = [...(partida.previstos ?? []), huelga].sort((a, b) =>
    a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0,
  );
}

/** Se ve cómo ha salido una ley: cambia la productividad, la popularidad y su ministerio. */
export function resolverLey(
  partida: Partida,
  pais: string,
  ley: LeyEnMarcha,
  fecha: string,
  azar: Azar,
): ResultadoLey | null {
  const estado = partida.paises[pais];
  if (!conDatos(estado)) return null;
  const { ministerio } = LEY[ley.tipo];
  const resultado = resultadoDe(
    ley.tipo,
    servicioDe(estado, ministerio),
    tutelado(estado.mercado),
    azar,
    notaDelMinistro(estado, ministerio, fecha) + (ley.extra ?? 0),
  );
  const tamano = (LEY[ley.tipo].tamano ?? 1) * (ley.alcance ?? 1);
  const { meses, ...delResultado } = config.resultados[resultado];
  const efecto = {
    meses,
    productividad: delResultado.productividad * tamano,
    // (En un ministerio prioritario se mira más.)
    popularidad: delResultado.popularidad * tamano * loQueCuenta(estado.gabinete, ministerio),
    servicio: delResultado.servicio * tamano,
  };
  estado.enCurso = [
    ...(estado.enCurso ?? []),
    {
      de: ley.id,
      meses: efecto.meses,
      productividad: efecto.productividad / efecto.meses,
      capital: 0,
      popularidad: 0,
    },
  ];
  cambiarPopularidad(estado, ley.id, efecto.popularidad);
  const { servicios } = estado.presupuesto;
  if (servicios) {
    servicios.calidad[ministerio] = Math.min(
      98,
      Math.max(3, servicios.calidad[ministerio] + efecto.servicio),
    );
  }
  // En el historial, la ley con su resultado (en el día en que se sabe).
  const aprobada = estado.historial?.find((h) => h.id === ley.id);
  estado.historial = estado.historial?.filter((h) => h.id !== ley.id);
  anotar(partida, {
    id: ley.id,
    tipo: ley.tipo,
    pais,
    lugar: 0,
    intensidad: 2,
    fallecidos: 0,
    danos: 0,
    coste: aprobada?.coste ?? 0,
    fecha,
    aprobada: ley.fecha,
    resultado,
    pib: efecto.productividad,
    popularidad: efecto.popularidad,
  });
  return resultado;
}

/** La postura de la IA ante el presupuesto de un año. */
export function posturaDe(estado: EstadoPais, azar: Azar): Postura {
  if (tutelado(estado.mercado)) return 'prudente';
  const p = config.presupuesto;
  const servicio = servicioDe(estado, 'economia');
  const derroche = Math.max(0.01, p.derroche - p.derrocheBaja * servicio);
  const laxo = Math.max(0.04, p.laxo - p.laxoBaja * servicio);
  const suerte = azar.siguiente();
  if (suerte < derroche) return 'derroche';
  return suerte < derroche + laxo ? 'laxo' : 'prudente';
}

/** Sistema de las decisiones de la IA: cada mes, antes de la economía. */
export const sistemaDecisiones: Sistema = (pasos, partida, azar) => {
  for (const paso of pasos) {
    if (paso.ritmo !== 'mensual') continue;
    const { fecha } = paso;
    for (const [pais, estado] of Object.entries(partida.paises)) {
      if (!conDatos(estado)) continue;
      const propio = pais === partida.jugador.paisId;
      const salen = (estado.leyes ?? []).filter((ley) => ley.resuelve <= fecha);
      if (salen.length > 0) {
        estado.leyes = estado.leyes!.filter((ley) => ley.resuelve > fecha);
        for (const ley of salen) {
          const resultado = resolverLey(partida, pais, ley, fecha, azar);
          const hecho = propio && estado.historial?.find((h) => h.id === ley.id);
          if (hecho) avisar(partida, hecho, resultado === 'mal');
        }
      }
      // (En el país del jugador decide el jugador.)
      if (propio) continue;
      if (
        (estado.leyes?.length ?? 0) < config.enMarcha &&
        azar.probabilidad(config.leyesAlAnio / 12)
      ) {
        medidaComoIa(partida, pais, elegirLey(estado, azar), fecha, azar);
      }
      if (fecha.slice(5, 7) === '01') estado.postura = posturaDe(estado, azar);
    }
  }
};
