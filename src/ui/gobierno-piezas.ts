/**
 * Piezas comunes de las pantallas del Gobierno (tarea f29-t4): el retrato de un ministro, sus tres
 * medidores, sus avisos y cómo puede salir una medida.
 */
import { icono, type NombreIcono } from '../av/iconos';
import { rasgosDe, svgRetrato, type Rasgos } from '../av/retratos';
import { t } from '../i18n';
import type { PaisConDatos } from '../sim/acontecimientos';
import type { ResultadoLey } from '../sim/decisiones-ia';
import {
  competenciaDe,
  novatada,
  vacante,
  type Gabinete,
  type Ministro,
  type Perfil,
} from '../sim/ministros';
import { dependeDe, dependientes } from '../sim/presidencia';
import { personaDe } from '../sim/personas';
import type { Ministerio } from '../sim/presupuesto';
import { sonar } from './componentes/sonidos';
import { el, type Hijo } from './dom';
import { conSigno } from './hechos-vista';
import { cargoDe, datosDelPais, nombreMinisterio } from './nombres-gobierno';
import './estilos/gobierno.css';
import './estilos/prestamos.css';

/** El Gobierno del jugador, con sus datos. */
export type ConGabinete = PaisConDatos & { gabinete: Gabinete };

export const nota = (texto: string, { clase = '' } = {}): HTMLElement =>
  el('p', { class: clase ? `gob__nota ${clase}` : 'gob__nota' }, texto);
export const titulo = (texto: string, cuantos?: number): HTMLElement =>
  el(
    'h3',
    { class: 'panel-pais__apartado gob__titulo' },
    texto,
    cuantos ? el('span', { class: 'gob__cuantos' }, String(cuantos)) : null,
  );
export function boton(
  texto: string,
  alPulsar: () => void,
  atributos: Parameters<typeof el>[1] & object = {},
): HTMLButtonElement {
  const b = el('button', { type: 'button', class: 'boton', ...atributos }, texto);
  b.addEventListener('click', alPulsar);
  return b as HTMLButtonElement;
}
export function puntos(n: number): string {
  const texto = conSigno(n);
  return t(`juego.hechos.${/^\D1$/.test(texto) ? 'punto' : 'puntos'}`, { puntos: texto });
}
export const porCiento = (n: number): string => `${Math.round(100 * n)} %`;
/** Un porcentaje con signo: «+8 %». */
export const cambioPorCiento = (n: number): string => `${conSigno(Math.round(1000 * n) / 10)} %`;

/** Una cifra con su nombre, en una fila de cifras. */
export const cifra = (
  nombre: string,
  valor: string,
  tono?: 'bien' | 'mal',
  ayuda?: string,
): HTMLElement =>
  el('li', { 'data-tono': tono, title: ayuda }, el('span', {}, nombre), el('strong', {}, valor));
export const tonoDe = (n: number): 'bien' | 'mal' | undefined =>
  n > 0 ? 'bien' : n < 0 ? 'mal' : undefined;
export const cifras = (...hijos: Hijo[]): HTMLElement =>
  el('ul', { class: 'gob__cifras' }, ...hijos);

/** Los botones para ir de una parte a otra de una pestaña, cada uno con su icono. */
export function botonesDePartes<P extends string>(
  partes: Readonly<Record<P, NombreIcono>>,
  actual: P | null,
  textos: { etiqueta: string; de: (parte: P) => string },
  alElegir: (parte: P) => void,
): HTMLElement {
  return el(
    'div',
    { class: 'deuda-tesoro__partes', role: 'group', 'aria-label': textos.etiqueta },
    ...(Object.keys(partes) as P[]).map((id) => {
      const b = el(
        'button',
        {
          type: 'button',
          class: 'deuda-tesoro__parte',
          'data-parte': id,
          'aria-pressed': String(id === actual),
        },
        icono(partes[id]),
        el('span', {}, textos.de(id)),
      );
      b.addEventListener('click', () => {
        if (id !== actual) alElegir(id);
      });
      return b;
    }),
  );
}

// ── Personas ──

/** La ropa de los grupos cerrados; los demás, la de su país. */
const ROPA: Partial<Record<Perfil, Partial<Rasgos>>> = {
  militar: { ropa: 'uniforme', colorRopa: '#4a5540' },
};
/** Países con población de orígenes muy distintos: qué parte de los ministros lo refleja. */
const DIVERSOS: Record<string, number> = {
  USA: 0.3,
  BRA: 0.3,
  CAN: 0.22,
  GBR: 0.15,
  FRA: 0.12,
  NLD: 0.12,
  BEL: 0.1,
  AUS: 0.1,
  NZL: 0.2,
  COL: 0.2,
  CUB: 0.35,
};
const tonoDePiel = (pais: string, semilla: number): readonly [number, number] | undefined =>
  (semilla % 100) / 100 < (DIVERSOS[pais] ?? 0) ? [3, 7] : undefined;
const dibujados = new Map<string, string>();

/** El retrato de un ministro: siempre el mismo para la misma persona. */
export function retratoDe(
  pais: string,
  ministro: Pick<Ministro, 'semilla' | 'perfil'>,
  clase = '',
): HTMLElement {
  const persona = personaDe(pais, ministro.semilla);
  const marco = el('span', {
    class: `gob__retrato ${clase}`,
    role: 'img',
    'aria-label': t('juego.mapa.pais.cargos.retrato', { nombre: persona.nombre }),
  });
  if (vacante(ministro as Ministro)) {
    marco.dataset.vacante = '';
    marco.append(icono('ministros'));
    return marco;
  }
  const clave = `${pais}-${ministro.semilla}-${ministro.perfil}`;
  let svg = dibujados.get(clave);
  if (!svg) {
    const rasgos = {
      ...rasgosDe({
        pais,
        ...datosDelPais(pais),
        sexo: persona.sexo,
        edad: 2010 - persona.nacimiento,
        persona: `ministro-${ministro.semilla}`,
        tonoPiel: tonoDePiel(pais, ministro.semilla),
      }),
      ...(persona.sexo === 'h' ? ROPA[ministro.perfil] : {}),
    };
    svg = svgRetrato(rasgos, '#22324f');
    if (dibujados.size > 400) dibujados.clear();
    dibujados.set(clave, svg);
  }
  // (El SVG lo dibuja el propio juego, sin textos de fuera.)
  marco.innerHTML = svg;
  return marco;
}

export const nivelDe = (n: number): string => (n >= 65 ? 'alto' : n >= 42 ? 'medio' : 'bajo');

/** Un medidor pequeño de 0 a 100, con su número. */
export function medidorDe(
  id: 'competencia' | 'lealtad' | 'imagen' | 'acierto' | 'preparacion',
  valor: number,
): HTMLElement {
  const n = Math.round(valor);
  const barra = el('i', {});
  barra.style.inlineSize = `${n}%`;
  return el(
    'li',
    { 'data-nivel': nivelDe(n), title: t(`juego.gobierno.ayuda.${id}`) },
    el('span', {}, t(`juego.gobierno.medidores.${id}`)),
    el('span', { class: 'gob__medidor' }, barra),
    el('strong', {}, String(n)),
  );
}

export const medidoresDe = (ministro: Ministro, fecha: string): HTMLElement =>
  el(
    'ul',
    { class: 'gob__medidores' },
    medidorDe('competencia', competenciaDe(ministro, fecha)),
    medidorDe('lealtad', ministro.lealtad),
    medidorDe('imagen', ministro.imagen),
  );

/** «Experto · 52 años · centroizquierda». */
export function quienEs(pais: string, ministro: Ministro, fecha: string): string {
  const persona = personaDe(pais, ministro.semilla);
  return [
    t(`juego.gobierno.perfiles.${ministro.perfil}.${persona.sexo}`),
    t('juego.gobierno.edad', { n: Number(fecha.slice(0, 4)) - persona.nacimiento }),
    t(`juego.gobierno.ideas.${persona.ideologia + 2}`),
  ].join(' · ');
}

/** Lo que conviene saber de quien lleva un ministerio, en etiquetas. */
export function avisosDe(gabinete: Gabinete, m: Ministerio, fecha: string): HTMLElement[] {
  const ministro = gabinete.ministros[m];
  const lista: [string, string, string?][] = [];
  const de = dependeDe(gabinete, m);
  if (de) lista.push(['depende', 'neutro', nombreMinisterio(de)]);
  else if (vacante(ministro)) lista.push(['vacante', 'mal']);
  if (gabinete.prioridades?.ministerios.includes(m)) lista.push(['prioridad', 'bien']);
  if (ministro.escandalo) lista.push(['escandalo', 'mal']);
  if ((ministro.culpa ?? '') > fecha) lista.push(['culpa', 'mal']);
  if (!vacante(ministro) && ministro.lealtad < 35) lista.push(['descontento', 'mal']);
  if (!vacante(ministro) && novatada(ministro, fecha) > 0) lista.push(['novato', 'neutro']);
  const suyos = dependientes(gabinete, m);
  if (suyos.length > 0) lista.push(['lleva', 'neutro', suyos.map(nombreMinisterio).join(', ')]);
  return lista.map(([id, tono, otro]) =>
    el(
      'span',
      { class: 'gob__aviso', 'data-tono': tono, title: t(`juego.gobierno.avisos.${id}.texto`) },
      t(`juego.gobierno.avisos.${id}.titulo`, { ministerio: otro ?? '' }),
    ),
  );
}

/** Quién lleva un ministerio: retrato, nombre, perfil y medidores. */
export function fichaDelMinistro(
  gabinete: Gabinete,
  m: Ministerio,
  fecha: string,
  ...acciones: Hijo[]
): HTMLElement {
  const ministro = gabinete.ministros[m];
  const persona = personaDe(gabinete.pais, ministro.semilla);
  const libre = vacante(ministro);
  return el(
    'div',
    { class: 'gob__ficha' },
    retratoDe(gabinete.pais, ministro, 'gob__retrato--grande'),
    el(
      'div',
      { class: 'gob__quien' },
      el('strong', {}, libre ? t('juego.gobierno.sinMinistro') : persona.nombre),
      el(
        'span',
        { class: 'gob__cargo' },
        libre ? t('juego.gobierno.interino') : cargoDe(gabinete.pais, m, persona.sexo),
      ),
      libre ? null : el('span', { class: 'gob__detalle' }, quienEs(gabinete.pais, ministro, fecha)),
      el('span', { class: 'gob__avisos' }, ...avisosDe(gabinete, m, fecha)),
    ),
    libre ? null : medidoresDe(ministro, fecha),
    acciones.some(Boolean) ? el('div', { class: 'gob__acciones' }, ...acciones) : null,
  );
}

// ── Medidas ──

export const RESULTADOS: readonly ResultadoLey[] = ['bien', 'regular', 'mal'];

/** Con qué probabilidad sale bien, a medias o mal: una barra con sus tres partes. */
export function barraDeResultados(sale: Record<ResultadoLey, number>): HTMLElement {
  const texto = RESULTADOS.map((r) =>
    t(`juego.consejo.resultados.${r}`, { n: porCiento(sale[r]) }),
  );
  return el(
    'div',
    { class: 'gob__resultados' },
    el(
      'div',
      { class: 'gob__barra', role: 'img', 'aria-label': texto.join(', ') },
      ...RESULTADOS.map((r) => {
        const parte = el('span', { 'data-resultado': r });
        parte.style.flexGrow = String(Math.max(0.01, sale[r]));
        return parte;
      }),
    ),
    el(
      'ul',
      { class: 'gob__leyenda' },
      ...RESULTADOS.map((r, i) => el('li', { 'data-resultado': r }, texto[i]!)),
    ),
  );
}
/** Una lista para elegir, con su nombre. */
export function desplegable(
  nombre: string,
  foco: string,
  opciones: readonly (readonly [valor: string, texto: string])[],
  actual: string,
  alElegir: (valor: string) => void,
): HTMLElement {
  const elegir = el(
    'select',
    { class: 'lugar__lista', 'aria-label': nombre, 'data-foco': foco },
    ...opciones.map(([valor, texto]) =>
      el('option', { value: valor, ...(valor === actual ? { selected: '' } : {}) }, texto),
    ),
  );
  elegir.addEventListener('change', () => {
    sonar('pestana');
    elegir.blur();
    alElegir(elegir.value);
  });
  return el('label', { class: 'sectores__pais' }, el('span', {}, nombre), elegir);
}
