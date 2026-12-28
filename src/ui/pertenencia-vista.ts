/**
 * Mundo › Organizaciones › Entrar y salir (Fase 61, tarea f61-t3): lo que hace falta para entrar, cómo saldría la votación, lo que
 * pasaría al salir, y los países que entran, se van o están suspendidos.
 */
import { icono, type NombreIcono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dineroConSigno, dolares, enteros } from '../compartido/formato';
import { t } from '../i18n';
import { preverUnion } from '../sim/cambio-de-aduana';
import { preverPropuestaOrg, type PrevisionPropuesta } from '../sim/decidir-propuestas';
import { sumarMeses } from '../sim/efectos';
import { cuentasDe, siEntrara } from '../sim/fondos-union';
import {
  cuandoEntra,
  cuandoSale,
  mesesParaEntrar,
  preverSalida,
  requisitosDe,
  type Requisito,
} from '../sim/miembros-organizaciones';
import {
  esDeMiembros,
  esMiembro,
  FICHAS_ORG,
  suspendido,
  type Org,
  type TipoPropuesta,
} from '../sim/organizaciones';
import type { Partida } from '../sim/partida';
import { VOTOS, type PropuestaOrg, type QueSePide } from '../sim/votos-organizaciones';
import { sonar } from './componentes/sonidos';
import { bandera, type OpcionesDiplomacia } from './diplomacia-vista';
import { el } from './dom';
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
import { laMirada, laOrg, nombreRequisito } from './nombres-organizaciones';
import { crearVistaOrg, mirarPropuesta, type ConVotos } from './votaciones-vista';
import type { VistaRefrescable } from './vista-refrescable';

const v = 'juego.organizaciones.pertenencia';

export const vistaPertenencia = (opciones: OpcionesDiplomacia): VistaRefrescable =>
  crearVistaOrg(opciones, 'organizaciones--pertenencia', (contexto) => {
    const { partida, pais } = contexto;
    const org = laMirada(partida);
    const dentro = esMiembro(partida, org, pais);
    return [
      ...(!dentro ? [paraEntrar(contexto, org)] : []),
      ...(dentro && suspendido(partida, org, pais) ? [paraVolver(contexto, org)] : []),
      ...(dentro ? [paraSalir(contexto, org)] : []),
      losDemas(contexto, org),
    ];
  });

/** La propuesta del país sobre sí mismo que falta por votarse. */
const pendiente = (
  { partida, pais }: ConVotos,
  org: Org,
  tipo: TipoPropuesta,
): PropuestaOrg | undefined =>
  partida.propuestasOrg?.find((p) => p.org === org && p.tipo === tipo && p.a === pais);
/** Un botón que lleva a la votación. */
const verVotacion = (partida: Partida, p: PropuestaOrg): HTMLElement =>
  boton(t('juego.organizaciones.verVotaciones'), () => mirarPropuesta(partida, p.id), {
    class: 'boton boton--pequeno',
    'data-foco': `ver-${p.id}`,
    'data-ir': 'organizaciones/votaciones',
  });
const botones = (...hijos: (HTMLElement | null)[]): HTMLElement =>
  el('p', { class: 'organizaciones__botones' }, ...hijos);

/** Lo que se espera de la votación, y el botón para pedirla. */
function laPeticion(
  { partida, pais, decide }: ConVotos,
  q: QueSePide,
  p: PrevisionPropuesta,
): HTMLElement[] {
  const abierta = pendiente({ partida, pais } as ConVotos, q.org, q.tipo);
  if (abierta)
    return [
      nota(t(`${v}.yaPedido`, { fecha: formatearFechaLarga(abierta.fecha) })),
      botones(verVotacion(partida, abierta)),
    ];
  return [
    botones(
      boton(
        t(`${v}.pedir.${q.tipo}`),
        () => {
          sonar('boton');
          decide({ propone: q });
        },
        {
          class: 'boton boton--principal',
          'data-foco': `pedir-${q.tipo}`,
          ...(p.no ? { disabled: '' } : {}),
        },
      ),
      p.no
        ? el(
            'span',
            { class: 'organizaciones__no' },
            t(`juego.organizaciones.votaciones.no.${p.no}`, {
              fecha: p.desde ? formatearFechaLarga(p.desde) : '',
              n: '',
            }),
          )
        : null,
    ),
  ];
}
/** Los votos que habría hoy: «5 · 2 · 1». */
const reparto = ({ votos }: PrevisionPropuesta): string =>
  VOTOS.map((x) => enteros(votos.filter((y) => y.voto === x).length)).join(' · ');

// ── Entrar ──

function paraEntrar(contexto: ConVotos, org: Org): HTMLElement {
  const { partida, pais } = contexto;
  const e = `${v}.entrar`;
  const q: QueSePide = { org, tipo: 'entra', a: pais };
  const p = preverPropuestaOrg(partida, pais, q);
  const dia = cuandoEntra(partida, org, pais);
  const requisitos = requisitosDe(partida, org, pais);
  const faltan = requisitos.filter((x) => !x.cumple).length;
  const meses = mesesParaEntrar(org);
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'entrar' },
    titulo(t(`${e}.titulo`)),
    dia
      ? nota(t(`${e}.${faltan ? 'seRetrasa' : 'entrara'}`, { fecha: formatearFechaLarga(dia) }))
      : nota(t(`${e}.nota`, { org: laOrg(org) })),
    el('h5', {}, t(`${e}.requisitos`)),
    losRequisitos(requisitos),
    ...(dia
      ? []
      : [
          el('h5', {}, t(`${e}.votacion`)),
          cifras(
            ...(faltan
              ? []
              : [
                  cifra(
                    t('juego.organizaciones.votaciones.una.sale'),
                    porCiento(p.probabilidad),
                    p.probabilidad >= 0.5 ? 'bien' : 'mal',
                    t('juego.organizaciones.votaciones.una.saleQue'),
                  ),
                  cifra(
                    t('juego.organizaciones.votaciones.nueva.reparto'),
                    reparto(p),
                    undefined,
                    t('juego.organizaciones.votaciones.nueva.repartoQue'),
                  ),
                ]),
            cifra(t(`${e}.hacenFalta`), laRegla(org, 'entra')),
            cifra(t(`${e}.seVota`), formatearFechaLarga(p.fecha)),
            cifra(
              t(`${e}.dentro`),
              formatearFechaLarga(sumarMeses(p.fecha, meses)),
              undefined,
              t(`${e}.dentroQue`),
            ),
          ),
          ...laPeticion(contexto, q, p),
        ]),
    ...loQueCambia(contexto, org, true),
  );
}
/** Al entrar en una unión aduanera o al dejarla: los aranceles, las ventas y, en la Unión Europea, los fondos (Fase 62). */
function loQueCambia(
  { partida, pais }: Pick<ConVotos, 'partida' | 'pais'>,
  org: Org,
  entra: boolean,
): HTMLElement[] {
  const c = `${v}.cambia`;
  const p = preverUnion(partida, pais, org, entra);
  if (!p) return [];
  const suyas = org === 'ue' ? (entra ? siEntrara(partida, pais) : cuentasDe(partida, pais)) : null;
  const [antes, despues] = p.arancel;
  const neto = suyas ? (entra ? 1 : -1) * (suyas.recibe - suyas.aporta) : 0;
  return [
    el('h5', {}, t(`${c}.titulo`)),
    cifras(
      cifra(
        t(`${c}.ventas`),
        cambioPorCiento(p.ventas),
        tonoDe(Math.round(1000 * p.ventas)),
        t(`${c}.ventasQue`, { n: porCiento(p.parte) }),
      ),
      ...(entra ? [cifra(t(`${c}.arancel`), `${decima(antes)} → ${decima(despues)}`)] : []),
      ...(suyas
        ? [
            cifra(
              t(`${c}.fondos`),
              dineroConSigno(neto),
              tonoDe(neto),
              t(`${c}.fondosQue`, {
                aporta: dolares(suyas.aporta),
                recibe: dolares(suyas.recibe),
              }),
            ),
          ]
        : []),
    ),
    nota(t(`${c}.${entra ? 'entra' : 'sale'}`)),
  ];
}
const decima = (n: number): string =>
  `${n.toLocaleString('es-ES', { maximumFractionDigits: 1 })} %`;
const laRegla = (org: Org, tipo: TipoPropuesta): string => {
  const regla = FICHAS_ORG[org].propone[tipo];
  return regla ? t(`juego.organizaciones.reglas.${regla}`) : '—';
};
/** Cada requisito, con lo que tiene el país y lo que se le pide. */
function losRequisitos(requisitos: readonly Requisito[]): HTMLElement {
  const r = `${v}.requisitos`;
  const cifrado = ({ que, hoy, pide }: Requisito): string | null => {
    if (hoy === undefined || pide === undefined) return null;
    const escribir = (n: number): string =>
      que === 'libertades'
        ? t(`${r}.deCien`, { n: enteros(n) })
        : que === 'calma'
          ? t(`${r}.deCien`, { n: enteros(10 * n) })
          : que === 'aranceles'
            ? porCiento(n / 100)
            : que === 'tamano'
              ? `${(100 * n).toFixed(1).replace('.', ',')} %`
              : porCiento(n);
    const tope = que === 'calma' || que === 'cuentas' || que === 'aranceles';
    return t(`${r}.${tope ? 'maximo' : 'minimo'}`, { hoy: escribir(hoy), pide: escribir(pide) });
  };
  return el(
    'ul',
    { class: 'organizaciones__requisitos' },
    ...requisitos.map((x) => {
      const cifra = cifrado(x);
      return el(
        'li',
        { 'data-cumple': String(x.cumple), 'data-que': x.que },
        icono(x.cumple ? 'hecho' : 'advertencia'),
        el(
          'span',
          {},
          el('strong', {}, nombreRequisito(x)),
          el('small', {}, cifra ?? t(`${r}.${x.cumple ? 'si' : 'no'}`)),
        ),
      );
    }),
  );
}

// ── Volver a votar ──

function paraVolver(contexto: ConVotos, org: Org): HTMLElement {
  const { partida, pais } = contexto;
  const s = `${v}.volver`;
  const q: QueSePide = { org, tipo: 'readmite', a: pais };
  const p = preverPropuestaOrg(partida, pais, q);
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'volver' },
    titulo(t(`${s}.titulo`)),
    nota(t(`${s}.nota`, { org: laOrg(org) })),
    cifras(
      cifra(
        t('juego.organizaciones.votaciones.una.sale'),
        porCiento(p.probabilidad),
        p.probabilidad >= 0.5 ? 'bien' : 'mal',
        t('juego.organizaciones.votaciones.una.saleQue'),
      ),
      cifra(
        t('juego.organizaciones.votaciones.nueva.reparto'),
        reparto(p),
        undefined,
        t('juego.organizaciones.votaciones.nueva.repartoQue'),
      ),
      cifra(t(`${v}.entrar.hacenFalta`), laRegla(org, 'readmite')),
      cifra(t(`${v}.entrar.seVota`), formatearFechaLarga(p.fecha)),
    ),
    ...laPeticion(contexto, q, p),
  );
}

// ── Salir ──

function paraSalir({ partida, pais, decide }: ConVotos, org: Org): HTMLElement {
  const s = `${v}.salir`;
  const dia = cuandoSale(partida, org, pais);
  const p = preverSalida(partida, org, pais);
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'salir' },
    titulo(t(`${s}.titulo`)),
    nota(
      dia
        ? t(`${s}.seVa`, { fecha: formatearFechaLarga(dia) })
        : t(`${s}.${p.meses === 1 ? 'notaUno' : 'nota'}`, { meses: enteros(p.meses) }),
    ),
    ...(dia
      ? []
      : [
          cifras(
            cifra(t(`${s}.dia`), formatearFechaLarga(p.fecha)),
            cifra(t(`${s}.ahorra`), p.ahorra ? dolares(p.ahorra) : t(`${s}.nada`)),
            cifra(t(`${s}.popularidad`), conSigno(p.popularidad), tonoDe(p.popularidad)),
            cifra(t(`${s}.imagen`), conSigno(p.imagen), tonoDe(p.imagen)),
            cifra(
              t(`${s}.relacion`),
              conSigno(p.relacion),
              tonoDe(p.relacion),
              t(`${s}.relacionQue`, { n: enteros(p.cuantos) }),
            ),
          ),
        ]),
    ...(dia ? [] : loQueCambia({ partida, pais }, org, false)),
    nota(t(`${s}.pierde`)),
    botones(
      dia
        ? boton(t(`${s}.quedarse`), () => decide({ seQueda: org }), {
            class: 'boton boton--principal',
            'data-foco': 'quedarse-org',
          })
        : boton(
            t(`${s}.avisar`),
            () => {
              sonar('boton');
              decide({ sale: org });
            },
            {
              class: 'boton',
              'data-foco': 'salir-org',
              ...(p.no ? { disabled: '' } : {}),
            },
          ),
    ),
  );
}

// ── Los demás ──

interface Cambio {
  pais: string;
  que: 'pide' | 'viene' | 'va' | 'entro' | 'salio' | 'suspendido';
  fecha: string;
  propuesta?: PropuestaOrg;
}
const ICONO_CAMBIO: Record<Cambio['que'], NombreIcono> = {
  pide: 'urna',
  viene: 'apreton',
  va: 'salir',
  entro: 'hecho',
  salio: 'salir',
  suspendido: 'pausa',
};
/** Los países que entran, salen o no votan en una organización. */
function losDemas({ partida, pais }: ConVotos, org: Org): HTMLElement {
  const d = `${v}.demas`;
  const { entran, salen, vienen, van, suspendidos } = partida.organizaciones?.[org] ?? {};
  const de = (que: Cambio['que'], x: Record<string, string> = {}): Cambio[] =>
    Object.entries(x).map(([id, fecha]) => ({ pais: id, que, fecha }));
  const sinVotar = FICHAS_ORG[org].suspendidos.filter((id) => suspendidos?.[id] === undefined);
  const cambios: Cambio[] = [
    ...(partida.propuestasOrg ?? [])
      .filter((p) => p.org === org && esDeMiembros(p.tipo) && p.a)
      .map((p) => ({ pais: p.a!, que: 'pide' as const, fecha: p.fecha, propuesta: p })),
    ...de('viene', vienen),
    ...de('va', van),
    ...de('suspendido', suspendidos).filter((x) => x.fecha),
    ...sinVotar.map((id): Cambio => ({ pais: id, que: 'suspendido', fecha: '' })),
    ...de('entro', entran),
    ...de('salio', salen),
  ].filter((x) => x.pais !== pais);
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'demas' },
    titulo(t(`${d}.titulo`), cambios.length),
    ...(cambios.length
      ? [
          el(
            'ul',
            { class: 'organizaciones__cambios' },
            ...cambios.map((x) =>
              el(
                'li',
                { 'data-pais': x.pais, 'data-que': x.que },
                icono(ICONO_CAMBIO[x.que]),
                bandera(x.pais),
                el(
                  'span',
                  {},
                  el('strong', {}, nombrePais(x.pais)),
                  el(
                    'small',
                    {},
                    t(
                      `${d}.${x.propuesta ? `vota.${x.propuesta.tipo}` : `${x.que}${x.fecha ? '' : 'Antes'}`}`,
                      { fecha: x.fecha ? formatearFechaLarga(x.fecha) : '' },
                    ),
                  ),
                ),
                x.propuesta ? verVotacion(partida, x.propuesta) : null,
              ),
            ),
          ),
        ]
      : [nota(t(`${d}.nadie`))]),
  );
}
