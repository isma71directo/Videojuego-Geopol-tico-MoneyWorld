/**
 * Piezas de las reuniones (tarea f34-t2): lo que cambia un acuerdo en números, los factores de la
 * probabilidad, lo que dice cada uno y los medidores. Las usan la ventana de la reunión y la agenda.
 */
import { dineroConSigno, dolares, enteros, porcentaje } from '../compartido/formato';
import { t } from '../i18n';
import type { PaisConDatos } from '../sim/acontecimientos';
import type { Dicho, Tema } from '../sim/conversacion';
import { pibNominal } from '../sim/economia';
import {
  ministerioDe,
  type EfectosDuraderos,
  type EfectosInmediatos,
  type FactorMesa,
  type PrevisionMesa,
} from '../sim/negociacion';
import type { Partida } from '../sim/partida';
import type { Personaje } from '../sim/personajes';
import type { Ministerio } from '../sim/presupuesto';
import { propio } from './consejo-vista';
import { el } from './dom';
import { cambioPorCiento, nivelDe, puntos } from './gobierno-piezas';
import { conSigno, nombrePais } from './hechos-vista';
import { nombreMinisterio } from './nombres-gobierno';
import { quienEs } from './personajes-piezas';

const c = 'juego.reuniones';
export type Tono = 'bien' | 'mal' | undefined;
/** Una línea con su valor: «Popularidad  +1,2 puntos». */
export type Linea = [texto: string, valor: string, tono: Tono];

export const lineas = (filas: readonly Linea[], clase = ''): HTMLElement =>
  el(
    'ul',
    { class: `reuniones__motivos ${clase}`.trim() },
    ...filas.map(([texto, valor, tono]) =>
      el('li', { 'data-tono': tono }, el('span', {}, texto), el('strong', {}, valor)),
    ),
  );

const segun = (bien: boolean): Tono => (bien ? 'bien' : 'mal');
/** (Con más cosas de estas, mejor.) */
const BUENOS = new Set(['inversion']);
const decimas = (n: number): number => Math.round(n * 100) / 100;

/** Lo que cambia de una vez. */
export function lineasDeUnaVez(
  partida: Partida,
  personaje: Personaje,
  e: EfectosInmediatos,
): Linea[] {
  const n = (clave: string, datos = {}): string => t(`${c}.efectos.${clave}`, datos);
  const estado = propio(partida) as PaisConDatos;
  return [
    e.popularidad && [n('popularidad'), puntos(decimas(e.popularidad)), segun(e.popularidad > 0)],
    e.precios && [n('precios'), cambioPorCiento(e.precios), segun(e.precios < 0)],
    e.paro && [n('paro'), puntos(decimas(100 * e.paro)), segun(e.paro < 0)],
    e.produccion && [n('produccion'), cambioPorCiento(e.produccion), segun(e.produccion > 0)],
    e.produccionOtro && [
      n('produccionOtro', { pais: nombrePais(personaje.pais) }),
      cambioPorCiento(e.produccionOtro),
      undefined,
    ],
    e.confianza && [n('confianza'), conSigno(e.confianza), segun(e.confianza > 0)],
    e.lealtad && [n('lealtad'), conSigno(e.lealtad), segun(e.lealtad > 0)],
    e.ingresos && [
      n('ingresos'),
      dineroConSigno(e.ingresos * pibNominal(estado.economia)),
      segun(e.ingresos > 0),
    ],
    e.gasto && [
      n('gasto', { ministerio: nombreMinisterio(ministerioDe(personaje)) }),
      cambioPorCiento(e.gasto),
      undefined,
    ],
  ].filter((x): x is Linea => Boolean(x));
}

/** Lo que cambia mientras dura. */
export function lineasMientras(e: EfectosDuraderos): Linea[] {
  return [
    ...Object.entries(e.sucesos ?? {}).map(([tipo, factor]): Linea => [
      t(`${c}.frecuencia`, { suceso: t(`juego.hechos.tipos.${tipo}.nombre`) }),
      cambioPorCiento(factor! - 1),
      segun(BUENOS.has(tipo) ? factor! >= 1 : factor! <= 1),
    ]),
    ...(e.votos
      ? [[t(`${c}.votos`), cambioPorCiento(e.votos), segun(e.votos > 0)] satisfies Linea]
      : []),
    ...(e.alMes
      ? [[t(`${c}.popularidadAlMes`), puntos(decimas(e.alMes)), segun(e.alMes > 0)] satisfies Linea]
      : []),
    ...(e.recortes
      ? [
          [
            t(`${c}.efectos.recortes`),
            cambioPorCiento(e.recortes - 1),
            segun(e.recortes < 1),
          ] satisfies Linea,
        ]
      : []),
    ...(e.irregulares
      ? [[t(`${c}.efectos.irregulares`), cambioPorCiento(-e.irregulares), 'bien'] satisfies Linea]
      : []),
    ...(e.trabajadores
      ? [[t(`${c}.efectos.trabajadores`), `+${enteros(e.trabajadores)}`, 'bien'] satisfies Linea]
      : []),
    ...(Object.entries(e.servicios ?? {}) as [Ministerio, number][]).map(([m, n]): Linea => [
      t(`${c}.efectos.servicio`, { ministerio: nombreMinisterio(m) }),
      puntos(decimas(n)),
      segun(n > 0),
    ]),
  ];
}

/** Todo lo que cambia si acepta una propuesta. */
export function lineasDelAcuerdo(
  partida: Partida,
  personaje: Personaje,
  p: PrevisionMesa,
  prestamo: boolean,
): Linea[] {
  return [
    ...(p.recibe > 0
      ? [
          [
            t(`${c}.efectos.${prestamo ? 'prestamo' : 'ayuda'}`),
            dolares(p.recibe),
            'bien',
          ] satisfies Linea,
        ]
      : []),
    ...lineasDeUnaVez(partida, personaje, p.deUnaVez),
    ...lineasMientras(p.mientras),
  ];
}

/** Lo que suma o quita cada cosa a la probabilidad de que acepte. */
export const lineasDeFactores = (p: PrevisionMesa, personaje: Personaje): Linea[] =>
  p.factores.map(({ factor, valor }) => [
    t(`${c}.factores.${nombreDelFactor(factor, personaje)}`),
    cambioPorCiento(valor),
    factor === 'base' ? undefined : segun(valor > 0),
  ]);
const nombreDelFactor = (factor: FactorMesa, { clase }: Personaje): string =>
  factor === 'situacion' && clase === 'lider' ? 'situacionLider' : factor;

/** La actitud, de −30 a 30, en una barra con el cero en medio. */
export function medidorDeActitud(actitud: number, maxima: number): HTMLElement {
  const barra = el('i', {});
  const parte = Math.min(50, (50 * Math.abs(actitud)) / maxima);
  barra.style.insetInlineStart = `${actitud < 0 ? 50 - parte : 50}%`;
  barra.style.inlineSize = `${parte}%`;
  return el(
    'span',
    {
      class: 'reuniones__opinion reunion__actitud',
      'data-nivel': actitud > 0 ? 'alto' : actitud < 0 ? 'bajo' : 'medio',
      title: t(`${c}.ventana.actitudNota`),
    },
    el('span', { class: 'gob__medidor' }, barra),
    el('strong', {}, conSigno(Math.round(actitud))),
  );
}

/** Lo que vale la palabra del Gobierno. */
export function medidorDePalabra(palabra: number): HTMLElement {
  const barra = el('i', {});
  barra.style.inlineSize = `${palabra}%`;
  return el(
    'span',
    {
      class: 'reuniones__opinion',
      'data-nivel': nivelDe(palabra),
      title: t(`${c}.ventana.palabraNota`),
    },
    el('span', { class: 'gob__medidor' }, barra),
    el('strong', {}, String(Math.round(palabra))),
  );
}

// ── Lo que se dice ──

const enumerar = new Intl.ListFormat('es', { type: 'conjunction' });

/** Lo que dice el personaje al sacar un tema. */
export const loQueDice = ({ asunto, estado }: Tema, { intereses, ministerio }: Personaje): string =>
  t(`${c}.temas.${asunto}.${estado}`, {
    servicios: enumerar.format((ministerio ? [ministerio] : intereses).map(nombreMinisterio)),
  });

const datoDe = (asunto: Tema['asunto'], n: number): string => {
  if (asunto === 'popularidad') return `${Math.round(n)} %`;
  if (asunto === 'servicios' || asunto === 'escandalos') return String(Math.round(n));
  return porcentaje(100 * n).replace('-', '−');
};

/** Lo que se le contesta con un tono. */
export function loQueSeContesta(tema: Tema, tono: Dicho['tono'], frase: number): string {
  if (tono !== 'datos') return t(`${c}.respuestas.${tono}.${frase % 3}`);
  const { asunto, antes, ahora } = tema;
  if (ahora === undefined) return t(`${c}.respuestas.datos.sinDatos`);
  const [eran, son] = [antes === undefined ? '' : datoDe(asunto, antes), datoDe(asunto, ahora)];
  return t(`${c}.respuestas.datos.${eran === son ? `igual.${asunto}` : asunto}`, {
    antes: eran,
    ahora: son,
  });
}

/** El aviso de quien pide una reunión: su nombre y lo que le preocupa. */
export const avisoDeSolicitud = ({
  personaje,
  tema,
}: {
  personaje: Personaje;
  tema: Tema;
}): { titulo: string; texto: string } => ({
  titulo: t(`${c}.agenda.titular`, { nombre: quienEs(personaje).nombre }),
  texto: loQueDice(tema, personaje),
});

/** Cómo le ha sentado. */
export const comoLeSienta = ({ tono, bien, frase }: Dicho): string =>
  t(`${c}.reacciones.${tono}.${bien ? 'bien' : 'mal'}.${frase % 2}`);
