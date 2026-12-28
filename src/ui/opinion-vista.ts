/**
 * Política › Sociedad › General › Opinión pública y Popularidad, y lo que se ve de cada preocupación (Fase 64,
 * tarea f64-t3): cuántos la nombran, por qué, a quién le importa y cómo ha cambiado.
 */
import { icono } from '../av/iconos';
import { formatearFechaLarga, formatearMes } from '../compartido/fechas';
import { t } from '../i18n';
import config from '../sim/config/opinion.json';
import { sumarMeses } from '../sim/efectos';
import { GRUPOS_SOCIALES } from '../sim/grupos';
import { vacante } from '../sim/ministros';
import { ministeriosConMinistro } from '../sim/presidencia';
import {
  conOpinion,
  notaDe,
  notaDelGobierno,
  pesaElMinistro,
  quienLoNombra,
  seHablaDe,
  type ConOpinion,
} from '../sim/opinion';
import type { Partida } from '../sim/partida';
import {
  LUGAR_DE,
  notaDePreocupacion,
  PREOCUPACION,
  PREOCUPACIONES,
  type Preocupacion,
} from '../sim/preocupaciones';
import { personaDe } from '../sim/personas';
import { notasDeLosTemas, TEMAS } from '../sim/temas-sociales';
import { sonar } from './componentes/sonidos';
import { avisarLineas } from './desplegables';
import { ponerClaseMirada } from './linea-sociedad';
import { el } from './dom';
import { panel } from './fondos-vista';
import { boton, cifra, cifras, nota, porCiento, titulo, tonoDe } from './gobierno-piezas';
import { graficoLineas } from './componentes/graficos';
import { titularDe } from './hechos-vista';
import { nombreMinisterio } from './nombres-gobierno';
import { conSigno, dondeSeDecide, ICONO_GRUPO, nombreGrupo, nombreTema } from './nombres-grupos';
import { ICONO_PREOCUPACION, nombrePreocupacion } from './nombres-opinion';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/grupos.css';
import './estilos/opinion.css';

const o = 'juego.opinion';

export interface OpcionesOpinion {
  partida: Partida;
  /** Abrir la pestaña de lo que se acaba de escoger. */
  verPreocupacion?: () => void;
}
let mirada: { partida: string; que?: Preocupacion } = { partida: '' };
export function mirarPreocupacion(partida: Partida, que: Preocupacion): void {
  mirada = { partida: partida.id, que };
  ponerClaseMirada('tema');
}
/** Lo que preocupa en el país del jugador, de más a menos. */
export function porPreocupa(partida: Partida): Preocupacion[] {
  const estado = partida.paises[partida.jugador.paisId];
  if (!conOpinion(estado)) return PREOCUPACIONES;
  return ordenar(estado.opinion.nombran);
}
const ordenar = (nombran: readonly number[]): Preocupacion[] =>
  [...PREOCUPACIONES].sort((a, b) => nombran[LUGAR_DE[b]]! - nombran[LUGAR_DE[a]]!);
export const preocupacionMirada = (partida: Partida): Preocupacion =>
  (mirada.partida === partida.id ? mirada.que : undefined) ?? porPreocupa(partida)[0]!;

const tonoSi = (n: number, desde = 0.05): 'bien' | 'mal' | undefined =>
  Math.abs(n) < desde ? undefined : tonoDe(n);
const puntos = (n: number): string => t('juego.grupos.general.puntos', { puntos: conSigno(n) });
/** Que preocupe más no es bueno: rojo si sube bastante. */
const tonoSube = (n: number): 'bien' | 'mal' | undefined => tonoSi(-n, 0.02);
const enPuntos = (n: number): string =>
  Math.abs(n) < 0.005 ? t('juego.grupos.general.igual') : conSigno(Math.round(100 * n));

function crear(
  { partida }: OpcionesOpinion,
  clase: string,
  pintar: (estado: ConOpinion, pais: string) => (HTMLElement | null)[],
): VistaRefrescable {
  return crearVista(`banco poblacion grupos opinion ${clase}`, (elemento) => {
    const { paisId } = partida.jugador;
    const estado = partida.paises[paisId];
    elemento.replaceChildren(
      ...(conOpinion(estado) ? pintar(estado, paisId).filter((x) => x !== null) : []),
    );
  });
}

// ── Lo que preocupa ──

export const vistaTemas = (opciones: OpcionesOpinion): VistaRefrescable =>
  crear(opciones, 'opinion--temas', (estado) => [
    loQuePreocupa(opciones, estado),
    deLoQueSeHabla(opciones.partida, estado),
  ]);

/** La fila de una preocupación: su barra crece desde cero al abrir la pantalla. */
function filaDe(
  { partida, verPreocupacion }: OpcionesOpinion,
  p: Preocupacion,
  n: number,
  cambio: number,
): HTMLElement {
  const b = el(
    'button',
    {
      type: 'button',
      class: 'opinion__fila',
      'data-preocupa': p,
      'data-foco': `preocupa-${p}`,
      'aria-label': t(`${o}.temas.ver`, { tema: nombrePreocupacion(p), parte: porCiento(n) }),
    },
    icono(ICONO_PREOCUPACION[p]),
    el('strong', {}, nombrePreocupacion(p)),
    el(
      'span',
      { class: 'grupos__barra', 'aria-hidden': 'true' },
      el('span', { style: `inline-size: ${(100 * n).toFixed(1)}%` }),
    ),
    el('b', { class: 'grupos__n' }, porCiento(n)),
    el('small', { class: 'grupos__cambio', 'data-tono': tonoSube(cambio) }, enPuntos(cambio)),
  );
  b.addEventListener('click', () => {
    sonar('pestana');
    mirarPreocupacion(partida, p);
    avisarLineas();
    verPreocupacion?.();
  });
  return el('li', { 'data-tema': p }, b);
}

/** Cuántos se ven en la lista. */
const EN_LA_LISTA = 12;
function loQuePreocupa(opciones: OpcionesOpinion, { opinion }: ConOpinion): HTMLElement {
  const g = `${o}.temas`;
  const { partida } = opciones;
  const { nombran, base, serie } = opinion;
  const lista = el('ol', { class: 'opinion__lista' });
  const pintar = (hoy: readonly number[]): void => {
    lista.classList.remove('opinion__lista--pasa');
    lista.replaceChildren(
      ...ordenar(hoy)
        .slice(0, EN_LA_LISTA)
        .map((p) => {
          const i = LUGAR_DE[p];
          return filaDe(opciones, p, hoy[i]!, hoy[i]! - base[i]!);
        }),
    );
  };
  pintar(nombran);
  const meses = serie?.nombran ?? [];
  const fecha = el('small', { class: 'opinion__mes', 'aria-live': 'polite' });
  const pasar = boton(
    t(`${g}.pasar`),
    () => {
      sonar('boton');
      pasarLosMeses(lista, meses, base, partida.fecha, fecha, () => pintar(nombran));
    },
    { class: 'boton boton--pequeno', 'data-foco': 'pasar-meses' },
  );
  return panel(
    'temas',
    titulo(t(`${g}.titulo`)),
    nota(t(`${g}.nota`, { n: config.atencion.respuestas })),
    meses.length >= 3 ? el('div', { class: 'gob__acciones' }, pasar, fecha) : null,
    lista,
    nota(t(`${g}.cambioAyuda`)),
  );
}

let pasando: ReturnType<typeof setTimeout> | null = null;
/**
 * El gráfico animado: pasa los meses uno a uno, y cada barra crece o encoge y sube o baja en la lista. Si no se
 * quieren animaciones, solo cambia el orden.
 */
export function pasarLosMeses(
  lista: HTMLElement,
  meses: readonly (readonly number[])[],
  base: readonly number[],
  hoy: string,
  dice: HTMLElement,
  alAcabar: () => void,
  cada = Math.max(90, 4500 / Math.max(1, meses.length)),
): void {
  if (pasando) clearTimeout(pasando);
  const filas = new Map(
    [...lista.children].map((li) => [
      (li as HTMLElement).dataset.tema as Preocupacion,
      li as HTMLElement,
    ]),
  );
  // (Las barras ya no crecen desde cero: cambian de un mes a otro.)
  lista.classList.add('opinion__lista--pasa');
  let mes = 0;
  const paso = (): void => {
    pasando = null;
    if (!lista.isConnected) return;
    const nombran = meses[mes];
    if (!nombran) {
      dice.textContent = '';
      alAcabar();
      return;
    }
    dice.textContent = formatearMes(sumarMeses(hoy, mes - meses.length + 1));
    const antes = new Map([...filas].map(([p, li]) => [p, li.getBoundingClientRect().top]));
    const orden = ordenar(nombran).filter((p) => filas.has(p));
    lista.append(...orden.map((p) => filas.get(p)!));
    for (const p of orden) {
      const li = filas.get(p)!;
      const i = LUGAR_DE[p];
      li.querySelector<HTMLElement>('.grupos__barra > span')!.style.inlineSize =
        `${(100 * nombran[i]!).toFixed(1)}%`;
      li.querySelector('.grupos__n')!.textContent = porCiento(nombran[i]!);
      const cambio = li.querySelector<HTMLElement>('.grupos__cambio')!;
      cambio.textContent = enPuntos(nombran[i]! - base[i]!);
      const tono = tonoSube(nombran[i]! - base[i]!);
      if (tono) cambio.dataset.tono = tono;
      else delete cambio.dataset.tono;
      const salto = antes.get(p)! - li.getBoundingClientRect().top;
      if (Math.abs(salto) > 1)
        li.animate?.([{ transform: `translateY(${salto}px)` }, { transform: 'none' }], {
          ...{ duration: Math.min(260, cada * 1.6), easing: 'ease-out' },
        });
    }
    mes += 1;
    pasando = setTimeout(paso, cada);
  };
  paso();
}

/** Los discursos que aún se recuerdan. */
function deLoQueSeHabla({ fecha }: Partida, { opinion }: ConOpinion): HTMLElement | null {
  const focos = (opinion.focos ?? []).filter((x) => x.hasta > fecha);
  const { discurso } = opinion;
  if (focos.length === 0 && !discurso) return null;
  const h = `${o}.habla`;
  return panel(
    'habla',
    titulo(t(`${h}.titulo`)),
    el(
      'ul',
      { class: 'opinion__focos' },
      discurso
        ? el(
            'li',
            { 'data-foco-tema': discurso.sobre },
            t(`${h}.pendiente`, {
              tema: nombrePreocupacion(discurso.sobre),
              fecha: formatearFechaLarga(discurso.desde),
            }),
          )
        : null,
      ...focos.map((x) =>
        el(
          'li',
          { 'data-foco-tema': x.sobre },
          t(`${h}.${x.puntos > 0 ? 'mas' : 'menos'}`, {
            tema: nombrePreocupacion(x.sobre),
            fecha: formatearFechaLarga(x.hasta),
          }),
        ),
      ),
    ),
  );
}

// ── Una preocupación ──

export const vistaPreocupa = (opciones: OpcionesOpinion): VistaRefrescable =>
  crear(opciones, 'opinion--una', (estado, pais) => {
    const { partida } = opciones;
    const p = preocupacionMirada(partida);
    return [
      comoVaEso(partida, estado, pais, p),
      deQueDepende(partida, estado, pais, p),
      aQuienLePreocupa(partida, estado, pais, p),
      comoHaCambiado(partida, estado, p),
    ];
  });

function comoVaEso(
  partida: Partida,
  estado: ConOpinion,
  pais: string,
  p: Preocupacion,
): HTMLElement {
  const u = `${o}.una`;
  const { opinion, grupos, gabinete } = estado;
  const i = LUGAR_DE[p];
  const notas = notasDeLosTemas(estado, grupos.base, pais, partida.fecha);
  const suya = notaDePreocupacion(notas, p);
  const cambia = suya - notaDePreocupacion(grupos.normal, p);
  const m = PREOCUPACION[p].ministerio;
  const ministro = gabinete?.ministros[m];
  const n = opinion.nombran[i]!;
  const habla = seHablaDe(opinion, p, partida.fecha);
  return panel(
    'una',
    el(
      'header',
      { class: 'grupos__cabecera' },
      icono(ICONO_PREOCUPACION[p]),
      el(
        'div',
        {},
        el('h3', {}, nombrePreocupacion(p)),
        el('p', { class: 'nota' }, t(`${o}.que.${p}`)),
      ),
      el(
        'div',
        { class: 'grupos__nota' },
        el('b', {}, porCiento(n)),
        el('small', {}, t(`${u}.nombran`)),
      ),
    ),
    cifras(
      cifra(
        t(`${u}.puesto`),
        t(`${u}.puestoN`, { n: porPreocupa(partida).indexOf(p) + 1, de: PREOCUPACIONES.length }),
      ),
      cifra(t(`${u}.desde`), enPuntos(n - opinion.base[i]!), tonoSube(n - opinion.base[i]!)),
      cifra(t(`${u}.nota`), `${Math.round(suya + 50)} / 100`, tonoSi(suya, 5), t(`${u}.notaAyuda`)),
      cifra(t(`${u}.cambia`), puntos(cambia), tonoSi(cambia, 0.5), t(`${u}.cambiaAyuda`)),
      cifra(
        t(`${u}.pesa`),
        t(`${u}.veces`, { n: decimal.format(opinion.pesan[i]!) }),
        undefined,
        t(`${u}.pesaAyuda`),
      ),
      cifra(
        t(`${u}.habla`),
        t(`${u}.${habla > 0.1 ? 'hablaMas' : habla < -0.1 ? 'hablaMenos' : 'hablaIgual'}`),
        undefined,
        t(`${u}.hablaAyuda`),
      ),
      ministro && !vacante(ministro)
        ? cifra(
            t(`${u}.ministro`, { ministerio: nombreMinisterio(m) }),
            t(`${o}.popularidad.sobre10`, { n: decimal.format(notaDe(ministro)) }),
            tonoNota(notaDe(ministro)),
          )
        : null,
    ),
  );
}
const decimal = new Intl.NumberFormat('es', { maximumFractionDigits: 1 });
const tonoNota = (n: number): 'bien' | 'mal' | undefined =>
  n >= config.ministros.bien ? 'bien' : n < config.ministros.mal ? 'mal' : undefined;

/** Los temas que junta, cómo va cada uno y dónde se decide. */
function deQueDepende(
  partida: Partida,
  estado: ConOpinion,
  pais: string,
  p: Preocupacion,
): HTMLElement {
  const u = `${o}.una`;
  const { grupos } = estado;
  const notas = notasDeLosTemas(estado, grupos.base, pais, partida.fecha);
  return panel(
    'depende',
    titulo(t(`${u}.depende`)),
    el(
      'ul',
      { class: 'grupos__quiere opinion__depende' },
      ...PREOCUPACION[p].temas.map((tema) => {
        const i = TEMAS.indexOf(tema);
        const cambia = notas[i]! - (grupos.normal[i] ?? notas[i]!);
        return el(
          'li',
          { 'data-tema': tema },
          el(
            'span',
            { class: 'grupos__tema' },
            nombreTema(tema),
            el(
              'small',
              {},
              t(`${u}.va`, { n: Math.round(notas[i]! + 50), cambia: puntos(cambia) }),
            ),
          ),
          boton(t('juego.grupos.uno.ir'), () => undefined, {
            class: 'boton boton--pequeno',
            'data-ir': dondeSeDecide(tema),
          }),
        );
      }),
    ),
    nota(t(`${u}.dependeAyuda`)),
  );
}

function aQuienLePreocupa(
  partida: Partida,
  estado: ConOpinion,
  pais: string,
  p: Preocupacion,
): HTMLElement {
  const u = `${o}.una`;
  const { grupos } = quienLoNombra(estado, pais, partida.fecha);
  const i = LUGAR_DE[p];
  const lista = [...GRUPOS_SOCIALES].sort((a, b) => grupos[b][i]! - grupos[a][i]!).slice(0, 6);
  return panel(
    'quien',
    titulo(t(`${u}.quien`)),
    el(
      'ul',
      { class: 'opinion__lista' },
      ...lista.map((g) =>
        el(
          'li',
          { class: 'opinion__fila', 'data-grupo': g },
          icono(ICONO_GRUPO[g]),
          el('strong', {}, nombreGrupo(g)),
          el(
            'span',
            { class: 'grupos__barra', 'aria-hidden': 'true' },
            el('span', { style: `inline-size: ${(100 * grupos[g][i]!).toFixed(1)}%` }),
          ),
          el('b', { class: 'grupos__n' }, porCiento(grupos[g][i]!)),
        ),
      ),
    ),
  );
}

function comoHaCambiado(
  partida: Partida,
  { opinion }: ConOpinion,
  p: Preocupacion,
): HTMLElement | null {
  const serie = opinion.serie?.nombran ?? [];
  if (serie.length < 3) return null;
  return panel(
    'evolucion',
    graficoLineas({
      titulo: t(`${o}.una.evolucion`),
      series: [
        {
          nombre: nombrePreocupacion(p),
          puntos: serie.map((x, i): [number, number] => [i, 100 * x[LUGAR_DE[p]]!]),
        },
      ],
      formatoX: (x) => formatearMes(sumarMeses(partida.fecha, x - serie.length + 1)),
      ...{ alto: 180, desdeCero: false, aireMinimo: 5 },
    }),
  );
}

// ── La popularidad ──

export const vistaPopularidad = (opciones: OpcionesOpinion): VistaRefrescable =>
  crear(opciones, 'opinion--popularidad', (estado) => [
    gobiernoYLider(opciones.partida, estado),
    queLaMueve(estado),
    losMinistros(estado),
  ]);

function gobiernoYLider(
  partida: Partida,
  { opinion, popularidad, gabinete }: ConOpinion,
): HTMLElement {
  const h = `${o}.popularidad`;
  const { serie, lider, carisma } = opinion;
  const media = notaDelGobierno(gabinete, opinion);
  const puntosDe = (l: number[]): [number, number][] => l.map((n, i) => [i, n]);
  const n = serie?.gobierno.length ?? 0;
  return panel(
    'popularidad',
    titulo(t(`${h}.titulo`)),
    cifras(
      cifra(t(`${h}.gobierno`), porCiento(popularidad / 100)),
      cifra(t(`${h}.lider`), porCiento(lider / 100), undefined, t(`${h}.liderAyuda`)),
      cifra(t(`${h}.carisma`), puntos(carisma), tonoSi(carisma, 0.5), t(`${h}.carismaAyuda`)),
      gabinete
        ? cifra(t(`${h}.media`), t(`${h}.sobre10`, { n: decimal.format(media) }), tonoNota(media))
        : null,
    ),
    n >= 3
      ? graficoLineas({
          titulo: t(`${h}.evolucion`),
          series: [
            { nombre: t(`${h}.gobierno`), puntos: puntosDe(serie!.gobierno) },
            { nombre: t(`${h}.lider`), puntos: puntosDe(serie!.lider) },
          ],
          formatoX: (x) => formatearMes(sumarMeses(partida.fecha, x - n + 1)),
          ...{ alto: 200, desdeCero: false, aireMinimo: 5 },
        })
      : null,
    nota(t(`${h}.nota`)),
  );
}

/** Lo que le da y lo que le quita, y las decisiones y noticias que todavía se recuerdan. */
function queLaMueve(estado: ConOpinion): HTMLElement {
  const h = `${o}.popularidad`;
  const { grupos, presupuesto, opinion, historial = [], enCurso = [] } = estado;
  const partes = (
    [
      ['grupos', grupos.notada ?? 0],
      ['servicios', presupuesto.servicios?.notada ?? 0],
      ['ministros', opinion.notadaMinistros ?? 0],
      ['lider', opinion.notadaLider ?? 0],
    ] as const
  ).map(([que, n]) => ({
    nombre: t(`${h}.mueve.${que}`),
    detalle: t(`${h}.mueveAyuda.${que}`),
    n,
    que: que as string,
  }));
  // (Una decisión se va olvidando: lo que queda es lo que aún va a devolver.)
  const quedan = new Map<string, number>();
  for (const { de, meses, popularidad } of enCurso)
    if (popularidad) quedan.set(de, (quedan.get(de) ?? 0) - popularidad * meses);
  const hechos = historial
    .flatMap((hecho) => {
      const n = quedan.get(hecho.id) ?? 0;
      return Math.abs(n) < 0.15 ? [] : [{ hecho, n }];
    })
    .sort((a, b) => Math.abs(b.n) - Math.abs(a.n))
    .slice(0, 8)
    .map(({ hecho, n }) => ({
      ...{ nombre: titularDe(hecho), detalle: formatearFechaLarga(hecho.fecha), n, que: hecho.id },
    }));
  const mayor = Math.max(3, ...[...partes, ...hechos].map(({ n }) => Math.abs(n)));
  const fila = ({ nombre, detalle, n, que }: (typeof partes)[number]): HTMLElement => {
    const parte = (50 * Math.abs(n)) / mayor;
    return el(
      'li',
      { 'data-que': que },
      el('span', { class: 'grupos__tema' }, nombre, el('small', {}, detalle)),
      el(
        'span',
        { class: 'grupos__doble', 'aria-hidden': 'true' },
        el('i', {
          'data-tono': n < 0 ? 'mal' : 'bien',
          style: `inline-size: ${parte.toFixed(1)}%; inset-inline-start: ${(n < 0 ? 50 - parte : 50).toFixed(1)}%`,
        }),
      ),
      el('b', { 'data-tono': tonoSi(n) }, conSigno(n)),
    );
  };
  return panel(
    'mueve',
    titulo(t(`${h}.queLaMueve`)),
    el('ul', { class: 'grupos__motivos' }, ...partes.map(fila)),
    titulo(t(`${h}.recuerdan`)),
    hechos.length
      ? el('ul', { class: 'grupos__motivos', 'data-lista': 'hechos' }, ...hechos.map(fila))
      : nota(t(`${h}.nada`)),
    hechos.length ? nota(t(`${h}.recuerdanAyuda`)) : null,
  );
}

function losMinistros({ gabinete, opinion }: ConOpinion): HTMLElement | null {
  if (!gabinete) return null;
  const h = `${o}.ministros`;
  const lista = ministeriosConMinistro(gabinete)
    .filter((m) => !vacante(gabinete.ministros[m]))
    .map((m) => ({ m, ministro: gabinete.ministros[m], n: notaDe(gabinete.ministros[m]) }))
    .sort((a, b) => b.n - a.n);
  const total = lista.reduce((suma, { m }) => suma + pesaElMinistro(opinion, m), 0);
  return panel(
    'ministros',
    titulo(t(`${h}.titulo`)),
    el(
      'ul',
      { class: 'opinion__lista' },
      ...lista.map(({ m, ministro, n }) =>
        el(
          'li',
          { class: 'opinion__fila opinion__fila--ministro', 'data-ministerio': m },
          el(
            'span',
            { class: 'grupos__quien' },
            el('strong', {}, nombreMinisterio(m)),
            el(
              'small',
              {},
              t(`${h}.quien`, {
                nombre: personaDe(gabinete.pais, ministro.semilla).nombre,
                parte: porCiento(pesaElMinistro(opinion, m) / total),
              }),
            ),
          ),
          el(
            'span',
            {
              class: 'grupos__barra',
              'data-nivel': tonoNota(n) ?? 'normal',
              'aria-hidden': 'true',
            },
            el('span', { style: `inline-size: ${(10 * n).toFixed(0)}%` }),
          ),
          el('b', { class: 'grupos__n', 'data-tono': tonoNota(n) }, decimal.format(n)),
        ),
      ),
    ),
    el(
      'div',
      { class: 'gob__acciones' },
      boton(t(`${h}.cambiar`), () => undefined, {
        class: 'boton boton--pequeno',
        'data-ir': 'consejo/ministros',
      }),
    ),
    nota(t(`${h}.nota`)),
  );
}
