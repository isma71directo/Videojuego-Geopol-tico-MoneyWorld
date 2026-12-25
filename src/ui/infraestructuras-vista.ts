/**
 * La pestaña «Infraestructuras» de un ministerio (tarea f42-t2): cuántos hospitales, colegios, universidades,
 * prisiones o comisarías hay en cada región, cuánto se usan y cómo están; lo que se gasta en conservarlos,
 * con lo que se prevé, y las reparaciones de cada región.
 */
import { icono } from '../av/iconos';
import { dolares, enteros } from '../compartido/formato';
import { t } from '../i18n';
import config from '../sim/config/infraestructuras.json';
import {
  gustoDeReparar,
  preverInfraestructuras,
  type EstadoInfra,
  type PrevisionInfra,
} from '../sim/decidir-infraestructuras';
import type { AccionGobierno } from '../sim/gobierno';
import {
  conInfraestructuras,
  costeDeConservar,
  costeDeReparar,
  empleosDe,
  impedimentoReparar,
  INFRA,
  porRegiones,
  puntosDeEdificios,
  resumenDe,
  tiposDe,
  type InfraRegional,
  type TipoInfra,
} from '../sim/infraestructuras';
import type { Partida } from '../sim/partida';
import type { Ministerio } from '../sim/presupuesto';
import { nombreRegion } from '../sim/regiones';
import { crearDeslizador } from './componentes/deslizador';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import { boton, botonesDePartes, cifra, nota, porCiento, titulo, tonoDe } from './gobierno-piezas';
import { conSigno, nombrePais } from './hechos-vista';
import { dinero } from './ley-poblacion';
import { ICONO_INFRA, nombreInfra, unidadInfra } from './nombres-infraestructuras';
import { nombreMinisterio } from './nombres-gobierno';
import { tablaDeAnios, type FilaDeAnios } from './prevision-anios';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/banco-central.css';
import './estilos/gobierno.css';
import './estilos/poblacion.css';
import './estilos/regiones.css';
import './estilos/sanidad.css';
import './estilos/infraestructuras.css';

const v = 'juego.infraestructuras';
const ANIOS = [5, 10, 20] as const;
const O = config.reparar;

export interface OpcionesInfra {
  partida: Partida;
  decidir: (accion: AccionGobierno) => void;
}

type Columna = 'nombre' | 'uso' | 'estado';
/** Lo que se está mirando y probando de cada ministerio, y en qué partida. */
interface Mirada {
  partida: string;
  tipo: Partial<Record<Ministerio, TipoInfra>>;
  conserva: Partial<Record<TipoInfra, number>>;
  region?: string;
  orden: Columna;
}
const nueva = (partida: string): Mirada => ({
  partida,
  tipo: {},
  conserva: {},
  orden: 'estado',
});
let mirada: Mirada = nueva('');

/** Al llegar desde otra pantalla: qué tipo se enseña, y de qué región. */
export function mirarInfra(partida: Partida, tipo: TipoInfra, region?: string): void {
  if (mirada.partida !== partida.id) mirada = nueva(partida.id);
  mirada.tipo[INFRA[tipo].ministerio] = tipo;
  if (region) mirada.region = region;
}

const nombreZona = (region: string, partida: Partida): string =>
  region ? nombreRegion(region) : nombrePais(partida.jugador.paisId);

/** Cómo están, en una palabra: de 0 a 100. */
export const NIVELES_ESTADO = ['ruina', 'malo', 'regular', 'bueno'] as const;
export type NivelEstado = (typeof NIVELES_ESTADO)[number];
export const nivelDelEstado = (n: number): NivelEstado =>
  n < 35 ? 'ruina' : n < config.cabe.desde ? 'malo' : n < 65 ? 'regular' : 'bueno';

/** Una barra de 0 a 100 con su número. */
export function barraDeEstado(estado: number): HTMLElement {
  const barra = el('i', {});
  barra.style.setProperty('--parte', `${Math.round(estado)}%`);
  const nivel = nivelDelEstado(estado);
  return el(
    'span',
    {
      class: 'infra__estado',
      'data-nivel': nivel,
      title: t(`${v}.niveles.${nivel}`),
    },
    barra,
    el('b', {}, String(Math.round(estado))),
  );
}

// ── La conservación ──

interface Dentro {
  estado: number;
  abiertas: number;
  llenas: number;
  servicio: number;
  coste: number;
}
const filas = (): FilaDeAnios<Dentro>[] => [
  ['estado', (p) => p.estado, (n) => String(Math.round(n)), 1, 0.5],
  ['abiertas', (p) => p.abiertas, enteros, 1, 1],
  ['llenas', (p) => 100 * p.llenas, (n) => `${Math.round(n)} %`, -1, 0.5],
  ['servicio', (p) => p.servicio, (n) => conSigno(Math.round(10 * n) / 10), 1, 0.05],
  ['coste', (p) => p.coste, dolares, -1, 1e5],
];

function laConservacion(
  { decidir }: OpcionesInfra,
  estado: EstadoInfra,
  tipo: TipoInfra,
  alMover: (seMueve: boolean) => void,
  repintar: () => void,
): HTMLElement {
  const { ministerio } = INFRA[tipo];
  const ahora = estado.infraestructuras.conserva[tipo];
  const de = (p: PrevisionInfra): Dentro => ({
    ...p.tipos[tipo],
    servicio: p.servicio(ministerio),
  });
  const prever = (n?: number): Dentro[] =>
    preverInfraestructuras(estado, n === undefined ? {} : { conserva: { [tipo]: n } }, ANIOS).map(
      de,
    );
  const iguales = prever();
  const hoy: Dentro = {
    ...resumenDe(estado, tipo),
    servicio: puntosDeEdificios(estado, ministerio),
    coste: costeDeConservar(estado, tipo),
  };
  const efecto = el('div', { class: 'infra__efecto', 'aria-live': 'polite' });
  const probar = (): void => {
    const valor = mirada.conserva[tipo] ?? ahora;
    const cambia = Math.abs(valor - ahora) > 0.01;
    efecto.replaceChildren(
      tablaDeAnios({
        v: `${v}.prevision`,
        anios: ANIOS,
        filas: filas(),
        hoy: cambia ? { ...hoy, coste: costeDeConservar(estado, tipo, valor) } : hoy,
        previstos: cambia ? prever(valor) : iguales,
        iguales: cambia ? iguales : null,
      }),
      ...(cambia
        ? [
            el(
              'div',
              { class: 'gob__acciones' },
              boton(
                t(`${v}.conservar.aplicar`),
                () => {
                  delete mirada.conserva[tipo];
                  sonar('presupuestoAprobado');
                  decidir({
                    tipo: 'infraestructuras',
                    accion: { tipo: 'conservar', cambio: { [tipo]: valor } },
                  });
                  repintar();
                },
                { class: 'boton boton--principal', 'data-foco': 'conservar-aplicar' },
              ),
              boton(
                t('juego.leyPoblacion.deshacer'),
                () => {
                  delete mirada.conserva[tipo];
                  sonar('pestana');
                  repintar();
                },
                { 'data-foco': 'conservar-deshacer' },
              ),
            ),
          ]
        : [nota(t(`${v}.conservar.nota`))]),
    );
  };
  const { min, max, paso } = config.conserva;
  const mando = crearDeslizador({
    etiqueta: t(`${v}.conservar.palanca`, { tipo: nombreInfra(tipo).toLowerCase() }),
    ayuda: t(`${v}.conservar.ayuda`, { dinero: dolares(costeDeConservar(estado, tipo, 0.1)) }),
    min: 100 * min,
    max: 100 * max,
    paso: 100 * paso,
    valor: Math.round(100 * (mirada.conserva[tipo] ?? ahora)),
    formato: (n) => (n === 100 ? t(`${v}.conservar.como2010`) : `${n} %`),
    alCambiar: (n) => {
      alMover(true);
      mirada.conserva[tipo] = n / 100;
    },
    alSoltar: () => {
      alMover(false);
      probar();
    },
  });
  mando.control.dataset.foco = `conservar-${tipo}`;
  probar();
  return el(
    'section',
    { class: 'banco__panel', 'aria-label': t(`${v}.conservar.titulo`) },
    titulo(t(`${v}.conservar.titulo`)),
    mando.elemento,
    efecto,
  );
}

// ── Las regiones ──

/** Las que se pueden reparar ya, de la que está peor a la que está mejor. */
const peores = (estado: EstadoInfra, tipo: TipoInfra): InfraRegional[] => {
  const { ministerio } = INFRA[tipo];
  const libres =
    O.maximo -
    estado.infraestructuras.obras.filter((o) => INFRA[o.tipo].ministerio === ministerio).length;
  return porRegiones(estado, tipo)
    .filter((r) => !impedimentoReparar(estado, tipo, r.region))
    .sort((a, b) => a.estado - b.estado)
    .slice(0, Math.max(0, libres));
};

function reparar({ decidir }: OpcionesInfra, tipo: TipoInfra, regiones: readonly string[]): void {
  sonar('accionPrograma');
  for (const region of regiones) {
    decidir({ tipo: 'infraestructuras', accion: { tipo: 'reparar', que: tipo, region } });
  }
}

/** Lo que cambia al reparar las de una región, con su botón. */
function laReparacion(
  opciones: OpcionesInfra,
  estado: EstadoInfra,
  tipo: TipoInfra,
  suya: InfraRegional,
  repintar: () => void,
): HTMLElement[] {
  const { obra, region } = suya;
  if (obra) {
    const barra = el('span', { class: 'regiones__avance' }, el('i', {}));
    barra.style.setProperty('--parte', String(1 - obra.quedan / obra.meses));
    return [
      barra,
      el(
        'ul',
        { class: 'gob__cifras' },
        cifra(t(`${v}.reparar.quedan`), t(`${v}.meses`, { n: String(obra.quedan) })),
        cifra(t(`${v}.reparar.gastado`), `${dolares(obra.gastado)} / ${dolares(obra.coste)}`),
        cifra(
          t(`${v}.reparar.empleos`),
          enteros(empleosDe(estado, (12 * obra.coste) / obra.meses)),
        ),
      ),
    ];
  }
  const impide = impedimentoReparar(estado, tipo, region);
  if (impide) return [nota(t(`${v}.reparar.impide.${impide}`, { n: String(O.maximo) }))];
  const { coste, meses } = costeDeReparar(estado, tipo, region);
  const [alEmpezar, alAcabar] = gustoDeReparar(estado, tipo, region);
  return [
    el(
      'ul',
      { class: 'gob__cifras' },
      cifra(t(`${v}.reparar.coste`), dolares(coste)),
      cifra(t(`${v}.reparar.dura`), t(`${v}.meses`, { n: String(meses) })),
      cifra(t(`${v}.reparar.estado`), `${Math.round(suya.estado)} → ${O.deja}`, 'bien'),
      cifra(t(`${v}.reparar.empleos`), enteros(empleosDe(estado, (12 * coste) / meses))),
      cifra(
        t(`${v}.reparar.popularidad`),
        conSigno(Math.round(10 * (alEmpezar + alAcabar)) / 10),
        tonoDe(alEmpezar + alAcabar),
      ),
    ),
    nota(t(`${v}.reparar.nota`, { parte: porCiento(O.cierra) })),
    el(
      'div',
      { class: 'gob__acciones' },
      boton(
        t(`${v}.reparar.empezar`),
        () => {
          reparar(opciones, tipo, [region]);
          repintar();
        },
        { class: 'boton boton--principal', 'data-foco': 'reparar-empezar' },
      ),
    ),
  ];
}

function lasRegiones(
  opciones: OpcionesInfra,
  estado: EstadoInfra,
  tipo: TipoInfra,
  repintar: () => void,
): HTMLElement {
  const { partida } = opciones;
  const { orden } = mirada;
  const filasDe = porRegiones(estado, tipo).sort((a, b) =>
    orden === 'nombre'
      ? nombreZona(a.region, partida).localeCompare(nombreZona(b.region, partida), 'es')
      : orden === 'uso'
        ? b.llenas - a.llenas
        : a.estado - b.estado,
  );
  const lista = peores(estado, tipo);
  const total = lista.reduce((n, r) => n + costeDeReparar(estado, tipo, r.region).coste, 0);
  const columnas: readonly Columna[] = ['nombre', 'uso', 'estado'];
  return el(
    'section',
    { class: 'banco__panel', 'aria-label': t(`${v}.regiones.titulo`) },
    titulo(t(`${v}.regiones.titulo`), filasDe.length),
    lista.length > 1
      ? el(
          'div',
          { class: 'gob__acciones' },
          boton(
            t(`${v}.regiones.peores`, { n: String(lista.length), dinero: dolares(total) }),
            () => {
              reparar(
                opciones,
                tipo,
                lista.map((r) => r.region),
              );
              repintar();
            },
            { 'data-foco': 'reparar-peores' },
          ),
        )
      : null,
    el(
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
            ...columnas.map((columna) =>
              el(
                'th',
                { scope: 'col', 'aria-sort': columna === orden ? 'descending' : 'none' },
                boton(
                  t(`${v}.regiones.${columna}`),
                  () => {
                    sonar('pestana');
                    mirada.orden = columna;
                    repintar();
                  },
                  { class: 'regiones__orden', 'data-foco': `infra-orden-${columna}` },
                ),
              ),
            ),
            el('th', { scope: 'col' }, t(`${v}.regiones.obras`)),
          ),
        ),
        el(
          'tbody',
          {},
          ...filasDe.flatMap((r) => {
            const elegida = mirada.region === r.region;
            const abrir = (): void => {
              sonar('boton');
              if (elegida) delete mirada.region;
              else mirada.region = r.region;
              repintar();
            };
            const impide = impedimentoReparar(estado, tipo, r.region);
            const fila = el(
              'tr',
              { 'data-region': r.region, ...(elegida ? { 'data-elegida': '' } : {}) },
              el(
                'th',
                { scope: 'row' },
                boton(nombreZona(r.region, partida), abrir, {
                  class: 'regiones__nombre',
                  'aria-expanded': String(elegida),
                  'data-foco': `infra-${r.region}`,
                }),
                el(
                  'small',
                  {},
                  t(`${v}.regiones.tiene`, {
                    n: enteros(r.edificios),
                    cap: enteros(r.abiertas),
                    unidad: unidadInfra(tipo),
                  }),
                ),
              ),
              el('td', { 'data-tono': r.llenas > 1.005 ? 'mal' : undefined }, porCiento(r.llenas)),
              el('td', {}, barraDeEstado(r.estado)),
              el(
                'td',
                {},
                r.obra
                  ? el(
                      'span',
                      { class: 'infra__obra' },
                      icono('grua'),
                      t(`${v}.mesesCorto`, { n: String(r.obra.quedan) }),
                    )
                  : boton(
                      impide === 'bien'
                        ? t(`${v}.regiones.bien`)
                        : dinero(costeDeReparar(estado, tipo, r.region).coste),
                      abrir,
                      {
                        class: 'boton infra__reparar',
                        'data-foco': `reparar-${r.region}`,
                        ...(impide ? { disabled: '' } : {}),
                        title: t(`${v}.regiones.reparar`),
                      },
                    ),
              ),
            );
            if (!elegida) return [fila];
            return [
              fila,
              el(
                'tr',
                { class: 'infra__detalle' },
                el('td', { colspan: '4' }, ...laReparacion(opciones, estado, tipo, r, repintar)),
              ),
            ];
          }),
        ),
      ),
    ),
  );
}

// ── La vista ──

export function vistaInfraestructuras(
  opciones: OpcionesInfra,
  ministerio: Ministerio,
): VistaRefrescable {
  const { partida } = opciones;
  if (mirada.partida !== partida.id) mirada = nueva(partida.id);
  const tipos = tiposDe(ministerio);
  let seMueve = false;
  const vista = crearVista('banco poblacion infra', (elemento) => {
    if (seMueve) return;
    const estado = partida.paises[partida.jugador.paisId];
    if (!conInfraestructuras(estado) || tipos.length === 0) {
      elemento.replaceChildren(nota(t(`${v}.sinDatos`)));
      return;
    }
    const repintar = (): void => vista.actualizar();
    const tipo = mirada.tipo[ministerio] ?? tipos[0]!;
    const r = resumenDe(estado, tipo);
    const base = estado.infraestructuras.base[tipo];
    const puntosServicio = puntosDeEdificios(estado, ministerio);
    elemento.replaceChildren(
      ...(tipos.length > 1
        ? [
            botonesDePartes(
              Object.fromEntries(tipos.map((x) => [x, ICONO_INFRA[x]])) as Record<
                TipoInfra,
                (typeof ICONO_INFRA)[TipoInfra]
              >,
              tipo,
              { etiqueta: t(`${v}.cuales`), de: nombreInfra },
              (elegido) => {
                sonar('pestana');
                mirada.tipo[ministerio] = elegido;
                delete mirada.region;
                repintar();
              },
            ),
          ]
        : []),
      el(
        'div',
        { class: 'infra__cabecera' },
        icono(ICONO_INFRA[tipo]),
        el(
          'ul',
          { class: 'gob__cifras poblacion__cifras' },
          cifra(nombreInfra(tipo), enteros(r.edificios)),
          cifra(t(`${v}.cifras.${tipo}`), enteros(r.abiertas)),
          cifra(
            t(`${v}.cifras.uso`),
            porCiento(r.llenas),
            r.llenas > Math.max(1, base.llenas) + 0.01 ? 'mal' : undefined,
          ),
          cifra(
            t(`${v}.cifras.estado`),
            t('juego.regiones.sobreCien', { n: Math.round(r.estado) }),
            Math.abs(r.estado - base.estado) < 1 ? undefined : tonoDe(r.estado - base.estado),
          ),
          cifra(t(`${v}.cifras.obras`), String(r.obras)),
          cifra(
            t(`${v}.cifras.servicio`, { ministerio: nombreMinisterio(ministerio) }),
            conSigno(puntosServicio),
            tonoDe(puntosServicio),
          ),
        ),
      ),
      laConservacion(opciones, estado, tipo, (mueve) => (seMueve = mueve), repintar),
      lasRegiones(opciones, estado, tipo, repintar),
      nota(t(`${v}.comoFunciona`, { n: String(config.cabe.desde) })),
    );
  });
  return vista;
}
