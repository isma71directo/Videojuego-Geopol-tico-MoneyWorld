/**
 * Centro de notificaciones (tarea f30-t2): Informes › Noticias › Notificaciones, con todo lo que se ha
 * contado, y la configuración: de cada tipo de aviso se elige si para la partida, sale en una tarjeta,
 * solo se guarda o no se cuenta. Hay tres modelos preparados. Se guarda en este navegador, como los demás
 * ajustes.
 */
import { icono, NOMBRES_ICONOS, type NombreIcono } from '../av/iconos';
import { formatearFecha } from '../compartido/fechas';
import { t } from '../i18n';
import {
  completarPreferencias,
  MODELO_AVISOS,
  modeloDe,
  MODELOS_AVISOS,
  NIVELES_AVISO,
  TIPOS_AVISO,
  type AvisoGuardado,
  type NivelAviso,
  type PreferenciasAvisos,
  type TipoAviso,
} from '../sim/avisos';
import type { Partida } from '../sim/partida';
import { alCambiarAjuste, guardarAjuste, leerAjuste } from './ajustes';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/notificaciones.css';

const c = 'juego.avisos';

/** Lo que ha elegido el jugador, completo. */
export const preferenciasAvisos = (): PreferenciasAvisos =>
  completarPreferencias(leerAjuste('avisos'));

// ── La lista ──

let filtro: TipoAviso | null = null;

interface OpcionesNotificaciones {
  partida: Partida;
  /** Abre aquello a lo que lleva un aviso. */
  abrir: (aviso: AvisoGuardado) => void;
  /** ¿Lleva a algún sitio? (Lo que pasó hace mucho puede no estar ya en el historial.) */
  sePuedeAbrir: (aviso: AvisoGuardado) => boolean;
  /** Se han leído los que había. */
  alLeer: () => void;
}

const iconoDelAviso = (aviso: AvisoGuardado): NombreIcono =>
  NOMBRES_ICONOS.includes(aviso.icono as NombreIcono) ? (aviso.icono as NombreIcono) : 'campana';

function fila(
  aviso: AvisoGuardado,
  nuevo: boolean,
  { abrir, sePuedeAbrir }: OpcionesNotificaciones,
): HTMLElement {
  const contenido = [
    icono(iconoDelAviso(aviso)),
    el(
      'span',
      { class: 'notificacion__cuerpo' },
      el(
        'span',
        { class: 'notificacion__de' },
        el('time', { datetime: aviso.fecha }, formatearFecha(aviso.fecha)),
        aviso.tipo ? el('span', {}, t(`${c}.tipos.${aviso.tipo}.nombre`)) : null,
        nuevo ? el('span', { class: 'notificacion__nueva' }, t(`${c}.nueva`)) : null,
      ),
      el('strong', {}, aviso.titulo),
      el('span', { class: 'notificacion__texto' }, aviso.texto),
    ),
  ];
  const datos = {
    class: 'notificacion',
    'data-grave': String(aviso.grave),
    'data-aviso': aviso.id,
  };
  if (!sePuedeAbrir(aviso)) return el('li', {}, el('div', datos, ...contenido));
  const boton = el(
    'button',
    { ...datos, type: 'button', 'data-foco': `aviso-${aviso.id}` },
    ...contenido,
  );
  boton.addEventListener('click', () => abrir(aviso));
  return el('li', {}, boton);
}

/** Informes › Noticias › Notificaciones: lo último, primero; al verlos, quedan leídos. */
export function vistaNotificaciones(opciones: OpcionesNotificaciones): VistaRefrescable {
  const { partida } = opciones;
  /** Los que no se habían leído al abrir la pestaña (o han llegado con ella abierta). */
  const nuevos = new Set<string>();
  const vista = crearVista('notificaciones', (elemento) => {
    const avisos = partida.avisos ?? [];
    const pendientes = avisos.filter(({ leido }) => !leido);
    for (const { id } of pendientes) nuevos.add(id);
    if (pendientes.length > 0) {
      partida.avisos = avisos.map((aviso) => (aviso.leido ? aviso : { ...aviso, leido: true }));
      opciones.alLeer();
    }
    const presentes = TIPOS_AVISO.filter((tipo) => avisos.some((aviso) => aviso.tipo === tipo));
    if (filtro && !presentes.includes(filtro)) filtro = null;
    const visibles = [...avisos].reverse().filter(({ tipo }) => !filtro || tipo === filtro);
    elemento.replaceChildren(
      el(
        'div',
        { class: 'noticias__filtro', role: 'group', 'aria-label': t(`${c}.filtro`) },
        ...[null, ...presentes].map((tipo) => {
          const boton = el(
            'button',
            {
              type: 'button',
              'aria-pressed': String(tipo === filtro),
              'data-foco': `filtro-${tipo}`,
            },
            t(tipo ? `${c}.tipos.${tipo}.nombre` : `${c}.todos`),
          );
          boton.addEventListener('click', () => {
            filtro = tipo;
            vista.actualizar();
          });
          return boton;
        }),
      ),
      visibles.length > 0
        ? el(
            'ul',
            { class: 'notificaciones__lista' },
            ...visibles.map((aviso) => fila(aviso, nuevos.has(aviso.id), opciones)),
          )
        : el('p', { class: 'noticias__vacia' }, t(`${c}.vacia`)),
      el(
        'p',
        { class: 'notificaciones__pie' },
        el(
          'button',
          { type: 'button', class: 'boton', 'data-ir': 'noticias/avisos' },
          t(`${c}.configurar`),
        ),
      ),
    );
  });
  return vista;
}

// ── La configuración ──

/** Qué se hace con cada tipo de aviso. Se usa en su pestaña y en Ajustes. */
export function configuracionAvisos(): HTMLElement {
  const elemento = el('section', { class: 'configurar-avisos' });
  const guardar = (preferencias: PreferenciasAvisos): void => guardarAjuste('avisos', preferencias);
  const pintar = (): void => {
    const foco = elemento.contains(document.activeElement)
      ? (document.activeElement as HTMLElement).dataset.foco
      : undefined;
    const actuales = preferenciasAvisos();
    const modelo = modeloDe(actuales);
    const elegir = (tipo: TipoAviso, cual: 'graves' | 'leves'): HTMLElement => {
      const actual = actuales[tipo][cual];
      // (Los que no distinguen los graves solo tienen una lista.)
      if (!actual) return el('td', { class: 'configurar-avisos__nada' }, '—');
      const lista = el(
        'select',
        {
          'data-nivel': actual,
          'data-foco': `${tipo}-${cual}`,
          'aria-label': t(`${c}.etiqueta`, {
            tipo: t(`${c}.tipos.${tipo}.nombre`),
            cuales: t(`${c}.${cual}`),
          }),
        },
        ...NIVELES_AVISO.map((nivel) =>
          el('option', { value: nivel, selected: nivel === actual }, t(`${c}.niveles.${nivel}`)),
        ),
      );
      lista.addEventListener('change', () => {
        guardar({
          ...actuales,
          [tipo]: { ...actuales[tipo], [cual]: lista.value as NivelAviso },
        });
      });
      return el('td', {}, lista);
    };
    elemento.replaceChildren(
      el('p', { class: 'configurar-avisos__nota' }, t(`${c}.nota`)),
      el(
        'div',
        { class: 'configurar-avisos__modelos', role: 'group', 'aria-label': t(`${c}.modelo`) },
        ...MODELOS_AVISOS.map((id) => {
          const boton = el(
            'button',
            {
              type: 'button',
              'aria-pressed': String(id === modelo),
              'data-modelo': id,
              'data-foco': `modelo-${id}`,
            },
            el('strong', {}, t(`${c}.modelos.${id}.nombre`)),
            el('small', {}, t(`${c}.modelos.${id}.texto`)),
          );
          boton.addEventListener('click', () => {
            sonar('seleccionar');
            guardar(MODELO_AVISOS[id]);
          });
          return boton;
        }),
      ),
      el('p', { class: 'configurar-avisos__cual' }, modelo ? '' : t(`${c}.personalizado`)),
      el(
        'table',
        {},
        el(
          'thead',
          {},
          el(
            'tr',
            {},
            el('th', { scope: 'col' }, t(`${c}.tipo`)),
            el('th', { scope: 'col' }, t(`${c}.graves`)),
            el('th', { scope: 'col' }, t(`${c}.leves`)),
          ),
        ),
        el(
          'tbody',
          {},
          ...TIPOS_AVISO.map((tipo) =>
            el(
              'tr',
              {},
              el(
                'th',
                { scope: 'row' },
                t(`${c}.tipos.${tipo}.nombre`),
                el('small', {}, t(`${c}.tipos.${tipo}.texto`)),
              ),
              elegir(tipo, 'graves'),
              elegir(tipo, 'leves'),
            ),
          ),
        ),
      ),
      el(
        'p',
        { class: 'configurar-avisos__nota' },
        t(leerAjuste('pausaSucesos') ? `${c}.siempre` : `${c}.sinPausa`),
      ),
    );
    if (foco) elemento.querySelector<HTMLElement>(`[data-foco="${foco}"]`)?.focus();
  };
  pintar();
  // (Se cambia aquí o en la otra copia: las dos dicen lo mismo.)
  const dejar = alCambiarAjuste((clave) => {
    if (clave !== 'avisos' && clave !== 'pausaSucesos') return;
    if (elemento.isConnected) pintar();
    else dejar();
  });
  return elemento;
}
