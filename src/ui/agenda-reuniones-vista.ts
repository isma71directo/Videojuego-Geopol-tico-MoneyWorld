/**
 * Gobierno › Reuniones › Agenda (tarea f34-t3): los días que quedan este mes, quien pide una reunión y
 * lo que propone, lo que vale la palabra del Gobierno, lo prometido y cómo va, y los acuerdos en vigor.
 */
import { icono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares, porcentaje, puntos } from '../compartido/formato';
import { t } from '../i18n';
import { DIAS_AL_MES, diasLibres, solicitudDe, type Solicitud } from '../sim/agenda-reuniones';
import type { Acuerdo } from '../sim/acuerdos';
import config from '../sim/config/reuniones.json';
import type { Partida } from '../sim/partida';
import { DEL_PAIS, idDelLider, opinionDe, personajeDe } from '../sim/personajes';
import { avanceDe, comprobar, valorDe, type Promesa } from '../sim/promesas';
import { enVigor } from '../sim/reuniones';
import { propio } from './consejo-vista';
import { el, type Hijo } from './dom';
import { boton, nota, titulo } from './gobierno-piezas';
import { nombrePais } from './hechos-vista';
import { conQuien, nombrePeticion, textoPromesa } from './nombres-reunion';
import { quienEs, retratoDelPersonaje } from './personajes-piezas';
import { medidorDeOpinion, mirarPersonaje } from './personajes-vista';
import { lineas, lineasMientras, loQueDice, medidorDePalabra } from './reunion-piezas';
import { botonReunirse, type OpcionesReunion } from './reunion-vista';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/reuniones.css';

const c = 'juego.reuniones';
const a = `${c}.agenda`;

const nombreDe = (id: string): string => conQuien(id, nombrePais);

/** Los días del mes para reuniones: los usados y los que quedan. */
function dias(partida: Partida): HTMLElement {
  const libres = diasLibres(partida);
  const { ocupa } = config.agenda;
  return el(
    'section',
    { class: 'agenda__dias' },
    el(
      'p',
      {},
      el('strong', {}, t(`${a}.quedan.${libres === 1 ? 'uno' : 'varios'}`, { n: libres })),
      ' ',
      t(`${a}.deTantos`, { total: DIAS_AL_MES }),
    ),
    el(
      'ul',
      { class: 'agenda__tira', 'aria-hidden': 'true' },
      ...Array.from({ length: DIAS_AL_MES }, (_, i) =>
        el('li', { 'data-usado': String(i < DIAS_AL_MES - libres) }),
      ),
    ),
    nota(t(`${a}.ocupa`, { ministro: ocupa.ministro, otros: ocupa.otros, lider: ocupa.lider })),
  );
}

/** Quien pide hablar, por qué y lo que propone. */
function peticion(
  { partida, decidir }: OpcionesReunion,
  { con, tema, propuesta, hasta }: Solicitud,
): HTMLElement {
  const personaje = personajeDe(partida, con)!;
  const quien = quienEs(personaje);
  return el(
    'article',
    { class: 'agenda__peticion' },
    retratoDelPersonaje(personaje, 'gob__retrato--grande'),
    el(
      'div',
      {},
      el('strong', {}, quien.nombre),
      el('span', { class: 'gob__cargo' }, quien.cargo),
      el('blockquote', {}, loQueDice(tema, personaje)),
      lineas([
        [t(`${a}.ofrece`), nombrePeticion(propuesta.pide), undefined],
        [t(`${a}.pide`), textoPromesa(propuesta.promesa), undefined],
      ]),
      nota(
        t(`${a}.caduca`, {
          fecha: formatearFechaLarga(hasta),
          puntos: String(-config.agenda.sinAtender.puntos),
        }),
      ),
      el(
        'div',
        { class: 'gob__acciones' },
        botonReunirse(con, { texto: `${a}.recibir`, principal: true }),
        boton(
          t(`${a}.rechazar`, { puntos: String(-config.agenda.rechazada.puntos) }),
          () => decidir({ tipo: 'rechazar' }),
          { 'data-foco': 'rechazar', 'data-que': 'rechazar' },
        ),
      ),
    ),
  );
}

/** Lo que se mide en una promesa, con sus unidades. */
function cifraDe({ tipo }: Promesa, n: number): string | null {
  switch (tipo) {
    case 'noRecortar':
    case 'masGasto':
    case 'comprarDeuda':
      return dolares(n);
    case 'bajarParo':
    case 'menosDeficit':
    case 'noSubirImpuestos':
      return porcentaje(100 * n).replace('-', '−');
    case 'bajarImpuesto':
      return `${puntos(n)} %`;
    default:
      return null;
  }
}

/** En las de aguantar, la cifra es un límite. */
const LIMITE: Partial<Record<Promesa['tipo'], string>> = {
  noRecortar: 'hoyMinimo',
  noSubirImpuestos: 'hoyMaximo',
};

/** Una promesa pendiente, con lo que falta para cumplirla. */
function promesaPendiente(partida: Partida, promesa: Promesa): HTMLElement {
  const avance = avanceDe(partida, promesa);
  const como = comprobar(partida, promesa);
  const hoy = cifraDe(promesa, valorDe(partida, promesa, promesa.con));
  const barra = el('i', {});
  barra.style.inlineSize = `${100 * avance}%`;
  return el(
    'li',
    { 'data-estado': como },
    el(
      'div',
      {},
      el('strong', {}, textoPromesa(promesa)),
      el(
        'span',
        {},
        t(`${a}.prometido`, {
          con: nombreDe(promesa.con),
          fecha: formatearFechaLarga(promesa.hasta),
        }),
      ),
    ),
    el(
      'div',
      { class: 'agenda__avance' },
      el('span', { class: 'gob__medidor' }, barra),
      el(
        'span',
        {},
        hoy === null
          ? t(`${a}.estado.${como}`)
          : t(`${a}.${LIMITE[promesa.tipo] ?? 'hoyMeta'}`, {
              hoy,
              meta: cifraDe(promesa, promesa.meta)!,
            }),
      ),
    ),
  );
}

function acuerdo({ con, pide, hasta, efectos }: Acuerdo): HTMLElement {
  const malo = pide === 'represalia' || pide === 'amenaza';
  return el(
    'li',
    { 'data-tono': malo ? 'mal' : 'bien' },
    el(
      'div',
      {},
      el('strong', {}, malo ? t(`${a}.${pide}`) : nombrePeticion(pide)),
      el('span', {}, t(`${a}.hasta`, { con: nombreDe(con), fecha: formatearFechaLarga(hasta) })),
    ),
    lineas(lineasMientras(efectos)),
  );
}

/** Los cinco del país, para convocarlos desde aquí. */
function convocar(partida: Partida): HTMLElement {
  return el(
    'ul',
    { class: 'agenda__convocar' },
    ...DEL_PAIS.flatMap((id) => {
      const personaje = personajeDe(partida, id);
      if (!personaje) return [];
      const ver = el(
        'button',
        {
          type: 'button',
          class: 'agenda__quien',
          'data-ir': 'reuniones/personajes',
          'data-foco': `ver-${id}`,
        },
        retratoDelPersonaje(personaje),
        el('strong', {}, t(`${a}.quien.${id}`)),
        medidorDeOpinion(opinionDe(partida, personaje)),
      );
      ver.addEventListener('click', () => mirarPersonaje(id));
      return [el('li', {}, ver, botonReunirse(id))];
    }),
  );
}

/** En la ficha de otro país: lo que piensa quien lo gobierna y el botón para reunirse. */
export function reunirseConSuLider(partida: Partida, pais: string): HTMLElement | null {
  const personaje = personajeDe(partida, idDelLider(pais));
  if (!personaje) return null;
  return crearVista('gob reuniones__lider', (elemento) => {
    const boton = botonReunirse(personaje.id);
    elemento.replaceChildren(
      el(
        'div',
        {},
        el('span', {}, t(`${a}.opinion`)),
        medidorDeOpinion(opinionDe(partida, personaje)),
      ),
      ...(boton ? [boton] : []),
    );
  }).elemento;
}

export function vistaAgenda(opciones: OpcionesReunion): VistaRefrescable {
  const { partida } = opciones;
  return crearVista('gob reuniones agenda', (elemento) => {
    const reuniones = propio(partida)?.reuniones;
    if (!reuniones) {
      elemento.replaceChildren(nota(t('juego.presupuesto.sinDatos')));
      return;
    }
    const { mesa, palabra, promesas = [] } = reuniones;
    const solicitud = solicitudDe(partida);
    const acuerdos = enVigor(reuniones, partida.fecha);
    const partes: Hijo[] = [
      el(
        'div',
        { class: 'agenda__arriba' },
        dias(partida),
        el(
          'section',
          { class: 'agenda__palabra' },
          el('p', {}, el('strong', {}, t(`${c}.ventana.palabra`))),
          medidorDePalabra(palabra),
          nota(t(`${c}.ventana.palabraNota`)),
        ),
      ),
      mesa
        ? el(
            'div',
            { class: 'agenda__enMarcha', role: 'status' },
            icono('mesa-redonda'),
            el('span', {}, t(`${c}.ventana.enMarcha`, { con: nombreDe(mesa.con) })),
            botonReunirse(mesa.con),
          )
        : null,
      titulo(t(`${a}.piden`)),
      solicitud ? peticion(opciones, solicitud) : nota(t(`${a}.nadie`)),
      titulo(t(`${a}.convocar`)),
      convocar(partida),
      titulo(t(`${a}.promesas`), promesas.length),
      promesas.length > 0
        ? el(
            'ul',
            { class: 'agenda__lista' },
            ...promesas.map((promesa) => promesaPendiente(partida, promesa)),
          )
        : nota(t(`${a}.sinPromesas`)),
      titulo(t(`${a}.acuerdos`), acuerdos.length),
      acuerdos.length > 0
        ? el('ul', { class: 'agenda__lista' }, ...acuerdos.map(acuerdo))
        : nota(t(`${a}.sinAcuerdos`)),
    ];
    elemento.replaceChildren(...partes.filter((x): x is Node => x instanceof Node));
  });
}
