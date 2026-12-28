/**
 * Gobierno › Reuniones › Personajes (tarea f34-t1): con quién se puede hablar, cómo es cada uno, lo que
 * piensa del Gobierno (con sus motivos, en puntos) y lo que hace por su cuenta.
 */
import { icono, type NombreIcono } from '../av/iconos';
import { formatearFecha } from '../compartido/fechas';
import { t } from '../i18n';
import type { Partida } from '../sim/partida';
import {
  CARACTER,
  DEL_PAIS,
  idDelLider,
  influenciaDe,
  lideresCercanos,
  ministrosConQuienHablar,
  motivosDeOpinion,
  opinionDe,
  personajeDe,
  puntosDelRecuerdo,
  type DelPais,
  type IdPersonaje,
  type Personaje,
} from '../sim/personajes';
import { sonar } from './componentes/sonidos';
import { propio } from './consejo-vista';
import { el, type Hijo } from './dom';
import { botonesDePartes, cambioPorCiento, nivelDe, nota, puntos } from './gobierno-piezas';
import { conSigno, nombrePais } from './hechos-vista';
import { nombreMinisterio } from './nombres-gobierno';
import { ICONO_CLASE, nombreCaracter, quienEs, retratoDelPersonaje } from './personajes-piezas';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/reuniones.css';

const c = 'juego.reuniones';

const PARTES = {
  pais: 'poblacion',
  gobierno: 'ministros',
  mundo: 'mundo',
} as const satisfies Record<string, NombreIcono>;
export type Parte = keyof typeof PARTES;

let parte: Parte = 'pais';
/** El último que se ha mirado en cada parte, y los países que se han buscado. */
const mirado = new Map<Parte, IdPersonaje>();
let buscados: string[] = [];

/** Olvida lo que se miraba (al empezar otra partida). */
export function olvidarPersonajes(): void {
  parte = 'pais';
  mirado.clear();
  buscados = [];
}

const parteDe = (id: IdPersonaje): Parte =>
  id.startsWith('ministro-') ? 'gobierno' : id.startsWith('lider-') ? 'mundo' : 'pais';

/** Quien se verá al abrir la pestaña. */
export function mirarPersonaje(id: IdPersonaje): void {
  parte = parteDe(id);
  mirado.set(parte, id);
  if (parte === 'mundo') {
    const pais = id.slice('lider-'.length);
    buscados = [pais, ...buscados.filter((otro) => otro !== pais)].slice(0, 4);
  }
}

/** Un medidor con lo que piensa, de 0 a 100. */
export function medidorDeOpinion(opinion: number): HTMLElement {
  const barra = el('i', {});
  barra.style.inlineSize = `${opinion}%`;
  return el(
    'span',
    {
      class: 'reuniones__opinion',
      'data-nivel': nivelDe(opinion),
      title: t(`${c}.opinionNota`),
    },
    el('span', { class: 'gob__medidor' }, barra),
    el('strong', {}, String(Math.round(opinion))),
  );
}

export const nivelDeOpinion = (opinion: number): string =>
  t(`${c}.niveles.${Math.min(4, Math.floor(opinion / 20))}`);

function ficha(
  partida: Partida,
  personaje: Personaje,
  elegido: boolean,
  alElegir: () => void,
): HTMLElement {
  const quien = quienEs(personaje);
  const opinion = opinionDe(partida, personaje);
  const b = el(
    'button',
    {
      type: 'button',
      class: 'reuniones__ficha',
      'aria-pressed': String(elegido),
      'data-foco': `personaje-${personaje.id}`,
      'data-personaje': personaje.id,
    },
    retratoDelPersonaje(personaje),
    el(
      'span',
      { class: 'reuniones__nombre' },
      el('strong', {}, quien.nombre),
      el('span', {}, personaje.clase === 'lider' ? nombrePais(personaje.pais) : quien.cargo),
      medidorDeOpinion(opinion),
    ),
  );
  b.addEventListener('click', alElegir);
  return el('li', {}, b);
}

/** Los motivos de su opinión, con lo que suma o quita cada uno. */
function motivos(partida: Partida, personaje: Personaje): HTMLElement {
  const lista = motivosDeOpinion(partida, personaje);
  const recuerdos = (propio(partida)?.reuniones?.recuerdos[personaje.id] ?? [])
    .map((r) => ({ ...r, quedan: puntosDelRecuerdo(r, partida.fecha) }))
    .filter(({ quedan }) => Math.abs(quedan) >= 0.5);
  return el(
    'ul',
    { class: 'reuniones__motivos' },
    ...lista
      .filter(({ motivo }) => motivo !== 'recuerdos')
      .map(({ motivo, puntos: n }) =>
        el(
          'li',
          {
            'data-tono':
              motivo === 'base' || motivo === 'lealtad' ? undefined : n > 0 ? 'bien' : 'mal',
          },
          el('span', {}, t(`${c}.motivos.${motivo}`)),
          el(
            'strong',
            {},
            motivo === 'base' || motivo === 'lealtad' ? String(Math.round(n)) : conSigno(n),
          ),
        ),
      ),
    ...recuerdos.map(({ tipo, fecha, quedan }) =>
      el(
        'li',
        { 'data-tono': quedan > 0 ? 'bien' : 'mal' },
        el('span', {}, t(`${c}.recuerdos.${tipo}`), ' ', el('small', {}, formatearFecha(fecha))),
        el('strong', {}, conSigno(Math.round(quedan * 10) / 10)),
      ),
    ),
  );
}

/** Lo que hace por su cuenta según lo que piensa. */
function porSuCuenta(partida: Partida, personaje: Personaje): Hijo[] {
  const { clase } = personaje;
  if (!(DEL_PAIS as readonly string[]).includes(clase)) {
    return [nota(t(`${c}.porSuCuenta.${clase}`))];
  }
  const quien = clase as DelPais;
  const en2010 = propio(partida)?.reuniones?.en2010.opiniones?.[quien];
  const opinion = opinionDe(partida, personaje);
  const e = influenciaDe(quien, opinion, en2010 ?? opinion);
  const lineas: [string, string, boolean][] = [
    ...Object.entries(e.sucesos ?? {}).map(([tipo, factor]): [string, string, boolean] => [
      t(`${c}.frecuencia`, { suceso: t(`juego.hechos.tipos.${tipo}.nombre`) }),
      cambioPorCiento(factor! - 1),
      tipo === 'inversion' ? factor! >= 1 : factor! <= 1,
    ]),
    ...(e.votos !== undefined
      ? [[t(`${c}.votos`), cambioPorCiento(e.votos), e.votos >= 0] as [string, string, boolean]]
      : []),
    ...(e.alMes !== undefined
      ? [
          [t(`${c}.popularidadAlMes`), puntos(Math.round(e.alMes * 100) / 100), e.alMes >= 0] as [
            string,
            string,
            boolean,
          ],
        ]
      : []),
  ];
  return [
    nota(t(`${c}.porSuCuenta.${clase}`)),
    el(
      'ul',
      { class: 'reuniones__motivos' },
      ...lineas.map(([texto, valor, bien]) =>
        el(
          'li',
          { 'data-tono': /[1-9]/.test(valor) ? (bien ? 'bien' : 'mal') : undefined },
          el('span', {}, texto),
          el('strong', {}, valor),
        ),
      ),
    ),
  ];
}

const VALOR = (n: number): string =>
  n < 0 ? 'mal' : n >= 1.1 ? 'mucho' : n <= 0.8 ? 'poco' : 'normal';

/** Cómo es y qué funciona con él. */
function comoEs(personaje: Personaje): HTMLElement {
  const d = CARACTER[personaje.caracter];
  const { sexo } = quienEs(personaje);
  return el(
    'div',
    { class: 'reuniones__caracter' },
    el('h5', {}, t(`${c}.caracter`, { caracter: nombreCaracter(personaje.caracter, sexo) })),
    nota(t(`${c}.caracteres.${personaje.caracter}.texto`)),
    el(
      'ul',
      { class: 'reuniones__valora' },
      ...(['dinero', 'promesa', 'amenaza'] as const).map((que) =>
        el(
          'li',
          { 'data-valor': VALOR(d[que]) },
          el('span', {}, t(`${c}.valora.${que}`)),
          el('strong', {}, t(`${c}.valora.${que === 'amenaza' ? 'cede' : 'le'}.${VALOR(d[que])}`)),
        ),
      ),
    ),
  );
}

function detalle(partida: Partida, personaje: Personaje, acciones: Hijo[]): HTMLElement {
  const quien = quienEs(personaje);
  const opinion = opinionDe(partida, personaje);
  const datos = [
    quien.edad === null ? null : t('juego.gobierno.edad', { n: quien.edad }),
    personaje.clase === 'lider' ? null : t(`juego.gobierno.ideas.${personaje.ideologia + 2}`),
  ].filter((x) => x !== null);
  return el(
    'article',
    { class: 'reuniones__detalle', 'data-personaje': personaje.id },
    el(
      'header',
      { class: 'reuniones__cabecera' },
      retratoDelPersonaje(personaje, 'gob__retrato--grande'),
      el(
        'div',
        { class: 'gob__quien' },
        el('strong', {}, quien.nombre),
        el('span', { class: 'gob__cargo' }, quien.cargo),
        el('span', { class: 'gob__detalle' }, datos.join(' · ')),
        personaje.intereses.length > 0 && personaje.clase !== 'ministro'
          ? el(
              'span',
              { class: 'gob__detalle' },
              t(`${c}.leImporta`, {
                lista: personaje.intereses.map(nombreMinisterio).join(', '),
              }),
            )
          : null,
      ),
      el(
        'div',
        { class: 'reuniones__piensa' },
        el('span', {}, t(`${c}.opinion`)),
        medidorDeOpinion(opinion),
        el('em', {}, nivelDeOpinion(opinion)),
      ),
    ),
    acciones.length > 0 ? el('div', { class: 'gob__acciones' }, ...acciones) : null,
    el(
      'div',
      { class: 'reuniones__columnas' },
      el('div', {}, el('h5', {}, t(`${c}.porQue`)), motivos(partida, personaje)),
      comoEs(personaje),
      el(
        'div',
        {},
        el('h5', {}, t(`${c}.porSuCuenta.titulo`)),
        ...porSuCuenta(partida, personaje).filter((x): x is HTMLElement => x instanceof Node),
      ),
    ),
  );
}

/** El desplegable con los demás países. */
function otroPais(partida: Partida, vistos: readonly string[], alElegir: (pais: string) => void) {
  const lista = el(
    'select',
    { 'data-foco': 'otro-lider', 'aria-label': t(`${c}.otroPais`) },
    el('option', { value: '' }, t(`${c}.otroPais`)),
    ...otrosLideres(partida)
      .filter(([id]) => !vistos.includes(id))
      .map(([id, nombre]) => el('option', { value: id }, nombre)),
  ) as HTMLSelectElement;
  lista.addEventListener('change', () => {
    if (lista.value) alElegir(lista.value);
  });
  return el('label', { class: 'reuniones__otro' }, icono('buscar'), lista);
}

export interface OpcionesPersonajes {
  partida: Partida;
  /** Lo que se puede hacer con el que se mira. */
  acciones?: (personaje: Personaje) => Hijo[];
  /** Abrir la pestaña del que se acaba de escoger; sin ella, va en la misma. */
  verPersonaje?: () => void;
}

/** Con quién se puede hablar en cada parte. */
export function personajesDe(partida: Partida, cual: Parte): Personaje[] {
  if (cual === 'gobierno') return ministrosConQuienHablar(partida);
  const ids = cual === 'pais' ? DEL_PAIS : paisesQueSeVen(partida).map(idDelLider);
  return ids.map((id) => personajeDe(partida, id)).filter((p) => p !== null);
}
const paisesQueSeVen = (partida: Partida): string[] => [
  ...new Set([...buscados, ...lideresCercanos(partida)]),
];
/** El que se mira. */
export function personajeMirado(partida: Partida): Personaje | undefined {
  const lista = personajesDe(partida, parte);
  return lista.find(({ id }) => id === mirado.get(parte)) ?? lista[0];
}
/** Los demás países con quien se puede hablar. */
export const otrosLideres = (partida: Partida): [string, string][] =>
  Object.keys(partida.paises)
    .filter((id) => personajeDe(partida, idDelLider(id)))
    .map((id): [string, string] => [id, nombrePais(id)])
    .sort((a, b) => a[1].localeCompare(b[1], 'es'));

/** La pestaña de uno: cómo es, qué piensa y lo que se puede hacer con él. */
export function vistaPersonaje({ partida, acciones }: OpcionesPersonajes): VistaRefrescable {
  const vista = crearVista('gob reuniones', (elemento) => {
    const suyo = propio(partida) ? personajeMirado(partida) : undefined;
    elemento.replaceChildren(
      suyo ? detalle(partida, suyo, acciones?.(suyo) ?? []) : nota(t('juego.presupuesto.sinDatos')),
    );
  });
  return vista;
}

/** La pestaña: con quién se puede hablar. */
export function vistaPersonajes({
  partida,
  acciones,
  verPersonaje,
}: OpcionesPersonajes): VistaRefrescable {
  const vista = crearVista('gob reuniones', (elemento) => {
    if (!propio(partida)) {
      elemento.replaceChildren(nota(t('juego.presupuesto.sinDatos')));
      return;
    }
    const paises = paisesQueSeVen(partida);
    const lista = personajesDe(partida, parte);
    const elegido = verPersonaje ? undefined : personajeMirado(partida);
    const elegir = (id: IdPersonaje): void => {
      mirarPersonaje(id);
      sonar('seleccionar');
      if (verPersonaje) verPersonaje();
      else vista.actualizar();
    };
    elemento.replaceChildren(
      ...[
        nota(t(`${c}.nota`)),
        botonesDePartes(
          PARTES,
          parte,
          { etiqueta: t(`${c}.partes.etiqueta`), de: (p) => t(`${c}.partes.${p}`) },
          (p) => {
            parte = p;
            sonar('seleccionar');
            vista.actualizar();
          },
        ),
        el(
          'ul',
          { class: 'reuniones__lista', 'data-parte': parte },
          ...lista.map((p) => ficha(partida, p, p.id === elegido?.id, () => elegir(p.id))),
        ),
        parte === 'mundo' ? otroPais(partida, paises, (pais) => elegir(idDelLider(pais))) : null,
        elegido ? detalle(partida, elegido, acciones?.(elegido) ?? []) : null,
      ].filter((x) => x !== null),
    );
  });
  return vista;
}

export { ICONO_CLASE };
