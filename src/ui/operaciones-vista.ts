/**
 * Ejército › Servicios secretos › Operaciones (Fase 60): lo que se prepara a escondidas en otro país o en el propio, con la
 * probabilidad de que salga bien y la de que se descubra; y lo que se contesta cuando se descubre.
 */
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares } from '../compartido/formato';
import { icono, type NombreIcono } from '../av/iconos';
import { t } from '../i18n';
import {
  COMO_OPERACION,
  DENTRO,
  esDentro,
  FUERA,
  preverOperacion,
  preverRespuesta,
  probabilidades,
  requisitos,
  RESPUESTAS_CASO,
  type CasoSecreto,
  type ComoOperacion,
  type DanoSecreto,
  type LoQueSeGana,
  type OperacionSecreta,
  type RespuestaCaso,
  type TipoOperacion,
} from '../sim/operaciones-secretas';
import type { AccionOperacion } from '../sim/decidir-operaciones';
import { relacionesDe } from '../sim/relaciones';
import { agentesLibres, contactosEn } from '../sim/secretos';
import { elPais } from './acciones-diplomacia-vista';
import { sonar } from './componentes/sonidos';
import { bandera, elMirado, type OpcionesDiplomacia } from './diplomacia-vista';
import { el } from './dom';
import { boton, cambioPorCiento, cifra, cifras, nota, porCiento, titulo } from './gobierno-piezas';
import { conSigno, nombrePais } from './hechos-vista';
import { nombreOperacion } from './nombres-secretos';
import { barraSecreta, crearSecretos, type ContextoSecreto } from './secretos-vista';
import type { VistaRefrescable } from './vista-refrescable';
import './estilos/industria.css';
import './estilos/tiendas.css';

const v = 'juego.secretos.operaciones';
export const ICONO_OPERACION: Record<TipoOperacion, NombreIcono> = {
  sobornar: 'saco',
  desacreditar: 'bulo',
  financiarOposicion: 'megafono',
  robarTecnologia: 'chip',
  sabotear: 'mecha',
  ciberatacar: 'candado-roto',
  vigilarOposicion: 'prismaticos',
  desacreditarOposicion: 'microfono',
  callarPrensa: 'silencio',
};
let mirada: {
  partida: string;
  dentro: boolean;
  tipo: Partial<Record<'fuera' | 'dentro', TipoOperacion>>;
  como: ComoOperacion;
} = { partida: '', dentro: false, tipo: {}, como: 'normal' };
/** Lo que se mira al abrir la pestaña. */
export const mirarOperacion = (tipo: TipoOperacion): void => {
  mirada.dentro = esDentro(tipo);
  mirada.tipo = { ...mirada.tipo, [mirada.dentro ? 'dentro' : 'fuera']: tipo };
};
/** En el propio país o en otro (el que se mira en la diplomacia). */
export const mirarDentro = (dentro: boolean): void => {
  mirada.dentro = dentro;
};
export const seMiraDentro = (): boolean => mirada.dentro;
type Contexto = ContextoSecreto & { lanzar: (accion: AccionOperacion) => void };

const crearOperaciones = (
  opciones: OpcionesDiplomacia,
  partes: (contexto: Contexto) => HTMLElement[],
): VistaRefrescable =>
  crearSecretos(opciones, 'operaciones', (x) => {
    if (mirada.partida !== x.partida.id)
      mirada = { ...mirada, partida: x.partida.id, tipo: {}, como: 'normal' };
    return partes({
      ...x,
      lanzar: (accion) => {
        opciones.decidir({ tipo: 'secretos', accion });
        x.repintar();
      },
    });
  });
/** Las de un país (o las de dentro del propio): lo que hay en marcha allí, y una nueva. */
export const vistaOperaciones = (opciones: OpcionesDiplomacia): VistaRefrescable =>
  crearOperaciones(opciones, (contexto) => {
    const { partida, pais, suyo } = contexto;
    const con = elMirado(contexto, relacionesDe(partida, pais));
    const a = mirada.dentro ? pais : con;
    return [
      ...(suyo.casos ?? []).filter((x) => x.a === a).map((caso) => elCaso(contexto, caso)),
      ...enMarcha(contexto, a),
      cualHacer(contexto, con),
    ];
  });
/** Todas las que hay en marcha y lo que se ha descubierto. */
export const vistaEnMarcha = (opciones: OpcionesDiplomacia): VistaRefrescable =>
  crearOperaciones(opciones, (contexto) => {
    const partes = [
      ...(contexto.suyo.casos ?? []).map((caso) => elCaso(contexto, caso)),
      ...enMarcha(contexto),
    ];
    return partes.length
      ? partes
      : [
          el(
            'section',
            { class: 'banco__panel', 'data-parte': 'nada' },
            titulo(t(`${v}.marcha.titulo`)),
            nota(t(`${v}.marcha.nada`)),
          ),
        ];
  });

const conIcono = (tipo: TipoOperacion, ...hijos: (HTMLElement | string)[]): HTMLElement => {
  const e = el('span', { class: 'secretos__icono' }, ...hijos);
  e.prepend(icono(ICONO_OPERACION[tipo]));
  return e;
};
const puntos = (n: number): string => (n ? conSigno(n) : '0');

// ── Lo que se ha descubierto ──

function loQueDana({ relacion, imagen, popularidad }: DanoSecreto): string {
  return [
    ...(relacion ? [t(`${v}.dano.relacion`, { n: puntos(relacion) })] : []),
    ...(imagen ? [t(`${v}.dano.imagen`, { n: puntos(imagen) })] : []),
    t(`${v}.dano.popularidad`, { n: puntos(popularidad) }),
  ].join(' · ');
}
function elCaso({ partida, pais, lanzar }: Contexto, caso: CasoSecreto): HTMLElement {
  const c = `${v}.caso`;
  const una = (que: RespuestaCaso): HTMLElement => {
    const p = preverRespuesta(partida, pais, caso, que);
    const b = boton(
      '',
      () => {
        sonar('boton');
        lanzar({ caso: { id: caso.id, que } });
      },
      { class: 'tiendas__salida', 'data-foco': `caso-${caso.id}-${que}` },
    );
    const linea = (texto: string, tono?: 'bien' | 'mal'): HTMLElement =>
      el('small', tono ? { 'data-tono': tono } : {}, texto);
    b.append(
      el('strong', {}, t(`${c}.${que}.nombre`)),
      linea(t(`${c}.${que}.que`)),
      ...(p.creen === undefined
        ? [linea(loQueDana(p.dano), 'mal')]
        : [
            linea(t(`${c}.creen`, { n: porCiento(p.creen), dano: loQueDana(p.dano) })),
            linea(t(`${c}.noCreen`, { dano: loQueDana(p.siNo!) }), 'mal'),
          ]),
      ...(p.vuelven ? [linea(t(`${c}.vuelven`, { n: String(p.vuelven) }), 'bien')] : []),
      ...(p.nivel
        ? [linea(t(`${c}.nivel`, { n: puntos(p.nivel), meses: String(p.parada) }), 'mal')]
        : []),
      ...(p.responde ? [linea(t(`${c}.responde`, { n: porCiento(p.responde) }))] : []),
    );
    return b;
  };
  return el(
    'section',
    { class: 'banco__panel secretos__caso', 'data-parte': 'caso' },
    titulo(
      t(`${c}.titulo${esDentro(caso.tipo) ? 'Dentro' : ''}`, {
        que: nombreOperacion(caso.tipo),
        pais: nombrePais(caso.a),
      }),
    ),
    nota(
      [
        t(`${c}.nota`, { fecha: formatearFechaLarga(caso.hasta) }),
        ...(caso.agentes ? [t(`${c}.detenidos`, { n: String(caso.agentes) })] : []),
      ].join(' '),
    ),
    el('div', { class: 'tiendas__salidas' }, ...RESPUESTAS_CASO.map(una)),
  );
}

// ── Lo que está en marcha ──

function enMarcha({ partida, pais, suyo, lanzar }: Contexto, solo?: string): HTMLElement[] {
  const suyas = (suyo.operaciones ?? []).filter((x) => !solo || x.a === solo);
  const efectos = (suyo.efectos ?? []).filter((x) => !solo || x.a === solo);
  if (!suyas.length && !efectos.length) return [];
  const m = `${v}.marcha`;
  const dia = (fecha: string): number => Date.parse(fecha);
  const una = (o: OperacionSecreta): HTMLElement => {
    const hecho =
      (dia(partida.fecha) - dia(o.desde)) / Math.max(1, dia(o.hasta) - dia(o.desde)) || 0;
    const p = probabilidades(partida, pais, o.tipo, o.a, o.como);
    return el(
      'li',
      { 'data-operacion': o.tipo },
      conIcono(
        o.tipo,
        el('strong', {}, nombreOperacion(o.tipo)),
        ...(o.a === pais ? [] : [bandera(o.a), el('span', {}, nombrePais(o.a))]),
      ),
      barraSecreta(100 * Math.min(1, hecho)),
      el(
        'small',
        {},
        [
          t(`${m}.acaba`, { fecha: formatearFechaLarga(o.hasta) }),
          t(`${m}.suerte`, {
            ...{ sale: porCiento(p.sale), descubre: porCiento(p.descubre) },
            agentes: String(o.agentes),
          }),
        ].join(' · '),
      ),
      boton(t(`${m}.dejar`), () => lanzar({ dejar: o.id }), {
        class: 'boton boton--pequeno',
        'data-foco': `dejar-${o.id}`,
        title: t(`${m}.dejarQue`),
      }),
    );
  };
  return [
    el(
      'section',
      { class: 'banco__panel', 'data-parte': 'marcha' },
      titulo(t(`${m}.titulo`)),
      el(
        'ul',
        { class: 'secretos__operaciones' },
        ...suyas.map(una),
        ...efectos.map((x) =>
          el(
            'li',
            { 'data-efecto': x.tipo },
            conIcono(
              x.tipo,
              el('strong', {}, nombreOperacion(x.tipo)),
              ...(x.a === pais ? [] : [bandera(x.a), el('span', {}, nombrePais(x.a))]),
            ),
            el(
              'small',
              { 'data-tono': 'bien' },
              t(`${m}.efecto`, { fecha: formatearFechaLarga(x.hasta) }),
            ),
          ),
        ),
      ),
    ),
  ];
}

// ── Una nueva ──

const pastilla = (texto: string, puesta: boolean, alPulsar: () => void, foco: string) =>
  boton(texto, alPulsar, {
    class: 'industria__candidato',
    'aria-pressed': String(puesta),
    'data-foco': foco,
  });
function cualHacer(contexto: Contexto, con: string): HTMLElement {
  const { partida, pais, suyo, repintar, lanzar } = contexto;
  const { dentro, como } = mirada;
  const lista = dentro ? DENTRO : FUERA;
  const tipo = mirada.tipo[dentro ? 'dentro' : 'fuera'] ?? lista[0]!;
  const a = dentro ? pais : con;
  const p = preverOperacion(partida, pais, { tipo, a, como });
  const mirar = (cambia: () => void) => (): void => {
    sonar('pestana');
    cambia();
    repintar();
  };
  const hay = contactosEn(partida, pais, a);
  const carta = (x: TipoOperacion): HTMLElement => {
    const { contactos, agentes } = requisitos(x);
    const b = boton(
      '',
      mirar(() => mirarOperacion(x)),
      {
        class: 'secretos__operacion',
        'aria-pressed': String(x === tipo),
        'data-foco': `operacion-${x}`,
      },
    );
    b.append(
      conIcono(x, el('strong', {}, nombreOperacion(x))),
      el('small', {}, t(`${v}.tipos.${x}.que`)),
      el(
        'em',
        {},
        ...(contactos
          ? [
              el(
                'span',
                hay < contactos ? { 'data-tono': 'mal' } : {},
                t(`${v}.pideContactos`, { n: String(contactos) }),
              ),
              ' · ',
            ]
          : []),
        el('span', {}, t(`${v}.pideAgentes`, { n: String(agentes) })),
      ),
    );
    return b;
  };
  const m = `${v}.nueva`;
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'nueva' },
    titulo(t(`${m}.titulo`)),
    nota(t(`${m}.nota`)),
    ...(dentro
      ? [nota(t(`${m}.dentroQue`))]
      : [
          elPais(contexto, con),
          nota(
            t(`${m}.contactos`, {
              ...{ pais: nombrePais(con), n: porCiento(hay / 100) },
              libres: String(agentesLibres(suyo)),
            }),
          ),
        ]),
    el('div', { class: 'secretos__cartas' }, ...lista.map(carta)),
    el('h5', {}, t(`${m}.como`)),
    el(
      'div',
      { class: 'industria__candidatos' },
      ...COMO_OPERACION.map((x) =>
        pastilla(
          t(`${v}.como.${x}`),
          x === como,
          mirar(() => (mirada.como = x)),
          `como-${x}`,
        ),
      ),
    ),
    el(
      'div',
      { class: 'industria__previsto', 'data-parte': 'prevision' },
      cifras(
        cifra(t(`${m}.sale`), porCiento(p.sale), p.sale >= 0.5 ? 'bien' : 'mal', t(`${m}.saleQue`)),
        cifra(
          t(`${m}.descubre`),
          porCiento(p.descubre),
          p.descubre >= 0.2 ? 'mal' : undefined,
          t(`${m}.descubreQue`),
        ),
        cifra(t(`${m}.coste`), dolares(p.coste)),
        cifra(
          t(`${m}.tarda`),
          t(`${m}.meses${p.meses === 1 ? 'Uno' : ''}`, { n: String(p.meses) }),
        ),
      ),
      el('p', { 'data-tono': 'bien' }, t(`${m}.gana`, { que: describirLoQueGana(p.gana, a) })),
      el(
        'p',
        { 'data-tono': 'mal' },
        t(`${m}.pierde`, { dano: loQueDana(p.dano) }) +
          (p.responde ? ` ${t(`${m}.responde`, { n: porCiento(p.responde) })}` : ''),
      ),
    ),
    p.no
      ? nota(
          t(`${m}.no.${p.no}`, {
            ...{ n: String(requisitos(tipo).contactos), agentes: String(p.agentes) },
            fecha: p.hasta ? formatearFechaLarga(p.hasta) : '',
          }),
        )
      : null,
    el(
      'div',
      { class: 'gob__acciones' },
      boton(
        t(`${m}.empezar`, { coste: dolares(p.coste) }),
        () => {
          sonar('operacionEnMarcha');
          lanzar({ operacion: { tipo, a, como } });
        },
        { class: 'boton', 'data-foco': 'empezar', ...(p.no ? { disabled: '' } : {}) },
      ),
    ),
  );
}
/** Lo que se ganaría, en una frase. */
export function describirLoQueGana(g: LoQueSeGana, a: string): string {
  const q = `${v}.gana`;
  const pais = nombrePais(a);
  const partes: string[] = [];
  const di = (que: string, datos: Record<string, string> = {}): void => {
    partes.push(t(`${q}.${que}`, { pais, ...datos }));
  };
  if (g.ventaja) di('ventaja');
  if (g.suya)
    di(g.suya[0] === g.suya[1] ? 'suyaUna' : 'suya', {
      ...{ min: puntos(g.suya[0]), max: puntos(g.suya[1]) },
    });
  if (g.cede) di('cede');
  if (g.cae !== undefined) di('cae', { n: porCiento(g.cae), relacion: puntos(g.relacion ?? 0) });
  if (g.alAno !== undefined) di('alAno', { dinero: dolares(g.alAno) });
  if (g.vende) {
    di('dano');
    if (g.clientes?.length)
      di('vende', { n: cambioPorCiento(g.vende), paises: enLista(g.clientes.map(nombrePais)) });
  }
  if (g.contactos) di('contactos', { n: String(g.contactos) });
  if (g.votos) di('votos', { n: cambioPorCiento(g.votos) });
  if (g.protestas) di('protestas', { n: cambioPorCiento(g.protestas) });
  if (g.propia) di('propia', { n: puntos(g.propia) });
  if (g.noticias) di('noticias', { n: cambioPorCiento(g.noticias) });
  if (g.dura) di('dura', { n: String(g.dura) });
  return partes.join(' ');
}
const enLista = (nombres: string[]): string =>
  new Intl.ListFormat('es', { type: 'conjunction' }).format(nombres);
