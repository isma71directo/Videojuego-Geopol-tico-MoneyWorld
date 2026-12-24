/**
 * Política › Población › Migración (tarea f35-t2): cuántas personas llegan y se van, cómo entran y de dónde
 * proceden, y la ley de migración con sus palancas: antes de presentarla se ve lo que cambiaría en dos
 * años y cómo se votaría. Debajo, los refugiados que se acogen y los acuerdos con otros países (f35-t4).
 */
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares, enteros, porcentaje, puntos } from '../compartido/formato';
import { t } from '../i18n';
import { acuerdosPosibles, type AcuerdoPosible } from '../sim/acuerdos-migratorios';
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
import { migracionEnTramite } from '../sim/medidas';
import {
  cambioValido,
  limitesDe,
  mundoMigratorio,
  puestosDeFuera,
  redondearCupo,
  type CambioMigracion,
  type Migracion,
} from '../sim/migracion';
import { impedimentoPeticion, preverPropuesta } from '../sim/negociacion';
import type { Partida } from '../sim/partida';
import { idDelLider, personajeDe } from '../sim/personajes';
import { costeDeAcoger } from '../sim/refugiados';
import configRefugiados from '../sim/config/refugiados.json';
import { botonReunirse } from './citar-vista';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import { cifra, nota, porCiento, titulo } from './gobierno-piezas';
import { conSigno } from './hechos-vista';
import { nombrePeticion } from './nombres-reunion';
import { banderaDe } from './tenedores-vista';
import {
  dinero,
  enDecimas,
  enPersonas,
  enPorciento,
  leyDePoblacion,
  masDinero,
  tablaPrevision,
  type FilaPrevista,
} from './ley-poblacion';
import { PALANCAS, valorDePalanca, type Palanca } from './nombres-migracion';
import { conDemografia, corto, type EstadoConDemografia } from './poblacion-vista';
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
    barras([
      fila('trabajo'),
      fila('familia'),
      fila('asilo'),
      fila('irregular'),
      ...(alAnio.retorno
        ? [
            {
              nombre: t(`${m}.entran.retorno`),
              valor: alAnio.retorno,
              texto: enteros(alAnio.retorno),
            },
          ]
        : []),
    ]),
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

function deDonde(
  { origenes, nombreDe = (x) => x }: OpcionesMigracion,
  { migracion }: Estado,
): HTMLElement | null {
  const suyos = (origenes ?? migracion.base.origenes ?? []).slice(0, 5);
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

/** Los refugiados que se acogen, de dónde vienen y lo que cuestan. */
function losRefugiados(
  { nombreDe = (x) => x }: OpcionesMigracion,
  estado: Estado,
): HTMLElement | null {
  const r = `${m}.refugiados`;
  const { refugiados = [] } = estado.migracion;
  if (refugiados.length === 0) return null;
  const porPais = new Map<string, number>();
  let trabajan = 0;
  for (const { de, personas, trabajan: parte } of refugiados) {
    porPais.set(de, (porPais.get(de) ?? 0) + personas);
    trabajan += personas * parte;
  }
  const total = refugiados.reduce((n, { personas }) => n + personas, 0);
  return el(
    'section',
    { class: 'banco__panel', 'aria-label': t(`${r}.titulo`) },
    titulo(`${t(`${r}.titulo`)}: ${t(`${r}.personas`, { n: enteros(total) })}`),
    barras(
      [...porPais]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([pais, n]) => ({ nombre: nombreDe(pais), valor: n, texto: enteros(n) })),
    ),
    nota(
      [
        t(`${r}.cuestan`, {
          coste: dolares(costeDeAcoger(estado)),
          meses: configRefugiados.acogida.meses,
        }),
        t(`${r}.trabajan`, { parte: porCiento(trabajan / Math.max(1, total)) }),
        t(`${r}.nota`),
      ].join(' '),
    ),
  );
}

/** Lo que se le puede pedir a un país, cómo está ya y el botón para reunirse con su líder. */
function acuerdoPosible(
  partida: Partida,
  { pais, frena, trabajadores }: AcuerdoPosible,
  nombreDe: (pais: string) => string,
): HTMLElement {
  const a = `${m}.acuerdos`;
  const con = idDelLider(pais);
  const lider = personajeDe(partida, con);
  const { acuerdos = [], firmas = [] } = partida.paises[partida.jugador.paisId]!.reuniones ?? {};
  const linea = (pide: 'frenarSalidas' | 'trabajadores', n: number): string[] => {
    if (n <= 0 || !lider) return [];
    const peticion = nombrePeticion(pide);
    const suyo = acuerdos.find((x) => x.con === con && x.pide === pide && x.hasta > partida.fecha);
    if (suyo) return [t(`${a}.vigente`, { peticion, fecha: formatearFechaLarga(suyo.hasta) })];
    const firma = firmas.find((x) => x.con === con && x.propuesta.pide === pide);
    if (firma) return [t(`${a}.firma`, { peticion, fecha: formatearFechaLarga(firma.dia) })];
    if (impedimentoPeticion(partida, lider, pide)) return [];
    const { probabilidad } = preverPropuesta(partida, lider, { pide, dinero: 0 });
    return [t(`${a}.${pide}`, { n: enteros(n), parte: porCiento(probabilidad) })];
  };
  return el(
    'li',
    { 'data-pais': pais },
    banderaDe(pais),
    el(
      'div',
      {},
      el('strong', {}, nombreDe(pais)),
      ...[...linea('frenarSalidas', frena), ...linea('trabajadores', trabajadores)].map((x) =>
        el('span', {}, x),
      ),
    ),
    botonReunirse(con),
  );
}

/** Los países con los que se puede acordar algo. */
function losAcuerdos({ partida, nombreDe = (x) => x }: OpcionesMigracion): HTMLElement | null {
  const posibles = acuerdosPosibles(partida).slice(0, 4);
  if (posibles.length === 0) return null;
  const a = `${m}.acuerdos`;
  return el(
    'section',
    { class: 'banco__panel migracion__acuerdos', 'aria-label': t(`${a}.titulo`) },
    titulo(t(`${a}.titulo`)),
    el('ul', {}, ...posibles.map((x) => acuerdoPosible(partida, x, nombreDe))),
    nota(t(`${a}.nota`)),
  );
}

const FILAS: readonly FilaPrevista<PrevisionMigracion>[] = [
  ['llegadas', (p) => p.llegadas, corto, enPersonas, 0],
  ['activos', (p) => p.activos, corto, enPorciento, 1],
  ['paro', (p) => 100 * p.mes.paro, porcentaje, enDecimas, -1],
  ['pib', (p) => p.mes.pib, dolares, enPorciento, 1],
  ['ingresos', (p) => p.ingresos, dinero, masDinero, 1],
  ['gasto', (p) => p.gasto, dinero, masDinero, -1],
  ['saldo', (p) => p.mes.saldo, dinero, masDinero, 1],
  ['sanidad', (p) => p.sanidad, puntos, enDecimas, 1],
  ['irregulares', (p) => p.irregulares, corto, enPersonas, -1],
  [
    'convivencia',
    (p) => p.convivencia,
    (n) => String(Math.round(n)),
    (n) => conSigno(Math.round(n)),
    1,
  ],
  ['popularidad', (p) => p.popularidad, conSigno, enDecimas, 1],
];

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
  const { migracion, camara, economia, demografia, gabinete } = estado;
  const { politica, irregulares, alAnio } = migracion;
  const limites = limitesDe(estado);
  const renta = pibNominal(economia) / Math.max(1, habitantes(demografia));
  const { integracion, expulsion } = config.costes;
  const sin = preverMigracion(partida, pais, null)!;
  const ayudas = (cambio: CambioMigracion): Record<Palanca, string> => ({
    entradas: t(`${m}.palancas.entradas.ayuda`, {
      ahora: enteros(alAnio.trabajo + alAnio.familia),
    }),
    trabajo: t(`${m}.palancas.trabajo.ayuda`),
    asilo: t(`${m}.palancas.asilo.ayuda`),
    integracion: t(`${m}.palancas.integracion.ayuda`, {
      dinero: dolares(integracion * renta * (cambio.integracion ?? politica.integracion)),
    }),
    expulsiones: t(`${m}.palancas.expulsiones.ayuda`, { dinero: dolares(expulsion * renta) }),
  });
  return leyDePoblacion<CambioMigracion, Palanca>({
    via: 'migracion',
    partida,
    camara,
    decidir,
    borrador,
    enTramite: migracionEnTramite(gabinete),
    espera: migracionDesde(estado, partida.fecha),
    dias: configLeyes.vias.migracion.dias,
    palancas: (cambio) =>
      PALANCAS.map((id) => ({
        id,
        nombre: t(`${m}.palancas.${id}.nombre`),
        ayuda: ayudas(cambio)[id],
        limites: limites[id],
        paso: pasoDe(id, Math.max(limites[id][1], politica[id])),
        ahora: politica[id],
        formato: (n) => valorDePalanca(id, n),
      })),
    otras: (cambio, parada) => regularizar(cambio, irregulares, parada, repintar),
    valido: (cambio) => cambioValido(estado, cambio),
    votos: (cambio) => preverVotoMigracion(estado, cambio),
    efecto: (cambio) => [
      titulo(t('juego.leyPoblacion.dosAnios')),
      tablaPrevision(
        `${m}.prevision`,
        FILAS,
        sin,
        cambio && preverMigracion(partida, pais, cambio),
      ),
      nota(t('juego.leyPoblacion.alAnio')),
    ],
    presentar: (cambio) => ({ tipo: 'migracion', cambio }),
    alMover,
    repintar,
  });
}

/** A cuántas de las personas sin permiso de residencia se les da. */
function regularizar(
  cambio: CambioMigracion,
  irregulares: number,
  parada: boolean,
  repintar: () => void,
): HTMLElement {
  const { partes, meses } = config.regularizacion;
  const nombre = t(`${m}.palancas.regularizar.nombre`);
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
  return el(
    'div',
    { class: 'migracion__regularizar' },
    el(
      'div',
      { class: 'deslizador__etiqueta' },
      el('span', {}, nombre),
      el('small', {}, t(`${m}.palancas.regularizar.ayuda`, { meses })),
    ),
    el(
      'div',
      { class: 'indicadores__periodos', role: 'group', 'aria-label': nombre },
      ...[0, ...partes].map(opcion),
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
    const refugiados = losRefugiados(opciones, suyo);
    const acuerdos = losAcuerdos(opciones);
    const origen = deDonde(opciones, suyo);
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
        ...(refugiados ? [refugiados] : []),
      ),
      ...(acuerdos ? [acuerdos] : []),
    );
  });
  return vista;
}
