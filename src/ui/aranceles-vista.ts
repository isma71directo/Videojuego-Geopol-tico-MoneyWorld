/**
 * Economía › Comercio › Aranceles (Fase 57): lo que pagan los demás por vender en el país. Los aranceles por grupos de
 * productos, los especiales contra un país, las cuotas y las ayudas a la exportación; antes de decidir se ve lo que se recauda, lo
 * que suben los precios, qué sectores ganan o pierden y quién puede responder. En una unión aduanera se pide y se vota.
 */
import { urlBandera, urlBanderaUE } from '../av/banderas';
import { icono, type NombreIcono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares } from '../compartido/formato';
import { t } from '../i18n';
import {
  arancelesDe,
  arancelesDe2010,
  arancelMedio,
  CUPOS,
  GRUPOS,
  LIMITE_ARANCEL,
  loQueRecaudan,
  loQueVendePorGrupos,
  PRIMAS,
  type Grupo,
} from '../sim/aranceles';
import { conComercio, sociosDe, type ConComercio } from '../sim/comercio';
import {
  barrerasEntre,
  cabezaDe,
  preverArancel,
  preverPrima,
  sePuedeDenunciar,
  valorDeAhora,
  type AccionAranceles,
  type Barrera,
  type CambioArancel,
  type Danado,
  type PrevisionArancel,
  type PrevisionVoto,
  type Queja,
  type Votacion,
} from '../sim/decidir-aranceles';
import type { Partida } from '../sim/partida';
import type { Rama } from '../sim/ramas';
import { hayTratado } from '../sim/libre-comercio';
import { aduanaDe, esUnionAduanera } from '../sim/tratados';
import { crearDeslizador } from './componentes/deslizador';
import { sonar } from './componentes/sonidos';
import type { OpcionesGobierno } from './consejo-vista';
import { el } from './dom';
import { boton, cifra, cifras, desplegable, nota, porCiento, titulo } from './gobierno-piezas';
import { conSigno, nombrePais } from './hechos-vista';
import {
  describirArancel,
  grupoEnFrase,
  ICONO_GRUPO,
  mayuscula,
  nombreAduana,
  nombreGrupo,
  puntos,
} from './nombres-aranceles';
import { ICONO_RAMA, nombreRama } from './nombres-ramas';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/industria.css';
import './estilos/empresas.css';
import './estilos/inversores.css';
import './estilos/comercio.css';
import './estilos/contratos.css';
import './estilos/aranceles.css';

const v = 'juego.aranceles';
type Medio = 'general' | 'contra' | 'cupo' | 'prima';
const MEDIOS: readonly Medio[] = ['general', 'contra', 'cupo', 'prima'];
const ICONO_MEDIO: Readonly<Record<Medio, NombreIcono>> = {
  general: 'aduana',
  contra: 'diana',
  cupo: 'barrera',
  prima: 'exportar',
};
/** Lo que se piensa cambiar. */
interface Mirada {
  partida: string;
  grupo: Grupo;
  medio: Medio;
  con?: string;
  /** Sin decirlo, lo que hay. */
  valor?: number;
}
let mirada: Mirada = { partida: '', grupo: 'vehiculos', medio: 'general' };
/** Abre la pantalla con algo ya elegido (desde la ficha de un socio). */
export function mirarAranceles(partida: Partida, cambios: Partial<Omit<Mirada, 'partida'>>): void {
  mirada = {
    ...(mirada.partida === partida.id ? mirada : { grupo: 'vehiculos', medio: 'general' }),
    partida: partida.id,
    valor: undefined,
    ...cambios,
  };
}

interface Contexto {
  partida: Partida;
  pais: string;
  /** Quién decide los aranceles: el país o su unión. */
  aduana: string;
  estado: ConComercio;
  repintar: () => void;
  mandar: (accion: AccionAranceles) => void;
}
export function vistaAranceles(opciones: OpcionesGobierno): VistaRefrescable {
  const { partida } = opciones;
  if (mirada.partida !== partida.id) mirarAranceles(partida, {});
  const vista = crearVista(
    'banco poblacion infra recursos sectores industria empresas inversores comercio contratos aranceles',
    (sitio) => {
      const pais = partida.jugador.paisId;
      const estado = partida.paises[pais];
      if (!conComercio(estado) || !estado.presupuesto) {
        sitio.replaceChildren(nota(t('juego.comercio.sinDatos')));
        return;
      }
      const repintar = (): void => vista.actualizar();
      const contexto: Contexto = {
        partida,
        pais,
        aduana: aduanaDe(partida, pais),
        estado,
        repintar,
        mandar: (accion) => {
          opciones.decidir({ tipo: 'aranceles', accion });
          repintar();
        },
      };
      sitio.replaceChildren(
        loDeAhora(contexto),
        ...lasVotaciones(contexto),
        ...lasQuejas(contexto),
        losGrupos(contexto),
        elCambio(contexto),
        lasBarreras(contexto),
      );
    },
  );
  return vista;
}
/** La bandera de un país o de la Unión Europea; las demás uniones, con un icono. */
export const bandera = (aduana: string): HTMLElement | SVGElement =>
  esUnionAduanera(aduana) && aduana !== 'UE'
    ? icono('organizaciones')
    : el('img', {
        class: 'inversores__bandera',
        src: aduana === 'UE' ? urlBanderaUE() : urlBandera(aduana),
        alt: '',
        loading: 'lazy',
      });
/** «+0,35 %», «−0,02 %»; «casi nada» si no se nota. */
export const conDosDecimales = (n: number): string =>
  Math.abs(n) < 5e-5
    ? t(`${v}.previsto.casiNada`)
    : `${n > 0 ? '+' : '−'}${Math.abs(100 * n).toLocaleString('es-ES', { maximumFractionDigits: 2 })} %`;
export const siSeNota = (n: number, tono: 'bien' | 'mal'): 'bien' | 'mal' | undefined =>
  Math.abs(n) < 5e-5 ? undefined : tono;
export const conSignoDinero = (n: number): string => `${n > 0 ? '+' : ''}${dolares(n)}`;

// ── Lo de ahora ──

function loDeAhora({ partida, pais, aduana, estado }: Contexto): HTMLElement {
  const { propias, ajenas } = barrerasEntre(partida, pais);
  const c = `${v}.cifras`;
  const enUnion = esUnionAduanera(aduana);
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'ahora' },
    titulo(t(`${v}.titulo`)),
    nota(
      enUnion
        ? t(`${v}.enUnion`, { union: nombreAduana(aduana) })
        : t(`${v}.suya`, { pais: nombrePais(pais) }),
    ),
    cifras(
      cifra(t(`${c}.medio`), puntos(arancelMedio(estado)), undefined, t(`${c}.medioAyuda`)),
      cifra(t(`${c}.recauda`), dolares(loQueRecaudan(estado)), undefined, t(`${c}.recaudaAyuda`)),
      cifra(t(`${c}.decide`), enUnion ? mayuscula(nombreAduana(aduana)) : t(`${c}.gobierno`)),
      cifra(t(`${c}.propias`), String(propias.length)),
      cifra(t(`${c}.ajenas`), String(ajenas.length), ajenas.length ? 'mal' : undefined),
    ),
  );
}

// ── Lo que se vota en la unión ──

function lasVotaciones(contexto: Contexto): HTMLElement[] {
  const { partida, aduana } = contexto;
  const suyas = (partida.votaciones ?? []).filter(
    (x) => x.union === aduana && x.fecha >= partida.fecha,
  );
  return suyas.map((x) => unaVotacion(contexto, x));
}
function unaVotacion({ partida, pais, mandar }: Contexto, x: Votacion): HTMLElement {
  const c = `${v}.votacion`;
  const mia = x.pide === pais;
  const voto = (favor: boolean): HTMLElement =>
    boton(
      t(`${c}.${favor ? 'favor' : 'contra'}`),
      () => {
        sonar('votoCuenta');
        mandar({ vota: x.id, favor });
      },
      { 'aria-pressed': String(x.voto === favor), 'data-foco': `voto-${x.id}-${favor}` },
    );
  return el(
    'section',
    { class: 'banco__panel aranceles__pendiente', 'data-parte': 'votacion' },
    titulo(t(`${c}.titulo`, { union: nombreAduana(x.union) })),
    el(
      'div',
      { class: 'contratos__que' },
      icono('urna'),
      el(
        'p',
        {},
        t(`${c}.pide`, { pais: nombrePais(x.pide), cambio: describirArancel(x.cambio) }),
        el('small', {}, t(`${c}.fecha`, { fecha: formatearFechaLarga(x.fecha) })),
      ),
    ),
    mia
      ? nota(t(`${c}.propia`))
      : el(
          'div',
          { class: 'banco__botones contratos__opciones', role: 'group' },
          el('span', {}, t(`${c}.voto`, { pais: nombrePais(pais) })),
          voto(true),
          voto(false),
          ...(x.voto === undefined ? [el('small', {}, t(`${c}.sinVoto`))] : []),
        ),
    ...('general' in x.cambio
      ? [nota(t(`${c}.ahora`, { ahora: puntos(valorDeAhora(partida, x.union, x.cambio)) }))]
      : []),
  );
}

// ── Las denuncias ante la OMC ──

function lasQuejas({ partida, pais, aduana, mandar }: Contexto): HTMLElement[] {
  const mias = (partida.quejas ?? []).filter((q) =>
    [q.de, q.contra].some((a) => a === aduana || a === pais),
  );
  if (!mias.length) return [];
  const c = `${v}.omc`;
  const una = (q: Queja): HTMLElement => {
    const propia = q.de === aduana || q.de === pais;
    const otro = propia ? q.contra : q.de;
    const decide = q.hasta && !propia && !esUnionAduanera(q.contra);
    const responder = (cumple: boolean): HTMLElement =>
      boton(
        t(`${c}.${cumple ? 'cumplir' : 'mantener'}`),
        () => {
          sonar(cumple ? 'fronteraAbre' : 'fronteraCierra');
          mandar({ fallo: q.id, cumple });
        },
        { 'data-foco': `fallo-${q.id}-${cumple}` },
      );
    return el(
      'li',
      { 'data-queja': q.id, 'data-falla': decide ? '' : undefined },
      el(
        'div',
        { class: 'contratos__que' },
        bandera(otro),
        el(
          'p',
          {},
          el(
            'strong',
            {},
            t(`${c}.${decide ? 'perdida' : propia ? 'propia' : 'ajena'}`, {
              otro: propia ? nombreAduana(otro) : mayuscula(nombreAduana(otro)),
            }),
          ),
          el(
            'small',
            {},
            `${mayuscula(t(`${v}.noticia.medida.${q.medida.clase}`, { grupo: grupoEnFrase(q.medida.grupo) }))}. ${t(
              `${c}.${q.hasta ? 'plazo' : 'fallo'}`,
              { fecha: formatearFechaLarga(q.hasta ?? q.fecha) },
            )}`,
          ),
        ),
      ),
      ...(decide
        ? [
            nota(t(`${c}.perdidaAyuda`)),
            el('div', { class: 'banco__botones' }, responder(true), responder(false)),
          ]
        : []),
    );
  };
  return [
    el(
      'section',
      { class: 'banco__panel', 'data-parte': 'omc' },
      titulo(t(`${c}.titulo`), mias.length),
      el('ul', { class: 'contratos__lista' }, ...mias.map(una)),
    ),
  ];
}

// ── Los grupos de productos ──

function losGrupos({ partida, pais, aduana, estado, repintar }: Contexto): HTMLElement {
  const g0 = `${v}.tabla`;
  const suyos = arancelesDe(estado);
  const antes = arancelesDe2010(pais, estado);
  const cupos = partida.aduanas?.[aduana]?.cupos ?? {};
  const { primas = {} } = estado.comercio;
  const tope = Math.max(30, ...GRUPOS.map((g) => suyos[g]));
  const fila = (g: Grupo): HTMLElement => {
    const elegido = g === mirada.grupo;
    const cambia = suyos[g] - antes[g];
    const prima = primas[g] ?? 0;
    const cupo = cupos[g] ?? 1;
    const b = el(
      'button',
      {
        type: 'button',
        class: 'aranceles__grupo',
        'aria-pressed': String(elegido),
        'data-foco': `grupo-${g}`,
        'data-grupo': g,
      },
      icono(ICONO_GRUPO[g]),
      el('strong', {}, nombreGrupo(g)),
      el(
        'span',
        { class: 'aranceles__barra', 'aria-hidden': 'true' },
        el('i', { style: `inline-size: ${(100 * suyos[g]) / tope}%` }),
        el('b', { style: `inset-inline-start: ${(100 * antes[g]) / tope}%` }),
      ),
      el('em', {}, puntos(suyos[g])),
      el(
        'small',
        {},
        [
          Math.abs(cambia) < 0.05
            ? t(`${g0}.igual`)
            : t(`${g0}.cambia`, { n: conSigno(Math.round(10 * cambia) / 10) }),
          ...(cupo < 1 ? [t(`${g0}.cupo`, { n: puntos(100 * cupo) })] : []),
          ...(prima ? [t(`${g0}.prima`, { n: puntos(100 * PRIMAS[prima]!) })] : []),
        ].join(' · '),
      ),
    );
    b.addEventListener('click', () => {
      sonar('pestana');
      Object.assign(mirada, { grupo: g, valor: undefined });
      repintar();
    });
    return el('li', {}, b);
  };
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'grupos' },
    titulo(t(`${g0}.titulo`)),
    nota(t(`${g0}.nota`)),
    el('ul', { class: 'aranceles__grupos' }, ...GRUPOS.map(fila)),
  );
}

// ── Cambiar algo ──

/** Los países con los que más se comercia y a los que se puede poner un arancel. */
function candidatos({ partida, pais, aduana }: Contexto, grupo: Grupo): string[] {
  const vende = loQueVendePorGrupos(partida);
  const cuanto = new Map<string, number>();
  for (const s of sociosDe(partida, pais)?.lista ?? []) {
    const suya = aduanaDe(partida, s.pais);
    if (suya === aduana) continue;
    cuanto.set(suya, (cuanto.get(suya) ?? 0) + s.compra * vende(s.pais)[grupo]);
  }
  return [...cuanto]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([id]) => id);
}
function elCambio(contexto: Contexto): HTMLElement {
  const { partida, pais, aduana, estado, repintar } = contexto;
  const { grupo, medio } = mirada;
  const c = `${v}.cambiar`;
  const elige = (cambios: Partial<Mirada>): void => {
    sonar('pestana');
    Object.assign(mirada, cambios);
    repintar();
  };
  const opcion = (
    foco: string,
    dibujo: HTMLElement | SVGElement | null,
    texto: string,
    es: boolean,
    cambios: Partial<Mirada>,
  ): HTMLElement => {
    const b = boton('', () => elige(cambios), {
      class: 'industria__candidato',
      'aria-pressed': String(es),
      'data-foco': foco,
    });
    if (dibujo) b.append(dibujo);
    b.append(el('span', {}, texto));
    return b;
  };
  const suyos = medio === 'contra' ? candidatos(contexto, grupo) : [];
  const con =
    mirada.con && aduanaDe(partida, mirada.con) !== aduana
      ? aduanaDe(partida, mirada.con)
      : suyos[0];
  const otros = Object.keys(partida.paises)
    .filter((id) => conComercio(partida.paises[id]) && aduanaDe(partida, id) !== aduana)
    .map((id) => aduanaDe(partida, id));
  const hijos: (HTMLElement | null)[] = [];
  if (medio === 'contra') {
    hijos.push(
      el(
        'div',
        { class: 'industria__candidatos', role: 'group', 'aria-label': t(`${c}.pais`) },
        el('span', {}, t(`${c}.aQuien`)),
        ...suyos.map((id) =>
          opcion(`contra-${id}`, bandera(id), mayuscula(nombreAduana(id)), id === con, {
            con: id,
            valor: undefined,
          }),
        ),
      ),
      desplegable(
        t(`${c}.otroPais`),
        'arancel-pais',
        [...new Set(otros)]
          .map((id): [string, string] => [id, mayuscula(nombreAduana(id))])
          .sort((a, b) => a[1].localeCompare(b[1], 'es')),
        con ?? '',
        (id) => elige({ con: id, valor: undefined }),
      ),
    );
  }
  if (medio === 'prima') {
    const ahora = estado.comercio.primas?.[grupo] ?? 0;
    const nivel = mirada.valor ?? ahora;
    hijos.push(
      el(
        'div',
        { class: 'industria__candidatos', role: 'group', 'aria-label': t(`${c}.nivel`) },
        ...PRIMAS.map((n, i) =>
          opcion(`prima-${i}`, null, i ? puntos(100 * n) : t(`${c}.sinPrima`), i === nivel, {
            valor: i,
          }),
        ),
      ),
      laPrima(contexto, grupo, nivel),
    );
  } else {
    const base = { general: grupo, valor: 0 } as CambioArancel;
    const pide: CambioArancel =
      medio === 'general'
        ? base
        : medio === 'cupo'
          ? { cupo: grupo, parte: 1 }
          : { contra: con ?? '', grupo, valor: 0 };
    const ahora = valorDeAhora(partida, aduana, pide);
    const valor = mirada.valor ?? ahora;
    const cambio: CambioArancel =
      'cupo' in pide ? { ...pide, parte: valor } : { ...pide, valor: Math.round(10 * valor) / 10 };
    if (medio === 'cupo') {
      hijos.push(
        el(
          'div',
          { class: 'industria__candidatos', role: 'group', 'aria-label': t(`${c}.cuanto`) },
          el('span', {}, t(`${c}.entra`)),
          ...CUPOS.map((n) =>
            opcion(`cupo-${n}`, null, n < 1 ? puntos(100 * n) : t(`${c}.sinCupo`), n === valor, {
              valor: n,
            }),
          ),
        ),
      );
    } else if (medio === 'general' || con) {
      const deslizador = crearDeslizador({
        etiqueta: t(`${c}.${medio}`),
        min: 0,
        max: LIMITE_ARANCEL,
        paso: 0.1,
        valor: Math.round(10 * valor) / 10,
        formato: (n) => puntos(n),
        alCambiar: (n) => {
          mirada.valor = n;
          repintar();
        },
      });
      deslizador.elemento.querySelector('input')!.dataset.foco = 'arancel-valor';
      hijos.push(deslizador.elemento);
    }
    if (medio !== 'contra' || con) {
      hijos.push(loPrevisto(contexto, cambio, preverArancel(partida, pais, cambio)));
    }
  }
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'cambiar' },
    titulo(`${t(`${c}.titulo`)}: ${nombreGrupo(grupo).toLocaleLowerCase('es')}`),
    el(
      'div',
      { class: 'industria__candidatos', role: 'group', 'aria-label': t(`${c}.medio`) },
      ...MEDIOS.map((m) =>
        opcion(`medio-${m}`, icono(ICONO_MEDIO[m]), t(`${c}.medios.${m}`), m === medio, {
          medio: m,
          valor: undefined,
        }),
      ),
    ),
    nota(t(`${c}.ayuda.${medio}`)),
    ...hijos,
  );
}
/** Los sectores que ganan y los que pierden. */
export function losSectores(sectores: { rama: Rama; cambio: number }[]): HTMLElement | null {
  const c = `${v}.previsto`;
  const lista = (cuales: typeof sectores, tono: 'bien' | 'mal'): HTMLElement | null =>
    cuales.length
      ? el(
          'div',
          { class: 'aranceles__sectores', 'data-tono': tono },
          el('h5', {}, t(`${c}.${tono === 'bien' ? 'ganan' : 'pierden'}`)),
          el(
            'ul',
            {},
            ...cuales.map(({ rama, cambio }) =>
              el(
                'li',
                {},
                icono(ICONO_RAMA[rama]),
                el('span', {}, nombreRama(rama)),
                el('strong', {}, `${conSigno(Math.round(1000 * cambio) / 10)} %`),
              ),
            ),
          ),
        )
      : null;
  const [ganan, pierden] = [
    sectores.filter((s) => s.cambio > 0).slice(0, 4),
    sectores
      .filter((s) => s.cambio < 0)
      .reverse()
      .slice(0, 4),
  ];
  return ganan.length || pierden.length
    ? el('div', { class: 'aranceles__quienes' }, lista(ganan, 'bien'), lista(pierden, 'mal'))
    : null;
}
/** Los países que dejarían de vender, y si pueden responder. */
function losDanados(danados: Danado[]): HTMLElement | null {
  const c = `${v}.previsto`;
  if (!danados.length) return null;
  const probable = (n: number): string => (n >= 0.6 ? 'mucho' : n >= 0.25 ? 'puede' : 'poco');
  return el(
    'div',
    { class: 'aranceles__danados' },
    el('h5', {}, t(`${c}.danados`)),
    el(
      'ul',
      {},
      ...danados
        .slice(0, 5)
        .map((d) =>
          el(
            'li',
            { 'data-aduana': d.aduana },
            bandera(d.aduana),
            el('span', {}, mayuscula(nombreAduana(d.aduana))),
            el('strong', {}, t(`${c}.menos`, { dinero: dolares(d.ventas) })),
            el(
              'small',
              { 'data-responde': probable(d.responde) },
              d.responde > 0
                ? t(`${c}.responde.${probable(d.responde)}`, { n: porCiento(d.responde) })
                : t(`${c}.responde.no`),
            ),
          ),
        ),
    ),
  );
}
/** Lo que se prevé que voten los países de la unión. */
export function elVoto(con: PrevisionVoto): HTMLElement {
  const c = `${v}.previsto`;
  return el(
    'div',
    { class: 'aranceles__voto', 'data-tono': con.probable >= 0.5 ? 'bien' : 'mal' },
    icono('urna'),
    el(
      'p',
      {},
      t(`${c}.voto`, {
        union: nombreAduana(con.union),
        favor: con.aFavor,
        paises: con.paises,
        gente: porCiento(con.poblacion),
      }),
      el(
        'small',
        {},
        t(`${c}.votoAyuda`, {
          probable: porCiento(con.probable),
          fecha: formatearFechaLarga(con.fecha),
        }),
      ),
    ),
  );
}
function loPrevisto(
  { partida, pais, aduana, mandar }: Contexto,
  cambio: CambioArancel,
  p: PrevisionArancel,
): HTMLElement {
  const c = `${v}.previsto`;
  const enUnion = esUnionAduanera(aduana);
  if (p.no === 'igual' || p.no === 'sinDatos') {
    return el('div', { class: 'industria__previsto aranceles__previsto' }, nota(t(`${c}.igual`)));
  }
  const tratado = 'contra' in cambio && hayTratado(partida, pais, cambio.contra);
  const con = p.voto;
  return el(
    'div',
    { class: 'industria__previsto aranceles__previsto', 'aria-live': 'polite' },
    el('h5', {}, t(`${c}.titulo`)),
    cifras(
      cifra(t(`${c}.recauda`), conSignoDinero(p.recauda), p.recauda < 0 ? 'mal' : 'bien'),
      cifra(
        t(`${c}.precios`),
        conDosDecimales(p.precios),
        siSeNota(p.precios, p.precios > 0 ? 'mal' : 'bien'),
        t(`${c}.preciosAyuda`),
      ),
      cifra(t(`${c}.compras`), conDosDecimales(p.compras)),
      cifra(
        t(`${c}.produccion`),
        conDosDecimales(p.produccion),
        siSeNota(p.produccion, p.produccion < 0 ? 'mal' : 'bien'),
        t(`${c}.produccionAyuda`),
      ),
    ),
    losSectores(p.sectores),
    losDanados(p.danados),
    ...(tratado
      ? [
          nota(t(`${c}.tratado`, { con: nombreAduana(cambio.contra) }), {
            clase: 'contratos__aviso',
          }),
        ]
      : []),
    ...(con ? [elVoto(con)] : []),
    ...(p.no
      ? [
          nota(t(`${c}.no.${p.no}`, { fecha: p.desde ? formatearFechaLarga(p.desde) : '' }), {
            clase: 'aviso',
          }),
        ]
      : []),
    el(
      'div',
      { class: 'banco__botones' },
      boton(
        t(`${c}.${enUnion ? 'pedir' : 'aplicar'}`, { cambio: describirArancel(cambio) }),
        () => {
          sonar(enUnion ? 'votacionEmpieza' : 'selloDeAduana');
          mirada.valor = undefined;
          mandar({ cambia: cambio });
        },
        {
          class: 'boton boton--principal',
          'data-foco': 'aplicar',
          disabled: p.no ? '' : undefined,
        },
      ),
    ),
  );
}
function laPrima({ partida, pais, mandar }: Contexto, grupo: Grupo, nivel: number): HTMLElement {
  const c = `${v}.previsto`;
  const p = preverPrima(partida, pais, grupo, nivel);
  if (p.no)
    return el('div', { class: 'industria__previsto aranceles__previsto' }, nota(t(`${c}.igual`)));
  return el(
    'div',
    { class: 'industria__previsto aranceles__previsto', 'aria-live': 'polite' },
    el('h5', {}, t(`${c}.titulo`)),
    cifras(cifra(t(`${c}.cuesta`), dolares(p.coste), p.coste > 0 ? 'mal' : 'bien')),
    losSectores(p.sectores),
    nota(t(`${c}.primaAviso`)),
    el(
      'div',
      { class: 'banco__botones' },
      boton(
        t(`${c}.${nivel ? 'ayudar' : 'quitarAyuda'}`, {
          grupo: grupoEnFrase(grupo),
          n: puntos(100 * PRIMAS[nivel]!),
        }),
        () => {
          sonar('accionHecha');
          mirada.valor = undefined;
          mandar({ prima: grupo, nivel });
        },
        { class: 'boton boton--principal', 'data-foco': 'aplicar' },
      ),
    ),
  );
}

// ── Las barreras entre países ──

function lasBarreras(contexto: Contexto): HTMLElement {
  const { partida, pais, aduana, mandar, repintar } = contexto;
  const { propias, ajenas } = barrerasEntre(partida, pais);
  const c = `${v}.barreras`;
  const enUnion = esUnionAduanera(aduana);
  const piensa = (con: string, valor: number, grupo: Grupo): void => {
    sonar('pestana');
    Object.assign(mirada, { medio: 'contra', con, valor, grupo });
    repintar();
    document
      .querySelector('[data-parte="cambiar"]')
      ?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  };
  const una = (x: Barrera, suya: boolean): HTMLElement => {
    const otro = suya ? x.a : x.de;
    const medida = { clase: 'contra' as const, grupo: x.grupo, contra: x.a };
    return el(
      'li',
      { 'data-barrera': `${x.de}-${x.a}-${x.grupo}` },
      el(
        'div',
        { class: 'contratos__que' },
        bandera(otro),
        el(
          'p',
          {},
          el(
            'strong',
            {},
            t(`${c}.${suya ? 'propia' : 'ajena'}`, {
              otro: suya ? nombreAduana(otro) : mayuscula(nombreAduana(otro)),
              grupo: grupoEnFrase(x.grupo),
              n: puntos(x.valor),
            }),
          ),
          el(
            'small',
            {},
            [
              t(`${c}.desde`, { fecha: formatearFechaLarga(x.desde) }),
              ...(x.responde ? [t(`${c}.responde`)] : []),
            ].join(' '),
          ),
        ),
      ),
      el(
        'div',
        { class: 'banco__botones' },
        ...(suya
          ? [
              boton(
                t(`${c}.${enUnion ? 'pedirRetirar' : 'retirar'}`),
                () =>
                  enUnion
                    ? piensa(otro, 0, x.grupo)
                    : (sonar('fronteraAbre'),
                      mandar({ cambia: { contra: otro, grupo: x.grupo, valor: 0 } })),
                { 'data-foco': `retirar-${otro}-${x.grupo}` },
              ),
            ]
          : [
              boton(t(`${c}.igual`), () => piensa(otro, x.valor, elQueMasVende(contexto, otro)), {
                'data-foco': `igual-${otro}-${x.grupo}`,
              }),
              ...(sePuedeDenunciar(partida, pais, otro, medida)
                ? [
                    boton(
                      t(`${c}.denunciar`),
                      () => {
                        sonar('pagina');
                        mandar({ denuncia: otro, medida });
                      },
                      { 'data-foco': `denunciar-${otro}-${x.grupo}` },
                    ),
                  ]
                : []),
            ]),
      ),
    );
  };
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'barreras' },
    titulo(t(`${c}.titulo`), propias.length + ajenas.length),
    ...(propias.length + ajenas.length
      ? [
          el(
            'ul',
            { class: 'contratos__lista' },
            ...ajenas.map((x) => una(x, false)),
            ...propias.map((x) => una(x, true)),
          ),
        ]
      : [nota(t(`${c}.ninguna`))]),
  );
}
/** Lo que más vende otro país, para responderle donde más le duele. */
function elQueMasVende({ partida }: Contexto, otro: string): Grupo {
  const suyo = loQueVendePorGrupos(partida)(cabezaDe(partida, otro));
  return GRUPOS.reduce((a, b) => (suyo[b] > suyo[a] ? b : a));
}
