/**
 * Economía › Recursos › Minas (Fase 50), y lo mismo en el Ministerio de Industria: los dieciocho recursos del país en
 * una lista y, del que se elija, cuánto se saca, dónde está, quién más lo tiene y lo que se puede hacer en cada región:
 * abrir una mina, buscar yacimientos o cerrar las que hay.
 */
import { icono, type NombreIcono } from '../av/iconos';
import type { Efecto } from '../av/sonido';
import { dolares, enteros } from '../compartido/formato';
import { t } from '../i18n';
import { pibNominal } from '../sim/economia';
import {
  cambioDeRecursos,
  condicionesDeBusca,
  condicionesDeCierre,
  condicionesDeMina,
  condicionesDeRecursos,
  fotoDeRecursos,
  impedimentoBusca,
  impedimentoMina,
  nivelesDeRecursos,
  preverRecursos,
  type AccionRecursos,
  type PrevisionRecursos,
} from '../sim/decidir-recursos';
import { zonasDe } from '../sim/infraestructuras';
import { empujeDe } from '../sim/mercado-recursos';
import type { EstadoPais, Partida } from '../sim/partida';
import {
  ambienteDeRecursos,
  conRecursos,
  valorDeMinas,
  type ConRecursos,
  type NivelRitmo,
  type Tamano,
} from '../sim/recursos';
import { esMineral, type Mineral, type Recurso } from '../sim/recursos-2010';
import {
  mineros,
  minasPorRegion,
  quienTieneMas,
  resumenDeRecursos,
  type FilaRecurso,
  type MinasDeRegion,
} from '../sim/resumen-recursos';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import { boton, botonesDePartes, cifra, nota, porCiento, titulo, tonoDe } from './gobierno-piezas';
import { conSigno, nombrePais } from './hechos-vista';
import { cantidadCombustible } from './nombres-infraestructuras';
import {
  cantidadDe,
  enToneladas,
  ICONO_RECURSO,
  mirarRecurso,
  nombreRecurso,
  recursoMirado,
} from './nombres-recursos';
import { eleccion, meses, nombreZona } from './obras-piezas';
import type { OpcionesPanorama } from './panorama-infra';
import { tablaDeAnios, type FilaDeAnios } from './prevision-anios';
import { aplicarODeshacer, celda, elMapa, tablaRegional } from './tabla-regional';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/internet.css';
import './estilos/vivienda-agua.css';
import './estilos/recursos.css';

const v = 'juego.recursos';
const ANIOS = [2, 5, 10, 20] as const;
const HACER = { abrir: 'mina', buscar: 'sondeo', cerrar: 'candado' } as const satisfies Record<
  string,
  NombreIcono
>;
type Hacer = keyof typeof HACER;
const TAMANOS = ['0', '1', '2'] as const;

interface Mirada {
  partida: string;
  region?: string;
  hacer: Hacer;
  tamano: Tamano;
  gasto: Tamano;
  ritmo?: NivelRitmo;
}
const nueva = (partida: string): Mirada => ({ partida, hacer: 'abrir', tamano: 1, gasto: 1 });
let mirada = nueva('');
/** Al llegar desde un aviso: qué mineral y qué región se enseñan. */
export function mirarMinas(partida: Partida, que?: Mineral, region?: string): void {
  mirada = { ...nueva(partida.id), ...(region ? { region } : {}) };
  if (que) mirarRecurso(partida, que);
}

export interface OpcionesMinas extends OpcionesPanorama {
  /** Abre la pestaña de los demás recursos: los combustibles, el agua o los bosques y la pesca. */
  irARecurso: (que: Recurso) => void;
  /** Lo enseña en el mapa del mundo. */
  verRecurso?: (que: Recurso) => void;
  /** Abrir la pestaña del mineral que se acaba de escoger; sin ella, va en la misma. */
  verMina?: () => void;
}
type EstadoR = EstadoPais & ConRecursos;
interface Contexto {
  opciones: OpcionesMinas;
  estado: EstadoR;
  repintar: () => void;
  mandar: (accion: AccionRecursos, sonido?: Efecto) => void;
}

/** Todos los recursos del país, y las minas y búsquedas en marcha. */
export const vistaMinas = (opciones: OpcionesMinas): VistaRefrescable =>
  crear(opciones, opciones.verMina ? 'todos' : 'junto');
/** Un mineral: dónde está, cuánto queda y cuánto se saca. */
export const vistaMina = (opciones: OpcionesMinas): VistaRefrescable => crear(opciones, 'uno');

function crear(opciones: OpcionesMinas, parte: 'todos' | 'uno' | 'junto'): VistaRefrescable {
  const { partida } = opciones;
  if (mirada.partida !== partida.id) mirarMinas(partida);
  const vista = crearVista('banco poblacion infra energia internet casas recursos', (elemento) => {
    const estado = partida.paises[partida.jugador.paisId];
    if (!conRecursos(estado)) {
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
        opciones.decidir({ tipo: 'recursos', accion });
        repintar();
      },
    };
    const filas = resumenDeRecursos(partida, partida.jugador.paisId);
    // (Al empezar, el mineral que más vale.)
    const suyos = filas.filter((f) => esMineral(f.que));
    const mirado = recursoMirado(partida);
    const que =
      mirado && suyos.some((f) => f.que === mirado)
        ? (mirado as Mineral)
        : ([...suyos].sort((a, b) => b.vale - a.vale || b.mundoQueda - a.mundoQueda)[0]?.que as
            Mineral | undefined);
    const suyo = que ? elMineral(contexto, que) : nota(t(`${v}.sinMinerales`));
    elemento.replaceChildren(
      ...(parte === 'uno'
        ? [suyo]
        : [
            lasCifras(estado, opciones),
            ...enMarcha(contexto),
            laLista(contexto, filas, parte === 'junto' ? que : undefined),
            ...(parte === 'junto' || !que ? [suyo] : []),
          ]),
    );
  });
  return vista;
}

function lasCifras(estado: EstadoR, { partida }: OpcionesMinas): HTMLElement {
  const vale = valorDeMinas(estado, partida.minerales?.precio) * estado.economia.nivelPrecios;
  const parte = vale / Math.max(1, pibNominal(estado.economia));
  const ambiente = ambienteDeRecursos(estado);
  const { gasto = 0 } = estado.recursos;
  return el(
    'ul',
    { class: 'gob__cifras poblacion__cifras', 'data-pais': partida.jugador.paisId },
    cifra(t(`${v}.minasAlAnio`), dolares(vale)),
    cifra(t(`${v}.deLaEconomia`), `${(100 * parte).toFixed(1).replace('.', ',')} %`),
    cifra(t(`${v}.mineros`), enteros(mineros(estado))),
    ...(ambiente
      ? [cifra(t(`${v}.ambiente`), conSigno(ambiente), tonoDe(ambiente) as 'bien' | 'mal')]
      : []),
    ...(gasto
      ? [
          cifra(
            t(`${v}.${gasto > 0 ? 'cuestan' : 'ingresan'}`),
            t('juego.internet.alAnio', { n: dolares(Math.abs(gasto)) }),
            gasto > 0 ? 'mal' : 'bien',
          ),
        ]
      : []),
  );
}

// ── Lo que está en marcha ──

function enMarcha({ estado, opciones: { partida }, mandar }: Contexto): HTMLElement[] {
  const { obras = [], buscan = [] } = estado.recursos;
  if (obras.length + buscan.length === 0) return [];
  const uno = (
    { id, que, region, quedan, meses: total }: (typeof obras)[number] | (typeof buscan)[number],
    es: 'mina' | 'busca',
    dice: string,
  ): HTMLElement => {
    const avance = el('span', { class: 'regiones__avance' }, el('i', {}));
    avance.style.setProperty('--parte', String(1 - quedan / total));
    return el(
      'li',
      { 'data-obra': id },
      icono(es === 'mina' ? 'mina' : 'sondeo'),
      el(
        'div',
        {},
        el(
          'strong',
          {},
          t(`${v}.marcha.${es}`, {
            que: nombreRecurso(que).toLocaleLowerCase('es'),
            region: nombreZona(region, partida),
          }),
        ),
        avance,
        el('span', {}, dice),
      ),
      boton(
        t(`${v}.marcha.${es === 'mina' ? 'cancelar' : 'dejar'}`),
        () => mandar({ deja: id }, 'accionRetirada'),
        { 'data-foco': `deja-${id}` },
      ),
    );
  };
  return [
    el(
      'section',
      { class: 'banco__panel', 'aria-label': t(`${v}.marcha.titulo`) },
      titulo(t(`${v}.marcha.titulo`), obras.length + buscan.length),
      el(
        'ul',
        { class: 'internet__marcha' },
        ...obras.map((o) =>
          uno(
            o,
            'mina',
            [
              t(`${v}.marcha.abre`, { meses: meses(o.quedan), n: cantidadDe(o.que, o.saca) }),
              ...(o.protestas ? [t(`${v}.marcha.protestas`)] : []),
            ].join(' · '),
          ),
        ),
        ...buscan.map((b) => uno(b, 'busca', t(`${v}.marcha.acaba`, { meses: meses(b.quedan) }))),
      ),
    ),
  ];
}

// ── La lista ──

const parteDelMundo = (n: number): string =>
  n <= 0
    ? '—'
    : n < 0.001
      ? '< 0,1 %'
      : `${(100 * n).toFixed(n < 0.1 ? 1 : 0).replace('.', ',')} %`;
/** «12 años», «más de 200 años» o una raya si no se saca o si se recupera. */
export const cuantosAnios = (n: number): string =>
  !Number.isFinite(n)
    ? '—'
    : n > 200
      ? t(`${v}.masDe`, { n: '200' })
      : t(`${v}.anios`, { n: n < 10 ? n.toFixed(0) : String(Math.round(n)) });
/** Lo que se saca (o lo que hay) de un recurso, con su unidad. */
export function cantidadDeRecurso(que: Recurso, n: number): string {
  if (que === 'petroleo' || que === 'gas') return cantidadCombustible(que, n);
  if (esMineral(que)) return cantidadDe(que, n);
  if (que === 'pesca') return enToneladas(1000 * n);
  const conComa = (x: number): string =>
    x.toLocaleString('es-ES', { maximumFractionDigits: x < 10 ? 1 : 0 });
  return t(`${v}.unidad.${que}`, { n: conComa(n) });
}

function laLista(
  { repintar, opciones, estado }: Contexto,
  filas: readonly FilaRecurso[],
  elegido: Mineral | undefined,
): HTMLElement {
  const orden = [...filas].sort((a, b) => b.vale - a.vale || b.saca - a.saca);
  return el(
    'section',
    { class: 'banco__panel', 'aria-label': t(`${v}.lista.titulo`) },
    titulo(t(`${v}.lista.titulo`), filas.length),
    el(
      'table',
      { class: 'banco__tabla infra__tabla recursos__lista' },
      el(
        'thead',
        {},
        el(
          'tr',
          {},
          ...['recurso', 'saca', 'vale', 'mundo', 'dura'].map((x) =>
            el('th', { scope: 'col' }, t(`${v}.lista.${x}`)),
          ),
          el('th', { scope: 'col' }, ''),
        ),
      ),
      el(
        'tbody',
        {},
        ...orden.map((f) => {
          const suyo = esMineral(f.que);
          const abrir = (): void => {
            sonar('boton');
            if (!esMineral(f.que)) {
              opciones.irARecurso(f.que);
              return;
            }
            mirarMinas(opciones.partida, f.que);
            if (opciones.verMina) opciones.verMina();
            else repintar();
          };
          const es = f.que === elegido;
          const ritmo = suyo ? estado.recursos.minas[f.que as Mineral]?.ritmo : undefined;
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
                boton(nombreRecurso(f.que), abrir, {
                  class: 'regiones__nombre',
                  ...(suyo ? { 'aria-pressed': String(es) } : {}),
                  'data-foco': `recurso-${f.que}`,
                }),
              ),
            ),
            el(
              'td',
              {},
              f.saca > 0 ? cantidadDeRecurso(f.que, f.saca) : t(`${v}.lista.sinSacar`),
              ...(ritmo === undefined
                ? []
                : [el('small', { 'data-ritmo': String(ritmo) }, t(`${v}.ritmo.${ritmo}.corto`))]),
            ),
            celda(f.vale > 0 ? dolares(f.vale) : '—'),
            celda(parteDelMundo(f.mundo)),
            celda(cuantosAnios(f.anios), f.anios < 10 ? 'mal' : undefined),
            el(
              'td',
              {},
              boton(t(`${v}.lista.${suyo ? 'ver' : 'ir'}`), abrir, {
                class: 'boton infra__reparar',
                'data-foco': `ver-${f.que}`,
              }),
            ),
          );
        }),
      ),
    ),
    nota(t(`${v}.lista.nota`)),
  );
}

// ── Un mineral ──

function elMineral(contexto: Contexto, que: Mineral): HTMLElement {
  const { opciones, estado, repintar } = contexto;
  const { partida, lugares } = opciones;
  const suyas = minasPorRegion(estado, que);
  const elegida = mirada.region;
  // (Una región sin ese mineral también se puede elegir en el mapa, para buscar en ella.)
  const filas: MinasDeRegion[] =
    elegida && !suyas.some((z) => z.region === elegida) && zonasDe(estado).includes(elegida)
      ? [...suyas, { region: elegida, saca: 0, queda: 0, anios: Infinity }]
      : suyas;
  const elegir = (region: string): void => {
    if (mirada.region === region) delete mirada.region;
    else mirada = { ...mirada, region, hacer: 'abrir' };
    repintar();
  };
  const zonas = zonasDe(estado);
  const mayor = Math.max(1e-9, ...suyas.map((z) => z.queda));
  const nombre = nombreRecurso(que);
  const [unica] = filas;
  return el(
    'section',
    { class: 'banco__panel recursos__mineral', 'aria-label': nombre, 'data-que': que },
    el('div', { class: 'recursos__titulo' }, icono(ICONO_RECURSO[que]), titulo(nombre)),
    nota(t(`${v}.para.${que}`)),
    ...(opciones.verRecurso
      ? [
          el(
            'div',
            { class: 'gob__acciones' },
            boton(t(`${v}.enElMapa.ver`), () => opciones.verRecurso?.(que), {
              'data-foco': 'recurso-mapa',
            }),
          ),
        ]
      : []),
    el('div', { class: 'recursos__dos' }, quienMas(partida, que), cuantoSacar(contexto, que)),
    el('h4', {}, t(`${v}.regiones.titulo`)),
    ...(zonas.length === 1 && unica
      ? enUnaRegion(contexto, que, unica)
      : [
          ...elMapa(lugares, repintar, {
            que: 'yacimientos',
            valores: Object.fromEntries(
              zonas.map((z) => {
                const suya = suyas.find((x) => x.region === z);
                return [z, suya ? (100 * suya.queda) / mayor : Number.NaN];
              }),
            ),
            texto: (n) =>
              Number.isNaN(n)
                ? t(`${v}.regiones.sinNada`)
                : t(`${v}.regiones.queda`, { n: cantidadDe(que, (n * mayor) / 100) }),
            elegida,
            alElegir: elegir,
          }),
          tablaRegional({
            partida,
            v: `${v}.regiones`,
            columnas: ['saca', 'reservas', 'dura'].map((x) => t(`${v}.regiones.${x}`)),
            sobra: [2],
            filas,
            celdas: (z) => [
              celda(z.saca > 0 ? cantidadDe(que, z.saca) : t(`${v}.lista.sinSacar`)),
              celda(z.queda > 0 ? cantidadDe(que, z.queda) : t(`${v}.regiones.sinNada`)),
              celda(cuantosAnios(z.anios), z.anios < 10 ? 'mal' : undefined),
            ],
            elegida,
            alElegir: elegir,
            detalle: (z) => [
              el(
                'ul',
                { class: 'gob__cifras recursos__reservas' },
                cifra(t(`${v}.regiones.reservas`), z.queda > 0 ? cantidadDe(que, z.queda) : '—'),
              ),
              ...enUnaRegion(contexto, que, z),
            ],
          }),
        ]),
    nota(t(`${v}.regiones.nota`)),
  );
}
/** Los países que más tienen y los que más sacan. */
function quienMas(partida: Partida, que: Mineral): HTMLElement {
  const propio = partida.jugador.paisId;
  const lista = (mirar: 'queda' | 'saca'): HTMLElement =>
    el(
      'div',
      {},
      el('h5', {}, t(`${v}.quien.${mirar}`)),
      el(
        'ol',
        { class: 'recursos__quien' },
        ...quienTieneMas(partida, que, mirar).map(({ pais, parte }) => {
          const linea = el('span', { class: 'recursos__parte' }, el('i', {}));
          linea.style.setProperty('--parte', String(parte));
          return el(
            'li',
            pais === propio ? { 'data-propio': '' } : {},
            el('span', {}, nombrePais(pais)),
            linea,
            el('strong', {}, parteDelMundo(parte)),
          );
        }),
      ),
    );
  return el('div', { class: 'recursos__mas' }, lista('queda'), lista('saca'));
}

// ── Cuánto se saca ──

function cuantoSacar(
  { estado, repintar, mandar, opciones: { partida } }: Contexto,
  que: Mineral,
): HTMLElement {
  const m = estado.recursos.minas[que]!;
  const hoy = m.ritmo ?? 2;
  const nivel = mirada.ritmo ?? hoy;
  const cambio = cambioDeRecursos(estado, { ritmo: { [que]: nivel } });
  const c = cambio && condicionesDeRecursos(estado, cambio);
  if (!(m.saca > 0) && !m.hay.some((y) => y[1] > 0)) {
    return el('div', { class: 'casas__norma' }, nota(t(`${v}.ritmo.sinMinas`)));
  }
  const filas: readonly FilaDeAnios<PrevisionRecursos>[] = [
    ['saca', (p) => p.saca[que] ?? 0, (n) => cantidadDe(que, n), 1, m.saca * 0.01],
    [
      'dura',
      (p) => Math.min(999, p.anios[que] ?? 999),
      (n) => cuantosAnios(n >= 999 ? Infinity : n),
      1,
      1,
    ],
    [
      'empleo',
      (p) => 100 * p.empleo,
      (n) => (Math.abs(n) < 0.05 ? '—' : `${conSigno(Math.round(10 * n) / 10)} %`),
      1,
      0.05,
    ],
    ['ambiente', (p) => p.ambiente, (n) => (n ? conSigno(n) : '—'), 1, 0.1],
  ];
  // (Con los precios de hoy, y lo que hacen las empresas con ellos.)
  const { minerales } = partida;
  const empuje = empujeDe(estado, partida.jugador.paisId, minerales);
  const prever = (que: typeof cambio): PrevisionRecursos[] =>
    preverRecursos(estado, que, ANIOS, minerales?.precio, empuje);
  const iguales = prever(null);
  return el(
    'div',
    { class: 'casas__norma', 'data-norma': 'ritmo' },
    eleccion(
      t(`${v}.ritmo.titulo`),
      nivelesDeRecursos('ritmo').map(String),
      String(nivel),
      (x) => t(`${v}.ritmo.${x}.nombre`),
      (x) => {
        mirada.ritmo = Number(x) as NivelRitmo;
        repintar();
      },
    ),
    nota(t(`${v}.ritmo.${nivel}.texto`)),
    ...(c && cambio
      ? [
          el(
            'ul',
            { class: 'gob__cifras', 'aria-live': 'polite' },
            cifra(t('juego.internet.popularidad'), conSigno(c.popularidad), tonoDe(c.popularidad)),
          ),
          aplicarODeshacer(
            'ritmo',
            () => {
              delete mirada.ritmo;
              mandar({ cambio });
            },
            () => {
              delete mirada.ritmo;
              repintar();
            },
          ),
        ]
      : []),
    tablaDeAnios({
      v: `${v}.prevision`,
      anios: ANIOS,
      filas,
      hoy: fotoDeRecursos(estado, minerales?.precio),
      previstos: cambio ? prever(cambio) : iguales,
      iguales: cambio ? iguales : null,
    }),
  );
}

// ── En una región ──

function enUnaRegion(contexto: Contexto, que: Mineral, z: MinasDeRegion): HTMLElement[] {
  const { repintar } = contexto;
  const puede: Record<Hacer, boolean> = {
    abrir: z.queda > 0,
    buscar: true,
    cerrar: z.saca > 0,
  };
  const cosas = (Object.keys(HACER) as Hacer[]).filter((x) => puede[x]);
  const hacer = puede[mirada.hacer] ? mirada.hacer : cosas[0]!;
  return [
    botonesDePartes(
      Object.fromEntries(cosas.map((x) => [x, HACER[x]])) as Record<Hacer, NombreIcono>,
      hacer,
      { etiqueta: t(`${v}.hacer.titulo`), de: (x) => t(`${v}.hacer.${x}`) },
      (x) => {
        sonar('pestana');
        mirada.hacer = x;
        repintar();
      },
    ),
    el(
      'div',
      { class: 'obras__pedido', 'data-hacer': hacer },
      ...{ abrir: abrirMina, buscar: buscarEn, cerrar: cerrarMina }[hacer](contexto, que, z.region),
    ),
  ];
}
const pedir = (nombre: string, foco: string, alPulsar: () => void): HTMLElement =>
  el(
    'div',
    { class: 'gob__acciones' },
    boton(nombre, alPulsar, { class: 'boton boton--principal', 'data-foco': foco }),
  );
function abrirMina(
  { estado, repintar, mandar, opciones: { partida } }: Contexto,
  que: Mineral,
  region: string,
): HTMLElement[] {
  const { tamano } = mirada;
  const impide = impedimentoMina(estado, que, region, tamano);
  const elige = eleccion(
    t(`${v}.mina.tamano`),
    TAMANOS,
    String(tamano) as '0',
    (x) => t(`${v}.mina.${x}`),
    (x) => {
      mirada.tamano = Number(x) as Tamano;
      repintar();
    },
  );
  if (impide) {
    return [...(impide === 'poca' ? [elige] : []), nota(t(`${v}.mina.impide.${impide}`))];
  }
  const c = condicionesDeMina(estado, que, region, tamano, partida.minerales?.precio);
  return [
    elige,
    el(
      'ul',
      { class: 'gob__cifras', 'aria-live': 'polite' },
      cifra(t(`${v}.mina.saca`), cantidadDe(que, c.saca), 'bien'),
      cifra(t(`${v}.mina.vale`), dolares(c.vale), 'bien'),
      cifra(t(`${v}.mina.dura`), cuantosAnios(c.dura), c.dura < 12 ? 'mal' : undefined),
      cifra(t(`${v}.mina.empleo`), `+${(100 * c.empleo).toFixed(1).replace('.', ',')} %`, 'bien'),
      cifra(t(`${v}.mina.coste`), dolares(c.coste), 'mal'),
      cifra(t(`${v}.mina.empresas`), dolares(c.empresas)),
      cifra(t(`${v}.mina.obras`), meses(c.meses)),
      cifra(t('juego.internet.popularidad'), conSigno(c.popularidad), tonoDe(c.popularidad)),
    ),
    pedir(t(`${v}.mina.abrir`), 'mina-abrir', () =>
      mandar({ mina: { que, region, tamano } }, 'obraEmpieza'),
    ),
    nota(t(`${v}.mina.nota`)),
  ];
}
function buscarEn(
  { estado, repintar, mandar }: Contexto,
  que: Mineral,
  region: string,
): HTMLElement[] {
  const impide = impedimentoBusca(estado, que, region);
  if (impide) return [nota(t(`${v}.busca.impide.${impide}`))];
  const { gasto } = mirada;
  const c = condicionesDeBusca(estado, que, region, gasto);
  return [
    eleccion(
      t(`${v}.busca.gasto`),
      TAMANOS,
      String(gasto) as '0',
      (x) => t(`${v}.busca.${x}`),
      (x) => {
        mirada.gasto = Number(x) as Tamano;
        repintar();
      },
    ),
    el(
      'ul',
      { class: 'gob__cifras', 'aria-live': 'polite' },
      cifra(
        t(`${v}.busca.posible`),
        porCiento(c.posible),
        c.posible >= 0.4 ? 'bien' : c.posible < 0.15 ? 'mal' : undefined,
      ),
      cifra(t(`${v}.busca.normal`), cantidadDe(que, c.normal)),
      cifra(t(`${v}.busca.coste`), dolares(c.coste), 'mal'),
      cifra(t(`${v}.busca.meses`), meses(c.meses)),
    ),
    pedir(t(`${v}.busca.empezar`), 'busca-empezar', () =>
      mandar({ busca: { que, region, gasto } }, 'obraEmpieza'),
    ),
    nota(t(`${v}.busca.nota`)),
  ];
}
function cerrarMina({ estado, mandar }: Contexto, que: Mineral, region: string): HTMLElement[] {
  const c = condicionesDeCierre(estado, que, region);
  return [
    el(
      'ul',
      { class: 'gob__cifras' },
      cifra(t(`${v}.cierra.saca`), cantidadDe(que, c.saca), 'mal'),
      cifra(t(`${v}.cierra.empleo`), `−${(100 * c.empleo).toFixed(1).replace('.', ',')} %`, 'mal'),
      cifra(t(`${v}.cierra.coste`), dolares(c.coste), 'mal'),
      cifra(t('juego.internet.popularidad'), conSigno(c.popularidad), tonoDe(c.popularidad)),
    ),
    pedir(t(`${v}.cierra.cerrar`), 'mina-cerrar', () =>
      mandar({ cierra: { que, region } }, 'accionRetirada'),
    ),
    nota(t(`${v}.cierra.nota`)),
  ];
}
