/**
 * El resumen de cada ministerio y el Consejo de Ministros (tarea f22-t2): cómo funciona su
 * servicio, hacia dónde va con lo que se gasta, cuánto cuesta y con cuánta gente.
 */
import { icono } from '../av/iconos';
import { dolares, enteros, porcentaje } from '../compartido/formato';
import { t } from '../i18n';
import {
  gastoMinisterio,
  MINISTERIOS,
  PARTIDAS,
  sueldoMedio,
  totalGastos,
  type Ministerio,
} from '../sim/presupuesto';
import { recaudaMinisterio } from '../sim/presupuesto';
import { durezaDe } from '../sim/economia';
import { efectoDelServicio } from '../sim/peso-servicios';
import {
  calidadObjetivo,
  nivelServicio,
  type NivelServicio,
  type ServiciosPais,
} from '../sim/servicios';
import { sePuedeCambiar, vacante, type Gabinete } from '../sim/ministros';
import { personaDe } from '../sim/personas';
import { dependeDe } from '../sim/presidencia';
import { listaDePendientes, tocaA } from './cambios-presupuesto';
import { botonesDePedir, propio, propuestasDe, type OpcionesGobierno } from './consejo-vista';
import { avisosDe, fichaDelMinistro, tonoDe, type ConGabinete } from './gobierno-piezas';
import { botonReunirse } from './citar-vista';
import { idDelMinistro } from '../sim/personajes';
import { conSigno } from './hechos-vista';
import { mirarMinisterio } from './ministros-vista';
import { barraDePartes } from './componentes/graficos';
import { flecha, type Tendencia } from './cuadro-mando';
import { el } from './dom';
import { pendientesDe, type FuenteEditor } from './presupuesto-editable';
import { ICONO_MINISTERIO, ICONO_PARTIDA } from './presupuesto-en-vivo';
import { elementoDeMinisterio, nombreElemento } from './secciones';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/ministerio.css';

/** A partir de cuántos puntos se dice que un servicio mejora o empeora. */
const CAMBIO_VISIBLE = 1;

export interface EstadoServicio {
  calidad: number;
  objetivo: number;
  nivel: NivelServicio;
  tendencia: Tendencia;
}

/** Cómo está el servicio de un ministerio y hacia dónde va; null si aún no se sabe. */
export function estadoServicio(
  fuente: ReturnType<FuenteEditor>,
  ministerio: Ministerio,
): EstadoServicio | null {
  const servicios = fuente?.presupuesto?.servicios;
  if (!fuente?.presupuesto || !fuente.economia || !servicios) return null;
  const calidad = servicios.calidad[ministerio];
  const objetivo = calidadObjetivo(servicios, fuente.presupuesto, fuente.economia, ministerio);
  const cambio = objetivo - calidad;
  return {
    calidad,
    objetivo,
    nivel: nivelServicio(calidad),
    tendencia: Math.abs(cambio) < CAMBIO_VISIBLE ? 'igual' : cambio > 0 ? 'sube' : 'baja',
  };
}

const flechaDe = (estado: EstadoServicio): HTMLElement =>
  flecha({
    tendencia: estado.tendencia,
    tono: { sube: 'bien', baja: 'mal', igual: 'neutro' }[estado.tendencia] as 'bien',
  });

/** Un medidor de 0 a 100, con una marca en el valor hacia el que va. */
export function medidorServicio(estado: EstadoServicio): HTMLElement {
  const relleno = el('span', { class: 'medidor__relleno' });
  relleno.style.width = `${estado.calidad}%`;
  const marca = el('span', { class: 'medidor__marca' });
  marca.style.left = `${estado.objetivo}%`;
  return el(
    'span',
    {
      class: 'medidor',
      'data-nivel': estado.nivel,
      role: 'meter',
      'aria-valuemin': 0,
      'aria-valuemax': 100,
      'aria-valuenow': Math.round(estado.calidad),
      'aria-label': t('juego.servicios.titulo'),
    },
    relleno,
    estado.tendencia === 'igual' ? null : marca,
  );
}

const minuscula = (texto: string): string => texto.charAt(0).toLowerCase() + texto.slice(1);

const dato = (nombre: string, valor: string, nota?: string, tono?: string): HTMLElement =>
  el(
    'div',
    { class: 'fichas__dato', 'data-tono': tono },
    el('dt', {}, nombre),
    el('dd', {}, el('strong', {}, valor), nota ? el('span', {}, nota) : null),
  );

/** Quién lleva el ministerio y lo que propone (tarea f29-t4). */
function suMinistro(opciones: OpcionesGobierno, ministerio: Ministerio): HTMLElement[] {
  const estado = propio(opciones.partida);
  if (!estado) return [];
  const { gabinete } = estado;
  const cambiar = el(
    'button',
    { type: 'button', class: 'boton', 'data-ir': 'consejo/ministros', 'data-foco': 'cambiar' },
    t(
      `juego.gobierno.${sePuedeCambiar(gabinete, ministerio) || dependeDe(gabinete, ministerio) ? 'cambiar' : 'ver'}`,
    ),
  );
  cambiar.addEventListener('click', () => mirarMinisterio(ministerio));
  return [
    fichaDelMinistro(
      gabinete,
      ministerio,
      opciones.partida.fecha,
      cambiar,
      ...botonesDePedir(opciones, ministerio),
      botonReunirse(idDelMinistro(ministerio)),
    ),
    ...propuestasDe(opciones, ministerio),
  ];
}

/** (El crecimiento, con dos decimales: lo de un ministerio es poco.) */
const centesimas = new Intl.NumberFormat('es-ES', {
  signDisplay: 'exceptZero',
  maximumFractionDigits: 2,
});
const redondo = (n: number, decimales: number): number =>
  Math.round(n * 10 ** decimales) / 10 ** decimales;

/** Lo que da o quita a la popularidad y al crecimiento la calidad de un servicio, frente a 2010. */
function datosDelEfecto(
  ministerio: Ministerio,
  servicios: ServiciosPais | undefined,
  gobierno: OpcionesGobierno | undefined,
): HTMLElement[] {
  if (!servicios) return [];
  const efecto = efectoDelServicio(
    servicios,
    ministerio,
    gobierno ? durezaDe(gobierno.partida.opciones.dificultad) : 1,
  );
  const nota = t('juego.servicios.frente2010');
  return [
    dato(
      t('juego.servicios.enPopularidad'),
      conSigno(redondo(efecto.popularidad, 1)),
      nota,
      tonoDe(redondo(efecto.popularidad, 1)),
    ),
    dato(
      t('juego.servicios.enCrecimiento'),
      t('juego.servicios.alAnio', {
        n: centesimas.format(100 * efecto.crecimiento).replace('-', '−'),
      }),
      nota,
      tonoDe(redondo(100 * efecto.crecimiento, 2)),
    ),
  ];
}

/** La pestaña «Resumen» de un ministerio. */
export function resumenMinisterio(
  ministerio: Ministerio,
  fuente: FuenteEditor,
  gobierno?: OpcionesGobierno,
): VistaRefrescable {
  return crearVista('ministerio', (elemento) => {
    const actual = fuente();
    const presupuesto = actual?.presupuesto;
    if (!actual || !presupuesto) {
      elemento.replaceChildren(
        el('p', { class: 'economia__vacio' }, t('juego.presupuesto.sinDatos')),
      );
      return;
    }
    const servicio = estadoServicio(actual, ministerio);
    const gasto = gastoMinisterio(presupuesto, ministerio);
    const total = totalGastos(presupuesto);
    const pendientes = listaDePendientes(
      pendientesDe(presupuesto, actual.fecha).filter(({ cambio }) => tocaA(cambio, ministerio)),
    );
    const base = `juego.secciones.ministerios.${ministerio}`;
    elemento.replaceChildren(
      ...(gobierno ? suMinistro(gobierno, ministerio) : []),
      ...(servicio
        ? [
            el(
              'div',
              { class: 'ministerio__servicio', 'data-nivel': servicio.nivel },
              el(
                'div',
                { class: 'ministerio__nota' },
                el('strong', {}, Math.round(servicio.calidad)),
                el('span', {}, t('juego.servicios.sobre100')),
              ),
              el(
                'div',
                { class: 'ministerio__explicacion' },
                el(
                  'h3',
                  {},
                  t('juego.servicios.titulo'),
                  ': ',
                  t(`juego.servicios.niveles.${servicio.nivel}`),
                ),
                medidorServicio(servicio),
                el(
                  'p',
                  {},
                  t(`juego.servicios.va.${servicio.tendencia}`, {
                    nota: Math.round(servicio.objetivo),
                  }),
                ),
              ),
            ),
          ]
        : []),
      el(
        'dl',
        { class: 'fichas' },
        dato(
          t('juego.servicios.gasto'),
          dolares(gasto),
          t('juego.servicios.delGasto', {
            parte: porcentaje(total > 0 ? (gasto / total) * 100 : 0),
          }),
        ),
        dato(
          t('juego.servicios.empleados'),
          enteros(Math.round(presupuesto.empleados[ministerio])),
        ),
        dato(
          t('juego.servicios.sueldo'),
          `${enteros(Math.round(sueldoMedio(presupuesto, ministerio)))} $`,
        ),
        // Lo que cambia por cómo está su servicio (ajuste f33-a1).
        ...datosDelEfecto(ministerio, presupuesto.servicios, gobierno),
        // Lo que entra por sus impuestos y sus tasas (tarea f24-t2).
        ...(actual.economia
          ? [
              dato(
                t('juego.servicios.recauda'),
                dolares(recaudaMinisterio(presupuesto, actual.economia, ministerio)),
              ),
            ]
          : []),
      ),
      barraDePartes({
        titulo: t('juego.servicios.enQue'),
        formato: dolares,
        partes: PARTIDAS.map((p) => ({
          etiqueta: t(`juego.presupuesto.partidas.${p}`),
          valor: presupuesto.ministerios[ministerio][p],
          icono: ICONO_PARTIDA[p],
        })),
      }),
      el(
        'p',
        { class: 'seccion__nota' },
        t('juego.servicios.mide', { indicadores: minuscula(t(`${base}.indicadores`)) }),
      ),
      el(
        'div',
        { class: 'ministerio__acciones' },
        el(
          'button',
          {
            class: 'boton boton--principal',
            type: 'button',
            'data-ir': `${elementoDeMinisterio(ministerio)}/presupuesto`,
          },
          t('juego.servicios.cambiar'),
        ),
        // (La ley laboral está en Economía › Trabajo: tarea f37-t2.)
        ministerio === 'trabajo'
          ? el(
              'button',
              { class: 'boton', type: 'button', 'data-ir': 'trabajo/mercado' },
              t('juego.laboral.ley.titulo'),
            )
          : null,
        // (Las listas de espera, el modelo y el personal, en Política › Sanidad: tarea f39-t1.)
        ministerio === 'sanidad'
          ? el(
              'button',
              { class: 'boton', type: 'button', 'data-ir': 'sanidad/estado' },
              t('juego.sanidad.abrir'),
            )
          : null,
        // (Y los alumnos, la ley y los profesores, en Política › Educación: tarea f41-t2.)
        ministerio === 'educacion'
          ? el(
              'button',
              { class: 'boton', type: 'button', 'data-ir': 'educacion/estado' },
              t('juego.educacion.abrir'),
            )
          : null,
      ),
      ...(pendientes ? [pendientes] : []),
    );
  });
}

/** El nombre de quien lleva un ministerio y sus avisos, bajo el del ministerio. */
const quienLoLleva = (gabinete: Gabinete, m: Ministerio, fecha: string): HTMLElement =>
  el(
    'small',
    { class: 'consejo__ministro' },
    vacante(gabinete.ministros[m])
      ? null
      : personaDe(gabinete.pais, gabinete.ministros[m].semilla).nombre,
    ...avisosDe(gabinete, m, fecha).filter((x) => x.dataset.tono !== 'neutro'),
  );

/** Consejo de Ministros › Ministerios: todos, con su servicio, su gasto y su gente. */
export function consejoMinistros(
  fuente: FuenteEditor,
  gobierno?: () => ConGabinete | null,
): VistaRefrescable {
  return crearVista('consejo', (elemento) => {
    const actual = fuente();
    const presupuesto = actual?.presupuesto;
    if (!actual || !presupuesto) return;
    const total = totalGastos(presupuesto);
    const gabinete = gobierno?.()?.gabinete;
    elemento.replaceChildren(
      el('p', { class: 'seccion__nota' }, t('juego.servicios.consejoNota')),
      el(
        'div',
        { class: 'consejo__tabla', role: 'table', 'aria-label': t('juego.servicios.consejo') },
        el(
          'div',
          { class: 'consejo__cabecera', role: 'row' },
          ...['ministerio', 'servicio', 'gasto', 'delTotal', 'empleados'].map((columna) =>
            el('span', { role: 'columnheader' }, t(`juego.servicios.columnas.${columna}`)),
          ),
        ),
        ...MINISTERIOS.map((m) => {
          const servicio = estadoServicio(actual, m);
          const gasto = gastoMinisterio(presupuesto, m);
          return el(
            'button',
            {
              type: 'button',
              class: 'consejo__fila',
              role: 'row',
              'data-ir': `${elementoDeMinisterio(m)}/resumen`,
            },
            el(
              'span',
              { class: 'consejo__nombre', role: 'cell' },
              icono(ICONO_MINISTERIO[m]),
              el(
                'span',
                {},
                nombreElemento(elementoDeMinisterio(m)),
                gabinete ? quienLoLleva(gabinete, m, actual.fecha) : null,
              ),
            ),
            el(
              'span',
              { class: 'consejo__servicio', role: 'cell' },
              ...(servicio
                ? [
                    medidorServicio(servicio),
                    el('strong', {}, Math.round(servicio.calidad)),
                    flechaDe(servicio),
                  ]
                : ['—']),
            ),
            el('span', { role: 'cell' }, dolares(gasto)),
            el('span', { role: 'cell' }, porcentaje(total > 0 ? (gasto / total) * 100 : 0)),
            el('span', { role: 'cell' }, enteros(Math.round(presupuesto.empleados[m]))),
          );
        }),
      ),
    );
  });
}
