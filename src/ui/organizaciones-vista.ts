/**
 * Mundo › Organizaciones (Fase 61): las organizaciones internacionales, quién está en cada una, quién la dirige, cuándo se reúne,
 * cómo se vota y el Consejo de Seguridad.
 */
import { icono, type NombreIcono } from '../av/iconos';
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
  ORGS,
  orgsDe,
  proximaReunionDe,
  quienDirige,
  suspendido,
  TIPOS_PROPUESTA,
  type ClaseOrg,
  type Org,
} from '../sim/organizaciones';
import type { Partida } from '../sim/partida';
import { opinionEntre } from '../sim/relaciones';
import { sonar } from './componentes/sonidos';
import {
  bandera,
  crearDiplomacia,
  type Contexto,
  type OpcionesDiplomacia,
} from './diplomacia-vista';
import { el } from './dom';
import { boton, cifra, cifras, nota, porCiento, titulo } from './gobierno-piezas';
import { nombrePais } from './hechos-vista';
import type { VistaRefrescable } from './vista-refrescable';
import './estilos/organizaciones.css';

const v = 'juego.organizaciones';
export const ICONO_CLASE_ORG: Record<ClaseOrg, NombreIcono> = {
  mundo: 'mundo',
  defensa: 'ejercito',
  region: 'regiones',
  economia: 'crecimiento',
};
export const siglasDe = (org: Org): string => t(`${v}.orgs.${org}.siglas`);
/** «la OTAN», para meterlo en una frase. */
export const laOrg = (org: Org): string => t(`${v}.orgs.${org}.la`);

let mirada: { partida: string; org?: Org } = { partida: '' };
/** Deja a la vista una organización (desde una noticia o la ficha de un país). */
export function mirarOrg(partida: Partida, org: Org): void {
  mirada = { partida: partida.id, org };
}
export const laMirada = (partida: Partida): Org =>
  (mirada.partida === partida.id ? mirada.org : undefined) ??
  orgsDe(partida, partida.jugador.paisId)[0] ??
  'onu';

export const vistaOrganizaciones = (opciones: OpcionesDiplomacia): VistaRefrescable =>
  crearDiplomacia(opciones, 'organizaciones', (contexto) => {
    const org = laMirada(contexto.partida);
    return [
      lasOrganizaciones(contexto, org),
      laFicha(contexto, org),
      ...(org === 'onu' ? [elConsejo(contexto)] : []),
      losMiembros(contexto, org),
    ];
  });

/** Los botones con todas; las del país, primero. */
export function lasOrganizaciones(
  { partida, pais, repintar }: Contexto,
  mirada: Org,
  cuales: readonly Org[] = ORGS,
): HTMLElement {
  const una = (org: Org): HTMLElement => {
    const dentro = esMiembro(partida, org, pais);
    const b = boton(
      '',
      () => {
        sonar('pestana');
        mirarOrg(partida, org);
        repintar();
      },
      {
        class: 'organizaciones__una',
        'aria-pressed': String(org === mirada),
        'data-foco': `org-${org}`,
        'data-dentro': String(dentro),
      },
    );
    b.append(
      icono(ICONO_CLASE_ORG[FICHAS_ORG[org].clase]),
      el('strong', {}, siglasDe(org)),
      el(
        'small',
        {},
        t(
          `${v}.${dentro ? (suspendido(partida, org, pais) ? 'suspendido' : 'dentro') : 'miembros'}`,
          { n: enteros(miembrosDe(partida, org).length) },
        ),
      ),
    );
    return b;
  };
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'organizaciones' },
    titulo(t(`${v}.titulo`), orgsDe(partida, pais).length),
    nota(t(`${v}.nota`)),
    ...(['suyas', 'demas'] as const).flatMap((grupo) => {
      const suyas = cuales.filter((org) => esMiembro(partida, org, pais) === (grupo === 'suyas'));
      return suyas.length
        ? [
            el('h4', { class: 'diplomacia__sub' }, t(`${v}.${grupo}`)),
            el('div', { class: 'organizaciones__lista' }, ...suyas.map(una)),
          ]
        : [];
    }),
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
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'ficha' },
    titulo(t(`${v}.orgs.${org}.nombre`)),
    nota(t(`${v}.orgs.${org}.que`)),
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
        ...suyas.map((org) =>
          boton(siglasDe(org), () => abrir(org), {
            class: 'boton boton--pequeno',
            title: t(`${v}.orgs.${org}.nombre`),
          }),
        ),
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
function losMiembros({ partida, pais }: Contexto, org: Org): HTMLElement {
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
  );
}
