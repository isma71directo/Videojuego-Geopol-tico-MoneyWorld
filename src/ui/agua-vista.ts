/**
 * Política › Infraestructuras › Agua (Fase 49), y lo mismo en el Ministerio de Medio Ambiente: el agua que llega y la
 * que se gasta en cada región, las obras y los trasvases, y lo que se decide para el campo, los pozos y los cortes.
 */
import { icono, type NombreIcono } from '../av/iconos';
import type { Efecto } from '../av/sonido';
import { dolares, enteros } from '../compartido/formato';
import { t } from '../i18n';
import {
  aguaPorRegiones,
  conAgua,
  corre,
  CORTES_AGUA,
  OBRAS_DE_AGUA,
  type AguaDeRegion,
  type ConAgua,
  type ObraDeAgua,
  type Trasvase,
} from '../sim/agua';
import { USOS_AGUA } from '../sim/agua-2010';
import type { Acontecimiento } from '../sim/acontecimientos';
import {
  cambioDeAgua,
  condicionesDeAgua,
  condicionesDeTrasvase,
  fotoDeAgua,
  gustoDeCerrar,
  impedimentoTrasvase,
  NORMAS_AGUA,
  nivelesDeAgua,
  nivelHoy,
  preverAgua,
  vecinasDe,
  type AccionAgua,
  type CambioAgua,
  type NormaAgua,
  type PrevisionAgua,
} from '../sim/decidir-agua';
import { porRegiones } from '../sim/infraestructuras';
import type { EstadoPais, Partida } from '../sim/partida';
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
import { nombreMinisterio } from './nombres-gobierno';
import { ICONO_INFRA, nombreInfra } from './nombres-infraestructuras';
import { loQueAguanta } from './obras-casas-agua';
import { eleccion, meses, nombreZona, redondo } from './obras-piezas';
import { pedirObra, prepararObraNueva, tarjetaDeObra } from './obras-vista';
import type { OpcionesPanorama } from './panorama-infra';
import { tablaDeAnios, type FilaDeAnios } from './prevision-anios';
import { elementoDeMinisterio } from './secciones';
import { aplicarODeshacer, celda, elMapa, tablaRegional } from './tabla-regional';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/internet.css';
import './estilos/vivienda-agua.css';

const v = 'juego.agua';
const ANIOS = [2, 5, 10, 20] as const;
type EstadoA = EstadoPais & ConAgua;

const PARTES = { regiones: 'regiones', normas: 'grifo' } as const satisfies Record<
  string,
  NombreIcono
>;
export type ParteAgua = keyof typeof PARTES;
const QUE_VER = ['embalses', 'esfuerzo', 'acuifero'] as const;
const CUANTO = [0.25, 0.5, 0.75, 1] as const;
type Hacer = ObraDeAgua | 'trasvase';

/** Lo que se mira y lo que se está probando antes de aplicarlo. */
interface Mirada {
  partida: string;
  parte: ParteAgua;
  ver: (typeof QUE_VER)[number];
  region?: string;
  hacer: Hacer;
  /** De qué región vecina se trae el agua, y cuánta de la que puede dar. */
  de?: string;
  cuanto: number;
  prueba: CambioAgua;
}
const nueva = (partida: string): Mirada => ({
  partida,
  parte: 'regiones',
  ver: 'embalses',
  hacer: 'embalses',
  cuanto: 0.5,
  prueba: {},
});
let mirada = nueva('');

/** Al llegar desde un aviso o desde otra pantalla: qué parte se enseña, y de qué región. */
export function mirarAgua(partida: Partida, parte: ParteAgua, region?: string): void {
  mirada = { ...nueva(partida.id), parte, ...(region ? { region } : {}) };
  prepararObraNueva();
}
/** La región en la que se puede hacer algo por lo que cuenta un aviso, si aún falta agua. */
export function loQueEsperaAgua(
  partida: Partida,
  { tipo, pais, agua }: Pick<Acontecimiento, 'tipo' | 'pais' | 'agua'>,
): { region: string } | null {
  const suyo = partida.paises[partida.jugador.paisId]?.agua;
  if (tipo !== 'faltaAgua' || pais !== partida.jugador.paisId || !suyo?.aviso) return null;
  return suyo.aviso.fin ? null : { region: agua?.region ?? '' };
}

export interface OpcionesAgua extends OpcionesPanorama {
  /** En el ministerio no hace falta el camino al ministerio. */
  enElMinisterio?: boolean;
}
interface Contexto {
  opciones: OpcionesAgua;
  estado: EstadoA;
  repintar: () => void;
  mandar: (accion: AccionAgua, sonido?: Efecto) => void;
}

export function vistaAgua(opciones: OpcionesAgua): VistaRefrescable {
  const { partida } = opciones;
  if (mirada.partida !== partida.id) mirarAgua(partida, 'regiones');
  const vista = crearVista('banco poblacion infra energia internet casas', (elemento) => {
    const estado = partida.paises[partida.jugador.paisId];
    if (!conAgua(estado)) {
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
        opciones.decidir({ tipo: 'agua', accion });
        repintar();
      },
    };
    const irA = (parte: ParteAgua): void => {
      sonar('pestana');
      mirada = { ...mirada, parte, prueba: {} };
      repintar();
    };
    elemento.replaceChildren(
      lasCifras(estado, partida),
      ...siFalta(contexto, irA),
      botonesDePartes(
        PARTES,
        mirada.parte,
        { etiqueta: t(`${v}.partes.titulo`), de: (x) => t(`${v}.partes.${x}`) },
        irA,
      ),
      ...{ regiones: lasRegiones, normas: lasNormas }[mirada.parte](contexto),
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
                  'data-ir': `${elementoDeMinisterio('medioambiente')}/infraestructuras`,
                },
                t('juego.obras.panorama.alMinisterio', {
                  ministerio: nombreMinisterio('medioambiente'),
                }),
              ),
            ),
          ]),
    );
  });
  return vista;
}

// ── Lo principal ──

const hm3 = (n: number): string =>
  t(`${v}.hm3`, {
    n: Math.abs(n) >= 10 || n === 0 ? enteros(Math.round(n)) : String(redondo(n)).replace('.', ','),
  });
const signoDolares = (n: number): string => (n > 0 ? `+${dolares(n)}` : dolares(n));
/** «Un 12 % menos de lo normal». */
const comoLlueve = (n: number): string =>
  Math.abs(n - 1) < 0.03
    ? t(`${v}.lluviaNormal`)
    : t(`${v}.${n < 1 ? 'lluviaMenos' : 'lluviaMas'}`, {
        n: String(Math.round(100 * Math.abs(n - 1))),
      });

function lasCifras(estado: EstadoA, { fecha }: Partida): HTMLElement {
  const foto = fotoDeAgua(estado, fecha);
  const filas = aguaPorRegiones(estado, fecha);
  const lluvia =
    filas.reduce((n, z) => n + z.lluvia * z.balance.rios, 0) /
    Math.max(
      1e-6,
      filas.reduce((n, z) => n + z.balance.rios, 0),
    );
  return el(
    'ul',
    { class: 'gob__cifras poblacion__cifras' },
    cifra(
      t(`${v}.embalses`),
      porCiento(foto.llenos),
      foto.llenos < 0.35 ? 'mal' : foto.llenos > 0.7 ? 'bien' : undefined,
    ),
    cifra(t(`${v}.lluvia`), comoLlueve(lluvia), lluvia < 0.8 ? 'mal' : undefined),
    cifra(t(`${v}.gasta`), hm3(foto.gasta)),
    cifra(t(`${v}.acuiferos`), porCiento(foto.acuifero), foto.acuifero < 0.6 ? 'mal' : undefined),
    cifra(t(`${v}.depurada`), porCiento(foto.depurada)),
    ...USOS_AGUA.flatMap((u) =>
      foto.falta[u] >= 0.005
        ? [cifra(t(`${v}.falta.${u}`), porCiento(foto.falta[u]), 'mal' as const)]
        : [],
    ),
    ...(foto.gasto
      ? [
          cifra(
            t('juego.internet.gasto'),
            t('juego.internet.alAnio', { n: dolares(foto.gasto) }),
            'mal',
          ),
        ]
      : []),
  );
}
/** Mientras falta agua en alguna región: dónde, y a quién se corta. */
function siFalta({ estado, opciones: { partida } }: Contexto, irA: (p: ParteAgua) => void) {
  const { aviso, corta } = estado.agua;
  if (!aviso || aviso.fin) return [];
  return [
    el(
      'p',
      { class: 'internet__urgente', role: 'status', 'data-tono': 'mal' },
      icono('grifo'),
      el(
        'span',
        {},
        t(`${v}.cortes`, {
          region: nombreZona(aviso.region, partida),
          quien: t(`${v}.normas.corta.${corta}.quien`),
        }),
      ),
      ...(mirada.parte === 'normas'
        ? []
        : [
            boton(t(`${v}.decidir`), () => irA('normas'), {
              class: 'boton',
              'data-foco': 'agua-decidir',
            }),
          ]),
    ),
  ];
}

// ── Por regiones ──

function lasRegiones(contexto: Contexto): HTMLElement[] {
  const { opciones, estado, repintar } = contexto;
  const { partida } = opciones;
  const filas = aguaPorRegiones(estado, partida.fecha);
  // (En el mapa, cuanto más vivo el color, peor: en los embalses, lo que les falta para llenarse.)
  const valor = {
    embalses: (z: AguaDeRegion) => (z.cabe > 0 ? 100 * (1 - z.lleno) : Number.NaN),
    esfuerzo: (z: AguaDeRegion) => 100 * z.esfuerzo,
    acuifero: (z: AguaDeRegion) => 100 * (1 - z.acuifero),
  }[mirada.ver];
  const texto = {
    embalses: (n: number) =>
      Number.isNaN(n)
        ? t(`${v}.regiones.sinEmbalses`)
        : t(`${v}.regiones.llenos`, { n: porCiento(1 - n / 100) }),
    esfuerzo: (n: number) => t(`${v}.regiones.gastaDe`, { n: String(Math.round(n)) }),
    acuifero: (n: number) => t(`${v}.regiones.llenos`, { n: porCiento(1 - n / 100) }),
  }[mirada.ver];
  const elegir = (region: string): void => {
    if (mirada.region === region) delete mirada.region;
    else {
      mirada.region = region;
      prepararObraNueva();
    }
    delete mirada.de;
    repintar();
  };
  const [unica] = filas;
  return [
    ...(estado.agua.trasvases ? [losTrasvases(contexto, estado.agua.trasvases)] : []),
    el(
      'section',
      { class: 'banco__panel', 'aria-label': t(`${v}.regiones.titulo`) },
      titulo(t(`${v}.regiones.titulo`)),
      ...(filas.length === 1 && unica
        ? enUnaRegion(contexto, unica)
        : [
            eleccion(
              t(`${v}.regiones.ver.titulo`),
              QUE_VER,
              mirada.ver,
              (x) => t(`${v}.regiones.ver.${x}`),
              (x) => {
                mirada.ver = x;
                repintar();
              },
            ),
            ...elMapa(opciones.lugares, repintar, {
              que: mirada.ver === 'esfuerzo' ? 'agua' : 'vacios',
              valores: Object.fromEntries(filas.map((z) => [z.region, valor(z)])),
              texto,
              elegida: mirada.region,
              alElegir: elegir,
              ...(estado.agua.trasvases ? { trasvases: estado.agua.trasvases } : {}),
            }),
            ...(opciones.verEnElMapa
              ? [
                  el(
                    'div',
                    { class: 'gob__acciones' },
                    boton(t('juego.internet.cobertura.enElMapa'), opciones.verEnElMapa, {
                      'data-foco': 'agua-mapa',
                    }),
                  ),
                ]
              : []),
            tablaRegional({
              partida,
              v: `${v}.regiones`,
              columnas: ['lluvia', 'embalses', 'gasta', 'aguanta', 'falta'].map((x) =>
                t(`${v}.regiones.${x}`),
              ),
              sobra: [1, 3],
              filas: [...filas].sort(
                (a, b) => a.aguanta - b.aguanta || a.lleno - b.lleno || b.esfuerzo - a.esfuerzo,
              ),
              celdas: (z) => [
                celda(
                  Math.abs(z.lluvia - 1) < 0.03 ? '—' : cambioPorCiento(z.lluvia - 1),
                  z.lluvia < 0.75 ? 'mal' : undefined,
                ),
                z.cabe > 0 ? barra(z.lleno) : '—',
                celda(porCiento(z.esfuerzo), z.esfuerzo > 1 ? 'mal' : undefined),
                celda(loQueAguanta(z.aguanta), z.aguanta < 12 ? 'mal' : undefined),
                loQueFalta(z),
              ],
              elegida: mirada.region,
              alElegir: elegir,
              detalle: (z) => enUnaRegion(contexto, z),
            }),
          ]),
      nota(t(`${v}.comoFunciona`)),
    ),
  ];
}
function barra(n: number): HTMLElement {
  const linea = el('span', { class: 'internet__barra' }, el('i', {}), el('b', {}, porCiento(n)));
  linea.style.setProperty('--parte', String(n));
  if (n < 0.25) linea.dataset.tono = 'mal';
  return el('td', {}, linea);
}
/** «Campo 12 %, hogares 3 %», o una raya. */
function loQueFalta({ falta }: AguaDeRegion): HTMLElement {
  const trozos = USOS_AGUA.filter((u) => falta[u] >= 0.005).map((u) =>
    t(`${v}.faltaA.${u}`, { n: String(Math.round(100 * falta[u])) }),
  );
  return celda(trozos.length ? trozos.join(', ') : '—', trozos.length ? 'mal' : undefined);
}
/** Lo que llega y lo que se gasta al año en una región, una barra por cada cosa. */
function elBalance(z: AguaDeRegion): HTMLElement {
  const { usan, ...llega } = z.balance;
  const entran = (['rios', 'desaladoras', 'reutiliza', 'trasvases', 'pozos'] as const).flatMap(
    (k) => (Math.abs(llega[k]) >= 0.05 ? [[k, llega[k]] as const] : []),
  );
  const mayor = Math.max(1e-6, ...entran.map(([, n]) => Math.abs(n)), ...Object.values(usan));
  const fila = (clase: string, clave: string, n: number): HTMLElement => {
    const linea = el('span', { class: 'agua__linea', 'data-que': clase }, el('i', {}));
    linea.style.setProperty('--parte', String(Math.max(0.004, Math.abs(n) / mayor)));
    return el(
      'li',
      { 'data-agua': clave },
      el('span', {}, t(`${v}.balance.${clave}`)),
      linea,
      el('strong', {}, hm3(n)),
    );
  };
  const total = (l: number[]): string => hm3(l.reduce((a, b) => a + b, 0));
  return el(
    'div',
    { class: 'agua__balance' },
    el(
      'div',
      {},
      el('h5', {}, t(`${v}.balance.llega`), el('strong', {}, total(entran.map(([, n]) => n)))),
      el('ul', {}, ...entran.map(([k, n]) => fila('llega', k, n))),
    ),
    el(
      'div',
      {},
      el('h5', {}, t(`${v}.balance.gasta`), el('strong', {}, total(Object.values(usan)))),
      el('ul', {}, ...USOS_AGUA.map((u) => fila('gasta', u, usan[u]))),
    ),
  );
}
/** Lo que se puede hacer en una región: tres obras, o traer agua de una vecina. */
function enUnaRegion(contexto: Contexto, z: AguaDeRegion): HTMLElement[] {
  const { opciones, estado, repintar } = contexto;
  const vecinas = vecinasDe(estado, z.region);
  const cosas: readonly Hacer[] = [
    ...OBRAS_DE_AGUA,
    ...(vecinas.length > 0 ? (['trasvase'] as const) : []),
  ];
  const hacer = cosas.includes(mirada.hacer) ? mirada.hacer : 'embalses';
  const suya =
    hacer === 'trasvase' ? null : porRegiones(estado, hacer).find((r) => r.region === z.region);
  return [
    elBalance(z),
    el(
      'ul',
      { class: 'gob__cifras' },
      cifra(t(`${v}.lluvia`), comoLlueve(z.lluvia), z.lluvia < 0.75 ? 'mal' : undefined),
      cifra(
        t(`${v}.regiones.guarda`),
        t(`${v}.regiones.guardaDe`, { n: hm3(z.guarda), cabe: hm3(z.cabe) }),
      ),
      cifra(t(`${v}.acuiferos`), porCiento(z.acuifero), z.acuifero < 0.6 ? 'mal' : undefined),
    ),
    botonesDePartes(
      Object.fromEntries(
        cosas.map((x) => [x, x === 'trasvase' ? 'trasvase' : ICONO_INFRA[x]]),
      ) as Record<Hacer, NombreIcono>,
      hacer,
      {
        etiqueta: t(`${v}.hacer.titulo`),
        de: (x) => (x === 'trasvase' ? t(`${v}.hacer.trasvase`) : nombreInfra(x)),
      },
      (x) => {
        sonar('pestana');
        mirada.hacer = x;
        repintar();
      },
    ),
    nota(t(`${v}.hacer.para.${hacer}`)),
    ...(hacer === 'trasvase'
      ? traerAgua(contexto, z, vecinas)
      : !suya
        ? []
        : suya.obra
          ? [tarjetaDeObra(opciones, estado, suya.obra, repintar, { conRegion: false })]
          : pedirObra(opciones, estado, hacer, suya, repintar)),
  ];
}

// ── Los trasvases ──

function traerAgua(
  { estado, repintar, mandar, opciones: { partida } }: Contexto,
  z: AguaDeRegion,
  vecinas: readonly string[],
): HTMLElement[] {
  // (Al empezar, una vecina que pueda darla.)
  const de =
    mirada.de && vecinas.includes(mirada.de)
      ? mirada.de
      : (vecinas.find((x) => !impedimentoTrasvase(estado, x, z.region)) ?? vecinas[0]!);
  const impide = impedimentoTrasvase(estado, de, z.region);
  const c = condicionesDeTrasvase(estado, de, z.region, mirada.cuanto, partida.fecha);
  return [
    el(
      'div',
      { class: 'obras__pedido' },
      eleccion(
        t(`${v}.trasvase.de`),
        vecinas,
        de,
        (x) => nombreZona(x, partida),
        (x) => {
          mirada.de = x;
          repintar();
        },
      ),
      ...(impide
        ? [nota(t(`${v}.trasvase.impide.${impide}`, { region: nombreZona(de, partida) }))]
        : [
            eleccion(
              t(`${v}.trasvase.cuanto`),
              CUANTO.map(String),
              String(mirada.cuanto),
              (x) => porCiento(Number(x)),
              (x) => {
                mirada.cuanto = Number(x);
                repintar();
              },
            ),
            el(
              'ul',
              { class: 'gob__cifras', 'aria-live': 'polite' },
              cifra(t(`${v}.trasvase.alAnio`), hm3(c.hm3)),
              cifra(t(`${v}.trasvase.deLoQueGasta`), porCiento(c.parteDeA), 'bien'),
              cifra(
                t(`${v}.trasvase.deSusRios`, { region: nombreZona(de, partida) }),
                porCiento(c.parteDeDe),
                'mal',
              ),
              cifra(t(`${v}.trasvase.coste`), dolares(c.coste), 'mal'),
              cifra(t(`${v}.trasvase.dura`), meses(c.meses)),
              cifra(t(`${v}.trasvase.popularidad`), conSigno(c.popularidad), tonoDe(c.popularidad)),
            ),
            el(
              'div',
              { class: 'gob__acciones' },
              boton(
                t(`${v}.trasvase.empezar`),
                () =>
                  mandar({ trasvase: { de, a: z.region, parte: mirada.cuanto } }, 'obraEmpieza'),
                { class: 'boton boton--principal', 'data-foco': 'trasvase-empezar' },
              ),
            ),
          ]),
      nota(t(`${v}.trasvase.nota`)),
    ),
  ];
}
function losTrasvases(
  { estado, opciones: { partida }, mandar }: Contexto,
  lista: readonly Trasvase[],
): HTMLElement {
  return el(
    'section',
    { class: 'banco__panel', 'aria-label': t(`${v}.trasvases.titulo`) },
    titulo(t(`${v}.trasvases.titulo`), lista.length),
    el(
      'ul',
      { class: 'internet__marcha' },
      ...lista.map((x) => {
        const avance = el('span', { class: 'regiones__avance' }, el('i', {}));
        avance.style.setProperty('--parte', String(1 - x.quedan / x.meses));
        const como = x.quedan > 0 ? 'enObras' : corre(x) ? 'abierto' : 'cerrado';
        return el(
          'li',
          { 'data-trasvase': x.id, 'data-como': como },
          icono('trasvase'),
          el(
            'div',
            {},
            el(
              'strong',
              {},
              t(`${v}.trasvases.uno`, {
                de: nombreZona(x.de, partida),
                a: nombreZona(x.a, partida),
              }),
            ),
            ...(x.quedan > 0 ? [avance] : []),
            el(
              'span',
              {},
              t(`${v}.trasvases.${como}`, { n: hm3(x.hm3), meses: meses(x.quedan) }),
              ' · ',
              t(`${v}.trasvases.siSeRetira`, { n: conSigno(gustoDeCerrar(estado, x)) }),
            ),
          ),
          boton(t(`${v}.trasvases.retirar`), () => mandar({ cierra: x.id }, 'accionRetirada'), {
            'data-foco': `trasvase-${x.id}`,
          }),
        );
      }),
    ),
  );
}

// ── Lo que se decide ──

const FILAS: readonly FilaDeAnios<PrevisionAgua>[] = [
  ['embalses', (p) => 100 * p.llenos, (n) => `${Math.round(n)} %`, 1, 0.5],
  ['acuiferos', (p) => 100 * p.acuifero, (n) => `${Math.round(n)} %`, 1, 0.5],
  ['gasta', (p) => p.gasta, (n) => enteros(Math.round(n)), -1, 1],
  ['aguanta', (p) => p.aguanta, (n) => loQueAguanta(n), 1, 1],
  [
    'faltaCampo',
    (p) => 100 * p.falta.campo,
    (n) => (n < 0.05 ? '—' : `${redondo(n)} %`.replace('.', ',')),
    -1,
    0.1,
  ],
  [
    'faltaHogares',
    (p) => 100 * p.falta.hogares,
    (n) => (n < 0.05 ? '—' : `${redondo(n)} %`.replace('.', ',')),
    -1,
    0.1,
  ],
  [
    'cosechas',
    (p) => 100 * p.campo,
    (n) => (Math.abs(n) < 0.05 ? '—' : `${conSigno(redondo(n))} %`),
    1,
    0.1,
  ],
  ['gasto', (p) => p.gasto, (n) => (n ? signoDolares(n) : '—'), -1, 1e6],
];
const probar = ({ repintar }: Contexto, cambio: CambioAgua): void => {
  mirada.prueba = { ...mirada.prueba, ...cambio };
  repintar();
};
function unaNorma(contexto: Contexto, norma: NormaAgua): HTMLElement {
  const nivel = mirada.prueba[norma] ?? nivelHoy(contexto.estado.agua, norma);
  return el(
    'div',
    { class: 'casas__norma', 'data-norma': norma },
    eleccion(
      t(`${v}.normas.${norma}.titulo`),
      nivelesDeAgua(norma).map(String),
      String(nivel),
      (x) => t(`${v}.normas.${norma}.${x}.nombre`),
      (x) => probar(contexto, { [norma]: Number(x) }),
    ),
    nota(t(`${v}.normas.${norma}.${nivel}.texto`)),
  );
}
function lasNormas(contexto: Contexto): HTMLElement[] {
  const { estado, opciones, repintar, mandar } = contexto;
  const { fecha } = opciones.partida;
  const cambio = cambioDeAgua(estado, mirada.prueba);
  const c = cambio && condicionesDeAgua(estado, cambio);
  const corta = mirada.prueba.corta ?? estado.agua.corta;
  const iguales = preverAgua(estado, null, ANIOS, fecha);
  return [
    el(
      'section',
      { class: 'banco__panel', 'aria-label': t(`${v}.normas.titulo`) },
      titulo(t(`${v}.normas.titulo`)),
      el(
        'div',
        { class: 'casas__normas' },
        el(
          'div',
          { class: 'casas__norma', 'data-norma': 'corta' },
          eleccion(
            t(`${v}.normas.corta.titulo`),
            CORTES_AGUA,
            corta,
            (x) => t(`${v}.normas.corta.${x}.nombre`),
            (x) => probar(contexto, { corta: x }),
          ),
          nota(t(`${v}.normas.corta.${corta}.texto`)),
        ),
        ...NORMAS_AGUA.map((k) => unaNorma(contexto, k)),
      ),
      ...(c
        ? [
            el(
              'ul',
              { class: 'gob__cifras', 'aria-live': 'polite' },
              ...(c.alAnio
                ? [
                    cifra(
                      t('juego.internet.cambiaGasto'),
                      signoDolares(c.alAnio),
                      tonoDe(-c.alAnio),
                    ),
                  ]
                : []),
              cifra(
                t('juego.internet.popularidad'),
                conSigno(c.popularidad),
                tonoDe(c.popularidad),
              ),
            ),
            aplicarODeshacer(
              'agua',
              () => {
                const { prueba } = mirada;
                mirada.prueba = {};
                mandar({ cambio: prueba });
              },
              () => {
                mirada.prueba = {};
                repintar();
              },
            ),
          ]
        : []),
      el('h4', {}, t(`${v}.prevision.${cambio ? 'conCambio' : 'titulo'}`)),
      tablaDeAnios({
        v: `${v}.prevision`,
        anios: ANIOS,
        filas: FILAS,
        hoy: fotoDeAgua(estado, fecha),
        previstos: cambio ? preverAgua(estado, cambio, ANIOS, fecha) : iguales,
        iguales: cambio ? iguales : null,
      }),
      nota(t(`${v}.normas.nota`)),
    ),
  ];
}
