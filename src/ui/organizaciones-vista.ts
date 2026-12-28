/**
 * Mundo › Organizaciones (Fase 61): la organización que se escoge en la lista: quién está en ella, quién la dirige, cuándo se
 * reúne, cómo se vota, lo que falta por votarse y el Consejo de Seguridad.
 */
import { icono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares, enteros } from '../compartido/formato';
import { t } from '../i18n';
import { pesoEnElMundo } from '../sim/imagen';
import {
  cuotaDe,
  elegidosDe,
  enElConsejo,
  esMiembro,
  FICHAS_ORG,
  FIJOS,
  miembrosDe,
  orgsDe,
  proximaReunionDe,
  quienDirige,
  suspendido,
  TIPOS_PROPUESTA,
  type Org,
} from '../sim/organizaciones';
import type { Partida } from '../sim/partida';
import { opinionEntre } from '../sim/relaciones';
import { emblemaOrg } from './componentes/emblema-org';
import {
  bandera,
  crearDiplomacia,
  type Contexto,
  type OpcionesDiplomacia,
} from './diplomacia-vista';
import { el } from './dom';
import { boton, cifra, cifras, nota, porCiento, titulo } from './gobierno-piezas';
import { nombrePais } from './hechos-vista';
import { laMirada, laOrg, siglasDe } from './nombres-organizaciones';
import { mirarPropuesta, tarjetaDePropuesta } from './votaciones-vista';
import type { VistaRefrescable } from './vista-refrescable';
import './estilos/organizaciones.css';

const v = 'juego.organizaciones';
export const vistaOrganizacion = (opciones: OpcionesDiplomacia): VistaRefrescable =>
  crearDiplomacia(opciones, 'organizaciones', (contexto) => {
    const org = laMirada(contexto.partida);
    return [
      laFicha(contexto, org),
      loPendiente(contexto, org),
      ...(org === 'onu' ? [elConsejo(contexto)] : []),
    ];
  });
export const vistaMiembros = (opciones: OpcionesDiplomacia): VistaRefrescable =>
  crearDiplomacia(opciones, 'organizaciones', (contexto) => [
    losMiembros(contexto, laMirada(contexto.partida), opciones),
  ]);

/** Lo que falta por votarse en ella; al pulsarlo se ve la votación. */
function loPendiente({ partida, pais }: Contexto, org: Org): HTMLElement {
  const p = `${v}.pendiente`;
  const suyas = (partida.propuestasOrg ?? []).filter((x) => x.org === org);
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'pendiente' },
    titulo(t(`${p}.titulo`), suyas.length),
    ...(suyas.length
      ? [
          el(
            'div',
            { class: 'organizaciones__lista organizaciones__lista--ancha' },
            ...suyas.map((x) => {
              const b = tarjetaDePropuesta(partida, pais, x, () => mirarPropuesta(partida, x.id));
              b.dataset.ir = 'organizaciones/votaciones';
              return b;
            }),
          ),
        ]
      : [nota(t(`${p}.nada`))]),
  );
}
function laFicha({ partida, pais }: Contexto, org: Org): HTMLElement {
  const f = `${v}.ficha`;
  const { sede, fundada, propone } = FICHAS_ORG[org];
  const miembros = miembrosDe(partida, org);
  const dirige = quienDirige(partida, org);
  const cuota = cuotaDe(partida, org, pais);
  const produce = miembros.reduce((n, id) => n + pesoEnElMundo(partida, id), 0);
  const tipos = TIPOS_PROPUESTA.filter((x) => propone[x]);
  const estado = !esMiembro(partida, org, pais)
    ? 'fuera'
    : suspendido(partida, org, pais)
      ? 'suspendido'
      : 'dentro';
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'ficha' },
    el(
      'div',
      { class: 'organizaciones__portada' },
      emblemaOrg(org, 64),
      el('div', {}, titulo(t(`${v}.orgs.${org}.nombre`)), nota(t(`${v}.orgs.${org}.que`))),
    ),
    el(
      'p',
      { class: 'organizaciones__estado', 'data-estado': estado },
      icono(estado === 'dentro' ? 'hecho' : 'candado'),
      t(`${v}.estado.${estado}`, { org: laOrg(org) }),
    ),
    cifras(
      cifra(t(`${f}.miembros`), enteros(miembros.length)),
      cifra(t(`${f}.produce`), porCiento(produce), undefined, t(`${f}.produceQue`)),
      cifra(t(`${f}.cuota`), cuota ? dolares(cuota) : t(`${f}.nada`)),
    ),
    el(
      'dl',
      { class: 'organizaciones__datos' },
      el('dt', {}, t(`${f}.dirige`)),
      el(
        'dd',
        {},
        bandera(dirige.pais),
        t(`${f}.hasta`, {
          pais: nombrePais(dirige.pais),
          fecha: formatearFechaLarga(dirige.hasta),
        }),
      ),
      el('dt', {}, t(`${f}.reunion`)),
      el('dd', {}, formatearFechaLarga(proximaReunionDe(org, partida.fecha))),
      el('dt', {}, t(`${f}.sede`)),
      el(
        'dd',
        {},
        sede ? bandera(sede) : null,
        sede
          ? t(`${f}.desde`, { pais: nombrePais(sede), ano: String(fundada) })
          : t(`${f}.sinSede`, { ano: String(fundada) }),
      ),
      ...tipos.flatMap((tipo) => [
        el('dt', {}, t(`${v}.tipos.${tipo}.nombre`)),
        el('dd', {}, t(`${v}.reglas.${propone[tipo]!}`)),
      ]),
    ),
  );
}
/** Las organizaciones de un país, para su ficha: sin las de casi todos. */
export function orgsDeLaFicha(
  partida: Partida,
  pais: string,
  abrir: (org: Org) => void,
): HTMLElement[] {
  const suyas = orgsDe(partida, pais).filter((org) => FICHAS_ORG[org].miembros.length < 100);
  if (!suyas.length) return [];
  return [
    el(
      'div',
      { class: 'panel-pais__fila organizaciones__ficha' },
      el('dt', {}, t(`${v}.enLaFicha`)),
      el(
        'dd',
        {},
        ...suyas.map((org) => {
          const b = boton(siglasDe(org), () => abrir(org), {
            class: 'boton boton--pequeno',
            title: t(`${v}.orgs.${org}.nombre`),
          });
          b.prepend(emblemaOrg(org, 16));
          return b;
        }),
      ),
    ),
  ];
}
/** La fila de una bandera con su nombre. */
const silla = (pais: string, detalle: string, datos: Record<string, string> = {}): HTMLElement =>
  el(
    'li',
    { 'data-pais': pais, ...datos },
    bandera(pais),
    el('span', {}, nombrePais(pais)),
    el('small', {}, detalle),
  );
function elConsejo({ partida, pais }: Contexto): HTMLElement {
  const c = `${v}.consejo`;
  const elegidos = Object.entries(elegidosDe(partida)).sort(
    (a, b) => a[1].localeCompare(b[1]) || nombrePais(a[0]).localeCompare(nombrePais(b[0]), 'es'),
  );
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'consejo' },
    titulo(t(`${c}.titulo`)),
    nota(t(`${c}.nota`)),
    nota(t(`${c}.${enElConsejo(partida, pais) ? 'dentro' : 'fuera'}`)),
    el(
      'ul',
      { class: 'organizaciones__sillas' },
      ...FIJOS.map((id) => silla(id, t(`${c}.veto`), { 'data-veto': '' })),
      ...elegidos.map(([id, hasta]) =>
        silla(
          id,
          t(`${c}.hasta`, { ano: hasta.slice(0, 4) }),
          id === pais ? { 'data-yo': '' } : {},
        ),
      ),
    ),
  );
}
function losMiembros(
  { partida, pais }: Contexto,
  org: Org,
  { verAlianza }: OpcionesDiplomacia,
): HTMLElement {
  const m = `${v}.lista`;
  const miembros = [...miembrosDe(partida, org)].sort(
    (a, b) => pesoEnElMundo(partida, b) - pesoEnElMundo(partida, a),
  );
  const muchos = miembros.length > 30;
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'miembros' },
    titulo(t(`${m}.titulo`), miembros.length),
    nota(t(`${m}.nota`)),
    el(
      'ul',
      { class: 'organizaciones__miembros', 'data-muchos': String(muchos) },
      ...miembros.map((id) => {
        const puntos = id === pais ? null : Math.round(opinionEntre(partida, id, pais));
        const fuera = suspendido(partida, org, id);
        return el(
          'li',
          {
            'data-pais': id,
            'data-tono':
              puntos === null ? 'yo' : puntos >= 20 ? 'bien' : puntos <= -20 ? 'mal' : 'neutro',
            ...(fuera ? { 'data-suspendido': '' } : {}),
            title: [
              nombrePais(id),
              ...(puntos === null
                ? []
                : [t(`${m}.relacion`, { n: String(puntos).replace('-', '−') })]),
              ...(fuera ? [t(`${m}.suspendido`)] : []),
            ].join(' · '),
          },
          bandera(id),
          muchos ? null : el('span', {}, nombrePais(id)),
        );
      }),
    ),
    verAlianza
      ? el(
          'div',
          { class: 'gob__acciones' },
          boton(t(`${v}.enElMapa.boton`), () => verAlianza(org), { 'data-foco': 'alianza-mapa' }),
        )
      : null,
  );
}
