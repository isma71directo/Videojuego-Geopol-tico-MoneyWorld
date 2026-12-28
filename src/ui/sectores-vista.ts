/**
 * Economía › Sectores y empresas › Sectores (Fase 52): de qué vive un país, en un mosaico, y todo lo de cada sector: lo que
 * produce, quién trabaja en él, lo que necesita, lo que gasta y quién lo usa. En el país propio se le puede ayudar o
 * cobrar un impuesto especial; antes de aplicarlo se ve lo que cuesta y hasta dónde llegaría.
 */
import { icono } from '../av/iconos';
import type { Efecto } from '../av/sonido';
import { formatearFechaLarga, formatearMes } from '../compartido/fechas';
import { dolares, enteros } from '../compartido/formato';
import { t } from '../i18n';
import config from '../sim/config/ramas.json';
import {
  costeDeAcelerar,
  piezasQueFaltan,
  porQueCambia,
  preverAyuda,
  type AccionRamas,
  type PiezasQueFaltan,
} from '../sim/decidir-ramas';
import { planDe, puedeTenerPlan } from '../sim/industria';
import type { Partida } from '../sim/partida';
import {
  conRamas,
  encajeDe,
  FICHAS,
  NIVELES_AYUDA,
  porFirmas,
  porPlanes,
  porQueCuesta,
  type ConRamas,
  type NivelAyuda,
  type Paron,
  type Rama,
} from '../sim/ramas';
import { filasDeRamas, quienLoUsa, quienProduce, type FilaRama } from '../sim/resumen-ramas';
import { graficoLineas } from './componentes/graficos';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import {
  boton,
  cambioPorCiento,
  cifra,
  cifras,
  nota,
  porCiento,
  titulo,
  tonoDe,
} from './gobierno-piezas';
import { avisarLineas } from './desplegables';
import { conSigno, nombrePais } from './hechos-vista';
import { repartirMosaico } from './mosaico';
import { emblemaDe, nombreEmpresa } from './nombres-empresas';
import { nombreClase } from './nombres-industria';
import {
  elSector,
  entradaDe,
  ICONO_RAMA,
  loQueHace,
  motivoDe,
  nombreNivelAyuda,
  nombreRama,
} from './nombres-ramas';
import { meses } from './obras-piezas';
import type { OpcionesPanorama } from './panorama-infra';
import { aplicarODeshacer, celda } from './tabla-regional';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/recursos.css';
import './estilos/sectores.css';
import './estilos/industria.css';
import './estilos/empresas.css';

const v = 'juego.ramas.pantalla';
const enumerar = new Intl.ListFormat('es', { type: 'conjunction' });

interface Mirada {
  partida: string;
  pais: string;
  rama?: Rama;
  nivel?: NivelAyuda;
}
let mirada: Mirada = { partida: '', pais: '' };
/** De qué país son los sectores que se ven, y cuál se mira. */
export function sectorMirado(partida: Partida): { pais: string; rama: Rama } {
  if (mirada.partida !== partida.id) mirarSectores(partida);
  const { pais, rama } = mirada;
  return { pais, rama: rama ?? elMayor(filasDeRamas(partida, pais))?.rama ?? 'comercio' };
}
const elMayor = (filas: readonly FilaRama[]): FilaRama | undefined =>
  filas.find((f) => f.rama !== 'publicos') ?? filas[0];
/** Qué país y qué sector se miran (al abrir la pantalla desde otra). */
export function mirarSectores(partida: Partida, pais = partida.jugador.paisId, rama?: Rama): void {
  mirada = { partida: partida.id, pais, ...(rama ? { rama } : {}) };
}

interface Contexto {
  partida: Partida;
  pais: string;
  propio: boolean;
  estado: ConRamas;
  repintar: () => void;
  elegir: (rama: Rama) => void;
  mandar: (accion: AccionRamas, sonido?: Efecto) => void;
  hacerPlan: ((rama: Rama) => void) | undefined;
  /** Ir a la ficha de una gran empresa (Fase 54). */
  verEmpresa: ((id: string) => void) | undefined;
}

export interface OpcionesSectores extends Pick<OpcionesPanorama, 'partida' | 'decidir'> {
  hacerPlan?: (rama: Rama) => void;
  verEmpresa?: (id: string) => void;
  /** Abrir la pestaña del sector que se acaba de escoger; sin ella, el sector va en la misma. */
  verSector?: () => void;
}
/** Todos los sectores: el mosaico, lo que se ha parado y la lista. */
export const vistaSectores = (opciones: OpcionesSectores): VistaRefrescable =>
  crear(opciones, opciones.verSector ? 'todos' : 'junto');
/** Un sector: lo que hace falta para que crezca, quién lo usa y cómo ayudarlo. */
export const vistaSector = (opciones: OpcionesSectores): VistaRefrescable => crear(opciones, 'uno');

function crear(opciones: OpcionesSectores, que: 'todos' | 'uno' | 'junto'): VistaRefrescable {
  const { partida } = opciones;
  if (mirada.partida !== partida.id) mirarSectores(partida);
  const vista = crearVista('banco poblacion infra recursos sectores', (elemento) => {
    const { pais } = mirada;
    const estado = partida.paises[pais];
    const repintar = (): void => vista.actualizar();
    if (!conRamas(estado)) {
      elemento.replaceChildren(elegirPais(partida, repintar), nota(t(`${v}.sinNada`)));
      return;
    }
    const propio = pais === partida.jugador.paisId;
    const contexto: Contexto = {
      partida,
      pais,
      propio,
      estado,
      repintar,
      hacerPlan: opciones.hacerPlan,
      verEmpresa: pais === opciones.partida.jugador.paisId ? opciones.verEmpresa : undefined,
      elegir: (rama) => {
        sonar('boton');
        mirada = { partida: partida.id, pais, rama };
        if (que === 'todos') return opciones.verSector!();
        repintar();
        avisarLineas();
      },
      mandar: (accion, sonido = 'presupuestoAprobado') => {
        sonar(sonido);
        opciones.decidir({ tipo: 'sectores', accion });
        delete mirada.nivel;
        repintar();
      },
    };
    const filas = filasDeRamas(partida, pais);
    const elegida = filas.find((f) => f.rama === mirada.rama) ?? elMayor(filas)!;
    // (Con el sector en su pestaña, en la de todos no hay ninguno escogido.)
    const marcada = que === 'junto' ? elegida.rama : undefined;
    elemento.replaceChildren(
      elegirPais(partida, repintar),
      ...(que === 'uno'
        ? [elSectorElegido(contexto, elegida)]
        : [
            ...(propio ? [lasCifras(contexto), ...lasCrisis(contexto)] : []),
            elMosaico(contexto, filas, marcada),
            ...(que === 'junto' ? [elSectorElegido(contexto, elegida)] : []),
            laLista(contexto, filas, marcada),
          ]),
    );
  });
  return vista;
}

/** El país que se mira: cualquiera. */
function elegirPais(partida: Partida, repintar: () => void): HTMLElement {
  const propio = partida.jugador.paisId;
  const lista = el(
    'select',
    { class: 'lugar__lista', 'aria-label': t(`${v}.pais`), 'data-foco': 'sectores-pais' },
    ...Object.entries(partida.paises)
      .filter(([, estado]) => conRamas(estado))
      .map(([id]): [string, string] => [id, nombrePais(id)])
      .sort((a, b) => (a[0] === propio ? -1 : b[0] === propio ? 1 : a[1].localeCompare(b[1], 'es')))
      .map(([id, nombre]) =>
        el(
          'option',
          { value: id, ...(id === mirada.pais ? { selected: '' } : {}) },
          id === propio ? t(`${v}.deJugador`, { pais: nombre }) : nombre,
        ),
      ),
  ) as HTMLSelectElement;
  lista.addEventListener('change', () => {
    sonar('pestana');
    mirarSectores(partida, lista.value, mirada.rama);
    lista.blur();
    repintar();
    avisarLineas();
  });
  return el('label', { class: 'sectores__pais' }, el('span', {}, t(`${v}.pais`)), lista);
}

function lasCifras({ estado }: Contexto): HTMLElement {
  const { ramas: r, economia } = estado;
  const activas = Object.values(r.ayudas ?? {}).filter((x) => x.nivel !== 0).length;
  const gasto = (r.gasto ?? 0) * economia.nivelPrecios;
  return el(
    'ul',
    { class: 'gob__cifras poblacion__cifras' },
    cifra(t(`${v}.conAyuda`), `${activas} / ${config.ayuda.maximo}`),
    ...(Math.abs(gasto) >= 1e5
      ? [cifra(t(`${v}.${gasto > 0 ? 'cuesta' : 'ingresa'}`), dolares(Math.abs(gasto)))]
      : []),
  );
}

// ── Lo que se ha parado y lo que falta ──

function lasCrisis(contexto: Contexto): HTMLElement[] {
  const { partida, pais } = contexto;
  const paradas = partida.ramas?.parones.filter((p) => p.pais === pais) ?? [];
  const faltan = piezasQueFaltan(partida, pais).filter((x) => x.quita > 5e-4 || x.compra);
  return [
    ...paradas.map((p) => unParon(contexto, p)),
    ...faltan.filter((x) => !x.de.includes(pais)).map((x) => unaFalta(contexto, x)),
  ];
}
function unParon({ partida, pais, mandar }: Contexto, p: Paron): HTMLElement {
  const coste = costeDeAcelerar(partida, pais, p.rama);
  return el(
    'section',
    { class: 'banco__panel sectores__crisis', 'data-crisis': 'paron' },
    el(
      'div',
      { class: 'recursos__titulo' },
      icono(ICONO_RAMA[p.rama]),
      titulo(t(`${v}.paron.titulo`, { sector: nombreRama(p.rama) })),
    ),
    nota(t(`${v}.paron.texto`, { parte: porCiento(p.parte), meses: meses(p.meses) })),
    coste === null
      ? p.pagado
        ? nota(t(`${v}.paron.pagado`))
        : null
      : boton(
          t(`${v}.paron.acelerar`, { n: dolares(coste) }),
          () => mandar({ acelera: { rama: p.rama } }, 'sectorEnMarcha'),
          { class: 'boton boton--principal', 'data-foco': `acelera-${p.rama}` },
        ),
  );
}
function unaFalta({ mandar }: Contexto, x: PiezasQueFaltan): HTMLElement {
  const enPib = (n: number): string => `−${(100 * n).toFixed(1).replace('.', ',')} %`;
  return el(
    'section',
    { class: 'banco__panel sectores__crisis', 'data-crisis': 'falta' },
    el(
      'div',
      { class: 'recursos__titulo' },
      icono(ICONO_RAMA[x.rama]),
      titulo(t(`${v}.falta.titulo`, { hace: loQueHace(x.rama) })),
    ),
    nota(
      t(`${v}.falta.${x.de.length ? 'texto' : 'sinPais'}`, {
        paises: enumerar.format(x.de.map(nombrePais)),
        sectores: enumerar.format(x.afecta.slice(0, 4).map(([r]) => nombreRama(r))),
      }),
    ),
    cifras(
      cifra(t(`${v}.falta.pierde`), enPib(x.quita - (x.compra ? x.evita : 0)), 'mal'),
      ...(x.compra ? [] : [cifra(t(`${v}.falta.evita`), enPib(x.evita).replace('−', ''), 'bien')]),
      cifra(t(`${v}.falta.coste`), dolares(x.coste), 'mal'),
    ),
    boton(
      t(`${v}.falta.${x.compra ? 'dejar' : 'comprar'}`),
      () => mandar({ piezas: { rama: x.rama, si: !x.compra } }),
      {
        class: x.compra ? 'boton' : 'boton boton--principal',
        'data-foco': `piezas-${x.rama}`,
      },
    ),
  );
}

// ── El mosaico ──

/** Cuánto se pinta una tesela según lo que ha cambiado: de −1 (rojo) a 1 (verde). */
const tinte = (cambio: number, tope: number): number => Math.max(-1, Math.min(1, cambio / tope));
function elMosaico(
  { pais, elegir }: Contexto,
  filas: readonly FilaRama[],
  elegida: Rama | undefined,
): HTMLElement {
  const porAnio = filas.some((f) => f.cambio !== null);
  const teselas = repartirMosaico(
    filas.map((f) => ({ de: f, vale: f.valor })),
    160,
    100,
  );
  return el(
    'section',
    { class: 'banco__panel' },
    titulo(t(`${v}.mosaico`, { pais: nombrePais(pais) })),
    el(
      'div',
      { class: 'sectores__mosaico', role: 'group' },
      ...teselas.map(({ de: f, x, y, ancho, alto }) => {
        const n = tinte(porAnio ? (f.cambio ?? 0) : f.desde2010, porAnio ? 0.08 : 0.6);
        const texto = t(`${v}.tesela`, { sector: nombreRama(f.rama), parte: enPartes(f.parte) });
        const tesela = el(
          'button',
          {
            type: 'button',
            class: 'sectores__tesela',
            title: texto,
            'aria-label': texto,
            'aria-pressed': String(f.rama === elegida),
            'data-rama': f.rama,
            'data-foco': `tesela-${f.rama}`,
            'data-va': n > 0.04 ? 'sube' : n < -0.04 ? 'baja' : 'igual',
            ...(f.parado > 0 ? { 'data-parado': '' } : {}),
            ...(f.nivel ? { 'data-nivel': f.nivel > 0 ? 'ayuda' : 'impuesto' } : {}),
          },
          icono(ICONO_RAMA[f.rama]),
          el('span', {}, nombreRama(f.rama)),
          el('b', {}, enPartes(f.parte)),
        );
        const medidas = { x, y, ancho, alto };
        for (const [que, vale] of Object.entries(medidas)) {
          tesela.style.setProperty(`--${que}`, `${(100 * vale).toFixed(3)}%`);
        }
        tesela.style.setProperty('--tinte', `${Math.round(12 + 46 * Math.abs(n))}%`);
        tesela.addEventListener('click', () => elegir(f.rama));
        return tesela;
      }),
    ),
    nota(t(`${v}.mosaicoNota.${porAnio ? 'anio' : 'desde2010'}`)),
  );
}
/** «+12 %»; si se ha multiplicado por mucho, «×14». */
const loQueCambia = (n: number): string =>
  n >= 9.95 ? `×${enteros(Math.round(1 + n))}` : cambioPorCiento(n);
/** «24 %»; si es poco, con un decimal. */
export const enPartes = (n: number): string =>
  n >= 0.0995 ? porCiento(n) : `${(100 * n).toFixed(1).replace('.', ',')} %`;

// ── Un sector ──

function elSectorElegido(contexto: Contexto, fila: FilaRama): HTMLElement {
  const { partida, pais, propio } = contexto;
  const { rama } = fila;
  const mundo = quienProduce(partida, rama, pais);
  const nombre = nombreRama(rama);
  return el(
    'section',
    { class: 'banco__panel', 'aria-label': nombre, 'data-rama': rama },
    el('div', { class: 'recursos__titulo' }, icono(ICONO_RAMA[rama]), titulo(nombre)),
    cifras(
      cifra(t(`${v}.cifras.produce`), dolares(fila.valor)),
      cifra(t(`${v}.cifras.parte`), enPartes(fila.parte)),
      ...(fila.cambio === null
        ? []
        : [
            cifra(
              t(`${v}.cifras.anio`),
              loQueCambia(fila.cambio),
              tonoDe(Math.round(1000 * fila.cambio)),
            ),
          ]),
      cifra(
        t(`${v}.cifras.desde2010`),
        loQueCambia(fila.desde2010),
        tonoDe(Math.round(1000 * fila.desde2010)),
      ),
      cifra(t(`${v}.cifras.empleos`), enteros(fila.empleos)),
      cifra(t(`${v}.cifras.sueldo`), dolares(fila.sueldo)),
      cifra(t(`${v}.cifras.rinde`), dolares(fila.rinde)),
      cifra(t(`${v}.cifras.inversion`), dolares(fila.inversion)),
      cifra(
        t(`${v}.cifras.puesto`),
        t(`${v}.puesto`, { n: String(mundo.puesto), parte: enPartes(mundo.parte) }),
      ),
    ),
    ...elGrafico(contexto, rama),
    el(
      'div',
      { class: 'recursos__dos' },
      propio ? queHacer(contexto, fila) : loQueHaceSuGobierno(fila),
      loQueNecesita(contexto, rama),
      porQueHaCambiado(contexto, fila),
      loQueGasta(contexto, rama),
      quienUsa(contexto, rama),
      ...susEmpresas(contexto, rama),
      losQueMasHacen(contexto, mundo.paises),
    ),
  );
}
const bloque = (clase: string, texto: string, ...hijos: (HTMLElement | null)[]): HTMLElement =>
  el('div', { class: 'sectores__bloque', 'data-bloque': clase }, el('h5', {}, texto), ...hijos);

/** Las grandes empresas del sector (Fase 54), para ir a la ficha de cada una. */
function susEmpresas({ estado, verEmpresa }: Contexto, rama: Rama): HTMLElement[] {
  const suyas = (estado.empresas?.lista ?? []).filter((e) => e.rama === rama);
  if (!verEmpresa || !suyas.length) return [];
  return [
    bloque(
      'empresas',
      t(`${v}.susEmpresas`),
      el(
        'div',
        { class: 'sectores__empresas' },
        ...suyas.map((e) => {
          const b = boton(
            '',
            () => {
              sonar('pestana');
              verEmpresa(e.id);
            },
            { class: 'industria__candidato', 'data-foco': `sector-empresa-${e.id}` },
          );
          b.append(emblemaDe(e, 28), el('span', {}, nombreEmpresa(e)));
          return b;
        }),
      ),
    ),
  ];
}

/** El gráfico se dibuja al abrir el sector; con un trimestre nuevo, solo avanza. */
let pintado = '';
function elGrafico({ partida, pais, estado }: Contexto, rama: Rama): HTMLElement[] {
  const { serie, serieDesde } = estado.ramas;
  if (!serie || serie.length < 3 || !serieDesde) return [];
  const i = Object.keys(FICHAS).indexOf(rama);
  const empieza = Number(serieDesde.slice(0, 4)) + (Number(serieDesde.slice(5, 7)) - 1) / 12;
  const puntos = serie.map((s, k): [number, number] => [
    Math.round(1000 * (empieza + k / 4)) / 1000,
    s[i]!,
  ]);
  const clave = `${partida.id}·${pais}·${rama}`;
  const estrena = pintado.split('|')[0] !== clave;
  const avanza = !estrena && pintado !== `${clave}|${puntos.length}`;
  pintado = `${clave}|${puntos.length}`;
  const cada = Math.max(1, Math.ceil(puntos.length / 4 / 8));
  return [
    graficoLineas({
      titulo: t(`${v}.grafico`),
      alto: 170,
      series: [{ nombre: t(`${v}.graficoSerie`), puntos }],
      marcasX: puntos.map(([x]) => x).filter((x) => x % cada === 0),
      formatoX: (x) => String(Math.floor(x + 0.001)),
      formatoY: (y) => dolares(1e6 * y),
      desdeCero: false,
      etiquetas: false,
      animado: estrena,
      latido: avanza,
    }),
  ];
}

const notaEnPalabras = (n: number): 'bueno' | 'medio' | 'malo' =>
  n >= 0.58 ? 'bueno' : n >= 0.4 ? 'medio' : 'malo';

function queHacer(
  { partida, pais, estado, repintar, mandar, hacerPlan }: Contexto,
  { rama, nivel: hoy }: FilaRama,
): HTMLElement {
  if (rama === 'publicos') {
    return bloque('hacer', t(`${v}.hacer`), nota(t(`${v}.impide.estado`)));
  }
  const nivel = mirada.nivel ?? hoy;
  const plan = planDe(estado, rama);
  const prever = (n: NivelAyuda) => preverAyuda(partida, pais, rama, n)!;
  const p = prever(nivel);
  const cambia = nivel !== hoy;
  const queda = estado.ramas.ayudas?.[rama]?.queda ?? 0;
  const botones = NIVELES_AYUDA.map((n) => {
    const { coste } = prever(n);
    const b = boton(
      '',
      () => {
        sonar('pestana');
        mirada.nivel = n;
        repintar();
      },
      {
        class: 'sectores__nivel',
        'aria-pressed': String(n === nivel),
        'data-nivel': String(n),
        'data-foco': `nivel-${n}`,
        ...(n === hoy ? { 'data-hoy': '' } : {}),
      },
    );
    const cuanto = `${coste > 0 ? '−' : '+'}${dolares(Math.abs(coste))}`;
    b.append(
      el('b', {}, t(`${v}.niveles.${n}`)),
      el('small', {}, n === 0 ? t(`${v}.gratis`) : t(`${v}.alAnio`, { n: cuanto })),
    );
    return b;
  });
  return bloque(
    'hacer',
    t(`${v}.hacer`),
    nota(t(`${v}.hacerNota`)),
    el(
      'div',
      { class: 'sectores__niveles', role: 'group', 'aria-label': t(`${v}.hacer`) },
      ...botones,
    ),
    nivel > 0
      ? nota(t(`${v}.aprovecha.${notaEnPalabras(p.nota)}`))
      : nivel < 0
        ? nota(t(`${v}.seVa.${FICHAS[rama].seVa >= 0.5 ? 'mucho' : 'poco'}`))
        : null,
    hoy > 0 && nivel <= 0 && queda > 0.005
      ? nota(t(`${v}.seQueda`, { n: cambioPorCiento(queda) }))
      : null,
    p.no === 'espera' || p.no === 'maximo'
      ? nota(
          t(`${v}.impide.${p.no}`, {
            fecha: formatearFechaLarga(p.desde ?? partida.fecha),
            n: String(config.ayuda.maximo),
          }),
        )
      : null,
    cambia && !p.no
      ? el(
          'ul',
          { class: 'gob__cifras', 'aria-live': 'polite' },
          ...(p.coste
            ? [
                cifra(
                  t(`${v}.prevision.${p.coste > 0 ? 'coste' : 'ingreso'}`),
                  dolares(Math.abs(p.coste)),
                  p.coste > 0 ? 'mal' : 'bien',
                ),
              ]
            : []),
          cifra(
            t(`${v}.prevision.produce`),
            `${dolares(p.sigue)} → ${dolares(p.llega)}`,
            tonoDe(p.llega - p.sigue),
          ),
          cifra(
            t(`${v}.prevision.empleos`),
            `${p.empleos < 0 ? '−' : '+'}${enteros(Math.abs(p.empleos))}`,
            tonoDe(p.empleos),
          ),
          cifra(
            t(`${v}.prevision.total`),
            t(`${v}.alAnio`, { n: `${p.pib < 0 ? '−' : '+'}${dolares(Math.abs(p.pib))}` }),
            tonoDe(p.pib),
          ),
          cifra(t('juego.internet.popularidad'), conSigno(p.popularidad), tonoDe(p.popularidad)),
        )
      : null,
    cambia && !p.no
      ? aplicarODeshacer(
          'ayuda',
          () => mandar({ ayuda: { rama, nivel } }, nivel > hoy ? 'sectorEnMarcha' : undefined),
          () => {
            delete mirada.nivel;
            repintar();
          },
        )
      : null,
    // Lo que tarda más y llega más lejos: un plan (Fase 53).
    ...(hacerPlan && !cambia && puedeTenerPlan(rama)
      ? [
          plan
            ? nota(
                t(`${v}.conPlan`, {
                  plan: nombreClase(plan.clase).toLocaleLowerCase('es'),
                  fecha: formatearMes(plan.hasta),
                }),
              )
            : null,
          el(
            'div',
            { class: 'gob__acciones' },
            boton(
              t(`juego.industria.${plan ? 'ver' : 'verPlan'}`),
              () => {
                sonar('boton');
                hacerPlan(rama);
              },
              { 'data-foco': 'sector-plan' },
            ),
          ),
        ]
      : []),
  );
}
function loQueHaceSuGobierno({ nivel }: FilaRama): HTMLElement | null {
  if (!nivel) return null;
  return nota(
    t(`${v}.enOtro.${nivel > 0 ? 'ayuda' : 'impuesto'}`, {
      nivel: nombreNivelAyuda(nivel).toLocaleLowerCase('es'),
    }),
  );
}

function barra(parte: number, tono: string): HTMLElement {
  const linea = el('span', { class: 'recursos__parte', 'data-tono': tono }, el('i', {}));
  linea.style.setProperty('--parte', String(Math.max(0, Math.min(1, parte))));
  return linea;
}
function loQueNecesita({ pais, estado }: Contexto, rama: Rama): HTMLElement {
  const encaje = encajeDe(pais, estado, rama);
  return bloque(
    'necesita',
    t(`${v}.necesita`),
    el(
      'ul',
      { class: 'recursos__quien sectores__barras' },
      ...encaje.tiene.map(([que, tiene]) =>
        el(
          'li',
          { 'data-necesidad': que },
          el('span', {}, t(`${v}.necesidades.${que}`)),
          barra(tiene, notaEnPalabras(tiene)),
          el('strong', {}, `${Math.round(100 * tiene)}`),
        ),
      ),
    ),
    nota(`${t(`${v}.encaje.${notaEnPalabras(encaje.nota)}`)} (${Math.round(100 * encaje.nota)}).`),
    nota(t(`${v}.necesitaNota`)),
  );
}
function porQueHaCambiado(
  { partida, pais, estado }: Contexto,
  { rama, desde2010 }: FilaRama,
): HTMLElement {
  const ayuda = estado.ramas.ayudas?.[rama]?.va ?? 0;
  const parado = estado.ramas.parado?.[rama] ?? 0;
  const suyos = [
    ...porQueCambia(partida, pais, estado, rama).map(([m, n]) => [m, Math.exp(n) - 1] as const),
    ['ayuda', ayuda] as const,
    ['paron', -parado] as const,
    ['plan', porPlanes(estado.ramas.mejoras?.[rama]) - 1] as const,
    ['empresas', porFirmas(estado.ramas.mejoras?.[rama]) - 1] as const,
  ];
  // Lo que queda por explicar es lo que ha cambiado toda la economía del país.
  const resto = (1 + desde2010) / suyos.reduce((n, [, x]) => n * (1 + x), 1) - 1;
  const motivos = [...suyos, ['pais', resto] as const]
    .filter(([, n]) => Math.abs(n) >= 0.01)
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    .slice(0, 5);
  return bloque(
    'motivos',
    t(`${v}.porQue`),
    motivos.length
      ? el(
          'ul',
          { class: 'sectores__motivos' },
          ...motivos.map(([m, n]) =>
            el(
              'li',
              { 'data-tono': n > 0 ? 'bien' : 'mal' },
              el('span', {}, motivoDe(m, n > 0)),
              el('strong', {}, loQueCambia(n)),
            ),
          ),
        )
      : nota(t(`${v}.porQueNada`)),
  );
}
function loQueGasta({ partida, estado, elegir }: Contexto, rama: Rama): HTMLElement {
  return bloque(
    'gasta',
    t(`${v}.gasta`),
    el(
      'ul',
      { class: 'sectores__gasta' },
      ...porQueCuesta(partida, estado, rama).map(([que, parte, sube]) => {
        const { nombre, icono: dibujo } = entradaDe(que);
        const suma = Math.round(100 * sube);
        return el(
          'li',
          { 'data-entrada': que },
          icono(dibujo),
          que in FICHAS
            ? boton(nombre, () => elegir(que as Rama), {
                class: 'regiones__nombre',
                'data-foco': `gasta-${que}`,
              })
            : el('span', {}, nombre),
          el('strong', {}, enPartes(parte)),
          el(
            'em',
            { 'data-tono': suma > 0 ? 'mal' : suma < 0 ? 'bien' : undefined },
            suma === 0 ? t(`${v}.igual`) : cambioPorCiento(suma / 100),
          ),
        );
      }),
    ),
    nota(t(`${v}.gastaNota`)),
  );
}
function quienUsa({ elegir }: Contexto, rama: Rama): HTMLElement {
  const usan = quienLoUsa(rama).slice(0, 6);
  return bloque(
    'usan',
    t(`${v}.usan`),
    usan.length
      ? el(
          'ul',
          { class: 'sectores__gasta' },
          ...usan.map(([r, parte]) =>
            el(
              'li',
              { 'data-entrada': r },
              icono(ICONO_RAMA[r]),
              boton(nombreRama(r), () => elegir(r), {
                class: 'regiones__nombre',
                'data-foco': `usa-${r}`,
              }),
              el('strong', {}, enPartes(parte)),
            ),
          ),
        )
      : nota(t(`${v}.usanNadie`)),
  );
}
function losQueMasHacen(
  { partida }: Contexto,
  paises: readonly { pais: string; parte: number }[],
): HTMLElement {
  const mayor = paises[0]?.parte ?? 1;
  return bloque(
    'quien',
    t(`${v}.quien`),
    el(
      'ol',
      { class: 'recursos__quien' },
      ...paises.map(({ pais, parte }) =>
        el(
          'li',
          pais === partida.jugador.paisId ? { 'data-propio': '' } : {},
          el('span', {}, nombrePais(pais)),
          barra(parte / mayor, 'pais'),
          el('strong', {}, enPartes(parte)),
        ),
      ),
    ),
  );
}

// ── Todos ──

function laLista(
  { elegir }: Contexto,
  filas: readonly FilaRama[],
  elegida: Rama | undefined,
): HTMLElement {
  const porAnio = filas.some((f) => f.cambio !== null);
  return el(
    'section',
    { class: 'banco__panel', 'aria-label': t(`${v}.todos`) },
    titulo(t(`${v}.todos`), filas.length),
    el(
      'table',
      { class: 'banco__tabla infra__tabla recursos__lista sectores__lista' },
      el(
        'thead',
        {},
        el(
          'tr',
          {},
          ...['sector', 'parte', 'empleos', porAnio ? 'cambio' : 'desde2010'].map((x) =>
            el('th', { scope: 'col' }, t(`${v}.columnas.${x}`)),
          ),
        ),
      ),
      el(
        'tbody',
        {},
        ...filas.map((f) => {
          const n = porAnio ? (f.cambio ?? 0) : f.desde2010;
          return el(
            'tr',
            { 'data-rama': f.rama, ...(f.rama === elegida ? { 'data-elegida': '' } : {}) },
            el(
              'th',
              { scope: 'row' },
              el(
                'span',
                { class: 'recursos__nombre' },
                icono(ICONO_RAMA[f.rama]),
                el(
                  'span',
                  {},
                  boton(nombreRama(f.rama), () => elegir(f.rama), {
                    class: 'regiones__nombre',
                    title: elSector(f.rama),
                    'aria-pressed': String(f.rama === elegida),
                    'data-foco': `sector-${f.rama}`,
                  }),
                  f.nivel ? el('small', {}, nombreNivelAyuda(f.nivel)) : null,
                ),
              ),
            ),
            celda(enPartes(f.parte)),
            celda(enteros(f.empleos)),
            celda(loQueCambia(n), tonoDe(Math.round(1000 * n))),
          );
        }),
      ),
    ),
  );
}

// ── En la ficha de un país ──

/** Los sectores más grandes de un país, para su ficha, y el botón para verlos todos. */
export function sectoresDeLaFicha(
  partida: Partida,
  pais: string,
  abrir: () => void,
): HTMLElement[] {
  const filas = filasDeRamas(partida, pais).slice(0, 6);
  if (filas.length === 0) return [];
  const mayor = filas[0]!.parte;
  return [
    el('h3', { class: 'panel-pais__apartado' }, t(`${v}.ficha.titulo`)),
    el(
      'ul',
      { class: 'sectores-ficha' },
      ...filas.map((f) =>
        el(
          'li',
          { 'data-rama': f.rama },
          icono(ICONO_RAMA[f.rama]),
          el('span', {}, nombreRama(f.rama)),
          barra(f.parte / mayor, 'pais'),
          el('strong', {}, enPartes(f.parte)),
        ),
      ),
    ),
    boton(t(`${v}.ficha.ver`), abrir, { class: 'boton boton--pequeno panel-pais__comparar' }),
  ];
}
