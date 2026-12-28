/**
 * Política › Regiones (tarea f36-t2): cómo cambia la población de cada región, su renta y su paro; a dónde
 * va la inversión pública y los planes para una región, con lo que se prevé de cada decisión.
 */
import { icono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares, enteros, porcentaje } from '../compartido/formato';
import { t } from '../i18n';
import config from '../sim/config/regiones.json';
import {
  preverRegiones,
  type AccionRegional,
  type PrevisionRegional,
} from '../sim/decidir-regiones';
import type { AccionGobierno } from '../sim/gobierno';
import type { Partida } from '../sim/partida';
import {
  brechaDe,
  conTerritorio,
  costeDeLosPlanes,
  costeDelPlan,
  creceAlAnio,
  flujosEntreRegiones,
  impedimentoPlan,
  loQueSeAprovecha,
  nombreRegion,
  paroPorRegion,
  parteUrbana,
  pibDeRegion,
  regionesEn2010,
  TAMANOS_PLAN,
  type EstadoConTerritorio,
  type PlanRegional,
  type TamanoPlan,
} from '../sim/regiones';
import { esCentral } from '../sim/energia-2010';
import { conInfraestructuras, INFRA, porRegiones, TIPOS_INFRA } from '../sim/infraestructuras';
import { crearDeslizador } from './componentes/deslizador';
import { sonar } from './componentes/sonidos';
import { avisarLineas } from './desplegables';
import { el } from './dom';
import { boton, cambioPorCiento, cifra, nota, porCiento, titulo, tonoDe } from './gobierno-piezas';
import { conSigno } from './hechos-vista';
import {
  dinero,
  enDecimas,
  enPersonas,
  enPorciento,
  masDinero,
  tablaPrevision,
  type FilaPrevista,
} from './ley-poblacion';
import type { crearLugares } from './lugares-accion';
import { mapaDeRegiones, QUE_SE_MIRA, type MapaDeRegiones, type QueSeMira } from './mapa-regiones';
import { CAMINOS } from './movimientos-mapa';
import { mirarCentral } from './energia-vista';
import { barraDeEstado, mirarInfra } from './infraestructuras-vista';
import { cantidadInfra, ICONO_INFRA, nombreInfra } from './nombres-infraestructuras';
import { corto } from './poblacion-vista';
import { elementoDeMinisterio } from './secciones';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/banco-central.css';
import './estilos/gobierno.css';
import './estilos/poblacion.css';
import './estilos/regiones.css';

const r = 'juego.regiones';
/** Hasta cuándo se prevé el reparto (años); un plan, hasta que acaba. */
const ANIOS_REPARTO = 8;
const ANIOS_PLAN = config.planes.meses / 12;

export interface OpcionesRegiones {
  partida: Partida;
  decidir: (accion: AccionGobierno) => void;
  lugares: ReturnType<typeof crearLugares>;
  /** Enseñar los movimientos en el mapa del mundo (tarea f36-t3). */
  verEnElMapa?: () => void;
  /** Abrir la pestaña de la región que se acaba de escoger; sin ella, la región va en la misma. */
  verRegion?: () => void;
}

type Columna = 'nombre' | 'hab' | 'cambio' | 'renta' | 'paro';
/** Lo que se está mirando y probando, y en qué partida. */
interface Mirada {
  partida: string;
  region?: string;
  que: QueSeMira;
  tamano: TamanoPlan;
  reparto?: number;
  orden: Columna;
}
const nueva = (partida: string): Mirada => ({
  partida,
  que: 'cambio',
  tamano: 'mediano',
  orden: 'cambio',
});
let mirada: Mirada = nueva('');
/** La región que se mira: al empezar, la que más población pierde. */
export function regionMirada(partida: Partida): string {
  if (mirada.partida !== partida.id) mirada = nueva(partida.id);
  const estado = partida.paises[partida.jugador.paisId];
  if (!conTerritorio(estado)) return '';
  if (!mirada.region || !estado.territorio.regiones[mirada.region]) {
    const crece = creceAlAnio(estado);
    mirada.region = Object.keys(crece).sort((a, b) => crece[a]! - crece[b]!)[0]!;
  }
  return mirada.region;
}
export function mirarRegion(partida: Partida, region: string): void {
  if (mirada.partida !== partida.id) mirada = nueva(partida.id);
  mirada.region = region;
}

/** Lo que ha cambiado la población de cada región desde 2010 (tanto por uno). */
export function cambioDesde2010(
  pais: string,
  { territorio }: Pick<EstadoConTerritorio, 'territorio'>,
): Record<string, number> {
  const antes = regionesEn2010(pais);
  return Object.fromEntries(
    Object.entries(territorio.regiones).map(([id, { hab }]) => [
      id,
      antes[id] ? hab / antes[id] - 1 : 0,
    ]),
  );
}

/** «−100»: todo a las grandes ciudades. «Equilibrado», en el medio. */
export const textoReparto = (n: number): string => {
  const cien = Math.round(100 * n);
  if (cien === 0) return t(`${r}.reparto.equilibrado`);
  return t(`${r}.reparto.${cien < 0 ? 'ciudades' : 'regiones'}`, { n: Math.abs(cien) });
};

function lasCifras(estado: EstadoConTerritorio): HTMLElement {
  const { territorio } = estado;
  const { cohesion, base, semueven, planes } = territorio;
  const brecha = base.brecha > 0.01 ? brechaDe(territorio.regiones) / base.brecha - 1 : 0;
  return el(
    'ul',
    { class: 'gob__cifras poblacion__cifras' },
    cifra(
      t(`${r}.cifras.cohesion`),
      t(`${r}.sobreCien`, { n: Math.round(cohesion) }),
      Math.abs(cohesion - 50) < 2 ? undefined : tonoDe(cohesion - 50),
    ),
    cifra(
      t(`${r}.cifras.brecha`),
      cambioPorCiento(brecha),
      Math.abs(brecha) < 0.005 ? undefined : tonoDe(-brecha),
    ),
    cifra(t(`${r}.cifras.semueven`), corto(semueven)),
    cifra(t(`${r}.cifras.ciudades`), porCiento(parteUrbana(territorio))),
    cifra(t(`${r}.cifras.planes`), `${planes.length} / ${config.planes.maximo}`),
    cifra(t(`${r}.cifras.coste`), dinero(costeDeLosPlanes(estado))),
  );
}

// ── A dónde va la inversión ──

const FILAS_REPARTO: readonly FilaPrevista<PrevisionRegional>[] = [
  [
    'produccion',
    (p) => 100 * p.produccion,
    (n) => `${conSigno(Math.round(10 * n) / 10)} %`,
    enDecimas,
    1,
  ],
  ['brecha', (p) => 100 * p.brecha, (n) => String(Math.round(n)), enPorciento, -1],
  ['semueven', (p) => p.semueven, corto, enPorciento, -1],
  ['cohesion', (p) => p.cohesion, (n) => String(Math.round(n)), enDecimas, 1],
  ['popularidad', (p) => p.popularidad, conSigno, enDecimas, 1],
];

function elReparto(
  { partida, decidir }: OpcionesRegiones,
  estado: EstadoConTerritorio,
  alMover: (seMueve: boolean) => void,
  repintar: () => void,
): HTMLElement {
  const { objetivo, reparto } = estado.territorio;
  const prevision = (valor?: number): PrevisionRegional =>
    preverRegiones(
      estado,
      partida.fecha,
      ANIOS_REPARTO,
      valor === undefined ? {} : { reparto: valor },
    );
  const sin = prevision();
  const efecto = el('div', { class: 'migracion__efecto', 'aria-live': 'polite' });
  const probar = (): void => {
    const valor = mirada.reparto ?? objetivo;
    const cambia = Math.abs(valor - objetivo) >= 0.05;
    efecto.replaceChildren(
      tablaPrevision(`${r}.prevision`, FILAS_REPARTO, sin, cambia ? prevision(valor) : null, {
        sin: t(`${r}.reparto.ahora`),
        con: t(`${r}.reparto.nuevo`),
      }),
      nota(t(`${r}.reparto.dentroDe`, { n: ANIOS_REPARTO })),
      ...(cambia
        ? [
            el(
              'div',
              { class: 'gob__acciones' },
              boton(
                t(`${r}.reparto.aplicar`),
                () => {
                  delete mirada.reparto;
                  sonar('presupuestoAprobado');
                  decidir({ tipo: 'regiones', accion: { tipo: 'reparto', valor } });
                  repintar();
                },
                { class: 'boton boton--principal', 'data-foco': 'reparto-aplicar' },
              ),
              boton(
                t('juego.leyPoblacion.deshacer'),
                () => {
                  delete mirada.reparto;
                  sonar('pestana');
                  repintar();
                },
                { 'data-foco': 'reparto-deshacer' },
              ),
            ),
          ]
        : []),
    );
  };
  const mando = crearDeslizador({
    etiqueta: t(`${r}.reparto.palanca`),
    ayuda: t(`${r}.reparto.ayuda`),
    min: -100,
    max: 100,
    paso: 10,
    valor: Math.round(100 * (mirada.reparto ?? objetivo)),
    formato: (n) => textoReparto(n / 100),
    alCambiar: (n) => {
      alMover(true);
      mirada.reparto = n / 100;
    },
    alSoltar: () => {
      alMover(false);
      probar();
    },
  });
  mando.control.dataset.foco = 'reparto-palanca';
  probar();
  return el(
    'section',
    { class: 'banco__panel regiones__reparto', 'aria-label': t(`${r}.reparto.titulo`) },
    titulo(t(`${r}.reparto.titulo`)),
    el(
      'div',
      { class: 'poblacion__cuerpo' },
      el(
        'div',
        { class: 'migracion__palancas' },
        mando.elemento,
        el(
          'div',
          { class: 'regiones__extremos', 'aria-hidden': 'true' },
          el('span', {}, t(`${r}.reparto.extremoCiudades`)),
          el('span', {}, t(`${r}.reparto.extremoRegiones`)),
        ),
        Math.abs(objetivo - reparto) > 0.005
          ? nota(
              t(`${r}.reparto.enCamino`, { hoy: textoReparto(reparto), a: textoReparto(objetivo) }),
            )
          : null,
        el(
          'ul',
          { class: 'regiones__pros' },
          el('li', {}, t(`${r}.reparto.concentrar`)),
          el('li', {}, t(`${r}.reparto.repartir`)),
        ),
      ),
      efecto,
    ),
  );
}

// ── La región elegida y su plan ──

function lasDeLaRegion(estado: EstadoConTerritorio, pais: string, id: string): HTMLElement {
  const region = estado.territorio.regiones[id]!;
  const cambio = cambioDesde2010(pais, estado)[id]!;
  const alAnio = creceAlAnio(estado)[id]!;
  return el(
    'ul',
    { class: 'gob__cifras regiones__cifras' },
    cifra(t(`${r}.region.hab`), corto(region.hab)),
    cifra(t(`${r}.region.cambio`), cambioPorCiento(cambio), tonoDe(Math.round(1000 * cambio))),
    cifra(t(`${r}.region.alAnio`), cambioPorCiento(alAnio), tonoDe(Math.round(1000 * alAnio))),
    cifra(t(`${r}.region.renta`), porCiento(region.renta)),
    cifra(t(`${r}.region.paro`), porcentaje(100 * paroPorRegion(estado)[id]!)),
    cifra(t(`${r}.region.ciudades`), porCiento(region.urb)),
    cifra(t(`${r}.region.pib`), dolares(pibDeRegion(estado, id))),
  );
}

/** Sus hospitales, colegios, prisiones… (Fase 42), cada uno con el camino a su ministerio. */
function susEdificios(partida: Partida, estado: EstadoConTerritorio, id: string): HTMLElement[] {
  if (!conInfraestructuras(estado)) return [];
  return [
    el('h4', { class: 'regiones__plan' }, t('juego.infraestructuras.deLaRegion')),
    el(
      'ul',
      { class: 'infra__region' },
      ...TIPOS_INFRA.flatMap((tipo) => {
        const suya = porRegiones(estado, tipo).find((x) => x.region === id)!;
        // (De las centrales y de lo del gas, solo lo que hay.)
        if (INFRA[tipo].ministerio === 'energia' && !(suya.cap > 0)) return [];
        const b = el(
          'button',
          {
            type: 'button',
            'data-ir': `${elementoDeMinisterio(INFRA[tipo].ministerio)}/infraestructuras`,
            'data-tipo': tipo,
          },
          icono(ICONO_INFRA[tipo]),
          el('span', {}, `${nombreInfra(tipo)}: ${cantidadInfra(tipo, suya)}`),
          el(
            'span',
            {
              'data-tono': suya.llenas > 1.005 ? 'mal' : undefined,
              title: t('juego.infraestructuras.cifras.uso'),
            },
            porCiento(suya.llenas),
          ),
          barraDeEstado(suya.estado),
        );
        b.addEventListener('click', () =>
          esCentral(tipo) ? mirarCentral(partida, tipo, id) : mirarInfra(partida, tipo, id),
        );
        return [el('li', {}, b)];
      }),
    ),
  ];
}

function planEnMarcha(
  { partida, decidir }: OpcionesRegiones,
  estado: EstadoConTerritorio,
  plan: PlanRegional,
  repintar: () => void,
): HTMLElement[] {
  const { hab, renta } = estado.territorio.regiones[plan.region]!;
  const [desde, ahora, hasta] = [plan.desde, partida.fecha, plan.hasta].map(Date.parse) as [
    number,
    number,
    number,
  ];
  const barra = el('span', { class: 'regiones__avance' }, el('i', {}));
  barra.style.setProperty('--parte', String(Math.min(1, (ahora - desde) / (hasta - desde))));
  const accion: AccionRegional = { tipo: 'retirarPlan', region: plan.region };
  return [
    el(
      'p',
      { class: 'regiones__enMarcha' },
      el('strong', {}, t(`${r}.plan.tamanos.${plan.tamano}`)),
      ` ${t(`${r}.plan.hasta`, { fecha: formatearFechaLarga(plan.hasta) })}`,
    ),
    barra,
    el(
      'ul',
      { class: 'gob__cifras regiones__cifras' },
      cifra(t(`${r}.plan.gastado`), dolares(plan.gastado)),
      cifra(
        t(`${r}.plan.ganaRenta`),
        cambioPorCiento(renta / plan.de.renta - 1),
        tonoDe(renta - plan.de.renta),
      ),
      cifra(t(`${r}.plan.ganaHab`), enPersonas(hab - plan.de.hab), tonoDe(hab - plan.de.hab)),
    ),
    el(
      'div',
      { class: 'gob__acciones' },
      boton(
        t(`${r}.plan.retirar`, { puntos: conSigno(-config.planes.cancelar) }),
        () => {
          sonar('deseleccionar');
          decidir({ tipo: 'regiones', accion });
          repintar();
        },
        { 'data-foco': 'plan-retirar' },
      ),
    ),
  ];
}

type PrevisionPlan = { hab: number; renta: number; gasto: number; popularidad: number };
const FILAS_PLAN: readonly FilaPrevista<PrevisionPlan>[] = [
  ['hab', (p) => p.hab, corto, enPersonas, 1],
  ['renta', (p) => 100 * p.renta, (n) => `${Math.round(n)} %`, enDecimas, 1],
  ['gasto', (p) => p.gasto, dinero, masDinero, -1],
  ['popularidad', (p) => p.popularidad, conSigno, enDecimas, 1],
];

function planNuevo(
  { partida, decidir }: OpcionesRegiones,
  estado: EstadoConTerritorio,
  region: string,
  repintar: () => void,
): HTMLElement[] {
  const impide = impedimentoPlan(estado, region);
  if (impide) return [nota(t(`${r}.plan.impide.${impide}`, { n: config.planes.maximo }))];
  const prevision = (tamano?: TamanoPlan): PrevisionPlan => {
    const p = preverRegiones(
      estado,
      partida.fecha,
      ANIOS_PLAN,
      tamano ? { plan: { region, tamano } } : {},
    );
    const { hab, renta } = p.regiones[region]!;
    return { hab, renta, gasto: p.gasto, popularidad: p.popularidad };
  };
  const { tamano } = mirada;
  const aprovecha = loQueSeAprovecha(estado);
  return [
    el(
      'div',
      { class: 'regiones__tamanos', role: 'group', 'aria-label': t(`${r}.plan.tamano`) },
      ...TAMANOS_PLAN.map((id) => {
        const b = el(
          'button',
          {
            type: 'button',
            class: 'regiones__tamano',
            'aria-pressed': String(id === tamano),
            'data-foco': `plan-${id}`,
          },
          el('strong', {}, t(`${r}.plan.tamanos.${id}`)),
          el(
            'span',
            {},
            t(`${r}.plan.alAnio`, { dinero: dolares(costeDelPlan(estado, region, id)) }),
          ),
        );
        b.addEventListener('click', () => {
          sonar('boton');
          mirada.tamano = id;
          repintar();
        });
        return b;
      }),
    ),
    tablaPrevision(`${r}.previsionPlan`, FILAS_PLAN, prevision(), prevision(tamano), {
      sin: t(`${r}.plan.sin`),
      con: t(`${r}.plan.con`),
    }),
    nota(
      `${t(`${r}.plan.dentroDe`, { n: ANIOS_PLAN })} ${t(`${r}.plan.aprovecha`, { parte: porCiento(aprovecha) })}`,
    ),
    el(
      'div',
      { class: 'gob__acciones' },
      boton(
        t(`${r}.plan.aprobar`, { region: nombreRegion(region) }),
        () => {
          sonar('planRegional');
          decidir({ tipo: 'regiones', accion: { tipo: 'plan', region, tamano } });
          repintar();
        },
        { class: 'boton boton--principal', 'data-foco': 'plan-aprobar' },
      ),
    ),
  ];
}

// ── La tabla ──

function laTabla(
  estado: EstadoConTerritorio,
  pais: string,
  elegir: (region: string) => void,
  repintar: () => void,
): HTMLElement {
  const cambio = cambioDesde2010(pais, estado);
  const paro = paroPorRegion(estado);
  const { regiones, planes } = estado.territorio;
  const valor: Record<Exclude<Columna, 'nombre'>, (id: string) => number> = {
    hab: (id) => regiones[id]!.hab,
    cambio: (id) => cambio[id]!,
    renta: (id) => regiones[id]!.renta,
    paro: (id) => paro[id]!,
  };
  const { orden } = mirada;
  const ids = Object.keys(regiones).sort((a, b) =>
    orden === 'nombre'
      ? nombreRegion(a).localeCompare(nombreRegion(b), 'es')
      : valor[orden](b) - valor[orden](a),
  );
  const columnas: readonly Columna[] = ['nombre', 'hab', 'cambio', 'renta', 'paro'];
  return el(
    'div',
    { class: 'regiones__tabla' },
    el(
      'table',
      { class: 'banco__tabla' },
      el(
        'thead',
        {},
        el(
          'tr',
          {},
          ...columnas.map((columna) =>
            el(
              'th',
              { scope: 'col', 'aria-sort': columna === orden ? 'descending' : 'none' },
              boton(
                t(`${r}.tabla.${columna}`),
                () => {
                  sonar('pestana');
                  mirada.orden = columna;
                  repintar();
                },
                { class: 'regiones__orden', 'data-foco': `orden-${columna}` },
              ),
            ),
          ),
        ),
      ),
      el(
        'tbody',
        {},
        ...ids.map((id) => {
          const plan = planes.some(({ region }) => region === id);
          return el(
            'tr',
            { 'data-region': id, ...(id === mirada.region ? { 'data-elegida': '' } : {}) },
            el(
              'th',
              { scope: 'row' },
              boton(nombreRegion(id), () => elegir(id), {
                class: 'regiones__nombre',
                'data-foco': `region-${id}`,
              }),
              plan ? el('small', {}, t(`${r}.tabla.conPlan`)) : null,
            ),
            el('td', {}, enteros(regiones[id]!.hab)),
            el(
              'td',
              { 'data-tono': tonoDe(Math.round(1000 * cambio[id]!)) ?? 'igual' },
              cambioPorCiento(cambio[id]!),
            ),
            el('td', {}, porCiento(regiones[id]!.renta)),
            el('td', {}, porcentaje(100 * paro[id]!)),
          );
        }),
      ),
    ),
  );
}

// ── La vista ──

/** Las de todo el país: las cifras, el mapa, el reparto de la inversión y la tabla. */
export const vistaRegiones = (opciones: OpcionesRegiones): VistaRefrescable =>
  crear(opciones, opciones.verRegion ? 'todas' : 'junto');
/** Una región: cómo le va y sus edificios. */
export const vistaRegion = (opciones: OpcionesRegiones): VistaRefrescable => crear(opciones, 'una');
/** El plan de una región: el que hay en marcha, o uno nuevo. */
export const vistaPlanRegional = (opciones: OpcionesRegiones): VistaRefrescable =>
  crear(opciones, 'plan');

function crear(
  opciones: OpcionesRegiones,
  que: 'todas' | 'una' | 'plan' | 'junto',
): VistaRefrescable {
  const { partida, lugares } = opciones;
  const pais = partida.jugador.paisId;
  if (mirada.partida !== partida.id) mirada = nueva(partida.id);
  let seMueve = false;
  const cine: Cine = { pasando: null };
  const vista = crearVista('banco poblacion regiones', (elemento) => {
    // (Ni mientras pasan los años en el mapa.)
    if (seMueve || cine.pasando) return;
    const estado = partida.paises[pais];
    if (!conTerritorio(estado)) {
      elemento.replaceChildren(nota(t(`${r}.sinRegiones`)));
      return;
    }
    // (Al tocar algo, los años dejan de pasar.)
    const repintar = (): void => {
      if (cine.pasando) clearTimeout(cine.pasando);
      cine.pasando = null;
      vista.actualizar();
    };
    const region = regionMirada(partida);
    const elegir = (id: string): void => {
      mirada.region = id;
      if (que === 'todas') return opciones.verRegion!();
      repintar();
      avisarLineas();
    };
    const plan = estado.territorio.planes.find((p) => p.region === region);
    const suPlan = (): HTMLElement[] =>
      plan
        ? planEnMarcha(opciones, estado, plan, repintar)
        : planNuevo(opciones, estado, region, repintar);
    if (que === 'plan') {
      elemento.replaceChildren(
        el(
          'section',
          { class: 'banco__panel regiones__region' },
          titulo(t(`${r}.plan.titulo`)),
          ...suPlan(),
        ),
      );
      return;
    }
    const mapa = elMapa(opciones, estado, pais, elegir, repintar, cine, que !== 'todas');
    const suya = (): HTMLElement =>
      el(
        'div',
        { class: 'regiones__region' },
        titulo(nombreRegion(region)),
        lasDeLaRegion(estado, pais, region),
        ...susEdificios(partida, estado, region),
        ...(que === 'una'
          ? []
          : [el('h4', { class: 'regiones__plan' }, t(`${r}.plan.titulo`)), ...suPlan()]),
      );
    elemento.replaceChildren(
      ...(que === 'una' ? [] : [lasCifras(estado)]),
      el(
        'section',
        { class: 'banco__panel', 'aria-label': t(`${r}.mapa.titulo`) },
        que === 'todas'
          ? mapa
          : el(
              'div',
              { class: 'poblacion__cuerpo' },
              ...(que === 'una' ? [suya(), mapa] : [mapa, suya()]),
            ),
      ),
      ...(que === 'una'
        ? []
        : [
            elReparto(opciones, estado, (mueve) => (seMueve = mueve), repintar),
            el(
              'section',
              { class: 'banco__panel', 'aria-label': t(`${r}.tabla.titulo`) },
              titulo(t(`${r}.tabla.titulo`), Object.keys(estado.territorio.regiones).length),
              laTabla(estado, pais, elegir, repintar),
            ),
          ]),
    );
  });
  if (!lugares.lugares) lugares.pedir().then(vista.actualizar, () => undefined);
  return vista;
}

/** «Ver diez años»: lo que se ve pasar y lo que dura cada año (milisegundos). */
const ANIOS_CINE = 10;
const DURA_ANIO = 650;
interface Cine {
  pasando: ReturnType<typeof setTimeout> | null;
}

/** El botón que hace pasar diez años en el mapa, con la inversión como está en la palanca. */
function botonCine(
  estado: EstadoConTerritorio,
  pais: string,
  fecha: string,
  mapa: MapaDeRegiones,
  cine: Cine,
  repintar: () => void,
): HTMLElement {
  const boton = el('button', { type: 'button', class: 'poblacion__cine', 'data-foco': 'cine' });
  const poner = (ico: 'seguir' | 'pausa', texto: string): void =>
    boton.replaceChildren(icono(ico), texto);
  poner('seguir', t(`${r}.mapa.reproducir`));
  const parar = (): void => {
    if (cine.pasando) clearTimeout(cine.pasando);
    cine.pasando = null;
  };
  boton.addEventListener('click', () => {
    if (cine.pasando) {
      parar();
      sonar('pestana');
      return repintar();
    }
    const { reparto } = mirada;
    const anios: Record<string, number>[] = [];
    preverRegiones(
      estado,
      fecha,
      ANIOS_CINE,
      reparto === undefined ? {} : { reparto },
      (_, regiones) => {
        const cambio = cambioDesde2010(pais, { territorio: { ...estado.territorio, regiones } });
        anios.push(Object.fromEntries(Object.entries(cambio).map(([id, n]) => [id, 100 * n])));
      },
    );
    let i = 0;
    const siguiente = (): void => {
      if (!mapa.elemento.isConnected) return parar();
      const valores = anios[i];
      if (!valores) {
        parar();
        return repintar();
      }
      mapa.poner(valores);
      sonar('pasaAnio');
      i++;
      poner('pausa', String(Number(fecha.slice(0, 4)) + i));
      // (El último año se queda un rato a la vista.)
      cine.pasando = setTimeout(siguiente, i === anios.length ? 5 * DURA_ANIO : DURA_ANIO);
    };
    siguiente();
  });
  return boton;
}

function elMapa(
  { partida, lugares: { lugares }, verEnElMapa }: OpcionesRegiones,
  estado: EstadoConTerritorio,
  pais: string,
  elegir: (region: string) => void,
  repintar: () => void,
  cine: Cine,
  conElegida: boolean,
): HTMLElement {
  const { que } = mirada;
  const region = conElegida ? mirada.region : undefined;
  const { regiones } = estado.territorio;
  const suyos = (valor: (id: string) => number): Record<string, number> =>
    Object.fromEntries(Object.keys(regiones).map((id) => [id, valor(id)]));
  const cambio = cambioDesde2010(pais, estado);
  const paro = paroPorRegion(estado);
  const mapa =
    lugares &&
    mapaDeRegiones({
      lugares,
      que,
      valores: suyos((id) =>
        que === 'cambio'
          ? 100 * cambio[id]!
          : que === 'renta'
            ? regiones[id]!.renta
            : 100 * paro[id]!,
      ),
      texto: (n) =>
        t(`${r}.mapa.${que}.dato`, {
          n:
            que === 'cambio'
              ? conSigno(Math.round(10 * n) / 10)
              : que === 'renta'
                ? Math.round(100 * n)
                : porcentaje(n),
        }),
      elegida: region,
      alElegir: elegir,
      ...(que === 'cambio' ? { caminos: flujosEntreRegiones(estado, CAMINOS) } : {}),
    });
  return el(
    'div',
    { class: 'lugar regiones__mapa' },
    el(
      'div',
      { class: 'regiones__que', role: 'group', 'aria-label': t(`${r}.mapa.que`) },
      ...QUE_SE_MIRA.map((id) =>
        boton(
          t(`${r}.mapa.${id}.nombre`),
          () => {
            sonar('pestana');
            mirada.que = id;
            repintar();
          },
          {
            class: 'regiones__opcion',
            'aria-pressed': String(id === que),
            'data-foco': `que-${id}`,
          },
        ),
      ),
    ),
    mapa?.elemento ?? (lugares ? null : nota(t(`${r}.mapa.cargando`))),
    que === 'cambio' && mapa
      ? el(
          'div',
          { class: 'regiones__ver' },
          botonCine(estado, pais, partida.fecha, mapa, cine, repintar),
          verEnElMapa
            ? boton(t(`${r}.mapa.enElMapa`), verEnElMapa, {
                class: 'poblacion__cine',
                'data-foco': 'ver-en-el-mapa',
              })
            : null,
          nota(
            mirada.reparto === undefined
              ? t(`${r}.mapa.caminos`)
              : t(`${r}.mapa.conPalanca`, { reparto: textoReparto(mirada.reparto) }),
          ),
        )
      : null,
  );
}
