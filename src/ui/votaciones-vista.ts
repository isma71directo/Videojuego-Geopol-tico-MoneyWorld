/**
 * Mundo › Organizaciones › Votaciones (Fase 61, tarea f61-t2): lo que se va a votar, qué haría cada país y por qué, el voto propio,
 * cómo convencer a los demás, y proponer algo nuevo.
 */
import { escenaVotacion, type SalaVotacion } from '../av/escena-votacion';
import { icono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares, enteros } from '../compartido/formato';
import { t } from '../i18n';
import config from '../sim/config/votos-organizaciones.json';
import { conDatos } from '../sim/acontecimientos';
import {
  haciaDonde,
  leToca,
  preverConvencer,
  preverPropuestaOrg,
  puedeVotar,
  type AccionOrg,
  type Votada,
} from '../sim/decidir-propuestas';
import { pesoEnElMundo } from '../sim/imagen';
import {
  FICHAS_ORG,
  FIJOS,
  esDeMiembros,
  esMiembro,
  suspendido,
  TIPOS_PROPUESTA,
  vaPorSuCuenta,
  type Org,
  type TipoPropuesta,
} from '../sim/organizaciones';
import { cumpleParaEntrar, requisitosDe } from '../sim/miembros-organizaciones';
import type { Partida } from '../sim/partida';
import { relacionEntre } from '../sim/relaciones';
import {
  esContra,
  loQueHaHecho,
  malestarDe,
  MEDIOS_CONVENCER,
  necesidadDe,
  esRico,
  probabilidadDeAprobar,
  probabilidadesDelVoto,
  puedeVetar,
  razonesDelVoto,
  reglaDe,
  VOTOS,
  votosPrevistos,
  type AcuerdoOrg,
  type MedioConvencer,
  type PropuestaOrg,
  type QueSePide,
  type Voto,
  type VotoPrevisto,
} from '../sim/votos-organizaciones';
import { sonar } from './componentes/sonidos';
import {
  bandera,
  crearDiplomacia,
  type Contexto,
  type OpcionesDiplomacia,
} from './diplomacia-vista';
import { el } from './dom';
import { boton, cifra, cifras, desplegable, nota, porCiento, titulo } from './gobierno-piezas';
import { conSigno, nombrePais } from './hechos-vista';
import {
  deQue,
  ICONO_PROPUESTA,
  laMirada,
  laOrg,
  mirarOrg,
  nombreMotivoGrave,
  nombrePropuesta,
  nombreRequisito,
} from './nombres-organizaciones';
import type { VistaRefrescable } from './vista-refrescable';
import './estilos/tiendas.css';
import './estilos/organizaciones.css';

const v = 'juego.organizaciones.votaciones';
const tipos = 'juego.organizaciones.tipos';
/** Con más votantes, solo las banderas. */
const MUCHOS = 40;
/** Por debajo de esta probabilidad, el voto de un país aún puede cambiar. */
const DUDA = 0.75;

interface Mirada {
  partida: string;
  /** La propuesta abierta y el país del que se mira el voto. */
  id?: string | undefined;
  pais?: string | undefined;
  /** La votación pasada que se vuelve a ver. */
  pasada?: string | undefined;
  nueva: { tipo?: TipoPropuesta; a?: string; nivel?: number; acuerdo?: AcuerdoOrg };
}
let mirada: Mirada = { partida: '', nueva: {} };
/** Deja a la vista una propuesta (desde una noticia o la agenda). */
export function mirarPropuesta(partida: Partida, id?: string): void {
  const suya = [...(partida.propuestasOrg ?? []), ...(partida.votadas ?? [])].find(
    (p) => p.id === id,
  );
  if (suya) mirarOrg(partida, suya.org);
  mirada = { partida: partida.id, id, pasada: id, nueva: {} };
}
/** Deja preparada una propuesta sobre un país. */
export function prepararPropuesta(
  partida: Partida,
  { org, ...nueva }: Mirada['nueva'] & { org: Org },
): void {
  mirarOrg(partida, org);
  mirada = { partida: partida.id, nueva };
}
export type ConVotos = Contexto & { decide: (accion: AccionOrg) => void };

/** La vista de una pestaña de las organizaciones, con lo que se puede decidir. */
export const crearVistaOrg = (
  opciones: OpcionesDiplomacia,
  clase: string,
  partes: (contexto: ConVotos) => HTMLElement[],
): VistaRefrescable =>
  crearDiplomacia(opciones, `organizaciones ${clase}`, (contexto) =>
    partes({
      ...contexto,
      decide: (accion) => {
        opciones.decidir({ tipo: 'organizaciones', accion });
        contexto.repintar();
      },
    }),
  );
export const vistaVotaciones = (opciones: OpcionesDiplomacia): VistaRefrescable =>
  crearVistaOrg(opciones, 'organizaciones--votaciones', (contexto) => {
    const { partida, pais } = contexto;
    if (mirada.partida !== partida.id) mirada = { partida: partida.id, nueva: {} };
    const org = laMirada(partida);
    const suyas = (partida.propuestasOrg ?? []).filter((p) => p.org === org);
    const abierta =
      suyas.find((p) => p.id === mirada.id) ??
      suyas.find((p) => p.de === pais || leToca(partida, p)) ??
      suyas[0];
    const votadas = (partida.votadas ?? []).filter((x) => x.org === org);
    return [
      lasAbiertas(contexto, org, suyas, abierta),
      ...(abierta ? [laVotacion(contexto, abierta)] : []),
      proponer(contexto, org),
      ...(votadas.length ? [lasUltimas(contexto, votadas)] : []),
    ];
  });

export const pastilla = (
  texto: string,
  puesta: boolean,
  alPulsar: () => void,
  foco: string,
  hijo?: Element,
): HTMLElement => {
  const b = boton(texto, alPulsar, {
    class: 'industria__candidato',
    'aria-pressed': String(puesta),
    'data-foco': foco,
  });
  if (hijo) b.prepend(hijo);
  return b;
};
export const mirar =
  ({ repintar }: Contexto, cambia: () => void) =>
  (): void => {
    sonar('pestana');
    cambia();
    repintar();
  };

// ── Lo que se va a votar ──

/** ¿Espera el voto del país? */
export const faltaElVoto = (partida: Partida, pais: string, p: PropuestaOrg): boolean =>
  p.de !== pais && !p.voto && puedeVotar(partida, p);
/** El botón de una propuesta: qué es y cuándo se vota. */
export function tarjetaDePropuesta(
  partida: Partida,
  pais: string,
  p: PropuestaOrg,
  alPulsar: () => void,
): HTMLElement {
  const b = boton('', alPulsar, {
    class: 'organizaciones__una',
    'data-foco': `votacion-${p.id}`,
  });
  b.append(
    icono(ICONO_PROPUESTA[p.tipo]),
    el('strong', { title: nombrePropuesta(p) }, nombrePropuesta(p)),
    el('small', {}, t(`${v}.linea`, { fecha: formatearFechaLarga(p.fecha) })),
  );
  if (faltaElVoto(partida, pais, p)) b.dataset.falta = '';
  return b;
}
function lasAbiertas(
  contexto: ConVotos,
  org: Org,
  suyas: readonly PropuestaOrg[],
  abierta: PropuestaOrg | undefined,
): HTMLElement {
  const { partida, pais } = contexto;
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'abiertas' },
    titulo(t(`${v}.titulo`), suyas.length),
    nota(t(`${v}.${suyas.length ? 'nota' : 'ninguna'}`, { org: laOrg(org) })),
    ...(suyas.length
      ? [
          el(
            'div',
            { class: 'organizaciones__lista organizaciones__lista--ancha' },
            ...suyas.map((p) => {
              const b = tarjetaDePropuesta(
                partida,
                pais,
                p,
                mirar(contexto, () => {
                  mirada.id = p.id;
                  mirada.pais = undefined;
                }),
              );
              b.setAttribute('aria-pressed', String(p === abierta));
              return b;
            }),
          ),
        ]
      : []),
  );
}

// ── Una votación ──

const probabilidadDe = (x: VotoPrevisto, voto: Voto): number =>
  voto === 'si' ? x.si : voto === 'no' ? x.no : Math.max(0, 1 - x.si - x.no);
function laVotacion(contexto: ConVotos, p: PropuestaOrg): HTMLElement {
  const { partida, pais, decide } = contexto;
  const d = `${v}.una`;
  const votos = votosPrevistos(partida, p);
  const sale = probabilidadDeAprobar(partida, p, votos);
  const regla = reglaDe(p)!;
  const presenta = p.presenta && p.presenta !== p.de ? p.presenta : null;
  return el(
    'section',
    { class: 'banco__panel organizaciones__votacion', 'data-parte': 'votacion', 'data-id': p.id },
    titulo(nombrePropuesta(p)),
    escenaVotacion({
      ...{ org: p.org, momento: 'antes', nombre: nombrePais },
      asientos: votos.map((x) => ({
        ...{ pais: x.pais, voto: x.voto, duda: probabilidadDe(x, x.voto) < DUDA },
        veta: regla === 'consejo' && puedeVetar(partida, p, x.pais),
      })),
    }),
    nota(
      [
        t(`${d}.${p.de === pais ? 'propia' : 'autor'}`, {
          ...{ org: laOrg(p.org), de: nombrePais(p.de), fecha: formatearFechaLarga(p.fecha) },
        }),
        ...(presenta ? [t(`${d}.presenta`, { pais: nombrePais(presenta) })] : []),
        t(`${tipos}.${p.tipo}.pasa${deQue(p)}`, {
          a: p.a ? nombrePais(p.a) : '',
          org: laOrg(p.org),
        }),
      ].join(' '),
    ),
    cifras(
      cifra(t(`${d}.sale`), porCiento(sale), sale >= 0.5 ? 'bien' : 'mal', t(`${d}.saleQue`)),
      cifra(t(`${d}.hacenFalta`), t(`juego.organizaciones.reglas.${regla}`)),
    ),
    ...(p.de === pais
      ? [
          el(
            'p',
            { class: 'organizaciones__botones' },
            boton(t(`${d}.retirar`), () => decide({ retira: p.id }), {
              class: 'boton boton--pequeno',
              'data-foco': `retirar-${p.id}`,
            }),
          ),
        ]
      : puedeVotar(partida, p)
        ? [elVotoPropio(contexto, p, votos)]
        : [nota(t(`${d}.${p.a === pais ? 'sobrePais' : 'noVota'}`))]),
    elReparto(contexto, p, votos),
    ...elVotante(contexto, p, votos),
  );
}
/** Las tres maneras de votar, y lo que cambia cada una. */
function elVotoPropio(
  { partida, pais, decide }: ConVotos,
  p: PropuestaOrg,
  votos: readonly VotoPrevisto[],
): HTMLElement {
  const m = `${v}.mio`;
  const huella = config.deja[p.tipo as 'condena'] as { vota?: number[] } | undefined;
  const una = (voto: Voto): HTMLElement => {
    const suyos = votos.map((x) =>
      x.pais === pais ? { ...x, voto, si: Number(voto === 'si'), no: Number(voto === 'no') } : x,
    );
    const i = voto === 'si' ? 0 : 1;
    const relacion = (n: number, con: string): string =>
      t(`${m}.relacion`, { pais: nombrePais(con), n: conSigno(n) });
    // (Quien propone algo sobre sí mismo, como entrar, lo nota por las dos cosas.)
    const suya = voto !== 'abs' && p.a !== pais ? (huella?.vota?.[i] ?? 0) : 0;
    const cambia =
      voto === 'abs'
        ? []
        : p.a === p.de
          ? [relacion(config.deja.autor[i]! + suya, p.de)]
          : [relacion(config.deja.autor[i]!, p.de), ...(p.a && suya ? [relacion(suya, p.a)] : [])];
    const b = boton(
      '',
      () => {
        sonar('votoCuenta');
        decide({ vota: { id: p.id, voto } });
      },
      {
        class: 'tiendas__salida',
        'aria-pressed': String(p.voto === voto || (!p.voto && voto === 'abs')),
        'data-foco': `voto-${voto}`,
        'data-voto': voto,
      },
    );
    b.append(
      el('strong', {}, t(`${v}.votos.${voto}`)),
      el('small', {}, t(`${m}.sale`, { n: porCiento(probabilidadDeAprobar(partida, p, suyos)) })),
      el('small', {}, cambia.length ? cambia.join(' · ') : t(`${m}.nada`)),
      ...(voto === 'no' && puedeVetar(partida, p, pais)
        ? [el('small', { 'data-tono': 'mal' }, t(`${m}.veto`))]
        : []),
    );
    return b;
  };
  const [relacionNo, imagenNo] = config.convencer.favor.niega as [number, number];
  return el(
    'div',
    { 'data-parte': 'mio' },
    el('h5', {}, t(`${m}.titulo`)),
    ...(p.favor
      ? [
          nota(
            t(`${m}.favor`, {
              ...{ pais: nombrePais(p.de), n: conSigno(relacionNo), imagen: conSigno(imagenNo) },
            }),
          ),
        ]
      : []),
    el('div', { class: 'tiendas__salidas' }, ...VOTOS.map(una)),
  );
}
/** Las tres columnas con lo que haría cada país. */
function elReparto(
  contexto: ConVotos,
  p: PropuestaOrg,
  votos: readonly VotoPrevisto[],
): HTMLElement {
  const { partida, pais } = contexto;
  const r = `${v}.reparto`;
  const dePeso = reglaDe(p) === 'peso';
  const muchos = votos.length > MUCHOS;
  const columna = (voto: Voto): HTMLElement => {
    const suyos = votos
      .filter((x) => x.voto === voto)
      .sort((x, y) => pesoEnElMundo(partida, y.pais) - pesoEnElMundo(partida, x.pais));
    const pesa = suyos.reduce((n, x) => n + pesoEnElMundo(partida, x.pais), 0);
    return el(
      'div',
      { class: 'organizaciones__columna', 'data-voto': voto },
      el(
        'h5',
        {},
        t(`${v}.votos.${voto}`),
        el(
          'strong',
          {},
          dePeso
            ? t(`${r}.peso`, { n: enteros(suyos.length), peso: porCiento(pesa / total) })
            : enteros(suyos.length),
        ),
      ),
      el(
        'ul',
        { 'data-muchos': String(muchos) },
        ...suyos.map((x) => {
          const veta = puedeVetar(partida, p, x.pais) && reglaDe(p) === 'consejo';
          const seguro = probabilidadDe(x, voto);
          const b = boton(
            '',
            mirar(contexto, () => (mirada.pais = mirada.pais === x.pais ? undefined : x.pais)),
            {
              'aria-pressed': String(mirada.pais === x.pais),
              'data-foco': `votante-${x.pais}`,
              'data-pais': x.pais,
              ...(x.pais === pais ? { 'data-yo': '' } : {}),
              ...(veta ? { 'data-veto': '' } : {}),
              title: [
                nombrePais(x.pais),
                t(`${r}.seguro`, { n: porCiento(seguro) }),
                ...(veta ? [t(`${r}.veta`)] : []),
              ].join(' · '),
            },
          );
          b.append(bandera(x.pais));
          if (!muchos)
            b.append(el('span', {}, nombrePais(x.pais)), el('small', {}, porCiento(seguro)));
          else b.append(el('span', { class: 'oculto-visual' }, nombrePais(x.pais)));
          return el('li', {}, b);
        }),
      ),
    );
  };
  const total = votos.reduce((n, x) => n + pesoEnElMundo(partida, x.pais), 0) || 1;
  return el(
    'div',
    { 'data-parte': 'reparto' },
    el('h5', {}, t(`${r}.titulo`)),
    nota(t(`${r}.nota`)),
    el('div', { class: 'organizaciones__reparto' }, ...VOTOS.map(columna)),
  );
}
/** Por qué vota así un país, y cómo convencerlo. */
function elVotante(
  contexto: ConVotos,
  p: PropuestaOrg,
  votos: readonly VotoPrevisto[],
): HTMLElement[] {
  const { partida, pais, decide } = contexto;
  const x = votos.find((y) => y.pais === mirada.pais);
  if (!x || x.pais === pais) return [];
  const c = `${v}.votante`;
  const datos = { a: p.a ? nombrePais(p.a) : '', de: nombrePais(p.de) };
  const lado = haciaDonde(partida, p);
  const razones = razonesDelVoto(partida, p, x.pais).sort(
    (a, b) => Math.abs(b.puntos) - Math.abs(a.puntos),
  );
  const medio = (cual: MedioConvencer): HTMLElement => {
    const previsto = preverConvencer(partida, p, x.pais, cual);
    const nuevo = probabilidadesDelVoto(p, x.pais, x.puntos + lado * previsto.puntos);
    const b = boton(
      '',
      () => {
        sonar(cual === 'dinero' ? 'cajaBaja' : 'boton');
        decide({ convence: { id: p.id, pais: x.pais, medio: cual } });
      },
      {
        class: 'tiendas__salida',
        'data-foco': `convence-${cual}`,
        ...(previsto.no ? { disabled: '', title: t(`${c}.no.${previsto.no}`) } : {}),
      },
    );
    b.append(
      el('strong', {}, t(`${c}.medios.${cual}.nombre`)),
      el(
        'small',
        { 'data-tono': 'bien' },
        t(`${c}.${lado > 0 ? 'aFavor' : 'enContra'}`, {
          ...{ antes: porCiento(x.si), despues: porCiento(nuevo.si) },
          ...{ no: porCiento(x.no), noDespues: porCiento(nuevo.no) },
        }),
      ),
      el(
        'small',
        {},
        t(`${c}.medios.${cual}.cuesta`, {
          dinero: dolares(previsto.coste),
          n: conSigno(config.convencer.presion.relacion),
          meses: String(config.convencer.favor.meses),
        }),
      ),
      ...(previsto.riesgo
        ? [
            el(
              'small',
              { 'data-tono': 'mal' },
              t(`${c}.medios.${cual}.riesgo`, { n: porCiento(previsto.riesgo) }),
            ),
          ]
        : []),
    );
    return b;
  };
  const suyo = p.convencidos?.[x.pais];
  const decidido = x.pais === p.de || x.pais === p.presenta;
  return [
    el(
      'div',
      { class: 'industria__previsto', 'data-parte': 'votante', 'data-pais': x.pais },
      el(
        'h5',
        { class: 'organizaciones__votante' },
        bandera(x.pais),
        t(`${c}.titulo`, { pais: nombrePais(x.pais), voto: t(`${v}.votaria.${x.voto}`) }),
      ),
      decidido
        ? nota(t(`${c}.decidido`))
        : el(
            'ul',
            { class: 'organizaciones__razones' },
            ...razones.map(({ motivo, puntos }) =>
              el(
                'li',
                { 'data-tono': puntos > 0 ? 'bien' : 'mal' },
                el(
                  'span',
                  {},
                  t(
                    `${v}.motivos.${motivo === 'autor' && x.pais === p.de ? 'suyo' : motivo}`,
                    datos,
                  ),
                ),
                el('strong', {}, conSigno(Math.round(puntos))),
              ),
            ),
            el(
              'li',
              { class: 'organizaciones__total' },
              el('span', {}, t(`${c}.total`, { n: String(config.umbral) })),
              el('strong', {}, conSigno(Math.round(x.puntos))),
            ),
          ),
      ...(decidido || x.pais === p.a
        ? []
        : suyo
          ? [nota(t(`${c}.yaEsta`, { que: t(`${c}.medios.${suyo.medio}.hecho`) }))]
          : lado
            ? [
                el('h5', {}, t(`${c}.convencer`)),
                el('div', { class: 'tiendas__salidas' }, ...MEDIOS_CONVENCER.map(medio)),
              ]
            : [nota(t(`${c}.antes`))]),
    ),
  ];
}

// ── Proponer ──

/** Los niveles que se pueden escoger. */
const NIVELES: Partial<Record<TipoPropuesta, readonly number[]>> = {
  sancion: [1, 2],
  mision: [1, 2, 3],
  ayuda: [1, 2, 3],
  petroleo: [-1, 0, 1],
};
const conPais = (tipo: TipoPropuesta): boolean => tipo !== 'petroleo' && tipo !== 'acuerdo';
/** Los países con los que tendría más sentido, para no buscarlos. */
function sugeridos(partida: Partida, yo: string, org: Org, tipo: TipoPropuesta): string[] {
  const todos = Object.keys(partida.paises).filter(
    (id) => vaPorSuCuenta(id) && conDatos(partida.paises[id]),
  );
  const nota = (id: string): number => {
    if (tipo === 'ayuda')
      return esRico(partida, { org, tipo, a: id }) ? 0 : necesidadDe(partida, id) - 4;
    if (id === yo) return 0;
    if (tipo === 'levanta')
      return Number(partida.castigos?.some((c) => c.org === org && c.a === id));
    if (tipo === 'mision') return malestarDe(partida, id) - config.mision.malestar;
    if (esDeMiembros(tipo) && esMiembro(partida, org, id) === (tipo === 'entra')) return 0;
    if (tipo === 'entra') return Number(cumpleParaEntrar(partida, org, id));
    if (tipo === 'readmite') return Number(suspendido(partida, org, id));
    if (tipo === 'suspende' && suspendido(partida, org, id)) return 0;
    return loQueHaHecho(partida, id, yo, org).reduce((n, x) => n + x.puntos, 0);
  };
  return todos
    .map((id) => ({ id, n: nota(id) }))
    .filter(({ n }) => n > 0)
    .sort(
      (a, b) => b.n - a.n || relacionEntre(partida, yo, b.id) - relacionEntre(partida, yo, a.id),
    )
    .slice(0, 6)
    .map(({ id }) => id);
}
function proponer(contexto: ConVotos, org: Org): HTMLElement {
  const { partida, pais, decide } = contexto;
  const f = `${v}.nueva`;
  const { nueva } = mirada;
  const dentro = esMiembro(partida, org, pais) && !suspendido(partida, org, pais);
  if (!dentro || !Object.keys(FICHAS_ORG[org].propone).length)
    return el(
      'section',
      { class: 'banco__panel', 'data-parte': 'nueva' },
      titulo(t(`${f}.titulo`)),
      nota(t(`${f}.${dentro ? 'nada' : 'fuera'}`, { org: laOrg(org) })),
    );
  const suyos = TIPOS_PROPUESTA.filter((x) => FICHAS_ORG[org].propone[x]);
  const tipo = nueva.tipo && suyos.includes(nueva.tipo) ? nueva.tipo : suyos[0]!;
  const acuerdos = FICHAS_ORG[org].acuerdos as readonly AcuerdoOrg[];
  const acuerdo = nueva.acuerdo && acuerdos.includes(nueva.acuerdo) ? nueva.acuerdo : acuerdos[0];
  const niveles = NIVELES[tipo];
  const nivel = niveles?.includes(nueva.nivel!) ? nueva.nivel! : niveles?.[0];
  const faciles = conPais(tipo) ? sugeridos(partida, pais, org, tipo) : [];
  const a = nueva.a ?? faciles[0];
  const q: QueSePide = {
    ...{ org, tipo },
    ...(conPais(tipo) && a ? { a } : {}),
    ...(nivel !== undefined ? { nivel } : {}),
    ...(tipo === 'acuerdo' && acuerdo ? { acuerdo } : {}),
  };
  const poner = (cambio: Mirada['nueva']) =>
    mirar(contexto, () => (mirada.nueva = { ...mirada.nueva, tipo, ...cambio }));
  const paises = Object.keys(partida.paises)
    .filter(
      (id) =>
        vaPorSuCuenta(id) &&
        conDatos(partida.paises[id]) &&
        (!esDeMiembros(tipo) || esMiembro(partida, org, id) === (tipo !== 'entra')),
    )
    .map((id): [string, string] => [id, nombrePais(id)])
    .sort((x, y) => x[1].localeCompare(y[1], 'es'));
  const p = preverPropuestaOrg(partida, pais, q);
  const cuantos = (voto: Voto): string =>
    enteros(p.votos.filter((x) => (x.pais === pais ? voto === 'si' : x.voto === voto)).length);
  const motivos = a && esContra(tipo) ? loQueHaHecho(partida, a, pais, org) : null;
  const faltan =
    a && tipo === 'entra' ? requisitosDe(partida, org, a).filter((x) => !x.cumple) : [];
  const fila = (nombre: string, ...hijos: HTMLElement[]): HTMLElement =>
    el(
      'div',
      { class: 'organizaciones__fila' },
      el('h5', {}, nombre),
      el('div', { class: 'industria__candidatos' }, ...hijos),
    );
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'nueva' },
    titulo(t(`${f}.titulo`)),
    nota(t(`${f}.nota`, { org: laOrg(org) })),
    fila(
      t(`${f}.que`),
      ...suyos.map((x) =>
        pastilla(
          t(`${tipos}.${x}.nombre`),
          x === tipo,
          mirar(contexto, () => (mirada.nueva = { tipo: x })),
          `que-${x}`,
          icono(ICONO_PROPUESTA[x]),
        ),
      ),
    ),
    ...(conPais(tipo)
      ? [
          fila(
            t(`${f}.aQuien`),
            ...faciles.map((id) =>
              pastilla(nombrePais(id), id === a, poner({ a: id }), `quien-${id}`, bandera(id)),
            ),
            desplegable(
              t(`${f}.${faciles.length ? 'otro' : 'pais'}`),
              'propuesta-pais',
              a ? paises : [['', '—'], ...paises],
              a ?? '',
              (id) => poner({ a: id })(),
            ),
          ),
        ]
      : []),
    ...(niveles
      ? [
          fila(
            t(`${f}.nivel`),
            ...niveles.map((x) =>
              pastilla(
                t(`${tipos}.${tipo}.niveles.${x < 0 ? 'menos' : x}`),
                x === nivel,
                poner({ nivel: x }),
                `nivel-${x}`,
              ),
            ),
          ),
        ]
      : []),
    ...(tipo === 'acuerdo'
      ? [
          fila(
            t(`${f}.acuerdo`),
            ...acuerdos.map((x) =>
              pastilla(
                t(`juego.organizaciones.acuerdos.${x}`),
                x === acuerdo,
                poner({ acuerdo: x }),
                `acuerdo-${x}`,
              ),
            ),
          ),
        ]
      : []),
    el(
      'div',
      { class: 'industria__previsto', 'data-parte': 'prevision' },
      ...(p.votos.length
        ? [
            cifras(
              cifra(
                t(`${v}.una.sale`),
                porCiento(p.probabilidad),
                p.probabilidad >= 0.5 ? 'bien' : 'mal',
                t(`${v}.una.saleQue`),
              ),
              cifra(
                t(`${f}.reparto`),
                VOTOS.map((x) => cuantos(x)).join(' · '),
                undefined,
                t(`${f}.repartoQue`),
              ),
              cifra(t(`${f}.fecha`), formatearFechaLarga(p.fecha)),
              ...(p.importe ? [cifra(t(`${f}.importe`), dolares(p.importe))] : []),
              ...(p.pone ? [cifra(t(`${f}.pone`), dolares(p.pone), 'mal')] : []),
            ),
          ]
        : []),
      nota(t(`${tipos}.${tipo}.pasa${deQue(q)}`, { a: a ? nombrePais(a) : '', org: laOrg(org) })),
      ...(motivos
        ? [
            nota(
              motivos.length
                ? t(`${f}.motivos`, {
                    motivos: new Intl.ListFormat('es').format(
                      motivos.map((x) => nombreMotivoGrave(x.motivo)),
                    ),
                  })
                : t(`${f}.sinMotivos`),
            ),
          ]
        : []),
      ...(faltan.length
        ? [
            nota(
              t(`${f}.requisitos`, {
                faltan: new Intl.ListFormat('es').format(faltan.map(nombreRequisito)),
              }),
            ),
          ]
        : []),
      ...(p.presenta ? [nota(t(`${f}.presenta`, { pais: nombrePais(p.presenta) }))] : []),
      ...(p.extraordinaria && !p.no ? [nota(t(`${f}.extraordinaria`))] : []),
      nota(
        t(`${f}.siPierde`, {
          popularidad: conSigno(config.propone.pierde[0]!),
          imagen: conSigno(config.propone.pierde[1]!),
        }),
      ),
      el(
        'p',
        { class: 'organizaciones__botones' },
        boton(
          t(`${f}.proponer`),
          () => {
            sonar('boton');
            mirada.id = undefined;
            const antes = new Set(partida.propuestasOrg?.map((x) => x.id));
            decide({ propone: q });
            const suya = partida.propuestasOrg?.find((x) => !antes.has(x.id));
            if (!suya) return;
            mirada.id = suya.id;
            contexto.repintar();
          },
          {
            class: 'boton boton--principal',
            'data-foco': 'proponer-org',
            ...(p.no ? { disabled: '' } : {}),
          },
        ),
        p.no
          ? el(
              'span',
              { class: 'organizaciones__no' },
              t(`${v}.no.${p.no}`, {
                fecha: p.desde ? formatearFechaLarga(p.desde) : '',
                n: String(config.propone.tope),
              }),
            )
          : null,
      ),
    ),
  );
}

// ── Lo que ya se ha votado ──

/** La sala, con el recuento de una votación que ya ha sido. */
export const salaDeLaVotacion = (x: Votada): SalaVotacion => ({
  ...{ org: x.org, momento: 'resultado', sale: x.sale, nombre: nombrePais },
  asientos: VOTOS.flatMap((voto) =>
    x[voto].map((pais) => ({
      ...{ pais, voto },
      veta: reglaDe(x) === 'consejo' && voto === 'no' && FIJOS.includes(pais),
    })),
  ),
});
function lasUltimas(contexto: ConVotos, votadas: readonly Votada[]): HTMLElement {
  const { pais } = contexto;
  const u = `${v}.ultimas`;
  const suyas = [...votadas].reverse().slice(0, 10);
  const vista = suyas.find((x) => x.id === mirada.pasada);
  const una = (x: Votada): HTMLElement => {
    const mio = VOTOS.find((voto) => x[voto].includes(pais));
    const b = boton(
      '',
      mirar(contexto, () => {
        mirada.pasada = x === vista ? undefined : x.id;
        if (mirada.pasada) sonar('votacionEmpieza');
      }),
      {
        class: 'organizaciones__pasada',
        'aria-expanded': String(x === vista),
        'data-foco': `pasada-${x.id}`,
        title: t(`${u}.ver`),
      },
    );
    b.append(
      icono(ICONO_PROPUESTA[x.tipo]),
      el(
        'span',
        {},
        el('strong', {}, nombrePropuesta(x)),
        el(
          'small',
          {},
          [
            formatearFechaLarga(x.fecha),
            t(`${u}.de`, { pais: nombrePais(x.de) }),
            ...(mio ? [t(`${u}.mio`, { voto: t(`${v}.votos.${mio}`).toLowerCase() })] : []),
          ].join(' · '),
        ),
      ),
      el(
        'span',
        { class: 'organizaciones__resultado' },
        el('strong', { 'data-tono': x.sale ? 'bien' : 'mal' }, t(`${u}.${x.sale ? 'si' : 'no'}`)),
        el(
          'small',
          { title: t(`${v}.nueva.repartoQue`) },
          [x.si, x.abs, x.no].map((y) => enteros(y.length)).join(' · '),
        ),
      ),
    );
    return el(
      'li',
      { 'data-sale': String(x.sale) },
      b,
      x === vista ? escenaVotacion(salaDeLaVotacion(x)) : null,
    );
  };
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'ultimas' },
    titulo(t(`${u}.titulo`)),
    el('ul', { class: 'organizaciones__ultimas' }, ...suyas.map(una)),
  );
}
