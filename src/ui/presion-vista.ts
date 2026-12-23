/**
 * Un país acreedor pide algo (tarea f32-t2): lo que se le debe, lo que pide y lo que trae cada
 * respuesta; y, al decidir, cómo ha acabado. Lo calcula y lo aplica el motor (src/sim/quien-presta.ts).
 */
import { escenaCumbre, type MomentoCumbre } from '../av/escena-cumbre';
import { dolares, porcentaje, puntos as puntosDe } from '../compartido/formato';
import { t } from '../i18n';
import type { Acontecimiento } from '../sim/acontecimientos';
import type { Partida } from '../sim/partida';
import { preverPresion, type PrevisionPresion, type RespuestaAcreedor } from '../sim/quien-presta';
import { loQueTiene, parteDelPais } from '../sim/tenedores';
import { el, type Hijo } from './dom';
import { cambioPorCiento, porCiento } from './gobierno-piezas';
import { conSigno, nombrePais } from './hechos-vista';
import { banderaDe } from './tenedores-vista';
import './estilos/respuesta.css';
import './estilos/bancos.css';

const ORDEN: readonly RespuestaAcreedor[] = ['negociar', 'ceder', 'plantarse', 'nada'];
const c = 'juego.presion';
const nota = (texto: string): HTMLElement => el('p', { class: 'respuesta__nota' }, texto);

type Cifra = [id: string, valor: string, tono: 'bien' | 'mal' | 'neutro'];

/** Lo que trae una respuesta, en cifras (solo lo que cambia). */
function cifrasDeLaRespuesta(p: PrevisionPresion): Cifra[] {
  const servicio = Object.values(p.servicio)[0];
  const todas: (Cifra | null)[] = [
    p.coste
      ? [p.coste > 0 ? 'coste' : 'cobra', dolares(Math.abs(p.coste)), p.coste > 0 ? 'mal' : 'bien']
      : null,
    p.popularidad
      ? ['popularidad', conSigno(p.popularidad), p.popularidad > 0 ? 'bien' : 'mal']
      : null,
    p.produccion ? ['economia', cambioPorCiento(p.produccion), 'mal'] : null,
    servicio ? ['servicio', conSigno(servicio), 'mal'] : null,
    ['vende', p.riesgo ? porCiento(p.riesgo) : '0 %', p.riesgo >= 0.5 ? 'mal' : 'neutro'],
    p.riesgo ? ['prima', `+${puntosDe(p.prima)}`, 'mal'] : null,
  ];
  return todas.filter((x) => x !== null);
}

/** La ventana: qué pide y entre qué se elige. */
export function presionPropia(
  partida: Partida,
  hecho: Acontecimiento,
  decidir: (opcion: RespuestaAcreedor) => void,
): Hijo[] {
  const { acreedor } = hecho;
  const presupuesto = partida.paises[hecho.pais]?.presupuesto;
  if (!acreedor?.pide || !presupuesto) return [];
  const pais = nombrePais(acreedor.pais);
  const debe = loQueTiene(presupuesto.tenedores, acreedor.pais);
  return [
    escenaCumbre(acreedor.pais, hecho.pais, 'pide'),
    el(
      'p',
      { class: 'presion__quien' },
      banderaDe(acreedor.pais),
      el(
        'span',
        {},
        t(`${c}.debe`, {
          pais,
          dinero: dolares(debe),
          parte: porcentaje(100 * parteDelPais(presupuesto, acreedor.pais)),
        }),
      ),
    ),
    el(
      'section',
      { class: 'respuesta__apartado' },
      el('h3', {}, t('juego.respuesta.protesta.titulo')),
      el(
        'ul',
        { class: 'respuesta__opciones respuesta__opciones--presion' },
        ...ORDEN.flatMap((opcion) => {
          const previsto = preverPresion(partida, hecho, opcion);
          if (!previsto) return [];
          const boton = el(
            'button',
            { type: 'button', 'data-opcion': opcion },
            el('strong', {}, t(`${c}.opciones.${opcion}.nombre`)),
            el(
              'span',
              {},
              t(`${c}.opciones.${opcion}.texto`, { pais, dinero: dolares(previsto.vende) }),
            ),
            el(
              'span',
              { class: 'salida-banco__cifras' },
              ...cifrasDeLaRespuesta(previsto).map(([id, valor, tono]) =>
                el(
                  'span',
                  { 'data-cifra': id, 'data-tono': tono },
                  el('small', {}, t(`${c}.cifras.${id}`)),
                  el('b', {}, valor),
                ),
              ),
            ),
          );
          boton.addEventListener('click', () => decidir(opcion));
          return [el('li', {}, boton)];
        }),
      ),
      nota(t(`${c}.callar`)),
    ),
  ];
}

/** Cómo ha acabado: la sala, con el trato cerrado o con las sillas vacías. */
export function balanceDeLaPresion({ pais, acreedor, emergencia }: Acontecimiento): Hijo[] {
  const opcion = emergencia?.opcion as RespuestaAcreedor | undefined;
  if (!acreedor) return [];
  const trato = opcion === 'ceder' || (opcion === 'negociar' && !emergencia?.falla);
  const momento: MomentoCumbre = trato ? 'acuerdo' : 'ruptura';
  return [escenaCumbre(acreedor.pais, pais, momento)];
}

/** Cómo ha acabado una petición propia a otro país. */
export function balanceDeLaPeticion({ pais, acreedor, resultado }: Acontecimiento): Hijo[] {
  if (!acreedor) return [];
  return [escenaCumbre(pais, acreedor.pais, resultado === 'mal' ? 'ruptura' : 'acuerdo')];
}
