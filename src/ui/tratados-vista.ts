/**
 * Economía › Comercio › Tratados (Fase 57): con quién hay libre comercio, los tratados que se negocian por capítulos en una mesa,
 * abrir otra negociación, y las sanciones y los embargos. Antes de decidir se ve lo que se espera de cada cosa. En una unión
 * aduanera se pide y se vota.
 */
import { icono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { t } from '../i18n';
import { conComercio, sociosDe, type ConComercio } from '../sim/comercio';
import config from '../sim/config/tratados.json';
import { motivoContra, preverSancion, sancionDe } from '../sim/decidir-sanciones';
import {
  preverPropuesta,
  type AccionTratados,
  type Propuesta,
  type QueSePropone,
} from '../sim/decidir-tratados';
import {
  APERTURAS,
  CAPITULOS,
  conQuienHayTratado,
  NIVELES_SANCION,
  tratadoEntre,
  type Capitulo,
  type Capitulos,
  type NivelSancion,
  type Sancion,
} from '../sim/libre-comercio';
import { tratadoEnTramite } from '../sim/medidas';
import {
  aMedias,
  conQuienTratar,
  impideAbrir,
  loQueQuiere,
  preverTratado,
  preverVotoTratado,
  probabilidadDeAbrir,
  probabilidadDeCeder,
  type Negociacion,
  type PrevisionTratado,
} from '../sim/negociar-tratados';
import type { Partida } from '../sim/partida';
import { aduanaDe, esUnionAduanera } from '../sim/tratados';
import {
  bandera,
  conDosDecimales,
  conSignoDinero,
  elVoto,
  losSectores,
  siSeNota,
} from './aranceles-vista';
import { sonar } from './componentes/sonidos';
import type { OpcionesGobierno } from './consejo-vista';
import { el } from './dom';
import { boton, cifra, cifras, desplegable, nota, porCiento, titulo } from './gobierno-piezas';
import { conSigno, nombrePais } from './hechos-vista';
import { mayuscula, nombreAduana } from './nombres-aranceles';
import {
  describirCapitulos,
  describirPropuesta,
  ICONO_CAPITULO,
  nombreApertura,
  nombreCapitulo,
  iconoSancion,
  nombreSancion,
} from './nombres-tratados';
import { previsionVoto } from './parlamento-vista';
import { crearVista, type VistaRefrescable } from './vista-refrescable';
import './estilos/industria.css';
import './estilos/empresas.css';
import './estilos/inversores.css';
import './estilos/comercio.css';
import './estilos/contratos.css';
import './estilos/aranceles.css';
import './estilos/tratados.css';

const v = 'juego.tratados';

/** Lo que se mira: el tratado, con quién se quiere negociar y a quién se piensa sancionar. */
interface Mirada {
  partida: string;
  tratado?: string;
  con?: string;
  sancion?: string;
  nivel?: 0 | NivelSancion;
}
let mirada: Mirada = { partida: '' };
/** Abre la pantalla con un país ya elegido (desde la ficha de un socio). */
export function mirarTratados(partida: Partida, cambios: Partial<Omit<Mirada, 'partida'>>): void {
  mirada = {
    ...(mirada.partida === partida.id ? mirada : {}),
    partida: partida.id,
    nivel: undefined,
    ...cambios,
  };
}

interface Contexto {
  partida: Partida;
  pais: string;
  aduana: string;
  estado: ConComercio;
  enUnion: boolean;
  repintar: () => void;
  mandar: (accion: AccionTratados) => void;
}
export function vistaTratados(opciones: OpcionesGobierno): VistaRefrescable {
  const { partida } = opciones;
  if (mirada.partida !== partida.id) mirada = { partida: partida.id };
  const vista = crearVista(
    'banco poblacion infra recursos sectores industria empresas inversores comercio contratos aranceles tratados',
    (sitio) => {
      const pais = partida.jugador.paisId;
      const estado = partida.paises[pais];
      if (!conComercio(estado) || !estado.presupuesto) {
        sitio.replaceChildren(nota(t('juego.comercio.sinDatos')));
        return;
      }
      const repintar = (): void => vista.actualizar();
      const aduana = aduanaDe(partida, pais);
      const contexto: Contexto = {
        partida,
        pais,
        aduana,
        estado,
        enUnion: esUnionAduanera(aduana),
        repintar,
        mandar: (accion) => {
          opciones.decidir({ tipo: 'tratados', accion });
          repintar();
        },
      };
      sitio.replaceChildren(
        ...lasPropuestas(contexto),
        ...lasMesas(contexto),
        losTratados(contexto),
        otraMesa(contexto),
        lasSanciones(contexto),
      );
    },
  );
  return vista;
}
const conCuidado = (texto: string): HTMLElement => nota(texto, { clase: 'contratos__aviso' });
/** Un país o una unión, con su bandera, que se puede elegir. */
function candidato(id: string, elegido: boolean, foco: string, alPulsar: () => void): HTMLElement {
  const b = boton('', alPulsar, {
    class: 'industria__candidato',
    'aria-pressed': String(elegido),
    'data-foco': foco,
  });
  b.append(bandera(id), el('span', {}, mayuscula(nombreAduana(id))));
  return b;
}
const elige = ({ repintar }: Contexto, cambios: Partial<Mirada>): void => {
  sonar('pestana');
  Object.assign(mirada, cambios);
  repintar();
};
/** Los países y las uniones, por orden, para elegir otro. */
const todasLasAduanas = ({ partida, aduana }: Contexto): [string, string][] =>
  [
    ...new Set(
      Object.keys(partida.paises)
        .filter((id) => conComercio(partida.paises[id]))
        .map((id) => aduanaDe(partida, id)),
    ),
  ]
    .filter((id) => id !== aduana)
    .map((id): [string, string] => [id, mayuscula(nombreAduana(id))])
    .sort((a, b) => a[1].localeCompare(b[1], 'es'));

/** Lo que se espera: ventas, compras, recaudación, precios, economía, popularidad y sectores. */
function loPrevisto(
  { estado }: Contexto,
  p: PrevisionTratado,
  { rotulo, mas = [] }: { rotulo: string; mas?: (HTMLElement | null)[] },
): HTMLElement {
  const c = `${v}.previsto`;
  const a = 'juego.aranceles.previsto';
  const gusto = p.gusto * (estado.gabinete ? 1 : 0);
  return el(
    'div',
    { class: 'industria__previsto aranceles__previsto', 'aria-live': 'polite' },
    el('h5', {}, rotulo),
    cifras(
      cifra(
        t(`${c}.ventas`),
        conSignoDinero(p.ventas),
        p.ventas === 0 ? undefined : p.ventas < 0 ? 'mal' : 'bien',
      ),
      cifra(t(`${c}.compras`), conSignoDinero(p.compras)),
      cifra(
        t(`${a}.recauda`),
        conSignoDinero(p.recauda),
        Math.abs(p.recauda) < 1e6 ? undefined : p.recauda < 0 ? 'mal' : 'bien',
      ),
      cifra(
        t(`${a}.precios`),
        conDosDecimales(p.precios),
        siSeNota(p.precios, p.precios > 0 ? 'mal' : 'bien'),
      ),
      cifra(
        t(`${a}.produccion`),
        conDosDecimales(p.produccion),
        siSeNota(p.produccion, p.produccion < 0 ? 'mal' : 'bien'),
        t(`${c}.produccionAyuda`),
      ),
      cifra(
        t(`${c}.gusto`),
        conSigno(gusto),
        gusto > 0 ? 'bien' : gusto < 0 ? 'mal' : undefined,
        t(`${c}.gustoAyuda`),
      ),
    ),
    losSectores(p.sectores),
    ...mas,
  );
}

// ── Lo que se vota en la unión ──

function lasPropuestas(contexto: Contexto): HTMLElement[] {
  const { partida, aduana } = contexto;
  return (partida.propuestas ?? [])
    .filter((p) => p.union === aduana && p.fecha >= partida.fecha)
    .map((p) => unaPropuesta(contexto, p));
}
function unaPropuesta({ partida, pais, mandar }: Contexto, p: Propuesta): HTMLElement {
  const c = 'juego.aranceles.votacion';
  const voto = (favor: boolean): HTMLElement =>
    boton(
      t(`${c}.${favor ? 'favor' : 'contra'}`),
      () => {
        sonar('votoCuenta');
        mandar({ vota: p.id, favor });
      },
      { 'aria-pressed': String(p.voto === favor), 'data-foco': `propuesta-${p.id}-${favor}` },
    );
  return el(
    'section',
    { class: 'banco__panel aranceles__pendiente', 'data-parte': 'propuesta' },
    titulo(t(`${c}.titulo`, { union: nombreAduana(p.union) })),
    el(
      'div',
      { class: 'contratos__que' },
      bandera(p.que.con),
      el(
        'p',
        {},
        t(`${c}.pide`, { pais: nombrePais(p.pide), cambio: describirPropuesta(p.que) }),
        el('small', {}, t(`${c}.fecha`, { fecha: formatearFechaLarga(p.fecha) })),
      ),
    ),
    ...(p.que.hace === 'firmar' ? [nota(describirCapitulos(p.que.abre))] : []),
    ...(p.pide === pais
      ? [nota(t(`${c}.propia`))]
      : [
          el(
            'div',
            { class: 'banco__botones contratos__opciones', role: 'group' },
            el('span', {}, t(`${c}.voto`, { pais: nombrePais(pais) })),
            voto(true),
            voto(false),
            ...(p.voto === undefined ? [el('small', {}, t(`${c}.sinVoto`))] : []),
          ),
        ]),
    loQueSupone(partida, pais, p.que),
  );
}
/** En una frase, lo que una propuesta de la unión le hace al país. */
function loQueSupone(partida: Partida, pais: string, que: QueSePropone): HTMLElement {
  const aduana = aduanaDe(partida, pais);
  const p =
    que.hace === 'sancionar'
      ? preverSancion(partida, pais, que.con, que.nivel)
      : preverTratado(
          partida,
          pais,
          que.con,
          que.hace === 'firmar'
            ? que.abre
            : que.hace === 'romper'
              ? null
              : aMedias(
                  loQueQuiere(partida, aduana, que.con),
                  loQueQuiere(partida, que.con, aduana),
                ),
        );
  return nota(
    t(`${v}.supone`, {
      pais: nombrePais(pais),
      ventas: conSignoDinero(p.ventas),
      compras: conSignoDinero(p.compras),
      economia: conDosDecimales(p.produccion),
    }),
  );
}

// ── Las mesas de negociación ──

function lasMesas(contexto: Contexto): HTMLElement[] {
  const { partida, aduana } = contexto;
  return (partida.negociaciones ?? [])
    .filter((n) => n.entre.includes(aduana))
    .map((n) => (n.espera ? laOferta(contexto, n) : unaMesa(contexto, n)));
}
/** Otro país pide sentarse a negociar. */
function laOferta(contexto: Contexto, n: Negociacion): HTMLElement {
  const { partida, pais, mandar } = contexto;
  const con = n.entre[1];
  const c = `${v}.oferta`;
  return el(
    'section',
    { class: 'banco__panel aranceles__pendiente', 'data-parte': 'oferta' },
    titulo(t(`${c}.titulo`, { con: mayuscula(nombreAduana(con)) })),
    nota(t(`${c}.nota`, { fecha: formatearFechaLarga(n.espera!) })),
    loPrevisto(contexto, preverTratado(partida, pais, con, aMedias(n.pide, n.quiere)), {
      rotulo: t(`${v}.previsto.reparto`),
    }),
    el(
      'div',
      { class: 'banco__botones' },
      boton(
        t(`${c}.si`),
        () => {
          sonar('reunionEmpieza');
          mandar({ contesta: n.id, si: true });
        },
        { class: 'boton boton--principal', 'data-foco': `oferta-si-${n.id}` },
      ),
      boton(
        t(`${c}.no`),
        () => {
          sonar('negociacionRechazo');
          mandar({ contesta: n.id, si: false });
        },
        { 'data-foco': `oferta-no-${n.id}` },
      ),
    ),
  );
}
function unaMesa(contexto: Contexto, n: Negociacion): HTMLElement {
  const { partida, pais, enUnion, mandar } = contexto;
  const con = n.entre[1];
  const c = `${v}.mesa`;
  const cerrado = Boolean(n.hasta);
  const animo = el('span', { class: 'tratados__animo', 'aria-hidden': 'true' }, el('i', {}));
  animo.style.setProperty('--n', String(Math.max(0, n.animo) / 100));
  return el(
    'section',
    { class: 'banco__panel tratados__mesa', 'data-parte': 'mesa', 'data-mesa': n.id },
    titulo(t(`${c}.titulo`, { con: nombreAduana(con) })),
    el(
      'div',
      { class: 'tratados__cabecera' },
      bandera(con),
      el(
        'p',
        {},
        cerrado
          ? t(`${c}.${enUnion ? 'cerradoUnion' : 'cerrado'}`, {
              fecha: formatearFechaLarga(n.hasta!),
            })
          : t(`${c}.ronda`, {
              n: n.ronda + 1,
              max: config.rondas.maximas,
              fecha: formatearFechaLarga(n.proxima),
            }),
      ),
      ...(cerrado
        ? []
        : [
            el(
              'div',
              {
                class: 'tratados__ganas',
                'data-tono': n.animo >= 50 ? 'bien' : n.animo >= 25 ? 'medio' : 'mal',
              },
              el('span', {}, t(`${c}.animo`)),
              animo,
              el('strong', {}, porCiento(Math.max(0, n.animo) / 100)),
            ),
          ]),
    ),
    elTablero(contexto, n),
    ...(enUnion || cerrado ? [] : [nota(t(`${c}.nota`))]),
    ...(cerrado && !enUnion ? [laFirma(contexto, n)] : []),
    ...(cerrado
      ? []
      : [
          loPrevisto(contexto, preverTratado(partida, pais, con, aMedias(n.pide, n.quiere)), {
            rotulo: t(`${v}.previsto.reparto`),
          }),
        ]),
    ...(enUnion
      ? [nota(t(`${c}.union`, { union: nombreAduana(aduanaDe(partida, pais)) }))]
      : cerrado
        ? []
        : [
            el(
              'div',
              { class: 'banco__botones' },
              boton(
                t(`${c}.acepta`),
                () => {
                  sonar('reunionAcuerdo');
                  mandar({ acepta: n.id });
                },
                { 'data-foco': `acepta-${n.id}` },
              ),
              boton(
                t(`${c}.deja`),
                () => {
                  sonar('negociacionRuptura');
                  mandar({ deja: n.id });
                },
                { 'data-foco': `deja-${n.id}` },
              ),
            ),
          ]),
  );
}
/** Los capítulos: lo que se pide, lo que pide el otro y cómo va cada uno. */
function elTablero({ partida, pais, enUnion, mandar }: Contexto, n: Negociacion): HTMLElement {
  const c = `${v}.mesa`;
  const con = n.entre[1];
  const fila = (cap: Capitulo): HTMLElement => {
    const cerrado = n.cerrados.includes(cap);
    const [mio, suyo] = [n.pide[cap], n.quiere[cap]];
    const pedir = APERTURAS.map((a) =>
      boton(
        nombreApertura(a),
        () => {
          sonar('pestana');
          mandar({ pide: n.id, capitulo: cap, apertura: a });
        },
        {
          class: 'tratados__apertura',
          'aria-pressed': String(a === mio),
          'data-suyo': a === suyo ? '' : undefined,
          'data-foco': `pide-${n.id}-${cap}-${a}`,
        },
      ),
    );
    const cede = probabilidadDeCeder(partida, n, cap);
    const estado = cerrado ? 'cerrado' : mio === suyo ? 'igual' : 'lejos';
    return el(
      'li',
      { 'data-capitulo': cap, 'data-cerrado': cerrado ? '' : undefined },
      icono(ICONO_CAPITULO[cap]),
      el('strong', {}, nombreCapitulo(cap)),
      el(
        'span',
        { class: 'tratados__estado', 'data-estado': estado },
        ...(estado === 'lejos' ? [] : [icono(cerrado ? 'sello' : 'hecho')]),
        estado === 'cerrado'
          ? t(`${c}.capituloCerrado`)
          : estado === 'igual'
            ? t(`${c}.igual`)
            : t(`${c}.cede`, { n: porCiento(cede) }),
      ),
      el('small', {}, t(`${v}.capitulos.${cap}.ayuda`)),
      cerrado
        ? el('span', { class: 'tratados__partes' }, t(`${c}.seAbre`, { n: nombreApertura(mio) }))
        : el(
            'span',
            { class: 'tratados__partes' },
            el('span', {}, `${mayuscula(nombreAduana(enUnion ? aduanaDe(partida, pais) : pais))}:`),
            enUnion || n.hasta
              ? el('strong', {}, nombreApertura(mio))
              : el(
                  'span',
                  {
                    class: 'tratados__pide',
                    role: 'group',
                    'aria-label': t(`${c}.loQuePide`, {
                      quien: nombrePais(pais),
                      capitulo: nombreCapitulo(cap),
                    }),
                  },
                  ...pedir,
                ),
            el('span', {}, `${mayuscula(nombreAduana(con))}:`),
            el('strong', { 'data-suyo': '' }, nombreApertura(suyo)),
          ),
    );
  };
  return el('ul', { class: 'tratados__capitulos' }, ...CAPITULOS.map(fila));
}
/** Todo cerrado: lo que se espera, el voto y firmarlo. */
function laFirma(contexto: Contexto, n: Negociacion): HTMLElement {
  const { partida, pais, estado, mandar } = contexto;
  const c = `${v}.firma`;
  const con = n.entre[1];
  const p = preverTratado(partida, pais, con, n.pide);
  const espera = tratadoEnTramite(estado.gabinete);
  const decreto = !estado.camara?.vota;
  const voto = decreto ? null : preverVotoTratado(estado, { con, abre: n.pide, gusto: p.gusto });
  return loPrevisto(contexto, p, {
    rotulo: t(`${c}.titulo`),
    mas: [
      voto ? previsionVoto(voto, estado.camara!) : null,
      espera
        ? conCuidado(t(`${c}.espera`, { fecha: formatearFechaLarga(espera.vota) }))
        : el(
            'div',
            { class: 'banco__botones' },
            boton(
              t(`${c}.${decreto ? 'decreto' : 'firmar'}`),
              () => {
                sonar('firmaAcuerdo');
                mandar({ firma: n.id });
              },
              { class: 'boton boton--principal', 'data-foco': `firma-${n.id}` },
            ),
            boton(
              t(`${v}.mesa.deja`),
              () => {
                sonar('negociacionRuptura');
                mandar({ deja: n.id });
              },
              { 'data-foco': `deja-${n.id}` },
            ),
          ),
    ],
  });
}

// ── Los tratados en vigor ──

function losTratados(contexto: Contexto): HTMLElement {
  const { partida, pais, aduana, enUnion, mandar } = contexto;
  const c = `${v}.vigor`;
  const todos = conQuienHayTratado(partida, aduana, Object.keys(partida.paises));
  const cuanto = new Map<string, number>();
  for (const s of sociosDe(partida, pais)?.lista ?? []) {
    const suya = aduanaDe(partida, s.pais);
    cuanto.set(suya, (cuanto.get(suya) ?? 0) + s.vende + s.compra);
  }
  const lista = todos.sort((a, b) => (cuanto.get(b) ?? 0) - (cuanto.get(a) ?? 0));
  const elegido = mirada.tratado && lista.includes(mirada.tratado) ? mirada.tratado : null;
  const hijos: (HTMLElement | null)[] = [];
  if (elegido) {
    const suyo = tratadoEntre(partida, aduana, elegido);
    const que: QueSePropone = { hace: 'romper', con: elegido };
    const ya = partida.propuestas?.some((x) => x.union === aduana && x.que.con === elegido);
    const voto = enUnion ? preverPropuesta(partida, pais, que) : null;
    hijos.push(
      nota(
        suyo
          ? t(`${c}.desde`, {
              con: nombreAduana(elegido),
              fecha: formatearFechaLarga(suyo.desde),
              capitulos: describirCapitulos(suyo.abre),
            })
          : t(`${c}.de2010`, { con: nombreAduana(elegido) }),
      ),
      loPrevisto(contexto, preverTratado(partida, pais, elegido, null), {
        rotulo: t(`${c}.siSeRompe`),
        mas: [
          voto ? elVoto(voto) : null,
          conCuidado(t(`${c}.aviso`, { con: nombreAduana(elegido), meses: config.romper.meses })),
          el(
            'div',
            { class: 'banco__botones' },
            boton(
              t(`${c}.${enUnion ? 'pedirRomper' : 'romper'}`),
              () => {
                sonar(enUnion ? 'votacionEmpieza' : 'negociacionRuptura');
                if (!enUnion) mirada.tratado = undefined;
                mandar({ rompe: elegido });
              },
              { 'data-foco': 'romper', disabled: ya ? '' : undefined },
            ),
          ),
        ],
      }),
    );
  }
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'vigor' },
    titulo(t(`${c}.titulo`), lista.length),
    nota(t(`${c}.${lista.length ? 'nota' : 'ninguno'}`)),
    lista.length
      ? el(
          'div',
          { class: 'industria__candidatos', role: 'group', 'aria-label': t(`${c}.titulo`) },
          ...lista.map((id) =>
            candidato(id, id === elegido, `tratado-${id}`, () =>
              elige(contexto, { tratado: id === elegido ? undefined : id }),
            ),
          ),
        )
      : null,
    ...hijos,
  );
}

// ── Abrir otra negociación ──

function otraMesa(contexto: Contexto): HTMLElement {
  const { partida, pais, aduana, enUnion, mandar } = contexto;
  const c = `${v}.abrir`;
  const mejores = conQuienTratar(partida, pais);
  const con = mirada.con && mirada.con !== aduana ? mirada.con : mejores[0];
  const hijos: (HTMLElement | null)[] = [];
  if (con) {
    const [mio, suyo] = [loQueQuiere(partida, aduana, con), loQueQuiere(partida, con, aduana)];
    const p = preverTratado(partida, pais, con, aMedias(mio, suyo));
    const no = impideAbrir(partida, pais, con);
    const voto = enUnion && !no ? preverPropuesta(partida, pais, { hace: 'abrir', con }) : null;
    const pendiente = partida.propuestas?.some((x) => x.union === aduana && x.que.con === con);
    const desde = partida.sinTrato?.[[aduana, con].sort().join('|')];
    hijos.push(
      loPrevisto(contexto, p, {
        rotulo: t(`${v}.previsto.reparto`),
        mas: [
          lasPosturas(contexto, con, mio, suyo),
          voto ? elVoto(voto) : null,
          no
            ? nota(
                t(`${c}.no.${no}`, {
                  con: mayuscula(nombreAduana(con)),
                  fecha: desde ? formatearFechaLarga(desde) : '',
                  max: config.abrir.alaVez,
                }),
                { clase: 'aviso' },
              )
            : nota(
                t(`${c}.probable`, {
                  con: nombreAduana(con),
                  n: porCiento(probabilidadDeAbrir(partida, pais, con, p.suyo)),
                }),
              ),
          pendiente ? nota(t(`${v}.pendiente`), { clase: 'aviso' }) : null,
          el(
            'div',
            { class: 'banco__botones' },
            boton(
              t(`${c}.${enUnion ? 'pedir' : 'proponer'}`, { con: nombreAduana(con) }),
              () => {
                sonar(enUnion ? 'votacionEmpieza' : 'propuesta');
                mandar({ abre: con });
              },
              {
                class: 'boton boton--principal',
                'data-foco': 'abrir',
                disabled: no || pendiente ? '' : undefined,
              },
            ),
          ),
        ],
      }),
    );
  }
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'abrir' },
    titulo(t(`${c}.titulo`)),
    nota(enUnion ? t(`${c}.notaUnion`, { union: nombreAduana(aduana) }) : t(`${c}.nota`)),
    el(
      'div',
      { class: 'industria__candidatos', role: 'group', 'aria-label': t(`${c}.mejores`) },
      el('span', {}, t(`${c}.mejores`)),
      ...mejores.map((id) =>
        candidato(id, id === con, `abre-${id}`, () => elige(contexto, { con: id })),
      ),
    ),
    desplegable(
      t('juego.aranceles.cambiar.otroPais'),
      'tratado-pais',
      todasLasAduanas(contexto),
      con ?? '',
      (id) => elige(contexto, { con: id }),
    ),
    ...hijos,
  );
}
/** Lo que pediría cada uno en cada capítulo. */
function lasPosturas(
  { pais, aduana, enUnion }: Contexto,
  con: string,
  mio: Capitulos,
  suyo: Capitulos,
): HTMLElement {
  const c = `${v}.mesa`;
  return el(
    'table',
    { class: 'tratados__tablero tratados__tablero--corto' },
    el(
      'thead',
      {},
      el(
        'tr',
        {},
        el('th', { scope: 'col' }, t(`${c}.capitulo`)),
        el(
          'th',
          { scope: 'col' },
          t(`${c}.pide`, { quien: mayuscula(nombreAduana(enUnion ? aduana : pais)) }),
        ),
        el('th', { scope: 'col' }, t(`${c}.pide`, { quien: mayuscula(nombreAduana(con)) })),
      ),
    ),
    el(
      'tbody',
      {},
      ...CAPITULOS.map((cap) =>
        el(
          'tr',
          {},
          el(
            'th',
            { scope: 'row' },
            icono(ICONO_CAPITULO[cap]),
            el('span', {}, nombreCapitulo(cap)),
          ),
          el('td', {}, nombreApertura(mio[cap])),
          el('td', {}, nombreApertura(suyo[cap])),
        ),
      ),
    ),
  );
}

// ── Las sanciones ──

function lasSanciones(contexto: Contexto): HTMLElement {
  const { partida, pais, aduana } = contexto;
  const c = `${v}.sanciones`;
  const { sanciones = [] } = partida;
  const propias = sanciones.filter((s) => s.de === aduana);
  const ajenas = sanciones.filter((s) => s.a === pais);
  const otras = sanciones.filter((s) => !propias.includes(s) && !ajenas.includes(s));
  const una = (s: Sancion): HTMLElement => {
    const mia = s.de === aduana;
    const otro = mia ? s.a : s.de;
    return el(
      'li',
      { 'data-sancion': s.id, 'data-falla': s.a === pais ? '' : undefined },
      el(
        'div',
        { class: 'contratos__que' },
        bandera(otro),
        icono(iconoSancion(s.nivel)),
        el(
          'p',
          {},
          el(
            'strong',
            {},
            t(`${c}.${mia ? 'propia' : s.a === pais ? 'ajena' : 'otra'}`, {
              de: mayuscula(nombreAduana(s.de)),
              a: nombrePais(s.a),
              nivel: nombreSancion(s.nivel),
              Nivel: mayuscula(nombreSancion(s.nivel)),
            }),
          ),
          el(
            'small',
            {},
            [
              t('juego.aranceles.barreras.desde', { fecha: formatearFechaLarga(s.desde) }),
              t(`${c}.motivos.${s.motivo ?? 'nada'}`),
            ].join(' '),
          ),
        ),
      ),
      mia
        ? el(
            'div',
            { class: 'banco__botones' },
            boton(t(`${c}.revisar`), () => elige(contexto, { sancion: s.a, nivel: 0 }), {
              'data-foco': `revisar-${s.a}`,
            }),
          )
        : null,
    );
  };
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'sanciones' },
    titulo(t(`${c}.titulo`), propias.length + ajenas.length),
    nota(t(`${c}.nota`)),
    ...(sanciones.length
      ? [
          el(
            'ul',
            { class: 'contratos__lista' },
            ...[...ajenas, ...propias, ...otras.slice(0, 6)].map(una),
          ),
        ]
      : []),
    ...laSancion(contexto),
  );
}
/** A quién se podría sancionar: a quien pone aranceles al país, a quien reprime y a los que más se compra. */
function aQuien({ partida, pais, aduana }: Contexto): string[] {
  const socios = [...(sociosDe(partida, pais)?.lista ?? [])]
    .sort((a, b) => b.vende + b.compra - a.vende - a.compra)
    .map((s) => s.pais)
    .filter((id) => aduanaDe(partida, id) !== aduana);
  const conMotivo = socios.filter((id) => motivoContra(partida, aduana, id));
  return [...new Set([...conMotivo.slice(0, 3), ...socios])].slice(0, 6);
}
function laSancion(contexto: Contexto): HTMLElement[] {
  const { partida, pais, aduana, enUnion, mandar } = contexto;
  const c = `${v}.sanciones`;
  const suyos = aQuien(contexto);
  const a = mirada.sancion ?? suyos[0];
  if (!a) return [];
  const ya = sancionDe(partida, aduana, a);
  const nivel = mirada.nivel ?? (ya ? 0 : 1);
  const p = preverSancion(partida, pais, a, nivel);
  const que: QueSePropone = {
    hace: 'sancionar',
    con: a,
    nivel,
    ...(p.motivo ? { motivo: p.motivo } : {}),
  };
  const voto = enUnion && !p.no ? preverPropuesta(partida, pais, que) : null;
  const pendiente = partida.propuestas?.some((x) => x.union === aduana && x.que.con === a);
  const otros = Object.keys(partida.paises)
    .filter((id) => conComercio(partida.paises[id]) && aduanaDe(partida, id) !== aduana)
    .map((id): [string, string] => [id, nombrePais(id)])
    .sort((x, y) => x[1].localeCompare(y[1], 'es'));
  const avisos = [
    ...(p.motivo && nivel ? [t(`${c}.pide.${p.motivo}`, { n: porCiento(p.cede) })] : []),
    ...(!p.motivo && nivel ? [t(`${c}.sinMotivo`)] : []),
    ...(p.responde ? [t(`${c}.responde`, { n: porCiento(p.responde) })] : []),
    ...p.energia.map(({ que: cual, parte }) =>
      t(`${c}.energia.${cual}`, { con: nombrePais(a), n: porCiento(parte) }),
    ),
    ...(p.contratos ? [t(`${c}.contratos`, { n: p.contratos })] : []),
  ];
  return [
    el('h4', { class: 'tratados__otra' }, t(`${c}.${ya ? 'cambiar' : 'poner'}`)),
    el(
      'div',
      { class: 'industria__candidatos', role: 'group', 'aria-label': t(`${c}.aQuien`) },
      el('span', {}, t(`${c}.aQuien`)),
      ...suyos.map((id) =>
        candidato(id, id === a, `sanciona-${id}`, () =>
          elige(contexto, { sancion: id, nivel: undefined }),
        ),
      ),
    ),
    desplegable(t('juego.aranceles.cambiar.otroPais'), 'sancion-pais', otros, a, (id) =>
      elige(contexto, { sancion: id, nivel: undefined }),
    ),
    el(
      'div',
      { class: 'industria__candidatos', role: 'group', 'aria-label': t(`${c}.nivel`) },
      ...([0, ...NIVELES_SANCION] as const)
        .filter((n) => n || ya)
        .map((n) => {
          const b = boton('', () => elige(contexto, { nivel: n }), {
            class: 'industria__candidato',
            'aria-pressed': String(n === nivel),
            'data-foco': `nivel-${n}`,
          });
          if (n) b.append(icono(iconoSancion(n)));
          b.append(el('span', {}, t(`${c}.niveles.${n}.nombre`)));
          return b;
        }),
    ),
    nota(t(`${c}.niveles.${nivel}.ayuda`)),
    p.no === 'igual'
      ? nota(t(`${c}.no.igual`))
      : loPrevisto(contexto, p, {
          rotulo: t('juego.aranceles.previsto.titulo'),
          mas: [
            nota(
              t(`${c}.${p.suyo <= 0 ? 'pierde' : 'recupera'}`, {
                con: nombrePais(a),
                n: porCiento(Math.abs(p.suyo)),
              }),
            ),
            avisos.length
              ? el('ul', { class: 'tratados__avisos' }, ...avisos.map((x) => el('li', {}, x)))
              : null,
            voto ? elVoto(voto) : null,
            pendiente ? nota(t(`${v}.pendiente`), { clase: 'aviso' }) : null,
            p.no
              ? nota(
                  t(`${c}.no.${p.no}`, {
                    fecha: p.desde ? formatearFechaLarga(p.desde) : '',
                  }),
                  { clase: 'aviso' },
                )
              : null,
            el(
              'div',
              { class: 'banco__botones' },
              boton(
                mayuscula(
                  t(`${c}.${enUnion ? 'pedir' : 'aplicar'}`, { que: describirPropuesta(que) }),
                ),
                () => {
                  sonar(enUnion ? 'votacionEmpieza' : nivel ? 'corteDeVentas' : 'fronteraAbre');
                  mirada.nivel = undefined;
                  mandar({ sanciona: a, nivel });
                },
                {
                  class: 'boton boton--principal',
                  'data-foco': 'sancionar',
                  disabled: p.no || pendiente ? '' : undefined,
                },
              ),
            ),
          ],
        }),
  ];
}
