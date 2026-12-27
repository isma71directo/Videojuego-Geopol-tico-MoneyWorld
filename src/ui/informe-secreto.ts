/**
 * El informe del servicio secreto sobre un país (tarea f60-t4): una carpeta con su líder, lo que se sabe, lo que todavía está
 * tachado y las últimas operaciones. Se abre desde Servicios secretos › En otros países.
 */
import type { NombreIcono } from '../av/iconos';
import { icono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dineroConSigno, dolares } from '../compartido/formato';
import { t } from '../i18n';
import { informeSecreto } from '../sim/informe-secreto';
import type { Partida } from '../sim/partida';
import { idDelLider, personajeDe } from '../sim/personajes';
import { contactosEn, contactosPara, QUE_SE_SABE, type QueSeSabe } from '../sim/secretos';
import { sonar } from './componentes/sonidos';
import { abrirVentana } from './componentes/ventana';
import { bandera } from './diplomacia-vista';
import { el } from './dom';
import { boton, cambioPorCiento, porCiento } from './gobierno-piezas';
import { conSigno, nombrePais, titularDe } from './hechos-vista';
import { cuantosAgentes } from './nombres-secretos';
import { quienEs, retratoDelPersonaje } from './personajes-piezas';
import './estilos/informe-secreto.css';

const v = 'juego.secretos.informe';
export const ICONO_DE: Record<QueSeSabe, NombreIcono> = {
  dinero: 'presupuesto',
  gobierno: 'gobierno',
  negocia: 'mesa-redonda',
  planes: 'tension',
  tecnologia: 'investigacion',
};
type Dato = [id: string, valor: string, tono?: 'bien' | 'mal' | undefined];
/** Lo que se sabe de un país, ya escrito; falta lo que no se sabe. */
export function datosDelInforme(
  partida: Partida,
  pais: string,
  en: string,
): Partial<Record<QueSeSabe, Dato[]>> {
  const x = informeSecreto(partida, pais, en);
  const signo = (n: number): string => conSigno(Math.round(n));
  return {
    ...(x.dinero && {
      dinero: [
        ['caja', dolares(x.dinero.caja)],
        ['saldo', dineroConSigno(x.dinero.saldo), x.dinero.saldo < 0 ? 'mal' : 'bien'],
        ['deuda', porCiento(x.dinero.deuda)],
      ],
    }),
    ...(x.gobierno && {
      gobierno: [
        ['popularidad', porCiento(x.gobierno.popularidad / 100)],
        ['protestas', porCiento(x.gobierno.protestas)],
      ],
    }),
    ...(x.negocia && {
      negocia: [
        ['contrato', signo(x.negocia.contrato), 'bien'],
        ['pacto', signo(x.negocia.pacto), 'bien'],
        ['tratado', cambioPorCiento(x.negocia.tratado), 'bien'],
      ],
    }),
    ...(x.planes && {
      planes: [
        ['presion', porCiento(x.planes.presion), x.planes.presion >= 0.2 ? 'mal' : undefined],
      ],
    }),
    ...(x.tecnologia && { tecnologia: [['vale', dolares(x.tecnologia.vale), 'bien']] }),
  };
}

/** Unas líneas tachadas, siempre las mismas para el mismo asunto. */
const tachado = (que: QueSeSabe): HTMLElement =>
  el(
    'span',
    { class: 'expediente__tachado', 'aria-hidden': 'true' },
    ...[...que].slice(0, 5).map((letra, i) => {
      const linea = el('i', {});
      linea.style.inlineSize = `${35 + ((letra.charCodeAt(0) * (i + 3)) % 60)}%`;
      return linea;
    }),
  );
function apartado(que: QueSeSabe, datos: Dato[] | undefined): HTMLElement {
  const nombre = el('h4', {}, t(`${v}.que.${que}`));
  nombre.prepend(icono(ICONO_DE[que]));
  return el(
    'section',
    { class: 'expediente__asunto', 'data-que': que, 'data-sabe': String(!!datos) },
    nombre,
    ...(datos
      ? [
          el(
            'dl',
            {},
            ...datos.flatMap(([id, valor, tono]) => [
              el('dt', {}, t(`${v}.${que}.${id}`)),
              el('dd', tono ? { 'data-tono': tono } : {}, valor),
            ]),
          ),
          el('small', {}, t(`${v}.${que}.sirve`)),
        ]
      : [tachado(que), el('small', {}, t(`${v}.tachado`, { falta: String(contactosPara(que)) }))]),
  );
}

/** La carpeta de un país. */
export function carpetaDe(partida: Partida, pais: string, en: string): HTMLElement {
  const datos = datosDelInforme(partida, pais, en);
  const lider = personajeDe(partida, idDelLider(en));
  const quien = lider && quienEs(lider);
  const agentes = partida.paises[pais]?.secretos?.redes[en]?.agentes ?? 0;
  const hechas = (partida.paises[pais]?.historial ?? [])
    .filter((h) => h.secretos?.con === en)
    .slice(-3)
    .reverse();
  return el(
    'article',
    { class: 'expediente', 'data-pais': en },
    el('span', { class: 'expediente__sello', 'aria-hidden': 'true' }, t(`${v}.sello`)),
    el(
      'header',
      { class: 'expediente__cabecera' },
      lider ? retratoDelPersonaje(lider, 'gob__retrato--grande') : bandera(en),
      el(
        'div',
        {},
        el('h3', {}, bandera(en), nombrePais(en)),
        quien ? el('p', {}, `${quien.nombre} · ${quien.cargo}`) : null,
        el(
          'p',
          {},
          t(`${v}.fuente`, {
            agentes: cuantosAgentes(agentes),
            contactos: porCiento(contactosEn(partida, pais, en) / 100),
            fecha: formatearFechaLarga(partida.fecha),
          }),
        ),
      ),
    ),
    el(
      'div',
      { class: 'expediente__asuntos' },
      ...QUE_SE_SABE.map((que) => apartado(que, datos[que])),
      el(
        'section',
        { class: 'expediente__asunto', 'data-que': 'antes' },
        el('h4', {}, icono('historial'), t(`${v}.antes`)),
        hechas.length
          ? el(
              'ul',
              {},
              ...hechas.map((h) =>
                el('li', {}, el('time', {}, formatearFechaLarga(h.fecha)), titularDe(h)),
              ),
            )
          : el('small', {}, t(`${v}.nada`)),
      ),
    ),
  );
}
export interface SalidasInforme {
  operar?: (() => void) | undefined;
  relaciones?: (() => void) | undefined;
}
/** Abre la ventana con la carpeta. */
export function abrirInforme(
  partida: Partida,
  pais: string,
  en: string,
  { operar, relaciones }: SalidasInforme = {},
): void {
  sonar('informeSecreto');
  const ir = (que: 'operar' | 'relaciones', fn: (() => void) | undefined): HTMLElement[] =>
    fn
      ? [
          boton(
            t(`${v}.${que}`),
            () => {
              ventana.cerrar(true);
              fn();
            },
            { class: 'boton' },
          ),
        ]
      : [];
  const contenido = el(
    'div',
    { class: 'expediente__marco' },
    carpetaDe(partida, pais, en),
    el('div', { class: 'gob__acciones' }, ...ir('operar', operar), ...ir('relaciones', relaciones)),
  );
  const ventana = abrirVentana({
    ...{ id: 'informe-secreto', titulo: t(`${v}.ventana`), icono: 'expediente' },
    ...{ ancho: 620, contenido: [contenido] },
  });
  // (Si ya había otro abierto, pasa a este.)
  ventana.cuerpo.replaceChildren(contenido);
}
