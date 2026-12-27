/**
 * Gobierno › Reuniones › Agenda (tareas f34-t3 y f34-a1): el calendario con las citas, lo que hay cada
 * día y a quién se puede convocar ese día, quien pide una reunión y las próximas fechas.
 */
import { icono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { t } from '../i18n';
import { solicitudDe, type Solicitud } from '../sim/agenda-reuniones';
import { citaEn, impedimentoFecha } from '../sim/citas';
import config from '../sim/config/reuniones.json';
import type { Partida } from '../sim/partida';
import {
  DEL_PAIS,
  idDelLider,
  lideresCercanos,
  ministrosConQuienHablar,
  opinionDe,
  personajeDe,
  type IdPersonaje,
  type Personaje,
} from '../sim/personajes';
import {
  botonReunirse,
  elegirDia,
  molestia,
  primerMes,
  textoTramo,
  ultimoMes,
} from './citar-vista';
import { crearCalendario, diaCompleto } from './componentes/calendario';
import { propio } from './consejo-vista';
import { el, type Hijo } from './dom';
import {
  enElDia,
  entradasDe,
  marcasDe,
  nombreCorto,
  proximasDe,
  type Entrada,
} from './entradas-agenda';
import { boton, nota, titulo } from './gobierno-piezas';
import { nombrePais } from './hechos-vista';
import { conQuien, nombrePeticion, textoPromesa } from './nombres-reunion';
import { quienEs, retratoDelPersonaje } from './personajes-piezas';
import { medidorDeOpinion, mirarPersonaje } from './personajes-vista';
import { lineas, loQueDice } from './reunion-piezas';
import type { OpcionesReunion } from './reunion-vista';
import { crearVista, refrescarResumenes, type VistaRefrescable } from './vista-refrescable';
import './estilos/reuniones.css';

const c = 'juego.reuniones';
const a = `${c}.agenda`;
/** Las próximas fechas que se enseñan. */
const PROXIMAS = 8;

/** El mes y el día que se miran (sin escoger ninguno, hoy), y a quién más se convocaría. */
let mes: string | null = null;
let dia: string | null = null;
let otro: IdPersonaje | '' = '';
/** Olvida lo que se miraba (al empezar otra partida). */
export function olvidarAgenda(): void {
  mes = null;
  dia = null;
  otro = '';
}
/** La agenda se verá en un día (null: hoy, y sigue siéndolo cuando pasan los días). */
export function mirarDia(fecha: string | null): void {
  dia = fecha;
  mes = null;
  refrescarResumenes();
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

/** Algo que hay ese día, con lo que se puede hacer. */
function entrada({ partida, decidir, abrirHecho }: OpcionesReunion, x: Entrada): HTMLElement {
  const { cita, firma, hecho } = x;
  const pendiente = cita && !cita.hecha ? cita : null;
  const puntos = pendiente ? molestia(pendiente, 'cancelar') : null;
  const botones = [
    ...(pendiente
      ? [
          boton(t(`${a}.mover`), () => elegirDia(pendiente.con, pendiente.id), {
            'data-foco': `mover-${pendiente.id}`,
            'data-que': 'mover',
          }),
          boton(
            puntos ? t(`${a}.cancelar`, { puntos }) : t(`${a}.cancelarSinCoste`),
            () => decidir({ tipo: 'cancelar', cita: pendiente.id }),
            { 'data-foco': `cancelar-${pendiente.id}`, 'data-que': 'cancelar' },
          ),
        ]
      : []),
    ...(firma
      ? [
          boton(
            t(`${a}.anularFirma`, { puntos: String(-config.firma.anular.puntos) }),
            () => decidir({ tipo: 'anularFirma', firma: firma.id }),
            { 'data-foco': `anular-${firma.id}`, 'data-que': 'anular-firma' },
          ),
        ]
      : []),
    ...(hecho && abrirHecho
      ? [
          boton(t(`${a}.verlo`), () => abrirHecho(hecho), {
            'data-foco': `ver-${x.id}`,
            'data-que': 'ver-hecho',
          }),
        ]
      : []),
    ...(x.ir
      ? [
          // (El cambio de pantalla lo hace el despacho, con «data-ir».)
          boton(t(`${a}.verlo`), () => x.mira?.(partida), {
            'data-ir': x.ir,
            'data-foco': `ir-${x.id}`,
          }),
        ]
      : []),
  ];
  return el(
    'li',
    { 'data-tono': x.tono },
    icono(x.icono),
    el(
      'div',
      {},
      el('strong', {}, x.texto),
      // (Lo de un solo día ya tiene su fecha en el título.)
      x.dias > 1
        ? el(
            'span',
            {},
            cita?.hecha && cita.desde < partida.fecha
              ? t(`${a}.celebrada`, { fecha: textoTramo(x.desde, x.dias) })
              : textoTramo(x.desde, x.dias),
          )
        : null,
    ),
    botones.length > 0
      ? el(
          'div',
          { class: 'gob__acciones', 'data-debajo': pendiente || firma ? 'true' : undefined },
          ...botones,
        )
      : null,
  );
}

/** Los ministros y los líderes a los que se puede convocar ese día. */
function otros(partida: Partida, fecha: string): HTMLElement {
  const sePuede = (p: Personaje | null): p is Personaje =>
    p !== null && !impedimentoFecha(partida, p, fecha);
  const grupo = (cual: string, personajes: (Personaje | null)[]): HTMLElement | null => {
    const suyos = personajes.filter(sePuede);
    if (suyos.length === 0) return null;
    return el(
      'optgroup',
      { label: t(`${a}.grupos.${cual}`) },
      ...suyos.map(({ id }) => el('option', { value: id }, nombreCorto(id))),
    );
  };
  const cercanos = lideresCercanos(partida);
  const resto = Object.keys(partida.paises)
    .filter((id) => !cercanos.includes(id))
    .sort((x, y) => nombrePais(x).localeCompare(nombrePais(y), 'es'));
  const deLider = (id: string): Personaje | null => personajeDe(partida, idDelLider(id));
  const lista = el(
    'select',
    { 'data-foco': 'convocar-otro', 'aria-label': t(`${a}.otros`) },
    el('option', { value: '' }, t(`${a}.otros`)),
    grupo('ministros', ministrosConQuienHablar(partida)),
    grupo('lideres', cercanos.map(deLider)),
    grupo('mundo', resto.map(deLider)),
  ) as HTMLSelectElement;
  lista.value = otro;
  if (lista.value !== otro) otro = lista.value = '';
  const accion = el('span', {});
  const pintar = (): void => {
    const texto = `${a}.${fecha === partida.fecha ? 'convocarHoy' : 'convocarDia'}`;
    const suyo = otro && botonReunirse(otro, { texto, fecha, principal: true });
    accion.replaceChildren(...(suyo ? [suyo] : []));
  };
  lista.addEventListener('change', () => {
    otro = lista.value as IdPersonaje | '';
    pintar();
  });
  pintar();
  return el('div', { class: 'agenda__otros' }, lista, accion);
}

/** A quién convocar el día que se mira: los cinco del país y, en una lista, los demás. */
function convocar(partida: Partida, fecha: string): Hijo[] {
  const texto = `${a}.${fecha === partida.fecha ? 'convocarHoy' : 'convocarDia'}`;
  return [
    el(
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
          el('strong', {}, nombreCorto(id)),
          medidorDeOpinion(opinionDe(partida, personaje)),
        );
        ver.addEventListener('click', () => mirarPersonaje(id));
        return [el('li', {}, ver, botonReunirse(id, { texto, fecha }))];
      }),
    ),
    otros(partida, fecha),
  ];
}

/** En la ficha de otro país: lo que piensa quien lo gobierna y el botón para reunirse. */
export function reunirseConSuLider(
  partida: Partida,
  pais: string,
  /** Ver la relación con su país (Fase 58). */
  verRelacion?: () => void,
): HTMLElement | null {
  const personaje = personajeDe(partida, idDelLider(pais));
  if (!personaje) return null;
  return crearVista('gob reuniones__lider', (elemento) => {
    const suyo = botonReunirse(personaje.id);
    elemento.replaceChildren(
      el(
        'div',
        {},
        el('span', {}, t(`${a}.opinion`)),
        medidorDeOpinion(opinionDe(partida, personaje)),
      ),
      ...(verRelacion
        ? [
            boton(t('juego.diplomacia.verCorto'), verRelacion, {
              class: 'boton boton--pequeno',
              'data-foco': 'ver-relacion',
            }),
          ]
        : []),
      ...(suyo ? [suyo] : []),
    );
  }).elemento;
}

export function vistaAgenda(opciones: OpcionesReunion): VistaRefrescable {
  const { partida } = opciones;
  const pintar = (elemento: HTMLElement): void => {
    const reuniones = propio(partida)?.reuniones;
    if (!reuniones) {
      elemento.replaceChildren(nota(t('juego.presupuesto.sinDatos')));
      return;
    }
    const hoy = partida.fecha;
    const mirado = dia ?? hoy;
    const { mesa } = reuniones;
    const solicitud = solicitudDe(partida);
    const entradas = entradasDe(partida);
    const suyas = enElDia(entradas, mirado);
    const proximas = proximasDe(partida, PROXIMAS);
    const partes: Hijo[] = [
      mesa
        ? el(
            'div',
            { class: 'agenda__enMarcha', role: 'status' },
            icono('mesa-redonda'),
            el('span', {}, t(`${c}.ventana.enMarcha`, { con: conQuien(mesa.con, nombrePais) })),
            botonReunirse(mesa.con),
          )
        : null,
      ...(solicitud ? [titulo(t(`${a}.piden`)), peticion(opciones, solicitud)] : []),
      crearCalendario({
        mes: mes ?? mirado.slice(0, 7),
        hoy,
        elegido: mirado,
        marcas: (fecha) => marcasDe(entradas, fecha),
        alElegir: (fecha) => mirarDia(fecha === hoy ? null : fecha),
        alCambiarMes: (otroMes) => {
          mes = otroMes;
          vista.actualizar();
        },
        desde: primerMes(hoy),
        hasta: ultimoMes(hoy),
      }),
      el(
        'section',
        { class: 'agenda__dia', 'aria-live': 'polite' },
        titulo(diaCompleto(mirado)),
        suyas.length > 0
          ? el('ul', { class: 'agenda__fechas' }, ...suyas.map((x) => entrada(opciones, x)))
          : mirado < hoy
            ? nota(t(`${a}.nadaAntes`))
            : null,
        // (Un día ocupado por una cita no admite otra.)
        ...(mirado >= hoy && !citaEn(partida, mirado) ? convocar(partida, mirado) : []),
      ),
      titulo(t(`${a}.proximas`), proximas.length),
      proximas.length > 0
        ? el(
            'ul',
            { class: 'agenda__proximas' },
            ...proximas.map((x) => {
              const ver = el(
                'button',
                { type: 'button', 'data-tono': x.tono, 'data-foco': `ver-${x.id}` },
                icono(x.icono),
                el('span', {}, x.texto),
                el('time', { datetime: x.desde }, formatearFechaLarga(x.desde)),
              );
              ver.addEventListener('click', () => mirarDia(x.desde));
              return el('li', {}, ver);
            }),
          )
        : nota(t(`${a}.sinProximas`)),
    ];
    elemento.replaceChildren(...partes.filter((x): x is Node => x instanceof Node));
  };
  const vista = crearVista('gob reuniones agenda', pintar, { diaria: true });
  return vista;
}
