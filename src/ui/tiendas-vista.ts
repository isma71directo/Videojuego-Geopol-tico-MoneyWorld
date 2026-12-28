/**
 * Economía › Comercio interior: dónde se compra en el país, las leyes de horarios, grandes superficies y venta por internet, la
 * ayuda a las tiendas de barrio y las cadenas de otros países que quieren abrir. Antes de decidir se ve lo que cambiaría.
 */
import { urlBandera } from '../av/banderas';
import { formatearFechaLarga } from '../compartido/fechas';
import { dineroConSigno, enteros } from '../compartido/formato';
import { t } from '../i18n';
import medidas from '../sim/config/medidas.json';
import {
  loQueCambia,
  OPINAN,
  preverAyudaTiendas,
  preverCadena,
  preverTiendas,
  RESPUESTAS_CADENA,
  tiendasDesde,
  type AccionTiendas,
  type Opina,
  type RespuestaCadena,
} from '../sim/decidir-tiendas';
import { diaDeVotacion, tiendasEnTramite } from '../sim/medidas';
import type { Partida } from '../sim/partida';
import { habitantesDe } from '../sim/presupuesto';
import {
  conTiendas,
  dondeSeCompraEn,
  LEYES_TIENDAS,
  NIVELES_LEY,
  sinTiendaCerca,
  SITIOS,
  type CambioTiendas,
  type ConTiendas,
  type DondeSeCompra,
  type EfectoTiendas,
  type NivelAyuda,
} from '../sim/tiendas';
import { sonar } from './componentes/sonidos';
import type { OpcionesGobierno } from './consejo-vista';
import { el, type Hijo } from './dom';
import {
  boton,
  cambioPorCiento,
  cifra,
  cifras,
  nota,
  porCiento,
  titulo,
  tonoDe,
} from './gobierno-piezas';
import { conSigno, nombrePais } from './hechos-vista';
import {
  describirTiendas,
  dineroAlAnio,
  nivelLeyTiendas,
  nombreLeyTiendas,
} from './nombres-tiendas';
import { previsionVoto } from './parlamento-vista';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/industria.css';
import './estilos/inversores.css';
import './estilos/tiendas.css';

const v = 'juego.tiendas';
const NIVELES_AYUDA: readonly NivelAyuda[] = [0, 1, 2, 3];
/** Con quién se compara: países muy distintos. */
const OTROS = ['FRA', 'DEU', 'ITA', 'USA', 'JPN', 'MAR'];

let mirada: { partida: string; cambio: CambioTiendas; ayuda?: NivelAyuda | undefined } = {
  partida: '',
  cambio: {},
};
interface Contexto {
  partida: Partida;
  pais: string;
  estado: ConTiendas;
  elige: (cambios: Partial<typeof mirada>) => void;
  mandar: (accion: AccionTiendas) => void;
}
export function vistaTiendas(opciones: OpcionesGobierno): VistaRefrescable {
  const { partida } = opciones;
  if (mirada.partida !== partida.id) mirada = { partida: partida.id, cambio: {} };
  const vista = crearVista(
    'banco poblacion infra recursos sectores industria empresas inversores comercio tiendas',
    (sitio) => {
      const pais = partida.jugador.paisId;
      const estado = partida.paises[pais];
      if (!conTiendas(estado)) {
        sitio.replaceChildren(nota(t('juego.comercio.sinDatos')));
        return;
      }
      const contexto: Contexto = {
        ...{ partida, pais, estado },
        elige: (cambios) => {
          sonar('pestana');
          Object.assign(mirada, cambios);
          vista.actualizar();
        },
        mandar: (accion) => {
          opciones.decidir({ tipo: 'tiendas', accion });
          Object.assign(mirada, { cambio: {}, ayuda: undefined });
          vista.actualizar();
        },
      };
      sitio.replaceChildren(
        ...(estado.tiendas.cadena ? [laCadena(contexto)] : []),
        dondeSeCompra(contexto),
        lasLeyes(contexto),
        laAyuda(contexto),
      );
    },
  );
  return vista;
}

// ── Dónde se compra ──

/** Una barra con las tres partes. */
function barra(hay: DondeSeCompra): HTMLElement {
  return el(
    'span',
    { class: 'tiendas__barra' },
    ...SITIOS.map((s) => {
      const parte = el('i', {
        'data-sitio': s,
        title: `${t(`${v}.sitios.${s}`)}: ${Math.round(hay[s])} %`,
      });
      parte.style.setProperty('--parte', `${hay[s]}%`);
      return parte;
    }),
  );
}
/** El título de la tabla y qué es cada color, en el mismo orden que las columnas. */
const leyenda = (texto: string): HTMLElement =>
  el(
    'caption',
    {},
    el('span', {}, texto),
    ...SITIOS.map((s) =>
      el('span', { class: 'tiendas__clave' }, el('i', { 'data-sitio': s }), t(`${v}.sitios.${s}`)),
    ),
  );
function fila(nombre: Hijo, hay: DondeSeCompra, propio = false): HTMLElement {
  return el(
    'tr',
    propio ? { 'data-propio': '' } : {},
    el('th', { scope: 'row' }, nombre),
    el('td', { class: 'tiendas__grafico' }, barra(hay)),
    ...SITIOS.map((s) => el('td', {}, `${Math.round(hay[s])} %`)),
  );
}
function dondeSeCompra({ partida, pais, estado }: Contexto): HTMLElement {
  const { hay } = estado.tiendas;
  const lejos = sinTiendaCerca(hay) / 100;
  const otros = OTROS.filter((p) => p !== pais && partida.paises[p]).slice(0, 5);
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'donde' },
    titulo(t(`${v}.titulo`)),
    nota(t(`${v}.nota`)),
    el(
      'table',
      { class: 'tiendas__tabla' },
      leyenda(t(`${v}.de100`)),
      el(
        'tbody',
        {},
        fila(nombrePais(pais), hay, true),
        ...otros.map((p) =>
          fila(
            el(
              'span',
              {},
              el('img', {
                class: 'inversores__bandera',
                src: urlBandera(p),
                alt: '',
                loading: 'lazy',
              }),
              ' ',
              nombrePais(p),
            ),
            dondeSeCompraEn(partida, p),
          ),
        ),
      ),
    ),
    cifras(
      cifra(
        t(`${v}.cifras.lejos`),
        `${porCiento(lejos)} · ${enteros(Math.round((lejos * habitantesDe(estado)) / 1000) * 1000)}`,
        undefined,
        t(`${v}.cifras.lejosQue`),
      ),
      ...loNotado(estado),
    ),
  );
}
/** Lo que ya ha cambiado con lo que se ha decidido. */
function loNotado({ tiendas: { nota: n }, economia }: ConTiendas): HTMLElement[] {
  if (!n) return [];
  return [
    cifra(
      t(`${v}.cifras.hasta`),
      t(`${v}.cifras.hastaPrecios`, { n: puntos(n.precios) }),
      tonoDe(-n.precios),
    ),
    cifra(
      t(`${v}.cifras.sector`),
      cambioPorCiento(n.sector / 100),
      Math.abs(n.sector) < 0.05 || !economia ? undefined : tonoDe(n.sector),
    ),
  ];
}
const puntos = (n: number): string => cambioPorCiento(n / 100);

// ── Las leyes ──

function lasLeyes(contexto: Contexto): HTMLElement {
  const { partida, estado, elige, mandar, pais } = contexto;
  const { leyes } = estado.tiendas;
  const tramite = tiendasEnTramite(estado.gabinete);
  const espera = tiendasDesde(estado, partida.fecha);
  const cambio = loQueCambia(estado.tiendas, mirada.cambio);
  const hayCambio = Object.keys(cambio).length > 0;
  const p = hayCambio ? preverTiendas(partida, pais, cambio) : null;
  const seVota = estado.camara?.vota === true;
  return el(
    'section',
    { class: 'banco__panel tiendas__leyes', 'data-parte': 'leyes' },
    titulo(t(`${v}.leyesTitulo`)),
    ...LEYES_TIENDAS.map((ley) =>
      el(
        'div',
        { class: 'tiendas__ley', role: 'group', 'aria-label': nombreLeyTiendas(ley) },
        el('h5', {}, nombreLeyTiendas(ley)),
        el(
          'div',
          { class: 'industria__candidatos' },
          ...NIVELES_LEY[ley].map((nivel) =>
            boton(
              nivelLeyTiendas(ley, nivel),
              () => elige({ cambio: { ...mirada.cambio, [ley]: nivel } }),
              {
                class: 'industria__candidato',
                'aria-pressed': String(nivel === (cambio[ley] ?? leyes[ley])),
                ...(nivel === leyes[ley] ? { 'data-hoy': '', title: t(`${v}.hoy`) } : {}),
                'data-foco': `ley-${ley}-${nivel}`,
              },
            ),
          ),
        ),
        nota(t(`${v}.leyes.${ley}.que`)),
      ),
    ),
    ...(p
      ? [
          el(
            'div',
            { class: 'industria__previsto', 'aria-live': 'polite' },
            comparar(p.sigue, p.hay),
            losEfectos(
              p.efecto,
              Math.abs(p.tasa) > 1e5
                ? cifra(t(`${v}.cifras.tasa`), dineroConSigno(p.tasa), tonoDe(p.tasa))
                : null,
            ),
            el('h5', {}, t(`${v}.gusta.titulo`)),
            cifras(
              ...OPINAN.map((x: Opina) =>
                cifra(t(`${v}.gusta.${x}`), conSigno(p.gusta[x]), tonoDe(p.gusta[x])),
              ),
              cifra(t(`${v}.cifras.popularidad`), conSigno(p.popularidad), tonoDe(p.popularidad)),
              p.cierre > 0
                ? cifra(
                    t(`${v}.cifras.cierre`),
                    porCiento(p.cierre),
                    'mal',
                    t(`${v}.cifras.cierreQue`),
                  )
                : null,
            ),
          ),
        ]
      : []),
    ...(tramite
      ? [
          nota(
            t(`${v}.enTramite`, {
              fecha: formatearFechaLarga(tramite.vota),
              que: describirTiendas(tramite.cambio).join('; '),
            }),
          ),
        ]
      : espera
        ? [nota(t(`${v}.espera`, { fecha: formatearFechaLarga(espera) }))]
        : p
          ? [
              ...(p.voto && estado.camara ? [previsionVoto(p.voto, estado.camara)] : []),
              el(
                'div',
                { class: 'gob__acciones' },
                boton(
                  seVota
                    ? t(`${v}.presentar`, {
                        fecha: formatearFechaLarga(
                          diaDeVotacion(partida.fecha, medidas.vias.tiendas.dias),
                        ),
                      })
                    : t(`${v}.decretar`),
                  () => {
                    sonar('presupuestoAprobado');
                    mandar({ cambio });
                  },
                  { class: 'boton boton--principal', 'data-foco': 'ley-presentar' },
                ),
                boton(t(`${v}.deshacer`), () => elige({ cambio: {} }), {
                  class: 'boton boton--pequeno',
                  'data-foco': 'ley-deshacer',
                }),
              ),
            ]
          : [nota(t(`${v}.sinCambios`))]),
  );
}
/** Sin cambiar nada, y con el cambio. */
const comparar = (sigue: DondeSeCompra, hay: DondeSeCompra): HTMLElement =>
  el(
    'table',
    { class: 'tiendas__tabla' },
    leyenda(t(`${v}.enCinco`)),
    el('tbody', {}, fila(t(`${v}.siSigue`), sigue), fila(t(`${v}.siCambia`), hay, true)),
  );
function losEfectos(e: EfectoTiendas, ...mas: Hijo[]): HTMLElement {
  const una = (que: 'precios' | 'empleo' | 'sector', bien: 1 | -1): HTMLElement =>
    cifra(
      t(`${v}.cifras.${que}`),
      puntos(e[que]),
      Math.abs(e[que]) < 0.05 ? undefined : tonoDe(bien * e[que]),
    );
  return cifras(
    una('precios', -1),
    una('empleo', 1),
    una('sector', 1),
    Math.abs(e.lejos) >= 0.05
      ? cifra(t(`${v}.cifras.lejos`), puntos(e.lejos), tonoDe(-e.lejos), t(`${v}.cifras.lejosQue`))
      : null,
    ...mas,
  );
}

// ── La ayuda ──

function laAyuda({ partida, pais, estado, elige, mandar }: Contexto): HTMLElement {
  const hoy: NivelAyuda = estado.tiendas.ayuda ?? 0;
  const ayuda = mirada.ayuda ?? hoy;
  const p = preverAyudaTiendas(partida, pais, ayuda)!;
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'ayuda' },
    titulo(t(`${v}.ayuda.titulo`)),
    nota(t(`${v}.ayuda.nota`)),
    el(
      'div',
      { class: 'industria__candidatos', role: 'group', 'aria-label': t(`${v}.ayuda.titulo`) },
      ...NIVELES_AYUDA.map((x) => {
        const suyo = preverAyudaTiendas(partida, pais, x)!;
        const b = boton('', () => elige({ ayuda: x }), {
          class: 'industria__candidato',
          'aria-pressed': String(x === ayuda),
          'data-foco': `ayuda-${x}`,
        });
        b.append(
          el('span', {}, t(`${v}.ayuda.niveles.${x}`)),
          el('small', {}, x ? dineroAlAnio(suyo.cuesta) : t(`${v}.ayuda.gratis`)),
        );
        return b;
      }),
    ),
    ...(ayuda === hoy
      ? []
      : [
          el(
            'div',
            { class: 'industria__previsto', 'aria-live': 'polite' },
            losEfectos(
              p.efecto,
              cifra(t(`${v}.cifras.popularidad`), conSigno(p.popularidad), tonoDe(p.popularidad)),
            ),
          ),
          el(
            'div',
            { class: 'gob__acciones' },
            boton(
              t(`${v}.ayuda.${ayuda ? 'aprobar' : 'quitar'}`),
              () => {
                sonar(ayuda > hoy ? 'firmaAcuerdo' : 'boton');
                mandar({ ayuda });
              },
              { 'data-foco': 'ayuda-aprobar' },
            ),
          ),
        ]),
  );
}

// ── Una cadena de otro país ──

function laCadena({ estado, mandar }: Contexto): HTMLElement {
  const cadena = estado.tiendas.cadena!;
  const c = `${v}.cadena`;
  const una = (salida: RespuestaCadena): HTMLElement => {
    const p = preverCadena(cadena, salida);
    const b = boton(
      '',
      () => {
        sonar(salida === 'no' ? 'desacuerdo' : 'firmaAcuerdo');
        mandar({ cadena: salida });
      },
      { class: 'tiendas__salida', 'data-foco': `cadena-${salida}` },
    );
    const lineas =
      salida === 'no'
        ? [t(`${c}.nada`, { pais: nombrePais(cadena.de) })]
        : [
            t(`${c}.da`, { n: enteros(p.empleos) }),
            t(`${c}.pierden`, { n: String(Math.abs(p.barrio)).replace('.', ',') }),
            ...(p.acepta === undefined ? [] : [t(`${c}.acepta`, { n: porCiento(p.acepta) })]),
          ];
    b.append(
      el('strong', {}, t(`${c}.${salida}`)),
      ...lineas.map((x) => el('small', {}, x)),
      el(
        'small',
        { 'data-tono': tonoDe(p.popularidad) },
        t(`${c}.popularidad`, { n: conSigno(p.popularidad) }),
      ),
    );
    return b;
  };
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'cadena' },
    titulo(t(`${c}.titulo`, { pais: nombrePais(cadena.de) })),
    nota(
      t(`${c}.nota`, {
        n: enteros(cadena.tiendas),
        empleos: enteros(cadena.empleos),
        fecha: formatearFechaLarga(cadena.hasta),
      }),
    ),
    el('div', { class: 'tiendas__salidas' }, ...RESPUESTAS_CADENA.map(una)),
  );
}
