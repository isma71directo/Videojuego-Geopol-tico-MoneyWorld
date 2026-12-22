/**
 * Economía › Bancos, el centro financiero (ajuste f28-a3): lo atractivo que es el país para los bancos
 * de fuera y de qué depende, lo que se les ofrece, lo que cambiaría en cinco años y los mayores centros
 * del mundo. Lo aplica el motor (src/sim/centro-financiero.ts).
 */
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares, enteros, porcentaje } from '../compartido/formato';
import { t } from '../i18n';
import type { PaisConDatos } from '../sim/acontecimientos';
import type { Banca } from '../sim/banca';
import {
  atractivoDe,
  centroDe,
  COMPONENTES,
  impedimentoCentro,
  mayoresCentros,
  NIVELES,
  popularidadDelCentro,
} from '../sim/centro-financiero';
import config from '../sim/config/centro-financiero.json';
import type { Partida } from '../sim/partida';
import type { AccionBanca } from '../sim/politica-bancaria';
import { preverRegulacion } from '../sim/regulacion';
import { comparacion, FILAS_CENTRO } from './bancos-prevision';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import { conSigno, nombrePais } from './hechos-vista';

const c = 'juego.bancos.centro';
/** Los meses que se prevén: tarda años en notarse. */
const MESES = 60;
/** Los centros que se enseñan. */
const CUANTOS = 5;
const nota = (texto: string): HTMLElement => el('p', { class: 'banco__nota' }, texto);
const dato = (id: string, valor: string, tono?: string): HTMLElement =>
  el('li', { 'data-tono': tono }, el('span', {}, t(`${c}.${id}`)), el('strong', {}, valor));

/** Los puntos del país, con lo que aporta cada cosa sobre lo más que puede aportar. */
function puntos(partida: Partida, nivel: number): HTMLElement {
  const atractivo = atractivoDe(partida, partida.jugador.paisId, nivel);
  const maximos: Record<string, number> = {
    ...config.puntos,
    condiciones: config.condiciones.at(-1)!.puntos,
    rivales: config.rivales,
  };
  return el(
    'div',
    { class: 'bancos__puntos' },
    el(
      'p',
      {},
      t(`${c}.atractivo`),
      el(
        'strong',
        { 'data-puntos': '' },
        t(`${c}.deCien`, { puntos: Math.round(atractivo.total) }),
      ),
    ),
    el(
      'ul',
      {},
      ...COMPONENTES.map((id) => {
        const suma = atractivo[id];
        const barra = el('i', { 'data-tono': suma < 0 ? 'mal' : undefined });
        barra.style.inlineSize = `${(100 * Math.abs(suma)) / maximos[id]!}%`;
        return el(
          'li',
          { 'data-componente': id },
          el('span', {}, t(`${c}.componentes.${id}`)),
          el('span', { class: 'bancos__puntos-barra', 'aria-hidden': 'true' }, barra),
          el(
            'b',
            {},
            suma < 0 || id === 'rivales'
              ? conSigno(Math.round(suma))
              : t(`${c}.de`, { puntos: Math.round(suma), maximo: maximos[id]! }),
          ),
        );
      }),
    ),
  );
}

/** Los mayores centros del mundo, y el puesto del país. */
function mayores(partida: Partida): HTMLElement {
  const { paisId } = partida.jugador;
  const todos = mayoresCentros(partida).map((centro, i) => ({ ...centro, puesto: i + 1 }));
  const propio = todos.find(({ pais }) => pais === paisId);
  const lista = todos.slice(0, CUANTOS);
  if (propio && propio.puesto > CUANTOS) lista.push(propio);
  return el(
    'div',
    { class: 'bancos__centros' },
    el('h4', { class: 'bancos__subtitulo' }, t(`${c}.mayores`)),
    el(
      'ol',
      {},
      ...lista.map(({ pais, dinero, puesto }) =>
        el(
          'li',
          { 'data-pais': pais, 'aria-current': pais === paisId ? 'true' : undefined },
          el('span', {}, `${puesto}. ${nombrePais(pais)}`),
          el('strong', {}, dolares(dinero)),
        ),
      ),
    ),
  );
}

export function panelCentro(
  partida: Partida,
  banca: Banca,
  borrador: { nivel?: number },
  alElegir: () => void,
  decidir: (accion: AccionBanca) => void,
): HTMLElement {
  const { paisId } = partida.jugador;
  const { economia } = partida.paises[paisId] as PaisConDatos;
  const centro = centroDe(partida, paisId);
  const elegido = borrador.nivel ?? centro.nivel;
  const cambia = elegido !== centro.nivel;
  const espera = !!centro.desde && partida.fecha < centro.desde ? centro.desde : null;
  const niveles = NIVELES.map((nivel) => {
    const boton = el(
      'button',
      {
        type: 'button',
        class: 'bancos__sector',
        'aria-pressed': String(nivel === elegido),
        'data-nivel': String(nivel),
        disabled: espera !== null || !banca.bancos.length,
      },
      el('span', {}, t(`${c}.niveles.${nivel}.titulo`)),
    );
    boton.addEventListener('click', () => {
      if (nivel === centro.nivel) delete borrador.nivel;
      else borrador.nivel = nivel;
      alElegir();
    });
    return boton;
  });
  const { total } = atractivoDe(partida, paisId, elegido);
  const popularidad = popularidadDelCentro(centro.nivel, elegido);
  const aprobar = el(
    'button',
    { type: 'button', class: 'boton boton--principal' },
    t(`${c}.${elegido === 0 ? 'retirar' : 'aprobar'}`),
  );
  aprobar.addEventListener('click', () => {
    delete borrador.nivel;
    sonar('presupuestoAprobado');
    decidir({ tipo: 'centro', nivel: elegido });
  });
  return el(
    'div',
    { class: 'bancos__regulacion', 'data-panel': 'centro' },
    el(
      'div',
      { class: 'banco__panel' },
      el('h3', { class: 'panel-pais__apartado' }, t(`${c}.titulo`)),
      nota(t(`${c}.texto`)),
      puntos(partida, elegido),
      el('h4', { class: 'bancos__subtitulo' }, t(`${c}.ofrecer`)),
      el(
        'div',
        { class: 'bancos__sectores', role: 'group', 'aria-label': t(`${c}.ofrecer`) },
        ...niveles,
      ),
      nota(
        espera
          ? t('juego.bancos.espera', { fecha: formatearFechaLarga(espera) })
          : t(`${c}.niveles.${elegido}.texto`),
      ),
      elegido > 0 && total <= config.umbral
        ? nota(t(`${c}.pocos`, { umbral: config.umbral, puntos: Math.round(total) }))
        : null,
      centro.tamano > 0.0001 || centro.nivel > 0
        ? el(
            'ul',
            { class: 'moneda__costes' },
            dato('ocupa', porcentaje(100 * centro.tamano)),
            dato('empleos', enteros(centro.empleos)),
            centro.coste > 0
              ? dato('coste', dolares(centro.coste * economia.nivelPrecios), 'mal')
              : null,
          )
        : null,
    ),
    el(
      'div',
      { class: 'banco__panel moneda__consecuencias' },
      el('h3', { class: 'panel-pais__apartado' }, t(`${c}.cincoAnios`)),
      comparacion(
        preverRegulacion(partida, paisId, null, MESES),
        cambia ? preverRegulacion(partida, paisId, { centro: elegido }, MESES) : null,
        FILAS_CENTRO,
      ),
      cambia && Math.abs(popularidad) >= 0.05
        ? el(
            'ul',
            { class: 'moneda__costes' },
            dato('popularidad', conSigno(popularidad), popularidad < 0 ? 'mal' : 'bien'),
          )
        : null,
      cambia && !impedimentoCentro(partida, paisId, elegido)
        ? el('div', { class: 'banco__pie' }, aprobar)
        : nota(t(`${c}.probar`)),
      mayores(partida),
    ),
  );
}
