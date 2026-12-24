/**
 * Gobierno › Reuniones › Compromisos (tarea f34-t3): lo que vale la palabra del Gobierno, lo prometido y
 * cómo va, y los acuerdos en vigor.
 */
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares, enteros, porcentaje, puntos } from '../compartido/formato';
import { t } from '../i18n';
import type { Acuerdo } from '../sim/acuerdos';
import { firmaria, opinionParaFirmar, type Firma } from '../sim/firmas';
import type { Partida } from '../sim/partida';
import { opinionDe, personajeDe } from '../sim/personajes';
import { avanceDe, comprobar, valorDe, type Promesa } from '../sim/promesas';
import { enVigor } from '../sim/reuniones';
import { propio } from './consejo-vista';
import { el } from './dom';
import { nota, titulo } from './gobierno-piezas';
import { nombrePais } from './hechos-vista';
import { conQuien, nombrePeticion, textoPromesa } from './nombres-reunion';
import { lineas, lineasMientras, medidorDePalabra } from './reunion-piezas';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/reuniones.css';

const c = 'juego.reuniones';
const a = `${c}.agenda`;

const nombreDe = (id: string): string => conQuien(id, nombrePais);

/** Lo que se mide en una promesa, con sus unidades. */
function cifraDe({ tipo }: Promesa, n: number): string | null {
  switch (tipo) {
    case 'noRecortar':
    case 'masGasto':
    case 'comprarDeuda':
      return dolares(n);
    case 'visados':
      return enteros(n);
    case 'bajarParo':
    case 'menosDeficit':
    case 'noSubirImpuestos':
      return porcentaje(100 * n).replace('-', '−');
    case 'bajarImpuesto':
      return `${puntos(n)} %`;
    default:
      return null;
  }
}

/** En las de aguantar, la cifra es un límite. */
const LIMITE: Partial<Record<Promesa['tipo'], string>> = {
  noRecortar: 'hoyMinimo',
  noSubirImpuestos: 'hoyMaximo',
};

/** Una promesa pendiente, con lo que falta para cumplirla. */
function promesaPendiente(partida: Partida, promesa: Promesa): HTMLElement {
  const avance = avanceDe(partida, promesa);
  const como = comprobar(partida, promesa);
  const hoy = cifraDe(promesa, valorDe(partida, promesa, promesa.con));
  const barra = el('i', {});
  barra.style.inlineSize = `${100 * avance}%`;
  return el(
    'li',
    { 'data-estado': como },
    el(
      'div',
      {},
      el('strong', {}, textoPromesa(promesa)),
      el(
        'span',
        {},
        t(`${a}.prometido`, {
          con: nombreDe(promesa.con),
          fecha: formatearFechaLarga(promesa.hasta),
        }),
      ),
    ),
    el(
      'div',
      { class: 'agenda__avance' },
      el('span', { class: 'gob__medidor' }, barra),
      el(
        'span',
        {},
        hoy === null
          ? t(`${a}.estado.${como}`)
          : t(`${a}.${LIMITE[promesa.tipo] ?? 'hoyMeta'}`, {
              hoy,
              meta: cifraDe(promesa, promesa.meta)!,
            }),
      ),
    ),
  );
}

function acuerdo({ con, pide, hasta, efectos }: Acuerdo): HTMLElement {
  const malo = pide === 'represalia' || pide === 'amenaza';
  return el(
    'li',
    { 'data-tono': malo ? 'mal' : 'bien' },
    el(
      'div',
      {},
      el('strong', {}, malo ? t(`${a}.${pide}`) : nombrePeticion(pide)),
      el('span', {}, t(`${a}.hasta`, { con: nombreDe(con), fecha: formatearFechaLarga(hasta) })),
    ),
    lineas(lineasMientras(efectos)),
  );
}

/** Un acuerdo que espera su firma, y si hoy se firmaría (tarea f34-a3). */
function porFirmar(partida: Partida, firma: Firma): HTMLElement {
  const personaje = personajeDe(partida, firma.con);
  const si = firmaria(partida, firma);
  return el(
    'li',
    { 'data-tono': si ? 'bien' : 'mal' },
    el(
      'div',
      {},
      el('strong', {}, firma.propuesta.pide ? nombrePeticion(firma.propuesta.pide) : ''),
      el(
        'span',
        {},
        t(`${a}.seFirma`, { con: nombreDe(firma.con), fecha: formatearFechaLarga(firma.dia) }),
      ),
    ),
    el(
      'span',
      {},
      t(`${a}.${si ? 'firmaria' : 'noFirmaria'}`, {
        opinion: personaje ? Math.round(opinionDe(partida, personaje)) : 0,
        minimo: Math.ceil(opinionParaFirmar(firma)),
      }),
    ),
  );
}

export function vistaCompromisos(partida: Partida): VistaRefrescable {
  return crearVista('gob reuniones agenda', (elemento) => {
    const reuniones = propio(partida)?.reuniones;
    if (!reuniones) {
      elemento.replaceChildren(nota(t('juego.presupuesto.sinDatos')));
      return;
    }
    const { palabra, promesas = [], firmas = [] } = reuniones;
    const acuerdos = enVigor(reuniones, partida.fecha);
    elemento.replaceChildren(
      el(
        'section',
        { class: 'agenda__palabra' },
        el('p', {}, el('strong', {}, t(`${c}.ventana.palabra`))),
        medidorDePalabra(palabra),
        nota(t(`${c}.ventana.palabraNota`)),
      ),
      ...(firmas.length > 0
        ? [
            titulo(t(`${a}.porFirmar`), firmas.length),
            el('ul', { class: 'agenda__lista' }, ...firmas.map((x) => porFirmar(partida, x))),
          ]
        : []),
      titulo(t(`${a}.promesas`), promesas.length),
      promesas.length > 0
        ? el(
            'ul',
            { class: 'agenda__lista' },
            ...promesas.map((promesa) => promesaPendiente(partida, promesa)),
          )
        : nota(t(`${a}.sinPromesas`)),
      titulo(t(`${a}.acuerdos`), acuerdos.length),
      acuerdos.length > 0
        ? el('ul', { class: 'agenda__lista' }, ...acuerdos.map(acuerdo))
        : nota(t(`${a}.sinAcuerdos`)),
    );
  });
}
