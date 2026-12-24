/**
 * Política › Población › Migración (tarea f35-t2): cuántas personas llegan y se van, cómo entran y de dónde
 * proceden, y la ley de migración con sus palancas: antes de presentarla se ve lo que cambiaría en dos
 * años y cómo se votaría.
 */
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares, enteros, porcentaje, puntos } from '../compartido/formato';
import { t } from '../i18n';
import type { AccionGobierno } from '../sim/gobierno';
import configLeyes from '../sim/config/medidas.json';
import config from '../sim/config/migracion.json';
import { habitantes } from '../sim/demografia';
import { pibNominal } from '../sim/economia';
import {
  migracionDesde,
  preverMigracion,
  preverVotoMigracion,
  type PrevisionMigracion,
} from '../sim/ley-migracion';
import { diaDeVotacion, migracionEnTramite } from '../sim/medidas';
import {
  cambioValido,
  limitesDe,
  mundoMigratorio,
  puestosDeFuera,
  redondearCupo,
  type CambioMigracion,
  type Migracion,
} from '../sim/migracion';
import type { Partida } from '../sim/partida';
import { crearDeslizador } from './componentes/deslizador';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import { cifra, nota, porCiento, titulo } from './gobierno-piezas';
import { conSigno } from './hechos-vista';
import { PALANCAS, valorDePalanca, type Palanca } from './nombres-migracion';
import { previsionVoto } from './parlamento-vista';
import { conDemografia, corto, type EstadoConDemografia } from './poblacion-vista';
import { listaDeTramites } from './tramites-vista';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/banco-central.css';
import './estilos/gobierno.css';
import './estilos/indicadores.css';
import './estilos/poblacion.css';

const m = 'juego.migracion';

export interface OpcionesMigracion {
  partida: Partida;
  decidir: (accion: AccionGobierno) => void;
  /** De qué países proceden los extranjeros que viven aquí, y qué parte es cada uno. */
  origenes?: readonly (readonly [string, number])[];
  nombreDe?: (pais: string) => string;
}
type Estado = EstadoConDemografia & { migracion: Migracion };

/** Lo que se está probando, y en qué partida. */
let borrador: { partida: string; cambio: CambioMigracion } = { partida: '', cambio: {} };

type Convivencia = 'buena' | 'normal' | 'tensa' | 'mala';
export function nombreConvivencia(n: number): Convivencia {
  if (n >= 70) return 'buena';
  if (n >= 52) return 'normal';
  return n >= 38 ? 'tensa' : 'mala';
}

function lasCifras({ demografia, migracion }: Estado): HTMLElement {
  const total = habitantes(demografia);
  const como = nombreConvivencia(migracion.convivencia);
  const convivencia = cifra(
    t(`${m}.cifras.convivencia`),
    `${Math.round(migracion.convivencia)} · ${t(`${m}.convivencia.${como}`)}`,
    como === 'buena' ? 'bien' : como === 'normal' ? undefined : 'mal',
  );
  convivencia.title = t(`${m}.convivencia.ayuda`, { normal: config.convivencia.normal });
  return el(
    'ul',
    { class: 'gob__cifras poblacion__cifras' },
    cifra(t(`${m}.cifras.llegan`), corto(demografia.alAnio.llegadas)),
    cifra(t(`${m}.cifras.seVan`), corto(demografia.alAnio.salidas)),
    cifra(t(`${m}.cifras.extranjeros`), porcentaje((100 * migracion.extranjeros) / total)),
    cifra(t(`${m}.cifras.irregulares`), corto(migracion.irregulares)),
    convivencia,
  );
}

/** Una lista de barras: cada parte, con su cantidad. */
function barras(filas: readonly { nombre: string; valor: number; texto: string }[]): HTMLElement {
  const maximo = Math.max(1e-9, ...filas.map(({ valor }) => valor));
  return el(
    'ul',
    { class: 'migracion__barras' },
    ...filas.map(({ nombre, valor, texto }) => {
      const barra = el('i', {});
      barra.style.setProperty('--parte', (valor / maximo).toFixed(4));
      return el('li', {}, el('span', {}, nombre), el('strong', {}, texto), barra);
    }),
  );
}

function comoEntran(partida: Partida, estado: Estado): HTMLElement {
  const { alAnio, politica } = estado.migracion;
  const fila = (clave: 'trabajo' | 'familia' | 'asilo' | 'irregular') => ({
    nombre: t(`${m}.entran.${clave}`),
    valor: alAnio[clave],
    texto: enteros(alAnio[clave]),
  });
  return el(
    'section',
    { class: 'banco__panel', 'aria-label': t(`${m}.entran.titulo`) },
    titulo(t(`${m}.entran.titulo`)),
    barras([fila('trabajo'), fila('familia'), fila('asilo'), fila('irregular')]),
    nota(
      [
        t(`${m}.entran.puestos`, {
          puestos: enteros(redondearCupo(puestosDeFuera(estado, mundoMigratorio(partida)))),
          visados: enteros(redondearCupo(politica.entradas * politica.trabajo)),
        }),
        t(`${m}.entran.solicitudes`, { n: enteros(alAnio.solicitudes) }),
        t(`${m}.entran.expulsados`, { n: enteros(alAnio.expulsados) }),
      ].join(' '),
    ),
  );
}

function deDonde({ origenes = [], nombreDe = (x) => x }: OpcionesMigracion): HTMLElement | null {
  const suyos = origenes.slice(0, 5);
  if (suyos.length === 0) return null;
  return el(
    'section',
    { class: 'banco__panel', 'aria-label': t(`${m}.origenes.titulo`) },
    titulo(t(`${m}.origenes.titulo`)),
    barras(
      suyos.map(([pais, parte]) => ({
        nombre: nombreDe(pais),
        valor: parte,
        texto: porCiento(parte),
      })),
    ),
    nota(t(`${m}.origenes.nota`)),
  );
}

type Fila = [
  clave: string,
  valor: (p: PrevisionMigracion) => number,
  texto: (n: number) => string,
  /** Cómo se dice lo que cambia, y si es mejor que suba. */
  cambia: (n: number, antes: number) => string,
  bueno: 1 | -1 | 0,
];
const dePorciento = (n: number, antes: number): string =>
  `${conSigno(Math.round((1000 * n) / Math.max(1, antes)) / 10)} %`;
const conPersonas = (n: number): string => `${n > 0 ? '+' : ''}${corto(n)}`;
/** «+765 M$», «−91.474 M$». */
const dinero = (n: number): string => (n < 0 ? `−${dolares(-n)}` : dolares(n));
const masDinero = (n: number): string => (n > 0 ? '+' : '') + dinero(n);
const FILAS: readonly Fila[] = [
  ['llegadas', (p) => p.llegadas, corto, conPersonas, 0],
  ['activos', (p) => p.activos, corto, dePorciento, 1],
  ['paro', (p) => 100 * p.mes.paro, porcentaje, (n) => conSigno(Math.round(10 * n) / 10), -1],
  ['pib', (p) => p.mes.pib, dolares, dePorciento, 1],
  ['ingresos', (p) => p.ingresos, dinero, masDinero, 1],
  ['gasto', (p) => p.gasto, dinero, masDinero, -1],
  ['saldo', (p) => p.mes.saldo, dinero, masDinero, 1],
  ['sanidad', (p) => p.sanidad, puntos, (n) => conSigno(Math.round(10 * n) / 10), 1],
  ['irregulares', (p) => p.irregulares, corto, conPersonas, -1],
  [
    'convivencia',
    (p) => p.convivencia,
    (n) => String(Math.round(n)),
    (n) => conSigno(Math.round(n)),
    1,
  ],
  ['popularidad', (p) => p.popularidad, conSigno, (n) => conSigno(Math.round(10 * n) / 10), 1],
];

/** Dentro de dos años, sin la ley y con ella. */
export function tablaPrevision(
  sin: PrevisionMigracion,
  con: PrevisionMigracion | null,
): HTMLElement {
  const v = `${m}.prevision`;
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
        el('th', { scope: 'col' }, t(`${v}.sin`)),
        el('th', { scope: 'col' }, con ? t(`${v}.con`) : ''),
        el('th', { scope: 'col' }, ''),
      ),
    ),
    el(
      'tbody',
      {},
      ...FILAS.map(([clave, valor, texto, cambia, bueno]) => {
        const antes = valor(sin);
        const dicho = con ? cambia(valor(con) - antes, antes) : '';
        const nada = !con || /^[+−-]?0([,.]0+)?( %| \$)?$/.test(dicho);
        const sube = con !== null && valor(con) > antes;
        return el(
          'tr',
          { 'data-medida': clave },
          el('th', { scope: 'row' }, t(`${v}.${clave}`)),
          el('td', {}, texto(antes)),
          el('td', {}, con ? texto(valor(con)) : '—'),
          el(
            'td',
            { 'data-tono': nada || !bueno ? 'igual' : sube === bueno > 0 ? 'bien' : 'mal' },
            nada ? (con ? '=' : '') : dicho,
          ),
        );
      }),
    ),
  );
}

/** Los pasos de cada palanca. */
function pasoDe(palanca: Palanca, maximo: number): number {
  if (palanca === 'trabajo' || palanca === 'asilo') return 0.05;
  if (palanca === 'integracion') return 0.25;
  return Math.max(1, 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, maximo))) - 2));
}

function laLey(
  { partida, decidir }: OpcionesMigracion,
  estado: Estado,
  alMover: (seMueve: boolean) => void,
  repintar: () => void,
): HTMLElement {
  const pais = partida.jugador.paisId;
  const { migracion, camara, economia, demografia } = estado;
  const { politica, irregulares, alAnio } = migracion;
  const enTramite = migracionEnTramite(estado.gabinete);
  // (Con una ley en trámite, las palancas y el efecto son los suyos.)
  const cambio = enTramite ? { ...enTramite.cambio } : borrador.cambio;
  const espera = migracionDesde(estado, partida.fecha);
  const parada = Boolean(enTramite ?? espera);
  const limites = limitesDe(estado);
  const renta = pibNominal(economia) / Math.max(1, habitantes(demografia));
  const { integracion, expulsion } = config.costes;
  const sin = preverMigracion(partida, pais, null)!;
  const efecto = el('div', { class: 'migracion__efecto', 'aria-live': 'polite' });

  const probar = (): void => {
    const valido = cambioValido(estado, cambio);
    const con = valido && preverMigracion(partida, pais, valido);
    const voto = valido && preverVotoMigracion(estado, valido);
    const vota = diaDeVotacion(partida.fecha, configLeyes.vias.migracion.dias);
    const seVota = camara?.vota === true;
    const presentar = el(
      'button',
      { type: 'button', class: 'boton boton--principal', 'data-foco': 'presentar-migracion' },
      seVota
        ? t(`${m}.ley.presentar`, { fecha: formatearFechaLarga(vota) })
        : t(`${m}.ley.decretar`),
    );
    presentar.addEventListener('click', () => {
      if (!valido) return;
      borrador.cambio = {};
      sonar('presupuestoAprobado');
      decidir({ tipo: 'migracion', cambio: valido });
      repintar();
    });
    const deshacer = el(
      'button',
      { type: 'button', class: 'boton', 'data-foco': 'deshacer-migracion' },
      t(`${m}.ley.deshacer`),
    );
    deshacer.addEventListener('click', () => {
      borrador.cambio = {};
      sonar('pestana');
      repintar();
    });
    efecto.replaceChildren(
      titulo(t(`${m}.prevision.titulo`)),
      tablaPrevision(sin, con || null),
      nota(t(`${m}.prevision.nota`)),
      ...(parada
        ? []
        : !valido
          ? [nota(t(`${m}.ley.sinCambios`))]
          : [
              ...(voto && camara ? [previsionVoto(voto, camara)] : []),
              el('div', { class: 'gob__acciones' }, presentar, deshacer),
            ]),
    );
  };

  const ayudas: Record<Palanca, string> = {
    entradas: t(`${m}.palancas.entradas.ayuda`, {
      ahora: enteros(alAnio.trabajo + alAnio.familia),
    }),
    trabajo: t(`${m}.palancas.trabajo.ayuda`),
    asilo: t(`${m}.palancas.asilo.ayuda`),
    integracion: t(`${m}.palancas.integracion.ayuda`, {
      dinero: dolares(integracion * renta * (cambio.integracion ?? politica.integracion)),
    }),
    expulsiones: t(`${m}.palancas.expulsiones.ayuda`, { dinero: dolares(expulsion * renta) }),
  };
  const mandos = PALANCAS.map((palanca) => {
    const [min, max] = limites[palanca];
    const tope = Math.max(max, politica[palanca]);
    const mando = crearDeslizador({
      etiqueta: t(`${m}.palancas.${palanca}.nombre`),
      ayuda: ayudas[palanca],
      min,
      max: tope,
      paso: pasoDe(palanca, tope),
      valor: cambio[palanca] ?? politica[palanca],
      formato: (n) => valorDePalanca(palanca, n),
      alCambiar: (n) => {
        alMover(true);
        // (Muy cerca de lo que hay ahora, lo de ahora.)
        if (Math.abs(n - politica[palanca]) < pasoDe(palanca, tope) / 2) delete cambio[palanca];
        else cambio[palanca] = n;
      },
      alSoltar: () => {
        alMover(false);
        probar();
      },
    });
    mando.control.disabled = parada || tope <= min;
    mando.control.dataset.foco = `palanca-${palanca}`;
    return mando.elemento;
  });

  const { partes, meses } = config.regularizacion;
  const opcion = (parte: number): HTMLElement => {
    const personas = corto(Math.round(irregulares * parte));
    const b = el(
      'button',
      {
        type: 'button',
        'aria-pressed': String((cambio.regularizar ?? 0) === parte),
        'data-foco': `regularizar-${parte}`,
        disabled: parada || irregulares < 1,
      },
      parte === 0
        ? t(`${m}.regularizar.nada`)
        : parte === 1
          ? t(`${m}.regularizar.todos`, { personas })
          : t(`${m}.regularizar.parte`, { parte: porCiento(parte), personas }),
    );
    b.addEventListener('click', () => {
      sonar('pestana');
      if (parte === 0) delete cambio.regularizar;
      else cambio.regularizar = parte;
      repintar();
    });
    return b;
  };
  probar();
  const tramites = enTramite && listaDeTramites({ partida, decidir }, { solo: enTramite.id });
  return el(
    'section',
    { class: 'banco__panel migracion__ley', 'aria-label': t(`${m}.ley.titulo`) },
    titulo(t(`${m}.ley.titulo`)),
    ...(enTramite
      ? [
          nota(t(`${m}.ley.enTramite`, { fecha: formatearFechaLarga(enTramite.vota) })),
          ...(tramites ? [tramites.lista] : []),
        ]
      : [
          nota(
            espera
              ? t(`${m}.ley.espera`, { fecha: formatearFechaLarga(espera) })
              : t(`${m}.ley.nota`),
          ),
        ]),
    el(
      'div',
      { class: 'poblacion__cuerpo' },
      el(
        'div',
        { class: 'migracion__palancas' },
        ...mandos,
        el(
          'div',
          { class: 'migracion__regularizar' },
          el(
            'div',
            { class: 'deslizador__etiqueta' },
            el('span', {}, t(`${m}.palancas.regularizar.nombre`)),
            el('small', {}, t(`${m}.palancas.regularizar.ayuda`, { meses })),
          ),
          el(
            'div',
            {
              class: 'indicadores__periodos',
              role: 'group',
              'aria-label': t(`${m}.palancas.regularizar.nombre`),
            },
            ...[0, ...partes].map(opcion),
          ),
        ),
      ),
      efecto,
    ),
  );
}

export function vistaMigracion(opciones: OpcionesMigracion): VistaRefrescable {
  const { partida } = opciones;
  if (borrador.partida !== partida.id) borrador = { partida: partida.id, cambio: {} };
  let seMueve = false;
  const vista = crearVista('banco poblacion migracion', (elemento) => {
    // (Mientras se mueve una palanca no se vuelve a pintar.)
    if (seMueve) return;
    const estado = partida.paises[partida.jugador.paisId];
    if (!conDemografia(estado) || !estado.migracion) {
      elemento.replaceChildren(nota(t(`${m}.sinDatos`)));
      return;
    }
    const suyo = estado as Estado;
    const origen = deDonde(opciones);
    elemento.replaceChildren(
      lasCifras(suyo),
      laLey(
        opciones,
        suyo,
        (mueve) => (seMueve = mueve),
        () => vista.actualizar(),
      ),
      el(
        'div',
        { class: 'poblacion__cuerpo' },
        comoEntran(partida, suyo),
        ...(origen ? [origen] : []),
      ),
    );
  });
  return vista;
}
