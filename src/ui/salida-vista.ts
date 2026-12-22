/**
 * Economía › Moneda, para quien la comparte (tarea f27-t3): salir del euro o de otra unión. Se elige
 * cómo, y antes de decidirlo se ve lo que perdería la moneda nueva, lo que cambiaría la economía al
 * año y a los tres años, lo que cuesta y los votos que tendría la ley. Lo aplica el motor
 * (src/sim/salida-union.ts).
 */
import { formatearFechaLarga } from '../compartido/fechas';
import { puntosConSigno } from '../compartido/formato';
import { t } from '../i18n';
import config from '../sim/config/moneda.json';
import type { EstadoPais, Partida } from '../sim/partida';
import type { MesPrevisto } from '../sim/prevision';
import {
  caidaAlSalir,
  impedimentoUnion,
  mesesHastaSalir,
  MODOS_SALIDA,
  preverLeySalida,
  preverSalida,
  type AccionUnion,
  type ModoSalida,
} from '../sim/salida-union';
import { bancoDelPais, miembrosDe, unionDelPais } from '../sim/uniones';
import { sonar } from './componentes/sonidos';
import { el, type Hijo } from './dom';
import { conSigno, nombrePais } from './hechos-vista';
import { codigoAlSalir, codigoDelBanco, nombreMoneda } from './nombres-moneda';
import { previsionVoto } from './parlamento-vista';

/** Cuánto después de salir se mira lo que ha cambiado. */
const PLAZOS = [12, 36] as const;

const apartado = (texto: string): HTMLElement => el('h3', { class: 'panel-pais__apartado' }, texto);
const nota = (texto: string): HTMLElement => el('p', { class: 'banco__nota' }, texto);
const aviso = (texto: string): HTMLElement =>
  el('p', { class: 'banco__decidido', role: 'status' }, texto);

type Fila = [string, (m: MesPrevisto) => number, 'dinero' | 'puntos', boolean];
const FILAS: readonly Fila[] = [
  ['pib', (m) => m.pib, 'dinero', true],
  ['inflacion', (m) => m.inflacion * 100, 'puntos', false],
  ['paro', (m) => m.paro * 100, 'puntos', false],
  ['exportaciones', (m) => m.exportaciones, 'dinero', true],
  ['deuda', (m) => m.deuda, 'dinero', false],
  ['interes', (m) => m.tipoMercado ?? 0, 'puntos', false],
];

/** Lo que cambia frente a seguir como ahora, al año y a los tres años de salir. */
function tabla(
  sin: readonly MesPrevisto[],
  con: readonly MesPrevisto[],
  sale: number,
): HTMLElement {
  return el(
    'table',
    { class: 'banco__tabla' },
    el(
      'thead',
      {},
      el(
        'tr',
        {},
        el('th', { scope: 'col' }, t('juego.moneda.tabla.medida')),
        ...PLAZOS.map((meses) => el('th', { scope: 'col' }, t(`juego.moneda.salida.a${meses}`))),
      ),
    ),
    el(
      'tbody',
      {},
      ...FILAS.map(([id, valor, clase, masEsMejor]) =>
        el(
          'tr',
          { 'data-medida': id },
          el('th', { scope: 'row' }, t(`juego.moneda.tabla.${id}`)),
          ...PLAZOS.map((meses) => {
            const a = valor(sin[sale + meses]!);
            const b = valor(con[sale + meses]!);
            const cambio =
              Math.round((clase === 'puntos' ? b - a : a > 0 ? (b / a - 1) * 100 : 0) * 10) / 10 ||
              0;
            const tono = cambio === 0 ? 'igual' : cambio > 0 === masEsMejor ? 'bien' : 'mal';
            return el(
              'td',
              { 'data-tono': tono },
              cambio === 0
                ? '='
                : clase === 'puntos'
                  ? puntosConSigno(cambio)
                  : `${conSigno(cambio)} %`,
            );
          }),
        ),
      ),
    ),
  );
}

/** Lo que cuesta el día de la salida. */
function costes(modo: ModoSalida): HTMLElement {
  const { popularidad, confianza, recargo } = config.salida.modos[modo];
  return el(
    'ul',
    { class: 'moneda__costes', 'aria-label': t('juego.moneda.salida.coste') },
    ...(
      [
        ['popularidad', popularidad],
        ['confianza', -confianza],
        ['prima', recargo],
      ] as const
    ).map(([id, n]) =>
      el(
        'li',
        { 'data-tono': 'mal' },
        el('span', {}, t(`juego.moneda.costes.${id}`)),
        el('strong', {}, conSigno(n)),
      ),
    ),
  );
}

/** Quien comparte la moneda: por qué no puede devaluar y cómo dejaría de compartirla. */
export function panelSalida(
  partida: Partida,
  pais: string,
  borrador: { modo: ModoSalida | null },
  decidir: (accion: AccionUnion) => void,
): HTMLElement {
  const estado = partida.paises[pais] as EstadoPais;
  const union = unionDelPais(pais, partida);
  const antigua = nombreMoneda(codigoDelBanco(bancoDelPais(pais, partida)));
  const datos = { pais: nombrePais(pais), moneda: antigua };
  const actual = partida.salidas?.[pais];
  const fecha = actual ? formatearFechaLarga(actual.fecha) : '';
  const enMarcha = actual?.fase === 'tramite' || actual?.fase === 'transicion';
  const vota = estado.camara?.vota ?? false;

  const boton = (texto: string, accion: AccionUnion, principal = false): HTMLButtonElement => {
    const b = el(
      'button',
      { type: 'button', class: `boton${principal ? ' boton--principal' : ''}` },
      texto,
    );
    b.addEventListener('click', () => {
      borrador.modo = null;
      // (La inmediata suena al estrenar la moneda: pantalla-mapa.ts.)
      if (accion.tipo !== 'salir' || accion.modo !== 'inmediata') sonar('presupuestoAprobado');
      decidir(accion);
    });
    return b;
  };

  const opciones = el('div', {
    class: 'banco__opciones',
    role: 'group',
    'aria-label': t('juego.moneda.salida.como'),
  });
  const consecuencias = el('div', { class: 'banco__panel moneda__consecuencias' });
  const que = nota('');

  const pintar = (): void => {
    const { modo } = borrador;
    for (const b of opciones.querySelectorAll('button')) {
      b.setAttribute('aria-pressed', String(b.dataset.modo === modo));
    }
    que.textContent = t(
      modo ? `juego.moneda.salida.modos.${modo}.nota` : 'juego.moneda.salida.probar',
      {
        meses: config.salida.transicion.meses,
        confianza: conSigno(-config.salida.transicion.confianza),
      },
    );
    consecuencias.hidden = modo === null;
    if (!modo) return;
    const sale = mesesHastaSalir(modo);
    const meses = sale + PLAZOS[1];
    const sin = preverSalida(partida, pais, null, meses);
    const con = preverSalida(partida, pais, modo, meses);
    const caida = caidaAlSalir(partida, pais, modo);
    const ley = modo === 'pactada' ? preverLeySalida(estado) : null;
    const hijos: Hijo[] = [
      apartado(t('juego.moneda.salida.consecuencias')),
      nota(
        t(caida >= 0 ? 'juego.moneda.salida.nueva' : 'juego.moneda.salida.nuevaSube', {
          nueva: nombreMoneda(codigoAlSalir(pais)),
          caida: `${conSigno(Math.abs(Math.round(caida * 100))).replace('+', '')} %`,
        }),
      ),
      tabla(sin, con, sale),
      el('h4', { class: 'moneda__subtitulo' }, t('juego.moneda.salida.coste')),
      costes(modo),
      ley && estado.camara ? previsionVoto(ley, estado.camara) : null,
      el(
        'div',
        { class: 'banco__pie' },
        boton(
          t(
            modo === 'inmediata'
              ? 'juego.moneda.salida.modos.inmediata.aplicar'
              : `juego.moneda.salida.modos.pactada.${vota ? 'aplicar' : 'decretar'}`,
          ),
          { tipo: 'salir', modo },
          true,
        ),
      ),
    ];
    consecuencias.replaceChildren(...(hijos.filter(Boolean) as Node[]));
  };

  for (const modo of MODOS_SALIDA) {
    if (impedimentoUnion(partida, pais, { tipo: 'salir', modo })) continue;
    const b = el(
      'button',
      {
        type: 'button',
        class: 'boton banco__opcion',
        'aria-pressed': 'false',
        'data-modo': modo,
      },
      t(`juego.moneda.salida.modos.${modo}.nombre`),
    );
    b.addEventListener('click', () => {
      sonar('pestana');
      borrador.modo = borrador.modo === modo ? null : modo;
      pintar();
    });
    opciones.append(b);
  }

  const ley = actual?.fase === 'tramite' ? preverLeySalida(estado) : null;
  const situacion: Hijo[] = actual
    ? [
        actual.fase === 'espera'
          ? nota(t('juego.moneda.salida.espera', { fecha }))
          : aviso(
              t(
                actual.fase === 'transicion'
                  ? 'juego.moneda.salida.transicion'
                  : `juego.moneda.salida.${vota ? 'tramite' : 'tramiteDecreto'}`,
                { fecha, moneda: antigua },
              ),
            ),
        ley && estado.camara ? previsionVoto(ley, estado.camara) : null,
        enMarcha
          ? el(
              'div',
              { class: 'banco__pie' },
              boton(
                t(`juego.moneda.salida.${actual.fase === 'tramite' ? 'retirar' : 'quedarse'}`),
                { tipo: 'quedarse' },
              ),
              el(
                'span',
                {},
                actual.fase === 'tramite'
                  ? t('juego.moneda.salida.retirarNota', { meses: config.salida.ley.espera })
                  : t('juego.moneda.salida.quedarseNota', {
                      popularidad: conSigno(config.salida.quedarse.popularidad),
                    }),
              ),
            )
          : null,
      ]
    : [];

  if (borrador.modo && impedimentoUnion(partida, pais, { tipo: 'salir', modo: borrador.modo })) {
    borrador.modo = null;
  }
  pintar();
  return el(
    'div',
    { class: 'moneda__salida' },
    el(
      'div',
      { class: 'banco__panel' },
      apartado(t('juego.moneda.compartida.titulo')),
      nota(
        union
          ? t('juego.moneda.compartida.union', {
              ...datos,
              n: miembrosDe(union, partida).length - 1,
            })
          : t('juego.moneda.compartida.sigue', datos),
      ),
      apartado(t('juego.moneda.salida.titulo', datos)),
      ...situacion,
      opciones,
      que,
    ),
    consecuencias,
  );
}
