/**
 * Ejército › Servicios secretos › Contraespionaje (Fase 60): lo que se protege el país, los agentes de otros países que se han
 * descubierto y qué se hace con ellos, los presos de los dos lados y los últimos ataques.
 */
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares } from '../compartido/formato';
import { icono } from '../av/iconos';
import { t } from '../i18n';
import type { AccionContraespionaje } from '../sim/decidir-contraespionaje';
import {
  comoSeProtege,
  conPresos,
  ofensaDe,
  preverPresos,
  preverSalidaRed,
  SALIDAS_RED,
  type QuePresos,
  type RedAjena,
  type SalidaRed,
} from '../sim/contraespionaje';
import { agentesLibres } from '../sim/secretos';
import { sonar } from './componentes/sonidos';
import { bandera, type OpcionesDiplomacia } from './diplomacia-vista';
import { el } from './dom';
import { boton, cifra, cifras, nota, porCiento, titulo } from './gobierno-piezas';
import { conSigno, nombrePais, titularDe } from './hechos-vista';
import { cuantosAgentes } from './nombres-secretos';
import { contador, crearSecretos, type ContextoSecreto } from './secretos-vista';
import type { VistaRefrescable } from './vista-refrescable';
import './estilos/tiendas.css';

const v = 'juego.secretos.contra';
type Contexto = ContextoSecreto & { responder: (accion: AccionContraespionaje) => void };
const ATAQUES_VISTOS = new Set(['ataqueSecreto', 'ataqueEvitado', 'redDescubierta']);

export const vistaContraespionaje = (opciones: OpcionesDiplomacia): VistaRefrescable =>
  crearSecretos(opciones, 'contra', (x) => {
    const contexto: Contexto = {
      ...x,
      responder: (accion) => {
        opciones.decidir({ tipo: 'secretos', accion });
        x.repintar();
      },
    };
    const ajenas = x.suyo.ajenas ?? [];
    const vigiladas = ajenas.filter((r) => r.vigilada);
    return [
      ...ajenas.filter((r) => r.hasta).map((r) => elHallazgo(contexto, r)),
      loQueProtege(contexto),
      ...(vigiladas.length ? [lasVigiladas(contexto, vigiladas)] : []),
      ...(conPresos(x.suyo).length ? [losPresos(contexto)] : []),
      losUltimos(contexto),
    ];
  });

// ── Agentes descubiertos ──

function carta(contexto: Contexto, red: RedAjena, salida: SalidaRed): HTMLElement {
  const { partida, pais, responder } = contexto;
  const c = `${v}.hallazgo`;
  const p = preverSalidaRed(partida, pais, red, salida);
  const b = boton(
    '',
    () => {
      sonar(salida === 'detener' ? 'celda' : 'boton');
      responder({ ajena: { id: red.id, salida } });
    },
    {
      class: 'tiendas__salida',
      'data-foco': `ajena-${red.id}-${salida}`,
      ...(p.no ? { disabled: '', title: t(`${c}.no`, { n: String(p.ocupa ?? 0) }) } : {}),
    },
  );
  const linea = (texto: string, tono?: 'bien' | 'mal'): HTMLElement =>
    el('small', tono ? { 'data-tono': tono } : {}, texto);
  const numero = (que: 'relacion' | 'imagen' | 'popularidad'): HTMLElement[] =>
    p[que] ? [linea(t(`${c}.${que}`, { n: conSigno(p[que]) }), p[que] > 0 ? 'bien' : 'mal')] : [];
  b.append(
    el('strong', {}, t(`${c}.${salida}.nombre`)),
    linea(t(`${c}.${salida}.que`)),
    ...numero('popularidad'),
    ...numero('imagen'),
    ...numero('relacion'),
    ...(p.pierde ? [linea(t(`${c}.pierde`, { n: porCiento(p.pierde) }), 'mal')] : []),
    ...(p.presos ? [linea(t(`${c}.presos`, { n: String(p.presos) }), 'bien')] : []),
    ...(p.contactos ? [linea(t(`${c}.contactos`, { n: String(p.contactos) }), 'bien')] : []),
    ...(p.ocupa ? [linea(t(`${c}.ocupa`, { n: String(p.ocupa) }))] : []),
    ...(p.fuga ? [linea(t(`${c}.fuga`, { n: porCiento(p.fuga) }), 'mal')] : []),
    ...(p.responde ? [linea(t(`${c}.responde`, { n: porCiento(p.responde) }))] : []),
  );
  return b;
}
function elHallazgo(contexto: Contexto, red: RedAjena): HTMLElement {
  const c = `${v}.hallazgo`;
  return el(
    'section',
    { class: 'banco__panel secretos__caso', 'data-parte': 'hallazgo' },
    titulo(t(`${c}.titulo`, { agentes: cuantosAgentes(red.agentes), pais: nombrePais(red.de) })),
    nota(t(`${c}.nota`, { fecha: formatearFechaLarga(red.hasta!) })),
    el(
      'div',
      { class: 'tiendas__salidas' },
      ...SALIDAS_RED.map((salida) => carta(contexto, red, salida)),
    ),
  );
}

// ── Lo que se protege ──

function loQueProtege({ partida, pais, suyo, ordenar }: Contexto): HTMLElement {
  const c = `${v}.protege`;
  const p = comoSeProtege(partida, pais);
  const libres = agentesLibres(suyo);
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'protege' },
    titulo(t(`${c}.titulo`)),
    nota(t(`${c}.nota`)),
    el(
      'div',
      { class: 'secretos__mandar' },
      contador(suyo.casa, suyo.casa + libres, (n) => ordenar({ casa: n }), 'casa'),
      el('span', {}, t(`${c}.libres`, { n: String(libres) })),
    ),
    cifras(
      cifra(t(`${c}.descubrir`), porCiento(p.descubrir), undefined, t(`${c}.descubrirQue`)),
      cifra(t(`${c}.autor`), porCiento(p.autor), undefined, t(`${c}.autorQue`)),
      cifra(t(`${c}.frena`), `−${porCiento(p.frena)}`, undefined, t(`${c}.frenaQue`)),
    ),
  );
}

// ── Los que se vigilan ──

function lasVigiladas({ responder }: Contexto, redes: readonly RedAjena[]): HTMLElement {
  const c = `${v}.vigiladas`;
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'vigiladas' },
    titulo(t(`${c}.titulo`), redes.length),
    nota(t(`${c}.nota`)),
    el(
      'ul',
      { class: 'secretos__operaciones' },
      ...redes.map((red) => {
        const hacer = (salida: SalidaRed): HTMLElement =>
          boton(
            t(`${v}.hallazgo.${salida}.nombre`),
            () => {
              sonar(salida === 'detener' ? 'celda' : 'boton');
              responder({ ajena: { id: red.id, salida } });
            },
            { class: 'boton boton--pequeno', 'data-foco': `vigilada-${red.id}-${salida}` },
          );
        const nombre = el(
          'span',
          { class: 'secretos__icono' },
          bandera(red.de),
          el('strong', {}, nombrePais(red.de)),
          el('span', {}, cuantosAgentes(red.agentes)),
        );
        nombre.prepend(icono('ojo'));
        return el(
          'li',
          {},
          nombre,
          el('span', { class: 'gob__acciones' }, hacer('expulsar'), hacer('detener')),
        );
      }),
    ),
  );
}

// ── Los presos ──

function losPresos({ partida, pais, suyo, responder }: Contexto): HTMLElement {
  const c = `${v}.presos`;
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'presos' },
    titulo(t(`${c}.titulo`)),
    nota(t(`${c}.nota`)),
    el(
      'ul',
      { class: 'secretos__operaciones' },
      ...conPresos(suyo).map((con) => {
        const aqui = suyo.presos?.[con]?.cuantos ?? 0;
        const alli = suyo.detenidos?.[con]?.cuantos ?? 0;
        const quiza = (que: QuePresos): HTMLElement[] => {
          const p = preverPresos(partida, pais, con, que);
          if (p.no === 'nadie') return [];
          return [
            boton(
              t(`${c}.${que}`, { coste: dolares(p.coste) }),
              () => {
                sonar('firmaAcuerdo');
                responder({ presos: { con, que } });
              },
              {
                class: 'boton boton--pequeno',
                'data-foco': `presos-${con}-${que}`,
                title: p.no
                  ? t(`${c}.no.${p.no}`)
                  : [
                      ...(p.relacion
                        ? [t(`${v}.hallazgo.relacion`, { n: conSigno(p.relacion) })]
                        : []),
                      t(`${v}.hallazgo.popularidad`, { n: conSigno(p.popularidad) }),
                    ].join(' · '),
                ...(p.no ? { disabled: '' } : {}),
              },
            ),
          ];
        };
        const nombre = el(
          'span',
          { class: 'secretos__icono' },
          bandera(con),
          el('strong', {}, nombrePais(con)),
          el(
            'span',
            {},
            [
              ...(aqui ? [t(`${c}.aqui`, { n: String(aqui) })] : []),
              ...(alli ? [t(`${c}.alli`, { n: String(alli) })] : []),
            ].join(' · '),
          ),
        );
        nombre.prepend(icono('esposas'));
        return el(
          'li',
          { 'data-pais': con },
          nombre,
          el(
            'span',
            { class: 'gob__acciones' },
            ...(aqui && alli ? quiza('canje') : [...quiza('traer'), ...quiza('soltar')]),
          ),
        );
      }),
    ),
  );
}

// ── Lo último ──

function losUltimos({ partida, pais, estado }: Contexto): HTMLElement {
  const c = `${v}.ultimos`;
  const lista = (estado.historial ?? []).filter((h) => ATAQUES_VISTOS.has(h.tipo)).slice(-6);
  const conMotivo = Object.keys(estado.secretos.ofensas ?? {}).filter((x) =>
    ofensaDe(partida, pais, x),
  );
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'ultimos' },
    titulo(t(`${c}.titulo`)),
    ...(conMotivo.length
      ? [nota(t(`${c}.motivo`, { paises: conMotivo.map(nombrePais).join(', ') }))]
      : []),
    lista.length
      ? el(
          'ul',
          { class: 'secretos__ultimos' },
          ...[...lista]
            .reverse()
            .map((h) =>
              el(
                'li',
                {},
                el('time', { datetime: h.fecha }, formatearFechaLarga(h.fecha)),
                el('span', {}, titularDe(h)),
              ),
            ),
        )
      : nota(t(`${c}.ninguno`)),
  );
}
