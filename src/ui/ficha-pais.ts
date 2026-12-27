/**
 * Ficha de un país en el mapa (tareas f4-t1 y f8-t2): el recuadro que sigue al ratón y el
 * panel lateral que se abre al seleccionarlo, con pestañas (Resumen, Economía, Sociedad y
 * Fuentes; decisión del jugador) hechas con los componentes de la Fase 7. Muestra los datos de
 * /public/data/paises-2010.json y el régimen y los cargos de gobiernos-2010.json; los valores
 * estimados se marcan con un asterisco y cada dato dice de dónde sale.
 */
import { urlBandera } from '../av/banderas';
import { dolares, dolaresPorPersona, enteros, personas, porcentaje } from '../compartido/formato';
import {
  edadEn2010,
  jefeGobierno,
  type CargoOcupado,
  type ConjuntoGobiernos,
  type Persona,
} from '../datos/gobiernos';
import type { ConjuntoPaises, PaisDatos } from '../datos/paises';
import { t } from '../i18n';
import { valorPais, type CapaDatos, type DatosVivos } from '../map/capas';
import { el, type Hijo } from './dom';
import { icono } from '../av/iconos';
import { rasgosDe, svgRetrato, tono } from '../av/retratos';
import { barraDePartes } from './componentes/graficos';
import { conInformacion } from './componentes/info';
import { bloqueEconomia, type FuenteEconomia } from './economia-en-vivo';
import { bloquePresupuesto, type FuentePresupuesto } from './presupuesto-en-vivo';
import { crearPestanas } from './componentes/pestanas';
import { nombreCapa, textoValorCapa } from './leyenda';

type Formato = (valor: number) => string;

/** Datos breves del recuadro que sigue al ratón. */
const CAMPOS_RECUADRO: readonly [string, Formato][] = [
  ['poblacion', personas],
  ['pibPerCapita', dolaresPorPersona],
];

function bandera(pais: PaisDatos, clase: string): HTMLImageElement {
  return el('img', { class: clase, src: urlBandera(pais.id), alt: '', width: 36, height: 27 });
}

/** «Territorio dependiente de Reino Unido», «Estatus especial: …» o nada. */
export function estatusPais(pais: PaisDatos, conjunto: ConjuntoPaises): string | null {
  if (pais.tipo === 'dependiente' && pais.soberano) {
    const soberano = conjunto.paises[pais.soberano]?.nombre ?? pais.soberano;
    return t('juego.mapa.pais.dependiente', { soberano });
  }
  if (pais.tipo === 'especial' && pais.estatus) {
    return t('juego.mapa.pais.especial', { estatus: pais.estatus });
  }
  return null;
}

/** Valor ya formateado (o null si no lo tiene). */
export function valorCampo(pais: PaisDatos, campo: string, formato: Formato): string | null {
  const valor = pais.datos[campo];
  if (valor === null || valor === undefined) return null;
  return formato(valor);
}

function nombreCampo(campo: string, conjunto: ConjuntoPaises): string {
  const clave = `juego.mapa.pais.${campo}`;
  const texto = t(clave);
  return texto === clave ? (conjunto.campos[campo]?.nombre ?? campo) : texto;
}

/**
 * Contenido del recuadro que aparece al pasar el ratón. Con una capa de datos activa (Fase 6),
 * su dato va primero y destacado.
 */
export function contenidoRecuadro(
  pais: PaisDatos,
  conjunto: ConjuntoPaises,
  capa: CapaDatos | null = null,
  vivos?: DatosVivos,
): Hijo[] {
  const valorCapa = capa ? valorPais(capa, pais, vivos) : null;
  const datoCapa = capa && valorCapa !== null ? textoValorCapa(capa, valorCapa) : null;
  const lineaCapa = capa
    ? el(
        'span',
        { class: 'ficha__dato ficha__dato--capa' },
        `${nombreCapa(capa)}: ${datoCapa ?? t('juego.mapa.pais.sinDato')}`,
      )
    : null;
  const campos = CAMPOS_RECUADRO.filter(([campo]) => campo !== capa?.campo);
  const lineas = campos.map(([campo, formato]) => {
    const valor = valorCampo(pais, campo, formato);
    return valor
      ? el('span', { class: 'ficha__dato' }, `${nombreCampo(campo, conjunto)}: ${valor}`)
      : null;
  });
  const estatus = estatusPais(pais, conjunto);
  return [
    el(
      'div',
      { class: 'ficha__cabecera' },
      bandera(pais, 'ficha__bandera'),
      el('strong', {}, pais.nombre),
    ),
    estatus ? el('span', { class: 'ficha__estatus' }, estatus) : null,
    lineaCapa,
    el('span', { class: 'ficha__dato' }, `${t('juego.mapa.pais.capital')}: ${pais.capital}`),
    ...lineas,
  ];
}

/** Formato de cada dato de la ficha. */
const decimal1 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });
const FORMATOS: Record<string, Formato> = {
  poblacion: personas,
  pib: dolares,
  pibPerCapita: dolaresPorPersona,
  superficie: (v) => `${enteros(v)} km²`,
  densidad: (v) => t('juego.mapa.pais.unidades.densidad', { valor: decimal1.format(v) }),
  esperanzaVida: (v) => t('juego.mapa.pais.anos', { valor: Math.round(v) }),
  efectivosMilitares: (v) => personas(v),
  co2PerCapita: (v) => t('juego.mapa.pais.unidades.toneladas', { valor: decimal1.format(v) }),
};
const formatoDe = (campo: string): Formato => FORMATOS[campo] ?? porcentaje;

/** Datos de cada pestaña de la ficha, en este orden. */
const CAMPOS_RESUMEN = ['poblacion', 'pib', 'pibPerCapita'] as const;
const CAMPOS_ECONOMIA = [
  'pib',
  'pibPerCapita',
  'crecimientoPib',
  'paro',
  'inflacion',
  'deudaPib',
  'ingresosPublicosPib',
  'gastoPublicoPib',
  'saldoFiscalPib',
  'cuentaCorrientePib',
  'comercioPib',
] as const;
const CAMPOS_SOCIEDAD = [
  'poblacion',
  'superficie',
  'densidad',
  'esperanzaVida',
  'alfabetizacion',
  'accesoElectricidad',
  'usuariosInternet',
  'gastoSanidadPib',
  'gastoEducacionPib',
  'gastoDefensaPib',
  'efectivosMilitares',
  'co2PerCapita',
] as const;
const SECTORES: readonly [string, string][] = [
  ['agriculturaPib', 'agricultura'],
  ['industriaPib', 'industria'],
  ['serviciosPib', 'servicios'],
];
/** Fuentes del mix eléctrico, siempre en este orden y con el mismo color. */
const FUENTES_ELECTRICAS: readonly [string[], string][] = [
  [['elecCarbon'], 'carbon'],
  [['elecGas'], 'gas'],
  [['elecPetroleo'], 'petroleo'],
  [['elecNuclear'], 'nuclear'],
  [['elecHidraulica'], 'hidraulica'],
  [['elecEolica'], 'eolica'],
  [['elecSolar'], 'solar'],
  [['elecBiomasa', 'elecOtrasRenovables'], 'otras'],
];
const twh = (valor: number): string => `${decimal1.format(valor)} TWh`;

export interface OpcionesFicha {
  /** En una partida, los datos del resumen que ya no son los de 2010 (el PIB y el PIB por habitante). */
  deAhora?: Readonly<Record<string, number>>;
  /** Lo que piensa quien lo gobierna y el botón para reunirse (tarea f34-t3). */
  reunirse?: () => HTMLElement | null;
  gobiernos?: ConjuntoGobiernos | null;
  /** Color del país en el mapa: fondo de los retratos. */
  colorPais?: string;
  /** Pestaña que se abre (la última que miró el jugador). */
  pestana?: string;
  alCambiarPestana?: (id: string) => void;
  /** En una partida, su economía en vivo (tarea f15-t3): va arriba de la pestaña Economía. */
  economiaEnVivo?: FuenteEconomia;
  /** Y su presupuesto (tarea f17-t4), debajo de la economía. */
  presupuestoEnVivo?: FuentePresupuesto;
  /** Las organizaciones en las que está (Fase 61), al final del resumen. */
  organizaciones?: () => HTMLElement[];
  /** Y sus sectores más grandes (Fase 52), entre la economía y el presupuesto. */
  sectores?: () => HTMLElement[];
  /** Para compararlo con el propio (cómo se llama y qué hacer): tarea f26-t3. */
  comparar?: { con: string; alPulsar: () => void };
  /** Y lo que le pasa y decide (tarea f23-t4), en su pestaña. */
  historial?: () => HTMLElement;
}

/** Fila «nombre: valor» de un dato, con su explicación al pasar el ratón o con el foco. */
function filaDato(pais: PaisDatos, conjunto: ConjuntoPaises, campo: string): HTMLElement {
  const valor = valorCampo(pais, campo, formatoDe(campo));
  const nombre = el('dt', { tabindex: 0 }, nombreCampo(campo, conjunto));
  const definicion = conjunto.campos[campo];
  conInformacion(nombre, () => [
    el('strong', {}, definicion?.nombre ?? nombreCampo(campo, conjunto)),
    el('br'),
    definicion?.unidad ?? '',
  ]);
  return el(
    'div',
    { class: 'panel-pais__fila' },
    nombre,
    el('dd', {}, valor ?? t('juego.mapa.pais.sinDato')),
  );
}

function filaTexto(nombre: string, valor: string): HTMLElement {
  return el('div', { class: 'panel-pais__fila' }, el('dt', {}, nombre), el('dd', {}, valor));
}

/** Retrato ilustrado (busto) de quien ocupa un cargo (tareas f8-t3 y f8-t4). */
function retrato(
  cargo: CargoOcupado,
  persona: Persona | undefined,
  pais: PaisDatos,
  regimen: string | null,
  fondo: string,
): HTMLElement {
  const rasgos = rasgosDe({
    pais: pais.id,
    region: pais.region,
    regimen,
    sexo: persona?.sexo ?? null,
    edad: edadEn2010(persona),
    persona: cargo.persona,
  });
  const marco = el('span', {
    class: 'ficha-cargo__retrato',
    role: 'img',
    'aria-label': t('juego.mapa.pais.cargos.retrato', { nombre: persona?.nombre ?? '' }),
  });
  // El SVG lo dibuja el propio juego (sin textos de fuera).
  marco.innerHTML = svgRetrato(rasgos, tono(fondo, 0.7));
  return marco;
}

function tarjetaCargo(
  rol: string,
  cargo: CargoOcupado,
  gobiernos: ConjuntoGobiernos,
  pais: PaisDatos,
  regimen: string | null,
  fondo: string,
  nota?: string,
): HTMLElement {
  const persona = gobiernos.personas[cargo.persona];
  return el(
    'section',
    { class: 'ficha-cargo' },
    retrato(cargo, persona, pais, regimen, fondo),
    el(
      'div',
      { class: 'ficha-cargo__texto' },
      el('p', { class: 'ficha-cargo__rol' }, rol),
      el('strong', { class: 'ficha-cargo__nombre' }, persona?.nombre ?? cargo.persona),
      el(
        'span',
        { class: 'ficha-cargo__cargo' },
        t('juego.mapa.pais.cargos.desde', { cargo: cargo.cargo, anio: cargo.desde.slice(0, 4) }),
      ),
      nota ? el('span', { class: 'ficha-cargo__nota' }, nota) : null,
    ),
  );
}

/** Régimen y cargos de un país (o por qué no los tiene). */
function bloqueGobierno(
  pais: PaisDatos,
  conjunto: ConjuntoPaises,
  gobiernos: ConjuntoGobiernos | null | undefined,
  fondo: string,
): Hijo[] {
  if (!gobiernos) return [el('p', { class: 'panel-pais__pie' }, t('juego.mapa.pais.cargando'))];
  const gobierno = gobiernos.paises[pais.id];
  if (!gobierno?.estado) {
    return [el('p', { class: 'panel-pais__pie' }, t('juego.mapa.pais.cargos.sinEstado'))];
  }
  const soberano = pais.soberano ? conjunto.paises[pais.soberano]?.nombre : undefined;
  const regimen = gobierno.regimen
    ? el(
        'div',
        { class: 'panel-pais__fila' },
        el('dt', {}, t('juego.mapa.pais.regimen')),
        el(
          'dd',
          { class: 'ficha-regimen' },
          icono(`regimen-${gobierno.regimen}`),
          t(`juego.mapa.pais.regimenes.${gobierno.regimen}`),
        ),
      )
    : null;
  const ambos = gobierno.gobierno === 'estado';
  const jefeGob = jefeGobierno(gobierno);
  return [
    regimen ? el('dl', { class: 'panel-pais__datos' }, regimen) : null,
    el(
      'div',
      { class: 'ficha-cargos' },
      tarjetaCargo(
        t(ambos ? 'juego.mapa.pais.cargos.ambos' : 'juego.mapa.pais.cargos.estado'),
        gobierno.estado,
        gobiernos,
        // El jefe de Estado de un dependiente es el de su soberano: se le retrata como tal.
        pais.soberano ? (conjunto.paises[pais.soberano] ?? pais) : pais,
        pais.soberano ? (gobiernos.paises[pais.soberano]?.regimen ?? null) : gobierno.regimen,
        fondo,
        soberano ? t('juego.mapa.pais.cargos.comoTerritorio', { soberano }) : undefined,
      ),
      !ambos && jefeGob
        ? tarjetaCargo(
            t('juego.mapa.pais.cargos.gobierno'),
            jefeGob,
            gobiernos,
            pais,
            gobierno.regimen,
            fondo,
          )
        : null,
    ),
  ];
}

function pestanaResumen(
  pais: PaisDatos,
  conjunto: ConjuntoPaises,
  gobiernos: ConjuntoGobiernos | null | undefined,
  fondo: string,
  organizaciones: HTMLElement[] = [],
): Hijo[] {
  return [
    ...bloqueGobierno(pais, conjunto, gobiernos, fondo),
    el(
      'dl',
      { class: 'panel-pais__datos' },
      filaTexto(t('juego.mapa.pais.capital'), pais.capital),
      filaTexto(t('juego.mapa.pais.region'), pais.regionNombre),
      filaTexto(t('juego.mapa.pais.nivelRenta'), t('juego.mapa.pais.renta.' + pais.nivelRenta)),
      ...CAMPOS_RESUMEN.map((campo) => filaDato(pais, conjunto, campo)),
      ...organizaciones,
    ),
  ];
}

function pestanaEconomia(pais: PaisDatos, conjunto: ConjuntoPaises): Hijo[] {
  const sectores = SECTORES.map(([campo, nombre], color) => ({
    etiqueta: t(`juego.mapa.pais.sectores.${nombre}`),
    valor: pais.datos[campo] ?? 0,
    color,
  }));
  const mix = FUENTES_ELECTRICAS.map(([campos, nombre], color) => ({
    etiqueta: t(`juego.mapa.pais.mix.${nombre}`),
    valor: campos.reduce((suma, campo) => suma + (pais.datos[campo] ?? 0), 0),
    color,
  }));
  return [
    el(
      'dl',
      { class: 'panel-pais__datos' },
      ...CAMPOS_ECONOMIA.map((campo) => filaDato(pais, conjunto, campo)),
    ),
    sectores.some((p) => p.valor > 0)
      ? barraDePartes({
          titulo: t('juego.mapa.pais.sectores.titulo'),
          partes: sectores,
          formato: (v) => porcentaje(v),
        })
      : null,
    mix.some((p) => p.valor > 0)
      ? barraDePartes({ titulo: t('juego.mapa.pais.mix.titulo'), partes: mix, formato: twh })
      : null,
  ];
}

function pestanaSociedad(pais: PaisDatos, conjunto: ConjuntoPaises): Hijo[] {
  return [
    el(
      'dl',
      { class: 'panel-pais__datos' },
      ...CAMPOS_SOCIEDAD.map((campo) => filaDato(pais, conjunto, campo)),
    ),
  ];
}

/** Lleva a Economía › Indicadores, con este país al lado del propio (tarea f26-t3). */
function botonComparar({ con, alPulsar }: NonNullable<OpcionesFicha['comparar']>): HTMLElement {
  const boton = el(
    'button',
    { type: 'button', class: 'boton boton--pequeno panel-pais__comparar' },
    icono('potencial'),
    t('juego.indicadores.compararCon', { pais: con }),
  );
  boton.addEventListener('click', alPulsar);
  return boton;
}

/** Contenido del panel lateral del país seleccionado (tarea f8-t2): cabecera y pestañas. */
export function contenidoPanel(
  pais: PaisDatos,
  conjunto: ConjuntoPaises,
  alCerrar: () => void,
  opciones: OpcionesFicha = {},
): Hijo[] {
  const cerrar = el(
    'button',
    { class: 'panel-pais__cerrar', type: 'button', 'aria-label': t('juego.mapa.pais.cerrar') },
    '×',
  );
  cerrar.addEventListener('click', alCerrar);
  const pestanas = crearPestanas(
    [
      {
        id: 'resumen',
        titulo: t('juego.mapa.pais.pestanas.resumen'),
        contenido: () =>
          pestanaResumen(
            { ...pais, datos: { ...pais.datos, ...opciones.deAhora } },
            conjunto,
            opciones.gobiernos,
            opciones.colorPais ?? '#3a4a66',
            opciones.organizaciones?.(),
          ),
      },
      {
        id: 'economia',
        titulo: t('juego.mapa.pais.pestanas.economia'),
        contenido: () => [
          ...(opciones.economiaEnVivo
            ? [
                // En la ficha, estrecha, el gráfico se dibuja más estrecho para que se lea.
                opciones.comparar ? botonComparar(opciones.comparar) : null,
                bloqueEconomia(opciones.economiaEnVivo, { anchoGrafico: 340 }).elemento,
                ...(opciones.sectores?.() ?? []),
                ...(opciones.presupuestoEnVivo
                  ? [bloquePresupuesto(opciones.presupuestoEnVivo, { anchoGrafico: 340 }).elemento]
                  : []),
                el('h3', { class: 'panel-pais__apartado' }, t('juego.economia.datos2010')),
              ]
            : []),
          ...pestanaEconomia(pais, conjunto),
        ],
      },
      {
        id: 'sociedad',
        titulo: t('juego.mapa.pais.pestanas.sociedad'),
        contenido: () => pestanaSociedad(pais, conjunto),
      },
      ...(opciones.historial
        ? [
            {
              id: 'historial',
              titulo: t('juego.mapa.pais.pestanas.historial'),
              contenido: () => [opciones.historial!()],
            },
          ]
        : []),
    ],
    {
      etiqueta: t('juego.mapa.pais.pestanas.etiqueta', { pais: pais.nombre }),
      ...(opciones.pestana ? { inicial: opciones.pestana } : {}),
      ...(opciones.alCambiarPestana ? { alCambiar: opciones.alCambiarPestana } : {}),
    },
  );
  const estatus = estatusPais(pais, conjunto);
  return [
    el(
      'header',
      { class: 'panel-pais__cabecera' },
      bandera(pais, 'panel-pais__bandera'),
      el('h2', { class: 'panel-pais__nombre', id: 'panel-pais-titulo' }, pais.nombre),
      cerrar,
    ),
    estatus ? el('p', { class: 'panel-pais__estatus' }, estatus) : null,
    pais.jugable ? null : el('p', { class: 'panel-pais__estatus' }, t('juego.mapa.pais.noJugable')),
    opciones.reunirse?.() ?? null,
    pestanas.elemento,
  ];
}
