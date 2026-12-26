/**
 * Economía › Sectores y empresas › Empresas (Fase 54): las grandes empresas del país, con lo que ganan, sus empleados y la
 * parte del Estado. De cada una se ve por qué gana o pierde y se puede comprar, vender, pasar al Estado sin pagar o, si manda
 * el Estado, pedirle algo. Una empresa sin dinero sale arriba, con sus salidas y el plazo. También se crean empresas públicas.
 */
import { icono, type NombreIcono } from '../av/iconos';
import { formatearFechaLarga, formatearMes } from '../compartido/fechas';
import { dolares, enteros } from '../compartido/formato';
import { t } from '../i18n';
import medidas from '../sim/config/medidas.json';
import {
  hayQueVotar,
  impideCrear,
  preverCrear,
  preverOrden,
  preverParte,
  preverSalidas,
  preverVotoEmpresas,
  SALIDAS,
  type AccionEmpresas,
  type PideEmpresa,
  type PrevisionSalida,
  type SalidaCrisis,
} from '../sim/decidir-empresas';
import type { ResultadoLey } from '../sim/decisiones-ia';
import {
  conEmpresas,
  cuentasDe,
  cuentasDeEmpresa,
  mandaEnElla,
  mirarEmpresas,
  ORDENES_EMPRESA,
  PARTES,
  porQueGana,
  RAMAS_CON_EMPRESA,
  saludDe,
  type ConEmpresas,
  type CuentasEmpresa,
  type CuentasPais,
  type Empresa,
  type MiraPais,
  type OrdenEmpresa,
} from '../sim/empresas';
import { candidatos, mejorRegion } from '../sim/industria';
import { zonasDe } from '../sim/infraestructuras';
import { diaDeVotacion, empresasEnTramite } from '../sim/medidas';
import type { Partida } from '../sim/partida';
import type { Rama } from '../sim/ramas';
import { TAMANOS_PLAN, type TamanoPlan } from '../sim/regiones';
import { graficoLineas } from './componentes/graficos';
import { sonar } from './componentes/sonidos';
import { el } from './dom';
import {
  barraDeResultados,
  boton,
  cifra,
  cifras,
  nota,
  porCiento,
  titulo,
  tonoDe,
} from './gobierno-piezas';
import { conSigno } from './hechos-vista';
import { emblemaDe, nombreEmpresa, nombreOrden } from './nombres-empresas';
import { ICONO_RAMA, nombreRama } from './nombres-ramas';
import { eleccion, nombreZona } from './obras-piezas';
import type { OpcionesPanorama } from './panorama-infra';
import { previsionVoto } from './parlamento-vista';
import { listaDeTramites } from './tramites-vista';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/sectores.css';
import './estilos/industria.css';
import './estilos/empresas.css';

const v = 'juego.empresas';
const RESULTADOS: readonly ResultadoLey[] = ['bien', 'regular', 'mal'];
const ICONO_SALIDA = {
  prestar: 'salvavidas',
  entrar: 'empresa-publica',
  comprador: 'apreton',
  caer: 'persiana',
} as const satisfies Record<SalidaCrisis, NombreIcono>;
/** Las que se llevan en otra pantalla. */
export const OTRAS_EMPRESAS = {
  recursos: 'mina',
  energia: 'bombilla',
  bancos: 'banco',
  internet: 'telecomunicaciones',
} as const satisfies Record<string, NombreIcono>;
export type OtraEmpresa = keyof typeof OTRAS_EMPRESAS;

export interface OpcionesEmpresas extends OpcionesPanorama {
  /** Ir a donde se llevan las demás empresas. */
  irAOtra?: (cual: OtraEmpresa) => void;
}
interface Mirada {
  partida: string;
  id?: string;
  /** Lo que se está pensando: otra parte (y si se paga) u otra orden. */
  parte?: number;
  paga: boolean;
  orden?: OrdenEmpresa | 'nada';
  crea?: { rama?: Rama; region?: string; tamano: TamanoPlan };
}
let mirada: Mirada = { partida: '', paga: true };
/** Deja abierta la ficha de una empresa (al llegar desde una noticia). */
export function mirarEmpresa(partida: Partida, id?: string): void {
  mirada = { partida: partida.id, paga: true, ...(id ? { id } : {}) };
}

interface Contexto {
  opciones: OpcionesEmpresas;
  partida: Partida;
  pais: string;
  estado: ConEmpresas;
  cuentas: CuentasPais;
  mira: MiraPais;
  repintar: () => void;
  mandar: (accion: AccionEmpresas) => void;
}

export function vistaGrandesEmpresas(opciones: OpcionesEmpresas): VistaRefrescable {
  const { partida } = opciones;
  if (mirada.partida !== partida.id) mirarEmpresa(partida);
  const vista = crearVista(
    'banco poblacion infra recursos sectores industria empresas',
    (sitio) => {
      const pais = partida.jugador.paisId;
      const estado = partida.paises[pais];
      if (!conEmpresas(estado)) {
        sitio.replaceChildren(nota(t(`${v}.sinDatos`)));
        return;
      }
      const repintar = (): void => vista.actualizar();
      const contexto: Contexto = {
        opciones,
        partida,
        pais,
        estado,
        cuentas: cuentasDe(estado, pais),
        mira: mirarEmpresas(partida, pais, estado),
        repintar,
        mandar: (accion) => {
          opciones.decidir({ tipo: 'empresas', accion });
          repintar();
        },
      };
      sitio.replaceChildren(
        lasCifras(contexto),
        ...laCrisis(contexto),
        ...elTramite(contexto),
        ...(mirada.crea ? [laNueva(contexto, mirada.crea)] : [laLista(contexto)]),
        ...lasObras(contexto),
        ...lasOtras(contexto),
      );
    },
  );
  return vista;
}
const alAnio = (n: number, precios: number): number => n * precios;

// ── En conjunto ──

function lasCifras({ estado, cuentas }: Contexto): HTMLElement {
  const { lista } = estado.empresas;
  const { nivelPrecios } = estado.economia;
  const todas = lista.map((e) => cuentasDeEmpresa(estado, e, cuentas));
  const cobra = alAnio(
    todas.reduce((n, c) => n + c.cobra, 0),
    nivelPrecios,
  );
  return el(
    'ul',
    { class: 'gob__cifras poblacion__cifras' },
    cifra(t(`${v}.cifras.cuantas`), String(lista.length)),
    cifra(t(`${v}.cifras.delEstado`), String(lista.filter(mandaEnElla).length)),
    cifra(t(`${v}.cifras.empleos`), enteros(todas.reduce((n, c) => n + c.empleos, 0))),
    ...(Math.abs(cobra) >= 1e5
      ? [
          cifra(
            t(`${v}.cifras.${cobra > 0 ? 'cobra' : 'pone'}`),
            dolares(Math.abs(cobra)),
            cobra > 0 ? 'bien' : 'mal',
          ),
        ]
      : []),
  );
}

// ── La lista, con la ficha de la elegida debajo ──

function laLista(contexto: Contexto): HTMLElement {
  const { estado, cuentas, repintar } = contexto;
  const con = estado.empresas.lista
    .map((e) => [e, cuentasDeEmpresa(estado, e, cuentas)] as const)
    .sort((a, b) => b[1].ventas - a[1].ventas);
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'lista' },
    titulo(t(`${v}.lista`), con.length),
    nota(t(`${v}.listaNota`)),
    el(
      'ul',
      { class: 'empresas__lista' },
      ...con.map(([e, c]) => {
        const abierta = e.id === mirada.id;
        return el(
          'li',
          { 'data-empresa': e.id, 'data-salud': saludDe(e) },
          laFila(contexto, e, c, abierta),
          abierta ? laFicha(contexto, e, c) : null,
        );
      }),
    ),
    el(
      'div',
      { class: 'gob__acciones' },
      boton(
        t(`${v}.crear.abrir`),
        () => {
          sonar('pestana');
          mirada.crea = { tamano: 'mediano' };
          repintar();
        },
        { 'data-foco': 'crear-abrir' },
      ),
    ),
  );
}
const deQuien = (e: Pick<Empresa, 'estado'>): string =>
  !e.estado
    ? t(`${v}.dueno.privada`)
    : e.estado >= 1
      ? t(`${v}.dueno.estado`)
      : t(`${v}.dueno.parte`, { n: porCiento(e.estado) });
function laFila(
  { partida, estado, repintar }: Contexto,
  e: Empresa,
  c: CuentasEmpresa,
  abierta: boolean,
): HTMLElement {
  const gana = alAnio(c.gana, estado.economia.nivelPrecios);
  const salud = saludDe(e);
  const b = boton(
    '',
    () => {
      sonar('pestana');
      mirarEmpresa(partida, abierta ? undefined : e.id);
      repintar();
    },
    {
      class: 'empresas__fila',
      'aria-expanded': String(abierta),
      'data-foco': `empresa-${e.id}`,
    },
  );
  b.append(
    emblemaDe(e),
    el(
      'span',
      { class: 'empresas__quien', title: nombreEmpresa(e) },
      el('strong', {}, nombreEmpresa(e)),
      el(
        'small',
        {},
        e.region
          ? t(`${v}.sitio`, { sector: nombreRama(e.rama), region: nombreZona(e.region, partida) })
          : nombreRama(e.rama),
      ),
    ),
    el(
      'span',
      { class: 'empresas__como' },
      el(
        'span',
        { 'data-tono': gana < 0 ? 'mal' : undefined },
        t(`${v}.${gana < 0 ? 'pierde' : 'gana'}`, { n: dolares(Math.abs(gana)) }),
      ),
      el(
        'small',
        {},
        el('span', { class: 'empresas__dueno' }, deQuien(e)),
        el('span', { class: 'empresas__salud', 'data-salud': salud }, t(`${v}.salud.${salud}`)),
      ),
    ),
  );
  return b;
}

function laFicha(contexto: Contexto, e: Empresa, c: CuentasEmpresa): HTMLElement {
  const { partida, estado } = contexto;
  const { nivelPrecios } = estado.economia;
  const hoy = (n: number): number => alAnio(n, nivelPrecios);
  return el(
    'div',
    { class: 'empresas__ficha', 'data-parte': 'ficha' },
    cifras(
      cifra(t(`${v}.ficha.ventas`), dolares(hoy(c.ventas))),
      cifra(
        t(`${v}.ficha.${c.gana < 0 ? 'pierde' : 'gana'}`),
        dolares(Math.abs(hoy(c.gana))),
        tonoDe(c.gana),
      ),
      cifra(t(`${v}.ficha.empleos`), enteros(c.empleos)),
      cifra(t(`${v}.ficha.vale`), dolares(hoy(c.vale))),
      ...(Math.abs(c.cobra) >= 1e5
        ? [
            cifra(
              t(`${v}.ficha.${c.cobra > 0 ? 'cobra' : 'pone'}`),
              dolares(Math.abs(hoy(c.cobra))),
              tonoDe(c.cobra),
            ),
          ]
        : []),
      ...(e.debe ? [cifra(t(`${v}.ficha.debe`), dolares(hoy(e.debe.cuota)), 'bien' as const)] : []),
    ),
    ...(e.nueva ? [nota(t(`${v}.nueva`, { fecha: formatearMes(e.nueva) }))] : []),
    ...(e.conflicto && e.conflicto > partida.fecha
      ? [nota(t(`${v}.conflicto`, { fecha: formatearMes(e.conflicto) }))]
      : []),
    ...elGrafico(contexto, e),
    ...elPorQue(contexto, e),
    ...(mandaEnElla(e) ? [lasOrdenes(contexto, e)] : []),
    laPropiedad(contexto, e),
  );
}
/** Lo que ha ganado cada trimestre, al año. */
function elGrafico({ partida }: Contexto, e: Empresa): HTMLElement[] {
  const serie = e.serie ?? [];
  if (serie.length < 3) return [];
  const [anio, mes] = partida.fecha.split('-').map(Number) as [number, number];
  const ultimo = anio + Math.floor((mes - 1) / 3) / 4;
  const puntos = serie.map((n, i): [number, number] => [ultimo - (serie.length - 1 - i) / 4, n]);
  const cada = serie.length > 32 ? 2 : 1;
  return [
    graficoLineas({
      titulo: t(`${v}.grafico`),
      alto: 150,
      series: [{ nombre: t(`${v}.graficoSerie`), puntos }],
      marcasX: puntos.map(([x]) => x).filter((x) => x % cada === 0),
      formatoX: (x) => String(Math.floor(x + 0.001)),
      formatoY: (y) => dolares(1e6 * y),
      referencias: puntos.some(([, y]) => y < 0) ? [{ valor: 0, etiqueta: '0' }] : [],
      desdeCero: false,
      etiquetas: false,
    }),
  ];
}
/** De cada 100 que vende, lo que suma o resta cada cosa, con barras a los dos lados. */
function elPorQue({ pais, estado, mira, partida }: Contexto, e: Empresa): HTMLElement[] {
  const factores = porQueGana(pais, estado, e, mira, partida.fecha).filter(
    ([f, n]) => f === 'normal' || Math.abs(n) >= 0.0025,
  );
  const tope = Math.max(0.05, ...factores.map(([, n]) => Math.abs(n)));
  return [
    el('h5', {}, t(`${v}.porQue`)),
    nota(t(`${v}.porQueNota`)),
    el(
      'ul',
      { class: 'empresas__factores' },
      ...factores.map(([f, n]) => {
        const barra = el('i', { 'aria-hidden': 'true' });
        barra.style.setProperty('--n', String(Math.abs(n) / tope));
        return el(
          'li',
          { 'data-factor': f, 'data-tono': n > 0 ? 'bien' : 'mal' },
          el('span', {}, t(`${v}.factores.${f}`)),
          el('span', { class: 'empresas__barra' }, barra),
          el('strong', {}, conSigno(Math.round(1000 * n) / 10)),
        );
      }),
    ),
  ];
}

// ── Lo que se le pide ──

function lasOrdenes(contexto: Contexto, e: Empresa): HTMLElement {
  const { partida, pais, repintar, mandar } = contexto;
  const hoy = e.orden ?? 'nada';
  const piensa = mirada.orden ?? hoy;
  const cambia = piensa !== hoy;
  const p = preverOrden(partida, pais, e.id, piensa === 'nada' ? null : piensa);
  return el(
    'div',
    { class: 'empresas__bloque', 'data-parte': 'orden' },
    el('h5', {}, t(`${v}.orden`)),
    nota(t(`${v}.ordenNota`)),
    eleccion(t(`${v}.orden`), ['nada', ...ORDENES_EMPRESA] as const, piensa, nombreDeOrden, (o) => {
      if (o === hoy) delete mirada.orden;
      else mirada.orden = o;
      repintar();
    }),
    nota(t(`${v}.ordenExplica.${piensa}`)),
    ...(cambia && p
      ? [
          el(
            'ul',
            { class: 'gob__cifras', 'aria-live': 'polite' },
            cifra(
              t(`${v}.ordenPrevisto.${p.gana[1] < 0 ? 'pierde' : 'gana'}`),
              dolares(Math.abs(p.gana[1])),
              tonoDe(p.gana[1] - p.gana[0]),
            ),
            cifra(
              t(`${v}.ordenPrevisto.empleos`),
              `${p.empleos < 0 ? '−' : '+'}${enteros(Math.abs(p.empleos))}`,
              tonoDe(p.empleos),
            ),
            ...(p.precios
              ? [
                  cifra(
                    t(`${v}.ordenPrevisto.precios`),
                    `${p.precios > 0 ? '−' : '+'}${porCiento(Math.abs(p.precios))}`,
                    tonoDe(p.precios),
                  ),
                ]
              : []),
            ...(p.crece
              ? [cifra(t(`${v}.ordenPrevisto.crece`), `+${porCiento(p.crece)}`, 'bien' as const)]
              : []),
            cifra(
              t(`${v}.ordenPrevisto.popularidad`),
              conSigno(p.popularidad),
              tonoDe(p.popularidad),
            ),
          ),
          p.desde
            ? nota(t(`${v}.ordenDesde`, { fecha: formatearFechaLarga(p.desde) }))
            : el(
                'div',
                { class: 'gob__acciones' },
                boton(
                  t(`${v}.ordenar`),
                  () => {
                    sonar('sectorEnMarcha');
                    delete mirada.orden;
                    mandar({ orden: { id: e.id, orden: piensa === 'nada' ? null : piensa } });
                  },
                  { class: 'boton boton--principal', 'data-foco': 'ordenar' },
                ),
              ),
        ]
      : []),
  );
}
const nombreDeOrden = (o: OrdenEmpresa | 'nada'): string => nombreOrden(o === 'nada' ? null : o);

// ── De quién es ──

function laPropiedad(contexto: Contexto, e: Empresa): HTMLElement {
  const { partida, pais, estado, repintar } = contexto;
  const hoy = e.estado ?? 0;
  const piensa = mirada.parte ?? hoy;
  const paga = piensa < 0.5 || mirada.paga;
  const p = preverParte(partida, pais, { id: e.id, parte: piensa, paga });
  const pide: PideEmpresa = { hace: 'parte', id: e.id, parte: piensa, paga };
  return el(
    'div',
    { class: 'empresas__bloque', 'data-parte': 'propiedad' },
    el('h5', {}, t(`${v}.propiedad`)),
    eleccion(
      t(`${v}.parteDel`),
      PARTES.map(String),
      String(piensa),
      (x) => t(`${v}.partes.${Math.round(100 * Number(x))}`),
      (x) => {
        if (Number(x) === hoy) delete mirada.parte;
        else mirada.parte = Number(x);
        repintar();
      },
    ),
    ...(piensa === hoy || !p
      ? [nota(t(`${v}.decide`))]
      : [
          ...(piensa > hoy && piensa >= 0.5
            ? [
                eleccion(
                  t(`${v}.comoSeToma`),
                  ['si', 'no'] as const,
                  paga ? 'si' : 'no',
                  (x) => t(`${v}.pagar.${x}`),
                  (x) => {
                    mirada.paga = x === 'si';
                    repintar();
                  },
                ),
                ...(paga ? [] : [nota(t(`${v}.sinPagarNota`))]),
              ]
            : []),
          el(
            'ul',
            { class: 'gob__cifras', 'aria-live': 'polite' },
            ...(p.coste > 0
              ? [
                  cifra(t(`${v}.previsto.cuesta`), dolares(p.coste), 'mal' as const),
                  cifra(t(`${v}.previsto.plazo`), t(`${v}.meses`, { n: String(p.meses) })),
                ]
              : p.coste < 0
                ? [cifra(t(`${v}.previsto.cobra`), dolares(-p.coste), 'bien' as const)]
                : []),
            cifra(
              t(`${v}.previsto.${p.cobra[1] < 0 ? 'alAnioPone' : 'alAnio'}`),
              dolares(Math.abs(p.cobra[1])),
              tonoDe(p.cobra[1] - p.cobra[0]),
            ),
            cifra(t(`${v}.previsto.popularidad`), conSigno(p.popularidad), tonoDe(p.popularidad)),
            ...(p.prima
              ? [
                  cifra(
                    t(`${v}.previsto.prima`),
                    t(`${v}.puntos`, { n: conSigno(p.prima) }),
                    tonoDe(-p.prima),
                  ),
                ]
              : []),
            ...(p.confianza
              ? [
                  cifra(
                    t(`${v}.previsto.confianza`),
                    t(`${v}.puntos`, { n: conSigno(p.confianza) }),
                    tonoDe(p.confianza),
                  ),
                ]
              : []),
            ...(p.empleos
              ? [
                  cifra(
                    t(`${v}.previsto.empleos`),
                    `${p.empleos < 0 ? '−' : '+'}${enteros(Math.abs(p.empleos))}`,
                    tonoDe(p.empleos),
                  ),
                ]
              : []),
          ),
          ...(p.no && p.no !== 'igual'
            ? [
                nota(
                  t(`${v}.impide.${p.no}`, {
                    fecha: formatearFechaLarga(p.desde ?? partida.fecha),
                  }),
                ),
              ]
            : elBotonDe(
                contexto,
                pide,
                t(`${v}.${piensa < hoy ? 'vender' : paga ? 'comprar' : 'quitar'}`),
                {
                  sonido: 'compraEmpresa',
                  peligro: !paga,
                  luego: () => {
                    delete mirada.parte;
                    mirada.paga = true;
                  },
                },
              )),
        ]),
    ...(estado.empresas.crisis?.id === e.id && piensa === hoy
      ? [nota(t(`${v}.impide.crisis`))]
      : []),
  );
}
/** El botón de una operación: si hay que votarla, con lo que votaría el Parlamento y el día. */
function elBotonDe(
  { partida, pais, estado, mandar }: Contexto,
  pide: PideEmpresa,
  texto: string,
  {
    sonido,
    luego,
    peligro = false,
  }: { sonido: Parameters<typeof sonar>[0]; luego: () => void; peligro?: boolean },
): HTMLElement[] {
  const seVota = hayQueVotar(partida, pais, pide) && estado.camara?.vota === true;
  const tramite = empresasEnTramite(estado.gabinete);
  if (seVota && tramite)
    return [nota(t(`${v}.enTramite`, { fecha: formatearFechaLarga(tramite.vota) }))];
  const voto = seVota ? preverVotoEmpresas(estado, pide) : null;
  const vota = formatearFechaLarga(diaDeVotacion(partida.fecha, medidas.vias.empresas.dias));
  return [
    ...(seVota ? [nota(t(`${v}.seVota`))] : []),
    ...(voto && estado.camara ? [previsionVoto(voto, estado.camara)] : []),
    el(
      'div',
      { class: 'gob__acciones' },
      boton(
        seVota ? t(`${v}.presentar`, { fecha: vota }) : texto,
        () => {
          sonar(seVota ? 'presupuestoAprobado' : sonido);
          luego();
          mandar({ pide });
        },
        {
          class: `boton boton--${peligro && !seVota ? 'peligro' : 'principal'}`,
          'data-foco': 'empresa-pedir',
        },
      ),
    ),
  ];
}

// ── Una empresa sin dinero ──

function laCrisis(contexto: Contexto): HTMLElement[] {
  const { partida, pais, estado, cuentas } = contexto;
  const { crisis, lista } = estado.empresas;
  const e = crisis && lista.find((x) => x.id === crisis.id);
  if (!crisis || !e) return [];
  const total = Date.parse(crisis.hasta) - Date.parse(crisis.desde);
  const queda = Math.max(0, Date.parse(crisis.hasta) - Date.parse(partida.fecha)) / total;
  const plazo = el('div', { class: 'empresas__plazo', 'aria-hidden': 'true' }, el('i', {}));
  plazo.style.setProperty('--queda', String(Math.min(1, queda)));
  const salidas = preverSalidas(partida, pais);
  return [
    el(
      'section',
      { class: 'banco__panel empresas__crisis', 'data-parte': 'crisis' },
      el(
        'div',
        { class: 'empresas__cabeza' },
        emblemaDe(e, 52),
        el(
          'div',
          {},
          titulo(t(`${v}.crisis.titulo`, { empresa: nombreEmpresa(e) })),
          nota(
            t(`${v}.crisis.texto`, {
              n: enteros(cuentasDeEmpresa(estado, e, cuentas).empleos),
              fecha: formatearFechaLarga(crisis.hasta),
            }),
          ),
        ),
      ),
      plazo,
      el(
        'ul',
        { class: 'empresas__salidas' },
        ...SALIDAS.map((s) => salidas.find((x) => x.salida === s))
          .filter((x) => x !== undefined)
          .map((x) => unaSalida(contexto, e, x)),
      ),
      nota(t(`${v}.crisis.aviso`)),
    ),
  ];
}
function unaSalida({ mandar }: Contexto, e: Empresa, p: PrevisionSalida): HTMLElement {
  const { salida: s } = p;
  const explica = s === 'prestar' && mandaEnElla(e) ? 'ponerDinero' : s;
  return el(
    'li',
    { 'data-salida': s },
    el(
      'div',
      { class: 'recursos__titulo' },
      icono(ICONO_SALIDA[s]),
      el('strong', {}, t(`${v}.crisis.salidas.${s}`)),
    ),
    nota(t(`${v}.crisis.explica.${explica}`)),
    cifras(
      cifra(
        t(`${v}.crisis.cuesta`),
        p.coste ? dolares(p.coste) : t(`${v}.crisis.gratis`),
        p.coste ? 'mal' : undefined,
      ),
      ...(s === 'caer'
        ? []
        : [
            cifra(
              t(`${v}.crisis.${s === 'comprador' ? 'saleComprador' : 'sale'}`),
              porCiento(p.sale),
            ),
          ]),
      cifra(
        t(`${v}.crisis.${p.empleos < 0 ? 'pierde' : 'conserva'}`),
        enteros(Math.abs(p.empleos)),
        tonoDe(p.empleos),
      ),
      cifra(t(`${v}.crisis.popularidad`), conSigno(p.popularidad), tonoDe(p.popularidad)),
    ),
    p.no
      ? nota(t(`${v}.crisis.no.${p.no}`))
      : boton(
          t(`${v}.crisis.elegir`),
          () => {
            sonar(s === 'caer' ? 'cambioDePrecio' : 'presupuestoAprobado');
            mandar({ crisis: s });
          },
          { class: s === 'caer' ? 'boton boton--peligro' : 'boton', 'data-foco': `salida-${s}` },
        ),
  );
}
function elTramite({ opciones, estado }: Contexto): HTMLElement[] {
  const tramite = empresasEnTramite(estado.gabinete);
  if (!tramite) return [];
  const suyo = listaDeTramites(opciones, { solo: tramite.id });
  return [
    el(
      'section',
      { class: 'banco__panel', 'data-parte': 'tramite' },
      titulo(t('juego.consejo.enTramite')),
      ...(suyo
        ? [suyo.lista]
        : [nota(t(`${v}.enTramite`, { fecha: formatearFechaLarga(tramite.vota) }))]),
    ),
  ];
}

// ── Crear una empresa pública ──

/** Una lista para elegir, con su nombre. */
function lista(
  nombre: string,
  foco: string,
  opciones: readonly (readonly [valor: string, texto: string])[],
  actual: string,
  alElegir: (valor: string) => void,
): HTMLElement {
  const elegir = el(
    'select',
    { class: 'lugar__lista', 'aria-label': nombre, 'data-foco': foco },
    ...opciones.map(([valor, texto]) =>
      el('option', { value: valor, ...(valor === actual ? { selected: '' } : {}) }, texto),
    ),
  );
  elegir.addEventListener('change', () => {
    sonar('pestana');
    elegir.blur();
    alElegir(elegir.value);
  });
  return el('label', { class: 'sectores__pais' }, el('span', {}, nombre), elegir);
}
/** Los sectores donde mejor saldría, de los que tienen grandes empresas. */
const losMejores = ({ estado, pais, partida }: Contexto, tamano: TamanoPlan): Rama[] =>
  [
    ...new Set(
      (['crea', 'moderniza'] as const).flatMap((clase) =>
        candidatos(estado, pais, clase, tamano, partida.fecha)
          .filter((x) => RAMAS_CON_EMPRESA.includes(x.rama))
          .slice(0, 3)
          .map((x) => x.rama),
      ),
    ),
  ].slice(0, 5);
function laNueva(contexto: Contexto, crea: NonNullable<Mirada['crea']>): HTMLElement {
  const { partida, pais, estado, repintar } = contexto;
  const { tamano } = crea;
  const buenos = losMejores(contexto, tamano);
  const rama = crea.rama ?? buenos[0] ?? RAMAS_CON_EMPRESA[0]!;
  const zonas = zonasDe(estado);
  const region = crea.region ?? mejorRegion(estado, 'crea', rama);
  const poner = (cambio: Partial<typeof crea>): void => {
    mirada.crea = { ...crea, ...cambio };
    repintar();
  };
  const no = impideCrear(estado, { rama, region });
  const p = preverCrear(partida, pais, { rama, region, tamano });
  const conMas = (n: number, texto: string): string => (n < 0 ? '−' : '') + texto;
  const fila = (id: 'produce' | 'gana' | 'empleos', de: Record<ResultadoLey, number>) =>
    el(
      'tr',
      { 'data-que': id },
      el('th', { scope: 'row' }, t(`${v}.crear.previsto.${id}`)),
      ...RESULTADOS.map((r) =>
        el(
          'td',
          id === 'gana' && de[r] ? { 'data-tono': de[r] > 0 ? 'bien' : 'mal' } : {},
          conMas(de[r], id === 'empleos' ? enteros(de[r]) : dolares(Math.abs(de[r]))),
        ),
      ),
    );
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'crear' },
    titulo(t(`${v}.crear.titulo`)),
    nota(t(`${v}.crear.texto`)),
    el(
      'div',
      { class: 'industria__candidatos', role: 'group' },
      el('span', {}, t(`${v}.crear.mejores`)),
      ...buenos.map((r) => {
        const b = boton(
          '',
          () => {
            sonar('pestana');
            mirada.crea = { tamano, rama: r };
            repintar();
          },
          {
            class: 'industria__candidato',
            'aria-pressed': String(r === rama),
            'data-foco': `crear-${r}`,
          },
        );
        b.append(icono(ICONO_RAMA[r]), el('span', {}, nombreRama(r)));
        return b;
      }),
    ),
    lista(
      t(`${v}.crear.sector`),
      'crear-sector',
      RAMAS_CON_EMPRESA.map((r): [string, string] => [r, nombreRama(r)]).sort((a, b) =>
        a[1].localeCompare(b[1], 'es'),
      ),
      rama,
      (r) => {
        mirada.crea = { tamano, rama: r as Rama };
        repintar();
      },
    ),
    ...(zonas.length > 1
      ? [
          lista(
            t(`${v}.crear.region`),
            'crear-region',
            zonas
              .map((z): [string, string] => [z, nombreZona(z, partida)])
              .sort((a, b) => a[1].localeCompare(b[1], 'es')),
            region,
            (z) => poner({ region: z, rama }),
          ),
        ]
      : []),
    eleccion(
      t(`${v}.crear.tamano`),
      TAMANOS_PLAN,
      tamano,
      (x) => t(`${v}.crear.tamanos.${x}`),
      (x) => poner({ tamano: x, rama, region }),
    ),
    ...(p
      ? [
          el(
            'div',
            { class: 'industria__previsto', 'aria-live': 'polite' },
            cifras(
              cifra(t(`${v}.crear.previsto.total`), dolares(p.total), 'mal'),
              cifra(t(`${v}.crear.previsto.anual`), dolares(p.anual), 'mal'),
              cifra(
                t(`${v}.crear.previsto.anios`),
                t('juego.industria.anios', { n: String(p.anios) }),
              ),
              cifra(t(`${v}.previsto.popularidad`), conSigno(p.popularidad), tonoDe(p.popularidad)),
            ),
            el('h5', {}, t('juego.industria.comoSale')),
            barraDeResultados(p.sale),
            el(
              'table',
              { class: 'banco__tabla infra__tabla industria__tabla' },
              el(
                'thead',
                {},
                el(
                  'tr',
                  {},
                  el('td', {}, ''),
                  ...(['siBien', 'siRegular', 'siMal'] as const).map((x) =>
                    el('th', { scope: 'col' }, t(`juego.industria.previsto.${x}`)),
                  ),
                ),
              ),
              el(
                'tbody',
                {},
                fila('produce', p.produce),
                fila('gana', p.gana),
                fila('empleos', p.empleos),
              ),
            ),
            el('h5', {}, t('juego.industria.porQue')),
            el(
              'ul',
              { class: 'sectores__motivos' },
              ...p.factores.map(([f, n]) => {
                const puntos = Math.round(100 * n);
                return el(
                  'li',
                  {
                    'data-factor': f,
                    'data-tono': puntos > 0 ? 'bien' : puntos < 0 ? 'mal' : undefined,
                  },
                  el('span', {}, t(`juego.industria.factores.${f}`)),
                  el('strong', {}, puntos ? conSigno(puntos) : '0'),
                );
              }),
            ),
          ),
        ]
      : []),
    ...(no
      ? [nota(t(`${v}.impide.${no}`))]
      : elBotonDe(contexto, { hace: 'crea', rama, region, tamano }, t(`${v}.crear.hacer`), {
          sonido: 'fabricaNueva',
          luego: () => delete mirada.crea,
        })),
    el(
      'div',
      { class: 'gob__acciones' },
      boton(
        t(`${v}.crear.cerrar`),
        () => {
          sonar('pestana');
          delete mirada.crea;
          repintar();
        },
        { 'data-foco': 'crear-cerrar' },
      ),
    ),
  );
}
function lasObras({ estado, partida }: Contexto): HTMLElement[] {
  const obras = estado.empresas.obras ?? [];
  if (!obras.length) return [];
  return [
    el(
      'section',
      { class: 'banco__panel', 'data-parte': 'obras' },
      titulo(t(`${v}.crear.enObras`), obras.length),
      el(
        'ul',
        { class: 'industria__lista' },
        ...obras.map((o) => {
          const lleva =
            (Date.parse(partida.fecha) - Date.parse(o.desde)) /
            (Date.parse(o.hasta) - Date.parse(o.desde));
          const barra = el('div', { class: 'industria__progreso' }, el('i', {}));
          barra.style.setProperty('--avance', String(Math.min(1, Math.max(0, lleva))));
          return el(
            'li',
            {},
            icono(ICONO_RAMA[o.rama]),
            el(
              'span',
              {},
              t(`${v}.crear.obra`, {
                sector: nombreRama(o.rama),
                region: o.region ? nombreZona(o.region, partida) : '',
                fecha: formatearMes(o.hasta),
              }),
              ' · ',
              t(`${v}.crear.obraCuesta`, { n: dolares(o.anual * estado.economia.nivelPrecios) }),
              barra,
            ),
          );
        }),
      ),
    ),
  ];
}
/** Las empresas que ya se llevan en su propia pantalla. */
function lasOtras({ opciones: { irAOtra } }: Contexto): HTMLElement[] {
  if (!irAOtra) return [];
  return [
    el(
      'section',
      { class: 'banco__panel', 'data-parte': 'otras' },
      titulo(t(`${v}.otras`)),
      el(
        'div',
        { class: 'industria__candidatos' },
        ...(Object.keys(OTRAS_EMPRESAS) as OtraEmpresa[]).map((x) => {
          const b = boton(
            '',
            () => {
              sonar('pestana');
              irAOtra(x);
            },
            { class: 'industria__candidato', 'data-foco': `otra-${x}` },
          );
          b.append(icono(OTRAS_EMPRESAS[x]), el('span', {}, t(`${v}.otrasSitios.${x}`)));
          return b;
        }),
      ),
    ),
  ];
}
