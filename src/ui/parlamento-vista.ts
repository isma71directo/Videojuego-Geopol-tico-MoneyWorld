/**
 * El Parlamento en pantalla (tarea f24-t3): el hemiciclo, lo que pasaría si se votara hoy y por qué,
 * las últimas votaciones, y la ventana con el resultado de cada una.
 *
 * - `previsionVoto`: la barra de votos que sale al preparar impuestos, con la probabilidad de que
 *   salga; al pasar el ratón, qué la sube y qué la baja.
 * - `vistaParlamento`: Política › Parlamento.
 * - `mostrarVotacion`: el resultado de una votación.
 */
import { formatearFecha, formatearFechaLarga } from '../compartido/fechas';
import { dineroConSigno, enteros } from '../compartido/formato';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import medidas from '../sim/config/medidas.json';
import { fechaDeAplicacion } from '../sim/hacienda';
import { diaDeVotacion } from '../sim/medidas';
import { preverVotacion, type Camara, type PrevisionVoto, type Votacion } from '../sim/parlamento';
import type { Partida } from '../sim/partida';
import { describirCambio } from './cambios-presupuesto';
import { posicionEnCascada } from './componentes/geometria';
import { reducirMovimiento } from './componentes/animacion';
import { conInformacion } from './componentes/info';
import { sonar } from './componentes/sonidos';
import { abrirVentana, type Ventana } from './componentes/ventana';
import { el, type Hijo } from './dom';
import { conSigno, nombreDeLaLey, nombrePais, titularDe } from './hechos-vista';
import { botonReunirse } from './citar-vista';
import { describirFamilias } from './nombres-familias';
import { describirLaboral } from './nombres-laborales';
import { describirPensiones } from './nombres-pensiones';
import { describirEducacion } from './nombres-educacion';
import { describirSanidad } from './nombres-sanidad';
import { describirMigracion } from './nombres-migracion';
import './estilos/parlamento.css';

/** De qué lado está un diputado. */
export type Lado = 'favor' | 'duda' | 'contra';
type Reparto = Record<Lado, number>;
/** De izquierda a derecha, en el hemiciclo y en la barra. */
const LADOS: readonly Lado[] = ['favor', 'duda', 'contra'];

export const repartoDe = (v: PrevisionVoto | Votacion): Reparto => ({
  favor: v.aFavor,
  duda: 'dudan' in v ? v.dudan : v.abstenciones,
  contra: v.enContra,
});

/** Un escaño: dónde está (en un semicírculo de radio 1) y en qué ángulo. */
interface Escano {
  x: number;
  y: number;
  angulo: number;
}

/** Los escaños de un hemiciclo, de izquierda a derecha, y su radio. */
export function escanosDelHemiciclo(n: number): { escanos: Escano[]; radio: number } {
  const filas = Math.max(2, Math.round(0.51 * Math.sqrt(n)));
  const dentro = 0.42;
  const separacion = (1 - dentro) / (filas - 1);
  const radios = Array.from({ length: filas }, (_, i) => dentro + i * separacion);
  const total = radios.reduce((a, b) => a + b, 0);
  // Cada fila, tantos como le tocan por su largo; los que faltan por redondear, en las de fuera.
  const cuantos = radios.map((r) => Math.floor((n * r) / total));
  let faltan = n - cuantos.reduce((a, b) => a + b, 0);
  for (let i = filas - 1; faltan > 0; i = (i - 1 + filas) % filas, faltan--) cuantos[i]!++;
  const escanos = radios.flatMap((r, i) =>
    Array.from({ length: cuantos[i]! }, (_, j) => {
      const angulo = Math.PI * (1 - (cuantos[i]! === 1 ? 0.5 : j / (cuantos[i]! - 1)));
      return { x: r * Math.cos(angulo), y: r * Math.sin(angulo), angulo };
    }),
  );
  escanos.sort((a, b) => b.angulo - a.angulo);
  return { escanos, radio: Math.min(0.07, separacion * 0.4) };
}

const SVG = 'http://www.w3.org/2000/svg';
const ANCHO_SVG = 400;

const textoReparto = (reparto: Reparto, final: boolean): string =>
  t(final ? 'juego.parlamento.resultado' : 'juego.parlamento.reparto', {
    favor: enteros(reparto.favor),
    contra: enteros(reparto.contra),
    duda: enteros(reparto.duda),
  });

/** El hemiciclo: los que votan a favor a la izquierda, los que dudan en medio y los demás, a la derecha. */
export function hemiciclo(reparto: Reparto, final = false): SVGSVGElement {
  const total = LADOS.reduce((suma, lado) => suma + reparto[lado], 0);
  const { escanos, radio } = escanosDelHemiciclo(total);
  const escala = ANCHO_SVG / 2 / (1 + radio);
  const alto = Math.ceil(ANCHO_SVG / 2 + radio * escala);
  const dibujo = document.createElementNS(SVG, 'svg');
  dibujo.setAttribute('viewBox', `0 0 ${ANCHO_SVG} ${alto}`);
  dibujo.setAttribute('class', 'hemiciclo');
  dibujo.setAttribute('role', 'img');
  dibujo.setAttribute('aria-label', textoReparto(reparto, final));
  let i = 0;
  for (const lado of LADOS) {
    for (let j = 0; j < reparto[lado]; j++, i++) {
      const { x, y } = escanos[i]!;
      const asiento = document.createElementNS(SVG, 'circle');
      asiento.setAttribute('cx', (ANCHO_SVG / 2 + x * escala).toFixed(1));
      asiento.setAttribute('cy', (ANCHO_SVG / 2 - y * escala).toFixed(1));
      asiento.setAttribute('r', (radio * escala).toFixed(1));
      asiento.setAttribute('data-lado', lado);
      dibujo.append(asiento);
    }
  }
  return dibujo;
}

/** La leyenda, con sus números: «188 a favor · 22 dudan · 140 en contra». */
function leyenda(reparto: Reparto, final: boolean): HTMLElement {
  return el(
    'ul',
    { class: 'votos__leyenda' },
    ...LADOS.map((lado) =>
      el(
        'li',
        { 'data-lado': lado },
        el('strong', {}, enteros(reparto[lado])),
        ' ',
        t(`juego.parlamento.lados.${lado === 'duda' && final ? 'abstencion' : lado}`),
      ),
    ),
  );
}

/** Una barra con los tres grupos y la marca de la mitad. */
function barra(reparto: Reparto): HTMLElement {
  return el(
    'div',
    { class: 'votos__barra', role: 'img', 'aria-label': textoReparto(reparto, false) },
    ...LADOS.filter((lado) => reparto[lado] > 0).map((lado) => {
      const parte = el('span', { 'data-lado': lado });
      parte.style.flexGrow = String(reparto[lado]);
      return parte;
    }),
  );
}

const porCiento = (n: number): string => `${Math.round(n * 100)} %`;

/** Por qué votarían así: lo que suma y lo que resta cada cosa, en diputados. */
export function factoresDelVoto(prevision: PrevisionVoto, escanos: number): HTMLElement {
  return el(
    'dl',
    { class: 'votos__factores' },
    ...prevision.factores.map(({ factor, valor }) => {
      const votos = Math.round(valor * escanos);
      return el(
        'div',
        {
          'data-signo': factor === 'base' || votos === 0 ? 'igual' : votos > 0 ? 'mas' : 'menos',
        },
        el('dt', {}, t(`juego.parlamento.factores.${factor}`)),
        el('dd', {}, factor === 'base' ? enteros(votos) : conSigno(votos)),
      );
    }),
  );
}

const puntos = (n: number): string => t('juego.hechos.puntos', { puntos: conSigno(n) });

/** Lo que pasaría al llevar unos cambios al Parlamento, para el pie de la ventana de impuestos. */
export function previsionVoto(prevision: PrevisionVoto, camara: Camara): HTMLElement {
  if (!camara.vota) {
    return el(
      'div',
      { class: 'votos votos--decreto' },
      el(
        'p',
        { class: 'votos__si-no' },
        t('juego.parlamento.porDecreto', { puntos: puntos(prevision.siSale) }),
      ),
    );
  }
  const reparto = repartoDe(prevision);
  const elemento = el(
    'div',
    { class: 'votos', tabindex: 0 },
    el(
      'p',
      { class: 'votos__titulo' },
      el('span', {}, textoReparto(reparto, false)),
      el(
        'strong',
        {
          'data-signo':
            prevision.probabilidad >= 0.6
              ? 'mas'
              : prevision.probabilidad <= 0.4
                ? 'menos'
                : 'igual',
        },
        t('juego.parlamento.probabilidad', { n: porCiento(prevision.probabilidad) }),
      ),
    ),
    barra(reparto),
    el(
      'p',
      { class: 'votos__si-no' },
      t('juego.parlamento.siSale', {
        si: puntos(prevision.siSale),
        no: puntos(prevision.siSePierde),
      }),
    ),
  );
  conInformacion(elemento, () => [
    el('strong', {}, t('juego.parlamento.porQue')),
    factoresDelVoto(prevision, camara.escanos),
  ]);
  return elemento;
}

/** Cuándo se votaría lo que se registre hoy (tarea f34-a2). */
export const cuandoSeVota = (hoy: string): HTMLElement =>
  el(
    'p',
    { class: 'votos__cuando' },
    t('juego.parlamento.seVota', {
      fecha: formatearFechaLarga(diaDeVotacion(hoy, medidas.vias.impuestos.dias)),
    }),
  );

/** El título de una votación: «Se aprueba por 188 a 140». */
export function resultadoDe(v: Votacion): string {
  if (v.decreto) return t('juego.parlamento.decreto');
  return t(v.aprobada ? 'juego.parlamento.aprobada' : 'juego.parlamento.rechazada', {
    favor: enteros(v.aFavor),
    contra: enteros(v.enContra),
  });
}

/** El contenido de la ventana de una votación. */
export function contenidoVotacion(
  hecho: Acontecimiento,
  nivel?: Parameters<typeof fechaDeAplicacion>[2],
): Hijo[] {
  const v = hecho.votacion!;
  const reparto = repartoDe(v);
  return [
    el(
      'p',
      { class: 'votacion__resultado', 'data-aprobada': String(v.aprobada), role: 'status' },
      resultadoDe(v),
    ),
    ...(v.decreto ? [] : [hemiciclo(reparto, true), leyenda(reparto, true)]),
    v.ley
      ? el(
          'ul',
          { class: 'votacion__cambios' },
          ...[
            nombreDeLaLey(v.ley),
            ...(hecho.migracion ? describirMigracion(hecho.migracion) : []),
            ...(hecho.familias ? describirFamilias(hecho.familias) : []),
            ...(hecho.laboral ? describirLaboral(hecho.laboral) : []),
            ...(hecho.pensiones ? describirPensiones(hecho.pensiones) : []),
            ...(hecho.sanidad ? describirSanidad(hecho.sanidad) : []),
            ...(hecho.educacion ? describirEducacion(hecho.educacion) : []),
          ].map((linea) => el('li', {}, el('span', {}, linea))),
        )
      : null,
    v.cambios.length > 0
      ? el(
          'ul',
          { class: 'votacion__cambios' },
          ...v.cambios.map((cambio) =>
            el(
              'li',
              {},
              el('span', {}, describirCambio(cambio)),
              v.aprobada && nivel
                ? el(
                    'small',
                    {},
                    t('juego.cambios.desde', {
                      fecha: formatearFechaLarga(fechaDeAplicacion(cambio, hecho.fecha, nivel)),
                    }),
                  )
                : null,
            ),
          ),
        )
      : null,
    el(
      'p',
      { class: 'votacion__balance' },
      v.ley
        ? t('juego.parlamento.balanceLey', { puntos: puntos(hecho.popularidad) })
        : t(v.aprobada ? 'juego.parlamento.balanceSi' : 'juego.parlamento.balanceNo', {
            dinero: dineroConSigno(v.dinero),
            puntos: puntos(hecho.popularidad),
          }),
    ),
  ];
}

const tituloDe = (v?: Votacion): string =>
  !v?.decreto ? 'votacion' : v.ley ? 'decretoLey' : 'decreto';

const ANCHO_VOTACION = 440;
/** Cuánto dura el recuento, en milisegundos. */
const RECUENTO_MS = 1600;
/** Cada cuánto suena un voto (en partes del recuento). */
const TOQUES = 10;

/**
 * El recuento (tarea f24-t4): los escaños se encienden desde los dos lados mientras suben los
 * contadores, y al final se dice el resultado. Donde no se anima, sale todo a la vez.
 */
export function recontar(raiz: HTMLElement, v: Votacion): { fin: Promise<void>; acabar(): void } {
  let resolver: () => void = () => undefined;
  const fin = new Promise<void>((resolve) => (resolver = resolve));
  let acabado = false;
  const reserva: { id?: ReturnType<typeof setTimeout> } = {};
  const asientos = (lado: Lado): Element[] => [
    ...raiz.querySelectorAll(`.hemiciclo [data-lado="${lado}"]`),
  ];
  // (Los votos en contra, desde la derecha.)
  const porLado = { favor: asientos('favor'), duda: asientos('duda'), contra: asientos('contra') };
  porLado.contra.reverse();
  const reparto = repartoDe(v);
  const cifras = Object.fromEntries(
    LADOS.map((lado) => [lado, raiz.querySelector(`.votos__leyenda [data-lado="${lado}"] strong`)]),
  ) as Record<Lado, Element | null>;
  const poner = (parte: number): void => {
    for (const lado of LADOS) {
      const n = Math.round(reparto[lado] * parte);
      for (const asiento of porLado[lado].slice(0, n)) asiento.setAttribute('data-visto', '');
      const cifra = cifras[lado];
      if (cifra) cifra.textContent = enteros(n);
    }
  };
  const acabar = (): void => {
    if (acabado) return;
    acabado = true;
    clearTimeout(reserva.id);
    poner(1);
    delete raiz.dataset.contando;
    const resultado = raiz.querySelector('.votacion__resultado');
    if (resultado) resultado.textContent = resultadoDe(v);
    if (!v.decreto) sonar(v.aprobada ? 'votacionGanada' : 'votacionPerdida');
    resolver();
  };
  const seAnima = !v.decreto && typeof raiz.animate === 'function' && !reducirMovimiento();
  if (!seAnima) {
    acabar();
    return { fin, acabar };
  }
  raiz.dataset.contando = '';
  raiz.querySelector('.votacion__resultado')!.textContent = t('juego.parlamento.votando');
  poner(0);
  sonar('votacionEmpieza');
  // (Con la pestaña del navegador escondida no hay fotogramas: acaba igual.)
  reserva.id = setTimeout(acabar, RECUENTO_MS + 600);
  const inicio = performance.now();
  let toques = 1;
  const paso = (ahora: number): void => {
    if (acabado) return;
    const parte = Math.min(1, Math.max(0, (ahora - inicio) / RECUENTO_MS));
    if (parte >= 1) {
      acabar();
      return;
    }
    poner(parte);
    if (parte * TOQUES >= toques) {
      toques++;
      sonar('votoCuenta');
    }
    requestAnimationFrame(paso);
  };
  requestAnimationFrame(paso);
  return { fin, acabar };
}

/**
 * Abre el resultado de una votación, en el centro. Con `contar`, se ve el recuento; `fin` se cumple
 * cuando se sabe el resultado (o si se cierra antes).
 */
export function mostrarVotacion(
  hecho: Acontecimiento,
  nivel?: Parameters<typeof fechaDeAplicacion>[2],
  { contar = false } = {},
): { ventana: Ventana; fin: Promise<void> } {
  const pantalla = { ancho: window.innerWidth, alto: window.innerHeight };
  const contenido = el('div', { class: 'votacion' }, ...contenidoVotacion(hecho, nivel));
  let recuento: ReturnType<typeof recontar> | null = null;
  const ventana = abrirVentana({
    id: 'votacion',
    titulo: t(`juego.parlamento.${tituloDe(hecho.votacion)}Titulo`, {
      pais: nombrePais(hecho.pais),
    }),
    icono: hecho.banco
      ? 'banco'
      : (hecho.migracion ?? hecho.familias)
        ? 'poblacion'
        : (hecho.laboral ?? hecho.pensiones)
          ? 'trabajo'
          : hecho.sanidad
            ? 'sanidad'
            : hecho.educacion
              ? 'educacion'
              : (hecho.industria ?? hecho.empresa)
                ? 'industria'
                : hecho.votacion?.decreto
                  ? 'impuestos'
                  : 'parlamento',
    ancho: ANCHO_VOTACION,
    posicion: {
      x: Math.max(12, (pantalla.ancho - ANCHO_VOTACION) / 2),
      y: posicionEnCascada(0, pantalla, ANCHO_VOTACION).y,
    },
    contenido: [contenido],
    alCerrar: () => recuento?.acabar(),
  });
  ventana.cuerpo.replaceChildren(contenido);
  if (contar) recuento = recontar(contenido, hecho.votacion!);
  return { ventana, fin: recuento?.fin ?? Promise.resolve() };
}

// ── Política › Parlamento ──

export interface OpcionesParlamento {
  partida: Partida;
  /** Abre una votación de las últimas. */
  abrir: (hecho: Acontecimiento) => void;
  /** Abre Gobierno › Impuestos, para preparar unos cambios. */
  proponer: () => void;
  /** Las leyes que esperan su votación (tarea f34-a2). */
  tramites?: () => { cuantos: number; lista: HTMLElement } | null;
}

const vistas = new Set<{ elemento: HTMLElement; pintar: () => void }>();

/** Pone al día el Parlamento si está a la vista. */
export function refrescarParlamento(): void {
  for (const vista of vistas) {
    if (vista.elemento.isConnected) vista.pintar();
    else vistas.delete(vista);
  }
}

/** Cuántas votaciones se enseñan. */
const EN_LA_LISTA = 12;

export function vistaParlamento({
  partida,
  abrir,
  proponer,
  tramites,
}: OpcionesParlamento): HTMLElement {
  const elemento = el('section', {
    class: 'parlamento',
    'aria-label': t('juego.parlamento.titulo'),
  });
  const pintar = (): void => {
    const estado = partida.paises[partida.jugador.paisId];
    const camara = estado?.camara;
    const prevision = estado && preverVotacion(estado, []);
    if (!estado || !camara || !prevision) {
      elemento.replaceChildren(
        el('p', { class: 'economia__vacio' }, t('juego.presupuesto.sinDatos')),
      );
      return;
    }
    const boton = el(
      'button',
      { type: 'button', class: 'boton boton--principal' },
      t('juego.parlamento.proponer'),
    );
    boton.addEventListener('click', proponer);
    const votaciones = (estado.historial ?? [])
      .filter((hecho) => hecho.votacion)
      .slice(-EN_LA_LISTA)
      .reverse();
    const enTramite = tramites?.();
    elemento.replaceChildren(
      ...(enTramite
        ? [
            el(
              'h3',
              { class: 'panel-pais__apartado' },
              t('juego.parlamento.enTramite', { n: enTramite.cuantos }),
            ),
            enTramite.lista,
            el('h3', { class: 'panel-pais__apartado' }, t('juego.parlamento.posicion')),
          ]
        : []),
      ...(camara.vota
        ? [
            el(
              'p',
              { class: 'parlamento__entrada' },
              t('juego.parlamento.hoy', { n: enteros(camara.escanos) }),
            ),
            hemiciclo(repartoDe(prevision)),
            leyenda(repartoDe(prevision), false),
            el('h3', { class: 'panel-pais__apartado' }, t('juego.parlamento.porQue')),
            factoresDelVoto(prevision, camara.escanos),
            el('p', { class: 'presupuesto-ministerio__nota' }, t('juego.parlamento.nota')),
            // (Hablar con la oposición puede dar votos: Fase 34.)
            conLaOposicion(),
          ]
        : [el('p', { class: 'parlamento__entrada' }, t('juego.parlamento.sinVoto'))]),
      boton,
      el(
        'h3',
        { class: 'panel-pais__apartado' },
        t(`juego.parlamento.${camara.vota ? 'ultimas' : 'ultimosDecretos'}`),
      ),
      votaciones.length === 0
        ? el(
            'p',
            { class: 'presupuesto-ministerio__nota' },
            t(`juego.parlamento.${camara.vota ? 'ninguna' : 'ningunDecreto'}`),
          )
        : el('ul', { class: 'parlamento__ultimas' }, ...votaciones.map((h) => fila(h, abrir))),
    );
  };
  pintar();
  vistas.add({ elemento, pintar });
  return elemento;
}

/** Lo que se puede hacer para tener más votos. */
function conLaOposicion(): HTMLElement {
  return el(
    'p',
    { class: 'parlamento__oposicion' },
    el('span', {}, t('juego.parlamento.oposicion')),
    botonReunirse('oposicion'),
  );
}

/** Una votación en la lista. */
function fila(hecho: Acontecimiento, abrir: (hecho: Acontecimiento) => void): HTMLElement {
  const v = hecho.votacion!;
  const [primero, ...demas] = v.cambios;
  const boton = el(
    'button',
    { type: 'button', 'data-aprobada': String(v.aprobada) },
    el('time', { datetime: hecho.fecha }, formatearFecha(hecho.fecha)),
    el(
      'span',
      { class: 'parlamento__que' },
      primero ? describirCambio(primero) : v.ley ? nombreDeLaLey(v.ley) : titularDe(hecho),
      demas.length > 0 ? ` ${t('juego.parlamento.yMas', { n: demas.length })}` : '',
    ),
    el('strong', {}, resultadoDe(v)),
  );
  boton.addEventListener('click', () => abrir(hecho));
  return el('li', {}, boton);
}
