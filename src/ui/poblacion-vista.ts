/**
 * Política › Población (tarea f35-t1): cuántos habitantes tiene el país, cuántos nacen, mueren, llegan y
 * se van, la pirámide de edades de ahora y la que habrá en 2030 y en 2050 si todo sigue igual, y lo que
 * eso cambia en los trabajadores, las pensiones y los servicios.
 */
import { icono } from '../av/iconos';
import { dolares, puntos } from '../compartido/formato';
import { t } from '../i18n';
import config from '../sim/config/demografia.json';
import {
  edadMediana,
  enEdadDeTrabajar,
  esperanzaDeVida,
  habitantes,
  mayores,
  proyectar,
  usuarios,
  type Demografia,
} from '../sim/demografia';
import { medidasDe } from '../sim/familias';
import type { EstadoPais, Partida } from '../sim/partida';
import { entornoDe } from '../sim/poblacion';
import { crearPiramide, maximoDe } from './componentes/piramide';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import { apartadoEvolucion } from './evolucion';
import { cambioPorCiento, cifra, nota, titulo } from './gobierno-piezas';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/banco-central.css';
import './estilos/gobierno.css';
import './estilos/indicadores.css';
import './estilos/poblacion.css';

const C = 'juego.poblacion';
/** El año que se enseña en la pirámide: el de ahora o uno de los que vienen. */
let elegido: 'ahora' | number = 'ahora';
/** «Ver cómo cambia»: los años de cada paso y lo que dura (milisegundos). */
const PASO = { anios: 2, dura: 420 };

export type EstadoConDemografia = EstadoPais & {
  economia: NonNullable<EstadoPais['economia']>;
  presupuesto: NonNullable<EstadoPais['presupuesto']>;
  demografia: Demografia;
};
export const conDemografia = (e: EstadoPais | undefined): e is EstadoConDemografia =>
  Boolean(e?.economia && e.presupuesto && e.demografia);

/** Los años que faltan para el 1 de enero de un año. */
const aniosHasta = (anio: number, fecha: string): number =>
  (Date.UTC(anio, 0, 1) - Date.parse(fecha)) / (365.25 * 864e5);

/** Los años de la proyección que aún no han llegado, y cómo será la población en cada uno. */
export function proyecciones(
  estado: EstadoConDemografia,
  fecha: string,
): { anio: number; d: Demografia }[] {
  const entorno = { ...entornoDe(estado), medidas: medidasDe(estado, true) };
  return proximosAnios(fecha).map(({ anio, faltan }) => ({
    anio,
    d: proyectar(estado.demografia, faltan, entorno),
  }));
}
/** Los años de la proyección que aún no han llegado, y lo que falta para cada uno. */
export const proximosAnios = (fecha: string): { anio: number; faltan: number }[] =>
  config.proyeccion
    .map((anio) => ({ anio, faltan: aniosHasta(anio, fecha) }))
    .filter(({ faltan }) => faltan > 0.5);

/** Personas de 15 a 64 años por cada una de 65 o más. */
const porCadaMayor = (d: Demografia): number => {
  const deTrabajar = [d.h, d.m].reduce((n, l) => n + l.slice(3, 13).reduce((a, b) => a + b, 0), 0);
  return deTrabajar / Math.max(1, mayores(d));
};

function lasCifras(d: Demografia): HTMLElement {
  const neto = d.alAnio.llegadas - d.alAnio.salidas;
  return el(
    'ul',
    { class: 'gob__cifras poblacion__cifras' },
    cifra(t(`${C}.habitantes`), corto(habitantes(d))),
    cifra(t(`${C}.nacen`), corto(d.alAnio.nacimientos)),
    cifra(t(`${C}.mueren`), corto(d.alAnio.muertes)),
    cifra(t(`${C}.migracion`), `${neto > 0 ? '+' : ''}${corto(neto)}`),
    cifra(t(`${C}.hijos`), puntos(d.hijos)),
    cifra(t(`${C}.esperanza`), t(`${C}.anios`, { anios: puntos(esperanzaDeVida(d)) })),
    cifra(t(`${C}.mediana`), t(`${C}.anios`, { anios: puntos(edadMediana(d)) })),
  );
}

/** La tabla con lo que hay ahora y lo que habrá. */
function tablaProyeccion(
  estado: EstadoConDemografia,
  futuro: { anio: number; d: Demografia }[],
): HTMLElement {
  const { demografia: hoy, presupuesto } = estado;
  /** `bueno`: 1, mejor cuantos más; −1, mejor cuantos menos; 0, ni lo uno ni lo otro. */
  const fila = (
    clave: string,
    valor: (d: Demografia) => number,
    texto: (n: number) => string,
    bueno: -1 | 0 | 1,
  ): HTMLElement =>
    el(
      'tr',
      {},
      el('th', { scope: 'row' }, t(`${C}.proyeccion.${clave}`)),
      el('td', {}, texto(valor(hoy))),
      ...futuro.map(({ d }) => {
        const cambio = valor(d) / valor(hoy) - 1;
        const tono = Math.abs(cambio) < 0.02 || !bueno ? undefined : cambio * bueno > 0;
        return el(
          'td',
          {},
          texto(valor(d)),
          el(
            'small',
            { 'data-tono': tono === undefined ? undefined : tono ? 'bien' : 'mal' },
            cambioPorCiento(cambio),
          ),
        );
      }),
    );
  const { pensiones } = presupuesto.transversales;
  return el(
    'div',
    { class: 'poblacion__proyeccion' },
    el(
      'table',
      {},
      el(
        'thead',
        {},
        el(
          'tr',
          {},
          el('th', {}, ''),
          el('th', { scope: 'col' }, t(`${C}.ahora`)),
          ...futuro.map(({ anio }) => el('th', { scope: 'col' }, String(anio))),
        ),
      ),
      el(
        'tbody',
        {},
        fila('habitantes', habitantes, corto, 0),
        fila('trabajadores', enEdadDeTrabajar, corto, 1),
        fila('mayores', mayores, corto, 0),
        fila('porCadaMayor', porCadaMayor, puntos, 1),
        fila('pensiones', (d) => (pensiones * mayores(d)) / mayores(hoy), dolares, -1),
        fila('sanidad', (d) => usuarios(d, 'sanidad') / usuarios(hoy, 'sanidad'), indice, -1),
        fila('alumnos', (d) => usuarios(d, 'educacion') / usuarios(hoy, 'educacion'), indice, 0),
      ),
    ),
  );
}
/** Los usuarios de un servicio, con los de ahora como 100. */
const indice = (n: number): string => String(Math.round(100 * n));

/** Qué cambia este año en la economía y en el presupuesto. */
function queCambia(estado: EstadoConDemografia): HTMLElement {
  const { demografia, economia, presupuesto } = estado;
  const enUnAnio = proyectar(demografia, 1, entornoDe(estado));
  const crece = (servicio: 'sanidad' | 'educacion'): number =>
    usuarios(enUnAnio, servicio) / usuarios(demografia, servicio) - 1;
  const trabajo = economia.crecimientoTrabajo ?? 0;
  const pensionistas = presupuesto.crecimientoMayores ?? 0;
  const linea = (
    clave: string,
    cambio: number,
    bueno: -1 | 1,
    valores: Record<string, string> = {},
  ): HTMLElement => {
    const sentido = Math.abs(cambio) < 0.0005 ? 'igual' : cambio > 0 ? 'sube' : 'baja';
    const tono = sentido === 'igual' ? undefined : cambio * bueno > 0 ? 'bien' : 'mal';
    return el(
      'li',
      {},
      el('span', {}, t(`${C}.cambia.${clave}.nombre`)),
      el('strong', { 'data-tono': tono }, cambioPorCiento(cambio)),
      el('small', {}, t(`${C}.cambia.${clave}.${sentido}`, valores)),
    );
  };
  const enPensiones = presupuesto.transversales.pensiones * Math.abs(pensionistas);
  return el(
    'ul',
    { class: 'poblacion__cambia' },
    linea('trabajadores', trabajo, 1),
    linea('pensionistas', pensionistas, -1, { dinero: dolares(enPensiones) }),
    linea('sanidad', crece('sanidad'), -1),
    linea('alumnos', crece('educacion'), -1),
  );
}

export function vistaPoblacion({ partida }: { partida: Partida }): VistaRefrescable {
  const piramide = crearPiramide();
  let motivo: 'mes' | 'eleccion' | null = null;
  // La pirámide pasa por todos los años, hasta el último de la proyección.
  let pasando: ReturnType<typeof setTimeout> | null = null;
  const cine = el('button', { type: 'button', class: 'poblacion__cine', 'data-foco': 'cine' });
  const parar = (): void => {
    if (pasando) clearTimeout(pasando);
    pasando = null;
    cine.replaceChildren(icono('seguir'), t(`${C}.reproducir`));
  };
  parar();
  const pasar = (estado: EstadoConDemografia): void => {
    const desde = estado.demografia;
    const entorno = { ...entornoDe(estado), medidas: medidasDe(estado, true) };
    const ultimo = Math.max(...proximosAnios(partida.fecha).map(({ anio }) => anio));
    const maximo = maximoDe(desde, ...proyecciones(estado, partida.fecha).map(({ d }) => d));
    let anio = Number(partida.fecha.slice(0, 4));
    let d = desde;
    const siguiente = (): void => {
      if (!piramide.elemento.isConnected) return parar();
      if (anio >= ultimo) {
        parar();
        elegido = ultimo;
        vista.actualizar();
        return;
      }
      const pasan = Math.min(PASO.anios, ultimo - anio);
      anio += pasan;
      d = proyectar(d, pasan, entorno);
      piramide.poner(d, { maximo, marca: desde });
      cine.replaceChildren(icono('pausa'), String(anio));
      pasando = setTimeout(siguiente, PASO.dura);
    };
    piramide.poner(d, { maximo, marca: desde });
    pasando = setTimeout(siguiente, PASO.dura);
  };
  cine.addEventListener('click', () => {
    sonar('pestana');
    const estado = partida.paises[partida.jugador.paisId];
    if (!pasando && conDemografia(estado)) return pasar(estado);
    parar();
    vista.actualizar();
  });
  const vista = crearVista('banco poblacion', (elemento) => {
    const estado = partida.paises[partida.jugador.paisId];
    if (!conDemografia(estado)) {
      elemento.replaceChildren(nota(t(`${C}.sinDatos`)));
      return;
    }
    const { demografia } = estado;
    const futuro = proyecciones(estado, partida.fecha);
    const suyo = futuro.find(({ anio }) => anio === elegido);
    if (!suyo) elegido = 'ahora';
    const ver = (id: 'ahora' | number): HTMLElement => {
      const b = el(
        'button',
        {
          type: 'button',
          'aria-pressed': String(id === elegido),
          'data-foco': `anio-${id}`,
        },
        id === 'ahora' ? t(`${C}.ahora`) : String(id),
      );
      b.addEventListener('click', () => {
        parar();
        sonar('pestana');
        elegido = id;
        vista.actualizar();
      });
      return b;
    };
    elemento.replaceChildren(
      lasCifras(demografia),
      el(
        'div',
        { class: 'poblacion__cuerpo' },
        el(
          'section',
          { class: 'banco__panel', 'aria-label': t(`${C}.edades`) },
          el(
            'div',
            { class: 'indicadores__mandos' },
            titulo(t(`${C}.edades`)),
            el(
              'div',
              {
                class: 'indicadores__periodos',
                role: 'group',
                'aria-label': t(`${C}.anioDeLaPiramide`),
              },
              ver('ahora'),
              ...futuro.map(({ anio }) => ver(anio)),
            ),
            futuro.length > 0 ? cine : null,
          ),
          piramide.elemento,
        ),
        el(
          'div',
          { class: 'poblacion__lado' },
          el(
            'section',
            { class: 'banco__panel', 'aria-label': t(`${C}.proyeccion.titulo`) },
            titulo(t(`${C}.proyeccion.titulo`)),
            tablaProyeccion(estado, futuro),
            nota(t(`${C}.proyeccion.nota`)),
          ),
          el(
            'section',
            { class: 'banco__panel', 'aria-label': t(`${C}.cambia.titulo`) },
            titulo(t(`${C}.cambia.titulo`)),
            queCambia(estado),
          ),
        ),
      ),
      ...graficos(demografia, motivo, () => {
        motivo = 'eleccion';
        vista.actualizar();
      }),
    );
    motivo = 'mes';
    // (Mientras pasan los años, la pirámide va por su cuenta.)
    if (pasando) return;
    // (Las barras se mueven cuando ya están en la pantalla.)
    piramide.poner(suyo?.d ?? demografia, {
      maximo: maximoDe(demografia, ...futuro.map(({ d }) => d)),
      marca: suyo ? demografia : null,
    });
  });
  return vista;
}

function graficos(
  { serie }: Demografia,
  motivo: 'mes' | 'eleccion' | null,
  alElegir: () => void,
): HTMLElement[] {
  if (!serie || serie.habitantes.length < 2) return [];
  const e = `${C}.evolucion`;
  const ahora = serie.desde + serie.habitantes.length - 1;
  const uno = (
    icono: Parameters<typeof apartadoEvolucion>[4][number]['icono'],
    clave: 'habitantes' | 'nacimientos' | 'muertes' | 'neta',
  ): Parameters<typeof apartadoEvolucion>[4][number] => ({
    icono,
    titulo: t(`${e}.${clave}`),
    unidad: t(`${e}.${clave === 'habitantes' ? 'unidad' : 'alAnio'}`),
    serie: serie[clave],
    opciones: { formatoY: corto, aireMinimo: 0.02 * Math.abs(serie[clave][0] ?? 0) },
  });
  return [
    apartadoEvolucion(t(`${e}.titulo`), ahora, motivo, alElegir, [
      uno('poblacion', 'habitantes'),
      uno('maleta', 'neta'),
      uno('bebe', 'nacimientos'),
      uno('vela', 'muertes'),
    ]),
  ];
}
/** Las personas, en corto, para el eje: «46,6 M», «482 mil». */
export function corto(n: number): string {
  const signo = n < 0 ? '−' : '';
  const m = Math.abs(n);
  if (m >= 1e9) return `${signo}${puntos(m / 1e9)} ${t(`${C}.milMillones`)}`;
  if (m >= 1e6) return `${signo}${puntos(m / 1e6)} ${t(`${C}.millones`)}`;
  return m >= 1e4
    ? `${signo}${Math.round(m / 1e3)} ${t(`${C}.miles`)}`
    : `${signo}${Math.round(m)}`;
}

/** Lo que cambia en la ficha de un país con la población de ahora (en 2010 son los de los datos). */
export function datosDePoblacion(
  estado: EstadoPais | undefined,
  superficie?: number | null,
): Record<string, number> {
  if (!conDemografia(estado)) return {};
  const total = habitantes(estado.demografia);
  return {
    poblacion: total,
    esperanzaVida: esperanzaDeVida(estado.demografia),
    ...(superficie ? { densidad: total / superficie } : {}),
  };
}
