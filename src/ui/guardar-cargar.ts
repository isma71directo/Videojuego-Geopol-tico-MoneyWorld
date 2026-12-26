/**
 * Ventanas «Guardar partida» y «Cargar partida» (tarea f14-t2; la tarea f14-t4 las usa también
 * en el inicio). Cada guardado se ve con la bandera y el nombre del país, la fecha y la hora de
 * la partida y cuándo se guardó (decisión del jugador). Guardar en una ranura ocupada pregunta
 * antes de sobrescribirla. Cargar (de un guardado o de un archivo) pregunta si se pierde algo,
 * avisa si no se puede y siembra el azar de nuevo (decisión del jugador, Fase 12).
 */
import { urlBandera } from '../av/banderas';
import { icono } from '../av/iconos';
import { formatearFechaHora, formatearFechaLarga } from '../compartido/fechas';
import { t } from '../i18n';
import { semillaNueva } from '../sim/azar';
import { faltanBancos, ponerBancos } from '../sim/banco-central';
import { faltaBanca, ponerBanca } from '../sim/banca';
import { faltanBolsas, ponerBolsas } from '../sim/bolsa';
import { faltanMonedas, ponerMonedas } from '../sim/moneda';
import { completarEconomia, faltaEconomia } from '../sim/economia';
import { ponerAsesores } from '../sim/asesores';
import { ponerReuniones } from '../sim/reuniones';
import { ponerTenedores } from '../sim/quien-presta';
import { faltanGabinetes, ponerGabinetes } from '../sim/ministros';
import { completarCamaras, faltanCamaras } from '../sim/parlamento';
import { completarPresupuesto, faltaPresupuesto } from '../sim/presupuesto';
import { completarEfectos, faltanEfectos } from '../sim/efectos-impuestos';
import { faltaPoblacion, ponerPoblacion } from '../sim/poblacion';
import { ponerLaboral } from '../sim/laboral';
import { ponerPensiones } from '../sim/pensiones';
import { faltanRegiones, ponerRegiones } from '../sim/regiones';
import { ponerEducacion } from '../sim/educacion';
import { ponerInfraestructuras } from '../sim/infraestructuras';
import { ponerConexion } from '../sim/transporte';
import { ponerCombustibles } from '../sim/combustibles';
import { ponerResiduos } from '../sim/residuos';
import { ponerTelecom } from '../sim/telecom';
import { ponerAgua } from '../sim/agua';
import { ponerMinerales } from '../sim/mercado-recursos';
import { ponerEmpresas } from '../sim/empresas';
import { igualarAranceles } from '../sim/aranceles';
import { ponerInversores } from '../sim/inversores';
import { ponerRamas } from '../sim/ramas';
import { ponerRecursos } from '../sim/recursos';
import { ponerVivienda } from '../sim/vivienda';
import { ponerEnergia } from '../sim/energia';
import { ponerSanidad } from '../sim/sanidad';
import { completarServicios } from '../sim/servicios';
import { completarMercado, faltaMercado } from '../sim/deuda';
import {
  ErrorGuardado,
  LONGITUD_NOMBRE,
  ordenarResumenes,
  paraSeguir,
  RANURAS_MANUALES,
  type ArchivoPartida,
  type ResumenGuardado,
} from '../sim/guardado';
import { ponerElMundo, type Partida } from '../sim/partida';
import { textoHora } from '../sim/reloj';
import { cargarPartida, type AlmacenPartidas } from './almacen-partidas';
import { elegirArchivo, leerArchivo } from './archivos-partida';
import { cargarDatosPaises, regimenesDe2010 } from './datos-paises';
import { animar } from './componentes/animacion';
import { pedirConfirmacion, pedirEleccion } from './componentes/confirmacion';
import { abrirVentana, type Ventana } from './componentes/ventana';
import { el } from './dom';
import './estilos/guardar-cargar.css';

export interface OpcionesGuardados {
  almacen: AlmacenPartidas;
  /** Nombre del país a partir de su código (de los datos de 2010). */
  nombreDe: (paisId: string) => string;
  /** Ruta hasta la raíz del juego, para las banderas. */
  raiz?: string;
}

/** «España · 3 de marzo de 2011, 08:00». */
export function textoPartida(
  resumen: Pick<ResumenGuardado, 'paisId' | 'fecha' | 'hora'>,
  nombreDe: (paisId: string) => string,
): string {
  return t('juego.guardado.partida', {
    pais: nombreDe(resumen.paisId),
    fecha: formatearFechaLarga(resumen.fecha),
    hora: textoHora(resumen.hora),
  });
}

/** «Ranura 2», «Automático» o «Inicio de 2012». */
export function etiquetaGuardado(
  resumen: Pick<ResumenGuardado, 'tipo' | 'ranura' | 'fecha' | 'nombre'>,
): string {
  if (resumen.tipo === 'manual') {
    // Con el nombre que le ha puesto el jugador, si lo tiene (ajuste f14-a1).
    return resumen.nombre
      ? t('juego.guardado.ranuraConNombre', { n: resumen.ranura ?? 0, nombre: resumen.nombre })
      : t('juego.guardado.ranura', { n: resumen.ranura ?? 0 });
  }
  if (resumen.tipo === 'automatico') return t('juego.guardado.automatico');
  return t('juego.guardado.anual', { ano: resumen.fecha.slice(0, 4) });
}

/** Una fila de la lista: un botón con la bandera, qué guardado es y de qué partida. */
export function filaGuardado(
  resumen: ResumenGuardado | null,
  opciones: OpcionesGuardados & { etiqueta: string; alElegir: () => void },
): HTMLButtonElement {
  const fila = el(
    'button',
    {
      class: `guardados__fila${resumen ? '' : ' guardados__fila--vacia'}`,
      type: 'button',
      'data-guardado': resumen?.id,
    },
    resumen
      ? el('img', {
          class: 'guardados__bandera',
          src: urlBandera(resumen.paisId, opciones.raiz),
          alt: '',
          width: 48,
          height: 32,
          loading: 'lazy',
        })
      : el('span', {
          class: 'guardados__bandera guardados__bandera--vacia',
          'aria-hidden': 'true',
        }),
    el(
      'span',
      { class: 'guardados__textos' },
      el('strong', { class: 'guardados__etiqueta' }, opciones.etiqueta),
      el(
        'span',
        { class: 'guardados__partida' },
        resumen ? textoPartida(resumen, opciones.nombreDe) : t('juego.guardado.vacia'),
      ),
      resumen
        ? el(
            'small',
            { class: 'guardados__cuando' },
            t('juego.guardado.guardadaEl', { momento: formatearFechaHora(resumen.guardadoEn) }),
          )
        : null,
    ),
  );
  fila.addEventListener('click', opciones.alElegir);
  return fila;
}

/** Las filas de la lista entran una tras otra, subiendo un poco (tarea f14-t4). */
function entrarEscalonadas(cuerpo: HTMLElement): void {
  cuerpo.querySelectorAll('.guardados__fila').forEach((fila, indice) => {
    void animar(
      fila,
      [
        { opacity: 0, translate: '0 6px', offset: 0 },
        { opacity: 0, translate: '0 6px', offset: Math.min(0.6, indice * 0.08) },
        { opacity: 1, translate: '0 0', offset: 1 },
      ],
      260 + indice * 30,
    );
  });
}

const avisoSoloMemoria = (almacen: AlmacenPartidas): HTMLElement | null =>
  almacen.persistente
    ? null
    : el('p', { class: 'guardados__aviso', role: 'note' }, t('juego.guardado.soloMemoria'));

/**
 * Abre «Guardar partida»: las cinco ranuras, vacías u ocupadas. Al elegir una (y confirmar si
 * está ocupada), se cierra y llama a `alElegir` con su número.
 */
export async function abrirGuardar(
  opciones: OpcionesGuardados & {
    /** La ranura elegida y el nombre escrito (vacío: sin nombre). */
    alElegir: (ranura: number, nombre: string) => void;
    alCerrar?: () => void;
    /** La partida que se guarda y su ranura: el nombre empieza con el que ya tiene (f14-a1). */
    partidaId?: string;
    ranuraActual?: number | null;
  },
): Promise<Ventana> {
  const resumenes = await opciones.almacen.listar();
  const deRanura = new Map(
    resumenes.filter((r) => r.tipo === 'manual').map((r) => [r.ranura ?? 0, r] as const),
  );
  // Nombre del guardado (ajuste f14-a1, petición del jugador): opcional.
  const actual = opciones.ranuraActual != null ? deRanura.get(opciones.ranuraActual) : undefined;
  const campo = el('input', {
    class: 'guardados__campo',
    type: 'text',
    maxlength: LONGITUD_NOMBRE,
    value: actual && actual.partidaId === opciones.partidaId ? (actual.nombre ?? '') : '',
    placeholder: t('juego.guardado.nombreEjemplo'),
    autocomplete: 'off',
  });
  let elegida = false;
  const ventana = abrirVentana({
    id: 'guardar-partida',
    titulo: t('juego.guardado.guardarTitulo'),
    icono: 'guardar',
    ancho: 460,
    contenido: [],
    alCerrar: () => {
      if (!elegida) opciones.alCerrar?.();
    },
  });
  const filas = Array.from({ length: RANURAS_MANUALES }, (_, i) => {
    const ranura = i + 1;
    const ocupada = deRanura.get(ranura) ?? null;
    return el(
      'li',
      {},
      filaGuardado(ocupada, {
        ...opciones,
        etiqueta: ocupada ? etiquetaGuardado(ocupada) : t('juego.guardado.ranura', { n: ranura }),
        alElegir: () => {
          void (async () => {
            if (ocupada) {
              const si = await pedirConfirmacion({
                titulo: t('juego.guardado.sobrescribir.titulo', { n: ranura }),
                texto: t('juego.guardado.sobrescribir.texto', {
                  partida: textoPartida(ocupada, opciones.nombreDe),
                }),
                aceptar: t('juego.guardado.sobrescribir.aceptar'),
                cancelar: t('juego.guardado.sobrescribir.cancelar'),
                peligro: true,
              });
              if (!si) return;
            }
            elegida = true;
            ventana.cerrar();
            opciones.alElegir(ranura, campo.value);
          })();
        },
      }),
    );
  });
  ventana.cuerpo.replaceChildren(
    el('p', { class: 'guardados__nota' }, t('juego.guardado.guardarNota')),
    avisoSoloMemoria(opciones.almacen) ?? '',
    el('label', { class: 'guardados__nombre' }, el('span', {}, t('juego.guardado.nombre')), campo),
    el('ol', { class: 'guardados' }, ...filas),
  );
  entrarEscalonadas(ventana.cuerpo);
  // Se puede escribir el nombre nada más abrir (y elegir la ranura con el ratón o con Tab).
  campo.focus({ preventScroll: true });
  campo.select();
  return ventana;
}

/**
 * Abre «Cargar partida»: las ranuras, los automáticos y los de cada año. Al elegir uno, se cierra
 * y llama a `alElegir` (quien carga pregunta antes si se pierde algo).
 */
export async function abrirCargar(
  opciones: OpcionesGuardados & {
    alElegir: (resumen: ResumenGuardado) => void;
    alCerrar?: () => void;
    /** «Importar un archivo…» (tarea f14-t3): si se da, la ventana tiene el botón. */
    alImportar?: () => void;
  },
): Promise<Ventana> {
  const resumenes = ordenarResumenes(await opciones.almacen.listar());
  let elegida = false;
  const ventana = abrirVentana({
    id: 'cargar-partida',
    titulo: t('juego.guardado.cargarTitulo'),
    icono: 'cargar',
    ancho: 460,
    contenido: [],
    alCerrar: () => {
      if (!elegida) opciones.alCerrar?.();
    },
  });
  const lista =
    resumenes.length === 0
      ? el('p', { class: 'guardados__vacio' }, t('juego.guardado.ninguno'))
      : el(
          'ol',
          { class: 'guardados' },
          ...resumenes.map((resumen) =>
            el(
              'li',
              {},
              filaGuardado(resumen, {
                ...opciones,
                etiqueta: etiquetaGuardado(resumen),
                alElegir: () => {
                  elegida = true;
                  ventana.cerrar();
                  opciones.alElegir(resumen);
                },
              }),
            ),
          ),
        );
  let importar: HTMLElement | string = '';
  if (opciones.alImportar) {
    const alImportar = opciones.alImportar;
    const boton = el(
      'button',
      {
        class: 'boton guardados__importar',
        type: 'button',
        title: t('juego.guardado.importarAyuda'),
      },
      icono('importar'),
      t('juego.guardado.importar'),
    );
    boton.addEventListener('click', () => {
      elegida = true;
      ventana.cerrar();
      alImportar();
    });
    importar = boton;
  }
  ventana.cuerpo.replaceChildren(
    el('p', { class: 'guardados__nota' }, t('juego.guardado.cargarNota')),
    avisoSoloMemoria(opciones.almacen) ?? '',
    importar,
    lista,
  );
  entrarEscalonadas(ventana.cuerpo);
  return ventana;
}

export interface OpcionesCambiarPartida extends OpcionesGuardados {
  /** ¿Se perdería algo al cambiar de partida? Si sí, se pregunta antes. */
  hayCambios: () => boolean;
  /** La partida elegida, lista para seguir; `ranura` si viene de una ranura manual. */
  alCargar: (partida: Partida, ranura: number | null) => void;
  /** No se ha cargado nada (se cerró la ventana, se canceló o no se pudo). */
  alCancelar?: () => void;
}

/** No se ha podido cargar: se dice por qué. */
async function avisarErrorCarga(error: unknown): Promise<void> {
  const motivo = error instanceof ErrorGuardado ? error.motivo : 'otro';
  await pedirEleccion({
    titulo: t('juego.guardado.cargarTitulo'),
    texto: t(`juego.guardado.errorCargar.${motivo}`),
    respuestas: [{ id: 'vale', texto: t('juego.guardado.entendido'), estilo: 'principal' }],
  });
}

/**
 * Cambia a una partida leída de un guardado o de un archivo, preguntando antes si se pierde algo.
 * Al cargar, el azar se vuelve a sembrar (decisión del jugador, Fase 12). Dice si ha cambiado.
 */
export async function cambiarDePartida(
  leer: () => Promise<ArchivoPartida | null>,
  ranura: number | null,
  opciones: OpcionesCambiarPartida,
): Promise<boolean> {
  let archivo: ArchivoPartida | null;
  try {
    archivo = await leer();
  } catch (error) {
    await avisarErrorCarga(error);
    opciones.alCancelar?.();
    return false;
  }
  if (!archivo) {
    opciones.alCancelar?.();
    return false;
  }
  if (opciones.hayCambios()) {
    const { partida } = archivo;
    const si = await pedirConfirmacion({
      titulo: t('juego.guardado.cargarAviso.titulo'),
      texto: t('juego.guardado.cargarAviso.texto', {
        partida: textoPartida({ ...partida, paisId: partida.jugador.paisId }, opciones.nombreDe),
      }),
      aceptar: t('juego.guardado.cargarAviso.aceptar'),
      cancelar: t('juego.guardado.cargarAviso.cancelar'),
    });
    if (!si) {
      opciones.alCancelar?.();
      return false;
    }
  }
  const partida = paraSeguir(archivo, semillaNueva());
  if (faltaEconomia(partida) || faltaPresupuesto(partida) || faltaMercado(partida)) {
    // Guardada antes de la Fase 15 o de la 17: su economía y su presupuesto empiezan con los datos
    // de 2010 (tarea f15-t2 y Fase 17). Sin los datos (sin conexión), se carga igual y se
    // completará la próxima vez.
    try {
      const { paises } = await cargarDatosPaises();
      completarEconomia(partida, paises);
      completarPresupuesto(partida, paises);
      completarMercado(partida, paises);
    } catch {
      // Se sigue sin economía o sin presupuesto.
    }
  }
  completarServicios(partida);
  if (faltanEfectos(partida)) {
    // Guardada antes de la v0.26.0: su desigualdad y sus empresas (tarea f25-t1). Sin los datos de
    // los países, empieza con una desigualdad normal.
    const paises = await cargarDatosPaises().then(
      (datos) => datos.paises,
      () => ({}),
    );
    completarEfectos(partida, paises);
  }
  if (faltanCamaras(partida)) {
    // Guardada antes de la v0.25.0: el Parlamento de cada país, según su régimen (tarea f24-t3).
    completarCamaras(partida, await regimenesDe2010());
  }
  if (faltanGabinetes(partida)) {
    // Guardada antes de la v0.30.0: los ministros de cada país (tarea f29-t1).
    ponerGabinetes(partida, await regimenesDe2010());
  }
  // Los asesores (Fase 30), en una guardada antes de la v0.31.0.
  ponerAsesores(partida);
  ponerReuniones(partida);
  if (faltanBancos(partida)) {
    // Guardada antes de la v0.27.0: sus bancos centrales, con los tipos de 2010 (tarea f26-t1).
    ponerBancos(partida, await regimenesDe2010());
  }
  if (faltanMonedas(partida)) {
    // Guardada antes de la v0.28.0: sus monedas, con las reservas de 2010 (tarea f27-t1).
    const paises = await cargarDatosPaises().then(
      (datos) => datos.paises,
      () => ({}),
    );
    ponerMonedas(partida, paises);
  }
  if (faltaPoblacion(partida)) {
    // Guardada antes de la v0.36.0: su población por edades (tarea f35-t1). Sin los datos, sigue como
    // hasta ahora.
    const paises = await cargarDatosPaises().then(
      (datos) => datos.paises,
      () => ({}),
    );
    ponerPoblacion(partida, paises);
  }
  // Guardada antes de la v0.37.0: sus regiones (tarea f36-t1).
  if (faltanRegiones(partida)) ponerRegiones(partida);
  // Guardada antes de la v0.38.0: su ley laboral (tarea f37-t1).
  ponerLaboral(partida);
  // (Y su sistema de pensiones, tarea f38-t1.)
  ponerPensiones(partida);
  // (Y su sanidad, tarea f39-t1.)
  ponerSanidad(partida);
  // (Y su educación, tarea f41-t1.)
  ponerEducacion(partida);
  // (Y sus infraestructuras, tarea f42-t2.)
  ponerInfraestructuras(partida);
  // (Y lo que unen sus redes de transporte, tarea f44-t2.)
  ponerConexion(partida);
  // (Y su electricidad, tarea f45-t1.)
  ponerEnergia(partida);
  ponerCombustibles(partida);
  ponerResiduos(partida.paises);
  ponerTelecom(partida);
  ponerAgua(partida);
  ponerRecursos(partida);
  ponerMinerales(partida);
  // Guardada antes de la v0.33.0: quién tiene su deuda (tarea f32-t2).
  ponerTenedores(partida);
  if (faltaBanca(partida)) {
    // Guardada antes de la v0.29.0: sus bancos y el precio de su vivienda (tarea f28-t1).
    const paises = await cargarDatosPaises().then(
      (datos) => datos.paises,
      () => ({}),
    );
    ponerBanca(partida, paises);
  }
  // (Y su vivienda, tarea f49-t1: con el precio de compra que hay en sus bancos.)
  ponerVivienda(partida);
  if (faltanBolsas(partida)) {
    // … y sus bolsas (tarea f28-t3).
    const paises = await cargarDatosPaises().then(
      (datos) => datos.paises,
      () => ({}),
    );
    ponerBolsas(partida, paises);
  }
  // (Y sus veintiocho sectores, tarea f52-t1.)
  ponerRamas(partida);
  // (Y sus grandes empresas, tarea f54-t1.)
  ponerEmpresas(partida);
  // (Y lo que atraen a las empresas de fuera: Fase 55.)
  ponerInversores(partida);
  // (Y lo que tiene con los demás países: su comercio, los precios, las rutas y su imagen; Fases 56 a 58.)
  ponerElMundo(partida);
  igualarAranceles(partida);
  opciones.alCargar(partida, ranura);
  return true;
}

/** Carga un guardado del almacén («Continuar» o una fila de «Cargar partida»). */
export function cargarGuardado(
  resumen: ResumenGuardado,
  opciones: OpcionesCambiarPartida,
): Promise<boolean> {
  return cambiarDePartida(
    async () => {
      const archivo = await cargarPartida(opciones.almacen, resumen.id);
      if (!archivo) throw new ErrorGuardado('danado', `No existe ${resumen.id}`);
      return archivo;
    },
    resumen.tipo === 'manual' ? resumen.ranura : null,
    opciones,
  );
}

/** Importa un archivo .json (tarea f14-t3); no queda en ninguna ranura hasta guardarlo. */
export function importarArchivo(opciones: OpcionesCambiarPartida): Promise<boolean> {
  return cambiarDePartida(
    async () => {
      const archivo = await elegirArchivo();
      return archivo ? leerArchivo(archivo) : null;
    },
    null,
    opciones,
  );
}

/** «Cargar partida» completa: la lista de guardados y «Importar un archivo…». */
export function abrirCargarPartida(opciones: OpcionesCambiarPartida): Promise<Ventana> {
  return abrirCargar({
    ...opciones,
    alElegir: (resumen) => void cargarGuardado(resumen, opciones),
    alCerrar: opciones.alCancelar,
    alImportar: () => void importarArchivo(opciones),
  });
}
