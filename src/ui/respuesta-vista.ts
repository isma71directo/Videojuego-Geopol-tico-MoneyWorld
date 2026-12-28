/**
 * Responder a lo que pasa (tarea f23-t3): la ventana de una catástrofe, una crisis o una protesta,
 * con lo que ha hecho y lo que se puede hacer ante ella. En las propias se gasta más dinero, se
 * pide ayuda a otros países o se decide qué hacer con una protesta; en las de otros países se
 * mandan dinero y efectivos. Antes de decidir se ve qué se consigue: lo calcula el motor.
 */
import { escenaHuelga } from '../av/escena-huelga';
import { icono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dineroConSigno, dolares, enteros, textoTipo } from '../compartido/formato';
import { maquetaObra } from '../av/maqueta-obra';
import { t } from '../i18n';
import type { Acontecimiento, PaisConDatos } from '../sim/acontecimientos';
import {
  frenoDe,
  preverDivisas,
  SALIDAS_CRISIS,
  type PrevisionDivisas,
} from '../sim/crisis-divisas';
import { pibNominal } from '../sim/economia';
import { desalineacion, mesesDeReservas } from '../sim/moneda';
import type { OrdenMotor } from '../sim/motor';
import type { Partida } from '../sim/partida';
import { MINISTERIOS } from '../sim/presupuesto';
import { duraciones, impedimentoAccion, motivoDe } from '../sim/acciones';
import { ACCION, ACCIONES, type TipoAccion } from '../sim/acciones-datos';
import {
  ES_QUIEBRA,
  efectivosDisponibles,
  estaAbierta,
  hechoDe,
  opcionesDe,
  parteCubierta,
  preverAyuda,
  preverOpcion,
  preverRespuesta,
  seElige,
  type AyudaExterior,
} from '../sim/respuestas';
import {
  balanceDelBanco,
  crisisAjena,
  crisisDelBanco,
  listaDeContagio,
} from './crisis-bancaria-vista';
import { balanceDelDesplome, desplomePropio } from './desplome-vista';
import { balanceDeLaPeticion, balanceDeLaPresion, presionPropia } from './presion-vista';
import { balanceDeLaQuiebra, quiebraPropia } from './quiebra-vista';
import { aDondeHuyen, balanceDeLaLlegada, llegadaPropia } from './refugiados-vista';
import { crearDeslizador } from './componentes/deslizador';
import { emblemaBanco } from './componentes/emblema-banco';
import { sonar } from './componentes/sonidos';
import { abrirVentana, type Ventana } from './componentes/ventana';
import { posicionEnCascada } from './componentes/geometria';
import { despachoAbierto } from './despacho';
import { el, type Hijo } from './dom';
import {
  cifrasDe,
  conSigno,
  fichasDe,
  iconoDelHecho,
  lineasDe,
  nombreDeLaAccion,
  nombrePais,
  titularDe,
} from './hechos-vista';
import { ICONO_ACCION } from './iconos-acciones';
import { mudanzaDe } from './mudanzas-mapa';
import { escenaSecreta } from './momento-secreto';
import { nombreMinisterio } from './nombres-gobierno';
import { elementoDeMinisterio, nombreElemento } from './secciones';
import './estilos/ministerio.css';
import './estilos/respuesta.css';
import './estilos/acciones.css';

export interface FuenteRespuestas {
  partida: Partida;
  enviar: (orden: OrdenMotor) => void;
  /** Lleva el mapa a donde ha pasado. */
  verEnElMapa?: (hecho: Acontecimiento) => void;
  /** Dibuja en el mapa el contagio de una crisis. */
  verContagio?: (hecho: Acontecimiento) => void;
  /** La pantalla donde se decide o se ve más de esto, si la tiene (tarea f60-t4). */
  verMas?: (hecho: Acontecimiento) => { texto: string; alPulsar: () => void } | undefined;
  /** Abre una acción de un ministerio (tarea f33-t2). */
  verAccion?: (accion: TipoAccion) => void;
}

let fuente: FuenteRespuestas | null = null;
let abierta: { ventana: Ventana; pais: string; id: string } | null = null;

/** La pantalla da la partida y cómo mandar órdenes al motor (null al salir). */
export function prepararRespuestas(nueva: FuenteRespuestas | null): void {
  fuente = nueva;
  abierta = null;
}

/** ¿Puede hacer algo el jugador ante esto? */
export function accionPosible(hecho: Acontecimiento): 'responder' | 'ayudar' | null {
  if (!fuente || !estaAbierta(hecho)) return null;
  if (hecho.pais === fuente.partida.jugador.paisId) return 'responder';
  return seElige(hecho) ? null : 'ayudar';
}

/** Un tanto por ciento sin decimales. */
const redondo = (valor: number): string => `${enteros(Math.round(valor))} %`;
const unDecimal = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });
const DIA = 86_400_000;
const pasosDinero = 50;
const ANCHO = 520;
/** Lo más que se puede mandar de una vez a otro país (tanto por uno del PIB propio). */
const TOPE_DINERO = 0.003;

function plazo(hecho: Acontecimiento): HTMLElement {
  const { limite } = hecho.emergencia!;
  const dias = Math.round((Date.parse(limite) - Date.parse(fuente!.partida.fecha)) / DIA);
  return el(
    'p',
    { class: 'respuesta__plazo' },
    t('juego.respuesta.plazo', {
      fecha: formatearFechaLarga(limite),
      dias: dias > 1 ? t('juego.respuesta.dias', { n: dias }) : t('juego.respuesta.ultimoDia'),
    }),
  );
}

type Dato = [id: string, valor: string, tono?: 'bien' | 'mal' | 'neutro'];

/** Fichas con lo que se consigue; se ponen al día al mover un deslizador. */
function fichasPrevistas(): { elemento: HTMLElement; poner: (datos: Dato[]) => void } {
  const elemento = el('dl', { class: 'fichas respuesta__previsto', 'aria-live': 'polite' });
  return {
    elemento,
    poner: (datos) =>
      elemento.replaceChildren(
        ...datos.map(([id, valor, tono]) =>
          el(
            'div',
            { class: 'fichas__dato', 'data-tono': tono ?? 'neutro' },
            el('dt', {}, t(`juego.respuesta.previsto.${id}`)),
            el('dd', {}, el('strong', {}, valor)),
          ),
        ),
      ),
  };
}

const tonoDe = (n: number): 'bien' | 'mal' | 'neutro' =>
  n > 0.05 ? 'bien' : n < -0.05 ? 'mal' : 'neutro';

const apartado = (titulo: string, ...hijos: Hijo[]): HTMLElement =>
  el('section', { class: 'respuesta__apartado' }, el('h3', {}, titulo), ...hijos);
const nota = (texto: string): HTMLElement => el('p', { class: 'respuesta__nota' }, texto);

const loQueManda = ({ dinero, efectivos }: AyudaExterior): string =>
  [
    dinero >= 1e5 ? dolares(dinero) : '',
    efectivos > 0 ? t('juego.respuesta.efectivos', { n: enteros(efectivos) }) : '',
  ]
    .filter(Boolean)
    .join(' · ');

/** Quién ha ayudado y con qué. */
function listaAyudas(ayudas: readonly AyudaExterior[]): HTMLElement | null {
  const visibles = ayudas.filter((a) => loQueManda(a) !== '');
  if (visibles.length === 0) return null;
  return el(
    'ul',
    { class: 'respuesta__ayudas' },
    ...visibles.map((a) =>
      el('li', {}, el('span', {}, nombrePais(a.de)), el('strong', {}, loQueManda(a))),
    ),
  );
}

/** Gastar más en una emergencia propia y pedir ayuda. */
function emergenciaPropia(hecho: Acontecimiento, estado: PaisConDatos): Hijo[] {
  const { enviar } = fuente!;
  const emergencia = hecho.emergencia!;
  const queda = emergencia.necesidad * (1 - parteCubierta(emergencia));
  const previsto = fichasPrevistas();
  const aprobar = el(
    'button',
    { class: 'boton boton--principal', type: 'button', disabled: true },
    t('juego.respuesta.gastar.aprobar'),
  );
  const dinero = (parte: number): number => (queda * parte) / 100;
  const pintar = (parte: number): void => {
    const extra = dinero(parte);
    const { rehace, salva, popularidad } = preverRespuesta(estado, hecho, emergencia.extra + extra);
    previsto.poner([
      ['coste', dolares(extra)],
      ['rehace', redondo(rehace * 100)],
      ...(emergencia.enPeligro > 0
        ? [
            [
              'salva',
              t('juego.respuesta.previsto.salvaDe', {
                n: enteros(salva),
                total: enteros(emergencia.enPeligro),
              }),
            ] as Dato,
          ]
        : []),
      ['popularidad', conSigno(popularidad), tonoDe(popularidad)],
      ['tesoreria', dineroConSigno(estado.tesoreria - extra), tonoDe(estado.tesoreria - extra)],
    ]);
    aprobar.disabled = extra <= 0;
  };
  const control = crearDeslizador({
    etiqueta: t('juego.respuesta.gastar.deslizador'),
    min: 0,
    max: 100,
    paso: 5,
    valor: 0,
    formato: (parte) =>
      t('juego.respuesta.gastar.valor', {
        dinero: dolares(dinero(parte)),
        parte: redondo(parte),
      }),
    alCambiar: pintar,
  });
  aprobar.addEventListener('click', () => {
    aprobar.disabled = true;
    enviar({
      tipo: 'responder',
      hecho: hecho.id,
      respuesta: { extra: dinero(control.valor) },
    });
  });
  pintar(0);
  const pedir = el('button', { class: 'boton', type: 'button' }, t('juego.respuesta.pedir.boton'));
  pedir.addEventListener('click', () => {
    pedir.disabled = true;
    enviar({ tipo: 'responder', hecho: hecho.id, respuesta: { pedirAyuda: true } });
  });
  return [
    apartado(
      t('juego.respuesta.gastar.titulo'),
      nota(
        emergencia.extra > 0
          ? t('juego.respuesta.gastar.puesto', { dinero: dolares(emergencia.extra) })
          : t('juego.respuesta.gastar.ayuda'),
      ),
      queda < 1e4 ? nota(t('juego.respuesta.gastar.todo')) : control.elemento,
      previsto.elemento,
      queda < 1e4 ? null : aprobar,
    ),
    apartado(
      t('juego.respuesta.pedir.titulo'),
      ...(emergencia.pedida
        ? [listaAyudas(emergencia.ayudas) ?? nota(t('juego.respuesta.pedir.pedida'))]
        : [nota(t('juego.respuesta.pedir.ayuda')), listaAyudas(emergencia.ayudas), pedir]),
    ),
  ];
}

/** Entre qué se elige ante una protesta o una amenaza propias, con lo que trae cada cosa. */
function eleccionPropia(hecho: Acontecimiento, estado: PaisConDatos): Hijo[] {
  return [
    apartado(
      t('juego.respuesta.protesta.titulo'),
      el(
        'ul',
        { class: 'respuesta__opciones' },
        ...opcionesDe(hecho).map((opcion) => {
          const previsto = preverOpcion(estado, hecho, opcion)!;
          const boton = el(
            'button',
            { type: 'button', 'data-opcion': opcion },
            el('strong', {}, t(`juego.respuesta.opciones.${opcion}`)),
            el(
              'span',
              {},
              [
                previsto.coste === 0
                  ? t('juego.respuesta.protesta.gratis')
                  : t(`juego.respuesta.protesta.${previsto.coste > 0 ? 'cuesta' : 'cobra'}`, {
                      dinero: dolares(Math.abs(previsto.coste)),
                    }),
                t('juego.respuesta.protesta.popularidad', {
                  puntos: conSigno(previsto.popularidad),
                }),
                ...MINISTERIOS.filter((m) => previsto.servicio[m]).map((m) =>
                  t('juego.respuesta.protesta.servicio', {
                    ministerio: nombreElemento(elementoDeMinisterio(m)),
                    puntos: conSigno(previsto.servicio[m]!),
                  }),
                ),
                ...(previsto.deriva && previsto.riesgo > 0
                  ? [
                      t(
                        `juego.respuesta.protesta.${previsto.deriva === hecho.tipo ? 'repite' : hecho.empresa ? 'seVa' : 'riesgo'}`,
                        {
                          parte: redondo(previsto.riesgo * 100),
                          tipo: t(`juego.hechos.tipos.${previsto.deriva}.nombre`).toLowerCase(),
                        },
                      ),
                    ]
                  : []),
              ].join(' · '),
            ),
          );
          boton.addEventListener('click', () => {
            fuente!.enviar({ tipo: 'responder', hecho: hecho.id, respuesta: { opcion } });
          });
          return el('li', {}, boton);
        }),
      ),
    ),
  ];
}

/** Lo que trae cada salida de una crisis de divisas (tarea f27-t3). */
function loQueTrae(p: PrevisionDivisas): string {
  const c = 'juego.respuesta.divisas';
  return [
    p.cambio === undefined ? '' : t(`${c}.cambio`, { n: redondo(-p.cambio * 100) }),
    p.tipo === undefined ? '' : t(`${c}.tipo`, { n: textoTipo(p.tipo) }),
    p.nivel === undefined
      ? ''
      : t(`${c}.nivel${p.nivel}`, { n: redondo(frenoDe(p.nivel).inversion * 100) }),
    p.reservas === undefined
      ? ''
      : t(`${c}.reservas`, {
          n: `${p.reservas > 0 ? '+' : ''}${dineroConSigno(p.reservas)}`,
        }),
    p.prestamo === undefined ? '' : t(`${c}.prestamo`, { n: dolares(p.prestamo) }),
    Math.abs(p.popularidad) < 0.05
      ? ''
      : t('juego.respuesta.protesta.popularidad', { puntos: conSigno(p.popularidad) }),
    Math.abs(p.confianza) < 0.05 ? '' : t(`${c}.confianza`, { n: conSigno(p.confianza) }),
    t(`${c}.riesgo`, { n: redondo(p.riesgo * 100) }),
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Una crisis de divisas propia: las reservas que quedan y entre qué se elige. */
function crisisPropia(hecho: Acontecimiento): Hijo[] {
  const { partida, enviar } = fuente!;
  const { paisId } = partida.jugador;
  const moneda = partida.monedas![paisId]!;
  const salidas = SALIDAS_CRISIS.map((salida) => {
    const previsto = preverDivisas(partida, paisId, salida);
    const nombre =
      salida === 'limitar' && previsto?.nivel === 2
        ? t('juego.moneda.aplicar.controles.2')
        : t(`juego.respuesta.opciones.${salida}`);
    const boton = el(
      'button',
      { type: 'button', 'data-opcion': salida, disabled: previsto === null },
      el('strong', {}, nombre),
      el(
        'span',
        {},
        previsto ? loQueTrae(previsto) : t(`juego.respuesta.divisas.imposible.${salida}`),
      ),
    );
    boton.addEventListener('click', () => {
      if (salida === 'devaluar') sonar('monedaBaja');
      enviar({ tipo: 'responder', hecho: hecho.id, respuesta: { opcion: salida } });
    });
    return el('li', {}, boton);
  });
  return [
    apartado(
      t('juego.respuesta.protesta.titulo'),
      nota(
        t('juego.respuesta.divisas.quedan', {
          reservas: dolares(moneda.reservas),
          meses: unDecimal.format(mesesDeReservas(partida, paisId)),
          cara: redondo((Math.exp(Math.max(0, desalineacion(moneda))) - 1) * 100),
        }),
      ),
      el('ul', { class: 'respuesta__opciones' }, ...salidas),
      nota(t('juego.respuesta.divisas.sinDecidir')),
    ),
  ];
}

/** Mandar dinero y efectivos a la emergencia de otro país. */
function emergenciaAjena(hecho: Acontecimiento): Hijo[] {
  const { partida, enviar } = fuente!;
  const propio = partida.paises[partida.jugador.paisId] as PaisConDatos;
  const emergencia = hecho.emergencia!;
  const queda = emergencia.necesidad * (1 - parteCubierta(emergencia));
  const tope = Math.min(queda, TOPE_DINERO * pibNominal(propio.economia));
  const { maximo } = efectivosDisponibles(propio);
  const previsto = fichasPrevistas();
  const motivo = preverAyuda(partida, partida.jugador.paisId, {
    pais: hecho.pais,
    hecho: hecho.id,
    dinero: 0,
    efectivos: 0,
  })?.motivo;
  const mandar = el(
    'button',
    { class: 'boton boton--principal', type: 'button', disabled: true },
    t('juego.respuesta.enviar.boton'),
  );
  const pasoEfectivos = Math.max(1, Math.round(maximo / 50 / 10) * 10);
  const pedido = () => ({
    pais: hecho.pais,
    hecho: hecho.id,
    dinero: (tope * dinero.valor) / pasosDinero,
    efectivos: efectivos.valor,
  });
  const pintar = (): void => {
    const que = preverAyuda(partida, partida.jugador.paisId, pedido());
    if (!que) return;
    const nada = que.total <= 0;
    mandar.disabled = nada;
    const popularidad = nada ? 0 : que.popularidad;
    const tesoreria = propio.tesoreria - que.total;
    previsto.poner([
      ['coste', dolares(que.total)],
      ...(emergencia.enPeligro > 0
        ? [
            [
              'salva',
              t('juego.respuesta.previsto.salvaMas', { n: enteros(que.salva) }),
              que.salva > 0 ? 'bien' : 'neutro',
            ] as Dato,
          ]
        : []),
      ['rehace', redondo(que.rehace * 100)],
      ['popularidad', conSigno(popularidad), tonoDe(popularidad)],
      ['interior', conSigno(que.interior), tonoDe(que.interior)],
      ['tesoreria', dineroConSigno(tesoreria), tonoDe(tesoreria)],
    ]);
  };
  const dinero = crearDeslizador({
    etiqueta: t('juego.respuesta.enviar.dinero'),
    min: 0,
    max: pasosDinero,
    valor: 0,
    formato: (paso) => dolares((tope * paso) / pasosDinero),
    alCambiar: pintar,
  });
  const efectivos = crearDeslizador({
    etiqueta: t('juego.respuesta.enviar.efectivos'),
    min: 0,
    max: Math.max(1, Math.floor(maximo / pasoEfectivos)) * pasoEfectivos,
    paso: pasoEfectivos,
    valor: 0,
    formato: enteros,
    alCambiar: pintar,
  });
  mandar.addEventListener('click', () => {
    mandar.disabled = true;
    enviar({ tipo: 'ayudar', ...pedido() });
  });
  pintar();
  const mia = emergencia.ayudas.find((a) => a.de === partida.jugador.paisId);
  const ayudas = listaAyudas(emergencia.ayudas);
  return [
    apartado(
      t('juego.respuesta.enviar.titulo', { pais: nombrePais(hecho.pais) }),
      nota(
        mia
          ? t('juego.respuesta.enviar.propia', { que: loQueManda(mia) })
          : t('juego.respuesta.enviar.ayuda'),
      ),
      motivo
        ? el('p', { class: 'respuesta__plazo' }, t(`juego.respuesta.enviar.motivos.${motivo}`))
        : null,
      dinero.elemento,
      efectivos.elemento,
      previsto.elemento,
      mandar,
    ),
    ayudas ? apartado(t('juego.respuesta.llega'), ayudas) : null,
  ];
}

/** Cómo ha acabado: lo que se ha salvado, lo que ha costado y quién ha ayudado. */
function balance(hecho: Acontecimiento): Hijo[] {
  const emergencia = hecho.emergencia!;
  if (hecho.tipo === 'crisisBancaria') return balanceDelBanco(hecho);
  if (hecho.tipo === 'desplomeBolsa') return balanceDelDesplome(hecho);
  if (ES_QUIEBRA.has(hecho.tipo)) return balanceDeLaQuiebra(hecho);
  // (Lo demás lo cuentan las líneas del suceso.)
  if (hecho.tipo === 'presionAcreedor') return balanceDeLaPresion(hecho);
  if (hecho.tipo === 'llegadaRefugiados') return balanceDeLaLlegada(hecho);
  if (hecho.tipo === 'crisisMoneda') {
    const { opcion, hundida } = emergencia;
    return [
      nota(
        opcion
          ? t('juego.respuesta.protesta.hecho', {
              opcion: t(`juego.respuesta.opciones.${opcion}`).toLowerCase(),
            })
          : t('juego.respuesta.divisas.vencida'),
      ),
      nota(t(`juego.respuesta.divisas.${hundida ? 'hundida' : 'resiste'}`)),
    ];
  }
  if (seElige(hecho)) {
    return emergencia.opcion
      ? [
          nota(
            t('juego.respuesta.protesta.hecho', {
              opcion: t(`juego.respuesta.opciones.${emergencia.opcion}`).toLowerCase(),
            }),
          ),
        ]
      : [];
  }
  const salvados = emergencia.salvados ?? 0;
  const deFuera = emergencia.ayudas.reduce((total, a) => total + a.dinero, 0);
  const datos: [string, string][] = [
    ...(emergencia.enPeligro > 0
      ? ([
          ['salvados', enteros(salvados)],
          ['perdidos', enteros(Math.max(0, emergencia.enPeligro - salvados))],
        ] as [string, string][])
      : []),
    ['puesto', dolares(emergencia.extra)],
    ['ayuda', dolares(deFuera)],
  ];
  return [
    apartado(
      t('juego.respuesta.cerrada.titulo'),
      el(
        'dl',
        { class: 'fichas' },
        ...datos.map(([id, valor]) =>
          el(
            'div',
            { class: 'fichas__dato' },
            el('dt', {}, t(`juego.respuesta.cerrada.${id}`)),
            el('dd', {}, el('strong', {}, valor)),
          ),
        ),
      ),
      listaAyudas(emergencia.ayudas),
    ),
  ];
}

/** «Ver en el mapa»: donde ha pasado, o el país si es una decisión. */
function verEnElMapa(hecho: Acontecimiento): HTMLElement | null {
  const { verEnElMapa: ir } = fuente!;
  if (!ir) return null;
  const boton = el(
    'button',
    { class: 'respuesta__mapa', type: 'button' },
    icono('mundo'),
    t('juego.noticias.verMapa'),
  );
  boton.addEventListener('click', () => {
    // (El viaje de una empresa cruza el mapa: la ventana lo taparía.)
    if (mudanzaDe(hecho)?.de) abierta?.ventana.cerrar(true);
    ir(hecho);
  });
  return boton;
}

/** El botón que lleva a la pantalla de lo que se cuenta. */
function verMas(hecho: Acontecimiento): HTMLElement | null {
  const mas = fuente!.verMas?.(hecho);
  if (!mas) return null;
  const boton = el('button', { class: 'boton respuesta__mas', type: 'button' }, mas.texto);
  boton.addEventListener('click', () => {
    abierta?.ventana.cerrar(true);
    mas.alPulsar();
  });
  return boton;
}
/** Dibuja el contagio en el mapa y cierra la ventana, que lo taparía. */
function verContagio(hecho: Acontecimiento): void {
  abierta?.ventana.cerrar(true);
  fuente!.verContagio!(hecho);
}

/** Dibuja en el mapa a dónde va la gente que huye, si la noticia sigue ahí (tarea f35-t4). */
function verLaHuida({ refugiados, fecha }: Acontecimiento): (() => void) | undefined {
  const { partida, verContagio: ver } = fuente!;
  const huida = partida.paises[refugiados?.de ?? '']?.historial?.find(
    (h) => h.tipo === 'huidaRefugiados' && h.fecha === fecha,
  );
  return ver && huida ? () => verContagio(huida) : undefined;
}

/** Las acciones de emergencia de los ministerios que se pueden ordenar ante algo propio (f33-t2). */
function accionesAnte(hecho: Acontecimiento): HTMLElement | null {
  const { partida, verAccion } = fuente!;
  const pais = partida.jugador.paisId;
  if (hecho.pais !== pais || !verAccion) return null;
  const estado = partida.paises[pais]!;
  const posibles = ACCIONES.filter(
    (accion) =>
      motivoDe(estado, accion, partida.fecha)?.id === hecho.id &&
      !['yaHecha', 'enMarcha'].includes(
        impedimentoAccion(partida, pais, { accion, tamano: 1, dura: duraciones(accion).normal }) ??
          '',
      ),
  );
  if (posibles.length === 0) return null;
  return apartado(
    t('juego.acciones.enEmergencia'),
    nota(t('juego.acciones.enEmergenciaNota')),
    el(
      'ul',
      { class: 'respuesta__acciones' },
      ...posibles.map((accion) => {
        const boton = el(
          'button',
          { type: 'button', 'data-accion': accion },
          icono(ICONO_ACCION[accion]),
          el('span', {}, nombreDeLaAccion(accion)),
          el('small', {}, nombreMinisterio(ACCION[accion].ministerio)),
        );
        boton.addEventListener('click', () => verAccion(accion));
        return el('li', {}, boton);
      }),
    ),
  );
}

/** La maqueta de la obra de la que se habla. */
function maquetaDelHecho({ tipo, infraestructuras: i }: Acontecimiento): HTMLElement[] {
  if (!i?.que || (tipo !== 'inauguracion' && tipo !== 'obraCorrupta')) return [];
  return [
    el(
      'div',
      { class: 'respuesta__maqueta' },
      maquetaObra(i.que, 0.6, tipo === 'inauguracion' ? 'terminada' : 'parada'),
    ),
  ];
}

/** El contenido de la ventana de un hecho. */
export function contenidoRespuesta(hecho: Acontecimiento): HTMLElement {
  const estado = fuente!.partida.paises[hecho.pais] as PaisConDatos;
  const accion = accionPosible(hecho);
  const protesta = seElige(hecho);
  return el(
    'div',
    { class: 'respuesta', 'data-hecho': hecho.id },
    // (Una huelga, con la calle ese día: tarea f38-t3.)
    hecho.tipo === 'huelga'
      ? escenaHuelga({
          pais: hecho.pais,
          alcance: hecho.huelga?.alcance ?? 'general',
          apoyo: hecho.huelga?.apoyo ?? 0.17 * hecho.intensidad,
        })
      : null,
    // (Lo que hacen los servicios secretos, de noche: tarea f60-t4.)
    escenaSecreta(hecho),
    // (Una obra que se inaugura, o con un caso de corrupción, con su maqueta: tarea f43-t3.)
    ...maquetaDelHecho(hecho),
    el(
      'div',
      { class: 'respuesta__cabecera' },
      // (Si es de un banco, con su emblema: en crisis, roto.)
      hecho.entidad === undefined
        ? null
        : emblemaBanco(hecho.pais, hecho.entidad, 48, hecho.tipo === 'crisisBancaria'),
      el('p', { class: 'respuesta__que' }, `${lineasDe(hecho).join(' ')}`),
    ),
    cifrasDe(hecho).length > 0 ? fichasDe(hecho) : null,
    accion ? plazo(hecho) : null,
    ...(accion === 'responder'
      ? hecho.tipo === 'crisisMoneda'
        ? crisisPropia(hecho)
        : hecho.tipo === 'crisisBancaria'
          ? crisisDelBanco(fuente!.partida, hecho, (opcion) =>
              fuente!.enviar({ tipo: 'responder', hecho: hecho.id, respuesta: { opcion } }),
            )
          : hecho.tipo === 'desplomeBolsa'
            ? desplomePropio(fuente!.partida, hecho, (opcion) =>
                fuente!.enviar({ tipo: 'responder', hecho: hecho.id, respuesta: { opcion } }),
              )
            : hecho.tipo === 'presionAcreedor'
              ? presionPropia(fuente!.partida, hecho, (opcion) =>
                  fuente!.enviar({ tipo: 'responder', hecho: hecho.id, respuesta: { opcion } }),
                )
              : hecho.tipo === 'llegadaRefugiados'
                ? llegadaPropia(
                    fuente!.partida,
                    hecho,
                    (opcion, cupo) =>
                      fuente!.enviar({
                        tipo: 'responder',
                        hecho: hecho.id,
                        respuesta: { opcion, ...(cupo === undefined ? {} : { cupo }) },
                      }),
                    verLaHuida(hecho),
                  )
                : ES_QUIEBRA.has(hecho.tipo)
                  ? quiebraPropia(fuente!.partida, hecho, (opcion) =>
                      fuente!.enviar({ tipo: 'responder', hecho: hecho.id, respuesta: { opcion } }),
                    )
                  : protesta
                    ? eleccionPropia(hecho, estado)
                    : emergenciaPropia(hecho, estado)
      : accion === 'ayudar'
        ? emergenciaAjena(hecho)
        : hecho.emergencia?.cerrada
          ? balance(hecho)
          : hecho.tipo === 'presionHecha'
            ? balanceDeLaPeticion(hecho)
            : hecho.tipo === 'crisisBancaria' && estaAbierta(hecho)
              ? crisisAjena(hecho)
              : []),
    accionesAnte(hecho),
    verMas(hecho),
    listaDeContagio(hecho, fuente!.verContagio && verContagio),
    aDondeHuyen(hecho, fuente!.verContagio && (() => verContagio(hecho))),
    verEnElMapa(hecho),
  );
}

/** Abre la ventana de un hecho (de cualquier país). */
export function abrirRespuesta(pais: string, id: string): Ventana | null {
  const hecho = fuente && hechoDe(fuente.partida, pais, id);
  if (!hecho) return null;
  abierta?.ventana.cerrar(true);
  // Con el despacho abierto, a su lado (o lo más a la derecha que quepa), para no tapar la lista. Si
  // no, siempre arriba: en cascada, la segunda bajaría hasta tapar la franja de noticias.
  const despacho = despachoAbierto()?.elemento.getBoundingClientRect();
  const pantalla = { ancho: window.innerWidth, alto: window.innerHeight };
  const posicion = despacho
    ? { x: Math.min(despacho.right + 12, pantalla.ancho - ANCHO - 12), y: despacho.top + 12 }
    : posicionEnCascada(0, pantalla, ANCHO);
  const ventana = abrirVentana({
    id: 'respuesta',
    titulo: titularDe(hecho),
    contenido: [contenidoRespuesta(hecho)],
    ancho: ANCHO,
    posicion,
    icono: iconoDelHecho(hecho),
    alCerrar: () => {
      if (abierta?.ventana === ventana) abierta = null;
    },
  });
  abierta = { ventana, pais, id };
  return ventana;
}

/** Pone al día la ventana si ha cambiado lo que enseña. */
export function refrescarRespuesta(hechos: readonly Pick<Acontecimiento, 'id'>[]): void {
  if (!abierta || !fuente || !hechos.some((h) => h.id === abierta!.id)) return;
  const hecho = hechoDe(fuente.partida, abierta.pais, abierta.id);
  if (hecho) abierta.ventana.cuerpo.replaceChildren(contenidoRespuesta(hecho));
}

/** Las emergencias propias por atender, para el lateral del despacho; null si no hay. */
export function panelEmergencias(): HTMLElement | null {
  if (!fuente) return null;
  const { partida } = fuente;
  const mias = (partida.paises[partida.jugador.paisId]?.historial ?? []).filter(estaAbierta);
  if (mias.length === 0) return null;
  return el(
    'section',
    { class: 'mando mando--emergencias' },
    el(
      'h3',
      { class: 'mando__titulo' },
      t('juego.respuesta.abiertas'),
      el('span', { class: 'mando__cuenta' }, mias.length),
    ),
    el(
      'ul',
      { class: 'respuesta__abiertas' },
      ...mias.map((hecho) => {
        const boton = el(
          'button',
          { type: 'button' },
          el('span', {}, titularDe(hecho)),
          el('small', {}, formatearFechaLarga(hecho.emergencia!.limite)),
        );
        boton.addEventListener('click', () => abrirRespuesta(hecho.pais, hecho.id));
        return el('li', {}, boton);
      }),
    ),
  );
}
