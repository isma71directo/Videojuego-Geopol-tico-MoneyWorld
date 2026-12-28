/** Pantalla del mapa del mundo a pantalla completa (Fases 3 y 4). */
import { representante, type ConjuntoGobiernos } from '../datos/gobiernos';
import type { ConjuntoPaises, PaisDatos } from '../datos/paises';
import type { ConjuntoEconomiaRegiones } from '../datos/regiones-economia';
import { t } from '../i18n';
import {
  capaPorId,
  colorearCapa,
  colorearRegiones,
  type CapaDatos,
  type DatosVivos,
} from '../map/capas';
import { crearAzar } from '../sim/azar';
import type { Bien, BienDeSector } from '../sim/bienes';
import { empezarEpidemia } from '../sim/epidemias';
import { datoVivo, esCampoVivo } from '../sim/historial';
import { ponerElMes } from '../sim/motor';
import { compararCon, refrescarIndicadores, vistaIndicadores } from './indicadores-vista';
import type { MapaMundo, Objetivo, RegionSenalada } from '../map/mapa';
import { bancoDelPais } from '../sim/banco-central';
import { cambioPara } from '../sim/moneda';
import { durezaDe } from '../sim/economia';
import { FECHA_INICIO, HORA_INICIO, type Partida } from '../sim/partida';
import { esMineral, type Recurso } from '../sim/recursos-2010';
import { conectarGestos } from '../map/gestos';
import { alCambiarAjuste, guardarAjuste, leerAjuste, medidorFpsActivo } from './ajustes';
import { el, reemplazar } from './dom';
import { contenidoPanelCiudad, contenidoRecuadroCiudad } from './ficha-ciudad';
import {
  contenidoPanelRegion,
  contenidoRecuadroRegion,
  type ConjuntoRegiones,
  type DatosRegion,
} from './ficha-region';
import { contenidoPanel, contenidoRecuadro } from './ficha-pais';
import { contenidoLeyenda } from './leyenda';
import { crearSelectorCapas, POLITICA } from './selector-capas';
import { abrirMenuContextual, menuAbierto, SEPARADOR, type OpcionMenu } from './componentes/menu';
import { cerrarVentanas } from './componentes/ventana';
import {
  abrirElemento,
  cerrarDespacho,
  crearCarril,
  prepararDespacho,
  refrescarElemento,
  refrescarLateral,
} from './despacho';
import { panelAccesos, panelIndicadores, panelPendientes, type DatosCuadro } from './cuadro-mando';
import { datoEfectivo } from '../sim/efectos';
import {
  lugarDe,
  ponerContexto,
  SONIDO_CLASE,
  sonidoDelHecho,
  nombreDeLaAccion,
} from './hechos-vista';
import { ponerLideres, ponerPaises, nombreMinisterio } from './nombres-gobierno';
import type { Personaje } from '../sim/personajes';
import { olvidarPersonajes, vistaPersonaje, vistaPersonajes } from './personajes-vista';
import { impuestosEnTramite, type TramiteImpuestos } from '../sim/medidas';
import type { AccionReunion } from '../sim/reuniones';
import { formatearFecha } from '../compartido/fechas';
import { proximasDe } from './entradas-agenda';
import { esDeFirma, mostrarFirma } from './firma-vista';
import { mostrarMomento } from './momento-diplomatico';
import { vistaContraespionaje } from './contraespionaje-vista';
import { mirarOperacion, mirarDentro, vistaOperaciones, vistaEnMarcha } from './operaciones-vista';
import type { HechoOrg } from '../sim/decidir-propuestas';
import { vistaEnVigor } from './en-vigor-vista';
import { vistaObligaciones } from './obligaciones-vista';
import {
  claseEnElMapa,
  deDefensa,
  elegirAlianza,
  mirarAlianza,
  pieDeAlianzas,
  type LoQueSeMira,
} from './alianzas-mapa';
import { mirarOrg } from './nombres-organizaciones';
import { mirarEleccion, vistaCargos } from './cargos-vista';
import { vistaPertenencia } from './pertenencia-vista';
import { orgsDeLaFicha, vistaMiembros, vistaOrganizacion } from './organizaciones-vista';
import { mirarPropuesta, vistaVotaciones } from './votaciones-vista';
import { vistaRedes, vistaDonde, vistaServicio } from './secretos-vista';
import { abrirReunion, olvidarReunion } from './reunion-vista';
import { botonReunirse, olvidarCitar, prepararReuniones } from './citar-vista';
import { olvidarEscogerDia } from './escoger-dia';
import { mirarDia, olvidarAgenda, reunirseConSuLider, vistaAgenda } from './agenda-reuniones-vista';
import { vistaCompromisos } from './compromisos-vista';
import { listaDeTramites, pendientesDelConsejo } from './tramites-vista';
import { olvidarConsejo, ordenDelDia, panelDelConsejo, propio } from './consejo-vista';
import type { AccionGobierno } from '../sim/gobierno';
import type { Rama } from '../sim/ramas';
import { olvidarNombramientos, vistaMinistros } from './ministros-vista';
import { olvidarPresidencia, vistaPresidencia } from './presidencia-vista';
import {
  accionesDePresidencia,
  avanzarAcciones,
  olvidarAcciones,
  prepararAccion,
  vistaAcciones,
} from './acciones-vista';
import { ICONO_ACCION } from './iconos-acciones';
import { crearLugares } from './lugares-accion';
import { ACCION, ACCIONES, type TipoAccion } from '../sim/acciones-datos';
import { refrescarDiarias, refrescarResumenes } from './vista-refrescable';
import { consejoMinistros, estadoServicio, resumenMinisterio } from './resumen-ministerio';
import { quitarDesplegables } from './desplegables';
import { ponerDesplegables } from './desplegables-partida';
import { elementoDeMinisterio, ponerContenido, ponerContenidoPestana } from './secciones';
import { presupuestoMinisterio, refrescarPresupuestosMinisterio } from './presupuesto-ministerio';
import { deudaTesoro, refrescarDeudaTesoro } from './deuda-tesoro';
import {
  impuestosPresentados,
  refrescarImpuestos,
  vistaImpuestos,
  type BorradorImpuestos,
} from './impuestos-vista';
import { vistaSimulador } from './simulador-vista';
import { mostrarVotacion, refrescarParlamento, vistaParlamento } from './parlamento-vista';
import { ponerNombresDePaises } from './cambios-presupuesto';
import { ofertasDeAyuda } from '../sim/acreedores';
import { esMiembro } from '../sim/organizaciones';
import { MINISTERIOS, type CambioPresupuesto } from '../sim/presupuesto';
import { contenidoEfectosEnCurso } from './efectos-en-curso';
import {
  pendientesDelBanco,
  refrescarBancoCentral,
  vistaBancoCentral,
} from './banco-central-vista';
import { refrescarBancos, vistaBancos } from './bancos-vista';
import { refrescarBolsa, vistaBolsa } from './bolsa-vista';
import { pendientesDeLaMoneda, refrescarMoneda, vistaMoneda } from './moneda-vista';
import { monedaEnUnaLinea } from './nombres-moneda';
import { refrescarEconomiaEnVivo } from './economia-en-vivo';
import { vistaFamilias } from './familias-vista';
import { vistaLaboral } from './laboral-vista';
import { vistaPensiones } from './pensiones-vista';
import { refrescarEpidemias, vistaEpidemias } from './epidemias-vista';
import { crearPropagacion } from './epidemia-mapa';
import { vistaInfraestructuras } from './infraestructuras-vista';
import { crearObrasMapa } from './obras-mapa';
import { vistaObras } from './obras-vista';
import { vistaPanorama } from './panorama-infra';
import { crearApagonMapa } from './apagon-mapa';
import { crearAguaMapa } from './agua-mapa';
import { crearCoberturaMapa } from './cobertura-mapa';
import { crearFlujosDeCombustible, trazosDeCombustible } from './combustibles-mapa';
import {
  COLOR_DEL_MIRADO,
  crearFlujosDeComercio,
  leyendaDeComercio,
  parteDelComercio,
  trazosDeComercio,
} from './comercio-mapa';
import {
  comercioDeLaFicha,
  mirarComercio,
  vistaMercados,
  vistaSocio,
  vistaSocios,
} from './comercio-vista';
import { vistaAranceles } from './aranceles-vista';
import { vistaTratados } from './tratados-vista';
import { vistaResumenComercio } from './comercio-resumen-vista';
import { vistaContratos } from './contratos-vista';
import { mirarReserva, vistaReservas } from './almacen-vista';
import { mirarEncargo, vistaEncargos } from './encargos-vista';
import { mirarLimite, vistaLimites } from './limites-vista';
import { mirarMarca, vistaMarcas } from './marcas-vista';
import { vistaTiendas } from './tiendas-vista';
import { vistaAduanas } from './aduanas-vista';
import {
  elegirProducto,
  mirarProductoEnElMapa,
  parteDelProducto,
  unidadDelProducto,
} from './producto-mapa';
import { crearAdhesiones } from './adhesiones-mapa';
import { crearCambiosDeRelacion } from './relaciones-mapa';
import { crearPasosMapa } from './rutas-mapa';
import { mirarPaso, vistaRutas } from './rutas-vista';
import { vistaAccionesDiplomaticas, vistaVisitas } from './acciones-diplomacia-vista';
import { vistaCumbres } from './cumbres-vista';
import { vistaPactos, vistaPactosEnVigor } from './pactos-paises-vista';
import { vistaPresion } from './ayuda-presion-vista';
import { mirarEstado, vistaConflictos } from './conflictos-vista';
import { mirarRelacion, vistaImagen, vistaPais, vistaRelaciones } from './diplomacia-vista';
import { relacionEntre } from '../sim/relaciones';
import type { Paso } from '../sim/rutas';
import { mirarProducto, vistaMercadoMundial } from './mercado-mundial-vista';
import { crearRedDeLuz } from './red-mapa';
import { cargarNudos, crearRedes, type Nudos } from './redes-mapa';
import { mirarParte, vistaEnergia } from './energia-vista';
import { loQueEsperaAgua, mirarAgua, vistaAgua } from './agua-vista';
import { loQueEsperaInternet, mirarInternet, vistaInternet } from './internet-vista';
import { vistaVivienda } from './vivienda-vista';
import { vistaTransporte } from './transporte-vista';
import { INFRA, TIPOS_INFRA } from '../sim/infraestructuras';
import { vistaEducacion, vistaProfesores, vistaSistemaEducativo } from './educacion-vista';
import { vistaModeloSanitario, vistaPersonalSanitario, vistaSanidad } from './sanidad-vista';
import { mirarEmpresa, vistaGrandesEmpresas } from './empresas-vista';
import { vistaInversores } from './inversores-vista';
import { huelgasPendientes, vistaHuelgas } from './huelgas-vista';
import { regionesEnVivo } from './regiones-en-vivo';
import { vistaPlanRegional, vistaRegion, vistaRegiones } from './regiones-vista';
import { mirarCampo, vistaCampo } from './campo-vista';
import {
  colorDeRegion,
  crearRecursosMapa,
  elegirRecurso,
  mirarEnElMapa,
  parteDeLaRegion,
  parteDelRecurso,
  unidadDelMapa,
} from './recursos-mapa';
import { mirarMinas, vistaMina, vistaMinas } from './minas-vista';
import { vistaDueno, vistaEmpresas } from './empresas-recursos-vista';
import { vistaPrecio, vistaPrecios } from './precios-vista';
import { pensarPlan, vistaIndustria } from './industria-vista';
import { vistaRed } from './red-sectores';
import { vistaGestos } from './gestos-grupos-vista';
import { vistaHablar } from './hablar-vista';
import { vistaPopularidad, vistaPreocupa, vistaTemas } from './opinion-vista';
import { vistaGrupo, vistaGrupos } from './grupos-vista';
import { mirarSectores, sectoresDeLaFicha, vistaSector, vistaSectores } from './sectores-vista';
import { vistaMigracion } from './migracion-vista';
import { datosDePoblacion, vistaPoblacion } from './poblacion-vista';
import { contenidoVentanaPresupuesto, refrescarPresupuestoEnVivo } from './presupuesto-en-vivo';
import {
  editorPresupuesto,
  anotarOrdenados,
  pendientesDe,
  refrescarEditoresPresupuesto,
} from './presupuesto-editable';
import { avisoAbierto, cerrarAviso, mostrarAvisoSuceso } from './aviso-suceso';
import {
  cerrarAlertasEconomicas,
  DE_LA_DEUDA,
  iconoDelSuceso,
  mostrarAlertaEconomica,
  quitarDecididas,
  SONIDO_ALERTA,
  traducirSuceso,
  type AccionAviso,
} from './alerta-economica';
import {
  abrirRespuesta,
  accionPosible,
  panelEmergencias,
  prepararRespuestas,
  refrescarRespuesta,
} from './respuesta-vista';
import { cerrarFin, finAbierto, mostrarFin } from './fin-partida';
import { apartadoQuiebra, avisoDeLaQuiebra } from './quiebra-vista';
import { claseDe, conDatos, type Acontecimiento } from '../sim/acontecimientos';
import {
  crearFranja,
  historialPais,
  refrescarNoticias,
  vistaNoticias,
  type FranjaNoticias,
} from './noticias';
import {
  abrirAvisoDeAsesor,
  olvidarAsesores,
  panelDeAsesores,
  vistaAsesores,
} from './asesores-vista';
import { cambioDe } from '../sim/asesores';
import {
  informeSinVer,
  mirarUltimoInforme,
  nombreDelMes,
  titularDelInforme,
  vistaInforme,
} from './informe-vista';
import { informeDe, mesesConInforme } from '../sim/informe';
import { preverGrupos } from '../sim/prever-grupos';
import { configuracionAvisos, preferenciasAvisos, vistaNotificaciones } from './notificaciones';
import {
  clasificar,
  guardarAviso,
  nivelDe,
  sinLeer,
  type AvisoGuardado,
  type TipoAviso,
  tipoDelHecho,
} from '../sim/avisos';
import { crearMovimientos } from './movimientos-mapa';
import { crearContagio, flujosDe } from './contagio-mapa';
import { crearMudanzas, mudanzaDe } from './mudanzas-mapa';
import { crearMarcas } from './marcas-mapa';
import type { Suceso } from '../sim/sucesos';
import { confirmarSalidaDePartida, crearBarraPartida } from './barra-partida';
import { crearControlTiempo } from './tiempo';
import { horaAbsoluta, msPorHora, seVeLaNoche } from '../sim/reloj';
import { archivoDe } from '../sim/guardado';
import { descargarArchivo } from './archivos-partida';
import { crearIndicadorGuardado } from './indicador-guardado';
import { VERSION } from '../compartido/version';
import { almacenPartidas, guardarPartida } from './almacen-partidas';
import { abrirCargarPartida, abrirGuardar } from './guardar-cargar';
import { confirmacionAbierta, pedirEleccion } from './componentes/confirmacion';
import { abrirAjustes } from './inicio';
import { conectarMotor, type ConexionMotor } from './conexion-motor';
import { solDelJuego } from '../map/noche';
import { crearBuscador } from './buscador';
import { crearMapaDelJuego } from './mapa-del-juego';
import type { EntradaBusqueda } from './busqueda';
import { icono } from '../av/iconos';
import { atenuarMusica, reproducir, silenciar, sonido } from './sonido';
import type { Efecto } from '../av/sonido';
import { animar as animarElemento } from './componentes/animacion';
import './estilos/mapa.css';

/** «?prueba=epidemia» (Fase 40): solo la epidemia de prueba. */
const deEpidemia = (): boolean => new URLSearchParams(location.search).get('prueba') === 'epidemia';

/** Modo de prueba (tarea f13-t3): «?prueba» en la dirección. */
function modoPrueba(): boolean {
  return new URLSearchParams(location.search).has('prueba');
}

/**
 * Modo de prueba: un efecto (+3 de popularidad del 2 al 12 de enero) y un suceso importante el
 * 3 de enero a las 8:00, marcados como de prueba, para ver los efectos y la pausa automática.
 */
function programarPrueba(motor: ConexionMotor, partida: Partida): void {
  motor.enviar({
    tipo: 'efecto',
    definicion: {
      nombre: t('juego.sucesos.prueba.efecto'),
      origen: 'prueba',
      variable: { pais: partida.jugador.paisId, campo: 'popularidad' },
      operacion: 'sumar',
      valor: 3,
      retrasoDias: 1,
      duracionDias: 10,
    },
  });
  motor.enviar({
    tipo: 'programar',
    suceso: {
      titulo: t('juego.sucesos.prueba.titulo'),
      texto: t('juego.sucesos.prueba.texto'),
      fecha: '2010-01-03',
      hora: 8,
      importante: true,
      origen: 'prueba',
    },
  });
}

/**
 * Y para probar las respuestas (tarea f23-t3), sin esperar a que pasen: un terremoto, una protesta y
 * una empresa que amenaza con irse (f25-t1) en el país del jugador y una catástrofe muy grave en otro, que pide ayuda.
 */
function sucesosDePrueba(partida: Partida): void {
  const { paisId } = partida.jugador;
  if (deEpidemia()) {
    epidemiaDePrueba(partida);
    return;
  }
  const lejos = paisId === 'CHL' ? 'JPN' : 'CHL';
  partida.previstos = [
    { tipo: 'terremoto', pais: paisId, fecha: '2010-01-05', lugar: 0.4, intensidad: 4 },
    { tipo: 'manifestaciones', pais: paisId, fecha: '2010-01-08', lugar: 0, intensidad: 3 },
    { tipo: 'traslado', pais: paisId, fecha: '2010-01-10', lugar: 0.3, intensidad: 3 },
    { tipo: 'terremoto', pais: lejos, fecha: '2010-01-12', lugar: 0.2, intensidad: 5 },
  ];
}

/**
 * «?prueba=epidemia» (Fase 40): una neumonía que ya ha empezado al otro lado del mundo, con la vacuna
 * casi lista, para seguirla en el mapa, tomar medidas y vacunar sin esperar años.
 */
function epidemiaDePrueba(partida: Partida): void {
  const origen = partida.jugador.paisId === 'CHN' ? 'IND' : 'CHN';
  const epidemia = empezarEpidemia(partida, 'neumonia', origen, partida.fecha, crearAzar(40));
  if (!epidemia) return;
  epidemia.paises[origen]!.contagiados = 0.00003;
  epidemia.vacuna.avance = 0.7;
}

/**
 * Carga de prueba del motor (tarea f12-t1): «?carga=50» en la dirección hace que cada día de
 * juego cueste 50 ms de cálculo en el worker, para comprobar que la pantalla no se bloquea.
 */
function cargaDePrueba(): number {
  const valor = Number(new URLSearchParams(location.search).get('carga'));
  return Number.isFinite(valor) && valor > 0 ? valor : 0;
}

function medidorActivo(): boolean {
  return medidorFpsActivo(location.search, import.meta.env.DEV, leerAjuste('medidorFps'));
}

/** Cómo suena lo que se decide ante una llegada de refugiados (tarea f35-t4). */
const SONIDO_RESPUESTA: Readonly<Record<string, Efecto>> = {
  acoger: 'fronteraAbre',
  fijarCupo: 'fronteraAbre',
  cerrarFrontera: 'fronteraCierra',
  pagarVecino: 'ayudaEnviada',
};

export interface PantallaMapa {
  elemento: HTMLElement;
  mapa: MapaMundo;
  /** Partida que se juega en esta pantalla (null en el mapa libre). */
  partida: Partida | null;
  /**
   * Pregunta antes de salir de la partida, con el tiempo en pausa mientras tanto (tarea
   * f11-t3); si se cancela, sigue a la velocidad que llevaba. En el mapa libre, sí sin más.
   */
  pedirSalida(): Promise<boolean>;
  /** ¿Hay algo jugado sin guardar? (Para que el navegador pregunte al cerrar la pestaña.) */
  hayCambios(): boolean;
  cerrar(): void;
}

export interface OpcionesPantallaMapa {
  /** Partida empezada (tarea f10-t1): el mapa abre en el país del jugador. */
  partida?: Partida | null;
  /** Ranura de la que viene la partida: Ctrl+S guarda en ella (tarea f14-t2). */
  ranura?: number | null;
  /** Cargar otra partida desde el menú (tarea f14-t2): main.ts cambia de partida. */
  alCargar?: (partida: Partida, ranura: number | null) => void;
}

/** Las cifras del país del jugador, con los efectos en curso (tarea f22-t1). */
function datosCuadro(partida: Partida): DatosCuadro {
  const id = partida.jugador.paisId;
  const estado = partida.paises[id]!;
  const dato = (campo: 'tesoreria' | 'popularidad'): number =>
    datoEfectivo(estado, partida.efectos ?? [], id, campo, partida.fecha);
  return {
    economia: estado.economia,
    presupuesto: estado.presupuesto,
    tesoreria: dato('tesoreria'),
    popularidad: dato('popularidad'),
  };
}

/** Las capas que dependen de la partida y no son un dato de cada país por sí solo. */
/** Las capas que enseñan lo que un país tiene con los demás: el elegido o, si no, el del jugador. */
const DEL_MIRADO: ReadonlySet<string> = new Set(['comercio', 'relaciones']);
const esDelMirado = ({ id }: CapaDatos): boolean =>
  DEL_MIRADO.has(id) || (id === 'alianzas' && deDefensa());
const DE_LA_PARTIDA: ReadonlySet<string> = new Set([
  'recursos',
  'comercio',
  'producto',
  'relaciones',
  'alianzas',
]);
/** Las noticias que se siguen en la pestaña del contraespionaje. */
const DE_CONTRAESPIONAJE: ReadonlySet<string> = new Set([
  'redDescubierta',
  'redSalida',
  'redEscapa',
  'ataqueSecreto',
  'ataqueEvitado',
  'presosVuelven',
]);
/** Las noticias de la inversión de fuera y de las fusiones (Fase 55), con su propia pantalla. */
const DE_INVERSION: ReadonlySet<string> = new Set([
  'proyectoLlega',
  'proyectoOferta',
  'proyectoRechazado',
  'proyectoGanado',
  'proyectoPerdido',
  'campanaInversion',
  'sectorCerrado',
  'sectorAbierto',
  'fusionPedida',
  'compraPedida',
]);
export function abrirPantallaMapa(
  alCerrar: () => void,
  opciones: OpcionesPantallaMapa = {},
): PantallaMapa {
  const partida = opciones.partida ?? null;
  // En una partida, «Menú» abre el menú de la partida: Guardar, Cargar, Ajustes y Salir (tarea
  // f14-t2, decisión del jugador).
  const volver = partida
    ? el(
        'button',
        {
          class: 'boton mapa__volver mapa__menu',
          type: 'button',
          'aria-label': t('juego.partida.menuAyuda'),
          title: t('juego.partida.menuAyuda'),
        },
        icono('salir'),
        el('span', {}, t('juego.partida.menu')),
      )
    : el(
        'button',
        { class: 'boton mapa__volver', type: 'button', 'aria-label': t('juego.mapa.volver') },
        '← ',
        t('juego.mapa.volver'),
      );
  // Botón de silencio, siempre a mano (GDD 7.1); también con la tecla M.
  const botonSonido = el('button', { class: 'boton mapa__sonido', type: 'button' });
  const pintarBotonSonido = (): void => {
    const texto = t(sonido.silenciado ? 'juego.mapa.activarSonido' : 'juego.mapa.silenciar');
    botonSonido.replaceChildren(icono(sonido.silenciado ? 'silencio' : 'sonido'));
    botonSonido.setAttribute('aria-label', texto);
    botonSonido.setAttribute('aria-pressed', String(sonido.silenciado));
    botonSonido.title = texto;
  };
  const alternarSonido = (): void => {
    silenciar(!sonido.silenciado);
    pintarBotonSonido();
    reproducir('boton');
  };
  pintarBotonSonido();
  botonSonido.addEventListener('click', alternarSonido);
  // Desplegable de capas (tarea f6-t2): un clic o la tecla C lo abren; al elegir, cambia el mapa.
  const ponerCapa = (id: string): void => {
    capa = capaPorId(id);
    guardarAjuste('capaMapa', capa?.id ?? POLITICA);
    pintarCapa();
    // La leyenda nueva entra con una animación corta.
    leyenda.classList.remove('leyenda--cambio');
    void leyenda.offsetWidth;
    leyenda.classList.add('leyenda--cambio');
    lienzo.focus({ preventScroll: true });
  };
  const selector = crearSelectorCapas(
    POLITICA,
    (id) => {
      reproducir('capa');
      ponerCapa(id);
    },
    () => reproducir('boton'),
    partida !== null,
  );
  // Buscador (tarea f9-t2): lupa y tecla B, en una ventana en el centro (decisión del jugador).
  /** Punto y caja (en grados) de cada región, para ir hasta ella antes de cargar sus fronteras. */
  /** Mientras el mapa viaja a un resultado, la selección no suena (suena al llegar). */
  let llegandoDeBusqueda = false;
  const lugaresRegion = new Map<
    string,
    { etiqueta: [number, number]; caja: [number, number, number, number] }
  >();
  /** Abre el ministerio de una acción, con ella lista para ordenarla (tarea f33-t2). */
  function verAccion(accion: TipoAccion): void {
    prepararAccion(accion);
    abrirElemento(elementoDeMinisterio(ACCION[accion].ministerio), 'acciones');
    refrescarResumenes();
  }
  const buscador = crearBuscador({
    entradas: async () => {
      const respuesta = await fetch('./data/buscador-2010.json');
      if (!respuesta.ok) throw new Error(String(respuesta.status));
      const indice = (await respuesta.json()) as {
        regiones: [
          string,
          string,
          string,
          number | null,
          [number, number],
          [number, number, number, number],
        ][];
      };
      const enIngles = new Intl.DisplayNames(['en'], { type: 'region' });
      const paises: EntradaBusqueda[] = Object.values(conjunto?.paises ?? {}).map((pais) => {
        let ingles: string | undefined;
        try {
          ingles = pais.iso2 ? enIngles.of(pais.iso2) : undefined;
        } catch {
          ingles = undefined;
        }
        return {
          tipo: 'pais',
          id: pais.id,
          nombre: pais.nombre,
          pais: pais.id,
          alias: [pais.id, ...(ingles ? [ingles] : [])],
          peso: pais.datos.poblacion ?? 0,
        };
      });
      const regiones: EntradaBusqueda[] = indice.regiones
        // Las de los países de una sola región se llaman como el país: ya están.
        .filter(([, nombre, pais]) => conjunto?.paises[pais]?.nombre !== nombre)
        .map(([id, nombre, pais, poblacion, etiqueta, caja]) => {
          lugaresRegion.set(id, { etiqueta, caja });
          return { tipo: 'region', id, nombre, pais, peso: poblacion ?? 0 };
        });
      const ciudades: EntradaBusqueda[] = mapa.listaCiudades.map((ciudad) => ({
        tipo: 'ciudad',
        id: `${ciudad.pais}|${ciudad.nombre}`,
        nombre: ciudad.nombre,
        pais: ciudad.pais,
        peso: ciudad.poblacion ?? 0,
      }));
      // Las acciones de los ministerios (tarea f33-t2), también por el nombre de su ministerio.
      const acciones: EntradaBusqueda[] = (partida ? ACCIONES : []).map((accion) => ({
        tipo: 'accion',
        id: accion,
        nombre: nombreDeLaAccion(accion),
        pais: partida!.jugador.paisId,
        alias: [nombreMinisterio(ACCION[accion].ministerio)],
        peso: 0,
      }));
      return [...paises, ...regiones, ...ciudades, ...acciones];
    },
    ...(partida
      ? {
          acciones: {
            icono: (id: string) => ICONO_ACCION[id as TipoAccion],
            contexto: (id: string) =>
              t('juego.buscador.contexto.accion', {
                ministerio: nombreMinisterio(ACCION[id as TipoAccion].ministerio),
                clase: t(`juego.acciones.clases.${ACCION[id as TipoAccion].clase}.uno`),
              }),
          },
        }
      : {}),
    nombrePais: (id) => conjunto?.paises[id]?.nombre ?? id,
    regionDelMundo: (id) => conjunto?.paises[id]?.regionNombre ?? '',
    esCapital: (entrada) =>
      mapa.listaCiudades.some(
        (c) => c.capital && c.pais === entrada.pais && c.nombre === entrada.nombre,
      ),
    alElegir: (entrada) => {
      reproducir('boton');
      if (entrada.tipo === 'accion') {
        verAccion(entrada.id as TipoAccion);
        return;
      }
      // Al llegar, el contorno late y suena un tintineo (tarea f9-t4), en lugar del sonido de
      // seleccionar.
      llegandoDeBusqueda = true;
      const alLlegar = (): void => {
        llegandoDeBusqueda = false;
        reproducir('resaltar');
      };
      if (entrada.tipo === 'pais') mapa.irA({ tipo: 'pais', id: entrada.id }, alLlegar);
      else if (entrada.tipo === 'ciudad') {
        mapa.irA({ tipo: 'ciudad', nombre: entrada.nombre, pais: entrada.pais }, alLlegar);
      } else {
        const lugar = lugaresRegion.get(entrada.id);
        if (lugar) mapa.irA({ tipo: 'region', id: entrada.id, ...lugar }, alLlegar);
      }
      lienzo.focus({ preventScroll: true });
    },
  });
  const alTeclearBuscador = (evento: KeyboardEvent): void => {
    buscador.alTeclear(evento);
  };
  document.addEventListener('keydown', alTeclearBuscador);
  // El motor de la partida (tarea f12-t1): la partida y el reloj viven en un Web Worker; la
  // pantalla le manda la velocidad y recibe el estado. La partida de aquí (el mismo objeto que
  // guarda main.ts) es una copia que se pone al día con cada mensaje.
  const motor = partida ? conectarMotor() : null;
  /** Último estado del motor: fracción de la hora, cuándo llegó y a qué velocidad. */
  let ultimaFraccion = 0;
  let recibidoEn = 0;
  let velocidadMotor = 0;
  let animacion: number | null = null;
  // Guardar y cargar (tarea f14-t2, decisiones del jugador): menú de la partida con Guardar,
  // Cargar, Ajustes y Salir; Ctrl+S; guardado automático al empezar cada mes (y el de cada año).
  const almacen = partida ? almacenPartidas() : null;
  /** Ranura en la que guarda Ctrl+S: la de la que se cargó la partida o la última usada. */
  let ranuraActual = opciones.ranura ?? null;
  /** Momento de la partida que está a salvo (al empezar o al cargar, aún no se ha perdido nada). */
  let guardadaHasta = partida ? horaAbsoluta(partida) : 0;
  const hayCambios = (): boolean =>
    partida !== null && !partida.fin && horaAbsoluta(partida) !== guardadaHasta;
  const nombreDe = (id: string): string => conjunto?.paises[id]?.nombre ?? id;
  // (Para «préstamo de China» en los cambios del Tesoro: tarea f20-t3.)
  ponerNombresDePaises((id) => conjunto?.paises[id]?.nombre);
  /** Copias de la partida pedidas al motor para guardarlas. */
  let peticiones = 0;
  const esperando = new Map<number, (copia: Partida) => void>();
  const pedirPartida = (): Promise<Partida> =>
    new Promise((resolver) => {
      const peticion = ++peticiones;
      esperando.set(peticion, resolver);
      motor?.enviar({ tipo: 'instantanea', peticion });
    });
  /** Indicador de guardado (tarea f14-t4): «Guardando…», lo guardado (con sonido) o el error. */
  const indicador = crearIndicadorGuardado({ alSonar: () => reproducir('guardado') });
  async function guardarAutomatico(copia: Partida): Promise<void> {
    if (!almacen) return;
    indicador.guardando();
    try {
      await guardarPartida(almacen, copia, { tipo: 'automatico' }, VERSION);
      // El 1 de enero, además, el guardado de ese año, que no se borra solo.
      if (copia.fecha.endsWith('-01-01')) {
        await guardarPartida(almacen, copia, { tipo: 'anual' }, VERSION);
      }
      // Los automáticos no suenan: llegan cada mes.
      indicador.hecho(t('juego.guardado.hechoAutomatico'));
    } catch {
      indicador.error(t('juego.guardado.error'));
    }
  }
  /**
   * Guarda en una ranura, con el nombre escrito (`undefined`, como con Ctrl+S: conserva el que
   * tenía la ranura de esta partida). Dice si se ha podido.
   */
  const guardarEnRanura = async (ranura: number, nombre?: string): Promise<boolean> => {
    if (!almacen || !motor) return false;
    indicador.guardando();
    try {
      const copia = await pedirPartida();
      await guardarPartida(almacen, copia, { tipo: 'manual', ranura, nombre }, VERSION);
      ranuraActual = ranura;
      guardadaHasta = horaAbsoluta(copia);
      indicador.hecho(t('juego.guardado.hecho', { n: ranura }), true);
      return true;
    } catch {
      indicador.error(t('juego.guardado.error'));
      return false;
    }
  };
  /** Para el tiempo mientras hay una ventana del menú abierta; devuelve cómo seguir después. */
  const pausarMientras = (): (() => void) => {
    const antes = tiempo?.velocidad ?? 0;
    if (antes === 0) return () => undefined;
    tiempo?.ponerVelocidad(0);
    return () => {
      if (tiempo?.velocidad === 0) tiempo.ponerVelocidad(antes);
    };
  };
  /** «Guardar en…»: elegir una ranura (con el tiempo parado). Dice si se ha guardado. */
  const elegirRanura = (seguirDespues = true): Promise<boolean> =>
    new Promise((resolver) => {
      if (!almacen) {
        resolver(false);
        return;
      }
      const seguir = seguirDespues ? pausarMientras() : () => undefined;
      void abrirGuardar({
        almacen,
        nombreDe,
        partidaId: partida?.id,
        ranuraActual,
        alElegir: (ranura, nombre) => {
          void guardarEnRanura(ranura, nombre).then((hecho) => {
            seguir();
            resolver(hecho);
          });
        },
        alCerrar: () => {
          seguir();
          resolver(false);
        },
      });
    });
  /** Ctrl+S y «Guardar»: en la ranura de la partida o, si aún no tiene, eligiendo una. */
  const guardarRapido = (): void => {
    if (ranuraActual !== null) void guardarEnRanura(ranuraActual);
    else void elegirRanura();
  };
  /** Exporta la partida tal y como está ahora a un archivo .json (tarea f14-t3). */
  const exportarArchivo = async (): Promise<void> => {
    if (!motor) return;
    const copia = await pedirPartida();
    const nombre = descargarArchivo(archivoDe(copia, VERSION, new Date()));
    indicador.hecho(t('juego.guardado.exportado', { nombre }), true);
  };
  /** «Cargar…»: la lista de guardados e importar (con el tiempo parado). */
  const elegirCarga = (alCancelar?: () => void): void => {
    if (!almacen) return;
    const seguir = alCancelar ?? pausarMientras();
    void abrirCargarPartida({
      almacen,
      nombreDe,
      hayCambios,
      alCargar: (otra, ranura) => opciones.alCargar?.(otra, ranura),
      alCancelar: seguir,
    });
  };
  /** El fin de la partida: cargar otra, volver al menú o mirar el país (tarea f31-t3). */
  const contarFin = (): void => {
    if (!partida) return;
    mostrarFin(partida, {
      ...(almacen
        ? {
            alCargar: () => {
              cerrarFin();
              elegirCarga(contarFin);
            },
          }
        : {}),
      alSalir: alCerrar,
      alMirar: () => lienzo.focus({ preventScroll: true }),
    });
  };
  /** Ctrl+S, en la fase de captura para que el navegador no abra «Guardar página». */
  const alTeclearGuardar = (evento: KeyboardEvent): void => {
    if (!(evento.ctrlKey || evento.metaKey) || evento.altKey) return;
    if (evento.key.toLowerCase() !== 's') return;
    evento.preventDefault();
    if (!confirmacionAbierta() && !avisoAbierto()) guardarRapido();
  };
  if (partida) document.addEventListener('keydown', alTeclearGuardar, true);
  /** Parte de la hora en curso ahora mismo, contando desde el último mensaje del motor. */
  const fraccionActual = (): number =>
    velocidadMotor > 0
      ? Math.min(
          0.999,
          ultimaFraccion + (performance.now() - recibidoEn) / msPorHora(velocidadMotor),
        )
      : ultimaFraccion;
  /** Manecillas y noche sin saltos entre mensaje y mensaje (tarea f11-t4). */
  const animar = (): void => {
    animacion = null;
    const fraccion = fraccionActual();
    barraPartida?.ponerFraccion(fraccion, velocidadMotor === 0);
    moverNoche(fraccion);
    if (velocidadMotor > 0) animacion = requestAnimationFrame(animar);
  };
  // Los sucesos de cada país se cuentan con su nombre y sus ciudades (Fase 23).
  // (Dónde están las regiones, para lo que pasa en una.)
  let sitios: Nudos | null = null;
  if (partida)
    void cargarNudos().then(
      (n) => (sitios = n),
      () => undefined,
    );
  ponerContexto({
    nombreDe,
    ciudades: () => mapa.listaCiudades,
    sitioDeRegion: (region) => sitios?.[region],
    capitalDe: (id) => conjunto?.paises[id]?.capital ?? undefined,
  });
  ponerPaises((id) => ({
    region: conjunto?.paises[id]?.region ?? '',
    regimen: partida?.paises[id]?.gabinete?.regimen ?? null,
  }));
  olvidarConsejo();
  olvidarPersonajes();
  olvidarReunion();
  olvidarCitar();
  olvidarEscogerDia();
  olvidarAgenda();
  /** Las reuniones del jugador (Fase 34): las aplica el motor. */
  const reuniones = {
    partida: partida!,
    decidir: (accion: AccionReunion) => motor?.enviar({ tipo: 'reunion', accion }),
    verAgenda: (fecha: string) => {
      mirarDia(fecha === partida!.fecha ? null : fecha);
      void abrirElemento('reuniones', 'agenda');
    },
    abrirHecho: (hecho: Acontecimiento) => abrirNoticia(hecho),
  };
  if (partida) prepararReuniones(reuniones);
  olvidarNombramientos();
  olvidarPresidencia();
  olvidarAsesores();
  olvidarAcciones();
  mirarUltimoInforme();
  if (motor && partida) {
    prepararRespuestas({
      partida,
      enviar: (orden) => {
        motor.enviar(orden);
        if (orden.tipo === 'ayudar') reproducir('ayudaEnviada');
        else if (orden.tipo === 'responder') {
          const { opcion = '' } = orden.respuesta;
          reproducir(SONIDO_RESPUESTA[opcion] ?? 'presupuestoAprobado');
        }
      },
      // (Lo que se responde en la propia ventana ya tiene ahí sus salidas.)
      verMas: (hecho) =>
        hecho.pais === partida.jugador.paisId && accionPosible(hecho) !== 'responder'
          ? accionDe({ hecho })
          : undefined,
      verEnElMapa: (hecho) => {
        const mudanza = mudanzaDe(hecho);
        if (mudanza?.de && mudanza.a) {
          // (El viaje de la empresa, con los dos países a la vista.)
          cerrarDespacho(true);
          mapa.seleccionar(null);
          mudanzas?.mostrar(hecho);
          mapa.encuadrarEnlaces(mudanza.de, [mudanza.a]);
          reproducir(mudanza.clase === 'llega' ? 'llegaInversion' : 'seVaEmpresa');
          return;
        }
        if (mudanza) mudanzas?.mostrar(hecho);
        const lugar = claseDe(hecho.tipo) === 'decision' ? null : lugarDe(hecho);
        mapa.irA(
          lugar
            ? { tipo: 'ciudad', nombre: lugar.nombre, pais: lugar.pais }
            : { tipo: 'pais', id: hecho.pais },
        );
      },
      verContagio: (hecho) => {
        const lugar = lugarDe(hecho);
        const flujos = flujosDe(hecho);
        if (!lugar || flujos.length === 0) return;
        // Con el mapa a la vista: ni el despacho ni la ficha del país delante.
        cerrarDespacho(true);
        mapa.seleccionar(null);
        contagio?.mostrar(hecho);
        mapa.encuadrarEnlaces(
          lugar,
          flujos.map(({ pais }) => pais),
        );
        reproducir(hecho.contagia ? 'contagio' : 'huidaEnElMapa');
      },
      verAccion,
    });
    motor.alRecibir = (mensaje) => {
      if (mensaje.tipo === 'suceso') {
        atenderSuceso(mensaje.suceso, mensaje.pausado);
        return;
      }
      if (mensaje.tipo === 'partida') {
        // (Los avisos los lleva la pantalla: se guardan con la copia del motor. Tarea f30-t2.)
        mensaje.partida.avisos = partida.avisos;
        mensaje.partida.informeVisto = partida.informeVisto;
        // Al empezar cada mes, el guardado automático y la economía nueva de cada país (tarea
        // f15-t3); o la partida pedida para guardarla.
        if (mensaje.motivo === 'mes') {
          ponerElMes(partida, mensaje.partida);
          refrescarEconomiaEnVivo();
          refrescarPresupuestoEnVivo();
          refrescarEditoresPresupuesto();
          refrescarPresupuestosMinisterio();
          refrescarDeudaTesoro();
          refrescarImpuestos();
          refrescarParlamento();
          refrescarBancoCentral();
          refrescarMoneda();
          refrescarBancos();
          refrescarBolsa();
          refrescarIndicadores();
          if (capa && (DE_LA_PARTIDA.has(capa.id) || esCampoVivo(capa.campo))) pintarCapa();
          refrescarResumenes();
          refrescarLateral();
          contarInforme();
          void guardarAutomatico(mensaje.partida);
        } else if (mensaje.peticion !== undefined) {
          esperando.get(mensaje.peticion)?.(mensaje.partida);
          esperando.delete(mensaje.peticion);
        }
        return;
      }
      if (mensaje.tipo === 'banco') {
        // Lo que acaba de decidir sobre los tipos de interés (tarea f26-t2).
        partida.politicaMonetaria = mensaje.politica;
        partida.bancos = { ...partida.bancos, [mensaje.id]: mensaje.banco };
        if (mensaje.monedas) partida.monedas = mensaje.monedas;
        partida.monedasPropias = mensaje.monedasPropias;
        partida.salidas = mensaje.salidas;
        Object.assign(partida.paises[partida.jugador.paisId]!, mensaje.propio);
        barraPartida?.actualizar(partida);
        refrescarBancoCentral();
        refrescarMoneda();
        refrescarLateral();
        return;
      }
      if (mensaje.tipo === 'banca') {
        // Lo que acaba de decidir sobre sus bancos (Fase 28).
        const propio = partida.paises[partida.jugador.paisId]!;
        Object.assign(propio, mensaje.propio, { banca: mensaje.banca });
        const { otro } = mensaje;
        const suyo = otro && partida.paises[otro.pais];
        if (suyo) Object.assign(suyo, { banca: otro.banca, bolsa: otro.bolsa });
        barraPartida?.actualizar(partida);
        refrescarBancos();
        refrescarBolsa();
        refrescarLateral();
        return;
      }
      if (mensaje.tipo === 'gobierno') {
        // Lo que acaba de decidir sobre su Gobierno (Fase 29).
        const enTramite = (): TramiteImpuestos[] =>
          impuestosEnTramite(partida.paises[partida.jugador.paisId]?.gabinete);
        const antes = new Set(enTramite().map(({ id }) => id));
        Object.assign(partida.paises[partida.jugador.paisId]!, mensaje.propio);
        Object.assign(partida, mensaje.exterior);
        // (Una ley de impuestos que se acaba de registrar: tarea f34-a2.)
        for (const { id, cambios, vota } of enTramite()) {
          if (!antes.has(id)) impuestosPresentados({ cambios, vota });
        }
        if (mensaje.otro) {
          Object.assign(partida.paises[mensaje.otro.pais] ?? {}, mensaje.otro.estado);
        }
        barraPartida?.actualizar(partida);
        refrescarParlamento();
        refrescarDeudaTesoro();
        refrescarPresupuestosMinisterio();
        refrescarResumenes();
        refrescarLateral();
        // (Si acaba de empezar una reunión, su ventana: tarea f34-t2.)
        abrirReunion(reuniones);
        return;
      }
      if (mensaje.tipo === 'epidemias') {
        // Una semana más de epidemia (Fase 40): el mapa y su pestaña.
        partida.epidemias = mensaje.epidemias;
        partida.epidemiasPasadas = mensaje.pasadas;
        Object.assign(partida.paises[partida.jugador.paisId]!, mensaje.propio);
        if (capa?.campo === 'contagios') pintarCapa();
        propagacion?.refrescar();
        refrescarEpidemias();
        return;
      }
      if (mensaje.tipo === 'organizaciones') {
        // Se ha propuesto o se ha votado algo en una organización (Fase 61).
        Object.assign(partida, mensaje.mundo);
        if (capa?.id === 'alianzas') pintarCapa();
        mirarAdhesiones();
        refrescarResumenes();
        return;
      }
      if (mensaje.tipo === 'fin') {
        // Ha caído el Gobierno: se acaba la partida (tareas f31-t2 y f31-t3).
        partida.fin = mensaje.fin;
        if (avisoAbierto()) cerrarAviso();
        contarFin();
        return;
      }
      if (mensaje.tipo === 'noticias') {
        // Lo que acaba de pasar en el mundo (Fase 23), al historial de cada país.
        // (Los que ya estaban traen lo que ha cambiado.)
        quitarDecididas(mensaje.hechos);
        for (const hecho of mensaje.hechos) {
          const estado = partida.paises[hecho.pais];
          if (!estado) continue;
          const historial = estado.historial ?? [];
          const antes = historial.find((h) => h.id === hecho.id);
          estado.historial = antes
            ? historial.map((h) => (h === antes ? hecho : h))
            : [...historial, hecho];
          contarEmergencia(hecho, antes);
          if (!antes) contarBanco(hecho);
        }
        Object.assign(partida.paises[partida.jugador.paisId]!, mensaje.propio);
        const contar = (): void => {
          if (!elemento.isConnected) return;
          barraPartida?.actualizar(partida);
          refrescarRespuesta(mensaje.hechos);
          franja?.llegan(mensaje.hechos);
          refrescarNoticias();
          refrescarParlamento();
          refrescarBancoCentral();
          refrescarMoneda();
          refrescarIndicadores();
          refrescarMarcas();
          refrescarLateral();
        };
        const votaciones = mensaje.hechos.filter(
          (h) => h.votacion && h.pais === partida.jugador.paisId,
        );
        // (Una votación propia se cuenta cuando acaba el recuento: antes no se sabe el resultado.)
        if (votaciones.length > 0) {
          void (async () => {
            for (const votacion of votaciones) await contarVotacion(votacion);
            contar();
          })();
        } else contar();
        return;
      }
      // Un día nuevo o efectos distintos cambian lo que dice «Efectos en curso» (tarea f13-t2).
      const otroDia = partida.fecha !== mensaje.fecha;
      const cambian =
        otroDia || JSON.stringify(partida.efectos) !== JSON.stringify(mensaje.efectos);
      partida.fecha = mensaje.fecha;
      partida.hora = mensaje.hora;
      partida.efectos = mensaje.efectos;
      ultimaFraccion = mensaje.fraccion;
      recibidoEn = performance.now();
      velocidadMotor = mensaje.velocidad;
      barraPartida?.actualizar(partida);
      if (cambian) {
        refrescarElemento('efectos');
        avanzarAcciones(partida.fecha);
        if (otroDia) refrescarDiarias();
      }
      if (animacion === null) animar();
    };
    // El modo de prueba, solo en una partida que empieza (no al cargar una guardada).
    const enPrueba = modoPrueba() && partida.fecha === FECHA_INICIO && partida.hora === HORA_INICIO;
    if (enPrueba) sucesosDePrueba(partida);
    motor.enviar({
      tipo: 'empezar',
      partida,
      cargaPruebaMs: cargaDePrueba(),
      // Pausa automática ante sucesos importantes (tarea f13-t3, opción de Ajustes).
      pausaAutomatica: leerAjuste('pausaSucesos'),
      // Y qué se hace con cada tipo de aviso (tarea f30-t2).
      avisos: preferenciasAvisos(),
    });
    if (enPrueba && !deEpidemia()) programarPrueba(motor, partida);
  }
  /** El resultado de una votación propia: queda pendiente lo aprobado y se enseña (tarea f24-t3). */
  async function contarVotacion(hecho: Acontecimiento): Promise<void> {
    const votacion = hecho.votacion!;
    const nivel = partida?.paises[hecho.pais]?.economia?.nivelRenta;
    if (nivel && votacion.aprobada) anotarOrdenados(hecho.fecha, nivel, votacion.cambios);
    // (Un decreto vale en el momento y se enseña siempre. Lo que se vota llega en su fecha: según lo que
    // se haya elegido para los avisos, tarea f30-t2.)
    const alMomento = votacion.decreto && !votacion.ley;
    const cuenta = alMomento ? 'para' : nivelDe(preferenciasAvisos(), 'parlamento', true);
    const suceso = sucesoDe(hecho, `votacion-${hecho.id}`, hecho.fecha, 'evento');
    if (cuenta === 'para') {
      anotarAviso(suceso, { tipo: 'parlamento', grave: true });
      await mostrarVotacion(hecho, nivel, { contar: true }).fin;
    } else {
      contarAviso(suceso, {
        tipo: 'parlamento',
        grave: true,
        sonido: votacion.aprobada ? 'votacionGanada' : 'votacionPerdida',
        accion: {
          texto: t('juego.avisos.verVotacion'),
          alPulsar: () => mostrarVotacion(hecho, nivel, { contar: true }),
        },
      });
    }
    if (alMomento) impuestosPresentados(votacion);
  }
  function abrirVotacion(hecho: Acontecimiento): void {
    // (Desde cuándo vale cada cambio, solo en el propio: la IA los aplica en enero.)
    const propio = hecho.pais === partida?.jugador.paisId;
    mostrarVotacion(hecho, propio ? partida?.paises[hecho.pais]?.economia?.nivelRenta : undefined);
  }
  /** Una tarjeta para el que pide ayuda y otra con el balance de las propias (tarea f23-t3). */
  function contarEmergencia(hecho: Acontecimiento, antes: Acontecimiento | undefined): void {
    if (!partida || !hecho.emergencia) return;
    const propia = hecho.pais === partida.jugador.paisId;
    const region = (id: string) => partida.paises[id]?.mercado?.region;
    const pide =
      !antes &&
      hecho.emergencia.pedida &&
      accionPosible(hecho) === 'ayudar' &&
      (hecho.intensidad === 5 || region(hecho.pais) === region(partida.jugador.paisId));
    const acaba =
      propia &&
      hecho.emergencia.cerrada &&
      // (De los refugiados, solo si acaba el plazo sin decidir: tarea f35-t4.)
      (hecho.emergencia.necesidad > 0 || (hecho.refugiados && !hecho.emergencia.opcion)) &&
      antes !== undefined &&
      !antes.emergencia?.cerrada;
    if (!pide && !acaba) return;
    contarAviso(
      sucesoDe(
        hecho,
        `${pide ? 'pide' : 'balance'}-${hecho.id}`,
        pide ? hecho.fecha : hecho.emergencia.limite,
        'evento',
      ),
      {
        tipo: pide ? 'paises' : tipoDelHecho(hecho, partida.jugador.paisId),
        grave: false,
        sonido: pide ? 'pidenAyuda' : null,
        accion: {
          etiqueta: pide
            ? t('juego.respuesta.pide', { pais: nombreDe(hecho.pais) })
            : t('juego.respuesta.balance'),
          texto: t(pide ? 'juego.respuesta.ayudar' : 'juego.respuesta.ver'),
          alPulsar: () => abrirRespuesta(hecho.pais, hecho.id),
        },
      },
    );
  }
  /**
   * El banco que fija los tipos del jugador los cambia, estrena gobernador o crea dinero: una tarjeta
   * con su sonido, que lleva a Economía › Banco central (tarea f26-t4).
   */
  function contarBanco(hecho: Acontecimiento): void {
    if (!partida) return;
    const { paisId } = partida.jugador;
    const suyo =
      hecho.pais === paisId || (hecho.moneda ?? hecho.banco)?.id === bancoDelPais(paisId, partida);
    const seCuentan = [
      'tiposSuben',
      'tiposBajan',
      'gobernadorNuevo',
      'monedaHundida',
      'salidaUnion',
    ];
    if (!suyo || !seCuentan.includes(hecho.tipo)) return;
    const sonido: Efecto | null = hecho.moneda
      ? hecho.tipo === 'salidaUnion'
        ? 'monedaNueva'
        : 'monedaBaja'
      : hecho.tipo === 'gobernadorNuevo'
        ? null
        : (hecho.tipo as 'tiposSuben' | 'tiposBajan');
    contarAviso(sucesoDe(hecho, `banco-${hecho.id}`, hecho.fecha, 'economia'), {
      tipo: 'moneda',
      grave: false,
      sonido,
      accion: hecho.moneda ? verMoneda : verBanco,
    });
  }
  /** Un suceso que pone la pantalla con algo que ha pasado. */
  const sucesoDe = (
    hecho: Acontecimiento,
    id: string,
    fecha: string,
    origen: Suceso['origen'],
  ): Suceso => ({
    id,
    titulo: '',
    texto: '',
    fecha,
    hora: partida?.hora ?? 0,
    importante: false,
    origen,
    hecho,
  });
  interface ComoContar {
    tipo: TipoAviso | null;
    grave: boolean;
    sonido: Efecto | null;
    accion?: AccionAviso;
    /** El motor ya ha parado la partida por él. */
    pausado?: boolean;
  }
  /** Guarda un aviso en el centro de notificaciones (tarea f30-t2). */
  function anotarAviso(
    suceso: Suceso,
    { tipo, grave, accion }: Pick<ComoContar, 'tipo' | 'grave' | 'accion'>,
  ): void {
    if (!partida || !tipo) return;
    const { titulo, texto } = traducirSuceso(suceso);
    const { hecho, asesor } = suceso;
    partida.avisos = guardarAviso(partida.avisos, {
      id: suceso.id,
      tipo,
      grave,
      fecha: suceso.fecha,
      titulo: accion?.etiqueta ? `${accion.etiqueta}: ${titulo}` : titulo,
      texto,
      icono: iconoDelSuceso(suceso),
      ...(accion?.ir ? { ir: accion.ir } : {}),
      ...(hecho ? { hecho: { pais: hecho.pais, id: hecho.id } } : {}),
      ...(asesor ? { asesor: asesor.id } : {}),
    });
    refrescarResumenes();
    barraPartida?.ponerAvisos(sinLeer(partida.avisos));
  }
  /** Cuenta un aviso como haya elegido el jugador: parando, en una tarjeta o solo guardándolo. */
  function contarAviso(suceso: Suceso, como: ComoContar): void {
    const nivel = como.pausado ? 'para' : nivelDe(preferenciasAvisos(), como.tipo, como.grave);
    if (nivel === 'nada') return;
    anotarAviso(suceso, como);
    if (nivel === 'guarda') return;
    const para =
      como.pausado || (nivel === 'para' && leerAjuste('pausaSucesos') && !avisoAbierto());
    if (!para) {
      if (como.sonido) reproducir(como.sonido);
      mostrarAlertaEconomica(suceso, como.accion);
      return;
    }
    // (Lo que cuenta la pantalla, y no el motor, para la partida desde aquí.)
    if (!como.pausado) motor?.enviar({ tipo: 'velocidad', velocidad: 0 });
    alPararse();
    if (como.sonido) reproducir(como.sonido);
    mostrarAvisoSuceso({
      suceso: traducirSuceso(suceso),
      accion: como.accion,
      // «Seguir»: a la velocidad que llevaba (suena como al quitar la pausa).
      alSeguir: () => {
        if (tiempo && tiempo.velocidad === 0) tiempo.alternarPausa();
      },
      alCerrar: () => reproducir('cerrar'),
    });
  }
  /** Abre el informe del último mes (tarea f30-t3). */
  function abrirInforme(): void {
    mirarUltimoInforme();
    void abrirElemento('informe', 'mensual');
    refrescarResumenes();
  }
  /** Hay un informe nuevo: un punto en su botón y, si se ha pedido, una tarjeta o se abre solo. */
  function contarInforme(): void {
    if (!partida || !informeSinVer(partida)) return;
    const { leves } = preferenciasAvisos().informe;
    if (leves === 'nada') return;
    barraPartida?.ponerInforme(true);
    const mes = mesesConInforme(partida)[0]!;
    if (leves === 'para' && leerAjuste('pausaSucesos') && !avisoAbierto()) {
      motor?.enviar({ tipo: 'velocidad', velocidad: 0 });
      alPararse();
      reproducir('informeNuevo');
      abrirInforme();
    } else if (leves !== 'guarda') {
      reproducir('informeNuevo');
      mostrarAlertaEconomica(
        {
          id: `informe-${mes}`,
          titulo: t('juego.informe.tarjeta', { mes: nombreDelMes(mes) }),
          texto: titularDelInforme(informeDe(partida, mes)!),
          fecha: partida.fecha,
          hora: partida.hora,
          importante: false,
          origen: 'economia',
        },
        {
          etiqueta: t('juego.informe.etiqueta'),
          texto: t('juego.informe.ver'),
          alPulsar: abrirInforme,
        },
      );
    }
  }
  /** La partida se ha parado sola: se refleja en los controles. */
  function alPararse(): void {
    velocidadMotor = 0;
    tiempo?.reflejarVelocidad(0);
    barraPartida?.marcarPausa(true);
    atenuarMusica(true);
  }
  /** Abre aquello a lo que lleva un aviso guardado. */
  const hechoDelAviso = ({ hecho }: AvisoGuardado): Acontecimiento | undefined =>
    hecho && partida?.paises[hecho.pais]?.historial?.find(({ id }) => id === hecho.id);
  function abrirAviso(aviso: AvisoGuardado): void {
    if (aviso.asesor) abrirAvisoDeAsesor(aviso.asesor);
    const hecho = hechoDelAviso(aviso);
    if (aviso.ir) {
      const [cual, pestana] = aviso.ir.split('/');
      void abrirElemento(cual!, pestana);
    } else if (hecho) abrirNoticia(hecho);
  }
  const verConsejo = {
    texto: t('juego.consejo.ver'),
    ir: 'consejo/orden',
    alPulsar: () => void abrirElemento('consejo', 'orden'),
  };
  const verAgenda = {
    texto: t('juego.reuniones.agenda.ver'),
    ir: 'reuniones/agenda',
    alPulsar: () => void abrirElemento('reuniones', 'agenda'),
  };
  const verMinistros = {
    texto: t('juego.gobierno.verMinistros'),
    ir: 'consejo/ministros',
    alPulsar: () => void abrirElemento('consejo', 'ministros'),
  };
  const verMoneda = {
    texto: t('juego.moneda.ver'),
    ir: 'economia/moneda',
    alPulsar: () => void abrirElemento('economia', 'moneda'),
  };
  const verHuelgas = {
    texto: t('juego.huelgas.ver'),
    ir: 'trabajo/huelgas',
    alPulsar: () => void abrirElemento('trabajo', 'huelgas'),
  };
  const verEpidemias = {
    texto: t('juego.sanidad.epidemias.ver'),
    ir: 'sanidad/epidemias',
    alPulsar: () => void abrirElemento('sanidad', 'epidemias'),
  };
  /** El sector que se ha parado o al que le faltan piezas (Fase 52). */
  const verSector = (rama: Rama) => ({
    texto: t('juego.ramas.pantalla.ver'),
    ir: 'sectores/sector',
    alPulsar: () => {
      mirarSectores(partida!, partida!.jugador.paisId, rama);
      void abrirElemento('sectores', 'sector');
    },
  });
  const verPlanes = {
    texto: t('juego.industria.ver'),
    ir: 'sectores/planes',
    alPulsar: () => void abrirElemento('sectores', 'planes'),
  };
  /** La empresa de la noticia, si sigue abierta (Fase 54). */
  const verEmpresa = ({ nombre }: { nombre?: string }, crisis: boolean) => ({
    texto: t(`juego.empresas.${crisis ? 'verCrisis' : 'ver'}`),
    ir: 'sectores/empresas',
    alPulsar: () => {
      const { lista = [] } = partida!.paises[partida!.jugador.paisId]?.empresas ?? {};
      mirarEmpresa(partida!, lista.find((e) => e.nombre === nombre)?.id);
      void abrirElemento('sectores', 'empresas');
    },
  });
  /** La inversión de fuera y las fusiones (Fase 55). */
  const verInversion = (que: 'ver' | 'verOferta' | 'verOperacion') => ({
    texto: t(`juego.inversores.${que}`),
    ir: 'sectores/inversion',
    alPulsar: () => void abrirElemento('sectores', 'inversion'),
  });
  /** El comercio con un país (Fase 56). */
  const verComercio = ({ tipo, comercio }: Acontecimiento) => {
    const mercados = tipo === 'misionComercial' || tipo === 'seguroExportacion';
    return {
      texto: t(`juego.comercio.${mercados ? 'verMercados' : 'verSocio'}`),
      ir: mercados ? 'politicaComercial/mercados' : 'comercio/socio',
      alPulsar: () => {
        mirarComercio(partida!, { socio: comercio?.con });
        if (mercados) void abrirElemento('politicaComercial', 'mercados');
        else void abrirElemento('comercio', 'socio');
      },
    };
  };
  /** Los contratos con otros países (Fase 57). */
  const verContratos = {
    texto: t('juego.contratos.ver'),
    ir: 'comercio/contratos',
    alPulsar: () => void abrirElemento('comercio', 'contratos'),
  };
  const DE_RESERVAS: readonly string[] = ['reservaCompra', 'reservaVende', 'reservaSuelta'];
  const verEncargo = (cual: string): typeof verContratos => ({
    texto: t('juego.encargos.ver'),
    ir: 'comercio/encargos',
    alPulsar: () => {
      mirarEncargo(partida!, cual);
      void abrirElemento('comercio', 'encargos');
    },
  });
  const verAduanas = {
    texto: t('juego.aduanas.ver'),
    ir: 'rutas/aduanas',
    alPulsar: () => void abrirElemento('rutas', 'aduanas'),
  };
  const verTiendas = {
    texto: t('juego.tiendas.ver'),
    ir: 'tiendas/tiendas',
    alPulsar: () => void abrirElemento('tiendas', 'tiendas'),
  };
  const verMarca = (bien: BienDeSector): typeof verContratos => ({
    texto: t('juego.marcas.ver'),
    ir: 'politicaComercial/marcas',
    alPulsar: () => {
      mirarMarca(partida!, bien);
      void abrirElemento('politicaComercial', 'marcas');
    },
  });
  const verReservas = {
    texto: t('juego.reservas.ver'),
    ir: 'comercio/reservas',
    alPulsar: () => void abrirElemento('comercio', 'reservas'),
  };
  const verLimites = {
    texto: t('juego.limites.ver'),
    ir: 'politicaComercial/exportaciones',
    alPulsar: () => void abrirElemento('politicaComercial', 'exportaciones'),
  };
  const verRutas = (paso: Paso) => ({
    texto: t('juego.rutas.ver'),
    ir: 'rutas/rutas',
    alPulsar: () => {
      mirarPaso(partida!, paso);
      void abrirElemento('rutas', 'rutas');
    },
  });
  /** Las relaciones con otro país, o la imagen del propio (Fase 58). */
  const verDiplomacia = ({ tipo, imagen }: Acontecimiento) => {
    const suya = /^(imagen|campanaImagen)/.test(tipo);
    return {
      texto: t(`juego.diplomacia.${suya ? 'verImagen' : 'ver'}`),
      ir: `diplomacia/${suya ? 'imagen' : 'pais'}`,
      alPulsar: () => {
        if (imagen?.con) mirarRelacion(partida!, imagen.con);
        void abrirElemento('diplomacia', suya ? 'imagen' : 'pais');
      },
    };
  };
  /** Lo que se sabe de un país y los agentes que hay en él (Fase 60). */
  const verSecretos = (
    tipo: Acontecimiento['tipo'],
    { con, operacion }: NonNullable<Acontecimiento['secretos']>,
  ) => {
    const contra = DE_CONTRAESPIONAJE.has(tipo);
    const pestana = contra ? 'contra' : operacion ? 'operaciones' : 'redes';
    return {
      texto: t(`juego.secretos.${contra ? 'verContra' : operacion ? 'verOperaciones' : 'ver'}`),
      ir: `secretos/${pestana}`,
      alPulsar: () => {
        if (con) mirarRelacion(partida!, con);
        if (operacion && !contra) mirarOperacion(operacion);
        void abrirElemento('secretos', pestana);
      },
    };
  };
  /** Lo que se puede hacer con otro país, o las cumbres (Fase 59). */
  const PESTANA_DE: Partial<Record<Acontecimiento['tipo'], 'presion' | 'conflictos'>> = {
    ...{ ayudaPais: 'presion', ayudaPedida: 'presion', deudaPerdonada: 'presion' },
    ...{ tension: 'presion', tensionCede: 'presion', relacionesVuelven: 'presion' },
    ...{ reconoceEstado: 'conflictos', mediaConflicto: 'conflictos' },
  };
  const verConOtros = (
    { con, tema, pacto, pide }: NonNullable<Acontecimiento['diplomacia']>,
    tipo: Acontecimiento['tipo'],
  ) => {
    const pestana = PESTANA_DE[tipo] ?? (tema ? 'cumbres' : pacto || pide ? 'pactos' : 'acciones');
    const seccion = pestana === 'acciones' || pestana === 'cumbres' ? 'diplomacia' : 'pactos';
    const ver = {
      ...{ cumbres: 'verCumbres', pactos: 'verPactos', acciones: 'verAcciones' },
      ...{ presion: 'verPresion', conflictos: 'verConflictos' },
    } as const;
    return {
      texto: t(`juego.diplomacia.${ver[pestana]}`),
      ir: `${seccion}/${pestana}`,
      alPulsar: () => {
        if (con && !tema) mirarRelacion(partida!, con);
        if (con && tipo === 'reconoceEstado') mirarEstado(partida!, con);
        void abrirElemento(seccion, pestana);
      },
    };
  };
  /** Lo que se vota o está en vigor en una organización (Fase 61). */
  const verOrganizacion = (
    tipo: Acontecimiento['tipo'],
    { id, org, tipo: que, sale }: HechoOrg,
  ) => {
    // (Lo aprobado que se queda un tiempo, en «En vigor».)
    const queda = sale && que !== 'condena' && que !== 'ayuda' && que !== 'levanta';
    const pestana = queda || /^(misionPaz|cedeOrg)$/.test(tipo) ? 'vigor' : 'votaciones';
    return {
      texto: t(`juego.organizaciones.${pestana === 'vigor' ? 'verVigor' : 'verVotaciones'}`),
      ir: `organizaciones/${pestana}`,
      alPulsar: () => {
        mirarPropuesta(partida!, id);
        mirarOrg(partida!, org);
        void abrirElemento('organizaciones', pestana);
      },
    };
  };
  const verAranceles = {
    texto: t('juego.aranceles.ver'),
    ir: 'politicaComercial/politica',
    alPulsar: () => void abrirElemento('politicaComercial', 'politica'),
  };
  const verTratados = {
    texto: t('juego.tratados.ver'),
    ir: 'politicaComercial/tratados',
    alPulsar: () => void abrirElemento('politicaComercial', 'tratados'),
  };
  const verBanco = {
    texto: t('juego.banco.ver'),
    ir: 'economia/banco',
    alPulsar: () => void abrirElemento('economia', 'banco'),
  };
  /** El sonido de un suceso: el de su alerta, el de su clase (tarea f23-t4) o la campanada. */
  function sonidoDe({ alerta, hecho, asesor, solicitud }: Suceso): Efecto {
    if (solicitud) return 'reunionPeticion';
    if (alerta) return SONIDO_ALERTA[alerta.tipo];
    if (asesor) return asesor.grave ? 'avisoAsesorGrave' : 'avisoAsesor';
    if (hecho?.accion && hecho.resultado === 'mal') return 'accionFallida';
    const propio = hecho && sonidoDelHecho(hecho);
    if (propio) return propio;
    const clase = hecho && claseDe(hecho.tipo);
    return clase && clase !== 'decision' ? SONIDO_CLASE[clase] : 'aviso';
  }
  /** Con un terremoto o un volcán graves en casa, el mapa tiembla un instante (tarea f23-t4). */
  function temblar({ hecho }: Suceso): void {
    if (!hecho || hecho.intensidad < 3 || !['terremoto', 'volcan'].includes(hecho.tipo)) return;
    const fuerza = hecho.intensidad - 1;
    void animarElemento(
      lienzo,
      [0, 1, -0.8, 0.7, -0.5, 0.3, -0.15, 0].map((x, i) => ({
        translate: `${x * fuerza}px ${(i % 2 ? -0.6 : 0.6) * Math.abs(x) * fuerza}px`,
      })),
      620,
    );
  }
  /** En un apagón propio, el mapa se queda a oscuras un instante (tarea f46-t3). */
  function parpadear({ hecho }: Suceso): void {
    if (hecho?.tipo !== 'apagon') return;
    const queda = hecho.intensidad >= 3 ? 0.12 : 0.4;
    void animarElemento(
      lienzo,
      [1, queda, 0.85, queda, queda, queda + 0.3, queda, 1].map((n) => ({
        filter: `brightness(${n})`,
      })),
      1500,
    );
  }
  /** Lo que se puede hacer ante un suceso propio: abrir su ventana (tarea f23-t3). */
  function accionDe({
    hecho,
    asesor,
    alerta,
    solicitud,
  }: Pick<Suceso, 'hecho' | 'asesor' | 'alerta' | 'solicitud'>): AccionAviso | undefined {
    if (alerta) {
      const ir = DE_LA_DEUDA.has(alerta.tipo)
        ? `${elementoDeMinisterio('economia')}/deuda`
        : 'economia/indicadores';
      const [cual, pestana] = ir.split('/');
      return {
        texto: t('juego.avisos.ver'),
        ir,
        alPulsar: () => void abrirElemento(cual!, pestana),
      };
    }
    if (asesor) {
      return {
        texto: t('juego.asesores.ver'),
        ir: 'consejo/asesores',
        alPulsar: () => {
          abrirAvisoDeAsesor(asesor.id);
          void abrirElemento('consejo', 'asesores');
        },
      };
    }
    if (hecho && partida && esDeFirma(hecho)) {
      return {
        texto: t('juego.reuniones.firma.ver'),
        alPulsar: () => mostrarFirma(partida, hecho),
      };
    }
    if (solicitud || hecho?.reunion) return verAgenda;
    if (hecho?.tipo === 'propuesta' || hecho?.tipo === 'choque') return verConsejo;
    if (hecho?.ministros && !hecho.votacion) return verMinistros;
    if (hecho?.tipo === 'huelgaConvocada') return verHuelgas;
    if (hecho?.epidemia) return verEpidemias;
    if (hecho?.ramas && partida) return verSector(hecho.ramas.rama);
    if (hecho?.industria && !hecho.votacion) return verPlanes;
    if (hecho?.empresa && DE_INVERSION.has(hecho.tipo)) {
      const { proyecto, operacion } = partida?.paises[partida.jugador.paisId]?.inversores ?? {};
      if (hecho.tipo === 'proyectoLlega' && proyecto) return verInversion('verOferta');
      if (/^(fusion|compra)Pedida$/.test(hecho.tipo) && operacion)
        return verInversion('verOperacion');
      return verInversion('ver');
    }
    if (hecho?.imagen && partida) return verDiplomacia(hecho);
    if (hecho?.secretos && partida) return verSecretos(hecho.tipo, hecho.secretos);
    if (hecho?.diplomacia?.miembro && partida) {
      const { org } = hecho.diplomacia.miembro;
      return {
        texto: t('juego.organizaciones.verPertenencia'),
        ir: 'organizaciones/entrar',
        alPulsar: () => {
          mirarOrg(partida!, org);
          void abrirElemento('organizaciones', 'entrar');
        },
      };
    }
    const { fondos, gasto, defensa, credito } = hecho?.diplomacia ?? {};
    if ((fondos || gasto || defensa || credito) && partida)
      return {
        texto: t('juego.organizaciones.verObligaciones'),
        ir: 'organizaciones/obligaciones',
        alPulsar: () => {
          mirarOrg(partida!, defensa?.org ?? (credito ? 'bancoMundial' : 'ue'));
          void abrirElemento('organizaciones', 'obligaciones');
        },
      };
    if (hecho?.diplomacia?.eleccion && partida) {
      const { org } = hecho.diplomacia.eleccion;
      return {
        texto: t('juego.organizaciones.verCargos'),
        ir: 'organizaciones/cargos',
        alPulsar: () => {
          mirarEleccion(partida!, org);
          void abrirElemento('organizaciones', 'cargos');
        },
      };
    }
    if (hecho?.diplomacia?.organizacion && partida)
      return verOrganizacion(hecho.tipo, hecho.diplomacia.organizacion);
    if (hecho?.diplomacia && hecho.pais === partida?.jugador.paisId)
      return verConOtros(hecho.diplomacia, hecho.tipo);
    if (hecho?.comercio?.paso) return verRutas(hecho.comercio.paso);
    if (hecho && DE_RESERVAS.includes(hecho.tipo)) return verReservas;
    if (hecho?.tiendas && !hecho.votacion) return verTiendas;
    if (hecho?.comercio?.aduanas) return verAduanas;
    if (hecho?.comercio?.marca) return verMarca(hecho.comercio.marca.bien);
    if (hecho?.comercio?.encargo) return verEncargo(hecho.comercio.encargo.id);
    if (hecho?.tipo.startsWith('limite')) return verLimites;
    if (hecho?.comercio?.contrato || hecho?.comercio?.bien) return verContratos;
    if (hecho?.comercio?.tratado || hecho?.comercio?.sancion) return verTratados;
    if (hecho?.comercio?.grupo) return verAranceles;
    if (hecho?.comercio && partida) return verComercio(hecho);
    if (hecho?.empresa && !hecho.votacion)
      return verEmpresa(hecho.empresa, hecho.tipo === 'empresaEnCrisis');
    // (Un ciberataque sin resolver, o una red móvil que espera sus frecuencias: Fase 48.)
    const espera = partida && hecho ? loQueEsperaInternet(partida, hecho) : null;
    if (partida && espera) {
      return {
        texto: t('juego.internet.espera.decidir'),
        alPulsar: () => {
          mirarInternet(partida, espera);
          abrirElemento('infraestructuras', 'internet');
        },
      };
    }
    // (Una región sin agua: Fase 49.)
    const seca = partida && hecho ? loQueEsperaAgua(partida, hecho) : null;
    if (partida && seca) {
      return {
        texto: t('juego.agua.decidir'),
        alPulsar: () => {
          mirarAgua(partida, 'regiones', seca.region);
          abrirElemento('infraestructuras', 'agua');
        },
      };
    }
    if (hecho?.moneda) return verMoneda;
    if (hecho?.banco && !hecho.votacion) return verBanco;
    if (!hecho || accionPosible(hecho) !== 'responder') return undefined;
    return {
      texto: t('juego.respuesta.responder'),
      alPulsar: () => abrirRespuesta(hecho.pais, hecho.id),
    };
  }
  /** Un suceso: si ha parado la partida, se avisa en una ventana en el centro (tarea f13-t3). */
  function atenderSuceso(sucesoMotor: Suceso, pausado: boolean): void {
    // (El día de una cita, la ventana de la reunión ya se ha abierto: tarea f34-a1.)
    if (sucesoMotor.cita) {
      alPararse();
      return;
    }
    // Las alertas económicas (tarea f16-t4) llevan su título, su texto y su sonido.
    const suceso = traducirSuceso(sucesoMotor);
    temblar(suceso);
    parpadear(suceso);
    if (pausado && suceso.decision) {
      alPararse();
      // La campanada del aviso (tarea f13-t4), o el sonido de la alerta, en lugar del de la pausa.
      reproducir(sonidoDe(suceso));
      void decidir(suceso, suceso.decision);
      return;
    }
    // De lo demás, el jugador elige cómo se cuenta cada cosa (tarea f30-t2).
    contarAviso(sucesoMotor, {
      ...clasificar(sucesoMotor, partida?.jugador.paisId ?? ''),
      sonido: sonidoDe(suceso),
      accion: accionDe(suceso),
      pausado,
    });
  }
  /**
   * Una decisión del jugador (tarea f18-t3; p. ej., ante una crisis de deuda, el rescate del FMI o
   * el impago). La partida está parada; con lo elegido, el motor lo aplica en el paso siguiente y
   * la partida sigue a la velocidad que llevaba. Si se cierra sin elegir, se queda en pausa y el
   * motor lo vuelve a preguntar el mes siguiente.
   */
  async function decidir(suceso: Suceso, decision: NonNullable<Suceso['decision']>): Promise<void> {
    const opcion = await pedirEleccion({
      titulo: suceso.titulo,
      texto: `${suceso.texto}

${t(`juego.decisiones.${decision.clave}.pregunta`)}`,
      // La primera es la prudente (en azul); las demás, arriesgadas (en rojo).
      respuestas: decision.opciones.map((id, indice) => ({
        id,
        texto: t(`juego.decisiones.${decision.clave}.${id}`),
        estilo: indice === 0 ? ('principal' as const) : ('peligro' as const),
      })),
    });
    if (opcion === null || !motor) return;
    motor.enviar({ tipo: 'decidir', clave: decision.clave, opcion });
    if (tiempo && tiempo.velocidad === 0) tiempo.alternarPausa();
  }
  // Los controles del tiempo (tarea f11-t3): la partida empieza en pausa.
  const tiempo = partida
    ? crearControlTiempo({
        alCambiarVelocidad: (velocidad, antes) => {
          // (Una partida acabada ya no avanza: se vuelve a contar el final.)
          if (partida.fin) {
            tiempo?.reflejarVelocidad(0);
            contarFin();
            return;
          }
          motor?.enviar({ tipo: 'velocidad', velocidad });
          reproducir(velocidad === 0 ? 'pausa' : antes === 0 ? 'seguir' : 'velocidad');
          barraPartida?.marcarPausa(velocidad === 0);
          // En pausa la música baja un poco (tarea f12-t3).
          atenuarMusica(velocidad === 0);
        },
      })
    : null;
  /** Capital del jugador (para la noche): llega con las ciudades del mapa. */
  let capitalPropia: { lat: number; lon: number } | null = null;
  /**
   * La sombra de la noche a la hora de la partida (si el jugador la quiere ver): en su capital,
   * de las 20:00 a las 7:00 todo el año (ajuste f11-a1).
   */
  const moverNoche = (fraccion = 0): void => {
    if (!partida || !leerAjuste('nocheMapa')) return;
    capitalPropia ??=
      mapa.listaCiudades.find(
        (c) => c.pais === partida.jugador.paisId && c.capital && c.capitalDe === null,
      ) ??
      mapa.listaCiudades.find((c) => c.pais === partida.jugador.paisId && c.capital) ??
      null;
    if (!capitalPropia) return;
    mapa.solDelJuego = seVeLaNoche(velocidadMotor || 1)
      ? solDelJuego(partida.hora + fraccion, capitalPropia)
      : null;
  };
  const alTeclearTiempo = (evento: KeyboardEvent): void => {
    tiempo?.alTeclear(evento);
  };
  if (tiempo) document.addEventListener('keydown', alTeclearTiempo);
  // Barra superior de la partida (tarea f10-t3): menú, país, fecha y hora con los controles del
  // tiempo, tesorería y popularidad. Las herramientas del mapa van en una fila debajo, a la
  // izquierda (en el mapa libre, arriba, junto a «Volver»).
  const barraPartida = partida
    ? crearBarraPartida({
        partida,
        alIrAlPais: () => {
          reproducir('boton');
          mapa.irA({ tipo: 'pais', id: partida.jugador.paisId });
          lienzo.focus({ preventScroll: true });
        },
        ...(tiempo ? { controles: tiempo.elemento } : {}),
        alAbrirInforme: () => {
          reproducir('pagina');
          abrirInforme();
        },
        alAbrirAgenda: () => {
          reproducir('boton');
          reuniones.verAgenda(partida.fecha);
        },
        proximasFechas: () =>
          proximasDe(partida, 3).map(({ desde, texto }) => `${formatearFecha(desde)}: ${texto}`),
        alAbrirAvisos: () => {
          reproducir('boton');
          void abrirElemento('noticias', 'notificaciones');
        },
      })
    : null;
  const herramientas = [botonSonido, selector.elemento, buscador.boton];
  const barra = barraPartida
    ? el('header', { class: 'mapa__barra mapa__barra--partida' }, volver, barraPartida.elemento)
    : el('div', { class: 'mapa__barra' }, volver, ...herramientas);
  const estado = el('p', { class: 'mapa__estado', role: 'status' }, t('juego.mapa.cargando'));
  const lienzo = el('div', {
    class: 'mapa__contenedor',
    role: 'application',
    tabindex: 0,
    'aria-label': t('juego.mapa.etiqueta'),
  });
  // El medidor siempre existe; se muestra u oculta (Ajustes, «?fps» o la tecla F).
  const medidor = el(
    'p',
    { class: 'mapa__fps', 'aria-hidden': 'true', hidden: !medidorActivo() },
    '— fps',
  );
  // Recuadro que sigue al ratón y panel del país seleccionado (tarea f4-t1).
  const recuadro = el('div', { class: 'ficha', 'aria-hidden': 'true', hidden: true });
  const panel = el('aside', {
    class: 'panel-pais',
    'aria-labelledby': 'panel-pais-titulo',
    'aria-live': 'polite',
    hidden: true,
  });
  // Leyenda de la capa de datos activa (Fase 6); la capa política no la necesita.
  const leyenda = el('aside', {
    class: 'leyenda',
    'aria-labelledby': 'leyenda-titulo',
    hidden: true,
  });
  // Brillo suave del agua (tarea f6-t4): una capa CSS animada encima del mapa, que no obliga a
  // redibujarlo. Con «reducir movimiento» no se ve (mapa.css).
  const brillo = el('div', {
    class: 'mapa__brillo',
    'aria-hidden': 'true',
    hidden: !leerAjuste('brilloAgua'),
  });
  // El carril de los apartados y el despacho (tarea f22-t1); en la partida lleva también las
  // herramientas del mapa.
  const carril = crearCarril(barraPartida ? herramientas : []);
  // Informes › Efectos en curso (tarea f13-t2), con los de la partida (o un aviso sin ella).
  ponerContenido('efectos', () => contenidoEfectosEnCurso(partida));
  /** El presupuesto de un país en la partida, con su economía y su tesorería (tarea f17-t4). */
  const fuentePresupuesto = (id: string) => {
    if (!partida) return null;
    const estado = partida.paises[id];
    return {
      presupuesto: estado?.presupuesto ?? null,
      economia: estado?.economia ?? null,
      tesoreria: estado?.tesoreria ?? 0,
      fecha: partida.fecha,
      mercado: estado?.mercado ?? null,
      popularidad: estado?.popularidad,
      camara: estado?.camara,
      gabinete: estado?.gabinete,
      reuniones: estado?.reuniones,
      // Para las previsiones (tarea f26-t1): el banco central que fija sus tipos.
      banco: partida.bancos?.[bancoDelPais(id, partida)],
      cambio: cambioPara(partida, id),
      banca: partida.paises[id]?.banca,
      quienGana: (cambios: readonly CambioPresupuesto[]) =>
        partida && preverGrupos(partida, id, { cambios }),
    };
  };
  /** Manda al motor lo que se decide; en el lateral del despacho sale enseguida como pendiente. */
  const ordenarCambios = (cambios: CambioPresupuesto[]): void => {
    motor?.enviar({ tipo: 'cambiosPresupuesto', cambios });
    queueMicrotask(refrescarLateral);
  };
  /** El cambio del presupuesto que hace la solución de un asesor (los impuestos van a votación). */
  const anotarCambioDelAviso = (id: string, cual: number): void => {
    const estado = partida?.paises[partida.jugador.paisId];
    const solucion = estado?.gabinete?.asesores?.avisos.find((x) => x.id === id)?.soluciones[cual];
    const cambio = solucion && solucion.tipo !== 'iva' ? cambioDe(partida!, solucion) : null;
    const nivel = estado?.economia?.nivelRenta;
    if (cambio && nivel) anotarOrdenados(partida!.fecha, nivel, [cambio]);
  };
  /** Los impuestos se llevan al Parlamento (tarea f24-t3): el motor los vota y cuenta el resultado. */
  const votarCambios = (cambios: CambioPresupuesto[]): void =>
    motor?.enviar({ tipo: 'votarImpuestos', cambios });
  // Economía › Economía (tarea f15-t3): la del país del jugador, en vivo.
  if (partida) {
    ponerContenidoPestana('economia', 'indicadores', () => vistaIndicadores({ partida }));
    // Economía › Banco central (tarea f26-t2).
    ponerContenidoPestana('economia', 'banco', () =>
      vistaBancoCentral({
        partida,
        decidir: (accion) => motor?.enviar({ tipo: 'bancoCentral', accion }),
      }),
    );
    // Economía › Moneda (tarea f27-t2).
    ponerContenidoPestana('economia', 'moneda', () =>
      vistaMoneda({
        partida,
        decidir: (accion) => motor?.enviar({ tipo: 'moneda', accion }),
      }),
    );
    // Política › Población (tarea f35-t1).
    ponerContenidoPestana('poblacion', 'poblacion', () => vistaPoblacion({ partida }).elemento);
    // Economía › Bancos (tarea f28-t1).
    ponerContenidoPestana('economia', 'bancos', () =>
      vistaBancos({
        partida,
        decidir: (accion) => motor?.enviar({ tipo: 'banca', accion }),
        atender: (hecho) => abrirRespuesta(partida.jugador.paisId, hecho),
      }),
    );
    // Economía › Bolsa (tarea f28-t3).
    ponerContenidoPestana('economia', 'bolsa', () =>
      vistaBolsa({
        partida,
        decidir: (accion) => motor?.enviar({ tipo: 'banca', accion }),
        atender: (hecho) => abrirRespuesta(partida.jugador.paisId, hecho),
      }),
    );
    // Gobierno › Presupuesto (tarea f17-t4): el del país del jugador, en vivo; con la Fase 19, el
    // presupuesto nuevo se prepara y se aprueba aquí (vale desde el mes siguiente).
    ponerContenido('presupuesto', () =>
      contenidoVentanaPresupuesto(
        () => fuentePresupuesto(partida.jugador.paisId),
        nombreDe(partida.jugador.paisId),
        () =>
          editorPresupuesto({
            fuente: () => {
              const fuente = fuentePresupuesto(partida.jugador.paisId);
              return (
                fuente && {
                  ...fuente,
                  id: partida.jugador.paisId,
                  dureza: durezaDe(partida.opciones.dificultad),
                }
              );
            },
            ordenar: ordenarCambios,
            abrirMinisterio: (ministerio) => abrirElemento(elementoDeMinisterio(ministerio)),
          }).elemento,
      ),
    );
    // Informes › Noticias (tarea f23-t4).
    ponerContenidoPestana('noticias', 'noticias', () => vistaNoticias(partida, abrirNoticia));
    ponerContenidoPestana(
      'noticias',
      'notificaciones',
      () =>
        vistaNotificaciones({
          partida,
          abrir: abrirAviso,
          sePuedeAbrir: (aviso) => Boolean(aviso.ir ?? hechoDelAviso(aviso)),
          alLeer: () => barraPartida?.ponerAvisos(0),
        }).elemento,
    );
    ponerContenidoPestana('noticias', 'avisos', configuracionAvisos);
    // Informes › Informe del mes (tarea f30-t3).
    ponerContenidoPestana(
      'informe',
      'mensual',
      () =>
        vistaInforme({
          ...gobierno,
          abrir: abrirNoticia,
          alVer: () => barraPartida?.ponerInforme(false),
        }).elemento,
    );
    barraPartida?.ponerInforme(informeSinVer(partida));
    const propia = () => fuentePresupuesto(partida.jugador.paisId);
    // El Consejo de Ministros (Fase 29): el orden del día, los ministros y los ministerios.
    const gobierno = {
      partida,
      decidir: (accion: AccionGobierno) => {
        // (Lo que un asesor propone para el presupuesto queda como pendiente: tarea f30-t1.)
        if (accion.tipo === 'aplicarAviso') anotarCambioDelAviso(accion.aviso, accion.solucion);
        motor?.enviar({ tipo: 'gobierno', accion });
      },
    };
    // Política › Población › Migración (tarea f35-t2).
    ponerContenidoPestana(
      'poblacion',
      'migracion',
      () =>
        vistaMigracion({
          partida,
          decidir: gobierno.decidir,
          origenes: conjunto?.paises[partida.jugador.paisId]?.demografia?.origenes,
          nombreDe,
        }).elemento,
    );
    ponerContenidoPestana('poblacion', 'familias', () => vistaFamilias(gobierno).elemento);
    // Economía › Trabajo (Fase 37).
    ponerContenidoPestana('trabajo', 'mercado', () => vistaLaboral(gobierno).elemento);
    ponerContenidoPestana('trabajo', 'pensiones', () => vistaPensiones(gobierno).elemento);
    ponerContenidoPestana('trabajo', 'huelgas', () => vistaHuelgas(gobierno).elemento);
    // Política › Sanidad (Fase 39).
    ponerContenidoPestana('sanidad', 'estado', () => vistaSanidad(gobierno).elemento);
    ponerContenidoPestana('sanidad', 'modelo', () => vistaModeloSanitario(gobierno).elemento);
    ponerContenidoPestana('sanidad', 'personal', () => vistaPersonalSanitario(gobierno).elemento);
    // Y las epidemias (Fase 40), con su mapa.
    ponerContenidoPestana(
      'sanidad',
      'epidemias',
      () =>
        vistaEpidemias({
          ...gobierno,
          verEnElMapa: () => {
            cerrarDespacho(true);
            mapa.seleccionar(null);
            selector.marcar('contagios');
            ponerCapa('contagios');
            mapa.verMundo();
            reproducir('contagiosEnElMapa');
          },
        }).elemento,
    );
    // Política › Educación (Fase 41).
    ponerContenidoPestana('educacion', 'estado', () => vistaEducacion(gobierno).elemento);
    ponerContenidoPestana('educacion', 'sistema', () => vistaSistemaEducativo(gobierno).elemento);
    ponerContenidoPestana('educacion', 'profesores', () => vistaProfesores(gobierno).elemento);
    // Las regiones (Fase 36), con el mismo mapa pequeño que las acciones de los ministerios.
    const lugares = crearLugares(partida.jugador.paisId, {
      regiones: () => mapa.pedirRegiones(),
      datos: async () => {
        const respuesta = await fetch('./data/regiones-2010-datos.json');
        if (!respuesta.ok) throw new Error(String(respuesta.status));
        return ((await respuesta.json()) as ConjuntoRegiones).regiones;
      },
      ciudades: () => mapa.listaCiudades,
    });
    const deRegiones = {
      ...gobierno,
      lugares,
      verRegion: () => void abrirElemento('regiones', 'region'),
      verEnElMapa: () => {
        cerrarDespacho(true);
        mapa.seleccionar(null);
        selector.marcar('cambioPoblacion');
        ponerCapa('cambioPoblacion');
        const vista = lugares.lugares?.vista;
        if (vista) mapa.encuadrarRegiones(partida.jugador.paisId, vista);
        reproducir('movimientosEnElMapa');
      },
    };
    ponerContenidoPestana('regiones', 'territorio', () => vistaRegiones(deRegiones).elemento);
    ponerContenidoPestana('regiones', 'region', () => vistaRegion(deRegiones).elemento);
    ponerContenidoPestana('regiones', 'plan', () => vistaPlanRegional(deRegiones).elemento);
    ponerContenidoPestana('consejo', 'orden', () => ordenDelDia(gobierno).elemento);
    ponerContenidoPestana('consejo', 'ministros', () => vistaMinistros(gobierno).elemento);
    ponerContenidoPestana(
      'consejo',
      'ministerios',
      () => consejoMinistros(propia, () => propio(partida)).elemento,
    );
    ponerContenidoPestana('consejo', 'asesores', () => vistaAsesores(gobierno).elemento);
    // Las reuniones (Fase 34): la agenda y con quién se puede hablar.
    ponerContenidoPestana('reuniones', 'agenda', () => vistaAgenda(reuniones).elemento);
    ponerContenidoPestana('reuniones', 'compromisos', () => vistaCompromisos(partida).elemento);
    const dePersonajes = {
      partida,
      verPersonaje: () => void abrirElemento('reuniones', 'personaje'),
      acciones: (personaje: Personaje) => [botonReunirse(personaje.id, { principal: true })],
    };
    ponerContenidoPestana('reuniones', 'personajes', () => vistaPersonajes(dePersonajes).elemento);
    ponerContenidoPestana('reuniones', 'personaje', () => vistaPersonaje(dePersonajes).elemento);
    // Las acciones de cada ministerio (tarea f33-t2); en Presidencia, también dirigir el Gobierno.
    const accionesDelMinisterio = (ministerio: (typeof MINISTERIOS)[number]) =>
      vistaAcciones({
        partida,
        ministerio,
        lugares,
        decidir: (orden) => motor?.enviar({ tipo: 'accion', orden }),
      }).elemento;
    for (const ministerio of MINISTERIOS) {
      ponerContenidoPestana(elementoDeMinisterio(ministerio), 'acciones', () =>
        ministerio === 'presidencia'
          ? accionesDePresidencia(
              () => accionesDelMinisterio(ministerio),
              () => vistaPresidencia(gobierno).elemento,
            )
          : accionesDelMinisterio(ministerio),
      );
    }
    // Todas las infraestructuras y la cola de obras (Fase 43).
    ponerContenidoPestana('infraestructuras', 'obras', () => vistaObras(gobierno).elemento);
    ponerContenidoPestana(
      'infraestructuras',
      'situacion',
      () =>
        vistaPanorama({
          ...gobierno,
          lugares,
          verEnElMapa: () => {
            cerrarDespacho(true);
            mapa.seleccionar(null);
            selector.marcar('infraestructuras');
            ponerCapa('infraestructuras');
          },
        }).elemento,
    );
    // Las redes y los enlaces entre regiones (Fase 44).
    ponerContenidoPestana(
      'infraestructuras',
      'transporte',
      () =>
        vistaTransporte({
          ...gobierno,
          lugares,
          verEnElMapa: () => {
            cerrarDespacho(true);
            mapa.seleccionar(null);
            selector.marcar('transporte');
            ponerCapa('transporte');
            const vista = lugares.lugares?.vista;
            if (vista) mapa.encuadrarRegiones(partida.jugador.paisId, vista);
          },
        }).elemento,
    );
    /** De dónde viene y a dónde va el petróleo y el gas, en el mapa del mundo (tarea f47-t3). */
    const verCombustibles = (): void => {
      const { paisId } = partida.jugador;
      cerrarDespacho(true);
      mapa.seleccionar(null);
      selector.marcar('dependencia');
      ponerCapa('dependencia');
      const otros = trazosDeCombustible(partida, paisId).map(({ de, a }) =>
        de === paisId ? a : de,
      );
      if (otros.length > 0) mapa.encuadrarEnlaces(paisId, otros);
      reproducir('flujosEnElMapa');
    };
    // La electricidad, con sus centrales (Fase 45); lo mismo, en su ministerio.
    ponerContenidoPestana(
      'infraestructuras',
      'energia',
      () =>
        vistaEnergia({
          ...gobierno,
          lugares,
          verEnElMapa: () => {
            cerrarDespacho(true);
            mapa.seleccionar(null);
            selector.marcar('electricidad');
            ponerCapa('electricidad');
            const vista = lugares.lugares?.vista;
            if (vista) mapa.encuadrarRegiones(partida.jugador.paisId, vista);
          },
          verCombustibles,
        }).elemento,
    );
    // Internet (Fase 48); lo mismo, en el Ministerio de Telecomunicaciones.
    ponerContenidoPestana(
      'infraestructuras',
      'internet',
      () =>
        vistaInternet({
          ...gobierno,
          lugares,
          verEnElMapa: () => {
            cerrarDespacho(true);
            mapa.seleccionar(null);
            selector.marcar('internet');
            ponerCapa('internet');
          },
        }).elemento,
    );
    // La vivienda y el agua (Fase 49); lo mismo, en sus ministerios.
    const verCapa = (id: 'alquiler' | 'agua' | 'recursos') => (): void => {
      cerrarDespacho(true);
      mapa.seleccionar(null);
      selector.marcar(id);
      ponerCapa(id);
    };
    ponerContenidoPestana(
      'infraestructuras',
      'vivienda',
      () => vistaVivienda({ ...gobierno, lugares, verEnElMapa: verCapa('alquiler') }).elemento,
    );
    ponerContenidoPestana(
      'infraestructuras',
      'agua',
      () => vistaAgua({ ...gobierno, lugares, verEnElMapa: verCapa('agua') }).elemento,
    );
    // Los recursos naturales (Fase 50); las minas, también en el Ministerio de Industria.
    const verRecurso = (que: Recurso): void => {
      mirarEnElMapa(que);
      verCapa('recursos')();
    };
    const irARecurso = (que: Recurso): void => {
      if (que === 'agua') abrirElemento('infraestructuras', 'agua');
      else if (que === 'petroleo' || que === 'gas') {
        mirarParte(partida, 'combustibles');
        abrirElemento('infraestructuras', 'energia');
      } else {
        mirarCampo(partida, que === 'pesca' ? 'mar' : que === 'cultivo' ? 'cultivos' : 'bosques');
        abrirElemento('recursos', 'campo');
      }
    };
    const deMinas = {
      ...{ ...gobierno, lugares, irARecurso, verRecurso },
      verMina: () => void abrirElemento('recursos', 'mina'),
    };
    ponerContenidoPestana('recursos', 'minas', () => vistaMinas(deMinas).elemento);
    ponerContenidoPestana('recursos', 'mina', () => vistaMina(deMinas).elemento);
    ponerContenidoPestana(
      'recursos',
      'campo',
      () => vistaCampo({ ...gobierno, lugares, verRecurso }).elemento,
    );
    // Los veintiocho sectores (Fase 52).
    const hacerPlan = (rama: Rama): void => {
      pensarPlan(partida, rama);
      abrirElemento('sectores', 'planes');
    };
    const deSectores = {
      ...{ ...gobierno, hacerPlan },
      verSector: () => void abrirElemento('sectores', 'sector'),
      verEmpresa: (id: string) => {
        mirarEmpresa(partida, id);
        abrirElemento('sectores', 'empresas');
      },
    };
    ponerContenidoPestana('sectores', 'sectores', () => vistaSectores(deSectores).elemento);
    ponerContenidoPestana('sectores', 'sector', () => vistaSector(deSectores).elemento);
    // Los grupos sociales (Fase 63).
    const deGrupos = { partida, verGrupo: () => void abrirElemento('sociedad', 'grupo') };
    ponerContenidoPestana('sociedad', 'grupos', () => vistaGrupos(deGrupos).elemento);
    ponerContenidoPestana('sociedad', 'grupo', () => vistaGrupo(deGrupos).elemento);
    // La opinión pública (Fase 64).
    const deOpinion = {
      partida,
      verPreocupacion: () => void abrirElemento('sociedad', 'preocupa'),
    };
    ponerContenidoPestana('sociedad', 'temas', () => vistaTemas(deOpinion).elemento);
    ponerContenidoPestana('sociedad', 'popularidad', () => vistaPopularidad(deOpinion).elemento);
    ponerContenidoPestana('sociedad', 'preocupa', () => vistaPreocupa(deOpinion).elemento);
    ponerContenidoPestana('sociedad', 'hablar', () => vistaHablar(gobierno).elemento);
    ponerContenidoPestana('sociedad', 'gestos', () => vistaGestos(gobierno).elemento);
    // Los planes industriales y las relaciones entre los sectores (Fase 53).
    ponerContenidoPestana(
      'sectores',
      'planes',
      () => vistaIndustria({ ...gobierno, lugares }).elemento,
    );
    ponerContenidoPestana(
      'sectores',
      'red',
      () =>
        vistaRed({
          partida,
          hacerPlan,
          verSector: (rama) => {
            mirarSectores(partida, partida.jugador.paisId, rama);
            abrirElemento('sectores', 'sector');
          },
        }).elemento,
    );
    // Las grandes empresas (Fase 54).
    ponerContenidoPestana(
      'sectores',
      'empresas',
      () =>
        vistaGrandesEmpresas({
          ...gobierno,
          lugares,
          irAOtra: (cual) => {
            if (cual === 'recursos') abrirElemento('recursos', 'empresas');
            else if (cual === 'bancos') abrirElemento('economia', 'bancos');
            else {
              if (cual === 'energia') mirarParte(partida, 'centrales');
              abrirElemento('infraestructuras', cual);
            }
          },
        }).elemento,
    );
    // La inversión de otros países y las fusiones (Fase 55).
    ponerContenidoPestana(
      'sectores',
      'inversion',
      () =>
        vistaInversores({
          ...gobierno,
          lugares,
          verEmpresa: (id) => {
            mirarEmpresa(partida, id);
            abrirElemento('sectores', 'empresas');
          },
        }).elemento,
    );
    // Con quién se comercia y cómo vender más fuera (Fase 56).
    const verComercioEnElMapa = (socio?: string): void => {
      const { paisId } = partida.jugador;
      cerrarDespacho(true);
      mapa.seleccionar(null);
      selector.marcar('comercio');
      ponerCapa('comercio');
      const suyos = trazosDeComercio(partida, paisId).map(({ de, a }) => (de === paisId ? a : de));
      mapa.encuadrarEnlaces(paisId, socio ? [socio] : suyos.slice(0, 8));
      reproducir('sirenaBarco');
    };
    const deComercio = {
      ...gobierno,
      verEnElMapa: verComercioEnElMapa,
      verSocio: () => void abrirElemento('comercio', 'socio'),
      irAMercados: () => void abrirElemento('politicaComercial', 'mercados'),
      irAContratos: () => void abrirElemento('comercio', 'contratos'),
      irAPolitica: () => void abrirElemento('politicaComercial', 'politica'),
      irATratados: () => void abrirElemento('politicaComercial', 'tratados'),
    };
    const mirarElProducto = (bien: Bien): void => {
      mirarProducto(partida, bien);
      abrirElemento('comercio', 'mundial');
    };
    ponerContenidoPestana(
      'comercio',
      'resumen',
      () =>
        vistaResumenComercio({
          ...deComercio,
          irAProducto: mirarElProducto,
          irASocios: () => void abrirElemento('comercio', 'socios'),
          irAAduanas: verAduanas.alPulsar,
          irATiendas: verTiendas.alPulsar,
          irAMarcas: (bien) => {
            mirarMarca(partida, bien);
            void abrirElemento('politicaComercial', 'marcas');
          },
          irAEncargos: (cual) => {
            mirarEncargo(partida, cual);
            void abrirElemento('comercio', 'encargos');
          },
          irAReservas: (bien, que) => {
            mirarReserva(partida, bien, que);
            abrirElemento('comercio', 'reservas');
          },
          irARutas: (paso) => {
            mirarPaso(partida, paso);
            void abrirElemento('rutas', 'rutas');
          },
        }).elemento,
    );
    ponerContenidoPestana(
      'comercio',
      'mundial',
      () =>
        vistaMercadoMundial({
          ...deComercio,
          irAReservas: (bien) => {
            mirarReserva(partida, bien);
            abrirElemento('comercio', 'reservas');
          },
          irALimites: (bien) => {
            mirarLimite(partida, bien);
            abrirElemento('politicaComercial', 'exportaciones');
          },
          verEnElMapa: (bien) => {
            mirarProductoEnElMapa(bien);
            cerrarDespacho(true);
            mapa.seleccionar(null);
            selector.marcar('producto');
            ponerCapa('producto');
            mapa.verMundo();
          },
        }).elemento,
    );
    ponerContenidoPestana('comercio', 'socios', () => vistaSocios(deComercio).elemento);
    ponerContenidoPestana('comercio', 'socio', () => vistaSocio(deComercio).elemento);
    ponerContenidoPestana(
      'rutas',
      'rutas',
      () =>
        vistaRutas({
          ...gobierno,
          verEnElMapa: () => {
            verComercioEnElMapa();
            // (Las rutas dan la vuelta al mundo.)
            mapa.verMundo();
          },
        }).elemento,
    );
    ponerContenidoPestana(
      'politicaComercial',
      'mercados',
      () => vistaMercados(deComercio).elemento,
    );
    ponerContenidoPestana(
      'politicaComercial',
      'marcas',
      () => vistaMarcas({ ...gobierno, irAProducto: mirarElProducto }).elemento,
    );
    ponerContenidoPestana('tiendas', 'tiendas', () => vistaTiendas(gobierno).elemento);
    ponerContenidoPestana('rutas', 'aduanas', () => vistaAduanas(gobierno).elemento);
    // Cómo se lleva con los demás países, y su imagen en el mundo (Fase 58).
    const deDiplomacia = {
      ...gobierno,
      verPais: (que: 'relacion' | 'agentes') =>
        void (que === 'agentes'
          ? abrirElemento('secretos', 'redes')
          : abrirElemento('diplomacia', 'pais')),
      verAcciones: () => void abrirElemento('diplomacia', 'acciones'),
      verOperaciones: () => {
        mirarDentro(false);
        void abrirElemento('secretos', 'operaciones');
      },
      verEnElMapa: (pais: string) => {
        cerrarDespacho(true);
        mapa.seleccionar(pais === partida.jugador.paisId ? null : pais);
        selector.marcar('relaciones');
        ponerCapa('relaciones');
        mapa.verMundo();
      },
      verAlianza: (que: LoQueSeMira) => {
        mirarAlianza(que);
        cerrarDespacho(true);
        mapa.seleccionar(null);
        selector.marcar('alianzas');
        ponerCapa('alianzas');
        mapa.verMundo();
      },
    };
    ponerContenidoPestana('diplomacia', 'relaciones', () => vistaRelaciones(deDiplomacia).elemento);
    ponerContenidoPestana('diplomacia', 'pais', () => vistaPais(deDiplomacia).elemento);
    ponerContenidoPestana('diplomacia', 'visitas', () => vistaVisitas(deDiplomacia).elemento);
    ponerContenidoPestana('diplomacia', 'imagen', () => vistaImagen(deDiplomacia).elemento);
    ponerContenidoPestana(
      'diplomacia',
      'acciones',
      () => vistaAccionesDiplomaticas(deDiplomacia).elemento,
    );
    ponerContenidoPestana('diplomacia', 'cumbres', () => vistaCumbres(deDiplomacia).elemento);
    ponerContenidoPestana('pactos', 'vigor', () => vistaPactosEnVigor(deDiplomacia).elemento);
    ponerContenidoPestana('pactos', 'pactos', () => vistaPactos(deDiplomacia).elemento);
    ponerContenidoPestana('pactos', 'presion', () => vistaPresion(deDiplomacia).elemento);
    ponerContenidoPestana('pactos', 'conflictos', () => vistaConflictos(deDiplomacia).elemento);
    // Lo que se escoge en la lista de la izquierda en cada sección (ajuste f60-a1).
    ponerDesplegables(partida);
    // Las organizaciones internacionales (Fase 61).
    ponerContenidoPestana(
      'organizaciones',
      'resumen',
      () => vistaOrganizacion(deDiplomacia).elemento,
    );
    ponerContenidoPestana('organizaciones', 'miembros', () => vistaMiembros(deDiplomacia).elemento);
    ponerContenidoPestana(
      'organizaciones',
      'votaciones',
      () => vistaVotaciones(deDiplomacia).elemento,
    );
    ponerContenidoPestana('organizaciones', 'cargos', () => vistaCargos(deDiplomacia).elemento);
    ponerContenidoPestana(
      'organizaciones',
      'entrar',
      () => vistaPertenencia(deDiplomacia).elemento,
    );
    ponerContenidoPestana('organizaciones', 'vigor', () => vistaEnVigor(deDiplomacia).elemento);
    ponerContenidoPestana(
      'organizaciones',
      'obligaciones',
      () => vistaObligaciones(deDiplomacia).elemento,
    );
    // El servicio secreto (Fase 60).
    ponerContenidoPestana('secretos', 'servicio', () => vistaServicio(deDiplomacia).elemento);
    ponerContenidoPestana('secretos', 'donde', () => vistaDonde(deDiplomacia).elemento);
    ponerContenidoPestana('secretos', 'marcha', () => vistaEnMarcha(deDiplomacia).elemento);
    ponerContenidoPestana('secretos', 'redes', () => vistaRedes(deDiplomacia).elemento);
    ponerContenidoPestana('secretos', 'operaciones', () => vistaOperaciones(deDiplomacia).elemento);
    ponerContenidoPestana('secretos', 'contra', () => vistaContraespionaje(deDiplomacia).elemento);
    ponerContenidoPestana('comercio', 'contratos', () => vistaContratos(gobierno).elemento);
    ponerContenidoPestana('comercio', 'encargos', () => vistaEncargos(gobierno).elemento);
    // Las reservas de productos del Estado (0.60.1).
    ponerContenidoPestana('comercio', 'reservas', () => vistaReservas(gobierno).elemento);
    ponerContenidoPestana('politicaComercial', 'politica', () => vistaAranceles(gobierno).elemento);
    ponerContenidoPestana(
      'politicaComercial',
      'exportaciones',
      () => vistaLimites({ ...gobierno, irAProducto: mirarElProducto }).elemento,
    );
    ponerContenidoPestana('politicaComercial', 'tratados', () => vistaTratados(gobierno).elemento);
    // De quién son las empresas y los precios del mundo (Fase 51).
    const deDuenos = {
      ...gobierno,
      verDueno: () => void abrirElemento('recursos', 'dueno'),
    };
    ponerContenidoPestana('recursos', 'empresas', () => vistaEmpresas(deDuenos).elemento);
    ponerContenidoPestana('recursos', 'dueno', () => vistaDueno(deDuenos).elemento);
    const dePrecios = {
      ...gobierno,
      irACombustibles: () => irARecurso('petroleo'),
      verPrecio: () => void abrirElemento('recursos', 'precio'),
    };
    ponerContenidoPestana('recursos', 'precios', () => vistaPrecios(dePrecios).elemento);
    ponerContenidoPestana('recursos', 'precio', () => vistaPrecio(dePrecios).elemento);
    ponerContenidoPestana(
      elementoDeMinisterio('industria'),
      'infraestructuras',
      () => vistaMinas({ ...gobierno, lugares, irARecurso, verRecurso }).elemento,
    );
    ponerContenidoPestana(
      elementoDeMinisterio('telecomunicaciones'),
      'infraestructuras',
      () => vistaInternet({ ...gobierno, lugares, enElMinisterio: true }).elemento,
    );
    // Las infraestructuras que lleva cada uno (Fase 42).
    for (const ministerio of new Set(TIPOS_INFRA.map((tipo) => INFRA[tipo].ministerio))) {
      ponerContenidoPestana(elementoDeMinisterio(ministerio), 'infraestructuras', () =>
        ministerio === 'energia'
          ? vistaEnergia({ ...gobierno, lugares, enElMinisterio: true, verCombustibles }).elemento
          : ministerio === 'vivienda' || ministerio === 'medioambiente'
            ? el(
                'div',
                { class: 'obras' },
                (ministerio === 'vivienda' ? vistaVivienda : vistaAgua)({
                  ...gobierno,
                  lugares,
                  enElMinisterio: true,
                }).elemento,
                vistaInfraestructuras(gobierno, ministerio).elemento,
              )
            : vistaInfraestructuras(gobierno, ministerio).elemento,
      );
    }
    // La pestaña «Presupuesto» de cada ministerio (ajuste f19-a3): el suyo se decide ahí.
    for (const ministerio of MINISTERIOS) {
      // Y su resumen (tarea f22-t2).
      ponerContenidoPestana(
        elementoDeMinisterio(ministerio),
        'resumen',
        () => resumenMinisterio(ministerio, propia, gobierno).elemento,
      );
      ponerContenidoPestana(
        elementoDeMinisterio(ministerio),
        'presupuesto',
        () =>
          presupuestoMinisterio({
            ministerio,
            fuente: () => fuentePresupuesto(partida.jugador.paisId),
            ordenar: ordenarCambios,
            // (Los impuestos se deciden en su ventana; Economía y Hacienda la abre: tarea f21-t3.)
            abrirImpuestos:
              ministerio === 'economia' ? () => abrirElemento('impuestos') : undefined,
          }).elemento,
      );
    }
    /** Los impuestos que se preparan, los mismos en su ventana y en el simulador (tarea f25-t2). */
    const borradorImpuestos: BorradorImpuestos = new Map();
    // Los impuestos y las tasas de cada ministerio (tarea f24-t2).
    for (const ministerio of MINISTERIOS) {
      ponerContenidoPestana(
        elementoDeMinisterio(ministerio),
        'impuestos',
        () =>
          vistaImpuestos({
            ministerio,
            fuente: propia,
            ordenar: votarCambios,
            verAranceles: () => void abrirElemento('politicaComercial', 'politica'),
            // (Se suman a lo que ya se esté probando.)
            simular: (suyos) => {
              for (const [impuesto, valor] of suyos) borradorImpuestos.set(impuesto, valor);
              abrirElemento('impuestos', 'simulador');
            },
          }).elemento,
      );
    }
    // Gobierno › Impuestos (tarea f21-t3).
    // Y Política › Parlamento, donde se votan (tarea f24-t3).
    for (const seccion of ['impuestos', 'parlamento']) {
      ponerContenidoPestana(
        seccion,
        'impuestos',
        () =>
          vistaImpuestos({
            fuente: propia,
            ordenar: votarCambios,
            verAranceles: () => void abrirElemento('politicaComercial', 'politica'),
            borrador: borradorImpuestos,
            simular: () => abrirElemento('impuestos', 'simulador'),
          }).elemento,
      );
    }
    // Y el simulador (tarea f25-t2).
    ponerContenidoPestana(
      'impuestos',
      'simulador',
      () =>
        vistaSimulador({
          fuente: () => {
            const fuente = propia();
            return (
              fuente && {
                ...fuente,
                id: partida.jugador.paisId,
                dureza: durezaDe(partida.opciones.dificultad),
              }
            );
          },
          ordenar: votarCambios,
          borrador: borradorImpuestos,
        }).elemento,
    );
    ponerContenidoPestana('parlamento', 'hemiciclo', () =>
      vistaParlamento({
        partida,
        abrir: abrirVotacion,
        proponer: () => abrirElemento('impuestos'),
        tramites: () => listaDeTramites(gobierno, { soloVotos: true }),
      }),
    );
    // Economía y Hacienda › Deuda y Tesoro (tarea f20-t2).
    ponerContenidoPestana(
      elementoDeMinisterio('economia'),
      'deuda',
      () =>
        deudaTesoro({
          fuente: () => {
            const fuente = propia();
            return (
              fuente && {
                ...fuente,
                id: partida.jugador.paisId,
                dureza: durezaDe(partida.opciones.dificultad),
              }
            );
          },
          ordenar: ordenarCambios,
          // Jugar con la deuda (Fase 32).
          estado: () => {
            const estado = partida.paises[partida.jugador.paisId];
            return conDatos(estado) ? estado : null;
          },
          partida: () => partida,
          jugar: (accion) => motor?.enviar({ tipo: 'deuda', accion }),
          // Negociar y pedir ayuda (tarea f20-t3).
          enviarNegociacion: (accion) => motor?.enviar({ tipo: 'negociar', accion }),
          // Las medidas contra la quiebra (tarea f31-t3).
          quiebra: () =>
            apartadoQuiebra(partida, partida.jugador.paisId, (medida) => {
              motor?.enviar({ tipo: 'quiebra', medida });
              reproducir('presupuestoAprobado');
            }),
          ofertas: () =>
            ofertasDeAyuda(
              partida.jugador.paisId,
              partida.paises,
              partida.fecha,
              esMiembro(partida, 'fmi', partida.jugador.paisId),
            ),
        }).elemento,
    );
  }
  prepararDespacho({
    lateral: (elementoAbierto) => {
      if (!partida) return [];
      const propio = partida.paises[partida.jugador.paisId];
      if (!propio) return [];
      return [
        panelIndicadores(datosCuadro(partida)),
        panelEmergencias(),
        panelDelConsejo(partida),
        panelDeAsesores(partida),
        panelPendientes(propio.presupuesto ? pendientesDe(propio.presupuesto, partida.fecha) : [], [
          ...avisoDeLaQuiebra(partida),
          ...pendientesDelBanco(partida),
          ...pendientesDeLaMoneda(partida),
          ...pendientesDelConsejo(partida),
          ...huelgasPendientes(partida),
        ]),
        panelAccesos(elementoAbierto),
      ];
    },
    nota: (elementoLista) => {
      const ministerio = MINISTERIOS.find((m) => elementoDeMinisterio(m) === elementoLista);
      const servicio =
        partida && ministerio
          ? estadoServicio(fuentePresupuesto(partida.jugador.paisId), ministerio)
          : null;
      return servicio
        ? el(
            'span',
            {
              class: 'despacho__nota',
              'data-nivel': servicio.nivel,
              title: t('juego.servicios.titulo'),
            },
            Math.round(servicio.calidad),
          )
        : null;
    },
    // Lo que tapa el despacho no cuenta como mapa: el país del jugador queda a la vista.
    alCambiar: (tapado) => {
      mapa.tapadoIzquierda = tapado;
      elemento.style.setProperty('--tapado', `${Math.round(tapado)}px`);
      elemento.classList.toggle('mapa--despacho', tapado > 0);
      mapa.tapadoDerecha = tapado > 0 && !panel.hidden ? panel.offsetWidth + 20 : 0;
      if (tapado > 0 && partida) mapa.descubrirPais(partida.jugador.paisId);
    },
  });
  const alTeclearSecciones = (evento: KeyboardEvent): void => {
    carril.alTeclear(evento);
  };
  document.addEventListener('keydown', alTeclearSecciones);
  const elemento = el(
    'section',
    { class: partida ? 'mapa mapa--partida' : 'mapa' },
    lienzo,
    brillo,
    barra,
    estado,
    medidor,
    indicador.elemento,
    leyenda,
    carril.elemento,
    recuadro,
    panel,
  );
  document.body.appendChild(elemento);

  const mapa = crearMapaDelJuego(lienzo);
  /** La ventana de una noticia. */
  function abrirNoticia(hecho: Acontecimiento): void {
    if (partida && esDeFirma(hecho)) mostrarFirma(partida, hecho);
    else if (partida && mostrarMomento(partida, hecho, accionDe({ hecho }))) return;
    else if (hecho.votacion) abrirVotacion(hecho);
    else abrirRespuesta(hecho.pais, hecho.id);
  }
  // Las noticias (tarea f23-t4): la franja de abajo y las marcas en el mapa.
  const marcas = partida ? crearMarcas(mapa, partida, abrirNoticia) : null;
  if (marcas) lienzo.after(marcas.elemento);
  // El contagio de una crisis (tarea f28-t4), entre el mapa y las marcas.
  const contagio = partida ? crearContagio(mapa, partida) : null;
  if (contagio) lienzo.after(contagio.elemento);
  // Las empresas que cambian de país o de dueños (tarea f55-t3).
  const mudanzas = partida ? crearMudanzas(mapa, partida) : null;
  if (mudanzas) lienzo.after(mudanzas.elemento);
  /** El país elegido en el mapa o, si no hay, el propio. */
  const paisQueSeMira = (): string | null =>
    (seleccion?.tipo === 'pais'
      ? seleccion.id
      : seleccion?.tipo === 'region'
        ? seleccion.region.pais
        : null) ??
    partida?.jugador.paisId ??
    null;
  // Los movimientos entre regiones (tarea f36-t3): del país elegido o, si no, del propio.
  const movimientos = partida
    ? crearMovimientos(mapa, partida, () => {
        return capa?.id === 'cambioPoblacion' ? paisQueSeMira() : null;
      })
    : null;
  if (movimientos) lienzo.after(movimientos.elemento);
  // Las obras en marcha, con una grúa en su región (tarea f43-t3).
  const obras = partida
    ? crearObrasMapa(mapa, partida, () => abrirElemento('infraestructuras'))
    : null;
  if (obras) lienzo.after(obras.elemento);
  // Las redes de transporte (tarea f44-t3), con su capa: del país elegido o, si no, del propio.
  const redes = partida
    ? crearRedes(mapa, partida, () => (capa?.id === 'transporte' ? paisQueSeMira() : null))
    : null;
  if (redes) lienzo.after(redes.elemento);
  // La red eléctrica, con su capa, y las regiones a oscuras en un apagón (tarea f46-t3).
  const redDeLuz = partida
    ? crearRedDeLuz(mapa, partida, () => (capa?.id === 'electricidad' ? paisQueSeMira() : null))
    : null;
  if (redDeLuz) lienzo.after(redDeLuz.elemento);
  // De dónde viene el petróleo y el gas, con su capa (tarea f47-t3).
  const flujos = partida
    ? crearFlujosDeCombustible(mapa, partida, () =>
        capa?.id === 'dependencia' ? paisQueSeMira() : null,
      )
    : null;
  if (flujos) lienzo.after(flujos.elemento);
  // Con quién se comercia, con su capa (tarea f56-t3).
  const comercio = partida
    ? crearFlujosDeComercio(mapa, partida, () => (capa?.id === 'comercio' ? paisQueSeMira() : null))
    : null;
  if (comercio) lienzo.after(comercio.elemento);
  // Los canales y estrechos: los cortados, siempre; los demás, con la capa del comercio (tarea f57-a8).
  const pasos = partida
    ? crearPasosMapa(
        mapa,
        partida,
        () => capa?.id === 'comercio',
        (paso) => {
          mirarPaso(partida, paso);
          void abrirElemento('rutas', 'rutas');
        },
      )
    : null;
  if (pasos) lienzo.after(pasos.elemento);
  // Lo que cambia la relación con otros países, unos segundos (tarea f58-t4).
  const relaciones = partida ? crearCambiosDeRelacion(mapa, partida) : null;
  if (relaciones) lienzo.after(relaciones.elemento);
  // Los países que entran en una organización, o salen (tarea f62-t4).
  const adhesiones = partida ? crearAdhesiones(mapa, partida) : null;
  if (adhesiones) lienzo.after(adhesiones.elemento);
  const apagones = partida
    ? crearApagonMapa(mapa, partida, () => abrirElemento('infraestructuras', 'energia'))
    : null;
  if (apagones) lienzo.after(apagones.elemento);
  // Las regiones a las que se lleva internet (tarea f48-t3).
  const cobertura = partida
    ? crearCoberturaMapa(mapa, partida, (region) => {
        mirarInternet(partida, 'cobertura', region);
        abrirElemento('infraestructuras', 'internet');
      })
    : null;
  if (cobertura) lienzo.after(cobertura.elemento);
  // Las regiones a las que les falta agua y los trasvases (tarea f49-t3).
  const sequias = partida
    ? crearAguaMapa(mapa, partida, (region) => {
        mirarAgua(partida, 'regiones', region);
        abrirElemento('infraestructuras', 'agua');
      })
    : null;
  if (sequias) lienzo.after(sequias.elemento);
  // Los yacimientos, con la capa de los recursos, y las minas y búsquedas en marcha (tarea f50-t3).
  const yacimientos = partida
    ? crearRecursosMapa(
        mapa,
        partida,
        () => capa?.id === 'recursos',
        (region, que) => {
          if (esMineral(que)) mirarMinas(partida, que, region);
          abrirElemento('recursos', esMineral(que) ? 'mina' : 'minas');
        },
      )
    : null;
  if (yacimientos) lienzo.after(yacimientos.elemento);
  // Los contagios de una epidemia (tarea f40-t3), con su capa.
  const propagacion = partida
    ? crearPropagacion(mapa, partida, () => capa?.id === 'contagios')
    : null;
  if (propagacion) lienzo.after(propagacion.elemento);
  const miPais = partida?.jugador.paisId;
  /** Lo que ha cambiado la relación con otros países: se ve y suena. */
  function mirarRelaciones(): void {
    const [cambio] = relaciones?.refrescar() ?? [];
    if (cambio) {
      reproducir(cambio.puntos > 0 ? 'relacionMejora' : 'relacionEmpeora');
      if (capa?.id === 'relaciones') pintarCapa();
    }
  }
  /** Quién ha entrado en una organización o ha salido: se ve y, si es de las del país, suena. */
  function mirarAdhesiones(): void {
    // (Las noticias del propio país ya suenan solas.)
    const suya = adhesiones
      ?.refrescar()
      .find(({ org, pais }) => pais !== miPais && esMiembro(partida!, org, miPais!));
    if (suya)
      reproducir(suya.que === 'entra' || suya.que === 'readmite' ? 'entraMiembro' : 'saleMiembro');
  }
  function refrescarMarcas(): void {
    marcas?.refrescar();
    mirarRelaciones();
    mirarAdhesiones();
    yacimientos?.refrescar();
    const nuevos = contagio?.refrescar() ?? [];
    if (nuevos.length > 0) {
      reproducir(nuevos.some((h) => h.contagia) ? 'contagio' : 'huidaEnElMapa');
    }
    // (Las noticias del propio país ya suenan solas.)
    const mudanza = mudanzas
      ?.refrescar()
      .find(({ hecho, de, a }) => hecho.pais !== miPais && (de === miPais || a === miPais));
    if (mudanza) reproducir(mudanza.a === miPais ? 'llegaInversion' : 'seVaEmpresa');
  }
  let franja: FranjaNoticias | null = null;
  function ponerNoticias(): void {
    if (!partida || !elemento.isConnected) return;
    franja?.elemento.remove();
    franja = crearFranja(partida, {
      abrir: abrirNoticia,
      abrirTodas: () => abrirElemento('noticias'),
    });
    elemento.append(franja.elemento);
    document.body.classList.add('con-franja');
    refrescarMarcas();
  }
  if (partida) mapa.paisJugador = partida.jugador.paisId;
  // Ajustes se abre también en la partida (tarea f14-t2): lo que se cambia se nota al momento.
  const dejarDeEscucharAjustes = alCambiarAjuste((clave, valor) => {
    if (clave === 'pausaSucesos' || clave === 'avisos') {
      motor?.enviar({
        tipo: 'ajustes',
        pausaAutomatica: leerAjuste('pausaSucesos'),
        avisos: preferenciasAvisos(),
      });
    } else if (clave === 'intensidadTerreno') mapa.terrenoVisible = Number(valor);
    else if (clave === 'brilloAgua') brillo.hidden = !valor;
    else if (clave === 'medidorFps') medidor.hidden = !valor;
    else if (clave === 'nocheMapa') {
      if (valor) moverNoche(fraccionActual());
      else mapa.solDelJuego = null;
    }
  });
  moverNoche(fraccionActual());
  if (tiempo) {
    barraPartida?.marcarPausa(tiempo.velocidad === 0);
    atenuarMusica(tiempo.velocidad === 0);
  }
  mapa.alDibujar = ({ fps, msUltimo, nivel }) => {
    marcas?.colocar();
    contagio?.colocar();
    mudanzas?.colocar();
    movimientos?.refrescar();
    redes?.refrescar();
    redDeLuz?.refrescar();
    flujos?.refrescar();
    comercio?.refrescar();
    pasos?.refrescar();
    mirarRelaciones();
    apagones?.refrescar();
    if (cobertura?.refrescar().length) reproducir('coberturaEnElMapa');
    sequias?.refrescar();
    yacimientos?.refrescar();
    movimientos?.colocar();
    redes?.colocar();
    redDeLuz?.colocar();
    flujos?.colocar();
    comercio?.colocar();
    pasos?.colocar();
    relaciones?.colocar();
    adhesiones?.colocar();
    apagones?.colocar();
    cobertura?.colocar();
    sequias?.colocar();
    yacimientos?.colocar();
    obras?.refrescar();
    obras?.colocar();
    propagacion?.colocar();
    if (!medidor.hidden) medidor.textContent = `${fps} fps · ${msUltimo.toFixed(1)} ms · ${nivel}`;
  };
  const alternarMedidor = (evento: KeyboardEvent): void => {
    if (evento.key === 'm' || evento.key === 'M') {
      alternarSonido();
      return;
    }
    if (evento.key === 'c' || evento.key === 'C') {
      // Desplegable de capas (decisión del jugador: una tecla para abrirlo, no una por capa).
      evento.preventDefault();
      selector.alternar();
      return;
    }
    if (evento.key !== 'f' && evento.key !== 'F') return;
    medidor.hidden = !medidor.hidden;
    guardarAjuste('medidorFps', !medidor.hidden);
    mapa.pedirDibujo();
  };
  lienzo.addEventListener('keydown', alternarMedidor);

  let conjunto: ConjuntoPaises | null = null;
  // Régimen y cargos de 2010 (tarea f8-t1) y la última pestaña de ficha que miró el jugador.
  let gobiernos: ConjuntoGobiernos | null = null;
  let pestanaFicha = 'resumen';
  let recuadroDe: unknown = null;
  /**
   * Capa de datos activa; null es la capa política. Se recuerda la última elegida; «?capa=paro»
   * en la dirección elige otra al abrir.
   */
  let capa: CapaDatos | null = capaPorId(
    new URLSearchParams(location.search).get('capa') ?? leerAjuste('capaMapa'),
  );
  // (En una partida, el petróleo, el gas y el carbón están con los demás recursos; fuera, no hay datos vivos.)
  if (capa && partida && capa.soloFuera) {
    mirarEnElMapa(capa.id as Recurso);
    capa = capaPorId('recursos');
  } else if (capa && !partida && capa.soloPartida) capa = null;
  selector.marcar(capa?.id ?? POLITICA);
  /** Los datos de la partida que ya no son los de 2010 (tarea f26-t3). */
  const vivos: DatosVivos = (campo, pais) => {
    if (partida && campo === 'parteDelRecurso') return parteDelRecurso(partida, pais.id);
    if (partida && campo === 'parteDelProducto') return parteDelProducto(partida, pais.id);
    if (partida && campo === 'relacion')
      return partida.paises[pais.id]?.economia
        ? relacionEntre(partida, paisQueSeMira()!, pais.id)
        : null;
    if (partida && campo === 'alianza') return claseEnElMapa(partida, paisQueSeMira()!, pais.id);
    if (partida && campo === 'parteDelComercio')
      return parteDelComercio(partida, paisQueSeMira()!, pais.id);
    return partida?.paises[pais.id]?.economia && esCampoVivo(campo)
      ? datoVivo(partida, pais.id, campo, pais.datos)
      : undefined;
  };
  /** De la leyenda de las alianzas a su pantalla. */
  const abrirAlianza = (que: LoQueSeMira): void => {
    if (que !== 'defensa') mirarOrg(partida!, que);
    void (que === 'defensa'
      ? abrirElemento('pactos', 'vigor')
      : abrirElemento('organizaciones', 'miembros'));
  };
  const pintarCapa = (): void => {
    propagacion?.refrescar();
    if (!capa || !conjunto) {
      mapa.capa = null;
      leyenda.hidden = true;
      leyenda.replaceChildren();
      recuadroDe = null;
      if (senalado) mostrarRecuadro(senalado.objetivo, senalado.x, senalado.y);
      return;
    }
    // Las capas por región necesitan los datos de las regiones; al llegar, se vuelve a pintar.
    if (capa.porRegion) cargarDatosRegiones();
    const coloreado = colorearCapa(capa, conjunto.paises, vivos);
    const deRecursos = partida && capa.id === 'recursos';
    const mirado = esDelMirado(capa) ? paisQueSeMira() : null;
    if (mirado) coloreado.colores.set(mirado, COLOR_DEL_MIRADO);
    if (deRecursos) coloreado.region = colorDeRegion(partida, capa);
    else if (datosRegiones) coloreado.region = colorearRegiones(capa, lasRegiones());
    yacimientos?.refrescar();
    mapa.capa = coloreado;
    reemplazar(
      leyenda,
      ...contenidoLeyenda(
        capa,
        mapa.hayPaisesSinDatos(coloreado),
        coloreado.sinDatos,
        partida && (DE_LA_PARTIDA.has(capa.id) || esCampoVivo(capa.campo))
          ? partida.fecha
          : undefined,
      ),
    );
    if (deRecursos) {
      // Qué recurso se mira, bajo el nombre de la capa.
      const unidad = leyenda.querySelector('.leyenda__unidad');
      unidad?.before(elegirRecurso(pintarCapa));
      if (unidad) unidad.textContent = unidadDelMapa();
    }
    if (partida && capa.id === 'producto') {
      const unidad = leyenda.querySelector('.leyenda__unidad');
      unidad?.before(elegirProducto(pintarCapa));
      if (unidad) unidad.textContent = unidadDelProducto();
    }
    if (partida && capa.id === 'alianzas') {
      leyenda
        .querySelector('.leyenda__unidad')
        ?.replaceWith(elegirAlianza(pintarCapa, abrirAlianza));
      leyenda.append(
        el(
          'p',
          { class: 'leyenda__pie' },
          pieDeAlianzas(partida, nombrePais(paisQueSeMira() ?? partida.jugador.paisId)),
        ),
      );
    } else if (mirado)
      leyenda.append(
        capa.id === 'relaciones'
          ? el(
              'p',
              { class: 'leyenda__pie' },
              t('juego.diplomacia.mapa.mirado', { pais: nombrePais(mirado) }),
            )
          : leyendaDeComercio(nombrePais(mirado)),
      );
    leyenda.hidden = false;
    // La ficha que está a la vista cambia de dato.
    recuadroDe = null;
    if (senalado) mostrarRecuadro(senalado.objetivo, senalado.x, senalado.y);
  };

  // Datos de las regiones (Fase 5): se descargan la primera vez que se señala una región.
  let datosRegiones: ConjuntoRegiones | null = null;
  let cargandoDatosRegiones = false;
  let senalado: { objetivo: Objetivo; x: number; y: number } | null = null;
  let seleccion: Objetivo | null = null;
  const datosDe = (region: RegionSenalada): DatosRegion | null => {
    const suyos = datosRegiones ? (lasRegiones()[region.id] ?? null) : null;
    return suyos && partida && capa?.id === 'recursos'
      ? { ...suyos, recurso: parteDeLaRegion(partida, region.id) }
      : suyos;
  };
  /** Las regiones como están ahora en la partida (Fase 36); se rehacen cada mes. */
  let regionesDeAhora: { fecha: string; regiones: ConjuntoRegiones['regiones'] } | null = null;
  const lasRegiones = (): ConjuntoRegiones['regiones'] => {
    const de2010 = datosRegiones?.regiones ?? {};
    if (!partida) return de2010;
    const fecha = partida.fecha.slice(0, 7);
    if (regionesDeAhora?.fecha !== fecha) {
      regionesDeAhora = { fecha, regiones: regionesEnVivo(partida, de2010) };
    }
    return regionesDeAhora.regiones;
  };
  const cargarDatosRegiones = (): void => {
    if (datosRegiones || cargandoDatosRegiones) return;
    cargandoDatosRegiones = true;
    fetch('./data/regiones-2010-datos.json')
      .then((r) => (r.ok ? (r.json() as Promise<ConjuntoRegiones>) : Promise.reject(new Error())))
      .then((datos) => {
        datosRegiones = datos;
        regionesDeAhora = null;
        if (capa?.porRegion) pintarCapa();
        // Se repintan la ficha y el panel que esperaban los datos.
        recuadroDe = null;
        if (senalado?.objetivo.tipo === 'region') {
          mostrarRecuadro(senalado.objetivo, senalado.x, senalado.y);
        }
        if (seleccion?.tipo === 'region') pintarPanel(seleccion);
      })
      .catch(() => {
        cargandoDatosRegiones = false;
      });
  };

  // Economía, recursos y ciudades de las regiones (tarea f9-t3): al abrir la ficha de una región.
  let economiaRegiones: ConjuntoEconomiaRegiones | null = null;
  let cargandoEconomia = false;
  let pestanaRegion: string | undefined;
  const cargarEconomiaRegiones = (): void => {
    if (economiaRegiones || cargandoEconomia) return;
    cargandoEconomia = true;
    fetch('./data/regiones-2010-economia.json')
      .then((r) =>
        r.ok ? (r.json() as Promise<ConjuntoEconomiaRegiones>) : Promise.reject(new Error()),
      )
      .then((datos) => {
        economiaRegiones = datos;
        if (seleccion?.tipo === 'region') pintarPanel(seleccion);
      })
      .catch(() => {
        cargandoEconomia = false;
      });
  };

  /** Recuadro al lado del ratón con la ficha breve de lo señalado (país, región o ciudad). */
  const mostrarRecuadro = (objetivo: Objetivo | null, x: number, y: number): void => {
    // Lo que se señala: el código del país, la región o la propia ciudad.
    const clave =
      objetivo?.tipo === 'ciudad'
        ? objetivo.ciudad
        : objetivo?.tipo === 'region'
          ? objetivo.region.id
          : (objetivo?.id ?? null);
    const pais = objetivo?.tipo === 'pais' && conjunto ? conjunto.paises[objetivo.id] : undefined;
    if (objetivo === null || (objetivo.tipo === 'pais' && (!pais || !conjunto))) {
      recuadro.hidden = true;
      recuadroDe = null;
      return;
    }
    if (objetivo.tipo === 'region') cargarDatosRegiones();
    if (recuadroDe !== clave) {
      reemplazar(
        recuadro,
        ...(objetivo.tipo === 'ciudad'
          ? contenidoRecuadroCiudad(objetivo.ciudad, conjunto)
          : objetivo.tipo === 'region'
            ? contenidoRecuadroRegion(
                objetivo.region,
                conjunto,
                datosDe(objetivo.region),
                capa,
                vivos,
              )
            : contenidoRecuadro(pais!, conjunto!, capa, vivos)),
      );
      recuadroDe = clave;
    }
    recuadro.hidden = false;
    // Al lado del ratón, sin salirse de la pantalla.
    const margen = 16;
    const ancho = recuadro.offsetWidth;
    const alto = recuadro.offsetHeight;
    const izquierda = x + margen + ancho > elemento.clientWidth ? x - margen - ancho : x + margen;
    const arriba = Math.min(y + margen, elemento.clientHeight - alto - 8);
    recuadro.style.transform = `translate(${Math.max(8, izquierda)}px, ${Math.max(8, arriba)}px)`;
  };
  mapa.alSenalar = (objetivo, x, y) => {
    senalado = objetivo ? { objetivo, x, y } : null;
    mostrarRecuadro(objetivo, x, y);
  };

  /** Panel de la derecha con la ficha de lo seleccionado; devuelve si hay algo que mostrar. */
  /** Un país con los habitantes que tiene ahora en la partida (Fase 35). */
  const conPoblacionDeAhora = (pais: PaisDatos): PaisDatos => ({
    ...pais,
    datos: {
      ...pais.datos,
      ...datosDePoblacion(partida?.paises[pais.id], pais.datos.superficie),
    },
  });
  const pibDeAhora = (de: Partida, id: string): Record<string, number> => {
    const pib = de.paises[id]?.economia?.pib;
    const porHabitante = datoVivo(de, id, 'pibPerCapita');
    return { ...(pib ? { pib } : {}), ...(porHabitante ? { pibPerCapita: porHabitante } : {}) };
  };
  const pintarPanel = (objetivo: Objetivo): boolean => {
    const pais = objetivo.tipo === 'pais' && conjunto ? conjunto.paises[objetivo.id] : undefined;
    if (objetivo.tipo === 'pais' && (!pais || !conjunto)) return false;
    const quitar = (): void => mapa.seleccionar(null);
    if (objetivo.tipo === 'region') {
      cargarDatosRegiones();
      cargarEconomiaRegiones();
    }
    reemplazar(
      panel,
      ...(objetivo.tipo === 'ciudad'
        ? contenidoPanelCiudad(objetivo.ciudad, conjunto, quitar, () =>
            mapa.seleccionar(objetivo.ciudad.pais),
          )
        : objetivo.tipo === 'region'
          ? contenidoPanelRegion(
              objetivo.region,
              conjunto,
              datosDe(objetivo.region),
              quitar,
              () => mapa.seleccionar(objetivo.region.pais),
              {
                economia: economiaRegiones
                  ? (economiaRegiones.regiones[objetivo.region.id] ?? null)
                  : undefined,
                ...(pestanaRegion ? { pestana: pestanaRegion } : {}),
                alCambiarPestana: (id) => {
                  pestanaRegion = id;
                },
                alIrACiudad: (nombre) =>
                  mapa.irA({ tipo: 'ciudad', nombre, pais: objetivo.region.pais }),
              },
            )
          : contenidoPanel(conPoblacionDeAhora(pais!), conjunto!, quitar, {
              gobiernos,
              colorPais: mapa.colorDePais(pais!.id),
              pestana: pestanaFicha,
              alCambiarPestana: (id) => {
                pestanaFicha = id;
              },
              ...(partida
                ? {
                    economiaEnVivo: () => ({
                      economia: partida.paises[pais!.id]?.economia ?? null,
                      fecha: partida.fecha,
                      moneda: monedaEnUnaLinea(partida, pais!.id),
                    }),
                    presupuestoEnVivo: () => fuentePresupuesto(pais!.id),
                    deAhora: pibDeAhora(partida, pais!.id),
                    sectores: () => [
                      ...sectoresDeLaFicha(partida, pais!.id, () => {
                        mirarSectores(partida, pais!.id);
                        abrirElemento('sectores', 'sectores');
                      }),
                      // (Y lo que se comercia con él: tarea f56-t2.)
                      ...comercioDeLaFicha(partida, pais!.id, (socio) => {
                        mirarComercio(partida, { socio });
                        abrirElemento('comercio', 'socio');
                      }),
                    ],
                    historial: () => historialPais(partida, pais!.id, abrirNoticia),
                    organizaciones: () =>
                      orgsDeLaFicha(partida, pais!.id, (org) => {
                        mirarOrg(partida, org);
                        abrirElemento('organizaciones', 'resumen');
                      }),
                    ...(pais!.id !== partida.jugador.paisId
                      ? {
                          // (Hablar con quien lo gobierna: Fase 34.)
                          reunirse: () =>
                            reunirseConSuLider(partida, pais!.id, () => {
                              mirarRelacion(partida, pais!.id);
                              abrirElemento('diplomacia', 'pais');
                            }),
                          comparar: {
                            con: conjunto!.paises[partida.jugador.paisId]!.nombre,
                            alPulsar: () => {
                              compararCon(pais!.id);
                              abrirElemento('economia', 'indicadores');
                            },
                          },
                        }
                      : {}),
                  }
                : {}),
            })),
    );
    return true;
  };
  mapa.alSeleccionar = (objetivo) => {
    seleccion = objetivo;
    // (Los socios son los del país que se mira.)
    if (capa && esDelMirado(capa)) pintarCapa();
    if (objetivo === null || !pintarPanel(objetivo)) {
      if (!panel.hidden) reproducir('deseleccionar');
      panel.hidden = true;
      panel.replaceChildren();
      return;
    }
    if (panel.hidden) reproducir('abrirPanel');
    if (!llegandoDeBusqueda) reproducir('seleccionar');
    panel.hidden = false;
  };
  const alPulsarEscape = (evento: KeyboardEvent): void => {
    if (evento.key === 'Escape' && mapa.haySeleccion && !evento.defaultPrevented) {
      evento.preventDefault();
      mapa.seleccionar(null);
      lienzo.focus({ preventScroll: true });
    }
  };
  document.addEventListener('keydown', alPulsarEscape);
  fetch('./data/paises-2010.json')
    .then((respuesta) => {
      if (!respuesta.ok) throw new Error(String(respuesta.status));
      return respuesta.json() as Promise<ConjuntoPaises>;
    })
    .then((datos) => {
      conjunto = datos;
      mapa.nombres = new Map(Object.values(datos.paises).map((pais) => [pais.id, pais.nombre]));
      mapa.nombresAbreviados = new Map(
        Object.keys(datos.paises).flatMap((id) => {
          const clave = `juego.mapa.nombresCortos.${id}`;
          const corto = t(clave);
          return corto === clave ? [] : [[id, corto] as [string, string]];
        }),
      );
      // Una partida guardada que ya había acabado (tarea f31-t3).
      if (partida?.fin && !finAbierto()) contarFin();
      pintarCapa();
      const propio = partida ? datos.paises[partida.jugador.paisId] : undefined;
      if (propio) barraPartida?.ponerNombrePais(propio.nombre, propio.capital);
      // Con los nombres ya cargados, las noticias que trae la partida.
      ponerNoticias();
    })
    .catch(() => {
      // Sin datos el mapa sigue funcionando; solo faltan las fichas.
    });
  fetch('./data/gobiernos-2010.json')
    .then((respuesta) =>
      respuesta.ok
        ? (respuesta.json() as Promise<ConjuntoGobiernos>)
        : Promise.reject(new Error(String(respuesta.status))),
    )
    .then((datos) => {
      gobiernos = datos;
      ponerLideres((pais) => {
        const cargo = datos.paises[pais] && representante(datos.paises[pais]);
        const persona = cargo && datos.personas[cargo.persona];
        return persona
          ? {
              persona: cargo.persona,
              nombre: persona.nombre,
              sexo: persona.sexo,
              edad: persona.nacimiento === null ? null : 2010 - persona.nacimiento,
              cargo: cargo.cargo,
            }
          : null;
      });
      // Si ya había un país abierto, su ficha se completa con el gobierno.
      if (seleccion?.tipo === 'pais') pintarPanel(seleccion);
    })
    .catch(() => {
      // Sin este archivo la ficha sale sin cargos.
    });
  mapa
    .iniciar()
    .then(() => {
      estado.remove();
      // Con los países del mapa ya cargados, la leyenda sabe si alguno se queda sin dato.
      pintarCapa();
      // En una partida, el mapa va al país del jugador y abre su ficha.
      if (partida) mapa.irA({ tipo: 'pais', id: partida.jugador.paisId });
      // Con las ciudades ya cargadas se sabe dónde está la capital: la noche, en su sitio.
      moverNoche(fraccionActual());
      refrescarMarcas();
    })
    .catch(() => {
      estado.textContent = t('juego.mapa.error');
    });

  /**
   * Menú contextual del mapa (tarea f7-t2, decisión del jugador): con el clic derecho sobre un
   * país, una región o una ciudad, o con la tecla de menú (o Mayús + F10) sobre lo
   * seleccionado. De momento, lo que ya se puede hacer: ver la ficha, centrar y acercar.
   */
  const nombrePais = (id: string): string => conjunto?.paises[id]?.nombre ?? id;
  const abrirMenuMapa = (objetivo: Objetivo | null, x: number, y: number): void => {
    const opciones: (OpcionMenu | typeof SEPARADOR)[] = [];
    let titulo: string | undefined;
    if (objetivo?.tipo === 'ciudad') {
      const { ciudad } = objetivo;
      titulo = ciudad.nombre;
      opciones.push(
        {
          etiqueta: t('juego.mapa.menu.verCiudad'),
          icono: 'poblacion',
          accion: () => mapa.seleccionarCiudad(ciudad),
        },
        {
          etiqueta: t('juego.mapa.menu.verFichaDe', { pais: nombrePais(ciudad.pais) }),
          icono: 'politica',
          accion: () => mapa.seleccionar(ciudad.pais),
        },
      );
    } else if (objetivo?.tipo === 'region') {
      const { region } = objetivo;
      titulo = region.nombre;
      opciones.push(
        {
          etiqueta: t('juego.mapa.menu.verRegion'),
          icono: 'capas',
          accion: () => mapa.seleccionarRegion(region.id),
        },
        {
          etiqueta: t('juego.mapa.menu.verFichaDe', { pais: nombrePais(region.pais) }),
          icono: 'politica',
          accion: () => mapa.seleccionar(region.pais),
        },
      );
    } else if (objetivo?.tipo === 'pais') {
      titulo = nombrePais(objetivo.id);
      opciones.push({
        etiqueta: t('juego.mapa.menu.verFicha'),
        icono: 'politica',
        accion: () => mapa.seleccionar(objetivo.id),
      });
    }
    if (opciones.length > 0) opciones.push(SEPARADOR);
    opciones.push(
      { etiqueta: t('juego.mapa.menu.centrar'), accion: () => mapa.centrarEn(x, y) },
      {
        etiqueta: t('juego.mapa.menu.acercar'),
        atajo: '+',
        accion: () => mapa.alPedirZoom(2, x, y),
      },
      { etiqueta: t('juego.mapa.menu.verMundo'), accion: () => mapa.verMundo() },
    );
    const caja = lienzo.getBoundingClientRect();
    abrirMenuContextual({
      etiqueta: t('juego.mapa.menu.etiqueta'),
      ...(titulo ? { titulo } : {}),
      opciones,
      x: caja.left + x,
      y: caja.top + y,
    });
  };
  lienzo.addEventListener('contextmenu', (evento) => {
    evento.preventDefault();
    const caja = lienzo.getBoundingClientRect();
    const x = evento.clientX - caja.left;
    const y = evento.clientY - caja.top;
    // Abierto desde el teclado, el navegador no da un punto del mapa: se usa lo seleccionado.
    if (evento.clientX === 0 && evento.clientY === 0) abrirMenuTeclado();
    else abrirMenuMapa(mapa.objetivoEn(x, y), x, y);
  });
  const abrirMenuTeclado = (): void => {
    if (menuAbierto()) return;
    abrirMenuMapa(seleccion, lienzo.clientWidth / 2, lienzo.clientHeight / 2);
  };
  lienzo.addEventListener('keydown', (evento) => {
    if (evento.key === 'ContextMenu' || (evento.key === 'F10' && evento.shiftKey)) {
      evento.preventDefault();
      abrirMenuTeclado();
    }
  });

  const desconectar = conectarGestos(lienzo, mapa);
  // El mapa recibe el teclado nada más abrirse (flechas y +/−).
  lienzo.focus({ preventScroll: true });

  const cerrar = (): void => {
    menuAbierto()?.cerrar(false);
    lienzo.removeEventListener('keydown', alternarMedidor);
    document.removeEventListener('keydown', alPulsarEscape);
    document.removeEventListener('keydown', alTeclearSecciones);
    document.removeEventListener('keydown', alTeclearBuscador);
    document.removeEventListener('keydown', alTeclearTiempo);
    tiempo?.destruir();
    if (avisoAbierto()) cerrarAviso();
    cerrarFin();
    cerrarAlertasEconomicas();
    document.removeEventListener('keydown', alTeclearGuardar, true);
    dejarDeEscucharAjustes();
    indicador.destruir();
    esperando.clear();
    atenuarMusica(false);
    if (animacion !== null) cancelAnimationFrame(animacion);
    motor?.enviar({ tipo: 'terminar' });
    motor?.cerrar();
    buscador.cerrar(false);
    barraPartida?.destruir();
    carril.destruir();
    prepararDespacho({});
    quitarDesplegables();
    prepararRespuestas(null);
    ponerContenido('efectos', null);
    ponerContenidoPestana('noticias', 'noticias', null);
    ponerContenidoPestana('noticias', 'notificaciones', null);
    ponerContenidoPestana('noticias', 'avisos', null);
    ponerContenidoPestana('informe', 'mensual', null);
    document.body.classList.remove('con-franja');
    ponerContenidoPestana('economia', 'indicadores', null);
    ponerContenidoPestana('economia', 'banco', null);
    ponerContenidoPestana('economia', 'moneda', null);
    ponerContenidoPestana('economia', 'bancos', null);
    ponerContenidoPestana('economia', 'bolsa', null);
    ponerContenidoPestana('poblacion', 'poblacion', null);
    ponerContenidoPestana('poblacion', 'migracion', null);
    ponerContenidoPestana('poblacion', 'familias', null);
    ponerContenidoPestana('trabajo', 'mercado', null);
    ponerContenidoPestana('trabajo', 'pensiones', null);
    ponerContenidoPestana('trabajo', 'huelgas', null);
    ponerContenidoPestana('sanidad', 'estado', null);
    ponerContenidoPestana('sanidad', 'modelo', null);
    ponerContenidoPestana('sanidad', 'personal', null);
    ponerContenidoPestana('educacion', 'estado', null);
    ponerContenidoPestana('educacion', 'sistema', null);
    ponerContenidoPestana('educacion', 'profesores', null);
    ponerContenidoPestana('sanidad', 'epidemias', null);
    ponerContenidoPestana('regiones', 'territorio', null);
    ponerContenido('presupuesto', null);
    for (const ministerio of MINISTERIOS) {
      ponerContenidoPestana(elementoDeMinisterio(ministerio), 'presupuesto', null);
      ponerContenidoPestana(elementoDeMinisterio(ministerio), 'resumen', null);
      ponerContenidoPestana(elementoDeMinisterio(ministerio), 'impuestos', null);
    }
    ponerContenidoPestana(elementoDeMinisterio('economia'), 'deuda', null);
    ponerContenidoPestana('impuestos', 'impuestos', null);
    ponerContenidoPestana('impuestos', 'simulador', null);
    ponerContenidoPestana('parlamento', 'impuestos', null);
    ponerContenidoPestana('parlamento', 'hemiciclo', null);
    ponerContenidoPestana('consejo', 'ministerios', null);
    // Las ventanas de las secciones no siguen abiertas fuera del mapa.
    cerrarVentanas();
    desconectar();
    mapa.destruir();
    elemento.remove();
  };
  /**
   * Antes de salir (tarea f14-t2, decisión del jugador): si hay algo jugado sin guardar, pregunta
   * «¿Guardar antes de salir?»; si no, solo confirma. El tiempo se para mientras.
   */
  const pedirSalida = async (): Promise<boolean> => {
    if (!tiempo) return true;
    const seguir = pausarMientras();
    if (!hayCambios()) {
      const salir = await confirmarSalidaDePartida();
      if (!salir) seguir();
      return salir;
    }
    const respuesta = await pedirEleccion({
      titulo: t('juego.guardado.salir.titulo'),
      texto: t('juego.guardado.salir.texto'),
      respuestas: [
        { id: 'cancelar', texto: t('juego.guardado.salir.cancelar') },
        { id: 'sinGuardar', texto: t('juego.guardado.salir.sinGuardar'), estilo: 'peligro' },
        { id: 'guardar', texto: t('juego.guardado.salir.guardar'), estilo: 'principal' },
      ],
    });
    if (respuesta === 'sinGuardar') return true;
    if (respuesta === 'guardar') {
      const guardada =
        ranuraActual !== null ? await guardarEnRanura(ranuraActual) : await elegirRanura(false);
      if (guardada) return true;
    }
    seguir();
    return false;
  };
  /** El menú de la partida, bajo el botón «Menú» (tarea f14-t2). */
  const abrirMenuPartida = (): void => {
    const caja = volver.getBoundingClientRect();
    abrirMenuContextual({
      etiqueta: t('juego.guardado.menu.titulo'),
      opciones: [
        {
          etiqueta: t('juego.guardado.menu.guardar'),
          icono: 'guardar',
          atajo: 'Ctrl+S',
          accion: guardarRapido,
        },
        {
          etiqueta: t('juego.guardado.menu.guardarEn'),
          icono: 'guardar',
          accion: () => void elegirRanura(),
        },
        { etiqueta: t('juego.guardado.menu.cargar'), icono: 'cargar', accion: () => elegirCarga() },
        {
          etiqueta: t('juego.guardado.menu.ajustes'),
          icono: 'ajustes',
          accion: () => {
            const seguir = pausarMientras();
            void abrirAjustes().cerrada.then(seguir);
          },
        },
        {
          etiqueta: t('juego.guardado.menu.exportar'),
          icono: 'exportar',
          accion: () => void exportarArchivo(),
        },
        SEPARADOR,
        {
          etiqueta: t('juego.guardado.menu.salir'),
          icono: 'salir',
          accion: () => {
            void pedirSalida().then((salir) => {
              if (salir) alCerrar();
            });
          },
        },
      ],
      x: caja.left,
      y: caja.bottom + 6,
    });
  };
  volver.addEventListener('click', () => {
    if (!partida) {
      reproducir('boton');
      alCerrar();
      return;
    }
    abrirMenuPartida();
  });
  return { elemento, mapa, partida, pedirSalida, hayCambios, cerrar };
}
