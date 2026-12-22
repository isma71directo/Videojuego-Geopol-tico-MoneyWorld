/**
 * Un desplome de la bolsa propia (tarea f28-t3): lo que ha caído y las cuatro cosas que se pueden hacer,
 * con lo que cuesta cada una y lo que se espera que siga cayendo; y, al decidir, si ha servido. Lo
 * calcula y lo aplica el motor (src/sim/bolsa.ts).
 */
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import { preverMedida, type MedidaBolsa } from '../sim/bolsa';
import type { Partida } from '../sim/partida';
import { el, type Hijo } from './dom';
import { conSigno } from './hechos-vista';
import './estilos/respuesta.css';
import './estilos/bancos.css';

const ORDEN: readonly MedidaBolsa[] = ['comprarAcciones', 'prohibirCortos', 'suspender', 'esperar'];
const c = 'juego.respuesta.bolsa';
const nota = (texto: string): HTMLElement => el('p', { class: 'respuesta__nota' }, texto);
const parte = (n: number): string => `${Math.round(100 * n)} %`;

export function desplomePropio(
  partida: Partida,
  hecho: Acontecimiento,
  decidir: (medida: MedidaBolsa) => void,
): Hijo[] {
  const botones = ORDEN.flatMap((medida) => {
    const p = preverMedida(partida, hecho.pais, medida);
    if (!p) return [];
    const cifras: [string, string, boolean][] = [
      ['coste', dolares(p.coste), p.coste > 0],
      ['caera', p.cae >= 0.005 ? `−${parte(p.cae)}` : '=', p.cae >= p.sin - 0.005],
      ['falla', medida === 'esperar' ? '—' : parte(p.falla), p.falla >= 0.4],
      ['popularidad', conSigno(p.popularidad), p.popularidad < -0.05],
      ['confianza', conSigno(p.confianza), p.confianza < -0.05],
    ];
    const boton = el(
      'button',
      { type: 'button', 'data-opcion': medida },
      el('strong', {}, t(`juego.respuesta.opciones.${medida}`)),
      el('span', {}, t(`${c}.medidas.${medida}`, { meses: p.meses })),
      el(
        'span',
        { class: 'salida-banco__cifras' },
        ...cifras.map(([id, valor, mal]) =>
          el(
            'span',
            { 'data-cifra': id, 'data-tono': mal ? 'mal' : 'neutro' },
            el('small', {}, t(`${c}.cifras.${id}`)),
            el('b', {}, valor),
          ),
        ),
      ),
    );
    boton.addEventListener('click', () => decidir(medida));
    return [el('li', {}, boton)];
  });
  return [
    el(
      'section',
      { class: 'respuesta__apartado' },
      el('h3', {}, t('juego.respuesta.protesta.titulo')),
      nota(t(`${c}.situacion`)),
      el('ul', { class: 'respuesta__opciones respuesta__opciones--banco' }, ...botones),
      nota(t(`${c}.sinDecidir`)),
    ),
  ];
}

/** Cómo ha acabado. (La medida ya se cuenta arriba.) */
export function balanceDelDesplome({ emergencia }: Acontecimiento): Hijo[] {
  if (!emergencia?.opcion || emergencia.opcion === 'esperar') return [];
  return [nota(t(`${c}.${emergencia.falla ? 'falla' : 'sirve'}`))];
}
