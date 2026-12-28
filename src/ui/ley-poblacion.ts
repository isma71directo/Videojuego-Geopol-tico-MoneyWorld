/**
 * Una ley con palancas (fases 35 y 37): la de migración, la de familias y la laboral. Al mover una palanca se ve
 * al lado lo que cambiaría y cómo se votaría; se presenta con su fecha de votación o, donde no se vota, se
 * aprueba por decreto. Mientras está en trámite, o si se acaba de cambiar, las palancas no se mueven.
 */
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares } from '../compartido/formato';
import type { NombreIcono } from '../av/iconos';
import { t } from '../i18n';
import type { AccionGobierno } from '../sim/gobierno';
import { diaDeVotacion, type TramiteDePalancas } from '../sim/medidas';
import type { Camara, PrevisionVoto } from '../sim/parlamento';
import type { Partida } from '../sim/partida';
import { LEYES_CON_GRUPOS, preverGrupos, type LeyConGrupos } from '../sim/prever-grupos';
import { crearDeslizador } from './componentes/deslizador';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import { nota, titulo } from './gobierno-piezas';
import { conSigno } from './hechos-vista';
import { previsionVoto } from './parlamento-vista';
import { corto } from './poblacion-vista';
import { quienGana } from './quien-gana';
import { listaDeTramites } from './tramites-vista';

// ── La tabla de lo que cambia ──

/** Una fila: qué es, cuánto, cómo se dice, cómo se dice lo que cambia y si es mejor que suba. */
export type FilaPrevista<P> = [
  clave: string,
  valor: (p: P) => number,
  texto: (n: number) => string,
  cambia: (n: number, antes: number) => string,
  bueno: 1 | -1 | 0,
];
export const enPorciento = (n: number, antes: number): string =>
  `${conSigno(Math.round((1000 * n) / Math.max(1, Math.abs(antes))) / 10)} %`;
export const enPersonas = (n: number): string => `${n > 0 ? '+' : ''}${corto(n)}`;
export const enDecimas = (n: number): string => conSigno(Math.round(10 * n) / 10);
/** «+765 M$», «−91.474 M$». */
export const dinero = (n: number): string => (n < 0 ? `−${dolares(-n)}` : dolares(n));
export const masDinero = (n: number): string => (n > 0 ? '+' : '') + dinero(n);

/** «=», si lo que cambia se queda en nada al redondear. */
const enNada = (dicho: string): boolean => /^[+−-]?0([,.]0+)?( %| \$)?$/.test(dicho);
/** Lo que cambia una cifra, con su color. */
export function cambioDicho<P>(
  [, valor, , cambia, bueno]: FilaPrevista<P>,
  sin: P,
  con: P,
): { texto: string; tono: 'igual' | 'bien' | 'mal' } {
  const [antes, ahora] = [valor(sin), valor(con)];
  const texto = cambia(ahora - antes, antes);
  if (enNada(texto)) return { texto: '=', tono: 'igual' };
  const tono = !bueno ? 'igual' : ahora > antes === bueno > 0 ? 'bien' : 'mal';
  return { texto, tono };
}

/** Lo que habrá sin la ley y con ella. `v`: dónde están los textos de las filas. */
export function tablaPrevision<P>(
  v: string,
  filas: readonly FilaPrevista<P>[],
  sin: P,
  con: P | null,
  /** Los nombres de las columnas (por defecto, los de una ley). */
  columnas = { sin: t('juego.leyPoblacion.sin'), con: t('juego.leyPoblacion.con') },
): HTMLElement {
  return el(
    'table',
    { class: 'banco__tabla migracion__tabla' },
    el(
      'thead',
      {},
      el(
        'tr',
        {},
        el('th', { scope: 'col' }, ''),
        el('th', { scope: 'col' }, columnas.sin),
        el('th', { scope: 'col' }, con ? columnas.con : ''),
        el('th', { scope: 'col' }, ''),
      ),
    ),
    el(
      'tbody',
      {},
      ...filas.map((fila) => {
        const [clave, valor, texto] = fila;
        const cambio = con ? cambioDicho(fila, sin, con) : null;
        return el(
          'tr',
          { 'data-medida': clave },
          el('th', { scope: 'row' }, t(`${v}.${clave}`)),
          el('td', {}, texto(valor(sin))),
          el('td', {}, con ? texto(valor(con)) : '—'),
          el('td', { 'data-tono': cambio?.tono ?? 'igual' }, cambio?.texto ?? ''),
        );
      }),
    ),
  );
}

// ── La ley ──

export interface PalancaDeLey<K extends string> {
  id: K;
  /** El título de su grupo, si es la primera de uno. */
  grupo?: string;
  nombre: string;
  icono?: NombreIcono;
  /** Se vuelve a pedir cuando se pinta: puede depender de lo que se está probando. */
  ayuda: string;
  limites: [number, number];
  paso: number;
  /** Lo que hay ahora. */
  ahora: number;
  formato: (n: number) => string;
}

export interface OpcionesLey<C, K extends string & keyof C> {
  via: TramiteDePalancas['via'];
  partida: Partida;
  camara: Camara | undefined;
  decidir: (accion: AccionGobierno) => void;
  /** Lo que se está probando: se guarda fuera, para no perderlo al volver a pintar. */
  borrador: { cambio: C };
  enTramite: TramiteDePalancas | null;
  /** Hasta cuándo no se puede presentar otra. */
  espera: string | null;
  /** Lo que se dice al principio (por defecto, que se comparan dos años). */
  nota?: string;
  /** Los días que tarda en votarse. */
  dias: number;
  palancas: (cambio: C) => PalancaDeLey<K>[];
  /** Otras opciones, debajo de las palancas. */
  otras?: (cambio: C, parada: boolean) => HTMLElement;
  valido: (cambio: C) => C | null;
  votos: (cambio: C) => PrevisionVoto | null;
  /** Lo que pasaría con la ley (null: sin cambios). */
  efecto: (cambio: C | null) => HTMLElement[];
  /** Lo que se puede hacer antes de presentarla (negociarla). */
  antesDelVoto?: (cambio: C) => HTMLElement[];
  /** Lo que se ve después de la votación (los efectos a largo plazo). */
  despues?: (cambio: C | null) => HTMLElement[];
  presentar: (cambio: C) => AccionGobierno;
  alMover: (seMueve: boolean) => void;
  repintar: () => void;
}

/** Quién gana y quién pierde con una ley (Fase 63). */
export const losGrupos = (partida: Partida, ley: string, cambio: object): HTMLElement[] =>
  LEYES_CON_GRUPOS.includes(ley as LeyConGrupos)
    ? quienGana(preverGrupos(partida, partida.jugador.paisId, { ley: ley as LeyConGrupos, cambio }))
    : [];

export function leyDePoblacion<C extends object, K extends string & keyof C>(
  opciones: OpcionesLey<C, K>,
): HTMLElement {
  const { via, partida, camara, decidir, borrador, enTramite, espera, repintar } = opciones;
  const c = 'juego.leyPoblacion';
  const nombre = t(`juego.${via}.ley.titulo`);
  // (Con una ley en trámite, las palancas y el efecto son los suyos.)
  const cambio = (enTramite ? { ...enTramite.cambio } : borrador.cambio) as C;
  const parada = Boolean(enTramite ?? espera);
  const efecto = el('div', { class: 'migracion__efecto', 'aria-live': 'polite' });
  const boton = (texto: string, foco: string, principal: boolean, alPulsar: () => void) => {
    const b = el(
      'button',
      {
        type: 'button',
        class: principal ? 'boton boton--principal' : 'boton',
        'data-foco': `${foco}-${via}`,
      },
      texto,
    );
    b.addEventListener('click', alPulsar);
    return b;
  };
  const probar = (): void => {
    const valido = opciones.valido(cambio);
    const voto = valido && opciones.votos(valido);
    const vota = formatearFechaLarga(diaDeVotacion(partida.fecha, opciones.dias));
    efecto.replaceChildren(
      ...opciones.efecto(valido),
      ...(valido ? losGrupos(partida, via, valido) : []),
      ...(parada
        ? []
        : !valido
          ? [nota(t(`${c}.sinCambios`))]
          : [
              ...(opciones.antesDelVoto?.(valido) ?? []),
              ...(voto && camara ? [previsionVoto(voto, camara)] : []),
              el(
                'div',
                { class: 'gob__acciones' },
                boton(
                  camara?.vota ? t(`${c}.presentar`, { fecha: vota }) : t(`${c}.decretar`),
                  'presentar',
                  true,
                  () => {
                    borrador.cambio = {} as C;
                    sonar('presupuestoAprobado');
                    decidir(opciones.presentar(valido));
                    repintar();
                  },
                ),
                boton(t(`${c}.deshacer`), 'deshacer', false, () => {
                  borrador.cambio = {} as C;
                  sonar('pestana');
                  repintar();
                }),
              ),
            ]),
      ...(opciones.despues?.(valido) ?? []),
    );
  };
  const valores = cambio as Partial<Record<K, number>>;
  const mandos = opciones.palancas(cambio).flatMap(({ id, limites: [min, max], ...palanca }) => {
    const tope = Math.max(max, palanca.ahora);
    const mando = crearDeslizador({
      etiqueta: palanca.nombre,
      icono: palanca.icono,
      ayuda: palanca.ayuda,
      min,
      max: tope,
      paso: palanca.paso,
      valor: valores[id] ?? palanca.ahora,
      formato: palanca.formato,
      alCambiar: (n) => {
        opciones.alMover(true);
        // (Muy cerca de lo que hay ahora, lo de ahora.)
        if (Math.abs(n - palanca.ahora) < palanca.paso / 2) delete valores[id];
        else valores[id] = n;
      },
      alSoltar: () => {
        opciones.alMover(false);
        probar();
      },
    });
    mando.control.disabled = parada || tope <= min;
    mando.control.dataset.foco = `palanca-${id}`;
    return palanca.grupo ? [titulo(palanca.grupo), mando.elemento] : [mando.elemento];
  });
  probar();
  const tramites = enTramite && listaDeTramites({ partida, decidir }, { solo: enTramite.id });
  return el(
    'section',
    { class: 'banco__panel migracion__ley', 'aria-label': nombre },
    titulo(nombre),
    nota(
      enTramite
        ? t(`${c}.enTramite`, { fecha: formatearFechaLarga(enTramite.vota) })
        : espera
          ? t(`${c}.espera`, { fecha: formatearFechaLarga(espera) })
          : (opciones.nota ?? t(`${c}.nota`)),
    ),
    ...(tramites ? [tramites.lista] : []),
    el(
      'div',
      { class: 'poblacion__cuerpo' },
      el(
        'div',
        { class: 'migracion__palancas' },
        ...mandos,
        ...(opciones.otras ? [opciones.otras(cambio, parada)] : []),
      ),
      efecto,
    ),
  );
}
