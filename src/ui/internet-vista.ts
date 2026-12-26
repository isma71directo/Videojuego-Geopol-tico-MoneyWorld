/**
 * Política › Infraestructuras › Internet (Fase 48), y lo mismo en el Ministerio de Telecomunicaciones: la red de
 * cada región y lo que pone el Estado, de quién es y qué se pide a las empresas, el control de internet y la
 * ciberseguridad, y los centros de datos.
 */
import { icono, type NombreIcono } from '../av/iconos';
import { formatearFecha } from '../compartido/fechas';
import { dolares, enteros } from '../compartido/formato';
import { t } from '../i18n';
import config from '../sim/config/telecom.json';
import {
  cambioDeTelecom,
  condicionesDeDespliegue,
  condicionesDeTelecom,
  esperaDelDueno,
  impideDespliegue,
  ingresoDeSubasta,
  loQuePierde,
  METAS_DESPLIEGUE,
  DESPLIEGUES_A_LA_VEZ,
  preverTelecom,
  type AccionTelecom,
  type CambioTelecom,
  type PrevisionTelecom,
} from '../sim/decidir-telecom';
import type { EstadoPais, Partida } from '../sim/partida';
import { probabilidadAlMes, type Acontecimiento } from '../sim/acontecimientos';
import {
  amenazaDe,
  atraeCentros,
  conexionPorRegiones,
  conTelecom,
  DUENOS_RED,
  luzDeLosCentros,
  media,
  MODOS_SUBASTA,
  NIVELES_CONTROL,
  partesDe,
  porQueVienenCentros,
  redQueEspera,
  type ConexionRegion,
  type ConTelecom,
  type ModoSubasta,
  type NivelTelecom,
  type RedInternet,
} from '../sim/telecom';
import type { Efecto } from '../av/sonido';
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
import { mapaDeRegiones } from './mapa-regiones';
import { teravatios } from './nombres-infraestructuras';
import { nombreMinisterio } from './nombres-gobierno';
import { eleccion, meses, nombreZona, redondo } from './obras-piezas';
import type { OpcionesPanorama } from './panorama-infra';
import { tablaDeAnios, type FilaDeAnios } from './prevision-anios';
import { elementoDeMinisterio } from './secciones';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/internet.css';

const v = 'juego.internet';
const ANIOS = [2, 5, 10] as const;
type EstadoT = EstadoPais & ConTelecom;

const PARTES = {
  cobertura: 'antena',
  empresas: 'fibra',
  control: 'escudo-digital',
  centros: 'servidores',
} as const satisfies Record<string, NombreIcono>;
export type ParteInternet = keyof typeof PARTES;

const QUE_VER = ['nota', 'fibra', 'movil'] as const;
/** Lo que se mira y lo que se está probando antes de aplicarlo. */
interface Mirada {
  partida: string;
  parte: ParteInternet;
  ver: (typeof QUE_VER)[number];
  region?: string;
  que: RedInternet;
  meta: number;
  modo: ModoSubasta;
  prueba: CambioTelecom;
}
const nueva = (partida: string, parte: ParteInternet = 'cobertura'): Mirada => ({
  partida,
  parte,
  ver: 'nota',
  que: 'fibra',
  meta: METAS_DESPLIEGUE[1]!,
  modo: 'medias',
  prueba: {},
});
let mirada = nueva('');

/** Al llegar desde otra pantalla o desde un aviso: la parte que se enseña, y de qué región. */
export function mirarInternet(partida: Partida, parte: ParteInternet, region?: string): void {
  mirada = { ...nueva(partida.id, parte), ...(region === undefined ? {} : { region }) };
}

/** La parte donde se decide lo que cuenta un aviso, si todavía se puede. */
export function loQueEsperaInternet(
  partida: Partida,
  { tipo, pais, telecom }: Pick<Acontecimiento, 'tipo' | 'pais' | 'telecom'>,
): ParteInternet | null {
  const suyo = partida.paises[partida.jugador.paisId]?.telecom;
  if (!suyo || pais !== partida.jugador.paisId) return null;
  if (tipo === 'ciberataque' && telecom?.rescate && suyo.ataque) return 'control';
  return tipo === 'redMovilLista' && redQueEspera(suyo, partida.fecha) ? 'empresas' : null;
}

export interface OpcionesInternet extends OpcionesPanorama {
  /** En el ministerio no hace falta el camino al ministerio. */
  enElMinisterio?: boolean;
}
interface Contexto {
  opciones: OpcionesInternet;
  estado: EstadoT;
  repintar: () => void;
  /** Manda una decisión, suena y repinta. */
  mandar: (accion: AccionTelecom, sonido?: Efecto) => void;
}

export function vistaInternet(opciones: OpcionesInternet): VistaRefrescable {
  const { partida } = opciones;
  if (mirada.partida !== partida.id) mirada = nueva(partida.id);
  const vista = crearVista('banco poblacion infra energia internet', (elemento) => {
    const estado = partida.paises[partida.jugador.paisId];
    if (!conTelecom(estado)) {
      elemento.replaceChildren(nota(t(`${v}.sinDatos`)));
      return;
    }
    const repintar = (): void => vista.actualizar();
    const contexto: Contexto = {
      opciones,
      estado,
      repintar,
      mandar: (accion, sonido = 'presupuestoAprobado') => {
        sonar(sonido);
        opciones.decidir({ tipo: 'telecom', accion });
        repintar();
      },
    };
    const irA = (parte: ParteInternet): void => {
      sonar('pestana');
      mirada = { ...mirada, parte, prueba: {} };
      repintar();
    };
    elemento.replaceChildren(
      lasCifras(estado, partida),
      ...lasUrgencias(contexto, irA),
      botonesDePartes(
        PARTES,
        mirada.parte,
        { etiqueta: t(`${v}.partes.titulo`), de: (x) => t(`${v}.partes.${x}`) },
        irA,
      ),
      ...enCadaParte[mirada.parte](contexto),
      ...(opciones.enElMinisterio
        ? []
        : [
            el(
              'div',
              { class: 'gob__acciones' },
              el(
                'button',
                {
                  type: 'button',
                  class: 'boton',
                  'data-ir': `${elementoDeMinisterio('telecomunicaciones')}/infraestructuras`,
                },
                t('juego.obras.panorama.alMinisterio', {
                  ministerio: nombreMinisterio('telecomunicaciones'),
                }),
              ),
            ),
          ]),
    );
  });
  return vista;
}

// ── Lo principal ──

const de100 = (n: number): string => t(`${v}.de100`, { n: String(Math.round(n)) });
const alAnio = (n: number): string => t(`${v}.alAnio`, { n: dolares(n) });
const enPuntos = (n: number): string => conSigno(redondo(n));

function lasCifras(estado: EstadoT, partida: Partida): HTMLElement {
  const { telecom: tel } = estado;
  const notas = Object.values(partida.paises).flatMap((e) => (e.telecom ? [e.telecom.nota] : []));
  const puesto = 1 + notas.filter((n) => n > tel.nota).length;
  const cambioPrecio = tel.precio / tel.base.precio - 1;
  const produccion = redondo(100 * (tel.puesto[0] + tel.puesto[1])) || 0;
  const gasto = tel.gasto ?? 0;
  return el(
    'ul',
    { class: 'gob__cifras poblacion__cifras' },
    cifra(t(`${v}.conexion`), de100(tel.nota)),
    cifra(t(`${v}.puesto`), t(`${v}.puestoDe`, { n: String(puesto), total: String(notas.length) })),
    cifra(t(`${v}.ventaja`), enPuntos(tel.ventaja), tonoDe(redondo(tel.ventaja))),
    cifra(t(`${v}.usan`), porCiento(tel.usan)),
    cifra(
      t(`${v}.precio`),
      Math.abs(cambioPrecio) < 0.005
        ? t(`${v}.igual`)
        : t(`${v}.desde2010`, { n: cambioPorCiento(cambioPrecio) }),
      Math.abs(cambioPrecio) < 0.005 ? undefined : tonoDe(-cambioPrecio),
    ),
    cifra(t(`${v}.enLaProduccion`), `${conSigno(produccion)} %`, tonoDe(produccion)),
    ...(gasto
      ? [
          cifra(
            t(`${v}.${gasto > 0 ? 'gasto' : 'ingreso'}`),
            alAnio(Math.abs(gasto)),
            tonoDe(-gasto),
          ),
        ]
      : []),
  );
}

/** Lo que espera una decisión: un ciberataque sin resolver y la red móvil nueva. */
function lasUrgencias(
  { estado, opciones: { partida } }: Contexto,
  irA: (parte: ParteInternet) => void,
): HTMLElement[] {
  const { ataque } = estado.telecom;
  const red = redQueEspera(estado.telecom, partida.fecha);
  const una = (dibujo: NombreIcono, texto: string, parte: ParteInternet, tono: string) =>
    el(
      'p',
      { class: 'internet__urgente', role: 'status', 'data-tono': tono },
      icono(dibujo),
      el('span', {}, texto),
      ...(mirada.parte === parte
        ? []
        : [
            boton(t(`${v}.espera.decidir`), () => irA(parte), {
              class: 'boton',
              'data-foco': `internet-${parte}`,
            }),
          ]),
    );
  return [
    ...(ataque
      ? [
          una(
            'escudo-digital',
            t(`${v}.ataque.quedan`, { fecha: formatearFecha(ataque.hasta) }),
            'control',
            'mal',
          ),
        ]
      : []),
    ...(red
      ? [una('antena', t(`${v}.espera.aviso`, { n: String(red) }), 'empresas', 'espera')]
      : []),
  ];
}

const enCadaParte: Record<ParteInternet, (contexto: Contexto) => HTMLElement[]> = {
  cobertura: laCobertura,
  empresas: lasEmpresas,
  control: elControl,
  centros: losCentros,
};

// ── La cobertura por regiones ──

const nombreRed = (que: RedInternet, gen: number): string =>
  t(`${v}.red.${que}`, { n: String(gen) });

function laCobertura(contexto: Contexto): HTMLElement[] {
  const { opciones, estado, repintar } = contexto;
  const { lugares: suministro, verEnElMapa } = opciones;
  const { telecom: tel } = estado;
  const filas = conexionPorRegiones(estado);
  const partes = partesDe(estado);
  const elegir = (region: string): void => {
    if (mirada.region === region) delete mirada.region;
    else mirada.region = region;
    repintar();
  };
  const { lugares } = suministro;
  if (!lugares) void suministro.pedir().then(repintar, () => undefined);
  const enPorCiento = mirada.ver !== 'nota';
  const mapa =
    lugares &&
    filas.length > 1 &&
    mapaDeRegiones({
      lugares,
      que: 'internet',
      valores: Object.fromEntries(
        filas.map((z) => [z.region, enPorCiento ? 100 * z[mirada.ver] : z.nota]),
      ),
      texto: (n) => (enPorCiento ? porCiento(n / 100) : de100(n)),
      elegida: mirada.region,
      alElegir: elegir,
      antenas: (tel.despliegues ?? []).map((d) => d.region),
    });
  const [unica] = filas;
  return [
    ...(tel.despliegues ? [lasQueEstanEnMarcha(contexto)] : []),
    el(
      'section',
      { class: 'banco__panel', 'aria-label': t(`${v}.cobertura.titulo`) },
      titulo(t(`${v}.cobertura.titulo`)),
      ...(filas.length === 1 && unica
        ? [elDespliegue(contexto, unica)]
        : [
            eleccion(
              t(`${v}.cobertura.ver.titulo`),
              QUE_VER,
              mirada.ver,
              (x) => (x === 'movil' ? nombreRed('movil', tel.gen) : t(`${v}.cobertura.ver.${x}`)),
              (x) => {
                mirada.ver = x;
                repintar();
              },
            ),
            ...(mapa ? [mapa.elemento] : []),
            ...(verEnElMapa
              ? [
                  el(
                    'div',
                    { class: 'gob__acciones' },
                    boton(t(`${v}.cobertura.enElMapa`), verEnElMapa, {
                      'data-foco': 'internet-mapa',
                    }),
                  ),
                ]
              : []),
            tablaDeRegiones(contexto, filas, elegir),
          ]),
      nota(
        `${t(`${v}.cobertura.media`)}: ${t(`${v}.cobertura.fibra`).toLowerCase()}, ${porCiento(media(partes, tel.fibra))}; ${t(
          `${v}.cobertura.movil`,
          { n: String(tel.gen) },
        )
          .toLowerCase()
          .replace(/(\d)g/, '$1G')}, ${porCiento(media(partes, tel.movil))}.`,
      ),
      nota(t(`${v}.comoFunciona`)),
    ),
  ];
}

function tablaDeRegiones(
  contexto: Contexto,
  filas: readonly ConexionRegion[],
  elegir: (region: string) => void,
): HTMLElement {
  const {
    estado: { telecom: tel },
    opciones: { partida },
  } = contexto;
  const barra = (n: number): HTMLElement => {
    const linea = el('span', { class: 'internet__barra' }, el('i', {}), el('b', {}, porCiento(n)));
    linea.style.setProperty('--parte', String(n));
    return linea;
  };
  return el(
    'div',
    { class: 'regiones__tabla' },
    el(
      'table',
      { class: 'banco__tabla infra__tabla' },
      el(
        'thead',
        {},
        el(
          'tr',
          {},
          ...[
            t(`${v}.cobertura.region`),
            t(`${v}.cobertura.nota`),
            t(`${v}.cobertura.fibra`),
            t(`${v}.cobertura.movil`, { n: String(tel.gen) }),
            t(`${v}.cobertura.obras`),
          ].map((texto) => el('th', { scope: 'col' }, texto)),
        ),
      ),
      el(
        'tbody',
        {},
        ...[...filas]
          .sort((a, b) => a.nota - b.nota)
          .flatMap((z) => {
            const elegida = mirada.region === z.region;
            const enObras = tel.despliegues?.some((d) => d.region === z.region);
            const abrir = (): void => {
              sonar('boton');
              elegir(z.region);
            };
            return [
              el(
                'tr',
                { 'data-region': z.region, ...(elegida ? { 'data-elegida': '' } : {}) },
                el(
                  'th',
                  { scope: 'row' },
                  boton(nombreZona(z.region, partida), abrir, {
                    class: 'regiones__nombre',
                    'aria-expanded': String(elegida),
                    'data-foco': `internet-${z.region}`,
                  }),
                ),
                el('td', {}, String(Math.round(z.nota))),
                el('td', {}, barra(z.fibra)),
                el('td', {}, barra(z.movil)),
                el(
                  'td',
                  {},
                  ...(enObras
                    ? [
                        el(
                          'span',
                          { class: 'infra__obra' },
                          icono('antena'),
                          t(`${v}.cobertura.enObras`),
                        ),
                      ]
                    : []),
                  boton(t(`${v}.cobertura.${elegida ? 'cerrar' : 'elegir'}`), abrir, {
                    class: 'boton infra__reparar',
                    'data-foco': `despliega-${z.region}`,
                  }),
                ),
              ),
              ...(elegida
                ? [
                    el(
                      'tr',
                      { class: 'infra__detalle' },
                      el('td', { colspan: '5' }, elDespliegue(contexto, z)),
                    ),
                  ]
                : []),
            ];
          }),
      ),
    ),
  );
}

/** Lo que se puede pedir para una región: qué red, hasta dónde, lo que cuesta y lo que se nota. */
function elDespliegue(
  { estado, opciones: { partida }, repintar, mandar }: Contexto,
  z: ConexionRegion,
): HTMLElement {
  const { que, meta } = mirada;
  const { telecom: tel } = estado;
  const c = condicionesDeDespliegue(estado, z.region, que, meta, partida.fecha);
  const impide = impideDespliegue(estado, z.region, que, meta);
  const tituloSuyo = z.region
    ? t(`${v}.despliega.titulo`, { region: nombreZona(z.region, partida) })
    : t(`${v}.despliega.tituloPais`);
  const [antes, tras] = c.conexion.map(Math.round) as [number, number];
  return el(
    'section',
    { class: 'obras__pedido', 'aria-label': tituloSuyo },
    el('h4', {}, tituloSuyo),
    eleccion(
      t(`${v}.despliega.que`),
      ['fibra', 'movil'] as const,
      que,
      (x) => nombreRed(x, tel.gen),
      (x) => {
        mirada.que = x;
        repintar();
      },
    ),
    eleccion(
      t(`${v}.despliega.hasta`),
      METAS_DESPLIEGUE.map(String),
      String(meta),
      (x) => porCiento(Number(x)),
      (x) => {
        mirada.meta = Number(x);
        repintar();
      },
    ),
    el(
      'ul',
      { class: 'gob__cifras', 'aria-live': 'polite' },
      cifra(t(`${v}.despliega.hoy`), porCiento(z[que])),
      cifra(t(`${v}.despliega.solas`), porCiento(c.solas), c.solas >= meta ? 'bien' : undefined),
      ...(impide === 'yaEsta'
        ? []
        : [
            cifra(t(`${v}.despliega.llega.${que}`), enteros(c.llega)),
            cifra(
              t(`${v}.despliega.conexion`),
              antes === tras ? String(tras) : `${antes} → ${tras}`,
              tonoDe(tras - antes),
            ),
            cifra(t(`${v}.despliega.coste`), dolares(c.coste), 'mal'),
            cifra(t(`${v}.despliega.dura`), meses(c.meses)),
            cifra(t(`${v}.despliega.popularidad`), conSigno(c.popularidad), tonoDe(c.popularidad)),
          ]),
    ),
    impide
      ? nota(t(`${v}.despliega.impide.${impide}`, { n: String(DESPLIEGUES_A_LA_VEZ) }))
      : el(
          'div',
          { class: 'gob__acciones' },
          boton(
            t(`${v}.despliega.empezar`),
            () => mandar({ despliega: { region: z.region, que, meta } }, 'coberturaEnElMapa'),
            { class: 'boton boton--principal', 'data-foco': 'despliega-empezar' },
          ),
        ),
    nota(t(`${v}.despliega.nota`)),
  );
}

function lasQueEstanEnMarcha({ estado, opciones: { partida }, mandar }: Contexto): HTMLElement {
  return el(
    'section',
    { class: 'banco__panel', 'aria-label': t(`${v}.enMarcha.titulo`) },
    titulo(t(`${v}.enMarcha.titulo`), estado.telecom.despliegues?.length),
    el(
      'ul',
      { class: 'internet__marcha' },
      ...(estado.telecom.despliegues ?? []).map((d) => {
        const barra = el('span', { class: 'regiones__avance' }, el('i', {}));
        barra.style.setProperty('--parte', String(1 - d.quedan / d.meses));
        return el(
          'li',
          { 'data-despliegue': d.id },
          icono(d.que === 'fibra' ? 'fibra' : 'antena'),
          el(
            'div',
            {},
            el(
              'strong',
              {},
              t(`${v}.enMarcha.uno.${d.que}`, {
                region: nombreZona(d.region, partida),
                n: String(Math.round(100 * d.meta)),
              }),
            ),
            barra,
            el(
              'span',
              {},
              d.quedan === 1
                ? t(`${v}.enMarcha.falta`)
                : t(`${v}.enMarcha.faltan`, { n: String(d.quedan) }),
              ' · ',
              t(`${v}.despliega.alMes`, { n: dolares(d.coste / d.meses) }),
            ),
          ),
          boton(t(`${v}.enMarcha.cancelar`), () => mandar({ cancela: d.id }, 'accionRetirada'), {
            'data-foco': `cancela-${d.id}`,
          }),
        );
      }),
    ),
  );
}

// ── Probar un cambio y aplicarlo ──

type Previsto = PrevisionTelecom & { deNueva?: number };
const signoDolares = (n: number): string => (n > 0 ? `+${dolares(n)}` : dolares(n));
const FILAS: Record<string, FilaDeAnios<Previsto>> = {
  nota: ['nota', (p) => p.nota, (n) => String(Math.round(n)), 1, 0.5],
  fibra: ['fibra', (p) => 100 * p.fibra, (n) => `${Math.round(n)} %`, 1, 0.5],
  movil: ['movil', (p) => 100 * p.movil, (n) => `${Math.round(n)} %`, 1, 0.5],
  movilNueva: ['movilNueva', (p) => 100 * (p.deNueva ?? 0), (n) => `${Math.round(n)} %`, 1, 0.5],
  usan: ['usan', (p) => 100 * p.usan, (n) => `${Math.round(n)} %`, 1, 0.5],
  precio: ['precio', (p) => 100 * p.precio, (n) => `${conSigno(Math.round(n))} %`, -1, 0.5],
  invierten: ['invierten', (p) => p.invierten, dolares, 1, 1e6],
  gasto: ['gasto', (p) => p.gasto, (n) => (n ? signoDolares(n) : '—'), -1, 1e6],
};
/** Cómo está hoy, con la forma de lo previsto. */
function hoyEs(estado: EstadoT): Previsto {
  const { telecom: tel } = estado;
  const partes = partesDe(estado);
  return {
    nota: tel.nota,
    fibra: media(partes, tel.fibra),
    movil: media(partes, tel.movil),
    usan: tel.usan,
    precio: 0,
    invierten: tel.invierten,
    gasto: tel.gasto ?? 0,
    protege: tel.protege,
    amenaza: tel.amenaza,
  };
}
const probar = ({ repintar }: Contexto, cambio: CambioTelecom): void => {
  mirada.prueba = { ...mirada.prueba, ...cambio };
  repintar();
};
/** Lo que se nota de un cambio, con sus botones; nada si no cambia nada. */
function paraAplicar(
  contexto: Contexto,
  cambio: CambioTelecom | null,
  mas: HTMLElement[] = [],
): HTMLElement[] {
  if (!cambio) return [];
  const { estado, opciones, repintar, mandar } = contexto;
  const c = condicionesDeTelecom(estado, cambio, opciones.partida.fecha);
  return [
    el(
      'ul',
      { class: 'gob__cifras', 'aria-live': 'polite' },
      ...(c.coste
        ? [
            cifra(
              t(`${v}.${c.coste > 0 ? 'cuestaAhora' : 'ingresaAhora'}`),
              dolares(Math.abs(c.coste)),
              tonoDe(-c.coste),
            ),
          ]
        : []),
      ...(c.alAnio
        ? [cifra(t(`${v}.cambiaGasto`), signoDolares(c.alAnio), tonoDe(-c.alAnio))]
        : []),
      ...mas,
      ...(c.confianza
        ? [cifra(t(`${v}.confianza`), conSigno(c.confianza), tonoDe(c.confianza))]
        : []),
      cifra(t(`${v}.popularidad`), conSigno(c.popularidad), tonoDe(c.popularidad)),
    ),
    el(
      'div',
      { class: 'gob__acciones' },
      boton(
        t(`${v}.aplicar`),
        () => {
          const { prueba } = mirada;
          mirada.prueba = {};
          mandar(
            { cambio: prueba },
            cambio.control && NIVELES_CONTROL.indexOf(cambio.control) > 1
              ? 'accionRetirada'
              : 'presupuestoAprobado',
          );
        },
        { class: 'boton boton--principal', 'data-foco': 'internet-aplicar' },
      ),
      boton(
        t('juego.leyPoblacion.deshacer'),
        () => {
          mirada.prueba = {};
          sonar('pestana');
          repintar();
        },
        { 'data-foco': 'internet-deshacer' },
      ),
    ),
  ];
}
/** Los niveles de algo (0, 1, 2…), con su nombre. */
const niveles = (cuantos: number): string[] => Array.from({ length: cuantos }, (_, k) => String(k));

// ── La red y las empresas ──

function lasEmpresas(contexto: Contexto): HTMLElement[] {
  const { estado, opciones } = contexto;
  const { fecha } = opciones.partida;
  const { telecom: tel } = estado;
  const { prueba } = mirada;
  const espera = esperaDelDueno(tel, fecha);
  const dueno = prueba.dueno ?? tel.dueno;
  const cambio = cambioDeTelecom(estado, prueba, fecha);
  const iguales = preverTelecom(estado, null, ANIOS, fecha);
  const previstos = cambio ? preverTelecom(estado, cambio, ANIOS, fecha) : iguales;
  const ultimo = ANIOS.length - 1;
  const produce =
    config.efectos.produccion * 100 * (previstos[ultimo]!.nota - iguales[ultimo]!.nota);
  return [
    ...laRedNueva(contexto, iguales),
    el(
      'section',
      { class: 'banco__panel', 'aria-label': t(`${v}.politica`) },
      titulo(t(`${v}.politica`)),
      eleccion(
        t(`${v}.dueno.titulo`),
        espera > 0 ? [tel.dueno] : DUENOS_RED,
        dueno,
        (x) => t(`${v}.dueno.${x}.nombre`),
        (x) => probar(contexto, { dueno: x }),
      ),
      nota(t(`${v}.dueno.${dueno}.texto`)),
      ...(espera > 0 ? [nota(t(`${v}.dueno.espera`, { n: String(espera) }))] : []),
      ...(dueno === 'publica'
        ? []
        : [
            eleccion(
              t(`${v}.ayuda.titulo`),
              niveles(config.ayudas.paga.length),
              String(prueba.ayuda ?? tel.ayuda ?? 0),
              (x) => t(`${v}.ayuda.${x}`),
              (x) => probar(contexto, { ayuda: Number(x) as NivelTelecom }),
            ),
            eleccion(
              t(`${v}.obliga.titulo`),
              niveles(config.obliga.precio.length),
              String(prueba.obliga ?? tel.obliga ?? 0),
              (x) => t(`${v}.obliga.${x}`),
              (x) => probar(contexto, { obliga: Number(x) as NivelTelecom }),
            ),
          ]),
      tablaDeAnios<Previsto>({
        v: `${v}.prevision`,
        anios: ANIOS,
        filas: ['nota', 'fibra', 'movil', 'usan', 'precio', 'invierten', 'gasto'].map(
          (k) => FILAS[k]!,
        ),
        hoy: hoyEs(estado),
        previstos,
        iguales: cambio ? iguales : null,
      }),
      ...paraAplicar(
        contexto,
        cambio,
        Math.abs(produce) >= 0.05
          ? [
              cifra(
                t(`${v}.efecto`, { n: String(ANIOS[ultimo]) }),
                `${conSigno(Math.round(10 * produce) / 10)} %`,
                tonoDe(produce),
              ),
            ]
          : [],
      ),
    ),
  ];
}

/** Repartir las frecuencias de la red que ya se puede instalar. */
function laRedNueva(contexto: Contexto, iguales: PrevisionTelecom[]): HTMLElement[] {
  const { estado, opciones, repintar, mandar } = contexto;
  const { fecha } = opciones.partida;
  const { telecom: tel } = estado;
  const red = redQueEspera(tel, fecha);
  if (!red) return [];
  const publica = tel.dueno === 'publica';
  const modo = publica ? 'medias' : mirada.modo;
  const S = config.subasta[modo];
  const n = String(red);
  const previstos = preverTelecom(estado, { subasta: modo }, ANIOS, fecha);
  return [
    el(
      'section',
      { class: 'banco__panel internet__nueva', 'aria-label': t(`${v}.espera.titulo`, { n }) },
      titulo(t(`${v}.espera.titulo`, { n })),
      nota(t(`${v}.espera.${publica ? 'textoPublica' : 'texto'}`)),
      ...(publica
        ? []
        : [
            eleccion(
              t(`${v}.subasta.titulo`),
              MODOS_SUBASTA,
              modo,
              (x) => t(`${v}.subasta.${x}.nombre`),
              (x) => {
                mirada.modo = x;
                repintar();
              },
            ),
            nota(t(`${v}.subasta.${modo}.texto`)),
            el(
              'ul',
              { class: 'gob__cifras', 'aria-live': 'polite' },
              cifra(t(`${v}.espera.ingreso`), dolares(ingresoDeSubasta(estado, modo)), 'bien'),
              cifra(
                t(`${v}.espera.ritmo`),
                S.ritmo === 1 ? t(`${v}.espera.normal`) : cambioPorCiento(S.ritmo - 1),
                tonoDe(S.ritmo - 1),
              ),
              cifra(
                t(`${v}.espera.precio`),
                S.precio === 1 ? t(`${v}.espera.normal`) : cambioPorCiento(S.precio - 1),
                tonoDe(1 - S.precio),
              ),
              cifra(
                t(`${v}.espera.minimo`),
                S.minimo
                  ? t(`${v}.espera.minimoDe`, { n: porCiento(S.minimo) })
                  : t(`${v}.espera.sinMinimo`),
                S.minimo ? 'bien' : undefined,
              ),
            ),
          ]),
      tablaDeAnios<Previsto>({
        v: `${v}.prevision`,
        anios: ANIOS,
        filas: ['nota', 'movilNueva', 'usan', 'precio'].map((k) => FILAS[k]!),
        hoy: hoyEs(estado),
        previstos: previstos.map((p) => ({ ...p, deNueva: p.movil })),
        iguales,
      }),
      el(
        'div',
        { class: 'gob__acciones' },
        boton(
          publica ? t(`${v}.espera.empezar`, { n }) : t(`${v}.espera.repartir`),
          () => mandar({ subasta: modo }, 'coberturaEnElMapa'),
          { class: 'boton boton--principal', 'data-foco': 'internet-subasta' },
        ),
      ),
    ),
  ];
}

// ── El control, la ciberseguridad y los ciberataques ──

function elControl(contexto: Contexto): HTMLElement[] {
  const { estado, opciones } = contexto;
  const { partida } = opciones;
  const { telecom: tel } = estado;
  const { prueba } = mirada;
  const cambio = cambioDeTelecom(estado, prueba, partida.fecha);
  const control = prueba.control ?? tel.control;
  const ciber = prueba.ciber ?? tel.ciber;
  const como = config.control.niveles[control];
  const frente = (n: number, hoy: number): string =>
    n === hoy ? t(`${v}.espera.normal`) : cambioPorCiento(n / hoy - 1);
  const base = config.control.niveles.libre;
  // (La protección tarda en llegar: se enseña cuando ya ha llegado.)
  const protege = config.ciber.llega[ciber]!;
  const con = { telecom: { ...tel, control, protege } };
  const alAnioHoy = ataquesAlAnio(estado, partida);
  const alAnioCon = (alAnioHoy * amenazaDe(con, partida.fecha)) / Math.max(0.01, tel.amenaza);
  return [
    ...elAtaque(contexto),
    el(
      'section',
      { class: 'banco__panel', 'aria-label': t(`${v}.control.titulo`) },
      titulo(t(`${v}.control.titulo`)),
      eleccion(
        t(`${v}.nivel`),
        NIVELES_CONTROL,
        control,
        (x) => t(`${v}.control.${x}.nombre`),
        (x) => probar(contexto, { control: x }),
      ),
      nota(t(`${v}.control.${control}.texto`)),
      el(
        'ul',
        { class: 'gob__cifras' },
        cifra(
          t(`${v}.control.protestas`),
          frente(como.protestas, base.protestas),
          tonoDe(1 - como.protestas),
        ),
        cifra(
          t(`${v}.control.malasNoticias`),
          frente(como.noticias, base.noticias),
          tonoDe(1 - como.noticias),
        ),
        cifra(
          t(`${v}.control.ataques`),
          frente(como.ataques, base.ataques),
          tonoDe(1 - como.ataques),
        ),
        cifra(
          t(`${v}.control.produccion`),
          como.produccion ? cambioPorCiento(como.produccion) : t(`${v}.espera.normal`),
          tonoDe(como.produccion),
        ),
      ),
      ...(NIVELES_CONTROL.indexOf(control) > 1 ? [nota(t(`${v}.control.tribunal`))] : []),
    ),
    el(
      'section',
      { class: 'banco__panel', 'aria-label': t(`${v}.ciber.titulo`) },
      titulo(t(`${v}.ciber.titulo`)),
      eleccion(
        t(`${v}.nivel`),
        niveles(config.ciber.gasto.length),
        String(ciber),
        (x) => t(`${v}.ciber.${x}`),
        (x) => probar(contexto, { ciber: Number(x) as NivelTelecom }),
      ),
      el(
        'ul',
        { class: 'gob__cifras' },
        cifra(
          t(`${v}.ciber.protege`),
          Math.abs(protege - tel.protege) < 1
            ? de100(tel.protege)
            : `${Math.round(tel.protege)} → ${de100(protege)}`,
          Math.abs(protege - tel.protege) < 1 ? undefined : tonoDe(protege - tel.protege),
        ),
        cifra(
          t(`${v}.ciber.riesgo`),
          Math.abs(alAnioCon / alAnioHoy - 1) < 0.05
            ? cadaCuanto(alAnioHoy)
            : `${cadaCuanto(alAnioHoy)} → ${cadaCuanto(alAnioCon)}`,
          Math.abs(alAnioCon / alAnioHoy - 1) < 0.05 ? undefined : tonoDe(alAnioHoy - alAnioCon),
        ),
      ),
      nota(t(`${v}.ciber.nota`)),
      ...(tel.caido
        ? [
            el(
              'p',
              { class: 'internet__urgente', 'data-tono': 'mal' },
              icono('advertencia'),
              el(
                'span',
                {},
                t(`${v}.ciber.caido`, {
                  ministerio: nombreMinisterio(tel.caido.ministerio),
                  fecha: formatearFecha(tel.caido.hasta),
                }),
              ),
            ),
          ]
        : []),
      ...paraAplicar(contexto, cambio),
    ),
  ];
}
/** Los ciberataques que se esperan al año con el riesgo de hoy. */
const ataquesAlAnio = (estado: EstadoT, partida: Partida): number =>
  12 * probabilidadAlMes('ciberataque', partida.jugador.paisId, estado as never);
const enTexto = (n: number): string =>
  String(n < 10 ? redondo(n) : Math.round(n)).replace('.', ',');
const cadaCuanto = (alAnioSon: number): string =>
  alAnioSon >= 0.95
    ? t(`${v}.ciber.cadaAnio`, { n: enTexto(alAnioSon) })
    : t(`${v}.ciber.cada`, { n: enTexto(1 / Math.max(0.001, alAnioSon)) });

/** El ciberataque sin resolver: pagar o recuperar los datos. */
function elAtaque({ estado, mandar }: Contexto): HTMLElement[] {
  const { ataque: a } = estado.telecom;
  if (!a) return [];
  const pierde = loQuePierde(estado, a);
  const [alPagar, alRecuperar] = config.ataque.popularidad as [number, number];
  const una = (
    responde: 'pagar' | 'recuperar',
    texto: string,
    cifras: HTMLElement[],
  ): HTMLElement =>
    el(
      'li',
      {},
      el('strong', {}, t(`${v}.ataque.${responde}`)),
      nota(texto),
      el('ul', { class: 'gob__cifras' }, ...cifras),
      boton(
        t(`${v}.ataque.${responde}`),
        () => mandar({ ataque: responde }, responde === 'pagar' ? 'accionRetirada' : undefined),
        { class: 'boton boton--principal', 'data-foco': `ataque-${responde}` },
      ),
    );
  return [
    el(
      'section',
      { class: 'banco__panel internet__ataque', 'aria-label': t(`${v}.ataque.titulo`) },
      titulo(t(`${v}.ataque.titulo`)),
      nota(
        t(`${v}.ataque.aviso`, {
          objetivo: t(`${v}.ataque.objetivos.${a.objetivo}`),
          fecha: formatearFecha(a.hasta),
        }),
      ),
      el(
        'ul',
        { class: 'internet__salidas' },
        una('pagar', t(`${v}.ataque.siPagar`), [
          cifra(t(`${v}.ataque.coste`), dolares(a.rescate), 'mal'),
          cifra(t(`${v}.ataque.popularidad`), conSigno(alPagar), 'mal'),
        ]),
        una(
          'recuperar',
          t(`${v}.ataque.siRecuperar${a.meses === 1 ? '1' : ''}`, { n: String(a.meses) }),
          [
            cifra(t(`${v}.ataque.coste`), dolares(pierde.coste), 'mal'),
            cifra(
              `${t(`${v}.ataque.calidad`)}: ${nombreMinisterio(pierde.ministerio)}`,
              conSigno(pierde.servicio),
              'mal',
            ),
            cifra(t(`${v}.ataque.popularidad`), conSigno(alRecuperar), 'mal'),
          ],
        ),
      ),
    ),
  ];
}

// ── Los centros de datos ──

function losCentros(contexto: Contexto): HTMLElement[] {
  const { estado, opciones } = contexto;
  const { telecom: tel, energia } = estado;
  const { prueba } = mirada;
  const cambio = cambioDeTelecom(estado, prueba, opciones.partida.fecha);
  const ayudas = (prueba.ayudaCentros ?? tel.ayudaCentros ?? 0) as NivelTelecom;
  const factores = porQueVienenCentros(estado);
  const luz = luzDeLosCentros(tel.centros);
  const mw = (n: number): string => t(`${v}.centros.unidad`, { n: enteros(Math.round(n)) });
  const atraccion =
    atraeCentros({ ...estado, telecom: { ...tel, ayudaCentros: ayudas } }) / atraeCentros(estado) -
    1;
  const mayor = Math.max(2, ...Object.values(factores));
  return [
    el(
      'section',
      { class: 'banco__panel', 'aria-label': t(`${v}.centros.titulo`) },
      titulo(t(`${v}.centros.titulo`)),
      el(
        'ul',
        { class: 'gob__cifras' },
        cifra(
          t(`${v}.centros.hay`),
          mw(tel.centros),
          Math.abs(tel.centros / Math.max(0.1, tel.normales) - 1) < 0.02
            ? undefined
            : tonoDe(tel.centros - tel.normales),
        ),
        cifra(t(`${v}.centros.normales`), mw(tel.normales)),
        cifra(
          t(`${v}.centros.luz`),
          energia && luz > 0.05
            ? t(`${v}.centros.delConsumo`, {
                n: teravatios(luz),
                parte: porCiento(luz / Math.max(1e-6, energia.demanda)),
              })
            : t(`${v}.alAnio`, { n: teravatios(luz) }),
        ),
        cifra(
          t(`${v}.centros.empleos`),
          t(`${v}.centros.personas`, {
            n: enteros(Math.round(config.centros.empleos * tel.centros)),
          }),
        ),
      ),
      el('h4', {}, t(`${v}.centros.atrae`)),
      nota(t(`${v}.centros.frente`)),
      el(
        'ul',
        { class: 'internet__factores' },
        ...(Object.keys(factores) as (keyof typeof factores)[]).map((k) => {
          const n = factores[k];
          const barra = el('span', { class: 'internet__factor' }, el('i', {}));
          barra.style.setProperty('--parte', String(Math.min(1, n / mayor)));
          barra.style.setProperty('--medio', String(1 / mayor));
          return el(
            'li',
            { 'data-tono': tonoDe(Math.round(20 * (n - 1))) },
            el('span', {}, t(`${v}.centros.factores.${k}`)),
            barra,
            el(
              'strong',
              {},
              Math.abs(n - 1) < 0.005 ? t(`${v}.centros.iguales`) : cambioPorCiento(n - 1),
            ),
          );
        }),
      ),
      eleccion(
        t(`${v}.centros.ayudas.titulo`),
        niveles(config.centros.paga.length),
        String(ayudas),
        (x) => t(`${v}.centros.ayudas.${x}`),
        (x) => probar(contexto, { ayudaCentros: Number(x) as NivelTelecom }),
      ),
      ...paraAplicar(contexto, cambio, [
        cifra(t(`${v}.centros.atractivo`), cambioPorCiento(atraccion), tonoDe(atraccion)),
      ]),
      nota(t(`${v}.centros.nota`)),
    ),
  ];
}
