/**
 * La ventana de una reunión (tarea f34-t2): primero, una conversación por turnos con la probabilidad de
 * cada respuesta; después, la mesa, donde se escoge qué pedir y qué dar a cambio y se ve, en cifras, la
 * probabilidad de que acepte y lo que cambiaría. Lo aplica el motor (src/sim/reuniones.ts).
 */
import { icono, type NombreIcono } from '../av/iconos';
import { escenaReunion, type GestoReunion } from '../av/escena-reunion';
import type { Expresion } from '../av/retratos';
import type { Efecto } from '../av/sonido';
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import { diasDe, impedimentoReunion } from '../sim/agenda-reuniones';
import config from '../sim/config/reuniones.json';
import { preverTono, TURNOS } from '../sim/conversacion';
import {
  dineroMaximo,
  impedimentoPeticion,
  peticionesPara,
  POR_CLASE,
  preverPropuesta,
  propuestaValida,
  sePuedeAmenazar,
  type Propuesta,
  type TipoPeticion,
} from '../sim/negociacion';
import type { Partida } from '../sim/partida';
import {
  CARACTER,
  opinionDe,
  personajeDe,
  TONOS,
  type IdPersonaje,
  type Personaje,
  type Tono,
} from '../sim/personajes';
import { PROMESA, promesasPara } from '../sim/promesas';
import { amenazaPendiente, type AccionReunion, type Reunion } from '../sim/reuniones';
import { crearDeslizador } from './componentes/deslizador';
import { sonar } from './componentes/sonidos';
import { abrirVentana, type Ventana } from './componentes/ventana';
import { propio } from './consejo-vista';
import { el, type Hijo } from './dom';
import { boton, nota, porCiento } from './gobierno-piezas';
import { conSigno, nombrePais } from './hechos-vista';
import { conQuien, nombrePeticion, textoPromesa } from './nombres-reunion';
import { nombreCaracter, quienEs, rasgosDelPersonaje } from './personajes-piezas';
import { medidorDeOpinion } from './personajes-vista';
import {
  comoLeSienta,
  lineas,
  lineasDeFactores,
  lineasDelAcuerdo,
  lineasDeUnaVez,
  lineasMientras,
  loQueDice,
  loQueSeContesta,
  medidorDeActitud,
  medidorDePalabra,
} from './reunion-piezas';
import { crearVista } from './vista-refrescable';
import './estilos/reunion.css';

const c = 'juego.reuniones';
const v = `${c}.ventana`;

const ICONO_TONO: Record<Tono, NombreIcono> = {
  escuchar: 'oreja',
  datos: 'informe',
  elogio: 'estrella',
  firmeza: 'puno',
};

export interface OpcionesReunion {
  partida: Partida;
  decidir: (accion: AccionReunion) => void;
}

/** Lo que se está preparando en la mesa. */
interface Borrador {
  reunion: string;
  pide: TipoPeticion | null;
  dinero: number;
  /** El puesto de la promesa en la lista de las posibles. */
  promesa: string;
  amenaza: boolean;
}
let borrador: Borrador | null = null;
let ventana: Ventana | null = null;

/** Cierra la ventana (al salir de la partida). */
export function olvidarReunion(): void {
  ventana?.cerrar(true);
  ventana = null;
  borrador = null;
  reuniones = null;
}

/** El gesto que pone según cómo va la reunión. */
export const gestoDe = (mesa: Reunion): Expresion => {
  if (mesa.fin === 'acuerdo' || mesa.fin === 'gesto') return 'sonrisa';
  if (mesa.fin || mesa.actitud <= -6) return 'seria';
  return mesa.actitud >= 9 ? 'sonrisa' : mesa.actitud >= 3 ? 'leve' : 'neutra';
};

/** Lo que hace con los brazos. */
export const posturaDe = (mesa: Reunion): GestoReunion => {
  if (mesa.fin === 'acuerdo' || mesa.fin === 'gesto') return 'acuerdo';
  if (mesa.fin) return 'levantada';
  if (mesa.actitud <= -4) return 'cruzado';
  return mesa.actitud >= 3 ? 'abierto' : 'reposo';
};

/** Si lo último le ha sentado bien o mal (`null`: aún no ha pasado nada). */
const reaccionDe = (mesa: Reunion): 'si' | 'no' | null => {
  if (mesa.ultima) return mesa.contra ? null : 'no';
  const dicho = mesa.dichos.at(-1);
  return dicho ? (dicho.bien ? 'si' : 'no') : null;
};

/** Por dónde va la reunión: la escena y los sonidos solo cambian cuando cambia esto. */
const momentoDe = (mesa: Reunion): string =>
  [mesa.con, mesa.fecha, mesa.dichos.length, mesa.rondas, mesa.fin ?? ''].join('/');

function sonidoDe(mesa: Reunion): Efecto | null {
  if (mesa.fin === 'acuerdo' || mesa.fin === 'gesto') return 'reunionAcuerdo';
  if (mesa.fin) return 'reunionPlante';
  if (mesa.ultima) return mesa.contra ? 'reunionContra' : 'reunionMal';
  const dicho = mesa.dichos.at(-1);
  return dicho ? (dicho.bien ? 'reunionBien' : 'reunionMal') : null;
}

const apartado = (texto: string): HTMLElement => el('h3', { class: 'reunion__apartado' }, texto);

/** Quién es y cómo está: lo que se ve siempre, a la izquierda. */
function datosDe(partida: Partida, personaje: Personaje, mesa: Reunion): HTMLElement[] {
  const quien = quienEs(personaje);
  const { palabra } = propio(partida)!.reuniones!;
  const dato = (texto: string, medidor: HTMLElement): HTMLElement =>
    el('div', { class: 'reunion__dato' }, el('span', {}, texto), medidor);
  return [
    el('strong', { class: 'reunion__nombre' }, quien.nombre),
    el('span', { class: 'gob__cargo' }, quien.cargo),
    dato(t(`${c}.opinion`), medidorDeOpinion(opinionDe(partida, personaje))),
    dato(t(`${v}.actitud`), medidorDeActitud(mesa.actitud, config.conversacion.actitudMaxima)),
    dato(t(`${v}.palabra`), medidorDePalabra(palabra)),
    el(
      'p',
      { class: 'reunion__caracter' },
      el(
        'strong',
        {},
        t(`${c}.caracter`, { caracter: nombreCaracter(personaje.caracter, quien.sexo) }),
      ),
      ' ',
      t(`${c}.caracteres.${personaje.caracter}.texto`),
    ),
  ];
}

/** La sala, con el gesto que tenga ahora. */
function sala(partida: Partida, personaje: Personaje, mesa: Reunion): SVGSVGElement {
  const reaccion = reaccionDe(mesa);
  return escenaReunion({
    clase: personaje.clase,
    suyo: personaje.pais,
    propio: partida.jugador.paisId,
    rasgos: rasgosDelPersonaje(personaje, gestoDe(mesa)),
    gesto: posturaDe(mesa),
    ...(reaccion ? { reaccion } : {}),
  });
}

/** Lo último que se ha dicho, con cómo le ha sentado. */
function ultimoDicho(mesa: Reunion, { semilla }: Personaje): HTMLElement | null {
  const dicho = mesa.dichos.at(-1);
  if (!dicho) return null;
  return el(
    'div',
    { class: 'reunion__dicho', 'data-tono': dicho.bien ? 'bien' : 'mal' },
    el('p', {}, loQueSeContesta(dicho.tema, dicho.tono, mesa.dichos.length - 1 + semilla)),
    el(
      'p',
      { class: 'reunion__reaccion', role: 'status' },
      comoLeSienta(dicho),
      ' ',
      el('strong', {}, conSigno(dicho.puntos)),
    ),
  );
}

/** La conversación: lo que saca y las cuatro formas de responder. */
function conversacion(
  partida: Partida,
  personaje: Personaje,
  mesa: Reunion,
  decidir: OpcionesReunion['decidir'],
): Hijo[] {
  const n = mesa.dichos.length;
  const tema = mesa.temas[n]!;
  const total = Math.min(TURNOS, mesa.temas.length);
  return [
    el(
      'header',
      { class: 'reunion__fase' },
      apartado(t(`${v}.conversacion`)),
      el('span', {}, t(`${v}.turno`, { n: n + 1, total })),
    ),
    ultimoDicho(mesa, personaje),
    el(
      'blockquote',
      { class: 'reunion__bocadillo', 'data-estado': tema.estado },
      loQueDice(tema, personaje),
    ),
    apartado(t(`${v}.responder`)),
    el(
      'ul',
      { class: 'reunion__tonos' },
      ...TONOS.map((tono) => {
        const p = preverTono(partida, personaje, tema, tono, mesa.dichos);
        const b = el(
          'button',
          {
            type: 'button',
            class: 'reunion__tono',
            'data-foco': `tono-${tono}`,
            'data-que': tono,
            title: t(`${c}.tonos.${tono}.texto`),
          },
          icono(ICONO_TONO[tono]),
          el(
            'span',
            { class: 'reunion__que' },
            el('strong', {}, t(`${c}.tonos.${tono}.nombre`)),
            el('span', {}, loQueSeContesta(tema, tono, n + personaje.semilla)),
          ),
          el(
            'span',
            { class: 'reunion__riesgo' },
            el('strong', { title: t(`${v}.sentaBien`) }, porCiento(p.probabilidad)),
            el(
              'span',
              {},
              el('i', { 'data-tono': 'bien' }, conSigno(p.gana)),
              ' / ',
              el('i', { 'data-tono': 'mal' }, conSigno(p.pierde)),
            ),
          ),
        );
        b.addEventListener('click', () => {
          decidir({ tipo: 'hablar', tono });
        });
        return el('li', {}, b);
      }),
    ),
    el(
      'footer',
      { class: 'reunion__pie' },
      nota(t(`${v}.actitudNota`)),
      boton(t(`${v}.pasar`), () => decidir({ tipo: 'sentarse' }), {
        'data-foco': 'sentarse',
        'data-que': 'sentarse',
      }),
    ),
  ];
}

const claveDe = (p: Propuesta['promesa']): string =>
  p ? [p.tipo, p.ministerio ?? '', p.impuesto ?? ''].join('/') : '';

function borradorDe(partida: Partida, personaje: Personaje, mesa: Reunion): Borrador {
  const reunion = `${mesa.con}-${mesa.fecha}`;
  if (borrador?.reunion !== reunion) {
    const pide =
      peticionesPara(personaje).find((x) => !impedimentoPeticion(partida, personaje, x)) ?? null;
    borrador = { reunion, pide, dinero: 0, promesa: '', amenaza: false };
  }
  return borrador;
}

/** Lo que se paga, se promete y se consigue, en una línea cada cosa. */
function condiciones({ dinero, promesa }: Propuesta): Hijo[] {
  return [
    dinero > 0 ? el('li', {}, icono('billete'), dolares(dinero)) : null,
    promesa ? el('li', {}, icono('contrato'), textoPromesa(promesa)) : null,
  ];
}

/** Lo que pide él para decir que sí. */
function contraoferta(mesa: Reunion, decidir: OpcionesReunion['decidir']): HTMLElement | null {
  const { contra } = mesa;
  if (!contra) {
    return mesa.ultima
      ? el('p', { class: 'reunion__aviso', 'data-tono': 'mal', role: 'status' }, t(`${v}.rechaza`))
      : null;
  }
  const nada = contra.dinero <= 0 && !contra.promesa;
  return el(
    'div',
    { class: 'reunion__contra', role: 'status' },
    el(
      'div',
      {},
      el('strong', {}, nombrePeticion(contra.pide!)),
      el('p', {}, t(`${v}.${nada ? 'contraNada' : mesa.ultima ? 'contra' : 'propone'}`)),
      nada ? null : el('ul', { class: 'reunion__condiciones' }, ...condiciones(contra)),
    ),
    boton(t(`${v}.aceptar`), () => decidir({ tipo: 'aceptar' }), {
      class: 'boton boton--principal',
      'data-foco': 'aceptar',
      'data-que': 'aceptar',
    }),
  );
}

/** La mesa: a la izquierda, la propuesta; a la derecha, lo que pasaría. */
function mesaDeNegociacion(
  partida: Partida,
  personaje: Personaje,
  mesa: Reunion,
  { decidir, repintar }: { decidir: OpcionesReunion['decidir']; repintar: () => void },
): Hijo[] {
  const b = borradorDe(partida, personaje, mesa);
  const promesas = promesasPara(partida, personaje);
  const elegida = promesas.find((p) => claveDe(p) === b.promesa);
  if (!elegida) b.promesa = '';
  if (b.pide && impedimentoPeticion(partida, personaje, b.pide)) b.pide = null;
  const maximo = dineroMaximo(partida, personaje);
  const paso = 10 ** Math.max(6, Math.floor(Math.log10(Math.max(1e6, maximo))) - 1);
  b.dinero = Math.min(b.dinero, maximo);
  const propuesta = (): Propuesta => ({
    pide: b.pide,
    dinero: b.dinero,
    ...(elegida ? { promesa: elegida } : {}),
    ...(b.amenaza && b.pide ? { amenaza: true } : {}),
  });

  const opcion = (pide: TipoPeticion | null): HTMLElement => {
    const impide = pide ? impedimentoPeticion(partida, personaje, pide) : null;
    const boton = el(
      'button',
      {
        type: 'button',
        class: 'reunion__peticion',
        'aria-pressed': String(b.pide === pide),
        'aria-disabled': impide ? 'true' : undefined,
        'data-foco': `pide-${pide ?? 'nada'}`,
        'data-pide': pide ?? 'nada',
      },
      el('strong', {}, pide ? nombrePeticion(pide) : t(`${v}.nada`)),
      el(
        'span',
        {},
        impide
          ? t(`${v}.impedimento.${impide}`)
          : t(pide ? `${c}.peticiones.${pide}.texto` : `${v}.nadaTexto`),
      ),
    );
    boton.addEventListener('click', () => {
      if (impide) return;
      b.pide = pide;
      sonar('seleccionar');
      repintar();
    });
    return el('li', {}, boton);
  };

  const prevision = el('div', { class: 'reunion__prevision' });
  const pintarPrevision = (): void => {
    const p = propuesta();
    const suya = preverPropuesta(partida, personaje, p, mesa.actitud);
    const vale = propuestaValida(partida, personaje, p) !== null;
    const cambia = lineasDelAcuerdo(partida, personaje, suya, b.pide === 'prestamo');
    prevision.replaceChildren(
      el(
        'p',
        { class: 'reunion__probabilidad' },
        el('span', {}, t(`${v}.probabilidad`)),
        el('strong', { 'data-prob': '' }, porCiento(suya.probabilidad)),
      ),
      ...(b.pide
        ? [
            el('h4', {}, t(`${v}.porQue`)),
            lineas(lineasDeFactores(suya, personaje), 'reunion__factores'),
          ]
        : []),
      el('h4', {}, t(`${v}.siAcepta`)),
      cambia.length > 0 ? lineas(cambia) : nota(t(`${v}.sinEfectos`)),
      ...(suya.meses > 0 ? [nota(t(`${v}.dura`, { meses: suya.meses }))] : []),
      ...(suya.riesgo > 0.005
        ? [lineas([[t(`${v}.riesgo`), porCiento(suya.riesgo), 'mal']], 'reunion__publica')]
        : []),
    );
    enviar.disabled = !vale;
    falta.hidden = vale;
  };
  const enviar = boton(
    t(`${v}.proponer`),
    () => decidir({ tipo: 'proponer', propuesta: propuesta() }),
    {
      class: 'boton boton--principal',
      'data-foco': 'proponer',
      'data-que': 'proponer',
    },
  );
  const falta = nota(t(`${v}.faltaAlgo`));

  const dinero = crearDeslizador({
    etiqueta: t(`${v}.dinero`),
    min: 0,
    max: Math.max(paso, Math.floor(maximo / paso) * paso),
    paso,
    valor: b.dinero,
    formato: (n) => (n > 0 ? dolares(n) : t(`${v}.sinDinero`)),
    alCambiar: (n) => {
      b.dinero = Math.min(n, maximo);
      pintarPrevision();
    },
  });
  dinero.control.dataset.foco = 'dinero';
  dinero.control.disabled = maximo < paso;

  const lista = el(
    'select',
    { 'data-foco': 'promesa', 'aria-label': t(`${v}.promesa`) },
    el('option', { value: '' }, t(`${v}.sinPromesa`)),
    ...promesas.map((p) => el('option', { value: claveDe(p) }, textoPromesa(p))),
  ) as HTMLSelectElement;
  lista.value = b.promesa;
  lista.addEventListener('change', () => {
    b.promesa = lista.value;
    sonar('seleccionar');
    repintar();
  });

  const { clase } = personaje;
  const amenaza = el('input', {
    type: 'checkbox',
    'data-foco': 'amenaza',
    checked: b.amenaza,
    disabled: b.pide === null,
  });
  amenaza.checked = b.amenaza && b.pide !== null;
  amenaza.addEventListener('change', () => {
    b.amenaza = amenaza.checked;
    pintarPrevision();
  });

  pintarPrevision();
  return [
    el(
      'header',
      { class: 'reunion__fase' },
      apartado(t(`${v}.mesa`)),
      el('span', {}, t(`${v}.intentos.${mesa.rondas}`)),
    ),
    mesa.ultima ? null : ultimoDicho(mesa, personaje),
    contraoferta(mesa, decidir),
    el(
      'div',
      { class: 'reunion__mesa' },
      el(
        'div',
        { class: 'reunion__propuesta' },
        el('h4', {}, t(`${v}.sePide`)),
        el(
          'ul',
          { class: 'reunion__peticiones' },
          ...peticionesPara(personaje).map(opcion),
          opcion(null),
        ),
        el('h4', {}, t(`${v}.seDa`)),
        dinero.elemento,
        el(
          'label',
          { class: 'reunion__promesa' },
          el('span', {}, t(`${v}.promesa`)),
          lista,
          elegida ? el('small', {}, t(`${v}.plazo`, { meses: PROMESA[elegida.tipo].meses })) : null,
        ),
        sePuedeAmenazar(partida, personaje)
          ? el(
              'label',
              {
                class: 'reunion__amenaza',
                'data-valor': CARACTER[personaje.caracter].amenaza < 0 ? 'mal' : undefined,
                title: t(`${v}.amenazaNota`),
              },
              amenaza,
              el(
                'span',
                {},
                el('strong', {}, t(`${v}.amenaza`), ': ', t(`${c}.amenazas.${clase}.nombre`)),
                el('small', {}, t(`${c}.amenazas.${clase}.texto`)),
              ),
            )
          : null,
      ),
      prevision,
    ),
    el(
      'footer',
      { class: 'reunion__pie' },
      falta,
      boton(t(`${v}.levantarse`), () => decidir({ tipo: 'terminar' }), {
        'data-foco': 'terminar',
        'data-que': 'terminar',
      }),
      enviar,
    ),
  ];
}

/** Lo que ha salido de la reunión y, si se amenazó sin lograr nada, qué se hace. */
function resultado(
  partida: Partida,
  personaje: Personaje,
  mesa: Reunion,
  decidir: OpcionesReunion['decidir'],
): Hijo[] {
  const fin = mesa.fin!;
  const estado = propio(partida)!;
  const { ultima } = mesa;
  const bien = fin === 'acuerdo' || fin === 'gesto';
  const acuerdo = estado.reuniones!.acuerdos?.find((a) => a.id === mesa.acuerdo);
  const hecho = estado.historial?.find((h) => h.id === mesa.acuerdo);
  const promesa = estado.reuniones!.promesas?.find((p) => p.id === mesa.acuerdo);
  const { amenaza } = POR_CLASE[personaje.clase];
  const { palabra: P } = config;
  return [
    el(
      'header',
      { class: 'reunion__fase' },
      apartado(t(`${v}.resultado`)),
      ultima?.pide ? el('span', {}, nombrePeticion(ultima.pide)) : null,
    ),
    el(
      'div',
      { class: 'reunion__fin', 'data-tono': bien ? 'bien' : 'mal', role: 'status' },
      icono(bien ? 'apreton' : 'levantarse'),
      el('strong', {}, t(`${v}.fin.${fin}`)),
      el('p', {}, t(`${v}.finTexto.${fin}`)),
    ),
    ...(bien && ultima
      ? [
          ultima.dinero > 0 ? nota(t(`${v}.pagado`, { dinero: dolares(ultima.dinero) })) : null,
          promesa
            ? nota(
                t(`${v}.prometido`, {
                  promesa: textoPromesa(promesa),
                  fecha: formatearFechaLarga(promesa.hasta),
                }),
              )
            : null,
          hecho?.dinero
            ? lineas([
                [
                  t(`${c}.efectos.${ultima.pide === 'prestamo' ? 'prestamo' : 'ayuda'}`),
                  dolares(hecho.dinero),
                  'bien',
                ],
              ])
            : null,
          acuerdo ? lineas(lineasMientras(acuerdo.efectos)) : null,
        ]
      : []),
    ...(amenazaPendiente(mesa)
      ? [
          el(
            'div',
            { class: 'reunion__decision' },
            el('strong', {}, t(`${v}.queHacer`)),
            nota(t(`${v}.queHacerTexto`)),
            el(
              'div',
              { class: 'reunion__salidas' },
              el(
                'div',
                {},
                el('h4', {}, t(`${c}.amenazas.${personaje.clase}.nombre`)),
                lineas([
                  ...(amenaza.cesa
                    ? []
                    : ([
                        [
                          t(`${v}.suOpinion`),
                          conSigno(config.recuerdos.amenazaCumplida.puntos),
                          'mal',
                        ],
                      ] as const satisfies Parameters<typeof lineas>[0])),
                  [t(`${v}.palabraCambio`), conSigno(P.amenaza), 'bien'],
                  ...lineasDeUnaVez(partida, personaje, amenaza),
                  ...lineasMientras(amenaza),
                ]),
                boton(t(`${v}.cumplir`), () => decidir({ tipo: 'amenaza', cumplir: true }), {
                  class: 'boton boton--peligro',
                  'data-foco': 'cumplir',
                  'data-que': 'cumplir',
                }),
              ),
              el(
                'div',
                {},
                el('h4', {}, t(`${v}.retirar`)),
                lineas([
                  [t(`${v}.suOpinion`), conSigno(config.recuerdos.amenaza.puntos * 0.5), 'mal'],
                  [t(`${v}.palabraCambio`), conSigno(P.farol), 'mal'],
                ]),
                boton(t(`${v}.retirar`), () => decidir({ tipo: 'amenaza', cumplir: false }), {
                  'data-foco': 'retirar',
                  'data-que': 'retirar',
                }),
              ),
            ),
          ),
        ]
      : [
          el(
            'footer',
            { class: 'reunion__pie' },
            boton(t(`${v}.levantarse`), () => decidir({ tipo: 'terminar' }), {
              class: 'boton boton--principal',
              'data-foco': 'terminar',
              'data-que': 'terminar',
            }),
          ),
        ]),
  ];
}

/** Las reuniones de la partida, para los botones que hay en otras pantallas. */
let reuniones: OpcionesReunion | null = null;
export function prepararReuniones(opciones: OpcionesReunion | null): void {
  reuniones = opciones;
}

/** El botón para reunirse con alguien, con los días que ocupa (`texto`: la clave de otro que no sea «Reunirse»). */
export function botonReunirse(
  id: IdPersonaje,
  { texto = `${c}.reunirse`, principal = false }: { texto?: string; principal?: boolean } = {},
): HTMLElement | null {
  const personaje = reuniones && personajeDe(reuniones.partida, id);
  if (!reuniones || !personaje) return null;
  const { partida, decidir } = reuniones;
  if (mesaDe(partida)?.con === id) {
    return boton(t(`${v}.volver`), () => abrirReunion({ partida, decidir }), {
      class: 'boton boton--principal',
      'data-foco': `reunirse-${id}`,
      'data-que': 'volver',
    });
  }
  const n = diasDe(partida, personaje);
  const impide = impedimentoReunion(partida, personaje);
  return boton(
    t(`${texto}.${n === 1 ? 'uno' : 'varios'}`, { n }),
    () => decidir({ tipo: 'convocar', con: id }),
    {
      class: principal ? 'boton boton--principal' : 'boton',
      'data-foco': `reunirse-${id}`,
      'data-que': 'reunirse',
      disabled: impide !== null,
      title: impide ? t(`${c}.impedimento.${impide}`) : undefined,
    },
  );
}

const mesaDe = (partida: Partida): Reunion | undefined => propio(partida)?.reuniones?.mesa;

/** Abre la ventana de la reunión en marcha (o la trae delante). */
export function abrirReunion({ partida, decidir }: OpcionesReunion): void {
  const mesa = mesaDe(partida);
  if (!mesa || ventana?.abierta) return;
  const con = conQuien(mesa.con, nombrePais);
  let personaje: Personaje | null = null;
  const escena = el('div', { class: 'reunion__escena' });
  const datos = el('div', { class: 'reunion__datos' });
  const lado = el('aside', { class: 'reunion__persona' }, escena, datos);
  const centro = el('div', { class: 'reunion__centro' });
  let momento: string | null = null;
  const vista = crearVista('reunion', (elemento) => {
    const actual = mesaDe(partida);
    // (Si ya no está, como un ministro cesado, se sigue viendo a quien estaba.)
    personaje = personajeDe(partida, mesa.con) ?? personaje;
    if (!actual || !personaje) {
      ventana?.cerrar();
      return;
    }
    elemento.dataset.fase = actual.fin ? 'fin' : actual.enLaMesa ? 'mesa' : 'conversacion';
    const partes = actual.fin
      ? resultado(partida, personaje, actual, decidir)
      : actual.enLaMesa
        ? mesaDeNegociacion(partida, personaje, actual, {
            decidir,
            repintar: () => vista.actualizar(),
          })
        : conversacion(partida, personaje, actual, decidir);
    // (La sala solo se vuelve a dibujar si ha pasado algo: si no, repetiría el gesto.)
    const ahora = momentoDe(actual);
    if (ahora !== momento) {
      const efecto = momento === null ? 'reunionEmpieza' : sonidoDe(actual);
      if (efecto) sonar(efecto);
      escena.replaceChildren(sala(partida, personaje, actual));
      momento = ahora;
    }
    datos.replaceChildren(...datosDe(partida, personaje, actual));
    centro.replaceChildren(...partes.filter((x): x is Node => x instanceof Node));
    if (!lado.parentElement) elemento.append(lado, centro);
    ventana?.encajar();
  });
  ventana = abrirVentana({
    id: 'reunion',
    titulo: t(`${v}.titulo`, { con }),
    icono: 'mesa-redonda',
    ancho: 960,
    contenido: [vista.elemento],
    alCerrar: () => {
      ventana = null;
    },
  });
}
