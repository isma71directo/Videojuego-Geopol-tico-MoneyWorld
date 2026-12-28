/**
 * Motor de sonido (tarea f4-t4, GDD 7.1): efectos de interfaz sintetizados con Web Audio, sin
 * archivos de audio. Reglas del GDD:
 *  - Empieza tras la primera interacción del jugador (un clic o una tecla).
 *  - Botón de silencio siempre a mano y volúmenes separados de música y efectos.
 *  - Ningún aviso se da solo con sonido: estos efectos acompañan a algo que ya se ve.
 */

/** Una nota o un soplo de ruido de un efecto. Tiempos en segundos; volumen de 0 a 1. */
export interface Nota {
  forma: OscillatorType | 'ruido';
  inicio: number;
  duracion: number;
  /** Frecuencia del tono (Hz); en el ruido, la del filtro. */
  frecuencia: number;
  /** Si cambia a lo largo de la nota (barrido). */
  frecuenciaFinal?: number;
  volumen: number;
}

export type Efecto =
  | 'seleccionar'
  | 'deseleccionar'
  | 'abrirPanel'
  | 'boton'
  | 'capa'
  | 'abrirVentana'
  | 'cerrar'
  | 'pestana'
  | 'menu'
  | 'resaltar'
  | 'comenzar'
  | 'pausa'
  | 'seguir'
  | 'velocidad'
  | 'aviso'
  | 'guardado'
  | 'alertaRecesion'
  | 'alertaParo'
  | 'alertaInflacion'
  | 'alertaInflacionGrave'
  | 'alertaDeflacion'
  | 'alertaCrisisDeuda'
  | 'alertaRatingBaja'
  | 'alertaRatingSube'
  | 'alertaSinTesoreria'
  | 'alertaTesoreriaBaja'
  | 'alertaAyudaRetirada'
  | 'deslizadorSube'
  | 'deslizadorBaja'
  | 'presupuestoAprobado'
  | 'subasta'
  | 'negociacionAcuerdo'
  | 'negociacionContraoferta'
  | 'negociacionRechazo'
  | 'negociacionRuptura'
  | 'impuestoSube'
  | 'impuestoBaja'
  | 'impuestoAprobado'
  | 'cajaSube'
  | 'cajaBaja'
  | 'pasaMaximo'
  | 'tiposSuben'
  | 'tiposBajan'
  | 'dineroNuevo'
  | 'monedaBaja'
  | 'monedaSube'
  | 'monedaNueva'
  | 'despachoAbrir'
  | 'despachoIr'
  | 'alertaCatastrofe'
  | 'alertaAccidente'
  | 'alertaCrisis'
  | 'alertaProtesta'
  | 'alertaBuenaNoticia'
  | 'alertaBanco'
  | 'alertaBolsa'
  | 'contagio'
  | 'campanaBolsa'
  | 'pidenAyuda'
  | 'ayudaEnviada'
  | 'votacionEmpieza'
  | 'votoCuenta'
  | 'votacionGanada'
  | 'votacionPerdida'
  | 'alertaImpago'
  | 'alertaEstallido'
  | 'finPartida'
  | 'prestamoFirmado'
  | 'bonosALaVenta'
  | 'presionAcreedor'
  | 'obraInaugurada'
  | 'obraEmpieza'
  | 'apagon'
  | 'corteLuz'
  | 'deudaPerdida'
  | 'accionOperacion'
  | 'accionPrograma'
  | 'accionIntervencion'
  | 'accionEmergencia'
  | 'accionRetirada'
  | 'reunionEmpieza'
  | 'reunionBien'
  | 'reunionMal'
  | 'reunionContra'
  | 'reunionAcuerdo'
  | 'reunionPlante'
  | 'reunionPeticion'
  | 'firmaAcuerdo'
  | 'firmaRechazada'
  | 'alertaRefugiados'
  | 'huidaEnElMapa'
  | 'flujosEnElMapa'
  | 'corteSuministro'
  | 'vuelveSuministro'
  | 'buscaYacimiento'
  | 'yacimientoEncontrado'
  | 'minaAbierta'
  | 'minaSeApaga'
  | 'sondeoVacio'
  | 'corteDeVentas'
  | 'selloDeAduana'
  | 'reservaLlena'
  | 'empresaPublica'
  | 'cambioDePrecio'
  | 'sectorEnMarcha'
  | 'cierraEmpresa'
  | 'abreEmpresa'
  | 'empresaApurada'
  | 'compraEmpresa'
  | 'relacionMejora'
  | 'relacionEmpeora'
  | 'entraMiembro'
  | 'saleMiembro'
  | 'sintoniaCampana'
  | 'agendaPuesta'
  | 'banderaSube'
  | 'fanfarria'
  | 'firmaTratado'
  | 'celda'
  | 'informeSecreto'
  | 'operacionEnMarcha'
  | 'operacionSale'
  | 'sirenas'
  | 'almacenEntra'
  | 'encargoGanado'
  | 'almacenSale'
  | 'llegaAvion'
  | 'flashes'
  | 'llegaInversion'
  | 'sirenaBarco'
  | 'seVaEmpresa'
  | 'fabricaNueva'
  | 'marVacio'
  | 'redNueva'
  | 'cortesDeAgua'
  | 'vuelveElAgua'
  | 'llegaElTrasvase'
  | 'ciberataque'
  | 'coberturaEnElMapa'
  | 'alertaHuelga'
  | 'alertaConvocatoria'
  | 'planRegional'
  | 'pasaAnio'
  | 'movimientosEnElMapa'
  | 'avisoEpidemia'
  | 'alertaEpidemia'
  | 'vacunaLista'
  | 'contagiosEnElMapa'
  | 'fronteraAbre'
  | 'fronteraCierra'
  | 'accionHecha'
  | 'accionFallida'
  | 'propuesta'
  | 'desacuerdo'
  | 'nombramiento'
  | 'campana'
  | 'escandalo'
  | 'avisoAsesor'
  | 'avisoAsesorGrave'
  | 'informeNuevo'
  | 'pagina';

/** Efectos de interfaz: cortos, suaves y en tonos que no cansan. */
export const EFECTOS: Record<Efecto, readonly Nota[]> = {
  // Dos notas que suben (mi y si): «elegido».
  seleccionar: [
    { forma: 'sine', inicio: 0, duracion: 0.09, frecuencia: 659.3, volumen: 0.22 },
    { forma: 'triangle', inicio: 0.06, duracion: 0.14, frecuencia: 987.8, volumen: 0.16 },
  ],
  // Las mismas notas, bajando: «quitado».
  deseleccionar: [
    { forma: 'sine', inicio: 0, duracion: 0.08, frecuencia: 880, volumen: 0.16 },
    { forma: 'sine', inicio: 0.05, duracion: 0.12, frecuencia: 587.3, volumen: 0.14 },
  ],
  // Un soplo de aire que se abre, como una hoja de papel.
  abrirPanel: [
    {
      forma: 'ruido',
      inicio: 0,
      duracion: 0.22,
      frecuencia: 700,
      frecuenciaFinal: 2600,
      volumen: 0.1,
    },
  ],
  // Cambiar la capa del mapa (tarea f6-t4): una hoja de atlas que pasa y una nota suave.
  capa: [
    {
      forma: 'ruido',
      inicio: 0,
      duracion: 0.16,
      frecuencia: 1800,
      frecuenciaFinal: 600,
      volumen: 0.06,
    },
    { forma: 'sine', inicio: 0.05, duracion: 0.2, frecuencia: 784, volumen: 0.11 },
    { forma: 'sine', inicio: 0.09, duracion: 0.19, frecuencia: 1174.7, volumen: 0.06 },
  ],
  // Un toque seco y corto.
  boton: [
    {
      forma: 'triangle',
      inicio: 0,
      duracion: 0.05,
      frecuencia: 1320,
      frecuenciaFinal: 990,
      volumen: 0.12,
    },
  ],
  // Navegación (tarea f7-t4). Abrir una ventana: un tono que sube con un soplo breve.
  abrirVentana: [
    {
      forma: 'ruido',
      inicio: 0,
      duracion: 0.12,
      frecuencia: 1200,
      frecuenciaFinal: 3000,
      volumen: 0.05,
    },
    {
      forma: 'sine',
      inicio: 0,
      duracion: 0.12,
      frecuencia: 440,
      frecuenciaFinal: 660,
      volumen: 0.12,
    },
    { forma: 'triangle', inicio: 0.06, duracion: 0.14, frecuencia: 987.8, volumen: 0.06 },
  ],
  // Cerrar una ventana o un panel: lo mismo al revés, más corto y más bajo.
  cerrar: [
    {
      forma: 'ruido',
      inicio: 0,
      duracion: 0.13,
      frecuencia: 2400,
      frecuenciaFinal: 700,
      volumen: 0.05,
    },
    {
      forma: 'sine',
      inicio: 0.01,
      duracion: 0.11,
      frecuencia: 660,
      frecuenciaFinal: 440,
      volumen: 0.09,
    },
  ],
  // Cambiar de pestaña: un clic suave, más bajo que el de un botón (se oye a menudo).
  pestana: [
    {
      forma: 'triangle',
      inicio: 0,
      duracion: 0.04,
      frecuencia: 1568,
      frecuenciaFinal: 1318.5,
      volumen: 0.07,
    },
    { forma: 'sine', inicio: 0.012, duracion: 0.05, frecuencia: 2637, volumen: 0.025 },
  ],
  // Abrir el menú contextual: dos golpecitos rápidos que suben.
  menu: [
    { forma: 'triangle', inicio: 0, duracion: 0.035, frecuencia: 880, volumen: 0.08 },
    { forma: 'triangle', inicio: 0.035, duracion: 0.05, frecuencia: 1174.7, volumen: 0.07 },
  ],
  // Llegar a un resultado del buscador (tarea f9-t4): tres notas que suben y brillan, a la vez
  // que el contorno late en el mapa.
  resaltar: [
    { forma: 'sine', inicio: 0, duracion: 0.1, frecuencia: 784, volumen: 0.12 },
    { forma: 'sine', inicio: 0.07, duracion: 0.11, frecuencia: 1046.5, volumen: 0.11 },
    { forma: 'triangle', inicio: 0.14, duracion: 0.15, frecuencia: 1568, volumen: 0.08 },
  ],
  // Fanfarria corta al empezar una partida (tarea f10-t4): sol, do, mi y un acorde de sol.
  comenzar: [
    { forma: 'triangle', inicio: 0, duracion: 0.1, frecuencia: 392, volumen: 0.14 },
    { forma: 'triangle', inicio: 0.06, duracion: 0.1, frecuencia: 523.25, volumen: 0.14 },
    { forma: 'triangle', inicio: 0.12, duracion: 0.1, frecuencia: 659.3, volumen: 0.13 },
    { forma: 'sine', inicio: 0.17, duracion: 0.12, frecuencia: 784, volumen: 0.13 },
    { forma: 'sine', inicio: 0.17, duracion: 0.12, frecuencia: 392, volumen: 0.07 },
  ],
  // Reloj de la partida (tarea f11-t4). Pausa: dos notas que bajan, como un freno suave.
  pausa: [
    { forma: 'triangle', inicio: 0, duracion: 0.09, frecuencia: 587.3, volumen: 0.15 },
    { forma: 'triangle', inicio: 0.08, duracion: 0.14, frecuencia: 392, volumen: 0.14 },
  ],
  // Seguir: las mismas dos notas al revés, que suben.
  seguir: [
    { forma: 'triangle', inicio: 0, duracion: 0.09, frecuencia: 392, volumen: 0.14 },
    { forma: 'triangle', inicio: 0.08, duracion: 0.14, frecuencia: 587.3, volumen: 0.15 },
  ],
  // Cambio de velocidad: un «tic» corto con un soplo de ruido, como un engranaje.
  velocidad: [
    { forma: 'square', inicio: 0, duracion: 0.035, frecuencia: 1318.5, volumen: 0.06 },
    { forma: 'ruido', inicio: 0, duracion: 0.05, frecuencia: 3200, volumen: 0.05 },
    { forma: 'sine', inicio: 0.03, duracion: 0.08, frecuencia: 880, volumen: 0.12 },
  ],
  // Aviso de la pausa automática (tarea f13-t4): una campanada de dos notas que bajan (do y sol),
  // más aguda que la pausa y con un armónico suave, para que el jugador mire la ventana del centro.
  aviso: [
    { forma: 'sine', inicio: 0, duracion: 0.13, frecuencia: 1046.5, volumen: 0.16 },
    { forma: 'sine', inicio: 0, duracion: 0.1, frecuencia: 2093, volumen: 0.04 },
    { forma: 'triangle', inicio: 0.11, duracion: 0.19, frecuencia: 784, volumen: 0.15 },
    { forma: 'sine', inicio: 0.11, duracion: 0.19, frecuencia: 392, volumen: 0.06 },
  ],
  // Partida guardada (tarea f14-t4): el «clic» de un cierre y dos notas que suben (re y sol),
  // breves y suaves, porque se oye cada vez que el jugador guarda.
  guardado: [
    { forma: 'ruido', inicio: 0, duracion: 0.035, frecuencia: 2400, volumen: 0.05 },
    { forma: 'triangle', inicio: 0.01, duracion: 0.07, frecuencia: 1174.7, volumen: 0.1 },
    { forma: 'sine', inicio: 0.07, duracion: 0.17, frecuencia: 1568, volumen: 0.12 },
  ],
  // Alertas económicas (tarea f16-t4), cada una con su sonido. Recesión: tres notas graves que
  // bajan despacio (la, fa y re), como una caída.
  alertaRecesion: [
    { forma: 'triangle', inicio: 0, duracion: 0.22, frecuencia: 440, volumen: 0.15 },
    { forma: 'triangle', inicio: 0.2, duracion: 0.22, frecuencia: 349.2, volumen: 0.15 },
    { forma: 'triangle', inicio: 0.4, duracion: 0.42, frecuencia: 293.7, volumen: 0.16 },
    { forma: 'sine', inicio: 0.4, duracion: 0.42, frecuencia: 146.8, volumen: 0.08 },
  ],
  // Paro que se dispara: dos golpes sordos y graves, como una puerta que se cierra.
  alertaParo: [
    { forma: 'ruido', inicio: 0, duracion: 0.06, frecuencia: 500, volumen: 0.08 },
    { forma: 'sine', inicio: 0, duracion: 0.18, frecuencia: 196, volumen: 0.18 },
    { forma: 'ruido', inicio: 0.22, duracion: 0.06, frecuencia: 450, volumen: 0.08 },
    { forma: 'sine', inicio: 0.22, duracion: 0.26, frecuencia: 164.8, volumen: 0.18 },
  ],
  // Inflación alta: tres notas cortas que suben (do, mi y sol), como precios que suben.
  alertaInflacion: [
    { forma: 'square', inicio: 0, duracion: 0.07, frecuencia: 523.3, volumen: 0.06 },
    { forma: 'square', inicio: 0.08, duracion: 0.07, frecuencia: 659.3, volumen: 0.06 },
    { forma: 'triangle', inicio: 0.16, duracion: 0.2, frecuencia: 784, volumen: 0.13 },
  ],
  // Inflación desbocada: la misma subida, más rápida y aguda, que acaba en un intervalo tenso.
  alertaInflacionGrave: [
    { forma: 'square', inicio: 0, duracion: 0.05, frecuencia: 659.3, volumen: 0.06 },
    { forma: 'square', inicio: 0.05, duracion: 0.05, frecuencia: 784, volumen: 0.06 },
    { forma: 'square', inicio: 0.1, duracion: 0.05, frecuencia: 987.8, volumen: 0.06 },
    { forma: 'triangle', inicio: 0.15, duracion: 0.3, frecuencia: 1046.5, volumen: 0.12 },
    { forma: 'triangle', inicio: 0.15, duracion: 0.3, frecuencia: 1480, volumen: 0.07 },
  ],
  // Crisis de deuda (tarea f18-t3): un golpe seco y dos campanadas graves y disonantes (la contra
  // si bemol, y sol sostenido contra la), como una alarma que suena en el banco.
  alertaCrisisDeuda: [
    { forma: 'ruido', inicio: 0, duracion: 0.05, frecuencia: 300, volumen: 0.08 },
    { forma: 'triangle', inicio: 0, duracion: 0.3, frecuencia: 220, volumen: 0.16 },
    { forma: 'triangle', inicio: 0, duracion: 0.3, frecuencia: 233.1, volumen: 0.08 },
    { forma: 'ruido', inicio: 0.32, duracion: 0.05, frecuencia: 260, volumen: 0.08 },
    { forma: 'triangle', inicio: 0.32, duracion: 0.5, frecuencia: 207.7, volumen: 0.16 },
    { forma: 'triangle', inicio: 0.32, duracion: 0.5, frecuencia: 220, volumen: 0.07 },
    { forma: 'sine', inicio: 0.32, duracion: 0.5, frecuencia: 103.8, volumen: 0.08 },
  ],
  // Rating rebajado (tarea f18-t4): un sello que golpea y dos notas que bajan un tono (mi y re).
  alertaRatingBaja: [
    { forma: 'ruido', inicio: 0, duracion: 0.04, frecuencia: 900, volumen: 0.07 },
    { forma: 'triangle', inicio: 0.02, duracion: 0.16, frecuencia: 659.3, volumen: 0.12 },
    { forma: 'triangle', inicio: 0.18, duracion: 0.32, frecuencia: 587.3, volumen: 0.12 },
    { forma: 'sine', inicio: 0.18, duracion: 0.32, frecuencia: 293.7, volumen: 0.06 },
  ],
  // Rating mejorado: el mismo sello y dos notas claras que suben una cuarta (sol y do).
  alertaRatingSube: [
    { forma: 'ruido', inicio: 0, duracion: 0.04, frecuencia: 1200, volumen: 0.06 },
    { forma: 'sine', inicio: 0.02, duracion: 0.14, frecuencia: 784, volumen: 0.12 },
    { forma: 'sine', inicio: 0.16, duracion: 0.3, frecuencia: 1046.5, volumen: 0.12 },
    { forma: 'triangle', inicio: 0.16, duracion: 0.3, frecuencia: 523.3, volumen: 0.05 },
  ],
  // Sin tesorería (tarea f20-t1): unas monedas que caen en una caja vacía y un golpe grave que
  // cierra (la caja se queda vacía: impago).
  alertaSinTesoreria: [
    { forma: 'sine', inicio: 0, duracion: 0.06, frecuencia: 2093, volumen: 0.07 },
    { forma: 'sine', inicio: 0.08, duracion: 0.06, frecuencia: 1760, volumen: 0.06 },
    { forma: 'sine', inicio: 0.15, duracion: 0.06, frecuencia: 1568, volumen: 0.05 },
    { forma: 'ruido', inicio: 0.3, duracion: 0.08, frecuencia: 180, volumen: 0.09 },
    { forma: 'triangle', inicio: 0.3, duracion: 0.45, frecuencia: 110, volumen: 0.16 },
    { forma: 'triangle', inicio: 0.3, duracion: 0.45, frecuencia: 116.5, volumen: 0.08 },
  ],
  // Tesorería baja: dos monedas sueltas que suenan cada vez más graves.
  alertaTesoreriaBaja: [
    { forma: 'sine', inicio: 0, duracion: 0.1, frecuencia: 1318.5, volumen: 0.08 },
    { forma: 'sine', inicio: 0.14, duracion: 0.18, frecuencia: 987.8, volumen: 0.08 },
    { forma: 'triangle', inicio: 0.14, duracion: 0.18, frecuencia: 493.9, volumen: 0.04 },
  ],
  // Ayuda retirada (tarea f20-t3): una puerta que se cierra (golpe seco) y dos notas que caen
  // una quinta (la y re), graves.
  alertaAyudaRetirada: [
    { forma: 'ruido', inicio: 0, duracion: 0.06, frecuencia: 220, volumen: 0.1 },
    { forma: 'triangle', inicio: 0.08, duracion: 0.22, frecuencia: 440, volumen: 0.11 },
    { forma: 'triangle', inicio: 0.3, duracion: 0.42, frecuencia: 293.7, volumen: 0.12 },
    { forma: 'sine', inicio: 0.3, duracion: 0.42, frecuencia: 146.8, volumen: 0.07 },
  ],
  // La subasta del Tesoro (tarea f20-t4): dos golpes de mazo (seco, madera) y una nota clara,
  // «adjudicado». Para emitir y para recomprar.
  subasta: [
    { forma: 'ruido', inicio: 0, duracion: 0.03, frecuencia: 700, volumen: 0.12 },
    { forma: 'triangle', inicio: 0, duracion: 0.06, frecuencia: 196, volumen: 0.12 },
    { forma: 'ruido', inicio: 0.1, duracion: 0.03, frecuencia: 700, volumen: 0.12 },
    { forma: 'triangle', inicio: 0.1, duracion: 0.06, frecuencia: 196, volumen: 0.12 },
    { forma: 'sine', inicio: 0.18, duracion: 0.12, frecuencia: 1046.5, volumen: 0.08 },
  ],
  // La negociación con los acreedores: el acuerdo, un acorde mayor que se abre (do, mi, sol);
  // la contraoferta, dos notas que suben como una pregunta; el rechazo, dos que bajan (menor);
  // la ruptura, un golpe grave y disonante.
  negociacionAcuerdo: [
    { forma: 'sine', inicio: 0, duracion: 0.28, frecuencia: 523.3, volumen: 0.08 },
    { forma: 'sine', inicio: 0.05, duracion: 0.23, frecuencia: 659.3, volumen: 0.07 },
    { forma: 'triangle', inicio: 0.1, duracion: 0.18, frecuencia: 784, volumen: 0.07 },
  ],
  negociacionContraoferta: [
    { forma: 'triangle', inicio: 0, duracion: 0.12, frecuencia: 587.3, volumen: 0.1 },
    { forma: 'triangle', inicio: 0.13, duracion: 0.15, frecuencia: 698.5, volumen: 0.1 },
  ],
  negociacionRechazo: [
    { forma: 'triangle', inicio: 0, duracion: 0.12, frecuencia: 392, volumen: 0.1 },
    { forma: 'triangle', inicio: 0.13, duracion: 0.16, frecuencia: 311.1, volumen: 0.1 },
  ],
  negociacionRuptura: [
    { forma: 'ruido', inicio: 0, duracion: 0.05, frecuencia: 200, volumen: 0.1 },
    { forma: 'triangle', inicio: 0, duracion: 0.28, frecuencia: 233.1, volumen: 0.12 },
    { forma: 'triangle', inicio: 0, duracion: 0.28, frecuencia: 220, volumen: 0.08 },
  ],
  // El despacho (tarea f22-t3): la puerta que se abre y, al cambiar de sección, una carpeta.
  despachoAbrir: [
    { forma: 'ruido', inicio: 0, duracion: 0.14, frecuencia: 420, volumen: 0.09 },
    { forma: 'triangle', inicio: 0.03, duracion: 0.16, frecuencia: 196, volumen: 0.1 },
    { forma: 'sine', inicio: 0.12, duracion: 0.16, frecuencia: 587.3, volumen: 0.05 },
  ],
  despachoIr: [
    { forma: 'ruido', inicio: 0, duracion: 0.06, frecuencia: 1900, volumen: 0.06 },
    { forma: 'triangle', inicio: 0.02, duracion: 0.07, frecuencia: 392, volumen: 0.05 },
  ],
  // Lo que pasa (tarea f23-t4): la catástrofe retumba y deja dos avisos graves; el accidente, un
  // golpe seco y una sirena corta; la crisis, tres notas que caen; la protesta, un silbato sobre un
  // murmullo; la buena noticia, un arpegio que sube.
  alertaCatastrofe: [
    { forma: 'ruido', inicio: 0, duracion: 0.75, frecuencia: 130, volumen: 0.24 },
    { forma: 'triangle', inicio: 0, duracion: 0.5, frecuencia: 146.8, volumen: 0.16 },
    { forma: 'triangle', inicio: 0.28, duracion: 0.28, frecuencia: 311.1, volumen: 0.14 },
    { forma: 'triangle', inicio: 0.58, duracion: 0.32, frecuencia: 233.1, volumen: 0.14 },
  ],
  alertaAccidente: [
    { forma: 'ruido', inicio: 0, duracion: 0.12, frecuencia: 320, volumen: 0.2 },
    {
      forma: 'triangle',
      inicio: 0.14,
      duracion: 0.24,
      frecuencia: 587.3,
      frecuenciaFinal: 784,
      volumen: 0.1,
    },
    {
      forma: 'triangle',
      inicio: 0.4,
      duracion: 0.26,
      frecuencia: 784,
      frecuenciaFinal: 587.3,
      volumen: 0.1,
    },
  ],
  alertaCrisis: [
    { forma: 'triangle', inicio: 0, duracion: 0.2, frecuencia: 440, volumen: 0.14 },
    { forma: 'triangle', inicio: 0.2, duracion: 0.2, frecuencia: 370, volumen: 0.14 },
    { forma: 'triangle', inicio: 0.4, duracion: 0.42, frecuencia: 277.2, volumen: 0.16 },
  ],
  alertaProtesta: [
    { forma: 'ruido', inicio: 0, duracion: 0.7, frecuencia: 760, volumen: 0.1 },
    { forma: 'square', inicio: 0.06, duracion: 0.1, frecuencia: 1318.5, volumen: 0.03 },
    { forma: 'square', inicio: 0.2, duracion: 0.1, frecuencia: 1318.5, volumen: 0.03 },
    { forma: 'square', inicio: 0.34, duracion: 0.24, frecuencia: 1318.5, volumen: 0.03 },
  ],
  alertaBuenaNoticia: [
    { forma: 'sine', inicio: 0, duracion: 0.2, frecuencia: 523.3, volumen: 0.12 },
    { forma: 'sine', inicio: 0.1, duracion: 0.2, frecuencia: 659.3, volumen: 0.12 },
    { forma: 'sine', inicio: 0.2, duracion: 0.2, frecuencia: 784, volumen: 0.12 },
    { forma: 'triangle', inicio: 0.3, duracion: 0.4, frecuencia: 1046.5, volumen: 0.1 },
  ],
  // Un país pide ayuda: una llamada de dos notas, como un timbre lejano; al mandarla, sale el avión.
  pidenAyuda: [
    { forma: 'sine', inicio: 0, duracion: 0.12, frecuencia: 698.5, volumen: 0.1 },
    { forma: 'sine', inicio: 0.14, duracion: 0.15, frecuencia: 587.3, volumen: 0.1 },
  ],
  ayudaEnviada: [
    {
      forma: 'ruido',
      inicio: 0,
      duracion: 0.3,
      frecuencia: 500,
      frecuenciaFinal: 1600,
      volumen: 0.1,
    },
    { forma: 'sine', inicio: 0.1, duracion: 0.18, frecuencia: 784, volumen: 0.07 },
  ],
  // El Parlamento (tarea f24-t4): dos golpes de mazo al empezar, un toque por cada tanda de votos y,
  // al final, aplausos con dos notas que suben o un murmullo con dos que bajan.
  votacionEmpieza: [
    { forma: 'ruido', inicio: 0, duracion: 0.05, frecuencia: 420, volumen: 0.16 },
    { forma: 'triangle', inicio: 0, duracion: 0.08, frecuencia: 196, volumen: 0.14 },
    { forma: 'ruido', inicio: 0.16, duracion: 0.05, frecuencia: 420, volumen: 0.16 },
    { forma: 'triangle', inicio: 0.16, duracion: 0.1, frecuencia: 196, volumen: 0.14 },
  ],
  votoCuenta: [{ forma: 'sine', inicio: 0, duracion: 0.04, frecuencia: 1046.5, volumen: 0.04 }],
  votacionGanada: [
    { forma: 'ruido', inicio: 0, duracion: 0.06, frecuencia: 1800, volumen: 0.08 },
    { forma: 'ruido', inicio: 0.08, duracion: 0.06, frecuencia: 2200, volumen: 0.08 },
    { forma: 'ruido', inicio: 0.16, duracion: 0.08, frecuencia: 1900, volumen: 0.07 },
    { forma: 'sine', inicio: 0, duracion: 0.12, frecuencia: 523.3, volumen: 0.11 },
    { forma: 'sine', inicio: 0.1, duracion: 0.19, frecuencia: 784, volumen: 0.11 },
  ],
  votacionPerdida: [
    {
      forma: 'ruido',
      inicio: 0,
      duracion: 0.28,
      frecuencia: 420,
      frecuenciaFinal: 260,
      volumen: 0.1,
    },
    { forma: 'triangle', inicio: 0, duracion: 0.12, frecuencia: 311.1, volumen: 0.12 },
    { forma: 'triangle', inicio: 0.12, duracion: 0.17, frecuencia: 233.1, volumen: 0.12 },
  ],
  // La quiebra (tarea f31-t4): el cajón vacío que se cierra y dos monedas que ruedan hasta pararse; en
  // los disturbios, cristales, el murmullo de la calle y una sirena; y el final, cuatro campanadas lentas
  // que bajan.
  // La deuda (tarea f32-t4). El préstamo: la pluma sobre el papel, dos trazos y el sello.
  prestamoFirmado: [
    { forma: 'ruido', inicio: 0, duracion: 0.07, frecuencia: 5200, volumen: 0.05 },
    { forma: 'ruido', inicio: 0.08, duracion: 0.09, frecuencia: 4400, volumen: 0.05 },
    { forma: 'ruido', inicio: 0.19, duracion: 0.05, frecuencia: 320, volumen: 0.16 },
    { forma: 'triangle', inicio: 0.19, duracion: 0.11, frecuencia: 130.8, volumen: 0.13 },
  ],
  // Los bonos para la población: monedas que caen en una hucha.
  bonosALaVenta: [
    { forma: 'sine', inicio: 0, duracion: 0.06, frecuencia: 2093, volumen: 0.06 },
    { forma: 'sine', inicio: 0.06, duracion: 0.06, frecuencia: 2637, volumen: 0.05 },
    { forma: 'sine', inicio: 0.13, duracion: 0.06, frecuencia: 2349.3, volumen: 0.05 },
    { forma: 'triangle', inicio: 0.19, duracion: 0.11, frecuencia: 784, volumen: 0.07 },
  ],
  // Un acreedor llama a la puerta: tres golpes graves y una nota que no se resuelve.
  presionAcreedor: [
    { forma: 'triangle', inicio: 0, duracion: 0.09, frecuencia: 146.8, volumen: 0.16 },
    { forma: 'triangle', inicio: 0.16, duracion: 0.09, frecuencia: 146.8, volumen: 0.16 },
    { forma: 'triangle', inicio: 0.32, duracion: 0.14, frecuencia: 138.6, volumen: 0.17 },
    { forma: 'sine', inicio: 0.48, duracion: 0.4, frecuencia: 311.1, volumen: 0.07 },
    { forma: 'sine', inicio: 0.48, duracion: 0.4, frecuencia: 440, volumen: 0.05 },
  ],
  // Una obra que empieza: el motor de la excavadora y dos golpes en el metal (tarea f43-t3).
  obraEmpieza: [
    { forma: 'ruido', inicio: 0, duracion: 0.12, frecuencia: 210, volumen: 0.16 },
    { forma: 'sawtooth', inicio: 0, duracion: 0.12, frecuencia: 110, volumen: 0.05 },
    { forma: 'triangle', inicio: 0.13, duracion: 0.06, frecuencia: 1244.5, volumen: 0.1 },
    { forma: 'triangle', inicio: 0.21, duracion: 0.08, frecuencia: 1108.7, volumen: 0.1 },
  ],
  // Los recorridos del petróleo y el gas aparecen en el mapa: tres gotas (Fase 47).
  flujosEnElMapa: [
    { forma: 'sine', inicio: 0, duracion: 0.07, frecuencia: 392, volumen: 0.1 },
    { forma: 'sine', inicio: 0.09, duracion: 0.07, frecuencia: 494, volumen: 0.1 },
    { forma: 'sine', inicio: 0.18, duracion: 0.1, frecuencia: 622, volumen: 0.09 },
  ],
  // Un país corta el suministro: la llave que gira, chirría y deja de pasar nada.
  corteSuministro: [
    { forma: 'ruido', inicio: 0, duracion: 0.3, frecuencia: 2400, volumen: 0.07 },
    { forma: 'sawtooth', inicio: 0.06, duracion: 0.1, frecuencia: 740, volumen: 0.05 },
    { forma: 'sawtooth', inicio: 0.22, duracion: 0.12, frecuencia: 660, volumen: 0.05 },
    { forma: 'ruido', inicio: 0.3, duracion: 0.16, frecuencia: 1200, volumen: 0.05 },
    { forma: 'triangle', inicio: 0.46, duracion: 0.3, frecuencia: 130.8, volumen: 0.18 },
    { forma: 'ruido', inicio: 0.46, duracion: 0.08, frecuencia: 240, volumen: 0.16 },
  ],
  // Vuelve a llegar: la llave se abre y el tubo se llena.
  vuelveSuministro: [
    { forma: 'triangle', inicio: 0, duracion: 0.08, frecuencia: 196, volumen: 0.13 },
    { forma: 'ruido', inicio: 0.06, duracion: 0.4, frecuencia: 900, volumen: 0.07 },
    { forma: 'sine', inicio: 0.14, duracion: 0.1, frecuencia: 330, volumen: 0.1 },
    { forma: 'sine', inicio: 0.26, duracion: 0.1, frecuencia: 415, volumen: 0.1 },
    { forma: 'sine', inicio: 0.38, duracion: 0.2, frecuencia: 523.3, volumen: 0.11 },
  ],
  // Se empieza a buscar un yacimiento: la perforadora.
  buscaYacimiento: [
    { forma: 'sawtooth', inicio: 0, duracion: 0.26, frecuencia: 116.5, volumen: 0.06 },
    { forma: 'ruido', inicio: 0, duracion: 0.08, frecuencia: 420, volumen: 0.13 },
    { forma: 'ruido', inicio: 0.1, duracion: 0.08, frecuencia: 380, volumen: 0.12 },
    { forma: 'ruido', inicio: 0.2, duracion: 0.08, frecuencia: 340, volumen: 0.11 },
  ],
  // Se ha encontrado: brota y suenan tres notas que suben.
  yacimientoEncontrado: [
    { forma: 'ruido', inicio: 0, duracion: 0.4, frecuencia: 700, volumen: 0.09 },
    { forma: 'triangle', inicio: 0.16, duracion: 0.12, frecuencia: 440, volumen: 0.12 },
    { forma: 'triangle', inicio: 0.3, duracion: 0.12, frecuencia: 554.4, volumen: 0.12 },
    { forma: 'triangle', inicio: 0.44, duracion: 0.34, frecuencia: 659.3, volumen: 0.13 },
  ],
  // Una mina que abre: la voladura, dos golpes de pico y dos notas que suben.
  minaAbierta: [
    { forma: 'ruido', inicio: 0, duracion: 0.3, frecuencia: 260, volumen: 0.17 },
    { forma: 'square', inicio: 0.26, duracion: 0.03, frecuencia: 2093, volumen: 0.05 },
    { forma: 'square', inicio: 0.4, duracion: 0.03, frecuencia: 2349.3, volumen: 0.05 },
    { forma: 'triangle', inicio: 0.44, duracion: 0.12, frecuencia: 392, volumen: 0.11 },
    { forma: 'triangle', inicio: 0.56, duracion: 0.3, frecuencia: 587.3, volumen: 0.12 },
  ],
  // Se deja de vender un mineral fuera: la sirena grave de un barco y una barrera que baja.
  corteDeVentas: [
    { forma: 'sawtooth', inicio: 0, duracion: 0.45, frecuencia: 146.8, volumen: 0.1 },
    { forma: 'sawtooth', inicio: 0, duracion: 0.45, frecuencia: 185, volumen: 0.06 },
    { forma: 'square', inicio: 0.52, duracion: 0.05, frecuencia: 311.1, volumen: 0.07 },
    { forma: 'ruido', inicio: 0.58, duracion: 0.14, frecuencia: 420, volumen: 0.13 },
  ],
  // La aduana: dos golpes de sello y el papel que se aparta.
  selloDeAduana: [
    { forma: 'ruido', inicio: 0, duracion: 0.05, frecuencia: 520, volumen: 0.16 },
    {
      forma: 'triangle',
      inicio: 0,
      duracion: 0.12,
      frecuencia: 175,
      frecuenciaFinal: 110,
      volumen: 0.2,
    },
    { forma: 'ruido', inicio: 0.3, duracion: 0.05, frecuencia: 460, volumen: 0.18 },
    {
      forma: 'triangle',
      inicio: 0.3,
      duracion: 0.15,
      frecuencia: 160,
      frecuenciaFinal: 104,
      volumen: 0.22,
    },
    { forma: 'ruido', inicio: 0.52, duracion: 0.16, frecuencia: 2600, volumen: 0.05 },
  ],
  // Una reserva que se llena: tres cajas que se apilan.
  reservaLlena: [
    { forma: 'ruido', inicio: 0, duracion: 0.09, frecuencia: 300, volumen: 0.14 },
    { forma: 'triangle', inicio: 0.02, duracion: 0.1, frecuencia: 220, volumen: 0.1 },
    { forma: 'ruido', inicio: 0.17, duracion: 0.09, frecuencia: 360, volumen: 0.14 },
    { forma: 'triangle', inicio: 0.19, duracion: 0.1, frecuencia: 277.2, volumen: 0.1 },
    { forma: 'ruido', inicio: 0.34, duracion: 0.09, frecuencia: 420, volumen: 0.14 },
    { forma: 'triangle', inicio: 0.36, duracion: 0.2, frecuencia: 329.6, volumen: 0.11 },
  ],
  // Una empresa pasa al Estado: un sello y un acorde solemne.
  empresaPublica: [
    { forma: 'ruido', inicio: 0, duracion: 0.08, frecuencia: 240, volumen: 0.18 },
    { forma: 'triangle', inicio: 0.12, duracion: 0.6, frecuencia: 196, volumen: 0.1 },
    { forma: 'triangle', inicio: 0.2, duracion: 0.55, frecuencia: 246.9, volumen: 0.09 },
    { forma: 'triangle', inicio: 0.28, duracion: 0.5, frecuencia: 293.7, volumen: 0.09 },
  ],
  // Cambia mucho un precio del mundo: la campana del mercado, dos veces.
  cambioDePrecio: [
    { forma: 'sine', inicio: 0, duracion: 0.3, frecuencia: 1244.5, volumen: 0.1 },
    { forma: 'sine', inicio: 0, duracion: 0.2, frecuencia: 2489, volumen: 0.04 },
    { forma: 'sine', inicio: 0.22, duracion: 0.4, frecuencia: 1244.5, volumen: 0.1 },
    { forma: 'sine', inicio: 0.22, duracion: 0.25, frecuencia: 2489, volumen: 0.04 },
  ],
  // Un plan industrial: dos golpes de martillo y la sirena de la fábrica nueva.
  fabricaNueva: [
    { forma: 'ruido', inicio: 0, duracion: 0.05, frecuencia: 1500, volumen: 0.14 },
    { forma: 'square', inicio: 0, duracion: 0.06, frecuencia: 820, volumen: 0.03 },
    { forma: 'ruido', inicio: 0.16, duracion: 0.05, frecuencia: 1500, volumen: 0.14 },
    { forma: 'square', inicio: 0.16, duracion: 0.06, frecuencia: 820, volumen: 0.03 },
    { forma: 'triangle', inicio: 0.34, duracion: 0.5, frecuencia: 311, volumen: 0.12 },
    { forma: 'triangle', inicio: 0.36, duracion: 0.48, frecuencia: 392, volumen: 0.1 },
  ],
  // Una gran empresa que cierra (tarea f54-t3): la persiana baja a tirones y da contra el suelo.
  cierraEmpresa: [
    { forma: 'ruido', inicio: 0, duracion: 0.09, frecuencia: 1900, volumen: 0.09 },
    { forma: 'ruido', inicio: 0.11, duracion: 0.09, frecuencia: 1700, volumen: 0.1 },
    { forma: 'ruido', inicio: 0.22, duracion: 0.09, frecuencia: 1500, volumen: 0.11 },
    { forma: 'ruido', inicio: 0.33, duracion: 0.1, frecuencia: 1300, volumen: 0.12 },
    { forma: 'ruido', inicio: 0.48, duracion: 0.12, frecuencia: 260, volumen: 0.22 },
    { forma: 'triangle', inicio: 0.48, duracion: 0.38, frecuencia: 110, volumen: 0.16 },
  ],
  // Una que abre: la persiana sube y suena la campanilla de la puerta.
  abreEmpresa: [
    { forma: 'ruido', inicio: 0, duracion: 0.08, frecuencia: 1300, volumen: 0.08 },
    { forma: 'ruido', inicio: 0.09, duracion: 0.08, frecuencia: 1700, volumen: 0.08 },
    { forma: 'sine', inicio: 0.24, duracion: 0.4, frecuencia: 1318.5, volumen: 0.09 },
    { forma: 'sine', inicio: 0.36, duracion: 0.48, frecuencia: 1760, volumen: 0.09 },
  ],
  // Una de fuera que llega: un avión que se acerca y dos notas que suben.
  // Dos toques graves de sirena, como un barco que sale del puerto (tarea f56-t3).
  sirenaBarco: [
    { forma: 'triangle', inicio: 0, frecuencia: 146, duracion: 0.28, volumen: 0.12 },
    { forma: 'triangle', inicio: 0, frecuencia: 220, duracion: 0.28, volumen: 0.05 },
    { forma: 'triangle', inicio: 0.34, frecuencia: 146, duracion: 0.54, volumen: 0.13 },
    { forma: 'triangle', inicio: 0.34, frecuencia: 220, duracion: 0.54, volumen: 0.055 },
  ],
  // Un país entra en una organización: tres notas que suben y una última que las sostiene.
  entraMiembro: [
    { forma: 'triangle', inicio: 0, duracion: 0.2, frecuencia: 349.2, volumen: 0.1 },
    { forma: 'triangle', inicio: 0.14, duracion: 0.2, frecuencia: 440, volumen: 0.1 },
    { forma: 'triangle', inicio: 0.28, duracion: 0.24, frecuencia: 523.3, volumen: 0.1 },
    { forma: 'sine', inicio: 0.42, duracion: 0.46, frecuencia: 698.5, volumen: 0.09 },
  ],
  // Y si sale, las mismas bajan y se apagan.
  saleMiembro: [
    { forma: 'triangle', inicio: 0, duracion: 0.26, frecuencia: 440, volumen: 0.1 },
    { forma: 'triangle', inicio: 0.18, duracion: 0.28, frecuencia: 349.2, volumen: 0.09 },
    {
      forma: 'sine',
      inicio: 0.38,
      duracion: 0.5,
      frecuencia: 261.6,
      frecuenciaFinal: 174.6,
      volumen: 0.1,
    },
  ],
  // La relación con otro país mejora: dos notas que se juntan en un acorde.
  relacionMejora: [
    { forma: 'sine', inicio: 0, duracion: 0.3, frecuencia: 392, volumen: 0.1 },
    { forma: 'sine', inicio: 0.16, duracion: 0.42, frecuencia: 493.9, volumen: 0.1 },
    { forma: 'triangle', inicio: 0.32, duracion: 0.5, frecuencia: 587.3, volumen: 0.08 },
  ],
  // Y si empeora, las notas se separan y la última queda sin resolver.
  relacionEmpeora: [
    { forma: 'triangle', inicio: 0, duracion: 0.26, frecuencia: 370, volumen: 0.1 },
    { forma: 'triangle', inicio: 0.18, duracion: 0.3, frecuencia: 311.1, volumen: 0.1 },
    {
      forma: 'triangle',
      inicio: 0.38,
      duracion: 0.46,
      frecuencia: 261.6,
      frecuenciaFinal: 220,
      volumen: 0.09,
    },
  ],
  // Un anuncio de una campaña de imagen.
  sintoniaCampana: [
    { forma: 'triangle', inicio: 0, duracion: 0.16, frecuencia: 523.3, volumen: 0.09 },
    { forma: 'triangle', inicio: 0.14, duracion: 0.16, frecuencia: 659.3, volumen: 0.09 },
    { forma: 'triangle', inicio: 0.28, duracion: 0.16, frecuencia: 784, volumen: 0.09 },
    { forma: 'sine', inicio: 0.44, duracion: 0.42, frecuencia: 1046.5, volumen: 0.09 },
  ],
  // Algo queda apuntado en la agenda: la pluma y una nota.
  agendaPuesta: [
    { forma: 'triangle', inicio: 0, duracion: 0.05, frecuencia: 1400, volumen: 0.05 },
    { forma: 'triangle', inicio: 0.07, duracion: 0.05, frecuencia: 1700, volumen: 0.05 },
    { forma: 'sine', inicio: 0.15, duracion: 0.15, frecuencia: 784, volumen: 0.1 },
  ],
  // La firma de un tratado: la pluma sobre el papel, dos veces, el sello y un acorde (tarea f59-t4).
  firmaTratado: [
    { forma: 'ruido', inicio: 0, duracion: 0.12, frecuencia: 4200, volumen: 0.05 },
    { forma: 'ruido', inicio: 0.18, duracion: 0.14, frecuencia: 3600, volumen: 0.05 },
    { forma: 'ruido', inicio: 0.4, duracion: 0.05, frecuencia: 500, volumen: 0.16 },
    { forma: 'triangle', inicio: 0.46, duracion: 0.4, frecuencia: 392, volumen: 0.1 },
    { forma: 'triangle', inicio: 0.46, duracion: 0.4, frecuencia: 493.9, volumen: 0.08 },
    { forma: 'sine', inicio: 0.5, duracion: 0.38, frecuencia: 587.3, volumen: 0.1 },
  ],
  // Se abre un informe secreto: la carpeta, el papel y el sello (tarea f60-t4).
  informeSecreto: [
    { forma: 'ruido', inicio: 0, duracion: 0.09, frecuencia: 1500, volumen: 0.07 },
    { forma: 'ruido', inicio: 0.1, duracion: 0.08, frecuencia: 3200, volumen: 0.04 },
    { forma: 'ruido', inicio: 0.24, duracion: 0.05, frecuencia: 460, volumen: 0.2 },
    { forma: 'sine', inicio: 0.24, duracion: 0.12, frecuencia: 150, volumen: 0.16 },
  ],
  // Empieza una operación secreta: la radio que se enciende y tres pitidos en clave.
  operacionEnMarcha: [
    { forma: 'ruido', inicio: 0, duracion: 0.1, frecuencia: 5200, volumen: 0.04 },
    { forma: 'sine', inicio: 0.12, duracion: 0.05, frecuencia: 880, volumen: 0.1 },
    { forma: 'sine', inicio: 0.21, duracion: 0.05, frecuencia: 880, volumen: 0.1 },
    { forma: 'sine', inicio: 0.3, duracion: 0.15, frecuencia: 880, volumen: 0.1 },
  ],
  // Se sabe cómo ha salido una operación: tres notas graves y un pitido lejano.
  operacionSale: [
    { forma: 'triangle', inicio: 0, duracion: 0.16, frecuencia: 196, volumen: 0.14 },
    { forma: 'triangle', inicio: 0.15, duracion: 0.16, frecuencia: 233.1, volumen: 0.14 },
    { forma: 'triangle', inicio: 0.3, duracion: 0.4, frecuencia: 293.7, volumen: 0.14 },
    { forma: 'sine', inicio: 0.52, duracion: 0.06, frecuencia: 1174, volumen: 0.05 },
  ],
  // Los han descubierto: la sirena, que sube y baja dos veces.
  sirenas: [
    ...[0, 0.42].flatMap((inicio): Nota[] => [
      {
        ...{ forma: 'sawtooth', inicio, duracion: 0.2 },
        ...{ frecuencia: 520, frecuenciaFinal: 860, volumen: 0.05 },
      },
      {
        ...{ forma: 'sawtooth', inicio: inicio + 0.2, duracion: 0.2 },
        ...{ frecuencia: 860, frecuenciaFinal: 520, volumen: 0.05 },
      },
    ]),
  ],
  // Detienen a alguien: las esposas y la puerta de la celda (tarea f60-t1).
  celda: [
    { forma: 'square', inicio: 0, duracion: 0.03, frecuencia: 2600, volumen: 0.05 },
    { forma: 'square', inicio: 0.06, duracion: 0.03, frecuencia: 2200, volumen: 0.05 },
    { forma: 'ruido', inicio: 0.24, duracion: 0.1, frecuencia: 420, volumen: 0.18 },
    {
      forma: 'triangle',
      inicio: 0.24,
      duracion: 0.45,
      frecuencia: 190,
      frecuenciaFinal: 120,
      volumen: 0.16,
    },
  ],
  // Se gana (o se acaba) una gran obra en otro país: el motor de la grúa, dos golpes de metal y tres notas que suben (0.60.2).
  encargoGanado: [
    { forma: 'sawtooth', inicio: 0, duracion: 0.22, frecuencia: 110, volumen: 0.05 },
    { forma: 'ruido', inicio: 0.2, duracion: 0.05, frecuencia: 2400, volumen: 0.09 },
    { forma: 'triangle', inicio: 0.2, duracion: 0.12, frecuencia: 587, volumen: 0.1 },
    { forma: 'ruido', inicio: 0.36, duracion: 0.05, frecuencia: 2600, volumen: 0.09 },
    { forma: 'triangle', inicio: 0.36, duracion: 0.12, frecuencia: 740, volumen: 0.1 },
    { forma: 'triangle', inicio: 0.52, duracion: 0.34, frecuencia: 880, volumen: 0.13 },
  ],
  // Se guarda algo en la reserva del Estado: la carretilla, la caja que se posa y una nota que baja (0.60.1).
  almacenEntra: [
    { forma: 'ruido', inicio: 0, duracion: 0.12, frecuencia: 520, volumen: 0.07 },
    {
      forma: 'triangle',
      inicio: 0.1,
      duracion: 0.12,
      frecuencia: 210,
      frecuenciaFinal: 130,
      volumen: 0.16,
    },
    { forma: 'sine', inicio: 0.18, duracion: 0.12, frecuencia: 392, volumen: 0.07 },
  ],
  // Y al sacarlo: al revés, y una nota que sube.
  almacenSale: [
    {
      forma: 'triangle',
      inicio: 0,
      duracion: 0.1,
      frecuencia: 140,
      frecuenciaFinal: 220,
      volumen: 0.14,
    },
    { forma: 'ruido', inicio: 0.06, duracion: 0.12, frecuencia: 760, volumen: 0.06 },
    { forma: 'sine', inicio: 0.16, duracion: 0.13, frecuencia: 523, volumen: 0.08 },
  ],
  // Llega el avión de una visita oficial: el motor que se apaga y dos notas de la guardia.
  llegaAvion: [
    {
      forma: 'ruido',
      inicio: 0,
      duracion: 0.5,
      frecuencia: 1800,
      frecuenciaFinal: 260,
      volumen: 0.09,
    },
    { forma: 'square', inicio: 0.46, duracion: 0.12, frecuencia: 392, volumen: 0.05 },
    { forma: 'square', inicio: 0.6, duracion: 0.28, frecuencia: 523.3, volumen: 0.05 },
  ],
  // Los flashes de los fotógrafos en una cumbre.
  flashes: [
    { forma: 'ruido', inicio: 0, duracion: 0.04, frecuencia: 5200, volumen: 0.07 },
    { forma: 'ruido', inicio: 0.09, duracion: 0.04, frecuencia: 4600, volumen: 0.06 },
    { forma: 'ruido', inicio: 0.21, duracion: 0.04, frecuencia: 5600, volumen: 0.06 },
  ],
  // La bandera de una embajada nueva sube por el mástil.
  banderaSube: [
    {
      forma: 'triangle',
      inicio: 0,
      duracion: 0.45,
      frecuencia: 330,
      frecuenciaFinal: 660,
      volumen: 0.08,
    },
    { forma: 'sine', inicio: 0.42, duracion: 0.4, frecuencia: 880, volumen: 0.1 },
  ],
  // El recibimiento de una visita oficial.
  fanfarria: [
    { forma: 'square', inicio: 0, duracion: 0.13, frecuencia: 392, volumen: 0.05 },
    { forma: 'square', inicio: 0.15, duracion: 0.07, frecuencia: 392, volumen: 0.05 },
    { forma: 'square', inicio: 0.24, duracion: 0.16, frecuencia: 523.3, volumen: 0.05 },
    { forma: 'square', inicio: 0.42, duracion: 0.42, frecuencia: 659.3, volumen: 0.055 },
    { forma: 'triangle', inicio: 0.42, duracion: 0.45, frecuencia: 523.3, volumen: 0.08 },
  ],
  llegaInversion: [
    {
      forma: 'ruido',
      inicio: 0,
      duracion: 0.34,
      frecuencia: 700,
      frecuenciaFinal: 1500,
      volumen: 0.07,
    },
    { forma: 'sine', inicio: 0.26, duracion: 0.26, frecuencia: 784, volumen: 0.1 },
    { forma: 'sine', inicio: 0.42, duracion: 0.44, frecuencia: 1174.7, volumen: 0.1 },
  ],
  // Una que se va a otro país: el mismo motor se aleja y las notas bajan.
  seVaEmpresa: [
    { forma: 'triangle', inicio: 0, duracion: 0.24, frecuencia: 392, volumen: 0.13 },
    { forma: 'triangle', inicio: 0.18, duracion: 0.3, frecuencia: 293.7, volumen: 0.13 },
    {
      forma: 'ruido',
      inicio: 0.36,
      duracion: 0.5,
      frecuencia: 1300,
      frecuenciaFinal: 420,
      volumen: 0.09,
    },
  ],
  // Una que se queda sin dinero: tres golpes que bajan, como un motor que se ahoga.
  empresaApurada: [
    { forma: 'triangle', inicio: 0, duracion: 0.2, frecuencia: 233, volumen: 0.14 },
    { forma: 'triangle', inicio: 0.22, duracion: 0.2, frecuencia: 196, volumen: 0.14 },
    {
      forma: 'triangle',
      inicio: 0.44,
      duracion: 0.42,
      frecuencia: 175,
      frecuenciaFinal: 116,
      volumen: 0.15,
    },
    { forma: 'ruido', inicio: 0.44, duracion: 0.2, frecuencia: 300, volumen: 0.07 },
  ],
  // Comprar o vender una empresa: el sello en el contrato y una moneda.
  compraEmpresa: [
    { forma: 'ruido', inicio: 0, duracion: 0.05, frecuencia: 380, volumen: 0.16 },
    { forma: 'triangle', inicio: 0, duracion: 0.07, frecuencia: 165, volumen: 0.14 },
    { forma: 'sine', inicio: 0.14, duracion: 0.14, frecuencia: 1975.5, volumen: 0.07 },
  ],
  // Una ayuda a un sector: la fábrica arranca y coge ritmo.
  sectorEnMarcha: [
    { forma: 'ruido', inicio: 0, duracion: 0.1, frecuencia: 420, volumen: 0.12 },
    { forma: 'ruido', inicio: 0.22, duracion: 0.09, frecuencia: 520, volumen: 0.12 },
    { forma: 'ruido', inicio: 0.4, duracion: 0.08, frecuencia: 640, volumen: 0.12 },
    {
      forma: 'triangle',
      inicio: 0.1,
      duracion: 0.7,
      frecuencia: 147,
      frecuenciaFinal: 294,
      volumen: 0.1,
    },
  ],
  // Una mina que se agota o se cierra: la máquina pierde fuerza hasta pararse.
  minaSeApaga: [
    {
      forma: 'sawtooth',
      inicio: 0,
      duracion: 0.6,
      frecuencia: 196,
      frecuenciaFinal: 102,
      volumen: 0.07,
    },
    { forma: 'ruido', inicio: 0.05, duracion: 0.35, frecuencia: 320, volumen: 0.07 },
    { forma: 'triangle', inicio: 0.58, duracion: 0.28, frecuencia: 146.8, volumen: 0.12 },
  ],
  // Se ha buscado y no hay nada: la perforadora gira y suena a hueco.
  sondeoVacio: [
    { forma: 'ruido', inicio: 0, duracion: 0.1, frecuencia: 900, volumen: 0.07 },
    { forma: 'ruido', inicio: 0.13, duracion: 0.1, frecuencia: 780, volumen: 0.07 },
    { forma: 'ruido', inicio: 0.26, duracion: 0.1, frecuencia: 660, volumen: 0.07 },
    { forma: 'sine', inicio: 0.42, duracion: 0.3, frecuencia: 174.6, volumen: 0.13 },
  ],
  // Los peces se agotan: una ola que se retira y dos notas que bajan.
  marVacio: [
    { forma: 'ruido', inicio: 0, duracion: 0.6, frecuencia: 1200, volumen: 0.07 },
    { forma: 'sine', inicio: 0.2, duracion: 0.18, frecuencia: 493.9, volumen: 0.1 },
    { forma: 'sine', inicio: 0.42, duracion: 0.4, frecuencia: 329.6, volumen: 0.1 },
  ],
  // Empiezan los cortes de agua: el grifo se queda sin fuerza y caen tres gotas, cada vez más separadas.
  cortesDeAgua: [
    { forma: 'ruido', inicio: 0, duracion: 0.26, frecuencia: 1500, volumen: 0.07 },
    { forma: 'sine', inicio: 0.28, duracion: 0.07, frecuencia: 1318.5, volumen: 0.1 },
    { forma: 'sine', inicio: 0.44, duracion: 0.07, frecuencia: 1046.5, volumen: 0.09 },
    { forma: 'sine', inicio: 0.68, duracion: 0.1, frecuencia: 784, volumen: 0.08 },
  ],
  // Vuelve el agua: la lluvia y dos notas que suben.
  vuelveElAgua: [
    { forma: 'ruido', inicio: 0, duracion: 0.6, frecuencia: 3200, volumen: 0.05 },
    { forma: 'sine', inicio: 0.18, duracion: 0.14, frecuencia: 587.3, volumen: 0.1 },
    { forma: 'sine', inicio: 0.34, duracion: 0.3, frecuencia: 880, volumen: 0.11 },
  ],
  // Se abre un trasvase: la compuerta sube y el agua corre.
  llegaElTrasvase: [
    { forma: 'triangle', inicio: 0, duracion: 0.12, frecuencia: 146.8, volumen: 0.16 },
    { forma: 'ruido', inicio: 0.08, duracion: 0.7, frecuencia: 1000, volumen: 0.08 },
    { forma: 'triangle', inicio: 0.2, duracion: 0.16, frecuencia: 392, volumen: 0.1 },
    { forma: 'triangle', inicio: 0.36, duracion: 0.34, frecuencia: 587.3, volumen: 0.11 },
  ],
  // Una red nueva que empieza a funcionar: la señal busca y engancha.
  redNueva: [
    { forma: 'sine', inicio: 0, duracion: 0.07, frecuencia: 880, volumen: 0.08 },
    { forma: 'sine', inicio: 0.11, duracion: 0.07, frecuencia: 880, volumen: 0.08 },
    { forma: 'triangle', inicio: 0.24, duracion: 0.12, frecuencia: 1174.7, volumen: 0.1 },
    { forma: 'triangle', inicio: 0.35, duracion: 0.3, frecuencia: 1568, volumen: 0.11 },
  ],
  // Un ciberataque: datos que se atropellan y un tono que cae.
  ciberataque: [
    { forma: 'square', inicio: 0, duracion: 0.04, frecuencia: 1500, volumen: 0.05 },
    { forma: 'square', inicio: 0.06, duracion: 0.04, frecuencia: 1100, volumen: 0.05 },
    { forma: 'square', inicio: 0.12, duracion: 0.04, frecuencia: 1800, volumen: 0.05 },
    { forma: 'square', inicio: 0.18, duracion: 0.04, frecuencia: 700, volumen: 0.05 },
    {
      forma: 'sawtooth',
      inicio: 0.26,
      duracion: 0.44,
      frecuencia: 260,
      frecuenciaFinal: 110,
      volumen: 0.1,
    },
  ],
  // La cobertura que se extiende por el mapa: tres ondas cada vez más lejos.
  coberturaEnElMapa: [
    { forma: 'sine', inicio: 0, duracion: 0.1, frecuencia: 659.3, volumen: 0.09 },
    { forma: 'sine', inicio: 0.09, duracion: 0.1, frecuencia: 784, volumen: 0.07 },
    { forma: 'sine', inicio: 0.18, duracion: 0.12, frecuencia: 987.8, volumen: 0.05 },
  ],
  // Una obra que se inaugura: la tijera en la cinta y una fanfarria corta.
  obraInaugurada: [
    { forma: 'ruido', inicio: 0, duracion: 0.05, frecuencia: 6000, volumen: 0.08 },
    { forma: 'triangle', inicio: 0.12, duracion: 0.1, frecuencia: 523.3, volumen: 0.1 },
    { forma: 'triangle', inicio: 0.23, duracion: 0.1, frecuencia: 659.3, volumen: 0.1 },
    { forma: 'triangle', inicio: 0.34, duracion: 0.34, frecuencia: 784, volumen: 0.11 },
    { forma: 'sine', inicio: 0.34, duracion: 0.34, frecuencia: 1046.5, volumen: 0.06 },
  ],
  // Un apagón: el chasquido del interruptor, el zumbido de la red que se apaga y silencio (tarea f46-t3).
  apagon: [
    { forma: 'ruido', inicio: 0, duracion: 0.05, frecuencia: 3200, volumen: 0.2 },
    {
      forma: 'sawtooth',
      inicio: 0.03,
      duracion: 0.8,
      frecuencia: 200,
      frecuenciaFinal: 32,
      volumen: 0.09,
    },
    {
      forma: 'triangle',
      inicio: 0.03,
      duracion: 0.85,
      frecuencia: 110,
      frecuenciaFinal: 26,
      volumen: 0.17,
    },
    {
      forma: 'sine',
      inicio: 0.03,
      duracion: 0.6,
      frecuencia: 1800,
      frecuenciaFinal: 120,
      volumen: 0.05,
    },
  ],
  // Falta electricidad: la luz que titila tres veces y no acaba de encenderse.
  corteLuz: [
    { forma: 'square', inicio: 0, duracion: 0.07, frecuencia: 110, volumen: 0.05 },
    { forma: 'ruido', inicio: 0, duracion: 0.03, frecuencia: 4200, volumen: 0.1 },
    { forma: 'square', inicio: 0.13, duracion: 0.05, frecuencia: 110, volumen: 0.05 },
    { forma: 'ruido', inicio: 0.13, duracion: 0.03, frecuencia: 4200, volumen: 0.08 },
    {
      forma: 'square',
      inicio: 0.27,
      duracion: 0.3,
      frecuencia: 110,
      frecuenciaFinal: 48,
      volumen: 0.06,
    },
    {
      forma: 'triangle',
      inicio: 0.27,
      duracion: 0.35,
      frecuencia: 220,
      frecuenciaFinal: 110,
      volumen: 0.1,
    },
  ],
  // Otro país no paga: tres notas que bajan y un papel que se rompe.
  deudaPerdida: [
    { forma: 'triangle', inicio: 0, duracion: 0.13, frecuencia: 440, volumen: 0.11 },
    { forma: 'triangle', inicio: 0.14, duracion: 0.13, frecuencia: 349.2, volumen: 0.11 },
    { forma: 'triangle', inicio: 0.28, duracion: 0.3, frecuencia: 261.6, volumen: 0.12 },
    { forma: 'ruido', inicio: 0.32, duracion: 0.2, frecuencia: 2600, volumen: 0.07 },
  ],
  alertaImpago: [
    { forma: 'ruido', inicio: 0, duracion: 0.09, frecuencia: 260, volumen: 0.18 },
    { forma: 'triangle', inicio: 0, duracion: 0.26, frecuencia: 164.8, volumen: 0.14 },
    { forma: 'sine', inicio: 0.2, duracion: 0.09, frecuencia: 1568, volumen: 0.07 },
    { forma: 'sine', inicio: 0.32, duracion: 0.08, frecuencia: 1318.5, volumen: 0.06 },
    { forma: 'triangle', inicio: 0.44, duracion: 0.36, frecuencia: 196, volumen: 0.13 },
  ],
  alertaEstallido: [
    { forma: 'ruido', inicio: 0, duracion: 0.12, frecuencia: 4200, volumen: 0.12 },
    { forma: 'ruido', inicio: 0.08, duracion: 0.8, frecuencia: 620, volumen: 0.12 },
    {
      forma: 'triangle',
      inicio: 0.2,
      duracion: 0.32,
      frecuencia: 523.3,
      frecuenciaFinal: 740,
      volumen: 0.09,
    },
    {
      forma: 'triangle',
      inicio: 0.52,
      duracion: 0.34,
      frecuencia: 740,
      frecuenciaFinal: 523.3,
      volumen: 0.09,
    },
  ],
  finPartida: [
    { forma: 'sine', inicio: 0, duracion: 0.7, frecuencia: 392, volumen: 0.15 },
    { forma: 'sine', inicio: 0.42, duracion: 0.7, frecuencia: 349.2, volumen: 0.15 },
    { forma: 'sine', inicio: 0.84, duracion: 0.75, frecuencia: 311.1, volumen: 0.15 },
    { forma: 'sine', inicio: 1.28, duracion: 1.3, frecuencia: 261.6, volumen: 0.17 },
    { forma: 'triangle', inicio: 1.28, duracion: 1.3, frecuencia: 130.8, volumen: 0.12 },
  ],
  // Los impuestos (tarea f21-t4): al subirlos, dos monedas que caen en la hucha; al bajarlos, una
  // que sale; al aprobarlos, la caja registradora (el cajón y la campanilla).
  impuestoSube: [
    { forma: 'sine', inicio: 0, duracion: 0.07, frecuencia: 1568, volumen: 0.07 },
    { forma: 'sine', inicio: 0.07, duracion: 0.12, frecuencia: 2093, volumen: 0.07 },
  ],
  impuestoBaja: [
    { forma: 'sine', inicio: 0, duracion: 0.06, frecuencia: 1568, volumen: 0.06 },
    { forma: 'sine', inicio: 0.06, duracion: 0.12, frecuencia: 1174.7, volumen: 0.06 },
  ],
  impuestoAprobado: [
    { forma: 'ruido', inicio: 0, duracion: 0.05, frecuencia: 500, volumen: 0.1 },
    { forma: 'triangle', inicio: 0.02, duracion: 0.06, frecuencia: 261.6, volumen: 0.1 },
    { forma: 'sine', inicio: 0.08, duracion: 0.22, frecuencia: 2093, volumen: 0.08 },
    { forma: 'sine', inicio: 0.08, duracion: 0.2, frecuencia: 2637, volumen: 0.05 },
  ],
  // El simulador (tarea f25-t3): monedas que entran en la caja o que salen, y un aviso grave al
  // pasarse del máximo de un impuesto.
  cajaSube: [
    { forma: 'sine', inicio: 0, duracion: 0.08, frecuencia: 1976, volumen: 0.06 },
    { forma: 'sine', inicio: 0.07, duracion: 0.08, frecuencia: 2349, volumen: 0.06 },
    { forma: 'sine', inicio: 0.14, duracion: 0.15, frecuencia: 2960, volumen: 0.06 },
  ],
  cajaBaja: [
    { forma: 'sine', inicio: 0, duracion: 0.08, frecuencia: 1976, volumen: 0.05 },
    { forma: 'sine', inicio: 0.07, duracion: 0.08, frecuencia: 1568, volumen: 0.05 },
    { forma: 'sine', inicio: 0.14, duracion: 0.15, frecuencia: 1174.7, volumen: 0.05 },
  ],
  pasaMaximo: [
    { forma: 'triangle', inicio: 0, duracion: 0.12, frecuencia: 392, volumen: 0.1 },
    { forma: 'triangle', inicio: 0.12, duracion: 0.17, frecuencia: 293.7, volumen: 0.1 },
  ],
  // El banco central (tarea f26-t4): tres campanas que suben, o que bajan, y la prensa que imprime
  // billetes (tres golpes de rodillo y una moneda).
  tiposSuben: [
    { forma: 'triangle', inicio: 0, duracion: 0.11, frecuencia: 293.7, volumen: 0.12 },
    { forma: 'triangle', inicio: 0.08, duracion: 0.11, frecuencia: 370, volumen: 0.12 },
    { forma: 'triangle', inicio: 0.16, duracion: 0.13, frecuencia: 440, volumen: 0.13 },
    { forma: 'sine', inicio: 0.16, duracion: 0.13, frecuencia: 880, volumen: 0.06 },
  ],
  tiposBajan: [
    { forma: 'triangle', inicio: 0, duracion: 0.11, frecuencia: 440, volumen: 0.12 },
    { forma: 'triangle', inicio: 0.08, duracion: 0.11, frecuencia: 370, volumen: 0.12 },
    { forma: 'triangle', inicio: 0.16, duracion: 0.13, frecuencia: 293.7, volumen: 0.13 },
    { forma: 'sine', inicio: 0.16, duracion: 0.13, frecuencia: 587.3, volumen: 0.06 },
  ],
  dineroNuevo: [
    ...[0, 0.07, 0.14].flatMap((inicio): Nota[] => [
      { forma: 'ruido', inicio, duracion: 0.05, frecuencia: 900, volumen: 0.1 },
      { forma: 'triangle', inicio, duracion: 0.05, frecuencia: 146.8, volumen: 0.1 },
    ]),
    { forma: 'sine', inicio: 0.2, duracion: 0.09, frecuencia: 2637, volumen: 0.05 },
  ],
  // Los bancos y la bolsa (tarea f28-t4): la puerta de una caja fuerte que se cierra y dos notas
  // graves; los precios que caen escalón a escalón; tres golpes que se alejan, cada vez más flojos; y
  // la campana de la sesión.
  alertaBanco: [
    { forma: 'ruido', inicio: 0, duracion: 0.12, frecuencia: 210, volumen: 0.24 },
    { forma: 'triangle', inicio: 0, duracion: 0.3, frecuencia: 110, volumen: 0.2 },
    { forma: 'sine', inicio: 0.03, duracion: 0.4, frecuencia: 1244.5, volumen: 0.04 },
    { forma: 'triangle', inicio: 0.36, duracion: 0.22, frecuencia: 261.6, volumen: 0.15 },
    { forma: 'triangle', inicio: 0.58, duracion: 0.32, frecuencia: 196, volumen: 0.16 },
  ],
  alertaBolsa: [
    ...[987.8, 830.6, 740, 622.3, 493.9, 415.3].map((frecuencia, i): Nota => ({
      forma: 'triangle',
      inicio: i * 0.09,
      duracion: 0.08,
      frecuencia,
      volumen: 0.12,
    })),
    { forma: 'triangle', inicio: 0.56, duracion: 0.32, frecuencia: 146.8, volumen: 0.2 },
    { forma: 'ruido', inicio: 0.56, duracion: 0.2, frecuencia: 160, volumen: 0.14 },
  ],
  contagio: [
    { forma: 'sine', inicio: 0, duracion: 0.09, frecuencia: 415.3, volumen: 0.18 },
    { forma: 'sine', inicio: 0.1, duracion: 0.09, frecuencia: 370, volumen: 0.12 },
    { forma: 'sine', inicio: 0.2, duracion: 0.09, frecuencia: 311.1, volumen: 0.07 },
  ],
  campanaBolsa: [
    { forma: 'sine', inicio: 0, duracion: 0.28, frecuencia: 1046.5, volumen: 0.14 },
    { forma: 'sine', inicio: 0, duracion: 0.2, frecuencia: 2511.6, volumen: 0.05 },
    { forma: 'ruido', inicio: 0, duracion: 0.02, frecuencia: 3000, volumen: 0.05 },
  ],
  // La moneda (tarea f27-t4): dos tintineos que caen y un golpe sordo si pierde valor, dos que
  // suben si lo gana, y el golpe de un cuño con su eco metálico al estrenar otra.
  monedaBaja: [
    { forma: 'sine', inicio: 0, duracion: 0.09, frecuencia: 2093, volumen: 0.08 },
    { forma: 'sine', inicio: 0.08, duracion: 0.1, frecuencia: 1568, volumen: 0.08 },
    {
      forma: 'triangle',
      inicio: 0.16,
      duracion: 0.13,
      frecuencia: 330,
      frecuenciaFinal: 165,
      volumen: 0.16,
    },
  ],
  monedaSube: [
    { forma: 'sine', inicio: 0, duracion: 0.09, frecuencia: 1568, volumen: 0.08 },
    { forma: 'sine', inicio: 0.08, duracion: 0.18, frecuencia: 2093, volumen: 0.09 },
    { forma: 'triangle', inicio: 0.08, duracion: 0.16, frecuencia: 523.3, volumen: 0.08 },
  ],
  monedaNueva: [
    { forma: 'ruido', inicio: 0, duracion: 0.06, frecuencia: 380, volumen: 0.2 },
    { forma: 'triangle', inicio: 0, duracion: 0.1, frecuencia: 130.8, volumen: 0.18 },
    { forma: 'sine', inicio: 0.05, duracion: 0.24, frecuencia: 1760, volumen: 0.09 },
    { forma: 'sine', inicio: 0.05, duracion: 0.2, frecuencia: 2637, volumen: 0.05 },
  ],
  // Deslizadores del presupuesto (tarea f19-t4): al soltarlos, un tono corto que sube o baja,
  // según se haya subido o bajado el gasto.
  deslizadorSube: [
    {
      forma: 'triangle',
      inicio: 0,
      duracion: 0.07,
      frecuencia: 660,
      frecuenciaFinal: 880,
      volumen: 0.06,
    },
  ],
  deslizadorBaja: [
    {
      forma: 'triangle',
      inicio: 0,
      duracion: 0.07,
      frecuencia: 660,
      frecuenciaFinal: 495,
      volumen: 0.06,
    },
  ],
  // Presupuesto aprobado: el golpe de un sello y un acorde mayor que se abre (do, mi y sol).
  presupuestoAprobado: [
    { forma: 'ruido', inicio: 0, duracion: 0.05, frecuencia: 220, volumen: 0.12 },
    { forma: 'triangle', inicio: 0.06, duracion: 0.5, frecuencia: 261.6, volumen: 0.06 },
    { forma: 'sine', inicio: 0.06, duracion: 0.4, frecuencia: 523.3, volumen: 0.1 },
    { forma: 'sine', inicio: 0.1, duracion: 0.4, frecuencia: 659.3, volumen: 0.09 },
    { forma: 'sine', inicio: 0.14, duracion: 0.45, frecuencia: 784, volumen: 0.09 },
  ],
  // Deflación: un tono suave que se desinfla, bajando una octava.
  alertaDeflacion: [
    {
      forma: 'sine',
      inicio: 0,
      duracion: 0.45,
      frecuencia: 784,
      frecuenciaFinal: 392,
      volumen: 0.15,
    },
    {
      forma: 'sine',
      inicio: 0.05,
      duracion: 0.4,
      frecuencia: 392,
      frecuenciaFinal: 196,
      volumen: 0.06,
    },
  ],
  // Ordenar una acción de un ministerio (tarea f33-t4). Una operación: dos pasos rápidos, en marcha.
  accionOperacion: [
    { forma: 'ruido', inicio: 0, duracion: 0.03, frecuencia: 1800, volumen: 0.1 },
    { forma: 'triangle', inicio: 0.02, duracion: 0.09, frecuencia: 523.3, volumen: 0.15 },
    { forma: 'triangle', inicio: 0.12, duracion: 0.17, frecuencia: 784, volumen: 0.15 },
  ],
  // Un programa: una firma y tres notas que se apilan.
  accionPrograma: [
    { forma: 'ruido', inicio: 0, duracion: 0.07, frecuencia: 3200, volumen: 0.07 },
    { forma: 'sine', inicio: 0.05, duracion: 0.24, frecuencia: 392, volumen: 0.14 },
    { forma: 'sine', inicio: 0.1, duracion: 0.19, frecuencia: 493.9, volumen: 0.12 },
    { forma: 'sine', inicio: 0.15, duracion: 0.15, frecuencia: 587.3, volumen: 0.12 },
  ],
  // Una intervención: el golpe seco de un sello.
  accionIntervencion: [
    { forma: 'ruido', inicio: 0, duracion: 0.05, frecuencia: 260, volumen: 0.22 },
    {
      forma: 'sine',
      inicio: 0,
      duracion: 0.16,
      frecuencia: 196,
      frecuenciaFinal: 110,
      volumen: 0.25,
    },
    { forma: 'triangle', inicio: 0.1, duracion: 0.19, frecuencia: 311.1, volumen: 0.12 },
  ],
  // Una emergencia: dos tonos de sirena, cortos.
  accionEmergencia: [
    { forma: 'triangle', inicio: 0, duracion: 0.13, frecuencia: 740, volumen: 0.15 },
    { forma: 'triangle', inicio: 0.13, duracion: 0.16, frecuencia: 554.4, volumen: 0.15 },
  ],
  // Se retira o se reduce: dos notas que bajan.
  accionRetirada: [
    { forma: 'sine', inicio: 0, duracion: 0.12, frecuencia: 440, volumen: 0.13 },
    { forma: 'sine', inicio: 0.1, duracion: 0.19, frecuencia: 329.6, volumen: 0.13 },
  ],
  // Reuniones (tarea f34-t4). Empieza: la puerta que se cierra y la silla.
  reunionEmpieza: [
    {
      forma: 'sine',
      inicio: 0,
      duracion: 0.09,
      frecuencia: 160,
      frecuenciaFinal: 105,
      volumen: 0.24,
    },
    { forma: 'triangle', inicio: 0.13, duracion: 0.12, frecuencia: 233.1, volumen: 0.09 },
  ],
  // Le ha sentado bien o mal: dos notas que suben o que bajan, muy suaves.
  reunionBien: [
    { forma: 'sine', inicio: 0, duracion: 0.12, frecuencia: 440, volumen: 0.12 },
    { forma: 'sine', inicio: 0.1, duracion: 0.19, frecuencia: 554.4, volumen: 0.12 },
  ],
  reunionMal: [
    { forma: 'triangle', inicio: 0, duracion: 0.12, frecuencia: 277.2, volumen: 0.13 },
    { forma: 'triangle', inicio: 0.1, duracion: 0.19, frecuencia: 220, volumen: 0.13 },
  ],
  // Pone una condición: un papel sobre la mesa.
  reunionContra: [
    {
      forma: 'triangle',
      inicio: 0,
      duracion: 0.04,
      frecuencia: 1400,
      frecuenciaFinal: 500,
      volumen: 0.08,
    },
    { forma: 'sine', inicio: 0.07, duracion: 0.2, frecuencia: 392, volumen: 0.13 },
  ],
  // Hay acuerdo: un acorde que se abre.
  reunionAcuerdo: [
    { forma: 'sine', inicio: 0, duracion: 0.3, frecuencia: 293.7, volumen: 0.12 },
    { forma: 'triangle', inicio: 0.1, duracion: 0.35, frecuencia: 440, volumen: 0.12 },
    { forma: 'triangle', inicio: 0.22, duracion: 0.6, frecuencia: 587.3, volumen: 0.13 },
  ],
  // Se levanta: la silla que se arrastra y la puerta.
  reunionPlante: [
    {
      forma: 'sawtooth',
      inicio: 0,
      duracion: 0.2,
      frecuencia: 150,
      frecuenciaFinal: 185,
      volumen: 0.05,
    },
    {
      forma: 'sine',
      inicio: 0.42,
      duracion: 0.16,
      frecuencia: 175,
      frecuenciaFinal: 102,
      volumen: 0.25,
    },
    { forma: 'triangle', inicio: 0.42, duracion: 0.07, frecuencia: 311.1, volumen: 0.1 },
  ],
  // Alguien pide hablar: llaman a la puerta.
  reunionPeticion: [
    {
      forma: 'sine',
      inicio: 0,
      duracion: 0.05,
      frecuencia: 262,
      frecuenciaFinal: 196,
      volumen: 0.22,
    },
    {
      forma: 'sine',
      inicio: 0.14,
      duracion: 0.05,
      frecuencia: 262,
      frecuenciaFinal: 196,
      volumen: 0.22,
    },
    {
      forma: 'sine',
      inicio: 0.28,
      duracion: 0.06,
      frecuencia: 262,
      frecuenciaFinal: 196,
      volumen: 0.24,
    },
  ],
  // Llegan refugiados (tarea f35-t4): unos pasos lentos y tres notas graves.
  alertaRefugiados: [
    { forma: 'ruido', inicio: 0, duracion: 0.05, frecuencia: 260, volumen: 0.12 },
    { forma: 'ruido', inicio: 0.2, duracion: 0.05, frecuencia: 220, volumen: 0.12 },
    { forma: 'ruido', inicio: 0.4, duracion: 0.05, frecuencia: 260, volumen: 0.1 },
    { forma: 'triangle', inicio: 0.02, duracion: 0.3, frecuencia: 220, volumen: 0.12 },
    { forma: 'triangle', inicio: 0.24, duracion: 0.3, frecuencia: 261.6, volumen: 0.12 },
    { forma: 'triangle', inicio: 0.46, duracion: 0.42, frecuencia: 196, volumen: 0.13 },
  ],
  // Los caminos de los que huyen aparecen en el mapa.
  huidaEnElMapa: [
    { forma: 'ruido', inicio: 0, duracion: 0.04, frecuencia: 260, volumen: 0.09 },
    { forma: 'sine', inicio: 0.02, duracion: 0.12, frecuencia: 261.6, volumen: 0.13 },
    { forma: 'ruido', inicio: 0.12, duracion: 0.04, frecuencia: 220, volumen: 0.07 },
    { forma: 'sine', inicio: 0.14, duracion: 0.15, frecuencia: 220, volumen: 0.1 },
  ],
  // Empieza una huelga (tarea f38-t3): los tambores de la marcha y un silbato.
  alertaHuelga: [
    { forma: 'ruido', inicio: 0, duracion: 0.07, frecuencia: 170, volumen: 0.2 },
    { forma: 'sine', inicio: 0, duracion: 0.12, frecuencia: 130, volumen: 0.2 },
    { forma: 'ruido', inicio: 0.2, duracion: 0.07, frecuencia: 170, volumen: 0.18 },
    { forma: 'sine', inicio: 0.2, duracion: 0.12, frecuencia: 130, volumen: 0.18 },
    { forma: 'ruido', inicio: 0.4, duracion: 0.05, frecuencia: 320, volumen: 0.13 },
    { forma: 'ruido', inicio: 0.5, duracion: 0.05, frecuencia: 320, volumen: 0.13 },
    { forma: 'ruido', inicio: 0.6, duracion: 0.08, frecuencia: 170, volumen: 0.2 },
    { forma: 'sine', inicio: 0.6, duracion: 0.16, frecuencia: 130, volumen: 0.2 },
    { forma: 'triangle', inicio: 0.42, duracion: 0.1, frecuencia: 1480, volumen: 0.05 },
    { forma: 'triangle', inicio: 0.55, duracion: 0.22, frecuencia: 1480, volumen: 0.05 },
  ],
  // Se convoca: dos golpes de tambor, más suaves, y la llamada de un megáfono.
  alertaConvocatoria: [
    { forma: 'ruido', inicio: 0, duracion: 0.06, frecuencia: 170, volumen: 0.12 },
    { forma: 'ruido', inicio: 0.16, duracion: 0.06, frecuencia: 170, volumen: 0.12 },
    { forma: 'triangle', inicio: 0.3, duracion: 0.16, frecuencia: 392, volumen: 0.12 },
    { forma: 'triangle', inicio: 0.44, duracion: 0.28, frecuencia: 523.3, volumen: 0.12 },
  ],
  // Se aprueba un plan para una región (tarea f36-t3): dos golpes de obra y una nota que sube.
  planRegional: [
    { forma: 'ruido', inicio: 0, duracion: 0.04, frecuencia: 900, volumen: 0.1 },
    { forma: 'ruido', inicio: 0.09, duracion: 0.04, frecuencia: 900, volumen: 0.1 },
    {
      forma: 'triangle',
      inicio: 0.13,
      duracion: 0.16,
      frecuencia: 330,
      frecuenciaFinal: 494,
      volumen: 0.14,
    },
  ],
  // Pasa un año en el mapa de las regiones.
  pasaAnio: [{ forma: 'triangle', inicio: 0, duracion: 0.05, frecuencia: 659.3, volumen: 0.06 }],
  // Los caminos entre regiones aparecen en el mapa: unos pasos ligeros.
  movimientosEnElMapa: [
    { forma: 'ruido', inicio: 0, duracion: 0.03, frecuencia: 420, volumen: 0.07 },
    { forma: 'sine', inicio: 0.01, duracion: 0.1, frecuencia: 392, volumen: 0.11 },
    { forma: 'ruido', inicio: 0.1, duracion: 0.03, frecuencia: 380, volumen: 0.07 },
    { forma: 'sine', inicio: 0.12, duracion: 0.14, frecuencia: 523.3, volumen: 0.11 },
  ],
  // Una epidemia nueva en otro país: dos notas bajas que se acercan (tarea f40-t3).
  avisoEpidemia: [
    { forma: 'sine', inicio: 0, duracion: 0.22, frecuencia: 233.1, volumen: 0.13 },
    { forma: 'sine', inicio: 0.24, duracion: 0.34, frecuencia: 220, volumen: 0.13 },
    { forma: 'triangle', inicio: 0.24, duracion: 0.2, frecuencia: 440, volumen: 0.04 },
  ],
  // Llega al país: el pitido de un monitor de hospital, que se acelera, sobre una nota grave.
  alertaEpidemia: [
    { forma: 'sine', inicio: 0, duracion: 0.8, frecuencia: 116.5, volumen: 0.12 },
    { forma: 'sine', inicio: 0, duracion: 0.09, frecuencia: 880, volumen: 0.14 },
    { forma: 'sine', inicio: 0.26, duracion: 0.09, frecuencia: 880, volumen: 0.14 },
    { forma: 'sine', inicio: 0.46, duracion: 0.09, frecuencia: 932.3, volumen: 0.15 },
    { forma: 'sine', inicio: 0.62, duracion: 0.18, frecuencia: 932.3, volumen: 0.16 },
  ],
  // La vacuna está lista: tres notas claras y un pequeño brillo al final.
  vacunaLista: [
    { forma: 'triangle', inicio: 0, duracion: 0.14, frecuencia: 523.3, volumen: 0.13 },
    { forma: 'triangle', inicio: 0.13, duracion: 0.14, frecuencia: 659.3, volumen: 0.13 },
    { forma: 'triangle', inicio: 0.26, duracion: 0.32, frecuencia: 880, volumen: 0.14 },
    { forma: 'sine', inicio: 0.36, duracion: 0.3, frecuencia: 1760, volumen: 0.05 },
  ],
  // El mapa con los contagios: tres gotas que se abren.
  contagiosEnElMapa: [
    { forma: 'sine', inicio: 0, duracion: 0.07, frecuencia: 330, volumen: 0.11 },
    { forma: 'sine', inicio: 0.08, duracion: 0.07, frecuencia: 392, volumen: 0.1 },
    { forma: 'sine', inicio: 0.16, duracion: 0.12, frecuencia: 466.2, volumen: 0.1 },
  ],
  // La barrera de la frontera: sube con un chirrido corto, o baja y golpea.
  fronteraAbre: [
    {
      forma: 'triangle',
      inicio: 0,
      duracion: 0.16,
      frecuencia: 240,
      frecuenciaFinal: 420,
      volumen: 0.12,
    },
    { forma: 'sine', inicio: 0.15, duracion: 0.14, frecuencia: 523.3, volumen: 0.1 },
  ],
  fronteraCierra: [
    {
      forma: 'triangle',
      inicio: 0,
      duracion: 0.14,
      frecuencia: 400,
      frecuenciaFinal: 190,
      volumen: 0.12,
    },
    { forma: 'sine', inicio: 0.14, duracion: 0.12, frecuencia: 140, volumen: 0.22 },
    { forma: 'ruido', inicio: 0.14, duracion: 0.05, frecuencia: 420, volumen: 0.1 },
  ],
  // Se firma un acuerdo (tarea f34-a3): la pluma, dos trazos, y el sello.
  firmaAcuerdo: [
    {
      forma: 'sawtooth',
      inicio: 0,
      duracion: 0.13,
      frecuencia: 1900,
      frecuenciaFinal: 2600,
      volumen: 0.018,
    },
    {
      forma: 'sawtooth',
      inicio: 0.18,
      duracion: 0.16,
      frecuencia: 2500,
      frecuenciaFinal: 1700,
      volumen: 0.018,
    },
    {
      forma: 'sine',
      inicio: 0.42,
      duracion: 0.09,
      frecuencia: 190,
      frecuenciaFinal: 110,
      volumen: 0.24,
    },
    { forma: 'triangle', inicio: 0.46, duracion: 0.4, frecuencia: 523.3, volumen: 0.11 },
    { forma: 'sine', inicio: 0.46, duracion: 0.42, frecuencia: 784, volumen: 0.09 },
  ],
  // No firma: la pluma se queda a medias y se cierra la carpeta.
  firmaRechazada: [
    {
      forma: 'sawtooth',
      inicio: 0,
      duracion: 0.1,
      frecuencia: 2300,
      frecuenciaFinal: 1500,
      volumen: 0.018,
    },
    {
      forma: 'sine',
      inicio: 0.24,
      duracion: 0.12,
      frecuencia: 170,
      frecuenciaFinal: 104,
      volumen: 0.25,
    },
    { forma: 'triangle', inicio: 0.3, duracion: 0.34, frecuencia: 233.1, volumen: 0.12 },
  ],
  // Se sabe cómo ha salido: una llamada que se resuelve hacia arriba o que se queda a medias.
  accionHecha: [
    { forma: 'triangle', inicio: 0, duracion: 0.14, frecuencia: 587.3, volumen: 0.13 },
    { forma: 'triangle', inicio: 0.13, duracion: 0.14, frecuencia: 659.3, volumen: 0.13 },
    { forma: 'triangle', inicio: 0.26, duracion: 0.45, frecuencia: 880, volumen: 0.14 },
    { forma: 'sine', inicio: 0.26, duracion: 0.45, frecuencia: 440, volumen: 0.09 },
  ],
  accionFallida: [
    { forma: 'triangle', inicio: 0, duracion: 0.16, frecuencia: 587.3, volumen: 0.14 },
    { forma: 'triangle', inicio: 0.15, duracion: 0.16, frecuencia: 523.3, volumen: 0.14 },
    {
      forma: 'triangle',
      inicio: 0.3,
      duracion: 0.45,
      frecuencia: 370,
      frecuenciaFinal: 311.1,
      volumen: 0.16,
    },
  ],
  // Tres golpes suaves en una puerta y una nota: un ministro trae algo (tarea f29-t4).
  propuesta: [
    {
      forma: 'sine',
      inicio: 0,
      duracion: 0.06,
      frecuencia: 210,
      frecuenciaFinal: 120,
      volumen: 0.25,
    },
    {
      forma: 'sine',
      inicio: 0.13,
      duracion: 0.06,
      frecuencia: 210,
      frecuenciaFinal: 120,
      volumen: 0.25,
    },
    { forma: 'triangle', inicio: 0.3, duracion: 0.32, frecuencia: 587.3, volumen: 0.14 },
  ],
  // Dos voces a la vez que no encajan (un tritono).
  desacuerdo: [
    { forma: 'triangle', inicio: 0, duracion: 0.2, frecuencia: 311.1, volumen: 0.16 },
    { forma: 'triangle', inicio: 0.09, duracion: 0.26, frecuencia: 440, volumen: 0.14 },
    { forma: 'triangle', inicio: 0.3, duracion: 0.3, frecuencia: 293.7, volumen: 0.14 },
  ],
  // Una fanfarria corta y sobria: toma de posesión.
  nombramiento: [
    { forma: 'triangle', inicio: 0, duracion: 0.16, frecuencia: 392, volumen: 0.18 },
    { forma: 'triangle', inicio: 0.15, duracion: 0.16, frecuencia: 523.3, volumen: 0.18 },
    { forma: 'triangle', inicio: 0.3, duracion: 0.5, frecuencia: 659.3, volumen: 0.18 },
    { forma: 'sine', inicio: 0.3, duracion: 0.5, frecuencia: 261.6, volumen: 0.14 },
  ],
  // La sintonía de un anuncio.
  campana: [
    { forma: 'sine', inicio: 0, duracion: 0.12, frecuencia: 784, volumen: 0.14 },
    { forma: 'sine', inicio: 0.12, duracion: 0.12, frecuencia: 987.8, volumen: 0.14 },
    { forma: 'sine', inicio: 0.24, duracion: 0.12, frecuencia: 880, volumen: 0.14 },
    { forma: 'sine', inicio: 0.36, duracion: 0.4, frecuencia: 1174.7, volumen: 0.14 },
  ],
  // Cámaras de fotos a la puerta de un ministerio.
  escandalo: [
    { forma: 'ruido', inicio: 0, duracion: 0.05, frecuencia: 5200, volumen: 0.24 },
    { forma: 'ruido', inicio: 0.11, duracion: 0.05, frecuencia: 4600, volumen: 0.2 },
    { forma: 'ruido', inicio: 0.17, duracion: 0.05, frecuencia: 5600, volumen: 0.22 },
    { forma: 'ruido', inicio: 0.33, duracion: 0.05, frecuencia: 5000, volumen: 0.2 },
    {
      forma: 'triangle',
      inicio: 0.1,
      duracion: 0.5,
      frecuencia: 233.1,
      frecuenciaFinal: 196,
      volumen: 0.16,
    },
  ],
  // Un asesor llama a la puerta: dos toques y una nota.
  avisoAsesor: [
    { forma: 'sine', inicio: 0, duracion: 0.05, frecuencia: 330, volumen: 0.2 },
    { forma: 'sine', inicio: 0.11, duracion: 0.05, frecuencia: 330, volumen: 0.2 },
    { forma: 'triangle', inicio: 0.24, duracion: 0.3, frecuencia: 587.3, volumen: 0.13 },
  ],
  // El mismo, con prisa: tres toques y la nota, que baja.
  avisoAsesorGrave: [
    { forma: 'sine', inicio: 0, duracion: 0.05, frecuencia: 294, volumen: 0.24 },
    { forma: 'sine', inicio: 0.08, duracion: 0.05, frecuencia: 294, volumen: 0.24 },
    { forma: 'sine', inicio: 0.16, duracion: 0.05, frecuencia: 294, volumen: 0.24 },
    { forma: 'triangle', inicio: 0.28, duracion: 0.18, frecuencia: 587.3, volumen: 0.16 },
    { forma: 'triangle', inicio: 0.44, duracion: 0.36, frecuencia: 466.2, volumen: 0.16 },
  ],
  // El informe, sobre la mesa: papel y dos notas que suben.
  informeNuevo: [
    { forma: 'ruido', inicio: 0, duracion: 0.12, frecuencia: 2600, volumen: 0.12 },
    { forma: 'sine', inicio: 0.12, duracion: 0.16, frecuencia: 523.3, volumen: 0.13 },
    { forma: 'sine', inicio: 0.26, duracion: 0.34, frecuencia: 784, volumen: 0.13 },
  ],
  // Pasar una página del informe.
  pagina: [
    { forma: 'ruido', inicio: 0, duracion: 0.07, frecuencia: 3400, volumen: 0.12 },
    { forma: 'ruido', inicio: 0.06, duracion: 0.1, frecuencia: 2100, volumen: 0.1 },
  ],
};

/** Lo que el motor usa de un AudioContext (para poder probarlo sin navegador). */
export type ContextoAudio = Pick<
  AudioContext,
  | 'createGain'
  | 'createOscillator'
  | 'createBiquadFilter'
  | 'createBuffer'
  | 'createBufferSource'
  | 'currentTime'
  | 'sampleRate'
  | 'destination'
  | 'state'
  | 'resume'
>;

export interface OpcionesSonido {
  silenciado: boolean;
  /** Volumen de los efectos, de 0 a 1. */
  volumenEfectos: number;
  /** Volumen de la música, de 0 a 1 (tarea f12-t3). */
  volumenMusica: number;
}

const limitar = (valor: number): number => Math.min(1, Math.max(0, valor));

export class MotorSonido {
  private contexto: ContextoAudio | null = null;
  private general: GainNode | null = null;
  private efectos: GainNode | null = null;
  private musica: GainNode | null = null;
  private ruido: AudioBuffer | null = null;
  private opciones: OpcionesSonido;

  constructor(
    opciones: OpcionesSonido,
    private readonly crearContexto: () => ContextoAudio | null = () =>
      typeof AudioContext === 'undefined' ? null : new AudioContext(),
  ) {
    this.opciones = { ...opciones, volumenEfectos: limitar(opciones.volumenEfectos) };
  }

  /** ¿Ya se ha creado el contexto de audio (tras la primera interacción)? */
  get activo(): boolean {
    return this.contexto !== null;
  }

  get silenciado(): boolean {
    return this.opciones.silenciado;
  }

  set silenciado(valor: boolean) {
    this.opciones.silenciado = valor;
    this.aplicarVolumenes();
  }

  get volumenEfectos(): number {
    return this.opciones.volumenEfectos;
  }

  set volumenEfectos(valor: number) {
    this.opciones.volumenEfectos = limitar(valor);
    this.aplicarVolumenes();
  }

  get volumenMusica(): number {
    return this.opciones.volumenMusica;
  }

  set volumenMusica(valor: number) {
    this.opciones.volumenMusica = limitar(valor);
    this.aplicarVolumenes();
  }

  /** Contexto y salida de la música (tarea f12-t3), o null si el sonido aún no está activo. */
  salidaMusica(): { contexto: AudioContext; salida: GainNode } | null {
    if (!this.contexto || !this.musica) return null;
    return { contexto: this.contexto as AudioContext, salida: this.musica };
  }

  /**
   * Crea el contexto de audio. Hay que llamarlo dentro de un clic o una tecla del jugador:
   * los navegadores no dejan sonar nada antes.
   */
  activar(): void {
    if (!this.contexto) {
      const contexto = this.crearContexto();
      if (!contexto) return;
      this.contexto = contexto;
      this.general = contexto.createGain();
      this.general.connect(contexto.destination);
      this.efectos = contexto.createGain();
      this.efectos.connect(this.general);
      this.musica = contexto.createGain();
      this.musica.connect(this.general);
      this.aplicarVolumenes();
    }
    if (this.contexto.state === 'suspended') void this.contexto.resume().catch(() => undefined);
  }

  /** Reproduce un efecto (nada si el sonido no está activo o está silenciado). */
  reproducir(efecto: Efecto): void {
    const { contexto, efectos } = this;
    if (!contexto || !efectos || this.opciones.silenciado || this.opciones.volumenEfectos === 0) {
      return;
    }
    const ahora = contexto.currentTime + 0.005;
    for (const nota of EFECTOS[efecto]) this.tocar(contexto, efectos, nota, ahora);
  }

  private tocar(contexto: ContextoAudio, salida: GainNode, nota: Nota, ahora: number): void {
    const inicio = ahora + nota.inicio;
    const fin = inicio + nota.duracion;
    // Envolvente: ataque rápido y caída exponencial, sin chasquidos.
    const volumen = contexto.createGain();
    volumen.gain.setValueAtTime(0.0001, inicio);
    volumen.gain.exponentialRampToValueAtTime(
      nota.volumen,
      inicio + Math.min(0.012, nota.duracion / 4),
    );
    volumen.gain.exponentialRampToValueAtTime(0.0001, fin);
    volumen.connect(salida);

    let fuente: AudioScheduledSourceNode;
    if (nota.forma === 'ruido') {
      const ruido = contexto.createBufferSource();
      ruido.buffer = this.bufferRuido(contexto);
      const filtro = contexto.createBiquadFilter();
      filtro.type = 'bandpass';
      filtro.Q.value = 1.2;
      filtro.frequency.setValueAtTime(nota.frecuencia, inicio);
      if (nota.frecuenciaFinal)
        filtro.frequency.exponentialRampToValueAtTime(nota.frecuenciaFinal, fin);
      ruido.connect(filtro);
      filtro.connect(volumen);
      fuente = ruido;
    } else {
      const oscilador = contexto.createOscillator();
      oscilador.type = nota.forma;
      oscilador.frequency.setValueAtTime(nota.frecuencia, inicio);
      if (nota.frecuenciaFinal) {
        oscilador.frequency.exponentialRampToValueAtTime(nota.frecuenciaFinal, fin);
      }
      oscilador.connect(volumen);
      fuente = oscilador;
    }
    fuente.start(inicio);
    fuente.stop(fin + 0.02);
  }

  /** Medio segundo de ruido blanco, creado una sola vez. */
  private bufferRuido(contexto: ContextoAudio): AudioBuffer {
    if (!this.ruido) {
      const muestras = Math.floor(contexto.sampleRate * 0.5);
      this.ruido = contexto.createBuffer(1, muestras, contexto.sampleRate);
      const datos = this.ruido.getChannelData(0);
      // Ruido pseudoaleatorio fijo: suena igual cada vez.
      let semilla = 2010;
      for (let i = 0; i < muestras; i++) {
        semilla = (semilla * 1664525 + 1013904223) >>> 0;
        datos[i] = (semilla / 2 ** 32) * 2 - 1;
      }
    }
    return this.ruido;
  }

  private aplicarVolumenes(): void {
    if (!this.general || !this.efectos || !this.musica) return;
    this.general.gain.value = this.opciones.silenciado ? 0 : 1;
    this.efectos.gain.value = this.opciones.volumenEfectos;
    this.musica.gain.value = limitar(this.opciones.volumenMusica);
  }
}
