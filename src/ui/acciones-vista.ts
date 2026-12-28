/**
 * La pestaña «Acciones» de cada ministerio (tarea f33-t2): a la izquierda, lo que se puede ordenar; a la
 * derecha, lo que se prepara, con su tamaño, su duración y su lugar, y lo que cuesta y lo que cambia en
 * números. Debajo, lo que está en marcha. Lo aplica el motor (src/sim/acciones.ts).
 */
import { icono, type NombreIcono } from '../av/iconos';
import type { Efecto } from '../av/sonido';
import { formatearFechaLarga } from '../compartido/fechas';
import { dineroConSigno, dolares, personas } from '../compartido/formato';
import { t } from '../i18n';
import type { PaisConDatos, TipoAcontecimiento } from '../sim/acontecimientos';
import {
  desgaste,
  dineroDisponible,
  duraciones,
  enDias,
  preverAccion,
  preverCambio,
  type OrdenAccion,
  type PedidoAccion,
  type PrevisionAccion,
} from '../sim/acciones';
import {
  ACCION,
  accionesDe,
  CLASES_ACCION,
  enMarcha,
  type Accion,
  type ClaseAccion,
  type EfectosAccion,
  type LugarAccion,
  type TipoAccion,
} from '../sim/acciones-datos';
import config from '../sim/config/acciones.json';
import { pibNominal } from '../sim/economia';
import { opinionDelMinistro } from '../sim/opinion-ministro';
import type { Partida } from '../sim/partida';
import { personaDe } from '../sim/personas';
import { totalIngresos, type Ministerio } from '../sim/presupuesto';
import { crearDeslizador } from './componentes/deslizador';
import { sonar } from './componentes/sonidos';
import { el, type Hijo } from './dom';
import {
  barraDeResultados,
  botonesDePartes,
  boton,
  cifra,
  cifras,
  nota,
  porCiento,
  RESULTADOS,
  retratoDe,
  titulo,
  type ConGabinete,
} from './gobierno-piezas';
import { nombreDeLaAccion, textoDeLaAccion, titularDe } from './hechos-vista';
import { ICONO_ACCION } from './iconos-acciones';
import { paraElMotor, type LugaresPais } from './lugares-accion';
import { mapaDelLugar } from './mapa-lugar';
import { nombreMinisterio } from './nombres-gobierno';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/gobierno.css';
import './estilos/acciones.css';

const c = 'juego.acciones';

const ICONO_CLASE: Record<ClaseAccion, NombreIcono> = {
  operacion: 'velocidadRapida',
  programa: 'programas',
  intervencion: 'ley',
  emergencia: 'campana',
};

/** Cómo suena ordenar una acción de cada clase (tarea f33-t4). */
const SONIDO_CLASE_ACCION: Record<ClaseAccion, Efecto> = {
  operacion: 'accionOperacion',
  programa: 'accionPrograma',
  intervencion: 'accionIntervencion',
  emergencia: 'accionEmergencia',
};

export interface OpcionesAcciones {
  partida: Partida;
  ministerio: Ministerio;
  /** Manda al motor lo que se decide. */
  decidir: (orden: OrdenAccion) => void;
  /** Las regiones y las ciudades del país (se piden la primera vez que hacen falta). */
  lugares: { readonly lugares: LugaresPais | null; pedir: () => Promise<LugaresPais> };
}

/** Lo que se está preparando en cada ministerio (se conserva al cambiar de pestaña y de mes). */
interface Borrador {
  accion: TipoAccion;
  clase: ClaseAccion | 'todas';
  /** Lo elegido en cada acción. */
  pedidos: Map<TipoAccion, { tamano: number; dura: number; lugar?: LugarAccion }>;
}
const borradores = new Map<Ministerio, Borrador>();
const borradorDe = (m: Ministerio): Borrador => {
  let suyo = borradores.get(m);
  if (!suyo) {
    suyo = { accion: accionesDe(m)[0]!, clase: 'todas', pedidos: new Map() };
    borradores.set(m, suyo);
  }
  return suyo;
};
/** Olvida lo que se estaba preparando (al empezar otra partida). */
export const olvidarAcciones = (): void => borradores.clear();
/** Deja una acción lista para verla al abrir su ministerio (desde el buscador). */
export function prepararAccion(accion: TipoAccion): void {
  const borrador = borradorDe(ACCION[accion].ministerio);
  borrador.accion = accion;
  borrador.clase = 'todas';
}

function pedidoDe(borrador: Borrador, accion: TipoAccion, lugares: LugaresPais | null) {
  let suyo = borrador.pedidos.get(accion);
  if (!suyo) {
    suyo = { tamano: 1, dura: duraciones(accion).normal };
    borrador.pedidos.set(accion, suyo);
  }
  // (Una acción en una ciudad: de entrada, en la mayor.)
  if (ACCION[accion].donde === 'ciudad' && ACCION[accion].clase !== 'emergencia' && !suyo.lugar) {
    const mayor = lugares?.ciudades[0];
    if (mayor) suyo.lugar = paraElMotor(mayor);
  }
  const { tamano, dura, lugar } = suyo;
  const pedido: PedidoAccion = { accion, tamano, dura, ...(lugar ? { lugar } : {}) };
  return { suyo, pedido };
}

// ── Lo que cambia, en palabras y en números ──

const numero = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1, signDisplay: 'always' });
const pequeno = new Intl.NumberFormat('es-ES', {
  maximumSignificantDigits: 1,
  signDisplay: 'always',
});
/** Con signo y los decimales justos: «+1,2», «−0,04». */
export const conDecimales = (n: number): string =>
  (Math.abs(n) >= 0.1 || Math.abs(n) < 0.001 ? numero : pequeno).format(n).replace('-', '−');

type Campo = Exclude<keyof EfectosAccion, 'otros'>;
const CAMPOS: readonly Campo[] = [
  'popularidad',
  'servicio',
  'produccion',
  'paro',
  'precios',
  'confianza',
  'ingresos',
];

/** Un efecto, con su unidad: la economía, en dinero; el paro, en empleos. */
export function textoDelEfecto(campo: Campo, n: number, estado: PaisConDatos): string {
  if (Math.abs(n) < 1e-9) return '—';
  if (campo === 'produccion' || campo === 'ingresos') {
    return (n > 0 ? '+' : '') + dineroConSigno(n * pibNominal(estado.economia));
  }
  if (campo === 'paro') {
    const empleos = Math.round((-n * estado.presupuesto.activos) / 100) * 100;
    return `${empleos > 0 ? '+' : '−'}${personas(Math.abs(empleos))}`;
  }
  return campo === 'precios' ? `${conDecimales(100 * n)} %` : conDecimales(n);
}
/** ¿Es bueno? (Que bajen los precios o el paro, sí.) */
const tono = (campo: Campo, n: number): 'bien' | 'mal' | undefined =>
  Math.abs(n) < 1e-9
    ? undefined
    : n > 0 === (campo !== 'precios' && campo !== 'paro')
      ? 'bien'
      : 'mal';

const nombreCampo = (campo: Campo): string => t(`${c}.efectos.${campo}`);

/** Una tabla con lo que pasa en cada caso; solo las columnas en las que cambia algo. */
function tabla(
  filas: readonly { id: string; nombre: string; efectos: EfectosAccion }[],
  estado: PaisConDatos,
): HTMLElement {
  const campos = CAMPOS.filter((campo) => filas.some(({ efectos }) => efectos[campo]));
  const otros = [
    ...new Set(filas.flatMap(({ efectos }) => Object.keys(efectos.otros ?? {}))),
  ] as Ministerio[];
  return el(
    'table',
    { class: 'acciones__tabla' },
    el(
      'thead',
      {},
      el(
        'tr',
        {},
        el('th', { scope: 'col' }, t(`${c}.siSale`)),
        ...campos.map((campo) => el('th', { scope: 'col' }, nombreCampo(campo))),
        ...otros.map((m) => el('th', { scope: 'col' }, nombreMinisterio(m))),
      ),
    ),
    el(
      'tbody',
      {},
      ...filas.map(({ id, nombre, efectos }) =>
        el(
          'tr',
          { 'data-resultado': id },
          el('th', { scope: 'row' }, nombre),
          ...campos.map((campo) => {
            const n = efectos[campo] ?? 0;
            return el('td', { 'data-tono': tono(campo, n) }, textoDelEfecto(campo, n, estado));
          }),
          ...otros.map((m) => {
            const n = efectos.otros?.[m] ?? 0;
            return el(
              'td',
              { 'data-tono': tono('servicio', n) },
              textoDelEfecto('servicio', n, estado),
            );
          }),
        ),
      ),
    ),
  );
}

/** Los sucesos que baja o sube: «Incendio −50 %». */
function loQueEvita(previene: PrevisionAccion['previene'], tipo: TipoAccion): HTMLElement | null {
  const suyos = (Object.entries(previene) as [TipoAcontecimiento, number][])
    .map(([suceso, factor]) => ({ suceso, cambia: Math.round(100 * (factor - 1)) }))
    .filter(({ cambia }) => cambia !== 0);
  if (suyos.length === 0) return null;
  return el(
    'div',
    { class: 'acciones__evita' },
    el('span', {}, t(`${c}.${enDias(tipo) ? 'cambiaUnAnio' : 'cambiaMientras'}`)),
    ...suyos.map(({ suceso, cambia }) => {
      const buena = suceso in BUENOS === cambia > 0;
      return el(
        'span',
        { class: 'acciones__suceso', 'data-tono': buena ? 'bien' : 'mal' },
        `${t(`juego.hechos.tipos.${suceso}.nombre`)} ${cambia > 0 ? '+' : '−'}${Math.abs(cambia)} %`,
      );
    }),
  );
}
/** Los sucesos que conviene que pasen. */
const BUENOS: Partial<Record<TipoAcontecimiento, true>> = {
  inversion: true,
  yacimiento: true,
  cosecha: true,
  turismo: true,
  deporte: true,
  avance: true,
};

/** Lo que opina el ministro, con su retrato. */
function opinion({ partida }: OpcionesAcciones, p: PrevisionAccion): HTMLElement | null {
  const pais = partida.jugador.paisId;
  const opina = opinionDelMinistro(partida, pais, p);
  const { gabinete } = partida.paises[pais] as ConGabinete;
  if (!opina) return null;
  const ministro = gabinete.ministros[ACCION[p.pedido.accion].ministerio];
  return el(
    'div',
    { class: 'acciones__opina', 'data-acuerdo': opina.acuerdo },
    retratoDe(pais, ministro),
    el(
      'p',
      {},
      el('strong', {}, personaDe(pais, ministro.semilla).nombre),
      el('em', {}, t(`${c}.opinion.${opina.acuerdo}`)),
      ' ',
      opina.motivos.map((m) => t(`${c}.opinion.motivos.${m}`)).join(' '),
    ),
  );
}

/** Los sucesos ante los que se puede ordenar una acción de emergencia. */
const sucesosDe = (tipo: TipoAccion): string =>
  [...(ACCION[tipo].cuando ?? [])]
    // (Un brote propio o una epidemia que llega: Fase 40.)
    .flatMap((suceso) => (suceso === 'epidemia' ? [suceso, 'epidemiaLlega' as const] : [suceso]))
    .map((suceso) => minuscula(t(`juego.hechos.tipos.${suceso}.nombre`)))
    .join(', ');
const minuscula = (texto: string): string => texto.charAt(0).toLowerCase() + texto.slice(1);

// ── La lista ──

const plazo = (tipo: TipoAccion, n: number): string => {
  if (n <= 0) return t(`${c}.sinFin`);
  const unidad = enDias(tipo) ? 'dias' : 'meses';
  return t(`${c}.${unidad}${n === 1 ? 'Uno' : ''}`, { n });
};
const loQueCuesta = (p: PrevisionAccion): string =>
  p.alAnio > 0 ? t(`${c}.alAnio`, { dinero: dolares(p.alAnio) }) : dolares(p.coste);

/** Una acción en la lista: lo que cuesta y cómo puede salir, de un vistazo. */
function fila(
  o: OpcionesAcciones,
  tipo: TipoAccion,
  borrador: Borrador,
  elegir: () => void,
): HTMLElement {
  const { partida, lugares } = o;
  const pais = partida.jugador.paisId;
  const p = preverAccion(partida, pais, pedidoDe(borrador, tipo, lugares.lugares).pedido)!;
  const d = ACCION[tipo];
  const suyas = (partida.paises[pais]!.acciones ?? []).filter((a) => a.tipo === tipo);
  const activa = suyas.some(enMarcha);
  const b = boton('', elegir, { 'data-foco': `accion-${tipo}` });
  b.className = 'acciones__fila';
  b.dataset.accion = tipo;
  b.dataset.clase = d.clase;
  b.setAttribute('aria-pressed', String(tipo === borrador.accion));
  if (p.impedimento === 'sinMotivo' || p.impedimento === 'yaHecha') b.dataset.apagada = '';
  const estado = activa
    ? el('span', { class: 'acciones__marca', 'data-marca': 'activa' }, t(`${c}.enMarcha`))
    : d.clase === 'emergencia' && p.motivo && p.impedimento !== 'yaHecha'
      ? el('span', { class: 'acciones__marca', 'data-marca': 'urgente' }, t(`${c}.disponible`))
      : null;
  let saldra: Hijo;
  if (p.impedimento === 'sinMotivo') saldra = t(`${c}.sinMotivo`);
  else if (p.sale) saldra = t(`${c}.saleBien`, { n: porCiento(p.sale.bien) });
  else saldra = t(`${c}.inmediata`);
  b.append(
    icono(ICONO_ACCION[tipo]),
    el('strong', {}, nombreDeLaAccion(tipo)),
    ...(estado ? [estado] : []),
    el('span', { class: 'acciones__resumen' }, `${loQueCuesta(p)} · `, saldra),
  );
  return b;
}

// ── Lo que se prepara ──

function preparar(
  o: OpcionesAcciones,
  borrador: Borrador,
  alMover: (moviendo: boolean) => void,
  repintar: () => void,
): HTMLElement {
  const { partida, lugares, decidir } = o;
  const pais = partida.jugador.paisId;
  const estado = partida.paises[pais] as PaisConDatos;
  const { accion } = borrador;
  const d = ACCION[accion];
  const { suyo } = pedidoDe(borrador, accion, lugares.lugares);
  const pedido = (): PedidoAccion => pedidoDe(borrador, accion, lugares.lugares).pedido;
  const ingresos = totalIngresos(estado.presupuesto);
  const detalle = el('div', { class: 'acciones__detalle', 'aria-live': 'polite' });
  const ordenar = boton(
    '',
    () => {
      sonar(SONIDO_CLASE_ACCION[d.clase]);
      decidir({ tipo: 'ordenar', pedido: pedido() });
    },
    { class: 'boton boton--principal acciones__ordenar', 'data-foco': 'accion-ordenar' },
  );

  const probar = (): void => {
    const p = preverAccion(partida, pais, pedido())!;
    const coste = p.coste + p.alAnio;
    const activa = p.impedimento === 'enMarcha';
    ordenar.textContent = t(`${c}.ordenar`, { dinero: loQueCuesta(p) });
    ordenar.disabled = p.impedimento !== null;
    const parte = coste / Math.max(1, ingresos);
    const filas =
      d.clase === 'intervencion'
        ? [
            { id: 'ordenar', nombre: t(`${c}.alOrdenar`), efectos: { ...p.efectos.bien } },
            { id: 'desgasta', nombre: t(`${c}.cadaAnio`), efectos: p.desgasta ?? {} },
            { id: 'retirar', nombre: t(`${c}.alRetirar`), efectos: p.alRetirar ?? {} },
          ]
        : RESULTADOS.map((r) => ({
            id: r,
            nombre: t(`${c}.resultados.${r}`),
            efectos: p.efectos[r],
          }));
    detalle.replaceChildren(
      ...[
        activa ? null : opinion(o, p),
        cifras(
          cifra(
            t(`${c}.${p.alAnio > 0 ? 'costeAlAnio' : 'coste'}`),
            `${dolares(coste)} · ${t(`${c}.deLosIngresos`, { n: porcentajePequeno(parte) })}`,
            'mal',
          ),
          p.seSabe && !enDias(accion)
            ? cifra(t(`${c}.seSabe`), formatearFechaLarga(p.seSabe))
            : null,
          p.acaba
            ? cifra(
                t(`${c}.${enDias(accion) ? 'resultado' : 'acaba'}`),
                formatearFechaLarga(p.acaba),
              )
            : null,
          p.porElDinero >= 0.1
            ? cifra(t(`${c}.porElDinero`), conDecimales(p.porElDinero), 'bien')
            : null,
          p.mitiga > 0 ? cifra(t(`${c}.mitiga`), porCiento(p.mitiga), 'bien') : null,
          p.para > 0
            ? cifra(t(`${c}.para`), textoDelEfecto('produccion', -p.para, estado), 'mal')
            : null,
        ),
        p.sale ? barraDeResultados(p.sale) : null,
        tabla(filas, estado),
        loQueEvita(p.previene, accion),
        activa ? null : notas(p, accion),
        p.motivo ? nota(t(`${c}.ante`, { suceso: titularDe(p.motivo) })) : null,
        p.impedimento
          ? el(
              'p',
              { class: 'acciones__impide' },
              t(`${c}.impide.${p.impedimento}`, { sucesos: sucesosDe(accion) }),
            )
          : null,
      ].filter((x): x is HTMLElement => x !== null),
    );
  };

  const { minimo, maximo, paso } = config.tamano;
  const tamano = crearDeslizador({
    etiqueta: t(`${c}.tamano`),
    min: minimo,
    max: maximo,
    paso,
    valor: suyo.tamano,
    formato: porCiento,
    alCambiar: (n) => {
      alMover(true);
      suyo.tamano = n;
      probar();
    },
    alSoltar: () => alMover(false),
  });
  const { minima, maxima } = duraciones(accion);
  const sinFin = !enDias(accion);
  // (En un programa o una intervención, el último punto es «hasta que se retire».)
  const tope = sinFin ? maxima + 1 : maxima;
  const dura = crearDeslizador({
    etiqueta: t(`${c}.dura`),
    min: minima,
    max: tope,
    paso: 1,
    valor: suyo.dura <= 0 ? tope : suyo.dura,
    formato: (n) => plazo(accion, sinFin && n >= tope ? 0 : n),
    alCambiar: (n) => {
      alMover(true);
      suyo.dura = sinFin && n >= tope ? 0 : n;
      probar();
    },
    alSoltar: () => alMover(false),
  });
  tamano.control.dataset.foco = 'accion-tamano';
  dura.control.dataset.foco = 'accion-dura';

  let sitio: HTMLElement | null = null;
  if (d.donde !== 'pais' && d.clase !== 'emergencia') {
    const donde = d.donde;
    const conMapa = (todos: LugaresPais): HTMLElement | null =>
      (donde === 'region' ? todos.regiones : todos.ciudades).length === 0
        ? null
        : mapaDelLugar({
            lugares: todos,
            donde,
            elegido: suyo.lugar,
            alElegir: (lugar) => {
              if (lugar) suyo.lugar = paraElMotor(lugar);
              else delete suyo.lugar;
              repintar();
            },
          });
    if (lugares.lugares) sitio = conMapa(lugares.lugares);
    else {
      const espera = nota(t(`${c}.lugar.cargando`));
      sitio = espera;
      lugares.pedir().then(
        () => espera.isConnected && repintar(),
        () => {
          espera.textContent = t(`${c}.lugar.falla`);
        },
      );
    }
  }
  probar();
  return el(
    'section',
    { class: 'acciones__preparar', 'data-accion': accion, 'data-clase': d.clase },
    el(
      'h4',
      {},
      icono(ICONO_ACCION[accion]),
      nombreDeLaAccion(accion),
      el('span', { class: 'acciones__clase' }, t(`${c}.clases.${d.clase}.uno`)),
    ),
    nota(textoDeLaAccion(accion)),
    el(
      'div',
      { class: 'acciones__mandos', 'data-mapa': sitio !== null },
      el('div', { class: 'acciones__deslizadores' }, tamano.elemento, dura.elemento),
      sitio,
    ),
    detalle,
    el('div', { class: 'acciones__pie' }, ordenar),
  );
}

const porcentajePequeno = (parte: number): string => {
  const n = 100 * parte;
  return n < 0.01
    ? '<0,01 %'
    : `${n.toLocaleString('es-ES', { maximumFractionDigits: n < 0.1 ? 2 : 1 })} %`;
};

/** Lo que conviene saber de lo que se prepara. */
function notas(p: PrevisionAccion, tipo: TipoAccion): HTMLElement | null {
  const { clase, da } = ACCION[tipo];
  const suyas = [
    clase === 'programa' && (da.produccion || da.paro) ? t(`${c}.notas.programa`) : '',
    clase === 'intervencion' ? t(`${c}.notas.intervencion`) : '',
    p.repite ? t(`${c}.notas.repite`) : '',
    p.gusta < 0.85 && (da.popularidad ?? 0) > 0
      ? t(`${c}.notas.costumbre`, { n: porCiento(1 - p.gusta) })
      : '',
  ].filter(Boolean);
  return suyas.length > 0 ? nota(suyas.join(' ')) : null;
}

// ── Lo que está en marcha ──

interface Barra {
  accion: Accion;
  barra: HTMLElement;
  queda: HTMLElement;
}
const barras = new Set<Barra>();
/** Pone al día, cada día, lo que falta de lo que está en marcha. */
export function avanzarAcciones(fecha: string): void {
  for (const b of barras) {
    if (b.barra.isConnected) pintarBarra(b, fecha);
    else barras.delete(b);
  }
}
const dias = (desde: string, hasta: string): number =>
  Math.round((Date.parse(hasta) - Date.parse(desde)) / 86_400_000);
function pintarBarra({ accion, barra, queda }: Barra, fecha: string): void {
  const hasta = accion.resuelve ?? accion.hasta;
  const total = hasta ? Math.max(1, dias(accion.fecha, hasta)) : 1;
  const hecho = hasta ? Math.min(1, Math.max(0, dias(accion.fecha, fecha) / total)) : 1;
  barra.style.inlineSize = `${Math.round(100 * hecho)}%`;
  const faltan = hasta ? Math.max(0, dias(fecha, hasta)) : 0;
  const cuanto =
    faltan > 60
      ? t(`${c}.meses`, { n: Math.round(faltan / 30.4) })
      : t(`${c}.dias${faltan === 1 ? 'Uno' : ''}`, { n: faltan });
  queda.textContent = !hasta
    ? t(`${c}.hastaRetirar`)
    : t(`${c}.${accion.resuelve ? 'resultadoEn' : 'acabaEn'}`, { cuanto });
}

function tarjeta(o: OpcionesAcciones, accion: Accion, ver: () => void): HTMLElement {
  const { partida, decidir } = o;
  const { fecha } = partida;
  const estado = partida.paises[partida.jugador.paisId] as PaisConDatos;
  const d = ACCION[accion.tipo];
  const barra = el('span', {});
  const queda = el('span', {});
  const suya = { accion, barra, queda };
  barras.add(suya);
  pintarBarra(suya, fecha);
  const botones: HTMLElement[] = [];
  if (d.clase === 'programa') {
    const { minimo, maximo, paso } = config.tamano;
    const cambiar = (hacia: 1 | -1): void => {
      const p = preverCambio(accion, accion.tamano + hacia * 2 * paso);
      const sube = p.alAnio - accion.alAnio;
      const impide =
        (hacia > 0 ? accion.tamano >= maximo : accion.tamano <= minimo) ||
        sube > dineroDisponible(estado);
      botones.push(
        boton(
          t(`${c}.${hacia > 0 ? 'ampliar' : 'reducir'}`),
          () => {
            sonar(hacia > 0 ? 'accionPrograma' : 'accionRetirada');
            decidir({ tipo: 'cambiar', id: accion.id, tamano: p.tamano });
          },
          {
            class: 'boton boton--pequeno',
            disabled: impide,
            'data-foco': `${accion.id}-${hacia}`,
            title: t(`${c}.cambiaria`, {
              dinero: dineroConSigno(sube),
              puntos: conDecimales(p.popularidad),
            }),
          },
        ),
      );
    };
    cambiar(1);
    cambiar(-1);
  }
  if (!enDias(accion.tipo)) {
    const { popularidad = 0 } = alRetirarHoy(accion);
    botones.push(
      boton(
        t(`${c}.${d.clase === 'programa' ? 'cancelar' : 'retirar'}`),
        () => {
          sonar('accionRetirada');
          decidir({ tipo: 'retirar', id: accion.id });
        },
        {
          class: 'boton boton--pequeno',
          'data-foco': `${accion.id}-retirar`,
          title: t(`${c}.costaria`, { puntos: conDecimales(popularidad) }),
        },
      ),
    );
  }
  const nombre = boton(nombreDeLaAccion(accion.tipo), ver, { class: 'acciones__ver' });
  const lleva = desgaste(accion, fecha);
  return el(
    'li',
    {
      class: 'acciones__tarjeta',
      'data-clase': d.clase,
      'data-resultado': accion.resultado,
    },
    el('h4', {}, icono(ICONO_ACCION[accion.tipo]), nombre),
    el('div', { class: 'acciones__avance', 'aria-hidden': 'true' }, barra),
    el(
      'p',
      { class: 'acciones__datos' },
      [
        accion.lugar?.nombre ?? '',
        accion.tamano === 1
          ? ''
          : t(`${c}.deTamano`, { n: Math.round(100 * accion.tamano) }).toLowerCase(),
        accion.resultado ? t(`${c}.va.${accion.resultado}`) : '',
        d.clase === 'intervencion' && lleva >= 0.5
          ? t(`${c}.lleva`, { n: Math.round(12 * lleva) })
          : '',
      ]
        .filter(Boolean)
        .map((x) => `${x} · `)
        .join(''),
      queda,
    ),
    el(
      'div',
      { class: 'acciones__abajo' },
      el(
        'span',
        {},
        accion.alAnio > 0 && accion.gastado > 0
          ? t(`${c}.gastadoAlAnio`, {
              dinero: dolares(accion.alAnio),
              total: dolares(accion.gastado),
            })
          : accion.alAnio > 0
            ? t(`${c}.alAnio`, { dinero: dolares(accion.alAnio) })
            : dolares(accion.gastado),
      ),
      ...botones,
    ),
  );
}

/** Lo que costaría dejar hoy una acción (puntos de popularidad). */
function alRetirarHoy(accion: Accion): EfectosAccion {
  const { da, clase } = ACCION[accion.tipo];
  const p = da.popularidad ?? 0;
  const parte = clase === 'intervencion' ? config.intervencion : config.programa;
  const { social, gusta } = accion.fuerza;
  return { popularidad: social * (p > 0 ? -parte.alQuitar * p * gusta : -parte.alivio * p) };
}

/** Las últimas que han terminado. */
function terminadas(acciones: readonly Accion[]): HTMLElement | null {
  const suyas = acciones
    .filter((a) => !enMarcha(a))
    .sort((a, b) => (a.termina! < b.termina! ? 1 : -1))
    .slice(0, 5);
  if (suyas.length === 0) return null;
  return el(
    'ul',
    { class: 'acciones__hechas' },
    ...suyas.map((a) =>
      el(
        'li',
        { 'data-resultado': a.retirada ? undefined : a.resultado },
        el('strong', {}, nombreDeLaAccion(a.tipo) + (a.lugar ? ` (${a.lugar.nombre})` : '')),
        el(
          'span',
          {},
          a.retirada
            ? t(`${c}.retirada`)
            : a.resultado
              ? t(`${c}.salio.${a.resultado}`)
              : t(`${c}.termino`),
        ),
        el('span', {}, formatearFechaLarga(a.termina!)),
        el('span', {}, dolares(a.gastado)),
      ),
    ),
  );
}

// ── La pestaña ──

/** Si lo que se prepara está debajo de su acción, la sube para que se vea entero. */
function ensenar(elemento: HTMLElement, accion: TipoAccion): void {
  const elegida = elemento.querySelector<HTMLElement>(`.acciones__fila[data-accion='${accion}']`);
  const panel = elemento.querySelector<HTMLElement>('.acciones__preparar');
  if (elegida && panel && panel.offsetTop > elegida.offsetTop + elegida.offsetHeight / 2) {
    elegida.scrollIntoView?.({ block: 'start' });
  }
}

export function vistaAcciones(o: OpcionesAcciones): VistaRefrescable {
  const { partida, ministerio } = o;
  const borrador = borradorDe(ministerio);
  let moviendo = false;
  const vista = crearVista('gob acciones', (elemento) => {
    // (Mientras se mueve un mando no se repinta: se perdería.)
    if (moviendo) return;
    const pais = partida.jugador.paisId;
    const estado = partida.paises[pais] as PaisConDatos;
    if (!estado.economia || !estado.presupuesto) {
      elemento.replaceChildren(nota(t(`${c}.sinDatos`)));
      return;
    }
    const suyas = (estado.acciones ?? []).filter((a) => ACCION[a.tipo].ministerio === ministerio);
    const activas = suyas.filter(enMarcha);
    const todas = accionesDe(ministerio);
    const visibles = CLASES_ACCION.filter(
      (clase) => borrador.clase === 'todas' || borrador.clase === clase,
    );
    if (borrador.clase !== 'todas' && ACCION[borrador.accion].clase !== borrador.clase) {
      borrador.accion = todas.find((a) => ACCION[a].clase === borrador.clase) ?? borrador.accion;
    }
    const ver = (accion: TipoAccion): void => {
      sonar('boton');
      borrador.accion = accion;
      if (borrador.clase !== 'todas') borrador.clase = ACCION[accion].clase;
      vista.actualizar();
      ensenar(elemento, accion);
    };
    const enProgramas = (estado.acciones ?? [])
      .filter(enMarcha)
      .reduce((total, a) => total + a.alAnio, 0);
    /** La lista y, detrás de la elegida, cómo se prepara (a su lado si hay sitio: acciones.css). */
    const cuerpo = (): HTMLElement => {
      const lista = visibles.flatMap((clase) => [
        el('h4', { class: 'acciones__grupo' }, t(`${c}.clases.${clase}.varios`)),
        ...todas
          .filter((a) => ACCION[a].clase === clase)
          .map((a) => fila(o, a, borrador, () => ver(a))),
      ]);
      const elegida = lista.findIndex((x) => x.dataset.accion === borrador.accion);
      const panel = preparar(
        o,
        borrador,
        (sigue) => {
          moviendo = sigue;
          if (!sigue) vista.actualizar();
        },
        () => vista.actualizar(),
      );
      lista.splice(elegida + 1, 0, panel);
      const caja = el('div', { class: 'acciones__cuerpo' }, ...lista);
      caja.style.setProperty('--filas', String(lista.length - 1));
      return caja;
    };
    elemento.replaceChildren(
      ...[
        el(
          'div',
          { class: 'acciones__arriba' },
          cifras(
            cifra(t(`${c}.disponibleHoy`), dolares(Math.max(0, dineroDisponible(estado)))),
            cifra(
              t(`${c}.enProgramas`),
              enProgramas > 0
                ? `${t(`${c}.alAnio`, { dinero: dolares(enProgramas) })} · ${t(
                    `${c}.deLosIngresos`,
                    {
                      n: porcentajePequeno(
                        enProgramas / Math.max(1, totalIngresos(estado.presupuesto)),
                      ),
                    },
                  )}`
                : t(`${c}.ninguna`),
            ),
          ),
          el(
            'div',
            { class: 'acciones__clases', role: 'group', 'aria-label': t(`${c}.filtro`) },
            ...(['todas', ...CLASES_ACCION] as const).map((clase) => {
              const b = boton(
                clase === 'todas' ? t(`${c}.todas`) : t(`${c}.clases.${clase}.varios`),
                () => {
                  sonar('boton');
                  borrador.clase = clase;
                  vista.actualizar();
                },
                { class: 'acciones__filtro', 'data-foco': `clase-${clase}` },
              );
              if (clase !== 'todas') b.prepend(icono(ICONO_CLASE[clase]));
              b.setAttribute('aria-pressed', String(borrador.clase === clase));
              return b;
            }),
          ),
        ),
        activas.length > 0 ? titulo(t(`${c}.enMarcha`), activas.length) : null,
        activas.length > 0
          ? el(
              'ul',
              { class: 'acciones__tarjetas' },
              ...activas.map((a) => tarjeta(o, a, () => ver(a.tipo))),
            )
          : null,
        cuerpo(),
        suyas.length > activas.length ? titulo(t(`${c}.ultimas`)) : null,
        terminadas(suyas),
      ].filter((x): x is HTMLElement => x !== null),
    );
  });
  return vista;
}

/** En Presidencia, la pestaña tiene dos partes: las acciones y la dirección del Gobierno (Fase 29). */
type PartePresidencia = 'acciones' | 'gobierno';
let partePresidencia: PartePresidencia = 'acciones';
export function accionesDePresidencia(
  acciones: () => HTMLElement,
  gobierno: () => HTMLElement,
): HTMLElement {
  const elemento = el('div', {});
  const pintar = (): void => {
    elemento.replaceChildren(
      botonesDePartes<PartePresidencia>(
        { acciones: 'velocidadRapida', gobierno: 'gobierno' },
        partePresidencia,
        { etiqueta: t(`${c}.partes.etiqueta`), de: (parte) => t(`${c}.partes.${parte}`) },
        (parte) => {
          sonar('pestana');
          partePresidencia = parte;
          pintar();
          elemento.querySelector<HTMLElement>(`[data-parte='${parte}']`)?.focus();
        },
      ),
      partePresidencia === 'acciones' ? acciones() : gobierno(),
    );
  };
  pintar();
  return elemento;
}
