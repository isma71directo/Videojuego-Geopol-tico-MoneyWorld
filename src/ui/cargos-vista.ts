/**
 * Mundo › Organizaciones › Cargos (Fase 61, tarea f61-t3): quién dirige la organización y hasta cuándo, las elecciones abiertas
 * (también las del Consejo de Seguridad), ser candidato, hacer campaña, pedir votos y escoger a quién se vota.
 */
import { icono } from '../av/iconos';
import { formatearFechaLarga } from '../compartido/fechas';
import { dolares, enteros } from '../compartido/formato';
import { t } from '../i18n';
import config from '../sim/config/elecciones-organizaciones.json';
import votos from '../sim/config/votos-organizaciones.json';
import { diaHabil, sumarDias } from '../sim/efectos';
import {
  costeDeLaCampana,
  grupoOnuDe,
  NIVELES_CAMPANA_ORG,
  porQueNoCandidato,
  preferidoDe,
  preverEleccion,
  preverPedirVoto,
  razonesDelApoyo,
  votantesDeLaEleccion,
  type EleccionOrg,
} from '../sim/elecciones-organizaciones';
import {
  esMiembro,
  FICHAS_ORG,
  quienDirige,
  siguienteTurno,
  suspendido,
  type Org,
} from '../sim/organizaciones';
import type { Partida } from '../sim/partida';
import { MEDIOS_CONVENCER, type MedioConvencer } from '../sim/votos-organizaciones';
import { sonar } from './componentes/sonidos';
import { bandera, type OpcionesDiplomacia } from './diplomacia-vista';
import { el } from './dom';
import { boton, cifra, cifras, desplegable, nota, porCiento, titulo } from './gobierno-piezas';
import { conSigno, nombrePais } from './hechos-vista';
import { laMirada, mirarOrg, nombreEleccion } from './nombres-organizaciones';
import { crearVistaOrg, mirar, pastilla, type ConVotos } from './votaciones-vista';
import type { VistaRefrescable } from './vista-refrescable';

const v = 'juego.organizaciones.cargos';
/** Cuántos votantes se proponen para pedirles el voto. */
const FACILES = 8;

let mirada: { partida: string; id?: string; votante?: string } = { partida: '' };
/** Deja a la vista una elección (desde una noticia o la agenda). */
export function mirarEleccion(partida: Partida, org: Org, id?: string): void {
  mirarOrg(partida, org);
  mirada = { partida: partida.id, ...(id ? { id } : {}) };
}
/** ¿Falta que el país diga a quién vota? */
export const faltaElApoyo = (partida: Partida, pais: string, e: EleccionOrg): boolean =>
  e.candidatos.length > 1 &&
  !e.voto &&
  !e.candidatos.includes(pais) &&
  esMiembro(partida, e.org, pais) &&
  !suspendido(partida, e.org, pais);

export const vistaCargos = (opciones: OpcionesDiplomacia): VistaRefrescable =>
  crearVistaOrg(opciones, 'organizaciones--cargos', (contexto) => {
    const { partida, pais } = contexto;
    if (mirada.partida !== partida.id) mirada = { partida: partida.id };
    const org = laMirada(partida);
    const suyas = (partida.eleccionesOrg ?? []).filter((e) => e.org === org);
    const abierta =
      suyas.find((e) => e.id === mirada.id) ??
      suyas.find((e) => e.candidatos.includes(pais)) ??
      suyas.find((e) => e.que === 'dirige' || e.grupo === grupoOnuDe(pais)) ??
      suyas[0];
    return [
      quienManda(contexto, org),
      ...(suyas.length > 1 ? [lasElecciones(contexto, suyas, abierta!)] : []),
      ...(abierta ? [laEleccion(contexto, abierta)] : []),
    ];
  });

// ── Quién dirige ──

function quienManda({ partida, pais }: ConVotos, org: Org): HTMLElement {
  const d = `${v}.dirige`;
  const { pais: hoy, hasta } = quienDirige(partida, org);
  const { turno, anos } = FICHAS_ORG[org].dirige;
  const sigue = partida.organizaciones?.[org]?.sigue;
  const siguiente = sigue ?? (turno.length ? siguienteTurno(partida, org) : null);
  const abre = sumarDias(hasta, -config.dirige.abre);
  const hay = partida.eleccionesOrg?.some((e) => e.org === org && e.que === 'dirige');
  const ano = Number(partida.fecha.slice(0, 4));
  const { abre: abreConsejo, vota } = config.consejo;
  const delConsejo = (n: number): string => `${n}-${abreConsejo}`;
  const consejo =
    org !== 'onu' || partida.eleccionesOrg?.some((e) => e.que === 'consejo')
      ? null
      : partida.fecha < diaHabil(`${ano}-${vota}`)
        ? delConsejo(ano)
        : delConsejo(ano + 1);
  const dato = (nombre: string, ...hijos: (Node | string)[]): HTMLElement[] => [
    el('dt', {}, nombre),
    el('dd', {}, ...hijos),
  ];
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'dirige' },
    titulo(t(`${d}.titulo`)),
    nota(
      t(`${d}.${turno.length ? 'porTurno' : 'porVotos'}`, {
        dura: t(`${d}.dura.${anos < 1 ? 'meses' : anos === 1 ? 'ano' : 'anos'}`, {
          n: enteros(anos < 1 ? 12 * anos : anos),
        }),
      }),
    ),
    el(
      'dl',
      { class: 'organizaciones__datos' },
      ...dato(
        t(`${d}.hoy`),
        bandera(hoy),
        t('juego.organizaciones.ficha.hasta', {
          pais: nombrePais(hoy),
          fecha: formatearFechaLarga(hasta),
        }),
      ),
      ...(siguiente
        ? dato(t(`${d}.${sigue ? 'elegido' : 'sigue'}`), bandera(siguiente), nombrePais(siguiente))
        : hay
          ? []
          : dato(
              t(`${d}.candidatos`),
              formatearFechaLarga(abre > partida.fecha ? abre : partida.fecha),
            )),
      ...(consejo ? dato(t(`${d}.consejo`), formatearFechaLarga(consejo)) : []),
      ...(org === 'onu' && partida.electos?.length
        ? dato(t(`${d}.electos`), ...partida.electos.flatMap((id) => [bandera(id), nombrePais(id)]))
        : []),
    ),
    ...(hoy === pais ? [nota(t(`${d}.propio`))] : []),
  );
}

// ── Las elecciones ──

/** En la ONU puede haber varias a la vez: una por zona del mundo. */
function lasElecciones(
  contexto: ConVotos,
  suyas: readonly EleccionOrg[],
  abierta: EleccionOrg,
): HTMLElement {
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'elecciones' },
    titulo(t(`${v}.abiertas`), suyas.length),
    el(
      'div',
      { class: 'organizaciones__lista organizaciones__lista--ancha' },
      ...suyas.map((e) => {
        const b = boton(
          '',
          mirar(contexto, () => {
            mirada = { partida: contexto.partida.id, id: e.id };
          }),
          {
            class: 'organizaciones__una',
            'aria-pressed': String(e === abierta),
            'data-foco': `eleccion-${e.id}`,
          },
        );
        b.append(
          icono('urna'),
          el('strong', { title: nombreEleccion(e) }, nombreEleccion(e)),
          el(
            'small',
            {},
            t('juego.organizaciones.votaciones.linea', { fecha: formatearFechaLarga(e.fecha) }),
          ),
        );
        if (faltaElApoyo(contexto.partida, contexto.pais, e)) b.dataset.falta = '';
        return b;
      }),
    ),
  );
}
function laEleccion(contexto: ConVotos, e: EleccionOrg): HTMLElement {
  const { partida, pais } = contexto;
  const x = `${v}.eleccion`;
  const esta = e.candidatos.includes(pais);
  const p = preverEleccion(partida, e);
  const vota = !esta && votantesDeLaEleccion(partida, e).includes(pais);
  return el(
    'section',
    { class: 'banco__panel', 'data-parte': 'eleccion', 'data-id': e.id },
    titulo(nombreEleccion(e)),
    nota(
      [
        t(`${x}.nota`, { fecha: formatearFechaLarga(e.fecha) }),
        t(`${x}.${e.plazas > 1 ? 'plazas' : 'plaza'}`, { n: enteros(e.plazas) }),
        ...(p.porPeso ? [t(`${x}.porPeso`)] : []),
      ].join(' '),
    ),
    el('h5', {}, t(`${x}.candidatos`)),
    ...(vota ? [nota(t(`${x}.${e.voto ? 'yaVota' : 'aQuien'}`))] : []),
    el(
      'ul',
      { class: 'organizaciones__candidatos' },
      ...p.candidatos.map((c) => elCandidato(contexto, e, c, p.porPeso, vota)),
    ),
    serCandidato(contexto, e),
    ...(esta ? [laCampana(contexto, e), pedirVotos(contexto, e)] : []),
  );
}
/** La fila de un candidato: los votos que se esperan, la probabilidad y el voto propio. */
function elCandidato(
  { pais, decide }: ConVotos,
  e: EleccionOrg,
  { pais: id, votos: n, gana }: { pais: string; votos: number; gana: number },
  porPeso: boolean,
  vota: boolean,
): HTMLElement {
  const x = `${v}.eleccion`;
  const suyo = e.voto === id;
  const [gusta] = config.deja.apoya as [number, number];
  return el(
    'li',
    { 'data-pais': id, ...(id === pais ? { 'data-yo': '' } : {}) },
    bandera(id),
    el(
      'span',
      {},
      el('strong', {}, nombrePais(id)),
      el(
        'small',
        {},
        t(`${x}.${porPeso ? 'peso' : 'votos'}`, {
          n: porPeso ? `${Math.round(n)} %` : enteros(Math.round(n)),
        }),
      ),
    ),
    el(
      'span',
      { class: 'organizaciones__gana', title: t(`${x}.ganaQue`) },
      el('i', { style: `inline-size: ${Math.round(100 * gana)}%` }),
      el('small', {}, t(`${x}.gana`, { n: porCiento(gana) })),
    ),
    vota
      ? boton(
          t(`${x}.${suyo ? 'votado' : 'votar'}`),
          () => {
            sonar('votoCuenta');
            decide({ apoya: { eleccion: e.id, a: id } });
          },
          {
            class: 'boton boton--pequeno',
            'aria-pressed': String(suyo),
            'data-foco': `apoya-${id}`,
            title: t(`${x}.votarQue`, { pais: nombrePais(id), n: conSigno(gusta) }),
            ...(suyo ? { disabled: '' } : {}),
          },
        )
      : null,
  );
}
/** Presentarse o retirarse. */
function serCandidato({ partida, pais, decide }: ConVotos, e: EleccionOrg): HTMLElement {
  const c = `${v}.candidatura`;
  const esta = e.candidatos.includes(pais);
  const no = esta ? null : porQueNoCandidato(partida, e, pais);
  const { gana, pierde, retira } = config.deja;
  const datos = (x: number[]) => ({ popularidad: conSigno(x[0]!), imagen: conSigno(x[1]!) });
  return el(
    'div',
    { class: 'industria__previsto', 'data-parte': 'candidatura' },
    el('h5', {}, t(`${c}.titulo`)),
    nota(
      no
        ? t(`${c}.no.${no}`)
        : [
            t(`${c}.gana`, datos(gana)),
            t(`${c}.pierde`, datos(pierde)),
            ...(esta && e.gastado ? [t(`${c}.retira`, datos(retira))] : []),
          ].join(' '),
    ),
    ...(no
      ? []
      : [
          el(
            'p',
            { class: 'organizaciones__botones' },
            boton(
              t(`${c}.${esta ? 'retirarse' : 'presentarse'}`),
              () => {
                sonar('boton');
                decide({ candidato: { eleccion: e.id, si: !esta } });
              },
              { class: esta ? 'boton' : 'boton boton--principal', 'data-foco': 'candidato' },
            ),
          ),
        ]),
  );
}
/** Los niveles de campaña: lo que cuesta cada uno y hasta dónde llevaría. */
function laCampana({ partida, pais, decide }: ConVotos, e: EleccionOrg): HTMLElement {
  const c = `${v}.campana`;
  const hoy = e.campana ?? 0;
  const tesoreria = partida.paises[pais]?.tesoreria ?? 0;
  const una = (nivel: number): HTMLElement => {
    const coste = costeDeLaCampana(partida, e, nivel);
    const con = preverEleccion(partida, { ...e, campana: nivel }).candidatos.find(
      (x) => x.pais === pais,
    )!;
    const falta = coste > tesoreria;
    const b = boton(
      '',
      () => {
        sonar('cajaBaja');
        decide({ campana: { eleccion: e.id, nivel } });
      },
      {
        class: 'tiendas__salida',
        'aria-pressed': String(nivel === hoy),
        'data-foco': `campana-${nivel}`,
        ...(nivel <= hoy || falta ? { disabled: '' } : {}),
        ...(falta && nivel > hoy ? { title: t(`${c}.sinDinero`) } : {}),
      },
    );
    b.append(
      el('strong', {}, t(`${c}.niveles.${nivel}`)),
      el('small', {}, t(`${c}.gana`, { n: porCiento(con.gana) })),
      el(
        'small',
        {},
        nivel < hoy
          ? t(`${c}.pasada`)
          : nivel === hoy
            ? t(`${c}.${hoy ? 'esta' : 'gratis'}`, { dinero: dolares(e.gastado ?? 0) })
            : t(`${c}.cuesta`, { dinero: dolares(coste) }),
      ),
    );
    return b;
  };
  return el(
    'div',
    { 'data-parte': 'campana' },
    el('h5', {}, t(`${c}.titulo`)),
    nota(t(`${c}.nota`)),
    el('div', { class: 'tiendas__salidas' }, ...NIVELES_CAMPANA_ORG.map(una)),
  );
}
/** Los países que dudan más, por qué, y cómo conseguir su voto. */
function pedirVotos(contexto: ConVotos, e: EleccionOrg): HTMLElement {
  const { partida, pais, decide } = contexto;
  const c = `${v}.votantes`;
  const votantes = votantesDeLaEleccion(partida, e).filter(
    (id) => id !== pais && !e.candidatos.includes(id),
  );
  // (Los que ya prefieren al país no hacen falta; primero, los que menos se alejan.)
  const dudan = votantes
    .map((id) => ({ id, ...preferidoDe(partida, e, id)! }))
    .filter((x) => x.pais !== pais && !e.convencidos?.[x.id])
    .sort((a, b) => a.ventaja - b.ventaja);
  const votante =
    mirada.votante && votantes.includes(mirada.votante) ? mirada.votante : dudan[0]?.id;
  const poner = (id: string) =>
    mirar(contexto, () => {
      mirada = { partida: partida.id, id: e.id, votante: id };
    });
  if (!votante)
    return el(
      'div',
      { 'data-parte': 'votantes' },
      el('h5', {}, t(`${c}.titulo`)),
      nota(t(`${c}.nadie`)),
    );
  const suyo = e.convencidos?.[votante];
  const razones = razonesDelApoyo(partida, e, votante, pais).sort(
    (a, b) => Math.abs(b.puntos) - Math.abs(a.puntos),
  );
  const hoy = preferidoDe(partida, e, votante)!;
  const V = votos.convencer;
  const medio = (cual: MedioConvencer): HTMLElement => {
    const x = preverPedirVoto(partida, e, votante, cual);
    const m = `juego.organizaciones.votaciones.votante.medios.${cual}`;
    const b = boton(
      '',
      () => {
        sonar(cual === 'dinero' ? 'cajaBaja' : 'boton');
        decide({ pideVoto: { eleccion: e.id, pais: votante, medio: cual } });
      },
      {
        class: 'tiendas__salida',
        'data-foco': `pide-${cual}`,
        ...(x.no
          ? {
              disabled: '',
              title: t(`juego.organizaciones.votaciones.votante.no.${x.no}`),
            }
          : {}),
      },
    );
    b.append(
      el('strong', {}, t(`${m}.nombre`)),
      el('small', { 'data-tono': 'bien' }, t(`${c}.suma`, { n: conSigno(x.puntos) })),
      el(
        'small',
        {},
        t(`${m}.cuesta`, {
          dinero: dolares(x.coste),
          n: conSigno(V.presion.relacion),
          meses: String(V.favor.meses),
        }),
      ),
      ...(x.riesgo
        ? [el('small', { 'data-tono': 'mal' }, t(`${m}.riesgo`, { n: porCiento(x.riesgo) }))]
        : []),
    );
    return b;
  };
  return el(
    'div',
    { 'data-parte': 'votantes' },
    el('h5', {}, t(`${c}.titulo`)),
    nota(t(`${c}.nota`)),
    el(
      'div',
      { class: 'industria__candidatos' },
      ...dudan
        .slice(0, FACILES)
        .map(({ id }) =>
          pastilla(nombrePais(id), id === votante, poner(id), `votante-${id}`, bandera(id)),
        ),
      desplegable(
        t(`${c}.otro`),
        'votante-otro',
        votantes
          .map((id): [string, string] => [id, nombrePais(id)])
          .sort((a, b) => a[1].localeCompare(b[1], 'es')),
        votante,
        (id) => poner(id)(),
      ),
    ),
    el(
      'div',
      { class: 'industria__previsto', 'data-parte': 'votante', 'data-pais': votante },
      el(
        'h5',
        { class: 'organizaciones__votante' },
        bandera(votante),
        t(`${c}.${hoy.pais === pais ? 'aFavor' : 'prefiere'}`, {
          pais: nombrePais(votante),
          otro: nombrePais(hoy.pais),
        }),
      ),
      cifras(
        cifra(
          t(`${c}.${hoy.pais === pais ? 'ventaja' : 'faltan'}`),
          enteros(Math.max(1, Math.round(hoy.ventaja))),
          hoy.pais === pais ? 'bien' : 'mal',
          t(`${c}.faltanQue`),
        ),
      ),
      el(
        'ul',
        { class: 'organizaciones__razones' },
        ...razones.map(({ motivo, puntos }) =>
          el(
            'li',
            { 'data-tono': puntos > 0 ? 'bien' : 'mal' },
            el('span', {}, t(`${c}.motivos.${motivo}`)),
            el('strong', {}, conSigno(Math.round(puntos))),
          ),
        ),
      ),
      suyo
        ? nota(
            t('juego.organizaciones.votaciones.votante.yaEsta', {
              que: t(`juego.organizaciones.votaciones.votante.medios.${suyo.medio}.hecho`),
            }),
          )
        : el('div', { class: 'tiendas__salidas' }, ...MEDIOS_CONVENCER.map(medio)),
    ),
  );
}
