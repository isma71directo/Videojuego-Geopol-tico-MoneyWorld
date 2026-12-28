/**
 * Economía › Recursos naturales › Empresas (Fase 51): de quién son las empresas que explotan cada recurso y la parte
 * que cobra el Estado. Antes de cambiar nada se ve lo que cuesta, lo que se ingresa, lo que se dejará de sacar y el
 * conflicto que puede traer.
 */
import { icono, type NombreIcono } from '../av/iconos';
import type { Efecto } from '../av/sonido';
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import config from '../sim/config/explotacion.json';
import {
  condicionesDeCobro,
  condicionesDeEmpresa,
  impedimentoEmpresa,
  type AccionExplotacion,
} from '../sim/decidir-explotacion';
import { sumarMeses } from '../sim/efectos';
import { QUIENES, type Explotable, type Quien } from '../sim/explotacion';
import type { EstadoPais, Partida } from '../sim/partida';
import { conRecursos, type ConRecursos } from '../sim/recursos';
import { empresasDe, type FilaEmpresa } from '../sim/resumen-mercado';
import { crearDeslizador } from './componentes/deslizador';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import {
  boton,
  botonesDePartes,
  cambioPorCiento,
  cifra,
  nota,
  porCiento,
  titulo,
  tonoDe,
} from './gobierno-piezas';
import { conSigno } from './hechos-vista';
import { ICONO_RECURSO, mirarRecurso, nombreRecurso, recursoMirado } from './nombres-recursos';
import { eleccion } from './obras-piezas';
import type { OpcionesPanorama } from './panorama-infra';
import { aplicarODeshacer, celda } from './tabla-regional';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/recursos.css';
import './estilos/precios.css';

const v = 'juego.recursos.empresas';
const ICONO_QUIEN = {
  pais: 'empresas',
  fuera: 'comercio',
  estado: 'gobierno',
} as const satisfies Record<Quien, NombreIcono>;

interface Mirada {
  partida: string;
  quien?: Quien;
  paga: boolean;
  cobra?: number;
}
let mirada: Mirada = { partida: '', paga: true };
export function mirarEmpresas(partida: Partida, que?: Explotable): void {
  mirada = { partida: partida.id, paga: true };
  if (que) mirarRecurso(partida, que);
}

interface Contexto {
  partida: Partida;
  pais: string;
  estado: EstadoPais & ConRecursos;
  repintar: () => void;
  mandar: (accion: AccionExplotacion, sonido?: Efecto) => void;
  /** Abrir la pestaña del recurso que se acaba de escoger; sin ella, va en la misma. */
  verDueno: (() => void) | undefined;
}
interface OpcionesDueno extends Pick<OpcionesPanorama, 'partida' | 'decidir'> {
  verDueno?: () => void;
}
/** De quién son las empresas de todos los recursos. */
export const vistaEmpresas = (opciones: OpcionesDueno): VistaRefrescable =>
  crear(opciones, opciones.verDueno ? 'todos' : 'junto');
/** Las de un recurso: comprarlas o venderlas, y lo que cobra el Estado. */
export const vistaDueno = (opciones: OpcionesDueno): VistaRefrescable => crear(opciones, 'uno');

function crear(opciones: OpcionesDueno, parte: 'todos' | 'uno' | 'junto'): VistaRefrescable {
  const { partida } = opciones;
  if (mirada.partida !== partida.id) mirarEmpresas(partida);
  const vista = crearVista('banco poblacion infra energia internet casas recursos', (elemento) => {
    const pais = partida.jugador.paisId;
    const estado = partida.paises[pais];
    const filas = empresasDe(partida, pais);
    if (!conRecursos(estado) || filas.length === 0) {
      elemento.replaceChildren(nota(t(`${v}.sinNada`)));
      return;
    }
    const repintar = (): void => vista.actualizar();
    const contexto: Contexto = {
      partida,
      pais,
      estado,
      repintar,
      mandar: (accion, sonido = 'presupuestoAprobado') => {
        sonar(sonido);
        opciones.decidir({ tipo: 'recursos', accion });
        mirarEmpresas(partida);
        repintar();
      },
      verDueno: opciones.verDueno,
    };
    const elegida = filas.find((f) => f.que === recursoMirado(partida)) ?? filas[0]!;
    elemento.replaceChildren(
      ...(parte === 'uno'
        ? []
        : [
            lasCifras(contexto, filas),
            laLista(contexto, filas, parte === 'junto' ? elegida.que : undefined),
          ]),
      ...(parte === 'todos' ? [] : [elRecurso(contexto, elegida)]),
    );
  });
  return vista;
}

function lasCifras({ estado, pais }: Contexto, filas: readonly FilaEmpresa[]): HTMLElement {
  const x = estado.recursos.explotacion;
  const cobra = filas.reduce((n, f) => n + f.hoy.cobra * f.vale, 0);
  const deMas = (x?.ingresa ?? 0) * estado.economia.nivelPrecios;
  const debe = filas.reduce((n, f) => n + f.debe, 0);
  return el(
    'ul',
    { class: 'gob__cifras poblacion__cifras', 'data-pais': pais },
    cifra(t(`${v}.cobra`), dolares(cobra)),
    ...(Math.abs(deMas) >= 1e5
      ? [
          cifra(
            t(`${v}.${deMas > 0 ? 'deMas' : 'deMenos'}`),
            dolares(Math.abs(deMas)),
            deMas > 0 ? 'bien' : 'mal',
          ),
        ]
      : []),
    ...(debe >= 1e5 ? [cifra(t(`${v}.debe`), dolares(debe), 'mal')] : []),
  );
}

// ── La lista ──

function laLista(
  { repintar, partida, verDueno }: Contexto,
  filas: readonly FilaEmpresa[],
  elegido: Explotable | undefined,
): HTMLElement {
  return el(
    'section',
    { class: 'banco__panel', 'aria-label': t(`${v}.titulo`) },
    titulo(t(`${v}.titulo`), filas.length),
    el(
      'table',
      { class: 'banco__tabla infra__tabla recursos__lista' },
      el(
        'thead',
        {},
        el(
          'tr',
          {},
          ...['recurso', 'quien', 'cobra', 'vale'].map((x) =>
            el('th', { scope: 'col' }, t(`${v}.columnas.${x}`)),
          ),
        ),
      ),
      el(
        'tbody',
        {},
        ...filas.map((f) => {
          const es = f.que === elegido;
          return el(
            'tr',
            { 'data-recurso': f.que, ...(es ? { 'data-elegida': '' } : {}) },
            el(
              'th',
              { scope: 'row' },
              el(
                'span',
                { class: 'recursos__nombre' },
                icono(ICONO_RECURSO[f.que]),
                boton(
                  nombreRecurso(f.que),
                  () => {
                    sonar('boton');
                    mirarEmpresas(partida, f.que);
                    if (verDueno) verDueno();
                    else repintar();
                  },
                  {
                    class: 'regiones__nombre',
                    'aria-pressed': String(es),
                    'data-foco': `empresa-${f.que}`,
                  },
                ),
              ),
            ),
            el(
              'td',
              {},
              t(`${v}.quien.${f.hoy.quien}`),
              ...(f.conflicto
                ? [
                    el(
                      'small',
                      { 'data-ritmo': '0' },
                      t(`${v}.conflicto`, { anio: f.conflicto.slice(0, 4) }),
                    ),
                  ]
                : []),
            ),
            celda(porCiento(f.hoy.cobra)),
            celda(f.vale > 0 ? dolares(f.vale) : '—'),
          );
        }),
      ),
    ),
    nota(t(`${v}.nota`)),
  );
}

// ── Un recurso ──

function elRecurso(contexto: Contexto, fila: FilaEmpresa): HTMLElement {
  const { que } = fila;
  const nombre = nombreRecurso(que);
  return el(
    'section',
    { class: 'banco__panel recursos__mineral', 'aria-label': nombre, 'data-que': que },
    el('div', { class: 'recursos__titulo' }, icono(ICONO_RECURSO[que]), titulo(nombre)),
    el('div', { class: 'recursos__dos' }, deQuien(contexto, fila), loQueCobra(contexto, fila)),
  );
}
const alAnio = (n: number): string =>
  t('juego.internet.alAnio', { n: `${n < 0 ? '−' : '+'}${dolares(Math.abs(n))}` });
/** «−2,4 % cada año»: lo que cambia lo que se saca. */
const cadaAnio = (n: number): string =>
  Math.abs(n) < 0.0005 ? t(`${v}.igual`) : t(`${v}.cadaAnio`, { n: cambioPorCiento(n) });

function deQuien(
  { partida, pais, estado, repintar, mandar }: Contexto,
  { que, hoy }: FilaEmpresa,
): HTMLElement {
  const quien = mirada.quien ?? hoy.quien;
  const cambia = quien !== hoy.quien;
  const impide = cambia ? impedimentoEmpresa(estado, pais, que, quien, partida.fecha) : null;
  const alEstado = quien === 'estado';
  const paga = alEstado && mirada.paga;
  const c =
    cambia && !impide ? condicionesDeEmpresa(estado, pais, que, quien, paga, partida) : null;
  const elegir = (x: Quien): void => {
    sonar('pestana');
    mirarRecurso(partida, que);
    mirada = { partida: partida.id, paga: true, quien: x };
    repintar();
  };
  return el(
    'div',
    { class: 'casas__norma', 'data-norma': 'quien' },
    el('h5', {}, t(`${v}.deQuien`)),
    botonesDePartes(
      Object.fromEntries(QUIENES.map((q) => [q, ICONO_QUIEN[q]])) as Record<Quien, NombreIcono>,
      quien,
      { etiqueta: t(`${v}.deQuien`), de: (q) => t(`${v}.quien.${q}`) },
      elegir,
    ),
    nota(t(`${v}.explica.${quien}`)),
    ...(impide
      ? [
          nota(
            t(`${v}.impide.${impide}`, {
              fecha: hoy.desde ? sumarMeses(hoy.desde, config.empresa.espera).slice(0, 4) : '',
            }),
          ),
        ]
      : []),
    ...(c && alEstado
      ? [
          eleccion(
            t(`${v}.pago.titulo`),
            ['si', 'no'],
            paga ? 'si' : 'no',
            (x) => t(`${v}.pago.${x}`),
            (x) => {
              mirada.paga = x === 'si';
              repintar();
            },
          ),
          nota(t(`${v}.pago.${paga ? 'siTexto' : 'noTexto'}`)),
        ]
      : []),
    ...(c
      ? [
          el(
            'ul',
            { class: 'gob__cifras', 'aria-live': 'polite' },
            ...(c.coste > 0
              ? [
                  cifra(
                    t(`${v}.coste`),
                    t(`${v}.enAnios`, { n: dolares(c.coste), anios: String(c.meses / 12) }),
                    'mal',
                  ),
                ]
              : c.coste < 0
                ? [cifra(t(`${v}.venta`), dolares(-c.coste), 'bien')]
                : []),
            cifra(t(`${v}.cobraria`), porCiento(c.cobra)),
            cifra(
              t(`${v}.ingreso`),
              Math.abs(c.alAnio) < 1e5 ? '—' : alAnio(c.alAnio),
              Math.abs(c.alAnio) < 1e5 ? undefined : tonoDe(c.alAnio),
            ),
            cifra(t(`${v}.seSaca`), cadaAnio(c.anima), tonoDe(Math.round(1000 * c.anima))),
            ...(Math.abs(c.queda) >= 1e5
              ? [
                  cifra(
                    t(`${v}.${c.queda > 0 ? 'seQueda' : 'seVa'}`),
                    alAnio(c.queda),
                    tonoDe(c.queda),
                  ),
                ]
              : []),
            cifra(t('juego.internet.popularidad'), conSigno(c.popularidad), tonoDe(c.popularidad)),
            ...(c.prima ? [cifra(t(`${v}.prima`), conSigno(c.prima), 'mal')] : []),
          ),
          ...(c.enfado ? [nota(t(`${v}.enfado`))] : []),
          aplicarODeshacer(
            'quien',
            () =>
              mandar(
                { empresa: { que, quien, ...(alEstado ? { paga } : {}) } },
                alEstado ? 'empresaPublica' : undefined,
              ),
            () => {
              delete mirada.quien;
              repintar();
            },
          ),
        ]
      : []),
  );
}

function loQueCobra(
  { partida, pais, estado, repintar, mandar }: Contexto,
  { que, hoy, de2010 }: FilaEmpresa,
): HTMLElement {
  const cobra = mirada.cobra ?? hoy.cobra;
  const cambia = Math.abs(cobra - hoy.cobra) > 1e-6;
  const c = cambia ? condicionesDeCobro(estado, pais, que, cobra, partida) : null;
  const barra = crearDeslizador({
    etiqueta: t(`${v}.parte`),
    min: 0,
    max: 100 * config.maximo,
    paso: 100 * config.paso,
    valor: Math.round(100 * cobra),
    formato: (n) => `${n} %`,
    alSoltar: (n) => {
      mirarRecurso(partida, que);
      mirada = { partida: partida.id, paga: true, cobra: n / 100 };
      repintar();
    },
  });
  barra.control.dataset.foco = 'cobra';
  const normal = config.normal[que === 'petroleo' || que === 'gas' ? 'combustible' : 'mineral'];
  return el(
    'div',
    { class: 'casas__norma', 'data-norma': 'cobra' },
    el('h5', {}, t(`${v}.cuanto`)),
    barra.elemento,
    nota(
      t(`${v}.cobraTexto`, {
        antes: porCiento(de2010.cobra),
        normal: porCiento(normal[hoy.quien]),
      }),
    ),
    ...(c
      ? [
          el(
            'ul',
            { class: 'gob__cifras', 'aria-live': 'polite' },
            cifra(t(`${v}.ingreso`), alAnio(c.alAnio), tonoDe(c.alAnio)),
            cifra(t(`${v}.seSaca`), cadaAnio(c.anima), tonoDe(Math.round(1000 * c.anima))),
            cifra(t('juego.internet.popularidad'), conSigno(c.popularidad), tonoDe(c.popularidad)),
          ),
          aplicarODeshacer(
            'cobra',
            () => mandar({ cobra: { que, parte: cobra } }),
            () => {
              delete mirada.cobra;
              repintar();
            },
          ),
        ]
      : []),
  );
}
