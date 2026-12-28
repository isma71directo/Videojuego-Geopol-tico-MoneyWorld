/**
 * Economía › Trabajo › Huelgas (tarea f38-t2): las convocadas, con lo que pararían y lo que se puede hacer antes (ceder,
 * reunirse con los sindicatos, servicios mínimos, campaña de opinión o prohibirla), y las últimas que ha habido.
 */
import { escenaHuelga } from '../av/escena-huelga';
import { icono, type NombreIcono } from '../av/iconos';
import { diasEntre, formatearFechaLarga } from '../compartido/fechas';
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import {
  conDatos,
  probabilidadAlMes,
  type Acontecimiento,
  type PaisConDatos,
} from '../sim/acontecimientos';
import config from '../sim/config/huelgas.json';
import { sumarDias } from '../sim/efectos';
import type { AccionGobierno } from '../sim/gobierno';
import {
  huelgasDe,
  loQuePara,
  preverCampana,
  preverCeder,
  preverDano,
  preverProhibir,
  riesgoDeAnular,
  type DecisionHuelga,
  type Huelga,
} from '../sim/huelgas';
import type { Partida } from '../sim/partida';
import { opinionDe, personajeDe } from '../sim/personajes';
import { botonReunirse } from './citar-vista';
import { crearDeslizador } from './componentes/deslizador';
import { sonar } from './componentes/sonidos';
import type { DecisionPendiente } from './cuadro-mando';
import { el, type Hijo } from './dom';
import { boton, cifra, nota, porCiento, puntos, titulo } from './gobierno-piezas';
import { titularDe } from './hechos-vista';
import { nombreDeHuelga } from './nombres-huelgas';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/gobierno.css';
import './estilos/huelgas.css';
import './estilos/poblacion.css';

const h = 'juego.huelgas';
/** Cómo suena cada decisión. */
const SONIDOS = { ceder: 'accionHecha', campana: 'campana', prohibir: 'desacuerdo' } as const;
/** Cuántas de las últimas se enseñan. */
const ULTIMAS = 6;

export interface OpcionesHuelgas {
  partida: Partida;
  decidir: (accion: AccionGobierno) => void;
}

/** Las convocadas, para «Decisiones pendientes». */
export const huelgasPendientes = (partida: Partida): DecisionPendiente[] =>
  huelgasDe(partida.paises[partida.jugador.paisId]).map(({ fecha, alcance }) => ({
    desde: fecha,
    texto: nombreDeHuelga(alcance),
  }));

function lasCifras(partida: Partida, estado: PaisConDatos): HTMLElement {
  const sindicatos = personajeDe(partida, 'sindicatos');
  const opinion = sindicatos ? opinionDe(partida, sindicatos) : null;
  const alMes = probabilidadAlMes('huelga', partida.jugador.paisId, estado);
  const alAnio = 1 - (1 - alMes) ** 12;
  const sobreCien = (n: number): string =>
    t('juego.laboral.sobreCien', { n: String(Math.round(n)) });
  return el(
    'ul',
    { class: 'gob__cifras poblacion__cifras' },
    cifra(t(`${h}.cifras.fuerza`), sobreCien(estado.laboral?.sindical ?? 0)),
    opinion === null
      ? null
      : cifra(
          t(`${h}.cifras.opinion`),
          sobreCien(opinion),
          opinion < 40 ? 'mal' : opinion > 60 ? 'bien' : undefined,
        ),
    cifra(t(`${h}.cifras.riesgo`), porCiento(alAnio), alAnio > 0.4 ? 'mal' : undefined),
  );
}

/** Lo que se puede hacer: qué es, lo que cuesta y su botón. */
function opcion(
  id: string,
  dibujo: NombreIcono,
  texto: string,
  accion: HTMLElement | null,
): HTMLElement {
  return el(
    'li',
    { 'data-opcion': id },
    icono(dibujo),
    el('div', {}, el('strong', {}, t(`${h}.opciones.${id}.nombre`)), el('span', {}, texto)),
    accion,
  );
}

function lasOpciones(
  { decidir }: OpcionesHuelgas,
  estado: PaisConDatos,
  huelga: Huelga,
): HTMLElement {
  const { id } = huelga;
  const hacer = (haz: 'ceder' | 'campana' | 'prohibir'): HTMLElement =>
    boton(
      t(`${h}.opciones.${haz}.boton`),
      () => {
        sonar(SONIDOS[haz]);
        decidir({ tipo: 'huelga', id, decision: { haz } });
      },
      { 'data-foco': `${haz}-${id}` },
    );
  const cede = preverCeder(estado, huelga);
  const campana = preverCampana(estado, huelga);
  const prohibe = preverProhibir(estado, huelga);
  return el(
    'ul',
    { class: 'huelga__opciones' },
    opcion(
      'reunirse',
      'mesa-redonda',
      t(`${h}.opciones.reunirse.texto`),
      botonReunirse('sindicatos'),
    ),
    opcion(
      'ceder',
      'apreton',
      t(`${h}.opciones.ceder.${cede.como}`, {
        dinero: dolares(cede.dinero),
        puntos: puntos(cede.popularidad),
      }),
      hacer('ceder'),
    ),
    opcion(
      'campana',
      'megafono',
      huelga.campana
        ? t(`${h}.opciones.campana.${huelga.campana}`)
        : t(`${h}.opciones.campana.texto`, {
            dinero: dolares(campana.dinero),
            bien: porCiento(campana.bien),
          }),
      huelga.campana ? null : hacer('campana'),
    ),
    opcion(
      'prohibir',
      'esposas',
      t(`${h}.opciones.prohibir.texto`, {
        puntos: puntos(prohibe.popularidad),
        sigue: porCiento(prohibe.sigue),
      }),
      hacer('prohibir'),
    ),
  );
}

/** Lo que pasaría si fuera hoy, con unos servicios mínimos. */
function loQuePasaria(estado: PaisConDatos, huelga: Huelga): Hijo[] {
  const para = loQuePara(huelga);
  const { dinero, popularidad } = preverDano(estado, huelga);
  const barra = el('div', { class: 'huelga__barra', 'aria-hidden': 'true' }, el('i'), el('b'));
  barra.style.setProperty('--apoyo', `${100 * huelga.apoyo}%`);
  barra.style.setProperty('--para', `${100 * para}%`);
  return [
    barra,
    el(
      'ul',
      { class: 'gob__cifras huelga__cifras' },
      cifra(t(`${h}.sigue`), porCiento(huelga.apoyo)),
      cifra(t(`${h}.para`), porCiento(para)),
      cifra(t(`${h}.dano`), dolares(dinero), 'mal'),
      cifra(t(`${h}.popularidad`), puntos(popularidad), 'mal'),
    ),
  ];
}

function unaHuelga(
  opciones: OpcionesHuelgas,
  estado: PaisConDatos,
  huelga: Huelga,
  alMover: (mueve: boolean) => void,
): HTMLElement {
  const { partida, decidir } = opciones;
  const { id, fecha, dias, alcance, motivo, prohibida } = huelga;
  const quedan = diasEntre(partida.fecha, fecha);
  const acaba = sumarDias(fecha, dias - 1);
  const efecto = el('div', { class: 'huelga__efecto' }, ...loQuePasaria(estado, huelga));
  const aviso = el('p', { class: 'gob__nota', 'data-tono': 'mal' });
  const avisar = (nivel: number): void => {
    const riesgo = riesgoDeAnular(estado, nivel);
    aviso.textContent = riesgo > 0 ? t(`${h}.servicios.anula`, { parte: porCiento(riesgo) }) : '';
    aviso.hidden = riesgo <= 0;
  };
  avisar(huelga.servicios);
  const decidirNivel = (decision: DecisionHuelga): void =>
    decidir({ tipo: 'huelga', id, decision });
  const servicios = crearDeslizador({
    etiqueta: t(`${h}.servicios.nombre`),
    ayuda: t(`${h}.servicios.ayuda`),
    min: 0,
    max: config.servicios.maximo,
    paso: 0.05,
    valor: huelga.servicios,
    formato: porCiento,
    alCambiar: (nivel) => {
      alMover(true);
      avisar(nivel);
      efecto.replaceChildren(...(loQuePasaria(estado, { ...huelga, servicios: nivel }) as Node[]));
    },
    alSoltar: (nivel) => {
      alMover(false);
      decidirNivel({ haz: 'servicios', nivel });
    },
  });
  servicios.control.dataset.foco = `servicios-${id}`;
  return el(
    'article',
    { class: 'huelga', 'data-huelga': alcance, 'data-prohibida': prohibida ? '' : undefined },
    el(
      'header',
      {},
      icono('megafono'),
      el(
        'div',
        {},
        el('h4', {}, nombreDeHuelga(alcance)),
        el(
          'p',
          {},
          dias > 1
            ? t(`${h}.del`, {
                // (El año, solo una vez si es el mismo.)
                desde: formatearFechaLarga(fecha).replace(` de ${acaba.slice(0, 4)}`, ''),
                hasta: formatearFechaLarga(acaba),
              })
            : formatearFechaLarga(fecha),
        ),
      ),
      el(
        'strong',
        { class: 'huelga__quedan' },
        t(`${h}.quedan.${quedan <= 0 ? 'hoy' : quedan === 1 ? 'uno' : 'n'}`, { n: quedan }),
      ),
    ),
    escenaHuelga({
      pais: partida.jugador.paisId,
      alcance,
      apoyo: huelga.apoyo,
      convocada: true,
      ...(prohibida ? { prohibida } : {}),
    }),
    el('p', { class: 'huelga__motivo' }, t(`${h}.motivos.${motivo}`)),
    efecto,
    servicios.elemento,
    aviso,
    prohibida ? nota(t(`${h}.prohibida`)) : lasOpciones(opciones, estado, huelga),
  );
}

const esDeHuelga = ({ tipo }: Acontecimiento): boolean =>
  tipo === 'huelga' || tipo === 'huelgaDesconvocada';

function lasUltimas(estado: PaisConDatos): HTMLElement | null {
  const hechos = (estado.historial ?? []).filter(esDeHuelga).slice(-ULTIMAS).reverse();
  if (hechos.length === 0) return null;
  return el(
    'section',
    { class: 'panel-pais__bloque' },
    titulo(t(`${h}.ultimas`)),
    el(
      'ul',
      { class: 'huelga__ultimas' },
      ...hechos.map((x) =>
        el(
          'li',
          { 'data-tipo': x.tipo },
          icono(x.tipo === 'huelga' ? 'megafono' : 'apreton'),
          el(
            'div',
            {},
            el('strong', {}, titularDe(x)),
            el(
              'span',
              {},
              [
                formatearFechaLarga(x.fecha),
                x.tipo === 'huelga' && x.huelga
                  ? t(`${h}.siguieron`, { parte: porCiento(x.huelga.apoyo) })
                  : '',
              ]
                .filter(Boolean)
                .join(' · '),
            ),
          ),
        ),
      ),
    ),
  );
}

export function vistaHuelgas(opciones: OpcionesHuelgas): VistaRefrescable {
  const { partida } = opciones;
  let seMueve = false;
  return crearVista('poblacion huelgas', (elemento) => {
    // (Mientras se mueve un mando no se vuelve a pintar.)
    if (seMueve) return;
    const estado = partida.paises[partida.jugador.paisId];
    if (!conDatos(estado)) return;
    const convocadas = huelgasDe(estado);
    elemento.replaceChildren(
      ...[
        lasCifras(partida, estado),
        titulo(t(`${h}.convocadas`), convocadas.length),
        ...(convocadas.length
          ? convocadas.map((x) => unaHuelga(opciones, estado, x, (mueve) => (seMueve = mueve)))
          : [
              nota(t(`${h}.ninguna`)),
              el('div', { class: 'gob__acciones' }, botonReunirse('sindicatos')),
            ]),
        lasUltimas(estado),
      ].filter((x): x is HTMLElement => x !== null),
    );
  });
}
