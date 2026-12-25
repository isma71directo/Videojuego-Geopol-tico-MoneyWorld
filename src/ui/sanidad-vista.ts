/**
 * Política › Sanidad (Fase 39), en tres pestañas: cómo está (esperanza de vida, médicos, camas y listas de espera,
 * con lo que las alarga y lo que pasaría con más o menos dinero), el modelo sanitario, que se cambia con una ley, y
 * el personal, que se decide sin votar.
 */
import { escenaHospital } from '../av/escena-hospital';
import { icono, type NombreIcono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares, puntos as decimal } from '../compartido/formato';
import { t } from '../i18n';
import configLeyes from '../sim/config/medidas.json';
import config from '../sim/config/sanidad.json';
import { esperanzaDeVida } from '../sim/demografia';
import type { AccionGobierno } from '../sim/gobierno';
import { tipoDelCopago } from '../sim/impuestos';
import {
  conSanidad,
  costeDeLaLey,
  gustoSanidad,
  opinionSanidad,
  personalDesde,
  preverSanidad,
  preverVotoSanidad,
  riesgoPorSanidad,
  sanidadDesde,
  type EstadoSanidad,
  type PrevisionSanidad,
} from '../sim/ley-sanidad';
import { sanidadEnTramite } from '../sim/medidas';
import type { Partida } from '../sim/partida';
import {
  cambioDePersonal,
  cambioDeSanidad,
  causasDeLaEspera,
  CAUSAS_ESPERA,
  costeDelPersonal,
  enFormacion,
  gastoDeLasFamilias,
  LIMITES_PERSONAL,
  LIMITES_SANIDAD,
  MEDIDAS_PERSONAL,
  MEDIDAS_SANIDAD,
  mortalidadInfantil,
  movimientoDelPersonal,
  nombreDelModelo,
  pasoDeSanidad,
  sanitariosPorMil,
  sueldoSanitario,
  type CambioPersonal,
  type CambioSanidad,
  type MedidaPersonal,
  type MedidaSanidad,
  type ModeloSanitario,
  type NombreModelo,
} from '../sim/sanidad';
import { crearDeslizador } from './componentes/deslizador';
import { graficoLineas } from './componentes/graficos';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import { boton, cambioPorCiento, cifra, nota, porCiento, titulo } from './gobierno-piezas';
import { conSigno } from './hechos-vista';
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
import { valorPersonal } from './nombres-sanidad';
import { corto } from './poblacion-vista';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/banco-central.css';
import './estilos/gobierno.css';
import './estilos/indicadores.css';
import './estilos/poblacion.css';
import './estilos/sanidad.css';

const s = 'juego.sanidad';
/** Los años que se prevén. */
const ANIOS = [1, 5, 10] as const;
const HORIZONTE = 10;

export interface OpcionesSanidad {
  partida: Partida;
  decidir: (accion: AccionGobierno) => void;
}

/** Lo que se está probando, y en qué partida. */
let modelo: { partida: string; cambio: CambioSanidad } = { partida: '', cambio: {} };
let personal: { partida: string; cambio: CambioPersonal } = { partida: '', cambio: {} };
let gasto = { partida: '', veces: 1 };

const dias = (n: number): string => t(`${s}.dias`, { n: String(Math.round(n)) });
const anios = (n: number): string => t(`${s}.anios`, { n: decimal(n) });

/** Una pestaña, con su aviso si el país no tiene datos. */
function pestana(
  { partida }: OpcionesSanidad,
  clase: string,
  hijos: (estado: EstadoSanidad, alMover: (mueve: boolean) => void, repintar: () => void) => Node[],
): VistaRefrescable {
  let seMueve = false;
  const vista = crearVista(`banco poblacion migracion sanidad ${clase}`, (elemento) => {
    // (Mientras se mueve una palanca no se vuelve a pintar.)
    if (seMueve) return;
    const estado = partida.paises[partida.jugador.paisId];
    elemento.replaceChildren(
      ...(conSanidad(estado)
        ? hijos(
            estado,
            (mueve) => (seMueve = mueve),
            () => vista.actualizar(),
          )
        : [nota(t(`${s}.sinDatos`))]),
    );
  });
  return vista;
}

// ── Cómo está ──

function lasCifras(estado: EstadoSanidad): HTMLElement {
  const { sanidad, demografia } = estado;
  const mil = sanitariosPorMil(sanidad, demografia);
  const veces = sanidad.espera / sanidad.base.espera;
  const c = `${s}.cifras`;
  return el(
    'ul',
    { class: 'gob__cifras poblacion__cifras' },
    cifra(
      t(`${c}.espera`),
      dias(sanidad.espera),
      veces > 1.25 ? 'mal' : veces < 0.85 ? 'bien' : undefined,
    ),
    cifra(t(`${c}.vida`), anios(esperanzaDeVida(demografia))),
    cifra(t(`${c}.infantil`), decimal(mortalidadInfantil(estado) ?? 0)),
    cifra(t(`${c}.medicos`), decimal(mil.medicos)),
    cifra(t(`${c}.enfermeros`), decimal(mil.enfermeros)),
    cifra(t(`${c}.camas`), decimal(sanidad.camas)),
    cifra(
      t(`${c}.vacantes`),
      porCiento(sanidad.vacantes),
      sanidad.vacantes > 0.05 ? 'mal' : undefined,
    ),
    cifra(t(`${c}.familias`), dolares(Math.round(gastoDeLasFamilias(estado)))),
  );
}

const ICONO_CAUSA: Record<(typeof CAUSAS_ESPERA)[number], NombreIcono> = {
  calidad: 'sanidad',
  vacantes: 'levantarse',
  holgura: 'enfermera',
  camas: 'cama',
  cobertura: 'tarjeta-sanitaria',
  concertada: 'hospital',
  copago: 'billete',
  epidemia: 'virus',
  plan: 'jornada',
};
/** Lo que alarga o acorta las listas de espera, frente a 2010. */
function lasCausas(estado: EstadoSanidad): HTMLElement {
  const causas = causasDeLaEspera(estado);
  const lista = CAUSAS_ESPERA.map((id) => [id, (causas[id] ?? 1) - 1] as const).filter(
    ([, n]) => Math.abs(n) >= 0.005,
  );
  if (lista.length === 0) return nota(t(`${s}.causas.nada`));
  const mayor = Math.max(0.25, ...lista.map(([, n]) => Math.abs(n)));
  return el(
    'ul',
    { class: 'sanidad__causas' },
    ...lista.map(([id, n]) =>
      el(
        'li',
        { 'data-causa': id, 'data-tono': n > 0 ? 'mal' : 'bien' },
        icono(ICONO_CAUSA[id]),
        el('span', {}, t(`${s}.causas.${id}`)),
        el('span', {
          class: 'sanidad__barra',
          style: `--parte: ${Math.round((100 * Math.abs(n)) / mayor)}%`,
        }),
        el('strong', {}, cambioPorCiento(n)),
      ),
    ),
  );
}

/** Lo que se ve de cada año previsto. */
const PREVISTAS: readonly [
  clave: string,
  valor: (p: PrevisionSanidad) => number,
  texto: (n: number) => string,
  bueno: 1 | -1,
  /** Lo que tiene que cambiar para darle color. */
  desde: number,
][] = [
  ['espera', (p) => p.espera, dias, -1, 3],
  ['calidad', (p) => p.calidad, (n) => String(Math.round(n)), 1, 1],
  ['vacantes', (p) => 100 * p.vacantes, (n) => `${Math.round(n)} %`, -1, 1],
  ['vida', (p) => esperanzaDeVida(p.demografia), anios, 1, 0.1],
  ['infantil', (p) => mortalidadInfantil(p.estado) ?? 0, decimal, -1, 0.05],
];
function tablaDeAnios(estado: EstadoSanidad, veces: number): HTMLElement {
  const v = `${s}.futuro`;
  const [hoy, ...previstos] = [0, ...ANIOS].map((n) => preverSanidad(estado, { gasto: veces }, n));
  const iguales = [0, ...ANIOS].map((n) => preverSanidad(estado, {}, n));
  return el(
    'table',
    { class: 'banco__tabla migracion__tabla sanidad__tabla' },
    el(
      'thead',
      {},
      el(
        'tr',
        {},
        el('th', { scope: 'col' }, ''),
        el('th', { scope: 'col' }, t(`${v}.hoy`)),
        ...ANIOS.map((n) => el('th', { scope: 'col' }, t(`${v}.en`, { n: String(n) }))),
      ),
    ),
    el(
      'tbody',
      {},
      ...PREVISTAS.map(([clave, valor, texto, bueno, desde]) =>
        el(
          'tr',
          { 'data-medida': clave },
          el('th', { scope: 'row' }, t(`${v}.${clave}`)),
          el('td', {}, texto(valor(hoy!))),
          ...previstos.map((p, i) => {
            const cambia = valor(p) - valor(iguales[i + 1]!);
            return el(
              'td',
              {
                'data-tono':
                  veces === 1 || Math.abs(cambia) < desde
                    ? undefined
                    : cambia > 0 === bueno > 0
                      ? 'bien'
                      : 'mal',
              },
              texto(valor(p)),
            );
          }),
        ),
      ),
    ),
  );
}

/** Lo que pasaría con más o menos dinero en el Ministerio. */
function conOtroGasto(estado: EstadoSanidad, alMover: (mueve: boolean) => void): HTMLElement {
  const v = `${s}.futuro`;
  const total = Object.values(estado.presupuesto.ministerios.sanidad).reduce((a, b) => a + b, 0);
  const tabla = el('div', { 'aria-live': 'polite' });
  const pintar = (): void =>
    tabla.replaceChildren(
      tablaDeAnios(estado, gasto.veces),
      ...(gasto.veces === 1 ? [] : [nota(t(`${v}.colores`))]),
    );
  const mando = crearDeslizador({
    etiqueta: t(`${v}.gasto`),
    icono: 'presupuesto',
    ayuda: t(`${v}.gastoAyuda`, { dinero: dolares(total) }),
    min: -0.3,
    max: 0.3,
    paso: 0.05,
    valor: gasto.veces - 1,
    formato: (n) =>
      Math.abs(n) < 0.001
        ? t(`${v}.igual`)
        : `${cambioPorCiento(n)} (${masDinero(Math.round(n * total))})`,
    alCambiar: () => alMover(true),
    alSoltar: (n) => {
      alMover(false);
      gasto.veces = 1 + n;
      pintar();
    },
  });
  mando.control.dataset.foco = 'gasto-sanidad';
  pintar();
  return el(
    'section',
    { class: 'banco__panel sanidad__futuro' },
    titulo(t(`${v}.titulo`)),
    mando.elemento,
    tabla,
    el(
      'div',
      { class: 'gob__acciones' },
      boton(t(`${s}.presupuesto`), () => undefined, {
        'data-ir': 'ministerio-sanidad/presupuesto',
      }),
      boton(t(`${s}.acciones`), () => undefined, { 'data-ir': 'ministerio-sanidad/acciones' }),
    ),
  );
}

export function vistaSanidad(opciones: OpcionesSanidad): VistaRefrescable {
  const { partida } = opciones;
  if (gasto.partida !== partida.id) gasto = { partida: partida.id, veces: 1 };
  return pestana(opciones, 'sanidad--estado', (estado, alMover) => {
    const { sanidad } = estado;
    const { serie = [] } = sanidad;
    return [
      escenaHospital({
        pais: partida.jugador.paisId,
        espera: sanidad.espera / sanidad.base.espera,
        vacantes: sanidad.vacantes,
      }),
      lasCifras(estado),
      el(
        'section',
        { class: 'banco__panel' },
        titulo(t(`${s}.causas.titulo`)),
        lasCausas(estado),
        nota(t(`${s}.causas.nota`)),
      ),
      conOtroGasto(estado, alMover),
      ...(serie.length > 2
        ? [
            graficoLineas({
              titulo: t(`${s}.grafico`),
              series: [{ nombre: t(`${s}.cifras.espera`), puntos: serie.map((n, i) => [i, n]) }],
              alto: 150,
              formatoY: (n) => String(Math.round(n)),
              formatoX: () => '',
            }),
          ]
        : []),
    ];
  });
}

// ── El modelo ──

/** Los tres sistemas que se pueden elegir de una vez; después se ajustan. */
export const MODELOS: Record<NombreModelo, ModeloSanitario> = {
  publico: { cobertura: 1, concertada: 0.15 },
  mixto: { cobertura: 0.9, concertada: 0.55 },
  privado: { cobertura: 0.35, concertada: 0.75 },
};
const ICONO_MODELO: Record<NombreModelo, NombreIcono> = {
  publico: 'hospital',
  mixto: 'reparto',
  privado: 'tarjeta-sanitaria',
};
const ICONO_MEDIDA: Record<MedidaSanidad | MedidaPersonal, NombreIcono> = {
  cobertura: 'tarjeta-sanitaria',
  concertada: 'hospital',
  plazas: 'matricula',
  incentivo: 'billete',
  fuera: 'avion',
};

/** Lo que cambia una ley: al cabo de unos años y en la opinión. */
interface ConLaLey {
  prevista: PrevisionSanidad;
  coste: number;
  familias: number;
  popularidad: number;
  sindicatos: number;
  empresarios: number;
}
const CON_LEY: readonly FilaPrevista<ConLaLey>[] = [
  ['coste', (x) => x.coste, dinero, masDinero, -1],
  [
    'familias',
    (x) => x.familias,
    (n) => dolares(Math.round(n)),
    (n) => masDinero(Math.round(n)),
    -1,
  ],
  ['espera', (x) => x.prevista.espera, dias, enPorciento, -1],
  ['calidad', (x) => x.prevista.calidad, (n) => String(Math.round(n)), enDecimas, 1],
  ['vida', (x) => esperanzaDeVida(x.prevista.demografia), anios, enDecimas, 1],
  ['infantil', (x) => mortalidadInfantil(x.prevista.estado) ?? 0, decimal, enDecimas, -1],
];
const OPINION: readonly FilaPrevista<ConLaLey>[] = [
  ['popularidad', (x) => x.popularidad, conSigno, enDecimas, 1],
  ['sindicatos', (x) => x.sindicatos, conSigno, enDecimas, 1],
  ['empresarios', (x) => x.empresarios, conSigno, enDecimas, 1],
];

function losModelos(
  cambio: CambioSanidad,
  actual: ModeloSanitario,
  parada: boolean,
  repintar: () => void,
) {
  const probado = nombreDelModelo({ ...actual, ...cambio });
  return el(
    'div',
    { class: 'sanidad__modelos', role: 'group', 'aria-label': t(`${s}.modelos.titulo`) },
    ...(Object.keys(MODELOS) as NombreModelo[]).map((id) => {
      const b = el(
        'button',
        {
          type: 'button',
          class: 'sanidad__modelo',
          'data-foco': `modelo-${id}`,
          'aria-pressed': String(id === probado),
          disabled: parada,
        },
        icono(ICONO_MODELO[id]),
        el('strong', {}, t(`${s}.modelos.${id}.nombre`)),
        el('span', {}, t(`${s}.modelos.${id}.texto`)),
      );
      b.addEventListener('click', () => {
        // (El que ya se tiene no cambia nada.)
        modelo.cambio = id === nombreDelModelo(actual) ? {} : { ...MODELOS[id] };
        sonar('pestana');
        repintar();
      });
      return b;
    }),
  );
}

export function vistaModeloSanitario(opciones: OpcionesSanidad): VistaRefrescable {
  const { partida, decidir } = opciones;
  if (modelo.partida !== partida.id) modelo = { partida: partida.id, cambio: {} };
  return pestana(opciones, 'sanidad--modelo', (estado, alMover, repintar) => {
    const { sanidad, camara, gabinete, presupuesto } = estado;
    const enTramite = sanidadEnTramite(gabinete);
    const espera = sanidadDesde(estado, partida.fecha);
    const con = (cambio: CambioSanidad | null): ConLaLey => ({
      prevista: preverSanidad(estado, { modelo: cambio ?? {} }, HORIZONTE),
      coste: cambio ? costeDeLaLey(estado, cambio) : 0,
      familias: gastoDeLasFamilias(estado, { ...sanidad.modelo, ...cambio }),
      popularidad: cambio ? gustoSanidad(sanidad, cambio) : 0,
      sindicatos: cambio
        ? opinionSanidad('sindicatos', { ...sanidad.modelo, ...cambio }, sanidad.modelo)
        : 0,
      empresarios: cambio
        ? opinionSanidad('empresarios', { ...sanidad.modelo, ...cambio }, sanidad.modelo)
        : 0,
    });
    const antes = con(null);
    return [
      el(
        'ul',
        { class: 'gob__cifras' },
        cifra(t(`${s}.modelos.titulo`), t(`${s}.modelos.${nombreDelModelo(sanidad.hoy)}.nombre`)),
        cifra(t(`${s}.medidas.cobertura.nombre`), porCiento(sanidad.hoy.cobertura)),
        cifra(t(`${s}.medidas.concertada.nombre`), porCiento(sanidad.hoy.concertada)),
        cifra(t(`${s}.copago.nombre`), `${Math.round(tipoDelCopago(presupuesto.impuestos))} %`),
      ),
      losModelos(
        enTramite?.cambio ?? modelo.cambio,
        sanidad.modelo,
        Boolean(enTramite ?? espera),
        repintar,
      ),
      leyDePoblacion<CambioSanidad, MedidaSanidad>({
        via: 'sanidad',
        partida,
        camara,
        decidir,
        borrador: modelo,
        enTramite,
        espera,
        dias: configLeyes.vias.sanidad.dias,
        nota: t(`${s}.nota`, { n: String(HORIZONTE) }),
        palancas: () =>
          MEDIDAS_SANIDAD.map((id) => ({
            id,
            nombre: t(`${s}.medidas.${id}.nombre`),
            icono: ICONO_MEDIDA[id],
            ayuda: t(`${s}.medidas.${id}.ayuda`, {
              puntos: String(Math.round(100 * config.ritmo[id])),
            }),
            limites: LIMITES_SANIDAD[id],
            paso: pasoDeSanidad(id),
            ahora: sanidad.modelo[id],
            formato: porCiento,
          })),
        otras: () =>
          el(
            'div',
            { class: 'gob__acciones' },
            nota(t(`${s}.copago.nota`)),
            boton(t(`${s}.copago.cambiar`), () => undefined, {
              'data-ir': 'ministerio-sanidad/impuestos',
            }),
          ),
        valido: (cambio) => cambioDeSanidad(estado, cambio),
        votos: (cambio) => preverVotoSanidad(estado, cambio),
        antesDelVoto: (cambio) => {
          const riesgo = riesgoPorSanidad(estado, cambio);
          return riesgo > 0
            ? [
                el(
                  'p',
                  {
                    class: 'gob__nota sanidad__huelga',
                    'data-tono': riesgo > 0.3 ? 'mal' : undefined,
                  },
                  icono('megafono'),
                  t(`${s}.huelga`, { parte: porCiento(riesgo) }),
                ),
              ]
            : [];
        },
        efecto: (cambio) => {
          const despues = cambio && con(cambio);
          const anio = String(Number(partida.fecha.slice(0, 4)) + HORIZONTE);
          return [
            titulo(t(`${s}.prevision.titulo`, { anio })),
            tablaPrevision(`${s}.prevision`, CON_LEY, antes, despues),
            titulo(t(`${s}.prevision.opinion`)),
            tablaPrevision(`${s}.prevision`, OPINION, antes, despues),
          ];
        },
        presentar: (cambio) => ({ tipo: 'sanidad', cambio }),
        alMover,
        repintar,
      }),
    ];
  });
}

// ── El personal ──

interface ConPersonal {
  prevista: PrevisionSanidad;
  coste: number;
}
const CON_PERSONAL: readonly FilaPrevista<ConPersonal>[] = [
  ['coste', (x) => x.coste, dinero, masDinero, -1],
  ['personal', (x) => x.prevista.personal, corto, enPersonas, 1],
  ['vacantes', (x) => 100 * x.prevista.vacantes, (n) => `${Math.round(n)} %`, enDecimas, -1],
  ['espera', (x) => x.prevista.espera, dias, enPorciento, -1],
  ['calidad', (x) => x.prevista.calidad, (n) => String(Math.round(n)), enDecimas, 1],
];

/** Los que llegan y los que se van cada año. */
function elMovimiento(estado: EstadoSanidad): HTMLElement {
  const m = movimientoDelPersonal(estado);
  const v = `${s}.personal.movimiento`;
  const fila = (clave: keyof typeof m, signo: 1 | -1) =>
    el(
      'li',
      {
        'data-movimiento': clave,
        'data-tono': m[clave] > 0 ? (signo > 0 ? 'bien' : 'mal') : undefined,
      },
      el('span', {}, t(`${v}.${clave}`)),
      el('strong', {}, m[clave] > 0 ? `${signo > 0 ? '+' : '−'}${corto(m[clave])}` : '0'),
    );
  return el(
    'ul',
    { class: 'gob__cifras' },
    fila('terminan', 1),
    fila('vuelven', 1),
    fila('llegan', 1),
    fila('jubilan', -1),
    fila('seVan', -1),
  );
}

export function vistaPersonalSanitario(opciones: OpcionesSanidad): VistaRefrescable {
  const { partida, decidir } = opciones;
  if (personal.partida !== partida.id) personal = { partida: partida.id, cambio: {} };
  return pestana(opciones, 'sanidad--personal', (estado, alMover, repintar) => {
    const { sanidad } = estado;
    const { politica } = sanidad;
    const v = `${s}.personal`;
    const espera = personalDesde(estado, partida.fecha);
    const efecto = el('div', { class: 'migracion__efecto', 'aria-live': 'polite' });
    const con = (cambio: CambioPersonal | null): ConPersonal => ({
      prevista: preverSanidad(estado, { politica: cambio ?? {} }, HORIZONTE),
      coste: costeDelPersonal(estado, { ...politica, ...cambio }),
    });
    const antes = con(null);
    const probar = (): void => {
      const cambio = cambioDePersonal(estado, personal.cambio);
      const anio = String(Number(partida.fecha.slice(0, 4)) + HORIZONTE);
      efecto.replaceChildren(
        titulo(t(`${s}.prevision.titulo`, { anio })),
        tablaPrevision(`${s}.prevision`, CON_PERSONAL, antes, cambio && con(cambio)),
        ...(espera
          ? [nota(t(`${v}.espera`, { fecha: formatearFechaLarga(espera) }))]
          : !cambio
            ? [nota(t(`${v}.sinCambios`))]
            : [
                el(
                  'div',
                  { class: 'gob__acciones' },
                  boton(
                    t(`${v}.aplicar`),
                    () => {
                      personal.cambio = {};
                      sonar('accionHecha');
                      decidir({ tipo: 'personalSanitario', cambio });
                      repintar();
                    },
                    { class: 'boton boton--principal', 'data-foco': 'aplicar-personal' },
                  ),
                ),
              ]),
      );
    };
    const mandos = MEDIDAS_PERSONAL.map((id) => {
      const [min, max] = LIMITES_PERSONAL[id];
      const mando = crearDeslizador({
        etiqueta: t(`${v}.medidas.${id}.nombre`),
        icono: ICONO_MEDIDA[id],
        ayuda: t(`${v}.medidas.${id}.ayuda`, {
          coste: dolares(
            Math.abs(
              costeDelPersonal(estado, {
                plazas: id === 'plazas' ? 1.1 : 1,
                incentivo: id === 'incentivo' ? 0.1 : 0,
                fuera: id === 'fuera' ? 0.1 : 0,
              }),
            ),
          ),
          anios: String(config.personal.carrera),
        }),
        min,
        max,
        paso: pasoDeSanidad(id),
        valor: personal.cambio[id] ?? politica[id],
        formato: (n) => valorPersonal(id, n),
        alCambiar: (n) => {
          alMover(true);
          if (Math.abs(n - politica[id]) < pasoDeSanidad(id) / 2) delete personal.cambio[id];
          else personal.cambio[id] = n;
        },
        alSoltar: () => {
          alMover(false);
          probar();
        },
      });
      mando.control.disabled = Boolean(espera);
      mando.control.dataset.foco = `palanca-${id}`;
      return mando.elemento;
    });
    probar();
    const sueldo = sueldoSanitario(estado) - 1;
    return [
      el(
        'ul',
        { class: 'gob__cifras poblacion__cifras' },
        cifra(t(`${v}.cifras.personal`), corto(sanidad.personal)),
        cifra(t(`${v}.cifras.estudian`), corto(enFormacion(sanidad))),
        cifra(
          t(`${s}.cifras.vacantes`),
          porCiento(sanidad.vacantes),
          sanidad.vacantes > 0.05 ? 'mal' : undefined,
        ),
        cifra(
          t(`${v}.cifras.sueldo`),
          Math.abs(sueldo) < 0.005 ? '=' : cambioPorCiento(sueldo),
          sueldo < -0.03 ? 'mal' : sueldo > 0.03 ? 'bien' : undefined,
        ),
      ),
      titulo(t(`${v}.movimiento.titulo`)),
      elMovimiento(estado),
      el(
        'section',
        { class: 'banco__panel migracion__ley' },
        titulo(t(`${v}.titulo`)),
        nota(t(`${v}.nota`)),
        el(
          'div',
          { class: 'poblacion__cuerpo' },
          el('div', { class: 'migracion__palancas' }, ...mandos),
          efecto,
        ),
      ),
    ];
  });
}
