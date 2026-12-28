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
  preverInfraestructuras,
  type EstadoInfra,
  type PrevisionInfra,
} from '../sim/decidir-infraestructuras';
import type { AccionGobierno } from '../sim/gobierno';
import {
  conInfraestructuras,
  costeDeConservar,
  costeDeReparar,
  impedimentoReparar,
  INFRA,
  mesesQueFaltan,
  porRegiones,
  puntosDeEdificios,
  resumenDe,
  tiposDe,
  type InfraRegional,
  type ObraInfra,
  type TipoInfra,
} from '../sim/infraestructuras';
import type { Partida } from '../sim/partida';
import type { Ministerio } from '../sim/presupuesto';
import { crearDeslizador } from './componentes/deslizador';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import { boton, botonesDePartes, cifra, nota, porCiento, titulo, tonoDe } from './gobierno-piezas';
import { conSigno } from './hechos-vista';
import { cantidadInfra, ICONO_INFRA, nombreInfra, unidadInfra } from './nombres-infraestructuras';
import { nombreMinisterio } from './nombres-gobierno';
import { nombreZona } from './obras-piezas';
import { pedirObra, situacionDe, tarjetaDeObra } from './obras-vista';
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
  sonar('obraEmpieza');
  for (const region of regiones) {
    decidir({ tipo: 'infraestructuras', accion: { tipo: 'reparar', que: tipo, region } });
  }
}

/** «14 meses», o que espera su turno. */
function loQueLeFalta(estado: EstadoInfra, obra: ObraInfra): string {
  const n = mesesQueFaltan(estado, obra);
  return n === null
    ? t(`juego.obras.situaciones.${situacionDe(estado, obra)}`)
    : t(`${v}.mesesCorto`, { n: String(n) });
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
                  INFRA[tipo].red
                    ? cantidadInfra(tipo, r)
                    : t(`${v}.regiones.tiene`, {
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
                      loQueLeFalta(estado, r.obra),
                    )
                  : boton(t(`${v}.regiones.${elegida ? 'cerrar' : 'elegir'}`), abrir, {
                      class: 'boton infra__reparar',
                      'data-foco': `obras-${r.region}`,
                    }),
              ),
            );
            if (!elegida) return [fila];
            return [
              fila,
              el(
                'tr',
                { class: 'infra__detalle' },
                el(
                  'td',
                  { colspan: '4' },
                  ...(r.obra
                    ? [tarjetaDeObra(opciones, estado, r.obra, repintar, { conRegion: false })]
                    : pedirObra(opciones, estado, tipo, r, repintar)),
                ),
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
          ...(INFRA[tipo].red ? [] : [cifra(nombreInfra(tipo), enteros(r.edificios))]),
          cifra(
            t(`${v}.cifras.${tipo}`),
            INFRA[tipo].red ? cantidadInfra(tipo, r) : enteros(r.abiertas),
          ),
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
