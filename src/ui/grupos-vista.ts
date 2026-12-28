/**
 * Política › Sociedad › Grupos sociales (tarea f63-t2): los diecisiete grupos del país, de más a menos peso, y
 * lo de cada uno: cuántos son, lo contentos que están y por qué, lo que quieren y lo que hacen.
 */
import { icono } from '../av/iconos';
import { formatearFechaLarga, formatearMes } from '../compartido/fechas';
import { enteros } from '../compartido/formato';
import { t } from '../i18n';
import { conDatos, type PaisConDatos } from '../sim/acontecimientos';
import config from '../sim/config/grupos.json';
import { habitantes } from '../sim/demografia';
import { sumarMeses } from '../sim/efectos';
import { animoDe, HACE, loQueHace, QUE_HACEN, type QueHacen } from '../sim/efectos-grupos';
import {
  GRUPO,
  GRUPOS_SOCIALES,
  mediaDe,
  motivosDelGrupo,
  pesosDe,
  tamanosDe,
  type Grupo,
  type GruposPais,
  loQueQueda,
  type PuntosDeTema,
} from '../sim/grupos';
import type { Partida } from '../sim/partida';
import { graficoLineas } from './componentes/graficos';
import { sonar } from './componentes/sonidos';
import { avisarLineas } from './desplegables';
import { ponerClaseMirada } from './linea-sociedad';
import { el } from './dom';
import { panel } from './fondos-vista';
import { cambioPorCiento, cifra, cifras, nota, porCiento, titulo, tonoDe } from './gobierno-piezas';
import { conSigno } from './hechos-vista';
import { dondeSeDecide, ICONO_GRUPO, loQuePide, nombreGrupo, nombreTema } from './nombres-grupos';
import { nombreMinisterio } from './nombres-gobierno';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/grupos.css';

const v = 'juego.grupos';
const { mal: MAL, bien: BIEN } = config.hacen;

export interface OpcionesGrupos {
  partida: Partida;
  /** Abrir la pestaña del grupo que se acaba de escoger. */
  verGrupo?: () => void;
}
type ConGrupos = PaisConDatos & { grupos: GruposPais };
const conGrupos = (estado: unknown): estado is ConGrupos =>
  conDatos(estado as PaisConDatos) && Boolean((estado as PaisConDatos).grupos);

let mirado: { partida: string; grupo?: Grupo } = { partida: '' };
export function mirarGrupo(partida: Partida, grupo: Grupo): void {
  mirado = { partida: partida.id, grupo };
  ponerClaseMirada('grupo');
}
/** Los grupos del país del jugador, de más a menos peso. */
export function porPeso(partida: Partida): Grupo[] {
  const { paisId } = partida.jugador;
  const estado = partida.paises[paisId];
  if (!conGrupos(estado)) return GRUPOS_SOCIALES;
  const pesos = pesosDe(estado, paisId);
  return [...GRUPOS_SOCIALES].sort((a, b) => pesos[b] - pesos[a]);
}
export const grupoMirado = (partida: Partida): Grupo =>
  (mirado.partida === partida.id ? mirado.grupo : undefined) ?? porPeso(partida)[0]!;

const nivelDe = (contento: number): 'mal' | 'normal' | 'bien' =>
  contento < MAL ? 'mal' : contento > BIEN ? 'bien' : 'normal';
export const tonoDelGrupo = (contento: number): 'bien' | 'mal' | undefined => {
  const nivel = nivelDe(contento);
  return nivel === 'normal' ? undefined : nivel;
};
const puntos = (n: number): string => conSigno(Math.round(n * 10) / 10);

/** La barra de 0 a 100, con su número. */
const barra = (grupo: Grupo, contento: number): HTMLElement =>
  el(
    'span',
    {
      class: 'grupos__barra',
      role: 'img',
      'aria-label': t(`${v}.general.contento`, {
        grupo: nombreGrupo(grupo),
        n: Math.round(contento),
      }),
      'data-nivel': nivelDe(contento),
    },
    el('span', { style: `inline-size: ${contento.toFixed(1)}%` }),
  );

function crear(
  { partida }: OpcionesGrupos,
  clase: string,
  pintar: (estado: ConGrupos, pais: string) => (HTMLElement | null)[],
): VistaRefrescable {
  return crearVista(`banco poblacion grupos ${clase}`, (elemento) => {
    const { paisId } = partida.jugador;
    const estado = partida.paises[paisId];
    elemento.replaceChildren(
      ...(conGrupos(estado) ? pintar(estado, paisId).filter((x) => x !== null) : []),
    );
  });
}

// ── Todos ──

export const vistaGrupos = (opciones: OpcionesGrupos): VistaRefrescable =>
  crear(opciones, 'grupos--todos', (estado, pais) => [
    loQuePiensan(estado, pais),
    laLista(opciones, estado, pais),
  ]);

function loQuePiensan(estado: ConGrupos, pais: string): HTMLElement {
  const g = `${v}.general`;
  const { grupos, popularidad } = estado;
  const media = mediaDe(grupos.contento, pesosDe(estado, pais));
  const desde = media - grupos.base.media;
  const protestas = grupos.hacen?.malestar ?? 0;
  const suman = grupos.notada ?? 0;
  return panel(
    'media',
    titulo(t(`${g}.titulo`)),
    cifras(
      cifra(t(`${g}.media`), `${Math.round(media)} / 100`, tonoDelGrupo(media)),
      cifra(t(`${v}.uno.desde`), t(`${g}.puntos`, { puntos: puntos(desde) }), tonoSi(desde)),
      cifra(t(`${g}.popularidad`), porCiento(popularidad / 100)),
      cifra(
        t(`${g}.suman`),
        t(`${g}.puntos`, { puntos: puntos(suman) }),
        tonoSi(suman),
        t(`${g}.sumanAyuda`),
      ),
      cifra(
        t(`${g}.protestas`),
        cambioPorCiento(protestas),
        tonoSi(-protestas, 0.005),
        t(`${g}.protestasAyuda`),
      ),
    ),
    nota(t(`${g}.ayuda`)),
  );
}
const tonoSi = (n: number, desde = 0.05): 'bien' | 'mal' | undefined =>
  Math.abs(n) < desde ? undefined : tonoDe(n);

function laLista(opciones: OpcionesGrupos, estado: ConGrupos, pais: string): HTMLElement {
  const g = `${v}.general`;
  const { partida, verGrupo } = opciones;
  const cuantos = tamanosDe(estado, pais);
  const total = Math.max(1, habitantes(estado.demografia ?? { h: [1], m: [0] }));
  const { contento, base } = estado.grupos;
  const fila = (grupo: Grupo): HTMLElement => {
    const n = contento[grupo];
    const cambio = n - base.contento[grupo];
    const queja = motivosDelGrupo(partida, pais, grupo).sort((a, b) => suma(a) - suma(b))[0];
    const boton = el(
      'button',
      {
        type: 'button',
        class: 'grupos__fila',
        'data-grupo': grupo,
        'data-foco': `grupo-${grupo}`,
        'aria-label': t(`${g}.ver`, { grupo: nombreGrupo(grupo) }),
      },
      icono(ICONO_GRUPO[grupo]),
      el(
        'span',
        { class: 'grupos__quien' },
        el('strong', {}, nombreGrupo(grupo)),
        el(
          'small',
          {},
          t(`${g}.personas`, {
            n: enteros(cuantos[grupo]),
            parte: enPartes(cuantos[grupo] / total),
          }),
        ),
      ),
      el(
        'small',
        { class: 'grupos__queja' },
        queja && suma(queja) < -0.5 ? t(`${g}.queja`, { tema: nombreTema(queja.tema) }) : '',
      ),
      barra(grupo, n),
      el('b', { class: 'grupos__n', 'data-tono': tonoDelGrupo(n) }, String(Math.round(n))),
      el(
        'small',
        { class: 'grupos__cambio', 'data-tono': tonoSi(cambio, 0.5) },
        Math.abs(cambio) < 0.5 ? t(`${g}.igual`) : conSigno(Math.round(cambio)),
      ),
    );
    boton.addEventListener('click', () => {
      sonar('pestana');
      mirarGrupo(partida, grupo);
      avisarLineas();
      verGrupo?.();
    });
    return el('li', {}, boton);
  };
  return panel(
    'lista',
    titulo(t(`${g}.lista`)),
    el('ul', { class: 'grupos__lista' }, ...porPeso(partida).map(fila)),
    nota(t(`${g}.listaAyuda`)),
  );
}
const enPartes = (n: number): string =>
  n < 0.01 && n > 0 ? `${conDecimal.format(100 * n)} %` : porCiento(n);
const conDecimal = new Intl.NumberFormat('es', { maximumFractionDigits: 1 });
const suma = ({ va, cambia }: PuntosDeTema): number => va + cambia;

// ── Uno ──

export const vistaGrupo = (opciones: OpcionesGrupos): VistaRefrescable =>
  crear(opciones, 'grupos--uno', (estado, pais) => {
    const { partida } = opciones;
    const grupo = grupoMirado(partida);
    return [
      quienesSon(estado, pais, grupo),
      porQue(partida, pais, grupo),
      loQueQuiere(partida, pais, grupo),
      loQueHacen(estado, pais, grupo),
      evolucion(partida, estado, grupo),
    ];
  });

function quienesSon(estado: ConGrupos, pais: string, grupo: Grupo): HTMLElement {
  const u = `${v}.uno`;
  const { contento, base } = estado.grupos;
  const cuantos = tamanosDe(estado, pais)[grupo];
  const total = Math.max(1, habitantes(estado.demografia ?? { h: [1], m: [0] }));
  const n = contento[grupo];
  const cambio = n - base.contento[grupo];
  const { ideologia, moviliza } = GRUPO[grupo];
  const lado =
    ideologia < -45 ? 0 : ideologia < -10 ? 1 : ideologia <= 10 ? 2 : ideologia <= 45 ? 3 : 4;
  return panel(
    'quienes',
    el(
      'header',
      { class: 'grupos__cabecera' },
      icono(ICONO_GRUPO[grupo]),
      el(
        'div',
        {},
        el('h3', {}, nombreGrupo(grupo)),
        el('p', { class: 'nota' }, t(`${v}.quienes.${grupo}`)),
      ),
      el(
        'div',
        { class: 'grupos__nota' },
        el('b', { 'data-tono': tonoDelGrupo(n) }, String(Math.round(n))),
        el('small', {}, t(`${v}.niveles.${nivelDe(n)}`)),
      ),
    ),
    barra(grupo, n),
    cifras(
      cifra(t(`${u}.cuantos`), enteros(cuantos)),
      cifra(t(`${u}.parte`), enPartes(cuantos / total)),
      cifra(
        t(`${u}.desde`),
        t(`${v}.general.puntos`, { puntos: puntos(cambio) }),
        tonoSi(cambio, 0.5),
      ),
      cifra(t(`${u}.peso`), enPartes(pesosDe(estado, pais)[grupo]), undefined, t(`${u}.pesoAyuda`)),
      cifra(t(`${u}.moviliza`), `${moviliza} / 100`, undefined, t(`${u}.movilizaAyuda`)),
    ),
    el(
      'div',
      {
        class: 'grupos__ideologia',
        role: 'img',
        'aria-label': t(`${u}.ideologiaTexto`, { donde: t(`${u}.lados.${lado}`) }),
      },
      el('span', {}, t(`${u}.izquierda`)),
      el(
        'span',
        { class: 'grupos__eje' },
        el('i', { style: `inset-inline-start: ${(ideologia + 100) / 2}%` }),
      ),
      el('span', {}, t(`${u}.derecha`)),
    ),
  );
}

/** Los temas que le importan, con lo que suman o quitan. */
function porQue(partida: Partida, pais: string, grupo: Grupo): HTMLElement {
  const u = `${v}.uno`;
  const motivos = motivosDelGrupo(partida, pais, grupo).sort((a, b) => suma(b) - suma(a));
  // (Y lo que se ha hecho por ellos, o por otros, que aún recuerdan.)
  const gestos = (partida.paises[pais]!.grupos?.gestos ?? [])
    .filter((x) => x.con === grupo)
    .map((x) => ({ ...x, queda: loQueQueda(x, partida.fecha) }))
    .filter(({ queda }) => Math.abs(queda) >= 0.1);
  const mayor = Math.max(
    4,
    ...motivos.map((m) => Math.abs(suma(m))),
    ...gestos.map(({ queda }) => Math.abs(queda)),
  );
  const fila = (nombre: string, detalle: string, n: number, datos: Record<string, string>) => {
    const parte = (50 * Math.abs(n)) / mayor;
    return el(
      'li',
      datos,
      el('span', { class: 'grupos__tema' }, nombre, el('small', {}, detalle)),
      el(
        'span',
        { class: 'grupos__doble', 'aria-hidden': 'true' },
        el('i', {
          'data-tono': n < 0 ? 'mal' : 'bien',
          style: `inline-size: ${parte.toFixed(1)}%; inset-inline-start: ${(n < 0 ? 50 - parte : 50).toFixed(1)}%`,
        }),
      ),
      el('b', { 'data-tono': tonoSi(n) }, puntos(n)),
    );
  };
  return panel(
    'porque',
    titulo(t(`${u}.porque`)),
    el(
      'ul',
      { class: 'grupos__motivos' },
      ...motivos.map((m) =>
        fila(
          nombreTema(m.tema),
          t(`${u}.vaCambia`, { va: puntos(m.va), cambia: puntos(m.cambia) }),
          suma(m),
          { 'data-tema': m.tema },
        ),
      ),
      ...gestos.map((x) =>
        fila(
          t(`${v}.gestos.recuerda.${x.que}`),
          t(`${v}.gestos.recuerdaDesde`, { fecha: formatearFechaLarga(x.fecha) }),
          x.queda,
          { 'data-gesto': x.que },
        ),
      ),
    ),
    nota(t(`${u}.porqueAyuda`)),
  );
}

/** Lo que más le preocupa, con la pantalla en la que se decide. */
function loQueQuiere(partida: Partida, pais: string, grupo: Grupo): HTMLElement {
  const u = `${v}.uno`;
  const peores = motivosDelGrupo(partida, pais, grupo)
    .filter((m) => suma(m) < -0.3)
    .sort((a, b) => suma(a) - suma(b))
    .slice(0, 4);
  return panel(
    'quiere',
    titulo(t(`${u}.quiere`)),
    peores.length === 0
      ? nota(t(`${u}.quiereNada`))
      : el(
          'ul',
          { class: 'grupos__quiere' },
          ...peores.map(({ tema }) =>
            el(
              'li',
              {},
              el('span', {}, loQuePide(tema, (GRUPO[grupo].temas[tema] ?? 0) < 0)),
              el(
                'button',
                {
                  type: 'button',
                  class: 'boton boton--pequeno',
                  'data-ir': dondeSeDecide(tema),
                  'data-foco': `ir-${tema}`,
                  'aria-label': `${t(`${u}.ir`)}: ${nombreTema(tema)}`,
                },
                t(`${u}.ir`),
              ),
            ),
          ),
        ),
  );
}

/** «la producción del país cambia un −0,9 %». */
function enPalabras(grupo: Grupo, que: QueHacen, n: number, personas: number): string {
  const h = `${v}.hacen`;
  if (que === 'seVan') {
    const cuantas = Math.round(n * personas);
    return t(`${h}.${cuantas < 0 ? 'seQuedan' : 'seVan'}`, { n: enteros(Math.abs(cuantas)) });
  }
  if (que === 'servicios') {
    const suyos = HACE[grupo]?.ministerios;
    return suyos
      ? t(`${h}.serviciosDe`, {
          ministerios: enumerar.format(suyos.map((m) => nombreMinisterio(m))),
          n: puntos(n),
        })
      : t(`${h}.servicios`, { n: puntos(n) });
  }
  return t(`${h}.${que}`, { n: que === 'consume' ? puntos(n) : cambioPorCiento(n) });
}
const enumerar = new Intl.ListFormat('es', { type: 'conjunction' });

/** Lo que hace ahora y lo que haría si estuviera muy descontento o muy contento. */
function loQueHacen(estado: ConGrupos, pais: string, grupo: Grupo): HTMLElement {
  const u = `${v}.uno`;
  const personas = tamanosDe(estado, pais)[grupo];
  const peso = pesosDe(estado, pais)[grupo];
  const { contento, base } = estado.grupos;
  const suyos = QUE_HACEN.filter((que) => HACE[grupo]?.[que]);
  const protestan = (animo: number): string | null => {
    const n = config.hacen.malestar * peso * animo;
    if (Math.abs(n) < 0.002) return null;
    return t(`${v}.hacen.${n > 0 ? 'protestas' : 'protestasMenos'}`, {
      n: porCiento(Math.max(0.01, Math.abs(n))),
    });
  };
  const enojo = (n: number): number => Math.max(0, -animoDe(n));
  const frase = (partes: (string | null)[]): string => {
    const lista = partes.filter((x): x is string => x !== null);
    return lista.length ? enumerar.format(lista) : t(`${u}.nada`);
  };
  const ahora = frase([
    ...suyos.map((que) => {
      const n = loQueHace(estado, grupo, que);
      const visible = que === 'seVan' ? Math.abs(n * personas) >= 1 : Math.abs(n) >= 0.0005;
      return visible ? enPalabras(grupo, que, n, personas) : null;
    }),
    protestan(enojo(contento[grupo]) - enojo(base.contento[grupo])),
  ]);
  const siMal = frase([
    ...suyos.map((que) => enPalabras(grupo, que, HACE[grupo]![que]![0], personas)),
    protestan(1),
  ]);
  const siBien = frase(suyos.map((que) => enPalabras(grupo, que, HACE[grupo]![que]![1], personas)));
  return panel(
    'hace',
    titulo(t(`${u}.hace`)),
    el(
      'ul',
      { class: 'grupos__hace' },
      el('li', { 'data-que': 'ahora' }, t(`${u}.ahora`, { que: ahora })),
      el('li', { 'data-que': 'mal' }, t(`${u}.siMal`, { que: siMal })),
      suyos.length > 0 ? el('li', { 'data-que': 'bien' }, t(`${u}.siBien`, { que: siBien })) : null,
    ),
    nota(t(`${u}.haceAyuda`, { mal: MAL, bien: BIEN })),
  );
}

function evolucion(partida: Partida, estado: ConGrupos, grupo: Grupo): HTMLElement | null {
  const serie = estado.grupos.serie?.[grupo] ?? [];
  if (serie.length < 3) return null;
  const mes = (x: number): string => formatearMes(sumarMeses(partida.fecha, x - serie.length + 1));
  return panel(
    'evolucion',
    graficoLineas({
      titulo: t(`${v}.uno.evolucion`),
      series: [
        { nombre: nombreGrupo(grupo), puntos: serie.map((n, i): [number, number] => [i, n]) },
      ],
      formatoX: mes,
      alto: 180,
      desdeCero: false,
      aireMinimo: 5,
    }),
  );
}
