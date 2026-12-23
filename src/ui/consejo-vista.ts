/**
 * Gobierno › Consejo de Ministros › Orden del día (tarea f29-t4): lo que proponen los ministros, los
 * desacuerdos entre ellos y lo que está pendiente de una votación. Lo decide el jugador y lo aplica el
 * motor (src/sim/medidas.ts).
 */
import { icono } from '../av/iconos';
import { formatearFecha, formatearFechaLarga } from '../compartido/fechas';
import { dolares, porcentaje } from '../compartido/formato';
import { t } from '../i18n';
import { conDatos } from '../sim/acontecimientos';
import { LEY, type TipoLey } from '../sim/decisiones-ia';
import type { AccionGobierno } from '../sim/gobierno';
import {
  preverMedida,
  preverTramite,
  probabilidadDeMediar,
  proponenMucho,
  sePuedePedir,
  viasDe,
  type Choque,
  type LadoChoque,
  type PrevisionMedida,
  type Propuesta,
  type Tramite,
} from '../sim/medidas';
import { sistemaPolitico, vacante } from '../sim/ministros';
import type { Partida } from '../sim/partida';
import { preverCampanaDeLey, sePuedeExplicar } from '../sim/presidencia';
import { MINISTERIOS, saldo, type Ministerio } from '../sim/presupuesto';
import type { Via } from '../sim/sistema-politico';
import type { DecisionPendiente } from './cuadro-mando';
import { conInformacion } from './componentes/info';
import { sonar } from './componentes/sonidos';
import { el, type Hijo } from './dom';
import {
  barraDeResultados,
  boton,
  cambioPorCiento,
  cifra,
  cifras,
  nota,
  porCiento,
  puntos,
  RESULTADOS,
  retratoDe,
  titulo,
  tonoDe,
  type ConGabinete,
} from './gobierno-piezas';
import { conSigno, nombreDeLaLey, textoDeLaLey } from './hechos-vista';
import { conCargo, nombreMinisterio } from './nombres-gobierno';
import { previsionVoto } from './parlamento-vista';
import { crearVista, type VistaRefrescable } from './vista-refrescable';

const c = 'juego.consejo';

export interface OpcionesGobierno {
  partida: Partida;
  decidir: (accion: AccionGobierno) => void;
}

/** El Gobierno del jugador, si ya se conoce. */
export function propio(partida: Partida): ConGabinete | null {
  const estado = partida.paises[partida.jugador.paisId];
  return conDatos(estado) && estado.gabinete ? (estado as ConGabinete) : null;
}

/** Lo que este Gobierno puede hacer según su sistema y sus leyes, en etiquetas con su explicación. */
export function poderesDe(estado: ConGabinete): HTMLElement {
  const sistema = sistemaPolitico(estado.gabinete);
  const { regimen } = estado.gabinete;
  const lista: [string, Record<string, string | number>?][] = [
    ['acuerdo'],
    ...sistema.vias.map((via): [string, Record<string, number>?] => [
      via,
      { dias: sistema.plazo ?? 0 },
    ]),
    ...(sistema.reservados.length > 0
      ? [
          ['reservados', { ministerios: sistema.reservados.map(nombreMinisterio).join(', ') }] as [
            string,
            Record<string, string>,
          ],
        ]
      : []),
    [sistema.cesar ? 'cesar' : 'noCesar'],
    ...(sistema.confirma ? [[`confirma.${sistema.confirma}`] as [string]] : []),
    [sistema.fusionar ? `fusionar.${sistema.fusionar}` : 'noFusionar'],
  ];
  return el(
    'div',
    { class: 'gob__poderes' },
    el('strong', {}, regimen ? t(`juego.mapa.pais.regimenes.${regimen}`) : t(`${c}.poderes.nada`)),
    ...lista.map(([id, datos]) => {
      const etiqueta = el(
        'span',
        { class: 'gob__poder', tabindex: 0, 'data-no': id.startsWith('no') ? '' : undefined },
        t(`${c}.poderes.${id}.titulo`, datos),
      );
      conInformacion(etiqueta, () => [el('p', {}, t(`${c}.poderes.${id}.texto`, datos))]);
      return etiqueta;
    }),
  );
}

/** Lo elegido en cada propuesta antes de aprobarla (se conserva al refrescar). */
const viaElegida = new Map<string, Via>();
/** La propuesta abierta: undefined, la primera; null, ninguna. */
let abierta: string | null | undefined;

/** Olvida lo que se estaba preparando (al empezar otra partida). */
export function olvidarConsejo(): void {
  viaElegida.clear();
  abierta = undefined;
  aQuien = null;
}

/** La vía que se ofrece primero: la más rápida, salvo que sea más fácil perder la votación. */
function viaInicial(vias: readonly Via[], prevision: (via: Via) => PrevisionMedida): Via {
  const seguridad = (via: Via): number => prevision(via).voto?.probabilidad ?? 1;
  const [primera, ...otras] = vias;
  const mejor = [...otras].sort((a, b) => seguridad(b) - seguridad(a))[0];
  return mejor && seguridad(primera!) < 0.5 && seguridad(mejor) > seguridad(primera!)
    ? mejor
    : primera!;
}

/** Lo que cambia si sale de cada manera. */
function efectosDe(p: PrevisionMedida): HTMLElement {
  return el(
    'table',
    { class: 'gob__efectos' },
    el(
      'thead',
      {},
      el(
        'tr',
        {},
        el('th', { scope: 'col' }, t(`${c}.siSale`)),
        ...['popularidad', 'servicio', 'produccion'].map((k) =>
          el('th', { scope: 'col' }, t(`${c}.efectos.${k}`)),
        ),
      ),
    ),
    el(
      'tbody',
      {},
      ...RESULTADOS.map((r) => {
        const { popularidad, servicio, produccion } = p.efectos[r];
        return el(
          'tr',
          {},
          el('th', { scope: 'row', 'data-resultado': r }, t(`${c}.asi.${r}`)),
          el('td', { 'data-tono': tonoDe(popularidad) }, conSigno(popularidad)),
          el('td', { 'data-tono': tonoDe(servicio) }, conSigno(servicio)),
          el('td', { 'data-tono': tonoDe(produccion) }, cambioPorCiento(produccion)),
        );
      }),
    ),
  );
}

/** Cómo están las cuentas del Estado y qué les hace esta medida (tarea f30-a1). */
function notaDeLasCuentas(estado: ConGabinete, { coste, recorte }: PrevisionMedida): HTMLElement {
  const alAnio = saldo(estado.presupuesto);
  const falta = alAnio < 0;
  const dinero = dolares(Math.abs(alAnio));
  const clave = recorte
    ? falta
      ? 'recorteFalta'
      : 'recorteSobra'
    : coste < 0
      ? 'ingreso'
      : falta
        ? 'gastoFalta'
        : coste <= alAnio
          ? 'gastoSobra'
          : 'gastoJusto';
  return nota(
    t(`${c}.cuentas.${clave}`, {
      dinero,
      coste: dolares(Math.abs(coste)),
      parte: porcentaje(Math.min(100, (100 * (recorte?.alAnio ?? 0)) / Math.max(1, -alAnio))),
    }),
  );
}

/** Lo que cuesta, lo que trae una vez o lo que ahorra cada año. */
function cifrasDeDinero({ coste, recorte }: PrevisionMedida): HTMLElement[] {
  if (recorte) {
    return [
      cifra(t(`${c}.ahorroAlAnio`), dolares(recorte.alAnio), 'bien'),
      cifra(t(`${c}.servicioPorRecorte`), puntos(recorte.servicio), tonoDe(recorte.servicio)),
    ];
  }
  return [
    coste >= 0
      ? cifra(t(`${c}.cuesta`), dolares(coste), 'mal')
      : cifra(t(`${c}.ingresa`), dolares(-coste), 'bien'),
  ];
}

/** En una línea, el dinero de una medida y la probabilidad de que salga bien. */
export function medidaEnBreve({ coste, recorte, sale }: PrevisionMedida): string {
  const clave = recorte ? 'enBreveRecorte' : coste >= 0 ? 'enBreve' : 'enBreveIngresa';
  return t(`${c}.${clave}`, {
    dinero: dolares(recorte ? recorte.alAnio : Math.abs(coste)),
    n: porCiento(sale.bien),
  });
}

/** Cómo se puede aprobar una medida: las vías, lo que cuesta, cómo saldría y los botones. */
export function decidirMedida(opciones: {
  /** Con qué se recuerda la vía elegida. */
  id: string;
  ley: TipoLey;
  estado: ConGabinete;
  prever: (via: Via) => PrevisionMedida;
  aprobar: (via: Via) => void;
  /** Lo que va al lado del botón de aprobar. */
  otros?: () => Hijo[];
}): { elemento: HTMLElement; pintar: () => void; resumen: () => PrevisionMedida } {
  const { id, ley, estado, prever } = opciones;
  const vias = viasDe(estado.gabinete, ley);
  const inicial = viaInicial(vias, prever);
  const cuerpo = el('div', { class: 'gob__decidir', id: `propuesta-${id}` });
  const pintar = (): void => {
    const via = viaElegida.get(id) ?? inicial;
    const p = prever(via);
    const conVoto = p.voto && estado.camara;
    cuerpo.replaceChildren(
      ...(vias.length > 1
        ? [
            el(
              'div',
              { class: 'gob__vias', role: 'group', 'aria-label': t(`${c}.comoAprobar`) },
              ...vias.map((otra) => {
                const suya = prever(otra);
                const b = boton(
                  '',
                  () => {
                    viaElegida.set(id, otra);
                    sonar('seleccionar');
                    pintar();
                    cuerpo.querySelector<HTMLElement>(`[data-via="${otra}"]`)?.focus();
                  },
                  {
                    class: 'gob__via',
                    'aria-pressed': String(otra === via),
                    'data-via': otra,
                    'data-foco': `via-${id}-${otra}`,
                  },
                );
                b.append(
                  el('strong', {}, t(`${c}.vias.${otra}.nombre`)),
                  el(
                    'small',
                    {},
                    t(`${c}.vias.${otra}.breve`, {
                      n: suya.voto ? porCiento(suya.voto.probabilidad) : '',
                      fecha: suya.vota ? formatearFecha(suya.vota) : '',
                    }),
                  ),
                );
                return b;
              }),
            ),
          ]
        : []),
      nota(
        t(`${c}.vias.${via}.texto`, {
          fecha: p.vota ? formatearFechaLarga(p.vota) : '',
          suspende: porCiento(p.suspende),
        }),
      ),
      cifras(
        ...cifrasDeDinero(p),
        cifra(t(`${c}.popularidadHoy`), puntos(p.popularidad), tonoDe(p.popularidad)),
        p.suspende > 0 ? cifra(t(`${c}.suspenden`), porCiento(p.suspende), 'mal') : null,
      ),
      notaDeLasCuentas(estado, p),
      el(
        'div',
        { class: 'gob__resultado' },
        el('div', {}, el('h5', {}, t(`${c}.comoSale`)), barraDeResultados(p.sale)),
        efectosDe(p),
      ),
      ...(conVoto ? [previsionVoto(p.voto!, estado.camara!)] : []),
      el(
        'div',
        { class: 'gob__pie' },
        boton(
          t(`${c}.vias.${via}.boton`),
          () => {
            sonar(via === 'urgente' ? 'boton' : 'presupuestoAprobado');
            opciones.aprobar(via);
          },
          { class: 'boton boton--principal', 'data-foco': `si-${id}` },
        ),
        ...(opciones.otros?.() ?? []),
      ),
    );
  };
  return { elemento: cuerpo, pintar, resumen: () => prever(viaElegida.get(id) ?? inicial) };
}

/** Una propuesta: lo que es, lo que costaría, cómo saldría y cómo se puede aprobar. */
export function tarjetaPropuesta(
  { partida, decidir }: OpcionesGobierno,
  estado: ConGabinete,
  propuesta: Propuesta,
  plegar?: { visible: boolean; alternar: () => void },
): HTMLElement {
  const { gabinete } = estado;
  const { ley, ministerio, id } = propuesta;
  const { paisId } = partida.jugador;
  const ministro = gabinete.ministros[ministerio];
  const medida = decidirMedida({
    id,
    ley,
    estado,
    prever: (via) => preverMedida(partida, paisId, ley, via)!,
    aprobar: (via) => decidir({ tipo: 'propuesta', id, via }),
    otros: () => [
      boton(
        t(`${c}.rechazar`),
        () => {
          sonar('deseleccionar');
          decidir({ tipo: 'propuesta', id, via: null });
        },
        { 'data-foco': `no-${id}`, title: t(`${c}.rechazarNota`) },
      ),
    ],
  });
  const cuerpo = medida.elemento;
  const visible = plegar?.visible ?? true;
  if (visible) medida.pintar();
  const resumen = medida.resumen();
  const cabecera: Hijo[] = [
    retratoDe(gabinete.pais, ministro),
    el(
      'span',
      { class: 'gob__quien' },
      el('strong', {}, nombreDeLaLey(ley)),
      el('span', { class: 'gob__detalle' }, conCargo(gabinete.pais, ministerio, ministro.semilla)),
      el(
        'span',
        { class: 'gob__detalle' },
        t(`${c}.competencia`, { n: Math.round(ministro.competencia) }),
      ),
    ),
    el(
      'span',
      { class: 'gob__plazo' },
      t(`${c}.hasta`, { fecha: formatearFecha(propuesta.caduca) }),
      visible ? null : el('span', {}, medidaEnBreve(resumen)),
    ),
  ];
  const clase = 'gob__cabecera';
  const cabeza = plegar
    ? el(
        'button',
        {
          type: 'button',
          class: clase,
          'aria-expanded': String(visible),
          'aria-controls': visible ? `propuesta-${id}` : undefined,
          'data-foco': `propuesta-${id}`,
        },
        ...cabecera,
      )
    : el('div', { class: clase }, ...cabecera);
  if (plegar) cabeza.addEventListener('click', plegar.alternar);
  return el(
    'article',
    { class: 'gob__propuesta', 'data-propuesta': id, 'aria-label': nombreDeLaLey(ley) },
    cabeza,
    ...(visible ? [el('p', { class: 'gob__que' }, textoDeLaLey(ley)), cuerpo] : []),
  );
}

/** Dos ministros que no se entienden. */
function tarjetaChoque(
  { decidir }: OpcionesGobierno,
  estado: ConGabinete,
  choque: Choque,
): HTMLElement {
  const { gabinete } = estado;
  const { id, a, b, tema } = choque;
  const responder = (lado: LadoChoque): void => {
    sonar(lado === 'mediar' ? 'negociacionContraoferta' : 'boton');
    decidir({ tipo: 'choque', id, lado });
  };
  const lado = (m: Ministerio, cual: 'a' | 'b'): HTMLElement => {
    const ministro = gabinete.ministros[m];
    return el(
      'div',
      { class: 'gob__lado' },
      retratoDe(gabinete.pais, ministro),
      el('strong', {}, nombreMinisterio(m)),
      el('span', { class: 'gob__detalle' }, t(`${c}.lealtad`, { n: Math.round(ministro.lealtad) })),
      boton(t(`${c}.apoyar`), () => responder(cual), {
        'data-foco': `choque-${id}-${cual}`,
        'aria-label': t(`${c}.apoyarA`, { ministerio: nombreMinisterio(m) }),
      }),
    );
  };
  return el(
    'article',
    { class: 'gob__propuesta gob__choque', 'data-choque': id },
    el('p', { class: 'gob__que' }, t(`${c}.choques.${tema}.motivo`)),
    el(
      'div',
      { class: 'gob__lados' },
      lado(a, 'a'),
      el(
        'div',
        { class: 'gob__lado gob__lado--medio' },
        icono('diplomacia'),
        boton(t(`${c}.mediar`), () => responder('mediar'), {
          'data-foco': `choque-${id}-mediar`,
        }),
        el(
          'span',
          { class: 'gob__detalle' },
          t(`${c}.mediarNota`, { n: porCiento(probabilidadDeMediar(gabinete)) }),
        ),
      ),
      lado(b, 'b'),
    ),
    nota(t(`${c}.apoyarNota`, { fecha: formatearFecha(choque.caduca) })),
  );
}

/** Algo que espera una votación o a los tribunales. */
function filaTramite(
  { decidir }: OpcionesGobierno,
  estado: ConGabinete,
  tramite: Tramite,
): HTMLElement {
  const voto = preverTramite(estado, tramite);
  const campana = sePuedeExplicar(tramite) ? preverCampanaDeLey(estado) : null;
  return el(
    'li',
    { class: 'gob__tramite' },
    el(
      'div',
      { class: 'gob__tramite-que' },
      el('strong', {}, nombreDeLaLey(tramite.ley)),
      el(
        'span',
        { class: 'gob__detalle' },
        t(`${c}.tramites.${tramite.via}`, {
          fecha: formatearFechaLarga(tramite.vota),
          n: porCiento(tramite.riesgo ?? 0),
        }),
      ),
    ),
    voto && estado.camara ? previsionVoto(voto, estado.camara) : null,
    campana && voto
      ? boton(
          t(`${c}.explicar`, {
            coste: dolares(campana.coste),
            votos: conSigno(Math.round(campana.apoyo * (estado.camara?.escanos ?? 0))),
          }),
          () => {
            sonar('presupuestoAprobado');
            decidir({ tipo: 'campana', sobre: { tramite: tramite.id } });
          },
          { 'data-foco': `campana-${tramite.id}` },
        )
      : null,
  );
}

/** El ministerio al que se va a pedir una propuesta. */
let aQuien: Ministerio | null = null;

/** Pedir a un ministro que traiga una propuesta o un recorte. */
function pedirPropuesta({ partida, decidir }: OpcionesGobierno, estado: ConGabinete): Hijo[] {
  const { paisId } = partida.jugador;
  const { gabinete } = estado;
  const pedidas = gabinete.mesa?.pedidas ?? [];
  const recortes = gabinete.mesa?.recortesPedidos ?? [];
  const sePuede = (m: Ministerio, recorte: boolean): boolean =>
    sePuedePedir(partida, paisId, m, recorte);
  const posibles = MINISTERIOS.filter((m) => sePuede(m, false) || sePuede(m, true));
  if (!aQuien || !posibles.includes(aQuien)) aQuien = posibles[0] ?? null;
  const lista = el(
    'select',
    { class: 'gob__campo', 'aria-label': t(`${c}.pedirA`), 'data-foco': 'pedir' },
    ...posibles.map((m) =>
      el('option', { value: m, selected: m === aQuien || undefined }, nombreMinisterio(m)),
    ),
  );
  const pedir = (recorte: boolean): HTMLButtonElement =>
    boton(
      t(`${c}.${recorte ? 'pedirRecorte' : 'pedirBoton'}`),
      () => {
        if (!aQuien) return;
        sonar('boton');
        decidir({ tipo: 'pedir', ministerio: aQuien, ...(recorte ? { recorte } : {}) });
      },
      { 'data-foco': recorte ? 'pedir-recorte' : 'pedir-boton' },
    );
  const botones = [pedir(false), pedir(true)] as const;
  const ajustar = (): void =>
    botones.forEach((b, i) => (b.disabled = !aQuien || !sePuede(aQuien, i === 1)));
  ajustar();
  lista.addEventListener('change', () => {
    aQuien = lista.value as Ministerio;
    ajustar();
  });
  return [
    titulo(t(`${c}.pedir`)),
    ...(pedidas.length > 0
      ? [nota(t(`${c}.pedidas`, { ministerios: pedidas.map(nombreMinisterio).join(', ') }))]
      : []),
    ...(recortes.length > 0
      ? [
          nota(
            t(`${c}.recortesPedidos`, { ministerios: recortes.map(nombreMinisterio).join(', ') }),
          ),
        ]
      : []),
    ...(posibles.length > 0 ? [el('div', { class: 'gob__pie' }, lista, ...botones)] : []),
    nota(t(`${c}.pedirNota`)),
  ];
}

/** Las propuestas de un ministerio, para su Resumen, y el botón de pedir una. */
export function propuestasDe(opciones: OpcionesGobierno, ministerio: Ministerio): HTMLElement[] {
  const estado = propio(opciones.partida);
  const suyas = estado?.gabinete.mesa?.propuestas.filter((x) => x.ministerio === ministerio) ?? [];
  return estado && suyas.length > 0
    ? [
        titulo(t(`${c}.propuesta`)),
        ...suyas.map((propuesta) => tarjetaPropuesta(opciones, estado, propuesta)),
      ]
    : [];
}

/** Los botones de pedir una propuesta o un recorte a un ministro (los que se puedan). */
export function botonesDePedir(
  { partida, decidir }: OpcionesGobierno,
  ministerio: Ministerio,
): HTMLElement[] {
  return [false, true]
    .filter((recorte) => sePuedePedir(partida, partida.jugador.paisId, ministerio, recorte))
    .map((recorte) =>
      boton(
        t(`${c}.${recorte ? 'pedirRecorte' : 'pedirBoton'}`),
        () => {
          sonar('boton');
          decidir({ tipo: 'pedir', ministerio, ...(recorte ? { recorte } : {}) });
        },
        {
          'data-foco': `${recorte ? 'recorte' : 'pedir'}-${ministerio}`,
          ...(recorte ? { title: t(`${c}.pedirRecorteNota`) } : {}),
        },
      ),
    );
}

/** El orden del día del Consejo. */
export function ordenDelDia(opciones: OpcionesGobierno): VistaRefrescable {
  const vista = crearVista('gob', (elemento) => {
    const estado = propio(opciones.partida);
    if (!estado) {
      elemento.replaceChildren(nota(t('juego.presupuesto.sinDatos')));
      return;
    }
    const mesa = estado.gabinete.mesa;
    const propuestas = mesa?.propuestas ?? [];
    const choques = mesa?.choques ?? [];
    const tramites = mesa?.tramites ?? [];
    // (Si la que estaba abierta ya se ha decidido, se abre la siguiente.)
    const suya =
      abierta === null ? null : (propuestas.find((x) => x.id === abierta) ?? propuestas[0])?.id;
    const vacantes = MINISTERIOS.filter((m) => vacante(estado.gabinete.ministros[m]));
    elemento.replaceChildren(
      poderesDe(estado),
      ...(vacantes.length > 0
        ? [
            el(
              'button',
              { type: 'button', class: 'gob__vacantes', 'data-ir': 'consejo/ministros' },
              icono('ministros'),
              t(`${c}.vacantes`, { ministerios: vacantes.map(nombreMinisterio).join(', ') }),
            ),
          ]
        : []),
      titulo(t(`${c}.propuestas`), propuestas.length),
      ...(propuestas.length > 0
        ? propuestas.map((x) => {
            const visible = x.id === suya;
            const alternar = (): void => {
              abierta = visible ? null : x.id;
              sonar(visible ? 'deseleccionar' : 'seleccionar');
              vista.actualizar();
            };
            return tarjetaPropuesta(opciones, estado, x, { visible, alternar });
          })
        : [
            nota(
              t(
                `${c}.${proponenMucho(opciones.partida, estado) ? 'sinPropuestasMuchas' : 'sinPropuestas'}`,
              ),
            ),
          ]),
      ...(choques.length > 0
        ? [
            titulo(t(`${c}.desacuerdos`), choques.length),
            ...choques.map((x) => tarjetaChoque(opciones, estado, x)),
          ]
        : []),
      ...(tramites.length > 0
        ? [
            titulo(t(`${c}.enTramite`), tramites.length),
            el(
              'ul',
              { class: 'gob__tramites' },
              ...tramites.map((x) => filaTramite(opciones, estado, x)),
            ),
          ]
        : []),
      ...pedirPropuesta(opciones, estado).filter((x): x is HTMLElement => x instanceof HTMLElement),
    );
  });
  return vista;
}

/** Lo que está en trámite, para el lateral del despacho. */
export function pendientesDelConsejo(partida: Partida): DecisionPendiente[] {
  return (propio(partida)?.gabinete.mesa?.tramites ?? [])
    .filter(({ via }) => via !== 'orden')
    .map(({ vota, ley }) => ({
      desde: vota,
      texto: t(`${c}.pendiente`, { ley: nombreDeLaLey(ley) }),
    }));
}

/** Lo que espera una respuesta: cada cosa lleva al orden del día. */
export function loQueEspera(partida: Partida): HTMLElement[] {
  const mesa = propio(partida)?.gabinete.mesa;
  const esperan = [
    ...(mesa?.propuestas ?? []).map((x) => ({
      id: x.id,
      texto: nombreDeLaLey(x.ley),
      quien: nombreMinisterio(LEY[x.ley].ministerio),
      caduca: x.caduca,
    })),
    ...(mesa?.choques ?? []).map((x) => ({
      id: null,
      texto: t(`${c}.choqueCorto`),
      quien: `${nombreMinisterio(x.a)} – ${nombreMinisterio(x.b)}`,
      caduca: x.caduca,
    })),
  ];
  return esperan.map(({ id, texto, quien, caduca }) => {
    const b = el(
      'button',
      { type: 'button', 'data-ir': 'consejo/orden' },
      el('strong', {}, texto),
      el('span', {}, t(`${c}.lateralNota`, { ministerio: quien, fecha: formatearFecha(caduca) })),
    );
    b.addEventListener('click', () => {
      if (id) abierta = id;
    });
    return el('li', {}, b);
  });
}

/** El aviso del lateral: cuántas cosas esperan una respuesta. */
export function panelDelConsejo(partida: Partida): HTMLElement | null {
  const esperan = loQueEspera(partida);
  if (esperan.length === 0) return null;
  return el(
    'section',
    { class: 'mando mando--consejo' },
    el(
      'h3',
      { class: 'mando__titulo' },
      t(`${c}.lateral`),
      el('span', { class: 'mando__cuenta' }, String(esperan.length)),
    ),
    el('ul', { class: 'mando__consejo' }, ...esperan),
  );
}
